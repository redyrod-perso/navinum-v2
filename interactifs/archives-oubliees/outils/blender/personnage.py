"""
Personnage des Archives oubliées rendu dans Blender (#264, partie 3/3) : l'archiviste du prototype (manteau sarcelle,
badge de laiton, lunettes connectées cyan), modelé en volumes simples, animé image par image et rendu avec la scène,
la lumière et la caméra des salles (commun.py) : rien ne dépareille.

    blender -b -P outils/blender/personnage.py      puis      python3 outils/blender/assembler.py personnage

Animations (mêmes noms et nombres d'images que src/monde/animation.js) : repos, marche, interaction, victoire, sur les
4 directions diagonales de l'écran (se, so, ne, no), rendues chacune (pas d'image retournée : la lumière vient
toujours du même côté). Deux passes :
- blender/rendus/personnage/base/     le personnage complet ;
- blender/rendus/personnage/vetement/ le manteau seul, en blanc éclairé, le reste du corps en cache (holdout) : le jeu
  le superpose teinté à la couleur du joueur (avatars des coéquipiers).

Aucune ressource téléchargée : géométrie et matières sont écrites ici (CC0 1.0, voir ../../LICENCE-GRAPHISMES.md).
Rendu reproductible : graine fixe de commun.py, poses calculées.
"""
import math
import os
import sys

import bpy

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import commun  # noqa: E402  (prépare la scène, la lumière et la caméra)
from commun import JEU, M, RENDUS, boite, cylindre, lineaire, matiere, sphere  # noqa: E402

# Cadre d'une image : 40 × 56, pieds 4 px au-dessus du bas (origine du sprite dans le jeu : 0,5 × 52/56)
LARGEUR, HAUTEUR, PIEDS = 40, 56, 52
# Mêmes noms et nombres d'images que src/monde/animation.js
ANIMATIONS = (('repos', 4), ('marche', 8), ('interaction', 4), ('victoire', 6))
# Direction de l'écran → angle du personnage autour de la verticale (il regarde vers +x de Blender à 0°). Caméra
# tournée de 135° : vers le bas à droite de l'écran = +y de Blender, vers le bas à gauche = +x.
DIRECTIONS = (('se', 90), ('so', 0), ('ne', 180), ('no', -90))

# Couleurs du personnage du prototype (generer-graphismes.py)
PEAU = (226, 178, 140)
CHEVEUX = (70, 44, 30)
MANTEAU = (40, 110, 120)
PANTALON = (44, 46, 62)
CHAUSSURE = (30, 26, 28)

M['peau'] = lambda: matiere('peau', PEAU, 0.7)
M['cheveux'] = lambda: matiere('cheveux', CHEVEUX, 0.8)
M['manteau'] = lambda: matiere('manteau', MANTEAU, 0.85, motif='bruit', couleur2=(36, 100, 110), echelle=12)
M['pantalon'] = lambda: matiere('pantalon', PANTALON, 0.9)
M['chaussure'] = lambda: matiere('chaussure', CHAUSSURE, 0.5)

scene = bpy.context.scene


def accrocher(o, parent):
    """Rattache une pièce (ou un pivot) à son parent sans la déplacer."""
    bpy.context.view_layer.update()
    o.parent = parent
    o.matrix_parent_inverse = parent.matrix_world.inverted()
    return o


def vide(nom, parent=None, lieu=(0, 0, 0)):
    """Pivot (objet vide) placé en `lieu` : les pièces du personnage tournent autour de lui."""
    o = bpy.data.objects.new(nom, None)
    o.location = lieu
    scene.collection.objects.link(o)
    return accrocher(o, parent) if parent else o


# --- Modèle (unités du monde : 1 = une tuile ; hauteur totale ≈ 1,05, soit ≈ 41 px à l'écran) ----------------------
# Construit autour de l'origine, tourné vers +x ; la racine est ensuite posée sur la tuile que vise la caméra.
c = commun.collection('personnage')
HANCHES = 0.42
racine = vide('racine')
corps = vide('corps', racine, (0, 0, HANCHES))       # respiration, saut

