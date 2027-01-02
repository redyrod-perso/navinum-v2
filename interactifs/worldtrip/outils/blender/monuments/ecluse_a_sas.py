"""
Écluse à sas (#887) : ce qui manque aux murs, à l'eau et aux portes d'amont déjà posés par les données de la ville (`rives`, `iles`, `chutes`) : têtes
arrondies des deux murs, portes d'aval ouvertes contre eux, passerelles de service, barres d'appui et bornes d'amarrage.

Le sas et sa place sont sur les plans de 1880 et 1881 ; les têtes de pierre et les charpentes au-dessus des portes, sur une photographie de 1899. Dessin plausible.
`repere` : `amont` et `aval`, chacun [bord d'un mur, bord de l'autre], et `largeurs` des deux murs à l'aval (m).
"""
import math

import charpente as c
import formes as f

TEXTURES = {}
PIERRE, CLAIR, BOIS, FER, PORTE = '#b8a891', '#cdbfa8', '#8d7558', '#4a4a46', '#5b4a37'


def passerelle(a, p, q, y, large=1.0):
    """Planches et garde-corps au-dessus d'une porte."""
    lg, angle = math.dist(p, q), math.atan2(q[1] - p[1], q[0] - p[0])
    x, z = (p[0] + q[0]) / 2, (p[1] + q[1]) / 2
    f.boite(a, 'couleurs', a.rgb(BOIS), x, z, lg + 1.2, large, y, y + 0.16, angle)
    if not a.detail:
        return
    for s in (-1, 1):
        ex, ez = -math.sin(angle) * s * large / 2, math.cos(angle) * s * large / 2
        bouts = [(r[0] + ex, r[1] + ez) for r in (p, q)]
        for h in (0.6, 1.05):
            f.poutre(a, 'couleurs', a.rgb(BOIS), (bouts[0][0], y + h, bouts[0][1]), (bouts[1][0], y + h, bouts[1][1]), 0.09)
        for k in range(4):
            u, v = (bouts[0][i] + (bouts[1][i] - bouts[0][i]) * k / 3 for i in (0, 1))
            f.poutre(a, 'couleurs', a.rgb(BOIS), (u, y, v), (u, y + 1.1, v), 0.1)


def construire(a):
    r = a.monument['repere']
    (a0, a1), (b0, b1), y = r['amont'], r['aval'], r['dessus']
    lg = math.dist(a0, b0)
    ux, uz = (b0[0] - a0[0]) / lg, (b0[1] - a0[1]) / lg                 # vers l'aval
    vx, vz = b1[0] - b0[0], b1[1] - b0[1]
    sas = math.hypot(vx, vz)
    vx, vz = vx / sas, vz / sas                                        # d'un mur à l'autre
    for (x, z), s, large in ((b0, -1, r['largeurs'][0]), (b1, 1, r['largeurs'][1])):
        rayon = large / 2 + 0.35
        cx, cz = x + s * vx * large / 2, z + s * vz * large / 2
        f.cylindre(a, 'pierre', a.rgb(PIERRE), cx, cz, rayon, -2, y, 12 if a.detail else 8)
        if a.detail:
            f.cylindre(a, 'couleurs', a.rgb(CLAIR), cx, cz, rayon + 0.12, y - 0.3, y + 0.05, 12)
            f.cylindre(a, 'couleurs', a.rgb(FER), cx, cz, 0.16, y, y + 0.6, 6)
        # Porte d'aval ouverte, rangée contre le mur, et sa barre d'appui au-dessus
        px, pz = x - ux * 4.4 - s * vx * 0.2, z - uz * 4.4 - s * vz * 0.2
        angle = math.atan2(uz, ux)
        demi = sas * 0.56 / 2
        f.boite(a, 'couleurs', a.rgb(PORTE), px, pz, demi * 2, 0.24, -0.8, y - 0.2, angle)
        if a.detail:
            for h in (0.4, 1.4, 2.4):
                f.boite(a, 'couleurs', a.rgb(FER), px, pz, demi * 2 + 0.02, 0.3, h, h + 0.12, angle)
            f.poutre(a, 'couleurs', a.rgb(BOIS), (px - ux * demi, y + 0.75, pz - uz * demi), (px + ux * (demi + 1.8), y + 0.75, pz + uz * (demi + 1.8)), 0.28)
    passerelle(a, (a0[0] + ux, a0[1] + uz), (a1[0] + ux, a1[1] + uz), y + 0.1)
    passerelle(a, (b0[0] - ux * 1.2, b0[1] - uz * 1.2), (b1[0] - ux * 1.2, b1[1] - uz * 1.2), y + 0.1)
