"""
« Paris, juillet 1880 » (#750) : lanceur de la construction (outils/blender/ville.py) et ce que la ville a de particulier.

    blender -b -P outils/blender/paris.py [-- --detaille | --allege]

- La Seine et ses deux bras, l'île de la Cité, les ponts, les quais bas des pontons, les rives et le décor léger : données de
  outils/ign/paris/1880.json (`iles`, `rives`, `ponts`, `ports`, `terres`) et `decor` de quartiers.json, avec leurs sources.
- Bâti et ponts de 1880 (#751) : mêmes données (`retirer`, `remplacer`, `ponts`, `horizon`) ; façades et toits : immeubles_zinc.py.
- Notre-Dame (#752) : monuments/notre_dame.py, appelé par ville.py.
- Rien de propre à la ville n'est encore dessiné ici : autres monuments (#753 à #755), bateau (#756), vie (#757),
  Champ-de-Mars et Trocadéro (#758).
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'ign'))
import villes  # noqa: E402

villes.choisir('paris')
from ville import lancer  # noqa: E402

lancer()
