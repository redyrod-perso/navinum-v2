"""
Tours carrées d'une ancienne enceinte, en brique à chaînes d'angle de grès, sous un toit de tuiles en pavillon (#887). Les pièces nommées `tour-…` sont les
tours, les autres de petits corps de garde bas au pied de l'une d'elles.

Emprises et hauteurs de l'IGN (LiDAR HD : égouts à 19 ou 20 m, pointe à 26 m). Brique : `ponts-couverts` ; place et nombre des ouvertures : plausibles.
"""
import charpente as c
import formes as f

BRIQUE, GRES, ENDUIT = '#eab9a2', '#e4c6b4', '#d9c7ab'
MONTEE = 6.4


def dessin_brique(x, y):
    """Briques de 25 × 8 cm environ, décalées d'un rang sur l'autre, joints clairs."""
    rang = y // 8
    u = (x + (8 if rang % 2 else 0)) % 128
    if y % 8 == 0 or u % 16 == 0:
        return (236, 226, 214)
    v = 214 + int(36 * f._bruit(u // 16, rang, 21)) - int(8 * f._bruit(x, y, 22))
    return (v, v - 6, v - 10)


TEXTURES = {'brique': dessin_brique}


def tour(a, p):
    q = f.orienter(p['emprise'])
    g = min(a.sol(*s) for s in q)
    haut = g + p['egouts']
    brique, gres = a.rgb(BRIQUE), a.rgb(GRES)
    f.prisme(a, 'brique', brique if a.detail else a.rgb(BRIQUE, 0.92), q, g - 0.8, haut, couvrir=False)
    for k in range(4):
        m = c.Mur(a, q[k], q[(k + 1) % 4])
        milieu = m.lg / 2
        for y, large, h in ((g + 4.2, 0.35, 1.3), (g + 8.6, 0.35, 1.3), (g + 12.6, 0.75, 1.3)):
            m.pan(a.rgb(c.SOMBRE), milieu - large / 2, milieu + large / 2, y, y + h, 0.05)
        for u in (milieu - 1.9, milieu + 1.9):
            m.arcade(u, haut - 2.9, 0.95, 1.5, 0.04, False)
        if not a.detail:
            continue
        for i in range(round(p['egouts'] / 1.6)):        # chaînes d'angle, longues et courtes tour à tour
            y0 = g + i * p['egouts'] / round(p['egouts'] / 1.6)
            y1 = y0 + p['egouts'] / round(p['egouts'] / 1.6)
            lg = (1.05, 0.7)[(i + k) % 2]
            m.pan(gres, 0, lg, y0, y1, 0.04)
            m.pan(gres, m.lg - (1.75 - lg), m.lg, y0, y1, 0.04)
        m.pan(gres, 0, m.lg, haut - 3.6, haut - 3.3, 0.09)
        m.pan(gres, 0, m.lg, haut - 0.4, haut, 0.12)
    c.Toit(a, q, haut, [(0, 0), (4, MONTEE)], (0.98, 0.98)).dessiner(0.6).epis()


def corps(a, p):
    q = c.tourner(p['emprise'], a.monument['repere'][p['id']])
    g = min(a.sol(*s) for s in q)
    haut = g + p['egouts']
    c.murs(a, q, lambda m, _: m.facade('enduit', a.rgb(ENDUIT), g - 0.8, haut, 2))
    t = c.Toit(a, q, haut, [(0, 0), (4, 3.6)], (0.6, 0.6)).dessiner()
    t.rang(0, 2, 1.0)


def construire(a):
    for p in a.monument['pieces']:
        (tour if p['id'].startswith('tour-') else corps)(a, p)
