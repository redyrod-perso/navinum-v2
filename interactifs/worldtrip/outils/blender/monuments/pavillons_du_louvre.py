"""
Pavillons de Flore et de Marsan, et leurs ailes : le Louvre qui borde les Tuileries, juillet 1880 (#755).

Flore et l'aile du bord de l'eau, brûlés en partie en 1871, sont restaurés ; l'aile nord et le pavillon de Marsan viennent d'être reconstruits, sur le
même dessin. Emprises : IGN pour Flore et le bord de l'eau, plan de Hoffbauer (1878) pour Marsan et l'aile nord. Élévation du pavillon :
photographie de Wulff (1871, BnF) et peinture du pavillon vu du jardin (musée Carnavalet). Dessin plausible : hauteurs des ailes et des étages,
nombre des travées, ornements. On n'y entre pas.

Une pièce de 1880.json par corps : `pavillon…` a son grand toit et ses six souches, `aile…` un toit bas à lucarnes, `salle…` un toit à terrasse.
"""
import math

import formes as f
import gothique as go
import notre_dame as nd
import palais_de_justice as pj
import repere
from palais_de_justice import travees
from repere import vitre

TEXTURES = dict(nd.TEXTURES, **repere.TEXTURES)
PIERRE, MOULURE, ARDOISE = '#f2e8d2', '#e0d7c3', '#5d6672'
CORNICHE, COURONNE, FAITE, SOUCHE = 21.8, 24.6, 39.0, 44.0


def construire(a):
    c = repere.Plan(a, ardoise=ARDOISE, pierre=PIERRE)
    c.claire = a.rgb(MOULURE)
    for p in a.monument['pieces']:
        poly = f.orienter([tuple(q) for q in p['emprise']])
        autres = [x['emprise'] for x in a.monument['pieces'] if x is not p]
        pavillon = p['id'].startswith('pavillon')
        haut = CORNICHE if pavillon else p['hauteur'] - (6.5 if p['id'].startswith('aile') else 4.0)
        murs = [nd.Mur(c, q, r) for q, r in zip(poly, poly[1:] + poly[:1])]
        f.prisme(c.a, 'calcaire', c.pierre, poly, c.g + c.bas, c.g + haut, couvrir=False)
        for m in murs:
            (facade_pavillon if pavillon else facade_aile)(c, m, haut, [u for u in travees(m, 4.1 if pavillon else 4.6) if libre(m, u, autres)])
        if pavillon:
            comble(c, poly, murs)
        elif p['id'].startswith('aile'):
            f.toit_croupe(c.a, 'couleurs', c.plomb, poly, c.g + haut, 6.5, 0.5)
        else:
            dedans = f.decaler(poly, -3.2)
            go.tronc(c.a, 'couleurs', c.plomb, f.decaler(poly, 0.4), c.g + haut, dedans, c.g + haut + 4.0)
            f.dessus(c.a, 'couleurs', c.plomb, dedans, c.g + haut + 4.0)


def croisee(c, m, u, demi, y0, y1, cintre=False):
    """Fenêtre droite ou cintrée ; cadre, vitre et croisillons à 12 cm l'un de l'autre : plus serrés, ils se mélangent à 50 m."""
    haut = [(u + demi, y1), (u - demi, y1)] if not cintre else [(u + demi * math.cos(math.pi * k / 4), y1 + demi * math.sin(math.pi * k / 4)) for k in range(5)]
    d, t = demi + 0.22, y1 + (demi if cintre else 0) + 0.28
    m.pan(c.claire, [(u - d, y0 - 0.22, 0.06), (u + d, y0 - 0.22, 0.06), (u + d, t, 0.06), (u - d, t, 0.06)], (0, 0, 1))
    m.pan(c.verre, [(x, y, 0.18) for x, y in [(u - demi, y0), (u + demi, y0)] + haut], (0, 0, 1))
    y = y0 + (y1 - y0) * 0.62
    for a, b, v, w in ((u - 0.05, u + 0.05, y0, y1), (u - demi, u + demi, y - 0.05, y + 0.05)):
        m.pan(c.claire, [(a, v, 0.3), (b, v, 0.3), (b, w, 0.3), (a, w, 0.3)], (0, 0, 1))


