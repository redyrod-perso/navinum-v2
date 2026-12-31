"""
Le palais d'Orsay en ruine, juillet 1880 (#755) : Conseil d'État et Cour des comptes, brûlé le 23 mai 1871, rasé en 1898 pour la gare d'Orsay.

En face des Tuileries, sur l'autre rive : un décor, on n'y va pas. Façade sur le quai relevée sur la photographie d'Alphonse Liébert (mai 1871) :
corps principal de dix-neuf arcades en avant, deux ailes de quatre travées en retrait. Emprise : entre les rues de Poitiers et de Bellechasse, dont
l'IGN donne le tracé. Dessin plausible : hauteurs et profondeurs, façades sur les rues et la cour, murs du fond.

Repère : u vers l'est le long du quai, v vers le sud, 0 à la façade principale. Hors du relief : `sol` du repère est la hauteur de la rive.
"""
import brule
import formes as f
import notre_dame as nd
from brule import bandeau, mur, refend

TEXTURES = dict(nd.TEXTURES, **brule.repere.TEXTURES)
REZ, NOBLE, HAUT, BAS = 9.2, 18.0, 23.6, 20.6
ETAGES = ((0, REZ, 1.35, 1.2, 5.6, True), (REZ, NOBLE, 1.3, 10.2, 14.9, True), (NOBLE, HAUT, 0.72, 19.4, 21.4, False))
ETAGES_AILE = ((0, 7.4, 1.1, 1.0, 4.6, False), (7.4, 14.6, 1.05, 9.0, 12.6, False), (14.6, BAS, 0.9, 16.4, 18.4, False))
BAIES = (6.9, 13.0, 16.2, 21.4)
# Corps autour de la cour : u0, u1, v0, v1, principal, côtés à ciel ouvert (0 : ouest, 1 : sud, 2 : est, 3 : quai)
CORPS = ((-44.0, 44.0, 0.0, 17.0, True, (0, 1, 2, 3)), (-61.0, -44.0, 9.0, 66.0, False, (0, 1, 2, 3)), (44.0, 61.0, 9.0, 66.0, False, (0, 1, 2, 3)),
         (-44.0, 44.0, 52.0, 66.0, False, (1, 3)))


def construire(a):
    c = brule.Plan(a, BAIES)
    for i, (u0, u1, v0, v1, principal, cotes) in enumerate(CORPS):
        etages, sommet = (ETAGES, HAUT) if principal else (ETAGES_AILE, BAS)
        for k, m in enumerate(c.tour(u0, u1, v0, v1)):
            if k not in cotes:
                continue
            quai = k == 3 and i < 3
            t = mur(c, m, 4.6 if principal else 4.25, etages, lambda j, n: sommet if quai or f._bruit(j, k + 5 * i, 78) < 0.7 else sommet - 4.0 * f._bruit(j, i, 79))
            for (_, y, *_), e in zip(etages, (0.4, 0.55, 0.5)):
                bandeau(c, m, t, y - 0.6, y, e, 0.15)
            if quai and c.detail:
                ordre(c, m, t, etages)
        for j in range(1, 4):
            if principal:
                refend(c, c.face(u0 + (u1 - u0) * j / 4, v0 + 1, u0 + (u1 - u0) * j / 4, v1 - 1), NOBLE, 20 + j)
                c.boite(u0 + (u1 - u0) * j / 4 - 0.8, u0 + (u1 - u0) * j / 4 + 0.8, 5, 8, NOBLE - 3, HAUT + 2.4)
    f.dessus(c.a, 'couleurs', a.rgb('#8f8471'), c.poly([(-60, 1), (60, 1), (60, 65), (-60, 65)]), c.g + 0.15)


def ordre(c, m, t, etages):
    """Pilastres entre les baies, archivoltes, balcons, crête de la corniche."""
    pas = m.lg / len(t) / 2
    for u, _ in t:
        for y0, y1, demi, appui, tete, cintre in etages:
            m.barre(c.claire, u - pas - 0.32, u - pas + 0.32, y0, y1 - 0.6, 0.2, dessous=False)
            if cintre:
                dedans, dehors = (brule.contour(u, r, tete, True, 6) for r in (demi, demi + 0.32))
                m.ruban(c.claire, dedans, dehors, 0.1)
        m.barre(c.fer, u - 1.4, u + 1.4, etages[1][3] - 0.1, etages[1][3] + 0.9, 0.35, 0.28)
        for i in range(4):
            x = u - pas + pas * 2 * (i + 0.5) / 4
            m.barre(c.claire, x - 0.3, x + 0.3, etages[2][1], etages[2][1] + 0.4, 0.45, 0.1, False)
