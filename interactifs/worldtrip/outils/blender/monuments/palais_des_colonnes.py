"""
L'ancien palais de justice de Lyon (#861), Louis-Pierre Baltard, 1835-1847 : au bord du quai, vingt-quatre colonnes corinthiennes en une seule ligne.

COLONNES vaut 24 et rien d'autre du portique ne ressemble à une colonne : le joueur les compte. Les deux versions en ont le même nombre (testé).

Emprise du portique et du corps, cours comprises : IGN. Étages : photographies de face, l'une d'aujourd'hui et l'une de la fin du XIXe siècle (regardées, non
copiées), la largeur de l'IGN servant d'échelle. Dessin plausible : fenêtres sur les rues, toits, portes, grille du perron.

Repère : u depuis le devant des colonnes vers le fond, v vers le nord.
"""
import math

import formes as f
import gothique as go
import ordonnance as o
import pierre_de_lyon as pl
import repere as re

TEXTURES = pl.TEXTURES
PIERRE, MOULURE, TUILE, BOIS = '#fff8e8', '#e2d9c6', '#a98a72', '#4a4038'

COLONNES = 24
DEMI, FOND = 37.6, 7.0                              # portique : demi-longueur, mur du fond
PREMIERE = DEMI - 1.1                               # v de la dernière colonne
SOCLE, CHAPITEAU, ENTABLEMENT, CORNICHE, ATTIQUE = 4.4, 16.5, 18.4, 19.2, 22.6
NORD, SUD, ARRIERE, CORPS = 42.4, -43.4, 50.6, 18.3
PERRON, LARGE, BORNE = 5.5, 8.6, 11.0               # avancée, demi-largeur des marches et bornes comprises
# Ailes autour de quatre cours, d'après l'emprise de l'IGN : (u0, u1, v0, v1)
AILES = ((7.0, 14.3, 17.2, 42.4), (23.6, 34.1, 17.2, 42.4), (43.3, 50.6, 17.2, 42.4), (14.3, 43.3, 32.3, 42.4),
         (7.0, 14.2, -43.4, -18.3), (23.5, 34.0, -43.4, -18.3), (43.1, 50.6, -43.4, -18.3), (14.2, 43.1, -43.4, -33.3))


def axes():
    pas = 2 * PREMIERE / (COLONNES - 1)
    return [-PREMIERE + pas * k for k in range(COLONNES)]


def construire(a):
    c = pl.plan(a, PIERRE, MOULURE)
    c.tuile, c.bois = a.rgb(TUILE), a.rgb(BOIS)
    corps(c)
    socle(c)
    fond(c)
    for v in axes():
        colonne(c, 1.15, v)
    entablement(c)
    perron(c)


def colonne(c, u, v):
    """Colonne cannelée : base, fût à arêtes vives, chapiteau à deux rangs de feuilles, tailloir. Allégée : un fût à six pans et son chapiteau."""
    x, z = c.xz(u, v)
    r, y0, y1 = 0.62, c.g + SOCLE, c.g + CHAPITEAU
    haut = y1 - 1.45
    tour = math.atan2(c.uz, c.ux)
    if not c.detail:
        for y, y_, r0, r1 in ((y0, haut, r, 0.54), (haut, y1, 0.6, 0.92)):
            go.tronc(c.a, 'couleurs', c.pierre if r0 == r else c.claire, go.anneau(x, z, r0, 5, tour), y, go.anneau(x, z, r1, 5, tour), y_)
        return
    f.boite(c.a, 'couleurs', c.claire, x, z, 1.72, 1.72, y0, y0 + 0.28, tour)
    o.revolution(c.a, 'couleurs', c.claire, x, z, [(0.84, y0 + 0.28), (0.82, y0 + 0.48), (r, y0 + 0.62)], 10)
    n = 16
    bas, sommet = ([(x + r_ * k_ * math.cos(2 * math.pi * k / n), z + r_ * k_ * math.sin(2 * math.pi * k / n)) for k in range(n) for k_ in ((1.0, 0.88)[k % 2],)]
                   for r_ in (r, 0.54))
    for i in range(n):
        j = (i + 1) % n
        teinte = c.pierre if i % 2 else go.ombrer(c.pierre, 0.84)
        c.a.ajouter('couleurs', teinte, [(bas[i][0], y0 + 0.62, bas[i][1]), (sommet[i][0], haut, sommet[i][1]), (sommet[j][0], haut, sommet[j][1]), (bas[j][0], y0 + 0.62, bas[j][1])],
                    [(0, 1, 2, 3)], None)
    o.revolution(c.a, 'couleurs', c.claire, x, z, [(0.56, haut), (0.8, haut + 0.55), (0.62, haut + 0.6), (0.92, haut + 1.15), (0.7, haut + 1.2)], 8)
    f.boite(c.a, 'couleurs', c.claire, x, z, 1.72, 1.72, y1 - 0.25, y1, tour)


