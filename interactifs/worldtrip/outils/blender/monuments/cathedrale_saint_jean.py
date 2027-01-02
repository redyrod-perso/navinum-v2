"""
La cathédrale Saint-Jean de Lyon, décembre 1880 (#861) : trois portails sous leurs gâbles, une galerie d'arcatures, la grande rose, un pignon haut et
quatre tours sans flèche.

- Façade ouest : étages relevés sur une photographie du XIXe siècle prise de face (regardée, non copiée), la largeur de l'IGN servant d'échelle.
- Tours : 44 m, publiés. Celles du chœur portent leur toit bas qui déborde, « à chapeau » ; le projet de flèches de Tony Desjardins n'a pas été bâti.
- Nef : son toit d'ardoise, relevé entre 1849 et 1862, monte jusqu'au pignon. Celui d'aujourd'hui, plus bas et de tuiles, est postérieur.
- Horloge de la façade : elle est sur la même photographie.

Dessin plausible : nombre des arcatures et des rayons, remplages, chapelles, dessin des portes, hauteur des bas-côtés et de l'abside. Statues absentes des
ébrasements. Les grilles posées devant la façade en 1879 ne sont pas dessinées : aucune image trouvée.

Repère : u vers le chevet, v vers le sud, hauteurs depuis le parvis. Murs, roses et baies : notre_dame.py ; pierre et patine : repere.py.
"""
import math

import formes as f
import gothique as go
import pierre_de_lyon as pl
import repere as re

TEXTURES = pl.TEXTURES
PIERRE, MOULURE, TUILE, PORTE, CADRAN, DORE = '#fff1d8', '#e8d8b6', '#a8836a', '#6e3b34', '#33445a', '#c49a45'

AXE, DEMI, CORPS = -1.8, 17.3, 14.7                 # milieu de la façade, demi-largeurs du bas et du haut
GALERIE, HAUTE, TOURS, PIGNON = 19.2, 33.2, 41.6, 45.6
PORTAILS = ((-10.0, 3.1, 4.4, 14.6), (0.0, 4.9, 7.0, 20.6), (10.0, 3.1, 4.4, 14.6))      # axe, demi, montée, sommet du gâble
NAISSANCE, CREUX = 5.3, 2.6
NEF, MURS, FAITE, BAS_COTES = 7.6, 33.0, 44.8, 14.5
TRAVEES = tuple(11.0 + 6.2 * k for k in range(8))   # piles de la nef, relevées sur l'IGN
NORD, SUD = -20.3, 15.3                             # murs des chapelles
TRANSEPT = (53.4, 65.4)
CLOCHERS = ((-24.3, -11.8), (11.4, 23.9))           # v des deux tours du chœur
EGOUT, CHOEUR = 43.0, 26.0
ABSIDE, RAYON = 75.0, 10.6


def construire(a):
    c = pl.plan(a, PIERRE, MOULURE)
    c.tuile, c.porte = a.rgb(TUILE), a.rgb(PORTE)
    bas_de_facade(c)
    haut_de_facade(c)
    for s in (-1, 1):
        tour_de_facade(c, s)
    nef(c)
    for k, (v0, v1) in enumerate(CLOCHERS):
        clocher(c, v0, v1, -1 if k == 0 else 1)
    croisee(c)
    choeur(c)


def mur(c, m, y0, y1):
    f.paroi(c.a, 'calcaire', c.pierre, m.p, m.q, c.g + y0, c.g + y1)


def toit(c, points, couleur=None, dehors=(0, 0, 1)):
    c.pan(couleur or c.tuile, points, dehors)


# ---------- façade ----------

