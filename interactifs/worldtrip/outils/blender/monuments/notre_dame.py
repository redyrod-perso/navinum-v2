"""
Notre-Dame de Paris, juillet 1880 (#752) : restaurée de 1845 à 1864, avec la flèche de 1859 et les chimères de Viollet-le-Duc.

Façade ouest : trois portails creusés à voussures, galerie des 28 rois (une statue par roi : on doit pouvoir les compter depuis le
parvis), grande rose, galerie à jour, deux tours. Nef et chœur à arcs-boutants d'une seule volée, transept à deux roses, chevet rond,
flèche de charpente et de plomb avec ses statues de cuivre, sacristie au sud du chœur.

Emprise : IGN (repère : u vers le chevet, v vers le sud). Étages de la façade, largeur des travées, départ des arcs-boutants et des
pinacles : mesurés sur les photographies d'Édouard Baldus (années 1850 à 1870), regardées et non copiées. Dessin plausible : détail des statues,
des remplages et des portails, nombre de chimères, sacristie.

Deux matières seulement, `calcaire` et `couleurs` : roses et remplages sont de la géométrie, nets de près sans image de plus. La patine
est dans la couleur des sommets.
"""
import math

import formes as f
import gothique as go
import ordonnance as o
import pierre_usee as pu

TEXTURES = {'calcaire': pu.dessin_calcaire}

PIERRE, CLAIRE, OMBRE = '#fff7e6', '#cdc1a9', '#625b50'
VERRE, NOIR, PORTE = '#3d4552', '#35332f', '#6a4630'
PLOMB, CUIVRE, FER = '#8b949a', '#6f8a78', '#3d3d3c'

NEF, CHOEUR = 3.6, 2.3                          # v de l'axe de la nef, du chœur (il dévie un peu)
OUEST, FOND_TOURS = -66.4, -51.0                # u du mur de la façade et du dos des tours
AXES_CONTREFORTS = (-21.0, -7.9, 7.9, 21.0)     # contreforts de la façade, depuis l'axe
ROIS = 28
PORTAILS = ((-14.45, 5.0, 8.0, 6.6, 4), (0.0, 6.2, 8.6, 7.3, 6), (14.45, 5.0, 8.0, 6.6, 4))     # axe, demi, naissance, montée, statues par côté
ROI, VIERGE, ROSE, JOUR, TOURS, HAUT = 16.8, 21.4, 28.6, 37.0, 46.4, 69.0    # hauteurs des étages de la façade
MURS, FAITE, CHAPELLES, TRIBUNES = 34.5, 44.5, 12.5, 21.0
SUD, NORD = 27.4, -21.6                         # murs des chapelles
TRAVEES_NEF = (-45.3, -39.2, -33.1, -27.4, -21.9, -16.5, -10.9)
TRANSEPT = (2.7, 7.0, -23.2, 27.8)              # axe, demi-largeur, façades nord et sud
ABSIDE, RAYON_HAUT, RAYON_TRIBUNE, RAYON = 42.0, 6.5, 13.0, 24.3
FLECHE = 96.0
MAISON = (-47.0, -29.6, 38.6, 50.8)            # u, v : emprise simplifiée


class Usee:
    """Atelier qui patine chaque sommet (taches, pied humide) et met la texture à son échelle ; en allégé, clarté moyenne du motif."""

    def __init__(self, a, g):
        self.a, self.g, self.detail, self.rgb = a, g, a.detail, a.rgb

    def ajouter(self, matiere, couleur, sommets, faces, uvs=None):
        if matiere == 'calcaire':
            if not self.detail:
                couleur = tuple(c * m for c, m in zip(couleur, pu.MOYENNE)) + (1.0,)
            elif uvs:
                uvs = [[(u * f.MOTIF / pu.MOTIF, v * f.MOTIF / pu.MOTIF) for u, v in face] for face in uvs]
        if self.detail and max(couleur[:3]) > 0.25:
            couleur = [self.teinte(couleur, *s) for s in sommets]
        self.a.ajouter(matiere, couleur, sommets, faces, uvs)

    def teinte(self, couleur, x, y, z):
        k = 0.84 + 0.2 * pu._flou(x / 7, y / 6, z / 7, 52)
        k *= 1 - 0.14 * max(0.0, 1 - max(0.0, y - self.g) / 3)
        return tuple(min(1.0, c * k * t) for c, t in zip(couleur, (1.0, 0.99, 0.975))) + (1.0,)


class Plan:
    """Repère de l'église : hauteurs depuis le parvis, u vers le chevet, v vers le sud."""

    def __init__(self, a):
        (self.cx, self.cz), (ux, uz) = a.monument['repere']['centre'], a.monument['repere']['axe']
        lg = math.hypot(ux, uz)
        self.ux, self.uz = ux / lg, uz / lg
        self.g = a.sol(*self.xz(-70, NEF))
        self.bas = min(a.sol(*self.xz(u, v)) for u in (-68, -30, 10, 40, 66) for v in (-24, 3, 28)) - 0.8 - self.g
        self.a = Usee(a, self.g)
        self.detail = a.detail
        self.pierre, self.claire, self.ombre = a.rgb(PIERRE), a.rgb(CLAIRE), a.rgb(OMBRE)
        self.verre, self.noir, self.plomb = a.rgb(VERRE), a.rgb(NOIR), a.rgb(PLOMB)

    def xz(self, u, v):
        return self.cx + self.ux * u - self.uz * v, self.cz + self.uz * u + self.ux * v

    def pt(self, u, v, y):
        x, z = self.xz(u, v)
        return x, self.g + y, z

    def dir(self, du, dv, dy=0.0):
        return self.ux * du - self.uz * dv, dy, self.uz * du + self.ux * dv

    def cap(self, du, dv):
        x, _, z = self.dir(du, dv)
        return math.atan2(x, z)

    def face(self, u0, v0, u1, v1):
        """Mur de (u0, v0) à (u1, v1), tourné vers la droite de l'est quand on va au sud… : ouest = du nord au sud."""
        return Mur(self, self.xz(u0, v0), self.xz(u1, v1))

    def tour(self, u0, u1, v0, v1):
        """Les quatre murs d'un rectangle : ouest, sud, est, nord."""
        return [self.face(u0, v0, u0, v1), self.face(u0, v1, u1, v1), self.face(u1, v1, u1, v0), self.face(u1, v0, u0, v0)]

    def poly(self, points):
        return f.orienter([self.xz(u, v) for u, v in points])

    def boite(self, u0, u1, v0, v1, y0, y1, matiere='calcaire', couleur=None, couvrir=True):
        f.prisme(self.a, matiere, couleur or self.pierre, self.poly([(u0, v0), (u1, v0), (u1, v1), (u0, v1)]), self.g + y0, self.g + y1, couvrir)

    def pan(self, couleur, points, dehors, matiere='couleurs'):
        """Polygone plan de points (u, v, y), tourné vers `dehors` (du, dv, dy)."""
        go.pan(self.a, matiere, couleur, [self.pt(*p) for p in points], self.dir(*dehors))

    def statue(self, u, v, y, haut, du, dv, couleur=None, roi=False, cotes=4):
        """Figure debout de `haut` m tournée vers (du, dv) ; `roi` : couronne, bras plié et sceptre."""
        x, z = self.xz(u, v)
        dx, _, dz = self.dir(du, dv)
        y, h, couleur = self.g + y, haut, couleur or self.claire
        profil = [(0.14, 0), (0.115, 0.42), (0.155, 0.74), (0.055, 0.83), (0.075, 0.93), (0.1, 1.0)] if roi else \
            [(0.11, 0), (0.125, 0.74), (0.05, 0.83), (0.07, 0.91), (0.0, 1.0)]
        o.revolution(self.a, 'couleurs', couleur, x, z, [(r * h, y + t * h) for r, t in profil], cotes, 0.72, math.atan2(dz, dx))
        if roi:
            s = 1 if int(abs(u * 7 + v * 3)) % 2 else -1
            px, pz = -dz * s, dx * s

            def p(cote, t, avant):
                return x + (px * cote + dx * avant) * h, y + t * h, z + (pz * cote + dz * avant) * h
            f.poutre(self.a, 'couleurs', couleur, p(0.14, 0.7, 0.03), p(0.02, 0.56, 0.14), 0.055 * h)
            if s > 0:
                f.poutre(self.a, 'couleurs', go.ombrer(couleur, 0.8), p(0.03, 0.4, 0.15), p(0.05, 0.86, 0.13), 0.022 * h)

    def pinacle(self, u, v, y0, cote, fut, haut, fin=True):
        """Pinacle : fût, quatre petits gâbles, flèche ; `fin` : crochets."""
        x, z = self.xz(u, v)
        angle, y = math.atan2(self.uz, self.ux), self.g + y0
        base = f.rectangle(x, z, cote, cote, angle)
        if not self.detail:
            f.cone(self.a, 'couleurs', self.claire, f.decaler(base, 0.25), y, (x, y + haut, z))
            return
        f.prisme(self.a, 'couleurs', self.claire, base, y, y + fut, couvrir=False)
        f.cone(self.a, 'couleurs', self.claire, base, y + fut, (x, y + haut, z))
        if not fin:
            return
        for p, q in zip(base, base[1:] + base[:1]):
            o.Face(self.a, p, q).poly(self.claire, [(-0.05, y + fut), (cote + 0.05, y + fut), (cote / 2, y + fut + cote * 1.1)], 0.06)
        for sx, sz in base:
            lg = math.hypot(sx - x, sz - z)
            for t in (0.5,) if cote < 1.7 else (0.34, 0.66):
                go.crochet(self.a, self.claire, x + (sx - x) * (1 - t), y + fut + (haut - fut) * t, z + (sz - z) * (1 - t),
                           (sx - x) / lg, (sz - z) / lg, cote * 0.26)


