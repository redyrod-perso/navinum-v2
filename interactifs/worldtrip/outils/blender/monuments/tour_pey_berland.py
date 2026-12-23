"""
Tour Pey-Berland (#554) : clocher de la cathédrale, isolé, bâti de 1440 à 1500 pour l'archevêque Pey Berland. Tour carrée à
deux contreforts par angle ; terrasse, couronne octogonale à grands pinacles, flèche tronquée. Au sommet, Notre-Dame
d'Aquitaine, Vierge à l'Enfant dorée de 6 m posée en 1863 à 60 m du sol : 66 m en tout.

Emprise : IGN. Hauteurs relevées sur la lithographie de Mercereau (avant la statue) et sur une photographie de l'état actuel, à
l'échelle des 66 m. La Vierge regarde vers le Médoc, où naquit Pey Berland : au nord-ouest.
"""
import math

import formes as f
import gothique as go
import ordonnance as o

TEXTURES = {'taille': o.dessin_taille, 'ajours': go.dessin_ajours, 'quadrilobes': go.dessin_quadrilobes,
            'abat-sons': go.dessin_abat_sons, 'verriere': go.dessin_verriere}

PIERRE = '#dccca8'
CLAIRE = '#e7d9b8'
OMBRE = '#4a4640'
PORTE = '#7a3f36'
OR = '#e0b03a'

COEUR, ANGLE = 4.35, 3.4     # m : demi-côté, axe des contreforts
NIVEAUX = (13.7, 25.4, 34.0, 43.5)
TERRASSE, COURONNE, SOMMET, STATUE = 43.5, 52.0, 60.0, 6.0