def bas_de_facade(c):
    ouest = c.face(0, AXE - DEMI, 0, AXE + DEMI)
    m = ouest.lg / 2
    limites = (0.0, m - 5.9, m + 5.9, ouest.lg)
    for (axe, demi, montee, sommet), u0, u1 in zip(PORTAILS, limites, limites[1:]):
        portail(c, ouest, m + axe, demi, montee, sommet, u0, u1)
    for cote in c.tour(0, 10.5, AXE - DEMI, AXE + DEMI)[1:]:
        mur(c, cote, c.bas, GALERIE)
    c.boite(0.0, 10.5, AXE - DEMI, AXE + DEMI, GALERIE - 0.3, GALERIE, 'couleurs', go.ombrer(c.claire, 0.8))
    for u, n in ((m - 5.85, 2), (m + 5.85, 2), (1.9, 2), (ouest.lg - 1.9, 2)):        # contreforts et leurs niches doubles
        large = 0.85 if 4 < u < ouest.lg - 4 else 1.85
        ouest.pile(u - large, u + large, c.bas, 14.4, 0.45)
        if c.detail:
            for s in (-1, 1):
                x, d = u + s * large / 2, large * 0.36
                ouest.pan(c.ombre, [(*p, 0.5) for p in ouest.arc(x, d, 2.2, 7.4, d * 1.5, 2)], (0, 0, 1))
                ouest.barre(c.claire, x - d - 0.08, x + d + 0.08, 4.7, 5.0, 0.8, 0.45)
                ouest.gable(x, d + 0.14, 8.0, 2.9, 0.75)
    # Galerie d'arcatures, corniche, garde-corps
    ouest.barre(c.claire, 0, ouest.lg, 14.4, 14.75, 0.55)
    n = 25
    for k in range(n):
        u = ouest.lg * (k + 0.5) / n
        if c.detail and abs(u - m) > 2.6:
            ouest.pan(c.ombre, [(*p, 0.05) for p in ouest.arc(u, 0.47, 14.9, 17.1, 0.75, 2)], (0, 0, 1))
            ouest.pan(c.claire, [(u - 0.7, 14.8, 0.16), (u - 0.53, 14.8, 0.16), (u - 0.53, 17.5, 0.16), (u - 0.7, 17.5, 0.16)], (0, 0, 1))
    if not c.detail:
        ouest.pan(go.ombrer(c.claire, 0.7), [(0.4, 14.9, 0.05), (ouest.lg - 0.4, 14.9, 0.05), (ouest.lg - 0.4, 17.6, 0.05), (0.4, 17.6, 0.05)], (0, 0, 1))
    ouest.barre(c.claire, -0.2, ouest.lg + 0.2, 18.2, GALERIE, 0.7)
    ouest.balustrade(GALERIE, 1.25, 0.6, 1.25)
    for d in (4.6, 6.3, 13.6, 16.4):
        for s in (-1, 1):
            c.pinacle(0.1, AXE + s * d, GALERIE, 0.55, 1.5, 3.6, fin=False)


