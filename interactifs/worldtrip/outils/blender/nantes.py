"""
« Nantes vers 1880 » (#659) : lanceur de la construction (outils/blender/ville.py).

    blender -b -P outils/blender/nantes.py [-- --detaille | --allege]

Rien de propre à la ville n'est encore dessiné ici : bras de la Loire, Erdre, île Feydeau et ponts provisoires viennent des
données de outils/ign/nantes/1880.json. Quais, port et chemin de fer : #660 ; monuments : #661, #664, #665.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'ign'))
import villes  # noqa: E402

villes.choisir('nantes')
from ville import lancer  # noqa: E402

lancer()
