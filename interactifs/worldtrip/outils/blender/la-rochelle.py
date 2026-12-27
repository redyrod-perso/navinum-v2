"""
« La Rochelle vers 1880 » (#717) : lanceur de la construction (outils/blender/ville.py) et ce que la ville a de particulier.

    blender -b -P outils/blender/la-rochelle.py [-- --detaille | --allege]

- Port à marée basse, bassins à flot plus hauts que la mer, vase, baie et côte au loin : données de
  outils/ign/la-rochelle/1880.json (`nappes`, `vases`, `terres`), avec leurs sources.
- Gabut, canal, remparts, rails, bâti ôté ou refait (#718) : mêmes données ; église Saint-Jean et rempart : outils/blender/monuments/.
- Ici, ce qui se dessine : les portes des deux bassins et les vannes du canal (dessin plausible), les palissades qui ferment le bout
  des quais, les plaques tournantes des rails (plan de 1873), et hors de la zone où l'on marche : les deux gares et les maisons de
  la ville close, sans détail.
- Non trouvé dans les sources, donc dessin plausible : hauteur et toit des gares (emprises : plan de 1873), chaque maison au loin
  (les îlots de la carte de l'état-major sont remplis de rangs de maisons).
"""
import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'ign'))
import villes  # noqa: E402

villes.choisir('la-rochelle')
import terrain  # noqa: E402
from port import Fondue  # noqa: E402
from ville import FACADES, Pieces, dessus_du_sol, lancer, lot, plaques_de_rue, quartier, rgb, sol  # noqa: E402

BOIS, SOMBRE = '#6b5a45', '#4c4034'
# (de, a, bas, haut) : face de chaque porte, à 15 cm du mur, côté mer puis côté bassin
PORTES = [((141.8, 188.4), (141.8, 199.6), -1, 5.6), ((152.2, 187.2), (152.2, 199.8), 3, 5.6),
          ((79.8, 397.2), (79.8, 409.8), -1, 5.6), ((103.6, 396), (105.1, 411), 3, 5.6),
          ((254.5, -36), (267.5, -21), 3, 7)]  # vannes du canal Maubec
# Bouts du quai où s'arrête la promenade, le long du contour
PALISSADES = [((80, 400), (103, 400)), ((297, 400), (345, 400))]


def planches(lots, de, a, bas, haut, pas, large):
    """Planches verticales de `de` à `a`, deux traverses."""
    lg = math.dist(de, a)
    ux, uz = (a[0] - de[0]) / lg, (a[1] - de[1]) / lg
    for k in range(int(lg / pas)):
        t = (k + 0.5) * pas
        x, z = de[0] + ux * t, de[1] + uz * t
        b = bas if bas is not None else sol(x, z) - 0.2
        h = haut if bas is not None else b + haut
        d = large / 2
        s = [(x - ux * d, b, z - uz * d), (x + ux * d, b, z + uz * d), (x + ux * d, h, z + uz * d), (x - ux * d, h, z - uz * d)]
        lots.ajouter(lot(x, z), 'couleurs', rgb(BOIS if k % 2 else SOMBRE), s, [(0, 1, 2, 3), (3, 2, 1, 0)])


# Plaques tournantes (x, z) des rails des bassins, 1873
PLAQUES_TOURNANTES = [(301, 352.6)]

SOL_AU_LOIN = 6.4  # m : hauteur des `terres` autour de la ville
# Gares hors du contour (x, z du centre, longueur est-ouest, longueur nord-sud, hauteur des murs) : gare d'Orléans (1857), gare des Charentes (1872)
GARES = [(252, 565, 22, 130, 7), (292, 517, 20, 95, 8), (328, 517, 20, 95, 8), (310, 474, 56, 12, 9), (358, 726, 22, 40, 7)]
# Ville close au-delà du contour, entre lui et les remparts (carte de l'état-major) ; PLACE : la place d'Armes, vide
VILLE_AU_LOIN = [
    [(-95, -500), (-85, -700), (-70, -765), (-5, -785), (45, -870), (85, -985), (310, -965), (420, -1055), (600, -935), (712, -905), (735, -810),
     (782, -660), (875, -610), (850, -542), (812, -535), (812, -345), (850, -335), (876, -240), (835, -178), (768, -175), (755, -40), (645, -35),
     (560, -98), (398, -112), (398, -345), (285, -455), (-120, -455)],
    [(400, -50), (525, -50), (585, -5), (598, 95), (555, 185), (480, 240), (400, 250)]]
