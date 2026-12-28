"""
Façades de pierre percées de vraies baies (#721), partagées par les hôtels et les églises de ce dossier : le mur s'arrête au bord de
chaque baie, avec ses tableaux et son fond, au lieu d'une image collée. Au-dessus de ordonnance.py (`Face`) et de pierre_usee.py
(`Patine`, texture `calcaire`). Python pur, mêmes conventions que formes.py.

Un `Mur` se dessine étage par étage : `etage(y0, y1, baies)`. Baie : `B(u, demi, bas, haut)`, `arc=True` pour un plein cintre dont
`haut` est la naissance ; `fond` : 'croisee' (texture), une couleur, ou None (on voit à travers). En version allégée, le mur est d'un seul
tenant et la baie une simple plaque.
"""
import math
from collections import namedtuple

import formes as f
import ordonnance as o
import pierre_usee as pu

Baie = namedtuple('Baie', 'u demi bas haut arc fond creux')
VITRE = '#4d585f'
TEXTURES = {'calcaire': pu.dessin_calcaire, 'croisee': o.dessin_croisee, 'ardoise': o.dessin_ardoise}


def B(u, demi, bas, haut, arc=False, fond='croisee', creux=0.3):
    return Baie(u, demi, bas, haut, arc, fond, creux)


def vers(a, p, q, point):
    """Face du mur p-q tournée vers `point`."""
    face = o.Face(a, p, q)
    x, z = face.xz(face.lg / 2)
    return face if (point[0] - x) * face.nx + (point[1] - z) * face.nz > 0 else o.Face(a, q, p)


