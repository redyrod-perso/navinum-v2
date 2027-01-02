"""
Grandes scènes « … vers 1880 » (#487, #551) : terrain de chaque quartier (relief et obstacles) en binaire compact, tiré
de l'extrait IGN de la ville et des limites de ses quartiers (villes.py : fichiers de chaque ville).

    python3 outils/ign/terrain.py [ville]      → ressources/terrains/<ville>-<quartier>.bin (dans Git, #794 : à commiter)
    python3 outils/ign/terrain.py --fixture    → tests/fixtures/terrain-essai.{bin,json} (petit extrait, versionné)

Appelé aussi par outils/blender/ville.py (même relief que le modèle). Sans Blender : Python 3 seul.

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
- Ville à `contour` (quartiers.json, #551) : les bâtiments hors du contour sont ôtés, une bande fine invisible arrête le
  personnage le long de ses bords sur la terre. Ponts (`ponts` de 1880.json) : relief relevé au niveau du tablier,
  parapets en obstacles, bord des quais ouvert sous le tablier (`poser_ponts()`, `obstacles_ponts()`).

Format (petit-boutiste), lu par `lireTerrain()` de src/logique/terrain.js :

    'WTT1'  u16 version (1 ou 2)  u16 sol minimal de la terre en dm (#522, SOL_MIN ; 0 : aucun)
    f64 x0  f64 z0  f64 pas  u16 nx  u16 nz
    version 2 seulement (#750, quartier à plus de 3 276 m de l'origine) : f64 ox  f64 oz, point d'où se comptent les x, z des
    polygones et des voûtes ; en version 1, ils se comptent depuis l'origine de la ville
    i16[nx × nz] altitudes en dm (lignes de z croissant)
    u32 nombre d'obstacles, puis pour chacun un octet de sorte :
      1 polygone : u16 n  i16 haut (dm)  n × (i16 x, i16 z) en dm      → min [x, -1000, z], max [x, haut, z]
      2 boîte    : f64 × 6 (min x y z, max x y z)
      3 cercle   : f64 × 3 (x, z, r), f64 × 6 (min, max)
      4 voûte    : u16 n  i16 bas (dm)  i16 haut (dm)  n × (i16 x, i16 z) en dm → polygone suspendu, hauteurs comptées
                   depuis le sol (#720, `voutes` d'un monument) : il arrête la caméra, pas les personnages
      5 suspendu : comme 4, altitudes absolues : dessous d'un pont où passe un bateau (`dessous`, #756), pour la caméra seule
      6 parapet  : comme 4, altitudes absolues : parapet de ce pont, plein pour un piéton, ouvert sous `bas` pour la caméra

La version JSON de l'essai ({ relief, obstacles }, `--fixture`) donne exactement les mêmes valeurs.
"""
import json
import math
import os
import struct
import sys

ICI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, ICI)
import passages  # noqa: E402
import retouches  # noqa: E402
import villes  # noqa: E402

JEU = os.path.dirname(os.path.dirname(ICI))
VERSION = 1
VERSION_LOIN = 2  # polygones comptés depuis un point du quartier (#750)
SOL_MIN = 1.2      # m : la terre affichée et marchée est au moins à cette hauteur
MER_MAX = 0.1      # m : au-dessous, c'est la mer (laissée telle quelle)
HAUTEUR_DEFAUT = 6.0
MARGE_QUAI = 0.15   # m : le bord du quai bloque un peu avant le mur (#514)
LARGEUR_QUAI = 1.0  # m : largeur de la bande du bord du quai sur l'eau
PARAPET = 0.4       # m : épaisseur du parapet d'un pont
OUVERTURES_ARCHE = (0.6, 0.35)  # parts de la demi-arche où s'arrête chaque marche, de la pile vers la clé (dessous_des_ponts())
SOUS_PILE = 2.0          # m : bas d'une partie pleine, au-dessus d'une tête : elle n'arrête que la caméra
EPAISSEUR_TABLIER = 0.3  # m : sous le niveau où l'on marche, la caméra d'un piéton ne touche ni le tablier ni le bas d'un parapet
EPAISSEUR_ARCHE = 1.2    # m : du tablier à la clé de l'arche (CHAUSSEE de blender/ville.py)
HAUT_PARAPET = 1.0  # m : hauteur du parapet au-dessus du tablier
HAUT_PLAFOND = 10.0  # m : ce que l'on compte de maison au-dessus d'un passage couvert, pour la caméra (#864)
HAUT_BARRIERE = 1.2  # m : barrière d'un pont fermé (`ferme`, #660)
PAS_BORD = 20.0     # m : longueur des morceaux du bord du contour et des parapets
PAS_RAMPE = 2.5     # m : longueur des morceaux de garde-corps d'une rampe (#665) : courts, leur haut suit la pente
CREUX_RAMPE = 1.0   # m : relief abaissé sous une rampe, pour qu'il ne la perce pas


