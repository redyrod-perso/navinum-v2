"""
L'église Saint-Paul de Lyon, décembre 1880 (#862) : clocher-porche et sa flèche d'ardoise de 1875, tour-lanterne romane à huit pans au milieu.

Volumes relevés sur deux photographies de Séraphin-Médéric Mieusement (septembre 1887, regardées, non copiées) et sur la photographie aérienne ; emprise de l'IGN, hauteurs du relevé LiDAR HD.
Dessin plausible : nombre des baies et des arcatures, bas-côtés, côté sud (il touche des maisons), porte.

Repère : u vers le chevet, v vers le sud-est, hauteurs depuis la rue Saint-Paul.
"""
import math

import cathedrale_saint_jean as cj
import formes as f
import gothique as go
import notre_dame as nd
import pierre_de_lyon as pl

TEXTURES = pl.TEXTURES
PIERRE, MOULURE, TUILE, PORTE, ARDOISE, CUIVRE = '#f8e6c6', '#e6d5b2', '#b0826a', '#5f4334', '#7d858e', '#8fae9c'

AXE = -0.8                                          # milieu de la nef
TOUR, DEMI, CLOCHER, FLECHE = 8.4, 4.3, 24.5, 47.3
CHAPELLE, HAUT_CHAPELLE = -11.2, 6.9
NEF, MURS, FAITE, BAS_COTES = 5.2, 13.6, 16.0, 6.6
NORD, SUD = -11.6, 12.0
TRANSEPT, BRAS, FAITE_BRAS = (30.0, 41.4), (-16.4, 15.6), 15.6
LANTERNE, RAYON, TAMBOUR = 35.7, 5.6, 21.4
ABSIDE, ROND = 45.4, 6.2


def construire(a):
    c = pl.plan(a, PIERRE, MOULURE)
    c.tuile, c.porte, c.ardoise, c.cuivre = a.rgb(TUILE), a.rgb(PORTE), a.rgb(ARDOISE), a.rgb(CUIVRE)
    clocher(c)
    fleche(c)
    chapelle(c)
    nef(c)
    transept(c)
    lanterne(c)
    chevet(c)


def clocher(c):
    for k, m in enumerate(c.tour(0.0, TOUR, AXE - DEMI, AXE + DEMI)):
        milieu = m.lg / 2
        if k == 0:
            cj.portail(c, m, milieu, 1.9, 2.4, 10.4, 0.0, m.lg)
            cj.mur(c, m, 14.6, CLOCHER)
            m.rose(milieu, 13.2, 1.5)
        else:
            cj.mur(c, m, c.bas, CLOCHER)
        for y in (10.9, 17.2):
            m.barre(c.claire, 0, m.lg, y - 0.3, y, 0.25)
        for x in (-2.1, 0.0, 2.1):                          # trois hautes baies par face
            cj.baie(c, m, milieu + x, 0.72, 17.9, 21.8, 1.2)
        for x in (0.6, m.lg - 0.6):
            m.pile(x - 0.6, x + 0.6, c.bas if k != 3 else HAUT_CHAPELLE, 16.0, 0.75)
            if c.detail:
                m.pile(x - 0.45, x + 0.45, 16.0, 22.6, 0.45)
        m.barre(c.claire, -0.3, m.lg + 0.3, CLOCHER - 0.4, CLOCHER, 0.45)
        m.balustrade(CLOCHER, 1.2, 0.45, 1.1)
    f.dessus(c.a, 'couleurs', go.ombrer(c.claire, 0.75), c.poly([(0, AXE - DEMI), (TOUR, AXE - DEMI), (TOUR, AXE + DEMI), (0, AXE + DEMI)]), c.g + CLOCHER)
    for u in (0.1, TOUR - 0.1):
        for s in (-1, 1):
            c.pinacle(u, AXE + s * (DEMI - 0.1), CLOCHER - 0.2, 0.8, 1.8, 4.8)


