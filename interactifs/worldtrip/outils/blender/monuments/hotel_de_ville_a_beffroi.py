"""
Hôtel de ville de Lyon (#863), place des Terreaux : Simon Maupin, 1646-1651, refait par Jules Hardouin-Mansart après l'incendie de 1674, restauré dans les
années 1850.

Façade de onze travées entre deux pavillons à dômes d'ardoise ; au milieu, Henri IV à cheval, en haut-relief dans sa niche, et la tour de l'Horloge derrière.
Étages et travées relevés sur une photographie de face, comparée à une photographie de 1865-1881, à celle de Jules Sylvestre et à la gravure de 1884 (regardées,
non copiées) : même façade. Plan de l'IGN, hauteurs du LiDAR HD. Dessin plausible : sculptures simplifiées, teintes, cours, côtés et façade arrière.

Le cavalier se voit depuis la place : un enfant doit le reconnaître à son cheval. Il est plus clair que le fond de sa niche, et garde ses membres dans la
version détaillée ; l'allégée n'a que sa silhouette. Repère : u vers le dedans (est), v vers le sud, hauteurs depuis la place.
"""
import math

import formes as f
import gothique as go
import ordonnance as o
import pierre_de_lyon as pl
import repere as re
import statue_equestre as se

TEXTURES = pl.TEXTURES
PIERRE, MOULURE, ARDOISE, PLOMB, NICHE, MARBRE, BOIS = '#f6ead1', '#e6d8bc', '#5d6876', '#8a939a', '#b3a283', '#f6f0e2', '#5a4334'
BLEU, BLANC, ROUGE, CADRAN, AIGUILLE = '#2f4a7d', '#eeeae0', '#a8322d', '#3d434c', '#e6d9a8'

DEMI, PAVILLON, MILIEU = 23.9, 12.9, 4.1                    # demi-façade, bord des pavillons, demi-travée du milieu
SOCLE, REZ, ETAGE, ATTIQUE, CORNICHE, HAUT = 1.6, 9.2, 10.4, 19.1, 23.9, 25.1
AXES = (6.05, 10.6, 16.1, 20.7)                             # axes des fenêtres depuis le milieu, des deux côtés
CHEVAL = 20.0                                               # pied du cavalier
TOUR = (3.9, 10.5, 3.3)                                     # u avant, u arrière, demi-largeur
AILES = (11.4, 22.6, 33.2, 102.6)                           # v intérieur et extérieur, u de début et de fin
EGOUT, FAITE = 19.4, 23.8
EST = (102.6, 115.7)


def construire(a):
    c = pl.plan(a, PIERRE, MOULURE)
    c.ardoise, c.plomb, c.niche, c.marbre, c.bois = (a.rgb(x) for x in (ARDOISE, PLOMB, NICHE, MARBRE, BOIS))
    c.bleu, c.blanc, c.rouge, c.cadran, c.aiguille = (a.rgb(x) for x in (BLEU, BLANC, ROUGE, CADRAN, AIGUILLE))
    m = c.face(0.5, -DEMI, 0.5, DEMI)
    facade(c, m)
    corps(c)
    for s in (-1, 1):
        pavillon(c, s)
        aile(c, s)
    porte(c, m)
    henri_iv(c, m)
    tour(c)
    arriere(c)


def mur(c, m, u0, u1, y0, y1):
    f.paroi(c.a, 'calcaire', c.pierre, m.xz(u0), m.xz(u1), c.g + y0, c.g + y1, u0)


def etages(c, m, u0, u1, y1=CORNICHE):
    """Mur, socle et corniches d'un morceau de façade."""
    for bas, haut in ((c.bas, REZ), (REZ, ATTIQUE), (ATTIQUE, y1)) if c.detail else ((c.bas, y1),):
        mur(c, m, u0, u1, bas, haut)
    for bas, haut, e in ((0, SOCLE, 0.15), (REZ - 0.25, REZ + 0.3, 0.45), (ATTIQUE - 1.5, ATTIQUE - 0.7, 0.15), (ATTIQUE - 0.45, ATTIQUE, 0.6), (y1 - 0.7, y1, 0.55)):
        m.barre(c.claire, u0, u1, bas, haut, e)


