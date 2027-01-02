"""
Grandes scènes « … vers 1880 » (#487, #551) : extrait les données ouvertes de l'IGN (Licence Ouverte Etalab 2.0) autour
d'une ville de villes.py et les ramène aux coordonnées du jeu (mètres, x vers l'est, z vers le sud, origine de la ville).

    python3 outils/ign/extraire.py [ville]            → l'extrait de la ville (lu par outils/ign/terrain.py et
                                                        outils/blender/ville.py), puis voies.json
    python3 outils/ign/extraire.py [ville] --voies    → voies.json seul (rues nommées d'aujourd'hui, #489)
    python3 outils/ign/extraire.py [ville] --paysage  → paysage.json seul (relief et fleuves autour de la ville, #859)

Sources (Géoplateforme, data.geopf.fr) :
- BD TOPO (WFS) : bâtiments (emprise, hauteur, altitude du sol, nature ; `annee` de construction des fichiers fonciers
  quand elle est connue, ville à `contour`), surfaces d'eau, quais ;
- RGE ALTI (service d'altimétrie) : grille d'altitudes au pas de PAS_RELIEF mètres (la mer est à 0 ; `niveau_eau` de
  la ville, celui de son fleuve, est retranché) ;
- BD ORTHO (WMS) : couleur moyenne de chaque toit, prise sur la photo aérienne ;
- BD TOPO (WFS, voie_nommee) : tracé des rues nommées d'aujourd'hui (voies.json), auxquelles outils/ign/1880.json
  donne leur nom de 1880.

Ville à `contour` (quartiers.json) : seuls les bâtiments du contour et de MARGE_CONTOUR m autour sont gardés, et l'eau est
ramenée à un seul polygone, coupé à MARGE_EAU m de la zone (un fleuve vient en plusieurs tronçons très longs).

Projection : équirectangulaire locale autour de l'origine (écart < 1 cm/100 m à cette échelle, sans GDAL).
"""
import io
import json
import math
import os
import sys
import time
import urllib.parse
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from retouches import NATURE, centre, dans, distance_bord, simplifier  # noqa: E402
import villes  # noqa: E402

VILLE = villes.courante()
SORTIE = villes.chemin(VILLE, VILLE['extrait'])
SORTIE_VOIES = villes.chemin(VILLE, 'voies.json')
SORTIE_PAYSAGE = villes.chemin(VILLE, 'paysage.json')
SUD, OUEST, NORD, EST = VILLE['zone']
LAT0, LON0 = VILLE['origine']
PAS_RELIEF = 10  # m
MARGE_CONTOUR = 60  # m
MARGE_RELIEF = 40   # m
MARGE_EAU = 450     # m : au-delà du plan d'eau de chaque quartier (ville.mers())
PAGE = 5000         # objets par réponse du WFS (son maximum)
R = 6378137.0
KX = math.radians(1) * R * math.cos(math.radians(LAT0))
KZ = math.radians(1) * R

WFS = 'https://data.geopf.fr/wfs/ows'
ALTI = 'https://data.geopf.fr/altimetrie/1.0/calcul/alti/rest/elevation.json'
WMS = 'https://data.geopf.fr/wms-r'
AGENT = {'User-Agent': 'python-urllib'}


def jeu(lon, lat):
    return (round((lon - LON0) * KX, 2), round(-(lat - LAT0) * KZ, 2))


def obtenir(url, essais=3):
    for i in range(essais):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=AGENT), timeout=120) as r:
                return r.read()
        except Exception as e:  # réseau capricieux : on réessaie
            if i == essais - 1:
                raise
            print('  nouvel essai :', e, file=sys.stderr)
            time.sleep(10 if getattr(e, 'code', 0) == 429 else 2)  # 429 : trop de requêtes, on laisse passer l'orage


