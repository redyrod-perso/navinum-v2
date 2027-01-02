"""
Le temple du Change, à Lyon, en 1880 (#861) : ancienne bourse de Simon Gourdet (1631-1653), refaite sur les dessins de Soufflot en 1748-1750, temple
protestant depuis 1803.

Cinq arcades en façade, deux sur chaque côté de l'avant-corps ; étage de cinq fenêtres entre des colonnes engagées, balustrade et grand cartouche. Emprise : IGN. Étages
relevés sur des photographies d'aujourd'hui (regardées, non copiées). Dessin plausible : perron et garde-corps, teintes, portes, côtés derrière les arcades.
Les deux horloges d'aujourd'hui ne sont pas dessinées : aucune source ne dit qu'elles y étaient en 1880.

Repère : u depuis la façade vers le fond, v vers le nord.
"""
import math

import formes as f
import gothique as go
import ordonnance as o
import pierre_de_lyon as pl
import repere as re

TEXTURES = pl.TEXTURES
PIERRE, MOULURE, ROSE, BOIS, TUILE = '#ffeac6', '#e4d0aa', '#f2c8a2', '#8b9a98', '#a8836a'

ARCADES, PAS = 5, 3.85
DEMI, FOND, AVANT = 10.4, 25.2, 9.5                 # demi-façade, profondeur, avant-corps
TERRASSE, ETAGE, ENTABLEMENT, CORNICHE, HAUT = 1.35, 8.8, 14.2, 15.2, 16.5
PERRON, MARCHES = 4.0, 5.6                          # avancée, demi-largeur des marches
NAISSANCE, LARGE = 5.1, 1.25


def construire(a):
    c = pl.plan(a, PIERRE, MOULURE)
    c.rose, c.bois, c.tuile = a.rgb(ROSE), a.rgb(BOIS), a.rgb(TUILE)
    faces = c.tour(0, FOND, -DEMI, DEMI)
    devant = faces[0]
    places = [devant.lg / 2 + PAS * (k - (ARCADES - 1) / 2) for k in range(ARCADES)]
    etages(c, devant, places)
    for m, sens in ((faces[1], 1), (faces[3], -1)):         # côtés : l'avant-corps, puis le mur de la grande salle
        bout = (0.0, AVANT) if sens > 0 else (m.lg - AVANT, m.lg)
        reste = (AVANT, m.lg) if sens > 0 else (0.0, m.lg - AVANT)
        etages(c, m, [bout[0] + 2.9, bout[1] - 2.9], *bout)
        f.paroi(c.a, 'calcaire', c.pierre, m.xz(reste[0]), m.xz(reste[1]), c.g + c.bas, c.g + CORNICHE, reste[0])
        for k in range(3):
            u = reste[0] + (reste[1] - reste[0]) * (k + 0.5) / 3
            for y0, y1 in ((3.2, 6.2), (10.0, 12.8)):
                (re.croisee if c.detail else re.vitre)(c, m, u, 0.7, y0, y1)
        m.barre(c.claire, *reste, CORNICHE - 0.4, CORNICHE, 0.4)
    f.paroi(c.a, 'calcaire', c.pierre, faces[2].p, faces[2].q, c.g + c.bas, c.g + CORNICHE)
    for m, u0, u1 in ((devant, 0, devant.lg), (faces[1], 0, AVANT), (faces[3], FOND - AVANT, FOND)):
        couronnement(c, m, u0, u1, [devant.lg / 2 + PAS * (k - ARCADES / 2) for k in range(ARCADES + 1)] if m is devant else [u0 + 0.5, u1 - 0.5])
    cartouche(c, devant)
    f.dessus(c.a, 'couleurs', go.ombrer(c.claire, 0.8), c.poly([(0, -DEMI), (AVANT, -DEMI), (AVANT, DEMI), (0, DEMI)]), c.g + CORNICHE)
    f.toit_croupe(c.a, 'couleurs', c.tuile, c.poly([(0.6, -DEMI + 0.5), (FOND, -DEMI + 0.5), (FOND, DEMI - 0.5), (0.6, DEMI - 0.5)]), c.g + CORNICHE, 1.6, 0.0)
    perron(c)


