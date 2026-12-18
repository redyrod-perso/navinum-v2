"""
Chantier de la nouvelle cathédrale de la Major (#490), au-dessus de la Joliette, vers 1880 (commencée en 1852,
consacrée en 1896) : murs à bandes de pierre blanche de Cassis et de pierre verte de Florence ; nef couverte de ses
trois coupoles ; tours de la façade encore basses, dans leurs échafaudages ; tambour de la grande coupole monté,
coupole commencée sur ses cintres de bois ; chœur et abside couverts ; chantier des tailleurs de pierre clos d'une
palissade (hangar, blocs, grue de bois à roue). La Vieille Major, à côté, reste celle de l'IGN.

Emprises : section `monuments` de outils/ign/1880.json. Le plan est posé dans le repère de la nef : u le long de
l'axe, de la façade (u = 0) vers l'abside, v en travers (nef de v = -44 à -14), d'après les coins de la pièce
« nef » (u de 20 à 64). État du chantier en 1880 provisoire. Voir formes.py.
"""
import math

import formes as f
from formes import dessin_rayures, dessin_tuiles

TEXTURES = {'rayures': dessin_rayures, 'tuiles': dessin_tuiles}

BLANC = '#f0ead8'        # multiplié par la texture à bandes
CLAIR = '#f6f1e2'        # corniches, encadrements
COUPOLE = '#c9cfc4'      # coupoles de pierre, un peu grises
BAIE = '#323843'
BOIS = '#8b6b47'         # échafaudages, cintres, grue
BOIS_SOMBRE = '#5e4630'
CORDE = '#3d3328'
TUILE = '#b8623d'
PIERRE_BLOC = '#e2dac6'  # blocs taillés en attente

NEF = 20.0               # hauteur des murs de la nef, du transept (m au-dessus du sol)
TAMBOUR = 11.0           # tambour de la grande coupole, au-dessus des murs
R_COUPOLE = 9.0


class Repere:
    """Repère (u, v) de la nef, tiré des coins de la pièce « nef » (u de 20 à 64, v de -44 à -14)."""

    def __init__(self, emprise):
        e0, e1, e2 = emprise[0], emprise[1], emprise[2]
        lu = math.hypot(e1[0] - e0[0], e1[1] - e0[1])
        lv = math.hypot(e2[0] - e1[0], e2[1] - e1[1])
        self.U = ((e1[0] - e0[0]) / lu, (e1[1] - e0[1]) / lu)
        self.V = ((e2[0] - e1[0]) / lv, (e2[1] - e1[1]) / lv)
        self.o = (e0[0] - 20 * self.U[0] + 44 * self.V[0], e0[1] - 20 * self.U[1] + 44 * self.V[1])

    def p(self, u, v):
        return (self.o[0] + u * self.U[0] + v * self.V[0], self.o[1] + u * self.U[1] + v * self.V[1])

    def rect(self, u0, u1, v0, v1):
        return f.orienter([self.p(u0, v0), self.p(u1, v0), self.p(u1, v1), self.p(u0, v1)])

    def angle(self):
        return math.atan2(self.U[1], self.U[0])


def _piece(a, ident):
    return next(p for p in a.monument['pieces'] if p['id'] == ident)


def murs(a, poly, bas, haut, detail):
    """Murs à bandes, corniche claire en saillie, terrasse."""
    if not detail:
        f.prisme(a, 'couleurs', a.rgb(BLANC), poly, bas, haut)
        return
    f.prisme(a, 'rayures', a.rgb(BLANC), poly, bas, haut, couleur_dessus=a.rgb(COUPOLE), matiere_dessus='couleurs')
    f.prisme(a, 'couleurs', a.rgb(CLAIR), f.decaler(poly, 0.4), haut - 0.6, haut, couvrir=False)