def charger(retouches=True):
    """(extrait IGN, quartiers) de la ville courante (villes.py) ; l'extrait passe par les retouches de 1880
    (1880.json, retouches.py), puis, selon la ville, par le contour, les berges et les ponts."""
    ville = villes.courante()
    with open(villes.chemin(ville, ville['extrait'])) as f:
        donnees = json.load(f)
    with open(villes.chemin(ville, 'quartiers.json')) as f:
        decoupage = json.load(f)
    quartiers = decoupage['quartiers']
    contour = decoupage.get('contour')
    if contour:
        donnees['contour'] = contour
        zones = donnees['zones_decor'] = decoupage.get('decor', [])  # bâtiments montrés sans détail, hors du contour (#750)
        donnees['batiments'] = [b if dans(*centre(b['emprise']), contour) else dict(b, decor=True) for b in donnees['batiments']
                                if len(b['emprise']) >= 3 and any(dans(*centre(b['emprise']), c) for c in [contour, *zones])]
    chemin_voies = villes.chemin(ville, 'voies.json')
    if os.path.exists(chemin_voies):  # rues nommées d'aujourd'hui, renommées pour 1880 par les retouches
        with open(chemin_voies) as f:
            donnees['voies'] = json.load(f)['voies']
    if retouches:
        import retouches as r
        donnees, _ = r.appliquer(donnees, r.charger(villes.chemin(ville, '1880.json')))
    if contour and zones:
        donnees['decor'] = [b for b in donnees['batiments'] if b.get('decor')]
        donnees['batiments'] = [b for b in donnees['batiments'] if not b.get('decor')]
    if ville.get('berges'):
        donnees['relief'] = prolonger_berges(donnees['relief'], max(donnees['bassin'], key=len),
                                             [n['contour'] for n in donnees.get('nappes', [])], ville.get('pointes'))
    if donnees.get('cales'):
        donnees['relief'] = poser_cales(donnees['relief'], donnees['cales'], max(donnees['bassin'], key=len))
    if donnees.get('ponts'):
        # On marche sur les ponts, sauf ceux du décor (`decor`), dessinés seulement
        donnees['ponts_decor'] = [p for p in donnees['ponts'] if p.get('decor')]
        donnees['ponts'] = [p for p in donnees['ponts'] if not p.get('decor')]
        donnees['relief'] = poser_ponts(donnees['relief'], donnees['ponts'])
    if donnees.get('rampes'):
        donnees['relief'] = creuser_rampes(donnees['relief'], donnees['rampes'])
    return donnees, quartiers


def centre(poly):
    return sum(p[0] for p in poly) / len(poly), sum(p[1] for p in poly) / len(poly)


def combler(altitudes, mouille, nx, nz):
    """Relief à terre d'une rive haute, avant de la prolonger (#552). Deux défauts du relief d'aujourd'hui, qui mêle l'eau
    et la terre au bord : des points laissés au niveau de l'eau (rive redressée : le sol y manquait, on voyait l'eau) et un
    haut de quai qui ondule. Un point noyé prend la moyenne de ses voisins à terre, de proche en proche ; un point qui
    touche l'eau est relevé au moins à celle de ses voisins de l'intérieur. Les rives en pente sont creusées ensuite
    (poser_cales())."""
    def autour(k):
        j, i = divmod(k, nx)
        return [n * nx + m for n in range(max(0, j - 1), min(nz, j + 2)) for m in range(max(0, i - 1), min(nx, i + 2))]
    a = list(altitudes)
    terre = {k for k, m in enumerate(mouille) if not m}
    bord = {k for k in terre if any(mouille[v] for v in autour(k))}
    noyes = {k for k in terre if a[k] <= MER_MAX}
    for k in sorted(bord - noyes):
        dedans = [altitudes[v] for v in autour(k) if v in terre and v not in bord and v not in noyes]
        if dedans:
            a[k] = max(a[k], round(sum(dedans) / len(dedans), 1))
    while noyes:
        hauts = {k: [a[v] for v in autour(k) if v in terre and v not in noyes] for k in noyes}
        hauts = {k: round(sum(v) / len(v), 1) for k, v in hauts.items() if v}
        if not hauts:
            break
        for k, h in hauts.items():
            a[k] = h
        noyes -= set(hauts)
    return a


