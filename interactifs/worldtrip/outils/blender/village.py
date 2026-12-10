"""
Destination « Le village côtier » (#387) : petit port de pêche d'environ 32 × 35 m, en low poly coloré, dans le style
du marché (outils/blender/marche.py).

    blender -b -P outils/blender/village.py     # depuis interactifs/worldtrip → public/modeles/village.glb

Le plan (maisons, olivier, barque, filets, caisses, banc, quai et ponton) vient de src/scenes/village/plan.json, le
fichier que le jeu lit pour ses collisions : le modèle et les collisions ne peuvent pas diverger. Tout est dessiné ici
(géométrie et couleurs), sans modèle ni texture tiers (CC0). Le résultat est joint en un seul maillage, une partie par
matière. Les ombres sont peintes (dalles plus sombres au pied des maisons, sous l'olivier, la barque et les filets).
"""
import json
import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import commun as c  # noqa: E402

with open(os.path.join(c.DOSSIER_JEU, 'src', 'scenes', 'village', 'plan.json'), encoding='utf-8') as f:
    PLAN = json.load(f)
OBSTACLES = {o['nom']: o for o in PLAN['obstacles']}
hasard = random.Random(387)

c.vider_scene()

M = {
    'terre': c.materiau('terre', '#e2cfa4'),
    'ombre': c.materiau('ombre', '#c4ad86'),
    'chemin': c.materiau('chemin', '#d6bf94'),
    'herbe': c.materiau('herbe', '#9fb46a'),
    'herbe-sombre': c.materiau('herbe-sombre', '#7f9a52'),
    'quai': c.materiau('quai', '#cdbd9c'),
    'pierre': c.materiau('pierre', '#d9cdb4'),
    'mer': c.materiau('mer', '#2f8fc4', 0.3),
    'mer-claire': c.materiau('mer-claire', '#5bb6de', 0.3),
    'chaux': c.materiau('chaux', '#f6f1e7'),
    'ocre': c.materiau('ocre', '#e8bf7a'),
    'rose': c.materiau('rose', '#eab4a0'),
    'tuile': c.materiau('tuile', '#c8653b'),
    'volet-bleu': c.materiau('volet-bleu', '#2d6f9e'),
    'volet-vert': c.materiau('volet-vert', '#4f8a5b'),
    'volet-jaune': c.materiau('volet-jaune', '#e3b52f'),
    'volet-rouge': c.materiau('volet-rouge', '#b8433a'),
    'fenetre': c.materiau('fenetre', '#2b3442'),
    'bois': c.materiau('bois', '#8a5a34'),
    'bois-clair': c.materiau('bois-clair', '#b98a5a'),
    'feuille': c.materiau('feuille', '#7d9a5a'),
    'feuille-sombre': c.materiau('feuille-sombre', '#5f7d45'),
    'filet': c.materiau('filet', '#6f8f8a'),
    'bouee': c.materiau('bouee', '#e0662c'),
    'coque-bleue': c.materiau('coque-bleue', '#2f6db5'),
    'coque-rouge': c.materiau('coque-rouge', '#c8423a'),
    'toile-blanche': c.materiau('toile-blanche', '#fbf7ee'),
}


def b(nom):
    o = OBSTACLES[nom]
    return o['min'], o['max']


L = PLAN['limites']
QUAI = OBSTACLES['mer-ouest']['min'][2]  # bord du quai (z), la mer au-delà
PONTON = (OBSTACLES['mer-ouest']['max'][0], OBSTACLES['mer-est']['min'][0])  # x du ponton, entre les deux mers

# --- Sol : terre battue du village, chemin vers le nord, collines, quai, mer --------------------------------------
c.dalle('terre', -40, -16, 40, QUAI - 1.2, M['terre'])
c.dalle('quai', -40, QUAI - 1.2, 40, QUAI, M['quai'])
c.dalle('mer', -150, QUAI, 150, 160, M['mer'], y=-0.6)
for i in range(14):  # reflets clairs sur la mer
    x, z = hasard.uniform(-60, 60), hasard.uniform(QUAI + 6, 90)
    c.dalle(f'reflet-{i}', x, z, x + hasard.uniform(2, 5), z + 0.3, M['mer-claire'], y=-0.58)
