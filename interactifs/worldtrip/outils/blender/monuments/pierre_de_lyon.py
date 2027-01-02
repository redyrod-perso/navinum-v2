"""
Pierre claire des monuments de « Lyon, décembre 1880 » (#861) : le repère et la pierre de repere.py, avec des joints plus discrets et des moulures à peine
plus claires que les murs.

En fin de matinée de décembre, les façades tournées vers l'ouest sont à l'ombre : avec la pierre des monuments de Paris, leurs murs devenaient bruns sous des
moulures blanches. Une seule texture pour tous les monuments de la ville : une matière de plus en tout, pas une par monument.
"""
import math

import repere as re

CLARTE = 0.5                                        # part de l'ombre du motif gardée


def dessin(x, y):
    return tuple(255 - (255 - v) * CLARTE for v in re.dessin_pierre_claire(x, y))


TEXTURES = {'pierre-claire': dessin}


def plan(a, pierre, moulure):
    c = re.Plan(a, pierre=pierre)
    c.claire = a.rgb(moulure)
    return c


def vitre(c, m, u, demi, y0, y1, cintre=False):
    """Vitre à 24 cm du mur, plus que `repere.vitre` : du milieu de la place, un téléphone mélangeait la vitre et la pierre (#863)."""
    haut = [(u + demi, y1), (u - demi, y1)] if not cintre else [(u + demi * math.cos(math.pi * k / 4), y1 + demi * math.sin(math.pi * k / 4)) for k in range(5)]
    m.pan(c.verre, [(x, y, 0.24) for x, y in [(u - demi, y0), (u + demi, y0)] + haut], (0, 0, 1))


def croisee(c, m, u, demi, y0, y1, cintre=False):
    """Fenêtre droite ou cintrée, cadre, vitre et croisillons (18 cm : plus fins, ils se coupent en pointillés) bien écartés ; allégée : la vitre seule."""
    vitre(c, m, u, demi, y0, y1, cintre)
    if not c.detail:
        return
    d, haut, y = demi + 0.22, y1 + (demi if cintre else 0) + 0.28, y0 + (y1 - y0) * 0.62
    for u0, u1, bas, t, e in ((u - d, u + d, y0 - 0.22, haut, 0.12), (u - 0.09, u + 0.09, y0, y1, 0.36), (u - demi, u + demi, y - 0.09, y + 0.09, 0.36)):
        m.pan(c.claire, [(u0, bas, e), (u1, bas, e), (u1, t, e), (u0, t, e)], (0, 0, 1))