def prolonger_berges(relief, bassin, nappes=(), pointes=False):
    """Relief d'un quai haut (fleuve) : chaque point de la grille sur l'eau qui touche la terre prend l'altitude moyenne
    de ses voisins à terre. Sans cela, l'interpolation ferait descendre le quai vers l'eau sur toute une case ; le bord
    est tenu par obstacles_quais(), l'eau dessinée ne suit que le bassin. `nappes` (#717) : contours des eaux plus hautes que la
    mer, traitées comme elle : le relief y est à 0, on n'y marche pas. `pointes` (#717) : un bout de quai qui entre dans une case sans atteindre aucun de ses
    points est prolongé lui aussi, sinon il plongeait dans l'eau."""
    nx, nz, pas = relief['nx'], relief['nz'], relief['pas']
    colonnes = [relief['x0'] + i * pas for i in range(nx)]
    mouille = [any(m) for z in (relief['z0'] + j * pas for j in range(nz))
               for m in zip(*(rangee(colonnes, z, eau) for eau in (bassin, *nappes)))]
    a = combler(relief['altitudes'], mouille, nx, nz)
    # À terre, le sol est affiché et marché à SOL_MIN au moins : la grille le dit aussi (#552), sinon une case affinée du
    # bord de l'eau et sa voisine ne se rejoignent pas (on voyait l'eau par la fente)
    res = [h if m else max(h, SOL_MIN) for h, m in zip(a, mouille)]
    for j in range(nz):
        for i in range(nx):
            if not mouille[j * nx + i]:
                continue
            terre = [res[n * nx + m] for n in range(max(0, j - 1), min(nz, j + 2))
                     for m in range(max(0, i - 1), min(nx, i + 2)) if not mouille[n * nx + m]]
            res[j * nx + i] = round(max(SOL_MIN, sum(terre) / len(terre)), 1) if terre else min(a[j * nx + i], 0.0)
    if pointes:
        cases = set()  # cases où passe le bord d'une eau (points espacés de 1 m)
        for eau in (bassin, *nappes):
            for (xa, za), (xb, zb) in retouches.aretes(eau):
                n = max(1, math.ceil(math.hypot(xb - xa, zb - za)))
                cases |= {(math.floor((xa + (xb - xa) * t / n - relief['x0']) / pas), math.floor((za + (zb - za) * t / n - relief['z0']) / pas))
                          for t in range(n + 1)}
        hauts = list(res)
        for i, j in sorted(cases):
            if not (0 <= i < nx - 1 and 0 <= j < nz - 1):
                continue
            coins = [j * nx + i, j * nx + i + 1, (j + 1) * nx + i, (j + 1) * nx + i + 1]
            secs = [res[k] for k in coins if res[k] >= SOL_MIN]
            for k in coins:
                if secs and res[k] < SOL_MIN:
                    hauts[k] = max(hauts[k], round(sum(secs) / len(secs), 1))
        res = hauts
    return dict(relief, altitudes=res)


# ---------- cales (#552) ----------

def bord_de_cale(cale, bassin):
    """Bord de l'eau de la cale, ligne de `de` à `a` (retouches.section())."""
    import retouches as r
    return r.section(bassin, cale['de'], cale['a'])[0]


def distance_ligne(p, ligne):
    """(distance, rang du segment, part le long de lui, non bornée) du point p à la ligne."""
    res = (math.inf, 0, 0.0)
    for k, ((xa, za), (xb, zb)) in enumerate(zip(ligne, ligne[1:])):
        dx, dz = xb - xa, zb - za
        l2 = dx * dx + dz * dz
        if l2 == 0:
            continue
        t = ((p[0] - xa) * dx + (p[1] - za) * dz) / l2
        u = max(0.0, min(1.0, t))
        d = math.hypot(p[0] - xa - u * dx, p[1] - za - u * dz)
        if d < res[0]:
            res = (d, k, t)
    return res


def poser_cales(relief, cales, bassin):
    """Relief des rives en pente : à terre, le sol descend jusqu'à SOL_MIN au bord de l'eau sur les `recul` derniers
    mètres ; sur l'eau, la case prolongée par les berges est à SOL_MIN aussi. Le bord arrête toujours le personnage
    (obstacles_quais()) : la suite de la pente, dans l'eau, n'est que dessinée."""
    nx, pas = relief['nx'], relief['pas']
    res = list(relief['altitudes'])
    for cale in cales:
        ligne = bord_de_cale(cale, bassin)
        recul = cale['recul']
        x0, z0, x1, z1 = boite(ligne)
        for j in range(relief['nz']):
            z = relief['z0'] + j * pas
            if not z0 - recul <= z <= z1 + recul:
                continue
            for i in range(nx):
                x = relief['x0'] + i * pas
                k = j * nx + i
                if not x0 - recul <= x <= x1 + recul or res[k] <= SOL_MIN:
                    continue
                d, seg, t = distance_ligne((x, z), ligne)
                # Pas au-delà des bouts : le quai voisin garde sa hauteur
                if d >= recul or (seg == 0 and t < 0) or (seg == len(ligne) - 2 and t > 1):
                    continue
                part = 0.0 if dans(x, z, bassin) else d / recul
                res[k] = round(SOL_MIN + (res[k] - SOL_MIN) * part, 1)
    return dict(relief, altitudes=res)


# ---------- ponts (#551) ----------

def repere_pont(pont):
    """(x0, z0, ux, uz, longueur) : départ, direction et longueur du tablier."""
    (xa, za), (xb, zb) = pont['de'], pont['a']
    lg = math.hypot(xb - xa, zb - za)
    return xa, za, (xb - xa) / lg, (zb - za) / lg, lg


def sur_pont(pont, x, z):
    """(t le long du tablier, écart à son axe) du point (x, z)."""
    xa, za, ux, uz, _ = repere_pont(pont)
    return (x - xa) * ux + (z - za) * uz, -(x - xa) * uz + (z - za) * ux


