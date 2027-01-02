"""
Palais Saint-Pierre (#863), place des Terreaux, à Lyon : ancienne abbaye de bénédictines du XVIIe siècle, musée depuis 1803.

Longue façade de vingt et une travées : deux pavillons de trois, deux corps de quatre, un avant-corps de sept sous un belvédère ; rez-de-chaussée et entresol,
puis deux étages entre de grands pilastres, balustrade. Travées et étages relevés sur une photographie de 2026 ; une photographie de 1865-1881 et celle de Jules
Sylvestre montrent le même ordre (regardées, non copiées). Hauteurs : LiDAR HD de l'IGN. Dessin plausible : côtés, cour, devantures du rez-de-chaussée.
Plan dans 1880.json : `repere.contour` (dehors) et `repere.jardin` (bord de la cour), en u, v ; u vers le dedans, v vers l'ouest.
"""
import formes as f
import gothique as go
import pierre_de_lyon as pl
import repere as re

TEXTURES = pl.TEXTURES
PIERRE, MOULURE, BOIS, TUILE, ARDOISE = '#f2dfba', '#e0cba2', '#6b5a48', '#a8836a', '#8c9791'
REZ, ETAGE, FRISE, CORNICHE, HAUT = 9.2, 10.0, 21.6, 23.8, 25.0
BELVEDERE, DEMI_BELVEDERE, AILE, GALERIE, TERRASSE = 30.2, 6.6, 10.6, 4.0, 9.0
# Milieux des travées depuis l'axe, côté ouest (l'autre côté est le même) ; pilastres entre elles
TRAVEES = (0.0, 4.7, 8.9, 13.1, 18.4, 23.6, 28.8, 34.0, 39.2, 43.3, 47.4)
PILASTRES = (2.6, 6.8, 11.0, 15.4, 21.0, 26.2, 31.4, 36.6, 41.2, 45.4, 49.4)


def construire(a):
    c = pl.plan(a, PIERRE, MOULURE)
    c.bois, c.tuile, c.ardoise = a.rgb(BOIS), a.rgb(TUILE), a.rgb(ARDOISE)
    dehors = [tuple(p) for p in a.monument['repere']['contour']]
    murs = [c.face(*p, *q) for p, q in zip(dehors, dehors[1:] + dehors[:1])]
    for m in murs:
        devant = m.nx * c.ux + m.nz * c.uz < -0.99 and m.lg > 50
        corps(c, m, (facade if devant else cote))
    jardin = [tuple(p) for p in a.monument['repere']['jardin']]
    cour(c, jardin)
    toits(c, dehors, jardin)
    belvedere(c)


def corps(c, m, habiller):
    for y0, y1 in ((c.bas, REZ), (REZ, CORNICHE)) if c.detail else ((c.bas, CORNICHE),):
        f.paroi(c.a, 'calcaire', c.pierre, m.p, m.q, c.g + y0, c.g + y1)
    for y0, y1, e in ((REZ, ETAGE, 0.35), (FRISE, FRISE + 0.35, 0.2), (CORNICHE - 0.6, CORNICHE, 0.7)):
        m.barre(c.claire, 0, m.lg, y0, y1, e)
    m.barre(c.claire, 0, m.lg, CORNICHE, HAUT, 0.2, -0.25, False)
    if m.lg > 6:
        habiller(c, m)
        if c.detail:
            n = round(m.lg / 1.0)
            for k in range(n):                              # jours de la balustrade
                u = m.lg * (k + 0.5) / n
                m.pan(c.ombre, [(u - 0.3, CORNICHE + 0.2, 0.32), (u + 0.3, CORNICHE + 0.2, 0.32), (u + 0.3, HAUT - 0.2, 0.32), (u - 0.3, HAUT - 0.2, 0.32)], (0, 0, 1))


def baie(c, m, u, demi, y0, y1):
    (pl.croisee if c.detail else pl.vitre)(c, m, u, demi, y0, y1)


