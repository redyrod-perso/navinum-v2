"""
Porte Cailhau (#553), 1493-1496, 35 m avec ses toitures : porte de ville entre gothique et Renaissance, montrée restaurée
(décision Q-H3 de #549 ; la restauration de Charles Durand commence en 1880). Deux corps arrondis côté fleuve, passage en arc
brisé, mâchicoulis tréflés, fenêtres à meneaux sous accolade, niches (Charles VIII au milieu, saint Jean-Baptiste et le
cardinal d'Épinay), combles d'ardoise : deux cônes, une flèche à campanile de bois, lucarnes de pierre ; côté ville, tourelle
d'escalier, relief aux armes de France et arrachement de l'ancien rempart.

Emprise : IGN. Proportions relevées sur la lithographie du XIXe siècle (source `cailhau-litho`) et sur des photographies de
l'état actuel, à l'échelle des 35 m. On passe sous la porte : `pieces` de 1880.json laisse le passage libre.
"""
import math

import formes as f
import ordonnance as o

TEXTURES = {'taille': o.dessin_taille, 'ardoise': o.dessin_ardoise}

PIERRE = '#e2cfa6'
CLAIRE = '#e8d8b2'
SCULPTURE = '#d2bf98'
OMBRE = '#3f3c38'
VITRE = '#46505a'
BOIS = '#6f5b44'
ARDOISE = '#83878d'
PLOMB = '#9aa0a5'

DEMI, FOND, AVANT = 6.9, 3.2, 3.2       # m : demi-largeur, profondeur côté ville et côté fleuve
RAYON = 3.2                             # m : tours arrondies côté fleuve
PASSAGE, NAISSANCE, CLE = 1.75, 3.0, 5.0  # m : demi-largeur du passage, naissance et clé de son arc brisé
CORDON, MACHICOULIS, EGOUT = 8.4, 17.0, 20.2