def wfs(couche, zone=(SUD, OUEST, NORD, EST)):
    """Tous les objets de la couche dans la zone, page par page."""
    objets = []
    while True:
        q = urllib.parse.urlencode({
            'SERVICE': 'WFS', 'VERSION': '2.0.0', 'REQUEST': 'GetFeature', 'TYPENAMES': f'BDTOPO_V3:{couche}',
            'BBOX': f'{",".join(map(str, zone))},urn:ogc:def:crs:EPSG::4326', 'OUTPUTFORMAT': 'application/json',
            'COUNT': PAGE, 'STARTINDEX': len(objets), 'SORTBY': 'cleabs',
        })
        page = json.loads(obtenir(f'{WFS}?{q}'))['features']
        objets += page
        if len(page) < PAGE:
            return objets


def joindre(polygones):
    """Un seul anneau des polygones qui se suivent (tronçons d'un fleuve) : leurs côtés communs, parcourus en sens
    inverse par l'un et l'autre, disparaissent ; le plus long des anneaux restants."""
    suite = {}
    for p in polygones:
        if sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(p, p[1:] + p[:1])) < 0:
            p = p[::-1]
        for a, b in zip(p, p[1:] + p[:1]):
            if a in suite.get(b, []):
                suite[b].remove(a)
            else:
                suite.setdefault(a, []).append(b)
    anneaux_ = []
    while any(suite.values()):
        depart = next(a for a, v in suite.items() if v)
        anneau, a = [], depart
        while suite.get(a):
            anneau.append(a)
            a = suite[a].pop()
            if a == depart:
                break
        anneaux_.append(anneau)
    return max(anneaux_, key=len)


def couper(poly, x0, z0, x1, z1):
    """Polygone réduit à la boîte (Sutherland-Hodgman)."""
    for axe, borne, sens in ((0, x0, 1), (0, x1, -1), (1, z0, 1), (1, z1, -1)):
        res = []
        for a, b in zip(poly, poly[1:] + poly[:1]):
            da, db = sens * (a[axe] - borne), sens * (b[axe] - borne)
            if da >= 0:
                res.append(a)
            if (da >= 0) != (db >= 0):
                k = da / (da - db)
                res.append((round(a[0] + (b[0] - a[0]) * k, 2), round(a[1] + (b[1] - a[1]) * k, 2)))
        poly = res
    return poly


def plan_d_eau(surfaces):
    """Bassin de la ville : les surfaces telles quelles, ou (ville à contour) un seul polygone coupé près de la zone."""
    if not contour():
        return surfaces
    x0, z0 = jeu(OUEST, NORD)
    x1, z1 = jeu(EST, SUD)
    un = joindre([[tuple(p) for p in s[:-1]] for s in surfaces if len(s) > 20])
    un = couper(un, x0 - MARGE_EAU, z0 - MARGE_EAU, x1 + MARGE_EAU, z1 + MARGE_EAU)
    k = len(un) // 2
    return [simplifier(un[:k + 1], 0.2)[:-1] + simplifier(un[k:] + un[:1], 0.2)[:-1]]


def contour():
    """Contour de la ville (quartiers.json), ou None."""
    with open(villes.chemin(VILLE, 'quartiers.json')) as f:
        return json.load(f).get('contour')


def decor():
    """Zones du décor léger (`decor` de quartiers.json, #750) : leurs bâtiments sont gardés aussi."""
    with open(villes.chemin(VILLE, 'quartiers.json')) as f:
        return json.load(f).get('decor', [])


def anneaux(geometrie):
    """Anneaux extérieurs d'un (Multi)Polygon, en coordonnées (lon, lat)."""
    if geometrie['type'] == 'Polygon':
        return [geometrie['coordinates'][0]]
    return [p[0] for p in geometrie['coordinates']]


def iles(geometrie):
    """Anneaux intérieurs d'un (Multi)Polygon d'eau : ses îles (#750), en coordonnées du jeu."""
    polygones = [geometrie['coordinates']] if geometrie['type'] == 'Polygon' else geometrie['coordinates']
    return [[jeu(lon, lat) for lon, lat, *_ in a] for p in polygones for a in p[1:]]