class Mur(o.Face):
    """Façade dont les hauteurs se comptent depuis le parvis."""

    def __init__(self, c, p, q):
        super().__init__(c.a, p, q)
        self.c = c

    def pt(self, u, y, e=0.0):
        x, z = self.xz(u, e)
        return x, self.c.g + y, z

    def barre(self, couleur, u0, u1, y0, y1, e, depuis=0.0, dessous=True):
        """Moulure ou contrefort en saillie ; de loin, sa seule face avant."""
        g = self.c.g
        if not self.a.detail:
            self.pan(couleur, [(u0, y0, e), (u1, y0, e), (u1, y1, e), (u0, y1, e)], (0, 0, 1))
            return
        self.bloc(couleur, u0, u1, g + y0, g + y1, e, 'couleurs', depuis, dessous)

    def pile(self, u0, u1, y0, y1, e, depuis=0.0):
        g = self.c.g
        self.bloc(self.c.pierre, u0, u1, g + y0, g + y1, e, 'calcaire', depuis)

    def pan(self, couleur, points, dehors):
        """Polygone de points (u, y, e), tourné vers `dehors` (le long du mur, haut, devant)."""
        du, dy, de = dehors
        go.pan(self.a, 'couleurs', couleur, [self.pt(*p) for p in points], (self.ux * du + self.nx * de, dy, self.uz * du + self.nz * de))

    def perce(self, u, demi, naissance, montee, y0, y1, u0, u1, bas=None, cotes=5):
        """Mur de y0 à y1 percé d'une baie en arc brisé (ouverte jusqu'à `bas`)."""
        g = self.c.g
        go.mur_perce(self, 'calcaire', self.c.pierre, g + y0, g + y1, u, demi, g + naissance, montee, None if bas is None else g + bas, u0, u1, cotes)

    def arc(self, u, demi, y0, naissance, montee, cotes=4):
        """Contour d'une baie, du pied gauche au pied droit : [(u, y)]."""
        demi_arc = [(x, naissance + y) for x, y in o.arc_brise(demi, montee, cotes)]
        return [(u - demi, y0)] + [(u - x, y) for x, y in demi_arc] + [(u + x, y) for x, y in demi_arc[:-1][::-1]] + [(u + demi, y0)]

    def ruban(self, couleur, dedans, dehors, e0, e1=None):
        """Bande entre deux contours, à e0 (dedans) et e1 (dehors)."""
        e1 = e0 if e1 is None else e1
        um = (dedans[0][0] + dedans[-1][0]) / 2
        for a, b, c_, d in zip(dedans, dedans[1:], dehors[1:], dehors):
            mu, my = (a[0] + b[0]) / 2 - um, (a[1] + b[1]) / 2 - dedans[0][1]
            self.pan(couleur, [(*a, e0), (*b, e0), (*c_, e1), (*d, e1)], (-mu * 0.02, -my * 0.01, 1))

    def fenetre(self, u, demi, y0, naissance, montee, e=0.05, meneau=True, cadre=0.3, oeil=False):
        """Baie vitrée : vitre sombre, encadrement, meneau en Y et œil en tête."""
        c = self.c
        n = 1 if not self.a.detail else 3 if cadre else 2
        contour = self.arc(u, demi, y0, naissance, montee, n)
        self.pan(c.verre, [(*p, e) for p in contour], (0, 0, 1))
        if not self.a.detail:
            return
        if cadre:
            self.ruban(c.claire, contour, self.arc(u, demi + cadre, y0, naissance, montee + cadre * 1.3, n), e + 0.12, e + 0.02)
        if meneau:
            t = 0.055 + demi * 0.045
            self.pan(c.claire, [(u - t, y0, e + 0.08), (u + t, y0, e + 0.08), (u + t, naissance, e + 0.08), (u - t, naissance, e + 0.08)], (0, 0, 1))
            if oeil:
                self.anneau(c.claire, u, naissance + montee * 0.36, demi * 0.32, demi * 0.32 + 2 * t, e + 0.08, 6)
            for s in (-1, 1):
                self.pan(c.claire, [(u + s * t, naissance - 2 * t, e + 0.08), (u + s * demi * 0.95, naissance + montee * 0.32, e + 0.08),
                                    (u + s * demi * 0.95, naissance + montee * 0.32 - 2.4 * t, e + 0.08), (u + s * t, naissance - 5 * t, e + 0.08)], (0, 0, 1))

    def anneau(self, couleur, u, y, r0, r1, e, cotes=24, e1=None):
        """Couronne plate entre deux rayons."""
        e1 = e if e1 is None else e1
        for k in range(cotes):
            (c0, s0), (c1, s1) = ((math.cos(2 * math.pi * i / cotes), math.sin(2 * math.pi * i / cotes)) for i in (k, k + 1))
            self.pan(couleur, [(u + r0 * c0, y + r0 * s0, e), (u + r0 * c1, y + r0 * s1, e), (u + r1 * c1, y + r1 * s1, e1), (u + r1 * c0, y + r1 * s0, e1)], (0, 0, 1))

    def rose(self, u, y, r, petales=12, e=0.05):
        """Rose rayonnante : vitre, œil, une couronne de `petales` rayons, une seconde du double."""
        c = self.c
        n = 24 if self.a.detail and r > 3 else 12
        self.pan(c.verre, [(u + r * math.cos(2 * math.pi * k / n), y + r * math.sin(2 * math.pi * k / n), e) for k in range(n)], (0, 0, 1))
        if not self.a.detail:
            return
        self.anneau(c.claire, u, y, r * 0.96, r * 1.1, e + 0.1, n if r > 3 else 12, e + 0.35)
        if r < 3:
            self.anneau(c.claire, u, y, r * 0.24, r * 0.36, e + 0.1, 8)
            rayons = [(0.34, 0.97, 6, 0.055, 0.0)]
        else:
            self.anneau(c.claire, u, y, r * 0.1, r * 0.17, e + 0.12, 8)
            self.anneau(c.claire, u, y, r * 0.55, r * 0.605, e + 0.12, 24)
            rayons = [(0.15, 0.56, petales, 0.02, 0.0), (0.6, 0.97, 2 * petales, 0.016, 0.5)]
        for r0, r1, combien, t, dec in rayons:
            for k in range(combien):
                ang = 2 * math.pi * (k + dec) / combien
                cu, cy = math.cos(ang), math.sin(ang)
                self.pan(c.claire, [(u + r * (cu * q - cy * t * s), y + r * (cy * q + cu * t * s), e + 0.12) for q, s in ((r0, -1), (r1, -1), (r1, 1), (r0, 1))], (0, 0, 1))

    def gable(self, u, demi, y, haut, e=0.35, couleur=None):
        """Gâble : rampants, tympan percé d'un œil, fleuron."""
        c = self.c
        couleur = couleur or c.claire
        self.pan(go.ombrer(couleur, 0.82), [(u - demi, y, e - 0.08), (u + demi, y, e - 0.08), (u, y + haut, e - 0.08)], (0, 0, 1))
        if not self.a.detail:
            return
        t = 0.1 * demi + 0.08
        for s in (-1, 1):
            self.pan(couleur, [(u + s * demi, y, e), (u, y + haut, e), (u, y + haut - 2.4 * t, e), (u + s * (demi - 1.4 * t), y, e)], (0, 0, 1))
            self.pan(couleur, [(u + s * demi, y, 0), (u + s * demi, y, e), (u, y + haut, e), (u, y + haut, 0)], (s, 0.4, 0))
        self.pan(c.ombre, [(u + demi * 0.22 * math.cos(math.pi * k / 3), y + haut * 0.34 + demi * 0.22 * math.sin(math.pi * k / 3), e - 0.04) for k in range(6)], (0, 0, 1))

    def balustrade(self, y, haut=1.1, e=0.3, pas=1.1, u0=0.0, u1=None):
        """Garde-corps à jour : une arcade sombre par `pas` m, tablette."""
        u1 = self.lg if u1 is None else u1
        self.barre(self.c.claire, u0, u1, y, y + haut, e, e - 0.35, False)
        if self.a.detail:
            n = max(1, round((u1 - u0) / pas))
            for k in range(n):
                m, d = u0 + (u1 - u0) * (k + 0.5) / n, pas * 0.27
                self.pan(self.c.ombre, [(m - d, y + 0.15, e + 0.02), (m + d, y + 0.15, e + 0.02), (m + d, y + haut * 0.6, e + 0.02), (m, y + haut * 0.84, e + 0.02), (m - d, y + haut * 0.6, e + 0.02)], (0, 0, 1))


