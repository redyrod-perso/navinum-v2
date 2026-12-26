"""
Éléments d'architecture classique partagés par les monuments faits à la main (#553), au-dessus de formes.py : travail dans le
repère d'une façade (`Face`), solides de révolution, colonnes, frontons, toits à brisis, balustrades, statues.

Python pur (pas de bpy), mêmes conventions que formes.py. Les motifs répétés (balustres, modillons, ardoises, briques) sont
des textures de 128 px pour MOTIF m, pas de la géométrie : une balustrade de 500 m ne coûte que quelques faces.
"""
import math

import formes as f
from formes import MOTIF, _bruit


# ---------- textures ----------
# Fonds un peu au-dessus de 255 : ville.py y ajoute un grain, puis borne à 255 ; une pierre texturée garde ainsi la teinte
# de sa couleur, comme les pièces unies qui la touchent.

def dessin_taille(x, y):
    """Pierre de taille blonde, joints fins : assises de 50 cm, blocs de 1 m décalés, à peine plus ou moins clairs."""
    assise = y // 32
    dx = (x + (32 if assise % 2 else 0)) % 128
    if y % 32 == 31 or dx % 64 == 63:
        return (222, 216, 204)
    v = 262 + int(9 * _bruit(dx // 64, assise, 23)) - 5
    return (v, v - 1, v - 4)


def dessin_refends(x, y):
    """Rez-de-chaussée à refends : assises de 50 cm séparées par une ligne d'ombre, joints verticaux discrets."""
    assise = y // 32
    r = y % 32
    if r < 2:
        return (188, 180, 166)
    if r == 2:
        return (226, 220, 206)
    dx = (x + (32 if assise % 2 else 0)) % 128
    if dx % 64 == 0:
        return (216, 209, 196)
    v = 262 + int(8 * _bruit(dx // 64, assise, 24)) - 4
    return (v, v - 1, v - 4)


def dessin_croisee(x, y):
    """Fenêtre entière (une image par baie) : encadrement de pierre, deux battants à petits bois, vitres sombres."""
    if x < 11 or x > 116 or y < 6 or y > 121:
        return (263, 262, 258)
    if x in (11, 12, 115, 116) or y in (6, 7):
        return (196, 188, 174)
    if 61 <= x <= 66 or x < 16 or x > 111 or y < 11 or y > 117:
        return (244, 240, 230)
    if (x - 16) % 24 in (22, 23) or (y - 11) % 27 in (25, 26):
        return (226, 221, 210)
    return (92 + y // 8, 106 + y // 8, 118 + y // 8)


def dessin_balcon(x, y):
    """Garde-corps de fer forgé (une image par balcon) devant la pierre : lisses, barreaux, volutes."""
    if y < 7 or 116 < y < 124:
        return (84, 84, 84)
    r = math.hypot(x % 42 - 20.5, (y - 62) * 0.8)
    if x % 42 in (0, 1, 2) or 12 < r < 16 or r < 4:
        return (96, 95, 92)
    return (258, 254, 244)


def dessin_ardoise(x, y):
    """Ardoises de 25 × 12 cm (16 × 8 px) en rangs décalés, plus ou moins bleues."""
    rang = y // 8
    dx = (x + (8 if rang % 2 else 0)) % 128
    if y % 8 == 7:
        return (150, 152, 158)
    v = 214 + int(34 * _bruit(dx // 16, rang, 21)) - (14 if dx % 16 == 0 else 0)
    return (v - 4, v - 2, min(255, v + 4))


def dessin_brique(x, y):
    """Briques de 25 × 6 cm (16 × 4 px) à joints clairs."""
    rang = y // 4
    dx = (x + (8 if rang % 2 else 0)) % 128
    if y % 4 == 3 or dx % 16 == 0:
        return (255, 250, 238)
    v = int(26 * _bruit(dx // 16, rang, 22))
    return (229 + v, 222 + v, 214 + v)


def dessin_balustres(x, y):
    """Balustrade vue de face : balustres renflés tous les 25 cm (16 px), vides dans l'ombre."""
    d = abs(x % 16 - 7.5)
    r = 3.0 + 2.6 * math.sin(math.pi * min(1.0, (y % 64) / 40)) if y % 64 < 40 else 3.4
    if d <= r:
        return (250 - int(9 * d), 246 - int(9 * d), 236 - int(9 * d))
    return (158, 150, 138)


def dessin_modillons(x, y):
    """Dessous de corniche : modillons de 25 cm tous les 50 cm (32 px), ombre entre eux, listel clair en haut."""
    r = y % 64
    if r < 14:
        return (263, 260, 252)
    if r > 46:
        return (232, 226, 212)
    return (246, 240, 226) if x % 32 < 16 else (178, 168, 150)


# ---------- façade ----------

class Face:
    """Repère d'un mur vertical de p à q (x, z), vu de dehors (côté (-dz, dx)) : u le long du mur, e devant lui."""

    def __init__(self, a, p, q):
        self.a, self.p, self.q = a, p, q
        self.lg = math.hypot(q[0] - p[0], q[1] - p[1])
        self.ux, self.uz = (q[0] - p[0]) / self.lg, (q[1] - p[1]) / self.lg
        self.nx, self.nz = -self.uz, self.ux
        self.angle = math.atan2(self.uz, self.ux)

    def xz(self, u, e=0.0):
        return self.p[0] + self.ux * u + self.nx * e, self.p[1] + self.uz * u + self.nz * e

    def pt(self, u, y, e=0.0):
        x, z = self.xz(u, e)
        return x, y, z

    def poly(self, couleur, points, e, matiere='couleurs'):
        """Polygone convexe devant le mur, en (u, y), sens trigonométrique vu de face."""
        s = [self.pt(u, y, e) for u, y in points]
        self.a.ajouter(matiere, couleur, s, [tuple(range(len(s)))], [[(u / MOTIF, y / MOTIF) for u, y in points]])

    def plaque(self, couleur, u0, u1, y0, y1, e=0.04, matiere='couleurs'):
        self.poly(couleur, [(u0, y0), (u1, y0), (u1, y1), (u0, y1)], e, matiere)

    def image(self, matiere, u0, u1, y0, y1, e=0.05, couleur=(1.0, 1.0, 1.0, 1.0)):
        """Une image entière (croisée, balcon) sur un rectangle devant le mur."""
        s = [self.pt(u0, y0, e), self.pt(u1, y0, e), self.pt(u1, y1, e), self.pt(u0, y1, e)]
        self.a.ajouter(matiere, couleur, s, [(0, 1, 2, 3)], [[(0, 0), (1, 0), (1, 1), (0, 1)]])

    def bloc(self, couleur, u0, u1, y0, y1, e, matiere='couleurs', depuis=0.0, dessous=False, dessus=True):
        """Pièce en saillie de `depuis` à `e` m devant le mur, sans sa face arrière."""
        a = self.xz(u0, depuis), self.xz(u0, e), self.xz(u1, e), self.xz(u1, depuis)
        for p, q in zip(a, a[1:]):
            f.paroi(self.a, matiere, couleur, p, q, y0, y1)
        if dessus:
            f.dessus(self.a, matiere, couleur, list(a), y1)
        if dessous:
            s = [(x, y0, z) for x, z in f.orienter(list(a))[::-1]]
            self.a.ajouter('couleurs', couleur, s, [(0, 1, 2, 3)], None)

    def baie(self, couleur, u, demi, y0, y1, e=0.05, cotes=6, montee=None):
        """Baie cintrée : droite jusqu'à y1, puis arc de `montee` m (demi-cercle par défaut)."""
        h = demi if montee is None else montee
        self.poly(couleur, [(u - demi, y0), (u + demi, y0)] +
                  [(u + demi * math.cos(math.pi * i / cotes), y1 + h * math.sin(math.pi * i / cotes))
                   for i in range(cotes + 1)], e)


def arc_brise(demi, montee, cotes=5):
    """Demi-profil d'un arc brisé : [(écart à l'axe, hauteur au-dessus de la naissance)], de la naissance à la clé."""
    r = (demi * demi + montee * montee) / (2 * demi)
    fin = math.asin(min(1.0, montee / r))
    return [(demi - r + r * math.cos(fin * k / cotes), r * math.sin(fin * k / cotes)) for k in range(cotes + 1)]


# ---------- volumes ----------

def revolution(a, matiere, couleur, cx, cz, profil, cotes=10, aplati=1.0, angle=0.0):
    """Solide de révolution d'axe vertical : `profil` [(rayon, y), …] de bas en haut, fermé en haut. `aplati` : rapport
    des deux axes (statue moins épaisse que large), le petit dans la direction `angle`."""
    ca, sa = math.cos(angle), math.sin(angle)
    ref = f.cercle(0, 0, 1, cotes)
    s, faces, uvs = [], [], []
    for r, y in profil:
        for u, v in ref:
            du, dv = u * aplati, v
            s.append((cx + r * (du * ca - dv * sa), y, cz + r * (du * sa + dv * ca)))
    for k, ((r0, y0), (r1, y1)) in enumerate(zip(profil, profil[1:])):
        haut = math.hypot(r1 - r0, y1 - y0)
        pas = 2 * math.pi * max(r0, r1) / cotes
        for i in range(cotes):
            j = (i + 1) % cotes
            b, h = k * cotes, (k + 1) * cotes
            faces.append((b + i, b + j, h + j, h + i))
            uvs.append([(i * pas / MOTIF, y0 / MOTIF), ((i + 1) * pas / MOTIF, y0 / MOTIF),
                        ((i + 1) * pas / MOTIF, (y0 + haut) / MOTIF), (i * pas / MOTIF, (y0 + haut) / MOTIF)])
    if profil[-1][0] > 0.02:
        n = (len(profil) - 1) * cotes
        faces.append(tuple(n + i for i in range(cotes)))
        uvs.append([(u / MOTIF, v / MOTIF) for u, v in ref])
    a.ajouter(matiere, couleur, s, faces, uvs)


def colonne(a, couleur, cx, cz, y0, y1, r, angle=0.0, feuilles=True, cotes=12):
    """Colonne : socle carré, base, fût légèrement galbé, chapiteau évasé (corinthien si `feuilles`) et tailloir."""
    h = y1 - y0
    f.boite(a, 'couleurs', couleur, cx, cz, r * 2.7, r * 2.7, y0, y0 + r * 0.8, angle)
    chapiteau = r * (2.2 if feuilles else 0.8)
    haut = y1 - chapiteau
    revolution(a, 'couleurs', couleur, cx, cz, [(r * 1.3, y0 + r * 0.8), (r * 1.25, y0 + r * 1.1), (r, y0 + r * 1.35)], cotes)
    revolution(a, 'taille', couleur, cx, cz, [(r, y0 + r * 1.35), (r * 0.98, y0 + h * 0.4), (r * 0.86, haut)], cotes)
    if feuilles:
        revolution(a, 'couleurs', couleur, cx, cz, [(r * 0.98, haut), (r * 1.16, haut + r * 0.75), (r * 0.98, haut + r * 0.8),
                                                    (r * 1.3, haut + r * 1.6), (r * 1.05, haut + r * 1.65),
                                                    (r * 1.45, y1 - r * 0.25)], cotes)
    else:
        revolution(a, 'couleurs', couleur, cx, cz, [(r * 0.9, haut), (r * 1.25, y1 - r * 0.25)], cotes)
    f.boite(a, 'couleurs', couleur, cx, cz, r * 2.7, r * 2.7, y1 - r * 0.25, y1, angle)


def fronton(face, couleur, u0, u1, y, haut, e, depuis=-1.0):
    """Fronton triangulaire : tympan dans l'ombre, relief sculpté simplifié, deux rampants en saillie et leur couverture."""
    a, um = face.a, (u0 + u1) / 2
    face.poly(tuple(c * 0.86 for c in couleur[:3]) + (1.0,), [(u0, y), (u1, y), (um, y + haut)], e - 0.35)
    ep = 0.45
    for ua, sens in ((u0, 1), (u1, -1)):  # rampants : dessus, tranche et sous-face
        pts = [(ua, y), (um, y + haut)]
        bas = [(ua + sens * ep * 1.6, y), (um, y + haut - ep)]
        avant = [bas[0], bas[1], pts[1], pts[0]] if sens > 0 else [bas[1], bas[0], pts[0], pts[1]]
        face.poly(couleur, avant, e)
        s = [face.pt(*pts[0], depuis), face.pt(*pts[0], e), face.pt(*pts[1], e), face.pt(*pts[1], depuis)]
        a.ajouter('couleurs', couleur, s, [(0, 1, 2, 3) if sens > 0 else (3, 2, 1, 0)], None)
        s = [face.pt(*bas[0], e - 0.35), face.pt(*bas[0], e), face.pt(*bas[1], e), face.pt(*bas[1], e - 0.35)]
        a.ajouter('couleurs', couleur, s, [(3, 2, 1, 0) if sens > 0 else (0, 1, 2, 3)], None)
    # Groupe sculpté en bas-relief : figure assise au milieu, figures accoudées de plus en plus basses vers les angles
    ombre = tuple(c * 0.72 for c in couleur[:3]) + (1.0,)
    for part, large, h, penche in ((0.5, 0.055, 0.66, 0), (0.39, 0.07, 0.44, 0.5), (0.61, 0.07, 0.44, -0.5), (0.27, 0.07, 0.27, 0.6), (0.73, 0.07, 0.27, -0.6)):
        u, d, t = u0 + (u1 - u0) * part, (u1 - u0) * large, haut * h
        for couche, teinte, dec in ((e - 0.3, ombre, 0.07), (e - 0.22, couleur, 0.0)):
            corps = [(u + d * x + d * penche * y_ + dec, y + 0.1 + t * y_ - dec) for x, y_ in
                     ((-0.9, 0), (0.9, 0), (0.95, 0.28), (0.4, 0.66), (-0.4, 0.66), (-0.95, 0.28))]
            face.poly(teinte, corps, couche)
            r = t * 0.17
            face.poly(teinte, [(u + d * penche * 0.85 + dec + r * math.cos(math.pi * k / 3), y + 0.1 + t * 0.8 - dec + r * math.sin(math.pi * k / 3))
                               for k in range(6)], couche + 0.01)


def balustrade(a, couleur, poly, y, haut=1.0, epais=0.4, matiere='balustres'):
    """Balustrade pleine (balustres dessinés, ou autre texture `matiere`) sur le tour du polygone : socle, balustres, tablette."""
    dedans = f.decaler(poly, -epais)
    n = len(poly)
    for i in range(n):
        j = (i + 1) % n
        p, q = poly[i], poly[j]
        lg = math.hypot(q[0] - p[0], q[1] - p[1])
        s = [(p[0], y, p[1]), (q[0], y, q[1]), (q[0], y + haut, q[1]), (p[0], y + haut, p[1])]
        # un balustre et demi de haut par motif : la texture est calée sur la hauteur de la balustrade
        uv = [(0, 0.5), (lg / MOTIF, 0.5), (lg / MOTIF, 1.0), (0, 1.0)]
        a.ajouter(matiere, couleur, s, [(0, 1, 2, 3)], [uv])
        s = [(p[0], y + haut, p[1]), (q[0], y + haut, q[1]), (dedans[j][0], y + haut, dedans[j][1]), (dedans[i][0], y + haut, dedans[i][1])]
        a.ajouter('couleurs', couleur, s, [(0, 1, 2, 3)], None)
        p, q = dedans[j], dedans[i]
        a.ajouter('couleurs', couleur, [(p[0], y, p[1]), (q[0], y, q[1]), (q[0], y + haut, q[1]), (p[0], y + haut, p[1])], [(0, 1, 2, 3)], None)


def corniche(a, couleur, poly, y, haut, saillie):
    """Corniche à modillons autour du polygone : bandeau, dessous en ombre, dessus."""
    dehors = f.decaler(poly, saillie)
    n = len(poly)
    u = 0.0
    for i in range(n):
        j = (i + 1) % n
        p, q, pd, qd = poly[i], poly[j], dehors[i], dehors[j]
        lg = math.hypot(qd[0] - pd[0], qd[1] - pd[1])
        s = [(p[0], y, p[1]), (q[0], y, q[1]), (qd[0], y + haut * 0.6, qd[1]), (pd[0], y + haut * 0.6, pd[1])]
        a.ajouter('modillons', couleur, s, [(0, 1, 2, 3)], [[(u / MOTIF, 0.5), ((u + lg) / MOTIF, 0.5),
                                                            ((u + lg) / MOTIF, 1.0), (u / MOTIF, 1.0)]])
        f.paroi(a, 'couleurs', couleur, pd, qd, y + haut * 0.6, y + haut)
        u += lg
    f.dessus(a, 'couleurs', couleur, dehors, y + haut)


def toit_brisis(a, couleur, poly, y, brisis, montee, retrait, terrasson=0.6, creux=4.0):
    """Toit à la Mansart sur un polygone quelconque : brisis d'ardoise presque droit (`montee` m pour `brisis` m de recul),
    terrasson à faible pente, dessus plat."""
    bas = f.decaler(poly, -retrait)
    haut = f.decaler(poly, -retrait - brisis)
    fond = f.decaler(poly, -retrait - brisis - creux)
    n = len(poly)
    for (r0, y0), (r1, y1) in (((bas, y), (haut, y + montee)), ((haut, y + montee), (fond, y + montee + terrasson))):
        u = 0.0
        for i in range(n):
            j = (i + 1) % n
            lg = math.hypot(r0[j][0] - r0[i][0], r0[j][1] - r0[i][1])
            pente = math.hypot(y1 - y0, brisis if r0 is bas else creux)
            s = [(r0[i][0], y0, r0[i][1]), (r0[j][0], y0, r0[j][1]), (r1[j][0], y1, r1[j][1]), (r1[i][0], y1, r1[i][1])]
            a.ajouter('ardoise', couleur, s, [(0, 1, 2, 3)],
                      [[(u / MOTIF, 0), ((u + lg) / MOTIF, 0), ((u + lg) / MOTIF, pente / MOTIF), (u / MOTIF, pente / MOTIF)]])
            u += lg
    f.dessus(a, 'couleurs', couleur, fond, y + montee + terrasson)


def vase(a, couleur, cx, cz, y, haut=1.3):
    """Pot à feu sur la balustrade."""
    k = haut / 1.3
    revolution(a, 'couleurs', couleur, cx, cz, [(0.13 * k, y), (0.34 * k, y + 0.6 * k), (0.2 * k, y + 0.95 * k), (0.0, y + 1.3 * k)], 5)


def membre(a, couleur, p, q, r0, r1, cotes=6):
    """Bras, jambe ou queue de dauphin (#665) : tronc de cône entre les points 3D p et q, rayons r0 et r1, bouts arrondis."""
    d = [q[i] - p[i] for i in range(3)]
    lg = math.sqrt(sum(c * c for c in d)) or 1.0
    d = [c / lg for c in d]
    ref = (0.0, 1.0, 0.0) if abs(d[1]) < 0.9 else (1.0, 0.0, 0.0)
    e1 = (d[1] * ref[2] - d[2] * ref[1], d[2] * ref[0] - d[0] * ref[2], d[0] * ref[1] - d[1] * ref[0])
    n = math.sqrt(sum(c * c for c in e1))
    e1 = tuple(c / n for c in e1)
    e2 = (d[1] * e1[2] - d[2] * e1[1], d[2] * e1[0] - d[0] * e1[2], d[0] * e1[1] - d[1] * e1[0])
    rangs = ((-r0 * 0.6, r0 * 0.6), (0.0, r0), (lg, r1), (lg + r1 * 0.6, r1 * 0.6))
    s = [tuple(p[i] + d[i] * t + r * (e1[i] * math.cos(2 * math.pi * k / cotes) + e2[i] * math.sin(2 * math.pi * k / cotes)) for i in range(3))
         for t, r in rangs for k in range(cotes)]
    faces = [(j * cotes + k, j * cotes + (k + 1) % cotes, (j + 1) * cotes + (k + 1) % cotes, (j + 1) * cotes + k)
             for j in range(3) for k in range(cotes)]
    a.ajouter('couleurs', couleur, s, faces + [tuple(range(cotes))[::-1], tuple(range(3 * cotes, 4 * cotes))], None)


def statue(a, couleur, cx, cz, y, haut, cap=0.0, bras='baisses', attribut=None):
    """Figure debout de `haut` m, tournée vers `cap` (direction (sin, cos) en (x, z)) : drapé, buste, tête, bras.
    `bras` : 'baisses', 'plie' ou 'tendu' (bras droit vers l'avant) ; `attribut` : 'rame' ou 'caducee'."""
    k = haut / 8.0  # huit têtes
    sx, cz_ = math.sin(cap), math.cos(cap)

    def pt(droite, y_, avant):
        # droite de la figure : (−cos, sin) quand elle regarde (sin, cos)
        return cx - cz_ * droite * k + sx * avant * k, y + y_ * k, cz + sx * droite * k + cz_ * avant * k
    angle = math.atan2(cz_, sx)  # petit axe du corps vers l'avant
    revolution(a, 'couleurs', couleur, cx, cz, [(1.05 * k, y), (0.95 * k, y + 0.5 * k), (0.8 * k, y + 2.6 * k), (0.92 * k, y + 4.0 * k),
                                                (0.66 * k, y + 4.9 * k), (0.9 * k, y + 6.0 * k), (0.86 * k, y + 6.5 * k),
                                                (0.28 * k, y + 6.8 * k), (0.26 * k, y + 7.0 * k)], 8, 0.68, angle)
    x, y_, z = pt(0, 0, 0.08)
    revolution(a, 'couleurs', couleur, x, z, [(0.26 * k, y + 6.95 * k), (0.42 * k, y + 7.3 * k), (0.42 * k, y + 7.65 * k),
                                              (0.0, y + 8.0 * k)], 7)
    poses = {'baisses': ((1.1, 4.9, 0.15), (0.95, 3.7, 0.5)), 'plie': ((1.15, 5.0, 0.1), (0.55, 5.3, 0.95)),
             'tendu': ((1.0, 6.1, 1.1), (0.9, 6.0, 2.5))}
    for cote, pose in ((1, bras), (-1, 'baisses' if bras != 'baisses' else 'plie')):
        coude, main = poses[pose]
        points = [pt(cote * 0.8, 6.25, 0), pt(cote * coude[0], *coude[1:]), pt(cote * main[0], *main[1:])]
        for p, q in zip(points, points[1:]):
            f.poutre(a, 'couleurs', couleur, p, q, 0.34 * k)
    # Pan de manteau qui tombe de l'épaule gauche
    f.poutre(a, 'couleurs', couleur, pt(-0.7, 6.3, 0.35), pt(0.55, 2.2, 0.75), 0.4 * k)
    if attribut == 'rame':
        f.poutre(a, 'couleurs', couleur, pt(-1.2, 0.0, 0.7), pt(-1.0, 5.4, 0.45), 0.16 * k)
        f.poutre(a, 'couleurs', couleur, pt(-1.22, 0.0, 0.7), pt(-1.14, 2.4, 0.6), 0.5 * k)
    elif attribut == 'caducee':
        f.poutre(a, 'couleurs', couleur, pt(-0.95, 3.0, 0.5), pt(-1.15, 6.6, 0.95), 0.14 * k)
        f.poutre(a, 'couleurs', couleur, pt(-1.75, 6.35, 0.95), pt(-0.55, 6.35, 0.95), 0.22 * k)  # ailes du caducée
        f.poutre(a, 'couleurs', couleur, pt(-0.72, 7.65, 0.0), pt(0.72, 7.65, 0.0), 0.2 * k)      # ailes du pétase