def travee(c, m, u):
    """Une travée : baie cintrée, grande fenêtre sous un fronton, petite fenêtre de l'attique."""
    if not c.detail:
        for demi, y0, y1 in ((0.85, 2.8, 6.8), (0.8, 10.9, 14.7), (0.7, 19.9, 21.5)):
            pl.vitre(c, m, u, demi, y0, y1)
        return
    pl.croisee(c, m, u, 0.85, 2.8, 6.2, cintre=True)
    m.barre(c.claire, u - 0.18, u + 0.18, 6.95, 7.6, 0.2)
    pl.croisee(c, m, u, 0.8, 10.9, 14.7)
    m.barre(c.claire, u - 1.4, u + 1.4, 15.2, 15.45, 0.4)
    m.pan(c.claire, [(u - 1.45, 15.45, 0.4), (u + 1.45, 15.45, 0.4), (u, 16.35, 0.4)], (0, 0, 1))
    m.pan(go.ombrer(c.claire, 0.7), [(u - 0.95, 15.52, 0.52), (u + 0.95, 15.52, 0.52), (u, 16.1, 0.52)], (0, 0, 1))
    for s in (-1, 1):                                       # lions couchés, simplifiés
        m.barre(c.claire, u + s * 0.95 - 0.35, u + s * 0.95 + 0.35, 16.05, 16.75, 0.25)
    pl.croisee(c, m, u, 0.7, 19.95, 21.0, cintre=True)


def chaine(c, m, u, demi=0.55):
    """Chaîne de bossages : une pierre sur deux, en clair."""
    if c.detail:
        for y0, n in ((SOCLE + 0.2, 7), (REZ + 1.3, 7), (ATTIQUE + 0.3, 4)):
            for k in range(n):
                m.pan(c.claire, [(u - demi, y0 + k, 0.16), (u + demi, y0 + k, 0.16), (u + demi, y0 + k + 0.62, 0.16), (u - demi, y0 + k + 0.62, 0.16)], (0, 0, 1))


def facade(c, m):
    axe = m.lg / 2
    etages(c, m, axe - PAVILLON, axe + PAVILLON)
    for s in (-1, 1):
        for v in AXES[:2]:
            travee(c, m, axe + s * v)
        chaine(c, m, axe + s * 3.3)
        a_, b = sorted((axe + s * MILIEU, axe + s * PAVILLON))
        m.barre(c.claire, a_, b, CORNICHE, HAUT, 0.3, -0.2, False)
        if c.detail:
            n = round((b - a_) / 0.6)
            for k in range(n):
                u = a_ + (b - a_) * (k + 0.5) / n
                if abs(u - axe - s * 8.3) > 0.8:
                    m.pan(c.ombre, [(u - 0.15, CORNICHE + 0.2, 0.4), (u + 0.15, CORNICHE + 0.2, 0.4), (u + 0.15, HAUT - 0.2, 0.4), (u - 0.15, HAUT - 0.2, 0.4)], (0, 0, 1))
            x, z = m.xz(axe + s * 8.3, 0.05)
            o.statue(c.a, c.claire, x, z, c.g + HAUT, 2.9, c.cap(-1, 0), 'plie')
    pl.croisee(c, m, axe, 0.9, 10.9, 14.9)
    m.barre(c.claire, axe - 1.5, axe + 1.5, 15.4, 15.65, 0.45)
    m.pan(c.claire, [(axe - 1.55, 15.65, 0.45), (axe + 1.55, 15.65, 0.45), (axe, 16.6, 0.45)], (0, 0, 1))
    # Balcon de fer du premier étage, d'un pavillon à l'autre
    m.barre(c.claire, axe - PAVILLON, axe + PAVILLON, REZ + 0.1, REZ + 0.35, 1.0)
    if c.detail:
        for h in (0.4, 1.3):
            re.perche(c, c.fer, m.pt(axe - PAVILLON, REZ + h, 0.92), m.pt(axe + PAVILLON, REZ + h, 0.92), 0.04)
        for k in range(53):
            re.perche(c, c.fer, m.pt(axe - PAVILLON + 0.4961 * k, REZ + 0.35, 0.92), m.pt(axe - PAVILLON + 0.4961 * k, REZ + 1.3, 0.92), 0.022)