class Mur:
    def __init__(self, face, patine, pas=3.2):
        self.face, self.a, self.patine, self.pas = face, face.a, patine, pas

    def quad(self, pts, ombre=1.0, e=0.0):
        """Polygone de pierre en (u, y), sens trigonométrique vu de face."""
        s = [self.face.pt(u, y, e) for u, y in pts]
        self.a.ajouter('calcaire', [self.patine(*p, ombre) for p in s], s, [tuple(range(len(s)))], [[(u / pu.MOTIF, y / pu.MOTIF) for u, y in pts]])

    def plein(self, u0, u1, y0, y1, ombre=1.0):
        if u1 - u0 < 0.01 or y1 - y0 < 0.01:
            return
        n, m = (max(1, math.ceil((d - 0.4) / self.pas)) if self.a.detail else 1 for d in (u1 - u0, y1 - y0))
        for i in range(n):
            for j in range(m):
                a0, a1 = u0 + (u1 - u0) * i / n, u0 + (u1 - u0) * (i + 1) / n
                b0, b1 = y0 + (y1 - y0) * j / m, y0 + (y1 - y0) * (j + 1) / m
                self.quad([(a0, b0), (a1, b0), (a1, b1), (a0, b1)], ombre)

    def etage(self, y0, y1, baies=(), u0=0.0, u1=None):
        """Mur de y0 à y1, entre u0 et u1, percé de baies qui ne se recouvrent pas en largeur."""
        u1 = self.face.lg if u1 is None else u1
        baies = sorted(baies)
        if not self.a.detail:
            percees = [b for b in baies if b.fond is None]
            baies, plaques = percees, [b for b in baies if b.fond is not None]
            for b in plaques:
                teinte = self.a.rgb(VITRE if b.fond == 'croisee' else b.fond)
                self.face.plaque(teinte, b.u - b.demi, b.u + b.demi, b.bas, b.haut + (b.demi * 0.8 if b.arc else 0), 0.05)
        u = u0
        for b in baies:
            self.plein(u, b.u - b.demi, y0, y1)
            self.plein(b.u - b.demi, b.u + b.demi, y0, b.bas)
            sommet = b.haut + (b.demi if b.arc else 0)
            if b.arc:
                self.ecoincons(b, sommet)
            self.plein(b.u - b.demi, b.u + b.demi, sommet, y1)
            self.dedans(b, y0)
            u = b.u + b.demi
        self.plein(u, u1, y0, y1)

    def cintre(self, b):
        n = (8 if b.demi > 0.7 else 6) if self.a.detail else 4
        return [(b.u + b.demi * math.cos(math.pi * k / n), b.haut + b.demi * math.sin(math.pi * k / n)) for k in range(n + 1)]

    def ecoincons(self, b, sommet):
        arc = self.cintre(b)
        for (ua, ya), (ub, yb) in zip(arc, arc[1:]):    # de droite à gauche
            self.quad([(ub, yb), (ua, ya), (ua, sommet), (ub, sommet)])

    def dedans(self, b, y0):
        """Tableaux (piédroits, appui, voussure) puis fond de la baie."""
        contour = [(b.u - b.demi, b.bas), (b.u + b.demi, b.bas)] + (self.cintre(b) if b.arc else [(b.u + b.demi, b.haut), (b.u - b.demi, b.haut)])
        contour = [p for i, p in enumerate(contour) if math.dist(p, contour[i - 1]) > 0.005]
        face = self.face
        if b.creux <= 0:                                    # revers d'une baie déjà creusée depuis l'autre face
            return
        for i, p in enumerate(contour):
            q = contour[(i + 1) % len(contour)]
            appui = p[1] == q[1] == b.bas
            if appui and (b.fond is None or b.bas <= y0):
                continue
            pts = [face.pt(*p), face.pt(*q), face.pt(*q, -b.creux), face.pt(*p, -b.creux)]
            ombre = 0.95 if appui else 0.62 if q[1] >= b.haut and p[1] >= b.haut else 0.8
            self.a.ajouter('couleurs', [self.patine.unie(*v, ombre) for v in pts], pts, [(0, 1, 2, 3)], None)
        if b.fond is None:
            return
        s = [face.pt(*p, -b.creux) for p in contour]
        if b.fond == 'croisee':
            haut = max(y for _, y in contour)
            self.a.ajouter('croisee', (1.0, 1.0, 1.0, 1.0), s, [tuple(range(len(s)))],
                           [[((u - b.u) / (2 * b.demi) + 0.5, (y - b.bas) / (haut - b.bas)) for u, y in contour]])
        else:
            self.a.ajouter('couleurs', self.a.rgb(b.fond), s, [tuple(range(len(s)))], None)

    def pierre(self, u, y, ombre=1.0):
        """Couleur d'une moulure unie posée sur le mur."""
        return self.patine.unie(*self.face.pt(u, y), ombre)

    def bandeau(self, y0, y1, e, u0=0.0, u1=None, ombre=0.9):
        if not self.a.detail:
            return
        u1 = self.face.lg if u1 is None else u1
        self.face.bloc(self.pierre((u0 + u1) / 2, y1, ombre), u0, u1, y0, y1, e, dessous=self.a.detail)

    def corniche(self, y, haut, saillie, modillons=0.0, u0=0.0, u1=None):
        """Corniche en deux ressauts (un seul en allégé) ; `modillons` : leur écart (0 : aucun)."""
        u1 = self.face.lg if u1 is None else u1
        if not self.a.detail:
            self.face.bloc(self.pierre((u0 + u1) / 2, y, 0.88), u0, u1, y + haut * 0.3, y + haut, saillie)
            return
        self.bandeau(y, y + haut * 0.45, saillie * 0.4, u0, u1, 0.84)
        self.bandeau(y + haut * 0.45, y + haut, saillie, u0, u1, 0.92)
        if modillons and self.a.detail:
            n = max(1, round((u1 - u0) / modillons))
            for k in range(n):
                u = u0 + (u1 - u0) * (k + 0.5) / n
                self.face.bloc(self.pierre(u, y, 0.8), u - 0.13, u + 0.13, y + haut * 0.1, y + haut * 0.45, saillie * 0.85, dessous=True)

    def cadre(self, b, large=0.18, e=0.08):
        """Encadrement en saillie, sur les côtés et au-dessus d'une baie droite."""
        if not self.a.detail:
            return
        c = self.pierre(b.u, b.haut, 0.86)
        for s in (-1, 1):
            u = b.u + s * (b.demi + large / 2)
            self.face.bloc(c, u - large / 2, u + large / 2, b.bas, b.haut, e)
        self.face.bloc(c, b.u - b.demi - large, b.u + b.demi + large, b.haut, b.haut + large, e, dessous=True)
        self.face.bloc(c, b.u - b.demi - large, b.u + b.demi + large, b.bas - 0.14, b.bas, e + 0.05, dessous=True)

    def fronton(self, u, demi, y, haut, e=0.25, courbe=False):
        """Petit fronton plein, triangulaire ou courbe."""
        n = (6 if self.a.detail else 4) if courbe else 2
        pts = [(u + demi * math.cos(math.pi * k / n), y + haut * math.sin(math.pi * k / n)) for k in range(n + 1)]
        c, d = self.pierre(u, y, 0.92), self.pierre(u, y, 0.72)
        self.face.poly(c, pts, e)
        for p, q in zip(pts, pts[1:]):                  # dessus
            s = [self.face.pt(*p, 0.0), self.face.pt(*p, e), self.face.pt(*q, e), self.face.pt(*q, 0.0)]
            self.a.ajouter('couleurs', c, s, [(0, 1, 2, 3)], None)
        if self.a.detail:
            self.face.poly(d, [(u + (x - u) * 0.72, y + 0.1 + (v - y) * 0.66) for x, v in pts], e + 0.02)

    def pile(self, u0, u1, y0, y1, e):
        """Avant-corps vertical de la même pierre que le mur."""
        m = (y0 + y1) / 2
        self.face.bloc(self.patine(*self.face.pt((u0 + u1) / 2, m), 1.03), u0, u1, y0, y1, e, 'calcaire')

    def pilastre(self, u, demi, y0, y1, e=0.14):
        c = self.pierre(u, (y0 + y1) / 2, 0.96)
        self.pile(u - demi, u + demi, y0, y1, e)
        if self.a.detail:
            self.face.bloc(c, u - demi - 0.07, u + demi + 0.07, y0, y0 + 0.3, e + 0.07)
            self.face.bloc(c, u - demi - 0.09, u + demi + 0.09, y1 - 0.34, y1, e + 0.1, dessous=True)