def octogone(c, u, v, r):
    x, z = c.xz(u, v)
    return go.anneau(x, z, r, 8, math.atan2(c.uz, c.ux) + math.pi / 8)


def fleche(c):
    """Flèche de charpente couverte d'ardoise : un fût qui s'amincit, une couronne ajourée, une aiguille."""
    u = TOUR / 2
    x, z = c.xz(u, AXE)
    bas, haut = octogone(c, u, AXE, 3.3), octogone(c, u, AXE, 1.35)
    go.tronc(c.a, 'couleurs', c.ardoise, bas, c.g + CLOCHER, octogone(c, u, AXE, 2.9), c.g + CLOCHER + 1.6)
    go.tronc(c.a, 'couleurs', c.ardoise, octogone(c, u, AXE, 2.9), c.g + CLOCHER + 1.6, haut, c.g + 35.0)
    if c.detail:
        for k in range(8):                                  # baguettes de plomb sur les arêtes, lucarnes au pied
            (ax, az), (bx, bz) = octogone(c, u, AXE, 2.95)[k], octogone(c, u, AXE, 1.4)[k]
            f.poutre(c.a, 'couleurs', go.ombrer(c.ardoise, 1.3), (ax, c.g + CLOCHER + 1.6, az), (bx, c.g + 35.0, bz), 0.16)
        for du, dv in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            u_, v_ = u + du * 2.75, AXE + dv * 2.75
            m = c.face(u_ - dv * 0.8, v_ + du * 0.8, u_ + dv * 0.8, v_ - du * 0.8)
            m.pan(c.ombre, [(0.15, CLOCHER + 1.0, 0.2), (1.45, CLOCHER + 1.0, 0.2), (1.45, CLOCHER + 3.2, 0.2), (0.8, CLOCHER + 4.0, 0.2), (0.15, CLOCHER + 3.2, 0.2)], (0, 0, 1))
            m.gable(0.8, 0.95, CLOCHER + 3.2, 2.2, 0.35, go.ombrer(c.ardoise, 1.2))
        f.prisme(c.a, 'couleurs', go.ombrer(c.ardoise, 1.15), octogone(c, u, AXE, 1.9), c.g + 34.8, c.g + 35.2)
        for px, pz in octogone(c, u, AXE, 1.7):
            f.poutre(c.a, 'couleurs', go.ombrer(c.ardoise, 1.2), (px, c.g + 35.2, pz), (px, c.g + 37.6, pz), 0.2)
            f.cone(c.a, 'couleurs', go.ombrer(c.ardoise, 1.2), f.rectangle(px, pz, 0.35, 0.35), c.g + 37.6, (px, c.g + 38.6, pz))
    go.tronc(c.a, 'couleurs', c.ardoise, octogone(c, u, AXE, 1.25), c.g + 35.0, octogone(c, u, AXE, 0.95), c.g + 37.6)
    f.cone(c.a, 'couleurs', c.ardoise, octogone(c, u, AXE, 1.15), c.g + 37.6, (x, c.g + FLECHE - 1.8, z))
    if c.detail:
        go.croix(c.a, c.fer, x, z, c.g + FLECHE - 2.1, c.g + FLECHE, 0.5, c.uz, -c.ux)