def point_pont(pont, t, v):
    """(x, z) du point à t m du départ et v m de l'axe du tablier."""
    xa, za, ux, uz, _ = repere_pont(pont)
    return xa + ux * t - uz * v, za + uz * t + ux * v


def niveau_tablier(pont, t):
    """Altitude du tablier à t m du départ (`profil` : [[t, altitude], …], interpolé)."""
    p = pont['profil']
    t = min(max(t, p[0][0]), p[-1][0])
    for (ta, ya), (tb, yb) in zip(p, p[1:]):
        if t <= tb:
            return ya + (yb - ya) * (t - ta) / (tb - ta)
    return p[-1][1]


def poser_ponts(relief, ponts):
    """Relief relevé au niveau du tablier de chaque pont, sur sa largeur et une case autour : l'altitude interpolée
    est alors celle du tablier d'un parapet à l'autre."""
    pas, nx = relief['pas'], relief['nx']
    res = list(relief['altitudes'])
    for pont in ponts:
        lg = repere_pont(pont)[4]
        marge = pas * math.sqrt(2)
        for j in range(relief['nz']):
            for i in range(nx):
                t, v = sur_pont(pont, relief['x0'] + i * pas, relief['z0'] + j * pas)
                if 0 <= t <= lg and abs(v) <= pont['largeur'] / 2 + marge + pont.get('refuges', {}).get('rayon', 0):
                    res[j * nx + i] = round(niveau_tablier(pont, t), 1)
    return dict(relief, altitudes=res)


def creuser_rampes(relief, rampes):
    """Relief abaissé sous chaque rampe (`rampes`, #665) là où il la percerait. Ses deux bouts (une diagonale de case) sont
    laissés tels quels : le sol y rejoint la rampe. Dans le jeu, on marche sur le profil de la rampe, pas sur ce relief."""
    pas, nx = relief['pas'], relief['nx']
    marge = pas * math.sqrt(2)
    res = list(relief['altitudes'])
    for rampe in rampes:
        lg = repere_pont(rampe)[4]
        for j in range(relief['nz']):
            for i in range(nx):
                t, v = sur_pont(rampe, relief['x0'] + i * pas, relief['z0'] + j * pas)
                if marge < t < lg - marge and abs(v) <= rampe['largeur'] / 2 + marge:
                    k = j * nx + i
                    res[k] = min(res[k], round(niveau_tablier(rampe, t) - rampe.get('creux', CREUX_RAMPE), 1))
    return dict(relief, altitudes=res)


def hors_des_ponts(a, b, ponts):
    """Morceaux du segment [a, b] qui ne passent pas sous un tablier (entre les parapets)."""
    morceaux = [(0.0, 1.0)]
    for pont in ponts:
        lg, demi = repere_pont(pont)[4], pont['largeur'] / 2
        (ta, va), (tb, vb) = sur_pont(pont, *a), sur_pont(pont, *b)
        k0, k1 = 0.0, 1.0
        for p, q, bas, haut in ((ta, tb, 0.0, lg), (va, vb, -demi, demi)):
            if abs(q - p) < 1e-9:
                if not bas <= p <= haut:
                    k0, k1 = 1.0, 0.0
                continue
            u, w = sorted(((bas - p) / (q - p), (haut - p) / (q - p)))
            k0, k1 = max(k0, u), min(k1, w)
        if k0 < k1:
            morceaux = [m for d, f in morceaux for m in ((d, min(f, k0)), (max(d, k1), f)) if m[1] - m[0] > 1e-6]
    return [tuple((a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k) for k in m) for m in morceaux]


def bande(xa, za, xb, zb, nx, nz, dedans, dehors):
    """Rectangle le long de [a, b], de `dedans` m du côté (nx, nz) à `dehors` m de l'autre, au décimètre."""
    e = [(x + nx * dedans, z + nz * dedans) for x, z in ((xa, za), (xb, zb))] + \
        [(x - nx * dehors, z - nz * dehors) for x, z in ((xb, zb), (xa, za))]
    return [[round(x, 1), round(z, 1)] for x, z in e]


BANC = 0.9            # m : épaisseur du parapet d'un refuge et de son banc
PANS_REFUGE = 8


def contour_refuge(pont, t, cote, rayon):
    """Sommets (t, v) de l'arc d'un refuge (`refuges`, #753) : demi-lune au-dessus d'une pile, en dehors du parapet."""
    demi = pont['largeur'] / 2
    return [(t - rayon * math.cos(math.pi * k / PANS_REFUGE), cote * (demi + rayon * math.sin(math.pi * k / PANS_REFUGE))) for k in range(PANS_REFUGE + 1)]


def obstacles_refuges(pont):
    """(centre, obstacle) du parapet et du banc de chaque refuge, un par pan."""
    refuges = pont.get('refuges')
    res = []
    for i, t in enumerate(refuges['t'] if refuges else []):
        for cote in (-1, 1):
            dehors, dedans = (contour_refuge(pont, t, cote, r) for r in (refuges['rayon'], refuges['rayon'] - BANC))
            for k in range(PANS_REFUGE):
                e = [[round(c, 1) for c in point_pont(pont, *p)] for p in (dehors[k], dehors[k + 1], dedans[k + 1], dedans[k])]
                x0, z0, x1, z1 = boite(e)
                res.append((centre(e), {'nom': f"{pont['id']}-refuge-{i}-{k}-{cote}", 'min': [x0, -1000, z0],
                                        'max': [x1, round(niveau_tablier(pont, t) + HAUT_PARAPET, 1), z1], 'polygone': e}))
    return res


