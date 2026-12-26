"""
Costumes de 1880 de la photo souvenir (#653) : costume et canotier, jupe longue et canotier, casquette et gilet (Lou).

    blender -b -P outils/blender/costumes1880.py            # depuis interactifs/worldtrip : les trois costumes
    blender -b -P outils/blender/costumes1880.py -- jupe    # un seul (clé de outils/blender/costumes1880.json)
    for c in costume jupe casquette; do blender -b -P outils/blender/costumes1880.py -- $c & done; wait   # 10 s

→ ressources/modeles/costume1880-<costume>.glb (hors Git) et src/costumes1880.json (versionné : matières, triangles,
formes et poids, lus par les tests).

Mêmes prérequis et même chaîne que humains.py, dont il reprend le générateur (corps, vêtements, coupes de l'avatar,
lunettes, matières neutres aux mêmes noms). Il y ajoute :

- la **tête de l'avatar** : une forme glTF (`morph target`) par visage, yeux et bouche du catalogue de l'avatar, faite
  des cibles de MakeHuman (`formes` des réglages) ; la forme absente du modèle (visage ovale) est celle
  du corps de base. Dents visibles bouche ouverte ;
- ce que MakeHuman n'a pas : canotier, casquette, jupe à tournure, chemisette à col montant, gilet ;
- une **seule animation**, `pose` : debout, bras ballants ou mains croisées. Une photo ne bouge pas.

Sous la coiffe, tout ce qui dépasse du bord (cheveux de n'importe quelle coupe, crâne) est coupé et une doublure ferme
le dessous : aucune coupe ni aucune forme de visage ne traverse le chapeau.
"""
import copy
import fcntl
import json
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector
from mathutils.bvhtree import BVHTree

ICI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, ICI)
import humains  # noqa: E402
import mocap  # noqa: E402

METADONNEES = os.path.join(humains.JEU, 'src', 'costumes1880.json')
REGLAGES = json.load(open(os.path.join(ICI, 'costumes1880.json'), encoding='utf-8'))
TOUR = 64  # segments d'un tour complet (coiffes)


# --- Mesures et découpes sur le maillage assemblé ---------------------------------------------------------------------

def sommets(corps, matiere):
    """Positions des sommets de la matière `matiere`."""
    rangs = {i for i, m in enumerate(corps.data.materials) if m.name == matiere}
    ids = {v for p in corps.data.polygons if p.material_index in rangs for v in p.vertices}
    return [corps.data.vertices[v].co.copy() for v in ids]


def est_cheveux(nom):
    return nom == 'cheveux' or nom.startswith('cheveux_')


def retirer(corps, garder_face):
    """Supprime du maillage les faces pour lesquelles `garder_face(nom de matière, centre)` est faux."""
    noms = [m.name for m in corps.data.materials]
    bm = bmesh.new()
    bm.from_mesh(corps.data)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if not garder_face(noms[f.material_index], f.calc_center_median())],
                     context='FACES')
    bm.to_mesh(corps.data)
    bm.free()


def tailler(corps, noms, plans, garder, epaisseur, nom, mat):
    """
    Pièce taillée dans les matières `noms` : copie de leurs faces, découpée net le long des `plans` (point, normale),
    réduite aux faces dont `garder(centre, normale)` est vrai, puis gonflée de `epaisseur` m. Poids des os copiés.
    """
    copie = corps.copy()
    copie.data = corps.data.copy()
    bpy.context.scene.collection.objects.link(copie)
    copie.name = nom
    rangs = {i for i, m in enumerate(copie.data.materials) if m.name in noms}
    bm = bmesh.new()
    bm.from_mesh(copie.data)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index not in rangs], context='FACES')
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    for point, normale in plans:
        bmesh.ops.bisect_plane(bm, geom=[*bm.verts, *bm.edges, *bm.faces], dist=1e-5, plane_co=point, plane_no=normale)
    bm.normal_update()
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if not garder(f.calc_center_median(), f.normal)], context='FACES')
    bm.normal_update()
    for v in bm.verts:
        v.co += v.normal * epaisseur
    for f in bm.faces:
        f.material_index = 0
        f.smooth = True
    bm.to_mesh(copie.data)
    bm.free()
    humains.mettre(copie, mat)
    return copie


