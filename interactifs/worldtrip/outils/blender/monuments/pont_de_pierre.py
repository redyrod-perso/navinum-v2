"""
Pont de pierre (#553), Deschamps et Billaudel, 1810-1822 : dix-sept arches de pierre et de brique, 14,6 m de large en 1880
(avant l'élargissement de 1954, qui a remplacé sa corniche à modillons) : archivoltes de pierre, tympans de brique, médaillon
au-dessus de chaque pile, avant-becs arrondis et leurs chaperons, parapet plein, candélabres ; au bout, les deux pavillons de
l'octroi à portique dorique, démolis en 1954 (maquette au musée d'Aquitaine).

Axe, tablier et nombre d'arches : `ponts` de 1880.json (`monument` y nomme ce script) ; pavillons : `pieces` du monument, à
l'extrémité de La Bastide, place provisoire. Vues : photographie du fonds Bertrand (1865-1881, source `pont-photo`).
"""
import math

import formes as f
import ordonnance as o
from formes import MOTIF

TEXTURES = {'taille': o.dessin_taille, 'brique': o.dessin_brique, 'modillons': o.dessin_modillons}

PIERRE = '#e8dcc0'
CLAIRE = '#ede2c8'
BRIQUE = '#d8b394'
SOMBRE = '#a08f74'
CHAUSSEE = '#cdbd9f'
OMBRE = '#46433e'
FER = '#3b4043'
VERRE = '#f3e3b0'
TUILE = '#b98a68'

TABLIER = 1.5     # m : de la clé des arches au dessus de la chaussée
PILE = 4.2        # m : largeur d'une pile
NAISSANCE = 1.0   # m : altitude de la naissance des arches
TROTTOIR = 2.3
PAVE = 1.8


