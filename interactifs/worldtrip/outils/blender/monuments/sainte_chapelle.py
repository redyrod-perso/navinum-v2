"""
La Sainte-Chapelle de Paris, juillet 1880 (#753) : restaurée de 1836 à 1868 environ, avec sa flèche du XIXe siècle, enfermée dans la cour du
palais de Justice. On la voit par-dessus l'aile basse de la cour du Mai : tout ce qui compte est au-dessus de 11 m.

Chapelle basse sous une chapelle haute presque toute en verre (quatre travées et sept pans), contreforts à pinacles, gâbles, comble raide à
crête, ange au bout du chevet, flèche de plomb à deux étages ajourés, façade à rose entre deux tourelles d'escalier, porche à deux étages.

Emprise : IGN (repère : u vers le chevet, v vers le sud). Hauteurs publiées : 42,50 m au faîte, 75,75 m sous la croix. Étages, gâbles et pinacles :
relevés sur les photographies de Baldus et des frères Bisson, regardées et non copiées. Dessin plausible : remplages, vitraux vus du dehors
(taches rouges et bleues assombries), statues, porche. Mêmes outils et mêmes deux matières que Notre-Dame (notre_dame.py).
"""
import math

import formes as f
import gothique as go
import notre_dame as nd

TEXTURES = nd.TEXTURES
VERRES = ('#343c52', '#4a3340', '#2f4358', '#3b3a4c')
DORE = '#a98b4a'

DEMI, CONTREFORT = 6.4, 1.8                # demi-largeur hors œuvre, saillie des contreforts
AXES = (-13.0, -6.6, -0.4, 5.8, 12.0)      # contreforts des quatre travées ; le chevet tourne autour du dernier
PANS = 7
BASSE, APPUI, NAISSANCE, MURS, GARDE, FAITE = 9.4, 12.6, 25.2, 31.0, 32.2, 42.5
FLECHE_U, HAUT = 1.0, 75.75


class Plan(nd.Plan):
    """Repère de la chapelle : hauteurs depuis la cour."""

    def __init__(self, a):
        (self.cx, self.cz), (ux, uz) = a.monument['repere']['centre'], a.monument['repere']['axe']
        lg = math.hypot(ux, uz)
        self.ux, self.uz = ux / lg, uz / lg
        self.g = a.sol(self.cx, self.cz)
        self.bas = min(a.sol(*self.xz(u, v)) for u in (-18, 0, 18) for v in (-8, 8)) - 0.8 - self.g
        self.a = nd.Usee(a, self.g)
        self.detail = a.detail
        self.pierre, self.claire, self.ombre = a.rgb(nd.PIERRE), a.rgb(nd.CLAIRE), a.rgb(nd.OMBRE)
        self.verre, self.noir, self.plomb = a.rgb(nd.VERRE), a.rgb(nd.NOIR), go.ombrer(a.rgb(nd.PLOMB), 0.86)
        self.verres, self.dore = [a.rgb(v) for v in VERRES], a.rgb(DORE)


def chevet(r):
    """Sommets des sept pans, du nord au sud."""
    return [(AXES[-1] + r * math.sin(math.pi * k / PANS), -r * math.cos(math.pi * k / PANS)) for k in range(PANS + 1)]


def construire(a):
    c = Plan(a)
    travees = [((AXES[k + 1], -DEMI), (AXES[k], -DEMI)) for k in range(4)] + [((AXES[k], DEMI), (AXES[k + 1], DEMI)) for k in range(4)]
    abside = chevet(DEMI)
    pans = list(zip(abside[1:], abside))
    for p, q in travees + pans:
        mur(c, c.face(*p, *q), 1.9 if (p, q) in travees else 0.86)
    for u in AXES[:-1]:
        for s in (-1, 1):
            contrefort(c, (u, s * DEMI), (0, s))
    for u, v in abside:
        lg = math.hypot(u - AXES[-1], v)
        contrefort(c, (u, v), ((u - AXES[-1]) / lg, v / lg))
    comble(c)
    fleche(c)
    facade(c)
    if c.detail:
        oratoire(c)