def construire(a):
    repere = a.monument['repere']
    cx, cz = repere['centre']
    tx, tz = repere['axe']          # le long de la façade, du nord au sud
    lg = math.hypot(tx, tz)
    tx, tz = tx / lg, tz / lg
    nx, nz = tz, -tx                # vers le fleuve

    def monde(u, v):
        return cx + tx * u + nx * v, cz + tz * u + nz * v
    pierre, claire, ardoise = a.rgb(PIERRE), a.rgb(CLAIRE), a.rgb(ARDOISE)
    g = max(a.sol(*monde(u, v)) for u in (-DEMI, 0, DEMI) for v in (-FOND, AVANT))
    bas = min(a.sol(*monde(u, v)) for u in (-DEMI, 0, DEMI) for v in (-FOND, AVANT)) - 0.6
    pas = 6 if a.detail else 2
    arrondi = [(DEMI - RAYON + RAYON * math.cos(t), AVANT - RAYON + RAYON * math.sin(t))
               for t in (math.pi / 2 * k / pas for k in range(pas + 1))]
    contour = [(-DEMI, -FOND), (DEMI, -FOND)] + arrondi + [(-u, v) for u, v in arrondi[::-1]]
    plan = f.orienter([monde(u, v) for u, v in contour])
    grossi = f.decaler(plan, 0.6)
    sommet = g + 35.0

    def rect(u0, u1, v0, v1):
        return f.orienter([monde(u, v) for u, v in ((u0, v0), (u1, v0), (u1, v1), (u0, v1))])

    def cones(cotes, matiere):
        for u in (-4.0, 4.0):
            x, z = monde(u, 0.1)
            f.cone(a, matiere, ardoise, f.cercle(x, z, 2.75, cotes), g + EGOUT + 0.5, (x, g + 29.4, z))
        x, z = monde(-DEMI + 0.4, -FOND + 0.2)
        f.cylindre(a, 'taille', pierre, x, z, 1.55, g + CORDON, g + 22.2, cotes, False)
        f.cone(a, matiere, ardoise, f.cercle(x, z, 1.85, cotes), g + 22.2, (x, g + 27.6, z))
        a.ajouter('couleurs', a.rgb(OMBRE), [(cx_, g + 22.2, cz_) for cx_, cz_ in f.cercle(x, z, 1.85, cotes)[::-1]], [tuple(range(cotes))], None)

    def fleche(matiere):
        """Comble du milieu : pyramide tronquée, campanile, flèche."""
        base, tete = rect(-2.9, 2.9, -2.5, 2.5), rect(-1.15, 1.15, -1.15, 1.15)
        tronc(a, matiere, ardoise, base, g + EGOUT, tete, g + 28.4)
        x, z = monde(0, 0)
        f.cone(a, matiere, ardoise, rect(-1.42, 1.42, -1.42, 1.42), g + 30.9, (x, sommet, z))
        return tete, x, z

    # Murs : deux moitiés de part et d'autre du passage, un seul mur au-dessus
    ville = o.Face(a, monde(-DEMI, -FOND), monde(DEMI, -FOND))
    if ville.nx * nx + ville.nz * nz > 0:
        ville = o.Face(a, monde(DEMI, -FOND), monde(-DEMI, -FOND))
    plat = DEMI - RAYON
    fleuve = o.Face(a, monde(plat, AVANT), monde(-plat, AVANT))
    if fleuve.nx * nx + fleuve.nz * nz < 0:
        fleuve = o.Face(a, monde(-plat, AVANT), monde(plat, AVANT))
    if not a.detail:
        for s in (-1, 1):
            f.prisme(a, 'couleurs', pierre, f.orienter([monde(s * u, v) for u, v in
                     [(PASSAGE, -FOND), (DEMI, -FOND)] + arrondi + [(PASSAGE, AVANT)]]), bas, g + CLE)
        f.prisme(a, 'couleurs', pierre, plan, g + CLE, g + MACHICOULIS)
        f.prisme(a, 'couleurs', claire, grossi, g + MACHICOULIS, g + EGOUT)
        cones(6, 'couleurs')
        fleche('couleurs')
        f.cylindre(a, 'couleurs', a.rgb(BOIS), *monde(0, 0), 0.8, g + 28.4, g + 30.9, 4)
        return
    n = len(plan)
    u = 0.0
    for i in range(n):
        p, q = plan[i], plan[(i + 1) % n]
        face = o.Face(a, p, q)
        if face.lg > 5:  # façade ville ou plat côté fleuve : percé par le passage
            mur_perce(face, pierre, bas, g + CORDON, g, u)
        else:
            f.paroi(a, 'taille', pierre, p, q, bas, g + CORDON, u)
        f.paroi(a, 'taille', pierre, p, q, g + CORDON, g + MACHICOULIS + 0.6, u)
        u += face.lg
    # Passage : piédroits et voûte en arc brisé, clé dans l'ombre
    demi_arc = o.arc_brise(PASSAGE, CLE - NAISSANCE)
    profil = [(PASSAGE, bas - g)] + [(x, NAISSANCE + y) for x, y in demi_arc]
    for s in (-1, 1):
        for (u0, y0), (u1, y1) in zip(profil, profil[1:]):
            (xa, za), (xb, zb) = monde(s * u0, -FOND), monde(s * u0, AVANT)
            (xc, zc), (xd, zd) = monde(s * u1, AVANT), monde(s * u1, -FOND)
            quad = [(xa, g + y0, za), (xb, g + y0, zb), (xc, g + y1, zc), (xd, g + y1, zd)]
            uv = [(0, y0 / 2), (3.2, y0 / 2), (3.2, y1 / 2), (0, y1 / 2)]
            ordre = (0, 1, 2, 3) if tourne(quad, monde(0, 0), g + 2.0) else (3, 2, 1, 0)
            a.ajouter('taille', tuple(c * 0.8 for c in pierre[:3]) + (1.0,), quad, [ordre], [[uv[k] for k in ordre]])
    voussures(fleuve, claire, pierre, g)
    voussures(ville, claire, pierre, g, 1)
    for y, h, e in ((CORDON, 0.28, 0.16), (EGOUT - 0.12, 0.2, 0.75)):
        f.prisme(a, 'couleurs', claire, f.decaler(plan, e), g + y, g + y + h)
    machicoulis(a, plan, grossi, g, claire, pierre)
    # Toits : égout bas sur tout le contour, puis cônes et flèche
    tronc(a, 'ardoise', ardoise, f.decaler(plan, 0.8), g + EGOUT, f.decaler(plan, -1.5), g + EGOUT + 1.5)
    f.dessus(a, 'couleurs', ardoise, f.decaler(plan, -1.5), g + EGOUT + 1.5)
    cones(14, 'ardoise')
    tete, x, z = fleche('ardoise')
    campanile(a, tete, rect(-1.42, 1.42, -1.42, 1.42), g)
    f.poutre(a, 'couleurs', a.rgb(OMBRE), (x, sommet - 0.2, z), (x, sommet + 1.9, z), 0.08)
    f.poutre(a, 'couleurs', a.rgb(OMBRE), (x - 0.5, sommet + 1.5, z), (x + 0.5, sommet + 1.5, z), 0.08)
    x, z = monde(DEMI - 0.8, -0.4)
    f.boite(a, 'taille', pierre, x, z, 1.1, 0.8, g + EGOUT, g + 26.6, math.atan2(tz, tx))  # souche de cheminée
    f.boite(a, 'couleurs', claire, x, z, 1.35, 1.05, g + 26.6, g + 26.9, math.atan2(tz, tx))
    for face in (fleuve, ville):
        lucarne_de_pierre(face, g, claire)
    for s in (-1, 1):
        lucarne_de_bois(a, fleuve, fleuve.lg / 2 + s * 4.0, g)
    facade_fleuve(fleuve, g, claire)
    tours(a, monde, g, claire, nx, nz)
    facade_ville(a, ville, g, claire, pierre)
    # Tourelle d'escalier (nord) et arrachement du rempart (sud), côté ville
    x, z = monde(-DEMI + 0.4, -FOND + 0.2)
    o.revolution(a, 'taille', pierre, x, z, [(1.5, bas), (1.5, g + 6.5), (1.55, g + CORDON)], 14)
    for y in (11.5, 15.5, 19.5):
        f.cylindre(a, 'couleurs', claire, x, z, 1.68, g + y, g + y + 0.2, 14)
    f.prisme(a, 'taille', pierre, rect(DEMI - 2.6, DEMI - 0.6, -FOND - 2.0, -FOND + 0.1), bas, g + 7.4)
    f.prisme(a, 'taille', pierre, rect(DEMI - 2.6, DEMI - 1.4, -FOND - 1.3, -FOND + 0.1), g + 7.4, g + 9.2)


