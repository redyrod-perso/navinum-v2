"""
Formes communes aux ports des grandes scènes (#552, #584, partagées depuis #660) : places le long d'une rive, navires à quai,
tentes et petites constructions des quais. Rien de propre à une ville : chaque lanceur choisit sa ville (villes.choisir())
avant d'importer ce module, et lui donne ses places.
"""
import json
import math
import random

import retouches
import terrain
import villes
from ville import BASSIN, D, VILLE, Pieces, coque, dans_bassin, lot, pile, polygone_obstacle, rgb, sol


class Rive:
    """Bord de l'eau de `de` à `a` (le plus court) : places repérées par la distance parcourue et le recul."""

    def __init__(self, de, a):
        self.ligne = retouches.section(BASSIN, de, a)[0]
        self.longueur = retouches.longueur(self.ligne)

    def place(self, s, recul):
        """(x, z, cap vers l'eau) à s m du départ et `recul` m du bord (négatif : sur l'eau). La direction est prise sur
        20 m : le bord de l'IGN a de petits décrochements."""
        (xa, za), (xb, zb) = self.point(s - 10), self.point(s + 10)
        lg = math.hypot(xb - xa, zb - za)
        nx, nz = -(zb - za) / lg, (xb - xa) / lg
        x, z = self.point(s)
        if not dans_bassin(x + nx * 6, z + nz * 6):
            nx, nz = -nx, -nz
        return x - nx * recul, z - nz * recul, math.atan2(nx, nz)

    def point(self, s):
        s = min(max(s, 0.0), self.longueur)
        for (xa, za), (xb, zb) in zip(self.ligne, self.ligne[1:]):
            lg = math.hypot(xb - xa, zb - za)
            if s <= lg and lg > 0:
                return xa + (xb - xa) * s / lg, za + (zb - za) * s / lg
            s -= lg
        return self.ligne[-1]


# ---------- navires à quai ----------

def barre(pc, a, b, epais, couleur):
    """Barre carrée du point a au point b (mât de charge, hauban, vergue)."""
    d = [q - p for p, q in zip(a, b)]
    lg = math.sqrt(sum(v * v for v in d))
    d = [v / lg for v in d]
    u = (d[2], 0.0, -d[0]) if abs(d[1]) < 0.9 else (1.0, 0.0, 0.0)
    n = math.sqrt(sum(v * v for v in u))
    u = [v / n * epais / 2 for v in u]
    w = [v * epais / 2 for v in (d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0])]
    w = [v / (epais / 2) for v in w]
    s = [tuple(p[k] + i * u[k] + j * w[k] for k in range(3)) for p in (a, b) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    pc.ajouter(couleur, s, [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7), (4, 5, 6, 7)])


def trois_mats(geo):
    """Trois-mâts marchand de 34 m à quai, voiles serrées sur les vergues, beaupré."""
    coque(geo, 34, 7.5, 2.6, rgb('#33302c'), 3)
    pc = Pieces(geo)
    barre(pc, (0, 2.6, 16.5), (0, 5.2, 23.0), 0.3, rgb('#5a4632'))
    pc.boite(0, 2.6, -13.0, 4.6, 1.3, 6.0, rgb('#6d553b'))  # dunette
    pc.boite(0, 2.6, 3.0, 2.6, 0.9, 3.0, rgb('#7a6043'))  # panneau de cale
    for u, h in ((-9.52, 23.68), (0.0, 28.1), (9.52, 23.68)):
        for part in (0.55, 0.8):
            pc.boite(0, h * part - 0.45, u, 12.0, 0.45, 0.45, rgb('#ddd2b8'))


def gabare(geo):
    """Gabare de rivière, 18 m : coque large et basse, un mât à voile carrée serrée, barriques sur le pont, gouvernail."""
    coque(geo, 18, 5, 1.1, rgb('#4a3a2b'), 0)
    pc = Pieces(geo)
    bois = rgb('#6d553b')
    pc.cylindre(0, 1.1, 2.0, 0.16, 11.0, bois, cotes=5, r_haut=0.09)
    pc.boite(0, 9.6, 2.0, 8.0, 0.2, 0.2, bois)
    pc.boite(0, 9.15, 2.0, 7.4, 0.45, 0.4, rgb('#b98f5e'))  # voile serrée
    pc.boite(0, 1.1, -6.4, 3.0, 1.2, 2.6, bois)  # rouf
    barre(pc, (0, 1.6, -7.0), (0, 2.6, -9.6), 0.14, bois)  # barre
    for i in range(4):
        for dx in (-0.85, 0.85):
            pc.cylindre(dx, 1.1, -3.6 + i * 1.15, 0.42, 0.85, rgb('#7a5636'), cotes=7, r_haut=0.38)