def etages(c, m, places, u0=0.0, u1=None):
    """Rez-de-chaussée de pierre rose percé d'arcades fermées de portes, corniche, étage aux fenêtres hautes entre des colonnes engagées."""
    u1 = m.lg if u1 is None else u1
    bornes = [u0] + [(p + q) / 2 for p, q in zip(places, places[1:])] + [u1]
    claire, c.pierre = c.pierre, c.rose
    for u, g0, g1 in zip(places, bornes, bornes[1:]):
        if c.detail:
            m.perce(u, LARGE, NAISSANCE, LARGE, c.bas, ETAGE - 0.9, g0, g1, bas=TERRASSE)
            arc(c, m, u)
        else:
            f.paroi(c.a, 'calcaire', c.pierre, m.xz(g0), m.xz(g1), c.g + c.bas, c.g + ETAGE - 0.9, g0)
            m.pan(c.bois, [(u - LARGE, TERRASSE, 0.1), (u + LARGE, TERRASSE, 0.1), (u + LARGE, NAISSANCE, 0.1), (u + LARGE * 0.7, NAISSANCE + LARGE * 0.7, 0.1), (u, NAISSANCE + LARGE, 0.1),
                           (u - LARGE * 0.7, NAISSANCE + LARGE * 0.7, 0.1), (u - LARGE, NAISSANCE, 0.1)], (0, 0, 1))
    if c.detail:
        for u in bornes[1:-1]:                              # pilastres plats entre les arcades
            m.barre(c.rose, u - 0.3, u + 0.3, TERRASSE, ETAGE - 0.9, 0.12)
            m.barre(c.rose, u - 0.4, u + 0.4, ETAGE - 1.35, ETAGE - 1.1, 0.2)
        for u in (u0 + 0.35, u1 - 0.35):                    # bossages des angles
            for k in range(8):
                m.barre(c.rose, u - 0.42, u + 0.42, TERRASSE + 0.1 + 0.78 * k, TERRASSE + 0.68 + 0.78 * k, 0.16)
    c.pierre = claire
    m.barre(c.claire, u0 - 0.1, u1 + 0.1, ETAGE - 0.9, ETAGE - 0.45, 0.15)
    m.barre(c.claire, u0 - 0.55, u1 + 0.55, ETAGE - 0.45, ETAGE, 0.65)
    f.paroi(c.a, 'calcaire', c.pierre, m.xz(u0), m.xz(u1), c.g + ETAGE, c.g + ENTABLEMENT, u0)
    for u in places:
        if not c.detail:
            re.vitre(c, m, u, 0.72, 10.1, 12.9)
            continue
        re.croisee(c, m, u, 0.72, 10.1, 12.9)
        m.barre(c.claire, u - 1.15, u + 1.15, 13.25, 13.55, 0.3)
        for s in (-1, 1):
            m.barre(c.claire, u + s * 1.0 - 0.12, u + s * 1.0 + 0.12, 10.0, 13.25, 0.12)
        m.balustrade(ETAGE, 0.95, 0.42, 0.52, u - 1.3, u + 1.3)
    pleins = [places[0] - PAS / 2] + bornes[1:-1] + [places[-1] + PAS / 2] if u1 - u0 > 12 else bornes[1:-1] + [u0 + 0.55, u1 - 0.55]
    for u in pleins:
        m.barre(c.claire, u - 0.48, u + 0.48, ETAGE, ETAGE + 0.95, 0.5)
        if c.detail:
            x, z = m.xz(u, 0.12)
            o.revolution(c.a, 'couleurs', c.claire, x, z, [(0.42, c.g + ETAGE + 0.95), (0.34, c.g + ETAGE + 1.15), (0.3, c.g + ENTABLEMENT - 0.4)], 8)
            m.barre(c.claire, u - 0.44, u + 0.44, ENTABLEMENT - 0.4, ENTABLEMENT, 0.52)
        else:
            m.pan(c.claire, [(u - 0.3, ETAGE + 0.95, 0.3), (u + 0.3, ETAGE + 0.95, 0.3), (u + 0.3, ENTABLEMENT, 0.3), (u - 0.3, ENTABLEMENT, 0.3)], (0, 0, 1))