def construire(a):
    c = Plan(a)
    facade(c)
    for s in (-1, 1):
        tour(c, s)
    nef(c)
    transept(c)
    choeur(c)
    fleche(c)
    sacristie(c)
    maison(c)


# ---------- façade ouest ----------

def facade(c):
    a, lisse = c.a, not c.detail
    ouest = c.face(OUEST, NEF - 22.3, OUEST, NEF + 22.3)
    m = ouest.lg / 2
    # Massif des tours derrière la façade, jusqu'à la galerie à jour ; flancs et dos nus, contreforts des côtés
    for face in c.tour(OUEST, FOND_TOURS, NEF - 22.3, NEF + 22.3)[1:]:
        f.paroi(a, 'calcaire', c.pierre, face.p, face.q, c.g + c.bas, c.g + JOUR)
    f.dessus(a, 'couleurs', c.plomb, c.poly([(OUEST - 0.4, NEF - 7), (FOND_TOURS, NEF - 7), (FOND_TOURS, NEF + 7), (OUEST - 0.4, NEF + 7)]), c.g + JOUR)
    for v0, v1 in ((NEF - 22.3, NEF - 6.9), (NEF + 6.9, NEF + 22.3)):
        for face in c.tour(OUEST + 0.9, FOND_TOURS, v0, v1)[1:]:
            f.paroi(a, 'calcaire', c.pierre, face.p, face.q, c.g + JOUR, c.g + TOURS)
        f.dessus(a, 'couleurs', go.ombrer(c.claire, 0.8), c.poly([(OUEST - 0.4, v0), (FOND_TOURS, v0), (FOND_TOURS, v1), (OUEST - 0.4, v1)]), c.g + TOURS)
    for face in (c.face(OUEST, NEF + 22.3, FOND_TOURS, NEF + 22.3), c.face(FOND_TOURS, NEF - 22.3, OUEST, NEF - 22.3)):
        for u in (1.6, 13.8):
            face.pile(u - 1.5, u + 1.5, c.bas, 25.0, 2.4)
            if c.detail:
                face.pile(u - 1.3, u + 1.3, 25.0, 36.0, 1.2)
        for y in (VIERGE, JOUR):
            face.barre(c.claire, 0, face.lg, y - 0.45, y, 0.35)
        if c.detail:
            for y0 in (6.0, 24.0):
                face.fenetre(face.lg / 2, 1.5, y0, y0 + 5.5, 2.2)
    etage_portails(c, ouest, m, lisse)
    galerie_rois(c, ouest, m, lisse)
    etage_rose(c, ouest, m, lisse)
    galerie_jour(c, ouest, m, lisse)


def etage_portails(c, mur, m, lisse):
    limites = [0.0, m - 7.9, m + 7.9, mur.lg]
    for (axe, demi, naissance, montee, statues), u0, u1 in zip(PORTAILS, limites, limites[1:]):
        u = m + axe
        if lisse:
            mur.pan(go.ombrer(c.pierre, 0.9), [(u0, c.bas, 0), (u1, c.bas, 0), (u1, ROI, 0), (u0, ROI, 0)], (0, 0, 1))
            mur.pan(go.ombrer(c.claire, 0.62), [(*p, 0.05) for p in mur.arc(u, demi, 0, naissance, montee, 3)], (0, 0, 1))
            continue
        mur.perce(u, demi, naissance, montee, c.bas, ROI, u0, u1, cotes=4)
        # Voussures : de l'arc du mur au tympan, 2,8 m plus au fond
        fond, dedans, rangs = -2.8, demi * 0.5, 5
        contours = [(mur.arc(u, demi + (dedans - demi) * k / rangs, 0, naissance - 0.25 * k, montee * (1 - 0.09 * k), 4), fond * k / rangs) for k in range(rangs + 1)]
        for k, ((p0, e0), (p1, e1)) in enumerate(zip(contours, contours[1:])):
            for i, (a_, b, b1, a1) in enumerate(zip(p0, p0[1:], p1[1:], p1)):
                jambe = i in (0, len(p0) - 2)
                teinte = c.claire if k % 2 == 0 else go.ombrer(c.claire, 0.72)
                mu = (a_[0] + b[0]) / 2 - u
                mur.pan(teinte if not jambe else go.ombrer(c.claire, 0.62), [(*a_, e0), (*b, e0), (*b1, e1), (*a1, e1)], (-mu, 0 if jambe else -1, 3))
        # Tympan en trois registres, vantaux, trumeau
        nt, mt, linteau = naissance - 0.25 * rangs, montee * (1 - 0.09 * rangs), 5.7
        mur.pan(go.ombrer(c.claire, 0.85), [(*p, fond) for p in mur.arc(u, dedans, linteau, max(nt, linteau + 0.1), mt, 4)], (0, 0, 1))
        for s in (-1, 1):
            d0, d1 = sorted((s * 0.35, s * (dedans - 0.1)))
            mur.pan(c.a.rgb(PORTE), [(u + d0, 0, fond + 0.05), (u + d1, 0, fond + 0.05), (u + d1, linteau, fond + 0.05), (u + d0, linteau, fond + 0.05)], (0, 0, 1))
            for k in range(3):      # pentures de fer
                y = 0.9 + 1.7 * k
                mur.pan(go.ombrer(c.noir, 0.9), [(u + d0 + 0.15, y, fond + 0.07), (u + d1 - 0.15, y, fond + 0.07), (u + d1 - 0.15, y + 0.16, fond + 0.07), (u + d0 + 0.15, y + 0.16, fond + 0.07)], (0, 0, 1))
        mur.barre(c.claire, u - 0.35, u + 0.35, 0, linteau, fond + 0.5, fond, False)
        mur.barre(c.claire, u - 0.42, u + 0.42, 0, 1.7, fond + 1.1, fond + 0.5, False)
        c_statue(c, mur, u, 1.7, 3.2, fond + 0.8)
        for y, large, n in ((linteau, 0.96, 7), (linteau + 1.5, 0.9, 6), (linteau + 3.0, 0.66, 3)):
            mur.barre(c.claire, u - dedans * large, u + dedans * large, y - 0.12, y + 0.1, fond + 0.3, fond)
            for i in range(n):
                x, h = u + dedans * large * 0.88 * (2 * (i + 0.5) / n - 1), 1.15 if n > 3 else 1.7
                mur.pan(c.claire, [(x - 0.2, y + 0.1, fond + 0.16), (x + 0.2, y + 0.1, fond + 0.16), (x + 0.17, y + h * 0.72, fond + 0.2), (x, y + h, fond + 0.16), (x - 0.17, y + h * 0.72, fond + 0.2)], (0, 0, 1))
        # Statues des ébrasements, sur leur soubassement
        for s in (-1, 1):
            for i in range(statues):
                t = (i + 0.6) / statues * 0.94
                x, e = u + s * (demi + (dedans - demi) * t - 0.3), fond * t + 0.12
                c_statue(c, mur, x, 2.5, 3.0, e)
            mur.pan(go.ombrer(c.claire, 0.92), [(u + s * (demi - 0.05), 2.45, 0.05), (u + s * (demi - 0.75), 2.45, 0.05), (u + s * (dedans - 0.35), 2.45, fond + 0.1), (u + s * dedans, 2.45, fond)], (0, 1, 0))
            mur.pan(c.claire, [(u + s * (demi - 0.75), 0, 0.05), (u + s * (demi - 0.75), 2.45, 0.05), (u + s * (dedans - 0.35), 2.45, fond + 0.1), (u + s * (dedans - 0.35), 0, fond + 0.1)], (-s, 0, 1))
            mur.pan(c.claire, [(u + s * demi, 0, 0.05), (u + s * demi, 2.45, 0.05), (u + s * (demi - 0.75), 2.45, 0.05), (u + s * (demi - 0.75), 0, 0.05)], (0, 0, 1))
        mur.ruban(c.claire, mur.arc(u, demi, 0, naissance, montee, 4), mur.arc(u, demi + 0.45, 0, naissance, montee + 0.6, 4), 0.02, 0.22)
        if axe < 0:         # le portail de la Vierge, au nord, a seul un gâble
            for s in (-1, 1):
                mur.pan(c.claire, [(u + s * (demi + 0.2), 9.3, 0.3), (u, ROI - 0.6, 0.3), (u, ROI - 1.2, 0.3), (u + s * (demi - 0.35), 9.3, 0.3)], (0, 0, 1))
    for axe in AXES_CONTREFORTS:
        u = m + axe
        mur.pile(u - 1.3, u + 1.3, c.bas, ROI, 1.7)
        if c.detail:            # statue sous son dais, au milieu du contrefort
            mur.pan(c.ombre, [(*p, 1.72) for p in mur.arc(u, 0.85, 6.0, 9.0, 1.0, 2)], (0, 0, 1))
            c_statue(c, mur, u, 6.1, 3.0, 2.0)
            mur.barre(c.claire, u - 0.95, u + 0.95, 5.6, 6.0, 2.4, 1.7)
            mur.gable(u, 1.05, 9.6, 1.9, 2.1)