def tourne(quad, vers, y):
    """Vrai si la face quad regarde le point (vers, y)."""
    a, b, d = quad[0], quad[1], quad[3]
    i, j = [b[k] - a[k] for k in range(3)], [d[k] - a[k] for k in range(3)]
    # normale d'une face (v0, v1, v2, v3) : (v3 − v0) × (v1 − v0) dans le repère du jeu (x, y, z vers le sud)
    m = (j[1] * i[2] - j[2] * i[1], j[2] * i[0] - j[0] * i[2], j[0] * i[1] - j[1] * i[0])
    c = [sum(p[k] for p in quad) / 4 for k in range(3)]
    return m[0] * (vers[0] - c[0]) + m[1] * (y - c[1]) + m[2] * (vers[1] - c[2]) < 0


def tronc(a, matiere, couleur, bas, y0, haut, y1):
    """Pans entre deux polygones orientés de même nombre de sommets."""
    u = 0.0
    n = len(bas)
    for i in range(n):
        j = (i + 1) % n
        lg = math.hypot(bas[j][0] - bas[i][0], bas[j][1] - bas[i][1])
        s = [(bas[i][0], y0, bas[i][1]), (bas[j][0], y0, bas[j][1]), (haut[j][0], y1, haut[j][1]), (haut[i][0], y1, haut[i][1])]
        h = math.dist(s[0], s[3])
        a.ajouter(matiere, couleur, s, [(0, 1, 2, 3)], [[(u, 0), (u + lg / 2, 0), (u + lg / 2, h / 2), (u, h / 2)]])
        u += lg / 2


