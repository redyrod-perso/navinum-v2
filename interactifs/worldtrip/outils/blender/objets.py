"""
Formes des objets à ramasser (#373, #387) : cagette de citrons, amphore d'huile, panier en osier, filet de pêche roulé,
jarre et grand coquillage, en low poly coloré ; pour Marseille vers 1880 (#493) : registre posé sur une caisse, caisse
de poissons et rouleau de cordage ; pour Bordeaux vers 1880 (#557) : billet de tramway, baril de fruits secs, plan
déroulé, fagot de merrain et barrique ; pour Nantes vers 1880 (#667) : feuilles de fer-blanc, maillet et ciseau.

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
    'fer-blanc': c.materiau('fer-blanc', '#d3dade'),
    'fer-blanc-ombre': c.materiau('fer-blanc-ombre', '#9aa5ac'),
    'pierre': c.materiau('pierre', '#cfc4ab'),
    'pierre-claire': c.materiau('pierre-claire', '#e6dcc6'),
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
    'cuir': c.materiau('cuir', '#6b3a2a'),
    'papier': c.materiau('papier', '#efe6cf'),
    'poisson': c.materiau('poisson', '#9fb3b8', 0.4),
    'poisson-rouge': c.materiau('poisson-rouge', '#c8553d', 0.5),
    'chanvre': c.materiau('chanvre', '#c8b07a'),
    'chanvre-fonce': c.materiau('chanvre-fonce', '#9a8050'),
    'fer': c.materiau('fer', '#4a4c4e', 0.6),
    'encre': c.materiau('encre', '#2f5d8a'),
    'billet': c.materiau('billet', '#e3b04b'),
    'pruneau': c.materiau('pruneau', '#3a2333', 0.5),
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

# --- registre du bureau de santé posé sur une caisse (rayon 30 cm, 55 cm de haut) ---------------------------------
parts = [c.dalle('ombre-registre', -0.32, -0.22, 0.42, 0.32, M['ombre'], y=0.004)]
parts.append(c.boite('caisse-registre', (-0.28, 0, -0.2), (0.28, 0.4, 0.2), M['bois']))
parts.append(c.boite('couvercle-registre', (-0.3, 0.4, -0.22), (0.3, 0.44, 0.22), M['bois-clair']))
parts.append(c.boite('pages', (-0.18, 0.44, -0.13), (0.18, 0.5, 0.13), M['papier']))
parts.append(c.boite('reliure', (-0.19, 0.5, -0.14), (0.19, 0.53, 0.14), M['cuir']))
parts.append(c.boite('dos-registre', (-0.2, 0.44, -0.14), (-0.17, 0.53, 0.14), M['cuir']))
c.joindre('registre', parts)

# --- caisse de poissons (60 × 40 cm, 30 cm de haut) ----------------------------------------------------------------
x0, z0, x1, z1 = -0.3, -0.2, 0.3, 0.2
parts = [c.dalle('ombre-poissons', x0 - 0.1, z0 - 0.05, x1 + 0.2, z1 + 0.2, M['ombre'], y=0.004)]
parts.append(c.boite('fond-poissons', (x0, 0, z0), (x1, 0.04, z1), M['bois']))
for cote, (a, b) in (('n', (z0, z0 + 0.03)), ('s', (z1 - 0.03, z1))):
    parts.append(c.boite(f'bord-{cote}', (x0, 0, a), (x1, 0.2, b), M['bois-clair']))
for cote, x in (('o', x0), ('e', x1 - 0.03)):
    parts.append(c.boite(f'bout-poissons-{cote}', (x, 0, z0), (x + 0.03, 0.22, z1), M['bois']))
for i in range(6):
    px = x0 + 0.1 + (i % 3) * 0.17
    pz = z0 + 0.11 + (i // 3) * 0.17
    mat = M['poisson-rouge'] if i in (1, 5) else M['poisson']
    parts.append(c.boule(f'poisson-{i}', px, 0.16 + 0.02 * (i % 2), pz, 0.06, mat, echelle=(2.0, 0.6, 0.8)))
c.joindre('poissons', parts)

# --- rouleau de cordage de chanvre (rayon 35 cm, 30 cm de haut) --------------------------------------------------
parts = [c.disque('ombre-cordage', 0.06, 0.06, 0.4, M['ombre'], y=0.004, cotes=12)]
for i in range(5):
    y0 = i * 0.055
    parts.append(c.cylindre(f'spire-{i}', 0, 0, y0, y0 + 0.05, 0.32 - 0.01 * i, M['chanvre'] if i % 2 == 0 else M['chanvre-fonce'], cotes=12))
parts.append(c.disque('creux-cordage', 0, 0, 0.14, M['chanvre-fonce'], y=0.28, cotes=10))
parts.append(c.boule('bout-cordage', 0.3, 0.27, 0.05, 0.045, M['chanvre'], echelle=(2.2, 0.8, 0.8)))
c.joindre('cordage', parts)

# --- billet de tramway posé contre un pavé, bien plus grand que nature pour se voir de loin (45 cm, 30 cm de haut) --
parts = [c.dalle('ombre-billet', -0.24, -0.14, 0.3, 0.22, M['ombre'], y=0.004)]
parts.append(c.boite('pave-billet', (-0.12, 0, -0.14), (0.12, 0.14, 0.0), M['papier']))
for nom, mini, maxi, mat in (('carton', (-0.22, 0.14, 0.03), (0.22, 0.16, 0.3), 'billet'),
                             ('bandeau', (-0.18, 0.16, 0.07), (0.18, 0.165, 0.12), 'encre'),
                             ('ligne-1', (-0.18, 0.16, 0.16), (0.08, 0.165, 0.18), 'encre'),
                             ('ligne-2', (-0.18, 0.16, 0.21), (0.02, 0.165, 0.23), 'encre'),
                             ('poincon', (0.12, 0.16, 0.17), (0.18, 0.165, 0.23), 'papier')):
    parts.append(c.boite(f'billet-{nom}', mini, maxi, M[mat]))
billet = c.joindre('billet-penche', parts[2:])
# Redressé de 60° vers celui qui le regarde (+z), le bas au sol
c.redresser(billet, 60, (0, 0.15, 0.3), (0, 0.01, 0.16))
c.joindre('billet', parts[:2] + [billet])

# --- baril de pruneaux ouvert (rayon 26 cm, 55 cm de haut) -----------------------------------------------------------
parts = [c.disque('ombre-baril', 0.07, 0.07, 0.32, M['ombre'], y=0.004, cotes=12)]
for i, (y0, y1, r0, r1) in enumerate(((0.0, 0.25, 0.2, 0.26), (0.25, 0.5, 0.26, 0.21))):
    parts.append(c.cylindre(f'baril-{i}', 0, 0, y0, y1, r0, M['bois-clair'], cotes=12, rayon_haut=r1))
for i, (y, r) in enumerate(((0.05, 0.222), (0.2, 0.258), (0.3, 0.258), (0.44, 0.232))):
    parts.append(c.cylindre(f'cercle-baril-{i}', 0, 0, y, y + 0.03, r, M['fer'], cotes=12))
parts.append(c.disque('fruits-baril', 0, 0, 0.18, M['pruneau'], y=0.51, cotes=12))
for k in range(7):
    a = 2 * math.pi * k / 6
    d = 0.11 if k < 6 else 0.0
    parts.append(c.boule(f'pruneau-{k}', d * math.cos(a), 0.52, d * math.sin(a), 0.055, M['pruneau'], echelle=(1.2, 0.7, 0.9)))
c.joindre('baril', parts)

# --- plan déroulé sur une caisse, les bords retenus par ses rouleaux (70 × 50 cm, 55 cm de haut) ------------------------
parts = [c.dalle('ombre-plan', -0.34, -0.24, 0.44, 0.34, M['ombre'], y=0.004)]
parts.append(c.boite('caisse-plan', (-0.28, 0, -0.2), (0.28, 0.42, 0.2), M['bois']))
parts.append(c.boite('dessus-plan', (-0.31, 0.42, -0.23), (0.31, 0.46, 0.23), M['bois-clair']))
parts.append(c.boite('feuille-plan', (-0.33, 0.46, -0.2), (0.33, 0.47, 0.2), M['papier']))
for cote in (-1, 1):
    parts.append(c.boite(f'rouleau-{cote}', (cote * 0.33 - 0.03, 0.46, -0.21), (cote * 0.33 + 0.03, 0.52, 0.21), M['papier']))
# Le dessin : un fleuve, un bassin et ses deux écluses
parts.append(c.boite('plan-fleuve', (-0.27, 0.47, -0.16), (-0.16, 0.474, 0.16), M['encre']))
parts.append(c.boite('plan-bassin', (-0.06, 0.47, -0.08), (0.24, 0.474, 0.06), M['encre']))
for k, z in enumerate((-0.06, 0.02)):
    parts.append(c.boite(f'plan-ecluse-{k}', (-0.16, 0.47, z), (-0.06, 0.474, z + 0.025), M['encre']))
c.joindre('plan', parts)

# --- fagot de merrain : planches de chêne fendues, liées par deux cordes (90 × 40 cm, 35 cm de haut) ---------------------
parts = [c.dalle('ombre-fagot', -0.5, -0.24, 0.56, 0.32, M['ombre'], y=0.004)]
for i in range(4):
    for j in range(3):
        x = 0.03 * ((i + 2 * j) % 3 - 1)  # bouts inégaux
        z = -0.19 + j * 0.13
        parts.append(c.boite(f'merrain-{i}-{j}', (-0.45 + x, i * 0.08, z), (0.45 + x, i * 0.08 + 0.065, z + 0.115),
                             M['bois-clair'] if (i + j) % 2 else M['chanvre']))
for k, x in enumerate((-0.25, 0.25)):
    parts.append(c.boite(f'lien-fagot-{k}', (x - 0.02, 0, -0.205), (x + 0.02, 0.325, 0.2), M['chanvre-fonce']))
c.joindre('fagot', parts)

# --- barrique debout (rayon 36 cm, 95 cm de haut) ---------------------------------------------------------------------
parts = [c.disque('ombre-barrique', 0.1, 0.1, 0.44, M['ombre'], y=0.004, cotes=14)]
profil = ((0.0, 0.28), (0.25, 0.34), (0.475, 0.36), (0.7, 0.34), (0.95, 0.28))
for i in range(len(profil) - 1):
    (y0, r0), (y1, r1) = profil[i], profil[i + 1]
    parts.append(c.cylindre(f'barrique-{i}', 0, 0, y0, y1, r0, M['bois-clair'], cotes=14, rayon_haut=r1))
for i, (y, r) in enumerate(((0.03, 0.295), (0.14, 0.322), (0.3, 0.352), (0.6, 0.355), (0.76, 0.332), (0.87, 0.305))):
    parts.append(c.cylindre(f'cercle-barrique-{i}', 0, 0, y, y + 0.045, r, M['fer'], cotes=14))
parts.append(c.disque('fond-barrique', 0, 0, 0.25, M['bois'], y=0.955, cotes=14))
c.joindre('barrique', parts)

# --- feuilles de fer-blanc empilées sur deux tasseaux, quelques-unes de travers, et une boîte ronde (70 × 50 cm, 42 cm de haut) --
parts = [c.dalle('ombre-feuilles', -0.36, -0.26, 0.46, 0.34, M['ombre'], y=0.004)]
for k, x in enumerate((-0.24, 0.18)):
    parts.append(c.boite(f'tasseau-{k}', (x, 0, -0.22), (x + 0.07, 0.08, 0.22), M['bois']))
for i in range(9):
    dx, dz = 0.02 * ((i * 2) % 3 - 1), 0.015 * ((i * 5) % 4 - 1.5)
    parts.append(c.boite(f'feuille-{i}', (-0.32 + dx, 0.08 + i * 0.018, -0.22 + dz), (0.32 + dx, 0.092 + i * 0.018, 0.22 + dz),
                         M['fer-blanc'] if i % 2 == 0 else M['fer-blanc-ombre']))
# Une boîte déjà faite, posée sur la pile : on comprend à quoi servent les feuilles
parts.append(c.cylindre('boite-ronde', 0.14, 0.02, 0.236, 0.4, 0.11, M['fer-blanc'], cotes=14))
for k, y in enumerate((0.236, 0.392)):
    parts.append(c.cylindre(f'cordon-{k}', 0.14, 0.02, y, y + 0.02, 0.117, M['fer-blanc-ombre'], cotes=14))
c.joindre('feuilles', parts)

# --- maillet et ciseau du tailleur de pierre, sur un bloc de tuffeau (60 × 44 cm, 55 cm de haut) ----------------------------
parts = [c.dalle('ombre-maillet', -0.33, -0.24, 0.42, 0.34, M['ombre'], y=0.004)]
parts.append(c.boite('bloc', (-0.3, 0, -0.22), (0.3, 0.34, 0.22), M['pierre']))
parts.append(c.boite('bloc-taille', (-0.27, 0.34, -0.19), (0.27, 0.36, 0.19), M['pierre-claire']))
# Maillet couché : la tête ronde debout au bout du bloc, le manche vers la gauche
parts.append(c.cylindre('tete-maillet', 0.13, -0.05, 0.36, 0.55, 0.085, M['bois'], cotes=12, rayon_haut=0.105))
parts.append(c.boite('manche-maillet', (-0.24, 0.435, -0.072), (0.06, 0.479, -0.028), M['bois-clair']))
parts.append(c.boite('cale-manche', (-0.23, 0.36, -0.08), (-0.18, 0.435, -0.02), M['pierre-claire']))
# Ciseau de fer, à plat devant
parts.append(c.boite('ciseau', (-0.17, 0.36, 0.09), (0.13, 0.385, 0.12), M['fer']))
parts.append(c.boite('tranchant', (0.13, 0.36, 0.08), (0.19, 0.375, 0.13), M['fer']))
c.joindre('maillet', parts)

c.exporter('objets.glb')
