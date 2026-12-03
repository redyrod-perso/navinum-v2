#!/usr/bin/env python3
"""
Cartes des trois salles de la mission (#263) : le vestibule, la salle des chroniques et l'observatoire, au format JSON
de Tiled (cartes isométriques 64 × 32), écrites dans public/cartes/<salle>.json. Elles s'ouvrent et se modifient dans
Tiled (https://www.mapeditor.org, libre) ; ce script n'est qu'un point de départ reproductible : une fois une carte
retouchée dans Tiled, ne plus le relancer (ou retirer cette salle du script).

    python3 outils/generer-carte.py        # depuis interactifs/archives-oubliees

Calques (noms lus par le jeu, src/monde/carte.js) : sol, murs, obstacles, collisions (invisible), objets.
Objets : un point `depart` (entrée dans la partie), un point par objet interactif (propriétés `id`, `image`) et un
point par porte (`type` « porte », propriété `vers` : identifiant de la salle où elle mène). Une porte se pose sur la
tuile de sol devant l'ouverture : devant une porte du mur du fond, ou dans une brèche du muret de l'avant. Effets
(#264, `type` « effet », propriété `effet`) : `torche` sur une tuile de mur (propriété `face`), `poussiere`,
`etincelles` (propriété `rayon`) ; voir src/monde/effets.js.

Salles reliées : vestibule ⇄ chroniques (porte du fond du vestibule, brèche avant des chroniques),
chroniques ⇄ observatoire (porte du mur de gauche des chroniques, brèche avant de l'observatoire).
"""
import json
import os
import random

ICI = os.path.dirname(os.path.abspath(__file__))
DOSSIER = os.path.join(ICI, '..', 'public', 'cartes')

NOMS_BLOCS = ['mur-rangee', 'mur-colonne', 'etagere', 'table', 'colonne', 'caisses', 'plante', 'muret', 'pupitre',
              'globe', 'vitrine', 'porte-rangee', 'porte-colonne', 'chronique', 'lunette']
SOL, BLOCS = 1, 5
COLLISION = BLOCS + len(NOMS_BLOCS)  # firstgid des trois tilesets
BLOC = {nom: BLOCS + i for i, nom in enumerate(NOMS_BLOCS)}
IMAGES = {
    'pupitre': 'graphismes/examen-pupitre.png',
    'globe': 'graphismes/examen-globe.png',
    'vitrine': 'graphismes/examen-vitrine.png',
    'chronique': 'graphismes/examen-chronique.png',
    'lunette': 'graphismes/examen-lunette.png',
}


def prop(nom, valeur):
    return {'name': nom, 'type': 'string', 'value': valeur}


