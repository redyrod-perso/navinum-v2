"""
Le jardin des Tuileries devant les ruines, juillet 1880 (#755) : parterres bordés, trois bassins ronds, statues et vases de marbre de l'allée du milieu.

Tracé relevé sur le plan de Hoffbauer (état de 1878) ; statues et vases de la photographie de Godefroy. Dessin plausible : les fleurs, les
bordures, les sujets des statues. Le sable et les arbres sont dans 1880.json (`sols`, `arbres`).

Repère : celui des ruines (u vers le nord, v vers l'est, 0 à l'axe du palais).
"""
import math

import formes as f
import gothique as go
import notre_dame as nd
import ordonnance as o
import repere

TEXTURES = nd.TEXTURES
HERBE, HAIE, MARBRE, EAU = '#8ba05c', '#5f7a41', '#e8e2d4', '#7f9c9c'
FLEURS = ('#c8564e', '#e3c25a', '#d98aa0', '#efe8d8')
# Moitié sud, l'autre en miroir : u0, u1, v0, v1 ; `massif` : bordé de fleurs, près des ruines
PARTERRES = ((-30.2, -16.4, -98.9, -52.5, True), (-51.9, -34.9, -98.9, -52.5, True), (-82.8, -56.7, -98.9, -52.5, True), (-103.0, -87.5, -98.9, -52.5, True),
             (-123.6, -107.8, -98.9, -52.5, True), (-65.0, -18.0, -256.0, -198.0, False), (-125.0, -77.0, -256.0, -198.0, False))
PETITS, RAYON_PETIT = ((-69.9, -103.4), (65.3, -103.4)), 5.4
GRAND, RAYON_GRAND = (-1.6, -180.5), 22.4
STATUES = ((-13.5, -56.0), (13.5, -56.0), (-13.5, -98.0), (13.5, -98.0))
VASES = ((-13.5, -76.0), (13.5, -76.0))


def construire(a):
    c = repere.Plan(a, pierre=MARBRE)
    for u0, u1, v0, v1, massif in PARTERRES:
        for r in ((u0, u1), (-u1 - 4.4, -u0 - 4.4) if not massif else (-u1, -u0)):
            parterre(c, *r, v0, v1, massif)
    for centre in PETITS:
        for r0, r1 in ((8.6, 18.6), (21.4, 35.6)):              # demi-couronnes de gazon autour du bassin, côté couchant
            couronne(c, centre, r0, r1)
        bassin(c, centre, RAYON_PETIT)
    bassin(c, GRAND, RAYON_GRAND)
    for u, v in STATUES:
        socle(c, u, v, 0.75, 2.1)
        if not c.detail:
            continue
        x, z = c.xz(u, v)
        o.statue(c.a, c.claire, x, z, c.sol(x, z) + 2.1, 2.3, c.cap(-u, 0), 'plie' if v > -60 else 'baisses')
    for u, v in VASES:
        socle(c, u, v, 0.6, 1.5)
        x, z = c.xz(u, v)
        o.vase(c.a, c.claire, x, z, c.sol(x, z) + 1.5, 1.4)


def tapis(c, u0, u1, v0, v1, teinte, ecart):
    """Posé au plus près du sol, sur une grille de 5 m."""
    pas = 5.0 if c.detail else 14.0
    nu, nv = (max(1, round((b - a) / pas)) for a, b in ((u0, u1), (v0, v1)))
    pts = []
    for i in range(nu + 1):
        for j in range(nv + 1):
            x, z = c.xz(u0 + (u1 - u0) * i / nu, v0 + (v1 - v0) * j / nv)
            pts.append((x, c.sol(x, z) + ecart, z))
    for i in range(nu):
        for j in range(nv):
            k = i * (nv + 1) + j
            go.pan(c.a, 'couleurs', c.a.rgb(teinte), [pts[k], pts[k + nv + 1], pts[k + nv + 2], pts[k + 1]], (0, 1, 0))


