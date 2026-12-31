"""
La place du Châtelet, juillet 1880 (#754) : deux théâtres de Davioud (1862) face à face, et la fontaine du Palmier (1808, déplacée et rehaussée en
1858) au milieu.

Emprise et corniche (20 m) des théâtres : IGN. Élévations relevées sur une lithographie de 1876 et deux photographies de Charles Marville : arcades au
rez-de-chaussée, loggia de cinq arches à l'étage, deux étages de fenêtres, comble cintré percé d'œils-de-bœuf, lanterne. Le théâtre du
levant, brûlé en 1871, est rebâti pareil depuis 1874. Fontaine : bassin rond, quatre sphinx, quatre statues, colonne à bagues de bronze,
Victoire dorée. Dessin plausible : hauteurs du comble et de la fontaine, nombre des travées, statues.

Repère de la fontaine : u vers le nord, le long de la place, v vers l'est. Chaque théâtre a le sien : sa façade sur la place est p → q.
"""
import math

import formes as f
import gothique as go
import notre_dame as nd
import ordonnance as o
from repere import TEXTURES, Plan, croisee, perche, travees, vitre  # noqa: F401 (TEXTURES : lu par ville.py)

PIERRE, ZINC, OR, BRONZE, EAU, ECUME = '#fff3dc', '#7d868c', '#d2a63c', '#5b6a52', '#6f8f92', '#dfe9e6'
CORNICHE, ATTIQUE, FAITE = 19.0, 24.0, 30.5


def construire(a):
    c = Plan(a, ZINC, PIERRE)
    c.dore, c.bronze, c.eau, c.ecume = a.rgb(OR), a.rgb(BRONZE), a.rgb(EAU), a.rgb(ECUME)
    for ident in ('theatre-du-couchant', 'theatre-du-levant'):
        theatre(c, [tuple(p) for p in c.pieces[ident]['emprise']])
    fontaine(c)


# ---------- théâtres ----------

def theatre(c, rect):
    p, q, q1, p1 = rect
    faces = [nd.Mur(c, *cote) for cote in ((p, q), (q, q1), (q1, p1), (p1, p))]
    for m in faces:
        f.paroi(c.a, 'calcaire', c.pierre, m.p, m.q, c.g + c.bas, c.g + CORNICHE)
    entree(c, faces[0])
    for k, m in enumerate(faces[1:]):
        cote(c, m, 0, m.lg, k != 1)
    for m in faces:
        for y, h, e in ((6.0, 0.45, 0.4), (13.2, 0.35, 0.3), (CORNICHE - 0.8, 0.8, 0.8)):
            m.barre(c.claire, -e, m.lg + e, y, y + h, e)
    comble(c, faces[0], faces[1].lg)


def cote(c, m, u0, u1, soigne=True):
    """Côté : arcades, fenêtres à fronton, petit étage ; l'arrière, sans cadre."""
    n = max(1, round((u1 - u0) / 4.3))
    for k in range(n):
        u = u0 + (u1 - u0) * (k + 0.5) / n
        if not (soigne and c.detail):
            for demi, y0, y1 in ((1.15, 0.4, 4.8), (0.75, 7.6, 10.6), (0.65, 14.4, 16.6)):
                vitre(c, m, u, demi, y0, y1)
            continue
        croisee(c, m, u, 1.15, 0.4, 3.9, cintre=True)
        croisee(c, m, u, 0.75, 7.6, 10.6)
        croisee(c, m, u, 0.65, 14.4, 16.6)
        if k % 2 == 0:
            m.pan(c.claire, [(u - 1.15, 11.1, 0.12), (u + 1.15, 11.1, 0.12), (u, 11.9, 0.12)], (0, 0, 1))


