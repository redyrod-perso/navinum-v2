"""
Grandes scènes « … vers 1880 » (#492, #556) : plan vu du dessus de la mini-carte et plaques de rue des carrefours, tirés
de l'extrait IGN retouché pour 1880 (terrain.charger() : bâtiments, monuments, bassin, rues de 1880).

    python3 outils/ign/carte.py [ville]     → ressources/images/<ville>-carte.webp (hors Git, publiée, #485)
                                              src/scenes/<ville>/plaques.json      (versionné, lu par le jeu)

Sans Blender ni réseau : Python 3 et Pillow. Mêmes entrées, mêmes octets.

- Plan : il couvre exactement les `limites` du plan de la scène (src/scenes/<ville>/plan.json), à ECHELLE pixels par
  mètre (`carte.echelle` de villes.py pour une scène plus étendue), nord en haut (z croît vers le sud, comme l'image) ; sol, rues de 1880, bassin, bâtiments à la couleur de leur
  toit, monuments en pierre, halles de Noailles à la couleur de leur toit (outils/ign/halles.py, #512). S'y ajoutent, quand la ville en a (#556) :
  la vase d'un port vide à marée basse (`vases`, #722), les sols sans pavés, les ponts par-dessus l'eau, les voies ferrées, et une teinte plus sombre hors du `contour` (on n'y
  va pas). La ligne du véhicule (`ligne: true` dans `rails`) n'y est pas : le jeu la dessine selon la difficulté. Rangé dans le
  plan de la scène sous `carte` ({ image, minX, minZ, maxX, maxZ }).
- Plaques : un carrefour est un point où se croisent (à moins de CROISEMENT m) au moins deux rues de 1880 de noms
  différents (une voie sans nom, `nom` nul, ne compte pas : #584) ; les carrefours à moins de REGROUPER m l'un de l'autre n'en font qu'un. Chacun donne
  { x, z, noms } (noms triés), les plaques posées à ce coin de rue. Hors du `contour` ou dans l'eau, pas de plaque ; un
  poteau qui tomberait sur des rails est décalé à côté (#556).
"""
import json
import math
import os
import sys

ICI = os.path.dirname(os.path.abspath(__file__))
JEU = os.path.dirname(os.path.dirname(ICI))
sys.path.insert(0, ICI)
import terrain  # noqa: E402
import villes  # noqa: E402
from halles import HALLES, emprise_halle  # noqa: E402

VILLE = villes.courante()
PLAN = os.path.join(JEU, 'src', 'scenes', VILLE['nom'], 'plan.json')
IMAGE = os.path.join(JEU, 'ressources', 'images', f"{VILLE['nom']}-carte.webp")
PLAQUES = os.path.join(JEU, 'src', 'scenes', VILLE['nom'], 'plaques.json')

ECHELLE = 2          # pixels par mètre (3 398 × 2 218 px pour la zone de 1,7 × 1,1 km)
QUALITE = 82         # WebP avec perte : aplats et contours, sans perte visible à cette échelle
CROISEMENT = 3.0     # m : deux rues se croisent quand un sommet de l'une est à moins de ceci de l'autre
REGROUPER = 12.0     # m : carrefours plus proches réunis en un seul
LARGEUR_RUE = 5.0    # m : trait des rues sur le plan
PORTEE_BRAS = 18.0   # m : la direction d'une rue est celle du point où elle est rendue, à cette distance du carrefour
BRAS_MIN = 8.0       # m : un bout de rue plus court n'a pas de direction
MEME_BRAS = 45.0     # ° : deux tracés plus proches vont dans la même rue (chaussées parallèles, places)
PLACES = ('Place', 'Square', 'Parvis')  # on y est, on n'y va pas : fléchée seulement d'une rue qui y mène
GABARIT = 2.0        # m : demi-largeur laissée libre de tout poteau, de chaque côté de l'axe d'une voie sur rails

SOL = (214, 198, 164)
RUE = (232, 220, 192)
MER = (112, 152, 170)
MONUMENT = (200, 186, 160)
VASE = (142, 124, 98)    # fond découvert à marée basse (#722), loin de la couleur d'un bassin plein et de celle du sol
CONTOUR = (96, 78, 64)
HORS = (188, 174, 146)   # hors du contour de la scène
PONT = (222, 208, 178)
FER = (120, 108, 98)     # voies ferrées et ponts de fer


