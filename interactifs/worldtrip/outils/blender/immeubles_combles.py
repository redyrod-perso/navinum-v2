"""
Maisons à grands combles (#886) : toits de tuiles plates très hauts, à deux pans, percés de rangs de lucarnes ; façades enduites ou à bois
visibles. Choisies par `'immeubles': 'combles'` de outils/ign/villes.py ; appelées par ville.py (batiment(), decor_leger()).

- **Une seule texture pour deux sortes de façades** (`facade`, 7,2 m × 30 m : trois travées ; rez-de-chaussée, trois étages et pignon de chaque
  sorte, l'une au-dessus de l'autre) : `bois` (poteaux, croix et écharpes, étage en saillie sur la rue) et `enduit` (volets, encadrements).
  La part de façades à bois visibles est `part_bois` (villes.py), tirée maison par maison : toujours la même maison, la même façade.
- **Toit** : un volume par aile. Une emprise en L ou à cour est coupée à ses angles rentrants (`ailes`), chaque aile porte deux pans et ses pignons :
  les murs montent jusqu'au toit, quelle que soit la forme. Au-delà de RAIDE m de profondeur, le haut du toit s'adoucit.
- **Murs mitoyens** : rien contre un voisin aussi haut ; au-dessus d'un voisin plus bas, un mur uni (immeubles_hauts.Voisins).
- **Rue ou cour** (`Rues`) : lucarnes, étages en saillie, débords et pignons dessinés sont pour les côtés qu'on voit d'une rue ou de l'eau ; sur une cour
  fermée, la même façade d'un seul tenant. C'est la moitié du poids de la ville.
- **Lucarnes** : vrais petits volumes, en détaillé.
- `aspect: 'pierre'` (règle `aspects` de 1880.json) : volume simple d'un futur monument, pierre unie, même toit, sans lucarne.
Dessin plausible d'après des photographies de 1865 à 1890, pas le relevé de maisons réelles.
"""
import math

import immeubles_zinc as iz
from formes import MOTIF, _bruit

LARGE, TRAVEES = 7.2, 3                 # m : largeur du motif, et ses travées
T = LARGE / TRAVEES
RDC, ETAGE, PIGNON = 3.6, 2.9, 2.7      # m
HAUT = RDC + 3 * ETAGE + PIGNON
STYLES = ('bois', 'enduit')
TOTAL = HAUT * len(STYLES)
PX, PY = 512, 2048
SAILLIE = 0.3                           # m : avancée des étages à bois visibles sur la rue
RAIDE, DOUX = 7.5, 0.3                  # m de profondeur à forte pente, puis pente du haut du toit
DEBORD, CHUTE = 0.55, 0.3               # m : débord du toit à l'égout, et de combien il descend
LUCARNE, MONTEE = 1.05, 0.8             # m : largeur d'une lucarne, hauteur de sa face
RANGS = (1.2, 3.3, 5.4)                 # m : profondeur des rangs de lucarnes, depuis l'égout
PLATE = 40                              # m : un volume de pierre plus haut (tour de cathédrale) a un toit plat
DECOR_GARNI = 90                        # m : au-delà, les maisons hors de la promenade sont des rectangles aux murs unis
ECART = 3.9                             # m : entre deux lucarnes d'un rang
TUILE_MOYENNE = 0.8                     # clarté moyenne de la texture des tuiles : pour les toits unis, vus de loin
VITRE, CADRE = (112, 124, 132), (232, 226, 212)
POUTRE, GRES = (142, 110, 86), (222, 184, 166)


def _croisee(d, v, bas, haut, demi):
    """Fenêtre à deux vantaux et petits carreaux."""
    if d > demi - 0.05 or d < 0.03 or v < bas + 0.06 or v > haut - 0.06 or abs(v - bas - (haut - bas) * 0.66) < 0.03:
        return CADRE
    return VITRE if abs((v - bas) % 0.45 - 0.02) > 0.02 else (176, 176, 170)


def _pres(x, y, ax, ay, bx, by, e):
    """Vrai si (x, y) est à moins de `e` de la droite (a, b)."""
    return abs((bx - ax) * (y - ay) - (by - ay) * (x - ax)) < e * math.hypot(bx - ax, by - ay)


def dessin_rdc(k, t, h, bois):
    """Rez-de-chaussée enduit sur un socle de pierre : une porte entre deux ouvertures à encadrement de grès."""
    d = abs(t - T / 2)
    if h > RDC - 0.24:
        return POUTRE if bois else (236, 228, 212)
    if k == 1:                            # porte en arc
        arc = h < 2.1 or d * d + (h - 2.1) ** 2
        if d < 0.62 and (h < 2.1 or arc < 0.62 ** 2):
            return (92, 72, 56) if d < 0.03 or (h % 0.7) < 0.05 else (128, 98, 74)
        if d < 0.82 and (h < 2.1 or arc < 0.82 ** 2):
            return GRES
    elif d < 0.95 and 0.85 < h < 2.75:
        if d > 0.8 or h < 1.0 or h > 2.6:
            return GRES
        return _croisee(abs(d - 0.4), h, 1.0, 2.6, 0.4)
    if h < 0.5:
        return (196, 176, 160) if (h % 0.25) > 0.03 else (160, 144, 132)
    return (250, 246, 238)