def corps(c):
    """Dos du corps principal, fond de la cour, et terrasse derrière la balustrade."""
    for p, q in (((33.1, -7.8), (22.3, -7.8)), ((22.3, -7.8), (22.3, 7.7)), ((22.3, 7.7), (33.1, 7.7)), ((33.1, 23.0), (33.1, 7.7)), ((33.1, -7.8), (33.1, -23.0))):
        m = c.face(*q, *p)
        for bas, haut in ((c.bas, 12.0), (12.0, CORNICHE)) if c.detail else ((c.bas, CORNICHE),):
            mur(c, m, 0, m.lg, bas, haut)
        m.barre(c.claire, 0, m.lg, CORNICHE - 0.5, CORNICHE, 0.4)
        for u in re.travees(m, 4.6):
            for y0, y1 in ((2.8, 6.8), (10.9, 14.7), (19.6, 21.4)):
                pl.vitre(c, m, u, 0.8, y0, y1)
    f.dessus(c.a, 'couleurs', c.plomb, c.poly([(0.4, -PAVILLON), (16.7, -PAVILLON), (16.7, PAVILLON), (0.4, PAVILLON)]), c.g + CORNICHE)
    for v0, v1 in ((-23.3, -7.8), (-7.8, 7.7), (7.7, 23.3)):
        u1 = 22.3 if v0 == -7.8 else 33.1
        f.toit_croupe(c.a, 'couleurs', c.ardoise, c.poly([(16.7, v0), (u1, v0), (u1, v1), (16.7, v1)]), c.g + CORNICHE, 1.6)
    for s in (-1, 1):
        m = c.face(33.1, s * 23.3, 16.7, s * 23.3) if s < 0 else c.face(16.7, 23.3, 33.1, 23.3)
        etages(c, m, 0, m.lg)
        for u in re.travees(m, 5.2):
            travee(c, m, u)


