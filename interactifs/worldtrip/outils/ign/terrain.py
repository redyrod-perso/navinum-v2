"""
Grande scène « Marseille vers 1880 » (#487) : terrain de chaque quartier (relief et obstacles) en binaire compact, tiré
de l'extrait IGN (outils/ign/vieux-port.json) et des limites des quartiers (outils/ign/quartiers.json).

    python3 outils/ign/terrain.py              → ressources/terrains/marseille-<quartier>.bin (hors Git, #485)
    python3 outils/ign/terrain.py --fixture    → tests/fixtures/terrain-essai.{bin,json} (petit extrait, versionné)

Appelé aussi par outils/blender/marseille.py (même relief que le modèle). Sans Blender : Python 3 seul.

- Relief : la grille RGE ALTI de l'extrait (pas de 10 m), réduite aux cases du quartier et une case de marge ; la terre
  est gardée au-dessus de 1,2 m, comme le sol du modèle (la mer reste ≤ 0,1 m : le personnage s'y arrête).
- Obstacles : un polygone par bâtiment (emprise au décimètre, hauteur du toit), plus ceux du marché du quai des Belges
  et du mobilier de rue (outils/ign/marche.json, écrit par outils/blender/marseille.py : boîtes des étals, des piles
  et des charrettes, cercles des réverbères, bornes, tonneaux et poteaux des plaques de rue ; halles de Noailles :
  cercles des piliers, polygones des étals), et le bord des quais (#514, `obstacles_quais()` : une bande fine le long
  de chaque mur du bassin portuaire, car le relief au pas de 10 m ne suit pas le mur). Un obstacle va au quartier qui
  contient son centre (comme le décor). Hauteurs (#523) : celles d'une boîte ou d'un cercle se comptent depuis le sol
  (le jeu les pose sur le relief) ; le haut d'un polygone est absolu (celui d'un étal des halles reçoit le sol à son
  centre).

Format (petit-boutiste), lu par `lireTerrain()` de src/logique/terrain.js :

    'WTT1'  u16 version (1)  u16 sol minimal de la terre en dm (#522, SOL_MIN ; 0 : aucun)
    f64 x0  f64 z0  f64 pas  u16 nx  u16 nz  i16[nx × nz] altitudes en dm (lignes de z croissant)
    u32 nombre d'obstacles, puis pour chacun un octet de sorte :
      1 polygone : u16 n  i16 haut (dm)  n × (i16 x, i16 z) en dm      → min [x, -1000, z], max [x, haut, z]
      2 boîte    : f64 × 6 (min x y z, max x y z)
      3 cercle   : f64 × 3 (x, z, r), f64 × 6 (min, max)

La version JSON de l'essai ({ relief, obstacles }, `--fixture`) donne exactement les mêmes valeurs.
"""
import json
import math
import os
import struct
import sys

ICI = os.path.dirname(os.path.abspath(__file__))
JEU = os.path.dirname(os.path.dirname(ICI))
VERSION = 1
SOL_MIN = 1.2      # m : la terre affichée et marchée est au moins à cette hauteur
MER_MAX = 0.1      # m : au-dessous, c'est la mer (laissée telle quelle)
HAUTEUR_DEFAUT = 6.0
MARGE_QUAI = 0.15   # m : le bord du quai bloque un peu avant le mur (#514)
LARGEUR_QUAI = 1.0  # m : largeur de la bande du bord du quai sur l'eau


def charger(retouches=True):
    """(extrait IGN, quartiers) ; l'extrait passe par les retouches de 1880 (outils/ign/1880.json, retouches.py)."""
    with open(os.path.join(ICI, 'vieux-port.json')) as f:
        donnees = json.load(f)
    with open(os.path.join(ICI, 'quartiers.json')) as f:
        quartiers = json.load(f)['quartiers']
    chemin_voies = os.path.join(ICI, 'voies.json')
    if os.path.exists(chemin_voies):  # rues nommées d'aujourd'hui, renommées pour 1880 par les retouches
        with open(chemin_voies) as f:
            donnees['voies'] = json.load(f)['voies']
    if retouches:
        import retouches as r
        donnees, _ = r.appliquer(donnees, r.charger())
    return donnees, quartiers