def morceaux_parapet(pont, lg, n):
    """(t0, t1) des morceaux de parapet : `n` parts égales, ouvertes devant les refuges."""
    parts = [(lg * k / n, lg * (k + 1) / n) for k in range(n)]
    refuges = pont.get('refuges')
    for t in refuges['t'] if refuges else []:
        a, b = t - refuges['rayon'], t + refuges['rayon']
        parts = [m for t0, t1 in parts for m in ((t0, min(t1, a)), (max(t0, b), t1)) if m[1] - m[0] > 0.01]
    return parts


def obstacles_ponts(donnees):
    """(centre, obstacle) des parapets de chaque pont, et des garde-corps de chaque rampe : un rectangle par morceau de
    PAS_BORD m (PAS_RAMPE pour une rampe) et par côté."""
    res = []
    rampes = donnees.get('rampes', [])
    for pont in donnees.get('ponts', []) + rampes:
        du_pont = len(res)
        lg = repere_pont(pont)[4]
        n = math.ceil(lg / (PAS_RAMPE if pont in rampes else PAS_BORD))
        for cote in (-1, 1):
            v0, v1 = cote * pont['largeur'] / 2, cote * (pont['largeur'] / 2 + PARAPET)
            for k, (t0, t1) in enumerate(morceaux_parapet(pont, lg, n)):
                e = [[round(c, 1) for c in point_pont(pont, t, v)] for t, v in ((t0, v0), (t1, v0), (t1, v1), (t0, v1))]
                x0, z0, x1, z1 = boite(e)
                haut = round(max(niveau_tablier(pont, t0), niveau_tablier(pont, t1)) + HAUT_PARAPET, 1)
                res.append((centre(e), {'nom': f"{pont['id']}-parapet-{k}-{cote}", 'min': [x0, -1000, z0],
                                        'max': [x1, haut, z1], 'polygone': e}))
        res += obstacles_refuges(pont)
        if pont.get('ferme') is not None:  # barrière en travers du tablier (#660)
            t, demi = pont['ferme'], pont['largeur'] / 2
            e = [[round(c, 1) for c in point_pont(pont, t + dt, v)] for dt, v in ((-0.2, -demi), (0.2, -demi), (0.2, demi), (-0.2, demi))]
            x0, z0, x1, z1 = boite(e)
            res.append((centre(e), {'nom': f"{pont['id']}-barriere", 'min': [x0, -1000, z0],
                                    'max': [x1, round(niveau_tablier(pont, t) + HAUT_BARRIERE, 1), z1], 'polygone': e}))
        if pont.get('dessous'):  # un bateau passe dessous (#756) : la caméra aussi
            for _, o in res[du_pont:]:
                o['bas'] = round(min(niveau_tablier(pont, min(max(sur_pont(pont, x, z)[0], 0), lg)) for x, z in o['polygone']) - EPAISSEUR_TABLIER, 1)
    return res


# ---------- ports (#750) ----------

ACCES_PORT = 7.0  # m : longueur du haut d'un port, à niveau avec la rue, où le bord du quai s'ouvre


def acces_ports(donnees):
    """Entrée de chaque port, sous la forme d'un tablier : le bord du quai s'y ouvre (hors_des_ponts())."""
    return [dict(p, a=point_pont(p, ACCES_PORT, 0), largeur=p['largeur'] + 3) for p in donnees.get('ports', [])]


def bords_port(port, bassin):
    """Côtés du port qui donnent sur l'eau : [(a, b, normale vers le port)], sans celui du mur de quai."""
    lg, demi = repere_pont(port)[4], port['largeur'] / 2
    res = []
    for (ta, va), (tb, vb), (dt, dv) in (((0, -demi), (lg, -demi), (0, 1)), ((0, demi), (lg, demi), (0, -1)),
                                         ((0, -demi), (0, demi), (1, 0)), ((lg, -demi), (lg, demi), (-1, 0))):
        a, b = point_pont(port, ta, va), point_pont(port, tb, vb)
        x, z = point_pont(port, (ta + tb) / 2 - 2 * dt, (va + vb) / 2 - 2 * dv)
        if dans(x, z, bassin):
            _, _, ux, uz, _ = repere_pont(port)
            res.append((a, b, (dt * ux - dv * uz, dt * uz + dv * ux)))
    return res