def nappe(anneaux):
    """Maillage tendu entre des anneaux de points de même longueur (le dernier point rejoint le premier)."""
    bm = bmesh.new()
    grille = [[bm.verts.new(p) for p in a] for a in anneaux]
    for a, b in zip(grille, grille[1:]):
        for i in range(len(a)):
            j = (i + 1) % len(a)
            bm.faces.new((a[i], a[j], b[j], b[i]))
    return bm


def rigide(nom, bm, os_, armature, mat, angle=0.6):
    """Pièce attachée à un seul os, lissée sauf aux arêtes plus vives que `angle` (rad)."""
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    o = humains.objet_rigide(nom, bm, os_, armature)
    for p in o.data.polygons:
        p.use_smooth = True
    o.data.set_sharp_from_angle(angle=angle)
    o.data.materials.append(mat)
    return o


# --- Vêtements --------------------------------------------------------------------------------------------------------

def drap(corps, r):
    """Costume d'homme : la texture MakeHuman (veste, chemise, cravate) éclaircie de `gain`, au lieu d'une couleur unie."""
    source = humains.chemin('clothes/male_elegantsuit01/male_elegantsuit01_diffuse.png')
    img = bpy.data.images.load(source)
    img.scale(1024, 1024)
    px = np.array(img.pixels[:], dtype=np.float32).reshape(-1, 4)
    px[:, :3] = np.clip(px[:, :3] * np.array(r['gain'], dtype=np.float32), 0, 0.9)
    sortie = bpy.data.images.new('drap', 1024, 1024, alpha=False)
    sortie.pixels[:] = px.ravel()
    sortie.file_format = 'JPEG'
    sortie.pack()
    bpy.data.images.remove(img)
    neuve = humains.matiere('drap', [255, 255, 255], detail=sortie, rugosite=0.85)
    for i, m in enumerate(corps.data.materials):
        if m.name == 'vetement':
            corps.data.materials[i] = neuve
            bpy.data.materials.remove(m)
            break
    neuve.name = 'vetement'


def jupe(corps, armature, h, couleur):
    """Jupe longue à plis avec tournure (volume derrière la taille), à la place du bas de la tenue, et sa ceinture."""
    taille = [v for v in sommets(corps, 'vetement') + sommets(corps, 'pantalon') if abs(v.z - 0.6 * h) < 0.03 and abs(v.x) < 0.24]
    x = max(abs(v.x) for v in taille) + 0.008
    avant, arriere = min(v.y for v in taille), max(v.y for v in taille)
    cy, y = (avant + arriere) / 2, (arriere - avant) / 2 + 0.008
    haut, n = 0.625 * h, 144

    def bord(u):
        z = haut * (1 - u) + 0.02 * u
        evase = 0.17 * u ** 0.8
        points = []
        for i in range(n):
            a = 2 * math.pi * i / n
            derriere = max(0.0, -math.cos(a))
            pli = 0.012 * min(1, u * 3) * math.sin(22 * a)
            tournure = 0.12 * derriere ** 2 * math.sin(math.pi / 2 * min(1, u / 0.3))
            points.append(Vector(((x + evase + pli) * math.sin(a), cy - (y + 0.9 * evase + pli + tournure) * math.cos(a), z)))
        return points

    retirer(corps, lambda nom, c: nom != 'pantalon')
    mat = humains.matiere('jupe', couleur, rugosite=0.9)
    rigide('jupe', nappe([bord(k / 24) for k in range(25)]), 'pelvis', armature, mat, angle=1.5)
    tour = lambda e, z: [Vector(((x + e) * math.sin(a), cy - (y + e) * math.cos(a), z))  # noqa: E731
                         for a in (2 * math.pi * i / TOUR for i in range(TOUR))]
    rigide('ceinture', nappe([tour(0, haut - 0.02), tour(0.008, haut - 0.018), tour(0.008, haut + 0.02), tour(-0.004, haut + 0.022)]),
           'pelvis', armature, humains.matiere('ceinture', [40, 28, 34], rugosite=0.5))


