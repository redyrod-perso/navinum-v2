"""
Maisons, moulins et greniers à grands toits faits à la main (#887) : murs à pans de bois ou enduits, galeries ouvertes, toits à croupes, à pignons ou
brisés, lucarnes et greniers ouverts. Partagé par les scripts de ce dossier ; façades : la texture `facade` des maisons ordinaires
(immeubles_combles.py), donc aucune matière de plus.

Python pur (pas de bpy). Un mur de p à q regarde vers (-dz, dx), comme dans formes.py ; u : m le long du mur, e : m devant lui.
"""
import math

import formes as f
import immeubles_combles as ic

TUILE, BOIS, SOMBRE, VITRE, CADRE, PLANCHE = '#a07c6a', '#6d5240', '#40362e', '#66727a', '#e6dfd0', '#8d7a63'
DEBORD, CHUTE = 0.55, 0.35


def quad(a, matiere, couleur, pts, uv=None):
    """Quadrilatère ou triangle : les points confondus (faîte d'une croupe) sont retirés."""
    garde = [i for i, p in enumerate(pts) if math.dist(p, pts[i - 1]) > 0.01]
    if len(garde) > 2:
        a.ajouter(matiere, couleur, [pts[i] for i in garde], [tuple(range(len(garde)))], [[uv[i] for i in garde]] if uv else None)


def tourner(poly, vers, rang=0):
    """Quadrilatère orienté dont le côté `rang` est le plus proche du point `vers` : la donnée dit quelle façade regarde quoi."""
    poly = f.orienter(poly)

    def ecart(k):
        p, q = poly[k], poly[(k + 1) % len(poly)]
        return math.dist(((p[0] + q[0]) / 2, (p[1] + q[1]) / 2), vers)
    k = (min(range(len(poly)), key=ecart) - rang) % len(poly)
    return poly[k:] + poly[:k]


