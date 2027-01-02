"""
Grande écluse d'une place forte, au loin (#887) : long barrage de grès sur la rivière, une file d'arches au ras de l'eau, un étage à petites fenêtres,
et le dessus comblé de terre depuis 1865. Dessin simple, sans terrasse ni visiteurs dessus.

Emprise et hauteur : IGN ; façade maçonnée et terre du dessus : `barrage`. Nombre d'arches et de fenêtres, herbe : plausibles, aucune vue d'époque trouvée.
"""
import math

import charpente as c
import formes as f

TEXTURES = {}
GRES, CLAIR, FOND, HERBE = '#f2d3c2', '#ecd6c8', '#3a332e', '#8f9468'


def construire(a):
    p = a.monument['pieces'][0]
    vers = a.monument['repere']
    q = c.tourner(p['emprise'], vers['ville'])
    eau, haut = vers['eau'], vers['eau'] + p['egouts']
    etage = haut - 3.9
    gres, clair, fond = a.rgb(GRES), a.rgb(CLAIR), a.rgb(FOND)
    n = vers['arches']
    for k in range(4):
        m = c.Mur(a, q[k], q[(k + 1) % 4])
        m.pan(gres, 0, m.lg, -1, haut, 0.0, 'pierre', [(0, -1 / f.MOTIF), (m.lg / f.MOTIF, -1 / f.MOTIF), (m.lg / f.MOTIF, haut / f.MOTIF), (0, haut / f.MOTIF)])
        if k % 2:
            continue
        m.pan(clair, 0, m.lg, etage - 0.35, etage, 0.15)
        m.pan(clair, 0, m.lg, haut - 0.35, haut, 0.15)
        if k == 2 and not a.detail:
            continue
        for i in range(n):
            u, r = m.lg * (i + 0.5) / n, m.lg / n * 0.33
            y = eau + 1.9
            arc = [(u + r * math.cos(math.pi * j / 8), y + r * 0.8 * math.sin(math.pi * j / 8)) for j in range(9)]
            m.poly(clair, [(u - r - 0.4, eau - 1), (u + r + 0.4, eau - 1)]
                   + [(u + (r + 0.4) * math.cos(math.pi * j / 8), y + (r * 0.8 + 0.4) * math.sin(math.pi * j / 8)) for j in range(9)], 0.06)
            m.poly(fond, [(u - r, eau - 1), (u + r, eau - 1)] + arc, 0.12)
            for s in (-0.25, 0.25):
                m.pan(fond, u + s * m.lg / n - 0.4, u + s * m.lg / n + 0.4, etage + 1.1, etage + 2.5, 0.06)
    # Talus de terre, en retrait de la corniche
    bord, dessus = f.decaler(q, 0.15), f.decaler(q, -2.5)
    for k in range(4):
        j = (k + 1) % 4
        c.quad(a, 'couleurs', a.rgb(HERBE, 0.92), [(bord[k][0], haut, bord[k][1]), (bord[j][0], haut, bord[j][1]), (dessus[j][0], haut + 1.3, dessus[j][1]), (dessus[k][0], haut + 1.3, dessus[k][1])])
    c.quad(a, 'couleurs', a.rgb(HERBE), [(x, haut + 1.3, z) for x, z in dessus])