def chemisette(corps, armature, couleur):
    """Col montant et devant clair : ferme l'encolure, comme une tenue de jour de 1880."""
    os_ = armature.data.bones
    haut = os_['neck_01'].head_local.lerp(os_['head'].head_local, 0.45).z
    bas = os_['neck_01'].head_local.z - 0.17
    mat = humains.matiere('chemisette', couleur, rugosite=0.85)
    tailler(corps, {'peau'}, [(Vector((0, 0, haut)), Vector((0, -0.25, 1)))],
            lambda c, n: bas < c.z and (c.z - haut) - 0.25 * c.y < 0 and abs(c.x) < 0.11, 0.003, 'chemisette', mat)
    # Broche au bas du col
    col = [v for v in sommets_objets('chemisette') if abs(v.x) < 0.02 and abs(v.z - os_['neck_01'].head_local.z - 0.005) < 0.02]
    devant = min(col, key=lambda v: v.y)
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=20, v_segments=10, radius=1)
    for v in bm.verts:
        v.co = Vector((0.011 * v.co.x, devant.y - 0.004 + 0.005 * v.co.y, devant.z + 0.014 * v.co.z))
    rigide('broche', bm, 'neck_01', armature, humains.matiere('broche', [150, 112, 58], rugosite=0.35))


def gilet(corps, h, couleur):
    """Gilet sans manches sur la chemise : encolure en V et emmanchures coupées net."""
    bas, pointe, haut, demi = 0.5 * h, 0.68 * h, 0.83 * h, 0.1 * h
    pente = 0.055 * h / (haut - pointe)
    cotes = [Vector((s, 0, -pente)) for s in (-1, 1)]
    v = Vector((0, 0, pointe))
    plans = [(v, n) for n in cotes] + [(Vector((s * demi, 0, 0)), Vector((1, 0, 0))) for s in (-1, 1)]
    dans_v = lambda c, n: c.y < 0.02 and abs(c.x) < pente * (c.z - pointe)  # noqa: E731
    tailler(corps, {'vetement'}, plans, lambda c, n: abs(c.x) < demi and c.z > bas and not dans_v(c, n), 0.01, 'gilet',
            humains.matiere('gilet', couleur, rugosite=0.9))


# --- Coiffes ----------------------------------------------------------------------------------------------------------

def couper(bm, rang, plans, dehors):
    """Coupe net les faces de la matière `rang` le long des `plans` (point, normale) et ôte celles où `dehors(centre)`."""
    for point, normale in plans:
        faces = [f for f in bm.faces if f.material_index == rang]
        bmesh.ops.bisect_plane(bm, geom=[*{v for f in faces for v in f.verts}, *{e for f in faces for e in f.edges}, *faces],
                               dist=1e-5, plane_co=point, plane_no=normale)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index == rang and dehors(f.calc_center_median())], context='FACES')


def degager_visage(corps):
    """
    Dégage les yeux : les deux carrés de MakeHuman ont une mèche qui cache un œil. `cheveux_frange` garde une frange droite
    au-dessus des sourcils ; `cheveux_milongs` s'ouvre en rideau depuis une raie au milieu.
    """
    yeux = sommets(corps, 'yeux')
    zy, devant, demi = sum(v.z for v in yeux) / len(yeux), min(v.y for v in yeux) + 0.045, max(abs(v.x) for v in yeux) + 0.012
    noms = [m.name for m in corps.data.materials]
    bm = bmesh.new()
    bm.from_mesh(corps.data)
    if 'cheveux_frange' in noms:
        bas = zy + 0.036
        couper(bm, noms.index('cheveux_frange'),
               [(Vector((demi, 0, 0)), Vector((1, 0, 0))), (Vector((-demi, 0, 0)), Vector((1, 0, 0))), (Vector((0, 0, bas)), Vector((0, 0, 1)))],
               lambda c: c.y < devant and abs(c.x) < demi and c.z < bas)
    if 'cheveux_milongs' in noms:
        raie, pente = zy + 0.085, demi / 0.085  # le rideau s'ouvre de la raie jusqu'au bord du visage, à hauteur des yeux
        couper(bm, noms.index('cheveux_milongs'),
               [(Vector((0, 0, raie)), Vector((s, 0, pente))) for s in (-1, 1)]
               + [(Vector((s * demi, 0, 0)), Vector((1, 0, 0))) for s in (-1, 1)],
               lambda c: c.y < devant and abs(c.x) < min(demi, pente * (raie - c.z)))
    bm.to_mesh(corps.data)
    bm.free()