def portail(c, m, u, demi, montee, sommet, u0, u1):
    """Porte au fond de ses voussures ; gâble à jour, avec sa rose, au-dessus."""
    fond, dedans, rangs = -CREUX, demi * 0.52, 4
    dehors = m.arc(u, demi, 0, NAISSANCE, montee, 5 if c.detail else 3)
    if not c.detail:
        m.pan(c.pierre, [(u0, c.bas, 0), (u1, c.bas, 0), (u1, 14.6, 0), (u0, 14.6, 0)], (0, 0, 1))
        m.pan(go.ombrer(c.claire, 0.55), [(*p, 0.05) for p in dehors], (0, 0, 1))
        m.pan(c.porte, [(u - dedans, 0, 0.1), (u + dedans, 0, 0.1), (u + dedans, NAISSANCE, 0.1), (u - dedans, NAISSANCE, 0.1)], (0, 0, 1))
    else:
        m.perce(u, demi, NAISSANCE, montee, c.bas, 14.6, u0, u1)
        contours = [(m.arc(u, demi + (dedans - demi) * k / rangs, 0, NAISSANCE, montee * (1 - 0.11 * k), 5), fond * k / rangs) for k in range(rangs + 1)]
        for k, ((p0, e0), (p1, e1)) in enumerate(zip(contours, contours[1:])):
            for i, (a_, b, b1, a1) in enumerate(zip(p0, p0[1:], p1[1:], p1)):
                jambe = i in (0, len(p0) - 2)
                teinte = go.ombrer(c.claire, (0.95, 0.72)[k % 2] if not jambe else (0.85, 0.66)[k % 2])
                m.pan(teinte, [(*a_, e0), (*b, e0), (*b1, e1), (*a1, e1)], (u - (a_[0] + b[0]) / 2, 0 if jambe else -1, 3))
        m.pan(go.ombrer(c.claire, 0.9), [(*p, fond) for p in contours[-1][0]], (0, 0, 1))
        haut = NAISSANCE - 0.4
        m.pan(c.porte, [(u - dedans * 0.9, 0, fond + 0.24), (u + dedans * 0.9, 0, fond + 0.24), (u + dedans * 0.9, haut, fond + 0.24), (u - dedans * 0.9, haut, fond + 0.24)], (0, 0, 1))
        m.barre(c.claire, u - dedans * 0.95, u + dedans * 0.95, haut, haut + 0.35, fond + 0.4, fond)
        for s in (-1, 0, 1):
            x = u + s * dedans * 0.9
            m.pan(go.ombrer(c.porte, 0.6), [(x - 0.07, 0, fond + 0.34), (x + 0.07, 0, fond + 0.34), (x + 0.07, haut, fond + 0.34), (x - 0.07, haut, fond + 0.34)], (0, 0, 1))
        m.ruban(c.claire, dehors, m.arc(u, demi + 0.3, 0, NAISSANCE, montee + 0.4, 5), 0.04, 0.2)
        # Roses du gâble : une grande, une petite au-dessus
        y = NAISSANCE + montee + 0.32 * demi + 0.55
        for y_, r in ((y, 0.34 * demi), (y + 0.34 * demi + 0.75, 0.15 * demi)):
            m.pan(c.ombre, [(u + r * math.cos(math.pi * k / 4), y_ + r * math.sin(math.pi * k / 4), 0.24) for k in range(8)], (0, 0, 1))
            m.anneau(c.claire, u, y_, r * 0.88, r * 1.15, 0.34, 8)
            for k in range(4 if r > 0.9 else 0):
                t = math.pi * (k + 0.5) / 2
                m.anneau(c.claire, u + r * 0.48 * math.cos(t), y_ + r * 0.48 * math.sin(t), r * 0.3, r * 0.42, 0.34, 6)
    d, y0 = demi + 0.55, 7.0
    pente = (sommet - y0) / d
    for s in (-1, 1):                                       # rampants du gâble
        m.pan(c.claire, [(u + s * d, y0, 0.55), (u, sommet, 0.55), (u, sommet - 0.42 * pente, 0.55), (u + s * (d - 0.42), y0, 0.55)], (0, 0, 1))
        if c.detail:
            m.pan(c.claire, [(u + s * d, y0, 0), (u + s * d, y0, 0.55), (u, sommet, 0.55), (u, sommet, 0)], (s, 0.4, 0))
            for k in range(1, 7):
                x, y_, z = m.pt(u + s * d * (1 - k / 7), y0 + (sommet - y0) * k / 7, 0.4)
                go.crochet(c.a, c.claire, x, y_, z, m.ux * s, m.uz * s, 0.3)
    if c.detail:
        x, y_, z = m.pt(u, sommet, 0.4)
        go.fleuron(c.a, c.claire, x, y_ + 0.3, z, 0.8)


