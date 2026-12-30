"""
Statue équestre de bronze sur un haut piédestal, dans une grille (#753) : Henri IV au Pont Neuf, par Lemot (1818).

Le roi en armure, tête nue couronnée de laurier, tient un sceptre de la main droite ; le cheval marche, antérieur droit levé. Tout est réglé par
`repere` de 1880.json : `centre` (pied du piédestal) et `axe` (vers où va le cheval) ; `pieces` donne la grille et le piédestal. Proportions :
relevées sur une photographie ancienne de profil. Hauteurs (piédestal 4,6 m, cavalier 4,9 m) et bas-reliefs : dessin plausible.
"""
import math

import formes as f
import notre_dame as nd
import ordonnance as o

TEXTURES = nd.TEXTURES
BRONZE, RELIEF, MARBRE, FER = '#4d5e50', '#3c4a42', '#e6e0d2', '#3d3d3c'
PIED, SOCLE = 0.35, 4.6


class Plan(nd.Plan):
    def __init__(self, a):
        (self.cx, self.cz), (ux, uz) = a.monument['repere']['centre'], a.monument['repere']['axe']
        lg = math.hypot(ux, uz)
        self.ux, self.uz = ux / lg, uz / lg
        self.g = a.sol(self.cx, self.cz)
        self.a = nd.Usee(a, self.g)
        self.detail = a.detail
        self.marbre, self.bronze, self.relief, self.fer = (a.rgb(x) for x in (MARBRE, BRONZE, RELIEF, FER))
        self.pieces = {p['id']: p for p in a.monument['pieces']}


def construire(a):
    c = Plan(a)
    piedestal(c)
    cheval(c)
    cavalier(c)
    if c.detail:
        grille(c)


def piedestal(c):
    m = c.marbre
    for (du, dv), y0, y1 in (((2.9, 1.9), -0.8, PIED), ((2.45, 1.45), PIED, 1.5), ((2.1, 1.12), 1.5, 4.0), ((2.45, 1.45), 4.0, 4.3), ((2.2, 1.2), 4.3, SOCLE)):
        c.boite(-du, du, -dv, dv, y0, y1, 'couleurs', m)
    if c.detail:
        for s in (-1, 1):                  # bas-reliefs de bronze
            c.pan(c.relief, [(-1.6, s * 1.15, 1.8), (1.6, s * 1.15, 1.8), (1.6, s * 1.15, 3.6), (-1.6, s * 1.15, 3.6)], (0, s, 0))
            for k in range(6):
                u = -1.3 + 0.52 * k
                c.pan(c.bronze, [(u - 0.16, s * 1.18, 1.95), (u + 0.16, s * 1.18, 1.95), (u + 0.1, s * 1.18, 2.8 + 0.3 * (k % 3) / 2), (u - 0.06, s * 1.18, 3.0 + 0.3 * (k % 2))], (0, s, 0))


def membre(c, p, q, r0, r1, cotes=7, couleur=None):
    """Volume du corps entre deux points (u : vers l'avant, v : à droite, y : depuis le dessus du socle)."""
    a, b = (c.pt(u, v, SOCLE + y) for u, v, y in (p, q))
    o.membre(c.a, couleur or c.bronze, a, b, r0, r1, cotes if c.detail else 4)


def cheval(c):
    # Tronc, encolure arrondie, tête rentrée
    membre(c, (-1.05, 0, 1.98), (0.0, 0, 1.9), 0.52, 0.53, 9)
    membre(c, (0.0, 0, 1.9), (0.92, 0, 2.0), 0.53, 0.5, 9)
    membre(c, (0.95, 0, 2.15), (1.45, 0, 2.95), 0.44, 0.27, 8)
    membre(c, (1.42, 0, 2.95), (1.72, 0, 3.12), 0.26, 0.21)
    membre(c, (1.7, 0, 3.15), (2.05, 0, 2.55), 0.2, 0.11)
    if c.detail:
        for s in (-1, 1):
            membre(c, (1.62, s * 0.11, 3.25), (1.64, s * 0.13, 3.5), 0.06, 0.02, 4)
        for k in range(6):                 # crinière
            t = k / 5
            membre(c, (0.72 + 0.72 * t, 0.0, 2.68 + 0.62 * t), (0.62 + 0.72 * t, 0.2, 2.28 + 0.62 * t), 0.13, 0.05, 4)
    # Jambes : (hanche ou épaule, genou, boulet, pied) ; antérieur droit levé, postérieur gauche en avant
    for v, points in ((0.27, ((0.95, 1.75), (1.5, 1.42), (1.42, 0.78), (1.6, 0.62))), (-0.27, ((0.9, 1.7), (0.95, 0.95), (0.93, 0.25), (1.05, 0.08))),
                      (0.27, ((-1.1, 1.75), (-1.0, 1.05), (-1.4, 0.55), (-1.3, 0.08))), (-0.27, ((-1.1, 1.75), (-0.75, 1.05), (-1.0, 0.5), (-0.8, 0.08)))):
        rayons = (0.27, 0.13, 0.085, 0.11)
        for (p, q), r0, r1 in zip(zip(points, points[1:]), rayons, rayons[1:]):
            membre(c, (p[0], v, p[1]), (q[0], v, q[1]), r0, r1, 6)
    for (p, q, r0, r1) in (((-1.5, 0, 2.2), (-1.78, 0, 1.7), 0.12, 0.17), ((-1.78, 0, 1.7), (-1.85, 0, 0.6), 0.17, 0.05)):
        membre(c, p, q, r0, r1)


