"""
Destination « Le marché » (#373) : place méditerranéenne d'environ 30 × 30 m au bord de la mer, en low poly coloré.

    blender -b -P outils/blender/marche.py      # depuis interactifs/worldtrip → public/modeles/marche.glb

Le plan (façades, colonnes de l'arcade, fontaine, étals, caisses) vient de src/scenes/marche/plan.json, le fichier que le
jeu lit pour ses collisions : le modèle et les collisions ne peuvent pas diverger. Tout est dessiné ici (géométrie et
couleurs), sans modèle ni texture tiers. Le résultat est joint en un seul maillage, une partie par matière.
Les ombres sont peintes (dalles plus sombres sous l'arcade, les étals et la fontaine) : aucune ombre calculée.
"""
import json
import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import commun as c  # noqa: E402

with open(os.path.join(c.DOSSIER_JEU, 'src', 'scenes', 'marche', 'plan.json'), encoding='utf-8') as f:
    PLAN = json.load(f)
OBSTACLES = {o['nom']: o for o in PLAN['obstacles']}
hasard = random.Random(373)

c.vider_scene()

M = {
    'dallage': c.materiau('dallage', '#e6d3b0'),
    'ombre': c.materiau('ombre', '#c4ad86'),
    'quai': c.materiau('quai', '#cdbd9c'),
    'mer': c.materiau('mer', '#2f8fc4', 0.3),
    'mer-claire': c.materiau('mer-claire', '#5bb6de', 0.3),
    'chaux': c.materiau('chaux', '#f6f1e7'),
    'chaux-ombre': c.materiau('chaux-ombre', '#e4dccb'),
    'tuile': c.materiau('tuile', '#c8653b'),
    'volet-bleu': c.materiau('volet-bleu', '#2d6f9e'),
    'volet-vert': c.materiau('volet-vert', '#4f8a5b'),
    'fenetre': c.materiau('fenetre', '#2b3442'),
    'bois': c.materiau('bois', '#8a5a34'),
    'bois-clair': c.materiau('bois-clair', '#b98a5a'),
    'pierre': c.materiau('pierre', '#d9cdb4'),
    'eau': c.materiau('eau', '#58b9d9', 0.2),
    'terre-cuite': c.materiau('terre-cuite', '#b5562f'),
    'glace': c.materiau('glace', '#eaf4f7'),
    'poisson': c.materiau('poisson', '#9fb2c0', 0.5),
    'citron': c.materiau('citron', '#f2d33a'),
    'feuille': c.materiau('feuille', '#4e8a3a'),
    'olive': c.materiau('olive', '#5b6b2a'),
    'olive-noire': c.materiau('olive-noire', '#3a3326'),
    'epice-rouge': c.materiau('epice-rouge', '#c0392b'),
    'epice-orange': c.materiau('epice-orange', '#e08a2c'),
    'epice-jaune': c.materiau('epice-jaune', '#e3b52f'),
    'toile-blanche': c.materiau('toile-blanche', '#fbf7ee'),
    'bleu': c.materiau('toile-bleu', '#2f6db5'),
    'jaune': c.materiau('toile-jaune', '#f0c22e'),
    'vert': c.materiau('toile-vert', '#3f8f4f'),
    'rouge': c.materiau('toile-rouge', '#c8423a'),
    'bougainvillier': c.materiau('bougainvillier', '#c2357e'),
}


def b(nom):
    o = OBSTACLES[nom]
    return o['min'], o['max']


# --- Sol : dallage de la place, quai et mer au sud ---------------------------------------------------------------
c.dalle('dallage', -15, -15, 15, 15, M['dallage'])
c.dalle('quai', -40, 15, 40, 17, M['quai'])
c.dalle('mer', -150, 17, 150, 160, M['mer'], y=-0.6)
for i in range(14):  # reflets clairs sur la mer
    x, z = hasard.uniform(-60, 60), hasard.uniform(22, 90)
    c.dalle(f'reflet-{i}', x, z, x + hasard.uniform(2, 5), z + 0.3, M['mer-claire'], y=-0.58)
# Rues qui partent de la place (sol devant les façades latérales, au-delà du quai)
c.dalle('quai-ouest', -40, 13, -15, 15, M['quai'])
c.dalle('quai-est', 15, 13, 40, 15, M['quai'])

# Ombres peintes : sous l'arcade, devant les façades
c.dalle('ombre-arcade', -15, -15, 15, -11.2, M['ombre'], y=0.005)
c.dalle('ombre-ouest', -15, -11.2, -14.2, 15, M['ombre'], y=0.005)

# --- Façades blanchies à la chaux, fenêtres, volets, toits de tuiles -------------------------------------------
for nom, axe in (('facade-ouest', 'z'), ('facade-est', 'z'), ('facade-nord', 'x')):
    mini, maxi = b(nom)
    c.boite(nom, mini, maxi, M['chaux'])
    haut = maxi[1]
    c.prisme(f'toit-{nom}', (mini[0] - 0.4, haut, mini[2] - 0.4), (maxi[0] + 0.4, haut + 2.2, maxi[2] + 0.4),
             M['tuile'], axe=axe)