def chignon(corps, armature):
    """Coupe « chignon » : la queue de cheval de MakeHuman devient un chignon torsadé, bas sur la nuque."""
    noms = [m.name for m in corps.data.materials]
    if 'cheveux_chignon' not in noms:
        return
    zy = sum(v.z for v in sommets(corps, 'yeux')) / len(sommets(corps, 'yeux'))
    arriere = max(v.y for v in sommets(corps, 'peau') if v.z > zy)
    bm = bmesh.new()
    bm.from_mesh(corps.data)
    bord, bas = Vector((0, arriere + 0.012, 0)), Vector((0, 0, zy - 0.075))
    couper(bm, noms.index('cheveux_chignon'), [(bord, Vector((0, 1, 0))), (bas, Vector((0, 0, 1)))], lambda c: c.y > bord.y or c.z < bas.z)
    bm.to_mesh(corps.data)
    bm.free()
    centre = Vector((0, arriere + 0.004, zy - 0.012))
    anneaux = []
    for k in range(25):  # torsade : bourrelets en spirale autour de l'axe avant-arrière
        t = math.pi * (0.02 + 0.96 * k / 24)
        anneaux.append([centre + Vector((0.046 * q * math.sin(t) * math.cos(a), -0.034 * q * math.cos(t), 0.042 * q * math.sin(t) * math.sin(a)))
                        for a in (2 * math.pi * i / 48 for i in range(48)) for q in [1 + 0.07 * math.sin(3 * a + 7 * t)]])
    rigide('chignon', nappe(anneaux), 'head', armature, humains.matiere('chignon', [59, 42, 32], rugosite=0.55), angle=1.5)


def descendre_dents(corps, reglages):
    """
    Dents un peu reculées (aucun filet blanc entre les lèvres fermées) ; `reglages` { forme: m } : l'arcade du haut descend
    sous la lèvre, qui cacherait sinon toutes les dents du haut d'un rire.
    """
    rang = [m.name for m in corps.data.materials].index('dents')
    ids = {v for p in corps.data.polygons if p.material_index == rang for v in p.vertices}
    for v in ids:
        corps.data.vertices[v].co.y += 0.004
    for forme, baisse in reglages.items():
        ecarts = corps.data.attributes[humains.PREFIXE_FORME + forme].data
        for v in ids:
            if ecarts[v].vector.z > -0.003:  # l'arcade du bas, elle, suit la mâchoire
                ecarts[v].vector.z -= baisse


def bouche(corps):
    """Intérieur de la bouche sombre (matière `bouche`) : les faces de la peau, autour des dents, que le visage
    cache vues de face et de dessous."""
    dents = sommets(corps, 'dents')
    x, y0, y1 = max(abs(v.x) for v in dents) + 0.006, min(v.y for v in dents), max(v.y for v in dents) + 0.03
    z0, z1 = min(v.z for v in dents) - 0.004, max(v.z for v in dents) + 0.003
    noms = [m.name for m in corps.data.materials]
    peau = noms.index('peau')
    arbre = BVHTree.FromPolygons([v.co for v in corps.data.vertices],
                                 [tuple(p.vertices) for p in corps.data.polygons if p.material_index == peau])
    corps.data.materials.append(humains.matiere('bouche', [66, 22, 22], rugosite=0.7))
    for p in corps.data.polygons:
        c = p.center
        if p.material_index == peau and abs(c.x) < x and y0 - 0.006 < c.y < y1 and z0 < c.z < z1 \
                and arbre.ray_cast(c + Vector((0, 0, -0.003)), Vector((0, 0, -1)), 0.08)[0] \
                and any(arbre.ray_cast(c + Vector((0, -0.003, dz)), Vector((0, -1, 0)), 0.08)[0] for dz in (0, 0.004, -0.004)):
            p.material_index = len(noms)