def colonnette(a, couleur, x, z, y0, y1, r, cotes=8):
    """Colonne unie de la pierre du mur : base, fût, chapiteau évasé."""
    if not a.detail:
        f.cylindre(a, 'couleurs', couleur, x, z, r, y0, y1, 4, False)
        return
    o.revolution(a, 'couleurs', couleur, x, z, [(r * 1.45, y0), (r, y0 + r * 1.1), (r * 0.88, y1 - r * 1.8), (r * 1.45, y1)], cotes)


def corbeaux(face, patine, y, u0, u1, pas=1.3, large=0.46, saillie=0.84):
    """Rang de corbeaux galbés (haut à `y`), sans ressauts : pour un long mur qu'on voit d'en bas."""
    a, n = face.a, max(1, round((u1 - u0) / pas))
    profil = [(0.0, y - 1.35), (saillie * 0.4, y - 1.0), (saillie * 0.62, y - 0.55), (saillie, y - 0.3), (saillie, y)]
    for k in range(n):
        u = u0 + (u1 - u0) * (k + 0.5) / n
        clair = patine.unie(*face.pt(u, y - 1.0), 0.95)
        for (e0, h0), (e1, h1), o_ in zip(profil, profil[1:], (0.7, 0.9, 0.72, 1.05)):
            a.ajouter('couleurs', ombrer(clair, o_), [face.pt(u - large / 2, h0, e0), face.pt(u + large / 2, h0, e0), face.pt(u + large / 2, h1, e1), face.pt(u - large / 2, h1, e1)], [(0, 1, 2, 3)], None)
        for s in (-1, 1):
            pts = [face.pt(u + s * large / 2, h, e) for e, h in profil] + [face.pt(u + s * large / 2, y, 0.0)]
            a.ajouter('couleurs', ombrer(clair, 0.82), pts, [tuple(range(6))[::s]], None)


def ombrer(couleur, k):
    return tuple(min(1.0, c * k) for c in couleur[:3]) + (1.0,)


def balustre(a, couleur, x, z, y0, y1, r=0.07, angle=0.0):
    """Balustre vu de loin comme de près : un fuseau à quatre pans."""
    o.revolution(a, 'couleurs', couleur, x, z, [(r * 0.8, y0), (r * 1.5, y0 + (y1 - y0) * 0.35), (r * 0.7, y1)], 4, 1.0, angle)


