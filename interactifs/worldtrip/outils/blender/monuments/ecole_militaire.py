"""
L'École militaire (Ange-Jacques Gabriel, XVIIIe siècle), au fond du Champ-de-Mars, juillet 1880 (#758).

Emprise : IGN, réduite au front du Champ-de-Mars et à ses deux ailes sur cour. Élévation relevée sur des photographies d'aujourd'hui : le corps
central n'a pas changé. Dessin plausible : fenêtres des ailes, galeries basses, faces sur cour. On ne fait qu'en approcher : la place est
longue de plus d'un kilomètre, et rien ne se joue à ce bout ; sa pierre est donc une couleur, sans texture.

Repère : u en s'éloignant de la Seine, 0 à la façade ; v vers Grenelle.
"""
import math

import formes as f
import gothique as go
import notre_dame as nd
import repere
from jardin_du_champ_de_mars import Uni
from palais_de_justice import travees

TEXTURES = {}
PIERRE, MOULURE, ARDOISE, BRIQUE, OR = '#eee3cb', '#e2d8c2', '#5f6873', '#a8694f', '#c9a24a'
CORNICHE = 14.6


def construire(a):
    c = repere.Plan(Uni(a), ardoise=ARDOISE, pierre=PIERRE)
    c.claire = a.rgb(MOULURE)
    for p in a.monument['pieces']:
        poly = f.orienter([tuple(q) for q in p['emprise']])
        haut = {'corps': CORNICHE, 'pavillon': 21.0, 'aile': 10.6, 'galerie': 6.4, 'cour': 9.6}[p['id'].split('-')[0]]
        f.prisme(c.a, 'calcaire', c.pierre, poly, c.g + c.bas, c.g + haut, couvrir=False)
        genre = p['id'].split('-')[0]
        for m in (nd.Mur(c, q, r) for q, r in zip(poly, poly[1:] + poly[:1])):
            dehors = m.nx * -c.ux + m.nz * -c.uz        # 1 : tourné vers la Seine
            if genre == 'corps':
                facade(c, m, haut, abs(dehors) > 0.7)
            elif genre == 'pavillon':
                pavillon(c, m, haut, dehors > 0.7)
            else:
                ailes(c, m, haut, genre)
        if genre == 'pavillon':
            dome(c, poly, haut)
        else:
            f.toit_croupe(c.a, 'couleurs', c.plomb, poly, c.g + haut, {'corps': 5.0, 'galerie': 1.6}.get(genre, 4.2), 0.4)
        if genre in ('corps', 'aile') and c.detail:
            souches(c, poly, haut)


def moulure(c, m, y, e, h=0.5):
    m.barre(c.claire, -e * 0.5, m.lg + e * 0.5, y - h, y, e)


def vitre(c, m, u, demi, y0, y1):
    """À 24 cm du mur, plus que `repere.vitre` : de face et de près, un téléphone mélangeait la vitre et la pierre."""
    m.pan(c.verre, [(u - demi, y0, 0.24), (u + demi, y0, 0.24), (u + demi, y1, 0.24), (u - demi, y1, 0.24)], (0, 0, 1))


def facade(c, m, haut, riche):
    for u in travees(m, 4.9):
        for demi, y0, y1 in ((0.75, 1.0, 4.4), (0.75, 6.2, 9.6), (0.7, 11.4, 12.9)):
            if not c.detail:
                vitre(c, m, u, demi, y0, y1)
                continue
            m.barre(c.claire, u - demi - 0.25, u + demi + 0.25, y0 - 0.25, y1 + 0.3, 0.1)
            vitre(c, m, u, demi, y0, y1)
            m.pan(c.claire, [(u - 0.05, y0, 0.36), (u + 0.05, y0, 0.36), (u + 0.05, y1, 0.36), (u - 0.05, y1, 0.36)], (0, 0, 1))
        if c.detail and riche:             # frontons du premier étage
            m.pan(c.claire, [(u - 1.2, 10.0, 0.3), (u + 1.2, 10.0, 0.3), (u, 10.7, 0.3)], (0, 0, 1))
    moulure(c, m, 5.4, 0.3)
    moulure(c, m, haut, 0.7, 0.8)
    if c.detail:
        m.balustrade(haut, 1.1, 0.2, 1.6)


