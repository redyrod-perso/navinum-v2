"""
L'arc de triomphe du Carrousel, juillet 1880 (#755) : entrée du palais des Tuileries (1806-1808), resté debout devant les ruines. Un décor.

19,50 m de large, 6,70 m d'épaisseur, 14,60 m de haut ; arcades de 4,45 et 2,70 m, hautes de 9 et 5,30 m ; huit colonnes de marbre rouge portant des soldats ;
char à quatre chevaux (Bosio, 1828) entre deux Renommées de plomb doré (Wikipédia). Place et axe : IGN. Dessin plausible : bas-reliefs, poses, char.

Repère : u le long de l'arc (vers le nord), v vers le Louvre ; le char regarde le Louvre.
"""
import math

import formes as f
import notre_dame as nd
import ordonnance as o
import palais_de_justice as pj
import repere

TEXTURES = dict(nd.TEXTURES, **repere.TEXTURES)
LARGE, EPAIS, HAUT = 9.75, 3.35, 14.6       # demi-largeur, demi-épaisseur, hauteur sans le char
ENTABLEMENT = 10.6
ARCADES = ((-6.3, 1.35, 3.95), (0.0, 2.225, 6.75), (6.3, 1.35, 3.95))        # axe, demi-largeur, naissance
MARBRE, BRONZE, OR = '#c98d7c', '#4f6257', '#c9a24a'


def construire(a):
    c = repere.Plan(a, pierre='#f8eed8')
    c.claire = a.rgb('#e6dcc6')
    c.marbre, c.bronze, c.dore = (a.rgb(x) for x in (MARBRE, BRONZE, OR))
    faces = c.tour(-LARGE, LARGE, -EPAIS, EPAIS)
    for k, m in enumerate(faces):
        if k % 2:
            percee(c, m)
        else:                              # côtés : un passage étroit en travers, simplement peint
            f.paroi(c.a, 'calcaire', c.pierre, m.p, m.q, c.g + c.bas, c.g + ENTABLEMENT)
            m.pan(c.ombre, [(*p, 0.04) for p in m.arc(m.lg / 2, 1.3, 0.1, 4.4, 1.3, 3)], (0, 0, 1))
        m.barre(c.claire, -0.3, m.lg + 0.3, ENTABLEMENT - 1.5, ENTABLEMENT - 0.9, 0.3)
        m.barre(c.claire, -0.5, m.lg + 0.5, ENTABLEMENT - 0.4, ENTABLEMENT, 0.7)
    dedans = (LARGE - 0.7, EPAIS - 0.5)    # attique
    c.boite(-dedans[0], dedans[0], -dedans[1], dedans[1], ENTABLEMENT, HAUT)
    c.boite(-LARGE, LARGE, -EPAIS, EPAIS, ENTABLEMENT - 0.05, ENTABLEMENT + 0.02, 'couleurs', c.claire)
    for m in c.tour(-dedans[0], dedans[0], -dedans[1], dedans[1]):
        m.barre(c.claire, -0.2, m.lg + 0.2, HAUT - 0.45, HAUT, 0.35)
        if c.detail and m.lg > 10:
            m.pan(c.ombre, [(m.lg / 2 - 2.9, ENTABLEMENT + 0.9, 0.04), (m.lg / 2 + 2.9, ENTABLEMENT + 0.9, 0.04), (m.lg / 2 + 2.9, HAUT - 1.0, 0.04), (m.lg / 2 - 2.9, HAUT - 1.0, 0.04)], (0, 0, 1))
    quadrige(c)


