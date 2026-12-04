"""
Décor de l'observatoire rendu dans Blender (#264, partie 2/3). Scène, matières et tuiles : commun.py.

    blender -b -P outils/blender/observatoire.py     # depuis interactifs/archives-oubliees
    python3 outils/blender/assembler.py observatoire

Même pierre, même bois et même lumière que le vestibule ; sol de dalles bleu nuit et, sous la vitrine, une mosaïque du
ciel étoilé (la science, les astres).
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import commun  # noqa: E402

# Murs, étagère, table, colonne, plante, muret, vitrine scellée, lunette astronomique
commun.rendre_salle('observatoire', [0, 1, 2, 3, 4, 6, 7, 10, 14],
                    sols={0: lambda c: commun.dalle_sombre(c, 0), 1: lambda c: commun.dalle_sombre(c, 1), 2: commun.ciel},
                    effets=True)
