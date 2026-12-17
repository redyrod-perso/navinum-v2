"""
Compagnon de voyage (#484) : petit voyageur low poly d'environ 1,2 m (plus petit que le joueur), chapeau de voyage
et sac à dos, tourné vers +z du jeu, avec ses animations glTF.

    blender -b -P outils/blender/compagnon.py       # depuis interactifs/worldtrip → public/modeles/compagnon.glb

- Même principe que le personnage (outils/blender/personnage.py) : volumes simples joints en un seul maillage, chaque
  volume attaché à un os (squelette rigide), aucune texture.
- Matière « vetement » (veste et bord du chapeau) : le jeu la teinte à la couleur du thème (`--nv-turquoise`, README :
  « Couleurs de la scène »).
- Animations (une action chacune) : `repos` (2 s, boucle), `marche` (0,8 s), `course` (0,5 s), `saut` (0,8 s),
  `non` (hochement de tête, 1 s), `oui` (signe de tête, 0,7 s : remplace saut et danse quand les mouvements sont
  réduits), `signe` (bras levé, 1,2 s), `danse` (2 s). Le jeu les choisit (src/logique/compagnon.js).
- Ombre peinte : disque sombre sous les pieds, attaché à la racine.
Tout est dessiné ici, sans modèle ni texture tiers.
"""
import math
import os
import sys

import bpy

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import commun as c  # noqa: E402

c.vider_scene()
bpy.context.scene.render.fps = 24

M = {
    'peau': c.materiau('peau', '#e0ac85'),
    'cheveux': c.materiau('cheveux', '#6b4226'),
    'vetement': c.materiau('vetement', '#ffffff'),
    'pantalon': c.materiau('pantalon', '#4a5568'),
    'chaussures': c.materiau('chaussures', '#3e2a1c'),
    'yeux': c.materiau('yeux', '#1d1d1d'),
    'sac': c.materiau('sac', '#c0843d'),
    'chapeau': c.materiau('chapeau', '#d8c39a'),
    'ombre': c.materiau('ombre-compagnon', '#b49d78'),
}

# --- Squelette (coordonnées Blender : z en haut, le compagnon regarde vers -y, c'est-à-dire +z du jeu) -------------
# Proportions d'un petit personnage : grosse tête, jambes courtes.
OS = {
    'racine': ((0, 0, 0.0), (0, 0, 0.5), None),
    'bassin': ((0, 0, 0.5), (0, 0, 0.6), 'racine'),
    'torse': ((0, 0, 0.6), (0, 0, 0.88), 'bassin'),
    'tete': ((0, 0, 0.88), (0, 0, 1.2), 'torse'),
    'bras_g': ((0.17, 0, 0.86), (0.17, 0, 0.5), 'torse'),
    'bras_d': ((-0.17, 0, 0.86), (-0.17, 0, 0.5), 'torse'),
    'jambe_g': ((0.07, 0, 0.52), (0.07, 0, 0.06), 'bassin'),
    'jambe_d': ((-0.07, 0, 0.52), (-0.07, 0, 0.06), 'bassin'),
}
donnees = bpy.data.armatures.new('squelette-compagnon')
armature = bpy.data.objects.new('compagnon', donnees)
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


def attacher(obj, os_):
    obj.vertex_groups.new(name=os_).add(range(len(obj.data.vertices)), 1.0, 'REPLACE')
    return obj


def piece(nom, os_, mini, maxi, mat):
    """Boîte en coordonnées Blender (mini, maxi), attachée à l'os `os_`."""
    centre = [(a + b) / 2 for a, b in zip(mini, maxi)]
    bpy.ops.mesh.primitive_cube_add(size=1, location=centre)
    obj = bpy.context.active_object
    obj.scale = [abs(b - a) for a, b in zip(mini, maxi)]
    obj.name = nom
    obj.data.materials.append(mat)
    return attacher(obj, os_)