def pavillon(c, s):
    v0, v1 = sorted((s * PAVILLON, s * DEMI))
    devant, sud, dos, nord = c.tour(0.0, 16.7, v0, v1)
    dehors, dedans = (sud, nord) if s > 0 else (nord, sud)
    etages(c, devant, 0, devant.lg)
    etages(c, dehors, 0, dehors.lg)
    for m in (dedans, dos):                                 # au-dessus des toits voisins
        mur(c, m, 0, m.lg, CORNICHE - 0.5, CORNICHE + 0.4)
    mur(c, dedans, *((dedans.lg - 0.5, dedans.lg) if s > 0 else (0.0, 0.5)), c.bas, CORNICHE)
    centre = devant.lg / 2
    for v in AXES[2:]:
        travee(c, devant, centre + (v - (PAVILLON + DEMI) / 2) * s)
    for u in re.travees(dehors, 4.2):
        travee(c, dehors, u)
    for m in (devant, dehors):
        for u in (0.6, m.lg - 0.6):
            chaine(c, m, u)
    # Fronton, œil rond, figures assises au pied du dôme
    u0, u1, y = -0.5, devant.lg + 0.5, CORNICHE
    devant.pan(go.ombrer(c.claire, 0.84), [(u0, y, 0.25), (u1, y, 0.25), (centre, y + 2.9, 0.25)], (0, 0, 1))
    devant.pan(go.ombrer(c.claire, 0.7), [(u0, y, -0.9), (u1, y, -0.9), (centre, y + 2.9, -0.9)], (0, 0, -1))
    for k in (-1, 1):
        bord = u1 if k > 0 else u0
        devant.pan(c.claire, [(bord, y, 0.6), (centre, y + 2.9, 0.6), (centre, y + 2.4, 0.6), (bord - k * 1.3, y, 0.6)], (0, 0, 1))
        devant.pan(c.claire, [(bord, y, 0.6), (centre, y + 2.9, 0.6), (centre, y + 2.9, -0.9), (bord, y, -0.9)], (k, 2, 0))
    if c.detail:
        devant.anneau(c.claire, centre, y + 1.15, 0.5, 0.78, 0.32, 10)
        devant.pan(c.verre, [(centre + 0.5 * math.cos(math.pi * k / 5), y + 1.15 + 0.5 * math.sin(math.pi * k / 5), 0.3) for k in range(10)], (0, 0, 1))
        for u, h in ((-4.5, 2.7), (-1.7, 2.9), (1.7, 2.9), (4.5, 2.7)):
            x, z = devant.xz(centre + u, -0.9)
            base = y + 2.9 * (1 - abs(u) / (u1 - centre)) - 0.3
            o.revolution(c.a, 'couleurs', c.claire, x, z, [(r * h, c.g + base + t * h) for r, t in ((0.28, 0), (0.24, 0.35), (0.13, 0.55), (0.17, 0.78), (0.06, 0.84), (0.1, 0.92), (0.0, 1.0))], 5, 0.75, math.atan2(c.uz, c.ux))
    # Dôme carré d'ardoise, méplat, épi ; deux souches de cheminée
    bas = c.poly([(0.9, v0), (16.7, v0), (16.7, v1), (0.9, v1)])
    profil = ((0.0, 0.4), (0.25, 2.6), (1.1, 4.8), (2.5, 6.4), (3.9, 7.1)) if c.detail else ((0.0, 0.4), (1.1, 4.8), (3.9, 7.1))
    for (r0, y0), (r1, y1) in zip(profil, profil[1:]):
        p0, p1 = f.decaler(bas, -r0), f.decaler(bas, -r1)
        for i in range(4):
            j = (i + 1) % 4
            nx, nz = f.exterieure(p0[i], p0[j])
            go.pan(c.a, 'couleurs', go.ombrer(c.ardoise, 1.0 + 0.05 * y0), [(p0[i][0], c.g + y + y0, p0[i][1]), (p0[j][0], c.g + y + y0, p0[j][1]), (p1[j][0], c.g + y + y1, p1[j][1]), (p1[i][0], c.g + y + y1, p1[i][1])], (nx, 0.6, nz))
    f.dessus(c.a, 'couleurs', c.plomb, f.decaler(bas, -3.9), c.g + y + 7.1)
    x, z = c.xz(8.8, (v0 + v1) / 2)
    o.revolution(c.a, 'couleurs', c.claire, x, z, [(0.5, c.g + y + 7.1), (0.3, c.g + y + 8.0), (0.5, c.g + y + 8.6), (0.12, c.g + y + 9.2), (0.0, c.g + y + 10.0)], 6 if c.detail else 4)
    for u in (3.4, 9.6):
        c.boite(u, u + 1.5, s * 12.0 - 0.5, s * 12.0 + 0.5, CORNICHE, 32.6, 'couleurs', c.pierre)
        c.boite(u - 0.15, u + 1.65, s * 12.0 - 0.65, s * 12.0 + 0.65, 31.9, 32.3, 'couleurs', c.claire)


def porte(c, m):
    """Avant-corps du milieu, porche à deux colonnes, perron."""
    axe = m.lg / 2
    for s in (-1, 1):
        m.pile(*sorted((axe + s * 2.9, axe + s * MILIEU)), c.bas, REZ - 0.25, 0.45)
    m.pan(c.ombre, [(axe - 2.0, SOCLE, 0.05), (axe + 2.0, SOCLE, 0.05), (axe + 2.0, 7.9, 0.05), (axe - 2.0, 7.9, 0.05)], (0, 0, 1))
    m.pan(c.bois, [(axe - 1.25, SOCLE, 0.09), (axe + 1.25, SOCLE, 0.09), (axe + 1.25, 6.2, 0.09), (axe - 1.25, 6.2, 0.09)], (0, 0, 1))
    m.barre(c.claire, axe - 3.3, axe + 3.3, 7.9, 8.9, 1.0)
    for s in (-1, 1):
        x, z = m.xz(axe + s * 2.45, 0.6)
        if c.detail:
            o.colonne(c.a, c.claire, x, z, c.g + SOCLE, c.g + 7.9, 0.36, m.angle, False, 9)
            m.pan(go.ombrer(c.bois, 0.6), [(axe + 0.02 * s - 0.03, SOCLE, 0.12), (axe + 0.02 * s + 0.03, SOCLE, 0.12), (axe + 0.02 * s + 0.03, 6.2, 0.12), (axe + 0.02 * s - 0.03, 6.2, 0.12)], (0, 0, 1))
        else:
            f.prisme(c.a, 'couleurs', c.claire, f.cercle(x, z, 0.38, 4), c.g + SOCLE, c.g + 7.9, False)
    n = 9 if c.detail else 3
    for k in range(n):
        y0, y1, d = SOCLE * k / n if k else c.bas, SOCLE * (k + 1) / n, 2.9 * (1 - k / n)
        u0 = 0.5 - 1.3 - d
        demi = 3.4 + d
        c.boite(u0, 0.5, -demi, demi, y0, y1, 'couleurs', go.ombrer(c.claire, 0.92 + 0.02 * (k % 2)), couvrir=True)