def c_statue(c, mur, u, y, haut, e, roi=False, cotes=4, couleur=None):
    """Statue devant un mur, tournée comme lui : à la place u, à e m."""
    x, z = mur.xz(u, e)
    dx, dz = x - c.cx, z - c.cz
    du = mur.nx * c.ux + mur.nz * c.uz, -mur.nx * c.uz + mur.nz * c.ux
    c.statue(dx * c.ux + dz * c.uz, -dx * c.uz + dz * c.ux, y, haut, *du, couleur=couleur, roi=roi, cotes=cotes)


def galerie_rois(c, mur, m, lisse):
    """Vingt-huit niches égales : une colonne entre deux rois, fond dans l'ombre pour que les statues se détachent."""
    u0, u1 = m - 22.3, m + 22.3
    mur.barre(c.claire, u0, u1, ROI - 0.45, ROI, 2.0)
    mur.pan(go.ombrer(c.ombre, 0.8), [(u0, ROI, 0.45), (u1, ROI, 0.45), (u1, VIERGE, 0.45), (u0, VIERGE, 0.45)], (0, 0, 1))
    pas = (u1 - u0) / ROIS
    for k in range(ROIS + 1):
        u = min(max(u0 + pas * k, u0 + 0.17), u1 - 0.17)
        if lisse:
            continue
        x, z = mur.xz(u, 1.6)
        f.prisme(c.a, 'couleurs', c.claire, f.cercle(x, z, 0.14, 4), c.g + ROI, c.g + 20.4, False)
        mur.pan(c.claire, [(u - 0.27, 20.0, 1.78), (u + 0.27, 20.0, 1.78), (u + 0.27, 20.4, 1.78), (u - 0.27, 20.4, 1.78)], (0, 0, 1))
        if k < ROIS:
            c_statue(c, mur, u0 + pas * (k + 0.5), ROI + 0.12, 3.35, 1.25, roi=True, cotes=5, couleur=c.a.rgb('#efe5cf'))
            for s in (0, 1):    # arc brisé au-dessus de chaque roi
                b = u0 + pas * (k + s)
                mur.pan(c.claire, [(b, 20.35, 1.72), (b, 20.9, 1.72), (u0 + pas * (k + 0.5), 20.9, 1.72)], (0, 0, 1))
    if lisse:
        for k in range(ROIS):
            u = u0 + pas * (k + 0.5)
            mur.pan(c.claire, [(u - 0.42, ROI, 1.2), (u + 0.42, ROI, 1.2), (u + 0.3, 20.4, 1.2), (u - 0.3, 20.4, 1.2)], (0, 0, 1))
    mur.barre(c.claire, u0, u1, 20.85, VIERGE, 2.0)
    for u in (u0, u1):          # bouts pleins
        a_, b = (u, u + 0.3) if u == u0 else (u - 0.3, u)
        mur.pile(a_, b, ROI, 20.85, 1.8)
    # Galerie de la Vierge : balustrade à colonnettes, à jour
    mur.barre(c.claire, u0, u1, VIERGE + 1.25, VIERGE + 1.5, 1.95, 1.6)
    if lisse:
        mur.pan(go.ombrer(c.claire, 0.8), [(u0, VIERGE, 1.8), (u1, VIERGE, 1.8), (u1, VIERGE + 1.3, 1.8), (u0, VIERGE + 1.3, 1.8)], (0, 0, 1))
        return
    n = 48
    for k in range(n + 1):
        u = u0 + 0.1 + (u1 - u0 - 0.2) * k / n
        mur.pan(c.claire, [(u - 0.1, VIERGE, 1.7), (u, VIERGE, 1.9), (u, VIERGE + 1.3, 1.9), (u - 0.1, VIERGE + 1.3, 1.7)], (-1, 0, 1))
        mur.pan(c.claire, [(u + 0.1, VIERGE, 1.7), (u, VIERGE, 1.9), (u, VIERGE + 1.3, 1.9), (u + 0.1, VIERGE + 1.3, 1.7)], (1, 0, 1))


def etage_rose(c, mur, m, lisse):
    y1 = JOUR
    mur.pan(c.pierre, [(0, VIERGE, 0), (mur.lg, VIERGE, 0), (mur.lg, y1, 0), (0, y1, 0)], (0, 0, 1)) if lisse else \
        [f.paroi(c.a, 'calcaire', c.pierre, mur.xz(a_), mur.xz(b), c.g + ya, c.g + yb, a_)
         for a_, b in ((0, m - 7.9), (m - 7.9, m + 7.9), (m + 7.9, mur.lg)) for ya, yb in ((VIERGE, 24.0), (24.0, 34.5), (34.5, y1))]
    mur.rose(m, ROSE, 4.85)
    for axe in AXES_CONTREFORTS:
        u = m + axe
        mur.pile(u - 1.3, u + 1.3, VIERGE, 29.5, 1.5)
        if c.detail:
            mur.pile(u - 1.15, u + 1.15, 29.5, y1, 1.0)
            mur.gable(u, 1.2, 29.5, 2.6, 1.5)
    for s in (-1, 1):
        u = m + s * 14.45
        for d in (-2.35, 2.35):
            mur.fenetre(u + d, 1.55, 22.0, 28.0, 2.1, 0.06, False)
        mur.rose(u, 31.9, 1.55, e=0.06)
        if c.detail:
            mur.ruban(c.claire, mur.arc(u, 4.5, 22.0, 28.2, 6.6, 5), mur.arc(u, 5.0, 22.0, 28.2, 7.4, 5), 0.1, 0.4)
            c_statue(c, mur, u, 22.6, 3.4, 1.3)           # Adam et Ève
        for d in (-4.3, 4.3) if c.detail else ():
            mur.pan(c.ombre, [(u + d + 0.7 * math.cos(math.pi * k / 3), 34.9 + 0.7 * math.sin(math.pi * k / 3), 0.05) for k in range(6)], (0, 0, 1))
    if c.detail:
        mur.anneau(c.claire, m, ROSE, 5.5, 6.1, 0.15, 24, 0.45)
        for d, h in ((-1.5, 2.9), (0, 3.7), (1.5, 2.9)):  # la Vierge entre deux anges, devant la rose
            c_statue(c, mur, m + d, 22.7, h, 1.3)
    mur.barre(c.claire, 0, mur.lg, y1 - 0.5, y1, 1.6)