def construire(a):
    cx, cz = a.monument['repere']['centre']
    ux, uz = a.monument['repere']['axe']
    lg = math.hypot(ux, uz)
    ux, uz = ux / lg, uz / lg
    angle = math.atan2(uz, ux)
    pierre, claire = a.rgb(PIERRE), a.rgb(CLAIRE)
    sols = [a.sol(cx + dx, cz + dz) for dx in (-5, 0, 5) for dz in (-5, 0, 5)]
    g, bas = max(sols), min(sols) - 0.6

    def carre(demi):
        return f.rectangle(cx, cz, 2 * demi, 2 * demi, angle)
    r8 = 3.45
    huit = angle + math.pi / 8
    coins = [(cx + (ux * i - uz * j) * (COEUR + 0.75), cz + (uz * i + ux * j) * (COEUR + 0.75), i, j) for i in (-1, 1) for j in (-1, 1)]
    if not a.detail:
        f.prisme(a, 'couleurs', pierre, carre(COEUR + 1.2), bas, g + NIVEAUX[1])
        f.prisme(a, 'couleurs', pierre, carre(COEUR + 0.7), g + NIVEAUX[1], g + TERRASSE)
        for x, z, _, _ in coins:
            go.pinacle(a, claire, x, z, g + TERRASSE - 4, 1.4, 9, 16.5, angle)
        f.prisme(a, 'couleurs', claire, go.anneau(cx, cz, r8, 8, huit), g + TERRASSE, g + COURONNE)
        go.fleche(a, claire, cx, cz, r8 * 0.8, g + COURONNE, g + SOMMET, 8, huit, fin=0.35)
        vierge(a, cx, cz, g + SOMMET, 6)
        return

    f.prisme(a, 'taille', pierre, carre(COEUR), bas, g + TERRASSE)
    poly = carre(COEUR)
    for n, (p, q) in enumerate(zip(poly, poly[1:] + poly[:1])):
        face = o.Face(a, p, q)
        m = face.lg / 2
        # Contreforts d'angle : deux par façade, cinq ressauts, pinacles plaqués
        for s in (-1, 1):
            x, z = face.xz(m + s * ANGLE)
            large = 2.0
            go.contrefort(a, pierre, x, z, face.nx, face.nz, large, [(bas, g + 1.6, 2.35), (g + 1.9, g + NIVEAUX[0], 2.15), (g + NIVEAUX[0] + 0.5, g + NIVEAUX[1], 1.75),
                                                                    (g + NIVEAUX[1] + 0.5, g + NIVEAUX[2], 1.35), (g + NIVEAUX[2] + 0.4, g + TERRASSE - 1.2, 0.95)])
            for y, e, haut in ((NIVEAUX[0] + 0.2, 1.95, 9.0), (NIVEAUX[1] - 1, 1.55, 8.5), (NIVEAUX[2] - 0.6, 1.15, 8.0)):
                x, z = face.xz(m + s * ANGLE, e)
                go.pinacle(a, claire, x, z, g + y, 0.72, haut * 0.42, haut, angle, 3)
        for y in NIVEAUX[:3]:
            face.bloc(claire, 0, face.lg, g + y - 0.15, g + y + 0.2, 0.25, dessous=True)
        # Bas presque aveugle : porte au milieu d'une seule face, archères
        if n == 0:
            go.baie(face, claire, m, 0.75, g, g + 1.9, matiere=None, unie=PORTE, cadre=0.35)
        for y in (6.0, 10.0):
            face.plaque(a.rgb(OMBRE), m - 0.09, m + 0.09, g + y, g + y + 1.5, 0.04)
        # Grande baie murée sous remplage, puis deux étages de baies jumelles
        go.baie(face, claire, m, 1.4, g + 14.6, g + 20.6, 2.4, 'verriere', unie='#b9ab8a')
        face.plaque(pierre, m - 1.35, m + 1.35, g + 14.6, g + 19.6, 0.12, 'taille')
        for v in (-0.62, 0.62):
            go.baie(face, claire, m + v, 0.5, g + 26.3, g + 30.6, 0.9, 'abat-sons', cadre=0.12)
            go.baie(face, claire, m + v, 0.5, g + 34.8, g + 39.0, 0.9, 'abat-sons', cadre=0.12)
        go.gable(face, claire, m, 1.45, g + 39.6, 3.0, 0.2, 0.22, plein=False)
    haut = carre(COEUR + 0.35)
    f.prisme(a, 'couleurs', claire, haut, g + TERRASSE - 0.4, g + TERRASSE)
    go.galerie(a, claire, haut, g + TERRASSE, 1.2)
    # Couronne : octogone à baies et gâbles, quatre grands pinacles d'angle liés par des arcs
    huitpans = go.anneau(cx, cz, r8, 8, huit)
    f.prisme(a, 'taille', claire, huitpans, g + TERRASSE, g + COURONNE)
    for p, q in zip(huitpans, huitpans[1:] + huitpans[:1]):
        face = o.Face(a, p, q)
        m = face.lg / 2
        go.baie(face, claire, m, 0.62, g + TERRASSE + 1.3, g + TERRASSE + 4.6, 1.1, 'abat-sons', cadre=0.15)
        go.gable(face, claire, m, m * 0.95, g + TERRASSE + 5.2, 2.6, 0.2, 0.2, plein=False)
    go.galerie(a, claire, go.anneau(cx, cz, r8 + 0.25, 8, huit), g + COURONNE, 0.9, 0.2)
    for x, z in huitpans:
        go.pinacle(a, claire, x, z, g + COURONNE - 2.5, 0.42, 2.6, 6.0, huit, 2)
    for x, z, i, j in coins:
        go.pinacle(a, claire, x, z, g + TERRASSE - 3, 1.35, 9.0, 16.5, angle, 6)
        d = math.hypot(x - cx, z - cz)
        dx, dz = (x - cx) / d, (z - cz) / d
        go.arc_boutant(a, claire, (cx + dx * (r8 - 0.2), cz + dz * (r8 - 0.2)), g + 49.2, (x - dx * 0.5, z - dz * 0.5), g + 47.4, 0.4, 0.5)
    go.fleche(a, claire, cx, cz, r8 * 0.8, g + COURONNE, g + SOMMET, 8, huit, 4, 7, 0.34, fin=0.35)
    f.cylindre(a, 'couleurs', claire, cx, cz, 1.0, g + SOMMET - 0.35, g + SOMMET, 8)
    vierge(a, cx, cz, g + SOMMET, 12)


def vierge(a, x, z, y, cotes):
    """Notre-Dame d'Aquitaine : la Vierge couronnée, l'Enfant sur le bras gauche."""
    dore = a.rgb(OR)
    cap = math.radians(225)     # nord-ouest : (sin, cos) = (−0,7 ; −0,7) en (x, z)
    if a.detail:
        o.statue(a, dore, x, z, y, STATUE - 0.35, cap, 'plie')
    else:
        o.revolution(a, 'couleurs', dore, x, z, [(0.85, y), (0.6, y + 3.4), (0.7, y + 4.5), (0.3, y + 5.2), (0.0, y + STATUE)], cotes)
        return
    sx, cz_ = math.sin(cap), math.cos(cap)
    ex, ez = x + cz_ * 0.62 + sx * 0.45, z - sx * 0.62 + cz_ * 0.45     # l'Enfant, à la gauche de la Vierge
    o.revolution(a, 'couleurs', dore, ex, ez, [(0.26, y + 3.5), (0.34, y + 4.0), (0.24, y + 4.5), (0.1, y + 4.62)], 7)
    o.revolution(a, 'couleurs', dore, ex, ez, [(0.1, y + 4.6), (0.22, y + 4.8), (0.0, y + 5.1)], 7)
    o.revolution(a, 'couleurs', dore, x, z, [(0.26, y + 5.5), (0.42, y + STATUE)], 8)    # couronne