PLACE = [(-125, -565), (110, -530), (110, -440), (-125, -440)]


def volume_au_loin(lots, x, z, angle, long, large, murs, montee, facade, toit):
    """Bâtiment sans détail : quatre murs, un toit à deux pans, faîtage dans la longueur."""
    ca, sa = math.cos(angle), math.sin(angle)
    a, b, y = long / 2, large / 2, SOL_AU_LOIN

    def p(u, v, h):
        return x + u * ca - v * sa, y + h, z + u * sa + v * ca
    s = [p(-a, -b, 0), p(a, -b, 0), p(a, b, 0), p(-a, b, 0), p(-a, -b, murs), p(a, -b, murs), p(a, b, murs), p(-a, b, murs), p(-a, 0, murs + montee), p(a, 0, murs + montee)]
    cle = f'{quartier(x, z)}-loin'
    lots.ajouter(cle, 'couleurs', facade, s, [(4, 5, 1, 0), (6, 7, 3, 2), (5, 9, 6, 2, 1), (7, 8, 4, 0, 3)])
    lots.ajouter(cle, 'couleurs', toit, s, [(8, 9, 5, 4), (9, 8, 7, 6)])


def ville_au_loin(lots):
    """Rangs de maisons le long de rues parallèles, comme les îlots de la carte ; un jardin de temps en temps."""
    tirage = random.Random('ville-au-loin')
    ux, uz = math.cos(0.14), math.sin(0.14)
    n = 0
    for rang in range(-50, 20):
        for k in range(-20, 60):
            u, v = k * 18 + (k // 5) * 8, rang * 29
            x, z = u * ux - v * uz, u * uz + v * ux
            coins = [(x + a * ux - b * uz, z + a * uz + b * ux) for a in (-9, 9) for b in (-11, 11)]
            if not any(all(terrain.dans(*c, zone) for c in coins) for zone in VILLE_AU_LOIN) or terrain.dans(x, z, PLACE) or tirage.random() < 0.14:
                continue
            facade = rgb(FACADES[tirage.randrange(len(FACADES))], tirage.uniform(0.72, 0.86))
            toit = rgb(tirage.choice(('#8f6a58', '#86604f', '#977263', '#7d5f52')), tirage.uniform(0.88, 1.02))
            volume_au_loin(lots, x, z, math.atan2(uz, ux), 17.6, 21, tirage.uniform(8, 12), tirage.uniform(3, 4), facade, toit)
            n += 1
    return n


def plaque_tournante(lots, x, z):
    """Plateau de bois au ras du sol et ses deux voies en croix."""
    y = max(dessus_du_sol(x + dx, z + dz) for dx in (-2.4, 0, 2.4) for dz in (-2.4, 0, 2.4))
    pc = Pieces(Fondue(lots, x, y, z, 0))
    pc.cylindre(0, -0.3, 0, 2.5, 0.32, rgb('#6d655a'), cotes=16)
    for angle in (0, math.pi / 2):
        for c in (-0.72, 0.72):
            pc.boite(c * math.sin(angle), 0.02, c * math.cos(angle), 4.8, 0.05, 0.09, rgb('#4b4641'), angle)


def habiller(lots, obstacles, detail):
    for de, a, bas, haut in PORTES:
        planches(lots, de, a, bas, haut, 0.9, 0.9)
    for de, a in PALISSADES:
        planches(lots, de, a, None, 1.7, 0.3, 0.24)
    for x, z, est, nord, murs in GARES:
        couche = est >= nord
        volume_au_loin(lots, x, z, 0 if couche else math.pi / 2, max(est, nord), min(est, nord), murs, 3.5, rgb('#d9cfb8'), rgb('#7c828a'))
    maisons = ville_au_loin(lots)
    if detail:
        for x, z in PLAQUES_TOURNANTES:
            plaque_tournante(lots, x, z)
    return f'{plaques_de_rue(lots, obstacles) if detail else 0} poteaux de plaques, {len(PORTES)} portes et vannes, {len(GARES)} bâtiments de gare et {maisons} maisons au loin'


lancer(habiller)
