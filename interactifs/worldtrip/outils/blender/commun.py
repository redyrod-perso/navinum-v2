"""
Outils communs des modèles de WorldTrip (#373), pour Blender en ligne de commande (`blender -b -P …`).

- Coordonnées : celles du jeu (mètres, x vers l'est, y vers le haut, z vers le sud, mer au sud). `bl(x, y, z)` les
  convertit en coordonnées Blender (z vers le haut) ; l'export glTF (+Y en haut) les rend telles quelles au jeu, qui
  travaille en repère droit (`scene.useRightHandedSystem`).
- Style low poly coloré : volumes simples à facettes, une petite palette de matières unies (aucune texture), aucune
  ombre calculée : les ombres sont peintes (dalles plus sombres posées sur le sol).
- Export `.glb` sans compression (ni Draco, ni meshopt, ni KTX2 : la CSP des interactifs interdit leurs décodeurs).
"""
import math
import os

import bpy

DOSSIER_JEU = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


def bl(x, y, z):
    """Coordonnées du jeu → coordonnées Blender."""
    return (x, -z, y)


def vider_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def srgb(hexa):
    """Couleur « #rrggbb » (sRGB) → couleur linéaire RGBA de Blender."""
    hexa = hexa.lstrip('#')
    canaux = [int(hexa[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    lineaire = [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in canaux]
    return (*lineaire, 1.0)


_materiaux = {}


def materiau(nom, couleur, rugosite=0.9):
    """Matière unie, mate, non métallique (une par couleur de la palette)."""
    if nom in _materiaux:
        return _materiaux[nom]
    m = bpy.data.materials.new(nom)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = srgb(couleur)
    bsdf.inputs['Roughness'].default_value = rugosite
    bsdf.inputs['Metallic'].default_value = 0.0
    _materiaux[nom] = m
    return m


def _finir(obj, nom, mat):
    obj.name = nom
    if mat is not None:
        obj.data.materials.append(mat)
    return obj


def boite(nom, mini, maxi, mat):
    """Boîte alignée sur les axes, de `mini` à `maxi` (coordonnées du jeu)."""
    centre = [(a + b) / 2 for a, b in zip(mini, maxi)]
    taille = [abs(b - a) for a, b in zip(mini, maxi)]
    bpy.ops.mesh.primitive_cube_add(size=1, location=bl(*centre))
    obj = bpy.context.active_object
    obj.scale = (taille[0], taille[2], taille[1])
    return _finir(obj, nom, mat)


def cylindre(nom, x, z, y0, y1, rayon, mat, cotes=8, rayon_haut=None):
    """Cylindre (ou cône tronqué si `rayon_haut`) vertical, base à y0, sommet à y1."""
    hauteur = y1 - y0
    if rayon_haut is None:
        bpy.ops.mesh.primitive_cylinder_add(vertices=cotes, radius=rayon, depth=hauteur,
                                            location=bl(x, y0 + hauteur / 2, z))
    else:
        bpy.ops.mesh.primitive_cone_add(vertices=cotes, radius1=rayon, radius2=rayon_haut, depth=hauteur,
                                        location=bl(x, y0 + hauteur / 2, z))
    return _finir(bpy.context.active_object, nom, mat)


def boule(nom, x, y, z, rayon, mat, echelle=(1, 1, 1), subdivisions=1):
    """Petite sphère à facettes (icosphère), éventuellement aplatie ou allongée (`echelle` en x, y, z du jeu)."""
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=subdivisions, radius=rayon, location=bl(x, y, z))
    obj = bpy.context.active_object
    obj.scale = (echelle[0], echelle[2], echelle[1])
    return _finir(obj, nom, mat)


def prisme(nom, mini, maxi, mat, axe='x'):
    """Toit à deux pentes : prisme triangulaire calé dans la boîte (mini, maxi), faîtage le long de `axe` (x ou z)."""
    centre = [(a + b) / 2 for a, b in zip(mini, maxi)]
    # Cylindre à 3 côtés (une arête du triangle vers +X de Blender), couché, arête tournée vers le haut
    bpy.ops.mesh.primitive_cylinder_add(vertices=3, radius=1, depth=1, location=bl(*centre))
    obj = bpy.context.active_object
    if axe == 'x':
        obj.rotation_euler = (0, -math.pi / 2, 0)
    else:
        obj.rotation_mode = 'ZXY'
        obj.rotation_euler = (math.pi / 2, 0, math.pi / 2)
    bpy.context.view_layer.update()
    _caler(obj, mini, maxi)
    return _finir(obj, nom, mat)


def _caler(obj, mini, maxi):
    """Applique la transformation puis recale exactement l'objet dans la boîte (mini, maxi) du jeu."""
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    obj.select_set(False)
    xs = [v.co.x for v in obj.data.vertices]
    ys = [v.co.y for v in obj.data.vertices]
    zs = [v.co.z for v in obj.data.vertices]
    cible = (bl(*mini), bl(*maxi))
    cmin = [min(cible[0][i], cible[1][i]) for i in range(3)]
    cmax = [max(cible[0][i], cible[1][i]) for i in range(3)]
    for v in obj.data.vertices:
        co = [v.co.x, v.co.y, v.co.z]
        bornes = [(min(xs), max(xs)), (min(ys), max(ys)), (min(zs), max(zs))]
        for i in range(3):
            a, b = bornes[i]
            t = 0.5 if b - a < 1e-9 else (co[i] - a) / (b - a)
            co[i] = cmin[i] + t * (cmax[i] - cmin[i]) - obj.location[i]
        v.co = co


def dalle(nom, x0, z0, x1, z1, mat, y=0.0):
    """Surface horizontale (sol, ombre peinte), de (x0, z0) à (x1, z1), à la hauteur y."""
    return boite(nom, (x0, y - 0.02, z0), (x1, y, z1), mat)


def disque(nom, x, z, rayon, mat, y=0.0, cotes=16):
    return cylindre(nom, x, z, y - 0.02, y, rayon, mat, cotes=cotes)


def rayures(obj, mat_a, mat_b):
    """Faces latérales d'un cône ou d'un cylindre, une sur deux de chaque matière (toile de parasol)."""
    obj.data.materials.clear()
    obj.data.materials.append(mat_a)
    obj.data.materials.append(mat_b)
    for i, poly in enumerate(obj.data.polygons):
        poly.material_index = i % 2


def tout_joindre(nom):
    """Joint tous les maillages en un seul objet (un appel de dessin par matière dans le jeu)."""
    objets = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    bpy.ops.object.select_all(action='DESELECT')
    for o in objets:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objets[0]
    bpy.ops.object.join()
    obj = bpy.context.active_object
    obj.name = nom
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return obj


def joindre(nom, objets):
    """Joint les maillages `objets` en un seul objet nommé `nom` (un nœud du .glb, que le jeu peut cacher)."""
    bpy.ops.object.select_all(action='DESELECT')
    for o in objets:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objets[0]
    bpy.ops.object.join()
    obj = bpy.context.active_object
    obj.name = nom
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return obj


def redresser(obj, degres, pivot, pied):
    """Tourne l'objet de `degres` autour de l'axe x du jeu (son bord avant, +z, descend) autour de `pivot`, puis amène
    ce point en `pied` (coordonnées du jeu)."""
    from mathutils import Matrix, Vector
    p, q = Vector(bl(*pivot)), Vector(bl(*pied))
    obj.data.transform(Matrix.Translation(q) @ Matrix.Rotation(math.radians(degres), 4, 'X') @ Matrix.Translation(-p))
    return obj


def exporter(fichier, animations=False):
    """Exporte la scène en .glb, sans compression, dans public/modeles/ du jeu ; rend son poids en octets."""
    chemin = os.path.join(DOSSIER_JEU, 'public', 'modeles', fichier)
    os.makedirs(os.path.dirname(chemin), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=chemin,
        export_format='GLB',
        export_yup=True,
        export_apply=not animations,
        export_animations=animations,
        export_draco_mesh_compression_enable=False,
        export_texcoords=False,
        export_cameras=False,
        export_lights=False,
    )
    poids = os.path.getsize(chemin)
    print(f'{fichier} : {poids} octets')
    return poids
