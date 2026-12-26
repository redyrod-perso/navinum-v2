"""
Cathédrale Saint-Pierre-et-Saint-Paul (#664), vers 1880 : façade et nef gothiques achevées, transept fermé, et le chœur en
chantier. Le vieux chœur est démoli à partir de 1876, la vieille tour de la croisée ne tombe qu'en 1886, l'église est inaugurée en
1891 : ici, le haut vaisseau du chœur est couvert jusqu'à la vieille tour et un peu au-delà, l'abside et ses chapelles montent dans
les échafaudages, et les tailleurs de pierre occupent le terrain des sacristies, encore en projet.

Repère : u vers le chevet depuis la façade, v vers le sud depuis l'axe. Emprise : IGN. Hauteurs : voûtes de 37,5 m et 63 m au sommet
des tours publiées ; le reste relevé sur la photographie prise du château en 1912 et sur celles de la façade.
L'avancement exact du chœur en 1880 n'est pas sourcé : dessin plausible, voir LICENCE-GRAPHISMES.md.
"""
import math

import formes as f
import gothique as go
import ordonnance as o

TEXTURES = {'taille': o.dessin_taille, 'ardoise': o.dessin_ardoise, 'quadrilobes': go.dessin_quadrilobes,
            'verriere': go.dessin_verriere, 'abat-sons': go.dessin_abat_sons}

PIERRE, CLAIRE, NEUVE = '#c6bca6', '#d6ccb6', '#eae1cb'     # tuffeau noirci, moulures, pierre neuve du chantier
VIEILLE = '#9d927f'                                         # vieille tour
ARDOISE, PORTE, BAIE, FER = '#7f868e', '#5b3a30', '#4b4d52', '#4b4b4a'
BOIS, SOMBRE, CORDE, BLOC = '#94714c', '#604832', '#3d3328', '#ece3cf'

VAISSEAU, BAS_COTE = 7.1, 20.6          # m : demi-largeurs du haut vaisseau et des bas-côtés avec leurs chapelles
MUR, FAITE, BAS = 40.5, 52.5, 19.5      # m : haut des murs, faîtage, haut des bas-côtés
PORTAILS, ETAGE, TOUR, POINTE = 21.0, 43.0, 56.0, 63.0
FACE, FOND = 1.7, 13.4                  # u : plan de la façade, arrière des tours
CROISEE = (47.0, 61.5)                  # u : bras du transept
COUVERT, ROND = 79.0, 88.0              # u : fin de la toiture en 1880, centre de l'abside
VIEILLE_TOUR = (69.0, 3.3, 54.5)        # u, demi-côté, sommet


class Eglise:
    def __init__(self, a):
        self.a = a
        self.cx, self.cz = a.monument['repere']['centre']
        ux, uz = a.monument['repere']['axe']
        lg = math.hypot(ux, uz)
        self.ux, self.uz = ux / lg, uz / lg
        self.angle = math.atan2(uz, ux)
        sols = [a.sol(*self.p(u, v)) for u in (0, 30, 60, 90, 106) for v in (-20, 0, 20)]
        self.g, self.bas = a.sol(*self.p(-1, 0)) + 0.3, min(sols) - 0.8
        self.pierre, self.claire, self.neuve, self.ardoise = (a.rgb(c) for c in (PIERRE, CLAIRE, NEUVE, ARDOISE))

    def p(self, u, v):
        return self.cx + self.ux * u - self.uz * v, self.cz + self.uz * u + self.ux * v

    def pt(self, u, v, y):
        x, z = self.p(u, v)
        return x, self.g + y, z

    def dir(self, du, dv):
        return self.ux * du - self.uz * dv, self.uz * du + self.ux * dv

    def poly(self, points):
        return f.orienter([self.p(*q) for q in points])

    def rect(self, u0, u1, v0, v1):
        return self.poly([(u0, v0), (u1, v0), (u1, v1), (u0, v1)])

    def mur(self, q0, q1, du, dv):
        """Face du mur q0-q1 qui regarde vers (du, dv)."""
        dx, dz = self.dir(du, dv)
        face = o.Face(self.a, self.p(*q0), self.p(*q1))
        return face if face.nx * dx + face.nz * dz > 0 else o.Face(self.a, self.p(*q1), self.p(*q0))

    def pan(self, matiere, couleur, points, du, dv, haut=1.0):
        dx, dz = self.dir(du, dv)
        go.pan(self.a, matiere, couleur, [self.pt(*q) for q in points], (dx, haut, dz))


def construire(a):
    e = Eglise(a)
    vaisseau(e)
    facade(e)
    transept(e)
    choeur(e)
    if a.detail:
        atelier(e)