def figure(a, couleur, x, z, y, haut, cap, geste=1):
    """Statue de façade : drapé, buste, tête et un bras plié ; le quart des triangles de ordonnance.statue(), pour une figure à plus de 5 m du sol."""
    k = haut / 8.0
    s, c = math.sin(cap), math.cos(cap)
    o.revolution(a, 'couleurs', couleur, x, z, [(1.05 * k, y), (0.8 * k, y + 2.4 * k), (0.92 * k, y + 4.0 * k), (0.66 * k, y + 4.9 * k), (0.92 * k, y + 6.2 * k), (0.26 * k, y + 6.8 * k)],
                 6, 0.7, math.atan2(c, s))
    o.revolution(a, 'couleurs', couleur, x + s * 0.08 * k, z + c * 0.08 * k, [(0.3 * k, y + 6.8 * k), (0.45 * k, y + 7.4 * k), (0.0, y + 8.0 * k)], 5)
    d = lambda droite, h, avant: (x - c * droite * k * geste + s * avant * k, y + h * k, z + s * droite * k * geste + c * avant * k)
    f.poutre(a, 'couleurs', couleur, d(0.85, 6.2, 0), d(1.1, 4.9, 0.2), 0.36 * k)
    f.poutre(a, 'couleurs', couleur, d(1.1, 4.9, 0.2), d(0.4, 5.3, 1.0), 0.32 * k)
    f.poutre(a, 'couleurs', couleur, d(-0.75, 6.2, 0.3), d(0.5, 2.2, 0.75), 0.4 * k)


def toit(a, matiere, couleur, poly, y, montee, retrait0=1.0, retrait1=1.0):
    """Toit à deux longs pans sur un quadrilatère, égouts le long des côtés 0-1 et 2-3 ; `retrait0`, `retrait1` : recul du faîtage à
    chaque bout, en part de la demi-largeur (0 : pignon, 1 : croupe)."""
    p0, p1, p2, p3 = [tuple(p) for p in poly]
    m0, m1 = ((p[0] + q[0]) / 2 for p, q in ((p1, p2), (p3, p0))), ((p[1] + q[1]) / 2 for p, q in ((p1, p2), (p3, p0)))
    (x1, x0), (z1, z0) = m0, m1
    lg = math.dist((x0, z0), (x1, z1))
    demi = math.dist(p1, p2) / 2
    ux, uz = (x1 - x0) / lg, (z1 - z0) / lg
    d0, d1 = min(retrait0 * demi, lg * 0.48), min(retrait1 * demi, lg * 0.48)
    f0, f1 = (x0 + ux * d0, y + montee, z0 + uz * d0), (x1 - ux * d1, y + montee, z1 - uz * d1)
    s = [(p[0], y, p[1]) for p in (p0, p1, p2, p3)] + [f0, f1]
    pente = math.hypot(demi, montee)
    m = o.MOTIF
    faces = [(0, 1, 5, 4), (2, 3, 4, 5)]
    uvs = [[(0, 0), (lg / m, 0), ((lg - d1) / m, pente / m), (d0 / m, pente / m)], [(0, 0), (lg / m, 0), ((lg - d0) / m, pente / m), (d1 / m, pente / m)]]
    bouts = [((1, 2, 5), retrait1), ((3, 0, 4), retrait0)]
    for face, r in bouts:
        faces.append(face)
        uvs.append([(0, 0), (2 * demi / m, 0), (demi / m, pente / m)])
    if f.aire([p0, p1, p2, p3]) > 0:                    # dessus vers le haut dans les deux sens
        faces, uvs = [t[::-1] for t in faces], [t[::-1] for t in uvs]
    a.ajouter(matiere, couleur, s, faces, uvs)
    return f0, f1


def souche(a, couleur, x, z, y0, y1, lu=1.6, lv=0.8, angle=0.0):
    f.boite(a, 'couleurs', couleur, x, z, lu, lv, y0, y1, angle)
    if a.detail:
        f.boite(a, 'couleurs', couleur, x, z, lu + 0.25, lv + 0.25, y1 - 0.45, y1 - 0.2, angle)


def lucarne(mur, u, y, demi, haut, recul=0.0, courbe=False, fond=VITRE, prof=2.2):
    """Lucarne de pierre au bord d'un toit : jouées, baie, petit fronton."""
    face, a = mur.face, mur.a
    c = mur.pierre(u, y, 0.94)
    face.bloc(c, u - demi, u + demi, y, y + haut, -recul, depuis=-recul - prof)
    face.plaque(a.rgb(fond), u - demi * 0.6, u + demi * 0.6, y + 0.3, y + haut - 0.3, 0.04 - recul)
    n = 6 if courbe and a.detail else 2
    pts = [(u + (demi + 0.12) * math.cos(math.pi * k / n), y + haut + demi * 0.75 * math.sin(math.pi * k / n)) for k in range(n + 1)]
    face.poly(c, pts, 0.1 - recul)
    for p, q in zip(pts, pts[1:]):
        a.ajouter('couleurs', c, [face.pt(*p, -recul - prof), face.pt(*p, 0.1 - recul), face.pt(*q, 0.1 - recul), face.pt(*q, -recul - prof)], [(0, 1, 2, 3)], None)
