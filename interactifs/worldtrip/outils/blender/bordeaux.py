"""
« Bordeaux vers 1880 » (#551) : lanceur de la construction (outils/blender/ville.py) et ce que la ville a de particulier :
les quais de la Garonne vers 1880 (#552).

    blender -b -P outils/blender/bordeaux.py [-- --detaille | --allege]

- Rives, cales, berges, bâti ôté, rails, arbres et passerelle : données de outils/ign/bordeaux/1880.json, avec leurs sources.
- Ici, ce qui se dessine : trois-mâts le long du quai vertical et leurs grues (« les bateaux peuvent alors venir à quai, et
  être progressivement déchargés par des grues » : Wikipédia, Port de Bordeaux), gabares du port fluvial en amont du pont,
  pontons flottants là où la rive s'envase, appontements sur pilotis, barriques, sacs et charrettes sur les quais ouverts
  (aucun hangar), fontaine des Trois Grâces (1869) et statues de Montaigne et de Montesquieu (1858).
- D'après l'eau-forte de Maxime Lalanne (1873, source `lalanne` de 1880.json) : grande chèvre de levage au bord du quai,
  réverbère au bord de l'eau ; d'après Alfred Smith (source `smith`), réverbères devant l'esplanade des Quinconces.
- Tentes, baraque et abri des quais (#584) : place, taille et sources dans `abris` de 1880.json, formes ici.
- Marché des Capucins en plein air (#557) : étals légers, la halle métallique ne datant que de 1881.
- Non trouvé dans les sources (#549), donc dessin plausible : type et nombre des grues à pivot, places des navires, des
  pontons et de la chèvre, écart entre les réverbères, emplacement exact et taille des statues.
Les monuments faits à la main (#553, #554) ont chacun leur script dans monuments/, nommé par 1880.json.
"""
import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'ign'))
import villes  # noqa: E402

villes.choisir('bordeaux')
import retouches  # noqa: E402
import terrain  # noqa: E402
from ville import (  # noqa: E402
    BASSIN, D, Pieces, boite_obstacle, borne, cercle_obstacle, charrette, coque, dans_bassin, degage, lancer, lot, pile,
    plaques_de_rue, polygone_obstacle, reverbere, rgb, sol, tonneau,
)

# ---------- places le long des rives ----------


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


CALES = {c['id']: c for c in D['cales']}


def rive_de(cale):
    return Rive(CALES[cale]['de'], CALES[cale]['a'])


# Quais verticaux : 906 m de la Douane à l'Entrepôt (1846-1854), 207 m aux Chartrons (1863-1867), entre leurs cales
QUAI_DU_PORT = Rive(CALES['cale-de-la-douane']['de'], CALES['cale-de-l-entrepot']['de'])
QUAI_DES_CHARTRONS = Rive(CALES['cale-de-l-entrepot']['a'], CALES['berge-de-bacalan']['de'])
BOURGOGNE = rive_de('berge-de-bourgogne')
SAINT_MICHEL = rive_de('berge-saint-michel')
BACALAN = rive_de('berge-de-bacalan')
QUEYRIES = rive_de('vasieres-des-queyries')

GRUES = (110, 290, 470, 650, 830)
TROIS_MATS = (200, 380, 560, 740)
CHEVRE = 325  # en amont des Quinconces, comme sur l’eau-forte de Lalanne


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
    """Gabare de la Garonne, 18 m : coque large et basse, un mât à voile carrée serrée, barriques sur le pont, gouvernail."""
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