def construire(a):
    pont = a.pont
    t_ = a.terrain
    lg = t_.repere_pont(pont)[4]
    ux, uz = t_.repere_pont(pont)[2:4]
    arches, demi = pont['arches'], pont['largeur'] / 2
    travee = lg / arches
    montants = 12 if a.detail else 5
    tablier = 4 if a.detail else 2  # morceaux du tablier par arche (l'altitude y est linéaire)
    pierre, claire, brique = a.rgb(PIERRE), a.rgb(CLAIRE), a.rgb(BRIQUE)

    def p(t, v, y):
        x, z = t_.point_pont(pont, t, v)
        return x, y, z

    def plaque(pts, vers, couleur, matiere='couleurs', uv=None):
        """Quadrilatère ou polygone tourné vers `vers` ((t, v, y) dans le repère du pont)."""
        dehors = (ux * vers[0] - uz * vers[1], vers[2], uz * vers[0] + ux * vers[1])
        i, j = ([q[k] - pts[0][k] for k in range(3)] for q in (pts[2], pts[1]))
        normale = (i[1] * j[2] - i[2] * j[1], i[2] * j[0] - i[0] * j[2], i[0] * j[1] - i[1] * j[0])
        face = tuple(range(len(pts)))
        if sum(m * n for m, n in zip(normale, dehors)) >= 0:
            face = face[::-1]
        a.ajouter(matiere, couleur, pts, [face], [[uv[k] for k in face]] if uv else None)

    def dessus(t, v):
        return t_.altitude(a.relief, *t_.point_pont(pont, t, v)) + 0.03

    def niveau(t):
        return t_.niveau_tablier(pont, t)

    def intrados(c, t):
        """Altitude de la sous-face de l'arche de milieu c."""
        u = min(1.0, abs(t - c) / (travee / 2 - PILE / 2))
        cle = niveau(c) - TABLIER
        return min(NAISSANCE + (cle - NAISSANCE) * math.sqrt(max(0.0, 1 - u * u)), niveau(t) - TABLIER)

    def elevation(pts, cote, e, couleur, matiere='couleurs'):
        """Face d'élévation : points (t, y), à e m devant le tympan."""
        v = cote * (demi + e)
        plaque([p(t, v, y) for t, y in pts], (0, cote, 0), couleur, matiere, [(t / MOTIF, y / MOTIF) for t, y in pts])

    for n in range(arches):
        c = travee * (n + 0.5)
        d = travee / 2 - PILE / 2
        # Montants plus serrés vers les naissances, où l'arc est presque droit
        ts = [c - travee / 2] + [c - d * math.cos(math.pi * k / montants) for k in range(montants + 1)] + [c + travee / 2]
        for t0, t1 in zip(ts, ts[1:]):
            y0, y1 = intrados(c, t0), intrados(c, t1)
            if t1 <= c - d + 1e-6 or t0 >= c + d - 1e-6:
                y0 = y1 = NAISSANCE
            else:
                plaque([p(t0, -demi, y0), p(t1, -demi, y1), p(t1, demi, y1), p(t0, demi, y0)], (0, 0, -1),
                       a.rgb(SOMBRE), 'brique', [(t0 / MOTIF, -demi / MOTIF), (t1 / MOTIF, -demi / MOTIF), (t1 / MOTIF, demi / MOTIF), (t0 / MOTIF, demi / MOTIF)])
            for cote in (-1, 1):
                elevation([(t0, y0), (t1, y1), (t1, niveau(t1) - 0.75), (t0, niveau(t0) - 0.75)], cote, 0, brique, 'brique')
        for k in range(tablier):  # chaussée pavée entre deux trottoirs, corniche et parapet
            t0, t1 = travee * (n + k / tablier), travee * (n + (k + 1) / tablier)
            for va, vb, couleur, matiere, h in ((-demi, TROTTOIR - demi, claire, 'taille', 0.05), (TROTTOIR - demi, demi - TROTTOIR, a.rgb(CHAUSSEE), 'paves', 0.0),
                                                (demi - TROTTOIR, demi, claire, 'taille', 0.05)):
                coins = ((t0, va), (t1, va), (t1, vb), (t0, vb))
                plaque([p(t, v, dessus(t, v) + h) for t, v in coins], (0, 0, 1), couleur, matiere, [(t / PAVE, v / PAVE) for t, v in coins])
            for cote in (-1, 1):  # bordure du trottoir
                v = cote * (demi - TROTTOIR)
                plaque([p(t0, v, dessus(t0, v) - 0.1), p(t1, v, dessus(t1, v) - 0.1), p(t1, v, dessus(t1, v) + 0.05), p(t0, v, dessus(t0, v) + 0.05)], (0, -cote, 0), claire)
                bord(a, p, plaque, t0, t1, cote, demi, niveau, dessus, t_, claire)
        for cote in (-1, 1):
            archivolte(a, elevation, plaque, p, intrados, c, d, montants, cote, demi, claire)
    for n in range(1, arches):
        pile(a, p, plaque, elevation, travee * n, demi, niveau(travee * n), pierre, claire)
    for n in range(0, arches + 1, 2):
        for cote in (-1, 1):
            t = min(max(travee * n, 1.0), lg - 1.0)
            candelabre(a, *t_.point_pont(pont, t, cote * (demi + 0.2)), niveau(t) + t_.HAUT_PARAPET)
    for piece in a.monument.get('pieces', []):
        octroi(a, piece, (ux, uz))


def bord(a, p, plaque, t0, t1, cote, demi, niveau, dessus, t_, claire):
    """Corniche à modillons et parapet, d'un côté du tablier. Le dedans du parapet est au bord de la chaussée (obstacle)."""
    v, w, s = cote * demi, cote * (demi + t_.PARAPET), cote * (demi + 0.75)
    n0, n1 = niveau(t0), niveau(t1)
    h0, h1 = dessus(t0, v) + t_.HAUT_PARAPET, dessus(t1, v) + t_.HAUT_PARAPET
    plaque([p(t0, v, n0 - 0.75), p(t1, v, n1 - 0.75), p(t1, s, n1 - 0.25), p(t0, s, n0 - 0.25)], (0, cote, -1), claire, 'modillons',
           [(t0 / MOTIF, 0.5), (t1 / MOTIF, 0.5), (t1 / MOTIF, 1.0), (t0 / MOTIF, 1.0)])
    plaque([p(t0, s, n0 - 0.25), p(t1, s, n1 - 0.25), p(t1, s, n1), p(t0, s, n0)], (0, cote, 0), claire)
    plaque([p(t0, s, n0), p(t1, s, n1), p(t1, w, n1), p(t0, w, n0)], (0, 0, 1), claire)
    plaque([p(t0, w, n0), p(t1, w, n1), p(t1, w, h1), p(t0, w, h0)], (0, cote, 0), claire, 'taille',
           [(t0 / MOTIF, 0), (t1 / MOTIF, 0), (t1 / MOTIF, 0.5), (t0 / MOTIF, 0.5)])
    plaque([p(t0, v, h0), p(t1, v, h1), p(t1, w, h1), p(t0, w, h0)], (0, 0, 1), claire)
    plaque([p(t0, v, dessus(t0, v)), p(t1, v, dessus(t1, v)), p(t1, v, h1), p(t0, v, h0)], (0, -cote, 0), claire, 'taille',
           [(t0 / MOTIF, 0), (t1 / MOTIF, 0), (t1 / MOTIF, 0.5), (t0 / MOTIF, 0.5)])