def socle(c):
    devant, nord, _, sud = c.tour(0, FOND, -DEMI, DEMI)
    for m in (devant, nord, sud):
        for y0, y1 in ((c.bas, 1.4), (1.4, SOCLE)) if c.detail else ((c.bas, SOCLE),):
            f.paroi(c.a, 'calcaire', c.pierre, m.p, m.q, c.g + y0, c.g + y1)
        m.barre(c.claire, -0.1, m.lg + 0.1, c.bas, 0.55, 0.2)
        m.barre(c.claire, -0.15, m.lg + 0.15, SOCLE - 0.4, SOCLE, 0.25)
    f.dessus(c.a, 'couleurs', go.ombrer(c.claire, 0.9), c.poly([(0, -DEMI), (FOND, -DEMI), (FOND, DEMI), (0, DEMI)]), c.g + SOCLE)


def fond(c):
    """Mur derrière les colonnes : une petite fenêtre par entrecolonnement, la haute porte grillée au milieu. Aucun pilastre, pour ne pas tromper le compte."""
    m = c.face(FOND, -DEMI, FOND, DEMI)
    sombre = go.ombrer(c.pierre, 0.86)
    for y0, y1 in ((SOCLE, 10.0), (10.0, ENTABLEMENT)) if c.detail else ((SOCLE, ENTABLEMENT),):
        f.paroi(c.a, 'calcaire', sombre, m.p, m.q, c.g + y0, c.g + y1)
    places = axes()
    for k, (v0, v1) in enumerate(zip(places, places[1:])):
        u = (v0 + v1) / 2 + DEMI
        if 10 <= k <= 12:
            m.pan(c.noir, [(u - 1.25, SOCLE, 0.24), (u + 1.25, SOCLE, 0.24), (u + 1.25, 13.2, 0.24), (u - 1.25, 13.2, 0.24)], (0, 0, 1))
            if c.detail:
                for x in (-0.95, -0.32, 0.32, 0.95):
                    m.pan(c.bois, [(u + x - 0.06, SOCLE, 0.36), (u + x + 0.06, SOCLE, 0.36), (u + x + 0.06, 13.1, 0.36), (u + x - 0.06, 13.1, 0.36)], (0, 0, 1))
                for y in (7.4, 10.2):
                    m.pan(c.bois, [(u - 1.2, y, 0.36), (u + 1.2, y, 0.36), (u + 1.2, y + 0.16, 0.36), (u - 1.2, y + 0.16, 0.36)], (0, 0, 1))
        elif c.detail:
            re.croisee(c, m, u, 0.62, SOCLE + 1.3, SOCLE + 3.8)
        else:
            m.pan(c.verre, [(u - 0.62, SOCLE + 1.3, 0.24), (u + 0.62, SOCLE + 1.3, 0.24), (u + 0.62, SOCLE + 3.8, 0.24), (u - 0.62, SOCLE + 3.8, 0.24)], (0, 0, 1))
    if c.detail:
        m.barre(c.claire, 0, 2 * DEMI, 9.3, 9.55, 0.15)
        for s in (-1, 1):                                   # garde-corps de fer aux deux bouts et entre les colonnes
            for h in (0.5, 1.0):
                re.perche(c, c.fer, c.pt(1.2, s * (DEMI - 0.3), SOCLE + h), c.pt(FOND, s * (DEMI - 0.3), SOCLE + h), 0.04)
        for v0, v1 in zip(places, places[1:]):
            if abs(v0 + v1) / 2 > LARGE:
                re.perche(c, c.fer, c.pt(1.15, v0 + 0.55, SOCLE + 1.0), c.pt(1.15, v1 - 0.55, SOCLE + 1.0), 0.04)
                for a_, b in ((0.1, 1.0), (1.0, 0.1)):
                    re.perche(c, c.fer, c.pt(1.15, v0 + 0.6, SOCLE + a_), c.pt(1.15, v1 - 0.6, SOCLE + b), 0.03)


