"""
Formes communes aux ports des grandes scènes (#552, #584, partagées depuis #660) : places le long d'une rive, navires à quai,
tentes et petites constructions des quais. Rien de propre à une ville : chaque lanceur choisit sa ville (villes.choisir())
avant d'importer ce module, et lui donne ses places.
"""
import math

import retouches
import terrain
from ville import BASSIN, D, Pieces, coque, dans_bassin, lot, pile, polygone_obstacle, rgb, sol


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