def cavalier(c):
    assise = 2.42
    membre(c, (-0.1, 0, assise), (-0.05, 0, assise + 0.5), 0.33, 0.27, 8)          # bassin, buste cuirassé
    membre(c, (-0.05, 0, assise + 0.5), (0.0, 0, assise + 1.0), 0.29, 0.34, 8)
    membre(c, (0.0, 0, assise + 1.12), (0.02, 0, assise + 1.32), 0.13, 0.12, 6)
    membre(c, (0.02, 0, assise + 1.46), (0.05, 0, assise + 1.7), 0.19, 0.17, 8)    # tête, barbe
    if c.detail:
        membre(c, (0.17, 0, assise + 1.4), (0.2, 0, assise + 1.28), 0.1, 0.05, 5)
        for k in range(8):                 # couronne de laurier
            t = 2 * math.pi * k / 8
            membre(c, (0.04 + 0.19 * math.cos(t), 0.19 * math.sin(t), assise + 1.68), (0.0 + 0.21 * math.cos(t + 0.5), 0.21 * math.sin(t + 0.5), assise + 1.78), 0.05, 0.03, 4)
    for s in (-1, 1):
        membre(c, (0.0, s * 0.28, assise), (0.5, s * 0.55, assise - 0.3), 0.21, 0.15)
        membre(c, (0.5, s * 0.55, assise - 0.3), (0.38, s * 0.58, assise - 1.05), 0.15, 0.09)
        membre(c, (0.36, s * 0.58, assise - 1.1), (0.62, s * 0.6, assise - 1.14), 0.09, 0.07, 5)
    membre(c, (0.0, 0.36, assise + 0.95), (0.1, 0.52, assise + 0.5), 0.13, 0.1)    # bras droit et sceptre
    membre(c, (0.1, 0.52, assise + 0.5), (0.5, 0.42, assise + 0.66), 0.1, 0.07)
    membre(c, (0.0, -0.36, assise + 0.95), (0.08, -0.5, assise + 0.5), 0.13, 0.1)  # bras gauche, rênes
    membre(c, (0.08, -0.5, assise + 0.5), (0.55, -0.2, assise + 0.4), 0.1, 0.07)
    f.poutre(c.a, 'couleurs', c.bronze, c.pt(0.52, 0.42, SOCLE + assise + 0.1), c.pt(0.5, 0.42, SOCLE + assise + 1.25), 0.07)
    if c.detail:
        for s in (-1, 1):                  # rênes, tapis de selle
            f.poutre(c.a, 'couleurs', c.relief, c.pt(0.55, -0.2, SOCLE + assise + 0.4), c.pt(1.95, s * 0.12, SOCLE + 2.72), 0.035)
            c.pan(c.relief, [(-0.75, s * 0.57, SOCLE + 1.65), (0.35, s * 0.57, SOCLE + 1.65), (0.3, s * 0.42, SOCLE + 2.4), (-0.7, s * 0.42, SOCLE + 2.4)], (0, s, 0.2))


def grille(c):
    """Grille basse autour du piédestal, sur l'emprise de sa pièce."""
    poly = f.orienter([tuple(p) for p in c.pieces['grille']['emprise']])
    haut = c.pieces['grille']['hauteur']
    f.prisme(c.a, 'couleurs', c.marbre, poly, c.g - 0.8, c.g + 0.22)
    for p, q in zip(poly, poly[1:] + poly[:1]):
        m = nd.Mur(c, p, q)
        for y in (0.4, haut - 0.12):
            f.poutre(c.a, 'couleurs', c.fer, m.pt(0, y, -0.1), m.pt(m.lg, y, -0.1), 0.07)
        n = round(m.lg / 0.32)
        for k in range(n):
            u = m.lg * (k + 0.5) / n
            for s in (1, -1):
                m.pan(c.fer, [(u - 0.025, 0.2, -0.1), (u + 0.025, 0.2, -0.1), (u + 0.025, haut, -0.1), (u - 0.025, haut, -0.1)], (0, 0, s))