def haut_de_facade(c):
    u = 1.3
    m = c.face(u, AXE - CORPS, u, AXE + CORPS)
    k = m.lg / 2
    for a_, b in ((0, k - 5.2), (k - 5.2, k + 5.2), (k + 5.2, m.lg)):
        for y0, y1 in ((GALERIE, 30.5), (30.5, HAUTE)) if c.detail else ((GALERIE, HAUTE),):
            f.paroi(c.a, 'calcaire', c.pierre, m.xz(a_), m.xz(b), c.g + y0, c.g + y1, a_)
    for cote in c.tour(u, 10.5, AXE - CORPS, AXE + CORPS)[1:]:
        mur(c, cote, GALERIE, HAUTE)
    grande_rose(c, m, k, 26.9, 3.75)
    horloge(c, m, k - 8.9)
    niches(c, m, k + 8.9)
    m.barre(c.claire, 0, m.lg, HAUTE - 0.5, HAUTE, 0.5)
    m.balustrade(HAUTE, 1.15, 0.45, 1.25, k - 11.4, k + 11.4)
    # Pignon, et sa fenêtre entre deux pinacles ; il monte seul, le toit de la nef est juste derrière lui
    for e, sens in ((0.0, 1), (-0.9, -1)):
        go.pan(c.a, 'calcaire', c.pierre, [m.pt(k - 5.3, HAUTE, e), m.pt(k + 5.3, HAUTE, e), m.pt(k, PIGNON, e)], (sens * m.nx, 0, sens * m.nz))
    for s in (-1, 1):
        m.pan(c.claire, [(k + s * 5.5, HAUTE, 0.25), (k, PIGNON + 0.45, 0.25), (k, PIGNON + 0.45, -1.1), (k + s * 5.5, HAUTE, -1.1)], (s, 0.5, 0))
        m.pan(c.claire, [(k + s * 5.5, HAUTE, 0.25), (k, PIGNON + 0.45, 0.25), (k, PIGNON - 0.55, 0.25), (k + s * 5.05, HAUTE, 0.25)], (0, 0, 1))
        if c.detail:
            for i in range(1, 10):
                x, y, z = m.pt(k + s * 5.5 * (1 - i / 10), HAUTE + (PIGNON - HAUTE) * i / 10, -0.3)
                go.crochet(c.a, c.claire, x, y, z, m.ux * s, m.uz * s, 0.38)
            c.pinacle(u - 0.2, AXE + s * 2.1, HAUTE, 0.5, 4.2, 6.6, fin=False)
    m.fenetre(k, 0.95, HAUTE + 1.5, HAUTE + 5.0, 1.5, e=0.05)
    if c.detail:
        x, y, z = m.pt(k, PIGNON + 0.4, -0.3)
        go.fleuron(c.a, c.claire, x, y + 0.5, z, 1.1)


def grande_rose(c, m, u, y, r):
    """Six grands pétales à lobes autour d'un cœur, comme sur les photographies."""
    if not c.detail:
        m.rose(u, y, r)
        return
    m.pan(c.verre, [(u + r * math.cos(math.pi * k / 12), y + r * math.sin(math.pi * k / 12), 0.05) for k in range(24)], (0, 0, 1))
    m.anneau(c.claire, u, y, r * 0.97, r * 1.18, 0.16, 24, 0.5)
    m.anneau(c.claire, u, y, r * 0.15, r * 0.23, 0.2, 8)
    for k in range(6):
        t = math.pi * (k + 0.5) / 3
        x, h = u + r * 0.6 * math.cos(t), y + r * 0.6 * math.sin(t)
        m.anneau(c.claire, x, h, r * 0.29, r * 0.36, 0.2, 10)
        for d in (-0.5, 0.5):
            m.anneau(c.claire, u + r * 0.7 * math.cos(t + d * 0.42), y + r * 0.7 * math.sin(t + d * 0.42), r * 0.12, r * 0.165, 0.19, 6)
        b = math.pi * k / 3
        m.anneau(c.claire, u + r * 0.82 * math.cos(b), y + r * 0.82 * math.sin(b), r * 0.11, r * 0.165, 0.2, 6)
        cu, cy = math.cos(b), math.sin(b)
        m.pan(c.claire, [(u + r * (cu * q - cy * 0.022 * s), y + r * (cy * q + cu * 0.022 * s), 0.2) for q, s in ((0.22, -1), (0.7, -1), (0.7, 1), (0.22, 1))], (0, 0, 1))