def versants(e, u0, u1, y0, y1, demi):
    for s in (-1, 1):
        e.pan('ardoise', e.ardoise, [(u0, s * demi, y0), (u1, s * demi, y0), (u1, 0, y1), (u0, 0, y1)], 0, s)


def travee(e, u, s, couleur, arcs=True, neuf=False):
    """Contrefort d'une travée, sa culée au-dessus du bas-côté, son pinacle et l'arc-boutant."""
    a, g = e.a, e.g
    dx, dz = e.dir(0, s)
    x, z = e.p(u, s * BAS_COTE)
    go.contrefort(a, couleur, x, z, dx, dz, 1.6, [(e.bas, g + 9.0, 2.9), (g + 10.0, g + BAS - 1.5, 2.1)], 'taille' if a.detail else 'couleurs')
    x, z = e.p(u, s * 17.8)
    f.boite(a, 'taille', couleur, x, z, 1.5, 3.6, g + BAS, g + 32.0, e.angle)
    if a.detail:
        go.pinacle(a, couleur, x, z, g + 32.0, 1.2, 2.4, 7.0 if neuf else 4.6, e.angle, 3)
    if arcs:
        go.arc_boutant(a, couleur, e.p(u, s * VAISSEAU), g + 36.0, e.p(u, s * 16.2), g + 30.5, 0.8, 0.9, 5 if a.detail else 1)


def fenetre_haute(e, face, t, couleur):
    go.baie(face, couleur, t, 1.75, e.g + 24.0, e.g + 33.5, 3.0)


def vaisseau(e):
    """Nef : haut vaisseau, bas-côtés et chapelles, cinq travées."""
    a, g = e.a, e.g
    u0, u1 = FOND - 0.5, CROISEE[0]
    f.prisme(a, 'taille', e.pierre, e.rect(u0, u1, -VAISSEAU, VAISSEAU), g + BAS, g + MUR, couvrir=False)
    versants(e, u0, CROISEE[1], MUR, FAITE, VAISSEAU - 0.3)
    f.prisme(a, 'taille', e.pierre, e.rect(u0, u1, -BAS_COTE, BAS_COTE), e.bas, g + BAS, couvrir=False)
    for s in (-1, 1):
        e.pan('ardoise', e.ardoise, [(u0, s * BAS_COTE, BAS), (u1, s * BAS_COTE, BAS), (u1, s * VAISSEAU, BAS + 2.6), (u0, s * VAISSEAU, BAS + 2.6)], 0, s, 2)
        for u in (19.6, 26.9, 33.8, 40.7):
            travee(e, u, s, e.pierre)
        if not a.detail:
            continue
        haut, bas = e.mur((u0, s * VAISSEAU), (u1, s * VAISSEAU), 0, s), e.mur((u0, s * BAS_COTE), (u1, s * BAS_COTE), 0, s)
        for u in (16.4, 23.3, 30.4, 37.2, 43.9):
            t = u - u0 if s > 0 else u1 - u
            fenetre_haute(e, haut, t, e.claire)
            go.baie(bas, e.claire, t, 1.7, g + 5.5, g + 11.5, 2.7)
            bas.bloc(e.claire, max(0, t - 2.6), min(bas.lg, t + 2.6), g + 4.6, g + 4.9, 0.25, dessous=True)
        for face, y in ((haut, MUR), (bas, BAS)):
            face.bloc(e.claire, 0, face.lg, g + y - 0.5, g + y, 0.4, dessous=True)
            face.plaque(e.claire, 0, face.lg, g + y, g + y + 1.0, 0.36, 'quadrilobes')


# ---------- façade ----------