def mur_perce(face, pierre, bas, haut, g, u0):
    """Mur de `bas` à `haut` avec le passage en arc brisé au milieu."""
    m = face.lg / 2
    a = face.a
    f.paroi(a, 'taille', pierre, face.xz(0), face.xz(m - PASSAGE), bas, haut, u0)
    f.paroi(a, 'taille', pierre, face.xz(m + PASSAGE), face.xz(face.lg), bas, haut, u0 + m + PASSAGE)
    arc = [(x, g + NAISSANCE + y) for x, y in o.arc_brise(PASSAGE, CLE - NAISSANCE)]
    for (x0, y0), (x1, y1) in zip(arc, arc[1:]):
        f.paroi(a, 'taille', pierre, face.xz(m - x0), face.xz(m - x1), (y0, y1), haut, u0 + m - x0)
        f.paroi(a, 'taille', pierre, face.xz(m + x1), face.xz(m + x0), (y1, y0), haut, u0 + m + x1)


def voussures(face, claire, pierre, g, rangs=3):
    """Archivolte de l'arc brisé : rouleaux de plus en plus larges."""
    m = face.lg / 2
    for r in range(rangs):
        d0, d1 = PASSAGE + 0.42 * r, PASSAGE + 0.42 * (r + 1)
        e = 0.06 + 0.07 * r
        arcs = [[(x, g + NAISSANCE - 0.15 * r + y) for x, y in o.arc_brise(d, (CLE - NAISSANCE) * d / PASSAGE)] for d in (d0, d1)]
        couleur = claire if r % 2 == 0 else tuple(c * 0.85 for c in pierre[:3]) + (1.0,)
        for s in (-1, 1):
            for (xa, ya), (xb, yb), (xc, yc), (xd, yd) in zip(arcs[0], arcs[1], arcs[1][1:], arcs[0][1:]):
                pts = [(m + s * xa, ya), (m + s * xb, yb), (m + s * xc, yc), (m + s * xd, yd)]
                face.poly(couleur, pts if s > 0 else pts[::-1], e)


def machicoulis(a, plan, grossi, g, claire, pierre):
    """Corbeaux, arcatures dans l'ombre et parapet en saillie à volets de bois."""
    n = len(plan)
    f.prisme(a, 'taille', pierre, grossi, g + MACHICOULIS + 1.0, g + EGOUT, couvrir=False)
    s = [(x, g + MACHICOULIS + 1.0, z) for x, z in grossi]
    a.ajouter('couleurs', a.rgb(OMBRE), s, [tuple(range(n))[::-1]], None)
    f.prisme(a, 'couleurs', claire, f.decaler(plan, 0.7), g + MACHICOULIS + 1.6, g + MACHICOULIS + 1.8)
    reste = 0.4
    for i in range(n):
        face = o.Face(a, plan[i], plan[(i + 1) % n])
        u = reste
        while u < face.lg:
            face.bloc(claire, u - 0.17, u + 0.17, g + MACHICOULIS + 0.35, g + MACHICOULIS + 1.0, 0.62, dessous=True, dessus=False)
            face.bloc(claire, u - 0.15, u + 0.15, g + MACHICOULIS - 0.25, g + MACHICOULIS + 0.35, 0.34, dessous=True)
            u += 0.92
        reste = u - face.lg
        if face.lg > 1.3 or i % 2 == 0:
            for v in ([face.lg * t for t in (0.15, 0.4, 0.62, 0.86)] if face.lg > 5 else [face.lg / 2]):
                face.plaque(a.rgb(BOIS), v - 0.32, v + 0.32, g + EGOUT - 1.35, g + EGOUT - 0.35, 0.68)


def croisee(face, u, y0, y1, claire, demi=0.75, accolade=True):
    """Fenêtre à meneaux, encadrement mouluré, accolade et pinacles."""
    a = face.a
    face.plaque(claire, u - demi - 0.32, u + demi + 0.32, y0 - 0.2, y1 + 0.3, 0.1)
    face.plaque(a.rgb(VITRE), u - demi, u + demi, y0, y1, 0.13)
    face.plaque(claire, u - 0.08, u + 0.08, y0, y1, 0.17)
    ym = y0 + (y1 - y0) * 0.58
    face.plaque(claire, u - demi, u + demi, ym - 0.08, ym + 0.08, 0.17)
    face.bloc(claire, u - demi - 0.45, u + demi + 0.45, y0 - 0.35, y0 - 0.15, 0.28)
    if accolade:
        face.poly(claire, [(u - demi - 0.3, y1 + 0.3), (u + demi + 0.3, y1 + 0.3), (u + 0.22, y1 + 0.75), (u, y1 + 1.35), (u - 0.22, y1 + 0.75)], 0.16)
        for s in (-1, 1):
            v = u + s * (demi + 0.42)
            face.bloc(claire, v - 0.1, v + 0.1, y0 - 0.2, y1 + 0.8, 0.24, dessus=False)
            face.poly(claire, [(v - 0.16, y1 + 0.8), (v + 0.16, y1 + 0.8), (v, y1 + 1.5)], 0.24)


