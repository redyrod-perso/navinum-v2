"""
Tour de la Chaîne de La Rochelle vers 1880 (#720), en face de la tour Saint-Nicolas : on tendait le soir une chaîne de l'une à l'autre.

Grosse tour ronde du XIVe siècle, 21 m de haut et presque 17 m de large. L'explosion de 1651 a emporté sa voûte et son toit.

ÉTAT DE 1880 : ni toit, ni créneaux, ni corbeaux (refaits depuis) ; un haut de mur arasé, ouvert sur le ciel, et un grand mât vers l'ouest
(photographies 34FI 3513 et 34FI 3514, « état actuel » de Juste Lisch). À l'est, un ouvrage bas à embrasures, au bord du quai (plan de 1873).

Emprise : IGN ; ouvrage : photographie aérienne. Dessin plausible : nombre exact des baies, dedans de la tour, hauteurs de l'ouvrage.
"""
import math

import formes as f
import pierre_usee as pu

TEXTURES = {'calcaire': pu.dessin_calcaire}

BOIS, FER = '#6b5642', '#4a4641'
CENTRE, RAYON = (-39.0, 257.25), 8.35
CORDON, HAUT = 11.7, 21.0       # m au-dessus du quai
MAT = (-45.0, 257.0, 11.5)      # x, z, longueur
# (degrés : 0 à l'est, 90 au sud, 270 au nord ; appui, largeur, hauteur) ; meurtrières de 16 cm
BAIES = [(-100, 13.7, 0.5, 0.9), (-62, 14.2, 0.5, 1.0), (-80, 7.4, 0.8, 1.6), (-92, 4.4, 0.2, 1.5), (-55, 3.0, 0.2, 1.3), (-120, 7.8, 0.6, 0.5), (-140, 17.0, 0.45, 0.6),
         (-40, 16.8, 0.16, 1.2), (-20, 13.4, 0.45, 0.9), (5, 14.0, 0.16, 1.2), (30, 13.8, 0.8, 1.5), (55, 17.0, 0.45, 0.6), (75, 13.5, 0.16, 1.2),
         (110, 14.0, 0.5, 1.3), (150, 13.4, 1.1, 1.1), (178, 13.4, 1.1, 1.1), (200, 8.0, 0.55, 1.1), (128, 17.2, 0.45, 0.6), (95, 4.5, 0.16, 1.3), (215, 14.2, 0.16, 1.2)]
EMBRASURE, PORTE_HAUTE, PORTE = (122, 7.6, 1.5, 1.7), (172, 7.4, 1.0, 2.0), (-38, 0.05, 1.1, 2.2)
OUVRAGE = [(-31.4, 253.4), (-26.2, 254.5), (-18.7, 256.6), (-23.5, 263.3), (-31.6, 261.0)]
TERRASSE, PARAPET = 5.4, 7.0


def au_pourtour(degres):
    t = math.radians(degres)
    return CENTRE[0] + RAYON * math.cos(t), CENTRE[1] + RAYON * math.sin(t)


def construire(a):
    quai = a.sol(*CENTRE)
    patine = pu.Patine(a, *pu.TEINTES, quai, (quai + CORDON, quai + HAUT), 91)
    plan = f.cercle(*CENTRE, RAYON, 44 if a.detail else 16)
    rangs = [-1.5, 0.3, 1.5, 3, 4.6, 6.2, 8, 9.8, CORDON, CORDON + 1.4, 14.8, 16.5, 18, 19.4, HAUT] if a.detail else [-1.5, 1.5, 6, CORDON - 1.2, CORDON, CORDON + 1.4, HAUT - 1.5, HAUT]
    tour = pu.Murs(a, plan, [(quai - 1.5, 0.5), (quai + 2.5, 0.28), (quai + 9, 0.08), (quai + CORDON, 0.0)], [quai + y for y in rangs], patine)
    if a.detail:
        for degres, y, large, haut in BAIES:
            tour.baie(*au_pourtour(degres), quai + y, large, haut)
        for (degres, y, large, haut), fond in ((EMBRASURE, None), (PORTE_HAUTE, BOIS), (PORTE, BOIS)):
            tour.baie(*au_pourtour(degres), quai + y, large, haut, 0.5, fond, cintre=True)
    tour.dessiner()
    pu.cordon(tour, quai + CORDON, 0.14)
    pu.couronne(tour, quai + HAUT, 2.4, 4.5)
    x, z, long = MAT
    f.poutre(a, 'couleurs', a.rgb('#cfc8b8'), (x, quai + HAUT - 0.2, z), (x, quai + HAUT + long, z), 0.2)
    if a.detail:                        # pied du mât et deux haubans
        f.boite(a, 'couleurs', a.rgb(BOIS), x, z, 0.5, 0.5, quai + HAUT, quai + HAUT + 1.1)
        for degres in (205, 155):
            px, pz = au_pourtour(degres)
            f.poutre(a, 'couleurs', a.rgb(FER), (x, quai + HAUT + long * 0.75, z), (px + 0.4, quai + HAUT, pz), 0.04)
    ouvrage(a, quai, patine)


def ouvrage(a, quai, patine):
    """Batterie basse entre la tour et le chenal : terrasse, parapet vers l'eau, six embrasures, une porte vers le quai."""
    plan = f.orienter(OUVRAGE)
    fines = []
    for p, q in zip(plan, plan[1:] + plan[:1]):
        n = max(1, round(math.dist(p, q) / 1.3)) if a.detail else 1
        fines += [(p[0] + (q[0] - p[0]) * k / n, p[1] + (q[1] - p[1]) * k / n) for k in range(n)]
    rangs = [-1.5, 0.3, 1.6, 3.2, 4.4, PARAPET] if a.detail else [-1.5, 1.5, PARAPET]
    murs = pu.Murs(a, fines, [(quai - 1.5, 0.35), (quai + 1.5, 0.12), (quai + 4, 0.0)], [quai + y for y in rangs], patine,
                   cache=lambda x, z: math.dist((x, z), CENTRE) < RAYON - 0.3)
    if a.detail:
        (x0, z0), (x1, z1) = OUVRAGE[2], OUVRAGE[3]
        for k in range(6):
            t = (k + 0.5) / 6
            murs.baie(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t, quai + 3.7, 0.55, 0.9, 0.45)
        murs.baie(-24.5, 255.0, quai + 0.05, 1.05, 2.1, 0.4, BOIS)
        for x in (-20.4, -22.2):
            murs.baie(x, 256.0, quai + 3.6, 0.3, 0.7)
    murs.dessiner()
    pu.couronne(murs, quai + PARAPET, 0.7, PARAPET - TERRASSE, 0.85)