def arc(c, m, u):
    """Porte à deux vantaux au fond de l'arcade, imposte vitrée en éventail."""
    rayon = [(u + LARGE * math.cos(math.pi * k / 8), NAISSANCE + LARGE * math.sin(math.pi * k / 8)) for k in range(9)]
    for (xa, ya), (xb, yb) in zip([(u + LARGE, TERRASSE)] + rayon, rayon + [(u - LARGE, TERRASSE)]):
        m.pan(go.ombrer(c.rose, 0.75), [(xa, ya, 0), (xb, yb, 0), (xb, yb, -0.5), (xa, ya, -0.5)], (u - (xa + xb) / 2, NAISSANCE - (ya + yb) / 2 if ya > NAISSANCE or yb > NAISSANCE else 0, 0))
    m.pan(c.bois, [(u - LARGE, TERRASSE, -0.5), (u + LARGE, TERRASSE, -0.5), (u + LARGE, NAISSANCE, -0.5), (u - LARGE, NAISSANCE, -0.5)], (0, 0, 1))
    m.pan(c.verre, [(x, y, -0.5) for x, y in rayon], (0, 0, 1))
    m.barre(go.ombrer(c.bois, 1.1), u - LARGE, u + LARGE, NAISSANCE - 0.12, NAISSANCE + 0.12, -0.34, -0.5)
    m.pan(go.ombrer(c.bois, 0.6), [(u - 0.03, TERRASSE, -0.38), (u + 0.03, TERRASSE, -0.38), (u + 0.03, NAISSANCE, -0.38), (u - 0.03, NAISSANCE, -0.38)], (0, 0, 1))
    for s in (-1, 1):
        for y0, y1 in ((TERRASSE + 0.25, TERRASSE + 1.0), (TERRASSE + 1.2, NAISSANCE - 0.3)):
            m.barre(go.ombrer(c.bois, 1.12), u + s * 0.62 - 0.42, u + s * 0.62 + 0.42, y0, y1, -0.38, -0.5, False)
    for k in range(1, 6):
        t = math.pi * k / 6
        cu, cy = math.cos(t), math.sin(t)
        m.pan(go.ombrer(c.bois, 1.1), [(u + cu * r - cy * 0.04 * s, NAISSANCE + cy * r + cu * 0.04 * s, -0.38) for r, s in ((0.1, -1), (LARGE, -1), (LARGE, 1), (0.1, 1))], (0, 0, 1))
    dehors = [(u + (x - u) * 1.2, NAISSANCE + (y - NAISSANCE) * 1.2) for x, y in rayon]
    m.ruban(go.ombrer(c.rose, 1.06), rayon[::-1], dehors[::-1], 0.06)
    m.barre(c.rose, u - 0.18, u + 0.18, NAISSANCE + LARGE - 0.05, NAISSANCE + LARGE + 0.75, 0.24)


def couronnement(c, m, u0, u1, pleins):
    m.barre(c.claire, u0, u1, ENTABLEMENT, ENTABLEMENT + 0.5, 0.2)
    m.barre(c.claire, u0 - 0.6, u1 + 0.6, CORNICHE - 0.5, CORNICHE, 0.75)
    m.balustrade(CORNICHE, HAUT - CORNICHE, 0.3, 0.6, u0, u1)
    if c.detail:
        for u in pleins:
            m.barre(c.claire, max(u0, u - 0.5), min(u1, u + 0.5), CORNICHE, HAUT + 0.1, 0.42)
        n = round((u1 - u0) / 0.7)
        for k in range(n):                                  # triglyphes de la frise, en ombre
            u = u0 + (u1 - u0) * (k + 0.5) / n
            m.pan(c.ombre, [(u - 0.13, CORNICHE - 0.68, 0.3), (u + 0.13, CORNICHE - 0.68, 0.3), (u + 0.13, CORNICHE - 0.5, 0.3), (u - 0.13, CORNICHE - 0.5, 0.3)], (0, 0, 1))