def coiffe(corps, armature, r):
    """Canotier ou casquette tournés d'après `profil`, posés au-dessus des sourcils ; coupe ce qui dépasse dessous.
    Rend le plan du bord (point, normale)."""
    yeux = sommets(corps, 'yeux')
    zy = sum(v.z for v in yeux) / len(yeux)
    crane = [v for v in sommets(corps, 'peau') if v.z > zy + 0.045]
    avant, arriere = min(v.y for v in crane), max(v.y for v in crane)
    rx, ry = max(abs(v.x) for v in crane) + 0.017, (arriere - avant) / 2 + 0.018
    centre = Vector((0, (avant + arriere) / 2 - r.get('avant', 0), zy + 0.06))
    haut = max(v.z for v in crane) - centre.z + 0.03
    # Bascule autour de l'axe des oreilles : le bord avant monte quand `penche` est positif
    tourne = Matrix.Rotation(-r.get('penche', 0), 3, 'X')
    place = lambda x, y, z: centre + tourne @ Vector((x, y, z))  # noqa: E731
    normale = tourne @ Vector((0, 0, 1))

    # Au-dessus du bord : ni crâne ni cheveux
    bord = centre + normale * 0.004
    bm = bmesh.new()
    bm.from_mesh(corps.data)
    for i, m in enumerate(corps.data.materials):
        if m.name == 'peau' or est_cheveux(m.name):
            couper(bm, i, [(bord, normale)], lambda c: (c - bord).dot(normale) > 0)
    bm.to_mesh(corps.data)
    bm.free()

    tour = lambda rayon, z: [place(rx * rayon * math.sin(a), -ry * rayon * math.cos(a), z * haut)  # noqa: E731
                             for a in (2 * math.pi * i / TOUR for i in range(TOUR))]
    mat = humains.matiere('coiffe', r['couleur'], rugosite=0.85)
    rigide('coiffe', nappe([tour(max(q, 0.001), z) for q, z in [[0.0, 0.05], [r['profil'][0][0], 0.0], *r['profil'][1:]]]),
           'head', armature, mat, angle=0.7)
    if r.get('ruban'):
        rigide('ruban', nappe([tour(q, z) for q, z in ((1.0, 0.06), (1.018, 0.07), (1.014, 0.36), (0.99, 0.37))]), 'head', armature,
               humains.matiere('ruban', r['ruban'], rugosite=0.5))
    if r.get('visiere'):
        arc = [math.radians(-68 + 136 * i / 24) for i in range(25)]
        bm = bmesh.new()
        rangs = []
        for e in (0.0, 0.004):  # dessous puis dessus
            for u in (0.0, 0.5, 1.0):
                rangs.append([bm.verts.new(place((rx * 0.98) * math.sin(a), -(ry * 0.98 + 0.062 * u * math.cos(a * 90 / 68) ** 0.6) * math.cos(a),
                                                 0.006 - 0.032 * u ** 1.5 + e)) for a in arc])
        for a, b in ((0, 1), (1, 2), (2, 5), (5, 4), (4, 3)):
            for i in range(24):
                bm.faces.new((rangs[a][i], rangs[a][i + 1], rangs[b][i + 1], rangs[b][i]))
        rigide('visiere', bm, 'head', armature, mat)
    return centre, normale


# --- Pose -------------------------------------------------------------------------------------------------------------

BALLANTS = {
    'upperarm_l': Vector((0.24, 0.03, -1)), 'lowerarm_l': Vector((0.05, -0.16, -1)),
    'upperarm_r': Vector((-0.24, 0.03, -1)), 'lowerarm_r': Vector((-0.05, -0.16, -1)),
}
JAMBES = {  # pieds sous les hanches, pointes un peu ouvertes
    'thigh_l': Vector((0.0, -0.02, -1)), 'calf_l': Vector((0.01, 0.05, -1)), 'foot_l': Vector((0.2, -1, -0.5)),
    'thigh_r': Vector((0.0, -0.02, -1)), 'calf_r': Vector((-0.01, 0.05, -1)), 'foot_r': Vector((-0.2, -1, -0.5)),
}
DOIGTS = ('index', 'middle', 'ring', 'pinky')