c.boite('quai-bord', (-40, -0.6, QUAI - 0.3), (40, 0, QUAI), M['pierre'])  # tranche du quai au-dessus de l'eau
c.dalle('chemin', -1.6, -40, 1.6, -7.8, M['chemin'], y=0.005)
c.dalle('herbe-nord', -40, -60, 40, -16, M['herbe'])
# Collines au nord et sur les côtés : ferment l'horizon
c.prisme('colline-nord', (-60, 0, -70), (60, 14, -30), M['herbe-sombre'], axe='x')
c.prisme('colline-ouest', (-55, 0, -40), (-26, 9, 8), M['herbe'], axe='z')
c.prisme('colline-est', (26, 0, -40), (55, 8, 8), M['herbe'], axe='z')

# --- Maisons : murs colorés, toits de tuiles, fenêtres et volets sur la façade qui regarde la place -----------------
for maison in PLAN['maisons']:
    mini, maxi = b(maison['nom'])
    mur, volet = M[maison['mur']], M[maison['volets']]
    c.boite(maison['nom'], mini, maxi, mur)
    haut = maxi[1]
    c.prisme(f"toit-{maison['nom']}", (mini[0] - 0.3, haut, mini[2] - 0.3), (maxi[0] + 0.3, haut + 1.8, maxi[2] + 0.3),
             M['tuile'], axe=maison['toit'])
    if maison['toit'] == 'x':  # façade sud (z = max), face à la place
        zf = maxi[2]
        c.dalle(f"ombre-{maison['nom']}", mini[0], zf, maxi[0], zf + 0.9, M['ombre'], y=0.005)
        largeur = maxi[0] - mini[0]
        n = max(2, int(largeur // 2.6))
        for i in range(n):
            x = mini[0] + largeur * (i + 0.5) / n
            for etage, y in enumerate((0.0, 3.0)):
                if etage == 0 and i == n // 2:
                    c.boite(f"porte-{maison['nom']}", (x - 0.55, 0, zf - 0.02), (x + 0.55, 2.3, zf + 0.06), M['bois'])
                    continue
                y0 = y + (1.0 if etage == 0 else 0.0)
                if y0 + 1.3 > haut - 0.3:
                    continue
                c.boite(f"fenetre-{maison['nom']}-{i}{etage}", (x - 0.45, y0, zf - 0.02), (x + 0.45, y0 + 1.3, zf + 0.04),
                        M['fenetre'])
                c.boite(f"volet-{maison['nom']}-{i}{etage}a", (x - 0.9, y0, zf - 0.02), (x - 0.5, y0 + 1.3, zf + 0.1),
                        volet)
                c.boite(f"volet-{maison['nom']}-{i}{etage}b", (x + 0.5, y0, zf - 0.02), (x + 0.9, y0 + 1.3, zf + 0.1),
                        volet)
    else:  # façade est (x = max), face à la place
        xf = maxi[0]
        c.dalle(f"ombre-{maison['nom']}", xf, mini[2], xf + 0.9, maxi[2], M['ombre'], y=0.005)
        profondeur = maxi[2] - mini[2]
        for i in range(2):
            z = mini[2] + profondeur * (i + 0.5) / 2
            if i == 1:
                c.boite(f"porte-{maison['nom']}", (xf - 0.02, 0, z - 0.55), (xf + 0.06, 2.3, z + 0.55), M['bois'])
            else:
                c.boite(f"fenetre-{maison['nom']}", (xf - 0.02, 1.0, z - 0.45), (xf + 0.04, 2.3, z + 0.45),
                        M['fenetre'])
                c.boite(f"volet-{maison['nom']}a", (xf - 0.02, 1.0, z - 0.9), (xf + 0.1, 2.3, z - 0.5), volet)
                c.boite(f"volet-{maison['nom']}b", (xf - 0.02, 1.0, z + 0.5), (xf + 0.1, 2.3, z + 0.9), volet)
# Maisons au loin, au-delà des limites (silhouettes sans détail)
for i, (x0, z0, larg, prof, h, mur) in enumerate(((-24, -24, 6, 5, 5, 'chaux'), (-15, -25, 5, 5, 6, 'ocre'),
                                                     (12, -24, 6, 5, 5, 'rose'), (20, -20, 5, 6, 4.5, 'chaux'),
                                                     (-23, -6, 5, 6, 4.5, 'rose'), (20, -6, 5, 6, 5, 'ocre'))):
    c.boite(f'loin-{i}', (x0, 0, z0), (x0 + larg, h, z0 + prof), M[mur])
    c.prisme(f'loin-toit-{i}', (x0 - 0.3, h, z0 - 0.3), (x0 + larg + 0.3, h + 1.6, z0 + prof + 0.3), M['tuile'], axe='x')

# --- Olivier : tronc tordu, feuillage en boules d'un vert argenté ----------------------------------------------------
tronc = OBSTACLES['olivier']['cercle']
mini, maxi = b('olivier-feuillage')
c.disque('ombre-olivier', tronc['x'] + 0.4, tronc['z'] + 0.4, 2.0, M['ombre'], y=0.005)
c.cylindre('olivier-tronc', tronc['x'], tronc['z'], 0, 2.2, tronc['r'], M['bois'], cotes=6, rayon_haut=0.22)
cx, cz = (mini[0] + maxi[0]) / 2, (mini[2] + maxi[2]) / 2
for i, (dx, dy, dz, r) in enumerate(((0, 3.1, 0, 1.3), (-0.9, 2.7, 0.5, 0.9), (0.9, 2.8, -0.4, 0.95), (0.2, 3.5, 0.8, 0.8))):
    c.boule(f'olivier-feuillage-{i}', cx + dx, dy, cz + dz, r, M['feuille'] if i % 2 == 0 else M['feuille-sombre'],
            echelle=(1, 0.75, 1))

# --- Barque tirée sur la grève, barques au port et au large ------------------------------------------------------


def barque(nom, x0, z0, x1, z1, y0, coque, axe='x'):
    """Coque colorée qui s'affine vers le fond, plat-bord blanc, intérieur en bois et banc : de (x0, z0) à (x1, z1),
    fond à la hauteur y0."""
    h = 0.7
    c.boite(f'{nom}-fond', (x0 + 0.3, y0, z0 + 0.25), (x1 - 0.3, y0 + 0.25, z1 - 0.25), M[coque])
    c.boite(f'{nom}-coque', (x0, y0 + 0.25, z0), (x1, y0 + h, z1), M[coque])
    c.boite(f'{nom}-bord', (x0, y0 + h, z0), (x1, y0 + h + 0.06, z1), M['chaux'])
    c.boite(f'{nom}-interieur', (x0 + 0.12, y0 + h + 0.06, z0 + 0.12), (x1 - 0.12, y0 + h + 0.07, z1 - 0.12),
            M['bois'])
    if axe == 'x':
        c.boite(f'{nom}-banc', ((x0 + x1) / 2 - 0.15, y0 + h + 0.07, z0 + 0.12), ((x0 + x1) / 2 + 0.15, y0 + h + 0.15, z1 - 0.12),
                M['bois-clair'])
    else:
        c.boite(f'{nom}-banc', (x0 + 0.12, y0 + h + 0.07, (z0 + z1) / 2 - 0.15), (x1 - 0.12, y0 + h + 0.15, (z0 + z1) / 2 + 0.15),
                M['bois-clair'])


mini, maxi = b('barque-terre')
c.dalle('ombre-barque', mini[0] - 0.2, mini[2], maxi[0] + 0.4, maxi[2] + 0.5, M['ombre'], y=0.005)
barque('barque-terre', mini[0], mini[2], maxi[0], maxi[2], 0, 'coque-bleue')
barque('barque-port-1', -7.5, QUAI + 1.2, -6.0, QUAI + 4.4, -0.75, 'coque-rouge', axe='z')
barque('barque-port-2', 3.0, QUAI + 1.0, 4.5, QUAI + 4.2, -0.75, 'coque-bleue', axe='z')
barque('barque-port-3', 7.5, QUAI + 1.6, 9.0, QUAI + 4.8, -0.75, 'chaux', axe='z')
for i, (x, z) in enumerate(((-24, 45), (16, 60), (38, 34))):  # voiliers au large
    c.boite(f'large-{i}', (x - 2, -0.6, z - 0.7), (x + 2, 0.1, z + 0.7), M['chaux'])
    c.cylindre(f'voile-{i}', x, z, 0.1, 3.2, 1.0, M['toile-blanche'], cotes=3, rayon_haut=0.02)

# --- Ponton : planches sur pieux, s'avance dans la mer ---------------------------------------------------------------
x0, x1 = PONTON
fin = L['maxZ']
c.boite('ponton', (x0, -0.15, QUAI - 0.2), (x1, 0, fin), M['bois-clair'])
z = QUAI + 0.8
while z < fin:  # joints des planches
    c.boite(f'joint-{z:.1f}', (x0, -0.14, z), (x1, 0.005, z + 0.06), M['bois'])
    z += 1.6
for i, zp in enumerate((QUAI + 2.5, QUAI + 5.5, fin - 0.3)):
    for xp in (x0 + 0.15, x1 - 0.15):
        c.cylindre(f'pieu-{i}-{xp:.1f}', xp, zp, -1.2, 0.5, 0.12, M['bois'], cotes=6)
c.cylindre('bouee', x1 + 0.05, fin - 1.5, 0.15, 0.45, 0.28, M['bouee'], cotes=8)

# --- Filets qui sèchent, tas de filets, caisses, banc, bittes d'amarrage ----------------------------------------------
mini, maxi = b('sechoir-filets')
zc = (mini[2] + maxi[2]) / 2
c.dalle('ombre-filets', mini[0], maxi[2], maxi[0] + 0.5, maxi[2] + 0.8, M['ombre'], y=0.005)
for xp in (mini[0] + 0.1, maxi[0] - 0.1):
    c.cylindre(f'perche-{xp:.1f}', xp, zc, 0, maxi[1], 0.07, M['bois'], cotes=6)
c.boite('perche-haut', (mini[0], maxi[1] - 0.12, zc - 0.05), (maxi[0], maxi[1], zc + 0.05), M['bois'])
c.boite('filet-seche', (mini[0] + 0.2, 0.5, zc - 0.03), (maxi[0] - 0.2, maxi[1] - 0.12, zc + 0.03), M['filet'])
for i in range(3):  # flotteurs du filet
    c.boule(f'flotteur-{i}', mini[0] + 0.8 + i * 1.0, maxi[1] - 0.25, zc + 0.05, 0.09, M['bouee'])
tas = OBSTACLES['tas-filets']['cercle']
c.cylindre('tas-filets', tas['x'], tas['z'], 0, 0.45, tas['r'], M['filet'], cotes=8, rayon_haut=tas['r'] * 0.5)
mini, maxi = b('caisses')
c.dalle('ombre-caisses', mini[0], mini[2], maxi[0] + 0.4, maxi[2] + 0.5, M['ombre'], y=0.005)
c.boite('caisses-bas', mini, (maxi[0], 0.45, maxi[2]), M['bois-clair'])
c.boite('caisses-haut', (mini[0] + 0.1, 0.45, mini[2] + 0.1), (maxi[0] - 0.4, maxi[1], maxi[2] - 0.1), M['bois'])
mini, maxi = b('banc')
c.boite('banc-assise', (mini[0], 0.38, mini[2]), (maxi[0], maxi[1], maxi[2]), M['bois'])
for xp in (mini[0] + 0.2, maxi[0] - 0.2):
    c.boite(f'banc-pied-{xp:.1f}', (xp - 0.08, 0, mini[2] + 0.05), (xp + 0.08, 0.38, maxi[2] - 0.05), M['pierre'])
for nom in ('bitte-1', 'bitte-2'):
    o = OBSTACLES[nom]['cercle']
    c.cylindre(nom, o['x'], o['z'], 0, 0.6, o['r'], M['pierre'], cotes=8, rayon_haut=o['r'] * 1.3)

c.tout_joindre('village')
c.exporter('village.glb')