def baies(a, poly, y0, haut, pas, largeur=1.6):
    """Fenêtres cintrées sur chaque côté de plus de `pas` m."""
    for i, p in enumerate(poly):
        q = poly[(i + 1) % len(poly)]
        lg = math.hypot(q[0] - p[0], q[1] - p[1])
        n = int(lg // pas)
        for k in range(n):
            u = (k + 0.5) * lg / n
            f.arc(a, a.rgb(CLAIR), p, q, u - largeur / 2 - 0.3, u + largeur / 2 + 0.3, y0 - 0.3, y0 + haut, 0.03, 6)
            f.arc(a, a.rgb(BAIE), p, q, u - largeur / 2, u + largeur / 2, y0, y0 + haut, 0.06, 6)


def facade(a, r, g, bas):
    """Corps de la façade et ses deux tours, montées jusqu'à mi-hauteur, dans leurs échafaudages."""
    corps = r.rect(0, 20, -39, -19)
    tours = [r.rect(4, 18, -49, -37), r.rect(4, 18, -21, -9)]
    murs(a, corps, bas, g + 24, a.detail)
    for t in tours:
        murs(a, t, bas, g + 31, a.detail)
    if not a.detail:
        return
    # Grand portail cintré sur la façade (côté u = 0), rose au-dessus
    p, q = r.p(0, -39), r.p(0, -19)  # mur de la façade, vu de dehors (côté u < 0)
    lg = math.hypot(q[0] - p[0], q[1] - p[1])
    f.arc(a, a.rgb(CLAIR), p, q, lg / 2 - 4.0, lg / 2 + 4.0, g, g + 8.0, 0.04, 10)
    f.arc(a, a.rgb(BAIE), p, q, lg / 2 - 3.2, lg / 2 + 3.2, g, g + 8.0, 0.08, 10)
    f.figure(a, a.rgb(CLAIR), p, q, [(lg / 2 + 3.0 * math.cos(t * math.pi / 6), g + 16.5 + 3.0 * math.sin(t * math.pi / 6))
                                    for t in range(12)], 0.05)
    f.figure(a, a.rgb(BAIE), p, q, [(lg / 2 + 2.3 * math.cos(t * math.pi / 6), g + 16.5 + 2.3 * math.sin(t * math.pi / 6))
                                   for t in range(12)], 0.09)
    for t in tours:
        baies(a, t, g + 12, 4.0, 5.0, 1.2)
        for i, p in enumerate(t):  # échafaudages sur le haut des tours en chantier
            f.echafaudage(a, a.rgb(BOIS), p, t[(i + 1) % 4], g + 21, g + 31)


def nef(a, r, g, bas):
    poly = r.rect(20, 64, -44, -14)
    murs(a, poly, bas, g + NEF, a.detail)
    if not a.detail:
        for u in (27.3, 42.0, 56.7):
            c = r.p(u, -29)
            f.cylindre(a, 'couleurs', a.rgb(COUPOLE), c[0], c[1], 6.8, g + NEF, g + NEF + 6, 10)
        return
    baies(a, poly, g + 11, 4.5, 5.0)
    baies(a, poly, g + 3, 3.5, 5.0, 1.2)
    for u in (27.3, 42.0, 56.7):  # trois coupoles sur tambour, lanternon
        cx, cz = r.p(u, -29)
        f.cylindre(a, 'rayures', a.rgb(BLANC), cx, cz, 6.8, g + NEF, g + NEF + 2.5, 16, couvrir=False)
        f.calotte(a, 'couleurs', a.rgb(COUPOLE), cx, g + NEF + 2.5, cz, 6.8, 1.0, 16, 5)
        f.cylindre(a, 'couleurs', a.rgb(CLAIR), cx, cz, 0.9, g + NEF + 9.2, g + NEF + 10.8, 8)
        f.cone(a, 'couleurs', a.rgb(COUPOLE), f.cercle(cx, cz, 1.0, 8), g + NEF + 10.8, (cx, g + NEF + 11.8, cz))


def croisee(a, r, g, bas):
    """Transept, tambour de la grande coupole et coupole commencée sur ses cintres."""
    poly = r.rect(64, 79.5, -58, -1)
    murs(a, poly, bas, g + NEF, a.detail)
    cx, cz = r.p(71.75, -29)
    y0 = g + NEF
    y1 = y0 + TAMBOUR
    if not a.detail:
        f.cylindre(a, 'couleurs', a.rgb(BLANC), cx, cz, R_COUPOLE, y0, y1, 12)
        return
    baies(a, poly, g + 11, 4.5, 5.0)
    f.cylindre(a, 'rayures', a.rgb(BLANC), cx, cz, R_COUPOLE, y0, y1, 24, couvrir=False)
    f.cylindre(a, 'couleurs', a.rgb(CLAIR), cx, cz, R_COUPOLE + 0.4, y1 - 0.6, y1, 24, couvrir=False)
    # Baies du tambour, entre les échafaudages
    tambour = f.cercle(cx, cz, R_COUPOLE, 12)
    for i, p in enumerate(tambour):
        q = tambour[(i + 1) % 12]
        lg = math.hypot(q[0] - p[0], q[1] - p[1])
        f.arc(a, a.rgb(BAIE), p, q, lg / 2 - 0.8, lg / 2 + 0.8, y0 + 3.5, y0 + 7.5, 0.1, 6)
    # Premières assises de la coupole (un tiers de sa montée), cintres de bois au-dessus
    f.calotte(a, 'couleurs', a.rgb(COUPOLE), cx, y1, cz, R_COUPOLE, 0.35, 24, 3)
    f.calotte(a, 'couleurs', a.rgb(COUPOLE), cx, y1, cz, R_COUPOLE - 0.8, 0.35, 24, 3)  # intérieur vu d'en haut
    for k in range(8):
        ang = 2 * math.pi * k / 8
        pts = [(cx + R_COUPOLE * math.cos(t) * math.cos(ang), y1 + R_COUPOLE * math.sin(t),
                cz + R_COUPOLE * math.cos(t) * math.sin(ang)) for t in (math.pi / 2 * j / 6 for j in range(2, 7))]
        for p, q in zip(pts, pts[1:]):
            f.poutre(a, 'couleurs', a.rgb(BOIS), p, q, 0.3)
    # Tour d'échafaudage au centre (porte les cintres) et échafaudage autour du tambour
    for dx, dz in ((-1.2, -1.2), (1.2, -1.2), (1.2, 1.2), (-1.2, 1.2)):
        f.poutre(a, 'couleurs', a.rgb(BOIS), (cx + dx, y0, cz + dz), (cx + dx, y1 + R_COUPOLE, cz + dz), 0.25)
    octo = f.cercle(cx, cz, R_COUPOLE / math.cos(math.pi / 8) + 0.1, 8)
    for i, p in enumerate(octo):
        f.echafaudage(a, a.rgb(BOIS), p, octo[(i + 1) % 8], y0, y1 + 1.0)


def choeur(a, r, g, bas):
    poly = r.rect(79.5, 104, -44, -16)
    murs(a, poly, bas, g + 18, a.detail)
    abside = f.orienter(_piece(a, 'abside')['emprise'])
    murs(a, abside, bas, g + 16, a.detail)
    cx, cz = r.p(118, -31)
    f.cone(a, 'couleurs', a.rgb(COUPOLE), abside, g + 16, (cx, g + 21, cz))
    if a.detail:
        baies(a, poly, g + 9, 4.5, 5.0)
        baies(a, abside, g + 8, 4.0, 4.5, 1.2)


def chantier(a, r, g, bas):
    """Chantier des tailleurs de pierre : palissade, hangar, blocs, grue de bois à roue."""
    clos = f.orienter(_piece(a, 'atelier')['emprise'])
    gc = max(a.sol(x, z) for x, z in clos)
    ang = r.angle()
    if not a.detail:
        f.prisme(a, 'couleurs', a.rgb(BOIS_SOMBRE), clos, bas, gc + 2.4)
        return
    for i, p in enumerate(clos):  # palissade de planches
        q = clos[(i + 1) % 4]
        f.paroi(a, 'couleurs', a.rgb(BOIS_SOMBRE), p, q, bas, gc + 2.4)
        f.paroi(a, 'couleurs', a.rgb(BOIS_SOMBRE), q, p, bas, gc + 2.4)
    hangar = r.rect(94, 99.5, -55, -48)
    f.prisme(a, 'couleurs', a.rgb(BOIS), hangar, bas, gc + 3.2, couvrir=False)
    f.toit_croupe(a, 'tuiles', a.rgb(TUILE), hangar, gc + 3.2, 1.6, 0.4)
    for k, (u, v, h) in enumerate(((86, -54, 2), (88, -54, 1), (86, -50.5, 1), (90, -50, 2), (80.5, -50, 1))):
        for etage in range(h):  # blocs taillés en attente, en piles
            cx, cz = r.p(u + 0.2 * etage, v)
            f.boite(a, 'couleurs', a.rgb(PIERRE_BLOC), cx, cz, 1.6, 0.9, gc + 0.8 * etage, gc + 0.8 * etage + 0.75, ang)
    # Grue de bois : mât haubané, flèche vers le tambour de la coupole, câble et bloc suspendu, roue à son pied
    mx, mz = r.p(91, -51.5)
    haut = gc + 40.0
    f.poutre(a, 'couleurs', a.rgb(BOIS), (mx, gc, mz), (mx, haut, mz), 0.6)
    for du, dv in ((-4, -3.5), (3, -3.5), (-4, 3.5), (3, 3.5)):
        px, pz = r.p(91 + du, -51.5 + dv)
        f.poutre(a, 'couleurs', a.rgb(BOIS_SOMBRE), (px, gc, pz), (mx, gc + 12, mz), 0.3)
    tx, tz = r.p(74, -32)
    pied = gc + 30.0
    bout = (tx, max(pied + 12, g + NEF + TAMBOUR + R_COUPOLE + 3), tz)
    f.poutre(a, 'couleurs', a.rgb(BOIS), (mx, pied, mz), bout, 0.45)
    f.poutre(a, 'couleurs', a.rgb(CORDE), (mx, haut, mz), bout, 0.08)  # hauban de la flèche
    charge = g + NEF + TAMBOUR + 2.0
    f.poutre(a, 'couleurs', a.rgb(CORDE), bout, (tx, charge + 0.8, tz), 0.06)
    f.boite(a, 'couleurs', a.rgb(PIERRE_BLOC), tx, tz, 1.4, 0.8, charge, charge + 0.8, ang)
    # Roue à écureuil (treuil) au pied du mât : deux flasques et des rayons
    wx, wz = r.p(88, -51.5)
    for dv in (-0.7, 0.7):
        cx, cz = r.p(88, -51.5 + dv)
        anneau = [(cx + 2.4 * math.cos(t * math.pi / 6) * r.U[0], gc + 2.6 + 2.4 * math.sin(t * math.pi / 6),
                   cz + 2.4 * math.cos(t * math.pi / 6) * r.U[1]) for t in range(12)]
        for p, q in zip(anneau, anneau[1:] + anneau[:1]):
            f.poutre(a, 'couleurs', a.rgb(BOIS_SOMBRE), p, q, 0.2)
        for p in anneau[::3]:
            f.poutre(a, 'couleurs', a.rgb(BOIS_SOMBRE), (cx, gc + 2.6, cz), p, 0.15)
    f.poutre(a, 'couleurs', a.rgb(BOIS_SOMBRE), (wx, gc, wz), (wx, gc + 2.6, wz), 0.3)


def construire(a):
    r = Repere(_piece(a, 'nef')['emprise'])
    edifice = [p for x in a.monument['pieces'] if x['id'] != 'atelier' for p in x['emprise']]
    g = max(a.sol(x, z) for x, z in edifice)
    bas = min(a.sol(x, z) for x, z in edifice) - 0.6
    facade(a, r, g, bas)
    nef(a, r, g, bas)
    croisee(a, r, g, bas)
    choeur(a, r, g, bas)
    chantier(a, r, g, bas)