# ---------- tentes et petites constructions des quais ----------

# Repère : u le long du faîtage, v en travers. Les murs descendent sous le sol : le quai penche un peu.
PIED = -1.0


class Fondue:
    """Géométrie d'une pièce unique, versée dans le lot de sa case : aucun appel de dessin de plus."""

    def __init__(self, lots, x, y, z, angle):
        self.lots, self.x, self.y, self.z = lots, x, y, z
        self.ca, self.sa = math.cos(angle), math.sin(angle)

    def ajouter(self, couleur, sommets, faces, uvs=None):
        poses = [(self.x + u * self.ca + v * self.sa, self.y + h, self.z - u * self.sa + v * self.ca) for u, h, v in sommets]
        self.lots.ajouter(lot(self.x, self.z), 'couleurs', couleur, poses, faces)


class Volume(Pieces):
    """Formes fermées à une seule face, tournée vers le dehors : une toile recto verso montrerait son envers, assombri par
    l'occlusion, à travers l'endroit."""

    def ajouter(self, couleur, s, f):
        self.tourner(couleur, s, f, [sum(p[k] for p in s) / len(s) for k in range(3)])

    def panneau(self, couleur, s, f):
        """Pan de toit ou de mur du bâtiment : son dedans est au milieu de celui-ci."""
        self.tourner(couleur, s, f, (0.0, 1.5, 0.0))

    def tourner(self, couleur, s, f, dedans, vers=1):
        """Faces tournées à l'opposé du point `dedans` (`vers` = -1 : vers lui)."""
        faces = []
        for face in f:
            a, b, c = (s[i] for i in face[:3])
            u, w = [b[k] - a[k] for k in range(3)], [c[k] - a[k] for k in range(3)]
            n = (u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0])
            faces.append(face if vers * sum(n[k] * (a[k] - dedans[k]) for k in range(3)) > 0 else face[::-1])
        self.geo.ajouter(couleur, s, faces)


def deux_pans(pc, a, b, bas, haut, teintes, laizes, dessous=None):
    """Toit à deux pans (faîtage ±a le long de u, bords à ±b), en `laizes` bandes de teintes alternées ; `dessous` : couleur
    de l'envers d'un toit débordant, 6 cm plus bas."""
    for k in range(laizes):
        u0, u1 = -a + 2 * a * k / laizes, -a + 2 * a * (k + 1) / laizes
        s = [(u0, bas, -b), (u1, bas, -b), (u1, haut, 0), (u0, haut, 0), (u0, bas, b), (u1, bas, b)]
        pc.panneau(rgb(teintes[k % len(teintes)]), s, [(0, 1, 2, 3), (4, 5, 2, 3)])
    if dessous:
        s = [(u, h - 0.06, v) for u, h, v in ((-a, bas, -b), (a, bas, -b), (a, haut, 0), (-a, haut, 0), (-a, bas, b), (a, bas, b))]
        pc.tourner(rgb(dessous), s, [(0, 1, 2, 3), (4, 5, 2, 3)], (0.0, 1.5, 0.0), -1)


def pignons(pc, a, b, bas, haut, couleur):
    """Les deux pignons, du pied au faîtage."""
    for u in (-a, a):
        s = [(u, PIED, -b), (u, PIED, b), (u, bas, b), (u, haut, 0), (u, bas, -b)]
        pc.panneau(couleur, s, [(0, 1, 2, 3, 4)])


def abris(lots, obstacles, formes):
    """Tentes, baraques, petites gares… de `abris` (1880.json), au bord des quais ; `formes` : { forme : (dessin, hauteur) }."""
    for a in D['abris']:
        dessin, haut = formes[a['forme']]
        long, large = a['taille']
        x, z, angle = a['x'], a['z'], a['angle']
        dessin(Volume(Fondue(lots, x, sol(x, z), z, angle)), long, large)
        polygone_obstacle(obstacles, a['id'], x, z, long, large, haut, angle)
        if a['forme'] == 'abri':  # barriques couchées au milieu, comme sur les quais
            for u in (-1.6, 1.4):
                px, pz = x + u * math.cos(angle), z - u * math.sin(angle)
                lots.poser('pile-tonneaux', lambda g: pile(g, 'tonneaux'), px, sol(px, pz), pz, angle)
    return len(D['abris'])


# ---------- bateaux échoués à marée basse (#723) ----------