def horloge(c, m, u):
    bleu, dore = c.a.rgb(CADRAN), c.a.rgb(DORE)
    m.barre(c.claire, u - 2.0, u + 2.0, 22.0, 22.35, 0.35)
    m.pan(bleu, [(u - 1.35, 23.5, 0.3), (u + 1.35, 23.5, 0.3), (u + 1.35, 26.6, 0.3), (u - 1.35, 26.6, 0.3)], (0, 0, 1))
    if not c.detail:
        return
    for a_, b, y0, y1 in ((-1.55, -1.25, 23.3, 26.8), (1.25, 1.55, 23.3, 26.8), (-1.55, 1.55, 23.2, 23.5), (-1.7, 1.7, 26.6, 26.95)):
        m.barre(c.porte, u + a_, u + b, y0, y1, 0.55)
    m.pan(c.porte, [(u - 1.8, 26.95, 0.55), (u + 1.8, 26.95, 0.55), (u, 27.9, 0.55)], (0, 0, 1))
    m.anneau(dore, u, 25.05, 1.02, 1.2, 0.42, 16)
    for t, lg in ((1.15, 0.9), (2.6, 0.6)):
        cu, cy = math.cos(t), math.sin(t)
        m.pan(dore, [(u - cy * 0.06, 25.05 + cu * 0.06, 0.44), (u + cy * 0.06, 25.05 - cu * 0.06, 0.44), (u + cu * lg, 25.05 + cy * lg, 0.44)], (0, 0, 1))
    for s in (-1, 1):
        m.gable(u + s * 0.85, 0.8, 27.9, 3.2, 0.3)


def niches(c, m, u):
    m.barre(c.claire, u - 2.0, u + 2.0, 22.0, 22.35, 0.35)
    m.pan(c.ombre, [(u - 1.65, 22.4, 0.05), (u + 1.65, 22.4, 0.05), (u + 1.65, 27.9, 0.05), (u - 1.65, 27.9, 0.05)], (0, 0, 1))
    if not c.detail:
        return
    for k in range(5):
        x = u - 1.65 + 0.825 * k
        m.pan(c.claire, [(x - 0.1, 22.4, 0.3), (x + 0.1, 22.4, 0.3), (x + 0.1, 28.0, 0.3), (x - 0.1, 28.0, 0.3)], (0, 0, 1))
        if k < 4:
            m.barre(c.claire, x + 0.15, x + 0.68, 23.4, 23.9, 0.45, 0.05)
    for s in (-1, 1):
        m.gable(u + s * 0.85, 0.85, 27.9, 3.2, 0.32)


def tour_de_facade(c, s):
    """Tour carrée à une baie par face, sa tourelle d'escalier à l'angle, un toit bas caché par le garde-corps."""
    v0, v1 = sorted((AXE + s * 4.9, AXE + s * 13.0))
    u0, u1 = 1.3, 10.5
    faces = c.tour(u0, u1, v0, v1)
    for k, m in enumerate(faces):
        mur(c, m, HAUTE, TOURS)
        if c.detail or k == 0:
            m.fenetre(m.lg / 2, 1.1, HAUTE + 1.5, HAUTE + 4.9, 1.6)
        m.barre(c.claire, -0.15, m.lg + 0.15, TOURS - 0.35, TOURS, 0.3)
        m.balustrade(TOURS, 1.1, 0.3, 1.35)
    cx, cz = c.xz((u0 + u1) / 2, (v0 + v1) / 2)
    f.cone(c.a, 'couleurs', c.tuile, c.poly([(u0 + 0.5, v0 + 0.5), (u1 - 0.5, v0 + 0.5), (u1 - 0.5, v1 - 0.5), (u0 + 0.5, v1 - 0.5)]), c.g + TOURS, (cx, c.g + TOURS + 2.2, cz))
    x, z = c.xz(u0 + 1.2, AXE + s * 13.3)
    tourelle = f.cercle(x, z, 2.0, 8 if c.detail else 6)
    f.prisme(c.a, 'calcaire', c.pierre, tourelle, c.g + GALERIE, c.g + TOURS + 0.6)
    if c.detail:
        for y in (26.0, HAUTE):
            f.prisme(c.a, 'couleurs', c.claire, f.decaler(tourelle, 0.16), c.g + y - 0.3, c.g + y)
        f.prisme(c.a, 'couleurs', c.claire, f.decaler(tourelle, 0.2), c.g + TOURS + 0.5, c.g + TOURS + 1.7)
        for k in range(0, 8, 2):
            t = 2 * math.pi * k / 8
            du, dv = math.cos(t) * 1.75, math.sin(t) * 1.75
            c.pinacle(u0 + 1.2 + du, AXE + s * 13.3 + dv, TOURS + 1.2, 0.42, 0.9, 2.6, fin=False)
        for u, v in ((u0, v0 if s > 0 else v1), (u1, v0 if s > 0 else v1), (u1, v1 if s > 0 else v0)):
            c.pinacle(u, v, HAUTE, 0.8, 7.0, 11.6, fin=True)