def disque(nom, os_, z, rayon, epaisseur, mat, cotes=10):
    bpy.ops.mesh.primitive_cylinder_add(vertices=cotes, radius=rayon, depth=epaisseur, location=(0, 0.005, z))
    obj = bpy.context.active_object
    obj.name = nom
    obj.data.materials.append(mat)
    return attacher(obj, os_)


# Jambes, chaussures
for cote, x in (('g', 0.07), ('d', -0.07)):
    piece(f'jambe_{cote}', f'jambe_{cote}', (x - 0.055, -0.055, 0.07), (x + 0.055, 0.055, 0.54), M['pantalon'])
    piece(f'chaussure_{cote}', f'jambe_{cote}', (x - 0.065, -0.13, 0.0), (x + 0.065, 0.07, 0.08), M['chaussures'])
# Bassin, veste (teintée), sac à dos
piece('bassin', 'bassin', (-0.14, -0.09, 0.5), (0.14, 0.09, 0.62), M['pantalon'])
piece('veste', 'torse', (-0.15, -0.1, 0.6), (0.15, 0.1, 0.88), M['vetement'])
piece('sac', 'torse', (-0.12, 0.1, 0.6), (0.12, 0.22, 0.86), M['sac'])
piece('sac_rabat', 'torse', (-0.125, 0.09, 0.8), (0.125, 0.225, 0.88), M['chapeau'])
# Bras : manche, main
for cote, x in (('g', 0.19), ('d', -0.19)):
    piece(f'manche_{cote}', f'bras_{cote}', (x - 0.045, -0.045, 0.62), (x + 0.045, 0.045, 0.87), M['vetement'])
    piece(f'main_{cote}', f'bras_{cote}', (x - 0.04, -0.04, 0.53), (x + 0.04, 0.04, 0.62), M['peau'])
# Tête (grosse), cheveux, yeux, nez ; chapeau de voyage à large bord
piece('cou', 'tete', (-0.04, -0.04, 0.86), (0.04, 0.04, 0.9), M['peau'])
piece('tete', 'tete', (-0.13, -0.13, 0.9), (0.13, 0.12, 1.14), M['peau'])
piece('cheveux_nuque', 'tete', (-0.135, 0.05, 0.94), (0.135, 0.13, 1.12), M['cheveux'])
piece('oeil_g', 'tete', (0.035, -0.135, 1.02), (0.075, -0.125, 1.07), M['yeux'])
piece('oeil_d', 'tete', (-0.075, -0.135, 1.02), (-0.035, -0.125, 1.07), M['yeux'])
piece('nez', 'tete', (-0.02, -0.155, 0.99), (0.02, -0.13, 1.03), M['peau'])
disque('chapeau_bord', 'tete', 1.13, 0.22, 0.025, M['vetement'], cotes=12)
disque('chapeau_calotte', 'tete', 1.19, 0.13, 0.12, M['chapeau'], cotes=10)
# Ombre peinte sous les pieds (disque plat, suit la racine)
bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.28, depth=0.01, location=(0, 0, 0.006))
ombre = bpy.context.active_object
ombre.name = 'ombre'
ombre.data.materials.append(M['ombre'])
attacher(ombre, 'racine')

# Un seul maillage, déformé par le squelette
maillages = [o for o in bpy.context.scene.objects if o.type == 'MESH']
bpy.ops.object.select_all(action='DESELECT')
for o in maillages:
    o.select_set(True)
bpy.context.view_layer.objects.active = maillages[0]
bpy.ops.object.join()
corps = bpy.context.active_object
corps.name = 'corps-compagnon'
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