def facade(e):
    a, g = e.a, e.g
    demi = 19.4
    f.prisme(a, 'taille', e.pierre, e.rect(FACE, FOND, -demi, demi), e.bas, g + ETAGE)
    ouest = e.mur((FACE, -demi), (FACE, demi), -1, 0)
    # `t` d'une abscisse v le long de la façade (nord à gauche ou à droite selon le sens du mur)
    x, z = ouest.xz(0)
    nord = math.dist((x, z), e.p(FACE, -demi)) < 1

    def t(v):
        return v + demi if nord else demi - v
    for s in (-1, 1):
        clocher(e, s)
    # Gâble du grand toit, entre les tours
    e.pan('taille', e.pierre, [(FACE + 0.8, -VAISSEAU, ETAGE), (FACE + 0.8, VAISSEAU, ETAGE), (FACE + 0.8, 0, FAITE + 1.5)], -1, 0, 0)
    versants(e, FACE + 0.8, FOND, ETAGE - 0.5, FAITE, VAISSEAU)
    # Quatre grands contreforts, plus minces à chaque étage
    for v in (-17.9, -7.7, 7.7, 17.9):
        x, z = e.p(FACE, v)
        dx, dz = e.dir(-1, 0)
        go.contrefort(a, e.pierre, x, z, dx, dz, 2.5, [(e.bas, g + 10.5, 3.8), (g + 11.2, g + PORTAILS, 3.0), (g + 22.2, g + 32.5, 2.2), (g + 34.0, g + ETAGE, 1.4),
                                                       (g + 44.0, g + TOUR - 1.5, 0.9)], 'taille' if a.detail else 'couleurs')
        if a.detail:
            for y, av in ((5.2, 3.9), (10.4, 3.9), (15.6, 3.1), (20.6, 3.1)):    # dais des niches, vides depuis la Révolution
                x, z = e.p(FACE - av / 2, v)
                f.boite(a, 'couleurs', e.claire, x, z, av + 0.1, 2.9, g + y - 0.45, g + y, e.angle)
            for y, av, h in ((32.4, 1.7, 5.5), (21.0, 2.5, 3.6)):
                go.pinacle(a, e.claire, *e.p(FACE - av, v), g + y, 1.1, h * 0.35, h, e.angle, 2)
    if not a.detail:
        for v, d, y, h in ((0, 3.6, 8.0, 8.0), (-12.8, 1.9, 7.0, 4.2), (12.8, 1.9, 7.0, 4.2)):
            ouest.poly(a.rgb(PORTE), go.contour_brise(t(v), d, g, g + y, h, 3), 0.05)
        ouest.poly(a.rgb(BAIE), go.contour_brise(t(0), 3.5, g + 26.5, g + 33.0, 4.6, 3), 0.05)
        return
    portail(e, ouest, t(0), 3.2, 8.2, 5.4, 6, 14.0, 8.6, 6.3)
    for v in (-12.8, 12.8):
        portail(e, ouest, t(v), 1.75, 7.0, 3.2, 4, 10.2, 5.8, 3.4)
        for d in (-1, 1):       # arcatures au-dessus des portails latéraux
            ouest.poly(go.ombrer(e.pierre, 0.78), go.contour_brise(t(v) + d * 2.3, 1.1, g + 15.6, g + 17.4, 1.5), 0.06)
            go.gable(ouest, e.claire, t(v) + d * 2.3, 1.4, g + 17.6, 2.4, 0.22, 0.22, plein=False)
        go.baie(ouest, e.claire, t(v), 1.0, g + 24.3, g + 29.0, 1.7)
        for d in (-1.8, 1.8):   # grandes arcatures aveugles sous le clocher
            ouest.poly(go.ombrer(e.pierre, 0.86), go.contour_brise(t(v) + d, 1.35, g + 33.2, g + 39.6, 1.2), 0.05)
            ouest.poly(e.pierre, go.contour_brise(t(v) + d, 1.1, g + 33.4, g + 39.6, 1.0), 0.09)
        ouest.bloc(e.claire, t(v) - 3.9, t(v) + 3.9, g + 32.4, g + 32.8, 0.25, dessous=True)
    # Galerie au-dessus des portails, grande verrière, arc mouluré
    for u0, u1 in ((-16.6, -9.0), (-6.4, 6.4), (9.0, 16.6)):
        t0, t1 = sorted((t(u0), t(u1)))
        for y in (PORTAILS, ETAGE):
            ouest.bloc(e.claire, t0, t1, g + y - 0.5, g + y, 0.7, dessous=True)
            ouest.plaque(e.claire, t0, t1, g + y, g + y + 1.1, 0.66, 'quadrilobes')
    ouest.bloc(e.claire, t(0) - 6.2, t(0) + 6.2, g + 25.4, g + 25.8, 0.6, dessous=True)
    ouest.plaque(e.claire, t(0) - 6.2, t(0) + 6.2, g + 25.8, g + 26.8, 0.55, 'quadrilobes')
    go.archivolte(ouest, e.claire, t(0), 3.7, g + 26.6, g + 32.6, 5.0, 3, 0.5, 0.1, 0.12)
    go.baie(ouest, e.claire, t(0), 3.7, g + 26.8, g + 32.6, 5.0, cadre=0)
    gable = e.mur((FACE + 0.8, -VAISSEAU), (FACE + 0.8, VAISSEAU), -1, 0)
    go.gable(gable, e.claire, gable.lg / 2, VAISSEAU - 0.3, g + ETAGE + 0.2, 10.3, 0.35, 0.55)
    for y, r in ((3.0, 1.5), (5.6, 0.95)):      # remplage aveugle du gâble
        for d in ((-2.4, 0, 2.4) if r > 1 else (-1.1, 1.1)):
            gable.poly(go.ombrer(e.pierre, 0.7), [(gable.lg / 2 + d + r * 0.7 * math.cos(math.pi * k / 4), g + ETAGE + y + r * 0.7 * math.sin(math.pi * k / 4))
                                                  for k in range(8)], 0.33)
    x, z = e.p(FACE + 0.6, 0)
    go.croix(a, e.claire, x, z, g + FAITE + 1.2, g + FAITE + 3.8, 0.8, *e.dir(0, 1), 0.28)
    # Horloge de la tour sud, sous le clocher (photographie de la fin du siècle)
    c, y = t(15.0), g + 30.9
    for r, couleur, av in ((1.25, SOMBRE, 0.3), (1.08, '#f2eee0', 0.33)):
        ouest.poly(a.rgb(couleur), [(c + r * math.cos(math.pi * k / 8), y + r * math.sin(math.pi * k / 8)) for k in range(16)], av)
    for ang, lg in ((55, 0.55), (-20, 0.85)):
        s, co = math.sin(math.radians(ang)), math.cos(math.radians(ang))
        ouest.poly(a.rgb(SOMBRE), [(c - co * 0.05, y + s * 0.05), (c + co * 0.05, y - s * 0.05), (c + s * lg + co * 0.03, y + co * lg), (c + s * lg - co * 0.03, y + co * lg)], 0.36)
    f.boite(a, 'couleurs', a.rgb('#a89f8e'), *e.p(-0.4, 0), 4.6, 2 * demi - 1.2, e.bas, g, e.angle)      # degrés du parvis