def altitude(relief, x, z):
    """Altitude brute de l'extrait en (x, z), interpolée et bornée à la grille."""
    fi = min(max((x - relief['x0']) / relief['pas'], 0), relief['nx'] - 1.001)
    fj = min(max((z - relief['z0']) / relief['pas'], 0), relief['nz'] - 1.001)
    i, j = int(fi), int(fj)
    u, v = fi - i, fj - j
    a, n = relief['altitudes'], relief['nx']
    return ((a[j * n + i] * (1 - u) + a[j * n + i + 1] * u) * (1 - v)
            + (a[(j + 1) * n + i] * (1 - u) + a[(j + 1) * n + i + 1] * u) * v)


def dans(x, z, poly):
    c = False
    j = len(poly) - 1
    for i in range(len(poly)):
        xi, zi = poly[i]
        xj, zj = poly[j]
        if (zi > z) != (zj > z) and x < (xj - xi) * (z - zi) / (zj - zi) + xi:
            c = not c
        j = i
    return c


def quartier_de(quartiers, x, z):
    """Identifiant du quartier qui contient (x, z) ; le premier si aucun."""
    for q in quartiers:
        if dans(x, z, q['polygone']):
            return q['id']
    return quartiers[0]['id']


def boite(poly):
    xs = [p[0] for p in poly]
    zs = [p[1] for p in poly]
    return min(xs), min(zs), max(xs), max(zs)


def sol_marche(a):
    """Altitude marchée : la mer telle quelle, la terre au moins à SOL_MIN."""
    return a if a <= MER_MAX else max(a, SOL_MIN)


def sous_relief(relief, fenetre):
    """Relief réduit aux cases qui touchent la fenêtre (x0, z0, x1, z1), une case de marge ; altitudes marchées."""
    pas, nx, nz = relief['pas'], relief['nx'], relief['nz']
    i0 = max(0, math.floor((fenetre[0] - relief['x0']) / pas) - 1)
    j0 = max(0, math.floor((fenetre[1] - relief['z0']) / pas) - 1)
    i1 = min(nx - 1, math.ceil((fenetre[2] - relief['x0']) / pas) + 1)
    j1 = min(nz - 1, math.ceil((fenetre[3] - relief['z0']) / pas) + 1)
    if i1 <= i0 or j1 <= j0:
        return None
    a = relief['altitudes']
    return {
        'x0': relief['x0'] + i0 * pas, 'z0': relief['z0'] + j0 * pas, 'pas': pas,
        'nx': i1 - i0 + 1, 'nz': j1 - j0 + 1,
        'altitudes': [sol_marche(a[j * nx + i]) for j in range(j0, j1 + 1) for i in range(i0, i1 + 1)],
        'solMin': SOL_MIN,  # le jeu ne pose jamais le personnage plus bas que le sol affiché (#522, bord des quais)
    }


def obstacles_batiments(donnees):
    """(centre, obstacle) de chaque bâtiment, comme l'essai : emprise au décimètre, haut = sol le plus bas + hauteur."""
    relief = donnees['relief']
    res = []
    for k, b in enumerate(donnees['batiments']):
        e = [[round(x, 1), round(z, 1)] for x, z in b['emprise']]
        if len(e) < 3:
            continue
        sol = min(altitude(relief, x, z) for x, z in e)
        x0, z0, x1, z1 = boite(e)
        centre = (sum(p[0] for p in e) / len(e), sum(p[1] for p in e) / len(e))
        res.append((centre, {
            'nom': f'batiment-{k}',
            'min': [x0, -1000, z0],
            'max': [x1, round(sol + (b['hauteur'] or HAUTEUR_DEFAUT), 1), z1],
            'polygone': e,
        }))
    return res