# Fenêtres et volets : sur la face intérieure de chaque façade, deux étages
volets = [M['volet-bleu'], M['volet-vert']]
for i, x in enumerate(range(-12, 13, 4)):  # façade nord (face z = -15), au-dessus de l'arcade
    c.boite(f'fenetre-n{i}', (x - 0.5, 5.0, -15.06), (x + 0.5, 6.4, -14.98), M['fenetre'])
    v = volets[i % 2]
    c.boite(f'volet-n{i}a', (x - 1.0, 5.0, -15.06), (x - 0.55, 6.4, -14.94), v)
    c.boite(f'volet-n{i}b', (x + 0.55, 5.0, -15.06), (x + 1.0, 6.4, -14.94), v)
    c.boite(f'porte-n{i}', (x - 0.6, 0, -15.06), (x + 0.6, 2.4, -14.98), M['bois'])
for cote, xf, sens in (('o', -15, 1), ('e', 15, -1)):  # façades ouest et est
    for i, z in enumerate(range(-9, 14, 5)):
        for etage, y in enumerate((1.0, 3.8)):
            if etage == 0 and i % 2 == 0:
                c.boite(f'porte-{cote}{i}', (xf - 0.06 * sens, 0, z - 0.6), (xf + 0.02 * sens, 2.4, z + 0.6),
                        M['bois'])
                continue
            c.boite(f'fenetre-{cote}{i}{etage}', (xf - 0.06 * sens, y, z - 0.5), (xf + 0.02 * sens, y + 1.4, z + 0.5),
                    M['fenetre'])
            v = volets[(i + etage) % 2]
            c.boite(f'volet-{cote}{i}{etage}a', (xf - 0.06 * sens, y, z - 1.0), (xf + 0.08 * sens, y + 1.4, z - 0.55), v)
            c.boite(f'volet-{cote}{i}{etage}b', (xf - 0.06 * sens, y, z + 0.55), (xf + 0.08 * sens, y + 1.4, z + 1.0), v)
# Bougainvillier sur la façade ouest
for i in range(9):
    c.boule(f'fleurs-{i}', -14.8, hasard.uniform(2.6, 5.5), hasard.uniform(4, 9), hasard.uniform(0.4, 0.8),
            M['bougainvillier'], echelle=(0.5, 1, 1))

# --- Arcade : colonnes, linteau et toit ------------------------------------------------------------------------
for i in range(1, 8):
    mini, maxi = b(f'colonne-{i}')
    x, z = (mini[0] + maxi[0]) / 2, (mini[2] + maxi[2]) / 2
    c.cylindre(f'colonne-{i}', x, z, 0, 3.6, 0.28, M['chaux'], cotes=8)
    c.boite(f'chapiteau-{i}', (x - 0.4, 3.4, z - 0.4), (x + 0.4, 3.6, z + 0.4), M['pierre'])
    c.boite(f'socle-{i}', (x - 0.38, 0, z - 0.38), (x + 0.38, 0.25, z + 0.38), M['pierre'])
mini, maxi = b('arcade-toit')
c.boite('arcade-linteau', mini, maxi, M['chaux-ombre'])
c.prisme('arcade-tuiles', (mini[0], maxi[1], mini[2]), (maxi[0], maxi[1] + 0.8, maxi[2] + 0.3), M['tuile'], axe='x')

# --- Fontaine au centre -----------------------------------------------------------------------------------------
f = OBSTACLES['fontaine']['cercle']
c.disque('ombre-fontaine', f['x'] + 0.4, f['z'] + 0.4, f['r'] + 0.5, M['ombre'], y=0.005)
c.cylindre('fontaine-bassin', f['x'], f['z'], 0, 0.8, f['r'], M['pierre'], cotes=16)
c.cylindre('fontaine-eau', f['x'], f['z'], 0.8, 0.84, f['r'] - 0.2, M['eau'], cotes=16)
c.cylindre('fontaine-colonne', f['x'], f['z'], 0.8, 2.2, 0.35, M['pierre'], cotes=8)
c.cylindre('fontaine-vasque', f['x'], f['z'], 1.9, 2.25, 0.8, M['pierre'], cotes=12, rayon_haut=0.95)
c.cylindre('fontaine-vasque-eau', f['x'], f['z'], 2.25, 2.28, 0.8, M['eau'], cotes=12)