def distance_segment(px, pz, a, b):
    ax, az = a
    bx, bz = b
    dx, dz = bx - ax, bz - az
    l2 = dx * dx + dz * dz
    t = 0 if l2 == 0 else max(0.0, min(1.0, ((px - ax) * dx + (pz - az) * dz) / l2))
    return math.hypot(px - (ax + t * dx), pz - (az + t * dz))


def suivre(ligne, depart, pas, x, z):
    """Le long de `ligne` depuis `depart` (rang du segment, point), le point à PORTEE_BRAS de (x, z), ou son bout."""
    i, p = depart
    suite = ligne[i + 1:] if pas > 0 else ligne[i::-1]
    for q in suite:
        if math.dist(q, (x, z)) >= PORTEE_BRAS:
            a, b = 0.0, 1.0  # p est dans le cercle, q dehors
            for _ in range(20):
                m = (a + b) / 2
                r = (p[0] + (q[0] - p[0]) * m, p[1] + (q[1] - p[1]) * m)
                a, b = (m, b) if math.dist(r, (x, z)) < PORTEE_BRAS else (a, m)
            return p[0] + (q[0] - p[0]) * a, p[1] + (q[1] - p[1]) * a
        p = q
    return p


def directions(nom, lignes, x, z):
    """Vers où part la rue `nom` au carrefour (x, z) : 0 à 2 angles (degrés, de 10 en 10 ; 0 au sud, 90 à l'est, comme le jeu)."""
    bras = []
    for ligne in lignes:
        proches = [(distance_segment(x, z, a, b), i) for i, (a, b) in enumerate(zip(ligne, ligne[1:]))]
        if not proches or min(proches)[0] > REGROUPER:
            continue
        i = min(proches)[1]
        (ax, az), (bx, bz) = ligne[i], ligne[i + 1]
        l2 = (bx - ax) ** 2 + (bz - az) ** 2
        t = 0 if l2 == 0 else max(0.0, min(1.0, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / l2))
        pied = (ax + (bx - ax) * t, az + (bz - az) * t)
        for pas in (1, -1):
            bout = suivre(ligne, (i, pied), pas, x, z)
            loin = math.dist(bout, (x, z))
            if loin >= BRAS_MIN and math.dist(bout, pied) >= BRAS_MIN / 2:
                bras.append((loin, math.degrees(math.atan2(bout[0] - x, bout[1] - z))))

    def ecart(a, b):
        return abs((a - b + 180) % 360 - 180)
    gardes = []
    for _, a in sorted(bras, key=lambda c: (-round(c[0], 3), c[1])):
        if all(ecart(a, b) >= MEME_BRAS for b in gardes):
            gardes.append(a)
    if len(gardes) > 1 and nom.startswith(PLACES):
        return []
    if len(gardes) > 2:  # rue qui fourche : les deux directions les plus opposées
        gardes = max(((a, b) for i, a in enumerate(gardes) for b in gardes[i + 1:]), key=lambda c: ecart(*c))
    return sorted({round(a / 10) * 10 % 360 for a in gardes})


def carrefours(rues):
    """Carrefours [{ x, z, noms, vers }] des rues de 1880 (voir l'en-tête), triés de l'ouest à l'est puis du nord au sud. `vers` : pour
    chaque nom, les directions de sa rue (directions())."""
    case = 20.0
    rues = [r for r in rues if r['nom']]
    grille = {}
    for r in rues:
        for ligne in r['lignes']:
            for a, b in zip(ligne, ligne[1:]):
                for i in range(int(math.floor(min(a[0], b[0]) / case)), int(math.floor(max(a[0], b[0]) / case)) + 1):
                    for j in range(int(math.floor(min(a[1], b[1]) / case)), int(math.floor(max(a[1], b[1]) / case)) + 1):
                        grille.setdefault((i, j), []).append((r['nom'], a, b))
    points = []
    for r in rues:
        for ligne in r['lignes']:
            for p in ligne:
                i, j = int(math.floor(p[0] / case)), int(math.floor(p[1] / case))
                noms = {r['nom']}
                for di in (-1, 0, 1):
                    for dj in (-1, 0, 1):
                        for nom, a, b in grille.get((i + di, j + dj), []):
                            if nom not in noms and distance_segment(p[0], p[1], a, b) < CROISEMENT:
                                noms.add(nom)
                if len(noms) > 1:
                    points.append((p[0], p[1], noms))
    groupes = []
    for x, z, noms in points:
        g = next((g for g in groupes if math.hypot(g['x'] - x, g['z'] - z) < REGROUPER), None)
        if g:
            g['noms'] |= noms
        else:
            groupes.append({'x': x, 'z': z, 'noms': set(noms)})
    lignes = {}
    for r in rues:
        lignes.setdefault(r['nom'], []).extend(r['lignes'])
    res = [{'x': round(g['x'], 1), 'z': round(g['z'], 1), 'noms': sorted(g['noms']),
            'vers': [directions(nom, lignes[nom], g['x'], g['z']) for nom in sorted(g['noms'])]} for g in groupes]
    return sorted(res, key=lambda c: (c['x'], c['z']))