# Jambes (pivot aux hanches), chaussures pointées vers l'avant (+x)
jambes = {}
for cote, y in (('gauche', 0.065), ('droite', -0.065)):
    pivot = vide(f'hanche-{cote}', racine, (0, y, HANCHES))
    jambe = cylindre(c, f'jambe-{cote}', 0, y, 0.05, HANCHES, 0.05, 0.055, 'pantalon', cotes=12)
    pied = boite(c, f'chaussure-{cote}', -0.03, y - 0.045, 0, 0.1, y + 0.045, 0.06, 'chaussure', biseau=0.015)
    accrocher(jambe, pivot)
    accrocher(pied, pivot)
    jambes[cote] = pivot

# Manteau : tronc évasé des épaules aux genoux, col, badge des Archives sur la poitrine
manteau = cylindre(c, 'manteau', 0, 0, 0.26, 0.8, 0.19, 0.125, 'manteau', cotes=20)
col = cylindre(c, 'col', 0, 0, 0.78, 0.83, 0.12, 0.085, 'manteau', cotes=20)
badge = boite(c, 'badge', 0.16, 0.035, 0.64, 0.18, 0.085, 0.69, 'laiton')
for o in (manteau, col, badge):
    accrocher(o, corps)

# Tête (pivot au cou) : visage, cheveux (calotte en arrière), lunettes connectées (un trait cyan)
cou = vide('cou', corps, (0, 0, 0.83))
tete = sphere(c, 'tete', (0, 0, 0.94), 0.13, 'peau')
cheveux = sphere(c, 'cheveux', (-0.025, 0, 0.965), 0.135, 'cheveux')
cheveux.scale = (1.0, 1.02, 0.92)
lunettes = boite(c, 'lunettes', 0.115, -0.07, 0.935, 0.135, 0.07, 0.955, 'cyan')
for o in (tete, cheveux, lunettes):
    accrocher(o, cou)

# Bras (pivot à l'épaule) : manche du manteau, main
bras = {}
for cote, y in (('gauche', 0.155), ('droite', -0.155)):
    pivot = vide(f'epaule-{cote}', corps, (0, y, 0.76))
    manche = cylindre(c, f'manche-{cote}', 0, y, 0.47, 0.78, 0.048, 0.055, 'manteau', cotes=12)
    main = sphere(c, f'main-{cote}', (0, y, 0.45), 0.048, 'peau')
    accrocher(manche, pivot)
    accrocher(main, pivot)
    bras[cote] = pivot

racine.location = (0.5, 0.5, 0)

PIECES_VETEMENT = {'manteau', 'col', 'manche-gauche', 'manche-droite'}