def calculer_pose(armature, mains=None, plier=0.3, tourner=None, jambes=None):
    """
    Rotations locales (quaternions, par os) d'une personne debout, dans le repère du personnage (devant : -Y ; sa gauche : +X).

    - `mains` { 'l' | 'r': (poignet, doigts, dos de la main, coude) } : le bras se plie vers `coude` ; une main absente garde
      le bras ballant ;
    - `plier` : rad par phalange, doigts joints ; ou { 'l' | 'r': { doigt: (a, b, c), 'pouce': (rabat, flexion) } } pour une main
      qui tient quelque chose (`rabat` : 0 écarté, 1 le long de la main) ;
    - `tourner` { os: [(axe, angle), …] } : dos penché, tête tournée ; les mains restent où elles sont demandées.
    """
    os_ = armature.data.bones
    B = {b.name: b.matrix_local.to_3x3() for b in os_}
    tete = lambda nom: os_[nom].head_local  # noqa: E731
    mains, tourner = mains or {}, tourner or {}
    vers = {os: d.normalized() for os, d in (jambes or JAMBES).items()}
    vers.update({os: d for os, d in BALLANTS.items() if os[-1] not in mains})
    monde, ou, locales = {}, {}, {}
    for b in os_:
        nom = b.name
        if b.parent is None:
            monde[nom], ou[nom], locales[nom] = B[nom], tete(nom).copy(), Quaternion()
            continue
        p = b.parent.name
        suit = monde[p] @ B[p].inverted()
        m = suit @ B[nom]
        ou[nom] = ou[p] + suit @ (tete(nom) - tete(p))
        c, base = nom[-1], nom[:-2]

        def viser(m, direction):
            return (m @ Vector((0, 1, 0))).rotation_difference(direction).to_matrix() @ m
        for axe, angle in tourner.get(nom, []):
            m = Matrix.Rotation(angle, 3, axe) @ m
        if base == 'upperarm' and c in mains:
            poignet, _, _, coude = mains[c]
            l1 = (tete(f'lowerarm_{c}') - tete(nom)).length
            l2 = (tete(f'hand_{c}') - tete(f'lowerarm_{c}')).length
            d = poignet - ou[nom]
            if d.length > l1 + l2:
                raise ValueError(f'main {c} hors de portée : {d.length:.3f} m pour {l1 + l2:.3f}')
            a = (l1 * l1 - l2 * l2 + d.length_squared) / (2 * d.length)
            axe = d.normalized()
            pli = ou[nom] + axe * a + (coude - axe * coude.dot(axe)).normalized() * math.sqrt(max(0, l1 * l1 - a * a))
            vers[nom], vers[f'lowerarm_{c}'] = pli - ou[nom], poignet - pli
        if nom in vers:
            m = viser(m, vers[nom])
        if c in 'lr':
            # Repère de la main au repos : doigts, dos (de l'index vers l'auriculaire, vu du dos)
            doigts = (tete(f'middle_02_{c}') - tete(f'hand_{c}')).normalized()
            largeur = tete(f'index_01_{c}') - tete(f'pinky_01_{c}')
            largeur = (largeur - doigts * largeur.dot(doigts)).normalized()
            dos = doigts.cross(largeur) if c == 'r' else largeur.cross(doigts)
            if base == 'hand' and c in mains:
                _, f, n, _ = mains[c]
                f = f.normalized()
                n = (n - f * n.dot(f)).normalized()
                repos = Matrix((doigts, dos, doigts.cross(dos))).transposed()
                m = Matrix((f, n, f.cross(n))).transposed() @ repos.transposed() @ B[nom]
            segment = base.split('_')
            tient = plier.get(c, {}) if isinstance(plier, dict) else None
            if segment[0] in DOIGTS:
                tourne_main = monde[f'hand_{c}'] @ B[f'hand_{c}'].inverted()
                if segment[1] == '01':  # doigts joints : presque parallèles, au lieu de l'éventail du repos
                    m = viser(m, (m @ Vector((0, 1, 0))).normalized().lerp(tourne_main @ doigts, 0.8))
                axe = tourne_main @ doigts.cross(-dos)
                angle = plier if tient is None else tient.get(segment[0], (0.3, 0.3, 0.3))[int(segment[1]) - 1]
                m = Matrix.Rotation(angle, 3, axe) @ m
            elif segment[0] == 'thumb':  # pouce rabattu le long de la main ; une prise le plie vers la paume
                tourne_main = monde[f'hand_{c}'] @ B[f'hand_{c}'].inverted()
                rabat, flexion = (0.45, 0) if tient is None else tient.get('pouce', (0.45, 0))
                if segment[1] == '01':
                    m = viser(m, (m @ Vector((0, 1, 0))).normalized().lerp(tourne_main @ (doigts - 0.9 * flexion * dos).normalized(), rabat))
                elif flexion:
                    m = Matrix.Rotation(0.5 * flexion, 3, tourne_main @ doigts.cross(-dos)) @ m
        monde[nom] = m
        locales[nom] = (B[nom].inverted() @ B[p] @ monde[p].inverted() @ m).to_quaternion()
    return locales