class Salle:
    def __init__(self, ident, titre, largeur, hauteur, graine):
        self.ident, self.titre, self.l, self.h = ident, titre, largeur, hauteur
        grille = lambda: [[0] * largeur for _ in range(hauteur)]
        self.sol, self.murs, self.obstacles = grille(), grille(), grille()
        self.breches = set()  # tuiles du muret avant laissées ouvertes (portes vers une autre salle)
        self.objets = []
        self.graphismes = ''  # sous-dossier de graphismes/ propre à la salle (#264 : décors rendus dans Blender)
        rnd = random.Random(graine)
        for y in range(hauteur):
            for x in range(largeur):
                self.sol[y][x] = SOL + (1 if rnd.random() < 0.18 else 0)
        # Murs du fond (rangée y = 0, colonne x = 0) et rebords bas à l'avant (ils ne cachent jamais le personnage)
        for x in range(largeur):
            self.murs[0][x] = BLOC['mur-rangee']
        for y in range(1, hauteur):
            self.murs[y][0] = BLOC['mur-colonne']
        for x in range(1, largeur):
            self.murs[hauteur - 1][x] = BLOC['muret']
        for y in range(1, hauteur - 1):
            self.murs[y][largeur - 1] = BLOC['muret']

    def zone_sol(self, x0, x1, y0, y1, decalage):
        for y in range(y0, y1):
            for x in range(x0, x1):
                self.sol[y][x] = SOL + decalage

    def poser(self, nom, *tuiles):
        for x, y in tuiles:
            self.obstacles[y][x] = BLOC[nom]

    def interactif(self, ident, nom, x, y):
        self.obstacles[y][x] = BLOC[ident]
        self.objets.append(('interactif', nom, x + 0.5, y + 0.5, [prop('id', ident), prop('image', IMAGES[ident])]))

    def torche(self, tx, ty):
        """Torche murale (#264) sur le mur (tx, ty) : face visible « gauche » pour le mur du fond (ty = 0), « droite »
        pour le mur de gauche (tx = 0). La tuile devant le mur doit rester libre de meuble haut."""
        assert self.murs[ty][tx] and (ty == 0) != (tx == 0), (tx, ty)
        face = 'gauche' if ty == 0 else 'droite'
        self.objets.append(('effet', 'Torche', tx + 0.5, ty + 0.5, [prop('effet', 'torche'), prop('face', face)]))

    def effet(self, effet, nom, x, y, **proprietes):
        """Effet d'ambiance (#264) : `poussiere` (toute la salle), `etincelles` (autour du point, `rayon` en tuiles)."""
        self.objets.append(('effet', nom, x, y, [prop('effet', effet)] + [prop(k, v) for k, v in proprietes.items()]))

    def depart(self, x, y):
        self.objets.insert(0, ('depart', 'Départ', x, y, None))

    def porte_fond(self, vers, nom, x=None, y=None):
        """Porte dans le mur du fond : rangée y = 0 (donner x) ou colonne x = 0 (donner y) ; point devant elle."""
        if x is not None:
            self.murs[0][x] = BLOC['porte-rangee']
            self.objets.append(('porte', nom, x + 0.5, 1.5, [prop('vers', vers)]))
        else:
            self.murs[y][0] = BLOC['porte-colonne']
            self.objets.append(('porte', nom, 1.5, y + 0.5, [prop('vers', vers)]))

    def breche_avant(self, vers, nom, x):
        """Brèche dans le muret de l'avant (rangée du bas) : le point est sur la tuile de la brèche."""
        self.murs[self.h - 1][x] = 0
        self.breches.add((x, self.h - 1))
        self.sol[self.h - 1][x] = SOL + 3
        self.objets.append(('porte', nom, x + 0.5, self.h - 0.5, [prop('vers', vers)]))

    def ecrire(self):
        l, h = self.l, self.h
        collisions = [[COLLISION if (self.murs[y][x] or self.obstacles[y][x]) else 0 for x in range(l)] for y in range(h)]
        aplatir = lambda g: [v for rangee in g for v in rangee]
        calque = lambda ident, nom, donnees, visible=True: {
            'id': ident, 'name': nom, 'type': 'tilelayer', 'width': l, 'height': h, 'x': 0, 'y': 0, 'opacity': 1,
            'visible': visible, 'data': aplatir(donnees)}
        objets = []
        for i, (genre, nom, x, y, proprietes) in enumerate(self.objets, start=1):
            o = {'id': i, 'name': nom, 'type': genre, 'point': True, 'x': x * 32, 'y': y * 32, 'width': 0, 'height': 0,
                 'rotation': 0, 'visible': True}
            if proprietes:
                o['properties'] = proprietes
            objets.append(o)
        carte = {
            'type': 'map', 'version': '1.10', 'tiledversion': '1.11.0', 'orientation': 'isometric',
            'renderorder': 'right-down', 'width': l, 'height': h, 'tilewidth': 64, 'tileheight': 32, 'infinite': False,
            'compressionlevel': -1, 'nextlayerid': 6, 'nextobjectid': len(objets) + 1,
            'properties': [prop('salle', self.titre)],
            'tilesets': [
                {'firstgid': SOL, 'name': 'sol', 'image': f'../graphismes/{self.graphismes}sol.png', 'imagewidth': 256, 'imageheight': 32,
                 'tilewidth': 64, 'tileheight': 32, 'tilecount': 4, 'columns': 4, 'margin': 0, 'spacing': 0},
                {'firstgid': BLOCS, 'name': 'blocs', 'image': f'../graphismes/{self.graphismes}blocs.png', 'imagewidth': 64 * len(BLOC),
                 'imageheight': 128, 'tilewidth': 64, 'tileheight': 128, 'tilecount': len(BLOC), 'columns': len(BLOC),
                 'margin': 0, 'spacing': 0},
                {'firstgid': COLLISION, 'name': 'collision', 'image': '../graphismes/collision.png', 'imagewidth': 64,
                 'imageheight': 32, 'tilewidth': 64, 'tileheight': 32, 'tilecount': 1, 'columns': 1, 'margin': 0,
                 'spacing': 0},
            ],
            'layers': [
                calque(1, 'sol', self.sol),
                calque(2, 'murs', self.murs),
                calque(3, 'obstacles', self.obstacles),
                calque(4, 'collisions', collisions, visible=False),
                {'id': 5, 'name': 'objets', 'type': 'objectgroup', 'draworder': 'topdown', 'x': 0, 'y': 0,
                 'opacity': 1, 'visible': True, 'objects': objets},
            ],
        }
        chemin = os.path.join(DOSSIER, f'{self.ident}.json')
        with open(chemin, 'w', encoding='utf-8') as f:
            json.dump(carte, f, ensure_ascii=False, separators=(',', ':'))
            f.write('\n')
        print('Carte écrite :', os.path.normpath(chemin))


