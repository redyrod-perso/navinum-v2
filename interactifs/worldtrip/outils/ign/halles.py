"""
Grande scène « Marseille vers 1880 » : halles de Noailles (#491, partie 2), halle des Capucins et halles Delacroix.
Données partagées par outils/blender/marseille.py (modèle, obstacles) et outils/ign/carte.py (plan de la mini-carte,
#512). Python 3 seul.

Halles ouvertes sur les côtés : on y entre entre les piliers ; piliers et étals sont des obstacles. Repère de la halle :
u le long (angle comme une pièce posée : u vers (cos a, -sin a)), v en travers ; allée centrale le long de u, allée
en travers au milieu (Capucins) ; une rangée d'étals de chaque côté de l'allée centrale, tournés vers elle.
Emplacements du plan : « à la halle » dans l'allée, « devant un étal » face à un étal (src/scenes/marseille/plan.json).
`toit` : couleur du toit (tuiles aux Capucins, zinc à Delacroix), pour le modèle et le plan.
"""
import math

HALLES = [
    {'id': 'capucins', 'nom': 'halle des Capucins', 'x': 446.0, 'z': -154.5, 'angle': 0.0, 'long': 20.0,
     'large': 12.0, 'piliers': 'pierre', 'toit': '#b8623d', 'etals': (-6.6, -3.4, 3.4, 6.6),
     'sortes': ['legumes', 'fruits', 'epices', 'legumes', 'oranges', 'fruits', 'citrons', 'legumes']},
    # Emprise du bâtiment bas d'aujourd'hui (règle « halles-delacroix » de outils/ign/1880.json), prolongée de 6 m
    # vers le cours Saint-Louis
    {'id': 'delacroix', 'nom': 'halles Delacroix', 'x': 327.9, 'z': -100.6, 'angle': 0.425, 'long': 17.0,
     'large': 13.0, 'piliers': 'fonte', 'toit': '#8a96a0', 'etals': (-3.2, 0.0, 3.2),
     'sortes': ['poissons', 'poissons', 'coquillages', 'poissons', 'coquillages', 'poissons']},
]
RANGEE_HALLE = 2.4  # v du centre des étals (allée centrale de 3 m)


def dans_halle(h, u, v):
    """Point (x, z) du repère (u, v) de la halle h."""
    ca, sa = math.cos(h['angle']), math.sin(h['angle'])
    return h['x'] + u * ca + v * sa, h['z'] - u * sa + v * ca


def emprise_halle(h):
    """Coins [(x, z)] du rectangle couvert par le toit de la halle h (pourtour des piliers)."""
    a, b = h['long'] / 2, h['large'] / 2
    return [dans_halle(h, u, v) for u, v in ((-a, -b), (a, -b), (a, b), (-a, b))]
