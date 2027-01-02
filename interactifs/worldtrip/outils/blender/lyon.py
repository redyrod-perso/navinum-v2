"""
« Lyon, décembre 1880 » (#859) : lanceur de la construction (outils/blender/ville.py) et ce que la ville a de particulier.

    blender -b -P outils/blender/lyon.py [-- --detaille | --allege]

- La Saône, ses quais hauts et deux bas-ports : données de outils/ign/lyon/1880.json, avec leurs sources.
- Fourvière, la pente de la Croix-Rousse et le Rhône au loin : vrai relief (`paysage`, outils/blender/paysage.py).
- Bâti de 1880 (#860) : mêmes données (`retirer`, `remplacer`, `aspects`) ; façades, toits et cheminées : immeubles_hauts.py ; pont du Change en
  pierre, pont La Feuillée et deux passerelles suspendus : pont_suspendu.py ; portes des passages : portes.py.
- Ici : les becs de gaz des quais et des places. Leurs places ne sont pas dans les sources : dessin plausible.
- Monuments des niveaux 1 (#861), 2 (#862) et 3 (#863) : outils/blender/monuments/, pierre commune dans pierre_de_lyon.py ; Fourvière, hors de la zone, va dans
  lyon-lointain.glb (basilique_en_chantier.py).
- 8 décembre (#865) : aucun modèle ne change. Les lumignons aux fenêtres et les cheminées qui fument sont des places (lumignons.py), que le jeu lit.
- Passages où l'on marche (#864) : passages_couverts.py, dans lyon-passages.glb ; `couloirs` de 1880.json.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'ign'))
import villes  # noqa: E402

villes.choisir('lyon')
import lumignons  # noqa: E402
import terrain  # noqa: E402
from port import Rive  # noqa: E402
from ville import D, cercle_obstacle, dans_bassin, dans_contour, degage, lancer, plaques_de_rue, pres_d_un_pont, reverbere, sol  # noqa: E402

# Quais : (de, vers, pas, recul depuis l'eau), en m ; places : (x, z) un à un
QUAIS = (((162, -470), (132, -140), 38, 2.2), ((149, -560), (100, 0), 38, 2.2), ((222, -660), (342, -340), 38, 2.2))
PLACES = ((-66, -20), (-38, -52), (100, -415), (64, -437), (22, -590), (-8, -566), (376, -444), (420, -452), (470, -770), (540, -745), (470, -738),
          (532, -778), (222, -920), (258, -920), (222, -962), (258, -962))

MAISONS_A_LUMIGNONS, CHEMINEES_ALLUMEES = 0.75, 0.2   # parts plausibles, sans source


def libre(x, z):
    return (degage(x, z, 0.4) and dans_contour(x, z) and not dans_bassin(x, z) and not pres_d_un_pont(x, z, 4)
            and all(math.hypot(x - p['de'][0], z - p['de'][1]) > 14 for p in D['ports'])
            and not any(terrain.distance_ligne((x, z), b['emprise'] + b['emprise'][:1])[0] < 1.6 or terrain.dans(x, z, b['emprise'])
                        for b in D['batiments'] if math.dist(b['emprise'][0], (x, z)) < 150))


def becs_de_gaz(lots, obstacles):
    """Becs de gaz au bord des quais et sur les places ; rend leur nombre."""
    points = list(PLACES)
    for de, vers, pas, recul in QUAIS:
        rive = Rive(de, vers)
        points += [rive.place(s, recul)[:2] for s in range(12, int(rive.longueur), pas)]
    poses = []
    for x, z in points:
        if libre(x, z) and all(math.dist((x, z), p) > 15 for p in poses):
            lots.poser('reverbere', reverbere, x, sol(x, z), z)
            cercle_obstacle(obstacles, f'reverbere-{len(poses)}', x, z, 0.2, 4.3)
            poses.append((x, z))
    return len(poses)


def habiller(lots, obstacles, detail):
    if not detail:
        return 'rien de plus'
    fenetres, fumees = lumignons.ecrire(MAISONS_A_LUMIGNONS, CHEMINEES_ALLUMEES)
    return f'{fenetres} fenêtres à lumignons, {fumees} cheminées qui fument, {becs_de_gaz(lots, obstacles)} becs de gaz, {plaques_de_rue(lots, obstacles)} poteaux de plaques'


if __name__ == '__main__':
    lancer(habiller)