def hors_des_rails(liste, rails):
    """Les carrefours, ceux qui tombent sur des rails décalés juste à côté (GABARIT), du côté où ils sont déjà."""
    res = []
    for c in liste:
        x, z = c['x'], c['z']
        for r in rails:
            large = GABARIT + (r.get('voies', 1) - 1) / 2 * r.get('entraxe', 3.5)
            a, b = min(zip(r['trace'], r['trace'][1:]), key=lambda s: distance_segment(x, z, *s))
            if distance_segment(x, z, a, b) >= large:
                continue
            lg = math.dist(a, b)
            nx, nz = -(b[1] - a[1]) / lg, (b[0] - a[0]) / lg
            ecart = (x - a[0]) * nx + (z - a[1]) * nz
            pas = math.copysign(large + 0.1, ecart) - ecart
            x, z = x + nx * pas, z + nz * pas
        res.append(dict(c, x=round(x, 1), z=round(z, 1)))
    return res


def visibles(liste, donnees):
    """Les carrefours où l'on peut aller : dans le contour de la scène, à terre ou sur un pont."""
    contour = donnees.get('contour')
    if not contour:
        return liste
    ponts = donnees.get('ponts', [])
    # Pas de poteau au milieu d'un escalier ou d'une galerie (`rampes`, #665)
    liste = [c for c in liste if not any(distance_segment(c['x'], c['z'], r['de'], r['a']) < r['largeur'] / 2 + 0.5
                                         for r in donnees.get('rampes', []))]
    return [c for c in liste if terrain.dans(c['x'], c['z'], contour)
            and (not any(terrain.dans(c['x'], c['z'], b) for b in donnees['bassin'] + [n['contour'] for n in donnees.get('nappes', [])])
                 or any(distance_segment(c['x'], c['z'], p['de'], p['a']) < p['largeur'] / 2 for p in ponts))]


def plaques_en_texte(description, liste):
    """plaques.json, un carrefour par ligne : une différence se relit."""
    lignes = ',\n'.join('  ' + json.dumps(c, ensure_ascii=False) for c in liste)
    return f'{{\n "description": {json.dumps(description, ensure_ascii=False)},\n "plaques": [\n{lignes}\n ]\n}}\n'


def couleur_toit(hexa):
    """Couleur d'un toit '#rrggbb' sur le plan (assombrie comme les toits des bâtiments)."""
    return tuple(round(int(hexa[i:i + 2], 16) * 0.92) for i in (1, 3, 5))


def largeur_du_chenal(vase):
    """Largeur en eau (m) du chenal d'une vase : là où son fond (ville.fond_de_vase()) passe sous la basse mer."""
    return vase['largeur'] + 2 * vase['pente'] * (0.4 / (vase['bord'] + 0.4)) ** 2