def libre(m, u, autres):
    x, z = m.xz(u, 0.8)
    return not any(dans(x, z, e) for e in autres)


def dans(x, z, poly):
    r = False
    for (xa, za), (xb, zb) in zip(poly, poly[1:] + poly[:1]):
        if (za > z) != (zb > z) and x < (xb - xa) * (z - za) / (zb - za) + xa:
            r = not r
    return r


def bande(c, m, us, y0, y1, e, pas):
    """Moulure, seulement devant les travées à l'air libre."""
    if us:
        m.barre(c.claire, max(0, us[0] - pas) - 0.25, min(m.lg, us[-1] + pas) + 0.25, y0, y1, e)


def facade_pavillon(c, m, haut, us):
    pas = m.lg / len(travees(m, 4.1)) / 2
    for u in us:
        if not c.detail:
            for demi, y0, y1 in ((0.95, 1.2, 5.0), (0.85, 8.2, 12.4), (0.85, 15.2, 19.4)):
                vitre(c, m, u, demi, y0, y1)
            continue
        croisee(c, m, u, 0.95, 1.2, 4.2, cintre=True)
        croisee(c, m, u, 0.85, 8.2, 12.4)
        croisee(c, m, u, 0.85, 15.2, 19.2)
        for y0, y1 in ((7.0, 13.4), (14.2, haut - 0.8)):        # pilastres
            for x in (u - pas * 0.8, u + pas * 0.8):
                m.barre(c.claire, x - 0.24, x + 0.24, y0, y1, 0.18, dessous=False)
        m.barre(c.claire, u - 1.3, u + 1.3, 12.8, 13.1, 0.3)
        m.barre(c.fer, u - 1.0, u + 1.0, 15.1, 15.9, 0.42, 0.34, False)
    if not us:
        return
    for y, e in ((6.6, 0.4), (14.0, 0.4), (haut, 0.8)):
        bande(c, m, us, y - 0.6, y, e, pas)
    m.barre(c.claire, 0.4, m.lg - 0.4, COURONNE - 1.5, COURONNE - 1.2, 0.1, -0.5)
    if c.detail:
        for k in range(round(m.lg / 0.9)):
            u = 0.6 + (m.lg - 1.2) * k / round(m.lg / 0.9)
            m.barre(c.claire, u - 0.14, u + 0.14, haut, COURONNE - 1.5, 0.0, -0.3, False)
        for u in (0.6, m.lg - 0.6):        # pots à feu des angles
            x, z = m.xz(u, -0.4)
            f.cone(c.a, 'couleurs', c.claire, f.rectangle(x, z, 1.2, 1.2, m.angle), c.g + haut, (x, c.g + COURONNE + 1.4, z))
    # Grand fronton cintré au milieu de la façade, deux yeux ronds dessous
    g, r = m.lg / 2, 4.6
    arc = [(g + r * math.cos(math.pi * k / 8), haut + 2.0 + 2.6 * math.sin(math.pi * k / 8)) for k in range(9)]
    m.pan(c.claire, [(u, y, 0.45) for u, y in [(g - r, haut), (g + r, haut)] + arc], (0, 0, 1))
    for (ua, ya), (ub, yb) in zip(arc, arc[1:]):
        m.pan(c.claire, [(ua, ya, 0.75), (ub, yb, 0.75), (ub, yb, -2.6), (ua, ya, -2.6)], ((ua + ub) / 2 - g, 3, 0))
    if c.detail:
        m.ruban(go.ombrer(c.claire, 1.1), [(g + (u - g) * 0.86, haut + 2.0 + (y - haut - 2.0) * 0.8) for u, y in arc][::-1], arc[::-1], 0.75)
        for x in (-1.9, 0.0, 1.9):
            m.pan(c.verre, [(g + x + 0.55 * math.cos(math.pi * k / 4), haut + 1.3 + 0.55 * math.sin(math.pi * k / 4), 0.5) for k in range(8)], (0, 0, 1))


