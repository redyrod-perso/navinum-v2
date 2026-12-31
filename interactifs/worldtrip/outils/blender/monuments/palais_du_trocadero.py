"""
Le palais du Trocadéro (Davioud et Bourdais, 1878), sa colline, sa cascade et son jardin, vus du Champ-de-Mars, juillet 1880 (#758).

Un décor : on ne traverse pas la Seine, le joueur en reste à plus de 300 m. Un seul modèle pour les deux versions, donc, et une seule
matière. Relevé sur la vue stéréoscopique de Neurdein (1878) et sur la photographie prise plus tard de la tour Eiffel ; tours de 82,50 m, salle de
50 m et ailes de 200 m publiées. Les ailes suivent celles du palais de Chaillot (IGN), bâti sur leur ossature. Dessin plausible : cotes des
étages, pente de la colline, place des arbres, poses des animaux dorés, maisons de la crête.

Repère : u vers la Seine, v vers Passy, 0 au centre de la salle ; hauteurs au-dessus de la Seine.
"""
import math

import formes as f
import gothique as go
import ordonnance as o
import repere

TEXTURES = {}
PIERRE, CLAIRE, BRIQUE, TOIT, ZINC, OMBRE, VITRE = '#e2d3b2', '#efe6cf', '#c79f78', '#8f969b', '#aab0b2', '#6b5c4c', '#59616b'
OR, EAU, ECUME, HERBE, ALLEE, FLEURS = '#d9a93a', '#8fa9ad', '#dfe8e8', '#8fa35f', '#d8ccae', '#b8705c'
VERTS, FACADES = ('#61794a', '#6f8650', '#566d42'), ('#d9cdb6', '#cfc2aa', '#e0d6c2')
SOL = 29.0                                 # pied du palais
# Profil de la colline le long de l'axe : (u, hauteur). Le quai de Billy est à 7,5 m, comme les terres
PENTE = ((324.0, 7.4), (313.0, 9.4), (300.0, 9.8), (165.0, 11.0), (127.0, 16.0), (118.0, 18.2), (86.0, 18.2),
         (84.0, 19.8), (48.0, 24.6), (40.0, 28.8), (30.0, SOL), (-150.0, 31.0), (-235.0, 7.0))
BORDS = 235.0, 345.0                       # v où la colline commence à baisser, puis rejoint les terres
GALERIE, SALLE, LANTERNE = 38.0, 27.0, 8.2
TOURS, COTE = 33.0, 10.4                   # v de l'axe des tours, côté


