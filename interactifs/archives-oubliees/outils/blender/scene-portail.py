"""
Scène du portail (#605) : objets détourés et sol dessinés dans l'anneau des Archives oubliées, avec les modèles et les
matières des décors (commun.py), rendus en grand. Images placées dans le domaine public (CC0 1.0).

    blender -b -P outils/blender/scene-portail.py       # depuis interactifs/archives-oubliees
    python3 outils/blender/assembler.py scene-portail

Rendus dans blender/rendus/scene-portail/ (dossier ignoré par git), montés dans public/scene/.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import commun  # noqa: E402

ECHELLE = 8     # un rendu est 8 fois plus grand qu'une tuile du jeu
DOSSIER = os.path.join(commun.RENDUS, 'scene-portail')


def etageres(c):
    """Deux étagères côte à côte : seule, elle ressemble à une caisse."""
    commun.etagere(c)
    copies = [o.copy() for o in c.objects]
    for o in copies:
        o.location.x -= 1
        c.objects.link(o)


OBJETS = {'etageres': etageres, 'lutrin': commun.lutrin, 'globe': commun.globe}


def tapis(c):
    """Sol de la scène : parquet du vestibule et son tapis, 4 tuiles sur 4, vus de dessus."""
    for x in range(-2, 2):
        for y in range(-2, 2):
            avant = set(c.objects)
            (commun.tapis if x in (-1, 0) and y in (-1, 0) else lambda d: commun.sol(d, 0))(c)
            for o in set(c.objects) - avant:
                o.location.x += x
                o.location.y += y


def main():
    os.makedirs(DOSSIER, exist_ok=True)
    commun.scene.cycles.samples = 128
    collections = {}
    for nom, construire in {**OBJETS, 'sol': tapis}.items():
        collections[nom] = commun.collection(nom)
        construire(collections[nom])
    commun.viser(128, 128, 32)
    commun.scene.render.resolution_percentage = 100 * ECHELLE
    for nom, c in collections.items():
        for autre in collections.values():
            autre.hide_render = autre is not c
        if nom == 'sol':
            commun.camera.rotation_euler = (0, 0, 0)
            commun.camera.location = (0, 0, 10)
            commun.camera.data.shift_y = 0
            commun.camera.data.ortho_scale = 4
        commun.scene.render.filepath = os.path.join(DOSSIER, f'{nom}.png')
        commun.bpy.ops.render.render(write_still=True)


main()