class Mur:
    def __init__(self, a, p, q):
        self.a, self.p, self.lg = a, p, math.dist(p, q)
        self.ux, self.uz = (q[0] - p[0]) / self.lg, (q[1] - p[1]) / self.lg

    def pt(self, u, y, e=0.0):
        return self.p[0] + self.ux * u - self.uz * e, y, self.p[1] + self.uz * u + self.ux * e

    def pan(self, couleur, u0, u1, y0, y1, e=0.0, matiere='couleurs', uv=None):
        quad(self.a, matiere, couleur, [self.pt(u0, y0, e), self.pt(u1, y0, e), self.pt(u1, y1, e), self.pt(u0, y1, e)], uv)

    def poly(self, couleur, points, e=0.0):
        self.a.ajouter('couleurs', couleur, [self.pt(u, y, e) for u, y in points], [tuple(range(len(points)))])

    def bois(self, couleur, u0, y0, u1, y1, large=0.2, e=0.06):
        """Pièce de bois à plat sur le mur, de (u0, y0) à (u1, y1)."""
        d = math.hypot(u1 - u0, y1 - y0)
        nu, ny = -(y1 - y0) / d * large / 2, (u1 - u0) / d * large / 2
        self.poly(couleur, [(u0 - nu, y0 - ny), (u1 - nu, y1 - ny), (u1 + nu, y1 + ny), (u0 + nu, y0 + ny)], e)

    def facade(self, style, teinte, y0, y1, etages=None, e=0.0):
        """Mur de la texture des maisons : `etages` étages, ou le rez-de-chaussée (None) ; en allégé, sa couleur moyenne."""
        if not self.a.detail:
            self.pan(tuple(x * (0.8 if style == 'bois' else 0.87) for x in teinte[:3]) + (1.0,), 0, self.lg, y0, y1, e)
            return
        bas = ic.HAUT * ic.STYLES.index(style)
        w0, w1 = (bas, bas + ic.RDC) if etages is None else (bas + ic.RDC, bas + ic.RDC + etages * ic.ETAGE)
        u = max(1, round(self.lg / ic.T)) / ic.TRAVEES
        self.pan(teinte, 0, self.lg, y0, y1, e, 'facade', [(0, w0 / ic.TOTAL), (u, w0 / ic.TOTAL), (u, w1 / ic.TOTAL), (0, w1 / ic.TOTAL)])

    def fenetre(self, u, y, large=1.0, haut=1.5, e=0.05, cadre=CADRE):
        if self.a.detail:
            self.pan(self.a.rgb(cadre), u - large / 2 - 0.14, u + large / 2 + 0.14, y - 0.14, y + haut + 0.14, e)
        self.pan(self.a.rgb(VITRE), u - large / 2, u + large / 2, y, y + haut, e + 0.06)
        if self.a.detail:
            self.pan(self.a.rgb(cadre), u - 0.05, u + 0.05, y, y + haut, e + 0.12)

    def arcade(self, u, y, large, haut, e=0.06, balustres=True):
        """Ouverture sans vitre, en anse de panier, son cadre de bois et sa balustrade."""
        a, r, montee = self.a, large / 2, min(0.45, haut * 0.3)
        arc = [(u + r * math.cos(math.pi * k / 6), y + haut - montee + montee * math.sin(math.pi * k / 6)) for k in range(7)]
        if a.detail:
            self.pan(a.rgb(BOIS), u - r - 0.16, u + r + 0.16, y - 0.12, y + haut + 0.16, e)
        self.poly(a.rgb(SOMBRE), [(u - r, y), (u + r, y)] + arc, e + 0.05)
        if a.detail and balustres:
            n = max(3, round(large / 0.42))
            for k in range(1, n):
                v = u - r + large * k / n
                self.pan(a.rgb(PLANCHE), v - 0.06, v + 0.06, y, y + haut * 0.42, e + 0.1)
            self.pan(a.rgb(PLANCHE), u - r, u + r, y + haut * 0.42, y + haut * 0.42 + 0.12, e + 0.12)

    def galerie(self, y0, y1, pas=1.6, prof=1.0, u0=0.0, u1=None):
        """Étage ouvert sous le toit : fond dans l'ombre, plancher, poteaux et lisse. Le mur s'arrête dessous ; en allégé, une bande sombre."""
        a, u1 = self.a, self.lg if u1 is None else u1
        if not a.detail:
            self.pan(a.rgb(SOMBRE), u0, u1, y0, y1)
            return
        # Fond plus court que l'ouverture, joues en biais : dans un angle aigu, il traverserait le mur voisin
        v0, v1, r = u0 + 0.05, u1 - 0.05, 0.35 * prof
        self.pan(a.rgb(SOMBRE), v0 + r, v1 - r, y0, y1, -prof)
        quad(a, 'couleurs', a.rgb(PLANCHE, 0.8), [self.pt(v0, y0), self.pt(v1, y0), self.pt(v1 - r, y0, -prof), self.pt(v0 + r, y0, -prof)])
        quad(a, 'couleurs', a.rgb(SOMBRE), [self.pt(v0, y0), self.pt(v0 + r, y0, -prof), self.pt(v0 + r, y1, -prof), self.pt(v0, y1)])
        quad(a, 'couleurs', a.rgb(SOMBRE), [self.pt(v1 - r, y0, -prof), self.pt(v1, y0), self.pt(v1, y1), self.pt(v1 - r, y1, -prof)])
        n = max(1, round((u1 - u0) / pas))
        for k in range(n + 1):
            u = min(u1 - 0.1, max(u0 + 0.1, u0 + (u1 - u0) * k / n))
            self.pan(a.rgb(BOIS), u - 0.1, u + 0.1, y0, y1, 0.03)
        for y, h in ((y0 - 0.1, 0.22), (y0 + 0.62, 0.1)):
            self.pan(a.rgb(BOIS), u0, u1, y, y + h, 0.06)

    def auvent(self, u0, u1, y, avance=0.9, chute=0.55, tuile=TUILE):
        """Petit toit de tuiles en appentis contre le mur : de y (au mur) à y - chute."""
        a = self.a
        pts = [self.pt(u0, y - chute, avance), self.pt(u1, y - chute, avance), self.pt(u1, y, 0), self.pt(u0, y, 0)]
        lg = math.hypot(avance, chute)
        quad(a, 'tuiles', a.rgb(tuile), pts, [(u0 / f.MOTIF, 0), (u1 / f.MOTIF, 0), (u1 / f.MOTIF, lg / f.MOTIF), (u0 / f.MOTIF, lg / f.MOTIF)])
        quad(a, 'couleurs', a.rgb(BOIS, 0.8), pts[::-1])
        for u, sens in ((u0, 1), (u1, -1)):
            joue = [self.pt(u, y - chute, 0), self.pt(u, y - chute, avance), self.pt(u, y, 0)]
            quad(a, 'couleurs', a.rgb(BOIS, 0.9), joue[::sens])