def lisse(a, b, x):
    t = min(1.0, max(0.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def colline(u, v):
    for (u1, y1), (u0, y0) in zip(PENTE, PENTE[1:]):
        if u >= u0:
            y = y0 + (y1 - y0) * min(1.0, (u - u0) / (u1 - u0))
            break
    else:
        y = PENTE[-1][1]
    return y + (min(y, 7.0) - y) * lisse(*BORDS, abs(v))


def aile(t):
    """Milieu de l'aile et direction, t de 0 (pavillon du centre) à 1 (pavillon de tête), côté v > 0."""
    s = t * math.pi / 2
    u, v = 9.0 + 82.0 * (1 - math.cos(s)), 60.0 + 143.0 * math.sin(s)
    du, dv = 82.0 * math.sin(s), 143.0 * math.cos(s)
    lg = math.hypot(du, dv)
    return u, v, du / lg, dv / lg


class Plan(repere.Plan):
    def __init__(self, a):
        super().__init__(a)
        self.a, self.g, self.detail = a, 0.0, True
        self.pierre, self.claire, self.ombre, self.verre = (a.rgb(x) for x in (PIERRE, CLAIRE, OMBRE, VITRE))

    def anneau(self, couleur, r0, y0, r1, y1, t0=-math.pi / 2, t1=math.pi / 2, n=24):
        """Bande de cône autour du centre, tournée vers l'extérieur ; t = 0 : vers la Seine."""
        for k in range(n):
            a0, a1 = (t0 + (t1 - t0) * i / n for i in (k, k + 1))
            m = (a0 + a1) / 2
            self.pan(couleur, [(r0 * math.cos(a0), r0 * math.sin(a0), y0), (r0 * math.cos(a1), r0 * math.sin(a1), y0),
                               (r1 * math.cos(a1), r1 * math.sin(a1), y1), (r1 * math.cos(a0), r1 * math.sin(a0), y1)],
                     (math.cos(m), math.sin(m), 1.5 if y1 == y0 else (r0 - r1) / max(0.5, abs(y1 - y0))))

    def corps(self, couleur, u0, u1, v0, v1, y0, y1, dessus=None):
        self.boite(u0, u1, v0, v1, y0, y1, 'couleurs', couleur, False)
        self.pan(dessus or couleur, [(u0, v0, y1), (u1, v0, y1), (u1, v1, y1), (u0, v1, y1)], (0, 0, 1))


def construire(a):
    a.cle, a.reparti = 'q4-trocadero-loin', False           # d'un seul tenant : la caméra le voit en entier ou pas du tout
    c = Plan(a)
    terrain(c)
    salle(c)
    for s in (-1, 1):
        tour(c, s)
        pavillon(c, s)
        colonnade(c, s)
    cascade(c)
    jardin(c)
    maisons(c)


def rive(u, v):
    """La Seine passe en biais : en amont (v < 0), le bas de la colline recule de 14 m pour ne pas la surplomber."""
    return u - 14.0 * lisse(150.0, 190.0, -v) * lisse(165.0, 300.0, u)


def terrain(c):
    us = sorted({*(u for u, _ in PENTE), 230.0, 100.0, 66.0, -90.0})
    vs = [-345, -290, -235, -190, -150, -110, -70, -46, -24, 0, 24, 46, 70, 110, 150, 190, 235, 290, 345]
    for u0, u1 in zip(us, us[1:]):
        for v0, v1 in zip(vs, vs[1:]):
            m, axe = (u0 + u1) / 2, abs(v0 + v1) / 2
            teinte = HERBE if axe > 70 and -60 < m < 318 else ALLEE
            pts = [(rive(u, v), v, colline(u, v)) for u, v in ((u0, v0), (u1, v0), (u1, v1), (u0, v1))]
            k = 0.96 + 0.08 * f._bruit(int(m), int(v0) + 400, 758) if teinte == HERBE else 1.0
            for t in (pts[:3], [pts[0], *pts[2:]]):
                c.pan(go.ombrer(c.a.rgb(teinte), k), t, (0, 0, 1))


def salle(c):
    y, tau = SOL, math.pi
    # Soubassement, deux rangs d'ouvertures : droites en bas, cintrées au-dessus ; fond d'ombre 2,5 m derrière les colonnes
    n = 30
    c.anneau(c.pierre, GALERIE + 1.0, y - 3, GALERIE + 0.6, y + 2.6)
    c.anneau(c.ombre, GALERIE - 2.6, y + 2.6, GALERIE - 2.6, y + 15.4)
    c.anneau(c.claire, GALERIE + 0.4, y + 8.0, GALERIE + 0.4, y + 9.2)
    c.anneau(c.claire, GALERIE + 0.4, y + 2.6, GALERIE - 2.6, y + 2.6)
    c.anneau(c.pierre, GALERIE, y + 15.2, GALERIE, y + 17.2)
    c.anneau(c.claire, GALERIE + 0.9, y + 17.2, GALERIE + 0.9, y + 18.4)
    c.anneau(c.claire, GALERIE + 0.9, y + 18.4, SALLE, y + 18.4)
    pas = tau / n
    for k in range(n + 1):
        t = -tau / 2 + k * pas
        d = 0.75 / GALERIE
        p, q = ((GALERIE * math.cos(x), GALERIE * math.sin(x)) for x in (t - d, t + d))
        m = c.face(*p, *q)
        if m.nx * c.dir(math.cos(t), math.sin(t))[0] + m.nz * c.dir(math.cos(t), math.sin(t))[2] < 0:
            m = c.face(*q, *p)
        m.pan(c.claire, [(0, y + 2.6, 0), (m.lg, y + 2.6, 0), (m.lg, y + 15.2, 0), (0, y + 15.2, 0)], (0, 0, 1))
        if k == n:
            continue
        # Écoinçons : le haut du mur, percé d'un arc
        p, q = ((GALERIE * math.cos(x), GALERIE * math.sin(x)) for x in (t + d, t + pas - d))
        m = c.face(*p, *q)
        if m.nx * c.dir(math.cos(t), math.sin(t))[0] + m.nz * c.dir(math.cos(t), math.sin(t))[2] < 0:
            m = c.face(*q, *p)
        g, r = m.lg / 2, m.lg / 2
        for s in (-1, 1):
            arc = [(g + s * r * math.cos(math.pi * i / 6), y + 13.4 + r * 0.95 * math.sin(math.pi * i / 6)) for i in range(4)]
            m.pan(c.pierre, [(u, h, 0) for u, h in [(g + s * r, y + 15.25), *arc[:2]]], (0, 0, 1))
            m.pan(c.pierre, [(u, h, 0) for u, h in [(g + s * r, y + 15.25), arc[1], arc[2]]], (0, 0, 1))
            m.pan(c.pierre, [(u, h, 0) for u, h in [(g + s * r, y + 15.25), arc[2], arc[3], (g, y + 15.25)]], (0, 0, 1))
        c.statue(*[(GALERIE + 0.3) * w for w in (math.cos(t + pas / 2), math.sin(t + pas / 2))], y + 18.4, 2.6, math.cos(t), math.sin(t), cotes=3) if k % 2 else None
    # Mur de la salle : neuf grandes baies entre dix contreforts à clochetons
    brique = c.a.rgb(BRIQUE)
    c.anneau(brique, SALLE, y + 18.4, SALLE, y + 31.4, n=18)
    c.anneau(c.claire, SALLE + 0.9, y + 31.4, SALLE + 0.9, y + 32.8, n=18)
    c.anneau(c.claire, SALLE + 0.9, y + 32.8, SALLE - 1, y + 32.8, n=18)
    for k in range(10):
        t = -tau / 2 + tau * k / 9
        u, v = math.cos(t), math.sin(t)
        x, z = c.xz((SALLE + 0.8) * u, (SALLE + 0.8) * v)
        angle = math.atan2(c.dir(u, v)[2], c.dir(u, v)[0])
        f.boite(c.a, 'couleurs', c.pierre, x, z, 2.6, 2.6, y + 18.4, y + 35.6, angle)
        f.boite(c.a, 'couleurs', c.claire, x, z, 3.3, 3.3, y + 35.6, y + 36.5, angle)
        f.cone(c.a, 'couleurs', c.claire, f.rectangle(x, z, 2.4, 2.4, angle), y + 36.5, (x, y + 38.6, z))
        if k < 9:
            t += tau / 18
            baie(c, SALLE * math.cos(tau / 36) * math.cos(t), SALLE * math.cos(tau / 36) * math.sin(t), t, 3.1, y + 20.6, y + 26.0)
    # Toit conique à arêtes, lanterne vitrée, Renommée ailée
    toit, zinc = c.a.rgb(TOIT), c.a.rgb(ZINC)
    c.anneau(toit, SALLE, y + 32.6, LANTERNE, y + 46.5, -tau, tau, 36)
    for k in range(12):
        t = 2 * tau * k / 12
        f.poutre(c.a, 'couleurs', zinc, c.pt((SALLE - 0.4) * math.cos(t), (SALLE - 0.4) * math.sin(t), y + 32.9), c.pt(LANTERNE * math.cos(t), LANTERNE * math.sin(t), y + 46.7), 0.6)
    c.anneau(c.verre, LANTERNE - 0.6, y + 46.4, LANTERNE - 0.6, y + 49.6, -tau, tau, 18)
    for k in range(18):
        t = 2 * tau * k / 18
        repere.perche(c, c.claire, c.pt((LANTERNE - 0.4) * math.cos(t), (LANTERNE - 0.4) * math.sin(t), y + 46.4), c.pt((LANTERNE - 0.4) * math.cos(t), (LANTERNE - 0.4) * math.sin(t), y + 49.7), 0.3)
    c.anneau(c.claire, LANTERNE + 0.9, y + 49.5, LANTERNE + 0.9, y + 50.3, -tau, tau, 18)
    c.anneau(toit, LANTERNE + 0.9, y + 50.3, 1.0, y + 55.0, -tau, tau, 18)
    x, z = c.xz(0, 0)
    dore = c.a.rgb(OR)
    o.revolution(c.a, 'couleurs', c.claire, x, z, [(1.2, y + 54.8), (0.8, y + 56.4)], 6)
    c.statue(0, 0, y + 56.4, 4.6, 1, 0, dore, cotes=6)
    for s in (-1, 1):
        c.pan(dore, [(0, s * 0.3, y + 59.4), (0, s * 3.0, y + 61.8), (0, s * 1.9, y + 59.0)], (1, 0, 0))
        c.pan(dore, [(0, s * 0.3, y + 59.4), (0, s * 3.0, y + 61.8), (0, s * 1.9, y + 59.0)], (-1, 0, 0))
    # Corps de derrière, vers la place du Trocadéro
    c.corps(brique, -40, 0, -TOURS + 4, TOURS - 4, y, y + 32.0, toit)


def baie(c, u, v, t, demi, y0, y1):
    """Grande baie cintrée à cadre clair, dans la direction t."""
    pu, pv = -math.sin(t), math.cos(t)
    for r, e, couleur in ((demi + 0.7, 0.15, c.claire), (demi, 0.35, c.verre)):
        cu, cv = u + math.cos(t) * e, v + math.sin(t) * e
        pts = [(-r, y0), (r, y0)] + [(r * math.cos(math.pi * k / 6), y1 + r * math.sin(math.pi * k / 6)) for k in range(7)]
        c.pan(couleur, [(cu + pu * w, cv + pv * w, h) for w, h in pts], (math.cos(t), math.sin(t), 0))
    cu, cv = u + math.cos(t) * 0.55, v + math.sin(t) * 0.55
    for w0, w1, h0, h1 in ((-demi / 3 - 0.15, -demi / 3 + 0.15, y0, y1 + demi * 0.9), (demi / 3 - 0.15, demi / 3 + 0.15, y0, y1 + demi * 0.9), (-demi, demi, y1 - 0.25, y1 + 0.1)):
        c.pan(c.claire, [(cu + pu * w0, cv + pv * w0, h0), (cu + pu * w1, cv + pv * w1, h0), (cu + pu * w1, cv + pv * w1, h1), (cu + pu * w0, cv + pv * w0, h1)], (math.cos(t), math.sin(t), 0))


def tour(c, s):
    """Tour carrée : socle, long fût rayé de bandes verticales, balcon, belvédère à arcades, coupole dorée, à 82,50 m."""
    y, v, h = SOL, s * TOURS, COTE / 2
    x, z = c.xz(0, v)
    angle = math.atan2(c.uz, c.ux)
    brique, dore = c.a.rgb(BRIQUE), c.a.rgb(OR)

    def carre(cote, y0, y1, couleur, dessus=False):
        f.prisme(c.a, 'couleurs', couleur, f.rectangle(x, z, cote, cote, angle), y0, y1, dessus)
    carre(COTE + 4.4, y, y + 30.8, c.pierre)
    carre(COTE + 5.6, y + 30.8, y + 32.4, c.claire, True)
    carre(COTE, y + 32.0, y + 59.0, brique)
    murs = [c.face(h, v + h, h, v - h), c.face(-h, v - h, -h, v + h), c.face(h, v - h, -h, v - h), c.face(-h, v + h, h, v + h)]
    for m in murs:
        if (m.nx, m.nz) != (0, 0) and (m.xz(m.lg / 2, 1)[0] - x) * m.nx + (m.xz(m.lg / 2, 1)[1] - z) * m.nz < 0:
            m.nx, m.nz = -m.nx, -m.nz
        for u in (0.0, m.lg - 1.5):        # chaînes d'angle
            m.pan(c.pierre, [(u, y + 32.4, 0.15), (u + 1.5, y + 32.4, 0.15), (u + 1.5, y + 58, 0.15), (u, y + 58, 0.15)], (0, 0, 1))
        for k in range(3):
            u = m.lg * (0.3 + 0.2 * k)
            m.pan(c.ombre, [(u - 0.45, y + 36, 0.15), (u + 0.45, y + 36, 0.15), (u + 0.45, y + 49, 0.15), (u, y + 49.8, 0.15), (u - 0.45, y + 49, 0.15)], (0, 0, 1))
            m.pan(c.verre, [(u - 0.6, y + 52.5, 0.15), (u + 0.6, y + 52.5, 0.15), (u + 0.6, y + 55, 0.15), (u, y + 55.8, 0.15), (u - 0.6, y + 55, 0.15)], (0, 0, 1))
    b = f.rectangle(x, z, COTE, COTE, angle)
    go.tronc(c.a, 'couleurs', c.pierre, f.orienter(b), y + 58.0, f.decaler(f.orienter(b), 1.5), y + 60.6)
    carre(COTE + 3.0, y + 60.6, y + 62.2, c.claire, True)
    # Belvédère : quatre piles d'angle, linteau, un arc ouvert sur chaque face (on voit le ciel au travers)
    for du in (-1, 1):
        for dv in (-1, 1):
            c.boite(du * 2.9 - 1.0, du * 2.9 + 1.0, v + dv * 2.9 - 1.0, v + dv * 2.9 + 1.0, y + 62.2, y + 70.4, 'couleurs', c.pierre, False)
            f.cone(c.a, 'couleurs', c.claire, f.rectangle(*c.xz(du * 5.6, v + dv * 5.6), 1.3, 1.3, angle), y + 62.2, (c.xz(du * 5.6, v + dv * 5.6)[0], y + 66.0, c.xz(du * 5.6, v + dv * 5.6)[1]))
    carre(7.8, y + 70.4, y + 73.2, c.pierre)
    carre(9.0, y + 73.2, y + 74.2, c.claire, True)
    o.revolution(c.a, 'couleurs', c.a.rgb(TOIT), x, z, [(3.9, y + 74.2), (3.7, y + 76.2), (2.9, y + 78.0), (1.5, y + 79.4), (0.7, y + 79.9)], 8)
    for k in range(4):                     # arêtes dorées
        t = angle + math.pi / 4 + math.pi / 2 * k
        pts = [(x + r * math.cos(t), y + q, z + r * math.sin(t)) for r, q in ((4.0, 74.2), (3.0, 78.1), (0.7, 80.0))]
        for p, q in zip(pts, pts[1:]):
            f.poutre(c.a, 'couleurs', dore, p, q, 0.45)
    o.revolution(c.a, 'couleurs', dore, x, z, [(0.7, y + 79.9), (0.9, y + 80.7), (0.25, y + 81.3), (0.0, y + 82.5)], 6)


def pavillon(c, s):
    """Pavillon entre la salle et l'aile : trois portes, trois baies cintrées, dôme bas de zinc."""
    y = SOL
    u0, u1, v0, v1 = -12.0, 13.0, 37.5, 62.0
    vs = sorted((s * v0, s * v1))
    c.corps(c.pierre, u0, u1, *vs, y - 2, y + 18.6)
    c.corps(c.claire, u0 - 0.7, u1 + 0.7, vs[0] - 0.7, vs[1] + 0.7, y + 18.6, y + 20.2)
    c.corps(c.claire, u0 - 0.3, u1 + 0.3, vs[0] - 0.3, vs[1] + 0.3, y + 8.4, y + 9.2)
    for k in range(3):
        v = s * (v0 + 6.4 + 5.8 * k)
        for a0, a1, w in ((0.6, 6.4, 1.5),):
            c.pan(c.ombre, [(u1 + 0.1, v - w, y + a0), (u1 + 0.1, v + w, y + a0), (u1 + 0.1, v + w, y + a1), (u1 + 0.1, v - w, y + a1)], (1, 0, 0))
        baie(c, u1, v, 0.0, 1.5, y + 10.4, y + 14.0)
    bas = c.poly([(u0 + 1, vs[0] + 1), (u1 - 1, vs[0] + 1), (u1 - 1, vs[1] - 1), (u0 + 1, vs[1] - 1)])
    zinc, rangs = c.a.rgb(ZINC), ((0, 20.2), (-2.4, 23.4), (-5.4, 25.8), (-8.4, 26.8))
    for (d0, h0), (d1, h1) in zip(rangs, rangs[1:]):
        go.tronc(c.a, 'couleurs', zinc, f.decaler(bas, d0), y + h0, f.decaler(bas, d1), y + h1)
    f.prisme(c.a, 'couleurs', c.claire, f.decaler(bas, -8.4), y + 26.4, y + 27.8)


def colonnade(c, s):
    """Aile courbe : portique devant un mur rouge pompéien, attique, toit bas ; un petit pavillon au milieu, un pavillon de tête au bout."""
    y, n = SOL, 26
    rouge, zinc = c.a.rgb('#a5604a'), c.a.rgb(ZINC)

    def pt(t, e):
        """Point de l'aile à l'écart e, vers la Seine."""
        u, v, du, dv = aile(t)
        return u + dv * e, s * (v - du * e)
    for k in range(n):
        t0, t1 = k / n, (k + 1) / n
        tm = (t0 + t1) / 2
        dehors = tuple(q - p for p, q in zip(pt(tm, 0), pt(tm, 1)))

        def bande(couleur, e0, h0, e1, h1, haut=0.0, sens=1):
            c.pan(couleur, [(*pt(t0, e0), y + h0), (*pt(t1, e0), y + h0), (*pt(t1, e1), y + h1), (*pt(t0, e1), y + h1)], (sens * dehors[0], sens * dehors[1], haut))
        bande(c.pierre, 7.4, -9.0, 7.4, 1.2)
        bande(c.claire, 7.4, 1.2, 3.6, 1.2, 9)
        bande(rouge, 3.6, 1.2, 3.6, 7.4)
        bande(c.claire, 7.2, 7.0, 7.2, 8.4)
        bande(c.pierre, 7.0, 8.4, 7.0, 10.6)
        bande(c.claire, 7.6, 10.6, 7.6, 11.3)
        bande(zinc, 7.6, 11.3, 0.0, 14.0, 4)
        bande(zinc, 0.0, 14.0, -7.0, 11.3, 4, -1)
        bande(c.pierre, -7.0, -1.0, -7.0, 11.3, 0, -1)
        for i in range(3):                 # colonnes
            p = pt(t0 + (t1 - t0) * i / 3, 6.9)
            x, z = c.xz(*p)
            o.revolution(c.a, 'couleurs', c.claire, x, z, [(0.42, y + 1.2), (0.36, y + 7.2)], 4)
    for t, l, haut, dome in ((0.5, 5.2, 12.6, 4.0), (1.0, 11.5, 16.0, 8.0)):
        u, v, du, dv = aile(t)
        x, z = c.xz(*pt(t, 1.5))
        du_, _, dz_ = c.dir(du, s * dv)
        angle = math.atan2(dz_, du_)
        rect = f.orienter(f.rectangle(x, z, l * 2, 19.0 if t < 1 else 23.0, angle))
        f.prisme(c.a, 'couleurs', c.pierre, rect, y - 9, y + haut)
        f.prisme(c.a, 'couleurs', c.claire, f.decaler(rect, 0.6), y + haut, y + haut + 1.1)
        go.tronc(c.a, 'couleurs', zinc, f.decaler(rect, -0.8), y + haut + 1.1, f.decaler(rect, -l * 0.42), y + haut + 1.1 + dome * 0.7)
        f.cone(c.a, 'couleurs', zinc, f.decaler(rect, -l * 0.42), y + haut + 1.1 + dome * 0.7, (x, y + haut + 1.1 + dome * 1.25, z))
        for p, q in zip(rect, rect[1:] + rect[:1]):
            m = o.Face(c.a, p, q)
            for k in range(1 if t < 1 or m.lg < 12 else 3):
                w = m.lg / 2 + (k - (0 if t < 1 or m.lg < 12 else 1)) * 6.4
                r = 2.2 if t < 1 else 1.9
                m.baie(c.claire, w, r + 0.5, y + 1.6, y + haut - 5.2, 0.1)
                m.baie(c.ombre, w, r, y + 1.6, y + haut - 5.2, 0.25)


def cascade(c):
    """Grotte sous la galerie, nappes d'eau en gradins, grand bassin et ses quatre animaux dorés."""
    eau, ecume = c.a.rgb(EAU), c.a.rgb(ECUME)
    c.corps(c.pierre, 36.0, 47.0, -11.0, 11.0, 19.0, SOL + 2.4, c.claire)
    c.corps(c.claire, 46.0, 47.6, -12.0, 12.0, SOL + 2.4, SOL + 3.6)
    baie(c, 47.0, 0.0, 0.0, 3.0, 25.4, 27.4)
    for s in (-1, 1):
        baie(c, 47.0, s * 8.0, 0.0, 1.2, 26.0, 29.0)
        c.statue(46.6, s * 11.0, SOL + 3.6, 3.4, 1, 0)
    n, u0, u1, y0, y1 = 8, 47.0, 84.0, 25.6, 20.6
    for k in range(n):
        ua, ub = (u0 + (u1 - u0) * i / n for i in (k, k + 1))
        ya, yb = (y0 + (y1 - y0) * i / n for i in (k, k + 1))
        demi = 7.0 + 3.0 * k / n
        c.pan(eau, [(ua, -demi, ya), (ub, -demi, ya), (ub, demi, ya), (ua, demi, ya)], (0, 0, 1))
        c.pan(ecume, [(ub, -demi, ya), (ub, demi, ya), (ub, demi, yb), (ub, -demi, yb)], (1, 0, 0))
        for s in (-1, 1):                  # limons de pierre et vasques
            c.corps(c.claire, ua, ub, *sorted((s * demi, s * (demi + 3.4))), yb - 3.0, ya + 0.9)
    # Grande nappe et bassin ovale
    y = 18.2
    c.corps(c.claire, 83.6, 85.6, -26.0, 26.0, 12.0, 20.9)
    c.pan(ecume, [(85.8, -13.0, y), (85.8, 13.0, y), (85.8, 13.0, 20.7), (85.8, -13.0, 20.7)], (1, 0, 0))
    ovale = [(100.0 + 15.0 * math.cos(2 * math.pi * k / 28), 41.0 * math.sin(2 * math.pi * k / 28)) for k in range(28)]
    f.prisme(c.a, 'couleurs', c.claire, c.poly([(100 + (u - 100) * 1.1, v * 1.04) for u, v in ovale]), 10.0, y + 0.5)
    f.dessus(c.a, 'couleurs', eau, c.poly(ovale), y + 0.65)
    x, z = c.xz(103.0, 0.0)
    o.revolution(c.a, 'couleurs', ecume, x, z, [(1.1, y + 0.6), (0.5, y + 7.0), (0.75, y + 12.0), (0.1, y + 14.0)], 6)
    for s in (-1, 1):
        for k, u in enumerate((88.0, 110.0)):
            animal(c, u, s * (22.0 if k == 0 else 33.0), y + 3.6, s, 2 * k + (s > 0))


def animal(c, u, v, y, s, sorte):
    """Taureau, cheval, éléphant ou rhinocéros doré, en quelques volumes : on le devine à sa silhouette, de l'autre rive."""
    c.corps(c.claire, u - 3.2, u + 3.2, v - 2.2, v + 2.2, y - 5.0, y)
    dore, (corps, haut, tete) = c.a.rgb(OR), ((2.3, 2.6, 0.9), (1.9, 3.0, 2.0), (2.5, 3.6, 1.3), (2.6, 2.6, 0.5))[sorte]
    for du in (-1, 1):
        for dv in (-1, 1):
            c.corps(dore, u + du * corps * 0.75 - 0.3, u + du * corps * 0.75 + 0.3, v + dv * 0.65 - 0.3, v + dv * 0.65 + 0.3, y, y + haut * 0.5)
    c.corps(dore, u - corps, u + corps, v - 1.05, v + 1.05, y + haut * 0.45, y + haut)
    c.corps(dore, u + corps * 0.9, u + corps * 0.9 + 1.5, v - 0.6, v + 0.6, y + haut * 0.7, y + haut * 0.9 + tete)
    if sorte == 2:                         # trompe
        f.poutre(c.a, 'couleurs', dore, c.pt(u + corps + 1.2, v, y + haut), c.pt(u + corps + 2.4, v, y + haut + 2.0), 0.5)
    elif sorte in (0, 3):                  # cornes
        f.poutre(c.a, 'couleurs', dore, c.pt(u + corps + 1.2, v, y + haut), c.pt(u + corps + 2.0, v, y + haut + 1.4), 0.35)


def arbre(c, u, v, haut, k):
    """Boule de feuillage à six pans : 24 triangles, il y en a plus de deux cents."""
    x, z = c.xz(u, v)
    y = colline(u, v)
    teinte = go.ombrer(c.a.rgb(VERTS[k % 3]), 0.86 + 0.2 * f._bruit(k, 7, 759))
    o.revolution(c.a, 'couleurs', teinte, x, z, [(0.7, y), (haut * 0.42, y + haut * 0.42), (haut * 0.3, y + haut * 0.8), (0.02, y + haut)], 6, 1.0, k * 0.7)


def jardin(c):
    herbe, fleurs = c.a.rgb(HERBE), c.a.rgb(FLEURS)

    def tapis(couleur, coins, ecart):
        """Posé sur la pente, coupé tous les 8 m le long de l'axe."""
        (u0, u1), (v0, v1) = coins
        n = max(1, math.ceil((u1 - u0) / 8))
        for k in range(n):
            a0, a1 = (u0 + (u1 - u0) * i / n for i in (k, k + 1))
            c.pan(couleur, [(p, q, colline(p, q) + ecart) for p, q in ((a0, v0), (a1, v0), (a1, v1), (a0, v1))], (0, 0, 1))
    for s in (-1, 1):
        for (u0, u1), (v0, v1) in (((52, 82), (15, 42)), ((165, 262), (24, 52))):    # gazons du haut, longs parterres du bas
            tapis(fleurs, ((u0, u1), sorted((s * v0, s * v1))), 0.35)
            tapis(herbe, ((u0 + 2.5, u1 - 2.5), sorted((s * (v0 + 2.5), s * (v1 - 2.5)))), 0.6)
    k = 0
    for i in range(24):                    # allée double de chaque côté, puis massifs jusqu'aux bords (plan de 1880)
        for s in (-1, 1):
            u = 52.0 + 11.0 * i
            arbre(c, u, s * (76.0 + 1.5 * f._bruit(i, s + 1, 760)), 9.5 + 2.5 * f._bruit(i, s + 3, 761), k)
            k += 1
    for i in range(18):
        for j in range(12):
            for s in (-1, 1):
                u, v = 60.0 + 14.0 * i + 9 * f._bruit(i, j + 20 * s, 762), 90.0 + 13.5 * j + 9 * f._bruit(j, i + 20 * s, 763)
                k += 1
                # Clairières rondes, et rien contre les ailes
                if f._bruit(i // 3, j // 3 + 9 * s, 764) < 0.22 or f._bruit(i, j + 30 * s, 765) < 0.18 or u > 312:
                    continue
                if min(math.hypot(u - aile(t / 8)[0], v - aile(t / 8)[1]) for t in range(9)) < 26:
                    continue
                arbre(c, u, s * v, 8.0 + 5.0 * f._bruit(i, j, 766), k)


def maisons(c):
    """Immeubles de la crête, derrière le palais et sur ses côtés : sans détail, comme l'horizon."""
    for i in range(13):
        for j, u in enumerate((-78.0, -118.0)):
            v = -318.0 + 53.0 * i + 14 * j
            if abs(v) < 60 and j == 0:     # la place du Trocadéro
                continue
            demi, haut = 19 + 5 * f._bruit(i, j, 767), 13 + 6 * f._bruit(i, j, 768)
            y = colline(u, v)
            c.boite(u - 13, u + 13, v - demi, v + demi, y - 3, y + haut, 'couleurs', go.ombrer(c.a.rgb(FACADES[(i + j) % 3]), 0.82), False)
            rect = c.poly([(u - 13, v - demi), (u + 13, v - demi), (u + 13, v + demi), (u - 13, v + demi)])
            go.tronc(c.a, 'couleurs', c.a.rgb(TOIT), rect, y + haut, f.decaler(rect, -3.0), y + haut + 3.2)
            f.dessus(c.a, 'couleurs', c.a.rgb(ZINC), f.decaler(rect, -3.0), y + haut + 3.2)
            for h in (3.5, 7.0, 10.5):     # rangs de fenêtres, d'un trait
                c.pan(go.ombrer(c.verre, 1.1), [(u + 13.1, v - demi + 1, y + h), (u + 13.1, v + demi - 1, y + h), (u + 13.1, v + demi - 1, y + h + 1.5), (u + 13.1, v - demi + 1, y + h + 1.5)], (1, 0, 0))