def dessiner(donnees, limites, chemin, format='WEBP', echelle=ECHELLE, halles=HALLES):
    """Plan vu du dessus dans `chemin` ; (largeur, hauteur) en pixels. `format` 'PNG' : sans perte (tests) ; `echelle` :
    pixels par mètre ; `halles` : celles que la ville dessine à part."""
    from PIL import Image, ImageChops, ImageDraw
    x0, z0 = limites['minX'], limites['minZ']
    largeur = round((limites['maxX'] - x0) * echelle)
    hauteur = round((limites['maxZ'] - z0) * echelle)
    contour = donnees.get('contour')
    im = Image.new('RGB', (largeur, hauteur), HORS if contour else SOL)
    d = ImageDraw.Draw(im)

    def p(q):
        return ((q[0] - x0) * echelle, (q[1] - z0) * echelle)

    if contour:
        d.polygon([p(q) for q in contour], fill=SOL)
    for s in donnees.get('sols', []):
        d.polygon([p(q) for q in s['zone']], fill=tuple(int(s['couleur'][i:i + 2], 16) for i in (1, 3, 5)))
    for r in donnees.get('rues', []):
        for ligne in r['lignes']:
            d.line([p(q) for q in ligne], fill=RUE, width=round(LARGEUR_RUE * echelle), joint='curve')
    if contour:  # les rues s'arrêtent au bord de la scène
        dehors = Image.new('L', im.size, 255)
        ImageDraw.Draw(dehors).polygon([p(q) for q in contour], fill=0)
        im.paste(HORS, mask=dehors)
    for b in donnees['bassin'] + [n['contour'] for n in donnees.get('nappes', [])]:
        d.polygon([p(q) for q in b], fill=MER)
    for vase in donnees.get('vases', []):  # port vide : la vase, et l'eau du chenal seulement
        fond, ou = Image.new('RGB', im.size, VASE), Image.new('L', im.size, 0)
        ImageDraw.Draw(fond).line([p(q) for q in vase['chenal']], fill=MER, width=round(largeur_du_chenal(vase) * echelle), joint='curve')
        for b in donnees['bassin']:
            ImageDraw.Draw(ou).polygon([p(q) for q in b], fill=255)
        zone = Image.new('L', im.size, 0)
        ImageDraw.Draw(zone).polygon([p(q) for q in vase['zone']], fill=255)
        im.paste(fond, mask=ImageChops.multiply(ou, zone))
    for pont in donnees.get('ponts_decor', []) + donnees.get('ponts', []) + donnees.get('rampes', []):
        large = round(pont['largeur'] * echelle)
        d.line([p(pont['de']), p(pont['a'])], fill=CONTOUR, width=large + 2)
        d.line([p(pont['de']), p(pont['a'])], fill=FER if pont.get('decor') else PONT, width=large)
    for r in donnees.get('rails', []):
        if not r.get('ligne'):
            d.line([p(q) for q in r['trace']], fill=FER, width=max(1, round(1.5 * echelle)), joint='curve')
    for b in donnees['batiments']:
        if len(b['emprise']) < 3:
            continue
        toit = MONUMENT if b.get('monument') else tuple(round(c * 0.92) for c in (b.get('toit') or (170, 120, 100)))
        d.polygon([p(q) for q in b['emprise']], fill=toit, outline=CONTOUR)
    for h in halles:  # dessinées par marseille.py, absentes de l'extrait (#512)
        d.polygon([p(q) for q in emprise_halle(h)], fill=couleur_toit(h['toit']), outline=CONTOUR)
    os.makedirs(os.path.dirname(chemin), exist_ok=True)
    if format == 'WEBP':
        im.save(chemin, 'WEBP', quality=QUALITE, method=6)
    else:
        im.save(chemin, format)
    return largeur, hauteur


if __name__ == '__main__':
    with open(PLAN) as f:
        limites = json.load(f)['limites']
    donnees, _ = terrain.charger()
    if '--plaques' not in sys.argv:  # les plaques seules : l'image publiée ne change pas
        largeur, hauteur = dessiner(donnees, limites, IMAGE, echelle=VILLE.get('carte', {}).get('echelle', ECHELLE),
                                    halles=HALLES if VILLE.get('halles') else [])
        print(f'plan {largeur} × {hauteur} px → {os.path.relpath(IMAGE, JEU)} ({os.path.getsize(IMAGE)} octets)')
    liste = hors_des_rails(visibles(carrefours(donnees.get('rues', [])), donnees), donnees.get('rails', []))
    source = os.path.relpath(villes.chemin(VILLE, '1880.json'), JEU)
    with open(PLAQUES, 'w') as f:
        f.write(plaques_en_texte('Plaques de rue des carrefours (#492), écrites par outils/ign/carte.py à partir des rues'
                   f' de 1880 ({source}) : {{ x, z, noms, vers }} ; `vers` : directions de chaque rue (degrés, 0 au sud, 90 à l\'est).'
                   + (' Noms provisoires (à valider par le musée).' if any(r['provisoire'] for r in donnees.get('rues', [])) else ''), liste))
    print(f'{len(liste)} carrefours → {os.path.relpath(PLAQUES, JEU)}')