def chapelle(c):
    """Chapelle gothique contre le clocher : trois grandes baies sur la place Gerson, garde-corps qui descend vers la rue."""
    bord = AXE - DEMI
    cote, rue, fond = c.face(11.0, CHAPELLE, 0.0, CHAPELLE), c.face(0.0, CHAPELLE, 0.0, bord), c.face(11.0, bord, 11.0, CHAPELLE)
    for m in (cote, rue, fond):
        cj.mur(c, m, c.bas, HAUT_CHAPELLE)
        m.barre(c.claire, -0.1, m.lg + 0.1, HAUT_CHAPELLE - 0.35, HAUT_CHAPELLE, 0.35)
        m.balustrade(HAUT_CHAPELLE, 1.1, 0.35, 1.1)
    for k in range(3):
        cote.fenetre(1.9 + 3.6 * k, 1.25, 1.4, 4.2, 1.9, oeil=True)
    rue.fenetre(rue.lg / 2, 1.0, 2.4, 5.4, 1.7)
    for k in range(4):
        cote.pile(3.6 * k, 3.6 * k + 0.5, c.bas, 6.6, 0.55)
        c.pinacle(11.0 - 3.6 * k - 0.25, CHAPELLE - 0.25, 6.5, 0.6, 1.9, 4.4, fin=False)
    rampe = [(0, bord, 12.8), (0, CHAPELLE + 0.3, HAUT_CHAPELLE + 1.1)]
    c.pan(c.pierre, [rampe[0], rampe[1], (0, bord, HAUT_CHAPELLE + 1.0)], (-1, 0, 0), 'calcaire')
    c.pan(c.pierre, [(0.4, *p[1:]) for p in rampe] + [(0.4, bord, HAUT_CHAPELLE + 1.0)], (1, 0, 0), 'calcaire')
    c.pan(c.claire, [(-0.15, *rampe[0][1:]), (-0.15, *rampe[1][1:]), (0.5, *rampe[1][1:]), (0.5, *rampe[0][1:])], (0, -1, 2))
    f.dessus(c.a, 'couleurs', c.tuile, c.poly([(0, CHAPELLE), (11, CHAPELLE), (11, bord), (0, bord)]), c.g + HAUT_CHAPELLE)


def corniche(c, m, y):
    """Corniche romane : tablette sur de petits modillons."""
    m.barre(c.claire, -0.1, m.lg + 0.1, y - 0.25, y, 0.35)
    if c.detail:
        n = round(m.lg / 1.1)
        for k in range(n):
            x = m.lg * (k + 0.5) / n
            m.pan(go.ombrer(c.claire, 0.7), [(x - 0.14, y - 0.55, 0.2), (x + 0.14, y - 0.55, 0.2), (x + 0.14, y - 0.25, 0.2), (x - 0.14, y - 0.25, 0.2)], (0, 0, 1))


def nef(c):
    u0, u1 = TOUR, TRANSEPT[0]
    for s, bord, depart in ((-1, NORD, 11.0), (1, SUD, 0.0)):
        m = c.face(u1, AXE - NEF, u0, AXE - NEF) if s < 0 else c.face(u0, AXE + NEF, u1, AXE + NEF)
        cj.mur(c, m, BAS_COTES, MURS)
        corniche(c, m, MURS)
        bas = c.face(u1, bord, depart, bord) if s < 0 else c.face(depart, bord, u1, bord)
        cj.mur(c, bas, c.bas, BAS_COTES)
        corniche(c, bas, BAS_COTES)
        v1 = AXE + s * (NEF if depart else DEMI)
        cj.toit(c, [(depart, bord + s * 0.3, BAS_COTES), (u1, bord + s * 0.3, BAS_COTES), (u1, AXE + s * NEF, BAS_COTES + 2.6), (depart, AXE + s * NEF, BAS_COTES + 2.6)], None, (0, s, 2))
        for k in range(4):
            u = u1 - 2.6 - 5.0 * k
            m.fenetre(u1 - u if s < 0 else u - u0, 0.7, 10.0, 11.6, 0.7, meneau=False)
            if u - depart > 1.5:
                bas.fenetre(u1 - u if s < 0 else u - depart, 1.0, 1.9, 3.9, 1.5)
            if c.detail and s < 0 and k < 4:
                x = u1 - u + 2.5
                if x < bas.lg:
                    bas.pile(x - 0.3, x + 0.3, c.bas, 5.6, 0.6)
        if not depart:                                      # mur de la rue, à droite du clocher
            rue = c.face(0.0, v1, 0.0, bord)
            cj.mur(c, rue, c.bas, BAS_COTES)
            corniche(c, rue, BAS_COTES)
            rue.fenetre(rue.lg / 2, 0.9, 2.0, 4.2, 1.5)
            go.pan(c.a, 'calcaire', c.pierre, [rue.pt(0, BAS_COTES), rue.pt(rue.lg, BAS_COTES), rue.pt(0, BAS_COTES + 2.6)], (rue.nx, 0, rue.nz))
    for s in (-1, 1):
        cj.toit(c, [(u0, AXE + s * (NEF + 0.3), MURS), (u1 + 2, AXE + s * (NEF + 0.3), MURS), (u1 + 2, AXE, FAITE), (u0, AXE, FAITE)], None, (0, s, 2))