# ---------- murs ----------

def mur(c, m, demi):
    """Une travée : soubassement et petites baies de la chapelle basse, immense verrière sous son gâble, garde-corps."""
    u, montee = m.lg / 2, demi * 1.75
    f.paroi(c.a, 'calcaire', c.pierre, m.p, m.q, c.g + c.bas, c.g + MURS)
    m.fenetre(u, demi * 0.8, 3.6, 5.2, demi * 1.0, cadre=0.22 if c.detail else 0)
    m.barre(c.claire, 0, m.lg, BASSE - 0.5, BASSE, 0.4)
    verriere(c, m, u, demi, montee)
    m.barre(c.claire, 0, m.lg, MURS - 0.45, MURS, 0.45)
    m.gable(u, demi + 0.45, NAISSANCE + montee * 0.62, montee * 0.38 + 4.2, 0.5)
    if c.detail:
        m.balustrade(MURS, GARDE - MURS, 0.4, 0.8)


def verriere(c, m, u, demi, montee):
    """Quatre lancettes (deux au chevet) de verre sombre, rouge et bleu, sous deux trilobes et une rose à six lobes."""
    e = 0.06
    if not c.detail:
        m.pan(c.verre, [(*p, e) for p in m.arc(u, demi, APPUI, NAISSANCE, montee, 2)], (0, 0, 1))
        return
    m.pan(c.verre, [(*p, e) for p in m.arc(u, demi, APPUI, NAISSANCE, montee, 4)], (0, 0, 1))
    m.ruban(c.claire, m.arc(u, demi, APPUI, NAISSANCE, montee, 4), m.arc(u, demi + 0.4, APPUI, NAISSANCE, montee + 0.55, 4), e + 0.16, e + 0.02)
    formes, rangs = 4 if demi > 1.2 else 2, 6
    large, haut = 2 * demi / formes, (NAISSANCE - 0.4 - APPUI) / rangs
    for k in range(formes):
        for r in range(rangs):
            x0, y0 = u - demi + k * large, APPUI + r * haut
            teinte = c.verres[(k * 3 + r * 5 + int(abs(m.p[0]) * 7)) % 4]
            m.pan(teinte, [(x0 + 0.1, y0 + 0.07, e + 0.02), (x0 + large - 0.1, y0 + 0.07, e + 0.02), (x0 + large - 0.1, y0 + haut - 0.07, e + 0.02),
                           (x0 + 0.1, y0 + haut - 0.07, e + 0.02)], (0, 0, 1))
    for k in range(1, formes):
        t, x = 0.11 if k == formes / 2 else 0.07, u - demi + k * large
        m.pan(c.claire, [(x - t, APPUI, e + 0.1), (x + t, APPUI, e + 0.1), (x + t, NAISSANCE, e + 0.1), (x - t, NAISSANCE, e + 0.1)], (0, 0, 1))
    if formes == 4:
        for s in (-1, 1):
            m.anneau(c.claire, u + s * demi / 2, NAISSANCE + 0.35, 0.42, 0.56, e + 0.1, 6)
        m.anneau(c.claire, u, NAISSANCE + montee * 0.52, 0.72, 0.9, e + 0.1, 8)
        m.anneau(c.verres[1], u, NAISSANCE + montee * 0.52, 0.0, 0.4, e + 0.04, 6)
    else:
        m.anneau(c.claire, u, NAISSANCE + montee * 0.34, 0.36, 0.48, e + 0.1, 6)