class Relief:
    """Atelier du cavalier : la statue équestre, dessinée au sol, est posée debout contre le mur, aplatie et mise à l'échelle."""

    def __init__(self, c, m, u, y, echelle, epais):
        self.c, self.m, self.u, self.y, self.echelle, self.epais = c, m, u, y, echelle, epais
        self.a, self.detail, self.g = self, c.detail, 0.0
        self.bronze, self.relief = c.marbre, go.ombrer(c.marbre, 0.78)

    def pt(self, u, v, y):
        return u, y - se.SOCLE, v

    def dir(self, du, dv, dy=0.0):
        return du, dy, dv

    def pan(self, couleur, points, dehors):
        go.pan(self, 'couleurs', couleur, [self.pt(*p) for p in points], self.dir(*dehors))

    def ajouter(self, matiere, couleur, sommets, faces, uvs=None):
        k = self.echelle
        self.c.a.ajouter(matiere, couleur, [self.m.pt(self.u + x * k, self.y + y * k, 0.75 + z * k * self.epais) for x, y, z in sommets], faces, uvs)


def henri_iv(c, m):
    """Niche en plein cintre qui dépasse la corniche, cavalier en haut-relief, deux atlantes, armes au sommet."""
    axe = m.lg / 2
    naissance, rayon = 23.3, 3.05
    n = 10 if c.detail else 6
    arc = [(axe + rayon * math.cos(math.pi * k / n), naissance + rayon * 0.92 * math.sin(math.pi * k / n)) for k in range(n + 1)]
    grand = [(axe + (x - axe) * 1.27, naissance + (y - naissance) * 1.27) for x, y in arc]
    m.pan(c.niche, [(axe - rayon, ATTIQUE + 0.5, 0.12), (axe + rayon, ATTIQUE + 0.5, 0.12)] + [(*p, 0.12) for p in arc], (0, 0, 1))
    m.pan(go.ombrer(c.pierre, 0.8), [(axe - MILIEU, CORNICHE, -0.5), (axe + MILIEU, CORNICHE, -0.5)] + [(*p, -0.5) for p in grand], (0, 0, -1))
    m.ruban(c.claire, arc[::-1], grand[::-1], 0.8)
    for (x0, y0), (x1, y1) in zip(arc, arc[1:]):            # intrados, puis dessus de l'arc
        m.pan(go.ombrer(c.claire, 0.75), [(x0, y0, 0.12), (x1, y1, 0.12), (x1, y1, 0.8), (x0, y0, 0.8)], (axe - (x0 + x1) / 2, naissance - (y0 + y1) / 2, 0))
    for (x0, y0), (x1, y1) in zip(grand, grand[1:]):
        m.pan(c.claire, [(x0, y0, -0.5), (x1, y1, -0.5), (x1, y1, 0.8), (x0, y0, 0.8)], ((x0 + x1) / 2 - axe, (y0 + y1) / 2 - naissance + 0.1, 0))
    for s in (-1, 1):
        m.pile(*sorted((axe + s * rayon, axe + s * (MILIEU - 0.15))), ATTIQUE, naissance, 0.45)
        m.barre(c.claire, *sorted((axe + s * (rayon - 0.05), axe + s * (MILIEU + 0.15))), naissance - 0.35, naissance + 0.35, 0.95)
        if c.detail:
            x, z = m.xz(axe + s * 3.5, 0.62)
            o.statue(c.a, c.claire, x, z, c.g + ATTIQUE + 0.5, 3.3, c.cap(-1, 0), 'plie')
    m.barre(c.claire, axe - rayon, axe + rayon, ATTIQUE, CHEVAL - 0.05, 0.95)
    if c.detail:
        r = Relief(c, m, axe - 0.1, CHEVAL, 1.22, 0.55)
        se.cheval(r)
        se.cavalier(r)
        for k in range(4):                                  # anges et écu couronné, au-dessus de l'arc
            s = 1 if k % 2 else -1
            p, q = ((s * 2.7, 27.0), (s * 1.3, 27.9)) if k < 2 else ((s * 1.3, 27.9), (s * 1.1, 28.9))
            o.membre(c.a, c.claire, m.pt(axe + p[0], p[1], 0.2), m.pt(axe + q[0], q[1], 0.3), 0.4 if k < 2 else 0.3, 0.3 if k < 2 else 0.2, 6)
    else:
        for points in (((-1.95, 1.6), (-1.5, 2.9), (1.2, 2.7), (1.4, 1.9), (1.0, 1.5), (-1.0, 1.5)), ((0.9, 2.2), (1.3, 2.2), (2.4, 3.3), (2.0, 4.0), (1.6, 3.9)), ((-0.5, 2.7), (0.5, 2.7), (0.35, 4.4), (0.2, 5.0), (-0.2, 5.0), (-0.45, 4.4)),
                       ((-1.6, 0.1), (-1.2, 0.1), (-0.8, 1.8), (-1.6, 1.8)), ((0.8, 0.1), (1.2, 0.1), (1.3, 1.8), (0.7, 1.8)), ((1.0, 1.9), (1.2, 1.5), (2.0, 1.2), (2.0, 1.6))):
            m.pan(c.marbre, [(axe - 0.1 + x, CHEVAL + y, 0.7) for x, y in points], (0, 0, 1))
    m.pan(c.claire, [(axe + 1.05 * math.cos(math.pi * k / 4), 28.5 + 1.35 * math.sin(math.pi * k / 4), 0.5) for k in range(8)], (0, 0, 1))
    m.pan(go.ombrer(c.claire, 0.72), [(axe + 0.7 * math.cos(math.pi * k / 4), 28.5 + 0.95 * math.sin(math.pi * k / 4), 0.54) for k in range(8)], (0, 0, 1))
    m.pan(go.ombrer(c.claire, 0.8), [(axe + 1.05 * math.cos(math.pi * k / 4), 28.5 + 1.35 * math.sin(math.pi * k / 4), 0.1) for k in range(8)], (0, 0, -1))
    m.barre(c.claire, axe - 0.55, axe + 0.55, 29.75, 30.3, 0.55)