# --- Poses ------------------------------------------------------------------------------------------------------------
def poser(animation, k, n):
    """Pose de l'image k (sur n) d'une animation. Angles en degrés ; un angle négatif autour de y porte un membre vers
    l'avant (+x du personnage)."""
    t = k / n
    phase = 2 * math.pi * t
    corps.location.z = HANCHES
    racine.location.z = 0
    cou.rotation_euler = (0, 0, 0)
    pose = {'gauche': 0.0, 'droite': 0.0}           # bras
    ecart = {'gauche': 0.0, 'droite': 0.0}          # bras écartés du corps (autour de x)
    pas = {'gauche': 0.0, 'droite': 0.0}            # jambes

    if animation == 'repos':
        corps.location.z = HANCHES + 0.008 * math.sin(phase)      # respiration
        pose = {'gauche': 3 * math.sin(phase), 'droite': -3 * math.sin(phase)}
    elif animation == 'marche':
        balancement = math.sin(phase)
        pas = {'gauche': 28 * balancement, 'droite': -28 * balancement}
        pose = {'gauche': -22 * balancement, 'droite': 22 * balancement}
        corps.location.z = HANCHES + 0.012 * abs(math.cos(phase))
    elif animation == 'interaction':
        # Les mains se tendent vers l'objet (les deux : un geste visible dans les quatre directions), la tête se penche
        leve = (20, 50, 72, 72)[k]
        pose = {'gauche': -leve * 0.85, 'droite': -leve}
        ecart = {'gauche': -6, 'droite': 6}             # mains rapprochées devant soi
        cou.rotation_euler = (0, math.radians((0, 4, 8, 8)[k]), 0)
    elif animation == 'victoire':
        # Saut, bras levés en V
        saut = (0.0, 0.05, 0.1, 0.1, 0.05, 0.0)[k]
        racine.location.z = saut
        leve = (40, 130, 165, 165, 130, 40)[k]
        pose = {'gauche': -leve, 'droite': -leve}
        ouvert = 38 if leve > 100 else 14             # bras en V, écartés de la tête (autour de x : + vers la gauche)
        ecart = {'gauche': ouvert, 'droite': -ouvert}
        repli = 12 if saut > 0 else 0
        pas = {'gauche': repli, 'droite': -repli}

    for cote in ('gauche', 'droite'):
        bras[cote].rotation_euler = (math.radians(ecart[cote]), math.radians(pose[cote]), 0)
        jambes[cote].rotation_euler = (0, math.radians(pas[cote]), 0)


# --- Passes de rendu ------------------------------------------------------------------------------------------------
def passe_vetement():
    """Le manteau en blanc éclairé (teinté par le jeu), tout le reste en cache : seules les parties visibles du manteau
    restent dans l'image."""
    blanc = matiere('vetement-blanc', (235, 235, 235), 0.85)
    cache = bpy.data.materials.new('cache')
    cache.use_nodes = True
    noeuds = cache.node_tree.nodes
    noeuds.remove(noeuds['Principled BSDF'])
    trou = noeuds.new('ShaderNodeHoldout')
    cache.node_tree.links.new(trou.outputs['Holdout'], noeuds['Material Output'].inputs['Surface'])
    for o in c.objects:
        o.data.materials.clear()
        o.data.materials.append(blanc if o.name in PIECES_VETEMENT else cache)


def rendre(dossier):
    os.makedirs(dossier, exist_ok=True)
    for direction, angle in DIRECTIONS:
        racine.rotation_euler = (0, 0, math.radians(angle))
        for animation, n in ANIMATIONS:
            for k in range(n):
                poser(animation, k, n)
                bpy.context.view_layer.update()
                scene.render.filepath = os.path.join(dossier, f'{direction}-{animation}-{k}.png')
                bpy.ops.render.render(write_still=True)


commun.viser(LARGEUR, HAUTEUR, PIEDS - HAUTEUR / 2)   # pieds au centre de la tuile visée, 24 px sous le centre
if os.environ.get('APERCU'):
    # Vérification à l'œil : quelques poses, 4 fois plus grandes, dans le dossier donné (rien d'autre n'est écrit)
    scene.render.resolution_percentage = 400
    for direction, angle in DIRECTIONS:
        racine.rotation_euler = (0, 0, math.radians(angle))
        for animation, k, n in (('repos', 0, 4), ('marche', 2, 8), ('interaction', 3, 4), ('victoire', 2, 6)):
            poser(animation, k, n)
            bpy.context.view_layer.update()
            scene.render.filepath = os.path.join(os.environ['APERCU'], f'{direction}-{animation}.png')
            bpy.ops.render.render(write_still=True)
    sys.exit(0)
dossier = os.path.join(RENDUS, 'personnage')
rendre(os.path.join(dossier, 'base'))
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(JEU, 'blender', 'personnage.blend'))
passe_vetement()
rendre(os.path.join(dossier, 'vetement'))
print('Personnage rendu :', sum(n for _, n in ANIMATIONS) * len(DIRECTIONS), 'images par passe')
