"""
« Strasbourg, mai 1880 » (#885) : lanceur de la construction (outils/blender/ville.py) et ce que la ville a de particulier.

    blender -b -P outils/blender/strasbourg.py [-- --detaille | --allege]

- Deux hauteurs d'eau : l'Ill en aval (0 m) et ses quatre bras retenus en amont (`nappes`), avec l'écluse, le déversoir et la sortie des moulins
  (`chutes`) ; données de outils/ign/strasbourg/1880.json, avec leurs sources.
- La plaine autour de la ville : vrai relief (`paysage`, outils/blender/paysage.py).
- Encore à venir : bâti, toits et façades de 1880 (#886), monuments (#887 à #890), vie de la ville (#891).
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'ign'))
import villes  # noqa: E402

villes.choisir('strasbourg')
from ville import lancer  # noqa: E402

if __name__ == '__main__':
    lancer()