def entablement(c):
    faces = c.tour(0.45, FOND, -DEMI + 0.3, DEMI - 0.3)
    for m in (faces[0], faces[1], faces[3]):
        m.pile(0, m.lg, CHAPITEAU, ENTABLEMENT, 0.0)
        m.barre(c.claire, 0, m.lg, CHAPITEAU + 0.75, CHAPITEAU + 0.9, 0.12)
        m.barre(c.claire, -0.6, m.lg + 0.6, ENTABLEMENT, ENTABLEMENT + 0.35, 0.6)
        m.barre(c.claire, -1.1, m.lg + 1.1, ENTABLEMENT + 0.35, CORNICHE, 1.15)
    m = faces[0]
    # Plafond du portique : poutres d'une colonne au mur
    c.pan(go.ombrer(c.claire, 0.66), [(0.45, -DEMI, CHAPITEAU + 0.45), (0.45, DEMI, CHAPITEAU + 0.45), (FOND, DEMI, CHAPITEAU + 0.45), (FOND, -DEMI, CHAPITEAU + 0.45)], (0, 0, -1))
    c.pan(c.ombre, [(1.6, -DEMI, CHAPITEAU), (1.6, DEMI, CHAPITEAU), (1.6, DEMI, CHAPITEAU + 0.45), (1.6, -DEMI, CHAPITEAU + 0.45)], (1, 0, 0))
    c.pan(go.ombrer(c.claire, 0.7), [(0.45, -DEMI + 0.3, CHAPITEAU), (0.45, DEMI - 0.3, CHAPITEAU), (1.6, DEMI - 0.3, CHAPITEAU), (1.6, -DEMI + 0.3, CHAPITEAU)], (0, 0, -1))
    if c.detail:
        for v in axes():
            for s in (-1, 1):
                c.pan(c.ombre, [(1.6, v + s * 0.4, CHAPITEAU), (FOND, v + s * 0.4, CHAPITEAU), (FOND, v + s * 0.4, CHAPITEAU + 0.45), (1.6, v + s * 0.4, CHAPITEAU + 0.45)], (0, s, 0))
            c.pan(go.ombrer(c.claire, 0.75), [(1.6, v - 0.4, CHAPITEAU), (1.6, v + 0.4, CHAPITEAU), (FOND, v + 0.4, CHAPITEAU), (FOND, v - 0.4, CHAPITEAU)], (0, 0, -1))
        for k in range(42):                                 # modillons sous la corniche
            u = (k + 0.5) * m.lg / 42
            m.pan(c.ombre, [(u - 0.28, ENTABLEMENT + 0.08, 0.63), (u + 0.28, ENTABLEMENT + 0.08, 0.63), (u + 0.28, ENTABLEMENT + 0.32, 0.63), (u - 0.28, ENTABLEMENT + 0.32, 0.63)], (0, 0, 1))
    # Attique, ses panneaux et ses antéfixes
    attique = c.tour(0.9, 9.0, -DEMI + 0.5, DEMI - 0.5)
    for m in attique:
        f.paroi(c.a, 'calcaire', c.pierre, m.p, m.q, c.g + CORNICHE - 0.02, c.g + ATTIQUE)
    f.dessus(c.a, 'couleurs', go.ombrer(c.claire, 0.8), c.poly([(0.9, -DEMI + 0.5), (9.0, -DEMI + 0.5), (9.0, DEMI - 0.5), (0.9, DEMI - 0.5)]), c.g + ATTIQUE)
    f.dessus(c.a, 'couleurs', go.ombrer(c.claire, 0.85), c.poly([(0.45, -DEMI + 0.3), (FOND, -DEMI + 0.3), (FOND, DEMI - 0.3), (0.45, DEMI - 0.3)]), c.g + CORNICHE - 0.02)
    m = attique[0]
    for m_ in (attique[0], attique[1], attique[3]):
        m_.barre(c.claire, -0.15, m_.lg + 0.15, ATTIQUE - 0.45, ATTIQUE, 0.25)
    if c.detail:
        for v in axes():
            u = min(max(v + DEMI - 0.5, 0.3), m.lg - 0.3)
            m.barre(c.claire, u - 0.3, u + 0.3, CORNICHE + 0.1, ATTIQUE - 0.45, 0.14)
            m.pan(c.claire, [(u - 0.36, ATTIQUE, 0.2), (u + 0.36, ATTIQUE, 0.2), (u + 0.3, ATTIQUE + 0.4, 0.2), (u, ATTIQUE + 0.66, 0.2), (u - 0.3, ATTIQUE + 0.4, 0.2)], (0, 0, 1))
            m.pan(c.claire, [(u - 0.36, ATTIQUE, 0.2), (u + 0.36, ATTIQUE, 0.2), (u, ATTIQUE + 0.5, -0.3)], (0, 0.5, -1))