def entree(c, m):
    """Façade sur la place : cinq arches, loggia profonde à l'étage, une travée pleine de chaque côté."""
    g, pas = m.lg / 2, 4.7
    demi = 2.5 * pas + 0.5
    for u0, u1 in ((0, g - demi), (g + demi, m.lg)):
        cote(c, m, u0, u1)
    for k in range(-2, 3):
        u = g + k * pas
        for y0, y1, r in ((0.2, 3.7, 1.65), (6.9, 10.6, 1.75)):
            arc = [(u - r, y0)] + [(u - r * math.cos(math.pi * j / 6), y1 + r * math.sin(math.pi * j / 6)) for j in range(7)] + [(u + r, y0)]
            m.pan(c.noir if y0 > 5 else c.verre, [(*p, 0.05) for p in arc], (0, 0, 1))
            if c.detail:
                dehors = [(u + (x - u) * 1.17, y + (0.3 if y > y1 else 0)) for x, y in arc]
                m.ruban(c.claire, arc, dehors, 0.3, 0.3)
                for p, q in zip(arc, arc[1:]):          # épaisseur de l'arc : l'ombre dit la profondeur
                    m.pan(go.ombrer(c.claire, 0.7), [(*p, 0.05), (*q, 0.05), (*q, 0.3), (*p, 0.3)], (u - (p[0] + q[0]) / 2, y1 - (p[1] + q[1]) / 2, 0))
        croisee(c, m, u, 1.15, 14.4, 16.6)
        if c.detail:                       # porte vitrée au fond de la loggia, balcon
            m.pan(c.verre, [(u - 0.8, 7.0, 0.07), (u + 0.8, 7.0, 0.07), (u + 0.8, 10.4, 0.07), (u - 0.8, 10.4, 0.07)], (0, 0, 1))
            m.pan(go.ombrer(c.claire, 0.55), [(u - 0.95, 10.4, 0.08), (u + 0.95, 10.4, 0.08), (u + 0.95, 10.65, 0.08), (u - 0.95, 10.65, 0.08)], (0, 0, 1))
            m.balustrade(6.45, 0.95, 0.42, 0.7, u - 1.75, u + 1.75)
    if not c.detail:
        return
    for k in range(-3, 3):                 # colonnes de la loggia, statues de l'attique au bout
        x, z = m.xz(g + (k + 0.5) * pas, 0.42)
        o.colonne(c.a, c.claire, x, z, c.g + 6.4, c.g + 11.4, 0.3, m.angle, False, 8)
    for s in (-1, 1):
        for k in (0, 1):
            x, z = m.xz(g + s * (demi + 1.0 + k * 4.2), 0.55)
            o.statue(c.a, c.claire, x, z, c.g + CORNICHE, 2.4, math.atan2(m.nx, m.nz))
    # Marquise de toile et de fer au-dessus des portes
    y = 5.6
    m.pan(c.a.rgb('#d8cdb2'), [(g - demi, y, 0.3), (g + demi, y, 0.3), (g + demi, y - 0.5, 2.6), (g - demi, y - 0.5, 2.6)], (0, 1, 0.2))
    m.pan(c.ombre, [(g - demi, y - 0.05, 0.3), (g + demi, y - 0.05, 0.3), (g + demi, y - 0.55, 2.6), (g - demi, y - 0.55, 2.6)], (0, -1, 0))


def comble(c, m, fond):
    """Toit de zinc en pente douce, puis le vaisseau de la salle : mur à œils-de-bœuf, voûte cintrée arrondie aux deux bouts, lanterne."""
    lg = m.lg
    bas = f.orienter([m.xz(0, 0.5), m.xz(lg, 0.5), m.xz(lg, -fond - 0.5), m.xz(0, -fond - 0.5)])
    r = 6.0                                # retrait du vaisseau
    u0, u1, e0, e1 = r, lg - r, -r, -min(fond - r, 62.0)
    haut = f.orienter([m.xz(u0, e0), m.xz(u1, e0), m.xz(u1, e1), m.xz(u0, e1)])
    large = f.orienter([m.xz(1.5, -1.5), m.xz(lg - 1.5, -1.5), m.xz(lg - 1.5, -fond + 1.5), m.xz(1.5, -fond + 1.5)])
    go.tronc(c.a, 'couleurs', c.plomb, bas, c.g + CORNICHE, large, c.g + CORNICHE + 1.6)
    f.dessus(c.a, 'couleurs', c.plomb, large, c.g + CORNICHE + 1.6)
    f.prisme(c.a, 'calcaire', c.pierre, haut, c.g + CORNICHE + 1.0, c.g + ATTIQUE, False)
    for p, q in zip(haut, haut[1:] + haut[:1]):
        n = nd.Mur(c, p, q)
        n.barre(c.claire, -0.4, n.lg + 0.4, ATTIQUE - 0.5, ATTIQUE, 0.4)
        for u in travees(n, 4.2):
            n.pan(c.noir, [(u + 0.72 * math.cos(math.pi * k / 4), ATTIQUE - 2.0 + 0.72 * math.sin(math.pi * k / 4), 0.07) for k in range(8)], (0, 0, 1))
            if c.detail:
                n.pan(c.claire, [(u + math.cos(math.pi * k / 4), ATTIQUE - 2.0 + math.sin(math.pi * k / 4), 0.04) for k in range(8)], (0, 0, 1))
    # Voûte : profil en anse de panier, reculée aux deux bouts
    etapes = 5 if c.detail else 3
    demi = min((u1 - u0), (e0 - e1)) / 2
    avant = f.decaler(haut, 0.3)
    y = ATTIQUE
    for k in range(1, etapes + 1):
        t = k / etapes * math.pi / 2
        apres = f.decaler(haut, -(1 - math.cos(t)) * (demi - 1.2))
        y1 = ATTIQUE + (FAITE - ATTIQUE) * math.sin(t)
        go.tronc(c.a, 'couleurs', c.plomb, avant, c.g + y, apres, c.g + y1)
        avant, y = apres, y1
    f.dessus(c.a, 'couleurs', c.plomb, avant, c.g + FAITE)
    x, z = m.xz(lg / 2, (e0 + e1) / 2)
    f.prisme(c.a, 'couleurs', c.claire, go.anneau(x, z, 1.7, 8), c.g + FAITE - 0.2, c.g + FAITE + 2.0)
    f.cone(c.a, 'couleurs', c.plomb, go.anneau(x, z, 2.3, 8), c.g + FAITE + 2.0, (x, c.g + FAITE + 3.6, z))