def vestibule():
    s = Salle('vestibule', 'Le vestibule', 12, 10, 1949)
    s.graphismes = 'vestibule/'  # décors rendus dans Blender (outils/blender/, #264)
    s.zone_sol(4, 8, 3, 7, 2)  # tapis
    s.zone_sol(4, 8, 8, 9, 3)  # dalles de l'entrée
    s.poser('etagere', (2, 1), (3, 1), (4, 1), (8, 1), (9, 1), (10, 1), (1, 3), (1, 4), (1, 5))
    s.poser('colonne', (3, 7), (9, 7))
    s.poser('plante', (1, 8), (10, 8), (5, 1))
    s.poser('caisses', (10, 4), (10, 5))
    s.interactif('pupitre', 'Pupitre de l’archiviste', 3, 4)
    s.porte_fond('chroniques', 'Vers la salle des chroniques', x=6)
    s.torche(7, 0)
    s.torche(0, 7)
    s.effet('poussiere', 'Poussière', 6, 5)
    s.depart(6.5, 7.5)
    s.ecrire()


def chroniques():
    s = Salle('chroniques', 'La salle des chroniques', 18, 14, 2049)
    s.graphismes = 'chroniques/'
    s.zone_sol(7, 11, 6, 10, 2)  # tapis central
    s.zone_sol(6, 12, 12, 13, 3)  # dalles de l'entrée
    # Les meubles hauts (étagères) contre les murs du fond, pour ne jamais cacher le centre de la salle
    s.poser('etagere', *[(x, 1) for x in list(range(2, 7)) + list(range(9, 13))], *[(1, y) for y in (3, 4, 5, 6, 10, 11)])
    s.poser('etagere', (13, 4), (14, 4))
    s.poser('colonne', (6, 4), (6, 9), (12, 8))
    s.poser('table', (8, 7), (9, 7))
    s.poser('caisses', (15, 11), (16, 11), (16, 10))
    s.poser('plante', (1, 12), (16, 1), (8, 2))
    s.interactif('globe', 'Globe terrestre', 14, 6)
    s.interactif('chronique', 'Lutrin des chroniques', 10, 4)
    s.breche_avant('vestibule', 'Vers le vestibule', 8)
    s.porte_fond('observatoire', 'Vers l’observatoire', y=8)
    s.torche(7, 0)
    s.torche(13, 0)
    s.torche(0, 7)
    s.torche(0, 9)
    s.effet('poussiere', 'Poussière', 9, 7)
    s.depart(8.5, 11.5)
    s.ecrire()


def observatoire():
    s = Salle('observatoire', 'L’observatoire', 14, 12, 1610)
    s.graphismes = 'observatoire/'
    s.zone_sol(5, 9, 3, 7, 2)  # tapis sous la vitrine
    s.zone_sol(5, 10, 10, 11, 3)  # dalles de l'entrée
    s.poser('etagere', (2, 1), (3, 1), (10, 1), (11, 1), (1, 3), (1, 4), (1, 7), (1, 8))
    s.poser('colonne', (4, 3), (9, 3), (4, 7), (9, 7))
    s.poser('table', (11, 5), (11, 6))
    s.poser('plante', (1, 10), (12, 1), (12, 10))
    s.interactif('vitrine', 'Vitrine scellée', 7, 5)
    s.interactif('lunette', 'Lunette astronomique', 10, 9)
    s.breche_avant('chroniques', 'Vers la salle des chroniques', 7)
    s.torche(5, 0)
    s.torche(8, 0)
    s.torche(0, 5)
    s.effet('poussiere', 'Poussière', 7, 6)
    s.effet('etincelles', 'Reflets de la vitrine', 7.5, 5.5, rayon=0.6)
    s.depart(7.5, 9.5)
    s.ecrire()


if __name__ == '__main__':
    os.makedirs(DOSSIER, exist_ok=True)
    vestibule()
    chroniques()
    observatoire()