COQUES = ('#2c2b2a', '#26384a', '#4a3527', '#33433a', '#5b2f28', '#3a3a3c')
LISSES = ('#e6ddc6', '#b9472f', '#3f6d8c', '#d9b25a', '#e6ddc6', '#5f8a63')
VOILES = ('#a65b34', '#8f4a2e', '#c9b089', '#b98f5e')
# Sections de la coque, de l'arrière (-1) à l'avant (1) : (place, part de la largeur, relevé de la quille, tonture)
SECTIONS = ((-1.0, 0.62, 0.3, 0.16), (-0.7, 0.86, 0.06, 0.06), (0.0, 1.0, 0.0, 0.0), (0.45, 0.88, 0.0, 0.06), (0.8, 0.48, 0.06, 0.2), (1.0, 0.03, 0.4, 0.34))


class Echoue(Fondue):
    """Géométrie d'un bateau (avant vers +z) couché sur le côté de `gite` radians, posé sur un fond à `y` m, versée dans le lot de sa
    case : un port plein de bateaux ne coûte aucun appel de dessin."""

    def __init__(self, lots, x, y, z, cap, gite, long, large, creux):
        super().__init__(lots, x, y, z, cap)
        self.cg, self.sg = math.cos(gite), math.sin(gite)
        # Le point le plus bas de la coque inclinée touche le fond, la quille un peu enfoncée
        self.y -= min(self.incliner(*p[:2])[1] for s in SECTIONS for p in profil(s, long, large, creux)) + 0.12

    def incliner(self, u, h):
        return u * self.cg + h * self.sg, h * self.cg - u * self.sg

    def ajouter(self, couleur, sommets, faces, uvs=None):
        super().ajouter(couleur, [(*self.incliner(u, h), v) for u, h, v in sommets], faces, uvs)


def profil(section, long, large, creux):
    """Points d'une section, de bâbord à tribord : lisse, bas de la lisse, bouchain, quille, puis l'autre bord."""
    place, part, quille, tonture = section
    v, demi = place * long / 2, part * large / 2
    haut, bas = creux * (1 + tonture), creux * quille
    un = [(demi, haut), (demi * 0.98, haut - 0.22 * creux), (demi * 0.72, bas + 0.26 * creux)]
    return [(u, h, v) for u, h in un] + [(0.0, bas, v)] + [(-u, h, v) for u, h in un[::-1]]


def barque_de_peche(geo, long, large, creux, tirage, detail):
    """Voilier de pêche ponté à un mât : coque à bouchain, lisse de couleur, mât, bôme et voile serrée ou mise à sécher. `tirage` :
    choix propres à ce bateau, les mêmes dans la version allégée."""
    sombre, lisse, toile = rgb(tirage.choice(COQUES)), rgb(tirage.choice(LISSES)), rgb(tirage.choice(VOILES), tirage.uniform(0.9, 1.08))
    seche, mat = tirage.random() < 0.3, long * tirage.uniform(0.86, 1.02)
    sections = SECTIONS if detail else SECTIONS[::2] + SECTIONS[-1:]
    pts = [p for s in sections for p in profil(s, long, large, creux)]
    pc, n = Volume(geo), 7
    dedans = (0.0, creux * 0.6, 0.0)
    for couleur, cotes in ((lisse, (0, 5)), (sombre, (1, 2, 3, 4))):
        faces = [(k * n + c, k * n + c + 1, (k + 1) * n + c + 1, (k + 1) * n + c) for k in range(len(sections) - 1) for c in cotes]
        pc.tourner(couleur, pts, faces, dedans)
    pc.tourner(sombre, pts, [tuple(range(n))], dedans)  # tableau arrière
    pc.tourner(rgb('#9a7c58'), pts, [(k * n, k * n + 6, (k + 1) * n + 6, (k + 1) * n) for k in range(len(sections) - 1)], dedans)  # pont
    bois, pied = rgb('#8a6a47'), long * 0.12
    haut = creux + mat
    barre(pc, (0, creux, pied), (0, haut, pied - 0.25), 0.2, bois)
    if seche:  # voile à demi hissée, qui sèche
        s = [(0, creux + 1.1, pied - 0.3), (0, creux + mat * 0.62, pied - 0.35), (0.25, creux + mat * 0.78, -long * 0.2), (0.1, creux + 1.35, -long * 0.45)]
        geo.ajouter(toile, s, [(0, 1, 2, 3), (3, 2, 1, 0)])
    if not detail:
        return
    barre(pc, (0, creux * 1.25, long * 0.44), (0, creux * 1.6, long * 0.68), 0.14, bois)  # beaupré
    bome = ((0, creux + 1.0, pied - 0.15), (0, creux + 1.25, -long * 0.47))
    barre(pc, *bome, 0.13, bois)
    pc.boite(0, creux, long * 0.3, large * 0.34, 0.28, long * 0.09, rgb('#6d553b'))
    pc.boite(0, creux, -long * 0.22, large * 0.4, 0.34, long * 0.12, rgb('#7a6043'))
    if seche:
        barre(pc, s[1], s[2], 0.1, bois)
    else:
        barre(pc, (0, creux + 1.24, pied - 0.4), (0, creux + 1.45, -long * 0.44), 0.36, toile)
    noir = rgb('#3a332b')
    for cote in (-1, 1):  # haubans, étai
        barre(pc, (cote * large * 0.48, creux, pied - 0.5), (0, haut * 0.86, pied - 0.2), 0.045, noir)
    barre(pc, (0, creux * 1.6, long * 0.67), (0, haut * 0.9, pied - 0.2), 0.045, noir)


