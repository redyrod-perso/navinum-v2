"""
La tour Saint-Jacques, juillet 1880 (#754) : clocher bâti de 1509 à 1523, seul reste de l'église Saint-Jacques-de-la-Boucherie, restauré de 1854 à
1858, au milieu du premier square de Paris (1856).

54 m jusqu'à la balustrade (Wikipédia). Emprise : IGN. Étages relevés sur des photographies d'aujourd'hui : l'état restauré de 1858. Saint Jacques sur la
tourelle d'escalier, trois animaux des évangélistes aux autres angles ; Pascal (1857) sous l'arcade. Dessin plausible : l'angle exact de
la tourelle, le nombre des niches et leurs statues, les remplages, la place de la grille et des pelouses du square.

Repère : u vers l'est, v vers le sud ; les quatre arcades du pied sont ouvertes au regard, mais on n'y entre pas (grille).
"""
import math

import formes as f
import gothique as go
import notre_dame as nd
import ordonnance as o
from repere import Plan, perche

TEXTURES = nd.TEXTURES
HAUT, DEMI = 54.0, 5.2                     # m : balustrade ; demi-côté du mur entre les contreforts
ETAGES = ((13.6, 6.55), (30.0, 6.2), (47.0, 5.85))      # haut des ressauts des contreforts, portée depuis l'axe
SABLE, HERBE = '#cdbf98', '#8ba05c'
SQUARE = (-49.8, 45.8, -27.8, 29.8)        # u0, u1, v0, v1, dans la grille
PELOUSES = ((-45, -11, -24, -4), (11, 41, -24, -4), (-45, -11, 6, 26), (27, 41, 15, 26))
ESCALIER = (-1, -1)                        # angle nord-ouest


def construire(a):
    c = Plan(a)
    for k, m in enumerate(c.tour(-DEMI, DEMI, -DEMI, DEMI)):
        face(c, m, k)
    f.dessus(c.a, 'couleurs', c.ombre, c.poly([(-DEMI, -DEMI), (DEMI, -DEMI), (DEMI, DEMI), (-DEMI, DEMI)]), c.g + HAUT - 1.1)
    for su in (-1, 1):
        for sv in (-1, 1):
            angle(c, su, sv)
    tapis(c, *SQUARE, SABLE, 0.05)
    for pelouse in PELOUSES:
        tapis(c, *pelouse, HERBE, 0.1)
    if c.detail:
        pascal(c)
        grille(c, a.monument['murs'])


def face(c, m, k):
    g = m.lg / 2
    if c.detail:
        m.perce(g, 2.5, 6.6, 3.6, c.bas, 13.0, 0, m.lg)
        # Dedans : pénombre à 2 m derrière l'arcade
        m.pan(c.ombre, [(g - 2.6, c.bas, -2.2), (g + 2.6, c.bas, -2.2), (g + 2.6, 10.4, -2.2), (g - 2.6, 10.4, -2.2)], (0, 0, 1))
        contour = m.arc(g, 2.5, 0.0, 6.6, 3.6, 5)
        for p, q in zip(contour, contour[1:]):
            m.pan(c.ombre, [(*p, 0), (*q, 0), (*q, -2.2), (*p, -2.2)], (g - (p[0] + q[0]) / 2, 5 - (p[1] + q[1]) / 2, 0))
        m.ruban(c.claire, contour, m.arc(g, 2.95, 0.0, 6.6, 4.3, 5), 0.16, 0.05)
        m.gable(g, 2.7, 9.4, 4.2, 0.3)
    else:
        f.paroi(c.a, 'calcaire', c.pierre, m.p, m.q, c.g + c.bas, c.g + 13.0)
        m.pan(c.ombre, [(*p, 0.05) for p in m.arc(g, 2.5, 0.0, 6.6, 3.6, 2)], (0, 0, 1))
    f.paroi(c.a, 'calcaire', c.pierre, m.p, m.q, c.g + 13.0, c.g + HAUT)
    m.barre(c.claire, 0, m.lg, 13.2, 13.7, 0.35)
    m.barre(c.claire, 0, m.lg, 29.6, 30.1, 0.3)
    m.fenetre(g, 1.05, 16.6, 25.0, 1.6, cadre=0.35, oeil=True)                    # premier étage
    for s in (-1, 1):                      # chambre des cloches : deux hautes baies
        m.fenetre(g + s * 1.55, 0.95, 32.0, 45.0, 1.3, cadre=0.3)
        if c.detail:
            for y in (35.2, 38.4, 41.6):
                m.pan(c.claire, [(g + s * 1.55 - 0.95, y, 0.12), (g + s * 1.55 + 0.95, y, 0.12), (g + s * 1.55 + 0.95, y + 0.22, 0.12), (g + s * 1.55 - 0.95, y + 0.22, 0.12)], (0, 0, 1))
    if c.detail:
        for s in (-1, 1):
            niche(c, m, g + s * 2.75, 17.6)
            niche(c, m, g + s * 2.75, 24.0, False)
        # Dentelle de pierre entre les baies et la balustrade : lancettes et accolades
        for j in range(8):
            u = m.lg * (j + 0.5) / 8
            m.barre(c.claire, u - 0.07, u + 0.07, 47.2, HAUT - 1.4, 0.16)
            m.pan(c.ombre, [(u + 0.16, 48.2, 0.04), (u + 1.05, 48.2, 0.04), (u + 1.05, 50.4, 0.04), (u + 0.6, 51.4, 0.04), (u + 0.16, 50.4, 0.04)], (0, 0, 1))
        for s in (-1, 1):
            m.gable(g + s * 1.55, 1.25, 46.4, 2.5, 0.28)
        m.gable(g, 1.35, 26.6, 2.6, 0.3)
    m.barre(c.claire, -0.2, m.lg + 0.2, HAUT - 1.5, HAUT - 1.1, 0.45)
    m.balustrade(HAUT - 1.1, 1.1, 0.4, 0.8)