def percee(c, m):
    """Grande face : trois arcades ouvertes de part en part, quatre colonnes et leurs soldats."""
    g = m.lg / 2
    n = 8 if c.detail else 3
    bords = [0.0, g - 4.3, g + 4.3, m.lg]
    for (axe, demi, naissance), u0, u1 in zip(ARCADES, bords, bords[1:]):
        u = g + axe
        ligne = [(u - demi * math.cos(math.pi * k / n), naissance + demi * math.sin(math.pi * k / n)) for k in range(n + 1)]
        for pts in [[(u0, c.bas), (u - demi, c.bas), (u - demi, ENTABLEMENT), (u0, ENTABLEMENT)], [(u + demi, c.bas), (u1, c.bas), (u1, ENTABLEMENT), (u + demi, ENTABLEMENT)]] + \
                [[p, q, (q[0], ENTABLEMENT), (p[0], ENTABLEMENT)] for p, q in zip(ligne, ligne[1:])]:
            pj.go.pan(c.a, 'calcaire', c.pierre, [m.pt(*p) for p in pts], (m.nx, 0, m.nz))
        for p, q in zip([(u - demi, c.bas)] + ligne, ligne + [(u + demi, c.bas)]):         # voûte, jusqu'au milieu de l'épaisseur
            m.pan(c.ombre, [(*p, 0), (*q, 0), (*q, -EPAIS), (*p, -EPAIS)], (u - (p[0] + q[0]) / 2, naissance - (p[1] + q[1]) / 2, 0))
        if c.detail:
            m.ruban(c.claire, ligne, [(u - (demi + 0.35) * math.cos(math.pi * k / n), naissance + (demi + 0.35) * math.sin(math.pi * k / n)) for k in range(n + 1)], 0.08)
            if axe:                        # bas-relief au-dessus de la petite arcade
                m.barre(c.claire, u - 1.5, u + 1.5, 6.2, 8.2, 0.12, dessous=False)
    for x in (-8.9, -3.4, 3.4, 8.9):
        px, pz = m.xz(g + x, 0.75)
        f.boite(c.a, 'couleurs', c.claire, px, pz, 1.2, 1.2, c.g + c.bas, c.g + 1.5, m.angle)
        o.revolution(c.a, 'couleurs', c.marbre, px, pz, [(0.44, c.g + 1.5), (0.37, c.g + ENTABLEMENT - 2.3)], 9 if c.detail else 4)
        f.boite(c.a, 'couleurs', c.claire, px, pz, 1.1, 1.1, c.g + ENTABLEMENT - 2.3, c.g + ENTABLEMENT, m.angle)
        if c.detail:                       # soldat de la Grande Armée
            o.statue(c.a, c.claire, px, pz, c.g + ENTABLEMENT, 2.5, math.atan2(m.nx, m.nz), 'plie')


def quadrige(c):
    c.boite(-3.6, 3.6, -1.9, 2.3, HAUT, HAUT + 0.8, 'couleurs', c.claire)
    y = HAUT + 0.8

    def membre(p, q, r0, r1, cotes=6, couleur=None):
        o.membre(c.a, couleur or c.bronze, *(c.pt(u, v, y + h) for u, v, h in (p, q)), r0, r1, cotes if c.detail else 3)
    for u, tete in ((-2.0, -0.3), (-0.7, -0.1), (0.7, 0.1), (2.0, 0.3)):   # chevaux de front
        membre((u, -0.2, 1.5), (u, 1.2, 1.55), 0.36, 0.36, 7)
        membre((u, 1.2, 1.7), (u + tete, 1.65, 2.5), 0.3, 0.18)
        membre((u + tete, 1.62, 2.55), (u + tete, 2.05, 2.2), 0.17, 0.1)
        for dv, avant in ((-0.15, -0.1), (1.15, 0.25)):
            for s in (-0.17, 0.17):
                membre((u + s, dv, 1.35), (u + s, dv + (avant if s > 0 else 0), 0.0), 0.13, 0.07, 5)
    c.boite(-0.9, 0.9, -1.7, -0.6, y + 0.6, y + 1.5, 'couleurs', c.bronze)
    if not c.detail:
        return
    x, z = c.xz(0, -1.1)
    o.statue(c.a, c.bronze, x, z, c.g + y + 0.9, 2.6, c.cap(0, 1), 'plie')
    for s in (-1, 1):
        x, z = c.xz(s * 2.9, -0.9)
        o.statue(c.a, c.dore, x, z, c.g + y, 2.5, c.cap(0, 1), 'baisses')