def galerie_jour(c, mur, m, lisse):
    """Grande galerie : arcature haute et mince devant les tours, vraiment à jour entre elles."""
    a, y0, y1 = c.a, JOUR, TOURS
    for s in (-1, 1):       # mur des tours, en retrait
        u = m + s * 14.6
        mur.pan(c.pierre if lisse else go.ombrer(c.claire, 0.72), [(u - 7.7, y0, -0.9), (u + 7.7, y0, -0.9), (u + 7.7, y1, -0.9), (u - 7.7, y1, -0.9)], (0, 0, 1))
        for d in (-3.2, 0, 3.2):
            mur.pan(c.noir, [(*p, -0.86) for p in mur.arc(u + d, 0.6, y0 + 1.0, y0 + 4.6, 1.0, 2)], (0, 0, 1))
    for axe in AXES_CONTREFORTS:
        mur.pile(m + axe - 1.2, m + axe + 1.2, y0, y1 - 0.5, 0.9, -0.9)
    for u0, u1, n in ((m - 19.8, m - 9.1, 7), (m - 6.7, m + 6.7, 8), (m + 9.1, m + 19.8, 7)):
        n = 4 if lisse else n
        pas = (u1 - u0) / n
        for k in range(n):
            b, h = u0 + pas * k, y1 - 3.4
            if lisse:
                mur.pan(c.claire, [(b - 0.16, y0, 0.3), (b + 0.16, y0, 0.3), (b + 0.16, h, 0.3), (b - 0.16, h, 0.3)], (0, 0, 1))
                continue
            if k:
                x, z = mur.xz(b, 0.3)
                f.prisme(a, 'couleurs', c.claire, f.cercle(x, z, 0.17, 5), c.g + y0, c.g + h + 0.1, False)
                mur.barre(c.claire, b - 0.26, b + 0.26, h - 0.35, h, 0.55, 0.05)
            # Tête de l'arcade : deux écoinçons, un trèfle dans l'ombre au-dessus de chaque colonne ; dos visible à jour
            for e, d in ((0.45, 1), (0.1, -1)):
                for s in (0, 1):
                    v, w = b + pas * s, b + pas * (s + (0.5 if s == 0 else -0.5))
                    mur.pan(c.claire, [(v, h, e), (v, h + 1.75, e), (w, h + 1.75, e), ((v * 1.6 + w * 0.4) / 2, h + 0.95, e)], (0, 0, d))
            if k:
                mur.pan(c.ombre, [(b + 0.36 * math.cos(math.pi * i / 3), h + 1.55 + 0.36 * math.sin(math.pi * i / 3), 0.48) for i in range(6)], (0, 0, 1))
        mur.barre(c.claire, u0, u1, y1 - 1.7, y1 - 0.5, 0.45, 0.1)
    mur.barre(c.claire, 0, mur.lg, y1 - 0.5, y1, 1.35, -0.9)      # passerelle entre les tours, jour derrière elle
    for face in c.tour(OUEST - 1.1, FOND_TOURS + 0.4, NEF - 22.6, NEF + 22.6)[:2] + c.tour(OUEST - 1.1, FOND_TOURS + 0.4, NEF - 22.6, NEF + 22.6)[3:]:
        face.balustrade(y1, 1.3, 0.3, 1.5)
    # Chimères aux angles et aux redents de la galerie : elles n'existaient pas avant Viollet-le-Duc
    if c.detail:
        for axe in (-22.5, -19.5, -9.3, -6.6, 6.6, 9.3, 19.5, 22.5):
            chimere(c, OUEST - 1.2, NEF + axe, y1 + 1.3, -1, 0.0 if abs(axe) < 22 else math.copysign(0.7, axe), int(abs(axe * 10)))
        for s in (-1, 1):
            for u in (OUEST + 5, FOND_TOURS):
                chimere(c, u, NEF + s * 22.7, y1 + 1.3, 0.3 if u > -55 else 0.0, s, int(abs(u)))


def chimere(c, u, v, y, du, dv, graine):
    """Monstre de pierre accroupi, tourné vers (du, dv), penché au-dessus du vide : corps, tête à bec ou à cornes, ailes."""
    lg = math.hypot(du, dv)
    du, dv = du / lg, dv / lg
    pierre, k = go.ombrer(c.claire, 0.72), 1.15 + 0.2 * f._bruit(graine, 1, 75)

    def p(avant, cote, haut):
        return c.pt(u + (du * avant - dv * cote) * k, v + (dv * avant + du * cote) * k, y + haut * k)
    o.membre(c.a, pierre, p(-0.35, 0, 0.3), p(0.15, 0, 1.05), 0.42, 0.3, 4)
    f.poutre(c.a, 'couleurs', pierre, p(0.0, 0, 1.3), p(0.6, 0, 1.18), 0.4)
    for s in (-1, 1):
        go.pan(c.a, 'couleurs', pierre, [p(0.1, s * 0.28, 0.95), p(0.5, s * 0.3, 0.0), p(0.2, s * 0.3, 0.0)], c.dir(-dv * s, du * s))
        go.pan(c.a, 'couleurs', pierre, [p(0.05, s * 0.12, 1.4), p(0.12, s * 0.22, 1.85), p(0.2, s * 0.05, 1.4)], c.dir(-dv * s, du * s))
        go.pan(c.a, 'couleurs', pierre, [p(-0.15, s * 0.28, 0.95), p(-0.85, s * 0.6, 0.6), p(-0.75, s * 0.55, 1.65)], c.dir(-dv * s, du * s))
        go.pan(c.a, 'couleurs', pierre, [p(-0.15, s * 0.28, 0.95), p(-0.85, s * 0.6, 0.6), p(-0.75, s * 0.55, 1.65)], c.dir(dv * s, -du * s))