def portail(e, face, m, demi, naissance, montee, rangs, gable_y, gable_h, gable_demi):
    """Portail à voussures : deux portes, trumeau, tympan, gâble ajouré qui monte dans la galerie."""
    a, g, claire = e.a, e.g, e.claire
    face.poly(go.ombrer(claire, 0.8), go.contour_brise(m, demi, g, g + naissance, montee), 0.05)
    for s in (-1, 1):
        face.plaque(a.rgb(PORTE), *sorted((m + s * 0.3, m + s * (demi - 0.15))), g, g + naissance * 0.68, 0.09)
    face.bloc(claire, m - 0.25, m + 0.25, g, g + naissance * 0.75, 0.4)
    y = g + naissance * 0.72
    face.bloc(claire, m - demi, m + demi, y - 0.2, y + 0.1, 0.25, dessous=True)
    if demi > 2.5:              # grand tympan : rose aveugle
        r = demi * 0.62
        for q, k in ((r, 0.6), (r * 0.8, 0.95), (r * 0.35, 0.55)):
            face.poly(go.ombrer(claire, k), [(m + q * math.cos(math.pi * i / 8), y + demi * 1.05 + q * math.sin(math.pi * i / 8)) for i in range(16)], 0.1 + (r - q) * 0.03)
    else:
        go.baie(face, claire, m, demi * 0.8, y + 0.4, g + naissance, montee * 0.8, e=0.08, cadre=0)
    go.archivolte(face, claire, m, demi, g + 1.0, g + naissance, montee, rangs, (gable_demi - demi) / rangs, 0.12, 0.2, 6)
    x, z = face.xz(m, 0.6)
    o.statue(a, claire, x, z, g + 1.4, naissance * 0.32, math.atan2(face.nx, face.nz), 'plie')
    go.gable(face, claire, m, gable_demi, g + gable_y, gable_h, 1.0, 0.42, 0.0, plein=False)
    face.poly(go.ombrer(claire, 0.55), [(m - gable_demi * 0.3, g + gable_y + gable_h * 0.3), (m + gable_demi * 0.3, g + gable_y + gable_h * 0.3), (m, g + gable_y + gable_h * 0.72)], 0.5)