def altitudes(points):
    """Altitudes (RGE ALTI) des points (lon, lat), comptées depuis l'eau de la ville."""
    alt = []
    for n in range(0, len(points), 200):
        lot = points[n:n + 200]
        q = urllib.parse.urlencode({
            'lon': '|'.join(f'{p[0]:.6f}' for p in lot), 'lat': '|'.join(f'{p[1]:.6f}' for p in lot),
            'resource': 'ign_rge_alti_wld', 'zonly': 'true',
        })
        alt += [max(-5.0, round(a - VILLE.get('niveau_eau', 0), 1)) for a in json.loads(obtenir(f'{ALTI}?{q}'))['elevations']]
        print(f'  {len(alt)}/{len(points)}', end='\r')
        time.sleep(0.2)  # le service accepte 5 requêtes par seconde
    print()
    return alt


def relief(eau, terres=()):
    """Grille d'altitudes de la zone. Ville à contour : seuls les points à terre, dans le contour ou à MARGE_RELIEF m,
    sont demandés à l'IGN ; les autres (l'eau, le reste de la ville, jamais montrés) sont à 0. `terres` : îles de `eau`."""
    print('Relief (RGE ALTI)…')
    x0, z0 = jeu(OUEST, NORD)
    x1, z1 = jeu(EST, SUD)
    nx = int((x1 - x0) // PAS_RELIEF) + 1
    nz = int((z1 - z0) // PAS_RELIEF) + 1
    points = []
    for j in range(nz):
        for i in range(nx):
            x, z = x0 + i * PAS_RELIEF, z0 + j * PAS_RELIEF
            points.append((LON0 + x / KX, LAT0 - z / KZ))
    bord = contour()
    voulus = range(len(points))
    if bord:
        voulus = [k for k in voulus for q in [(x0 + k % nx * PAS_RELIEF, z0 + k // nx * PAS_RELIEF)]
                  if (dans(*q, bord) or distance_bord(q, bord) < MARGE_RELIEF) and (not any(dans(*q, e) for e in eau) or any(dans(*q, t) for t in terres))]
    alt = altitudes([points[k] for k in voulus])
    if bord:
        connus = dict(zip(voulus, alt))
        alt = [connus.get(k, 0) for k in range(len(points))]
    return {'x0': x0, 'z0': z0, 'pas': PAS_RELIEF, 'nx': nx, 'nz': nz, 'altitudes': alt}


def ortho():
    print('Photo aérienne (BD ORTHO)…')
    largeur = VILLE.get('photo', 2400)
    hauteur = int(largeur * (NORD - SUD) * KZ / ((EST - OUEST) * KX))
    q = urllib.parse.urlencode({
        'SERVICE': 'WMS', 'VERSION': '1.3.0', 'REQUEST': 'GetMap', 'LAYERS': 'ORTHOIMAGERY.ORTHOPHOTOS', 'STYLES': '',
        'CRS': 'EPSG:4326', 'BBOX': f'{SUD},{OUEST},{NORD},{EST}', 'WIDTH': largeur, 'HEIGHT': hauteur,
        'FORMAT': 'image/jpeg',
    })
    from PIL import Image
    return Image.open(io.BytesIO(obtenir(f'{WMS}?{q}'))).convert('RGB')


def couleur_toit(image, anneau):
    """Couleur médiane des pixels du toit (bords exclus : rue et ombres)."""
    w, h = image.size
    px = [((lon - OUEST) / (EST - OUEST) * w, (NORD - lat) / (NORD - SUD) * h) for lon, lat in anneau]
    xs, ys = [p[0] for p in px], [p[1] for p in px]
    boite = (max(0, int(min(xs))), max(0, int(min(ys))), min(w, int(max(xs)) + 1), min(h, int(max(ys)) + 1))
    if boite[2] - boite[0] < 2 or boite[3] - boite[1] < 2:
        return None
    from PIL import Image, ImageDraw
    masque = Image.new('L', (boite[2] - boite[0], boite[3] - boite[1]), 0)
    ImageDraw.Draw(masque).polygon([(x - boite[0], y - boite[1]) for x, y in px], fill=255)
    if masque.size[0] > 6 and masque.size[1] > 6:
        from PIL import ImageFilter
        masque = masque.filter(ImageFilter.MinFilter(3))
    morceau = image.crop(boite)
    valeurs = [c for c, m in zip(morceau.get_flattened_data(), masque.get_flattened_data()) if m]
    if not valeurs:
        return None
    return [sorted(v[k] for v in valeurs)[len(valeurs) // 2] for k in range(3)]


def voies():
    """Rues nommées d'aujourd'hui : { nom (BAN), lignes : [[[x, z], …], …] }, triées par nom."""
    print('Rues nommées (BD TOPO)…')
    par_nom = {}
    bord = contour()
    for f in wfs('voie_nommee'):
        p = f['properties']
        nom = p.get('nom_voie_ban') or p.get('nom_collaboratif')
        g = f.get('geometry')
        if not nom or not g:
            continue
        lignes = g['coordinates'] if g['type'] == 'MultiLineString' else [g['coordinates']]
        for ligne in lignes:
            ligne = simplifier([jeu(lon, lat) for lon, lat, *_ in ligne])
            if not bord or any(dans(*p, bord) for p in ligne):
                par_nom.setdefault(nom, set()).add(tuple(ligne))
    # Une même rue peut venir deux fois (deux arrondissements) : lignes dédoublonnées
    res = [{'nom': n, 'lignes': [list(map(list, l)) for l in sorted(par_nom[n])]} for n in sorted(par_nom)]
    with open(SORTIE_VOIES, 'w') as f:
        json.dump({'source': 'IGN, BD TOPO, voie_nommee (Licence Ouverte Etalab 2.0)', 'voies': res}, f,
                  separators=(',', ':'))
    print(f'{len(res)} rues nommées → {SORTIE_VOIES}')


def paysage():
    """Relief et fleuves autour de la ville (`paysage` de villes.py, #859). Le fleuve de la ville est coupé là où s'arrête son bassin
    (plan_d_eau()) : plus près, c'est celui de l'extrait, retouché, qui compte."""
    if not VILLE.get('paysage'):
        return
    print('Paysage (RGE ALTI)…')
    (x0, z0, x1, z1), pas = VILLE['paysage']['zone'], VILLE['paysage']['pas']
    nx, nz = (x1 - x0) // pas + 1, (z1 - z0) // pas + 1
    alt = altitudes([(LON0 + (x0 + i * pas) / KX, LAT0 - (z0 + j * pas) / KZ) for j in range(nz) for i in range(nx)])
    (a0, b0), (a1, b1) = ville = jeu(OUEST, NORD), jeu(EST, SUD)
    a0, b0, a1, b1 = a0 - MARGE_EAU, b0 - MARGE_EAU, a1 + MARGE_EAU, b1 + MARGE_EAU
    autour = [(x0, z0, x1, b0), (x0, b1, x1, z1), (x0, b0, a0, b1), (a1, b0, x1, b1)]
    eaux = []
    for f in wfs('surface_hydrographique', (LAT0 - z1 / KZ, LON0 + x0 / KX, LAT0 - z0 / KZ, LON0 + x1 / KX)):
        if VILLE['eau'] not in (f['properties'].get('nature') or ''):
            continue
        for a in anneaux(f['geometry']):
            ligne = [jeu(lon, lat) for lon, lat, *_ in a[:-1]]
            ici = couper(ligne, *ville[0], *ville[1])  # celui de la ville ; un autre fleuve peut passer plus près que MARGE_EAU
            k = len(ligne) // 2
            ligne = simplifier(ligne[:k + 1], 3.0)[:-1] + simplifier(ligne[k:] + ligne[:1], 3.0)[:-1]
            for boite in autour if ici else [(x0, z0, x1, z1)]:
                morceau = [[round(x), round(z)] for x, z in couper(ligne, *boite)]
                if len(morceau) >= 3:
                    eaux.append(morceau)
    with open(SORTIE_PAYSAGE, 'w') as f:
        json.dump({'source': 'IGN, BD TOPO, RGE ALTI (Licence Ouverte Etalab 2.0)', 'x0': x0, 'z0': z0, 'pas': pas, 'nx': nx, 'nz': nz,
                   'altitudes': [round(a) for a in alt], 'eaux': eaux}, f, separators=(',', ':'))
    print(f'{len(alt)} points, {len(eaux)} eaux → {SORTIE_PAYSAGE}')


def alleger(b):
    """Bâtiment d'une ville à contour, au plus court (l'extrait est versionné) : emprise au décimètre, comme les
    obstacles, sans points alignés ; ni valeurs vides, ni nature « Indifférenciée » (celle de presque tous)."""
    e = [[round(x, 1), round(z, 1)] for x, z in b['emprise']]
    if len(e) > 4:
        k = len(e) // 2
        e = [list(p) for p in simplifier(e[:k + 1], 0.15)[:-1] + simplifier(e[k:] + e[:1], 0.15)[:-1]]
    return {k: v for k, v in dict(b, emprise=e).items()
            if v is not None and k != 'sol' and not (k == 'nature' and v == NATURE)}


def main():
    print('Bâtiments (BD TOPO)…')
    image = ortho()
    batiments = []
    bord, loin = contour(), decor()
    for f in wfs('batiment'):
        p = f['properties']
        for anneau in anneaux(f['geometry']):
            if bord:
                c = centre([jeu(lon, lat) for lon, lat, *_ in anneau[:-1]])
                if not dans(*c, bord) and distance_bord(c, bord) > MARGE_CONTOUR and not any(dans(*c, z) for z in loin):
                    continue
            annee = (p.get('date_d_apparition') or '')[:4]
            batiments.append({
                'emprise': [jeu(lon, lat) for lon, lat, *_ in anneau[:-1]],
                'hauteur': p.get('hauteur'),
                'sol': p.get('altitude_minimale_sol'),
                'nature': p.get('nature'),
                'toit': couleur_toit(image, [(c[0], c[1]) for c in anneau]),
                **({'annee': int(annee)} if bord and annee.isdigit() else {}),
            })
    surfaces = [f['geometry'] for f in wfs('surface_hydrographique') if VILLE['eau'] in (f['properties'].get('nature') or '')]
    eau = [[jeu(lon, lat) for lon, lat, *_ in a] for g in surfaces for a in anneaux(g)]
    terres = [i for g in surfaces for i in iles(g)]
    if VILLE.get('eau_en'):  # plusieurs eaux de cette nature (#885) : celle qui contient ce point
        eau = [e for e in eau if dans(*VILLE['eau_en'], e)]
    quais = [[jeu(lon, lat) for lon, lat, *_ in f['geometry']['coordinates']] for f in wfs('construction_lineaire')
             if f['properties'].get('nature') == 'Quai']
    eau = plan_d_eau(eau)
    donnees = {
        'source': 'IGN, BD TOPO, RGE ALTI, BD ORTHO (Licence Ouverte Etalab 2.0)',
        'zone': {'sud': SUD, 'ouest': OUEST, 'nord': NORD, 'est': EST, 'origine': [LAT0, LON0]},
        'relief': relief(eau, terres), 'batiments': [alleger(b) for b in batiments] if bord else batiments, 'bassin': eau, 'quais': quais,
    }
    with open(SORTIE, 'w') as f:
        json.dump(donnees, f, separators=(',', ':'))
    print(f'{len(batiments)} bâtiments, {len(eau)} bassin(s), {len(quais)} quais → {SORTIE}')


if __name__ == '__main__':
    seuls = {'--voies', '--paysage'} & set(sys.argv)
    if not seuls:
        main()
    if seuls != {'--paysage'}:
        voies()
    if seuls != {'--voies'}:
        paysage()