def obstacles_quais(donnees):
    """(centre, obstacle) du bord de chaque quai (#514) : le relief au pas de 10 m ne suit pas le mur du quai (la mer
    interpolée commence jusqu'à plusieurs mètres au large), si bien qu'on marchait dans l'eau. Une bande fine par côté
    du bassin portuaire, là où outils/blender/marseille.py dresse un mur (terre derrière, dans l'extrait), de MARGE_QUAI m
    sur le quai à LARGEUR_QUAI m sur l'eau : le personnage (cercle de 0,35 m) s'arrête à un demi-mètre environ du bord,
    les PNJ et Lou aussi (mêmes obstacles pour leurs trajets)."""
    relief = donnees['relief']
    bassin = max(donnees['bassin'], key=len) if donnees.get('bassin') else None
    if not bassin:
        return []
    zone = (relief['x0'], relief['z0'],
            relief['x0'] + (relief['nx'] - 1) * relief['pas'], relief['z0'] + (relief['nz'] - 1) * relief['pas'])
    res = []
    for k in range(len(bassin)):
        (xa, za), (xb, zb) = bassin[k], bassin[(k + 1) % len(bassin)]
        lg = math.hypot(xb - xa, zb - za)
        if lg < 0.2:
            continue
        mx, mz = (xa + xb) / 2, (za + zb) / 2
        if not (zone[0] <= mx <= zone[2] and zone[1] <= mz <= zone[3]):
            continue
        nx, nz = -(zb - za) / lg, (xb - xa) / lg
        # (nx, nz) tourné vers la terre ; si la terre est encore la mer (entrée du port), pas de mur : la mer arrête
        if dans(mx + nx * 1.5, mz + nz * 1.5, bassin):
            nx, nz = -nx, -nz
        if altitude(relief, mx + nx * 1.5, mz + nz * 1.5) <= MER_MAX:
            continue
        terre = [(x + nx * MARGE_QUAI, z + nz * MARGE_QUAI) for x, z in ((xa, za), (xb, zb))]
        eau = [(x - nx * LARGEUR_QUAI, z - nz * LARGEUR_QUAI) for x, z in ((xb, zb), (xa, za))]
        e = [[round(x, 1), round(z, 1)] for x, z in terre + eau]
        x0, z0, x1, z1 = boite(e)
        res.append(((mx, mz), {'nom': f'quai-{k}', 'min': [x0, -1000, z0], 'max': [x1, SOL_MIN, z1], 'polygone': e}))
    return res


def obstacles_marche(donnees):
    """(centre, obstacle) du marché et du mobilier (marche.json, hauteurs comptées depuis le sol). Boîtes et cercles
    gardent leur bas (0) : le jeu les pose sur le relief (src/logique/camera.js obstaclesPourCamera()). Un polygone
    n'a dans le format que son haut, absolu (-1000 m en bas, comme un bâtiment) : celui d'un étal des halles est
    relevé du sol à son centre (#523), sinon il restait sous le relief de Noailles pour la caméra."""
    chemin = os.path.join(ICI, 'marche.json')
    if not os.path.exists(chemin):
        return []
    with open(chemin) as f:
        marche = json.load(f)
    res = []
    for o in marche:
        centre = ((o['min'][0] + o['max'][0]) / 2, (o['min'][2] + o['max'][2]) / 2)
        if 'polygone' in o:
            sol = sol_marche(altitude(donnees['relief'], *centre))
            o = dict(o, min=[o['min'][0], -1000, o['min'][2]], max=[o['max'][0], round(sol + o['max'][1], 1), o['max'][2]])
        res.append((centre, o))
    return res