def navires():
    """Navires amarrés : trois-mâts entre les grues du quai vertical, gabares le long des berges, au large de la pente."""
    res = []

    def ajouter(nom, construire_, rive, s, large, longueur, largeur, demi_tour=False):
        x, z, cap = rive.place(s, -large)
        res.append({'nom': nom, 'construire': construire_, 'x': x, 'z': z, 'cap': cap + math.pi / 2 * (-1 if demi_tour else 1),
                    'longueur': longueur, 'largeur': largeur})
    for k, s in enumerate(TROIS_MATS):
        ajouter('trois-mats', trois_mats, QUAI_DU_PORT, s, 5.2, 34, 7.5, k % 2 == 1)
    ajouter('trois-mats', trois_mats, QUAI_DES_CHARTRONS, 70, 5.2, 34, 7.5)
    for rive, places in ((BOURGOGNE, (150, 215, 262)), (SAINT_MICHEL, (55, 84, 150, 178, 260, 420)), (QUEYRIES, (300,))):
        for k, s in enumerate(places):
            au_large = 52 if rive is QUEYRIES else 24
            ajouter('gabare', gabare, rive, s, au_large, 18, 5, k % 2 == 1)
    return res


# ---------- quais ----------

def grue(geo):
    """Grue à bras sur pivot : socle de pierre, fût, flèche inclinée vers l'eau (+z), tirant, treuil, barrique au crochet."""
    pc = Pieces(geo)
    fer, bois = rgb('#3a3c3e'), rgb('#6d553b')
    pc.cylindre(0, 0, 0, 1.3, 0.5, rgb('#b8a888'), cotes=10)
    pc.cylindre(0, 0.5, 0, 0.32, 5.2, fer, cotes=8, r_haut=0.22)
    barre(pc, (0, 1.2, 0.3), (0, 7.4, 6.6), 0.34, bois)
    barre(pc, (0, 5.6, 0), (0, 7.3, 6.5), 0.1, fer)
    barre(pc, (0, 5.4, 0), (0, 1.2, -1.7), 0.12, fer)
    pc.boite(0, 0.6, -1.4, 1.2, 0.9, 1.0, fer)  # treuil et contrepoids
    for dx in (-0.8, 0.8):
        barre(pc, (dx, 1.05, -1.0), (dx, 1.05, -1.9), 0.08, fer)  # manivelles
    barre(pc, (0, 7.3, 6.5), (0, 4.6, 6.5), 0.06, fer)  # chaîne
    pc.boite(0, 3.8, 6.5, 1.0, 0.75, 0.75, rgb('#7a5636'))


def chevre(geo):
    """Chèvre de levage (bigue) de 18 m : deux jambes de bois penchées vers l'eau (+z), haubans, treuil, crochet."""
    pc = Pieces(geo)
    fer, bois = rgb('#3a3c3e'), rgb('#6d553b')
    tete = (0, 18.0, 7.0)
    for dx in (-2.6, 2.6):
        pc.boite(dx, 0, 0, 1.2, 0.4, 1.2, rgb('#b8a888'))
        barre(pc, (dx, 0.3, 0), (dx * 0.08, *tete[1:]), 0.5, bois)
        barre(pc, tete, (dx * 0.5, 0.4, -9.0), 0.1, fer)
    for part in (0.35, 0.7):  # traverses
        demi = 2.6 * (1 - 0.92 * part)
        barre(pc, (-demi, 18.0 * part, 7.0 * part), (demi, 18.0 * part, 7.0 * part), 0.25, bois)
    pc.boite(0, 0, -9.0, 3.6, 0.4, 1.6, bois)
    pc.boite(0, 0.4, -9.0, 2.2, 0.9, 0.9, fer)  # treuil
    barre(pc, tete, (0, 6.0, 7.0), 0.08, fer)
    pc.boite(0, 5.4, 7.0, 0.35, 0.6, 0.35, fer)