def facade(c, m):
    axe = m.lg / 2
    for v in TRAVEES:
        for u in {axe - v, axe + v}:
            baie(c, m, u, 0.75, 11.4, 14.8)
            baie(c, m, u, 0.72, 17.3, 20.0)
            if c.detail:
                m.barre(c.claire, u - 1.25, u + 1.25, 15.5, 15.7, 0.3)
                m.pan(c.claire, [(u - 1.3, 15.7, 0.3), (u + 1.3, 15.7, 0.3), (u, 16.4, 0.3)], (0, 0, 1))
                m.pan(go.ombrer(c.claire, 0.72), [(u - 0.85, 15.75, 0.42), (u + 0.85, 15.75, 0.42), (u, 16.18, 0.42)], (0, 0, 1))
                m.pan(c.ombre, [(u - 0.7, ETAGE + 0.15, 0.47), (u + 0.7, ETAGE + 0.15, 0.47), (u + 0.7, ETAGE + 0.85, 0.47), (u - 0.7, ETAGE + 0.85, 0.47)], (0, 0, 1))
            if v == 0:
                continue
            baie(c, m, u, 0.7, 5.9, 7.1)
            large = 0.75 if v in (43.3, 8.9) else 1.25
            m.pan(c.bois, [(u - large, 0.1, 0.2), (u + large, 0.1, 0.2), (u + large, 4.0, 0.2), (u - large, 4.0, 0.2)], (0, 0, 1))
            if c.detail:
                m.pan(c.verre, [(u - large + 0.15, 1.0, 0.3), (u + large - 0.15, 1.0, 0.3), (u + large - 0.15, 3.0, 0.3), (u - large + 0.15, 3.0, 0.3)], (0, 0, 1))
                m.barre(c.claire, u - large - 0.25, u + large + 0.25, 4.05, 4.35, 0.15)
    for v in PILASTRES:
        for u in (axe - v, axe + v):
            m.barre(c.claire, u - 0.42, u + 0.42, ETAGE, FRISE, 0.22)
            if c.detail:
                m.barre(c.claire, u - 0.55, u + 0.55, FRISE - 1.15, FRISE - 0.1, 0.34)
                m.barre(c.pierre, u - 0.5, u + 0.5, 0, REZ, 0.14)
    porte(c, m, axe)


def porte(c, m, u):
    m.pan(c.noir, [(u - 1.45, 0.3, 0.2), (u + 1.45, 0.3, 0.2), (u + 1.45, 5.4, 0.2), (u - 1.45, 5.4, 0.2)], (0, 0, 1))
    m.barre(c.claire, u - 2.9, u + 2.9, 6.3, 7.2, 1.3)
    m.pan(c.claire, [(u - 3.0, 7.2, 1.3), (u + 3.0, 7.2, 1.3), (u, 8.5, 1.3)], (0, 0, 1))
    for s in (-1, 1):
        m.pan(c.claire, [(u + s * 3.0, 7.2, 1.3), (u, 8.5, 1.3), (u, 8.5, 0), (u + s * 3.0, 7.2, 0)], (s, 2, 0))
        x, z = m.xz(u + s * 2.2, 0.9)
        f.prisme(c.a, 'couleurs', c.claire, f.cercle(x, z, 0.38, 8 if c.detail else 4), c.g + c.bas, c.g + 6.3, False)
    if c.detail:
        for s in (-1, 1):
            m.pan(c.bois, [(u + s * 0.72 - 0.66, 0.3, 0.32), (u + s * 0.72 + 0.66, 0.3, 0.32), (u + s * 0.72 + 0.66, 4.1, 0.32), (u + s * 0.72 - 0.66, 4.1, 0.32)], (0, 0, 1))


def cote(c, m):
    for u in re.travees(m, 5.2):
        for demi, y0, y1 in ((0.8, 1.0, 4.0), (0.7, 5.9, 7.1), (0.75, 11.4, 14.8), (0.72, 17.3, 20.0)):
            pl.vitre(c, m, u, demi, y0, y1)
            if c.detail and y0 > 11:
                m.barre(c.claire, u - demi - 0.25, u + demi + 0.25, y1 + 0.2, y1 + 0.5, 0.2)


