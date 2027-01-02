"""
Statue de Jacquard (#863), par Foyatier, 1840, place Sathonay, à Lyon : bronze debout sur un piédestal de pierre.

Aucune image de cette statue n'a été trouvée : dessin plausible en entier (redingote, bras plié sur des cartons percés, petit métier à ses pieds,
piédestal, grille, hauteurs). Place : milieu du vide clair de la place sur la photographie aérienne de 1950-1965. Repère : u derrière lui, il regarde
vers -u.
"""
import math

import formes as f
import gothique as go
import ordonnance as o
import pierre_de_lyon as pl
import repere as re

TEXTURES = pl.TEXTURES
PIERRE, MOULURE, BRONZE, PLAQUE = '#f3e7cf', '#dfd2b8', '#4f6054', '#3f4c45'
SOCLE, GRILLE = 3.2, 2.0


def construire(a):
    c = pl.plan(a, PIERRE, MOULURE)
    bronze, plaque = a.rgb(BRONZE), a.rgb(PLAQUE)
    for demi, y0, y1 in ((1.45, c.bas, 0.25), (1.2, 0.25, 0.5)):
        c.boite(-demi, demi, -demi, demi, y0, y1, 'couleurs', c.claire)
    c.boite(-0.9, 0.9, -0.9, 0.9, 0.5, SOCLE - 0.35, couvrir=False)
    for demi, y0, y1 in ((1.0, 0.5, 0.8), (1.05, SOCLE - 0.35, SOCLE - 0.12), (0.95, SOCLE - 0.12, SOCLE)):
        c.boite(-demi, demi, -demi, demi, y0, y1, 'couleurs', c.claire)
    c.pan(plaque, [(-0.93, -0.6, 1.25), (-0.93, 0.6, 1.25), (-0.93, 0.6, 2.35), (-0.93, -0.6, 2.35)], (-1, 0, 0))

    def pt(v, y, u=0.0):
        return c.pt(u, v, SOCLE + y)

    def membre(p, q, r0, r1, n=6):
        o.membre(c.a, bronze, pt(*p), pt(*q), r0, r1, n if c.detail else 4)
    x, z = c.xz(0, 0)
    n = 9 if c.detail else 5
    petit_axe = math.atan2(c.uz, c.ux)
    for s in (-1, 1):                                       # jambes, l'une un peu en avant
        membre((s * 0.17, 0.08, -0.12 * (s > 0)), (s * 0.16, 1.1, 0.0), 0.11, 0.15)
        if c.detail:
            membre((s * 0.18, 0.08, -0.12 * (s > 0)), (s * 0.22, 0.07, -0.32 - 0.1 * (s > 0)), 0.1, 0.08, 5)
    # Redingote ouverte sur les jambes, épaules, col, tête
    o.revolution(c.a, 'couleurs', bronze, x, z, [(r, c.g + SOCLE + y) for r, y in ((0.46, 0.55), (0.4, 1.0), (0.32, 1.45), (0.42, 1.95), (0.43, 2.15), (0.16, 2.35), (0.13, 2.45))], n, 0.66, petit_axe)
    o.revolution(c.a, 'couleurs', bronze, *c.xz(-0.03, 0), [(r, c.g + SOCLE + y) for r, y in ((0.1, 2.4), (0.18, 2.55), (0.19, 2.72), (0.12, 2.86), (0.0, 2.9))], n)
    membre((0.42, 2.1), (0.5, 1.6, 0.05), 0.12, 0.1)
    membre((0.5, 1.6, 0.05), (0.18, 1.55, -0.36), 0.1, 0.07)
    membre((-0.42, 2.1), (-0.55, 1.6, 0.05), 0.12, 0.1)
    membre((-0.55, 1.6, 0.05), (-0.5, 1.2, -0.16), 0.1, 0.07)
    if not c.detail:
        return
    cartons = go.ombrer(bronze, 1.35)
    sombre = go.ombrer(bronze, 0.7)
    c.pan(cartons, [(-0.33, -0.09, SOCLE + 2.3), (-0.33, 0.09, SOCLE + 2.3), (-0.36, 0.0, SOCLE + 1.75)], (-1, 0, 0.1))       # jabot entre les revers
    for s in (-1, 1):
        c.pan(sombre, [(-0.34, s * 0.09, SOCLE + 2.3), (-0.34, s * 0.24, SOCLE + 2.15), (-0.37, s * 0.03, SOCLE + 1.6), (-0.37, 0.0, SOCLE + 1.72)], (-1, 0, 0.1))
        membre((s * 0.17, 2.68, 0.0), (s * 0.16, 2.5, 0.02), 0.07, 0.05, 5)                                                 # favoris, yeux
        c.pan(sombre, [(-0.225, s * 0.075 - 0.03, SOCLE + 2.68), (-0.225, s * 0.075 + 0.03, SOCLE + 2.68), (-0.225, s * 0.075 + 0.03, SOCLE + 2.715), (-0.225, s * 0.075 - 0.03, SOCLE + 2.715)], (-1, 0, 0))
    membre((0.0, 2.7, -0.19), (0.0, 2.61, -0.24), 0.02, 0.035, 5)                                                           # nez, cheveux
    membre((0.0, 2.84, -0.08), (0.0, 2.62, 0.14), 0.13, 0.13, 7)
    for k in range(3):                                      # cartons percés, pliés dans sa main
        y = 1.62 - 0.3 * k
        c.pan(cartons, [(-0.42, -0.02, SOCLE + y), (-0.42, 0.42, SOCLE + y), (-0.46 if k % 2 else -0.38, 0.42, SOCLE + y - 0.28), (-0.46 if k % 2 else -0.38, -0.02, SOCLE + y - 0.28)], (-1, 0, 0))
        for j in range(4):
            v = 0.05 + 0.1 * j
            c.pan(plaque, [(-0.48, v - 0.02, SOCLE + y - 0.16), (-0.48, v + 0.02, SOCLE + y - 0.16), (-0.48, v + 0.02, SOCLE + y - 0.1), (-0.48, v - 0.02, SOCLE + y - 0.1)], (-1, 0, 0))
    for v in (-0.78, -0.42):                                # petit métier à tisser à ses pieds
        for u in (-0.15, 0.3):
            f.poutre(c.a, 'couleurs', bronze, pt(v, 0.0, u), pt(v, 0.8, u), 0.06)
        f.poutre(c.a, 'couleurs', bronze, pt(v, 0.77, -0.15), pt(v, 0.77, 0.3), 0.06)
    for y, u in ((0.77, -0.15), (0.77, 0.3), (0.4, -0.15), (0.3, 0.3)):
        f.poutre(c.a, 'couleurs', bronze, pt(-0.78, y, u), pt(-0.42, y, u), 0.06)
    for p, q in (((-1, -1), (-1, 1)), ((-1, 1), (1, 1)), ((1, 1), (1, -1)), ((1, -1), (-1, -1))):      # grille basse
        p, q = ([GRILLE * w for w in k] for k in (p, q))
        for h in (0.2, 0.85):
            re.perche(c, c.fer, c.pt(*p, h), c.pt(*q, h), 0.03)
        for k in range(10):
            u, v = (p[i] + (q[i] - p[i]) * k / 10 for i in (0, 1))
            re.perche(c, c.fer, c.pt(u, v, c.bas), c.pt(u, v, 1.0), 0.022 if k else 0.05)