def ponton(geo):
    """Ponton flottant de 26 × 7 m, et sa passerelle de 19 m vers la rive (-z)."""
    pc = Pieces(geo)
    bois, fonce = rgb('#8f7a5c'), rgb('#4a3f33')
    pc.boite(0, -0.5, 0, 26.0, 1.3, 7.0, fonce)
    pc.boite(0, 0.8, 0, 26.2, 0.1, 7.2, bois)
    pc.boite(-9.0, 0.9, 1.4, 4.0, 2.4, 2.6, rgb('#cdbf9c'))  # abri du ponton
    pc.boite(-9.0, 3.3, 1.4, 4.6, 0.2, 3.2, rgb('#6a625a'))
    for dx in (-1.1, 1.1):
        barre(pc, (dx, 0.95, -3.0), (dx, 1.9, -22.0), 0.22, fonce)
        barre(pc, (dx, 1.95, -3.0), (dx, 2.9, -22.0), 0.08, fonce)
    s = [(-1.1, 1.05, -3.0), (1.1, 1.05, -3.0), (1.1, 2.0, -22.0), (-1.1, 2.0, -22.0)]
    pc.ajouter(bois, s, [(0, 1, 2, 3)])
    for dx in (-12.0, 12.0):
        pc.cylindre(dx, 0.9, 3.0, 0.18, 0.5, rgb('#3d3d3d'), cotes=6)


def appontement(geo):
    """Appontement fixe sur pilotis : jetée de 24 × 5 m vers le large (+z), plate-forme en T de 20 × 7 m au bout."""
    pc = Pieces(geo)
    bois, fonce = rgb('#8f7a5c'), rgb('#574a3b')
    pc.boite(0, 1.0, 9.0, 5.0, 0.3, 24.0, bois)
    pc.boite(0, 1.0, 24.5, 20.0, 0.3, 7.0, bois)
    for dz in (2, 7, 12, 17):
        for dx in (-2.1, 2.1):
            pc.boite(dx, -3, dz, 0.35, 4.0, 0.35, fonce)
    for dx in (-9.4, -4.7, 0, 4.7, 9.4):
        for dz in (21.6, 27.4):
            pc.boite(dx, -3, dz, 0.35, 5.0 if dz > 25 else 4.0, 0.35, fonce)