def archivolte(a, elevation, plaque, p, intrados, c, d, montants, cote, demi, claire):
    """Bandeau de pierre clair autour de l'arche, en légère saillie."""
    y_cle = intrados(c, c) - NAISSANCE
    pts = [(math.cos(math.pi * k / montants), math.sin(math.pi * k / montants)) for k in range(montants + 1)]
    e = 0.12
    for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
        dedans = [(c + d * x, NAISSANCE + y_cle * y) for x, y in ((x0, y0), (x1, y1))]
        dehors = [(c + (d + 0.95) * x, NAISSANCE + (y_cle + 0.7) * y) for x, y in ((x1, y1), (x0, y0))]
        elevation(dedans + dehors, cote, e, claire)
        if a.detail:  # épaisseur visible sous l'arc
            (ta, ya), (tb, yb) = dedans
            plaque([p(ta, cote * demi, ya), p(tb, cote * demi, yb), p(tb, cote * (demi + e), yb), p(ta, cote * (demi + e), ya)], (0, 0, -1), claire)


def pile(a, p, plaque, elevation, t, demi, tablier, pierre, claire):
    """Pile, avant-becs arrondis, assise et chaperon, médaillon sur le tympan."""
    pas = 5 if a.detail else 2
    r = PILE / 2

    def contour(g):
        """Plan de la pile, grossie de g m : longs côtés droits, bouts arrondis."""
        bouts = [(t + (r + g) * math.cos(k * math.pi / pas), demi + (r + g) * math.sin(k * math.pi / pas)) for k in range(pas + 1)]
        return f.orienter([p(u, v, 0)[::2] for u, v in bouts + [(2 * t - u, -v) for u, v in bouts]])
    f.prisme(a, 'taille', pierre, contour(0), -3, 2.3)
    if a.detail:
        f.prisme(a, 'couleurs', claire, contour(0.18), 2.3, 2.75)
    for cote in (-1, 1):  # chaperon : demi-cône bas contre le tympan
        x, y, z = p(t, cote * demi, 3.9)
        base = [p(t + r * math.cos(k * math.pi / pas), cote * (demi + r * math.sin(k * math.pi / pas)), 0)[::2] for k in range(pas + 1)]
        f.cone(a, 'couleurs', claire, base, 2.75 if a.detail else 2.3, (x, y, z))
        if a.detail:
            y = tablier - 2.9
            for rayon, e, couleur in ((0.95, 0.12, claire), (0.62, 0.17, pierre)):
                elevation([(t + rayon * math.cos(math.pi * k / 6), y + rayon * 1.35 * math.sin(math.pi * k / 6)) for k in range(12)], cote, e, couleur)


def candelabre(a, x, z, y):
    """Candélabre de fonte à une lanterne, posé sur le parapet."""
    fer = a.rgb(FER)
    if not a.detail:
        return
    o.revolution(a, 'couleurs', fer, x, z, [(0.26, y), (0.2, y + 0.4), (0.09, y + 0.7), (0.07, y + 2.6), (0.13, y + 2.7)], 6)
    o.revolution(a, 'couleurs', a.rgb(VERRE), x, z, [(0.13, y + 2.7), (0.25, y + 3.2)], 6)
    o.revolution(a, 'couleurs', fer, x, z, [(0.3, y + 3.2), (0.1, y + 3.45), (0.0, y + 3.65)], 6)


