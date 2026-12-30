"""
L'Hôtel-Dieu de Paris, tout neuf en juillet 1880 (#754) : hôpital de Gilbert et Diet, rebâti de 1867 à 1878 au nord du parvis ; l'ancien, au sud, a disparu.

Emprise et hauteur (23,4 m) : IGN, redessinées aile par aile, sans les constructions basses des cours. Deux longs corps, des ailes en peigne sur les
rues, un corps bas à l'entrée, un grand jardin entre les galeries. Élévations relevées sur des photographies d'aujourd'hui : arcades au
rez-de-chaussée, fenêtres droites, petites baies cintrées sous la corniche, toits de zinc à faible pente, souches. Dessin plausible : nombre des
travées, galeries du jardin, hauteur du corps d'entrée.

Repère : u vers le nord, du parvis au quai ; v vers l'est. AILES : (u0, u1, v0, v1, hauteur de corniche).
"""
import math

import formes as f
import gothique as go
import notre_dame as nd
from repere import TEXTURES, Plan, croisee, travees, vitre  # noqa: F401 (TEXTURES : lu par ville.py)

PIERRE, ZINC, HAUT, TOIT = '#ebe0c6', '#8d979c', 18.6, 4.6
AILES = (
    # deux longs corps, de part et d'autre du jardin
    (10.0, 156.0, -53.0, -36.8, HAUT), (12.0, 156.0, -90.0, -74.5, HAUT),
    # parvis : pavillons et entrée basse
    (0.0, 10.0, -49.5, -0.5, HAUT - 2.4), (-1.2, 12.0, -88.0, -73.6, HAUT), (-1.5, 8.2, -123.0, -88.0, HAUT - 2.4), (1.4, 12.6, -73.6, -49.5, 8.6),
    # peigne de l'est
    (38.0, 48.4, -36.8, -0.8, HAUT - 2.4), (86.0, 97.0, -36.8, -1.2, HAUT - 2.4), (134.2, 145.2, -36.8, -1.7, HAUT - 2.4),
    # peigne de l'ouest
    (37.2, 48.2, -126.0, -90.0, HAUT - 2.4), (84.9, 95.6, -131.0, -90.0, HAUT - 2.4), (131.4, 141.6, -135.5, -90.0, HAUT - 2.4),
    # quai
    (156.0, 169.0, -138.0, -1.8, HAUT - 2.4), (155.0, 169.4, -88.0, -43.0, HAUT),
    # traverses du jardin
    (36.4, 44.0, -74.5, -53.0, 11.5), (120.0, 132.0, -74.5, -53.0, HAUT),
)
GALERIES = ((10.0, 38.0, -7.0, -1.0), (8.4, 37.2, -125.0, -118.5), (145.2, 156.0, -6.6, -2.0), (141.6, 156.0, -136.5, -131.5))


def construire(a):
    c = Plan(a, ZINC, PIERRE)
    for aile in AILES:
        corps(c, *aile)
    for u0, u1, v0, v1 in GALERIES:
        galerie(c, u0, u1, v0, v1)
    entree(c)


def dans(u, v, sauf=None):
    return any(a <= u <= b and p <= v <= q for a, b, p, q, *_ in AILES if (a, b, p, q) != sauf)


