"""
Fontaine de fonte à deux vasques (#863) : fontaine de Tourny, au milieu de la place des Terreaux de 1857 à 1892, avant celle de Bartholdi.

Bassin à huit pans dans un second bassin très bas, figures assises au pied, enfants entre les deux vasques : relevés sur une photographie de Jules
Sylvestre et une gravure de 1884 (regardées, non copiées). La largeur de l'hôtel de ville, derrière, donne l'échelle. Dessin plausible : poses, moulures,
filets d'eau. Repère : u vers l'hôtel de ville.
"""
import math

import formes as f
import gothique as go
import ordonnance as o
import pierre_de_lyon as pl
import repere as re

TEXTURES = pl.TEXTURES
PIERRE, MOULURE, FONTE, EAU, FILET = '#efe2c8', '#ddd0b6', '#4f5f56', '#6f8288', '#c9d6da'
BAS, BASSIN, VASQUE, HAUTE = 0.3, 0.95, 4.2, 6.9


def construire(a):
    c = pl.plan(a, PIERRE, MOULURE)
    fonte, eau = a.rgb(FONTE), a.rgb(EAU)
    x, z = c.xz(0, 0)
    cap = c.cap(1, 0)

    def pans(r, n=8):
        return f.orienter([c.xz(r * math.cos(math.pi * (2 * k + 1) / n), r * math.sin(math.pi * (2 * k + 1) / n)) for k in range(n)])

    def tour(profil, couleur=fonte, cotes=12):
        o.revolution(c.a, 'couleurs', couleur, x, z, [(r, c.g + y) for r, y in profil], cotes if c.detail else 6)
    for r, y0, y1 in ((7.6, c.bas, BAS), (5.9, BAS, BASSIN)):
        f.prisme(c.a, 'calcaire', c.pierre, pans(r), c.g + y0, c.g + y1, False)
        bord, dedans = pans(r), pans(r - 0.4)
        for p, q, p2, q2 in zip(bord, bord[1:] + bord[:1], dedans, dedans[1:] + dedans[:1]):
            go.pan(c.a, 'couleurs', c.claire, [(p[0], c.g + y1, p[1]), (q[0], c.g + y1, q[1]), (q2[0], c.g + y1, q2[1]), (p2[0], c.g + y1, p2[1])], (0, 1, 0))
        f.dessus(c.a, 'couleurs', eau, dedans, c.g + y1 - 0.08)
    tour([(1.9, 0.5), (1.9, 1.25), (1.2, 1.35), (0.6, 1.7), (0.42, 2.9), (0.5, 3.6), (1.0, 3.85), (2.1, VASQUE - 0.05), (2.3, VASQUE + 0.15), (2.1, VASQUE + 0.1), (0.5, VASQUE + 0.05),
          (0.26, 5.0), (0.26, 6.3), (0.45, 6.55), (1.05, HAUTE - 0.1), (1.15, HAUTE + 0.08), (0.95, HAUTE + 0.04), (0.22, HAUTE), (0.34, HAUTE + 0.35), (0.12, HAUTE + 0.6), (0.0, HAUTE + 0.85)])
    if not c.detail:
        return
    for k in range(4):                                      # figures assises, puis enfants debout sous la vasque haute
        t = cap + math.pi / 4 + math.pi * k / 2
        dx, dz = math.sin(t), math.cos(t)
        o.statue(c.a, fonte, x + 1.25 * dx, z + 1.25 * dz, c.g + 1.3, 1.9, t, 'plie')
        o.membre(c.a, fonte, (x + 1.2 * dx, c.g + 1.85, z + 1.2 * dz), (x + 1.85 * dx, c.g + 1.75, z + 1.85 * dz), 0.3, 0.2, 5)
        t += math.pi / 4
        o.statue(c.a, fonte, x + 0.5 * math.sin(t), z + 0.5 * math.cos(t), c.g + VASQUE + 0.1, 1.5, t, 'tendu')
    for k in range(12):                                     # filets d'eau : de chaque vasque à l'eau d'en dessous
        t = 2 * math.pi * k / 12
        for r0, y0, r1, y1 in ((2.3, VASQUE + 0.1, 2.75, BASSIN - 0.1), (1.15, HAUTE + 0.05, 1.5, VASQUE + 0.1)):
            rm, ym = r0 + (r1 - r0) * 0.75, y0 - (y0 - y1) * 0.3
            points = [(x + r * math.cos(t), c.g + y, z + r * math.sin(t)) for r, y in ((r0, y0), (rm, ym), (r1, y1))]
            for p, q in zip(points, points[1:]):
                re.perche(c, a.rgb(FILET), p, q, 0.022)