def comble(c, poly, murs):
    """Haut toit d'ardoise à terrasse, crête de fer, six souches de pierre : trois du côté du jardin, trois derrière."""
    dedans = f.decaler(poly, -6.0)
    go.tronc(c.a, 'couleurs', c.plomb, f.decaler(poly, -0.8), c.g + CORNICHE + 0.4, dedans, c.g + FAITE)
    f.dessus(c.a, 'couleurs', go.ombrer(c.plomb, 0.8), dedans, c.g + FAITE)
    f.dessus(c.a, 'couleurs', c.claire, poly, c.g + CORNICHE + 0.05)
    if c.detail:
        f.prisme(c.a, 'couleurs', c.fer, dedans, c.g + FAITE, c.g + FAITE + 0.7, False)
    for m in sorted(murs, key=lambda x: abs(x.ux * c.uz - x.uz * c.ux))[:2]:       # les deux façades le long de l'axe
        for t in (0.16, 0.5, 0.84):
            u, e = m.lg * t, -3.4
            m.bloc(c.pierre, u - 1.7, u + 1.7, c.g + CORNICHE, c.g + SOUCHE - 1.4, e + 1.1, 'calcaire', e - 1.1)
            m.pan(c.pierre, [(u - 1.7, CORNICHE, e - 1.1), (u + 1.7, CORNICHE, e - 1.1), (u + 1.7, SOUCHE - 1.4, e - 1.1), (u - 1.7, SOUCHE - 1.4, e - 1.1)], (0, 0, -1))
            x, z = m.xz(u, e)
            f.boite(c.a, 'couleurs', c.claire, x, z, 4.2, 3.0, c.g + SOUCHE - 1.4, c.g + SOUCHE - 0.5, m.angle)
            f.boite(c.a, 'couleurs', c.claire, x, z, 3.0, 1.9, c.g + SOUCHE - 0.5, c.g + SOUCHE, m.angle)


def facade_aile(c, m, haut, us):
    pas = m.lg / len(travees(m, 4.6)) / 2
    for k, u in enumerate(us):
        if not c.detail:
            vitre(c, m, u, 0.85, 1.4, 4.4)
            vitre(c, m, u, 0.95, 8.0, haut - 3.0)
            continue
        croisee(c, m, u, 0.85, 1.4, 4.0, cintre=True)
        croisee(c, m, u, 0.95, 8.0, haut - 3.0)
        m.barre(c.claire, u - pas - 0.28, u - pas + 0.28, 6.9, haut - 0.8, 0.2, dessous=False)
        if k % 2 == 0:                     # lucarne à fronton, au bord du toit
            m.barre(c.claire, u - 1.2, u + 1.2, haut, haut + 2.6, 0.05, -2.6)
            m.pan(c.verre, [(u - 0.6, haut + 0.5, 0.1), (u + 0.6, haut + 0.5, 0.1), (u + 0.6, haut + 2.2, 0.1), (u - 0.6, haut + 2.2, 0.1)], (0, 0, 1))
            m.pan(c.claire, [(u - 1.5, haut + 2.6, 0.1), (u + 1.5, haut + 2.6, 0.1), (u, haut + 3.7, 0.1)], (0, 0, 1))
            for s in (-1, 1):
                m.pan(c.plomb, [(u + s * 1.5, haut + 2.6, 0.1), (u, haut + 3.7, 0.1), (u, haut + 3.7, -3.6), (u + s * 1.5, haut + 2.6, -2.8)], (s, 2, 0))
    for y, e in ((6.8, 0.35), (haut, 0.6)):
        bande(c, m, us, y - 0.5, y, e, pas)