def tour(c, s):
    """Tour, de la galerie au sommet : quatre piles d'angle, deux hautes baies par face, abat-sons, corniche et garde-corps."""
    a, lisse = c.a, not c.detail
    u0, u1, v0, v1 = OUEST + 0.4, FOND_TOURS - 0.2, *sorted((NEF + s * 5.6, NEF + s * 21.6))
    angle, retrait = 4.2, 0.9
    y0, naissance, montee, y1 = TOURS, 60.6, 2.6, 66.4
    if lisse:
        c.boite(u0 - 0.6, u1 + 0.6, v0 - 0.6, v1 + 0.6, y0, HAUT - 2.6, couvrir=False)
    else:
        c.boite(u0 + 2.2, u1 - 2.2, v0 + 2.2, v1 - 2.2, y0, y1 - 1, 'couleurs', c.noir, False)     # chambre des cloches, dans l'ombre
    for face in c.tour(u0, u1, v0, v1):
        m = face.lg / 2
        demi = (face.lg - 2 * angle) / 4 - 0.45
        for d in (-1, 1):
            u = m + d * (demi + 0.45)
            if lisse:
                face.pan(c.noir, [(*p, 0.65) for p in face.arc(u, demi - 0.2, y0 + 1, naissance, montee, 1)], (0, 0, 1))
                continue
            face.perce(u, demi, naissance, montee, y0, y1, *sorted((m, m + d * m)), cotes=3)
            f_dedans = face.arc(u, demi, y0, naissance, montee, 3)
            face.ruban(c.claire, face.arc(u, demi - 0.4, y0, naissance, montee - 0.5, 3), f_dedans, -1.3, 0.0)     # ébrasement
            if face.nx * c.dir(-1, 0)[0] + face.nz * c.dir(-1, 0)[2] > 0.5:      # moulure, sur la face du parvis seulement
                face.ruban(c.claire, f_dedans, face.arc(u, demi + 0.32, y0, naissance, montee + 0.45, 3), 0.2, 0.05)
            for k in range(6):      # abat-sons : lames penchées
                y = y0 + 1.4 + 2.6 * k
                large = demi - 0.35 if y < naissance else demi * 0.6
                face.pan(a.rgb('#7d7467'), [(u - large, y, -1.0), (u + large, y, -1.0), (u + large, y + 1.0, -1.7), (u - large, y + 1.0, -1.7)], (0, 1, 1))
        for u in (angle / 2, face.lg - angle / 2):
            if lisse:
                continue
            face.pile(u - angle / 2 - (retrait if u < m else 0), u + angle / 2 + (retrait if u > m else 0), y0, 61.5, retrait)
            for d in (-1.3, 1.3):    # faisceau de colonnettes
                x, z = face.xz(u + d, retrait + 0.05)
                f.prisme(a, 'couleurs', c.claire, f.cercle(x, z, 0.2, 4), c.g + y0, c.g + 61.2, False)
            face.gable(u, 1.7, 61.5, 3.0, retrait)
            for d in (1.75 if u > m else -1.75,):
                x, z = face.xz(u + d, retrait - 0.35)
                base = f.rectangle(x, z, 0.75, 0.75, face.angle)
                f.prisme(a, 'couleurs', c.claire, base, c.g + 61.5, c.g + 63.2, False)
                f.cone(a, 'couleurs', c.claire, base, c.g + 63.2, (x, c.g + 65.7, z))
        face.barre(c.claire, -0.7, face.lg + 0.7, y1, y1 + 0.9, 0.7)
        if c.detail:
            for k in range(13):     # crochets de la corniche, dans l'ombre
                u = face.lg * (k + 0.5) / 13
                face.pan(c.ombre, [(u - 0.3, y1 + 0.12, 0.72), (u + 0.3, y1 + 0.12, 0.72), (u, y1 + 0.75, 0.72)], (0, 0, 1))
        face.balustrade(y1 + 0.9, HAUT - y1 - 0.9, 0.35, 1.2)
        if c.detail:
            for u in (0.0, face.lg):    # gargouilles
                f.poutre(a, 'couleurs', go.ombrer(c.claire, 0.8), face.pt(u, y1 + 0.4, 0.4), face.pt(u, y1 + 0.2, 2.1), 0.32)
    c.boite(u0, u1, v0, v1, y1, y1 + 1.0, 'couleurs', c.plomb)
    n = 7 if c.detail else 4
    x, z = c.xz(u1 - 2.0, v0 + 1.6 if s < 0 else v1 - 1.6)     # tourelle de l'escalier
    f.cylindre(a, 'couleurs', c.claire, x, z, 1.0, c.g + y1, c.g + 70.3, n, False)
    f.cone(a, 'couleurs', c.claire, f.cercle(x, z, 1.25, n), c.g + 70.3, (x, c.g + 73.2, z))


# ---------- nef, transept, chœur ----------

def arc_boutant(c, haut, y_haut, bas, y_bas, epais=1.1):
    """Volée du mur haut à la culée, points (u, v)."""
    if c.detail:
        go.arc_boutant(c.a, c.claire, c.xz(*haut), c.g + y_haut, c.xz(*bas), c.g + y_bas, 0.75, epais, 3)
        return
    du, dv = bas[0] - haut[0], bas[1] - haut[1]
    lg = math.hypot(du, dv)
    pu_, pv = -dv / lg * 0.4, du / lg * 0.4
    for s in (-1, 1):
        c.pan(c.claire, [(haut[0] + s * pu_, haut[1] + s * pv, y_haut), (bas[0] + s * pu_, bas[1] + s * pv, y_bas), (bas[0] + s * pu_, bas[1] + s * pv, y_bas - 3), (haut[0] + s * pu_, haut[1] + s * pv, y_haut - 1.3)], (pu_ * s, pv * s))


def crete(c, p, q, y):
    """Crête de plomb découpée au faîte du toit."""
    if not c.detail:
        return
    for s in (-1, 1):
        dv = (q[0] - p[0]) * s, -(q[1] - p[1]) * s
        c.pan(go.ombrer(c.plomb, 0.8), [(*p, y - 0.1), (*q, y - 0.1), (*q, y + 0.6), (*p, y + 0.6)], (dv[1], dv[0]))


def travee(c, face, u, large, gable):
    """Une travée, du sol au toit des chapelles : fenêtre haute, larmier, et un gâble au chœur."""
    d = min(1.9, large * 0.33)
    face.fenetre(u, d, 3.6, 8.2, d * 1.45, oeil=True)
    if gable and c.detail:
        face.gable(u, d + 0.5, 10.4, 4.2, 0.4)


def nef(c):
    u0, u1, demi = FOND_TOURS, -4.0, 6.3
    c.boite(u0, u1, NORD, SUD, c.bas, CHAPELLES)
    for face in (c.face(u0, SUD, u1, SUD), c.face(u1, NORD, u0, NORD)):
        sud = face.nx * c.dir(0, 1)[0] + face.nz * c.dir(0, 1)[2] > 0
        place = (lambda u: u - u0) if sud else (lambda u: u1 - u)
        bords = (u0 + 0.5, *TRAVEES_NEF, u1 - 1.2)
        for p, q in zip(bords, bords[1:]):
            travee(c, face, place((p + q) / 2), q - p, False)
        face.barre(c.claire, 0, face.lg, CHAPELLES - 0.4, CHAPELLES, 0.35)
        face.balustrade(CHAPELLES, 1.0, 0.3, 2.4)
        if c.detail:
            face.barre(c.claire, 0, face.lg, 2.9, 3.2, 0.3)
    for s, dehors in ((1, SUD), (-1, NORD)):
        tribune = NEF + s * 12.4
        mur_haut = NEF + s * demi
        lo, hi = sorted((mur_haut, tribune))
        c.boite(u0, u1, lo, hi, CHAPELLES, TRIBUNES, couvrir=False)
        c.pan(c.plomb, [(u0, tribune + s * 0.3, TRIBUNES), (u1, tribune + s * 0.3, TRIBUNES), (u1, mur_haut, TRIBUNES + 1.8), (u0, mur_haut, TRIBUNES + 1.8)], (0, s, 2))
        c.pan(c.plomb, [(u0, NEF + s * (demi + 0.5), MURS), (u1, NEF + s * (demi + 0.5), MURS), (u1, NEF, FAITE), (u0, NEF, FAITE)], (0, s, 1))
        haut = c.face(u0, mur_haut, u1, mur_haut) if s > 0 else c.face(u1, mur_haut, u0, mur_haut)
        bas = c.face(u0, tribune, u1, tribune) if s > 0 else c.face(u1, tribune, u0, tribune)
        f.paroi(c.a, 'calcaire', c.pierre, haut.p, haut.q, c.g + TRIBUNES, c.g + MURS)
        haut.barre(c.claire, 0, haut.lg, MURS - 0.6, MURS, 0.5)
        if c.detail:
            haut.balustrade(MURS, 1.0, 0.45, 2.4)
        for u in TRAVEES_NEF[:-1]:
            culee = sorted((dehors - s * 5.6, dehors + s * 0.6))
            c.boite(u - 0.8, u + 0.8, *culee, c.bas if c.detail else CHAPELLES, 20.4, couvrir=False)
            toit_culee(c, u, *culee, 20.4)
            arc_boutant(c, (u, mur_haut), 31.6, (u, dehors - s * 5.4), 20.8)
        for p, q in zip(TRAVEES_NEF, TRAVEES_NEF[1:]):
            t = (p + q) / 2
            haut.fenetre(t - u0 if s > 0 else u1 - t, 1.9, 23.4, 29.3, 2.9)
            if c.detail:
                bas.fenetre(t - u0 if s > 0 else u1 - t, 1.3, 14.4, 17.4, 1.9, cadre=0)
    crete(c, (u0, NEF), (u1, NEF), FAITE)
    c.pan(c.pierre, [(u0 + 0.02, NEF - demi, MURS), (u0 + 0.02, NEF + demi, MURS), (u0 + 0.02, NEF, FAITE)], (-1, 0), 'calcaire')
    if c.detail:
        c.statue(u0 + 0.3, NEF, FAITE, 2.6, -1, 0)      # ange du pignon ouest


def toit_culee(c, u, v0, v1, y):
    """Petit toit de pierre à deux versants sur une culée."""
    if not c.detail:
        return
    for s in (-1, 1):
        c.pan(c.claire, [(u + s * 0.95, v0, y), (u + s * 0.95, v1, y), (u, v1, y + 1.5), (u, v0, y + 1.5)], (s, 0, 1))
    for v, s in ((v0, -1), (v1, 1)):
        c.pan(c.claire, [(u - 0.95, v, y), (u + 0.95, v, y), (u, v, y + 1.5)], (0, s))


