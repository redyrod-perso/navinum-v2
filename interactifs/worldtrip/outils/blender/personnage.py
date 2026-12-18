"""
Personnage du joueur (#373) : voyageur low poly de 1,7 m, tourné vers +z du jeu, avec quatre animations glTF.

    blender -b -P outils/blender/personnage.py      # depuis interactifs/worldtrip → public/modeles/personnage.glb

- Volumes simples joints en un seul maillage, chaque volume attaché à un os (poids 1 : squelette rigide).
- Matière « vetement » (t-shirt) : le jeu la teinte à la couleur choisie par le joueur.
- Animations (actions exportées une par une) : `repos` (boucle de 2 s), `marche` (1 s), `course` (0,66 s),
  `interaction` (1 s, une fois). Le jeu les choisit selon la vitesse (src/logique/deplacement.js).
- Ombre peinte : disque sombre sous les pieds, attaché à la racine.
- Costumes de 1880 (#493) : chapeau, casquette, foulard et tablier, une matière chacun, que le jeu cache sauf sur les
  PNJ dont l'apparence les demande (`accessoires` de APPARENCES, src/logique/voyage.js) ; il cache aussi le sac à dos
  (matière `sac`) des PNJ de 1880.
Tout est dessiné ici, sans modèle ni texture tiers.
"""
import math
import os
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import commun as c  # noqa: E402

c.vider_scene()
bpy.context.scene.render.fps = 24

M = {
    'peau': c.materiau('peau', '#d9a27a'),
    'cheveux': c.materiau('cheveux', '#3b2a20'),
    'vetement': c.materiau('vetement', '#ffffff'),
    'pantalon': c.materiau('pantalon', '#34495e'),
    'chaussures': c.materiau('chaussures', '#5a3b28'),
    'yeux': c.materiau('yeux', '#1d1d1d'),
    'sac': c.materiau('sac', '#9c6b3c'),
    'ombre': c.materiau('ombre-personnage', '#b49d78'),
    # Accessoires des costumes de 1880 (#493), cachés par défaut dans le jeu
    'chapeau': c.materiau('chapeau', '#2a2a30'),
    'casquette': c.materiau('casquette', '#1e2332'),
    'foulard': c.materiau('foulard', '#c44834'),
    'tablier': c.materiau('tablier', '#eeeade'),
}

# --- Squelette (coordonnées Blender : z en haut, le personnage regarde vers -y, c'est-à-dire +z du jeu) ------------
OS = {
    # nom: (tête, queue, parent)
    'racine': ((0, 0, 0.0), (0, 0, 0.88), None),
    'bassin': ((0, 0, 0.88), (0, 0, 1.0), 'racine'),
    'torse': ((0, 0, 1.0), (0, 0, 1.45), 'bassin'),
    'tete': ((0, 0, 1.45), (0, 0, 1.75), 'torse'),
    'bras_g': ((0.24, 0, 1.42), (0.24, 0, 0.86), 'torse'),
    'bras_d': ((-0.24, 0, 1.42), (-0.24, 0, 0.86), 'torse'),
    'jambe_g': ((0.1, 0, 0.9), (0.1, 0, 0.08), 'bassin'),
    'jambe_d': ((-0.1, 0, 0.9), (-0.1, 0, 0.08), 'bassin'),
}
donnees = bpy.data.armatures.new('squelette')
armature = bpy.data.objects.new('personnage', donnees)
bpy.context.scene.collection.objects.link(armature)
bpy.context.view_layer.objects.active = armature
bpy.ops.object.mode_set(mode='EDIT')
for nom, (tete, queue, parent) in OS.items():
    os_ = donnees.edit_bones.new(nom)
    os_.head, os_.tail = tete, queue
    os_.roll = 0
    if parent:
        os_.parent = donnees.edit_bones[parent]
bpy.ops.object.mode_set(mode='OBJECT')


def piece(nom, os_, mini, maxi, mat):
    """Boîte en coordonnées Blender (mini, maxi), attachée à l'os `os_`."""
    centre = [(a + b) / 2 for a, b in zip(mini, maxi)]
    bpy.ops.mesh.primitive_cube_add(size=1, location=centre)
    obj = bpy.context.active_object
    obj.scale = [abs(b - a) for a, b in zip(mini, maxi)]
    obj.name = nom
    obj.data.materials.append(mat)
    groupe = obj.vertex_groups.new(name=os_)
    groupe.add(range(len(obj.data.vertices)), 1.0, 'REPLACE')
    return obj


