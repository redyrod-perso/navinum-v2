"""
Mur d'enceinte bas, entier ou en ruine (#718) : rempart et bastion du Gabut à moitié démolis, mur de mer.

DESSIN PLAUSIBLE : l'état du Gabut en 1880 est inconnu. Tracé du plan de 1873 ; mur, échauguette et pierres de taille au sol d'après
la gravure de 1868 (`gravure-1868` de 1880.json), hauteurs plausibles.

Tout vient des données : `murs` (un mur plus bas que RUINE m n'a plus son chaperon et finit en dents ; un bout de mur entier voisin
d'une brèche descend en escalier), `pieces` (tas de pierres). L'échauguette est à la pointe du mur `bastion`.
"""
import math
import random

import formes as f

TEXTURES = {'pierre': f.dessin_pierre}

PIERRE, CLAIRE, COEUR, OMBRE = '#c3b697', '#d3c8ac', '#9c9078', '#45423c'
RUINE = 3.0


def echauguette(a, x, z, y):
    """Guérite ronde en encorbellement sur l'angle : cul-de-lampe, tourelle, meurtrières, calotte de pierre."""
    pierre, claire = a.rgb(PIERRE), a.rgb(CLAIRE)
    cotes = 10 if a.detail else 6
    for k, (r0, r1) in enumerate(((0.35, 0.7), (0.7, 1.05), (1.05, 1.35))):
        f.cylindre(a, 'couleurs', claire if k % 2 else pierre, x, z, r1, y - 2.1 + 0.55 * k, y - 1.55 + 0.55 * k, cotes)
    f.cylindre(a, 'pierre', pierre, x, z, 1.25, y - 0.45, y + 2.1, cotes)
    f.cylindre(a, 'couleurs', claire, x, z, 1.42, y + 2.1, y + 2.35, cotes)
    f.calotte(a, 'couleurs', pierre, x, y + 2.35, z, 1.3, 1.1, cotes, 4 if a.detail else 2)
    f.cylindre(a, 'couleurs', claire, x, z, 0.16, y + 3.6, y + 4.1, 5)
    if a.detail:
        for k in range(4):
            t = math.pi / 2 * k + math.pi / 4
            f.boite(a, 'couleurs', a.rgb(OMBRE), x + 1.22 * math.cos(t), z + 1.22 * math.sin(t), 0.12, 0.2, y + 0.7, y + 1.5, t)


def troncon(a, p, q, demi, bas, haut, couronne):
    """Morceau de mur de p à q ; `couronne` : chaperon de pierre, sinon cœur de moellons à nu."""
    lg = math.dist(p, q)
    nx, nz = -(q[1] - p[1]) / lg * demi, (q[0] - p[0]) / lg * demi
    poly = f.orienter([(p[0] + nx, p[1] + nz), (q[0] + nx, q[1] + nz), (q[0] - nx, q[1] - nz), (p[0] - nx, p[1] - nz)])
    f.prisme(a, 'pierre', a.rgb(PIERRE), poly, bas, haut, couleur_dessus=a.rgb(CLAIRE if couronne else COEUR), matiere_dessus='couleurs')
    if couronne:
        f.prisme(a, 'couleurs', a.rgb(CLAIRE), f.decaler(poly, 0.14), haut - 0.55, haut - 0.3)


def mur(a, m, tirage, breches):
    """Mur le long de sa ligne ; `breches` : bouts (0, -1) qui s'arrêtent sur une brèche."""
    ligne = [tuple(p) for p in m['ligne']]
    demi, plein, n = m['epaisseur'] / 2, m['hauteur'], len(ligne) - 1
    for k, (p, q) in enumerate(zip(ligne, ligne[1:])):
        lg = math.dist(p, q)
        u = ((q[0] - p[0]) / lg, (q[1] - p[1]) / lg)
        # Aux angles, le mur déborde d'une demi-épaisseur, comme son obstacle
        t0, t1 = -demi, lg + demi
        pas = 1.6 if a.detail else 3.2
        coupes = [t0]
        if plein < RUINE:
            while coupes[-1] < t1 - pas:
                coupes.append(coupes[-1] + pas)
        else:
            if k == 0 and 0 in breches:
                coupes += [t0 + pas * i for i in range(1, 4)]
            if k == n - 1 and -1 in breches:
                coupes += [t1 - pas * i for i in range(3, 0, -1)]
        coupes.append(t1)
        for i, (c, d) in enumerate(zip(coupes, coupes[1:])):
            reste = len(coupes) - 2 - i
            haut, entier = plein, plein >= RUINE
            if not entier:
                haut = plein * tirage.uniform(0.45, 1.0)
            elif k == 0 and 0 in breches and i < 3:
                haut, entier = plein * (0.3 + 0.22 * i) * tirage.uniform(0.9, 1.1), False
            elif k == n - 1 and -1 in breches and reste < 3:
                haut, entier = plein * (0.3 + 0.22 * reste) * tirage.uniform(0.9, 1.1), False
            a0, b0 = (p[0] + u[0] * c, p[1] + u[1] * c), (p[0] + u[0] * d, p[1] + u[1] * d)
            sol = min(a.sol(*a0), a.sol(*b0))
            troncon(a, a0, b0, demi, sol - 0.5, sol + haut, entier)


def pierres(a, emprise, tirage):
    """Tas de pierres de taille tombées du mur."""
    cx, cz = f.centre(emprise)
    lx = max(p[0] for p in emprise) - min(p[0] for p in emprise)
    lz = max(p[1] for p in emprise) - min(p[1] for p in emprise)
    y = a.sol(cx, cz)
    for k in range(16 if a.detail else 5):
        haut = 0.0 if k % 16 < 11 else 0.5
        etale = 0.36 if not haut else 0.2
        c = tirage.uniform(0.6, 1.2)
        f.boite(a, 'couleurs', a.rgb((PIERRE, CLAIRE, COEUR)[k % 3]), cx + tirage.uniform(-etale, etale) * lx, cz + tirage.uniform(-etale, etale) * lz,
                c, c * 0.7, y - 0.15 + haut, y + haut + tirage.uniform(0.35, 0.65), tirage.uniform(0, math.pi))


def construire(a):
    m = a.monument
    tirage = random.Random(m['id'])
    murs = m.get('murs', [])
    bouts = [tuple(x['ligne'][i]) for x in murs for i in (0, -1)]
    for x in murs:
        # Un bout que ne prolonge aucun autre mur donne sur une brèche, s'il y a des pierres au sol
        breches = [i for i in (0, -1) if m.get('pieces') and bouts.count(tuple(x['ligne'][i])) == 1]
        mur(a, x, tirage, breches)
        if x['id'] == 'bastion':
            px, pz = x['ligne'][len(x['ligne']) // 2 - 1]
            echauguette(a, px, pz + x['epaisseur'] / 2, a.sol(px, pz) + x['hauteur'])
    for p in m.get('pieces', []):
        pierres(a, p['emprise'], tirage)
