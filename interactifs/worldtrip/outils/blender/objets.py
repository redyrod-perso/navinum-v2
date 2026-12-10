"""
Formes des objets à ramasser (#373, #387) : cagette de citrons, amphore d'huile, panier en osier, filet de pêche roulé,
jarre et grand coquillage, en low poly coloré.

    blender -b -P outils/blender/objets.py      # depuis interactifs/worldtrip → public/modeles/objets.glb

Chaque forme est un nœud du .glb nommé comme elle (`cagette`, `amphore`… : FORMES de src/logique/voyage.js, mêmes
dimensions), construit autour de l'origine. Le jeu le copie sur l'emplacement de chaque objet de la destination,
tourné selon l'angle de l'emplacement, et cache la copie quand le joueur met l'objet dans son carnet. L'ombre peinte
fait partie de la forme (elle disparaît avec elle). Même palette que le marché (outils/blender/marche.py).
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import commun as c  # noqa: E402

c.vider_scene()

M = {
    'ombre': c.materiau('ombre', '#c4ad86'),
    'bois': c.materiau('bois', '#8a5a34'),
    'bois-clair': c.materiau('bois-clair', '#b98a5a'),
    'citron': c.materiau('citron', '#f2d33a'),
    'feuille': c.materiau('feuille', '#4e8a3a'),
    'terre-cuite': c.materiau('terre-cuite', '#b5562f'),
    'terre-claire': c.materiau('terre-claire', '#d07a4c'),
    'huile': c.materiau('huile', '#9a8a2a', 0.3),
    'osier': c.materiau('osier', '#c99a5b'),
    'osier-fonce': c.materiau('osier-fonce', '#8a5a34'),
    'filet': c.materiau('filet', '#4f8a8b'),
    'flotteur': c.materiau('flotteur', '#e9c46a'),
    'flotteur-rouge': c.materiau('flotteur-rouge', '#e76f51'),
    'nacre': c.materiau('nacre', '#f1c9a5', 0.5),
    'nacre-fonce': c.materiau('nacre-fonce', '#c98c6a', 0.5),
}

# --- cagette de citrons (60 × 40 cm, 45 cm de haut) ----------------------------------------------------------
x0, z0, x1, z1 = -0.3, -0.2, 0.3, 0.2
parts = [c.dalle('ombre-cagette', x0 - 0.1, z0 - 0.05, x1 + 0.2, z1 + 0.2, M['ombre'], y=0.004)]
for i, (a, b) in enumerate(((0.0, 0.08), (0.14, 0.22), (0.28, 0.36))):
    # Lattes des côtés longs et des bouts
    parts.append(c.boite(f'latte-n-{i}', (x0, a, z0), (x1, b, z0 + 0.03), M['bois-clair']))
    parts.append(c.boite(f'latte-s-{i}', (x0, a, z1 - 0.03), (x1, b, z1), M['bois-clair']))
for cote, x in (('o', x0), ('e', x1 - 0.04)):
    parts.append(c.boite(f'bout-{cote}', (x, 0, z0), (x + 0.04, 0.36, z1), M['bois']))
parts.append(c.boite('fond', (x0, 0.02, z0), (x1, 0.05, z1), M['bois']))
n = 0
for rangee in range(2):
    for i in range(5):
        px = x0 + 0.09 + i * 0.105 + (0.05 if rangee else 0)
        pz = z0 + 0.12 + rangee * 0.16
        if px > x1 - 0.08:
            continue
        parts.append(c.boule(f'citron-{n}', px, 0.32 + 0.03 * ((i + rangee) % 2), pz, 0.065, M['citron'],
                             echelle=(1.25, 1, 1)))
        n += 1
for i, (px, pz) in enumerate(((x0 + 0.2, z0 + 0.2), (x1 - 0.15, z1 - 0.12))):
    parts.append(c.boule(f'feuille-{i}', px, 0.4, pz, 0.06, M['feuille'], echelle=(1.6, 0.3, 0.7)))
c.joindre('cagette', parts)

# --- amphore d'huile (rayon 30 cm, 90 cm de haut) ----------------------------------------------------------------
x, z = 0, 0
haut = 0.9
parts = [c.disque('ombre-amphore', x + 0.08, z + 0.08, 0.36, M['ombre'], y=0.004, cotes=12)]
profil = ((0.0, 0.12), (0.06, 0.16), (0.3, 0.27), (0.55, 0.25), (0.68, 0.14), (0.74, 0.09), (haut - 0.06, 0.09),
          (haut, 0.12))
for i in range(len(profil) - 1):
    (y0, r0), (y1, r1) = profil[i], profil[i + 1]
    mat = M['terre-claire'] if i == 2 else M['terre-cuite']
    parts.append(c.cylindre(f'amphore-{i}', x, z, y0, y1, r0, mat, cotes=10, rayon_haut=r1))
parts.append(c.disque('huile', x, z, 0.1, M['huile'], y=haut - 0.01, cotes=10))
for cote in (-1, 1):
    # Anses : deux petits arcs entre le col et l'épaule
    for k in range(4):
        t = k / 3
        ang = math.pi * (0.15 + 0.7 * t)
        px = x + cote * (0.1 + 0.12 * math.sin(ang))
        py = 0.62 + 0.18 * math.cos(ang - math.pi / 2) + 0.12 * t
        parts.append(c.boule(f'anse-{cote}-{k}', px, py, z, 0.03, M['terre-cuite'], subdivisions=1))
c.joindre('amphore', parts)

# --- panier en osier (rayon 28 cm, 50 cm de haut avec l'anse) -------------------------------------------------
parts = [c.disque('ombre-panier', 0.07, 0.07, 0.34, M['ombre'], y=0.004, cotes=12)]
for i, (y0, y1, r0, r1) in enumerate(((0.0, 0.1, 0.19, 0.22), (0.1, 0.2, 0.22, 0.25), (0.2, 0.28, 0.25, 0.27))):
    parts.append(c.cylindre(f'panier-{i}', 0, 0, y0, y1, r0, M['osier'] if i % 2 == 0 else M['osier-fonce'], cotes=10, rayon_haut=r1))
parts.append(c.cylindre('panier-bord', 0, 0, 0.28, 0.31, 0.28, M['osier-fonce'], cotes=10))
for k in range(7):
    # Anse : un arc de petites boules au-dessus du panier
    ang = math.pi * k / 6
    parts.append(c.boule(f'anse-panier-{k}', 0.24 * math.cos(ang), 0.3 + 0.19 * math.sin(ang), 0, 0.025, M['osier-fonce'], subdivisions=1))
for i, (px, pz, mat) in enumerate(((-0.08, 0.04, 'citron'), (0.07, -0.05, 'feuille'), (0.04, 0.09, 'citron'))):
    parts.append(c.boule(f'fruit-panier-{i}', px, 0.3, pz, 0.06, M[mat]))
c.joindre('panier', parts)

# --- filet de pêche roulé (rayon 35 cm, 35 cm de haut) -----------------------------------------------------------
parts = [c.disque('ombre-filet', 0.06, 0.06, 0.4, M['ombre'], y=0.004, cotes=12)]
parts.append(c.boule('filet-tas', 0, 0.1, 0, 0.3, M['filet'], echelle=(1.1, 0.75, 1), subdivisions=2))
for i, (px, py, pz, mat) in enumerate(((-0.2, 0.2, 0.1, 'flotteur'), (0.05, 0.3, -0.05, 'flotteur-rouge'), (0.2, 0.18, 0.12, 'flotteur'))):
    parts.append(c.boule(f'flotteur-{i}', px, py, pz, 0.05, M[mat], subdivisions=1))
c.joindre('filet', parts)

# --- jarre (rayon 30 cm, 70 cm de haut) ---------------------------------------------------------------------------
parts = [c.disque('ombre-jarre', 0.07, 0.07, 0.36, M['ombre'], y=0.004, cotes=12)]
profil = ((0.0, 0.16), (0.08, 0.24), (0.3, 0.29), (0.5, 0.25), (0.6, 0.16), (0.64, 0.14), (0.7, 0.16))
for i in range(len(profil) - 1):
    (y0, r0), (y1, r1) = profil[i], profil[i + 1]
    mat = M['terre-claire'] if i in (2, 5) else M['terre-cuite']
    parts.append(c.cylindre(f'jarre-{i}', 0, 0, y0, y1, r0, mat, cotes=10, rayon_haut=r1))
c.joindre('jarre', parts)

# --- grand coquillage (rayon 25 cm, 30 cm de haut) -----------------------------------------------------------------
parts = [c.disque('ombre-coquillage', 0.05, 0.05, 0.28, M['ombre'], y=0.004, cotes=12)]
for k in range(5):
    # Côtes en éventail, de plus en plus hautes vers le centre
    ang = math.radians(-50 + 25 * k)
    haut = 0.22 + 0.06 * (1 - abs(k - 2) / 2)
    parts.append(c.boule(f'cote-{k}', 0.12 * math.sin(ang), haut / 2, 0.12 * math.cos(ang) - 0.04, 0.07,
                         M['nacre'] if k % 2 == 0 else M['nacre-fonce'], echelle=(0.7, haut / 0.14, 1.4)))
parts.append(c.boite('charniere', (-0.06, 0, -0.16), (0.06, 0.06, -0.08), M['nacre-fonce']))
c.joindre('coquillage', parts)

c.exporter('objets.glb')