def tour(c):
    """Tour de l'Horloge : étage des abat-sons, cadran sous un fronton cintré, lanterne ronde, dôme de plomb, drapeau."""
    u0, u1, demi = TOUR
    g = c.g
    for m in c.tour(u0, u1, -demi, demi):
        mur(c, m, 0, m.lg, CORNICHE, 37.6)
        u = m.lg / 2
        for s in (-1, 1) if c.detail else ():               # pilastres des angles
            m.barre(c.claire, u + s * (u - 0.45) - 0.45, u + s * (u - 0.45) + 0.45, CORNICHE, 36.6, 0.25)
        for y0, y1, e in ((32.0, 32.4, 0.35), (36.6, 37.0, 0.35), (37.2, 37.9, 0.7)):
            m.barre(c.claire, 0, m.lg, y0, y1, e)
        m.pan(c.ombre, [(u - 0.95, 26.5, 0.05), (u + 0.95, 26.5, 0.05), (u + 0.95, 31.3, 0.05), (u - 0.95, 31.3, 0.05)], (0, 0, 1))
        n = 16 if c.detail else 8
        m.pan(c.cadran, [(u + 1.55 * math.cos(2 * math.pi * k / n), 34.5 + 1.55 * math.sin(2 * math.pi * k / n), 0.3) for k in range(n)], (0, 0, 1))
        if not c.detail:
            continue
        for k in range(7):                                  # abat-sons
            m.pan(c.pierre, [(u - 0.9, 26.8 + 0.62 * k, 0.08), (u + 0.9, 26.8 + 0.62 * k, 0.08), (u + 0.9, 27.1 + 0.62 * k, 0.08), (u - 0.9, 27.1 + 0.62 * k, 0.08)], (0, 0, 1))
        m.anneau(c.claire, u, 34.5, 1.5, 1.95, 0.36, 16)
        if m.nx * c.ux + m.nz * c.uz < -0.9:                # heures et aiguilles vers la place : dix heures et demie
            for k in range(12):
                t = math.pi * k / 6
                cu, cy = math.cos(t), math.sin(t)
                m.pan(c.aiguille, [(u + cu * r - cy * w, 34.5 + cy * r + cu * w, 0.34) for r, w in ((1.12, -0.05), (1.4, -0.05), (1.4, 0.05), (1.12, 0.05))], (0, 0, 1))
            for t, lg, w in ((math.radians(90 - 315), 0.75, 0.09), (math.radians(-90), 1.1, 0.06)):
                cu, cy = math.cos(t), math.sin(t)
                m.pan(c.aiguille, [(u - cy * w, 34.5 + cu * w, 0.36), (u + cy * w, 34.5 - cu * w, 0.36), (u + cu * lg, 34.5 + cy * lg, 0.36)], (0, 0, 1))
        m.pan(c.claire, [(u - 1.7, 37.9, 0.45), (u + 1.7, 37.9, 0.45), (u + 1.1, 38.8, 0.45), (u, 39.2, 0.45), (u - 1.1, 38.8, 0.45)], (0, 0, 1))
        m.pan(c.noir, [(u + 0.5 * math.cos(math.pi * k / 4), 40.5 + 0.5 * math.sin(math.pi * k / 4), -0.25) for k in range(8)], (0, 0, 1))
        m.anneau(c.claire, u, 40.5, 0.5, 0.85, -0.22, 8)
    mu, n = (u0 + u1) / 2, 12 if c.detail else 8
    x, z = c.xz(mu, 0)
    f.dessus(c.a, 'couleurs', c.claire, c.poly([(u0, -demi), (u1, -demi), (u1, demi), (u0, demi)]), g + 37.9)
    if c.detail:
        for s in (-1, 1):
            for w in (-1, 1):
                px, pz = c.xz(mu + s * 2.75, w * 2.75)
                o.vase(c.a, c.claire, px, pz, g + 37.9, 1.9)
    o.revolution(c.a, 'couleurs', c.pierre, x, z, [(3.05, g + 37.9), (3.05, g + 42.0), (3.5, g + 42.3), (3.5, g + 42.7), (3.15, g + 42.75)], n)
    o.revolution(c.a, 'couleurs', c.plomb, x, z, [(3.15, g + 42.7), (3.05, g + 44.2), (2.45, g + 45.9), (1.5, g + 47.1), (0.5, g + 47.6)], n)
    o.revolution(c.a, 'couleurs', c.claire, x, z, [(0.5, g + 47.5), (0.35, g + 48.0), (0.55, g + 48.5), (0.35, g + 49.0), (0.0, g + 49.1)], 6)
    f.poutre(c.a, 'couleurs', c.fer, (x, g + 49.0, z), (x, g + 52.2, z), 0.1)
    for k, couleur in enumerate((c.bleu, c.blanc, c.rouge)):    # drapeau, poussé vers le sud
        for sens in (1, -1):
            c.pan(couleur, [(mu, 0.06 + 0.62 * k, 50.9), (mu, 0.68 + 0.62 * k, 50.9), (mu, 0.68 + 0.62 * k, 52.1), (mu, 0.06 + 0.62 * k, 52.1)], (sens, 0, 0))