# Jambes, chaussures
for cote, x in (('g', 0.1), ('d', -0.1)):
    piece(f'jambe_{cote}', f'jambe_{cote}', (x - 0.08, -0.08, 0.1), (x + 0.08, 0.08, 0.92), M['pantalon'])
    piece(f'chaussure_{cote}', f'jambe_{cote}', (x - 0.085, -0.16, 0.0), (x + 0.085, 0.1, 0.1), M['chaussures'])
# Bassin, torse (t-shirt), sac à dos
piece('bassin', 'bassin', (-0.19, -0.11, 0.86), (0.19, 0.11, 1.02), M['pantalon'])
piece('torse', 'torse', (-0.2, -0.12, 1.0), (0.2, 0.12, 1.45), M['vetement'])
piece('sac', 'torse', (-0.15, 0.12, 1.05), (0.15, 0.24, 1.38), M['sac'])
# Bras : manche, avant-bras, main
for cote, x in (('g', 0.27), ('d', -0.27)):
    piece(f'manche_{cote}', f'bras_{cote}', (x - 0.065, -0.065, 1.18), (x + 0.065, 0.065, 1.44), M['vetement'])
    piece(f'avant_bras_{cote}', f'bras_{cote}', (x - 0.05, -0.05, 0.92), (x + 0.05, 0.05, 1.18), M['peau'])
    piece(f'main_{cote}', f'bras_{cote}', (x - 0.055, -0.055, 0.82), (x + 0.055, 0.055, 0.92), M['peau'])
# Tête, cheveux, yeux, nez (le visage est du côté -y de Blender, +z du jeu)
piece('cou', 'tete', (-0.05, -0.05, 1.44), (0.05, 0.05, 1.5), M['peau'])
piece('tete', 'tete', (-0.12, -0.13, 1.5), (0.12, 0.11, 1.76), M['peau'])
piece('cheveux', 'tete', (-0.13, -0.08, 1.7), (0.13, 0.13, 1.8), M['cheveux'])
piece('cheveux_nuque', 'tete', (-0.13, 0.06, 1.55), (0.13, 0.13, 1.72), M['cheveux'])
piece('oeil_g', 'tete', (0.035, -0.135, 1.63), (0.075, -0.125, 1.67), M['yeux'])
piece('oeil_d', 'tete', (-0.075, -0.135, 1.63), (-0.035, -0.125, 1.67), M['yeux'])
piece('nez', 'tete', (-0.02, -0.16, 1.58), (0.02, -0.13, 1.63), M['peau'])
# Accessoires de 1880 (#493) : chapeau de feutre (bord et calotte), casquette (calotte et visière), foulard noué sur
# les cheveux, tablier (bavette sur le torse, jupe attachée au bassin)
piece('chapeau_bord', 'tete', (-0.2, -0.2, 1.78), (0.2, 0.18, 1.8), M['chapeau'])
piece('chapeau_calotte', 'tete', (-0.13, -0.11, 1.8), (0.13, 0.12, 1.92), M['chapeau'])
piece('casquette', 'tete', (-0.14, -0.12, 1.76), (0.14, 0.14, 1.84), M['casquette'])
piece('casquette_visiere', 'tete', (-0.1, -0.21, 1.76), (0.1, -0.12, 1.78), M['casquette'])
piece('foulard', 'tete', (-0.14, -0.09, 1.69), (0.14, 0.14, 1.83), M['foulard'])
piece('foulard_noeud', 'tete', (-0.05, 0.13, 1.62), (0.05, 0.17, 1.72), M['foulard'])
piece('tablier_bavette', 'torse', (-0.15, -0.135, 1.08), (0.15, -0.12, 1.36), M['tablier'])
piece('tablier_jupe', 'bassin', (-0.21, -0.14, 0.42), (0.21, -0.11, 1.08), M['tablier'])
# Ombre peinte sous les pieds (disque plat, suit la racine)
bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.38, depth=0.01, location=(0, 0, 0.006))
ombre = bpy.context.active_object
ombre.name = 'ombre'
ombre.data.materials.append(M['ombre'])
ombre.vertex_groups.new(name='racine').add(range(len(ombre.data.vertices)), 1.0, 'REPLACE')