def obstacles_ports(donnees):
    """(centre, obstacle) du bord de l'eau de chaque port : une bande fine, plus basse que lui (jamais la caméra)."""
    if not donnees.get('ports'):
        return []
    bassin = max(donnees['bassin'], key=len)
    res = []
    for port in donnees['ports']:
        for k, (a, b, n) in enumerate(bords_port(port, bassin)):
            e = bande(*a, *b, *n, MARGE_QUAI, LARGEUR_QUAI)
            x0, z0, x1, z1 = boite(e)
            res.append((centre(e), {'nom': f"{port['id']}-bord-{k}", 'min': [x0, -1000, z0], 'max': [x1, SOL_MIN, z1], 'polygone': e}))
    return res


def obstacles_contour(donnees):
    """(centre, obstacle) du bord du contour sur la terre : une bande fine, plus basse que le sol (elle arrête le
    personnage, jamais la caméra)."""
    contour = donnees.get('contour')
    if not contour:
        return []
    bassin = max(donnees['bassin'], key=len)
    res = []
    for k, (a, b) in enumerate(zip(contour, contour[1:] + contour[:1])):
        lg = math.hypot(b[0] - a[0], b[1] - a[1])
        n = max(1, math.ceil(lg / PAS_BORD))
        nx, nz = -(b[1] - a[1]) / lg, (b[0] - a[0]) / lg
        for m in range(n):
            p, q = ([a[i] + (b[i] - a[i]) * f / n for i in (0, 1)] for f in (m, m + 1))
            if any(dans(*p, e) and dans(*q, e) for e in [bassin] + [n['contour'] for n in donnees.get('nappes', [])]):
                continue
            e = bande(*p, *q, nx, nz, 0.3, 0.3)
            x0, z0, x1, z1 = boite(e)
            res.append((centre(e), {'nom': f'bord-{k}-{m}', 'min': [x0, -1000, z0], 'max': [x1, 0.0, z1], 'polygone': e}))
    return res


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


def rangee(colonnes, z, poly):
    """dans(x, z, poly) pour chaque x de `colonnes` : les croisements de la rangée ne sont calculés qu'une fois (#750)."""
    bords = [(xj - xi) * (z - zi) / (zj - zi) + xi for (xi, zi), (xj, zj) in zip(poly, poly[-1:] + poly[:-1]) if (zi > z) != (zj > z)]
    return [sum(x < b for b in bords) % 2 == 1 for x in colonnes]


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
    ouvertures = passages.trous(passages.lire(donnees))
    for k, b in enumerate(donnees['batiments']):
        # Maison à galerie où l'on marche (#722) : ses murs du rez-de-chaussée ; l'étage est une voûte
        ouverte = b.get('galerie', {}).get('ouverte')
        e = [[round(x, 1), round(z, 1)] for x, z in (b['galerie']['sol'] if ouverte else b['emprise'])]
        if len(e) < 3:
            continue
        sol = min(altitude(relief, x, z) for x, z in e)
        x0, z0, x1, z1 = boite(e)
        centre = (sum(p[0] for p in e) / len(e), sum(p[1] for p in e) / len(e))
        haut = round(sol + (b.get('hauteur') or HAUTEUR_DEFAUT), 1)
        percee = passages.percer(b['emprise'], ouvertures)
        if percee is not None:  # un passage la traverse (#864) : ses morceaux, autour du couloir
            for j, m in enumerate(percee):
                e = [[round(x, 1), round(z, 1)] for x, z in m]
                x0, z0, x1, z1 = boite(e)
                res.append((centre, {'nom': f'batiment-{k}-{j}', 'min': [x0, -1000, z0], 'max': [x1, haut, z1], 'polygone': e}))
            continue
        res.append((centre, {
            'nom': f'batiment-{k}',
            'min': [x0, -1000, z0],
            'max': [x1, haut, z1],
            'polygone': e,
        }))
    return res


def obstacles_passages(donnees):
    """(centre, obstacle) de ce qui est au-dessus des couloirs (#864), pour la caméra seule, et des escaliers de leurs cours, que l'on contourne."""
    res = []
    lus = passages.lire(donnees)
    for k, (e, dessous) in enumerate(passages.plafonds(lus)):
        e = [[round(x, 1), round(z, 1)] for x, z in e]
        x0, z0, x1, z1 = boite(e)
        res.append((centre(e), {'nom': f'plafond-{k}', 'min': [x0, dessous, z0], 'max': [x1, round(dessous + HAUT_PLAFOND, 1), z1], 'polygone': e}))
    for e in (e for p in lus for e in p['escaliers']):
        x, z, r = e['x'], e['z'], e['rayon'] + 0.05
        res.append(((x, z), {'nom': 'escalier', 'min': [x - r, 0, z - r], 'max': [x + r, e['haut'], z + r], 'cercle': {'x': x, 'z': z, 'r': r}}))
    return res


def sur_une_chute(donnees, a, b):
    """Vrai si le bord [a, b] d'une eau est une chute (`chutes`, #885) où nappe et bassin se touchent : ni mur, ni bord qui arrête."""
    return any(c['forme'] != 'vanne' and all(retouches.distance_segment(p, c['de'], c['a']) < 0.3 for p in (a, b)) for c in donnees.get('chutes', []))


