"""
Décor de la salle des chroniques rendu dans Blender (#264, partie 2/3). Scène, matières et tuiles : commun.py.

    blender -b -P outils/blender/chroniques.py       # depuis interactifs/archives-oubliees
    python3 outils/blender/assembler.py chroniques

Même pierre, même bois et même lumière que le vestibule ; le tapis central est bleu nuit (l'histoire, les registres).
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import commun  # noqa: E402

# Murs, étagère, table, colonne, caisses, plante, muret, globe, porte du mur de gauche, lutrin des chroniques
commun.rendre_salle('chroniques', [0, 1, 2, 3, 4, 5, 6, 7, 9, 12, 13], sols={2: commun.tapis_bleu}, effets=True)