def corps(c, u0, u1, v0, v1, haut):
    c.boite(u0, u1, v0, v1, c.bas, haut, couvrir=False)
    f.toit_croupe(c.a, 'couleurs', c.plomb, c.poly([(u0, v0), (u1, v0), (u1, v1), (u0, v1)]), c.g + haut, TOIT if haut > 12 else 2.6, 0.7)
    for m in c.tour(u0, u1, v0, v1):
        facade(c, m, haut, (u0, u1, v0, v1))
    if c.detail and haut > 12:             # souches de cheminée le long du faîte
        long_u = u1 - u0 > v1 - v0
        n = max(1, int(max(u1 - u0, v1 - v0) // 18))
        for k in range(n):
            t = (k + 0.5) / n
            u, v = (u0 + (u1 - u0) * t, (v0 + v1) / 2 + 2.4) if long_u else ((u0 + u1) / 2 + 2.4, v0 + (v1 - v0) * t)
            c.boite(u - 0.9, u + 0.9, v - 0.5, v + 0.5, haut + 1.5, haut + TOIT + 1.3, 'couleurs', c.claire)


def facade(c, m, haut, moi):
    """Une travée tous les 3,9 m : arcade, fenêtre, petite baie cintrée ; rien là où une autre aile est accolée."""
    def libre(u):
        x, z = m.xz(u, 0.6)
        du, dz = x - c.cx, z - c.cz
        return not dans(du * c.ux + dz * c.uz, -du * c.uz + dz * c.ux, moi)
    libres = [u for u in travees(m, 3.9) if libre(u)]
    # Façades soignées : le parvis, le quai et les pignons sur les deux rues ; le reste donne sur les cours
    du, dv = m.nx * c.ux + m.nz * c.uz, -m.nx * c.uz + m.nz * c.ux
    rue = du < -0.9 and moi[0] < 3 or du > 0.9 and moi[1] > 168 or dv > 0.9 and moi[3] > -3 or dv < -0.9 and moi[2] < -118
    for u in libres:
        if not rue or not c.detail:
            for y0, y1, demi in ((0.9, 4.4, 1.05), (6.9, 9.6, 0.7), (12.0, 13.9, 0.8), (15.8, 17.2, 0.6)):
                if y1 < haut - 0.8:
                    vitre(c, m, u, demi, y0, y1)
            continue
        croisee(c, m, u, 1.05, 0.9, 3.6, cintre=True)
        if haut > 10:
            croisee(c, m, u, 0.7, 6.9, 9.6)
        if haut > 14:
            croisee(c, m, u, 0.85, 12.0, 13.2, cintre=True)
        if haut > 18:
            croisee(c, m, u, 0.6, 15.8, 17.2)
    if not libres:
        return
    pas = m.lg / max(1, round(m.lg / 3.9)) / 2
    a_, b = libres[0] - pas, libres[-1] + pas
    for y, e in ((5.6, 0.25), (11.0, 0.25)):
        if y < haut - 2:
            m.barre(c.claire, a_, b, y - 0.35, y, e)
    m.barre(c.claire, a_ - 0.3, b + 0.3, haut - 0.6, haut, 0.55)
    if c.detail:                           # chaînes d'angle
        for u in (0.45, m.lg - 0.45):
            if libre(u):
                m.barre(c.claire, u - 0.45, u + 0.45, 0, haut - 0.6, 0.1)


def galerie(c, u0, u1, v0, v1):
    """Portique bas qui ferme une cour sur la rue."""
    c.boite(u0, u1, v0, v1, c.bas, 6.4)
    for m in c.tour(u0, u1, v0, v1):
        if m.lg > 9:
            for u in travees(m, 3.6):
                croisee(c, m, u, 1.15, 0.6, 3.6, True, True)
            m.barre(c.claire, 0, m.lg, 5.9, 6.5, 0.3)


def entree(c):
    """Entrée du parvis : trois grandes arches, fronton bas, table de pierre où le nom se lit ; grille devant."""
    m = c.face(1.4, -73.6, 1.4, -49.5)
    g = m.lg / 2
    m.pile(g - 7.2, g + 7.2, c.bas, 9.4, 0.7)
    for k in (-1, 0, 1):
        u, r = g + k * 4.4, 1.6
        arc = [(u - r, 0.1)] + [(u - r * math.cos(math.pi * j / 6), 4.6 + r * math.sin(math.pi * j / 6)) for j in range(7)] + [(u + r, 0.1)]
        m.pan(c.noir, [(*p, 0.76) for p in arc], (0, 0, 1))
        if c.detail:
            m.ruban(c.claire, arc, [(u + (x - u) * 1.2, y + (0.3 if y > 4.6 else 0)) for x, y in arc], 0.86, 0.8)
    m.barre(c.claire, g - 7.6, g + 7.6, 9.0, 9.6, 1.0)
    m.pan(c.claire, [(g - 7.6, 9.6, 0.9), (g + 7.6, 9.6, 0.9), (g, 12.0, 0.9)], (0, 0, 1))
    m.pan(c.plomb, [(g - 7.6, 9.6, 0.9), (g, 12.0, 0.9), (g, 12.0, -5.0), (g - 7.6, 9.6, -5.0)], (-1, 2, 0))
    m.pan(c.plomb, [(g + 7.6, 9.6, 0.9), (g, 12.0, 0.9), (g, 12.0, -5.0), (g + 7.6, 9.6, -5.0)], (1, 2, 0))
    if not c.detail:
        return
    m.barre(go.ombrer(c.claire, 1.12), g - 3.7, g + 3.7, 7.0, 8.4, 0.9)
    lettres(c, m, 'HOTEL-DIEU', g, 7.3, 0.8, 0.92)


# Lettres droites, en traits sur une grille de 2 × 4
TRAITS = {'H': ((0, 0, 0, 4), (2, 0, 2, 4), (0, 2, 2, 2)), 'O': ((0, 0, 0, 4), (2, 0, 2, 4), (0, 0, 2, 0), (0, 4, 2, 4)), 'T': ((1, 0, 1, 4), (0, 4, 2, 4)),
          'E': ((0, 0, 0, 4), (0, 0, 2, 0), (0, 2, 1.6, 2), (0, 4, 2, 4)), 'L': ((0, 0, 0, 4), (0, 0, 2, 0)), '-': ((0.4, 2, 1.6, 2),),
          'D': ((0, 0, 0, 4), (0, 0, 1.4, 0), (0, 4, 1.4, 4), (1.4, 0, 2, 0.9), (2, 0.9, 2, 3.1), (2, 3.1, 1.4, 4)), 'I': ((1, 0, 1, 4),),
          'U': ((0, 0, 0, 4), (2, 0, 2, 4), (0, 0, 2, 0))}


def lettres(c, m, mot, g, y, haut, e):
    k = haut / 4
    pas = 3.1 * k
    debut = g - pas * len(mot) / 2 + 0.55 * k
    for i, lettre in enumerate(mot):
        for x0, y0, x1, y1 in TRAITS[lettre]:
            dx, dy = x1 - x0, y1 - y0
            lg = (dx * dx + dy * dy) ** 0.5
            nx, ny = -dy / lg * 0.24, dx / lg * 0.24
            u = debut + i * pas
            m.pan(c.noir, [(u + (x0 + nx) * k, y + (y0 + ny) * k, e), (u + (x0 - nx) * k, y + (y0 - ny) * k, e), (u + (x1 - nx) * k, y + (y1 - ny) * k, e), (u + (x1 + nx) * k, y + (y1 + ny) * k, e)], (0, 0, 1))
