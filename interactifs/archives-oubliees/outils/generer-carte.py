#!/usr/bin/env python3
"""
Carte de la salle du prototype (phase 1, #260), au format JSON de Tiled (carte isométrique 64 × 32), écrite dans
public/cartes/salle-archives.json. Elle s'ouvre et se modifie dans Tiled (https://www.mapeditor.org, libre) ; ce
script n'est qu'un point de départ reproductible : une fois la carte retouchée dans Tiled, ne plus le relancer.

    python3 outils/generer-carte.py        # depuis interactifs/archives-oubliees

Calques (noms lus par le jeu, src/monde/carte.js) : sol, murs, obstacles, collisions (invisible), objets.
"""
import json
import os
import random

ICI = os.path.dirname(os.path.abspath(__file__))
SORTIE = os.path.join(ICI, '..', 'public', 'cartes', 'salle-archives.json')

LARGEUR, HAUTEUR = 18, 14
SOL, BLOCS, COLLISION = 1, 5, 16  # firstgid des trois tilesets
BLOC = {nom: BLOCS + i for i, nom in enumerate(
    ['mur-rangee', 'mur-colonne', 'etagere', 'table', 'colonne', 'caisses', 'plante', 'muret', 'pupitre', 'globe', 'vitrine'])}


def grille():
    return [[0] * LARGEUR for _ in range(HAUTEUR)]


def aplatir(g):
    return [v for rangee in g for v in rangee]


sol, murs, obstacles = grille(), grille(), grille()
rnd = random.Random(2049)
for y in range(HAUTEUR):
    for x in range(LARGEUR):
        sol[y][x] = SOL + (1 if rnd.random() < 0.18 else 0)
for y in range(6, 10):
    for x in range(7, 11):
        sol[y][x] = SOL + 2          # tapis central
for x in range(6, 12):
    sol[12][x] = SOL + 3             # dalles de l'entrée

# Murs du fond (rangée y = 0, colonne x = 0) et rebords bas à l'avant (ils ne cachent jamais le personnage)
for x in range(LARGEUR):
    murs[0][x] = BLOC['mur-rangee']
for y in range(1, HAUTEUR):
    murs[y][0] = BLOC['mur-colonne']
for x in range(1, LARGEUR):
    murs[HAUTEUR - 1][x] = BLOC['muret']
for y in range(1, HAUTEUR - 1):
    murs[y][LARGEUR - 1] = BLOC['muret']

# Mobilier : les meubles hauts (étagères) contre les murs du fond, pour ne jamais cacher le centre de la salle ;
# au milieu, des meubles bas et des colonnes fines
for x in list(range(2, 7)) + list(range(9, 13)):
    obstacles[1][x] = BLOC['etagere']
for y in list(range(3, 7)) + [9, 10]:
    obstacles[y][1] = BLOC['etagere']
for x in (13, 14):
    obstacles[4][x] = BLOC['etagere']
for x, y in ((6, 4), (6, 9), (12, 8)):
    obstacles[y][x] = BLOC['colonne']
for x, y in ((8, 7), (9, 7)):
    obstacles[y][x] = BLOC['table']
for x, y in ((15, 11), (16, 11), (16, 10)):
    obstacles[y][x] = BLOC['caisses']
for x, y in ((1, 12), (16, 1), (8, 2)):
    obstacles[y][x] = BLOC['plante']

# Objets interactifs (fiches dans la configuration de l'interactif, par leur id)
INTERACTIFS = [
    ('pupitre', 'Pupitre de l’archiviste', 4, 6, 'graphismes/examen-pupitre.png'),
    ('globe', 'Globe terrestre', 14, 6, 'graphismes/examen-globe.png'),
    ('vitrine', 'Vitrine scellée', 11, 12, 'graphismes/examen-vitrine.png'),
]
for ident, _, x, y, _ in INTERACTIFS:
    obstacles[y][x] = BLOC[ident]

collisions = grille()
for y in range(HAUTEUR):
    for x in range(LARGEUR):
        if murs[y][x] or obstacles[y][x]:
            collisions[y][x] = COLLISION


def calque(ident, nom, donnees, visible=True):
    return {'id': ident, 'name': nom, 'type': 'tilelayer', 'width': LARGEUR, 'height': HAUTEUR, 'x': 0, 'y': 0,
            'opacity': 1, 'visible': visible, 'data': aplatir(donnees)}


def prop(nom, valeur):
    return {'name': nom, 'type': 'string', 'value': valeur}


objets = [{'id': 1, 'name': 'Départ', 'type': 'depart', 'point': True, 'x': 8.5 * 32, 'y': 11.5 * 32,
           'width': 0, 'height': 0, 'rotation': 0, 'visible': True}]
for i, (ident, nom, x, y, image) in enumerate(INTERACTIFS, start=2):
    objets.append({'id': i, 'name': nom, 'type': 'interactif', 'point': True, 'x': (x + 0.5) * 32, 'y': (y + 0.5) * 32,
                   'width': 0, 'height': 0, 'rotation': 0, 'visible': True,
                   'properties': [prop('id', ident), prop('image', image)]})

carte = {
    'type': 'map', 'version': '1.10', 'tiledversion': '1.11.0', 'orientation': 'isometric', 'renderorder': 'right-down',
    'width': LARGEUR, 'height': HAUTEUR, 'tilewidth': 64, 'tileheight': 32, 'infinite': False, 'compressionlevel': -1,
    'nextlayerid': 6, 'nextobjectid': len(objets) + 1,
    'properties': [prop('salle', 'Salle des archives')],
    'tilesets': [
        {'firstgid': SOL, 'name': 'sol', 'image': '../graphismes/sol.png', 'imagewidth': 256, 'imageheight': 32,
         'tilewidth': 64, 'tileheight': 32, 'tilecount': 4, 'columns': 4, 'margin': 0, 'spacing': 0},
        {'firstgid': BLOCS, 'name': 'blocs', 'image': '../graphismes/blocs.png', 'imagewidth': 64 * len(BLOC),
         'imageheight': 128, 'tilewidth': 64, 'tileheight': 128, 'tilecount': len(BLOC), 'columns': len(BLOC),
         'margin': 0, 'spacing': 0},
        {'firstgid': COLLISION, 'name': 'collision', 'image': '../graphismes/collision.png', 'imagewidth': 64,
         'imageheight': 32, 'tilewidth': 64, 'tileheight': 32, 'tilecount': 1, 'columns': 1, 'margin': 0, 'spacing': 0},
    ],
    'layers': [
        calque(1, 'sol', sol),
        calque(2, 'murs', murs),
        calque(3, 'obstacles', obstacles),
        calque(4, 'collisions', collisions, visible=False),
        {'id': 5, 'name': 'objets', 'type': 'objectgroup', 'draworder': 'topdown', 'x': 0, 'y': 0, 'opacity': 1,
         'visible': True, 'objects': objets},
    ],
}

os.makedirs(os.path.dirname(SORTIE), exist_ok=True)
with open(SORTIE, 'w', encoding='utf-8') as f:
    json.dump(carte, f, ensure_ascii=False, separators=(',', ':'))
    f.write('\n')
print('Carte écrite :', os.path.normpath(SORTIE))
