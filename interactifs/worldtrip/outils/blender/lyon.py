"""
« Lyon, décembre 1880 » (#859) : lanceur de la construction (outils/blender/ville.py).

    blender -b -P outils/blender/lyon.py [-- --detaille | --allege]

- La Saône, ses quais hauts et deux bas-ports, les ponts où l'on marche : données de outils/ign/lyon/1880.json, avec leurs sources.
- Fourvière, la pente de la Croix-Rousse et le Rhône au loin : vrai relief (`paysage`, outils/blender/paysage.py).
- Rien de propre à la ville pour l'instant : bâti et ponts de 1880 (#860), monuments (#861 à #863), 8 décembre (#865).
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'ign'))
import villes  # noqa: E402

villes.choisir('lyon')
from ville import lancer  # noqa: E402

if __name__ == '__main__':
    lancer()