def obstacles_quais(donnees):
    """(centre, obstacle) du bord de chaque quai (#514) : le relief au pas de 10 m ne suit pas le mur du quai (la mer
    interpolée commence jusqu'à plusieurs mètres au large), si bien qu'on marchait dans l'eau. Une bande fine par côté
    du bassin portuaire, là où outils/blender/ville.py dresse un mur (terre derrière, dans l'extrait), de MARGE_QUAI m
    sur le quai à LARGEUR_QUAI m sur l'eau : le personnage (cercle de 0,35 m) s'arrête à un demi-mètre environ du bord,
    les PNJ et Lou aussi (mêmes obstacles pour leurs trajets). Rien sous le tablier d'un pont (on y passe) ni le long
    d'une rive hors du contour."""
    relief = donnees['relief']
    bassin = max(donnees['bassin'], key=len) if donnees.get('bassin') else None
    if not bassin:
        return []
    zone = (relief['x0'], relief['z0'],
            relief['x0'] + (relief['nx'] - 1) * relief['pas'], relief['z0'] + (relief['nz'] - 1) * relief['pas'])
    res = []
    rives = [(a, b, bassin) for a, b in retouches.aretes(bassin)]
    rives += [(a, b, n['contour']) for n in donnees.get('nappes', []) for a, b in retouches.aretes(n['contour'])]
    for k, ((xa, za), (xb, zb), eau) in enumerate(rives):
        lg = math.hypot(xb - xa, zb - za)
        if lg < 0.2 or sur_une_chute(donnees, (xa, za), (xb, zb)):
            continue
        mx, mz = (xa + xb) / 2, (za + zb) / 2
        if not (zone[0] <= mx <= zone[2] and zone[1] <= mz <= zone[3]):
            continue
        nx, nz = -(zb - za) / lg, (xb - xa) / lg
        # (nx, nz) tourné vers la terre ; si la terre est encore la mer (entrée du port), pas de mur : la mer arrête
        if dans(mx + nx * 1.5, mz + nz * 1.5, eau):
            nx, nz = -nx, -nz
        if altitude(relief, mx + nx * 1.5, mz + nz * 1.5) <= MER_MAX:
            continue
        if donnees.get('contour') and not dans(mx + nx * 1.5, mz + nz * 1.5, donnees['contour']):
            continue
        for (xc, zc), (xd, zd) in hors_des_ponts((xa, za), (xb, zb), donnees.get('ponts', []) + acces_ports(donnees)):
            e = bande(xc, zc, xd, zd, nx, nz, MARGE_QUAI, LARGEUR_QUAI)
            x0, z0, x1, z1 = boite(e)
            res.append((((xc + xd) / 2, (zc + zd) / 2),
                        {'nom': f'quai-{k}', 'min': [x0, -1000, z0], 'max': [x1, SOL_MIN, z1], 'polygone': e}))
    return res


def dessous_des_ponts(donnees):
    """(centre, obstacle) du dessous des ponts où passe un bateau (`dessous: true` d'un pont, #756) : comme une voûte, il arrête la
    caméra, pas les personnages. Chaque arche est ouverte par marches jusqu'à l'intrados (même arc que pont_soigne() de
    blender/ville.py) ; entre deux arches, la pile et le bas des arcs sont pleins."""
    res = []
    for pont in donnees.get('ponts', []) + donnees.get('ponts_decor', []):
        if not pont.get('dessous'):
            continue
        lg, demi = repere_pont(pont)[4], pont['largeur'] / 2
        eau = [k / 2 for k in range(int(lg * 2) + 1) if any(dans(*point_pont(pont, k / 2, 0), b) for b in donnees['bassin'])]
        if not eau:
            continue
        debut, fin, n = eau[0], eau[-1], pont['arches']
        parts = pont.get('portees') or [1] * n
        bords = [debut + (fin - debut) * sum(parts[:a]) / sum(parts) for a in range(n + 1)]
        naissance = pont.get('naissance', 1.0)
        plein = debut
        morceaux = []
        for a in range(n):
            milieu = (bords[a] + bords[a + 1]) / 2
            demi_arche = (bords[a + 1] - bords[a] - pont.get('pile', 3.0)) / 2
            cle = niveau_tablier(pont, milieu) - EPAISSEUR_ARCHE
            marches = [(u, max(SOUS_PILE, naissance + (cle - naissance) * math.sqrt(1 - u ** 2))) for u in OUVERTURES_ARCHE]
            t = [milieu - u * demi_arche for u, _ in marches] + [milieu + u * demi_arche for u, _ in reversed(marches)]
            bas = [b for _, b in marches] + [b for _, b in reversed(marches[:-1])]
            morceaux += [(plein, t[0], SOUS_PILE), *zip(t, t[1:], bas)]
            plein = t[-1]
        morceaux.append((plein, fin, SOUS_PILE))
        for k, (t0, t1, bas) in enumerate(morceaux):
            e = [[round(c, 1) for c in point_pont(pont, t, v)] for t, v in ((t0, -demi), (t1, -demi), (t1, demi), (t0, demi))]
            x0, z0, x1, z1 = boite(e)
            haut = min(niveau_tablier(pont, t0), niveau_tablier(pont, t1)) - EPAISSEUR_TABLIER
            res.append((point_pont(pont, (t0 + t1) / 2, 0),
                        {'nom': f"dessous-{pont['id']}-{k}", 'min': [x0, round(bas, 1), z0], 'max': [x1, round(haut, 1), z1], 'polygone': e, 'suspendu': True}))
    return res