# --- Étals : comptoir en bois, marchandises, parasol rayé -----------------------------------------------------------
for etal in PLAN['etals']:
    x, z = etal['x'], etal['z']
    mini, maxi = b(f"etal-{etal['nom']}")
    c.dalle(f"ombre-etal-{etal['nom']}", mini[0] - 0.2, mini[2] - 0.3, maxi[0] + 0.6, maxi[2] + 0.8, M['ombre'],
            y=0.005)
    c.boite(f"comptoir-{etal['nom']}", (mini[0], 0, mini[2]), (maxi[0], 0.85, maxi[2]), M['bois'])
    c.boite(f"plateau-{etal['nom']}", (mini[0] - 0.05, 0.85, mini[2] - 0.05), (maxi[0] + 0.05, 0.95, maxi[2] + 0.05),
            M['bois-clair'])
    marchandise = etal['marchandise']
    for i in range(10):
        px = hasard.uniform(mini[0] + 0.25, maxi[0] - 0.25)
        pz = hasard.uniform(mini[2] + 0.25, maxi[2] - 0.25)
        if marchandise == 'poisson':
            if i == 0:
                c.boite('glace', (mini[0] + 0.1, 0.95, mini[2] + 0.1), (maxi[0] - 0.1, 1.0, maxi[2] - 0.1), M['glace'])
            c.boule(f'poisson-{i}', px, 1.04, pz, 0.22, M['poisson'], echelle=(1.6, 0.35, 0.5))
        elif marchandise == 'citron':
            for j in range(3):
                c.boule(f'citron-{i}-{j}', px + j * 0.09, 1.02 + j * 0.05, pz, 0.08, M['citron'], echelle=(1.2, 1, 1))
            if i % 3 == 0:
                c.boule(f'feuille-{i}', px, 1.0, pz + 0.12, 0.08, M['feuille'], echelle=(1.4, 0.3, 0.6))
        elif marchandise == 'olive':
            if i < 4:
                bx = mini[0] + 0.5 + i * 0.75
                c.cylindre(f'bol-{i}', bx, (mini[2] + maxi[2]) / 2, 0.95, 1.15, 0.3, M['terre-cuite'], cotes=8,
                           rayon_haut=0.34)
                c.cylindre(f'olives-{i}', bx, (mini[2] + maxi[2]) / 2, 1.15, 1.2, 0.3,
                           M['olive'] if i % 2 == 0 else M['olive-noire'], cotes=8)
        elif marchandise == 'epice' and i < 5:
            bx = mini[0] + 0.4 + i * 0.6
            couleur = (M['epice-rouge'], M['epice-orange'], M['epice-jaune'])[i % 3]
            c.cylindre(f'sac-{i}', bx, (mini[2] + maxi[2]) / 2, 0.95, 1.2, 0.25, M['toile-blanche'], cotes=8)
            c.cylindre(f'tas-{i}', bx, (mini[2] + maxi[2]) / 2, 1.2, 1.45, 0.24, couleur, cotes=8, rayon_haut=0.02)
    # Parasol : mât derrière le comptoir, toile rayée blanc et couleur de l'étal
    mz = maxi[2] + 0.3 if z < 0 else mini[2] - 0.3
    c.cylindre(f"mat-{etal['nom']}", x, mz, 0, 2.6, 0.05, M['bois'], cotes=6)
    toile = c.cylindre(f"toile-{etal['nom']}", x, mz, 2.2, 2.75, 2.1, None, cotes=12, rayon_haut=0.05)
    c.rayures(toile, M['toile-blanche'], M[etal['toile']])

# --- Caisses et jarres -------------------------------------------------------------------------------------------
for nom in ('caisses-1', 'caisses-2'):
    mini, maxi = b(nom)
    c.boite(nom, mini, (maxi[0], 0.5, maxi[2]), M['bois-clair'])
    c.boite(f'{nom}-haut', (mini[0] + 0.1, 0.5, mini[2] + 0.1), (maxi[0] - 0.1, maxi[1], maxi[2] - 0.1), M['bois'])
mini, maxi = b('jarres')
for i, (dx, dz) in enumerate(((0.5, 0.5), (1.5, 0.6), (0.9, 1.5))):
    x, z = mini[0] + dx, mini[2] + dz
    c.cylindre(f'jarre-{i}', x, z, 0, 0.7, 0.3, M['terre-cuite'], cotes=8, rayon_haut=0.42)
    c.cylindre(f'jarre-{i}-col', x, z, 0.7, 1.1, 0.42, M['terre-cuite'], cotes=8, rayon_haut=0.18)

# --- Bateaux au large (silhouettes) --------------------------------------------------------------------------------
for i, (x, z) in enumerate(((-20, 40), (14, 55), (40, 30))):
    c.boite(f'coque-{i}', (x - 2, -0.6, z - 0.7), (x + 2, 0.1, z + 0.7), M['chaux'])
    c.cylindre(f'voile-{i}', x, z, 0.1, 3.2, 1.0, M['toile-blanche'], cotes=3, rayon_haut=0.02)

c.tout_joindre('marche')
c.exporter('marche.glb')