def echouer(lots, places, fond, detail):
    """Voiliers de pêche couchés sur la vase : `places` [(x, z, cap, longueur, largeur, au large ?)], `fond(x, z)` : altitude de la vase. Au
    large, où l'on ne va pas, la version simple suffit."""
    for x, z, cap, long, large, au_large in places:
        tirage = random.Random(f'{x:.2f} {z:.2f}')
        gite = tirage.choice((-1, 1)) * tirage.uniform(0.16, 0.3)
        creux = large * 0.46
        geo = Echoue(lots, x, fond(x, z), z, cap, gite, long, large, creux)
        barque_de_peche(geo, long, large, creux, tirage, detail and not au_large)


def ecrire_bateaux(emprises):
    """Emprises des bateaux posés par un lanceur, au format de bateaux.json (bateaux() de ville.py) : { sorte : [[x, z, cap, longueur, largeur]] }."""
    with open(villes.chemin(VILLE, 'bateaux.json'), 'w') as f:
        f.write('{\n' + ',\n'.join(f'"{cle}": [\n' + ',\n'.join(json.dumps([round(v, 3) for v in e]) for e in liste) + '\n]'
                                   for cle, liste in emprises.items()) + '\n}\n')


# ---------- marchandises et filets d'un quai (#723) ----------

def pile_de_bois(geo, variante=0):
    """Pile de poutres sciées de 6 m (bois du Nord), en couches ; emprise 6,2 × 2,6 m, 1,8 m de haut."""
    pc = Volume(geo)
    tirage = random.Random(f'bois {variante}')
    couches = (5, 5, 5, 4) if variante else (5, 5, 4, 2)
    for k, n in enumerate(couches):
        for i in range(n):
            pc.boite(tirage.uniform(-0.12, 0.12), k * 0.44, (i - (n - 1) / 2) * 0.5, 5.9, 0.37, 0.43, rgb('#c9a672', tirage.uniform(0.82, 1.06)))


def filet(geo):
    """Filet de pêche qui sèche sur trois perches : 8 m de long, mailles larges, flotteurs de liège en haut."""
    pc = Pieces(geo)
    bois, maille, liege = rgb('#7d6445'), rgb('#6b4a35'), rgb('#c79a63')
    for u in (-4, 0, 4):
        pc.cylindre(u, -0.3, 0, 0.07, 2.7, bois, cotes=5)

    def haut(u):
        return 2.25 - 0.35 * math.sin(math.pi * abs(u) / 4)

    def brin(a, b, e):
        """Ruban de a à b, épais de e dans le plan du filet."""
        d = (b[0] - a[0], b[1] - a[1])
        lg = math.hypot(*d)
        n = (-d[1] / lg * e / 2, d[0] / lg * e / 2)
        pc.ajouter(maille, [(a[0] + n[0], a[1] + n[1], 0.09), (a[0] - n[0], a[1] - n[1], 0.09), (b[0] - n[0], b[1] - n[1], 0.09), (b[0] + n[0], b[1] + n[1], 0.09)],
                   [(0, 1, 2, 3)])
    pas = [-4 + 0.5 * k for k in range(17)]
    for u in pas:
        brin((u, 0.25), (u, haut(u)), 0.035)
    for part in (0, 0.25, 0.5, 0.75, 1):
        for a, b in zip(pas[::2], pas[2::2]):
            brin((a, 0.25 + (haut(a) - 0.25) * part), (b, 0.25 + (haut(b) - 0.25) * part), 0.07 if part == 1 else 0.035)
    for u in pas[1::3]:
        pc.boule(u, haut(u), 0.09, 0.09, liege)
