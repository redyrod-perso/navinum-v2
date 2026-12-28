"""
Église Saint-Jean-du-Pérot (#718), décor : trois vaisseaux sous un seul toit d'ardoise, clocher octogonal de 1754 coiffé d'un dôme.

Connu (`pop-saint-jean` et `plan-1873` de 1880.json) : plan allongé, trois vaisseaux, pierre de taille, toit d'ardoise à longs
pans, contreforts de la façade, clocher octogonal toujours debout (hauteur : IGN). Le reste est un DESSIN PLAUSIBLE : façade, baies,
hauteur des murs, dôme (celui d'aujourd'hui est moderne).
Pièces : `nef` (ses deux premiers sommets donnent la façade, sur la rue) et `clocher`.
"""
import math

import formes as f
import ordonnance as o

TEXTURES = {'taille': o.dessin_taille, 'ardoise': o.dessin_ardoise}

PIERRE, CLAIRE, ARDOISE, OMBRE, BOIS, VITRAIL = '#ddd0b3', '#e8dfc8', '#6d757d', '#3c3d40', '#4d3a2a', '#5d6870'
MURS, FAITE = 10.5, 17.0


def nef(a, emprise):
    pierre, claire, ardoise = a.rgb(PIERRE), a.rgb(CLAIRE), a.rgb(ARDOISE)
    poly = f.orienter(emprise)
    p, q = (tuple(x) for x in emprise[:2])
    if poly[(poly.index(p) + 1) % len(poly)] != q:
        p, q = q, p
    sol = min(a.sol(*x) for x in poly)
    y = sol + MURS
    f.prisme(a, 'taille', pierre, poly, sol - 0.6, y, couvrir=False)
    # Faîtage : du milieu de la façade au milieu du chevet
    chevet = [tuple(emprise[2]), tuple(emprise[3])]
    m0 = ((p[0] + q[0]) / 2, (p[1] + q[1]) / 2)
    m1 = ((chevet[0][0] + chevet[1][0]) / 2, (chevet[0][1] + chevet[1][1]) / 2)
    n = len(poly)
    for k in range(n):
        s, t = poly[k], poly[(k + 1) % n]
        if {s, t} in ({p, q}, set(chevet)):  # pignon
            m = m0 if {s, t} == {p, q} else m1
            a.ajouter('couleurs', pierre, [(s[0], y, s[1]), (t[0], y, t[1]), (m[0], sol + FAITE, m[1])], [(0, 1, 2), (2, 1, 0)], None)
            continue

        def faite(x):  # point du faîtage en face de x
            lg2 = (m1[0] - m0[0]) ** 2 + (m1[1] - m0[1]) ** 2
            w = min(1.0, max(0.0, ((x[0] - m0[0]) * (m1[0] - m0[0]) + (x[1] - m0[1]) * (m1[1] - m0[1])) / lg2))
            if x in (p, q):
                w = 0.0
            elif x in chevet:
                w = 1.0
            return (m0[0] + (m1[0] - m0[0]) * w, sol + FAITE, m0[1] + (m1[1] - m0[1]) * w)
        fs, ft = faite(s), faite(t)
        lg = math.dist(s, t) or 1.0
        pts = [(s[0], y, s[1]), (t[0], y, t[1]), ft, fs]
        uv = [(0, 0), (lg / 2, 0), (lg / 2, 5), (0, 5)]
        for face in ((0, 1, 2, 3), (3, 2, 1, 0)):
            a.ajouter('ardoise', ardoise, pts, [face], [[uv[i] for i in face]])
        # Flancs : corniche, contreforts et baies en plein cintre
        nx, nz = f.exterieure(s, t)
        travees = max(1, round(lg / 6))
        for i in range(travees):
            u = lg * (i + 0.5) / travees
            if lg > 8:
                f.arc(a, a.rgb(CLAIRE), s, t, u - 1.25, u + 1.25, sol + 3.6, sol + 8.4, 0.05)
                f.arc(a, a.rgb(VITRAIL), s, t, u - 0.95, u + 0.95, sol + 3.9, sol + 8.1, 0.09)
        if a.detail and lg > 8:
            for i in range(1, travees):
                w = i / travees
                f.boite(a, 'couleurs', claire, s[0] + (t[0] - s[0]) * w + nx * 0.25, s[1] + (t[1] - s[1]) * w + nz * 0.25, 1.0, 0.9, sol - 0.5, sol + 8.8,
                        math.atan2(t[1] - s[1], t[0] - s[0]))
    # Façade : quatre contreforts plats (plan de 1873), trois portes, une baie au milieu
    lg = math.dist(p, q)
    angle = math.atan2(q[1] - p[1], q[0] - p[0])
    nx, nz = f.exterieure(p, q)
    for i in range(4):
        w = (0.03, 0.33, 0.67, 0.97)[i]
        f.boite(a, 'couleurs', claire, p[0] + (q[0] - p[0]) * w + nx * 0.2, p[1] + (q[1] - p[1]) * w + nz * 0.2, 1.1, 0.8, sol - 0.5, y, angle)
    f.boite(a, 'couleurs', claire, m0[0] + nx * 0.15, m0[1] + nz * 0.15, lg, 0.6, y - 0.4, y + 0.15, angle)
    for w, demi, haut in ((0.18, 0.95, 3.2), (0.5, 1.4, 4.6), (0.82, 0.95, 3.2)):
        u = lg * w
        f.arc(a, claire, p, q, u - demi - 0.35, u + demi + 0.35, sol, sol + haut + 0.35, 0.05)
        f.arc(a, a.rgb(BOIS), p, q, u - demi, u + demi, sol, sol + haut, 0.1)
    f.arc(a, claire, p, q, lg / 2 - 1.6, lg / 2 + 1.6, sol + 5.8, sol + 9.8, 0.05)
    f.arc(a, a.rgb(VITRAIL), p, q, lg / 2 - 1.2, lg / 2 + 1.2, sol + 6.1, sol + 9.4, 0.1)


