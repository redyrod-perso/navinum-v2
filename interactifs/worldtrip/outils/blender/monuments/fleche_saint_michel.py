"""
Flèche Saint-Michel (#554) : clocher bâti de 1472 à 1492, 15 m en avant de l'église ; flèche emportée en 1768, refaite par
Paul Abadie de 1860 à 1869 : 114,6 m, presque neuve en 1880. Tour à six pans et six contreforts ; au sol, six grandes arches ;
trois étages ; à 46 m, tambour à huit pans et huit gâbles, puis flèche ajourée à crochets. Six prélats au premier ressaut.

Emprise : IGN (cœur, arches et contreforts). Hauteurs relevées sur la lithographie de Mercereau (tour sans flèche) et sur des
photographies de l'état actuel, à l'échelle des 114,6 m. Fond des arches (murées et porte au nord) : dessin plausible.
"""
import math

import formes as f
import gothique as go
import ordonnance as o

TEXTURES = {'taille': o.dessin_taille, 'ajours': go.dessin_ajours, 'quadrilobes': go.dessin_quadrilobes, 'abat-sons': go.dessin_abat_sons}

PIERRE = '#d3c29c'
CLAIRE = '#e0d1ae'
FLECHE = '#e2d5b6'      # pierre d'Abadie, onze ans d'âge
STATUE = '#c9b993'
OMBRE = '#4a4640'
BOIS = '#6a563f'
FER = '#4b4b4a'

COTES = 6
MUR, ARCHE, FOND = 7.5, 1.85, 5.4       # m : apothème du mur du bas, demi-largeur et fond des arches
CORPS, COL = 6.5, 6.1                   # m : apothèmes des étages au-dessus
GALERIE, ETAGE, PLATEFORME = 19.6, 33.0, 46.0
TAMBOUR, NAISSANCE, POINTE, HAUT = 4.55, 55.5, 109.5, 114.6