# Un seul maillage, déformé par le squelette
maillages = [o for o in bpy.context.scene.objects if o.type == 'MESH']
bpy.ops.object.select_all(action='DESELECT')
for o in maillages:
    o.select_set(True)
bpy.context.view_layer.objects.active = maillages[0]
bpy.ops.object.join()
corps = bpy.context.active_object
corps.name = 'corps'
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
corps.parent = armature
modif = corps.modifiers.new('squelette', 'ARMATURE')
modif.object = armature

# --- Animations --------------------------------------------------------------------------------------------------
pose = armature.pose.bones
for p in pose.values():
    p.rotation_mode = 'XYZ'


def sens_avant(nom):
    """Signe de la rotation autour de l'axe X local de l'os qui porte son extrémité vers l'avant (-y de Blender)."""
    p = pose[nom]
    p.rotation_euler = (0.5, 0, 0)
    bpy.context.view_layer.update()
    y = (armature.matrix_world @ p.tail).y
    p.rotation_euler = (0, 0, 0)
    bpy.context.view_layer.update()
    return 1 if y < 0 else -1



S = {nom: sens_avant(nom) for nom in OS}


def cle(action_frames, nom, image, angle_avant=0.0, z=None):
    """Pose l'os `nom` à l'image `image` : rotation vers l'avant (radians), et hauteur de la racine si `z`."""
    p = pose[nom]
    p.rotation_euler = (S[nom] * angle_avant, 0, 0)
    p.keyframe_insert('rotation_euler', frame=image)
    if z is not None:
        p.location = (0, z, 0)  # l'os racine est vertical : son axe y local est le z de Blender
        p.keyframe_insert('location', frame=image)


def nouvelle_action(nom):
    armature.animation_data_create()
    action = bpy.data.actions.new(nom)
    action.use_fake_user = True
    armature.animation_data.action = action
    for p in pose.values():
        p.rotation_euler = (0, 0, 0)
        p.location = (0, 0, 0)
    return action


def cycle(nom, duree, jambes, bras, penche, rebond):
    """Cycle de marche ou de course : jambes et bras opposés, buste penché, petit rebond deux fois par cycle."""
    nouvelle_action(nom)
    for k, t in enumerate((0, 0.25, 0.5, 0.75, 1)):
        image = 1 + round(t * duree)
        phase = math.sin(t * 2 * math.pi)
        cle(None, 'jambe_g', image, jambes * phase)
        cle(None, 'jambe_d', image, -jambes * phase)
        cle(None, 'bras_g', image, -bras * phase)
        cle(None, 'bras_d', image, bras * phase)
        cle(None, 'torse', image, penche)
        cle(None, 'tete', image, -penche * 0.5)
        cle(None, 'racine', image, 0, z=rebond * abs(math.cos(t * 2 * math.pi)) - rebond)


# Repos : respiration, bras le long du corps
nouvelle_action('repos')
for image, v in ((1, 0), (25, 1), (49, 0)):
    cle(None, 'torse', image, -0.03 * v)
    cle(None, 'tete', image, 0.04 * v)
    cle(None, 'bras_g', image, 0.04 * v)
    cle(None, 'bras_d', image, 0.04 * v)
    cle(None, 'racine', image, 0, z=-0.01 * v)

cycle('marche', 24, jambes=0.5, bras=0.4, penche=0.05, rebond=0.03)
cycle('course', 16, jambes=0.85, bras=0.75, penche=0.22, rebond=0.06)

# Interaction : main droite tendue vers l'avant (examiner, saluer), petit signe de tête
nouvelle_action('interaction')
for image, bras, tete in ((1, 0, 0), (7, 1.3, 0.15), (17, 1.3, 0.15), (25, 0, 0)):
    cle(None, 'bras_d', image, bras)
    cle(None, 'tete', image, tete)

armature.animation_data.action = None
for p in pose.values():
    p.rotation_euler = (0, 0, 0)
    p.location = (0, 0, 0)

c.exporter('personnage.glb', animations=True)