def transept(c):
    axe, demi, nord, sud = TRANSEPT
    c.boite(axe - demi, axe + demi, nord, sud, c.bas, MURS, couvrir=False)
    for s in (-1, 1):
        c.pan(c.plomb, [(axe + s * (demi + 0.3), nord + 0.4, MURS), (axe + s * (demi + 0.3), sud - 0.4, MURS), (axe, sud - 0.4, FAITE), (axe, nord + 0.4, FAITE)], (s, 0, 1))
        cote = c.face(axe + demi, sud, axe + demi, nord) if s > 0 else c.face(axe - demi, nord, axe - demi, sud)
        cote.barre(c.claire, 0, cote.lg, MURS - 0.6, MURS, 0.4)
        if c.detail:
            for v in (nord + 5.5, nord + 11.0, sud - 11.0, sud - 5.5):
                cote.fenetre(sud - v if s > 0 else v - nord, 1.7, 23.4, 29.3, 2.7)
    crete(c, (axe, nord + 0.5), (axe, sud - 0.5), FAITE)
    for v, s in ((nord, -1), (sud, 1)):
        face = c.face(axe + demi, v, axe - demi, v) if s < 0 else c.face(axe - demi, v, axe + demi, v)
        m = face.lg / 2
        face.rose(m, 26.6, 6.2)
        face.pan(c.claire if not c.detail else c.pierre, [(-0.3, MURS, 0.05), (face.lg + 0.3, MURS, 0.05), (m, FAITE + 1.6, 0.05)], (0, 0, 1))
        c.pan(c.pierre, [(axe - demi, v - s * 0.4, MURS), (axe + demi, v - s * 0.4, MURS), (axe, v - s * 0.4, FAITE + 1.6)], (0, -s))
        if c.detail:
            face.barre(c.claire, 0, face.lg, 19.7, 20.1, 0.45)
            face.balustrade(MURS, 1.1, 0.7, 1.2)
            face.rose(m, 38.4, 1.7, e=0.08)
            for k in range(9):      # claire-voie sous la rose
                face.fenetre(m + (k - 4) * 1.42, 0.5, 15.6, 18.4, 0.8, 0.05, False, 0)
            contours = [(face.arc(m, 3.4 - 0.45 * k, 0, 5.2, 4.6 - 0.45 * k, 4), 0.75 - 0.2 * k) for k in range(5)]
            for k, ((p0, e0), (p1, e1)) in enumerate(zip(contours, contours[1:])):
                face.ruban(c.claire if k % 2 == 0 else go.ombrer(c.claire, 0.72), p1, p0, e1, e0)
            face.pan(go.ombrer(c.claire, 0.8), [(*p, 0.03) for p in face.arc(m, 1.6, 4.4, 5.2, 2.8, 4)], (0, 0, 1))
            face.pan(c.a.rgb(PORTE), [(m - 1.6, 0, 0.04), (m + 1.6, 0, 0.04), (m + 1.6, 4.4, 0.04), (m - 1.6, 4.4, 0.04)], (0, 0, 1))
            for d in (-1, 1):
                c_statue(c, face, m + math.copysign(4.4, d), 2.2, 2.6, 0.5)
            face.gable(m, 4.1, 8.4, 7.0, 0.9)
            c_statue(c, face, m, FAITE + 1.5, 2.2, -0.2)
        for d in (-1, 1):           # tourelles d'angle et leurs flèches
            u = axe + d * (demi + 0.5)
            c.boite(u - 1.3, u + 1.3, v - 1.0, v + 1.0, c.bas, 36.5)
            c.pinacle(u, v, 36.5, 1.9, 4.0, 13.0)


def anneau_abside(rayon, n=10):
    """Points (u, v) d'un demi-cercle autour de l'abside, du sud au nord."""
    return [(ABSIDE + rayon * math.cos(t), CHOEUR + rayon * math.sin(t)) for t in (math.pi / 2 - math.pi * k / n for k in range(n + 1))]


def choeur(c):
    a, u0 = c.a, 9.0
    n, pans = (10, 6) if c.detail else (6, 4)
    dehors, tribune, haut = anneau_abside(RAYON, n), anneau_abside(RAYON_TRIBUNE, n if c.detail else 4), anneau_abside(RAYON_HAUT, pans)
    fermer = lambda pts: c.poly([(u0, pts[0][1])] + pts + [(u0, pts[-1][1])])  # noqa: E731
    f.prisme(a, 'calcaire', c.pierre, fermer(dehors), c.g + c.bas, c.g + CHAPELLES, couleur_dessus=c.plomb, matiere_dessus='couleurs')
    f.prisme(a, 'calcaire', c.pierre, fermer(tribune), c.g + CHAPELLES, c.g + TRIBUNES, couleur_dessus=c.plomb, matiere_dessus='couleurs')
    f.prisme(a, 'calcaire', c.pierre, fermer(haut), c.g + TRIBUNES, c.g + MURS, couvrir=False)
    # Comble : deux versants, puis une croupe ronde
    pointe = (ABSIDE - 0.5, CHOEUR, FAITE)
    bord = anneau_abside(RAYON_HAUT + 0.5, pans)
    for s, p in ((1, bord[0]), (-1, bord[-1])):
        c.pan(c.plomb, [(u0, p[1], MURS), (*p, MURS), pointe, (u0, CHOEUR, FAITE)], (0, s, 1))
    for p, q in zip(bord, bord[1:]):
        c.pan(c.plomb, [(*p, MURS), (*q, MURS), pointe], ((p[0] + q[0]) / 2 - ABSIDE + 0.1, (p[1] + q[1]) / 2 - CHOEUR, 1))
    crete(c, (u0, CHOEUR), pointe[:2], FAITE)
    x, y, z = c.pt(*pointe)
    if c.detail:
        go.croix(a, a.rgb(FER), x, z, y, y + 3.4, 0.8, *c.dir(0, 1)[::2], 0.16)
    # Culées : cinq travées droites, puis l'abside
    droites = (17.5, 23.6, 29.7, 35.8, 41.9)
    culees = [((u, CHOEUR + s * r1), (u, CHOEUR + s * r0), (u, CHOEUR + s * RAYON_HAUT)) for u in droites for s, r0, r1 in ((1, 19.0, 24.2), (-1, 19.0, 24.6))]
    for t in (-75, -45, -15, 15, 45, 75):
        ct, st = math.cos(math.radians(t)), math.sin(math.radians(t))
        culees.append(tuple((ABSIDE + r * ct, CHOEUR + r * st) for r in (24.6, 19.0, RAYON_HAUT)))
    for p, q, h in culees:
        lg = math.hypot(p[0] - q[0], p[1] - q[1])
        du, dv = (p[0] - q[0]) / lg, (p[1] - q[1]) / lg
        coins = [(b[0] - dv * k, b[1] + du * k) for b, k in ((q, -0.75), (p, -0.75), (p, 0.75), (q, 0.75))]
        f.prisme(a, 'calcaire', c.pierre, c.poly(coins), c.g + (c.bas if c.detail else CHAPELLES), c.g + 17.6, c.detail)
        c.pinacle(q[0] + du * 1.3, q[1] + dv * 1.3, 17.6, 1.5, 3.4, 11.5)
        if c.detail:
            c.pinacle(p[0] - du * 0.8, p[1] - dv * 0.8, 17.6, 1.2, 1.8, 6.5, False)
        arc_boutant(c, h, 32.0, q, 19.2, 1.0)
    # Baies : chapelles, tribunes, étage haut
    murs_droits = (12.6, *droites)
    for s, v in ((1, CHOEUR + RAYON), (-1, CHOEUR - RAYON)):
        for v_, demi_, y0, y1, montee in ((v, 1.9, 3.6, 8.2, 2.8), (CHOEUR + s * RAYON_TRIBUNE, 1.4, 14.2, 17.4, 2.0), (CHOEUR + s * RAYON_HAUT, 1.9, 23.0, 29.2, 2.9)):
            face = c.face(u0, v_, ABSIDE, v_) if s > 0 else c.face(ABSIDE, v_, u0, v_)
            for p, q in zip(murs_droits, murs_droits[1:]):
                t = (p + q) / 2
                if c.detail or y0 != 14.2:
                    face.fenetre(t - u0 if s > 0 else ABSIDE - t, demi_, y0, y1, montee, cadre=0 if y0 == 14.2 else 0.3)
                    if y0 < 4 and c.detail:
                        face.gable(t - u0 if s > 0 else ABSIDE - t, 2.5, 10.4, 4.4, 0.4)
            if not c.detail and y0 < 4:
                continue
            if y0 > 20:
                face.barre(c.claire, 0, face.lg, MURS - 0.6, MURS, 0.5)
            elif y0 < 4:
                face.barre(c.claire, 0, face.lg, CHAPELLES - 0.4, CHAPELLES, 0.35)
                face.balustrade(CHAPELLES, 1.0, 0.3, 2.4)
    for pts, demi_, y0, y1, montee in ((dehors, 1.6, 3.6, 8.2, 2.6), (tribune, 0.95, 14.2, 17.6, 1.6), (haut, 1.15, 23.0, 29.6, 2.2)):
        if not c.detail and y0 == 14.2:
            continue
        for p, q in zip(pts, pts[1:]):
            face = c.face(*p, *q)
            face.fenetre(face.lg / 2, demi_, y0, y1, montee, cadre=0 if y0 == 14.2 else 0.3)
            if y0 < 4:
                if c.detail:
                    face.gable(face.lg / 2, 2.1, 10.4, 4.4, 0.4)
                face.barre(c.claire, 0, face.lg, CHAPELLES - 0.4, CHAPELLES, 0.35)
            elif y0 > 20:
                face.barre(c.claire, 0, face.lg, MURS - 0.6, MURS, 0.5)