def cle(nom, image, avant=0.0, cote=0.0, tour=0.0, z=None):
    """Pose l'os `nom` à l'image `image` : rotation vers l'avant, sur le côté et autour de l'axe de l'os (radians),
    et hauteur de la racine si `z`."""
    p = pose[nom]
    p.rotation_euler = (S[nom] * avant, tour, cote)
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
    for t in (0, 0.25, 0.5, 0.75, 1):
        image = 1 + round(t * duree)
        phase = math.sin(t * 2 * math.pi)
        cle('jambe_g', image, jambes * phase)
        cle('jambe_d', image, -jambes * phase)
        cle('bras_g', image, -bras * phase)
        cle('bras_d', image, bras * phase)
        cle('torse', image, penche)
        cle('tete', image, -penche * 0.5)
        cle('racine', image, 0, z=rebond * abs(math.cos(t * 2 * math.pi)) - rebond)


# Repos : respiration, petit balancement de la tête
nouvelle_action('repos')
for image, v in ((1, 0), (25, 1), (49, 0)):
    cle('torse', image, -0.03 * v)
    cle('tete', image, 0.05 * v, cote=0.04 * v)
    cle('bras_g', image, 0.05 * v)
    cle('bras_d', image, 0.05 * v)
    cle('racine', image, 0, z=-0.008 * v)

cycle('marche', 19, jambes=0.55, bras=0.45, penche=0.06, rebond=0.025)
cycle('course', 12, jambes=0.9, bras=0.8, penche=0.25, rebond=0.05)

# Saut de joie : accroupi, en l'air bras levés, réception
nouvelle_action('saut')
for image, z, bras, jambes in ((1, 0, 0, 0), (5, -0.06, -0.3, 0.3), (11, 0.3, 2.6, -0.1), (16, 0.05, 1.5, 0.2), (20, 0, 0, 0)):
    cle('racine', image, 0, z=z)
    cle('bras_g', image, bras)
    cle('bras_d', image, bras)
    cle('jambe_g', image, jambes)
    cle('jambe_d', image, jambes)

# Non : la tête fait non (erreur), les épaules un peu basses
nouvelle_action('non')
for image, tour in ((1, 0), (6, 0.35), (12, -0.35), (18, 0.3), (24, 0)):
    cle('tete', image, 0.08 if 1 < image < 24 else 0, tour=tour)
    cle('torse', image, 0.05 if 1 < image < 24 else 0)

# Oui : signe de tête, sans quitter le sol (mouvements réduits)
nouvelle_action('oui')
for image, avant in ((1, 0), (6, 0.3), (11, 0), (16, 0.3), (17, 0.3)):
    cle('tete', image, avant)

# Signe : bras droit levé qui fait coucou (« par ici »)
nouvelle_action('signe')
for image, cote in ((1, 0), (6, 2.6), (11, 2.2), (16, 2.6), (21, 2.2), (29, 0)):
    # Le bras s'écarte du corps (rotation autour de l'axe avant de Blender, côté droit = -x)
    cle('bras_d', image, 0.3 if 1 < image < 29 else 0, cote=-cote * S['bras_d'])
    cle('tete', image, -0.1 if 1 < image < 29 else 0)

# Danse : balancement des hanches, bras en l'air en alternance (mission réussie)
nouvelle_action('danse')
for k in range(9):
    image = 1 + k * 6
    s = 1 if k % 2 else -1
    fin = k in (0, 8)
    cle('racine', image, 0, z=0 if fin else 0.04 * (k % 2))
    cle('torse', image, 0, cote=0 if fin else 0.18 * s)
    cle('tete', image, 0, cote=0 if fin else -0.15 * s)
    cle('bras_g', image, 0 if fin else (2.6 if s > 0 else 0.6))
    cle('bras_d', image, 0 if fin else (0.6 if s > 0 else 2.6))
    cle('jambe_g', image, 0 if fin else 0.25 * s)
    cle('jambe_d', image, 0 if fin else -0.25 * s)

armature.animation_data.action = None
for p in pose.values():
    p.rotation_euler = (0, 0, 0)
    p.location = (0, 0, 0)

poids = c.exporter('compagnon.glb', animations=True)
assert poids <= 150 * 1024, f'compagnon.glb trop lourd : {poids} octets (150 Ko au plus)'