def contrefort(c, pied, vers):
    (u, v), (du, dv) = pied, vers
    x, z = c.xz(u, v)
    dx, _, dz = c.dir(du, dv)
    etages = [(c.g + c.bas, c.g + BASSE - 0.4, CONTREFORT + 0.25), (c.g + BASSE + 0.4, c.g + MURS - 1.0, CONTREFORT)]
    go.contrefort(c.a, c.pierre, x, z, dx, dz, 1.15, etages if c.detail else [(c.g + c.bas, c.g + MURS - 1.0, CONTREFORT)], 'calcaire')
    c.pinacle(u + du * 0.9, v + dv * 0.9, MURS - 0.6, 1.0, 2.6, 7.4)
    if c.detail:                           # gargouille
        p, q = c.pt(u + du * 1.6, v + dv * 1.6, MURS - 0.4), c.pt(u + du * 3.1, v + dv * 3.1, MURS - 0.1)
        f.poutre(c.a, 'couleurs', c.ombre, p, q, 0.3)


# ---------- comble et flèche ----------

def comble(c):
    """Deux longs pans raides et une croupe ronde ; crête dorée, ange au bout du chevet."""
    bas, bout, r = MURS + 0.1, AXES[-1], DEMI - 0.5
    for s in (-1, 1):
        c.pan(c.plomb, [(AXES[0], s * r, bas), (bout, s * r, bas), (bout, 0, FAITE), (AXES[0], 0, FAITE)], (0, s, 0.5))
    tour_ = chevet(r)
    for (u0, v0), (u1, v1) in zip(tour_, tour_[1:]):
        c.pan(c.plomb, [(u0, v0, bas), (u1, v1, bas), (bout, 0, FAITE)], ((u0 + u1) / 2 - bout, (v0 + v1) / 2, 0.5))
    if not c.detail:
        return
    clair = go.ombrer(c.plomb, 1.14)       # tasseaux du plomb
    for s in (-1, 1):
        for k in range(1, 17):
            u = AXES[0] + (bout - AXES[0]) * k / 17
            c.pan(clair, [(u - 0.06, s * (r + 0.03), bas), (u + 0.06, s * (r + 0.03), bas), (u + 0.06, s * 0.03, FAITE), (u - 0.06, s * 0.03, FAITE)], (0, s, 0.5))
    c.boite(AXES[0], bout, -0.12, 0.12, FAITE - 0.2, FAITE + 0.35, 'couleurs', c.plomb)
    for k in range(26):
        u = AXES[0] + 0.5 + (bout - AXES[0] - 1) * k / 25
        if abs(u - FLECHE_U) > 2.4:
            for s in (-1, 1):
                c.pan(c.dore, [(u - 0.28, 0, FAITE + 0.35), (u + 0.28, 0, FAITE + 0.35), (u, 0, FAITE + 1.05)], (0, s, 0))
    x, z = c.xz(bout, 0)
    f.cylindre(c.a, 'couleurs', c.plomb, x, z, 0.3, c.g + FAITE - 0.3, c.g + FAITE + 1.9, 6)
    c.statue(bout, 0, FAITE + 1.9, 3.0, 1, 0, c.a.rgb(nd.CUIVRE), cotes=6)
    for s in (-1, 1):                      # ailes, et la croix qu'il tient
        for sens in (-1, 1):
            c.pan(c.a.rgb(nd.CUIVRE), [(bout - 0.25, s * 0.15, FAITE + 4.3), (bout - 0.6, s * 0.75, FAITE + 4.7), (bout - 0.55, s * 0.55, FAITE + 2.6)], (sens, 0, 0))
    f.poutre(c.a, 'couleurs', c.dore, c.pt(bout + 0.5, 0, FAITE + 2.4), c.pt(bout + 0.5, 0, FAITE + 5.6), 0.1)
    f.poutre(c.a, 'couleurs', c.dore, c.pt(bout + 0.5, -0.45, FAITE + 5.0), c.pt(bout + 0.5, 0.45, FAITE + 5.0), 0.1)