def aile(c, s):
    """Aile longue sur la rue et sur la cour."""
    v0, v1, u0, u1 = AILES
    rue = c.face(u0, v1, u1, v1) if s > 0 else c.face(u1, -v1, u0, -v1)
    cour = c.face(u1, v0, u0, v0) if s > 0 else c.face(u0, -v0, u1, -v0)
    for m in (rue, cour):
        for bas, haut in ((c.bas, REZ), (REZ, EGOUT)) if c.detail else ((c.bas, EGOUT),):
            mur(c, m, 0, m.lg, bas, haut)
        for y0, y1, e in ((REZ - 0.25, REZ + 0.3, 0.3), (EGOUT - 0.6, EGOUT, 0.5))[0 if c.detail else 1:]:
            m.barre(c.claire, 0, m.lg, y0, y1, e)
        for u in re.travees(m, 5.0):
            for demi, y0, y1 in ((0.85, 2.6, 6.8), (0.8, 10.9, 14.6), (0.6, 16.4, 17.9))[:3 if c.detail or m is rue else 0]:
                (pl.croisee if c.detail and m is rue and y0 > 10 else pl.vitre)(c, m, u, demi, y0, y1)
    bas = [(u0, s * v0), (u1, s * v0), (u1, s * v1), (u0, s * v1)]
    f.toit_croupe(c.a, 'couleurs', c.ardoise, c.poly(bas), c.g + EGOUT, FAITE - EGOUT, 0.4)