def niche(c, m, u, y, habitee=True):
    """Statue sur son culot, sous un dais pointu."""
    m.barre(c.claire, u - 0.42, u + 0.42, y - 0.7, y, 0.6)
    if habitee:
        nd.c_statue(c, m, u, y, 2.3, 0.34)
    m.barre(c.claire, u - 0.42, u + 0.42, y + 2.7, y + 3.3, 0.6)
    m.gable(u, 0.42, y + 3.3, 1.3, 0.55)


def angle(c, su, sv):
    """Contreforts d'angle à ressauts, dais et pinacles ; la tourelle de saint Jacques, plus haute, ou un animal."""
    escalier = (su, sv) == ESCALIER
    y0 = c.bas
    for j, (y1, portee) in enumerate(ETAGES):
        # pile carrée à l'angle : du mur (DEMI - 1,3) à la portée
        cu, cv = su * (portee + DEMI - 1.5) / 2, sv * (portee + DEMI - 1.5) / 2
        demi = (portee - DEMI + 1.5) / 2
        c.boite(cu - demi, cu + demi, cv - demi, cv + demi, y0, y1)
        if c.detail:
            pans = c.tour(cu - demi, cu + demi, cv - demi, cv + demi)
            for k in ([0] if su < 0 else [2]) + ([3] if sv < 0 else [1]):
                m = pans[k]
                m.barre(c.claire, -0.1, m.lg + 0.1, y1 - 0.45, y1, 0.2)
                if j:
                    m.pan(c.ombre, [(m.lg / 2 - 0.45, y0 + 3, 0.03), (m.lg / 2 + 0.45, y0 + 3, 0.03), (m.lg / 2 + 0.45, y1 - 6.2, 0.03), (m.lg / 2, y1 - 5.2, 0.03), (m.lg / 2 - 0.45, y1 - 6.2, 0.03)], (0, 0, 1))
                m.gable(m.lg / 2, 0.8, y1 - 3.4, 2.7, 0.24)
                if j == 0:
                    niche(c, m, m.lg / 2, 6.4)
            for du, dv in ((su, -sv * 0.6), (-su * 0.6, sv)):
                c.pinacle(cu + du * (demi - 0.3), cv + dv * (demi - 0.3), y1, 0.55, 1.3, 3.4, False)
        y0 = y1
    cu, cv, demi = su * 5.05, sv * 5.05, 0.85
    if not escalier:
        c.boite(cu - demi, cu + demi, cv - demi, cv + demi, 47.0, HAUT + 0.6)
        c.pinacle(cu, cv, HAUT + 0.6, 0.0 if not c.detail else 0.4, 0.2, 0.5, False)
        animal(c, cu, cv, HAUT + 0.6, su, sv)
    else:
        x, z = c.xz(cu, cv)
        f.prisme(c.a, 'calcaire', c.pierre, go.anneau(x, z, 1.75, 8), c.g + 47.0, c.g + HAUT + 4.6)
        f.prisme(c.a, 'couleurs', c.claire, go.anneau(x, z, 1.95, 8), c.g + HAUT + 4.2, c.g + HAUT + 4.7)
        go.tronc(c.a, 'couleurs', c.claire, go.anneau(x, z, 1.5, 8), c.g + HAUT + 4.7, go.anneau(x, z, 0.6, 8), c.g + HAUT + 6.6)
        if c.detail:
            o.statue(c.a, go.ombrer(c.claire, 0.92), x, z, c.g + HAUT + 6.6, 3.8, c.cap(su, sv), 'plie')
        else:
            c.statue(cu, cv, HAUT + 6.6, 3.8, su, sv)
        if c.detail:
            for k in range(8):
                t = math.pi * (k + 0.5) / 4
                c.pinacle(cu + 1.75 * math.cos(t), cv + 1.75 * math.sin(t), HAUT + 3.6, 0.32, 1.1, 2.9, False)
            perche(c, c.fer, c.pt(cu + su * 0.75, cv + sv * 0.3, HAUT + 6.7), c.pt(cu + su * 0.75, cv + sv * 0.3, HAUT + 10.4), 0.05)   # bourdon
    if c.detail:                           # gargouilles
        for y in (30.2, HAUT - 1.4):
            d = 0.7071
            perche(c, go.ombrer(c.claire, 0.85), c.pt(su * 5.6, sv * 5.6, y), c.pt(su * (5.6 + 2.0 * d), sv * (5.6 + 2.0 * d), y + 0.3), 0.22)