def octroi(a, piece, axe):
    """Pavillon de l'octroi : soubassement, cella, portique de quatre colonnes doriques, fronton, figure assise au faîte."""
    poly = f.orienter(piece['emprise'])
    g = max(a.sol(x, z) for x, z in poly)
    bas = min(a.sol(x, z) for x, z in poly) - 1.0
    # Le portique accueille ceux qui arrivent : du côté opposé au pont
    k = max(range(4), key=lambda i: sum(n * u for n, u in zip(f.exterieure(poly[i], poly[(i + 1) % 4]), axe)))
    poly = poly[k:] + poly[:k]
    avant = o.Face(a, poly[0], poly[1])
    lg, fond = avant.lg, math.dist(poly[1], poly[2])
    pierre, claire = a.rgb(PIERRE), a.rgb(CLAIRE)
    y0, y1 = g + 0.6, g + 4.9
    y2 = y1 + 1.0
    f.prisme(a, 'taille' if a.detail else 'couleurs', claire, poly, bas, y0)

    def rect(u0, u1, e0, e1):
        return f.orienter([avant.xz(u, e) for u, e in ((u0, e0), (u1, e0), (u1, e1), (u0, e1))])
    m = 0.55
    f.prisme(a, 'taille' if a.detail else 'couleurs', pierre, rect(m, lg - m, -2.3, m - fond), y0, y1, couvrir=False)
    haut = rect(m - 0.15, lg - m + 0.15, -m + 0.15, m - 0.15 - fond)
    f.prisme(a, 'taille' if a.detail else 'couleurs', claire, haut, y1, y2)
    a.ajouter('couleurs', a.rgb(SOMBRE), [(x, y1, z) for x, z in haut[::-1]], [(0, 1, 2, 3)], None)
    for i in range(4):
        x, z = avant.xz(m + 0.4 + (lg - 2 * m - 0.8) * i / 3, -m - 0.3)
        if a.detail:
            o.colonne(a, claire, x, z, y0, y1, 0.36, avant.angle, False, 10)
        else:
            f.cylindre(a, 'couleurs', claire, x, z, 0.36, y0, y1, 4, False)
    # Toit à deux pentes, frontons devant et derrière
    e0, e1, h = -m + 0.45, m - 0.45 - fond, lg * 0.2
    s = [avant.pt(m - 0.4, y2, e0), avant.pt(lg / 2, y2 + h, e0), avant.pt(lg - m + 0.4, y2, e0),
         avant.pt(m - 0.4, y2, e1), avant.pt(lg / 2, y2 + h, e1), avant.pt(lg - m + 0.4, y2, e1)]
    a.ajouter('couleurs', a.rgb(TUILE), s, [(0, 1, 4, 3), (1, 2, 5, 4), (3, 4, 1, 0), (4, 5, 2, 1)], None)
    a.ajouter('couleurs', pierre, s, [(0, 2, 1), (5, 3, 4)], None)
    if not a.detail:
        return
    o.fronton(avant, claire, m - 0.4, lg - m + 0.4, y2, h, e0 + 0.12, e0)
    cella = o.Face(a, avant.xz(m, -2.3), avant.xz(lg - m, -2.3))
    c = cella.lg / 2
    cella.plaque(claire, c - 0.75, c + 0.75, y0, y0 + 2.9, 0.04)
    cella.plaque(a.rgb(OMBRE), c - 0.5, c + 0.5, y0, y0 + 2.6, 0.07)
    for u in (c - 1.7, c + 1.7):
        cella.plaque(a.rgb(OMBRE), u - 0.28, u + 0.28, y0 + 0.9, y0 + 2.4, 0.05)
    # Figure assise sur son dé, au-dessus du fronton
    x, z = avant.xz(lg / 2, e0 - 0.75)
    f.boite(a, 'couleurs', claire, x, z, 1.5, 1.2, y2 + h - 0.4, y2 + h + 0.25, avant.angle)
    f.boite(a, 'couleurs', claire, x, z, 0.9, 0.9, y2 + h + 0.25, y2 + h + 0.95, avant.angle)
    o.statue(a, claire, x, z, y2 + h + 0.55, 1.7, math.atan2(avant.nx, avant.nz), 'plie')