def clocher(e, s):
    """Haut d'une tour : baies à abat-sons, galerie, huit pinacles d'angle, toit bas."""
    a, g = e.a, e.g
    v0, v1 = sorted((s * 7.4, s * 18.4))
    rect = e.rect(FACE + 0.3, FOND, v0, v1)
    f.prisme(a, 'taille', e.pierre, rect, g + ETAGE - 0.1, g + TOUR)
    f.toit_croupe(a, 'ardoise', e.ardoise, f.decaler(rect, -0.8), g + TOUR, 3.6)
    for u in (4.6, 10.6):       # contreforts du flanc
        x, z = e.p(u, s * 19.3)
        go.contrefort(a, e.pierre, x, z, *e.dir(0, s), 2.0, [(e.bas, g + 20.0, 3.0), (g + 21.5, g + 33.0, 2.2), (g + 34.5, g + ETAGE, 1.3), (g + 44.0, g + TOUR - 2, 0.4)],
                      'taille' if a.detail else 'couleurs', depuis=-0.9)
    coins = [e.p(u, v) for u in (FACE + 0.5, FOND - 0.6) for v in (v0 + 0.5, v1 - 0.5)]
    for x, z in coins:
        go.pinacle(a, e.claire, x, z, g + TOUR - 3.0, 1.7, 4.4, POINTE - TOUR + 3.0, e.angle, 4)
    if not a.detail:
        return
    for q0, q1, du, dv in (((FACE + 0.3, v0), (FACE + 0.3, v1), -1, 0), ((FOND, v0), (FOND, v1), 1, 0),
                           ((FACE + 0.3, s * 18.4), (FOND, s * 18.4), 0, s), ((FACE + 0.3, s * 7.4), (FOND, s * 7.4), 0, -s)):
        face = e.mur(q0, q1, du, dv)
        go.archivolte(face, e.claire, face.lg / 2, 1.5, g + ETAGE + 1.2, g + 50.2, 2.3, 2, 0.35, 0.06, 0.1)
        go.baie(face, e.claire, face.lg / 2, 1.5, g + ETAGE + 1.2, g + 50.2, 2.3, 'abat-sons', cadre=0)
        face.bloc(e.claire, 0, face.lg, g + TOUR - 0.5, g + TOUR, 0.35, dessous=True)
        face.plaque(e.claire, 0, face.lg, g + TOUR, g + TOUR + 1.1, 0.3, 'quadrilobes')
    flanc = e.mur((FACE, s * 19.4), (FOND, s * 19.4), 0, s)
    go.baie(flanc, e.claire, flanc.lg / 2, 0.8, g + 24.3, g + 29.0, 1.5)
    flanc.bloc(e.claire, 0, flanc.lg, g + PORTAILS - 0.5, g + PORTAILS, 0.35, dessous=True)


def transept(e):
    a, g = e.a, e.g
    u0, u1 = CROISEE
    demi, m = 21.4, (u0 + u1) / 2
    f.prisme(a, 'taille', e.pierre, e.rect(u0, u1, -demi, demi), e.bas, g + MUR, couvrir=False)
    for du, u in ((-1, u0 + 0.3), (1, u1 - 0.3)):
        e.pan('ardoise', e.ardoise, [(u, -demi + 0.5, MUR), (u, demi - 0.5, MUR), (m, demi - 0.5, FAITE), (m, -demi + 0.5, FAITE)], du, 0)
    for s in (-1, 1):
        e.pan('taille', e.pierre, [(u0, s * demi, MUR), (u1, s * demi, MUR), (m, s * demi, FAITE + 1)], 0, s, 0)
        face = e.mur((u0, s * demi), (u1, s * demi), 0, s)
        c = face.lg / 2
        for u in (u0 + 1.3, u1 - 1.3):
            x, z = e.p(u, s * demi)
            go.contrefort(a, e.pierre, x, z, *e.dir(0, s), 2.2, [(e.bas, g + 14.0, 2.4), (g + 15.0, g + 28.0, 1.8), (g + 29.0, g + MUR - 1.5, 1.1)],
                          'taille' if a.detail else 'couleurs')
            go.pinacle(a, e.claire, *e.p(u, s * (demi - 0.2)), g + MUR - 1.5, 1.5, 3.4, 8.0, e.angle, 4)
        if not a.detail:
            face.poly(a.rgb(BAIE), go.contour_brise(c, 2.9, g + 9.0, g + 27.0, 4.6, 3), 0.05)
            continue
        go.baie(face, e.claire, c, 2.9, g + 9.0, g + 27.0, 4.6, cadre=0.6)
        go.archivolte(face, e.claire, c, 1.5, g + 0.2, g + 3.6, 2.3, 3, 0.35, 0.08, 0.14)
        face.poly(a.rgb(PORTE), go.contour_brise(c, 1.5, g - 1.5, g + 3.6, 2.3), 0.06)
        face.bloc(e.claire, 0, face.lg, g + 7.8, g + 8.2, 0.35, dessous=True)
        face.bloc(e.claire, 0, face.lg, g + MUR - 0.4, g + MUR, 0.45, dessous=True)
        face.plaque(e.claire, 0, face.lg, g + MUR, g + MUR + 1.0, 0.4, 'quadrilobes')
        go.gable(face, e.claire, c, c - 0.8, g + MUR + 0.6, 11.4, 0.25, 0.4)


# ---------- chœur en chantier ----------

def rond(k, n, r):
    """Point k (sur n) du demi-tour de l'abside, du sud au nord, à r m du centre."""
    t = math.pi * (0.5 - k / n)
    return ROND + r * math.cos(t), r * math.sin(t)


