"""
Maçonnerie médiévale vue de près (#719) : ce que partagent les monuments détaillés en gros murs de pierre, tours et enceintes.

- `contour(...)` : plan d'une tour, côtés droits et tourelles rondes engagées dans ses angles ;
- `Murs` : murs élevés sur ce plan, fruit au pied, baies vraiment creusées (tableaux et fond), pierre patinée ;
- `volume` : petit volume de la même pierre ; `couronne` : haut de mur ouvert sur le ciel ;
- `cordon`, `consoles` : moulure et corbeaux à trois ressauts, dont une part est tombée si on le demande ; `bandeau` : les mêmes, de loin ;
- `patine` : couleur d'un point de la pierre (taches, coulures sous les saillies, pied humide), en dégradé d'un sommet à l'autre ;
- `dessin_calcaire` : petit appareil irrégulier, un motif de 3 m ; `MOYENNE` : sa clarté, pour que la version allégée ait la
  même couleur que la vraie.

Même entrée, même dessin : aucun tirage qui ne vienne d'une graine. Python pur, testable sans Blender.
"""
import math
import random

import formes as f

TEINTES = ('#fbf4e4', '#e8d6b4', '#9a9384')     # calcaire clair, taches ocre, salissures : même pierre d'un monument à l'autre
MOTIF = 3.0         # m couverts par la texture (8 assises de 37 cm)
_RANGS = []
for _r in range(8):
    _tirage, _x, _coupes = random.Random(f'assise-{_r}'), 0, []
    while _x < 108:
        _coupes.append(_x)
        _x += _tirage.randint(15, 27)
    _RANGS.append((_tirage.randint(0, 127), _coupes + [128]))