# ---------- nef ----------

def nef(c):
    fin = TRANSEPT[0]
    hauts = c.tour(10.5, fin, AXE - NEF, AXE + NEF)
    for s, m, bord in ((-1, hauts[3], NORD), (1, hauts[1], SUD)):
        mur(c, m, BAS_COTES, MURS)
        bas = c.face(fin, bord, 10.5, bord) if s < 0 else c.face(10.5, bord, fin, bord)
        mur(c, bas, c.bas, BAS_COTES)
        bas.barre(c.claire, 0, bas.lg, BAS_COTES - 0.4, BAS_COTES, 0.35)
        toit(c, [(10.5, bord, BAS_COTES), (fin, bord, BAS_COTES), (fin, AXE + s * NEF, BAS_COTES + 3.2), (10.5, AXE + s * NEF, BAS_COTES + 3.2)])
        m.barre(c.claire, 0, m.lg, MURS - 0.4, MURS, 0.3)
        m.balustrade(MURS, 1.0, 0.3, 1.5)
        for k, u in enumerate(TRAVEES):
            # Baies entre les piles : la place le long du mur dépend du sens de la face
            if k + 1 < len(TRAVEES):
                milieu = (u + TRAVEES[k + 1]) / 2
                if milieu < fin - 1.5:
                    m.fenetre(milieu - 10.5 if s > 0 else fin - milieu, 1.85, BAS_COTES + 5.2, 27.2, 3.0)
                    if s < 0:                               # au sud, le cloître et ses bâtiments touchent le mur
                        bas.fenetre(fin - milieu, 1.75, 3.2, 8.6, 2.9)
            if 11.5 < u < fin - 1:
                culee(c, u, s)
                if s < 0 and c.detail:
                    bas.pile(fin - u - 0.35, fin - u + 0.35, c.bas, 12.6, 1.4)
    for s in (-1, 1):
        toit(c, [(2.4, AXE + s * (NEF - 0.5), MURS), (fin + 6, AXE + s * (NEF - 0.5), MURS), (fin + 6, AXE, FAITE), (2.4, AXE, FAITE)], c.plomb, (0, s, 0.5))


def culee(c, u, s):
    """Pile au-dessus du bas-côté, deux arcs-boutants l'un sur l'autre, pinacle."""
    v = AXE + s * 13.0
    c.boite(u - 0.55, u + 0.55, v - 1.1, v + 1.1, BAS_COTES - 0.5, 29.6, couvrir=c.detail)
    c.pinacle(u, v, 29.4, 1.05, 0.9, 4.6, fin=False)
    p, q = c.xz(u, AXE + s * NEF), c.xz(u, v - s * 1.05)
    for y0, y1 in ((31.0, 28.3), (25.4, 22.9)) if c.detail else ((31.0, 28.3),):
        go.arc_boutant(c.a, c.claire, p, c.g + y0, q, c.g + y1, 0.7, 0.8, 3 if c.detail else 1)


# ---------- transept et tours du chœur ----------