def choeur(e):
    a, g = e.a, e.g
    u0 = CROISEE[1]
    # Haut vaisseau, couvert jusqu'à COUVERT ; au-delà, murs nus, plus bas vers l'abside
    f.prisme(a, 'taille', e.neuve, e.rect(u0, COUVERT, -VAISSEAU, VAISSEAU), g + BAS - 6, g + MUR, couvrir=False)
    versants(e, u0 - 0.5, COUVERT, MUR, FAITE, VAISSEAU - 0.3)
    e.pan('couleurs', a.rgb(BOIS), [(COUVERT, -VAISSEAU, MUR), (COUVERT, VAISSEAU, MUR), (COUVERT, 0, FAITE)], 1, 0, 0)     # clôture provisoire en planches
    f.prisme(a, 'taille', e.neuve, e.rect(u0, ROND - 3, -BAS_COTE, BAS_COTE), e.bas, g + 13.0, couleur_dessus=go.ombrer(e.neuve, 0.8))
    abside = [rond(k, 5, VAISSEAU) for k in range(6)]
    hauts = [34.0, 31.0, 27.5, 26.0, 29.0]
    n, epais = len(abside) - 1, 1.3
    for k in range(n):          # pans de l'abside, chacun à sa hauteur, creux au milieu
        p, q = abside[k], abside[k + 1]
        i0, i1 = ((ROND + (w[0] - ROND) * (1 - epais / VAISSEAU), w[1] * (1 - epais / VAISSEAU)) for w in (p, q))
        f.prisme(a, 'taille', e.neuve, e.poly([p, q, i1, i0]), g + 10, g + hauts[k])
    for s in (-1, 1):
        f.prisme(a, 'taille', e.neuve, e.poly([(COUVERT, s * VAISSEAU), (ROND, s * VAISSEAU), (ROND, s * (VAISSEAU - epais)), (COUVERT, s * (VAISSEAU - epais))]),
                 g + 10, g + (37.0 if s > 0 else 33.0))
    # Vieille tour de la croisée, qui dépasse du toit (démolie en 1886)
    u, d, haut = VIEILLE_TOUR
    vieille = e.rect(u - d, u + d, -d, d)
    f.prisme(a, 'taille', a.rgb(VIEILLE), vieille, g + MUR - 1, g + haut - 2.5, couvrir=False)
    f.cone(a, 'ardoise', e.ardoise, f.decaler(vieille, 0.35), g + haut - 2.5, e.pt(u, 0, haut))
    # Chapelles rayonnantes : murs plus ou moins montés
    chapelles = []
    for k, (t, haut) in enumerate(((68, 14.0), (34, 14.0), (0, 10.5), (-34, 7.0), (-68, 9.0))):
        t = math.radians(t)
        loin = 13.4 if k != 2 else 13.8
        c, r = (ROND - 1 + loin * math.cos(t), (loin + 1.0) * math.sin(t)), 6.2
        pans = [(c[0] + r * math.cos(t + math.radians(w)), c[1] + r * math.sin(t + math.radians(w))) for w in (-105, -63, -21, 21, 63, 105)]
        f.prisme(a, 'taille', e.neuve, e.poly([(ROND - 1, 0)] + pans), e.bas, g + haut, couleur_dessus=go.ombrer(e.neuve, 0.8))
        chapelles.append((t, c, r, pans, haut))
    for s in (-1, 1):
        for u in (69.0, 77.0, 84.8):
            travee(e, u, s, e.neuve, arcs=u < COUVERT, neuf=True) if u < COUVERT or s > 0 else None
    # Échafaudages : autour de l'abside et des chapelles en cours
    bois = a.rgb(BOIS)
    if not a.detail:
        for k in (1, 3):
            p, q = rond(k, 5, VAISSEAU + 1.4), rond(k + 1, 5, VAISSEAU + 1.4)
            for w in (p, q):
                f.poutre(a, 'couleurs', bois, e.pt(*w, 12), e.pt(*w, 38), 0.5)
        return
    for k in range(n):
        p, q = abside[k], abside[k + 1]
        m = e.mur(p, q, (p[0] + q[0]) / 2 - ROND, (p[1] + q[1]) / 2)
        f.echafaudage(a, bois, m.p, m.q, g + 13.0, g + hauts[k] + 1.6, 0.35, 1.2, 2.2, 2.6)
        go.baie(m, e.neuve, m.lg / 2, 1.15, g + 17.0, g + 23.6, 2.0, None)
    for t, c, r, pans, haut in chapelles:
        for i, (p, q) in enumerate(zip(pans, pans[1:])):
            m = e.mur(p, q, (p[0] + q[0]) / 2 - c[0], (p[1] + q[1]) / 2 - c[1])
            if haut >= 10:
                go.baie(m, e.neuve, m.lg / 2, 1.15, g + 3.2, g + min(7.4, haut - 3), 1.9, 'verriere' if haut > 13 else None, unie='#6d675c')
            if haut > 13:
                m.bloc(e.claire, 0, m.lg, g + haut - 0.4, g + haut, 0.3, dessous=True)
            elif i in (1, 2, 3):
                f.echafaudage(a, bois, m.p, m.q, e.bas + 0.6, g + haut + 1.4, 0.35, 1.2, 2.2, 2.4)
            if i:
                dx, dz = e.dir((p[0] - c[0]) / r, (p[1] - c[1]) / r)
                go.contrefort(a, e.neuve, *e.p(*p), dx, dz, 1.0, [(e.bas, g + min(7.5, haut - 1), 1.3)] + ([(g + 8.3, g + haut - 1.2, 0.9)] if haut > 13 else []), depuis=-0.3)
                if haut > 13:
                    go.pinacle(a, e.neuve, *e.p(p[0] + (p[0] - c[0]) / r * 0.3, p[1] + (p[1] - c[1]) / r * 0.3), g + haut - 1.4, 0.8, 2.6, 6.4, e.angle, 2)
    for s in (-1, 1):
        haut = e.mur((u0, s * VAISSEAU), (COUVERT, s * VAISSEAU), 0, s)
        for u in (65.2, 73.0):
            fenetre_haute(e, haut, u - u0 if s > 0 else COUVERT - u, e.neuve)
        haut.bloc(e.claire, 0, haut.lg, g + MUR - 0.5, g + MUR, 0.4, dessous=True)
        haut.plaque(e.claire, 0, haut.lg, g + MUR, g + MUR + 1.0, 0.36, 'quadrilobes')
        bas = e.mur((u0, s * BAS_COTE), (ROND - 3, s * BAS_COTE), 0, s)
        for u in (65.2, 73.0, 81.0):
            go.baie(bas, e.neuve, u - u0 if s > 0 else ROND - 3 - u, 1.7, g + 3.6, g + 8.0, 2.5)
        bas.bloc(e.claire, 0, bas.lg, g + 12.6, g + 13.0, 0.3, dessous=True)
        m = e.mur((COUVERT + 0.4, s * VAISSEAU), (ROND, s * VAISSEAU), 0, s)
        f.echafaudage(a, bois, m.p, m.q, g + 13.0, g + 39.0, 0.35, 1.2, 2.3, 2.6)
    # Chèvre de levage en haut des murs, sa corde et son bloc
    tete = e.pt(ROND + 2.5, 5.0, 45.5)
    for u, v, y in ((ROND - 3, 6.4, 37.0), (ROND - 1, 6.4, 37.0), (ROND - 3, -6.4, 33.0)):
        f.poutre(a, 'couleurs', a.rgb(SOMBRE), e.pt(u, v, y), tete, 0.3)
    crochet = e.pt(ROND + 9.5, 10.0, 0)
    f.poutre(a, 'couleurs', a.rgb(SOMBRE), e.pt(ROND - 1, 2.5, 44.0), (crochet[0], tete[1] + 0.8, crochet[2]), 0.32)
    f.poutre(a, 'couleurs', a.rgb(CORDE), (crochet[0], tete[1] + 0.8, crochet[2]), (crochet[0], g + 26.0, crochet[2]), 0.07)
    f.boite(a, 'taille', a.rgb(BLOC), crochet[0], crochet[2], 1.3, 0.9, g + 25.1, g + 26.0, e.angle)
    for s in (-1, 1):           # la vieille tour : baies jumelles
        m = e.mur((VIEILLE_TOUR[0] - d, s * d), (VIEILLE_TOUR[0] + d, s * d), 0, s)
        for t in (0.32, 0.68):
            m.baie(a.rgb(BAIE), m.lg * t, 0.55, g + 48.4, g + 50.2, 0.05, 6)