def perron(c):
    marches = 14 if c.detail else 4
    for k in range(marches):
        y0, y1 = SOCLE * k / marches, SOCLE * (k + 1) / marches
        u0, u1 = -PERRON + (PERRON - 0.3) * k / marches, -PERRON + (PERRON - 0.3) * (k + 1) / marches
        c.pan(c.pierre, [(u0, -LARGE, y0 if k else c.bas), (u0, LARGE, y0 if k else c.bas), (u0, LARGE, y1), (u0, -LARGE, y1)], (-1, 0, 0))
        c.pan(c.claire, [(u0, -LARGE, y1), (u0, LARGE, y1), (u1 if k < marches - 1 else 0.0, LARGE, y1), (u1 if k < marches - 1 else 0.0, -LARGE, y1)], (0, 0, 1))
    for s in (-1, 1):
        v0, v1 = sorted((s * LARGE, s * BORNE))
        c.boite(-PERRON + 1.0, 0, v0, v1, c.bas, SOCLE)
        c.boite(-PERRON + 0.85, 0, v0 - 0.15, v1 + 0.15, SOCLE - 0.35, SOCLE + 0.02, 'couleurs', c.claire)
        c.boite(-PERRON, -PERRON + 1.0, v0, v1, c.bas, 1.5)
    # Grille au pied des marches
    if c.detail:
        for h in (0.25, 1.55):
            re.perche(c, c.fer, c.pt(-PERRON - 0.25, -LARGE, h), c.pt(-PERRON - 0.25, LARGE, h), 0.045)
        n = 44
        for k in range(n + 1):
            v = -LARGE + 2 * LARGE * k / n
            re.perche(c, c.fer, c.pt(-PERRON - 0.25, v, 0.0), c.pt(-PERRON - 0.25, v, 1.9 if k % 11 == 0 else 1.7), 0.07 if k % 11 == 0 else 0.028)


def corps(c):
    """Grande salle au milieu, ailes autour des cours ; deux rangs de fenêtres sur les rues."""
    c.boite(FOND, ARRIERE, -18.3, 17.2, c.bas, 19.4, couvrir=False)
    milieu = (-18.3 + 17.2) / 2
    for s in (-1, 1):
        bord = 17.2 if s > 0 else -18.3
        c.pan(c.tuile, [(FOND, bord, 19.4), (ARRIERE, bord, 19.4), (ARRIERE, milieu, 22.3), (FOND, milieu, 22.3)], (0, s, 3))
    c.pan(c.pierre, [(ARRIERE, -18.3, 19.4), (ARRIERE, 17.2, 19.4), (ARRIERE, milieu, 22.3)], (1, 0, 0))
    for u0, u1, v0, v1 in AILES:
        rect = [c.xz(*p) for p in ((u0, v0), (u1, v0), (u1, v1), (u0, v1))]
        for m in c.tour(u0, u1, v0, v1):
            f.paroi(c.a, 'calcaire', c.pierre, m.p, m.q, c.g + c.bas, c.g + CORPS)
        f.toit_croupe(c.a, 'couleurs', c.tuile, f.orienter(rect), c.g + CORPS, 1.9, 0.0)
    for v0, v1 in ((17.2, 32.3), (-33.3, -18.3)):           # sol des cours
        f.dessus(c.a, 'couleurs', c.ombre, c.poly([(14.2, v0), (43.3, v0), (43.3, v1), (14.2, v1)]), c.g + 0.3)
    rues = [c.face(FOND, NORD, ARRIERE, NORD), c.face(ARRIERE, SUD, FOND, SUD)]
    bouts = [c.face(FOND, DEMI, FOND, NORD), c.face(FOND, SUD, FOND, -DEMI)]
    for m in rues + bouts:
        m.barre(c.claire, -0.1, m.lg + 0.1, c.bas, 0.9, 0.18)
        m.barre(c.claire, -0.1, m.lg + 0.1, SOCLE - 0.35, SOCLE, 0.2)
        m.barre(c.claire, -0.2, m.lg + 0.2, CORPS - 0.6, CORPS, 0.5)
    for m in rues:
        for u in re.travees(m, 4.4):
            for y0, y1 in ((SOCLE + 1.0, SOCLE + 4.0), (SOCLE + 7.0, SOCLE + 10.0)):
                if c.detail:
                    re.croisee(c, m, u, 0.72, y0, y1)
                else:
                    re.vitre(c, m, u, 0.72, y0, y1)
    for m in bouts:
        u = m.lg / 2
        if c.detail:
            re.croisee(c, m, u, 0.75, SOCLE + 1.2, SOCLE + 3.9)
            m.pan(c.claire, [(u - 1.4, SOCLE + 4.6, 0.3), (u + 1.4, SOCLE + 4.6, 0.3), (u, SOCLE + 5.4, 0.3)], (0, 0, 1))
            m.barre(c.claire, u - 1.4, u + 1.4, SOCLE + 4.3, SOCLE + 4.6, 0.3)
        else:
            re.vitre(c, m, u, 0.75, SOCLE + 1.2, SOCLE + 3.9)
