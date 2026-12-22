"""
« Bordeaux vers 1880 » (#551) : lanceur de la construction (outils/blender/ville.py). Rien de particulier encore : les
quais de 1880 (#552) et les monuments faits à la main (#553, #554) viendront s'y ajouter.

    blender -b -P outils/blender/bordeaux.py [-- --detaille | --allege]
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'ign'))
import villes  # noqa: E402

villes.choisir('bordeaux')
from ville import lancer  # noqa: E402

lancer()