def niche(a, face, u, y, haut, claire):
    """Statue sous un dais flamboyant, sur un culot."""
    d = haut * 0.28
    face.plaque(a.rgb('#8d7f64'), u - d, u + d, y, y + haut * 1.15, 0.06)
    face.bloc(claire, u - d * 1.1, u + d * 1.1, y - 0.3, y, 0.62, dessous=True)
    x, z = face.xz(u, 0.32)
    o.statue(a, a.rgb(SCULPTURE), x, z, y, haut, math.atan2(face.nx, face.nz), 'plie')
    face.bloc(claire, u - d * 1.1, u + d * 1.1, y + haut * 1.15, y + haut * 1.35, 0.6, dessous=True)
    face.poly(claire, [(u - d, y + haut * 1.35), (u + d, y + haut * 1.35), (u, y + haut * 2.3)], 0.3)


def facade_fleuve(face, g, claire):
    m = face.lg / 2
    for s in (-1, 1):
        croisee(face, m + s * 2.6, g + 12.8, g + 15.2, claire)
        face.plaque(claire, m + s * 2.3 - 0.42, m + s * 2.3 + 0.42, g + 9.0, g + 10.4, 0.05)
        face.plaque(face.a.rgb(OMBRE), m + s * 2.3 - 0.28, m + s * 2.3 + 0.28, g + 9.1, g + 10.2, 0.08)
    niche(face.a, face, m, g + 8.75, 2.1, claire)


def tours(a, monde, g, claire, nx, nz):
    """Les deux statues des tours arrondies, à 40° de l'axe."""
    for s in (-1, 1):
        t = math.radians(52)
        u, v = s * (DEMI - RAYON + RAYON * math.cos(t)), AVANT - RAYON + RAYON * math.sin(t)
        x, z = monde(u, v)
        xc, zc = monde(s * (DEMI - RAYON), AVANT - RAYON)
        dx, dz = (x - xc) / RAYON, (z - zc) / RAYON
        # mur fictif p → q tangent à la tour, tourné vers (dx, dz)
        face = o.Face(a, (x - dz, z + dx), (x + dz, z - dx))
        niche(a, face, 1.0, g + 11.2, 1.5, claire)


def facade_ville(a, face, g, claire, pierre):
    """Grande fenêtre, relief aux armes de France entre deux jours, archères."""
    m = face.lg / 2
    croisee(face, m, g + 12.6, g + 15.3, claire, 0.85)
    face.plaque(claire, m - 1.25, m + 1.25, g + 8.9, g + 10.9, 0.12)
    face.poly(claire, [(m - 1.25, g + 10.9), (m + 1.25, g + 10.9), (m, g + 12.2)], 0.12)
    ecu = [(m - 0.4, g + 9.5), (m, g + 9.1), (m + 0.4, g + 9.5), (m + 0.4, g + 10.3), (m - 0.4, g + 10.3)]
    face.poly(a.rgb(SCULPTURE), [(m - 1.0, g + 9.05), (m + 1.0, g + 9.05), (m + 0.9, g + 10.5), (m, g + 11.3), (m - 0.9, g + 10.5)], 0.2)
    face.poly(claire, ecu, 0.27)
    for s in (-1, 1):
        face.plaque(claire, m + s * 2.3 - 0.42, m + s * 2.3 + 0.42, g + 9.0, g + 10.6, 0.05)
        face.plaque(a.rgb(OMBRE), m + s * 2.3 - 0.28, m + s * 2.3 + 0.28, g + 9.1, g + 10.4, 0.08)
    for u, y in ((m - 3.4, 6.2), (m - 3.6, 3.0)):
        face.plaque(a.rgb(OMBRE), u - 0.1, u + 0.1, g + y, g + y + 1.3, 0.05)