def dm(v):
    """Valeur au décimètre (celle de l'essai) en entier signé 16 bits."""
    q = int(round(round(v, 1) * 10))
    if not -32768 <= q <= 32767:
        raise ValueError(f'{v} m hors de portée du format (±3 276,7 m)')
    return q


def encoder(relief, obstacles):
    """Octets du terrain (format en tête du fichier)."""
    morceaux = [b'WTT1', struct.pack('<HH', VERSION, dm(relief.get('solMin', 0))),
                struct.pack('<dddHH', relief['x0'], relief['z0'], relief['pas'], relief['nx'], relief['nz']),
                struct.pack(f'<{len(relief["altitudes"])}h', *(dm(a) for a in relief['altitudes'])),
                struct.pack('<I', len(obstacles))]
    for o in obstacles:
        if 'polygone' in o:
            p = o['polygone']
            morceaux.append(struct.pack(f'<BHh{2 * len(p)}h', 1, len(p), dm(o['max'][1]),
                                        *(dm(c) for pt in p for c in pt)))
        elif 'cercle' in o:
            c = o['cercle']
            morceaux.append(struct.pack('<B9d', 3, c['x'], c['z'], c['r'], *o['min'], *o['max']))
        else:
            morceaux.append(struct.pack('<B6d', 2, *o['min'], *o['max']))
    return b''.join(morceaux)


def terrains(donnees, quartiers):
    """{ id du quartier : (relief, obstacles) }."""
    relief = donnees['relief']
    tous = obstacles_batiments(donnees) + obstacles_quais(donnees) + obstacles_marche(donnees)
    res = {}
    for q in quartiers:
        obstacles = [o for centre, o in tous if quartier_de(quartiers, *centre) == q['id']]
        x0, z0, x1, z1 = boite(q['polygone'])
        res[q['id']] = (sous_relief(relief, (x0, z0, x1, z1)), obstacles)
    return res


def ecrire_terrains(donnees, quartiers, dossier):
    os.makedirs(dossier, exist_ok=True)
    tailles = {}
    for qid, (relief, obstacles) in terrains(donnees, quartiers).items():
        chemin = os.path.join(dossier, f'marseille-{qid}.bin')
        with open(chemin, 'wb') as f:
            f.write(encoder(relief, obstacles))
        tailles[qid] = (len(obstacles), os.path.getsize(chemin))
    return tailles


def fixture(donnees):
    """Petit extrait autour du quai des Belges (bâtiments, bord de l'eau, étals, réverbères) : binaire et JSON de l'essai."""
    fenetre = (-60, -60, 40, 40)
    relief = sous_relief(donnees['relief'], fenetre)
    obstacles = [o for centre, o in obstacles_batiments(donnees) + obstacles_quais(donnees) + obstacles_marche(donnees)
                 if fenetre[0] <= centre[0] <= fenetre[2] and fenetre[1] <= centre[1] <= fenetre[3]]
    base = os.path.join(JEU, 'tests', 'fixtures', 'terrain-essai')
    with open(base + '.bin', 'wb') as f:
        f.write(encoder(relief, obstacles))
    # Valeurs de l'essai : altitudes au décimètre (comme l'extrait), sans les noms (le binaire ne les garde pas)
    relief_json = dict(relief, altitudes=[round(a, 1) for a in relief['altitudes']])
    with open(base + '.json', 'w') as f:
        json.dump({'relief': relief_json, 'obstacles': [{k: v for k, v in o.items() if k != 'nom'} for o in obstacles]},
                  f, separators=(',', ':'))
    print(f'{len(obstacles)} obstacles, relief {relief["nx"]} × {relief["nz"]} → {base}.bin, .json')


if __name__ == '__main__':
    D, Q = charger()
    if '--fixture' in sys.argv:
        fixture(D)
    else:
        for qid, (n, taille) in ecrire_terrains(D, Q, os.path.join(JEU, 'ressources', 'terrains')).items():
            print(f'marseille-{qid}.bin : {n} obstacles, {taille} octets')