def transept(c):
    u0, u1 = TRANSEPT
    milieu, demi = (u0 + u1) / 2, (u1 - u0) / 2
    for s, bout_v in ((-1, BRAS[0]), (1, BRAS[1])):
        v0, v1 = sorted((AXE + s * NEF, bout_v))
        bout = c.face(u1, bout_v, u0, bout_v) if s < 0 else c.face(u0, bout_v, u1, bout_v)
        for m in (c.face(u0, v0, u0, v1), c.face(u1, v1, u1, v0), bout):
            cj.mur(c, m, c.bas, MURS)
            if m is not bout:
                corniche(c, m, MURS)
        go.pan(c.a, 'calcaire', c.pierre, [bout.pt(0, MURS), bout.pt(bout.lg, MURS), bout.pt(demi, FAITE_BRAS)], (bout.nx, 0, bout.nz))
        for t in (-1, 1):                                   # rampants de tuiles
            bout.pan(c.claire, [(demi + t * (demi + 0.2), MURS - 0.1, 0.25), (demi, FAITE_BRAS, 0.25), (demi, FAITE_BRAS + 0.4, 0.25), (demi + t * (demi + 0.2), MURS + 0.3, 0.25)], (0, 0, 1))
        bout.pan(c.verre, [(demi + 1.3 * math.cos(math.pi * k / 6), 9.6 + 1.3 * math.sin(math.pi * k / 6), 0.05) for k in range(12)], (0, 0, 1))
        if c.detail:
            bout.anneau(c.claire, demi, 9.6, 1.3, 1.8, 0.2, 14, 0.05)
            bout.fenetre(demi - 2.6 if s < 0 else demi, 0.95, 2.2, 5.2, 1.5)
        for x in (0.5, bout.lg - 0.5):
            bout.pile(x - 0.5, x + 0.5, c.bas, 9.0, 0.9)
        for du in (-1, 1):
            cj.toit(c, [(milieu + du * (demi + 0.3), bout_v, MURS), (milieu, bout_v, FAITE_BRAS), (milieu, AXE, FAITE_BRAS), (milieu + du * (demi + 0.3), AXE, MURS)], None, (du, 0, 2))