def lucarne_de_pierre(face, g, claire):
    """Grande lucarne à croisée et gâble flamboyant, à l'aplomb du mur."""
    m, y = face.lg / 2, g + EGOUT
    face.bloc(claire, m - 1.35, m + 1.35, y, y + 3.4, 0.15, 'taille', depuis=-2.4)
    face.plaque(face.a.rgb(VITRE), m - 0.78, m + 0.78, y + 0.9, y + 2.8, 0.18)
    face.plaque(claire, m - 0.08, m + 0.08, y + 0.9, y + 2.8, 0.21)
    face.plaque(claire, m - 0.78, m + 0.78, y + 1.95, y + 2.08, 0.21)
    face.poly(claire, [(m - 1.45, y + 3.4), (m + 1.45, y + 3.4), (m, y + 6.3)], 0.2)
    a = face.a
    for s in (-1, 1):  # couverture du gâble
        pts = [face.pt(m + s * 1.45, y + 3.4, 0.2), face.pt(m, y + 6.3, 0.2), face.pt(m, y + 6.3, -2.6), face.pt(m + s * 1.45, y + 3.4, -2.6)]
        a.ajouter('couleurs', a.rgb(ARDOISE), pts, [(0, 1, 2, 3), (3, 2, 1, 0)], None)
        f.poutre(a, 'couleurs', claire, face.pt(m + s * 1.4, y + 2.4, 0.2), face.pt(m + s * 1.4, y + 4.9, 0.2), 0.26)
    f.poutre(a, 'couleurs', claire, face.pt(m, y + 6.0, 0.15), face.pt(m, y + 7.1, 0.15), 0.24)
    f.poutre(a, 'couleurs', claire, face.pt(m - 0.35, y + 6.7, 0.15), face.pt(m + 0.35, y + 6.7, 0.15), 0.2)


def lucarne_de_bois(a, face, u, g):
    y, bois = g + EGOUT + 1.1, a.rgb(BOIS)
    face.bloc(bois, u - 0.75, u + 0.75, y, y + 2.0, -0.55, depuis=-2.8)
    face.plaque(a.rgb(VITRE), u - 0.55, u + 0.55, y + 0.3, y + 1.8, -0.5)
    face.plaque(bois, u - 0.05, u + 0.05, y + 0.3, y + 1.8, -0.47)
    face.poly(bois, [(u - 0.95, y + 2.0), (u + 0.95, y + 2.0), (u, y + 3.3)], -0.5)
    for s in (-1, 1):
        pts = [face.pt(u + s * 0.95, y + 2.0, -0.4), face.pt(u, y + 3.3, -0.4), face.pt(u, y + 3.3, -2.8), face.pt(u + s * 0.95, y + 2.0, -2.8)]
        a.ajouter('couleurs', a.rgb(ARDOISE), pts, [(0, 1, 2, 3), (3, 2, 1, 0)], None)


def campanile(a, tete, debord, g):
    """Campanile de bois : quatre poteaux, garde-corps en croix de Saint-André, dessous du toit."""
    bois = a.rgb(PLOMB)
    f.dessus(a, 'couleurs', bois, tete, g + 28.4)
    a.ajouter('couleurs', a.rgb(OMBRE), [(x, g + 30.9, z) for x, z in debord[::-1]], [(0, 1, 2, 3)], None)
    for i in range(4):
        (xa, za), (xb, zb) = tete[i], tete[(i + 1) % 4]
        f.poutre(a, 'couleurs', bois, (xa, g + 28.4, za), (xa, g + 30.9, za), 0.24)
        f.poutre(a, 'couleurs', bois, (xa, g + 29.35, za), (xb, g + 29.35, zb), 0.13)
        f.poutre(a, 'couleurs', bois, (xa, g + 30.7, za), (xb, g + 30.7, zb), 0.2)
        f.poutre(a, 'couleurs', bois, (xa, g + 28.5, za), (xb, g + 29.3, zb), 0.1)
        f.poutre(a, 'couleurs', bois, (xa, g + 29.3, za), (xb, g + 28.5, zb), 0.1)