def animal(c, u, v, y, su, sv):
    """Lion, taureau ou aigle : une masse assise, tournée vers le dehors."""
    pierre = go.ombrer(c.claire, 0.9)
    d = 0.7071
    x, z = c.xz(u, v)
    f.prisme(c.a, 'couleurs', pierre, f.rectangle(x, z, 1.5, 0.9, math.atan2(c.uz * su + c.ux * sv, c.ux * su - c.uz * sv)), c.g + y, c.g + y + 0.9)
    x, z = c.xz(u + su * d * 0.35, v + sv * d * 0.35)
    f.cone(c.a, 'couleurs', pierre, go.anneau(x, z, 0.62, 6), c.g + y + 0.8, (x, c.g + y + 2.5, z))
    x, z = c.xz(u + su * d * 0.65, v + sv * d * 0.65)
    f.boite(c.a, 'couleurs', pierre, x, z, 0.6, 0.6, c.g + y + 1.5, c.g + y + 2.2)


def tapis(c, u0, u1, v0, v1, teinte, ecart):
    """Sable ou herbe posés sur le pavé, au plus près du sol. Les `sols` de 1880.json suivent les cases de 5 à 10 m du relief : trop gros pour un square."""
    pas = 5.0 if c.detail else 12.0
    nu, nv = max(1, round((u1 - u0) / pas)), max(1, round((v1 - v0) / pas))
    pts = []
    for i in range(nu + 1):
        for j in range(nv + 1):
            x, z = c.xz(u0 + (u1 - u0) * i / nu, v0 + (v1 - v0) * j / nv)
            pts.append((x, c.sol(x, z) + ecart, z))
    for i in range(nu):
        for j in range(nv):
            k = i * (nv + 1) + j
            go.pan(c.a, 'couleurs', c.a.rgb(teinte), [pts[k], pts[k + nv + 1], pts[k + nv + 2], pts[k + 1]], (0, 1, 0))


def pascal(c):
    """Statue de Pascal, blanche dans l'ombre de l'arcade du sud."""
    u, v, du, dv = 0, 3.9, 0, 1
    c.boite(u - 0.7, u + 0.7, v - 0.6, v + 0.6, c.bas, 1.5, 'couleurs', c.claire)
    o.statue(c.a, c.a.rgb('#f2ede0'), *c.xz(u, v), c.g + 1.5, 2.5, c.cap(du, dv), 'plie')


def grille(c, murs):
    """Grille basse du square : lisses et barreaux, vus des deux côtés."""
    for mur in murs:
        for (p, q) in zip(mur['ligne'], mur['ligne'][1:]):
            m = nd.Mur(c, tuple(p), tuple(q))
            haut = mur['hauteur']

            def y(u):
                return c.sol(*m.xz(u)) - c.g
            for h in (0.15, haut - 0.12):
                perche(c, c.fer, m.pt(0, y(0) + h, 0), m.pt(m.lg, y(m.lg) + h, 0), 0.04)
            for u in (0, m.lg):
                x, z = m.xz(u)
                f.boite(c.a, 'couleurs', c.fer, x, z, 0.16, 0.16, c.g + y(u) - 0.3, c.g + y(u) + haut + 0.25)
            n = round(m.lg / 0.6)
            for k in range(1, n):
                u = m.lg * k / n
                for s in (1, -1):
                    m.pan(c.fer, [(u - 0.022, y(u), 0), (u + 0.022, y(u), 0), (u, y(u) + haut + 0.12, 0)], (0, 0, s))