def fleche(c):
    """Flèche de charpente couverte de plomb : souche à statues, deux étages ajourés à gâbles, aiguille à crochets, croix."""
    a, g, plomb = c.a, c.g, go.ombrer(c.plomb, 0.82)
    x, z = c.xz(FLECHE_U, 0)
    tour_ = math.atan2(c.uz, c.ux) + math.pi / 8

    def anneau(r):
        return go.anneau(x, z, r, 8, tour_)
    etages = ((44.6, 50.6, 2.05, 1.2), (50.6, 55.4, 1.7, 0.95))
    f.prisme(a, 'couleurs', plomb, anneau(2.2), g + 37.5, g + 44.6)
    if not c.detail:
        for y0, y1, r, _ in etages:
            f.prisme(a, 'couleurs', plomb, anneau(r), g + y0, g + y1)
        go.tronc(a, 'couleurs', plomb, anneau(1.35), g + 55.4, anneau(0.08), g + HAUT)
        return
    for y0, y1, r, coeur in etages:
        f.prisme(a, 'couleurs', c.noir, anneau(coeur * 0.6), g + y0, g + y1, False)
        poly = anneau(r)
        for px, pz in poly:
            f.poutre(a, 'couleurs', plomb, (px, g + y0, pz), (px, g + y1, pz), 0.3)
            f.cone(a, 'couleurs', plomb, f.rectangle(px, pz, 0.42, 0.42, tour_), g + y1, (px, g + y1 + 2.6, pz))
        for p, q in zip(poly, poly[1:] + poly[:1]):
            m = nd.Mur(c, p, q)
            m.gable(m.lg / 2, m.lg / 2, y1 - 1.3, 2.4, 0.1, plomb)
            m.barre(plomb, 0, m.lg, y0, y0 + 0.9, 0.12)
        f.dessus(a, 'couleurs', plomb, anneau(r + 0.1), g + y1)
    for k, (sx, sz) in enumerate(go.anneau(0, 0, 1.0, 8, tour_)):
        if k % 2 == 0:                     # statues de la souche
            nd.o.revolution(a, 'couleurs', c.a.rgb(nd.CUIVRE), x + sx * 2.45, z + sz * 2.45,
                            [(0.3, g + 41.6), (0.34, g + 43.0), (0.14, g + 43.5), (0.2, g + 43.8), (0.0, g + 44.1)], 5)
        for i in range(9):
            t = (i + 0.6) / 9
            r = 1.35 - 1.27 * t
            go.crochet(a, plomb, x + sx * r, g + 55.4 + 17.6 * t, z + sz * r, sx, sz, 0.42 - 0.22 * t)
    go.tronc(a, 'couleurs', plomb, anneau(1.35), g + 55.4, anneau(0.08), g + 73.2)
    go.fleuron(a, plomb, x, g + 73.2, z, 0.7)
    go.croix(a, c.dore, x, z, g + 73.4, g + HAUT, 0.55, *c.dir(0, 1)[::2], 0.12)


# ---------- façade ouest, porche, oratoire ----------