def cartouche(c, m):
    """Grand cartouche sculpté au milieu de la balustrade, sans armoiries."""
    u = m.lg / 2
    m.barre(c.claire, u - 1.9, u + 1.9, CORNICHE, HAUT + 0.15, 0.45)
    m.pan(c.claire, [(u - 1.7, HAUT + 0.15, 0.4), (u + 1.7, HAUT + 0.15, 0.4), (u + 1.0, HAUT + 1.0, 0.4), (u + 0.75, HAUT + 2.0, 0.4), (u, HAUT + 2.4, 0.4), (u - 0.75, HAUT + 2.0, 0.4), (u - 1.0, HAUT + 1.0, 0.4)],
          (0, 0, 1))
    m.pan(go.ombrer(c.claire, 0.85), [(u - 1.7, HAUT + 0.15, -0.1), (u + 1.7, HAUT + 0.15, -0.1), (u + 1.0, HAUT + 1.0, -0.1), (u, HAUT + 2.4, -0.1), (u - 1.0, HAUT + 1.0, -0.1)], (0, 0, -1))
    if c.detail:
        m.pan(go.ombrer(c.claire, 0.72), [(u + 0.55 * math.cos(math.pi * k / 5), HAUT + 1.25 + 0.72 * math.sin(math.pi * k / 5), 0.5) for k in range(10)], (0, 0, 1))
        for s in (-1, 1):
            m.anneau(c.claire, u + s * 1.25, HAUT + 0.55, 0.14, 0.4, 0.52, 8)


def perron(c):
    """Terrasse devant les portes, marches au milieu, garde-corps de fer à croisillons."""
    for s in (-1, 1):
        v0, v1 = sorted((s * MARCHES, s * (DEMI + 0.2)))
        c.boite(-PERRON, 0, v0, v1, c.bas, TERRASSE, couleur=c.pierre)
    c.boite(-1.7, 0, -MARCHES, MARCHES, c.bas, TERRASSE, couleur=c.pierre)
    n = 8 if c.detail else 3
    for k in range(n):
        y0, y1 = TERRASSE * k / n, TERRASSE * (k + 1) / n
        u0, u1 = -PERRON + 2.3 * k / n, -PERRON + 2.3 * (k + 1) / n
        c.pan(c.pierre, [(u0, -MARCHES, y0 if k else c.bas), (u0, MARCHES, y0 if k else c.bas), (u0, MARCHES, y1), (u0, -MARCHES, y1)], (-1, 0, 0))
        c.pan(c.claire, [(u0, -MARCHES, y1), (u0, MARCHES, y1), (u1, MARCHES, y1), (u1, -MARCHES, y1)], (0, 0, 1))
    if not c.detail:
        return
    for s in (-1, 1):
        bord = s * (DEMI + 0.05)
        for p, q in (((-PERRON + 0.1, s * MARCHES), (-PERRON + 0.1, bord)), ((-PERRON + 0.1, bord), (-0.1, bord)), ((-1.8, s * MARCHES), (-PERRON + 0.1, s * MARCHES))):
            lg = math.dist(p, q)
            n = max(1, round(lg / 1.6))
            for h in (0.15, 1.0):
                re.perche(c, c.fer, c.pt(*p, TERRASSE + h), c.pt(*q, TERRASSE + h), 0.035)
            for k in range(n):
                a_, b = ((p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t) for t in (k / n, (k + 1) / n))
                re.perche(c, c.fer, c.pt(*b, TERRASSE), c.pt(*b, TERRASSE + 1.05), 0.035)
                for h0, h1 in ((0.15, 1.0), (1.0, 0.15)):
                    re.perche(c, c.fer, c.pt(*a_, TERRASSE + h0), c.pt(*b, TERRASSE + h1), 0.022)
