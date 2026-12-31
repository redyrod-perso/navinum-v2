"""
Murs de palais brûlés, à ciel ouvert (#755) : de vraies baies, percées de part en part, pour que le ciel se voie au travers, de près comme de loin.

Partagé par les ruines des Tuileries et celles du palais d'Orsay. Repère et pierre : repere.py ; murs : notre_dame.py. Un étage est décrit par
(bas, haut, demi-largeur, appui, tête, cintre) : hauteurs depuis le sol, `tête` : haut du piédroit, l'arc en plein cintre au-dessus.
"""
import math

import formes as f
import gothique as go
import notre_dame as nd
import pierre_usee as pu
import repere

EPAIS = 0.95                               # m : épaisseur des murs
PIERRE, MOULURE = '#cbc2ae', '#d3cab8'


class Roussie(repere.Pierre):
    """Pierre pâle rougie et noircie : la suie monte au-dessus des baies (`baies` : hauteurs de leurs têtes), par traînées irrégulières."""

    baies = ()

    def teinte(self, couleur, x, y, z):
        h = y - self.g
        k = 0.66 + 0.42 * pu._flou(x / 9, y / 7, z / 9, 55)
        trainee = pu._flou(x / 2.4, h / 14, z / 2.4, 56)
        for t in self.baies:
            if -0.3 < h - t < 3.2:
                k *= 1 - 0.55 * trainee * (1 - max(0.0, h - t) / 3.2)
        r = 1 + 0.05 * pu._flou(x / 14, y / 9, z / 14, 57)     # par places, le feu a rougi la pierre
        return tuple(min(1.0, max(0.0, c * k * t)) for c, t in zip(couleur, (r, 0.97, 0.92))) + (1.0,)


class Plan(repere.Plan):
    def __init__(self, a, baies):
        rep = a.monument['repere']
        super().__init__(a, pierre=PIERRE)
        if 'sol' in rep:                   # hors du relief : hauteur des `terres`
            self.g, self.bas = rep['sol'], -0.6
        self.a = Roussie(a, self.g, True)
        self.a.baies = baies
        self.claire = a.rgb(MOULURE)
        self.dedans = go.ombrer(self.pierre, 0.62)


def contour(u, demi, tete, cintre, cotes):
    """Haut d'une baie, de gauche à droite."""
    if not cintre:
        return [(u - demi, tete), (u + demi, tete)]
    return [(u - demi * math.cos(math.pi * k / cotes), tete + demi * math.sin(math.pi * k / cotes)) for k in range(cotes + 1)]


def travee(c, m, u0, u1, etages, haut):
    """Un morceau de mur, percé d'une baie par étage, visible des deux côtés ; les étages au-dessus de `haut` sont tombés."""
    u, cotes = (u0 + u1) / 2, 6 if c.detail else 2
    reste = c.bas

    def pan(pts, e, sens, couleur=None):
        go.pan(c.a, 'calcaire', couleur or (c.pierre if sens > 0 else c.dedans), [m.pt(x, y, e) for x, y in pts], (m.nx * sens, 0, m.nz * sens))

    def plein(pts):
        pan(pts, 0, 1)
        pan(pts, -EPAIS, -1)

    for y0, y1, demi, appui, tete, cintre in etages:
        if tete + (demi if cintre else 0) + 0.4 > haut:
            break
        y0, y1 = min(y0, reste), min(y1, haut)
        ligne = contour(u, demi, tete, cintre, cotes)
        plein([(u0, y0), (u - demi, y0), (u - demi, y1), (u0, y1)])
        plein([(u + demi, y0), (u1, y0), (u1, y1), (u + demi, y1)])
        if appui > y0:
            plein([(u - demi, y0), (u + demi, y0), (u + demi, appui), (u - demi, appui)])
        for (xa, ya), (xb, yb) in zip(ligne, ligne[1:]):
            plein([(xa, ya), (xb, yb), (xb, y1), (xa, y1)])
        if c.detail:                       # épaisseur du mur, dans la baie
            tour = [(u - demi, appui)] + ligne + [(u + demi, appui)]
            for (xa, ya), (xb, yb) in zip(tour, tour[1:] + tour[:1]):
                mx, my = u - (xa + xb) / 2, (appui + tete) / 2 - (ya + yb) / 2
                go.pan(c.a, 'couleurs', c.dedans, [m.pt(xa, ya, 0), m.pt(xb, yb, 0), m.pt(xb, yb, -EPAIS), m.pt(xa, ya, -EPAIS)], (m.ux * mx, my, m.uz * mx))
        reste = y1
    if reste < haut:
        plein([(u0, reste), (u1, reste), (u1, haut), (u0, haut)])
    go.pan(c.a, 'couleurs', c.claire if haut > reste + 0.1 else c.pierre, [m.pt(u0, haut, 0), m.pt(u1, haut, 0), m.pt(u1, haut, -EPAIS), m.pt(u0, haut, -EPAIS)], (0, 1, 0))


def flanc(c, m, u, y0, y1, sens):
    """Bout du mur mis à nu là où la travée voisine est plus basse."""
    go.pan(c.a, 'couleurs', c.dedans, [m.pt(u, y0, 0), m.pt(u, y0, -EPAIS), m.pt(u, y1, -EPAIS), m.pt(u, y1, 0)], (m.ux * sens, 0, m.uz * sens))


def mur(c, m, pas, etages, haut):
    """Mur entier : `haut(k, n)` donne la hauteur de la travée k sur n. Renvoie les axes des travées et leurs hauteurs."""
    n = max(1, round(m.lg / pas))
    hauts = [haut(k, n) for k in range(n)]
    for k, h in enumerate(hauts):
        travee(c, m, m.lg * k / n, m.lg * (k + 1) / n, etages, h)
    for k in range(n + 1):
        a = hauts[k - 1] if k else 0.0
        b = hauts[k] if k < n else 0.0
        if abs(a - b) > 0.05:
            flanc(c, m, m.lg * k / n, min(a, b), max(a, b), 1 if a > b else -1)
    return [(m.lg * (k + 0.5) / n, h) for k, h in enumerate(hauts)]


def bandeau(c, m, travees, y0, y1, e, marge=0.0):
    """Corniche coupée là où le mur est tombé plus bas."""
    if not travees:
        return
    pas = m.lg / len(travees) / 2
    debut = None
    for u, h in travees + [(m.lg + pas, -1.0)]:
        if h >= y1 - 0.05 and debut is None:
            debut = u - pas
        elif h < y1 - 0.05 and debut is not None:
            m.barre(c.claire, debut - marge, u - pas + marge, y0, y1, e)
            debut = None


def refend(c, m, haut, graine):
    """Mur de refend, une porte au milieu, crête rompue."""
    n = max(2, round(m.lg / 3.2))
    for k in range(n):
        h = haut - 5.0 * f._bruit(k, graine, 73) ** 2
        travee(c, m, m.lg * k / n, m.lg * (k + 1) / n, ((0, 6.6, 0.8, 0.0, 3.2, False), (6.6, 13.8, 0.8, 8.4, 11.4, False)) if k == n // 2 else (), h)
        for u, s in ((m.lg * k / n, -1), (m.lg * (k + 1) / n, 1)):
            flanc(c, m, u, h - 5.0, h, s)