def arriere(c):
    """Corps qui sépare les deux cours ; au bout, deux pavillons et un portique bas ouvert sur la place de la Comédie."""
    for m in c.tour(76.3, 82.6, -11.4, 11.4):
        mur(c, m, 0, m.lg, c.bas, EGOUT - 1.0)
        for u in re.travees(m, 4.6):
            m.pan(c.ombre, [(*p, 0.05) for p in m.arc(u, 1.3, 0.1, 4.6, 1.3, 2)], (0, 0, 1))
            pl.vitre(c, m, u, 0.8, 10.6, 14.4)
    f.toit_croupe(c.a, 'couleurs', c.ardoise, c.poly([(76.3, -11.4), (82.6, -11.4), (82.6, 11.4), (76.3, 11.4)]), c.g + EGOUT - 1.0, 2.4, 0.3)
    u0, u1 = EST
    for s in (-1, 1):
        a_, b = sorted((s * 10.3, s * 22.6))
        for m in c.tour(u0, u1, a_, b):
            mur(c, m, 0, m.lg, c.bas, CORNICHE)
            for y0, y1, e in ((REZ - 0.25, REZ + 0.3, 0.4), (CORNICHE - 0.7, CORNICHE, 0.6))[0 if c.detail else 1:]:
                m.barre(c.claire, 0, m.lg, y0, y1, e)
            for u in re.travees(m, 4.2):
                for demi, y0, y1 in ((0.85, 2.6, 6.8), (0.8, 10.9, 14.7), (0.7, 18.8, 20.8))[:3 if c.detail else 2]:
                    (pl.croisee if c.detail and y0 > 10 else pl.vitre)(c, m, u, demi, y0, y1)
        f.toit_croupe(c.a, 'couleurs', c.ardoise, c.poly([(u0, a_), (u1, a_), (u1, b), (u0, b)]), c.g + CORNICHE, 5.2, 0.3)
    for m in (c.face(113.4, 10.3, 113.4, -10.3), c.face(105.4, -10.3, 105.4, 10.3)):
        mur(c, m, 0, m.lg, c.bas, 9.8)
        m.barre(c.claire, 0, m.lg, 8.9, 9.8, 0.4)
        for u in re.travees(m, 4.1) if c.detail or m.nx * c.ux + m.nz * c.uz > 0 else ():
            m.pan(c.ombre, [(*p, 0.05) for p in m.arc(u, 1.35, 0.1, 5.2, 1.35, 2)], (0, 0, 1))
    f.dessus(c.a, 'couleurs', go.ombrer(c.claire, 0.85), c.poly([(105.4, -10.3), (113.4, -10.3), (113.4, 10.3), (105.4, 10.3)]), c.g + 9.8)