def clocher(a, emprise, hauteur):
    cx, cz = f.centre(emprise)
    pierre, claire = a.rgb(PIERRE), a.rgb(CLAIRE)
    sol = a.sol(cx, cz)
    r = 4.3
    oct_ = f.orienter(f.cercle(cx, cz, r, 8))
    corps = sol + hauteur - 6.0
    f.prisme(a, 'taille', pierre, oct_, sol - 0.6, corps)
    for y in (sol + 9.5, corps - 7.2, corps - 0.5):
        f.prisme(a, 'couleurs', claire, f.decaler(oct_, 0.3), y, y + 0.5)
    for s, t in zip(oct_, oct_[1:] + oct_[:1]):
        lg = math.dist(s, t)
        f.arc(a, claire, s, t, lg / 2 - 0.95, lg / 2 + 0.95, corps - 6.2, corps - 1.3, 0.05)
        f.arc(a, a.rgb(OMBRE), s, t, lg / 2 - 0.7, lg / 2 + 0.7, corps - 6.0, corps - 1.55, 0.1)
        if a.detail:  # pilastres d'angle de l'étage des cloches
            f.boite(a, 'couleurs', claire, s[0], s[1], 0.6, 0.6, corps - 6.7, corps - 0.5, math.atan2(s[1] - cz, s[0] - cx))
    o.revolution(a, 'ardoise', a.rgb(ARDOISE), cx, cz, [(r + 0.1, corps), (r - 0.1, corps + 1.2), (r * 0.8, corps + 2.8), (r * 0.45, corps + 4.0), (0.6, corps + 4.6)], 8)
    f.cylindre(a, 'couleurs', claire, cx, cz, 0.6, corps + 4.4, corps + 5.4, 8)
    f.cone(a, 'couleurs', a.rgb(ARDOISE), f.orienter(f.cercle(cx, cz, 0.75, 8)), corps + 5.4, (cx, corps + 6.6, cz))


def construire(a):
    pieces = {p['id']: p for p in a.monument['pieces']}
    nef(a, [tuple(p) for p in pieces['nef']['emprise']])
    clocher(a, pieces['clocher']['emprise'], pieces['clocher']['hauteur'])