def parterre(c, u0, u1, v0, v1, massif):
    tapis(c, u0, u1, v0, v1, HERBE, 0.09)
    if not c.detail:
        return
    cotes = (((u0, v0), (u0, v1)), ((u0, v1), (u1, v1)), ((u1, v1), (u1, v0)), ((u1, v0), (u0, v0)))
    for k, (p, q) in enumerate(cotes):
        lg = math.hypot(q[0] - p[0], q[1] - p[1])
        n = max(1, round(lg / 6))
        for i in range(n):
            (ua, va), (ub, vb) = ((p[0] + (q[0] - p[0]) * t / n, p[1] + (q[1] - p[1]) * t / n) for t in (i, i + 1))
            m = o.Face(c.a, c.xz(ua, va), c.xz(ub, vb))
            y0, y1 = (c.sol(*m.xz(x)) for x in (0, m.lg))
            haie(c, m, y0, y1, 0.0, 0.42, c.a.rgb(HAIE))
            if massif:                     # plate-bande fleurie le long de la bordure
                haie(c, m, y0, y1, 0.75, 0.3, c.a.rgb(FLEURS[(i + k) % 4]), 0.9)


def haie(c, m, y0, y1, retrait, haut, couleur, large=0.45):
    """Bordure basse, le long de m, vers l'intérieur du parterre (à gauche de sa marche)."""
    a, b = -retrait, -retrait - large
    for e, s in ((a, 1), (b, -1)):
        go.pan(c.a, 'couleurs', couleur, [m.pt(0, y0, e), m.pt(m.lg, y1, e), m.pt(m.lg, y1 + haut, e), m.pt(0, y0 + haut, e)], (m.nx * s, 0, m.nz * s))
    go.pan(c.a, 'couleurs', couleur, [m.pt(0, y0 + haut, a), m.pt(m.lg, y1 + haut, a), m.pt(m.lg, y1 + haut, b), m.pt(0, y0 + haut, b)], (0, 1, 0))


def couronne(c, centre, r0, r1):
    n = 12 if c.detail else 5
    pts = []
    for k in range(n + 1):
        t = math.pi / 2 + math.pi * k / n                       # du nord au sud par le couchant (v décroissant)
        rang = []
        for r in (r0, r1):
            x, z = c.xz(centre[0] + r * math.cos(t - math.pi / 2), centre[1] - r * math.sin(t - math.pi / 2))
            rang.append((x, c.sol(x, z) + 0.09, z))
        pts.append(rang)
    for p, q in zip(pts, pts[1:]):
        go.pan(c.a, 'couleurs', c.a.rgb(HERBE), [p[0], p[1], q[1], q[0]], (0, 1, 0))


def bassin(c, centre, r):
    """Margelle de pierre et eau immobile."""
    x, z = c.xz(*centre)
    n = 24 if c.detail and r > 10 else 14 if c.detail else 8
    g = max(c.sol(x + r * i, z + r * j) for i, j in ((0, 0), (1, 0), (-1, 0), (0, 1), (0, -1)))
    dehors, dedans = f.cercle(x, z, r, n), f.cercle(x, z, r - 0.6, n)
    f.prisme(c.a, 'couleurs', c.claire, dehors, g - 1.2, g + 0.45, False)
    for (p, q), (s, t) in zip(zip(dehors, dehors[1:] + dehors[:1]), zip(dedans, dedans[1:] + dedans[:1])):
        go.pan(c.a, 'couleurs', c.claire, [(p[0], g + 0.45, p[1]), (q[0], g + 0.45, q[1]), (t[0], g + 0.45, t[1]), (s[0], g + 0.45, s[1])], (0, 1, 0))
        go.pan(c.a, 'couleurs', c.claire, [(s[0], g + 0.45, s[1]), (t[0], g + 0.45, t[1]), (t[0], g + 0.15, t[1]), (s[0], g + 0.15, s[1])], (x - s[0], 0, z - s[1]))
    f.dessus(c.a, 'couleurs', c.a.rgb(EAU), dedans, g + 0.2)


def socle(c, u, v, demi, haut):
    x, z = c.xz(u, v)
    y, angle = c.sol(x, z), math.atan2(c.uz, c.ux)
    f.boite(c.a, 'couleurs', c.claire, x, z, demi * 2.4, demi * 2.4, y - 0.4, y + 0.3, angle)
    f.boite(c.a, 'couleurs', c.claire, x, z, demi * 2, demi * 2, y + 0.3, y + haut - 0.2, angle)
    f.boite(c.a, 'couleurs', c.claire, x, z, demi * 2.3, demi * 2.3, y + haut - 0.2, y + haut, angle)