def facade(c):
    u0 = AXES[0]
    m = c.face(u0, -DEMI, u0, DEMI)
    axe = m.lg / 2
    f.paroi(c.a, 'calcaire', c.pierre, m.p, m.q, c.g + c.bas, c.g + MURS)
    c.pan(c.pierre, [(u0, -DEMI, MURS), (u0, DEMI, MURS), (u0, 0, FAITE + 0.6)], (-1, 0, 0), 'calcaire')
    c.pan(c.pierre, [(u0 + 0.5, -DEMI, MURS), (u0 + 0.5, DEMI, MURS), (u0 + 0.5, 0, FAITE + 0.6)], (1, 0, 0), 'calcaire')
    m.rose(axe, 24.6, 4.5, 9)
    m.barre(c.claire, 0, m.lg, BASSE + 7.2, BASSE + 7.7, 0.35)
    if c.detail:
        m.balustrade(MURS, 1.2, 0.35, 0.8)
        m.rose(axe, 36.0, 1.5)
        for s in (-1, 1):
            for k in range(1, 5):
                x, y, z = m.pt(axe + s * DEMI * (1 - k / 5), MURS + (FAITE + 0.6 - MURS) * k / 5, 0.1)
                go.crochet(c.a, c.claire, x, y, z, m.ux * s, m.uz * s, 0.5)
    for s in (-1, 1):                      # tourelles d'escalier
        x, z = c.xz(u0 + 0.6, s * (DEMI + 0.4))
        tour_ = math.atan2(c.uz, c.ux) + math.pi / 8
        poly = go.anneau(x, z, 1.55, 8, tour_)
        f.prisme(c.a, 'calcaire', c.pierre, poly, c.g + c.bas, c.g + 38.0)
        if c.detail:
            for y in (BASSE, 21.0, MURS, 38.0):
                f.prisme(c.a, 'couleurs', c.claire, go.anneau(x, z, 1.75, 8, tour_), c.g + y - 0.4, c.g + y)
            for p, q in zip(poly, poly[1:] + poly[:1]):
                pan = nd.Mur(c, p, q)
                pan.fenetre(pan.lg / 2, 0.28, 34.0, 36.2, 0.5, meneau=False, cadre=0)
                pan.gable(pan.lg / 2, pan.lg / 2, 38.0, 1.5, 0.08)
            for sx, sz in go.anneau(0, 0, 1.0, 8, tour_):
                for t in (0.25, 0.5, 0.75):
                    go.crochet(c.a, c.claire, x + sx * 1.35 * (1 - t), c.g + 38.0 + 9.0 * t, z + sz * 1.35 * (1 - t), sx, sz, 0.36)
        f.cone(c.a, 'couleurs', c.claire, go.anneau(x, z, 1.4, 8, tour_), c.g + 38.0, (x, c.g + 47.4, z))
    # Porche : deux étages voûtés, l'entrée des gens du palais en bas, celle du roi en haut
    p0 = u0 - 5.6
    c.boite(p0, u0, -5.4, 5.4, c.bas, 17.2)
    f.dessus(c.a, 'couleurs', c.plomb, c.poly([(p0, -5.4), (u0, -5.4), (u0, 5.4), (p0, 5.4)]), c.g + 17.25)
    avant = c.face(p0, -5.4, p0, 5.4)
    for y0, naissance, montee in ((0.0, 4.4, 2.6), (9.6, 13.2, 2.4)):
        for face in ([avant] if not c.detail else [avant, c.face(p0, 5.4, u0, 5.4), c.face(u0, -5.4, p0, -5.4)]):
            demi = 1.9 if face is avant else 1.5
            face.pan(c.noir, [(*p, 0.05) for p in face.arc(face.lg / 2, demi, y0, naissance, montee, 3)], (0, 0, 1))
            if c.detail:
                go.archivolte(o_abs(face, c), c.claire, face.lg / 2, demi, c.g + y0, c.g + naissance, montee, 2, 0.3)
    if c.detail:
        for face in c.tour(p0, u0, -5.4, 5.4)[:2] + c.tour(p0, u0, -5.4, 5.4)[3:]:
            face.barre(c.claire, 0, face.lg, BASSE - 0.4, BASSE, 0.3)
            face.balustrade(17.2, 1.2, 0.3, 0.8)
        for v in (-5.2, 5.2):
            c.pinacle(p0 + 0.3, v, 17.0, 0.9, 2.2, 6.4)


def o_abs(face, c):
    """La même façade, hauteurs absolues (archivolte de gothique.py)."""
    return nd.o.Face(c.a, face.p, face.q)


def oratoire(c):
    """Petit oratoire ajouté entre deux contreforts, au sud."""
    u0, u1, v1 = AXES[2] + 0.6, AXES[3] - 0.6, DEMI + 2.4
    c.boite(u0, u1, DEMI, v1, c.bas, 10.6)
    m = c.face(u0, v1, u1, v1)
    m.fenetre(m.lg / 2, 1.0, 3.0, 6.0, 1.4)
    m.barre(c.claire, 0, m.lg, 10.1, 10.6, 0.25)
    m.balustrade(10.6, 1.0, 0.2, 0.8)