def murs(a, quad_, fonction, cotes=range(4)):
    """`fonction(mur, côté)` pour chaque côté voulu du quadrilatère."""
    for k in cotes:
        fonction(Mur(a, quad_[k], quad_[(k + 1) % 4]), k)


class Toit:
    """Toit d'un quadrilatère orienté, égouts sur les côtés 0 et 2, bouts sur les côtés 1 et 3.

    `profil` : [(m depuis l'égout, m au-dessus de lui)], de (0, 0) au faîte : une pente, un coyau ou un toit brisé. `bouts` : pour les côtés 1 et 3,
    None (pignon) ou le retrait de la croupe, en part de la profondeur."""

    def __init__(self, a, q, y, profil, bouts=(None, None), tuile=TUILE, mur='#e6dcc6'):
        self.a, self.q, self.y, self.profil, self.bouts = a, q, y, profil, bouts
        self.long = (math.dist(q[0], q[1]) + math.dist(q[3], q[2])) / 2
        self.large = (math.dist(q[1], q[2]) + math.dist(q[0], q[3])) / 2
        k = self.large / 2 / profil[-1][0]
        self.profil = [(d * k, h) for d, h in profil]          # le faîte tombe toujours au milieu
        self.tuile, self.mur = a.rgb(tuile), a.rgb(mur)
        self.uni = tuple(x * ic.TUILE_MOYENNE for x in self.tuile[:3]) + (1.0,)

    def point(self, s, t, y):
        (ax, az), (bx, bz) = ([p[k] + (r[k] - p[k]) * s for k in (0, 1)] for p, r in ((self.q[0], self.q[1]), (self.q[3], self.q[2])))
        return ax + (bx - ax) * t, self.y + y, az + (bz - az) * t

    def h(self, d):
        for (d0, h0), (d1, h1) in zip(self.profil, self.profil[1:]):
            if d <= d1:
                return h0 + (h1 - h0) * (d - d0) / (d1 - d0)
        return self.profil[-1][1]

    def _anneau(self, d, h):
        t = min(0.5, d / self.large)
        s1, s0 = (0.0 if r is None else min(0.49, d * r / self.long) for r in self.bouts)
        return [self.point(s0, t, h), self.point(1 - s1, t, h), self.point(1 - s1, 1 - t, h), self.point(s0, 1 - t, h)]

    def _pan(self, pts, v0, v1):
        lg = math.dist(pts[0][::2], pts[1][::2]) or 1.0
        ux, uz = (pts[1][0] - pts[0][0]) / lg, (pts[1][2] - pts[0][2]) / lg
        uv = [(((x - pts[0][0]) * ux + (z - pts[0][2]) * uz) / f.MOTIF, v / f.MOTIF) for (x, _, z), v in zip(pts, (v0, v0, v1, v1))]
        quad(self.a, 'tuiles' if self.a.detail else 'couleurs', self.tuile if self.a.detail else self.uni, pts, uv if self.a.detail else None)

    def dessiner(self, debord=DEBORD):
        v, rangs = 0.0, [self._anneau(d, h) for d, h in self.profil]
        for (bas, haut), (d0, h0), (d1, h1) in zip(zip(rangs, rangs[1:]), self.profil, self.profil[1:]):
            lg = math.hypot(d1 - d0, h1 - h0)
            for k in range(4):
                pts = [bas[k], bas[(k + 1) % 4], haut[(k + 1) % 4], haut[k]]
                if k in (1, 3) and self.bouts[k // 2] is None:
                    quad(self.a, 'couleurs', self.mur, pts)
                else:
                    self._pan(pts, v, v + lg)
            v += lg
        if debord and self.a.detail:
            large = f.decaler(self.q, debord)
            for k in range(4):
                if k in (1, 3) and self.bouts[k // 2] is None:
                    continue
                (ax, az), (bx, bz), (cx, cz), (dx, dz) = large[k], large[(k + 1) % 4], self.q[(k + 1) % 4], self.q[k]
                pts = [(ax, self.y - CHUTE, az), (bx, self.y - CHUTE, bz), (cx, self.y, cz), (dx, self.y, dz)]
                self._pan(pts, -debord, 0)
                quad(self.a, 'couleurs', self.a.rgb(BOIS, 0.8), pts[::-1])
        return self

    def lucarne(self, cote, u, d, large=1.0, haut=0.8, genre='appentis', pente=0.35):
        """Lucarne sur le pan `cote` (0 ou 2), à u m du bout, sa face à d m de l'égout. `genre` : 'appentis', 'ouvert' (long grenier sans vitre,
        à poteaux) ou 'triangle' (petite ouverture des grands toits)."""
        a = self.a
        if not a.detail:
            return

        def p(v, e, y):
            s, t = v / self.long, e / self.large
            return self.point(s, t, y) if cote == 0 else self.point(1 - s, 1 - t, y)
        y0, demi = self.h(d), large / 2
        if genre == 'triangle':
            sommet = y0 + haut
            fond = d
            while self.h(fond) < sommet and fond < self.large / 2:
                fond += 0.05
            g, r, m, k = p(u - demi, d, y0), p(u + demi, d, y0), p(u, d - 0.12, sommet), p(u, fond, sommet)
            for couleur, pts in ((a.rgb(SOMBRE), (g, r, m)), (self.uni, (r, k, m)), (self.uni, (k, g, m))):
                quad(a, 'couleurs', couleur, list(pts))
            return
        fond = d
        while self.h(fond) < y0 + haut + pente * (fond - d) and fond < self.large / 2 - 0.05:
            fond += 0.05
        y1, yf = y0 + haut, y0 + haut + pente * (fond - d)
        face = [p(u - demi, d, y0), p(u + demi, d, y0), p(u + demi, d, y1), p(u - demi, d, y1)]
        quad(a, 'couleurs', a.rgb(SOMBRE if genre == 'ouvert' else VITRE), face)
        g, r = u - demi - 0.15, u + demi + 0.15
        toit = [p(g, d - 0.3, y1 - 0.1), p(r, d - 0.3, y1 - 0.1), p(r, fond, yf), p(g, fond, yf)]
        quad(a, 'couleurs', self.uni, toit)
        for pts in ([p(u + demi, d, y0), p(u + demi, fond, yf), p(u + demi, d, y1)], [p(u - demi, fond, yf), p(u - demi, d, y0), p(u - demi, d, y1)]):
            quad(a, 'couleurs', a.rgb(PLANCHE), pts)
        n = max(1, round(large / 1.1)) if genre == 'ouvert' else 1
        for k in range(n + 1):
            v = u - demi + 0.07 + (large - 0.14) * k / n
            quad(a, 'couleurs', a.rgb(BOIS), [p(v - 0.07, d - 0.03, y0), p(v + 0.07, d - 0.03, y0), p(v + 0.07, d - 0.03, y1), p(v - 0.07, d - 0.03, y1)])

    def rang(self, cote, n, d, decale=0.0, **forme):
        """`n` lucarnes régulières."""
        for k in range(n):
            self.lucarne(cote, self.long * (k + 0.5 + decale) / n, d, **forme)

    def epis(self):
        """Une pointe de métal à chaque bout du faîte."""
        if self.a.detail:
            s1, s0 = (0.0 if r is None else min(0.49, self.large / 2 * r / self.long) for r in self.bouts)
            for s in (s0, 1 - s1):
                x, y, z = self.point(s, 0.5, self.profil[-1][1])
                f.cone(self.a, 'couleurs', self.a.rgb('#55544f'), f.rectangle(x, z, 0.3, 0.3), y - 0.1, (x, y + 1.3, z))


def souche(a, x, z, bas, haut, angle=0.0, large=0.9, couleur='#b0917a'):
    """Souche de cheminée en brique enduite."""
    if a.detail:
        f.boite(a, 'couleurs', a.rgb(couleur), x, z, large, 0.7, bas, haut, angle)