def fleche(c):
    """Flèche de 1859 : charpente couverte de plomb, deux étages à jour, longue aiguille à crochets, coq ; statues de cuivre aux noues."""
    a, plomb = c.a, go.ombrer(c.plomb, 0.82)
    x, z = c.xz(TRANSEPT[0], CHOEUR + 0.9)
    tour_, g = math.atan2(c.uz, c.ux) + math.pi / 8, c.g

    def anneau(r):
        return go.anneau(x, z, r, 8, tour_)
    f.prisme(a, 'couleurs', plomb, anneau(3.3), g + 38.0, g + 46.5)
    etages = ((46.5, 52.0, 2.9, 2.4), (52.0, 57.6, 2.45, 2.0))
    if not c.detail:
        for y0, y1, r, _ in etages:
            f.prisme(a, 'couleurs', plomb, anneau(r), g + y0, g + y1)
        go.tronc(a, 'couleurs', plomb, anneau(1.9), g + 57.6, anneau(0.12), g + FLECHE - 0.2)
        return
    for y0, y1, r, coeur in etages:
        f.prisme(a, 'couleurs', c.noir, anneau(coeur * 0.55), g + y0, g + y1, False)
        poly = anneau(r)
        for px, pz in poly:
            f.poutre(a, 'couleurs', plomb, (px, g + y0, pz), (px, g + y1, pz), 0.36)
            f.cone(a, 'couleurs', plomb, f.rectangle(px, pz, 0.5, 0.5, tour_), g + y1, (px, g + y1 + 2.4, pz))
        for p, q in zip(poly, poly[1:] + poly[:1]):
            face = Mur(c, p, q)
            face.gable(face.lg / 2, face.lg / 2, y1 - 1.5, 2.6, 0.1, plomb)
            face.barre(plomb, 0, face.lg, y0, y0 + 0.9, 0.12)
        f.dessus(a, 'couleurs', plomb, anneau(r + 0.1), g + y1)
    go.tronc(a, 'couleurs', plomb, anneau(1.75), g + 57.6, anneau(0.12), g + 92.0)
    for k, (sx, sz) in enumerate(go.anneau(0, 0, 1.0, 8, tour_)):
        for i in range(9):
            t = (i + 0.6) / 9
            r = 1.75 + (0.12 - 1.75) * t
            go.crochet(a, plomb, x + sx * r, g + 57.6 + 34.4 * t, z + sz * r, sx, sz, 0.55 - 0.3 * t)
    go.fleuron(a, plomb, x, g + 92.0, z, 0.9)
    go.croix(a, a.rgb(FER), x, z, g + 92.4, g + FLECHE - 0.9, 0.7, *c.dir(0, 1)[::2], 0.14)
    dx, _, dz = c.dir(1, 0)
    go.pan(a, 'couleurs', a.rgb('#b08a3c'), [(x - dx * 0.5, g + FLECHE - 0.9, z - dz * 0.5), (x + dx * 0.5, g + FLECHE - 0.7, z + dz * 0.5), (x + dx * 0.2, g + FLECHE, z + dz * 0.2)], c.dir(0, 1))
    go.pan(a, 'couleurs', a.rgb('#b08a3c'), [(x - dx * 0.5, g + FLECHE - 0.9, z - dz * 0.5), (x + dx * 0.5, g + FLECHE - 0.7, z + dz * 0.5), (x + dx * 0.2, g + FLECHE, z + dz * 0.2)], c.dir(0, -1))
    for su in (-1, 1):              # douze apôtres et quatre symboles, en rang le long des noues
        for sv in (-1, 1):
            for k in range(4):
                d = 3.0 + 1.15 * k
                y = FAITE - d * (FAITE - MURS) / 6.8
                c.statue(TRANSEPT[0] + su * d, CHOEUR + 0.9 + sv * d, y - 0.4, 3.1 if k < 3 else 2.0, su, sv, a.rgb(CUIVRE))


def sacristie(c):
    """Sacristie de Lassus et Viollet-le-Duc, au sud du chœur, avec ses galeries vers l'église : dessin simple."""
    for u0, u1, v0, v1, h, montee in ((20.0, 38.4, 31.8, 46.6, 9.5, 6.0), (14.4, 20.0, 26.0, 46.6, 6.0, 2.4), (38.4, 44.2, 34.0, 46.6, 6.0, 2.4), (29.0, 39.0, 46.6, 54.0, 6.5, 3.0)):
        c.boite(u0, u1, v0, v1, c.bas, h, couvrir=False)
        f.toit_croupe(c.a, 'couleurs', c.plomb, c.poly([(u0, v0), (u1, v0), (u1, v1), (u0, v1)]), c.g + h, montee, 0.3)
        if not c.detail:
            continue
        for face in c.tour(u0, u1, v0, v1):
            n = max(1, round(face.lg / 5.6))
            for k in range(n):
                face.fenetre(face.lg * (k + 0.5) / n, 1.0, 2.2, h - 3.0, 1.4, cadre=0)
                if k:
                    u = face.lg * k / n
                    face.pile(u - 0.4, u + 0.4, c.bas, h - 1.0, 0.8)
            face.barre(c.claire, 0, face.lg, h - 0.35, h, 0.35)


def maison(c):
    """Maison de pierre au sud-ouest de la tour sud (photographie des années 1880) : pignons, souches hautes, toit raide."""
    u0, u1, v0, v1 = MAISON
    m, h, faite = (v0 + v1) / 2, 9.2, 15.5
    c.boite(u0, u1, v0, v1, c.bas, h, couvrir=False)
    for v, s in ((v0, -1), (v1, 1)):
        c.pan(c.plomb, [(u0, v, h), (u1, v, h), (u1, m, faite), (u0, m, faite)], (0, s, 1))
    for u, s in ((u0, -1), (u1, 1)):
        c.pan(c.pierre, [(u, v0, h), (u, v1, h), (u, m, faite)], (s, 0), 'calcaire')
        if c.detail:
            c.boite(u - 0.5 - 0.3 * s, u + 0.5 - 0.3 * s, m - 0.9, m + 0.9, faite - 1.5, faite + 2.6)
    if not c.detail:
        return
    for face in c.tour(u0, u1, v0, v1):
        n = max(2, round(face.lg / 4.2))
        for k in range(n):
            for y in (1.4, 5.4):
                u = face.lg * (k + 0.5) / n
                face.pan(c.claire, [(u - 0.75, y - 0.15, 0.03), (u + 0.75, y - 0.15, 0.03), (u + 0.75, y + 2.4, 0.03), (u - 0.75, y + 2.4, 0.03)], (0, 0, 1))
                face.pan(c.verre, [(u - 0.55, y, 0.05), (u + 0.55, y, 0.05), (u + 0.55, y + 2.2, 0.05), (u - 0.55, y + 2.2, 0.05)], (0, 0, 1))
        face.barre(c.claire, 0, face.lg, h - 0.3, h, 0.25)