def cour(c, jardin):
    """Cour du palais, vue du drone seulement : deux étages de fenêtres au-dessus d'une galerie basse à terrasse."""
    dedans = f.decaler(c.poly(jardin), -GALERIE)
    for poly, y0, y1 in ((c.poly(jardin), TERRASSE, CORNICHE), (dedans, c.bas, TERRASSE)):
        for p, q in zip(poly, poly[1:] + poly[:1]):
            m = re.nd.Mur(c, q, p)                          # murs tournés vers le jardin
            f.paroi(c.a, 'calcaire', c.pierre, m.p, m.q, c.g + y0, c.g + y1)
            for u in re.travees(m, 5.4):
                if y0 == TERRASSE:
                    for a_, b in ((11.4, 14.8), (17.3, 20.0)):
                        pl.vitre(c, m, u, 0.8, a_, b)
                else:
                    m.pan(c.ombre, [(*p_, 0.04) for p_ in m.arc(u, 1.7, 0.2, 5.0, 1.7, 2)], (0, 0, 1))
    grand = c.poly(jardin)
    for p, q, r, s in zip(grand, grand[1:] + grand[:1], dedans, dedans[1:] + dedans[:1]):
        go.pan(c.a, 'couleurs', go.ombrer(c.claire, 0.85), [(x, c.g + TERRASSE, z) for x, z in (p, q, s, r)], (0, 1, 0))


def toits(c, dehors, jardin):
    """Quatre ailes : versants de tuiles vers la cour et vers la rue, derrière la balustrade."""
    (u0, u1), (v0, v1) = ((min(p[k] for p in jardin), max(p[k] for p in jardin)) for k in (0, 1))
    grand = [(min(max(u, 0.0), 77.0), v) for u, v in ((0, -50), (0, 50), (77, 55), (77, -44.5))]
    petit = [(u0, v0), (u0, v1), (u1, v1), (u1, v0)]
    for k in range(4):
        p, q, r, s = grand[k], grand[(k + 1) % 4], petit[(k + 1) % 4], petit[k]
        faite = [tuple((x + y) / 2 for x, y in zip(p, s)), tuple((x + y) / 2 for x, y in zip(q, r))]
        for a_, b in ((p, q), (s, r)):
            c.pan(c.tuile, [(*a_, CORNICHE), (*b, CORNICHE), (*faite[1], CORNICHE + 2.2), (*faite[0], CORNICHE + 2.2)], (0, 0, 1))


def belvedere(c):
    """Attique carré au milieu de la façade, trois fenêtres, balustrade."""
    faces = c.tour(0.1, AILE, -DEMI_BELVEDERE, DEMI_BELVEDERE)
    for m in faces:
        f.paroi(c.a, 'calcaire', c.pierre, m.p, m.q, c.g + CORNICHE, c.g + BELVEDERE - 1.0)
        m.barre(c.claire, 0, m.lg, BELVEDERE - 1.3, BELVEDERE - 1.0, 0.4)
        m.barre(c.claire, 0, m.lg, BELVEDERE - 1.0, BELVEDERE, 0.15, -0.2, False)
        for k in (-1, 0, 1):
            baie(c, m, m.lg / 2 + k * (4.0 if m is faces[0] else 3.0), 0.7, 25.6, 28.2)
    f.dessus(c.a, 'couleurs', c.ardoise, c.poly([(0.2, -DEMI_BELVEDERE), (AILE, -DEMI_BELVEDERE), (AILE, DEMI_BELVEDERE), (0.2, DEMI_BELVEDERE)]), c.g + BELVEDERE - 0.9)
    for s in (-1, 1):                                       # ailerons courbes au pied
        faces[0].pan(c.claire, [(DEMI_BELVEDERE + s * DEMI_BELVEDERE, HAUT, 0.1), (DEMI_BELVEDERE + s * (DEMI_BELVEDERE + 2.6), HAUT, 0.1), (DEMI_BELVEDERE + s * (DEMI_BELVEDERE + 0.9), 26.2, 0.1),
                                (DEMI_BELVEDERE + s * DEMI_BELVEDERE, 28.2, 0.1)], (0, 0, 1))
