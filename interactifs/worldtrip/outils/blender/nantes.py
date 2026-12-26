"""
« Nantes vers 1880 » (#659, #660) : lanceur de la construction (outils/blender/ville.py) et ce que la ville a de particulier.

    blender -b -P outils/blender/nantes.py [-- --detaille | --allege]

- Bras de la Loire, Erdre, île Feydeau, ponts, cale, bâti ôté ou refait, rails et arbres : données de
  outils/ign/nantes/1880.json, avec leurs sources.
- Ici, ce qui se dessine : trois-mâts le long du quai de la Fosse, gabares dans les bras, barriques, sacs et charrettes, réverbères
  à gaz, les deux petites gares du chemin de fer des quais (`abris`), et la rive sud, un décor au loin où l'on ne marche pas.
- Non trouvé dans les sources (#658), donc dessin plausible : places des navires, des marchandises et des réverbères, forme des
  gares, maisons et arbres de la rive sud. Aucune grue : leur présence en 1880 n'est pas établie (les grues Titan sont plus tardives).
Monuments (dessinés par outils/blender/monuments/) : #661 (Bourse, île Feydeau, Petite-Hollande, Sainte-Croix), #664
(château, cathédrale), #665 (Graslin, place Royale,
passage Pommeraye, escalier Sainte-Anne).
"""
import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'ign'))
import villes  # noqa: E402

villes.choisir('nantes')
import terrain  # noqa: E402
from port import PIED, Rive, abris, deux_pans, gabare, pignons, trois_mats  # noqa: E402
from ville import (  # noqa: E402
    D, RIVES, Pieces, arbre, boite_obstacle, borne, cercle_obstacle, charrette, dans_bassin, dans_contour, degage, lancer, lot,
    pile, plaques_de_rue, polygone_obstacle, pres_d_un_pont, reverbere, rgb, sol, tonneau,
)

FOSSE = Rive((-1345, 1240), (-235, 237))
BOURSE = Rive((-215, 220), (140, -70))
CHATEAU = Rive((400, -149), (790, -318))
FEYDEAU_NORD = Rive((-20, 91), (250, -77))
FEYDEAU_SUD = Rive((95, 141), (330, 7))


def navires():
    """Navires à quai : trois-mâts au quai de la Fosse, gabares dans les bras, hors des ponts."""
    res = []

    def ajouter(nom, construire_, rive, s, large, longueur, largeur, demi_tour):
        x, z, cap = rive.place(s, -large)
        res.append({'nom': nom, 'construire': construire_, 'x': x, 'z': z, 'cap': cap + math.pi / 2 * (-1 if demi_tour else 1),
                    'longueur': longueur, 'largeur': largeur})
    for k, part in enumerate((0.13, 0.3, 0.47, 0.6, 0.72, 0.84, 0.94)):
        ajouter('trois-mats', trois_mats, FOSSE, FOSSE.longueur * part, 6.0, 34, 7.5, k % 2 == 1)
    for k, (rive, s) in enumerate(((BOURSE, 95), (BOURSE, 165), (BOURSE, 330), (FEYDEAU_NORD, 150), (FEYDEAU_SUD, 60),
                                   (FEYDEAU_SUD, 170), (CHATEAU, 90), (CHATEAU, 230))):
        ajouter('gabare', gabare, rive, s, 4.2, 18, 5, k % 2 == 1)
    return res


# ---------- quais ----------

TRACES = [ligne['trace'] for ligne in D['rails']]


def hors_des_rails(x, z, demi):
    """Vrai si un objet de demi-emprise `demi` laisse passer une voiture (1,6 m de part et d'autre de la voie)."""
    return all(terrain.distance_ligne((x, z), trace)[0] >= demi + 1.8 for trace in TRACES)


def place_libre(x, z, demi):
    return (degage(x, z, demi) and hors_des_rails(x, z, demi) and dans_contour(x, z) and not dans_bassin(x, z)
            and not pres_d_un_pont(x, z, demi + 4)
            and all(math.dist((x, z), (a['x'], a['z'])) > a['taille'][0] / 2 + demi + 1.5 for a in D['abris'])
            and not any(terrain.distance_ligne((x, z), b['emprise'] + b['emprise'][:1])[0] < demi + 1.5
                        for b in D['batiments'] if math.dist(b['emprise'][0], (x, z)) < 120))