def poser_photo(armature, mains=None, plier=0.3):
    """Animation `pose` (immobile) : bras ballants, ou `mains` de calculer_pose()."""
    locales = calculer_pose(armature, mains, plier)
    for a in list(bpy.data.actions):
        bpy.data.actions.remove(a)
    humains.nouvelle_action(armature, 'pose')
    humains.cles(armature, 0, locales)
    humains.cles(armature, 1, locales)


def mains_croisees(armature):
    """Main droite posée sur la gauche, bas devant la taille ; coudes un peu écartés."""
    b = armature.data.bones
    z = b['pelvis'].head_local.z + 0.06
    devant = min(v.y for m in ('jupe', 'vetement', 'ceinture') for v in sommets_objets(m) if abs(v.z - z) < 0.05 and abs(v.x) < 0.1)
    vers_centre = lambda s, y, dz: Vector((s * 0.075, devant - y, z + dz))  # noqa: E731
    return {
        'l': (vers_centre(1, 0.035, 0.035), Vector((-1, -0.12, -0.42)), Vector((0, -1, 0.1)), Vector((0.8, 0.55, -0.6))),
        'r': (vers_centre(-1, 0.068, 0.03), Vector((1, 0.12, -0.42)), Vector((0, -1, 0.1)), Vector((-0.8, 0.55, -0.6))),
    }


def sommets_objets(matiere):
    return [v for o in bpy.data.objects if o.type == 'MESH' and any(m and m.name == matiere for m in o.data.materials)
            for v in sommets(o, matiere)]


# --- Assemblage -------------------------------------------------------------------------------------------------------

def assembler(corps, armature, bord):
    """
    Un seul maillage, et les déplacements notés par humains.noter_formes() transformés en formes glTF. Ils s'annulent en
    approchant du `bord` de la coiffe (point, normale) : un visage plus long ou plus rond ne la traverse pas.
    """
    bpy.ops.object.select_all(action='DESELECT')
    for o in bpy.data.objects:
        if o.type == 'MESH':
            o.select_set(True)
    bpy.context.view_layer.objects.active = corps
    bpy.ops.object.join()
    corps = bpy.context.active_object
    n = len(corps.data.vertices)
    neutre = np.empty(n * 3, dtype=np.float32)
    corps.data.vertices.foreach_get('co', neutre)
    noms = sorted(a.name for a in corps.data.attributes if a.name.startswith(humains.PREFIXE_FORME))
    distance = -(neutre.reshape(-1, 3) - np.array(bord[0])) @ np.array(bord[1])
    amorti = np.clip(distance / 0.05, 0, 1)[:, None]
    corps.shape_key_add(name='Basis', from_mix=False)
    for nom in noms:
        ecart = np.empty(n * 3, dtype=np.float32)
        corps.data.attributes[nom].data.foreach_get('vector', ecart)
        k = corps.shape_key_add(name=nom.removeprefix(humains.PREFIXE_FORME), from_mix=False)
        k.data.foreach_set('co', neutre + (ecart.reshape(-1, 3) * amorti).ravel().astype(np.float32))
        k.value = 0
    for nom in noms:
        corps.data.attributes.remove(corps.data.attributes[nom])
    for m in corps.modifiers:
        if m.type == 'ARMATURE':
            m.object = armature
    return corps