# ---------- fontaine du Palmier ----------

def fontaine(c):
    a, x, z = c.a, c.cx, c.cz
    base = c.bas if c.bas > -1.5 else -1.5
    tour_ = math.atan2(c.uz, c.ux)
    cotes = 24 if c.detail else 12

    def rond(r, n=cotes):
        return go.anneau(x, z, r, n, tour_)
    # Bassin : margelle, eau
    go.tronc(a, 'couleurs', c.claire, rond(6.6), c.g + base, rond(6.5), c.g + 0.55)
    couronne(c, c.claire, rond(6.5), rond(5.9), 0.55)
    f.dessus(a, 'couleurs', c.eau, rond(5.95), c.g + 0.42)
    # Deux étages de vasques carrées, d'où l'eau tombe
    c.boite(-3.1, 3.1, -3.1, 3.1, base, 1.7)
    c.boite(-2.0, 2.0, -2.0, 2.0, 1.7, 3.0)
    c.boite(-1.45, 1.45, -1.45, 1.45, 3.0, 7.2)
    for m in c.tour(-3.1, 3.1, -3.1, 3.1) if c.detail else ():
        m.barre(c.claire, -0.15, m.lg + 0.15, 1.4, 1.72, 0.18)
        for u in (1.1, m.lg - 1.1):        # nappes d'eau
            m.pan(c.ecume, [(u - 0.7, 0.45, 0.35), (u + 0.7, 0.45, 0.35), (u + 0.6, 1.5, 0.2), (u - 0.6, 1.5, 0.2)], (0, 0, 1))
    for m in c.tour(-1.45, 1.45, -1.45, 1.45):
        m.barre(c.claire, -0.2, m.lg + 0.2, 6.8, 7.25, 0.25)
        if c.detail:
            m.barre(c.claire, -0.1, m.lg + 0.1, 3.0, 3.4, 0.15)
            m.anneau(go.ombrer(c.claire, 0.85), m.lg / 2, 5.2, 0.0, 0.8, 0.1, 10)      # couronne sculptée
            m.anneau(c.ombre, m.lg / 2, 5.2, 0.3, 0.42, 0.12, 10)
    for du, dv in ((1, 0), (0, 1), (-1, 0), (0, -1)):
        sphinx(c, du, dv)
        if c.detail:
            o.statue(c.a, c.claire, *c.xz(du * 1.35, dv * 1.35), c.g + 7.25, 2.4, c.cap(du, dv), 'plie')
        else:
            c.statue(du * 1.35, dv * 1.35, 7.25, 2.4, du, dv)
    # Colonne : fût de palmier, bagues de bronze, chapiteau de palmes, boule, Victoire dorée
    n = 12 if c.detail else 6
    c.boite(-0.95, 0.95, -0.95, 0.95, 7.2, 8.0)
    go.tronc(a, 'couleurs', c.pierre, rond(0.88, n), c.g + 8.0, rond(0.72, n), c.g + 17.6)
    for k in range(6 if c.detail else 0):
        y = 9.2 + 1.45 * k
        f.prisme(a, 'couleurs', c.bronze, rond(0.98 - 0.02 * k, n), c.g + y, c.g + y + 0.24)
    go.tronc(a, 'couleurs', c.claire, rond(0.74, n), c.g + 17.6, rond(1.15, n), c.g + 19.0)
    f.dessus(a, 'couleurs', c.claire, rond(1.15, n), c.g + 19.0)
    f.calotte(a, 'couleurs', c.claire, x, c.g + 19.0, z, 0.55, cotes=8, anneaux=2)
    victoire(c, 19.5)