def mobilier_des_quais(lots, obstacles):
    """Bornes d'amarrage et marchandises entre l'eau et la voie ferrée, réverbères à gaz ; rend le nombre de piles."""
    n = 0
    for nom, rive, pas in (('fosse', FOSSE, 28), ('bourse', BOURSE, 30), ('chateau', CHATEAU, 30)):
        for k in range(int(rive.longueur // pas)):
            x, z, _ = rive.place(12 + k * pas, 0.9)
            if place_libre(x, z, 0.3):
                lots.poser('borne', borne, x, sol(x, z), z)
                cercle_obstacle(obstacles, f'borne-{nom}-{k}', x, z, 0.24, 0.6)
    k = 0
    for rive, pas, recul in ((FOSSE, 45, 22), (BOURSE, 40, 1.6), (CHATEAU, 45, 3.5), (FEYDEAU_NORD, 40, 1.6), (FEYDEAU_SUD, 40, 1.6)):
        for s in range(20, int(rive.longueur), pas):
            x, z, _ = rive.place(s, recul)
            if place_libre(x, z, 0.3):
                lots.poser('reverbere', reverbere, x, sol(x, z), z)
                cercle_obstacle(obstacles, f'reverbere-{k}', x, z, 0.2, 4.3)
                k += 1
    for k in range(int(FOSSE.longueur // 17)):
        x, z, cap = FOSSE.place(17 * (k + 0.5) + random.uniform(-5, 5), random.uniform(4.5, 11))
        quoi = random.choice(['tonneaux', 'tonneaux', 'sacs', 'sacs', 'debout', 'charrette'])
        if not place_libre(x, z, 2.6):
            continue
        angle = cap + random.uniform(-0.3, 0.3)
        if quoi == 'charrette':
            lots.poser('charrette-tonneaux', lambda g: charrette(g, 'tonneaux'), x, sol(x, z), z, angle)
            boite_obstacle(obstacles, f'charrette-{k}', x + 0.75 * math.sin(angle), z + 0.75 * math.cos(angle), 1.8, 3.9, 1.4, angle)
        elif quoi == 'debout':
            for i in range(5):
                a, b = x + (i % 3) * 0.95, z + (i // 3) * 0.95
                lots.poser('tonneau', tonneau, a, sol(a, b), b)
            boite_obstacle(obstacles, f'barriques-{k}', x + 0.95, z + 0.47, 2.8, 1.8, 0.95)
        else:
            lots.poser(f'pile-{quoi}', lambda g, s_=quoi: pile(g, s_), x, sol(x, z), z, angle)
            polygone_obstacle(obstacles, f'pile-{k}', x, z, 2.0, 2.6, 1.6, angle)
        n += 1
    return n


def gare(pc, long, large):
    """Petite gare d'un seul niveau : murs enduits, soubassement, portes et fenêtres à volets, toit d'ardoise débordant."""
    a, b, bas, haut = long / 2, large / 2, 4.0, 6.3
    enduit, pierre, bois = rgb('#e6dcc6'), rgb('#b9ae98'), rgb('#5d6b5a')
    for v in (-b, b):
        pc.panneau(enduit, [(-a, PIED, v), (a, PIED, v), (a, bas, v), (-a, bas, v)], [(0, 1, 2, 3)])
        n = 7
        for k in range(n):
            u = -a + long * (k + 0.5) / n
            porte = k % 2 == 1
            pc.boite(u, 0.1 if porte else 1.1, v, 1.5, 2.9 if porte else 1.9, 0.16, pierre)
            pc.boite(u, 0.1 if porte else 1.25, v, 1.15, 2.7 if porte else 1.6, 0.22, bois if porte else rgb('#3d4a52'))
    pignons(pc, a, b, bas, haut, enduit)
    pc.boite(0, PIED, 0, long + 0.2, 0.6 - PIED, large + 0.2, pierre)
    for u in (-a, a):
        pc.boite(u, 4.0, 0, 0.14, 1.0, 1.0, pierre)  # oculus carré du pignon
    deux_pans(pc, a + 0.5, b + 0.6, bas - 0.1, haut + 0.05, ('#5a626b',), 1, '#6d6152')
    for u in (-a * 0.6, a * 0.6):
        pc.boite(u, haut - 0.5, 0, 0.7, 1.5, 0.5, rgb('#a2664a'))


ABRIS = {'gare': (gare, 6.3)}


# ---------- rive sud : décor au loin ----------

PROFONDEUR = 70.0  # m : largeur de la bande de terre dessinée derrière la rive


def maison_au_loin(geo):
    """Maison basse, vue de l'autre rive : un volume et un toit à deux pans."""
    pc = Pieces(geo)
    pc.boite(0, -1.0, 0, 11, 5.5, 7, rgb('#dcd3bf'))
    s = [(-5.8, 4.3, -3.8), (5.8, 4.3, -3.8), (5.8, 7.2, 0), (-5.8, 7.2, 0), (-5.8, 4.3, 3.8), (5.8, 4.3, 3.8)]
    pc.ajouter(rgb('#5f666d'), s, [(0, 1, 2, 3), (4, 5, 2, 3)])
    pc.ajouter(rgb('#dcd3bf'), s, [(0, 3, 4), (1, 2, 5)])


def rive_sud(lots, detail):
    """Rive d'en face, hors du contour : berge, prés, quelques maisons et des arbres (la carte de l'état-major n'y montre que des
    prés et des bâtiments épars). Pas d'obstacle : l'eau arrête le personnage bien avant."""
    tirage = random.Random('rive-sud')
    n = 0
    aretes = []
    for (xa, za), (xb, zb) in RIVES:
        lg = math.hypot(xb - xa, zb - za)
        if lg < 0.5:
            continue
        nx, nz = -(zb - za) / lg, (xb - xa) / lg
        mx, mz = (xa + xb) / 2, (za + zb) / 2
        if dans_bassin(mx + nx, mz + nz):
            nx, nz = -nx, -nz
        # La rive d'en face : hors du contour, du côté sud
        if nz > 0 and mz > 420 and -1300 < mx < 100 and not dans_contour(mx + nx, mz + nz):
            aretes.append(((xa, za), (xb, zb), (nx, nz), lg))
    for (xa, za), (xb, zb), (nx, nz), lg in aretes:
        cle = lot((xa + xb) / 2, (za + zb) / 2)
        # De côté, la bande déborde un peu : aucune fente entre deux arêtes qui tournent
        ux, uz = (xb - xa) / lg * 6, (zb - za) / lg * 6
        s = [(xa, -3, za), (xb, -3, zb), (xb, 1.6, zb), (xa, 1.6, za), (xb + nx * 9 + ux, 2.6, zb + nz * 9 + uz),
             (xa + nx * 9 - ux, 2.6, za + nz * 9 - uz), (xb + nx * PROFONDEUR + ux * 4, 3.4, zb + nz * PROFONDEUR + uz * 4),
             (xa + nx * PROFONDEUR - ux * 4, 3.4, za + nz * PROFONDEUR - uz * 4)]
        for couleur, f in (('#8a7d64', (0, 1, 2, 3)), ('#a39a72', (3, 2, 4, 5)), ('#93995f', (5, 4, 6, 7))):
            lots.ajouter(cle, 'couleurs', rgb(couleur), s, [f, f[::-1]])
        for k in range(int(lg // 26)):
            t, recul = 26 * (k + tirage.random()), tirage.uniform(16, 55)
            x, z = xa + (xb - xa) * t / lg + nx * recul, za + (zb - za) * t / lg + nz * recul
            if tirage.random() < 0.3:
                lots.poser('maison-au-loin', maison_au_loin, x, 2.6, z, math.atan2(nx, nz) + tirage.uniform(-0.3, 0.3))
            else:
                sorte = tirage.randrange(3)
                lots.poser(f'arbre-{sorte}-allege', lambda g, s_=sorte: arbre(g, s_, False), x, 2.5, z, tirage.uniform(0, 6.28))
            n += 1
    return n


def habiller(lots, obstacles, detail):
    n = rive_sud(lots, detail)
    if not detail:
        return f'{n} maisons et arbres au loin'
    return (f'{mobilier_des_quais(lots, obstacles)} piles et charrettes, {abris(lots, obstacles, ABRIS)} gares, '
            f'{n} maisons et arbres au loin, {plaques_de_rue(lots, obstacles)} poteaux de plaques')


lancer(habiller, navires())
