"""
Décor du vestibule rendu dans Blender (#264, partie 1/3). Scène, matières et tuiles : commun.py.

    blender -b -P outils/blender/vestibule.py        # depuis interactifs/archives-oubliees (Blender 4.2 ou plus)
    python3 outils/blender/assembler.py vestibule    # puis : planches de tuiles, optimisation, contrôle du poids

Sorties (blender/, ignoré par git) : rendus/vestibule/sol-<n>.png (64 × 32), bloc-<n>.png (64 × 128) aux indices des
tilesets « sol » et « blocs » de la carte, effet-<n>.png (torches) ; et vestibule.blend, la scène reconstruite.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import commun  # noqa: E402

# Tuiles hautes du vestibule : murs, étagère, colonne, caisses, plante, muret, pupitre, porte du fond
commun.rendre_salle('vestibule', [0, 1, 2, 4, 5, 6, 7, 8, 11], effets=True)