def couronne(c, couleur, dehors, dedans, y):
    n = len(dehors)
    pts = [(px, c.g + y, pz) for px, pz in dehors + dedans]
    for k in range(n):
        j = (k + 1) % n
        go.pan(c.a, 'couleurs', couleur, [pts[k], pts[j], pts[j + n], pts[k + n]], (0, 1, 0))


def sphinx(c, du, dv):
    """Sphinx couché sur son bloc, tête coiffée, et son jet d'eau vers le bassin."""
    pierre = go.ombrer(c.claire, 0.9)
    angle_ = math.atan2(c.uz * du + c.ux * dv, c.ux * du - c.uz * dv)

    def boite(t, large, long, y0, y1, couleur=pierre):
        x, z = c.xz(du * t, dv * t)
        f.boite(c.a, 'couleurs', couleur, x, z, long, large, c.g + y0, c.g + y1, angle_)

    def p(t, w, y):
        return c.pt(du * t - dv * w, dv * t + du * w, y)
    boite(2.95, 1.2, 2.5, 1.7, 2.0)
    boite(2.6, 0.75, 1.7, 2.0, 2.75)       # corps
    boite(3.35, 0.65, 0.6, 2.0, 3.0)       # poitrail
    boite(3.45, 0.5, 0.45, 3.0, 3.55)      # tête
    boite(3.32, 0.78, 0.4, 2.85, 3.65, c.claire)       # coiffe
    if c.detail:
        for w in (-0.28, 0.28):
            x, z = c.xz(du * 3.75 - dv * w, dv * 3.75 + du * w)
            f.boite(c.a, 'couleurs', pierre, x, z, 0.9, 0.2, c.g + 2.0, c.g + 2.25, angle_)
        jet = [p(3.68 + 1.75 * t, 0, 3.2 + 0.7 * t - 3.45 * t * t) for t in (0, 0.25, 0.5, 0.75, 1)]
        for a_, b in zip(jet, jet[1:]):
            perche(c, c.ecume, a_, b, 0.05)


def victoire(c, y):
    """Victoire ailée, une couronne dans chaque main, bras levés."""
    a, x, z = c.a, c.cx, c.cz
    if not c.detail:
        f.cone(a, 'couleurs', c.dore, go.anneau(x, z, 0.5, 5), c.g + y, (x, c.g + y + 2.6, z))
        return
    o.revolution(a, 'couleurs', c.dore, x, z, [(0.42, c.g + y), (0.3, c.g + y + 0.9), (0.24, c.g + y + 1.25), (0.3, c.g + y + 1.6), (0.09, c.g + y + 1.85), (0.17, c.g + y + 2.02), (0.0, c.g + y + 2.25)], 8)
    for s in (-1, 1):
        epaule, main = c.pt(0, s * 0.25, y + 1.62), c.pt(0, s * 0.85, y + 2.55)
        perche(c, c.dore, epaule, main, 0.07)
        for k in range(6):
            t0, t1 = 2 * math.pi * k / 6, 2 * math.pi * (k + 1) / 6
            perche(c, c.dore, c.pt(0, s * 0.95 + 0.24 * math.cos(t0), y + 2.8 + 0.24 * math.sin(t0)), c.pt(0, s * 0.95 + 0.24 * math.cos(t1), y + 2.8 + 0.24 * math.sin(t1)), 0.05)
        aile = [(0.12, s * 0.12, y + 1.6), (0.3, s * 0.75, y + 1.95), (0.34, s * 0.72, y + 1.1), (0.22, s * 0.3, y + 0.55)]
        for sens in (-1, 1):
            c.pan(c.dore, aile, (sens, 0, 0))
