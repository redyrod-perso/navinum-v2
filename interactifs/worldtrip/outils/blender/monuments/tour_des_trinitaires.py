"""
Tour des Trinitaires de Marseille (#833), rue de la Vieille-Tour, à l'est de la Vieille Charité : base du clocher d'un couvent disparu,
reconstruite vers 1700. Tour carrée de 9,5 m de côté, à peine élargie vers le pied, sans toit : blocage de moellons pris dans un
mortier ocre, chaînes d'angle en calcaire rose de La Couronne, deux cordons, quelques baies étroites.

Emprise : IGN ; hauteur (17 m, sommet plat) : relevé LiDAR HD de l'IGN ; baies, cordons et chaînes : photographie de 2009 (source
`trinitaires-photo` de 1880.json), regardée et non copiée. Aucune image du XIXe siècle trouvée : la tour est dessinée telle qu'aujourd'hui.
Dessin plausible : faces nord et est (aveugles, on n'en a pas d'image) et état du sommet.
"""
import math

import formes as f
import pierre_usee as pu

MOTIF_PIERRES = 14      # moellons d'un bord à l'autre du motif de 3 m


def _semis(i, j):
    """Centre d'un moellon et son tirage ; le motif se répète d'un bord à l'autre."""
    a, b = i % MOTIF_PIERRES, j % MOTIF_PIERRES
    return i + 0.5 + 0.7 * (f._bruit(a, b, 81) - 0.5), j + 0.5 + 0.6 * (f._bruit(a, b, 82) - 0.5), f._bruit(a, b, 83)


def dessin_moellons(x, y):
    """Blocage : moellons inégaux, clairs, noyés dans un mortier plus sombre et plus ocre."""
    u, v = x / 128 * MOTIF_PIERRES, y / 128 * MOTIF_PIERRES
    proches = sorted((math.hypot(u - cx, (v - cy) * 1.25), t) for cx, cy, t in
                     (_semis(math.floor(u) + i, math.floor(v) + j) for i in (-1, 0, 1) for j in (-1, 0, 1)))
    grain = f._bruit(x, y, 84)
    joint = proches[1][0] - proches[0][0] < 0.2 or proches[0][1] < 0.22       # un moellon sur cinq reste sous le mortier
    clarte = 0.85 + 0.06 * grain if joint else 0.92 + 0.08 * proches[0][1] - 0.05 * grain
    return tuple(int(255 * clarte * c) for c in ((1.0, 0.97, 0.9) if joint else (1.0, 0.985, 0.95)))


TEXTURES = {'moellons': dessin_moellons, 'calcaire': pu.dessin_calcaire}

CLAIR, OCRE, SOMBRE = '#efe2c8', '#dcc59c', '#958a75'
ROSE = ('#ecd2c0', '#dcae9b', '#9c8377')        # calcaire de La Couronne
CORDONS = (4.9, 9.8)                            # m au-dessus du sol
CHAINE, ASSISE = (1.15, 0.8), 0.74              # m : longueurs alternées des pierres d'angle, hauteur d'un rang
# (face, part de la largeur depuis la gauche vue du dehors, appui, largeur, hauteur)
BAIES = [('sud', 0.27, 12.6, 0.32, 1.35), ('sud', 0.45, 8.8, 1.05, 2.1), ('sud', 0.53, 3.9, 0.95, 2.0), ('ouest', 0.62, 8.3, 0.28, 1.0)]


class Moellons(pu.Murs):
    def face(self, pts, uvs, ombre=1.0, matiere='moellons'):
        super().face(pts, uvs, ombre, matiere)


def decouper(poly, pas):
    res = []
    for p, q in zip(poly, poly[1:] + poly[:1]):
        n = max(1, round(math.dist(p, q) / pas))
        res += [(p[0] + (q[0] - p[0]) * k / n, p[1] + (q[1] - p[1]) * k / n) for k in range(n)]
    return res


def chaines(a, coins, g, haut, patine):
    """Pierres d'angle, longues et courtes tour à tour, 3 cm devant le blocage."""
    for i in range(4):
        lg = coins.u[i + 1] - coins.u[i]
        for k in range(math.ceil(haut / ASSISE)):
            y0, y1 = g + k * ASSISE, g + min(haut, (k + 1) * ASSISE)
            for bout in (0, 1):
                t = CHAINE[(k + bout) % 2] / lg
                t0, t1 = (0.0, t) if bout == 0 else (1 - t, 1.0)
                pts = [coins.point(i, *p, -0.03) for p in ((t0, y0), (t1, y0), (t1, y1), (t0, y1))]
                a.ajouter('calcaire', [patine(*p) for p in pts], pts, [(0, 1, 2, 3)],
                          [[(t0 * lg / 3, y0 / 3), (t1 * lg / 3, y0 / 3), (t1 * lg / 3, y1 / 3), (t0 * lg / 3, y1 / 3)]])


def construire(a):
    piece = a.monument['pieces'][0]
    coins = f.orienter(piece['emprise'])
    sols = [a.sol(x, z) for x, z in coins]
    g, haut = min(sols), piece['hauteur']
    fruit = [(g - 0.6, 0.42), (g + 7.0, 0.08), (g + haut, 0.0)]
    patine = pu.Patine(a, CLAIR, OCRE, SOMBRE, g, (g + haut,), 91)
    rose = pu.Patine(a, *ROSE, g, (g + haut,), 92)
    rangs = [g - 0.6, g + 1.2, g + 7.0, g + haut] if not a.detail else [g + y for y in (-0.6, 0.5, 1.6, 3.2, CORDONS[0], 7.0, CORDONS[1], 12, 14, 15.8, haut)]
    murs = Moellons(a, decouper(coins, 1.4) if a.detail else coins, fruit, rangs, patine)
    if a.detail:
        for face, part, y, large, h in BAIES:
            i = next(k for k in range(4) if {'sud': f.exterieure(coins[k], coins[(k + 1) % 4])[1] > 0.7,
                                            'ouest': f.exterieure(coins[k], coins[(k + 1) % 4])[0] < -0.7}[face])
            p, q = coins[i], coins[(i + 1) % 4]
            murs.baie(p[0] + (q[0] - p[0]) * part, p[1] + (q[1] - p[1]) * part, g + y, large, h, 0.5)
    murs.dessiner()
    if not a.detail:
        x, z = f.centre(coins)
        f.dessus(a, 'couleurs', patine.unie(x, g + haut, z, 0.9), coins, g + haut)
        return
    pans = murs.visibles
    for y in CORDONS:           # coupés par les baies qu'ils croisent
        murs.visibles = [i for i in pans if not any(b[0] < g + y + 0.24 and g + y < b[0] + b[2] for b in murs.baies.get(i, []))]
        pu.cordon(murs, g + y, 0.09, 0.24)
    murs.visibles = pans
    pu.couronne(murs, g + haut, 0.7, 0.35, 0.8)
    chaines(a, pu.Murs(a, coins, fruit, rangs, rose), g, haut, rose)