def clocher(c, v0, v1, s):
    u0, u1 = TRANSEPT
    faces = c.tour(u0, u1, v0, v1)
    dehors = 1 if s > 0 else 3                              # face tournée vers la rue
    for k, m in enumerate(faces):
        bandes = (c.bas, 22.2, EGOUT) if c.detail else (c.bas, EGOUT)
        for y0, y1 in zip(bandes, bandes[1:]):
            mur(c, m, y0, y1)
        milieu = m.lg / 2
        for x in (0.9, m.lg - 0.9):                         # contreforts d'angle, en trois ressauts
            for y0, y1, e in ((c.bas, 15.0, 1.3), (15.0, 27.2, 1.0), (27.2, 40.5, 0.7)) if c.detail else ((c.bas, 40.5, 0.9),):
                m.pile(x - 0.9, x + 0.9, y0, y1, e)
        for y in (22.2, 31.2, 35.7) if c.detail else (31.2,):
            m.barre(c.claire, 1.8, m.lg - 1.8, y - 0.3, y, 0.3)
        if k == dehors:
            m.rose(milieu, 26.0, 3.1)
            if s < 0:
                m.fenetre(milieu, 1.5, 7.0, 13.5, 2.3)
        for x in (-1.95, 0.0, 1.95):
            if c.detail and k == dehors:
                m.fenetre(milieu + x, 0.72, 31.7, 33.6, 1.2, meneau=False, cadre=0.2)
        for x in (-1.75, 1.75):
            baie(c, m, milieu + x, 1.35, 36.1, 39.6, 2.3)
        m.barre(c.claire, -0.3, m.lg + 0.3, EGOUT - 0.5, EGOUT, 0.5)
    cx, cz = c.xz((u0 + u1) / 2, (v0 + v1) / 2)
    bord = c.poly([(u0 - 1.1, v0 - 1.1), (u1 + 1.1, v0 - 1.1), (u1 + 1.1, v1 + 1.1), (u0 - 1.1, v1 + 1.1)])
    f.dessus(c.a, 'couleurs', go.ombrer(c.noir, 1.2), bord, c.g + EGOUT + 0.05)
    c.a.ajouter('couleurs', c.noir, [(x, c.g + EGOUT, z) for x, z in bord], [(3, 2, 1, 0)], None)
    f.cone(c.a, 'couleurs', c.tuile, bord, c.g + EGOUT + 0.1, (cx, c.g + EGOUT + 2.9, cz))
    if c.detail:
        go.croix(c.a, c.fer, cx, cz, c.g + EGOUT + 2.6, c.g + EGOUT + 5.6, 0.7, c.ux, c.uz)


def baie(c, m, u, demi, y0, naissance, montee):
    """Baie de clocher : abat-sons dans l'ombre, meneau et œil."""
    m.fenetre(u, demi, y0, naissance, montee, oeil=True)
    if c.detail:
        for k in range(3):
            y = y0 + 0.35 + (naissance - y0) * k / 3
            m.pan(go.ombrer(c.ombre, 0.9), [(u - demi, y, 0.17), (u + demi, y, 0.17), (u + demi, y + 0.2, 0.09), (u - demi, y + 0.2, 0.09)], (0, 0.5, 1))


def croisee(c):
    u0, u1 = TRANSEPT
    milieu = (u0 + u1) / 2
    for m in (c.face(u0, CLOCHERS[0][1], u0, CLOCHERS[1][0]), c.face(u1, CLOCHERS[1][0], u1, CLOCHERS[0][1])):
        mur(c, m, CHOEUR if m.nx * c.ux + m.nz * c.uz > 0 else BAS_COTES, MURS)
    for s, (v, _) in ((-1, CLOCHERS[0][::-1]), (1, CLOCHERS[1])):       # bras du transept, entre la nef et les tours
        for du in (-1, 1):
            toit(c, [(milieu + du * 6.0, v, MURS), (milieu, v, FAITE - 3), (milieu, AXE, FAITE - 3), (milieu + du * 6.0, AXE, MURS)], c.plomb, (du, 0, 0.5))
    est = c.face(u1, AXE + NEF, u1, AXE - NEF)              # mur de la nef au-dessus du chœur, plus bas qu'elle
    go.pan(c.a, 'calcaire', c.pierre, [est.pt(0.5, MURS), est.pt(est.lg - 0.5, MURS), est.pt(est.lg / 2, FAITE)], (est.nx, 0, est.nz))
    for s in (-1, 1):
        toit(c, [(fin_, AXE + s * k, y) for fin_, k, y in ((milieu, NEF - 0.5, MURS), (u1, NEF - 0.5, MURS), (u1, 0, FAITE), (milieu, 0, FAITE))], c.plomb, (0, s, 0.5))
    est.rose(est.lg / 2, 30.0, 1.9)