def pavillon(c, m, haut, seine):
    """Avant-corps : huit colonnes hautes de deux étages sous un fronton, puis l'étage carré du dôme."""
    if not seine:
        for u in travees(m, 5.0):
            vitre(c, m, u, 0.8, 16.0, 19.0)
        moulure(c, m, haut, 0.7, 0.8)
        return
    g = m.lg / 2
    for k in range(5):
        u = g + (k - 2) * 3.5
        for y0, y1 in ((0.2, 4.6), (6.4, 9.8)):
            m.pan(c.verre if k != 2 or y0 > 1 else c.a.rgb('#5a4030'), [(u - 0.9, y0, 0.24), (u + 0.9, y0, 0.24), (u + 0.9, y1, 0.24), (u - 0.9, y1, 0.24)], (0, 0, 1))
    n = 8 if c.detail else 5
    for u in (-12.3, -9.3, -5.3, -1.75, 1.75, 5.3, 9.3, 12.3):
        x, z = m.xz(g + u, 1.7)
        nd.o.revolution(c.a, 'couleurs', c.claire, x, z, [(0.85, c.g - 0.4), (0.85, c.g + 0.6), (0.68, c.g + 0.8), (0.6, c.g + 10.6), (0.95, c.g + 12.2)], n)
    m.barre(c.claire, 0.2, m.lg - 0.2, 12.2, CORNICHE + 0.2, 2.7)
    # Fronton
    b, s = 14.0, CORNICHE + 0.2
    m.pan(go.ombrer(c.claire, 0.86), [(g - b + 0.8, s, 2.4), (g + b - 0.8, s, 2.4), (g, s + 3.6, 2.4)], (0, 0, 1))
    for k in (-1, 1):
        m.pan(c.claire, [(g + k * b, s, 2.9), (g, s + 4.1, 2.9), (g, s + 3.3, 2.9), (g + k * (b - 2.4), s, 2.9)], (0, 0, 1))
        m.pan(c.claire, [(g + k * b, s, 2.9), (g, s + 4.1, 2.9), (g, s + 4.1, 0), (g + k * b, s, 0)], (k, 3, 0))
    for u in (-6.5, 0.0, 6.5):
        vitre(c, m, g + u, 0.9, 17.2, 19.4) if u else None
    moulure(c, m, haut, 0.8, 0.9)


def dome(c, poly, haut):
    """Dôme carré à pans courbes, terrasse bordée au sommet, horloge du côté de la place."""
    base = f.decaler(poly, -5.0)
    y = c.g + haut
    f.dessus(c.a, 'couleurs', c.claire, poly, y)
    rangs = ((0.0, 0.0), (-0.5, 3.0), (-1.6, 5.6), (-3.2, 7.8), (-4.6, 8.9))
    for (d0, h0), (d1, h1) in zip(rangs, rangs[1:]):
        go.tronc(c.a, 'couleurs', c.plomb, f.decaler(base, d0), y + h0, f.decaler(base, d1), y + h1)
    f.prisme(c.a, 'couleurs', c.claire, f.decaler(base, -4.5), y + 8.7, y + 10.2)
    for k in range(len(base)):             # arêtes
        pts = [(*f.decaler(base, d)[k], y + h) for d, h in rangs]
        for (x0, z0, y0), (x1, z1, y1) in zip(pts, pts[1:]):
            f.poutre(c.a, 'couleurs', c.claire, (x0, y0, z0), (x1, y1, z1), 0.6)
    m = min((nd.Mur(c, p, q) for p, q in zip(base, base[1:] + base[:1])), key=lambda w: w.nx * c.ux + w.nz * c.uz)
    g = m.lg / 2
    m.bloc(c.claire, g - 2.4, g + 2.4, y - 0.1, y + 4.0, 0.5, depuis=-3.0)
    for r, e, teinte in ((1.55, 0.6, c.a.rgb(OR)), (1.3, 0.72, c.a.rgb('#f2ede0'))):
        m.pan(teinte, [(g + r * math.cos(math.pi * k / 6), haut + 2.3 + r * math.sin(math.pi * k / 6), e) for k in range(12)], (0, 0, 1))
    for u, h in ((0.55, 0.45), (0.0, 1.05)):
        m.pan(c.noir, [(g - 0.07, haut + 2.3, 0.84), (g + 0.07, haut + 2.3, 0.84), (g + u, haut + 2.3 + h, 0.84)], (0, 0, 1))


def ailes(c, m, haut, genre):
    pas = {'galerie': 4.0}.get(genre, 4.6)
    if m.lg < 5:
        return
    for u in travees(m, pas):
        baies = ((0.95, 0.4, 4.6),) if genre == 'galerie' else ((0.7, 0.9, 3.8), (0.7, 5.7, 8.4))
        for demi, y0, y1 in baies:
            vitre(c, m, u, demi, y0, y1)
            if c.detail and genre != 'cour':
                m.barre(c.claire, u - demi - 0.2, u + demi + 0.2, y1, y1 + 0.3, 0.4)
    moulure(c, m, haut, 0.5)
    if genre == 'aile' and c.detail:
        moulure(c, m, 4.9, 0.25, 0.35)


def souches(c, poly, haut):
    """Cheminées de brique le long du faîte."""
    m = max((nd.Mur(c, p, q) for p, q in zip(poly, poly[1:] + poly[:1])), key=lambda w: w.lg)
    large = min(math.dist(p, q) for p, q in zip(poly, poly[1:] + poly[:1]))
    brique = c.a.rgb(BRIQUE)
    for k in range(4):
        x, z = m.xz(m.lg * (0.12 + 0.253 * k), -large * 0.62)
        f.boite(c.a, 'couleurs', brique, x, z, 1.1, 2.6, c.g + haut + 2.0, c.g + haut + 6.4, m.angle)
