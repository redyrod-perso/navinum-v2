"""
Pierre claire des monuments de « Lyon, décembre 1880 » (#861) : le repère et la pierre de repere.py, avec des joints plus discrets et des moulures à peine
plus claires que les murs.

En fin de matinée de décembre, les façades tournées vers l'ouest sont à l'ombre : avec la pierre des monuments de Paris, leurs murs devenaient bruns sous des
moulures blanches. Une seule texture pour tous les monuments de la ville : une matière de plus en tout, pas une par monument.
"""
import repere as re

CLARTE = 0.5                                        # part de l'ombre du motif gardée


def dessin(x, y):
    return tuple(255 - (255 - v) * CLARTE for v in re.dessin_pierre_claire(x, y))


TEXTURES = {'pierre-claire': dessin}


def plan(a, pierre, moulure):
    c = re.Plan(a, pierre=pierre)
    c.claire = a.rgb(moulure)
    return c