# ---------- chœur ----------

def choeur(c):
    u1 = TRANSEPT[1]
    for v0, v1 in ((-15.2, AXE - 8.6), (AXE + 9.0, 14.4)):                # chapelles basses de part et d'autre
        c.boite(u1, 76.8, v0, v1, c.bas, 11.0)
        cote = c.face(76.8, v0, u1, v0) if v0 < 0 else c.face(u1, v1, 76.8, v1)
        for k in (0.28, 0.72):
            cote.fenetre(cote.lg * k, 1.1, 3.4, 6.8, 1.8)
    plan = [(u1, AXE - 9.4), (ABSIDE - 2, AXE - 9.4)] + \
        [(ABSIDE + RAYON * math.cos(t), AXE + RAYON * math.sin(t)) for t in (math.radians(d) for d in (-60, -30, 0, 30, 60))] + [(ABSIDE - 2, AXE + 9.4), (u1, AXE + 9.4)]
    pans = [c.face(*q, *p) for p, q in zip(plan, plan[1:])]
    for k, m in enumerate(pans):
        mur(c, m, c.bas, CHOEUR)
        m.barre(c.claire, -0.1, m.lg + 0.1, 12.2, 12.5, 0.25)
        m.barre(c.claire, -0.1, m.lg + 0.1, CHOEUR - 0.4, CHOEUR, 0.35)
        m.balustrade(CHOEUR, 1.1, 0.35, 1.2)
        milieu = m.lg / 2
        m.fenetre(milieu, 1.15 if k not in (0, 7) else 1.4, 14.5, 20.2, 2.0)
        if k not in (0, 7):
            m.fenetre(milieu, 1.0, 4.2, 8.6, 1.7)
    for k, (u, v) in enumerate(plan[1:-1]):
        du, dv = (u - ABSIDE) / RAYON, (v - AXE) / RAYON
        if k in (0, 6):
            du, dv = 0.0, math.copysign(1.0, dv)
        lg = math.hypot(du, dv)
        x, z = c.xz(u, v)
        dx, _, dz = c.dir(du / lg, dv / lg)
        if c.detail:
            go.contrefort(c.a, c.pierre, x, z, dx, dz, 1.1, [(c.g + c.bas, c.g + 12.0, 1.9), (c.g + 13.0, c.g + 23.0, 1.2)], 'taille')
        else:
            go.contrefort(c.a, c.pierre, x, z, dx, dz, 1.1, [(c.g + c.bas, c.g + 22.0, 1.5)], 'taille')
        c.pinacle(u + 0.5 * du / lg, v + 0.5 * dv / lg, CHOEUR - 1.2, 0.7, 2.0, 5.0, fin=False)
    fin = [(u1, AXE, CHOEUR + 4.5), (ABSIDE - 1, AXE, CHOEUR + 4.5)]
    for (ua, va), (ub, vb) in zip(plan, plan[1:]):
        haut = fin if max(ua, ub) < ABSIDE else [fin[1]]
        points = [(ua, va, CHOEUR + 0.1), (ub, vb, CHOEUR + 0.1)] + (haut[::-1] if (ub > ua) else haut)
        toit(c, points, c.tuile, ((ua + ub) / 2 - ABSIDE + 1 if len(haut) == 1 else 0, (va + vb) / 2 - AXE, 6))
