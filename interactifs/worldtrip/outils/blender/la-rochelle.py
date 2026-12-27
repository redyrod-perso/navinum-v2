"""
« La Rochelle vers 1880 » (#717) : lanceur de la construction (outils/blender/ville.py) et ce que la ville a de particulier.

    blender -b -P outils/blender/la-rochelle.py [-- --detaille | --allege]

- Port à marée basse, bassins à flot plus hauts que la mer, vase, baie et côte au loin : données de
  outils/ign/la-rochelle/1880.json (`nappes`, `vases`, `terres`), avec leurs sources.
- Ici, ce qui se dessine : les portes des deux bassins (dessin plausible) et les palissades qui ferment le bout des quais.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'ign'))
import villes  # noqa: E402

villes.choisir('la-rochelle')
from ville import lancer, lot, plaques_de_rue, rgb, sol  # noqa: E402

BOIS, SOMBRE = '#6b5a45', '#4c4034'
# (de, a, bas, haut) : face de chaque porte, à 15 cm du mur, côté mer puis côté bassin
PORTES = [((141.8, 188.4), (141.8, 199.6), -1, 5.6), ((152.2, 187.2), (152.2, 199.8), 3, 5.6),
          ((79.8, 397.2), (79.8, 409.8), -1, 5.6), ((103.6, 396), (105.1, 411), 3, 5.6)]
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


def habiller(lots, obstacles, detail):
    for de, a, bas, haut in PORTES:
        planches(lots, de, a, bas, haut, 0.9, 0.9)
    for de, a in PALISSADES:
        planches(lots, de, a, None, 1.7, 0.3, 0.24)
    return f'{plaques_de_rue(lots, obstacles) if detail else 0} poteaux de plaques, {len(PORTES)} portes de bassin'


lancer(habiller)