def dessin_bois(u, h):
    """Un point (m) de la façade à bois visibles."""
    k, t = int(u // T) % TRAVEES, u % T
    if h < RDC:
        return dessin_rdc(k, t, h, True)
    e = min(3, int((h - RDC) // ETAGE))
    v, s, mur = h - RDC - e * ETAGE, t - T / 2, (255, 250, 240)
    d, bord = abs(s), min(t, T - t)
    fin = PIGNON if e == 3 else ETAGE
    if v < 0.2 or v > fin - 0.14 or bord < 0.08:
        return POUTRE
    if e == 3:                            # pignon : une petite fenêtre au milieu, des écharpes de part et d'autre
        if k == 1:
            if d < 0.36 and 0.8 < v < 1.9:
                return _croisee(d, v, 0.8, 1.9, 0.36)
            return POUTRE if 0.36 <= d < 0.52 or 0.66 < v < 0.8 or 1.9 < v < 2.02 else mur
        sens = 1 if k == 0 else -1
        return POUTRE if _pres(s * sens, v, -1.1, 0.2, 0.9, 2.56, 0.08) or abs(v - 1.35) < 0.07 or d < 0.07 else mur
    if d < 0.46 and 0.95 < v < 2.35:
        return _croisee(d, v, 0.95, 2.35, 0.46)
    if 0.46 <= d < 0.61 or 0.81 < v < 0.95 or (d < 0.61 and 2.35 < v < 2.47):
        return POUTRE
    if d < 0.46 and v <= 0.81:            # croix sous l'appui, un étage sur deux
        if (e + k) % 2 == 0 and (_pres(s, v, -0.46, 0.2, 0.46, 0.81, 0.055) or _pres(s, v, 0.46, 0.2, -0.46, 0.81, 0.055)):
            return POUTRE
        return mur
    if (k == 0 and s < 0) or (k == 2 and s > 0) or (e == 1 and k != 1):   # écharpes de l'homme, aux angles du motif
        if v > 0.95 and _pres(d, v, 0.61, 2.76, 1.12, 0.95, 0.07):
            return POUTRE
    return mur


def dessin_enduit(u, h):
    """Un point (m) de la façade enduite : volets de bois, encadrements clairs."""
    k, t = int(u // T) % TRAVEES, u % T
    if h < RDC:
        return dessin_rdc(k, t, h, False)
    e = min(3, int((h - RDC) // ETAGE))
    v, d = h - RDC - e * ETAGE, abs(t - T / 2)
    mur = (255, 251, 243)
    if e == 3:
        if k == 1 and d < 0.48 and 0.75 < v < 1.95:
            return GRES if d > 0.36 or v < 0.87 or v > 1.83 else _croisee(d, v, 0.87, 1.83, 0.36)
        return mur
    if v < 0.1 and e == 0:
        return (238, 230, 214)
    bas, haut = 0.85, 2.45
    if d < 0.48 and bas < v < haut:
        return _croisee(d, v, bas, haut, 0.48)
    if d < 0.58 and bas - 0.12 < v < haut + 0.12:
        return (226, 200, 184)
    if 0.58 <= d < 1.04 and bas < v < haut:                       # volets à lames
        return (104, 122, 108) if d < 0.62 or d > 1.0 or (v % 0.14) < 0.045 else (140, 158, 142)
    return mur


def dessin_facade(u, h):
    """Un point du motif entier, en mètres depuis le bas."""
    return dessin_bois(u, h) if h < HAUT else dessin_enduit(u, h - HAUT)


def image_facade(v, bpy, nom='facade'):
    """Le motif, avec les taches douces d'un enduit patiné (mêmes entrées, mêmes octets)."""
    img = bpy.data.images.new(nom, PX, PY, alpha=False)
    px = [1.0] * (PX * PY * 4)
    for y in range(PY):
        h = (y + 0.5) * TOTAL / PY
        for x in range(PX):
            f = 1 - round(8 * v._taches(x, y, PX)) / 100
            k = (y * PX + x) * 4
            px[k:k + 3] = [(c * f / 255) ** 1.8 for c in dessin_facade((x + 0.5) * LARGE / PX, h)]
    img.pixels = px
    img.file_format = 'PNG'
    img.pack()
    return img


def dessin_tuiles(x, y):
    """Tuiles plates à bout arrondi : rangs de 25 cm (16 px) décalés d'une demi-tuile, tuiles de 25 cm plus ou moins cuites."""
    rang = y // 16
    u = x + (8 if rang % 2 else 0)
    col, t, w = (u // 16) % 8, u % 16, y % 16
    if w > 15 - (abs(t - 7.5) / 7.5) ** 2 * 5 or t == 0:      # joint et bout arrondi, dans l'ombre du rang du dessus
        return (132, 116, 108)
    c = 214 + int(34 * _bruit(col, rang, 5)) - (18 if w < 3 else 0)
    return (c, c, c)


class Rues:
    """Tout ce qu'on atteint sans traverser de maison depuis le départ du plan, eau comprise, par cases de PAS m : rues, places, rivière, mais pas les cours fermées."""
    PAS = 1.5

    def __init__(self, v, emprises):
        bouches, pile = set(), [self.case(v.PLAN['depart']['x'], v.PLAN['depart']['z'])]
        for e in emprises:
            (i0, j0), (i1, j1) = self.case(min(p[0] for p in e), min(p[1] for p in e)), self.case(max(p[0] for p in e), max(p[1] for p in e))
            bouches.update((i, j) for i in range(i0, i1 + 1) for j in range(j0, j1 + 1) if v.terrain.dans(*self.centre(i, j), e))
        self.cases = set(pile)
        while pile:
            i, j = pile.pop()
            for c in ((i + 1, j), (i - 1, j), (i, j + 1), (i, j - 1)):
                if c not in self.cases and c not in bouches and v.dans_contour(*self.centre(*c)):
                    self.cases.add(c)
                    pile.append(c)

    def case(self, x, z):
        return math.floor(x / self.PAS), math.floor(z / self.PAS)

    def centre(self, i, j):
        return (i + 0.5) * self.PAS, (j + 0.5) * self.PAS

    def borde(self, a, b):
        """Vrai si le côté a → b (l'intérieur à sa droite) donne sur la rue."""
        lg = math.dist(a, b) or 1
        nx, nz = -(b[1] - a[1]) / lg * 1.6, (b[0] - a[0]) / lg * 1.6
        return any(self.case(a[0] + (b[0] - a[0]) * t + nx, a[1] + (b[1] - a[1]) * t + nz) in self.cases for t in (0.2, 0.5, 0.8))


# ---------- géométrie ----------

def aire(poly):
    return sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(poly, poly[1:] + poly[:1])) / 2


def boite_orientee(poly):
    """(aire, direction du grand côté, grand côté, petit côté) du plus petit rectangle qui contient `poly`, parallèle à l'un de ses côtés."""
    mieux = None
    for a, b in zip(poly, poly[1:] + poly[:1]):
        lg = math.dist(a, b)
        if lg < 1:
            continue
        ux, uz = (b[0] - a[0]) / lg, (b[1] - a[1]) / lg
        us, vs = [x * ux + z * uz for x, z in poly], [z * ux - x * uz for x, z in poly]
        l, w = max(us) - min(us), max(vs) - min(vs)
        if mieux is None or l * w < mieux[0] - 1e-6:
            mieux = (l * w, (ux, uz), l, w) if l >= w else (l * w, (-uz, ux), w, l)
    return mieux


def rectangle(poly):
    """Rectangle de même aire, de même centre et de même direction que `poly` (aire négative)."""
    surface, (ux, uz), l, w = boite_orientee(poly)
    k = math.sqrt(abs(aire(poly)) / surface) / 2
    us, vs = [x * ux + z * uz for x, z in poly], [z * ux - x * uz for x, z in poly]
    u, s = (min(us) + max(us)) / 2, (min(vs) + max(vs)) / 2
    return [((u + i * l * k) * ux - (s + j * w * k) * uz, (u + i * l * k) * uz + (s + j * w * k) * ux) for i, j in ((-1, -1), (-1, 1), (1, 1), (1, -1))]


def remplissage(poly):
    b = boite_orientee(poly)
    return abs(aire(poly)) / b[0] if b and b[0] else 1.0


def _coupes(poly):
    """Les deux morceaux de `poly` (aire négative) pour chaque coupe qui prolonge un côté depuis un angle rentrant."""
    n = len(poly)
    for i in range(n):
        p, o, q = poly[i - 1], poly[i], poly[(i + 1) % n]
        if (o[0] - p[0]) * (q[1] - o[1]) - (o[1] - p[1]) * (q[0] - o[0]) <= 1e-6:
            continue                       # angle saillant
        for dx, dz in ((o[0] - p[0], o[1] - p[1]), (o[0] - q[0], o[1] - q[1])):
            lg = math.hypot(dx, dz)
            if lg < 0.5:
                continue
            dx, dz, proche = dx / lg, dz / lg, None
            for j in range(n):
                k = (j + 1) % n
                if i in (j, k):
                    continue
                (ax, az), (bx, bz) = poly[j], poly[k]
                det = (bx - ax) * dz - (bz - az) * dx
                if abs(det) < 1e-9:
                    continue
                t = ((bx - ax) * (az - o[1]) - (bz - az) * (ax - o[0])) / det
                s = (dx * (az - o[1]) - dz * (ax - o[0])) / det
                if t > 0.3 and -1e-6 <= s <= 1 + 1e-6 and (proche is None or t < proche[0]):
                    proche = (t, j)
            if proche:
                t, j = proche
                c = (o[0] + dx * t, o[1] + dz * t)
                un, m = [o], (i + 1) % n
                while m != (j + 1) % n:
                    un.append(poly[m])
                    m = (m + 1) % n
                un.append(c)
                deux = [o, c]
                while m != i:
                    deux.append(poly[m])
                    m = (m + 1) % n
                yield tuple([x for y, x in enumerate(r) if math.dist(x, r[y - 1]) > 0.05] for r in (un, deux))


def ailes(poly, reste=3):
    """Emprise coupée en ailes presque rectangulaires, à ses angles rentrants."""
    r = remplissage(poly)
    if reste == 0 or r > 0.84 or abs(aire(poly)) < 50:
        return [poly]
    mieux, note = None, r + 0.04
    for un, deux in _coupes(poly):
        if min(len(un), len(deux)) < 3 or min(-aire(un), -aire(deux)) < 14:
            continue
        s = (aire(un) * remplissage(un) + aire(deux) * remplissage(deux)) / aire(poly)
        if s > note:
            mieux, note = (un, deux), s
    return ailes(mieux[0], reste - 1) + ailes(mieux[1], reste - 1) if mieux else [poly]


def sur_un_cote(a, b, poly):
    """Numéro du côté de `poly` qui porte le segment a → b, ou None (coupe entre deux ailes)."""
    m = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
    for k, (p, q) in enumerate(zip(poly, poly[1:] + poly[:1])):
        lg = math.dist(p, q)
        if lg < 0.01:
            continue
        ux, uz = (q[0] - p[0]) / lg, (q[1] - p[1]) / lg
        if all(abs((c[0] - p[0]) * uz - (c[1] - p[1]) * ux) < 0.06 for c in (a, b)) and -0.06 < (m[0] - p[0]) * ux + (m[1] - p[1]) * uz < lg + 0.06:
            return k
    return None


class Comble:
    """Toit à deux pans d'une aile : hauteur au-dessus de l'égout en tout point, d'après la distance au plus proche des deux égouts."""

    def __init__(self, poly, u, pente):
        self.u, self.n, self.pente = u, (-u[1], u[0]), pente
        s = [self.s(p) for p in poly]
        self.s0, self.s1 = min(s), max(s)
        self.doux = DOUX
        self.demi = (self.s1 - self.s0) / 2
        self.plis = [self.s0 + self.demi] if self.demi <= RAIDE else [self.s0 + RAIDE, self.s0 + self.demi, self.s1 - RAIDE]

    def s(self, p):
        return p[0] * self.n[0] + p[1] * self.n[1]

    def l(self, p):
        return p[0] * self.u[0] + p[1] * self.u[1]

    def point(self, l, s):
        return (l * self.u[0] + s * self.n[0], l * self.u[1] + s * self.n[1])

    def h(self, p):
        d = max(0.0, min(self.s(p) - self.s0, self.s1 - self.s(p)))
        return min(d, RAIDE) * self.pente + max(0.0, d - RAIDE) * self.doux

    def profil(self, a, b):
        """Points du mur a → b où le toit change de pente, bouts compris."""
        sa, sb = self.s(a), self.s(b)
        ts = sorted((m - sa) / (sb - sa) for m in self.plis if abs(sb - sa) > 1e-6 and 0.001 < (m - sa) / (sb - sa) < 0.999)
        return [a] + [(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t) for t in ts] + [b]

    def bandes(self):
        bornes = [self.s0 - 1, *self.plis, self.s1 + 1]
        return list(zip(bornes, bornes[1:]))


def couper(poly, f):
    """Partie de `poly` (points de n'importe quelle dimension) où f(p) ≥ 0."""
    res = []
    for p, q in zip(poly, poly[1:] + poly[:1]):
        d, e = f(p), f(q)
        if d >= 0:
            res.append(p)
        if (d > 1e-9 and e < -1e-9) or (d < -1e-9 and e > 1e-9):
            t = d / (d - e)
            res.append(tuple(a + (b - a) * t for a, b in zip(p, q)))
    return res


def comble(aile, expose, graine, haut_mur):
    """Le toit d'une aile : faîtage le long de la rue (égout sur rue), parfois en travers (pignon sur rue). `expose(a, b)` : côté sur l'air libre."""
    _, (ux, uz), grand, petit = boite_orientee(aile)
    vers = [0.0, 0.0]                      # longueur de façade sur rue, le long du grand côté puis du petit
    for a, b in zip(aile, aile[1:] + aile[:1]):
        if expose(a, b):
            vers[0 if abs((b[0] - a[0]) * ux + (b[1] - a[1]) * uz) > 0.7 * math.dist(a, b) else 1] += math.dist(a, b)
    travers = vers[1] > vers[0] + 1 and grand < 15     # la rue passe au petit côté : le faîtage la suit
    if graine % 4 == 0 and grand < 13:                 # une maison sur quatre montre son pignon
        travers = not travers
    u = (-uz, ux) if travers else (ux, uz)
    demi = (grand if travers else petit) / 2
    pente = min(1.25 + (graine % 5) * 0.06, (haut_mur * 0.9 + 1.5) / max(1.0, min(demi, RAIDE)))
    return Comble(aile, u, pente)


def toiture(v, lots, cle, aile, c, haut, tuile, detail, exposes):
    """Pans, et débords aux égouts des côtés `exposes`."""
    teinte = tuile if detail else tuple(x * TUILE_MOYENNE for x in tuile[:3]) + (1.0,)

    def pan(pts, dessus=True):
        uv = [[(c.l((x, z)) / MOTIF, min(c.s((x, z)) - c.s0, c.s1 - c.s((x, z))) * math.hypot(1, c.pente) / MOTIF) for x, _, z in pts]]
        face = tuple(range(len(pts)))
        normale = sum(a[0] * b[2] - b[0] * a[2] for a, b in zip(pts, pts[1:] + pts[:1]))
        if (normale < 0) != dessus:
            face, uv = face[::-1], [uv[0][::-1]]
        lots.ajouter(cle, 'tuiles' if detail and dessus else 'couleurs', teinte if dessus else v.rgb('#8a7a66'), pts, [face], uv if detail and dessus else None)
    for s0, s1 in c.bandes():
        p = couper(couper([tuple(q) for q in aile], lambda q: c.s(q) - s0), lambda q: s1 - c.s(q))
        if len(p) >= 3 and abs(aire(p)) > 0.05:
            pan([(x, haut + c.h((x, z)), z) for x, z in p])
    if not detail:
        return
    for a, b in exposes:
        lg = math.dist(a, b)
        if lg < 1:
            continue
        nx, nz = -(b[1] - a[1]) / lg, (b[0] - a[0]) / lg
        le_long = abs((b[0] - a[0]) * c.u[0] + (b[1] - a[1]) * c.u[1]) / lg
        if le_long > 0.9:
            ha, hb = haut + c.h(a), haut + c.h(b)
            s = [(a[0], ha, a[1]), (b[0], hb, b[1]), (b[0] + nx * DEBORD, hb - CHUTE, b[1] + nz * DEBORD), (a[0] + nx * DEBORD, ha - CHUTE, a[1] + nz * DEBORD)]
            pan(s)
            pan(s, False)


def lucarnes(v, lots, cle, aile, c, haut, tuile, graine, exposes):
    """Rangs de petites lucarnes à toit en appentis, sur les pans qui descendent vers une rue ; le rang du haut est parfois un long grenier ouvert."""
    n = 0
    ls = [c.l(p) for p in aile]
    l0, l1 = min(ls), max(ls)
    sombre, bois, tuile = v.rgb('#4a4038'), v.rgb('#8d7660'), tuple(x * TUILE_MOYENNE for x in tuile[:3]) + (1.0,)
    for cote, s_egout in ((1, c.s0), (-1, c.s1)):
        if not any(abs(c.s(a) - s_egout) < 1 and abs(c.s(b) - s_egout) < 1 and math.dist(a, b) > 2.5 for a, b in exposes):
            continue
        rangs = [d for d in RANGS if d + 1.5 < min(c.demi, RAIDE)]
        for r, d in enumerate(rangs):
            ouvert = r == len(rangs) - 1 and graine % 3 == 0 and l1 - l0 > 6
            large = min(3.4, (l1 - l0) * 0.45) if ouvert else LUCARNE
            nombre = 1 if ouvert else min(6, max(1, round((l1 - l0 - 1.2) / ECART) - r % 2))
            fond = d + MONTEE / (c.pente - 0.45)
            for k in range(nombre):
                l = l0 + (l1 - l0) * (k + 0.5) / nombre
                coins = [c.point(l + e * (large / 2 + 0.25), s_egout + cote * p) for e in (-1, 1) for p in (d - 0.1, fond + 0.2)]
                if not all(v.terrain.dans(x, z, aile) for x, z in coins):
                    continue
                y0, y1 = haut + d * c.pente, haut + fond * c.pente
                (ax, az), (bx, bz) = (c.point(l + e * large / 2 * cote, s_egout + cote * d) for e in (1, -1))
                (fx, fz), (gx, gz) = (c.point(l + e * large / 2 * cote, s_egout + cote * fond) for e in (1, -1))
                av = (c.n[0] * -cote * 0.18, c.n[1] * -cote * 0.18)   # petit auvent
                h = y0 + MONTEE
                if r and not ouvert:       # rangs du haut : une petite ouverture triangulaire
                    (mx, mz), (px, pz) = c.point(l, s_egout + cote * (d - 0.1)), c.point(l, s_egout + cote * (d + (MONTEE + 0.1) / c.pente))
                    for teinte, t in ((sombre, [(ax, y0, az), (bx, y0, bz), (mx, h + 0.1, mz)]), (tuile, [(bx, y0, bz), (px, h + 0.1, pz), (mx, h + 0.1, mz)]),
                                      (tuile, [(px, h + 0.1, pz), (ax, y0, az), (mx, h + 0.1, mz)])):
                        lots.ajouter(cle, 'couleurs', teinte, t, [(0, 1, 2)])
                    n += 1
                    continue
                lots.ajouter(cle, 'couleurs', sombre, [(ax, y0, az), (bx, y0, bz), (bx, h, bz), (ax, h, az)], [(0, 1, 2, 3)])
                lots.ajouter(cle, 'couleurs', tuile, [(ax + av[0], h - 0.06, az + av[1]), (bx + av[0], h - 0.06, bz + av[1]), (gx, y1, gz), (fx, y1, fz)], [(0, 1, 2, 3)])
                lots.ajouter(cle, 'couleurs', bois, [(bx, y0, bz), (gx, y1, gz), (bx, h, bz)], [(0, 1, 2)])
                lots.ajouter(cle, 'couleurs', bois, [(fx, y1, fz), (ax, y0, az), (ax, h, az)], [(0, 1, 2)])
                n += 1
    return n


def en_saillie(poly, libres):
    """Emprise des étages, avancés de SAILLIE m sur leurs côtés libres ; None si elle se replie."""
    n, ns = len(poly), []
    for a, b in zip(poly, poly[1:] + poly[:1]):
        lg = math.dist(a, b) or 1
        ns.append((-(b[1] - a[1]) / lg, (b[0] - a[0]) / lg))
    res = []
    for i, (x, z) in enumerate(poly):
        cotes = [ns[j] for j in (i - 1, i) if libres[j % n]]
        if len(cotes) == 2:
            mx, mz = cotes[0][0] + cotes[1][0], cotes[0][1] + cotes[1][1]
            lg = math.hypot(mx, mz) or 1
            k = SAILLIE / max(0.5, (mx * cotes[0][0] + mz * cotes[0][1]) / lg) / lg
            x, z = x + mx * k, z + mz * k
        elif cotes:
            x, z = x + cotes[0][0] * SAILLIE, z + cotes[0][1] * SAILLIE
        res.append((x, z))
    droit = all((b[0] - a[0]) * (d[0] - c[0]) + (b[1] - a[1]) * (d[1] - c[1]) > 0 for a, b, c, d in zip(poly, poly[1:] + poly[:1], res, res[1:] + res[:1]))
    return res if droit and not iz.se_replie(res) else None


def bandes(haut):
    """[(bas, haut)] du motif pour un mur de `haut` m : rez-de-chaussée puis étages."""
    n = max(0, round((haut - RDC) / ETAGE))
    return [(0.0, RDC)] + ([(RDC, RDC + n * ETAGE)] if 0 < n <= 3 else
                           [(RDC, RDC + 3 * ETAGE)] + ([(RDC + (6 - n) * ETAGE, RDC + 3 * ETAGE)] if n <= 6 else [(RDC, RDC + 3 * ETAGE)]) if n else [])


def sorte(v, graine, pierre=False):
    """'bois' ou 'enduit', tiré maison par maison."""
    return 'bois' if not pierre and (graine * 7919 % 1000) / 1000 < v.VILLE.get('part_bois', 0.5) else 'enduit'


def couleur(v, graine, style, f=1.0):
    teintes = v.VILLE.get('facades_bois', v.FACADES) if style == 'bois' else v.FACADES
    return v.rgb(teintes[graine % len(teintes)], f)


def maison(v, lots, cle, poly, bas, haut, graine, detail, tuile, voisins, rues, soi, pierre=False):
    """Dessine une maison. `v` : le module ville.py ; `poly` : emprise d'aire négative ; `bas` : sol, `haut` : égout (m) ; `soi` : son emprise
    d'origine. Rend le nombre de lucarnes."""
    n = len(poly)
    style = sorte(v, graine, pierre)
    mur_ = v.rgb(v.PIERRE, 1.2) if pierre else couleur(v, graine, style, 0.95 + (graine % 7) / 90)
    uni = tuple(x * (0.92 if pierre else 0.8 if style == 'bois' else 0.87) for x in mur_[:3]) + (1.0,)   # la façade détaillée, en moyenne
    v0 = HAUT * STYLES.index(style)
    caches = [voisins.cache(a, b, soi) for a, b in zip(poly, poly[1:] + poly[:1])]
    libres = [c is None or c < bas + 2 for c in caches]
    sur_rue = [l and rues.borde(a, b) for l, a, b in zip(libres, poly, poly[1:] + poly[:1])]
    depart = (graine % TRAVEES) / TRAVEES
    lignes = bandes(haut - bas)
    ech = (haut - bas) / sum(b - a for a, b in lignes)

    def quad(a, b, y0, y1, matiere, teinte, uv=None):
        lots.ajouter(cle, matiere, teinte, [(a[0], y0, a[1]), (b[0], y0, b[1]), (b[0], y1, b[1]), (a[0], y1, a[1])], [(0, 1, 2, 3)], [uv] if uv else None)

    etages = poly
    if detail and style == 'bois' and len(lignes) > 1:
        etages = en_saillie(poly, sur_rue) or poly
    plancher = bas + RDC * ech if etages is not poly else bas
    for k in range(n):
        l = (k + 1) % n
        a, b, c, d = poly[k], poly[l], etages[k], etages[l]
        if not libres[k]:
            if caches[k] < haut - 0.3:     # mur uni au-dessus du voisin
                quad(c, d, caches[k] - 0.4, haut, 'couleurs', uni)
            continue
        if etages is not poly and sur_rue[k]:             # dessous de la saillie (il mord un peu sur les murs : pas de jour entre deux maillages), et ses joues contre les voisins
            lots.ajouter(cle, 'couleurs', v.rgb('#6f5644'), [(p[0], plancher - 0.02, p[1]) for p in (
                [1.1 * i - 0.1 * j for i, j in zip(a, c)], [1.1 * i - 0.1 * j for i, j in zip(b, d)], d, c)], [(3, 2, 1, 0)])
            for libre, p, q in ((sur_rue[k - 1], a, c), (sur_rue[l], d, b)):
                if not libre:
                    quad(p, q, plancher, haut, 'couleurs', uni)
        lg = math.dist(a, b)
        if not detail or (lg < 1 and etages is poly):
            quad(a, b, bas - 0.6, haut, 'couleurs', uni)
            continue
        if pierre:
            quad(a, b, bas - 0.6, haut, 'pierre', mur_, [(0, 0), (lg / MOTIF, 0), (lg / MOTIF, (haut - bas) / MOTIF), (0, (haut - bas) / MOTIF)])
            continue
        u = max(1, round(lg / T)) / TRAVEES if lg > 1.6 else 0.05
        u0, y0 = (depart if lg > 1.6 else 0.0), bas
        if not sur_rue[k]:                 # sur une cour : les étages, d'un seul tenant
            m = min(3, max(1, round((haut - bas) / ETAGE)))
            w0, w1 = (v0 + RDC) / TOTAL, (v0 + RDC + m * ETAGE) / TOTAL
            quad(c, d, bas - 0.3, haut, 'facade', mur_, [(u0, w0), (u0 + u, w0), (u0 + u, w1), (u0, w1)])
            continue
        for b0, b1 in lignes if etages is not poly or len(lignes) == 1 else [(0.0, lignes[1][1]), *lignes[2:]]:   # d'un seul tenant sans saillie
            y1 = y0 + (b1 - b0) * ech
            p, q = (a, b) if y0 == bas else (c, d)
            w0, w1 = (v0 + b0) / TOTAL, (v0 + b1) / TOTAL
            quad(p, q, y0 - (0.6 if y0 == bas else 0.04 if etages is not poly else 0), y1, 'facade', mur_, [(u0, w0), (u0 + u, w0), (u0 + u, w1), (u0, w1)])
            y0 = y1

    def expose(a, b):
        k = sur_un_cote(a, b, etages)
        return k is not None and sur_rue[k]
    nombre = 0
    for j, aile in enumerate(ailes(etages, 3 if detail else 1)):
        c = comble(aile, expose, graine + j, haut - bas)
        if pierre and haut - bas > PLATE:
            c.pente = c.doux = 0.0
        exposes = [(a, b) for a, b in zip(aile, aile[1:] + aile[:1]) if expose(a, b)]
        toiture(v, lots, cle, aile, c, haut, tuile, detail, exposes)
        for a, b in zip(aile, aile[1:] + aile[:1]):   # murs montés jusqu'au toit
            pts = [(p[0], p[1], c.h(p)) for p in c.profil(a, b)]
            if max(p[2] for p in pts) < (0.05 if (a, b) in exposes else 0.6 if detail else 1.2):   # fente cachée par le voisin ou par l'autre aile
                continue
            mur = [(a[0], a[1], 0.0), (b[0], b[1], 0.0)] + pts[::-1]
            mur = [p for i, p in enumerate(mur) if math.dist(p, mur[i - 1]) > 0.01]
            if len(mur) < 3:
                continue
            if detail and not pierre and (a, b) in exposes and max(p[2] for p in pts) > 1.5:
                pignon(lots, cle, mur, haut, mur_, v0, a, b, max(pts, key=lambda p: p[2]))
            else:
                lots.ajouter(cle, 'couleurs', uni, [(x, haut + h, z) for x, z, h in mur], [tuple(range(len(mur)))])
        if detail and not pierre:
            nombre += lucarnes(v, lots, cle, aile, c, haut, tuile, graine + j, exposes)
    if detail and not pierre and graine % 5 < 3:
        cheminee(v, lots, cle, etages, haut, graine)
    return nombre


def pignon(lots, cle, mur, haut, teinte, v0, a, b, sommet):
    """Pignon sur l'air libre : la bande « pignon » du motif, étage par étage, une fenêtre sous le faîte."""
    lg = math.dist(a, b)
    ux, uz = (b[0] - a[0]) / lg, (b[1] - a[1]) / lg
    milieu = (sommet[0] - a[0]) * ux + (sommet[1] - a[1]) * uz
    bas_, h = (v0 + RDC + 3 * ETAGE) / TOTAL, 0.0
    while h < sommet[2] - 0.05:
        p = couper(couper(mur, lambda q, h=h: q[2] - h), lambda q, h=h: h + PIGNON - q[2])
        if len(p) >= 3:
            uv = [(((x - a[0]) * ux + (z - a[1]) * uz - milieu) / LARGE + 0.5, bas_ + min(1.0, max(0.0, (y - h) / PIGNON)) * PIGNON / TOTAL) for x, z, y in p]
            lots.ajouter(cle, 'facade', teinte, [(x, haut + y, z) for x, z, y in p], [tuple(range(len(p)))], [uv])
        h += PIGNON


def cheminee(v, lots, cle, poly, haut, graine):
    """Une souche haute et étroite, en brique enduite, qui dépasse du toit."""
    cx, cz = v.terrain.centre(poly)
    lg, k = max((math.dist(p, poly[(i + 1) % len(poly)]), i) for i, p in enumerate(poly))
    a, b = poly[k], poly[(k + 1) % len(poly)]
    ux, uz = (b[0] - a[0]) / lg, (b[1] - a[1]) / lg
    w = v.largeur_min(poly)
    if w < 5 or not v.terrain.dans(cx, cz, poly):
        return
    t = ((graine % 5) / 4 - 0.5) * lg * 0.4
    x, z = cx + ux * t, cz + uz * t
    if not v.terrain.dans(x, z, poly):
        x, z = cx, cz
    y1 = haut + min(w / 2, RAIDE) * 1.35 + 1.5
    s = [(x + i * 0.62 * ux - j * 0.42 * uz, z + i * 0.62 * uz + j * 0.42 * ux) for i, j in ((-1, -1), (-1, 1), (1, 1), (1, -1))]
    lots.ajouter(cle, 'couleurs', v.rgb('#b0917a'), [(p, haut + 2, q) for p, q in s] + [(p, y1, q) for p, q in s],
                 [(i, (i + 1) % 4, 4 + (i + 1) % 4, 4 + i) for i in range(4)] + [(4, 5, 6, 7)])


def decor(v, lots, cle, poly, sol, bas, haut, graine, teinte, tuile, detail):
    """Maison hors de la promenade : de `bas` (dans le sol) à l'égout `haut`, ses côtés que l'on peut voir, et un comble d'un seul volume."""
    loin = min(v.terrain.distance_ligne(p, v.CONTOUR + v.CONTOUR[:1])[0] for p in poly) >= DECOR_GARNI
    if loin and remplissage(poly) > 0.6:
        poly = rectangle(poly)
    style = sorte(v, graine)
    mur_ = couleur(v, graine, style, teinte)
    uni = tuple(x * (0.8 if style == 'bois' else 0.87) for x in mur_[:3]) + (1.0,)
    lignes, v0 = bandes(haut - sol), HAUT * STYLES.index(style)
    w0, w1 = v0 / TOTAL, (v0 + lignes[min(len(lignes), 2) - 1][1]) / TOTAL
    c = comble(poly, lambda a, b: True, graine, haut - sol)
    if min(c.demi, RAIDE) < 1.5 or remplissage(poly) < 0.55:
        c.pente = c.doux = 0.0
    garni = detail and not loin
    for k in range(len(poly)):
        a, b = poly[k], poly[(k + 1) % len(poly)]
        if v.cote_vu(poly, k):
            u = max(1, round(math.dist(a, b) / T)) / TRAVEES if math.dist(a, b) > 1.6 else 0.05
            pied = w0 - (w1 - w0) * (sol - bas) / (haut - sol)     # sous terre, le motif continue vers le bas
            lots.ajouter(cle, 'facade' if garni else 'couleurs', mur_ if garni else uni, [(a[0], bas, a[1]), (b[0], bas, b[1]), (b[0], haut, b[1]), (a[0], haut, a[1])],
                         [(0, 1, 2, 3)], [[(0, pied), (u, pied), (u, w1), (0, w1)]] if garni else None)
        pts = [(p[0], haut + c.h(p), p[1]) for p in c.profil(a, b)]
        if c.pente and max(p[1] for p in pts) > haut + 0.3:
            s = [(a[0], haut, a[1]), (b[0], haut, b[1])] + [p for p in pts[::-1] if p[1] > haut + 0.01]
            lots.ajouter(cle, 'couleurs', uni, s, [tuple(range(len(s)))])
    toiture(v, lots, cle, poly, c, haut, tuile, False, [])