def generer(cle):
    c = REGLAGES['costumes'][cle]
    r = copy.deepcopy(humains.REGLAGES['personnages'][c['base']])
    for k in c['retirer']:
        r.pop(k, None)
    r.update(copy.deepcopy(c['reglages']))
    # Toutes les coupes de l'avatar (celles du modèle du joueur), sauf pour Lou, qui n'a que la sienne
    if c['base'] != 'compagnon':
        joueur = humains.REGLAGES['personnages']['personnage']
        r['cheveux'], r['coiffures'], r['lunettes'] = (copy.deepcopy(joueur[k]) for k in ('cheveux', 'coiffures', 'lunettes'))
    r['formes'], r['traits'], r['dents'] = REGLAGES['formes'], REGLAGES['traits'], REGLAGES['dents']
    r['yeux'].update(taille=512, texture=REGLAGES['yeux'])
    if 'triangles' in c:
        r['costume']['triangles'] = c['triangles']
    r['sourcils'] = REGLAGES['sourcils']
    armature, corps, *_ = humains.generer(cle, r)
    armature.name = 'personnage'
    retirer(corps, lambda nom, centre: not nom.startswith('ombre'))
    h = max(v.z for v in sommets(corps, 'peau'))
    if 'drap' in c:
        drap(corps, c['drap'])
    if 'corsage' in c:
        bpy.data.materials['vetement'].node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = humains.lineaire(c['corsage'])
    if 'chemisette' in c:
        chemisette(corps, armature, c['chemisette'])
    if 'jupe' in c:
        jupe(corps, armature, h, c['jupe'])
    if 'gilet' in c:
        gilet(corps, h, c['gilet'])
    degager_visage(corps)
    chignon(corps, armature)
    descendre_dents(corps, REGLAGES['dents']['descendre'])
    bouche(corps)
    bord = coiffe(corps, armature, c['coiffe'])
    poser_photo(armature, mains_croisees(armature) if c['bras'] == 'croises' else None)
    corps = assembler(corps, armature, bord)
    # Matières sans face (bas de la tenue remplacé, ombre) : retirées
    bpy.ops.object.material_slot_remove_unused()
    tri = {}
    for p in corps.data.polygons:
        nom = corps.data.materials[p.material_index].name
        tri[nom] = tri.get(nom, 0) + len(p.vertices) - 2
    cible = os.path.join(humains.SORTIE, c['fichier'])
    os.makedirs(humains.SORTIE, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=cible, export_format='GLB', export_yup=True, export_apply=False, export_animations=True,
        export_animation_mode='ACTIONS', export_draco_mesh_compression_enable=False, export_cameras=False,
        export_lights=False, export_morph=True, export_morph_normal=True, export_morph_animation=False,
        export_try_sparse_sk=True, export_image_format='JPEG', export_jpeg_quality=85,
    )
    return {
        'fichier': f"modeles/{c['fichier']}", 'hauteur': round(max(v.co.z for v in corps.data.vertices), 3),
        'yeux': round(sum(v.z for v in sommets(corps, 'yeux')) / len(sommets(corps, 'yeux')), 3),
        'formes': [k.name for k in corps.data.shape_keys.key_blocks][1:], 'triangles': tri, 'poids': os.path.getsize(cible),
    }


def main():
    demandes = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else list(REGLAGES['costumes'])
    for cle in demandes:
        meta = generer(cle)
        print(f"{cle} : {meta['poids']} octets, {sum(meta['triangles'].values())} triangles, {meta['formes']}")
        # Relu et réécrit sous verrou : un Blender par costume, en même temps
        with open(METADONNEES, 'a+', encoding='utf-8') as f:
            fcntl.flock(f, fcntl.LOCK_EX)
            f.seek(0)
            tout = json.loads(f.read() or '{}')
            tout[cle] = meta
            f.seek(0)
            f.truncate()
            json.dump(tout, f, ensure_ascii=False, indent=2, sort_keys=True)
            f.write('\n')


if __name__ == '__main__':
    main()