def mobilier_des_quais(lots, obstacles):
    """Bornes et grues des quais verticaux ; barriques, sacs et charrettes sur tous les quais de la rive gauche."""
    n = 0
    for nom, rive in (('port', QUAI_DU_PORT), ('chartrons', QUAI_DES_CHARTRONS)):
        for k in range(int(rive.longueur // 25)):
            x, z, _ = rive.place(12 + k * 25, 1.0)
            if degage(x, z, 0.3):
                lots.poser('borne', borne, x, sol(x, z), z)
                cercle_obstacle(obstacles, f'borne-{nom}-{k}', x, z, 0.24, 0.6)
    for k, s in enumerate(GRUES):
        x, z, cap = QUAI_DU_PORT.place(s, 3.2)
        if degage(x, z, 2.2):
            lots.poser('grue', grue, x, sol(x, z), z, cap)
            cercle_obstacle(obstacles, f'grue-{k}', x, z, 1.9, 5.6)
    x, z, cap = QUAI_DU_PORT.place(CHEVRE, 2.4)
    lots.poser('chevre', chevre, x, sol(x, z), z, cap)
    x, z, cap = QUAI_DU_PORT.place(CHEVRE, 6.9)
    polygone_obstacle(obstacles, 'chevre', x, z, 6.4, 10.6, 4.0, cap)
    # Réverbères : au bord des quais verticaux, et devant l'esplanade des Quinconces
    lampes = [rive.place(35 + 50 * k, 5)[:2] for rive in (QUAI_DU_PORT, QUAI_DES_CHARTRONS)
              for k in range(int((rive.longueur - 40) // 50))]
    lampes += [(-126 + (z + 640) * 10 / 310, z) for z in range(-620, -330, 45)]
    for k, (x, z) in enumerate(lampes):
        if degage(x, z, 0.4) and math.dist((x, z), QUAI_DU_PORT.place(CHEVRE, 6.9)[:2]) > 8:
            lots.poser('reverbere', reverbere, x, sol(x, z), z)
            cercle_obstacle(obstacles, f'reverbere-{k}', x, z, 0.2, 4.3)
    for nom, rive, pas, recul in (('port', QUAI_DU_PORT, 16, 9), ('chartrons', QUAI_DES_CHARTRONS, 15, 9),
                                  ('bourgogne', BOURGOGNE, 24, 22), ('saint-michel', SAINT_MICHEL, 30, 22)):
        for k in range(int(min(rive.longueur, 620) // pas)):
            x, z, cap = rive.place(pas * (k + 0.5) + random.uniform(-6, 6), recul + random.uniform(0, 14))
            quoi = random.choice(['tonneaux', 'tonneaux', 'tonneaux', 'sacs', 'debout', 'charrette'])
            if not degage(x, z, 3.0):
                continue
            angle = cap + random.uniform(-0.3, 0.3)
            if quoi == 'charrette':
                lots.poser('charrette-tonneaux', lambda g: charrette(g, 'tonneaux'), x, sol(x, z), z, angle)
                boite_obstacle(obstacles, f'charrette-{nom}-{k}', x + 0.75 * math.sin(angle), z + 0.75 * math.cos(angle),
                               1.8, 3.9, 1.4, angle)
            elif quoi == 'debout':  # barriques debout, prêtes à embarquer
                for i in range(5):
                    a, b = x + (i % 3) * 0.95, z + (i // 3) * 0.95
                    lots.poser('tonneau', tonneau, a, sol(a, b), b)
                boite_obstacle(obstacles, f'barriques-{nom}-{k}', x + 0.95, z + 0.47, 2.8, 1.8, 0.95)
            else:
                lots.poser(f'pile-{quoi}', lambda g, s_=quoi: pile(g, s_), x, sol(x, z), z, angle)
                polygone_obstacle(obstacles, f'pile-{nom}-{k}', x, z, 2.0, 2.6, 1.6, angle)
            n += 1
    return n


# Tentes, baraque et abri (#584), d'après la photographie du fonds Bertrand (1865-1881) et l'eau-forte de Lalanne (1873).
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


def tente(pc, long, large):
    """Tente de toile écrue, laizes cousues, pans jusqu'au sol, pignons fendus au milieu."""
    a, b, haut = long / 2, large / 2, 4.8
    deux_pans(pc, a, b, 0.35, haut, ('#cbbd99', '#c1b28c'), 5)
    for v in (-b, b):
        pc.panneau(rgb('#a99a78'), [(-a, PIED, v), (a, PIED, v), (a, 0.35, v), (-a, 0.35, v)], [(0, 1, 2, 3)])
    pignons(pc, a, b, 0.35, haut, rgb('#d6caa8'))
    for sens in (-1, 1):
        u = sens * (a + 0.03)  # fente de l'entrée, à peine devant la toile
        pc.panneau(rgb('#4a4034'), [(u, PIED, -0.7), (u, PIED, 0.7), (u, 3.6, 0)], [(0, 1, 2)])
        pc.boite(sens * (a + 0.2), haut - 0.12, 0, 0.5, 0.14, 0.14, rgb('#6d553b'))  # bout du faîtage


def baraque(pc, long, large):
    """Baraque de planches sombres : murs bas, toit débordant à deux pans, porte à deux battants sur un pignon et un côté."""
    a, b, bas, haut = long / 2, large / 2, 2.5, 4.3
    bois, joint, porte = rgb('#6a5542'), rgb('#54432f'), rgb('#86705a')
    for v in (-b, b):
        pc.panneau(bois, [(-a, PIED, v), (a, PIED, v), (a, bas, v), (-a, bas, v)], [(0, 1, 2, 3)])
        for k in range(1, 6):  # couvre-joints
            pc.boite(-a + long * k / 6, 0, v, 0.12, bas, 0.1, joint)
    pignons(pc, a, b, bas, haut, bois)
    deux_pans(pc, a + 0.4, b + 0.45, bas - 0.25, haut + 0.05, ('#574d44',), 1, '#4a4038')
    pc.boite(a, PIED, 0, 0.12, 2.2 - PIED, 2.4, porte)
    pc.boite(a, PIED, 0, 0.16, 2.2 - PIED, 0.08, joint)
    pc.boite(0, PIED, -b, 2.4, 2.1 - PIED, 0.24, porte)


def abri_ouvert(pc, long, large):
    """Abri ouvert : toile à deux pans sur des poteaux, caisses dessous."""
    a, b, bas, haut = long / 2, large / 2, 2.6, 4.4
    bois = rgb('#6d553b')
    for k in range(5):
        for v in (-b + 0.2, b - 0.2):
            pc.boite(-a + 0.2 + (long - 0.4) * k / 4, PIED, v, 0.18, bas - PIED, 0.18, bois)
    for v in (-b + 0.2, b - 0.2):
        pc.boite(0, bas - 0.15, v, long, 0.16, 0.16, bois)
    for u in (-a + 0.2, a - 0.2):  # entrait et poinçon
        pc.boite(u, bas - 0.15, 0, 0.16, 0.16, large - 0.4, bois)
        pc.boite(u, bas, 0, 0.14, haut - bas, 0.14, bois)
    deux_pans(pc, a + 0.3, b + 0.3, bas - 0.1, haut, ('#cbbd99', '#c1b28c'), 6, '#b5a783')
    for u, v, h in ((-5.6, -1.2, 1.1), (-4.0, -1.3, 0.8), (-5.0, 1.0, 0.8), (4.6, 1.2, 1.2), (6.0, 0.9, 0.7)):
        pc.boite(u, -0.3, v, 1.4, h + 0.3, 1.2, rgb('#a58658'))


ABRIS = {'tente': (tente, 4.8), 'baraque': (baraque, 4.35), 'abri': (abri_ouvert, 4.4)}  # forme : dessin, hauteur


def abris(lots, obstacles):
    """Tentes, baraque et abri de `abris` (1880.json), au bord des quais."""
    for a in D['abris']:
        dessin, haut = ABRIS[a['forme']]
        long, large = a['taille']
        x, z, angle = a['x'], a['z'], a['angle']
        dessin(Volume(Fondue(lots, x, sol(x, z), z, angle)), long, large)
        polygone_obstacle(obstacles, a['id'], x, z, long, large, haut, angle)
        if a['forme'] == 'abri':  # barriques couchées au milieu, comme sur les quais
            for u in (-1.6, 1.4):
                px, pz = x + u * math.cos(angle), z - u * math.sin(angle)
                lots.poser('pile-tonneaux', lambda g: pile(g, 'tonneaux'), px, sol(px, pz), pz, angle)
    return len(D['abris'])


def debarcaderes(lots):
    """Pontons flottants (rives envasées) et appontements sur pilotis (Douane ; embarcadère de la gare d'Orléans, porté sur la
    carte de l'état-major). On n'y monte pas : le bord de l'eau arrête le personnage."""
    n = 0
    for rive, s, large in ((BACALAN, 60, 25), (BACALAN, 130, 25), (BOURGOGNE, 75, 25)):
        x, z, cap = rive.place(s, -large)
        lots.poser('ponton', ponton, x, 0, z, cap)
        n += 1
    gare = min(range(0, int(QUEYRIES.longueur), 5), key=lambda s: math.dist(QUEYRIES.point(s), (482, -42)))
    for rive, s in ((BOURGOGNE, 22), (QUEYRIES, gare)):
        x, z, cap = rive.place(s, 0)
        lots.poser('appontement', appontement, x, 0, z, cap)
        n += 1
    return n


# ---------- places ----------

def silhouette(pc, x, y, z, haut, couleur, angle=0.0):
    """Figure debout drapée (statue) : robe évasée, buste, bras, tête."""
    e = haut / 3.0
    pc.cylindre(x, y, z, 0.42 * e, 1.7 * e, couleur, cotes=8, r_haut=0.27 * e)
    pc.cylindre(x, y + 1.7 * e, z, 0.27 * e, 0.75 * e, couleur, cotes=8, r_haut=0.32 * e)
    pc.cylindre(x, y + 2.45 * e, z, 0.1 * e, 0.12 * e, couleur, cotes=6)
    pc.boule(x, y + 2.76 * e, z, 0.2 * e, couleur)
    c, s = math.cos(angle), math.sin(angle)
    for cote in (-1, 1):
        epaule = (x + cote * 0.32 * e * c, y + 2.35 * e, z - cote * 0.32 * e * s)
        barre(pc, epaule, (epaule[0] + cote * 0.12 * e * c + 0.25 * e * s, y + 1.45 * e, epaule[2] - cote * 0.12 * e * s + 0.25 * e * c),
              0.16 * e, couleur)


def trois_graces(geo):
    """Fontaine des Trois Grâces (1869), 10 m : bassin, piédestal de marbre, vasque de fonte, trois figures dos à dos, vase."""
    pc = Pieces(geo)
    pierre, marbre, fonte, eau = rgb('#c9bfa8'), rgb('#d9cfc0'), rgb('#4e5a50'), rgb('#7f9a96')
    pc.cylindre(0, 0, 0, 4.4, 0.25, pierre, cotes=20)
    for r0, r1 in ((4.0, 3.6),):  # margelle : anneau
        n = 20
        s = [(r * math.cos(2 * math.pi * i / n), y, r * math.sin(2 * math.pi * i / n))
             for r, y in ((r0, 0.25), (r0, 0.95), (r1, 0.95), (r1, 0.25)) for i in range(n)]
        pc.ajouter(pierre, s, [(k * n + i, k * n + (i + 1) % n, (k + 1) * n + (i + 1) % n, (k + 1) * n + i)
                               for k in range(3) for i in range(n)])
    pc.cylindre(0, 0.25, 0, 3.6, 0.45, eau, cotes=20)
    pc.cylindre(0, 0.7, 0, 1.3, 0.5, marbre, cotes=12)
    pc.cylindre(0, 1.2, 0, 0.9, 2.2, marbre, cotes=12, r_haut=0.75)
    pc.cylindre(0, 3.4, 0, 0.8, 0.7, fonte, cotes=16, r_haut=2.5)  # vasque
    pc.cylindre(0, 4.1, 0, 2.6, 0.15, fonte, cotes=16)
    pc.cylindre(0, 4.25, 0, 0.9, 0.7, fonte, cotes=10, r_haut=0.75)
    for k in range(3):
        a = 2 * math.pi * k / 3
        silhouette(pc, 0.62 * math.sin(a), 4.95, 0.62 * math.cos(a), 2.9, fonte, a)
    pc.cylindre(0, 7.7, 0, 0.35, 0.5, fonte, cotes=10, r_haut=1.0)
    pc.cylindre(0, 8.2, 0, 1.05, 0.12, fonte, cotes=12)
    pc.cylindre(0, 8.32, 0, 0.3, 1.0, fonte, cotes=8, r_haut=0.12)
    pc.boule(0, 9.6, 0, 0.35, fonte)


def ecrivain(geo):
    """Statue de marbre sur son piédestal : Montaigne et Montesquieu, même silhouette (détails non trouvés)."""
    pc = Pieces(geo)
    pierre, marbre = rgb('#c9bfa8'), rgb('#ece8de')
    pc.boite(0, -0.3, 0, 3.0, 0.6, 3.0, pierre)
    pc.boite(0, 0.3, 0, 2.0, 2.4, 2.0, pierre)
    pc.boite(0, 2.7, 0, 2.3, 0.25, 2.3, pierre)
    silhouette(pc, 0, 2.95, 0, 3.0, marbre)
    pc.boite(0.55, 2.95, -0.25, 0.5, 1.2, 0.5, marbre)  # pile de livres


# Fontaine : coordonnées de sa notice ; statues : de part et d'autre de l'esplanade (emplacement exact à vérifier)
PLACES = (('trois-graces', trois_graces, -64, -10, 4.4, 9.5, 0.0), ('montaigne', ecrivain, -290, -575, 1.7, 6.0, math.pi),
          ('montesquieu', ecrivain, -275, -365, 1.7, 6.0, 0.0))


# Marché des Capucins (#557), en plein air : la halle métallique ne date que de 1881 (source `capucins` de 1880.json).
# Deux rangées d'étals de part et d'autre d'une allée, le long du côté nord de la place ; dessin plausible. Repère de la
# place : u le long de l'allée, v en travers (nord négatif), comme une halle (outils/ign/halles.py).
CAPUCINS = {'x': 118.0, 'z': 1202.0, 'angle': -0.2935}
PLACES_ETALS = (-9.0, -3.0, 3.0, 9.0)
RANGEE = 3.2  # v du centre des étals (allée de 4,4 m)


def etal_leger(geo, toile):
    """Étal de légumes de 1,6 × 3 m, devanture vers +x, sous une toile unie : des boîtes seulement, bien plus léger que
    etal() et abri() de ville.py (le quartier Saint-Michel est au plafond de poids)."""
    pc = Pieces(geo)
    bois = rgb('#7a5636')
    for dx, haut in ((-0.75, 2.0), (0.75, 2.3)):
        for dz in (-1.45, 1.45):
            pc.boite(dx, 0, dz, 0.07, haut, 0.07, bois)
    pc.boite(0, 0.8, 0, 1.6, 0.08, 3.0, rgb('#8a6440'))
    for k, couleur in enumerate(('#5b8a39', '#c97a2b', '#7fa04a', '#e3dcc0')):  # choux, carottes, poireaux, navets
        z = -1.05 + k * 0.7
        pc.boite(0, 0.88, z, 1.3, 0.14, 0.6, rgb('#c9a46a'))
        pc.boite(0, 1.02, z, 1.2, 0.16, 0.52, rgb(couleur), haut_x=0.7)
    s = [(-0.95, 2.0, -1.6), (0.95, 2.3, -1.6), (0.95, 2.3, 1.6), (-0.95, 2.0, 1.6)]
    pc.ajouter(rgb(toile), s, [(0, 1, 2, 3)])
    for x, y in ((0.95, 2.3), (-0.95, 2.0)):  # rabats : sans eux, la toile se voit par la tranche depuis l'allée
        pc.ajouter(rgb(toile), [(x, y, -1.6), (x, y, 1.6), (x, y - 0.3, 1.6), (x, y - 0.3, -1.6)], [(0, 1, 2, 3)])


def marche_des_capucins(lots, obstacles):
    ca, sa = math.cos(CAPUCINS['angle']), math.sin(CAPUCINS['angle'])
    n = 0
    for cote, toile in ((-1, '#d9cba6'), (1, '#a65a44')):
        for u in PLACES_ETALS:
            x, z = CAPUCINS['x'] + u * ca + cote * RANGEE * sa, CAPUCINS['z'] - u * sa + cote * RANGEE * ca
            angle = CAPUCINS['angle'] + cote * math.pi / 2  # devanture vers l'allée
            lots.poser(f'etal-leger-{cote}', lambda g, t=toile: etal_leger(g, t), x, sol(x, z), z, angle)
            polygone_obstacle(obstacles, f'capucins-etal-{n}', x, z, 1.9, 3.2, 2.3, angle)
            n += 1
    return n


def habiller(lots, obstacles, detail):
    if not detail:  # de loin : la fontaine seulement
        nom, construire_, x, z = PLACES[0][:4]
        lots.poser(nom, construire_, x, sol(x, z), z)
        return 'fontaine'
    n = mobilier_des_quais(lots, obstacles)
    a = abris(lots, obstacles)
    d = debarcaderes(lots)
    for nom, construire_, x, z, r, haut, angle in PLACES:
        lots.poser('ecrivain' if construire_ is ecrivain else nom, construire_, x, sol(x, z), z, angle)
        cercle_obstacle(obstacles, nom, x, z, r, haut)
    e = marche_des_capucins(lots, obstacles)
    return (f'{e} étals, {n} piles et charrettes, {a} tentes et baraques, {len(GRUES)} grues, une chèvre, {d} débarcadères, '
            f'{len(PLACES)} statues et fontaine, '
            f'{plaques_de_rue(lots, obstacles)} poteaux de plaques')


lancer(habiller, navires())