def construire(a):
    cx, cz = a.monument['repere']['centre']
    ax, az = a.monument['repere']['axe']    # direction d'un des six contreforts
    tour = math.atan2(az, ax)
    pierre, claire, blanche = a.rgb(PIERRE), a.rgb(CLAIRE), a.rgb(FLECHE)
    emprise = [p for x in a.monument['pieces'] for p in x['emprise']]
    sols = [a.sol(x, z) for x, z in emprise]
    g, bas = max(sols), min(sols) - 0.6

    def hexagone(apotheme):
        return go.anneau(cx, cz, apotheme / math.cos(math.pi / COTES), COTES, tour)
    rayons = [(math.cos(tour + 2 * math.pi * k / COTES), math.sin(tour + 2 * math.pi * k / COTES)) for k in range(COTES)]
    huit = tour + math.pi / 8
    r8 = TAMBOUR / math.cos(math.pi / 8)

    if not a.detail:
        f.prisme(a, 'couleurs', pierre, hexagone(MUR), bas, g + GALERIE)
        f.prisme(a, 'couleurs', pierre, hexagone(CORPS), g + GALERIE, g + PLATEFORME)
        for dx, dz in rayons:
            go.contrefort(a, pierre, cx, cz, dx, dz, 2.0, [(bas, g + GALERIE, 11.0), (g + GALERIE + 1.5, g + PLATEFORME - 4, 9.2)], 'couleurs', 5)
            go.pinacle(a, claire, cx + dx * 7.9, cz + dz * 7.9, g + PLATEFORME - 2, 1.7, 9, 22, math.atan2(dz, dx))
        f.prisme(a, 'couleurs', claire, go.anneau(cx, cz, r8, 8, huit), g + PLATEFORME, g + NAISSANCE)
        go.fleche(a, blanche, cx, cz, r8 * 0.97, g + NAISSANCE, g + HAUT - 1.5, 8, huit)
        return

    # Bas : six arches profondes entre les contreforts
    for face in faces(a, hexagone(MUR)):
        m = face.lg / 2
        go.mur_perce(face, 'taille', pierre, bas, g + GALERIE, m, ARCHE, g + 11.4, 3.6)
        go.berceau(face, 'taille', go.ombrer(pierre, 0.72), m, ARCHE, bas, g + 11.4, 3.6, 0.0, FOND - MUR)
        face.poly(a.rgb(OMBRE), go.contour_brise(m, ARCHE, bas, g + 11.4, 3.6), FOND - MUR + 0.02)
        go.archivolte(face, claire, m, ARCHE, g + 0.2, g + 11.4, 3.6, 2, 0.32, 0.03, 0.08)
        fond = o.Face(a, face.xz(0, FOND - MUR), face.xz(face.lg, FOND - MUR))
        fond.plaque(go.ombrer(pierre, 0.6), m - ARCHE, m + ARCHE, bas, g + 7.5, 0.1, 'taille')
        go.baie(fond, claire, m, 0.8, g, g + 2.0, matiere=None, unie=BOIS, e=0.14, cadre=0.3)
    f.dessus(a, 'couleurs', claire, hexagone(MUR), g + GALERIE)
    f.prisme(a, 'couleurs', claire, hexagone(MUR + 0.3), g + GALERIE - 0.5, g + GALERIE)
    go.galerie(a, claire, hexagone(MUR + 0.25), g + GALERIE, 1.3)
    # Étages : cordons, petite fenêtre, abat-sons, grande baie
    for apotheme, y0, y1 in ((CORPS, GALERIE, ETAGE), (COL, ETAGE, PLATEFORME)):
        f.prisme(a, 'taille', pierre, hexagone(apotheme), g + y0, g + y1)
        f.prisme(a, 'couleurs', claire, hexagone(apotheme + 0.25), g + y1 - 0.4, g + y1)
    for face in faces(a, hexagone(CORPS)):
        m = face.lg / 2
        go.baie(face, claire, m, 0.5, g + 21.6, g + 24.4, matiere=None, unie=OMBRE, e=0.05)
        go.archivolte(face, claire, m, 0.8, g + 23.4, g + 24.4, 1.4, 1, 0.3, 0.08)
    for face in faces(a, hexagone(COL)):
        m = face.lg / 2
        go.baie(face, claire, m, 1.15, g + 33.6, g + 36.6, 1.6, 'abat-sons')
        face.bloc(claire, m - 2.3, m + 2.3, g + 38.6, g + 38.9, 0.25, dessous=True)
        go.baie(face, claire, m, 1.15, g + 39.3, g + 42.4, 1.9, 'abat-sons')
        go.gable(face, claire, m, 1.6, g + 42.6, 3.0, 0.22, 0.25, plein=False)
    go.galerie(a, claire, hexagone(COL + 0.3), g + PLATEFORME, 1.2)
    # Contreforts : trois ressauts, pinacles plaqués, prélats sous dais au premier
    for k, (dx, dz) in enumerate(rayons):
        angle = math.atan2(dz, dx)
        go.contrefort(a, pierre, cx, cz, dx, dz, 2.1, [(bas, g + 1.4, 11.15), (g + 1.7, g + 12.5, 10.85), (g + 13.2, g + GALERIE, 10.4),
                                                       (g + GALERIE, g + ETAGE - 2, 9.0), (g + ETAGE - 0.6, g + PLATEFORME - 1, 8.4)], depuis=4.6)
        for y, r, large, fut, haut in ((GALERIE + 4.2, 9.5, 1.2, 2.4, 9.5), (ETAGE - 0.5, 8.7, 1.0, 2.6, 9.0)):
            go.pinacle(a, claire, cx + dx * r, cz + dz * r, g + y, large, fut, haut, angle)
        x, z = cx + dx * 9.75, cz + dz * 9.75
        f.boite(a, 'couleurs', claire, x, z, 1.3, 1.6, g + GALERIE, g + GALERIE + 0.5, angle)
        o.statue(a, a.rgb(STATUE), x + dx * 0.05, z + dz * 0.05, g + GALERIE + 0.5, 2.9, math.atan2(dx, dz), 'plie')
        f.boite(a, 'couleurs', claire, x - dx * 0.2, z - dz * 0.2, 1.5, 1.5, g + GALERIE + 3.7, g + GALERIE + 4.2, angle)
        # Grand pinacle au-dessus de la plateforme, lié au tambour par un petit arc
        px, pz = cx + dx * 7.6, cz + dz * 7.6
        go.pinacle(a, claire, px, pz, g + PLATEFORME - 1, 1.9, 9.5, 21.5, angle, 6)
        for sens in (-1, 1):
            go.pinacle(a, claire, px - dz * sens * 1.15 + dx * 0.2, pz + dx * sens * 1.15 + dz * 0.2, g + PLATEFORME - 1.5, 0.6, 5, 10.5, angle, 2)
        go.arc_boutant(a, claire, (cx + dx * 4.4, cz + dz * 4.4), g + 54.2, (px - dx * 0.8, pz - dz * 0.8), g + 52.4, 0.5, 0.6)
    # Tambour octogonal, ses huit baies et ses huit gâbles
    huitpans = go.anneau(cx, cz, r8, 8, huit)
    f.prisme(a, 'taille', claire, huitpans, g + PLATEFORME, g + NAISSANCE)
    for face in faces(a, huitpans):
        m = face.lg / 2
        go.baie(face, claire, m, 0.95, g + PLATEFORME + 1.6, g + PLATEFORME + 5.6, 1.7, 'abat-sons', cadre=0.22)
        go.gable(face, claire, m, m * 0.98, g + NAISSANCE - 1.6, 6.4, 0.35, 0.32, -0.5)
    for x, z in huitpans:
        dx, dz = (x - cx) / r8, (z - cz) / r8
        go.pinacle(a, claire, x, z, g + NAISSANCE - 3.0, 0.7, 4.0, 10.0, math.atan2(dz, dx), 3)
    go.fleche(a, blanche, cx, cz, r8 * 0.96, g + NAISSANCE, g + POINTE, 8, huit, 17, 30, 0.42)
    for y, r in ((POINTE - 6.5, 0.95), (POINTE - 0.4, 0.62), (POINTE + 0.9, 0.42)):    # bouquets du sommet
        o.revolution(a, 'couleurs', claire, cx, cz, [(r * 0.55, g + y - 0.35), (r, g + y), (r * 0.55, g + y + 0.4)], 8)
    o.revolution(a, 'couleurs', claire, cx, cz, [(0.26, g + POINTE - 0.1), (0.2, g + POINTE + 1.6), (0.0, g + POINTE + 2.0)], 8)
    go.croix(a, a.rgb(FER), cx, cz, g + POINTE + 1.6, g + HAUT, 0.95, ax, az)


def faces(a, poly):
    return [o.Face(a, p, q) for p, q in zip(poly, poly[1:] + poly[:1])]
