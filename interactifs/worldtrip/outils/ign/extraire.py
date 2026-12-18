"""
Grande scène « Marseille vers 1880 » (#487) : extrait les données ouvertes de l'IGN (Licence Ouverte Etalab 2.0) autour du
Vieux-Port et les ramène aux coordonnées du jeu (mètres, x vers l'est, z vers le sud, origine au quai des Belges).

    python3 outils/ign/extraire.py            → outils/ign/vieux-port.json (lu par outils/ign/terrain.py et outils/blender/marseille.py)
    python3 outils/ign/extraire.py --voies    → outils/ign/voies.json seul (rues nommées d'aujourd'hui, #489)

Sources (Géoplateforme, data.geopf.fr) :
- BD TOPO (WFS) : bâtiments (emprise, hauteur, altitude du sol, nature), bassin portuaire, quais ;
- RGE ALTI (service d'altimétrie) : grille d'altitudes au pas de PAS_RELIEF mètres (la mer est à 0) ;
- BD ORTHO (WMS) : couleur moyenne de chaque toit, prise sur la photo aérienne ;
- BD TOPO (WFS, voie_nommee) : tracé des rues nommées d'aujourd'hui (voies.json), auxquelles outils/ign/1880.json
  donne leur nom de 1880.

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

from PIL import Image, ImageDraw

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from retouches import simplifier  # noqa: E402

ICI = os.path.dirname(os.path.abspath(__file__))
SORTIE = os.path.join(ICI, 'vieux-port.json')
SORTIE_VOIES = os.path.join(ICI, 'voies.json')

# Zone : du fort Saint-Jean (ouest) au bas de la Canebière (est), du fort Saint-Nicolas (sud) au Panier (nord)
SUD, OUEST, NORD, EST = 43.2905, 5.3590, 43.3005, 5.3800
LAT0, LON0 = 43.2951, 5.3743  # quai des Belges, fond du Vieux-Port
PAS_RELIEF = 10  # m
R = 6378137.0
KX = math.radians(1) * R * math.cos(math.radians(LAT0))
KZ = math.radians(1) * R

WFS = 'https://data.geopf.fr/wfs/ows'
ALTI = 'https://data.geopf.fr/altimetrie/1.0/calcul/alti/rest/elevation.json'
WMS = 'https://data.geopf.fr/wms-r'
AGENT = {'User-Agent': 'worldtrip/0.12'}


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
            time.sleep(2)


def wfs(couche):
    q = urllib.parse.urlencode({
        'SERVICE': 'WFS', 'VERSION': '2.0.0', 'REQUEST': 'GetFeature', 'TYPENAMES': f'BDTOPO_V3:{couche}',
        'BBOX': f'{SUD},{OUEST},{NORD},{EST},urn:ogc:def:crs:EPSG::4326', 'OUTPUTFORMAT': 'application/json',
        'COUNT': 20000,
    })
    return json.loads(obtenir(f'{WFS}?{q}'))['features']


def anneaux(geometrie):
    """Anneaux extérieurs d'un (Multi)Polygon, en coordonnées (lon, lat)."""
    if geometrie['type'] == 'Polygon':
        return [geometrie['coordinates'][0]]
    return [p[0] for p in geometrie['coordinates']]


def relief():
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
    alt = []
    for k in range(0, len(points), 200):
        lot = points[k:k + 200]
        q = urllib.parse.urlencode({
            'lon': '|'.join(f'{p[0]:.6f}' for p in lot), 'lat': '|'.join(f'{p[1]:.6f}' for p in lot),
            'resource': 'ign_rge_alti_wld', 'zonly': 'true',
        })
        alt += [max(-5.0, round(a, 1)) for a in json.loads(obtenir(f'{ALTI}?{q}'))['elevations']]
        print(f'  {len(alt)}/{len(points)}', end='\r')
    print()
    return {'x0': x0, 'z0': z0, 'pas': PAS_RELIEF, 'nx': nx, 'nz': nz, 'altitudes': alt}