def atelier(e):
    """Terrain des sacristies à bâtir (projet de 1878) : loge des tailleurs, grue de bois, blocs, palissade."""
    a = e.a
    bois, sombre, corde, bloc = (a.rgb(c) for c in (BOIS, SOMBRE, CORDE, BLOC))
    pieces = {p['id']: p for p in a.monument['pieces']}

    def boite(u, v, lu, lv, y0, y1, couleur, matiere='couleurs', angle=0.0):
        x, z = e.p(u, v)
        s = a.sol(x, z)
        f.boite(a, matiere, couleur, x, z, lu, lv, s + y0, s + y1, e.angle + angle)
    # Loge : poteaux, établis, toit de planches à deux pentes, ouverte devant
    loge = f.orienter(pieces['loge']['emprise'])
    cx, cz = f.centre(loge)
    s = a.sol(cx, cz)
    for x, z in loge:
        f.poutre(a, 'couleurs', sombre, (x, s - 0.5, z), (x, s + 3.2, z), 0.22)
    f.toit_croupe(a, 'couleurs', go.ombrer(bois, 0.9), loge, s + 3.1, 1.7, 0.5)
    f.dessus(a, 'couleurs', sombre, f.decaler(loge, 0.4), s + 3.08)
    f.toit_croupe(a, 'couleurs', bois, f.decaler(loge, -1.2), s + 0.02, 0.04)
    lg = max(range(4), key=lambda i: math.dist(loge[i], loge[(i + 1) % 4]))
    f.prisme(a, 'couleurs', bois, f.orienter([loge[lg], loge[(lg + 1) % 4], *(tuple(c * 0.96 + d * 0.04 for c, d in zip(loge[(lg + j) % 4], loge[(lg + i) % 4]))
                                                                                for j, i in ((1, 2), (0, 3)))]), s - 0.5, s + 3.1)
    for i, piece in enumerate(p for k, p in pieces.items() if k.startswith('blocs')):      # piles de blocs taillés
        px, pz = f.centre(piece['emprise'])
        s, ang = a.sol(px, pz), e.angle + 0.25 * (i % 3 - 1)
        ca, sa = math.cos(ang), math.sin(ang)
        for k, (dx, dz, y) in enumerate(((-1.05, -0.55, 0), (0.35, -0.6, 0), (-0.8, 0.6, 0), (0.75, 0.55, 0), (-0.4, 0.0, 0.75), (0.8, 0.0, 0.75))):
            f.boite(a, 'taille', go.ombrer(bloc, 0.94 + 0.03 * (k % 3)), px + dx * ca - dz * sa, pz + dx * sa + dz * ca, 1.2, 0.95, s + y - (0.3 if not y else 0), s + y + 0.74, ang + 0.05 * (k % 3 - 1))
    # Grue : mât haubané, flèche oblique, treuil à deux manivelles
    x, z = f.centre(pieces['grue']['emprise'])
    s = a.sol(x, z)
    f.boite(a, 'couleurs', sombre, x, z, 2.6, 2.6, s - 0.4, s + 0.35, e.angle)
    f.poutre(a, 'couleurs', bois, (x, s, z), (x, s + 17.0, z), 0.42)
    dx, dz = e.dir(0.45, -0.89)
    bout = (x + dx * 9.0, s + 18.5, z + dz * 9.0)
    f.poutre(a, 'couleurs', bois, (x + dx * 0.3, s + 5.0, z + dz * 0.3), bout, 0.32)
    f.poutre(a, 'couleurs', corde, (x, s + 16.8, z), bout, 0.08)
    for k in (1, 2, 3):
        t = math.atan2(dz, dx) + math.pi / 2 * k
        f.poutre(a, 'couleurs', corde, (x, s + 16.8, z), (x + 6.0 * math.cos(t), a.sol(x + 6.0 * math.cos(t), z + 6.0 * math.sin(t)), z + 6.0 * math.sin(t)), 0.06)
    f.poutre(a, 'couleurs', corde, bout, (bout[0], s + 7.5, bout[2]), 0.07)
    f.boite(a, 'taille', bloc, bout[0], bout[2], 1.4, 1.0, s + 6.6, s + 7.5, e.angle)
    f.poutre(a, 'couleurs', sombre, (x - dz * 0.9, s + 1.2, z + dx * 0.9), (x + dz * 0.9, s + 1.2, z - dx * 0.9), 0.5)
    # Palissade de planches
    for m in a.monument.get('murs', []):
        for p, q in zip(m['ligne'], m['ligne'][1:]):
            lg = math.dist(p, q)
            n = max(1, round(lg / 2.4))
            for k in range(n):
                p0, p1 = ((p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t) for t in (k / n, (k + 1) / n))
                mx, mz = (p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2
                y = min(a.sol(*p0), a.sol(*p1))
                f.boite(a, 'couleurs', go.ombrer(bois, 0.86 + 0.07 * (k % 3)), mx, mz, lg / n, 0.12, y - 0.3, y + m['hauteur'], math.atan2(q[1] - p[1], q[0] - p[0]))
                f.boite(a, 'couleurs', sombre, *p0, 0.2, 0.2, y - 0.3, y + m['hauteur'] + 0.2, 0)