def dessin_calcaire(x, y):
    """Pierre de taille usée : assises de 37 cm, blocs inégaux, joints creux, arête du haut claire, quelques blocs rongés."""
    rang, dy = y // 16, y % 16
    decalage, coupes = _RANGS[rang]
    dx = (x + decalage) % 128
    k = next(i for i in range(len(coupes) - 1) if dx < coupes[i + 1])
    n = f._bruit(k, rang, 61)
    creux = f._bruit(x // 3, y // 2, 62)
    if dy == 15 or dx == coupes[k]:
        v = 0.76 + 0.12 * creux
    else:
        v = 0.915 + 0.045 * n + 0.06 * (f._bruit(x, y, 63) - 0.5)
        v += 0.05 if dy == 0 else -0.05 if dy == 14 else 0
        if n < 0.2:                         # bloc rongé par le sel
            v -= 0.045 * creux
    ocre = 0.035 * f._bruit(k, rang, 64)
    return tuple(max(0, min(255, int(255 * v * c))) for c in (1.0, 0.985 - ocre / 2, 0.95 - ocre))


def _moyenne():
    """Clarté moyenne du motif, comptée comme le fait la carte graphique (lumière linéaire), grain de ville.py compris."""
    res = []
    for c in range(3):
        total = sum((dessin_calcaire(x, y)[c] / 255 * 0.947) ** 2.2 for x in range(0, 128, 3) for y in range(0, 128, 3))
        res.append((total / 43 ** 2) ** (1 / 2.2))
    return tuple(res)


MOYENNE = _moyenne()


def _flou(x, y, z, graine):
    """Bruit lissé à trois dimensions, entre 0 et 1, au pas de 1."""
    i, j, k = math.floor(x), math.floor(y), math.floor(z)
    a, b, c = (t * t * (3 - 2 * t) for t in (x - i, y - j, z - k))
    v = 0.0
    for di, pi in ((0, 1 - a), (1, a)):
        for dj, pj in ((0, 1 - b), (1, b)):
            for dk, pk in ((0, 1 - c), (1, c)):
                v += pi * pj * pk * f._bruit(i + di + 57 * (k + dk), j + dj, graine)
    return v


def melange(a, b, t):
    return tuple(p + (q - p) * t for p, q in zip(a, b))


class Patine:
    """Couleur de la pierre en un point. `pied` : hauteur du sol ; `saillies` : hauteurs sous lesquelles l'eau coule en traînées."""

    def __init__(self, a, clair, ocre, sombre, pied, saillies=(), graine=0):
        self.clair, self.ocre, self.sombre = (a.rgb(c)[:3] for c in (clair, ocre, sombre))
        self.pied, self.saillies, self.graine = pied, saillies, graine
        self.k = (1.0, 1.0, 1.0) if a.detail else tuple(0.92 * v for v in MOYENNE)     # et 8 % pour les coulures, baies et joints qu'on ne dessine pas
        self.lisse = not a.detail

    def __call__(self, x, y, z, ombre=1.0):
        g = self.graine
        t = max(0.0, _flou(x / 4.2, y / 5.0, z / 4.2, g) - 0.32) * 1.7
        c = melange(self.clair, self.ocre, min(1, t))
        gris = max(0.0, _flou(x / 2.6, y / 3.4, z / 2.6, g + 1) - 0.5) * 1.7
        for h in self.saillies:
            d = h - y
            if d >= -0.05:
                # Traînées : serrées le long du mur, longues en hauteur, plus rares quand on descend
                gris += (0.0 if self.lisse else 1.3) * max(0.0, _flou(x / 0.7, y / 9, z / 0.7, g + 2) - 0.38) * math.exp(-d / 3.0)
        c = melange(c, self.sombre, min(0.8, gris))
        humide = max(0.0, 1 - max(0.0, y - self.pied + 0.4) / 1.8)
        c = melange(c, tuple(v * 0.8 for v in self.sombre), 0.55 * humide)
        return tuple(min(1.0, v * ombre * k) for v, k in zip(c, self.k)) + (1.0,)

    def unie(self, x, y, z, ombre=1.0):
        """Même pierre pour une face sans texture : assombrie comme l'aurait fait le motif."""
        c = self(x, y, z, ombre)
        return c if self.lisse else tuple(v * k for v, k in zip(c, MOYENNE)) + (1.0,)


# ---------- plan ----------

def _croise(p, q, o, r):
    """Points où la droite p → q coupe le cercle (o, r), dans le sens de p vers q."""
    lg = math.dist(p, q)
    ux, uz = (q[0] - p[0]) / lg, (q[1] - p[1]) / lg
    t = (o[0] - p[0]) * ux + (o[1] - p[1]) * uz
    h = math.dist((p[0] + ux * t, p[1] + uz * t), o)
    demi = math.sqrt(max(0.0, r * r - h * h))
    return [(p[0] + ux * s, p[1] + uz * s) for s in (t - demi, t + demi)]


def contour(angles, pas_droit, pas_rond):
    """Plan orienté (murs vers l'extérieur). `angles` : [(x, z)] ou [(x, z, ox, oz, r)] : tourelle ronde qui avale cet angle.
    Côtés droits découpés tous les `pas_droit` m, tourelles tous les `pas_rond` degrés."""
    if f.aire([a[:2] for a in angles]) > 0:
        angles = angles[::-1]
    n, blocs = len(angles), []
    for i, a in enumerate(angles):
        if len(a) == 2:
            blocs.append([a])
            continue
        o, r = a[2:4], a[4]
        debut = _croise(angles[i - 1][:2], a[:2], o, r)[0]
        fin = _croise(a[:2], angles[(i + 1) % n][:2], o, r)[1]
        t0, t1 = (math.atan2(p[1] - o[1], p[0] - o[0]) for p in (debut, fin))
        while t1 > t0:                      # plan orienté : on tourne toujours dans ce sens
            t1 -= 2 * math.pi
        m = max(2, round((t0 - t1) / math.radians(pas_rond)))
        blocs.append([(o[0] + r * math.cos(t0 + (t1 - t0) * k / m), o[1] + r * math.sin(t0 + (t1 - t0) * k / m)) for k in range(m + 1)])
    pts = []
    for i, bloc in enumerate(blocs):
        pts += bloc
        p, q = bloc[-1], blocs[(i + 1) % n][0]
        m = max(1, round(math.dist(p, q) / pas_droit))
        pts += [(p[0] + (q[0] - p[0]) * k / m, p[1] + (q[1] - p[1]) * k / m) for k in range(1, m)]
    return pts


class Murs:
    """Murs sur un plan. `fruit` : [(y, débord)] croissants, le mur s'élargit vers le pied ; `rangs` : hauteurs des rangées de
    sommets (plus il y en a, plus la patine est fine) ; `cache(x, z)` : pans qu'on ne voit pas (dans un autre volume)."""

    def __init__(self, a, plan, fruit, rangs, patine, cache=lambda x, z: False):
        self.a, self.plan, self.fruit, self.rangs, self.patine = a, plan, fruit, sorted(rangs), patine
        self.n = len(plan)
        self.visibles = [i for i in range(self.n) if not cache(*self.milieu(i))]
        self.baies = {}
        self._anneaux = {}
        self.u = [0.0]
        for i in range(self.n):
            self.u.append(self.u[-1] + math.dist(plan[i], plan[(i + 1) % self.n]))

    def milieu(self, i):
        p, q = self.plan[i], self.plan[(i + 1) % self.n]
        return (p[0] + q[0]) / 2, (p[1] + q[1]) / 2

    def debord(self, y):
        pts = self.fruit
        if y <= pts[0][0]:
            return pts[0][1]
        for (y0, d0), (y1, d1) in zip(pts, pts[1:]):
            if y <= y1:
                return d0 + (d1 - d0) * (y - y0) / (y1 - y0)
        return pts[-1][1]

    def anneau(self, y, plus=0.0):
        d = round(self.debord(y) + plus, 4)
        if d not in self._anneaux:
            self._anneaux[d] = f.decaler(self.plan, d) if d else self.plan
        return self._anneaux[d]

    def point(self, i, t, y, recul=0.0):
        an = self.anneau(y)
        p, q = an[i], an[(i + 1) % self.n]
        nx, nz = f.exterieure(p, q)
        return p[0] + (q[0] - p[0]) * t - nx * recul, y, p[1] + (q[1] - p[1]) * t - nz * recul

    def baie(self, x, z, y, large, haut, creux=0.35, fond=None, cintre=False):
        """Baie centrée au plus près de (x, z), appui à y ; `fond` : couleur du fond (sombre si rien)."""
        i = min(self.visibles, key=lambda k: math.dist(self.milieu(k), (x, z)))
        self.baies.setdefault(i, []).append((y, large, haut, creux, fond, cintre))

    def face(self, pts, uvs, ombre=1.0, matiere='calcaire'):
        self.a.ajouter(matiere, [self.patine(*p, ombre) for p in pts], pts, [tuple(range(len(pts)))], [uvs])

    def dessiner(self):
        for i in self.visibles:
            baies = sorted(self.baies.get(i, []))
            ys = sorted(set(self.rangs) | {v for b in baies for v in (b[0], b[0] + b[2]) if self.rangs[0] < v < self.rangs[-1]})
            lg = self.u[i + 1] - self.u[i]
            for y0, y1 in zip(ys, ys[1:]):
                b = next((b for b in baies if b[0] - 1e-6 <= y0 and y1 <= b[0] + b[2] + 1e-6), None)
                bandes = [(0.0, 1.0)]
                if b:
                    demi = min(0.46, b[1] / lg / 2)
                    bandes = [(0.0, 0.5 - demi), (0.5 + demi, 1.0)]
                for t0, t1 in bandes:
                    self.face([self.point(i, t0, y0), self.point(i, t1, y0), self.point(i, t1, y1), self.point(i, t0, y1)],
                              [((self.u[i] + lg * t) / MOTIF, y / MOTIF) for t, y in ((t0, y0), (t1, y0), (t1, y1), (t0, y1))])
            for b in baies:
                self.creuser(i, lg, *b)

    def creuser(self, i, lg, y, large, haut, creux, fond, cintre):
        """Tableaux, appui, linteau et fond d'une baie."""
        demi = min(0.46, large / lg / 2)
        t0, t1, y1 = 0.5 - demi, 0.5 + demi, y + haut
        dehors = [self.point(i, t, h) for t, h in ((t0, y), (t1, y), (t1, y1), (t0, y1))]
        dedans = [self.point(i, t, h, creux) for t, h in ((t0, y), (t1, y), (t1, y1), (t0, y1))]
        for k in range(4):
            m = (k + 1) % 4
            uv = [(0, 0), (creux / MOTIF, 0), (creux / MOTIF, haut / MOTIF), (0, haut / MOTIF)]
            self.face([dehors[k], dehors[m], dedans[m], dedans[k]], uv, (0.95, 0.8, 0.6, 0.8)[k])
        teinte = self.a.rgb(fond or '#2f2d2a')
        self.a.ajouter('couleurs', teinte, dedans, [(0, 1, 2, 3)])
        if cintre:                          # écoinçons au nu du mur : la baie se lit en plein cintre
            r = large / 2
            for cote in (0, 1):
                bord, coin = (t0, t1)[cote], []
                for k in range(5):
                    ang = math.pi / 2 * k / 4
                    u = 0.5 + (-1 if cote == 0 else 1) * demi * math.cos(ang)
                    coin.append(self.point(i, u, y1 - r + r * math.sin(ang), 0.01))
                sommet = self.point(i, bord, y1, 0.01)
                for p, q in zip(coin, coin[1:]):
                    pts = [sommet, p, q] if cote == 0 else [sommet, q, p]
                    self.face(pts, [((self.u[i] + p_[0]) / MOTIF, p_[1] / MOTIF) for p_ in pts])


def volume(a, patine, poly, y0, y1, dessus=True):
    """Petit volume de la même pierre."""
    murs = Murs(a, f.orienter(poly), [(y0, 0.0)], [y0, y1], patine)
    murs.dessiner()
    if dessus:
        f.dessus(a, 'couleurs', tuple(v * 0.85 for v in patine.unie(*murs.point(0, 0, y1))[:3]) + (1.0,), murs.plan, y1)
    return murs


def couronne(murs, y, epais, creux, ombre=0.7):
    """Haut d'un mur ouvert sur le ciel, à `y` : tranche de `epais` m, paroi du dedans et sol, `creux` m plus bas."""
    bord, dedans = murs.anneau(y), murs.anneau(y, -epais)
    for i in range(murs.n):
        j = (i + 1) % murs.n
        murs.face([(bord[i][0], y, bord[i][1]), (bord[j][0], y, bord[j][1]), (dedans[j][0], y, dedans[j][1]), (dedans[i][0], y, dedans[i][1])],
                  [(p[0] / MOTIF, p[1] / MOTIF) for p in (bord[i], bord[j], dedans[j], dedans[i])], 1.02)
        lg = math.dist(dedans[i], dedans[j])
        murs.face([(dedans[j][0], y - creux, dedans[j][1]), (dedans[i][0], y - creux, dedans[i][1]), (dedans[i][0], y, dedans[i][1]), (dedans[j][0], y, dedans[j][1])],
                  [(0, 0), (lg / MOTIF, 0), (lg / MOTIF, creux / MOTIF), (0, creux / MOTIF)], ombre)
    x, z = f.centre(dedans)
    f.dessus(murs.a, 'couleurs', murs.patine.unie(x, y - creux, z, 0.75), dedans, y - creux)


def cordon(murs, y, saillie=0.16, haut=0.3):
    """Moulure qui ceint les murs : larmier en pente dessus, ombre dessous."""
    for i in murs.visibles:
        j = (i + 1) % murs.n
        a0, a1, b = murs.anneau(y), murs.anneau(y, saillie), murs.anneau(y + haut)
        lg = murs.u[i + 1] - murs.u[i]
        for (r0, h0), (r1, h1), o in (((a0, y), (a1, y + 0.05), 0.6), ((a1, y + 0.05), (a1, y + haut * 0.55), 1.04), ((a1, y + haut * 0.55), (b, y + haut), 1.1)):
            murs.face([(r0[i][0], h0, r0[i][1]), (r0[j][0], h0, r0[j][1]), (r1[j][0], h1, r1[j][1]), (r1[i][0], h1, r1[i][1])],
                      [(0, 0), (lg / MOTIF, 0), (lg / MOTIF, 0.06), (0, 0.06)], o)


def consoles(murs, y, pas=1.05, large=0.5, reste=1.0, graine='consoles'):
    """Rang de corbeaux à trois ressauts (haut à `y`) le long des murs visibles, une dalle dessus d'un corbeau entier à l'autre.
    `reste` : part encore en place (parapet arasé) ; un corbeau perdu garde un ou deux ressauts, ou rien."""
    tirage = random.Random(graine)
    suite = []
    for i in murs.visibles:                 # pans qui se suivent : même longueur courue
        if suite and suite[-1][-1] + 1 == i:
            suite[-1].append(i)
        else:
            suite.append([i])
    if len(suite) > 1 and suite[0][0] == 0 and suite[-1][-1] == murs.n - 1:
        suite[0] = suite.pop() + suite[0]
    n = 0
    for pans in suite:
        total = sum(murs.u[i + 1] - murs.u[i] for i in pans)
        nombre = max(1, int(total / pas))
        avant = None
        for k in range(nombre):
            s = (k + 0.5) * total / nombre
            for i in pans:
                lg = murs.u[i + 1] - murs.u[i]
                if s <= lg:
                    break
                s -= lg
            x, _, z = murs.point(i, s / lg, y)
            nx, nz = f.exterieure(murs.plan[i], murs.plan[(i + 1) % murs.n])
            ressauts = 3 if tirage.random() < reste else tirage.choice((0, 1, 2, 2))
            for r in range(ressauts):
                ressaut(murs, x, z, nx, nz, large, y - 1.35 + 0.45 * r, 0.27 * (r + 1))
            n += ressauts == 3
            if ressauts == 3:
                bout = [(x + nx * d, z + nz * d) for d in (0.0, 0.88)]
                if avant and tirage.random() < 0.35 + 0.65 * reste:
                    dalle(murs, avant, bout, y)
                avant = bout
            else:
                avant = None
    return n


def bandeau(murs, y, saillie=0.55):
    """Rang de corbeaux vu de loin (version allégée) : une bande en saillie, de leur clarté moyenne, ombre comprise."""
    for i in murs.visibles:
        j = (i + 1) % murs.n
        r0, r1 = murs.anneau(y), list(murs.anneau(y, saillie))
        nx, nz = f.exterieure(r0[i], r0[j])
        for k, voisin in ((i, (i - 1) % murs.n), (j, j)):    # bout de rang : coupé droit, sans corne à l'angle
            if voisin not in murs.visibles:
                r1[k] = (r0[k][0] + nx * saillie, r0[k][1] + nz * saillie)
        for (ra, ya), (rb, yb), o in (((r0, y - 1.6), (r1, y - 0.25), 0.72), ((r1, y - 0.25), (r1, y), 1.0), ((r1, y), (r0, y + 0.01), 1.0)):
            murs.face([(ra[i][0], ya, ra[i][1]), (ra[j][0], ya, ra[j][1]), (rb[j][0], yb, rb[j][1]), (rb[i][0], yb, rb[i][1])], None, o)


def ressaut(murs, x, z, nx, nz, large, bas, saillie):
    """Un ressaut de corbeau : face bombée en deux pans, joues, dessus et dessous."""
    tx, tz, h = nz * large / 2, -nx * large / 2, 0.45
    profil = [(0.0, bas), (saillie * 0.72, bas + 0.03), (saillie, bas + h * 0.5), (saillie * 0.94, bas + h), (0.0, bas + h)]

    def pt(cote, d, y):
        return x + tx * cote + nx * d, y, z + tz * cote + nz * d
    for k, ((d0, y0), (d1, y1)) in enumerate(zip(profil, profil[1:])):
        murs.face([pt(1, d0, y0), pt(-1, d0, y0), pt(-1, d1, y1), pt(1, d1, y1)], [(0, y0 / MOTIF), (large / MOTIF, y0 / MOTIF), (large / MOTIF, y1 / MOTIF), (0, y1 / MOTIF)],
                  (0.62, 0.88, 1.05, 1.08)[k])
    for cote in (1, -1):
        pts = [pt(cote, d, y) for d, y in profil]
        uv = [(d / MOTIF, y / MOTIF) for d, y in profil]
        murs.face(pts if cote == 1 else pts[::-1], uv if cote == 1 else uv[::-1], 0.88)


def dalle(murs, gauche, droite, y, haut=0.28):
    """Dalle posée sur deux corbeaux voisins : reste du chemin de ronde."""
    poly = f.orienter([gauche[0], gauche[1], droite[1], droite[0]])
    for p, q in zip(poly, poly[1:] + poly[:1]):
        lg = math.dist(p, q)
        murs.face([(p[0], y, p[1]), (q[0], y, q[1]), (q[0], y + haut, q[1]), (p[0], y + haut, p[1])], [(0, 0), (lg / MOTIF, 0), (lg / MOTIF, haut / MOTIF), (0, haut / MOTIF)])
    for h, sens, ombre in ((y, -1, 0.55), (y + haut, 1, 1.05)):
        pts = [(x, h, z) for x, z in poly[::sens]]
        murs.face(pts, [(x / MOTIF, z / MOTIF) for x, _, z in pts], ombre)