def obstacles_voutes(donnees):
    """(centre, obstacle) des voûtes des monuments où l'on passe dessous (`voutes` de 1880.json, #720), hauteurs depuis le sol."""
    res = []
    for m in donnees.get('monuments', []):
        for v in m.get('voutes', []):
            e = [[round(x, 1), round(z, 1)] for x, z in v['emprise']]
            x0, z0, x1, z1 = boite(e)
            res.append(((sum(p[0] for p in e) / len(e), sum(p[1] for p in e) / len(e)),
                        {'nom': f"voute-{v['id']}", 'min': [x0, v['dessous'], z0], 'max': [x1, v['hauteur'], z1], 'polygone': e}))
    return res


def obstacles_marche(donnees):
    """(centre, obstacle) du marché et du mobilier (marche.json, hauteurs comptées depuis le sol). Boîtes et cercles
    gardent leur bas (0) : le jeu les pose sur le relief (src/logique/camera.js obstaclesPourCamera()). Un polygone
    n'a dans le format que son haut, absolu (-1000 m en bas, comme un bâtiment) : celui d'un étal des halles est
    relevé du sol à son centre (#523), sinon il restait sous le relief de Noailles pour la caméra."""
    chemin = villes.chemin(villes.courante(), 'marche.json')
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
    # Au-delà de la portée d'un i16 (±3 276,7 m), les polygones se comptent depuis le milieu du relief du quartier (#750)
    loin = any(abs(c) > 3276.7 for o in obstacles for pt in o.get('polygone', []) for c in pt)
    ox, oz = ((round(relief[o] + relief['pas'] * (relief[n] // 2)) for o, n in (('x0', 'nx'), ('z0', 'nz'))) if loin else (0, 0))
    morceaux = [b'WTT1', struct.pack('<HH', VERSION_LOIN if loin else VERSION, dm(relief.get('solMin', 0))),
                struct.pack('<dddHH', relief['x0'], relief['z0'], relief['pas'], relief['nx'], relief['nz']),
                struct.pack('<dd', ox, oz) if loin else b'',
                struct.pack(f'<{len(relief["altitudes"])}h', *(dm(a) for a in relief['altitudes'])),
                struct.pack('<I', len(obstacles))]
    for o in obstacles:
        if 'polygone' in o and ('bas' in o or o.get('suspendu')):
            p = o['polygone']
            morceaux.append(struct.pack(f'<BHhh{2 * len(p)}h', 5 if o.get('suspendu') else 6, len(p), dm(o['min'][1] if o.get('suspendu') else o['bas']),
                                        dm(o['max'][1]), *(dm(c) for x, z in p for c in (x - ox, z - oz))))
        elif 'polygone' in o and o['min'][1] > 0:
            p = o['polygone']
            morceaux.append(struct.pack(f'<BHhh{2 * len(p)}h', 4, len(p), dm(o['min'][1]), dm(o['max'][1]),
                                        *(dm(c) for x, z in p for c in (x - ox, z - oz))))
        elif 'polygone' in o:
            p = o['polygone']
            morceaux.append(struct.pack(f'<BHh{2 * len(p)}h', 1, len(p), dm(o['max'][1]),
                                        *(dm(c) for x, z in p for c in (x - ox, z - oz))))
        elif 'cercle' in o:
            c = o['cercle']
            morceaux.append(struct.pack('<B9d', 3, c['x'], c['z'], c['r'], *o['min'], *o['max']))
        else:
            morceaux.append(struct.pack('<B6d', 2, *o['min'], *o['max']))
    return b''.join(morceaux)


def terrains(donnees, quartiers):
    """{ id du quartier : (relief, obstacles) }."""
    relief = donnees['relief']
    tous = (obstacles_batiments(donnees) + obstacles_quais(donnees) + obstacles_marche(donnees)
            + obstacles_ponts(donnees) + obstacles_ports(donnees) + obstacles_contour(donnees) + obstacles_voutes(donnees)
            + obstacles_passages(donnees) + dessous_des_ponts(donnees))
    res = {}
    for q in quartiers:
        obstacles = [o for centre, o in tous if quartier_de(quartiers, *centre) == q['id']]
        x0, z0, x1, z1 = boite(q['polygone'])
        res[q['id']] = (sous_relief(relief, (x0, z0, x1, z1)), obstacles)
    return res


def ecrire_terrains(donnees, quartiers, dossier):
    os.makedirs(dossier, exist_ok=True)
    nom = villes.courante()['nom']
    tailles = {}
    for qid, (relief, obstacles) in terrains(donnees, quartiers).items():
        chemin = os.path.join(dossier, f'{nom}-{qid}.bin')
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
            print(f"{villes.courante()['nom']}-{qid}.bin : {n} obstacles, {taille} octets")