def lanterne(c):
    """Tour-lanterne : huit pans, un rang de baies entre des colonnettes, des arcatures au-dessus, toit de tuiles et lanternon."""
    plan = octogone(c, LANTERNE, AXE, RAYON)
    x, z = c.xz(LANTERNE, AXE)
    for p, q in zip(plan, plan[1:] + plan[:1]):
        m = nd.Mur(c, p, q)
        k = m.lg / 2
        cj.mur(c, m, MURS - 0.5, TAMBOUR)
        m.fenetre(k, 0.72, 14.9, 17.0, 0.72, meneau=False)
        m.barre(c.claire, 0, m.lg, 18.25, 18.5, 0.2)
        corniche(c, m, TAMBOUR)
        if c.detail:
            for s in (-1, 1):                               # arcs aveugles de chaque côté
                m.pan(go.ombrer(c.claire, 0.66), [(*p_, 0.06) for p_ in m.arc(k + s * 1.5, 0.42, 15.2, 17.0, 0.42, 2)], (0, 0, 1))
                m.barre(c.claire, k + s * 0.98 - 0.1, k + s * 0.98 + 0.1, 14.6, 17.2, 0.18)
            for i in range(4):
                m.pan(go.ombrer(c.claire, 0.66), [(*p_, 0.06) for p_ in m.arc(k - 1.5 + i, 0.36, 18.9, 20.1, 0.36, 2)], (0, 0, 1))
    toit = octogone(c, LANTERNE, AXE, RAYON + 0.45)
    go.tronc(c.a, 'couleurs', c.tuile, toit, c.g + TAMBOUR, octogone(c, LANTERNE, AXE, 0.9), c.g + 23.6)
    if c.detail:
        f.prisme(c.a, 'couleurs', c.claire, octogone(c, LANTERNE, AXE, 1.25), c.g + 23.3, c.g + 23.8)
        for px, pz in octogone(c, LANTERNE, AXE, 0.95):
            f.poutre(c.a, 'couleurs', c.claire, (px, c.g + 23.8, pz), (px, c.g + 25.4, pz), 0.24)
        f.prisme(c.a, 'couleurs', c.ombre, octogone(c, LANTERNE, AXE, 0.6), c.g + 23.8, c.g + 25.4)
        f.prisme(c.a, 'couleurs', c.claire, octogone(c, LANTERNE, AXE, 1.2), c.g + 25.4, c.g + 25.7)
        go.croix(c.a, c.fer, x, z, c.g + 26.3, c.g + 27.6, 0.35, c.uz, -c.ux)
    else:
        f.prisme(c.a, 'couleurs', c.claire, octogone(c, LANTERNE, AXE, 1.0), c.g + 23.4, c.g + 25.7)
    f.cone(c.a, 'couleurs', c.tuile, octogone(c, LANTERNE, AXE, 1.25), c.g + 25.7, (x, c.g + 26.6, z))


def chevet(c):
    u1 = TRANSEPT[1]
    n = 7 if c.detail else 5
    haut = 15.4
    plan = [(u1, AXE - ROND)] + [(ABSIDE + ROND * math.sin(t), AXE - ROND * math.cos(t)) for t in (math.pi * k / n for k in range(n + 1))] + [(u1, AXE + ROND)]
    for k, (p, q) in enumerate(zip(plan, plan[1:])):
        m = c.face(*q, *p)
        cj.mur(c, m, c.bas, haut)
        corniche(c, m, haut)
        if k % 2 == 0 or not c.detail:
            m.fenetre(m.lg / 2, 0.8, 8.4, 11.6, 0.8, meneau=False)
    x, z = c.xz(ABSIDE - 1, AXE)
    f.cone(c.a, 'couleurs', c.cuivre, c.poly(plan), c.g + haut, (x, c.g + 17.6, z))
    for v0, v1, fin in ((-13.0, AXE - ROND + 0.5, 48.4), (AXE + ROND - 0.5, 11.9, 46.2)):   # chapelles basses de part et d'autre
        dehors = c.face(fin, v0, u1, v0) if v0 < -7 else c.face(u1, v1, fin, v1)
        bout = c.face(fin, v1, fin, v0)
        for m in (dehors, bout):
            cj.mur(c, m, c.bas, BAS_COTES)
            corniche(c, m, BAS_COTES)
            m.pan(c.verre, [(m.lg / 2 - 0.55, 3.0, 0.05), (m.lg / 2 + 0.55, 3.0, 0.05), (m.lg / 2 + 0.55, 4.6, 0.05), (m.lg / 2 - 0.55, 4.6, 0.05)], (0, 0, 1))
        bas, haut = (v0, v1) if v0 < -7 else (v1, v0)
        cj.toit(c, [(u1, bas, BAS_COTES), (fin, bas, BAS_COTES), (fin, haut, BAS_COTES + 1.8), (u1, haut, BAS_COTES + 1.8)], None, (0, bas - haut, 8))
        c.pan(c.pierre, [(fin, bas, BAS_COTES), (fin, haut, BAS_COTES), (fin, haut, BAS_COTES + 1.8)], (1, 0, 0), 'calcaire')