def ortho():
    print('Photo aérienne (BD ORTHO)…')
    largeur = 2400
    hauteur = int(largeur * (NORD - SUD) * KZ / ((EST - OUEST) * KX))
    q = urllib.parse.urlencode({
        'SERVICE': 'WMS', 'VERSION': '1.3.0', 'REQUEST': 'GetMap', 'LAYERS': 'ORTHOIMAGERY.ORTHOPHOTOS', 'STYLES': '',
        'CRS': 'EPSG:4326', 'BBOX': f'{SUD},{OUEST},{NORD},{EST}', 'WIDTH': largeur, 'HEIGHT': hauteur,
        'FORMAT': 'image/jpeg',
    })
    return Image.open(io.BytesIO(obtenir(f'{WMS}?{q}'))).convert('RGB')


def couleur_toit(image, anneau):
    """Couleur médiane des pixels du toit (bords exclus : rue et ombres)."""
    w, h = image.size
    px = [((lon - OUEST) / (EST - OUEST) * w, (NORD - lat) / (NORD - SUD) * h) for lon, lat in anneau]
    xs, ys = [p[0] for p in px], [p[1] for p in px]
    boite = (max(0, int(min(xs))), max(0, int(min(ys))), min(w, int(max(xs)) + 1), min(h, int(max(ys)) + 1))
    if boite[2] - boite[0] < 2 or boite[3] - boite[1] < 2:
        return None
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
    for f in wfs('voie_nommee'):
        p = f['properties']
        nom = p.get('nom_voie_ban') or p.get('nom_collaboratif')
        g = f.get('geometry')
        if not nom or not g:
            continue
        lignes = g['coordinates'] if g['type'] == 'MultiLineString' else [g['coordinates']]
        for ligne in lignes:
            par_nom.setdefault(nom, set()).add(tuple(simplifier([jeu(lon, lat) for lon, lat, *_ in ligne])))
    # Une même rue peut venir deux fois (deux arrondissements) : lignes dédoublonnées
    res = [{'nom': n, 'lignes': [list(map(list, l)) for l in sorted(par_nom[n])]} for n in sorted(par_nom)]
    with open(SORTIE_VOIES, 'w') as f:
        json.dump({'source': 'IGN, BD TOPO, voie_nommee (Licence Ouverte Etalab 2.0)', 'voies': res}, f,
                  separators=(',', ':'))
    print(f'{len(res)} rues nommées → {SORTIE_VOIES}')


def main():
    print('Bâtiments (BD TOPO)…')
    image = ortho()
    batiments = []
    for f in wfs('batiment'):
        p = f['properties']
        for anneau in anneaux(f['geometry']):
            batiments.append({
                'emprise': [jeu(lon, lat) for lon, lat, *_ in anneau[:-1]],
                'hauteur': p.get('hauteur'),
                'sol': p.get('altitude_minimale_sol'),
                'nature': p.get('nature'),
                'toit': couleur_toit(image, [(c[0], c[1]) for c in anneau]),
            })
    eau = [[jeu(lon, lat) for lon, lat, *_ in a] for f in wfs('surface_hydrographique')
           if 'portuaire' in (f['properties'].get('nature') or '') for a in anneaux(f['geometry'])]
    quais = [[jeu(lon, lat) for lon, lat, *_ in f['geometry']['coordinates']] for f in wfs('construction_lineaire')
             if f['properties'].get('nature') == 'Quai']
    donnees = {
        'source': 'IGN, BD TOPO, RGE ALTI, BD ORTHO (Licence Ouverte Etalab 2.0)',
        'zone': {'sud': SUD, 'ouest': OUEST, 'nord': NORD, 'est': EST, 'origine': [LAT0, LON0]},
        'relief': relief(), 'batiments': batiments, 'bassin': eau, 'quais': quais,
    }
    with open(SORTIE, 'w') as f:
        json.dump(donnees, f, separators=(',', ':'))
    print(f'{len(batiments)} bâtiments, {len(eau)} bassin(s), {len(quais)} quais → {SORTIE}')


if __name__ == '__main__':
    if '--voies' not in sys.argv:
        main()
    voies()
