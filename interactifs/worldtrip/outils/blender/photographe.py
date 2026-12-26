"""
Photographe de 1880 et sa chambre en bois (#654), pour la photo souvenir de fin de mission.

    blender -b -P outils/blender/photographe.py                       # depuis interactifs/worldtrip (30 s)

→ ressources/modeles/photographe1880.glb et chambre1880.glb (hors Git), src/photographe1880.json (versionné : gestes, places,
pièces, triangles, poids ; lu par le jeu et par les tests).

Mêmes prérequis et même chaîne que humains.py et costumes1880.py (MPFB, pack CC0 de MakeHuman), réglages dans
photographe.json. Gestes et matériel : D. V. Monckhoven, Traité général de photographie, 7e édition, 1880, § 189 et 190
(drap noir sur la tête, bouton de la crémaillère tourné de la main droite, loupe à deux tubes appliquée sur le verre dépoli,
châssis à la place du verre dépoli) ; ordre des gestes : Abney, 1884. Tenue : voir LICENCE-GRAPHISMES.md.

- **Photographe** : redingote (la veste de MakeHuman, prolongée de basques qui en reprennent le drap), pantalon gris, col blanc,
  cravate noire, melon, moustache.
- **Chambre** : un nœud par pièce mobile (`molette`, `bouchon`, `chassis`, `tirette`, `loupe`, `voile`), le reste dans `chambre`,
  et `depoli`, un rectangle texturable où le jeu peut montrer l'image renversée.
- **Gestes** : une animation par geste, de **même nom dans les deux fichiers** : le corps d'un côté, les pièces de l'autre.
  Jouées ensemble, les mains tombent sur les pièces.
- **Voile** : quatre formes d'un même maillage (`rabattu` sur la chambre, `leve`, `couvert`, `serre`). Le tissu n'est simulé
  qu'ici, une fois ; le jeu passe d'une forme à l'autre.
"""
import copy
import json
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

ICI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, ICI)
import costumes1880 as costumes  # noqa: E402
import humains  # noqa: E402

V = Vector
REGLAGES = json.load(open(os.path.join(ICI, 'photographe.json'), encoding='utf-8'))
METADONNEES = os.path.join(humains.JEU, 'src', 'photographe1880.json')
C = REGLAGES['chambre']
IPS = humains.IPS

# --- Cotes de la chambre (m) ------------------------------------------------------------------------------------------
AXE = C['axe']             # hauteur de l'axe de l'objectif
AVANT, ARRIERE = -0.24, 0.18  # planchette de l'objectif, cadre arrière
BOUT = AVANT - 0.135       # bord du parasoleil
GLACE = ARRIERE + 0.012    # verre dépoli
CHASSIS = ARRIERE + 0.038  # châssis posé contre le cadre
MOLETTE = V((-0.156, 0.05, AXE - 0.172))
BOUCHON = V((0, BOUT - 0.002, AXE))
COURSE = 0.33              # tirette sortie
LOUPE = V((0.035, GLACE + 0.002, AXE + 0.045))

# Où se tient le photographe pour chaque geste : derrière la chambre, ou à côté de l'objectif
DERRIERE = V((0, 0.76, 0))
CONTRE = V((0, 0.58, 0))    # plus près, pour glisser le châssis
DE_COTE = V((0.41, -0.18, 0))
VERS_ELLE = -0.5           # à côté de l'objectif, tout le corps tourné vers la chambre (rad)


# --- Matières ---------------------------------------------------------------------------------------------------------

def bois(nom, sombre, clair, graine):
    """Bois verni : veines étirées le long de l'axe u de la texture."""
    n = 256
    hasard = np.random.default_rng(graine)

    def bruit(cu, cv):
        grille = hasard.random((cv, cu))
        u, v = np.linspace(0, cu, n, endpoint=False), np.linspace(0, cv, n, endpoint=False)
        iu, iv = u.astype(int), v.astype(int)
        fu, fv = u - iu, v - iv
        fu, fv = fu * fu * (3 - 2 * fu), (fv * fv * (3 - 2 * fv))[:, None]
        a, b = grille[iv % cv][:, iu % cu], grille[iv % cv][:, (iu + 1) % cu]
        c, d = grille[(iv + 1) % cv][:, iu % cu], grille[(iv + 1) % cv][:, (iu + 1) % cu]
        return (a * (1 - fu) + b * fu) * (1 - fv) + (c * (1 - fu) + d * fu) * fv
    # Le veinage suit une ondulation lente : des flammes, pas des rayures
    onde = bruit(3, 5)
    cernes = 0.5 + 0.5 * np.sin(2 * np.pi * (np.linspace(0, 7, n, endpoint=False)[:, None] + 2.2 * onde))
    t = np.clip(0.42 * cernes + 0.33 * bruit(4, 64) + 0.25 * bruit(9, 128), 0, 1)[..., None]
    px = np.ones((n, n, 4), dtype=np.float32)
    px[..., :3] = (np.array(sombre) * (1 - t) + np.array(clair) * t) / 255
    img = bpy.data.images.new(nom, n, n, alpha=False)
    img.pixels[:] = px.ravel()
    img.file_format = 'JPEG'
    img.pack()
    return humains.matiere(nom, [255, 255, 255], detail=img, rugosite=0.42)


def matieres():
    laiton = humains.matiere('laiton', C['laiton'], rugosite=0.34)
    laiton.node_tree.nodes['Principled BSDF'].inputs['Metallic'].default_value = 0.75
    return {
        'acajou': bois('acajou', *C['acajou'], 1), 'noyer': bois('noyer', *C['noyer'], 2), 'laiton': laiton,
        'soufflet': humains.matiere('soufflet', C['soufflet'], rugosite=0.75),
        'cuir': humains.matiere('cuir', C['cuir'], rugosite=0.5), 'volet': humains.matiere('volet', C['volet'], rugosite=0.4),
        'lentille': humains.matiere('lentille', [14, 17, 26], rugosite=0.05), 'noir': humains.matiere('noir', [12, 11, 11], rugosite=0.9),
        'depoli': humains.matiere('depoli', C['depoli'], rugosite=0.5), 'voile': humains.matiere('voile', C['voile'], rugosite=0.92),
    }


# --- Pièces -----------------------------------------------------------------------------------------------------------

def veiner(bm):
    """Coordonnées de texture par projection : l'axe u suit la plus grande longueur de la pièce (le fil du bois)."""
    uv = bm.loops.layers.uv.verify()
    bornes = [(min(v.co[i] for v in bm.verts), max(v.co[i] for v in bm.verts)) for i in range(3)]
    long_ = max(range(3), key=lambda i: bornes[i][1] - bornes[i][0])
    decale = sum(b[0] * (3.7 + i) for i, b in enumerate(bornes))
    for f in bm.faces:
        autres = [i for i in range(3) if i != long_]
        travers = min(autres, key=lambda i: abs(f.normal[i])) if abs(f.normal[long_]) < 0.7 else autres[0]
        en_long = long_ if abs(f.normal[long_]) < 0.7 else autres[1]
        for boucle in f.loops:
            boucle[uv].uv = (boucle.vert.co[en_long] * 1.6 + decale, boucle.vert.co[travers] * 3.2 + decale * 0.37)


def objet(nom, bm, mat, lisse=None):
    """Objet d'une seule matière ; `lisse` : angle (rad) au-delà duquel une arête reste vive."""
    bm.normal_update()
    veiner(bm)
    d = bpy.data.meshes.new(nom)
    bm.to_mesh(d)
    bm.free()
    o = bpy.data.objects.new(nom, d)
    bpy.context.scene.collection.objects.link(o)
    d.materials.append(mat)
    if lisse is not None:
        for p in d.polygons:
            p.use_smooth = True
        d.set_sharp_from_angle(angle=lisse)
    return o


def planche(centre, taille, mat, biseau=0.003, oriente=None):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        v.co = V((v.co.x * taille[0], v.co.y * taille[1], v.co.z * taille[2]))
    if biseau:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=biseau, segments=1, affect='EDGES')
    bm.normal_update()
    # Fil du bois posé avant l'orientation
    o = objet('planche', bm, mat)
    o.data.transform(Matrix.Translation(centre) @ (oriente or Matrix()))
    return o


def latte(a, b, large, epais, mat):
    d = V(b) - V(a)
    return planche((V(a) + V(b)) / 2, (large, epais, d.length), mat, 0.002, d.to_track_quat('Z', 'Y').to_matrix().to_4x4())


def tourne(profil, mat, axe='Y', centre=V((0, 0, 0)), n=32, lisse=0.6):
    """Pièce de révolution : `profil` [(position le long de l'axe, rayon), …]."""
    bm = bmesh.new()
    rangs = []
    for p, r in profil:
        rang = []
        for i in range(n):
            a = 2 * math.pi * i / n
            x, y = max(r, 1e-4) * math.cos(a), max(r, 1e-4) * math.sin(a)
            rang.append(bm.verts.new(centre + {'Y': V((x, p, y)), 'X': V((p, x, y)), 'Z': V((x, y, p))}[axe]))
        rangs.append(rang)
    for a, b in zip(rangs, rangs[1:]):
        for i in range(n):
            bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=3e-4)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return objet('tour', bm, mat, lisse)


def joindre(nom, objets, origine=V((0, 0, 0))):
    """Un seul nœud `nom`, dont l'origine est en `origine`."""
    bpy.ops.object.select_all(action='DESELECT')
    for o in objets:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objets[0]
    if len(objets) > 1:
        bpy.ops.object.join()
    o = bpy.context.active_object
    o.name = o.data.name = nom
    o.data.transform(Matrix.Translation(-origine))
    o.location = origine
    o.rotation_mode = 'QUATERNION'
    return o


def soufflet(mat):
    """Cuir plissé, plus large derrière que devant, coins coupés."""
    bm = bmesh.new()
    plis, rangs = 22, []
    for k in range(plis + 1):
        u = k / plis
        creux = 0 if k % 2 else 0.011
        y = AVANT + 0.013 + (ARRIERE - 0.022 - AVANT - 0.013) * u
        a, b, c = 0.085 + 0.045 * u - creux, 0.105 + 0.05 * u - creux, 0.02
        rangs.append([bm.verts.new((x, y, AXE + z)) for x, z in (
            (-a + c, -b), (a - c, -b), (a, -b + c), (a, b - c), (a - c, b), (-a + c, b), (-a, b - c), (-a, -b + c))])
    for p, q in zip(rangs, rangs[1:]):
        for i in range(8):
            bm.faces.new((p[i], q[i], q[(i + 1) % 8], p[(i + 1) % 8]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return objet('soufflet', bm, mat)


def chambre(m):
    """Construit la chambre ; rend { nom: objet } de ses pièces."""
    ac, no, la = m['acajou'], m['noyer'], m['laiton']
    milieu, fixe = (AVANT + ARRIERE) / 2 + 0.03, []
    # Chariot, rails, crémaillère
    fixe.append(planche((0, milieu, AXE - 0.19), (0.23, 0.62, 0.022), ac))
    for s in (-1, 1):
        fixe.append(planche((s * 0.085, milieu, AXE - 0.174), (0.012, 0.60, 0.008), la, 0.001))
        fixe.append(planche((s * 0.118, AVANT, AXE - 0.03), (0.012, 0.03, 0.31), la, 0.001))
        for y in (milieu - 0.30, milieu + 0.30):  # équerres
            fixe.append(planche((s * 0.108, y, AXE - 0.19), (0.018, 0.022, 0.025), la, 0.001))
    # Corps avant, planchette et objectif
    fixe.append(planche((0, AVANT, AXE), (0.22, 0.026, 0.30), ac))
    fixe.append(planche((0, AVANT - 0.017, AXE), (0.14, 0.012, 0.14), no))
    y = AVANT - 0.023
    fixe.append(tourne([(y, 0.0), (y, 0.05), (y - 0.01, 0.05), (y - 0.012, 0.047), (y - 0.012, 0.039), (y - 0.03, 0.039), (y - 0.031, 0.042),
                        (y - 0.038, 0.042), (y - 0.039, 0.039), (y - 0.06, 0.039), (y - 0.061, 0.042), (y - 0.068, 0.042), (y - 0.069, 0.039),
                        (y - 0.085, 0.039), (y - 0.087, 0.044), (y - 0.112, 0.046), (y - 0.112, 0.043), (y - 0.087, 0.036), (y - 0.05, 0.035)],
                       la, centre=V((0, 0, AXE)), lisse=0.5))
    fixe.append(tourne([(y - 0.05, 0.0355), (y - 0.054, 0.028), (y - 0.058, 0.015), (y - 0.059, 0.0)], m['lentille'], centre=V((0, 0, AXE)), lisse=1.5))
    # Cadre arrière
    large, haut, ep = 0.32, 0.38, 0.035
    for s in (-1, 1):
        fixe.append(planche((s * (large / 2 - ep / 2), ARRIERE, AXE), (ep, 0.045, haut), ac))
        fixe.append(planche((0, ARRIERE, AXE + s * (haut / 2 - ep / 2)), (large - 2 * ep, 0.043, ep), ac))
        for z in (-1, 1):
            fixe.append(planche((s * (large / 2 - 0.02), ARRIERE, AXE + z * (haut / 2 - 0.02)), (0.043, 0.048, 0.043), la, 0.001))
    fixe.append(soufflet(m['soufflet']))
    fixe.append(planche((0, ARRIERE - 0.004, AXE), (large - 2 * ep + 0.004, 0.012, haut - 2 * ep + 0.004), m['noir'], 0))
    # Trépied : trois jambes à deux lattes
    dessous = AXE - 0.205
    fixe.append(tourne([(dessous - 0.03, 0.0), (dessous - 0.03, 0.1), (dessous, 0.1), (dessous, 0.0)], no, axe='Z'))
    for angle in (-90, 30, 150):
        a = math.radians(angle)
        d, t = V((math.cos(a), math.sin(a), 0)), V((-math.sin(a), math.cos(a), 0))
        pied = d * 0.52
        for s in (-1, 1):
            fixe.append(latte(d * 0.08 + t * s * 0.05 + V((0, 0, dessous - 0.02)), pied + t * s * 0.012 + V((0, 0, 0.06)), 0.022, 0.016, no))
        fixe.append(planche(d * 0.3 + V((0, 0, dessous * 0.52)), (0.05, 0.05, 0.02), la, 0.001, Matrix.Rotation(a, 4, 'Z')))
        pointe = tourne([(0.0, 0.0), (0.0, 0.004), (0.09, 0.018), (0.1, 0.018), (0.1, 0.0)], la, axe='Z', centre=pied, n=16)
        fixe.append(pointe)
    fixe.append(tourne([(MOLETTE.x + 0.04, 0.006), (MOLETTE.x, 0.006)], la, axe='X', centre=V((0, MOLETTE.y, MOLETTE.z)), n=12))
    pieces = {'chambre': joindre('chambre', fixe)}

    # Molette crantée : tourne autour de son axe x
    dents = []
    for i in range(56):
        dents.append(0.0275 if i % 2 else 0.0245)
    bm = bmesh.new()
    rangs = [[bm.verts.new(MOLETTE + V((x, r * k * math.cos(2 * math.pi * i / 56), r * k * math.sin(2 * math.pi * i / 56)))) for i, r in enumerate(dents)]
             for x, k in ((0.01, 0.35), (0.008, 0.94), (0.005, 1), (-0.006, 1), (-0.009, 0.94), (-0.009, 0.45), (-0.012, 0.4))]
    for a, b in zip(rangs, rangs[1:]):
        for i in range(56):
            bm.faces.new((a[i], a[(i + 1) % 56], b[(i + 1) % 56], b[i]))
    bm.faces.new(rangs[0])
    bm.faces.new(rangs[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    pieces['molette'] = joindre('molette', [objet('molette', bm, la, 0.4)], MOLETTE)

    # Bouchon de cuir cerclé de laiton : creux derrière, il coiffe le parasoleil
    o = BOUCHON
    pieces['bouchon'] = joindre('bouchon', [
        tourne([(-0.006, 0.0), (-0.006, 0.046), (-0.002, 0.05), (0.022, 0.05), (0.022, 0.047), (0.0, 0.047), (0.0, 0.0)], m['cuir'], centre=o),
        tourne([(0.014, 0.0502), (0.014, 0.0515), (0.021, 0.0515), (0.021, 0.0502)], la, centre=o)], o)

    # Verre dépoli : l'image renversée y est posée par le jeu
    a, b = large / 2 - ep, haut / 2 - ep
    bm = bmesh.new()
    face = bm.faces.new([bm.verts.new((x, GLACE, AXE + z)) for x, z in ((a, -b), (-a, -b), (-a, b), (a, b))])
    bm.normal_update()
    verre = objet('depoli', bm, m['depoli'])
    uv = verre.data.uv_layers.active.data
    for i, c in zip(range(4), ((0, 0), (1, 0), (1, 1), (0, 1))):  # vu de derrière : u vers la droite, v vers le haut
        uv[i].uv = c
    pieces['depoli'] = joindre('depoli', [verre])
    del face

    # Châssis (porte la plaque) et sa tirette, son enfant
    o = V((0, CHASSIS, AXE))
    cote = [planche(o + V((s * 0.139, 0, 0)), (0.03, 0.026, 0.37), no) for s in (-1, 1)]
    cote += [planche(o + V((0, 0, -0.17)), (0.248, 0.026, 0.03), no), planche(o + V((0, 0.007, 0.17)), (0.248, 0.012, 0.03), no),
             planche(o + V((0, 0.009, 0)), (0.25, 0.007, 0.34), no, 0.0)]
    cote += [planche(o + V((s * 0.139, 0.014, z)), (0.02, 0.003, 0.03), la, 0.0) for s in (-1, 1) for z in (-0.14, 0.14)]
    pieces['chassis'] = joindre('chassis', cote, o)
    t = o + V((0, -0.004, 0))
    pieces['tirette'] = joindre('tirette', [planche(t + V((0, 0, 0.01)), (0.246, 0.004, 0.352), m['volet'], 0.0),
                                            planche(t + V((0, 0, 0.198)), (0.08, 0.012, 0.026), la, 0.002)], t)
    pieces['tirette'].parent = pieces['chassis']
    pieces['tirette'].location = t - o

    # Loupe : deux tubes de laiton qui coulissent, un chapeau large contre le verre (Monckhoven, 1880, p. 148)
    o = LOUPE
    pieces['loupe'] = joindre('loupe', [
        tourne([(0.0, 0.024), (0.0, 0.028), (0.006, 0.028), (0.009, 0.022), (0.034, 0.022), (0.035, 0.025), (0.043, 0.025), (0.044, 0.019),
                (0.066, 0.019), (0.067, 0.022), (0.072, 0.022), (0.072, 0.016), (0.044, 0.016), (0.004, 0.02), (0.0, 0.024)], la, centre=o, lisse=0.5),
        tourne([(0.066, 0.0165), (0.068, 0.009), (0.0685, 0.0)], m['lentille'], centre=o, lisse=1.5)], o)
    return pieces


# --- Photographe ------------------------------------------------------------------------------------------------------

def tailleur(corps, r):
    """Drap sombre, pantalon gris et cravate noire : la texture de MakeHuman, retouchée par zones."""
    img = bpy.data.images.load(humains.chemin('clothes/male_elegantsuit01/male_elegantsuit01_diffuse.png'))
    n = 1024
    img.scale(n, n)
    px = np.array(img.pixels[:], dtype=np.float32).reshape(n, n, 4)[::-1].copy()  # ligne 0 en haut
    y, x = np.mgrid[0:n, 0:n] / n
    brut = px[..., :3].copy()
    px[..., :3] = np.clip(brut * np.array(r['drap']['gain'], dtype=np.float32), 0, 0.92)
    jambes = (x < 0.735) & (y > 0.475) & ~((x > 0.71) & (y < 0.75))
    # Le haut de la jambe, noirci par MakeHuman, est sous la redingote ; le grain vient de la luminosité
    grain = np.clip(brut.mean(axis=2) / 0.165, 0.75, 1.15)[..., None]
    px[..., :3] = np.where(jambes[..., None], np.array(r['pantalon'], dtype=np.float32) / 255 * grain, px[..., :3])
    # Cravate rayée → noire : le bleu, refermé par-dessus ses rayures claires (dilaté puis réduit)
    cravate = (brut[..., 2] > brut[..., 0] * 1.12) & (x > 0.355) & (x < 0.414) & (y > 0.078) & (y < 0.19)

    def etendre(masque, dy, dx):
        plein = np.zeros_like(masque)
        for j in range(-dy, dy + 1):
            for i in range(-dx, dx + 1):
                plein |= np.roll(masque, (j, i), (0, 1))
        return plein
    cravate = etendre(~etendre(~etendre(cravate, 6, 2), 6, 2), 1, 1)
    px[..., :3] = np.where(cravate[..., None], np.array(r['cravate'], dtype=np.float32) / 255, px[..., :3])
    sortie = bpy.data.images.new('drap', n, n, alpha=False)
    sortie.pixels[:] = px[::-1].ravel()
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
    return neuve


def basques(corps, armature, h, mat):
    """
    Basques de la redingote : elles partent de la surface même de la veste, à la taille, et tombent au genou, ouvertes
    devant et fendues derrière. Même drap (UV prises dans le dos de la veste) ; en haut, elles suivent le dos comme la veste.
    """
    rang = [m.name for m in corps.data.materials].index('vetement')
    arbre = BVHTree.FromPolygons([v.co for v in corps.data.vertices], [tuple(p.vertices) for p in corps.data.polygons if p.material_index == rang])
    taille, coupe, bas, n, etages = 0.625 * h, 0.598 * h, 0.315 * h, 96, 20
    cy = sum(v.y for v in costumes.sommets(corps, 'vetement') if abs(v.z - taille) < 0.02 and abs(v.x) < 0.2) / max(
        1, sum(1 for v in costumes.sommets(corps, 'vetement') if abs(v.z - taille) < 0.02 and abs(v.x) < 0.2))

    def rayon(a, z):
        d, o, r = V((math.sin(a), -math.cos(a), 0)), V((0, cy, z)), 0
        for _ in range(8):  # la surface la plus à l'extérieur : la veste recouvre le haut du pantalon
            touche = arbre.ray_cast(o, d, 0.32)[0]
            if touche is None:
                break
            ici = (touche - V((0, cy, z))).length
            if r and ici > r + 0.05:  # la manche, au-delà
                break
            r, o = ici, touche + d * 0.002
        return r
    angles = [2 * math.pi * i / n for i in range(n + 1)]
    lisse = lambda t: [sum(t[(i + k) % n] * p for k, p in ((-2, 1), (-1, 2), (0, 3), (1, 2), (2, 1))) / 9 for i in range(n)]  # noqa: E731
    bm = bmesh.new()
    uv = bm.loops.layers.uv.verify()
    grille, avant = [], None
    for k in range(etages + 1):
        u = k / etages
        z = taille - (taille - bas) * u
        r = lisse([rayon(a, z) if z > 0.47 * h else 0 for a in angles[:n]])
        # Le drap ne rentre jamais sous la taille : il tombe droit, puis s'évase un peu
        r = [max(x, y + 0.0016) for x, y in zip(r, avant)] if avant else r
        avant = r
        rangee = []
        for i in range(n + 1):
            ouvre = 0.05 + 0.34 * u ** 1.3  # devant, les deux pans s'écartent vers le bas
            a = ouvre + (2 * math.pi - 2 * ouvre) * i / n
            t = a / (2 * math.pi) * n
            base = r[int(t) % n] * (1 - t % 1) + r[(int(t) + 1) % n] * (t % 1)
            pli = 0.010 * u * math.cos(7 * a) + 0.02 * u * max(0, math.cos(a + math.pi)) ** 6
            d = base - 0.005 + 0.007 * min(1, u * (taille - bas) / (taille - coupe)) ** 3 + pli + 0.012 * u  # le haut rentre sous la veste
            rangee.append(bm.verts.new((d * math.sin(a), cy - d * math.cos(a), z)))
        grille.append(rangee)
    for k in range(etages):
        for i in range(n):
            f = bm.faces.new((grille[k][i], grille[k + 1][i], grille[k + 1][i + 1], grille[k][i + 1]))
            for boucle, (kk, ii) in zip(f.loops, ((k, i), (k + 1, i), (k + 1, i + 1), (k, i + 1))):
                boucle[uv].uv = (0.07 + 0.18 * ii / n, 1 - (0.2 + 0.2 * kk / etages))
    # Sous la taille, la veste et ses poches disparaissent (elles perceraient les basques) ; ni les manches, plus écartées, ni le
    # pantalon, plus bas dans la texture
    couche = corps.data.uv_layers.active.name
    autre = bmesh.new()
    autre.from_mesh(corps.data)
    uv = autre.loops.layers.uv[couche]

    def de_la_veste(f):
        pantalon = all(b[uv].uv[1] < 0.53 and b[uv].uv[0] < 0.735 for b in f.loops)
        return f.material_index == rang and abs(f.calc_center_median().x) < 0.28 and not pantalon
    faces = [f for f in autre.faces if de_la_veste(f)]
    bmesh.ops.bisect_plane(autre, geom=[*{v for f in faces for v in f.verts}, *{e for f in faces for e in f.edges}, *faces], dist=1e-5,
                           plane_co=(0, 0, coupe), plane_no=(0, 0, 1))
    bmesh.ops.delete(autre, geom=[f for f in autre.faces if f.calc_center_median().z < coupe and de_la_veste(f)], context='FACES')
    autre.to_mesh(corps.data)
    autre.free()
    donnees = bpy.data.meshes.new('basques')
    bm.to_mesh(donnees)
    bm.free()
    o = bpy.data.objects.new('basques', donnees)
    bpy.context.scene.collection.objects.link(o)
    donnees.uv_layers[0].name = corps.data.uv_layers.active.name
    ep = o.modifiers.new('epaisseur', 'SOLIDIFY')
    ep.thickness, ep.offset = 0.0025, -1
    humains.figer(o)
    donnees = o.data
    for p in donnees.polygons:
        p.use_smooth = True
    # Poids : ceux de la veste à la taille, puis le bassin et un peu les cuisses
    noms = {g.index: g.name for g in corps.vertex_groups}
    veste = sorted({v for p in corps.data.polygons if p.material_index == rang for v in p.vertices})
    proches = KDTree(len(veste))
    for i, v in enumerate(veste):
        proches.insert(corps.data.vertices[v].co, i)
    proches.balance()
    groupes = {}
    for v in donnees.vertices:
        u = min(1, max(0, (taille - v.co.z) / (0.09 * h)))
        poids = {}
        voisin = corps.data.vertices[veste[proches.find(V((v.co.x, v.co.y, max(v.co.z, 0.55 * h))))[1]]]
        for g in voisin.groups:
            if not noms[g.group].startswith(('upperarm', 'lowerarm', 'hand', 'thigh')):
                poids[noms[g.group]] = g.weight * (1 - u)
        poids['pelvis'] = poids.get('pelvis', 0) + max(0, 1 - sum(poids.values()))
        for nom, p in poids.items():
            groupes.setdefault(nom, o.vertex_groups.get(nom) or o.vertex_groups.new(name=nom)).add([v.index], p, 'REPLACE')
    o.parent = armature
    o.modifiers.new('squelette', 'ARMATURE').object = armature
    donnees.materials.append(mat)


def moustache(corps, armature, couleur):
    """Moustache fournie, pointes relevées, posée sur la lèvre."""
    yeux = costumes.sommets(corps, 'yeux')
    zy = sum(v.z for v in yeux) / len(yeux)
    peau = costumes.sommets(corps, 'peau')
    nez = min((v for v in peau if zy - 0.07 < v.z < zy), key=lambda v: v.y)
    rang = [m.name for m in corps.data.materials].index('peau')
    arbre = BVHTree.FromPolygons([v.co for v in corps.data.vertices], [tuple(p.vertices) for p in corps.data.polygons if p.material_index == rang])
    bm = bmesh.new()
    for s in (-1, 1):
        anneaux = []
        for k in range(14):
            u = k / 13
            x, z = s * (0.040 * u - 0.002), nez.z - 0.0185 - 0.010 * math.sin(u * 2.4) + 0.010 * u ** 3
            touche = arbre.ray_cast(V((x, nez.y - 0.06, z)), V((0, 1, 0)), 0.2)[0]
            y = touche.y if touche else nez.y + 0.02
            e = (0.0066 + 0.0026 * math.sin(math.pi * min(1, u * 1.6))) * (1 - u) ** 0.55 + 0.0012
            y -= 0.35 * e + 0.004 * max(0, u - 0.6)
            anneaux.append([bm.verts.new((x, y - 0.75 * e * math.cos(a) * (1 + 0.08 * math.sin(5 * a)), z + e * math.sin(a))) for a in
                            (2 * math.pi * i / 10 for i in range(10))])
        for a, b in zip(anneaux, anneaux[1:]):
            for i in range(10):
                bm.faces.new((a[i], a[(i + 1) % 10], b[(i + 1) % 10], b[i]))
        bm.faces.new(anneaux[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    o = humains.objet_rigide('moustache', bm, 'head', armature)
    for p in o.data.polygons:
        p.use_smooth = True
    o.data.materials.append(humains.matiere('moustache', couleur, rugosite=0.8))


def photographe():
    r = REGLAGES['personnage']
    p = copy.deepcopy(humains.REGLAGES['personnages'][r['base']])
    for k in r['retirer']:
        p.pop(k, None)
    p.update(copy.deepcopy(r['reglages']))
    p['sourcils'] = costumes.REGLAGES['sourcils']
    armature, corps, *_ = humains.generer('photographe', p)
    armature.name = 'personnage'
    costumes.retirer(corps, lambda nom, centre: not nom.startswith('ombre'))
    h = max(v.z for v in costumes.sommets(corps, 'peau'))
    # Le haut des chaussures, sous l'ourlet, percerait le pantalon
    costumes.retirer(corps, lambda nom, c: nom != 'chaussures' or c.z < 0.08)
    drap = tailleur(corps, r)
    basques(corps, armature, h, drap)
    moustache(corps, armature, r['moustache'])
    costumes.coiffe(corps, armature, r['coiffe'])
    bpy.ops.object.select_all(action='DESELECT')
    for o in bpy.data.objects:
        if o.type == 'MESH':
            o.select_set(True)
    bpy.context.view_layer.objects.active = corps
    bpy.ops.object.join()
    corps = bpy.context.active_object
    for m in corps.modifiers:
        if m.type == 'ARMATURE':
            m.object = armature
    bpy.ops.object.material_slot_remove_unused()
    for a in list(bpy.data.actions):
        bpy.data.actions.remove(a)
    return armature, corps


# --- Gestes -----------------------------------------------------------------------------------------------------------

def prise(point, doigts, dos, coude, recul=0.105, creux=0.03):
    """Main dont le creux est en `point` (repère de la chambre) : (poignet, doigts, dos de la main, coude)."""
    f = V(doigts).normalized()
    n = V(dos)
    n = (n - f * n.dot(f)).normalized()
    return (V(point) - f * recul + n * creux, f, n, V(coude))


PINCE = {'index': (0.55, 0.6, 0.35), 'middle': (0.65, 0.65, 0.4), 'ring': (0.75, 0.75, 0.45), 'pinky': (0.85, 0.8, 0.5), 'pouce': (0.55, 0.8)}
POIGNE = {**{d: (0.85, 0.95, 0.6) for d in costumes.DOIGTS}, 'pouce': (0.6, 0.9)}
TIENT = {**{d: (0.4, 0.5, 0.35) for d in costumes.DOIGTS}, 'pouce': (0.35, 0.7)}
OUVERTE = {**{d: (0.04, 0.05, 0.04) for d in costumes.DOIGTS}, 'pouce': (0.25, 0)}
A_PLAT = {**{d: (0.12, 0.15, 0.1) for d in costumes.DOIGTS}, 'pouce': (0.35, 0.5)}  # le long du châssis
SOUPLE = {**{d: (0.28, 0.3, 0.2) for d in costumes.DOIGTS}, 'pouce': (0.45, 0)}

DROIT = {'spine_02': [('X', 0.02)]}
PENCHE = {'spine_01': [('X', 0.17)], 'spine_02': [('X', 0.16)], 'spine_03': [('X', 0.12)], 'neck_01': [('X', 0.05)], 'head': [('X', -0.22)]}
A_LA_LOUPE = {'spine_01': [('X', 0.16)], 'spine_02': [('X', 0.14)], 'spine_03': [('X', 0.12)], 'head': [('X', -0.05)]}


def gestes():
    """
    { geste: { place, coiffe, duree, images: [(image, pose)], pieces } } ; pose : { tourner, mains, plier } en repère de la
    chambre. `pieces` : { pièce: [(image, valeur)] } ; valeur : un déplacement (Vector), un angle, une forme du voile, ou
    ('main', côté) : la pièce suit cette main à partir de cette image.
    """
    ourlet = lambda s, y, z, doigts=(-0.25, -0.9, 0.25), dos=(0.25, 0.1, 1): prise(  # noqa: E731
        (s * 0.2, y, z), (s * doigts[0], *doigts[1:]), (s * dos[0], *dos[1:]), (s * 0.9, 0.4, -0.7))
    leve = lambda s: ourlet(s, 0.5, 1.9, (-0.4, -0.73, 0.56), (0.1, 0.57, 0.81))  # noqa: E731
    rabat = lambda s: ourlet(s, 0.5, 1.62, (-0.6, -0.65, 0.48), (0.17, 0.47, 0.87))  # noqa: E731
    menton = lambda s: prise((s * 0.075, 0.36, 1.27), (-0.8 * s, -0.5, 0.35), (s * 0.55, -0.8, 0.2), (s * 0.9, 0.15, -0.9))  # noqa: E731
    a_la_molette = lambda k: prise(MOLETTE + V((-0.008, 0.004, 0)), (0.32, -0.9, -0.12 + k), (-1, -0.28, 0.25 - k), (-0.5, 0.45, -1), 0.125, 0.026)  # noqa: E731
    tient_loupe = prise(LOUPE + V((0.004, 0.045, 0)), (-0.62, -0.62, 0.42), (0.55, -0.35, 0.72), (0.9, 0.3, -1), 0.1, 0.03)
    # À côté de l'objectif, qu'il a à sa droite, le corps un peu tourné vers lui : la main gauche passe devant lui et coiffe le
    # parasoleil de face, pouce en haut. La main droite n'y arrive que pouce en bas, avant-bras vrillé de 150° (#686)
    au_bouchon = lambda o: prise(o + V((0.02, -0.04, 0)), (-0.95, 0.12, 0.1), (0.1, -1, 0.1), (0.6, -0.35, -1), 0.108, 0.026)  # noqa: E731
    de_cote = lambda buste, penche, tete: {'spine_03': [('Z', buste)], 'head': [('X', penche), ('Z', tete)]}  # noqa: E731
    levee = prise((0.08, -0.46, 1.69), (-0.05, 0.02, 1), (0, 1, 0), (-0.3, -0.6, -1), 0.1, 0)
    haut_chassis = lambda c, o: prise(o + V(((-1 if c == 'r' else 1) * 0.178, 0.0, 0.0)), ((0.05 if c == 'r' else -0.05), -1, 0.12),  # noqa: E731
                                      ((-1 if c == 'r' else 1), -0.3, 0), ((-0.8 if c == 'r' else 0.8), 0.5, -1), 0.1, 0.028)
    a_la_patte = lambda dz: prise((0.03, CHASSIS, AXE + 0.222 + dz), (0.8, -0.45, 0.38), (-0.3, 0.2, 0.93), (-0.84, 0.7, -0.72), 0.15, 0.014)  # noqa: E731
    # Entre le côté du châssis et la patte de la tirette, la main passe derrière le cadre, sans le frôler
    vers_la_patte = prise((-0.13, CHASSIS + 0.06, AXE + 0.215), (0.65, -0.5, 0.57), (-0.5, 0.2, 0.75), (-0.84, 0.6, -0.85), 0.13, 0.02)
    baissee = prise((0.14, -0.54, 1.45), (-0.15, -0.35, 1), (0, 1, 0.35), (-0.2, -0.3, -1), 0.1, 0)  # sans toucher la chambre
    pose = V((0, CHASSIS, AXE))
    loin = V((0.02, CHASSIS + 0.13, AXE - 0.10))
    ote = V((0.24, -0.12, -0.14))
    return {
        'voile': {
            'place': DERRIERE, 'coiffe': False, 'duree': 4.0,
            'images': [
                (0, dict(tourner=DROIT, mains={'l': ourlet(1, 0.27, 1.5), 'r': ourlet(-1, 0.27, 1.5)}, plier={'l': POIGNE, 'r': POIGNE})),
                (26, dict(tourner=DROIT, mains={'l': leve(1), 'r': leve(-1)}, plier={'l': POIGNE, 'r': POIGNE})),
                (54, dict(tourner=PENCHE, mains={'l': rabat(1), 'r': rabat(-1)}, plier={'l': POIGNE, 'r': POIGNE})),
                (84, dict(tourner=PENCHE, mains={'l': menton(1), 'r': menton(-1)}, plier={'l': POIGNE, 'r': POIGNE})),
                (120, dict(tourner=PENCHE, mains={'l': menton(1), 'r': menton(-1)}, plier={'l': POIGNE, 'r': POIGNE})),
            ],
            'pieces': {'voile': [(0, 'rabattu'), (26, 'leve'), (54, 'couvert'), (84, 'serre'), (120, 'serre')]},
        },
        'mise_au_point': {
            'place': DERRIERE, 'coiffe': False, 'duree': 5.0,
            'images': [(i, dict(tourner=A_LA_LOUPE, mains={'l': tient_loupe, 'r': a_la_molette(k)}, plier={'l': TIENT, 'r': PINCE}))
                       for i, k in ((0, 0.12), (30, -0.12), (48, 0.10), (84, -0.10), (108, 0.02), (150, 0.0))],
            'pieces': {'loupe': [(0, V((0, 0, 0)))],
                       'molette': [(0, 0.0), (30, 1.1), (48, 0.5), (84, 1.5), (108, 1.2), (150, 1.2)]},
        },
        'bouchon': {
            'place': DE_COTE, 'tourne': VERS_ELLE, 'coiffe': True, 'duree': 2.5,
            'images': [
                (0, dict(tourner=de_cote(-0.05, 0.1, -0.05), mains={'l': au_bouchon(BOUCHON + ote)}, plier={'l': TIENT, 'r': SOUPLE})),
                (26, dict(tourner=de_cote(-0.15, 0.2, -0.1),
                          mains={'l': au_bouchon(BOUCHON + V((0, -0.05, 0)))}, plier={'l': TIENT, 'r': SOUPLE})),
                (42, dict(tourner=de_cote(-0.2, 0.2, -0.1),
                          mains={'l': au_bouchon(BOUCHON)}, plier={'l': TIENT, 'r': SOUPLE})),
                (54, dict(tourner=de_cote(-0.2, 0.2, -0.1),
                          mains={'l': au_bouchon(BOUCHON)}, plier={'l': TIENT, 'r': SOUPLE})),
                (75, dict(tourner=de_cote(-0.05, 0.08, 0.1), mains={'l': au_bouchon(BOUCHON + ote)}, plier={'l': SOUPLE, 'r': SOUPLE})),
            ],
            'pieces': {'voile': [(0, 'rabattu')], 'bouchon': [(0, ('main', 'l', 42)), (42, V((0, 0, 0)))]},
        },
        'chassis': {
            'place': CONTRE, 'coiffe': True, 'duree': 4.5,
            'images': [
                (0, dict(tourner={'head': [('X', 0.25)]}, mains={c: haut_chassis(c, loin) for c in 'lr'}, plier={'l': A_PLAT, 'r': A_PLAT})),
                (36, dict(tourner={'spine_02': [('X', 0.06)], 'head': [('X', 0.2)]}, mains={c: haut_chassis(c, pose) for c in 'lr'}, plier={'l': A_PLAT, 'r': A_PLAT})),
                (50, dict(tourner={'spine_02': [('X', 0.06)], 'head': [('X', 0.2)]}, mains={c: haut_chassis(c, pose) for c in 'lr'}, plier={'l': A_PLAT, 'r': A_PLAT})),
                (63, dict(tourner={'spine_02': [('X', 0.05)], 'head': [('X', 0.14)]}, mains={'l': haut_chassis('l', pose), 'r': vers_la_patte}, plier={'l': A_PLAT, 'r': SOUPLE})),
                (74, dict(tourner={'spine_02': [('X', 0.05)], 'head': [('X', 0.08)]}, mains={'l': haut_chassis('l', pose), 'r': a_la_patte(0)}, plier={'l': A_PLAT, 'r': PINCE})),
                (82, dict(tourner={'spine_02': [('X', 0.05)], 'head': [('X', 0.08)]}, mains={'l': haut_chassis('l', pose), 'r': a_la_patte(0)}, plier={'l': A_PLAT, 'r': PINCE})),
                (122, dict(tourner={'spine_02': [('X', 0.06)], 'clavicle_r': [('Y', 0.3)], 'head': [('X', -0.12)]}, mains={'l': haut_chassis('l', pose), 'r': a_la_patte(COURSE)}, plier={'l': A_PLAT, 'r': PINCE})),
                (135, dict(tourner={'spine_02': [('X', 0.06)], 'clavicle_r': [('Y', 0.3)], 'head': [('X', -0.12)]}, mains={'l': haut_chassis('l', pose), 'r': a_la_patte(COURSE)}, plier={'l': A_PLAT, 'r': PINCE})),
            ],
            'pieces': {'voile': [(0, 'rabattu')], 'bouchon': [(0, V((0, 0, 0)))], 'chassis': [(0, loin - pose), (36, V((0, 0, 0)))],
                       'tirette': [(0, 0.0), (82, 0.0), (122, COURSE), (135, COURSE)]},
        },
        'pose': {
            'place': DE_COTE, 'tourne': VERS_ELLE, 'coiffe': True, 'duree': 5.0,
            'images': [
                (0, dict(tourner=de_cote(-0.2, 0.02, 0.6), mains={'l': au_bouchon(BOUCHON), 'r': levee}, plier={'l': TIENT, 'r': OUVERTE})),
                (18, dict(tourner=de_cote(-0.2, 0.02, 0.6), mains={'l': au_bouchon(BOUCHON), 'r': levee}, plier={'l': TIENT, 'r': OUVERTE})),
                (24, dict(tourner=de_cote(-0.15, 0.02, 0.62), mains={'l': au_bouchon(BOUCHON + V((0, -0.05, 0))), 'r': levee}, plier={'l': TIENT, 'r': OUVERTE})),
                (34, dict(tourner=de_cote(-0.05, 0.02, 0.65), mains={'l': au_bouchon(BOUCHON + ote), 'r': levee}, plier={'l': TIENT, 'r': OUVERTE})),
                (114, dict(tourner=de_cote(-0.05, 0.02, 0.62), mains={'l': au_bouchon(BOUCHON + ote), 'r': levee}, plier={'l': TIENT, 'r': OUVERTE})),
                (124, dict(tourner=de_cote(-0.15, 0.1, 0.3), mains={'l': au_bouchon(BOUCHON + V((0, -0.05, 0))), 'r': levee}, plier={'l': TIENT, 'r': OUVERTE})),
                (130, dict(tourner=de_cote(-0.2, 0.12, 0.2), mains={'l': au_bouchon(BOUCHON), 'r': levee}, plier={'l': TIENT, 'r': OUVERTE})),
                (150, dict(tourner=de_cote(-0.2, 0.05, 0.5), mains={'l': au_bouchon(BOUCHON), 'r': baissee}, plier={'l': TIENT, 'r': SOUPLE})),
            ],
            'pieces': {'voile': [(0, 'rabattu')], 'chassis': [(0, V((0, 0, 0)))], 'tirette': [(0, COURSE)],
                       'bouchon': [(0, V((0, 0, 0))), (18, ('main', 'l', 18)), (130, V((0, 0, 0)))]},
        },
    }


def main_en_local(main, place, tourne=0):
    """Main du repère de la chambre à celui du photographe, debout en `place`, le corps tourné de `tourne` rad."""
    poignet, f, n, coude = main
    r = Matrix.Rotation(-tourne, 3, 'Z')
    return (r @ (poignet - place), r @ f, r @ n, r @ coude)


# Limites (degrés) d'un avant-bras et d'un poignet : amplitudes articulaires usuelles, un peu au-dessous du maximum
LIMITES = {'vrille': (-80, 80), 'pli': (-70, 75), 'cote': (-25, 35)}


def articulation(armature, c):
    """
    Angles (degrés) de l'avant-bras et du poignet `c`, sur la pose affichée : `vrille`, 0 pouce vers le haut quand le coude est
    plié devant soi, > 0 paume vers le sol (pronation) ; `pli`, > 0 vers la paume ; `cote`, > 0 vers l'auriculaire.
    """
    os_, b = armature.pose.bones, armature.data.bones
    tete = lambda nom: b[nom].head_local  # noqa: E731
    doigts = (tete(f'middle_02_{c}') - tete(f'hand_{c}')).normalized()
    largeur = tete(f'index_01_{c}') - tete(f'pinky_01_{c}')
    largeur = (largeur - doigts * largeur.dot(doigts)).normalized()
    dos = doigts.cross(largeur) if c == 'r' else largeur.cross(doigts)
    tourne_main = os_[f'hand_{c}'].matrix.to_3x3() @ b[f'hand_{c}'].matrix_local.to_3x3().inverted()
    f, n, pouce = tourne_main @ doigts, tourne_main @ dos, tourne_main @ largeur
    bras = (os_[f'lowerarm_{c}'].head - os_[f'upperarm_{c}'].head).normalized()
    avant = (os_[f'hand_{c}'].head - os_[f'lowerarm_{c}'].head).normalized()
    # La main ramenée dans le prolongement de l'avant-bras : ce qui reste est la vrille
    droit = f.rotation_difference(avant) @ n
    cote = 1 if c == 'r' else -1
    neutre = bras.cross(avant).normalized() * cote
    vrille = -cote * math.atan2(neutre.cross(droit).dot(avant), neutre.dot(droit))
    pli, vers = math.asin(max(-1, min(1, -avant.dot(n)))), math.asin(max(-1, min(1, avant.dot(pouce))))
    return {'vrille': math.degrees(vrille), 'pli': -math.degrees(pli), 'cote': math.degrees(vers)}


def animer_corps(armature, tous):
    """
    Une action par geste. Rend { geste: { image: { côté: matrice de la main, repère de la chambre } } } et les angles extrêmes
    { geste: { côté: { angle: [min, max] } } } d'articulation(). S'arrête si une main est hors de portée ou un poignet hors de LIMITES.
    """
    mains, erreurs, extremes = {}, [], {}
    racine = next(b for b in armature.data.bones if b.parent is None)
    for nom, g in tous.items():
        action = humains.nouvelle_action(armature, nom)
        avant, tourne = None, g.get('tourne', 0)
        for image, p in g['images']:
            try:
                locales = costumes.calculer_pose(armature, {c: main_en_local(m, g['place'], tourne) for c, m in p['mains'].items()}, p['plier'], p['tourner'])
            except ValueError as e:
                erreurs.append(f'{nom}, image {image} : {e}')
                continue
            repos = racine.matrix_local.to_3x3()
            locales[racine.name] = (repos.inverted() @ Matrix.Rotation(tourne, 3, 'Z') @ repos).to_quaternion()
            for os_, q in locales.items():  # même signe d'une image à l'autre : l'os prend le chemin le plus court
                if avant and q.dot(avant[os_]) < 0:
                    q.negate()
            avant = locales
            humains.cles(armature, image, locales)
        mains[nom] = {}
        for image in range(int(g['duree'] * IPS) + 1):
            bpy.context.scene.frame_set(image)
            for c in 'lr':
                for angle, v in articulation(armature, c).items():
                    extremes.setdefault((nom, c, angle), []).append(round(v))
            mains[nom][image] = {c: Matrix.Translation(g['place']) @ armature.pose.bones[f'hand_{c}'].matrix.copy() for c in 'lr'}
        g['action'] = action
    for (nom, c, angle), v in extremes.items():
        if min(v) < LIMITES[angle][0] or max(v) > LIMITES[angle][1]:
            erreurs.append(f'{nom}, main {c} : {angle} de {min(v)} à {max(v)}°, limites {LIMITES[angle]}')
    if erreurs:
        raise ValueError('\n'.join(erreurs))
    return mains, {n: {c: {a: [min(extremes[n, c, a]), max(extremes[n, c, a])] for a in LIMITES} for c in 'lr'} for n in tous}


# --- Voile ------------------------------------------------------------------------------------------------------------

COTE = 44  # carreaux par côté


def tomber(taille, centre, haut, obstacles, images):
    """Laisse tomber le voile à plat sur les `obstacles` : positions des sommets."""
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=COTE, y_segments=COTE, size=0.5)
    for v in bm.verts:
        v.co = V((v.co.x * taille[0] + centre[0], v.co.y * taille[1] + centre[1], haut))
    d = bpy.data.meshes.new('essai')
    bm.to_mesh(d)
    bm.free()
    o = bpy.data.objects.new('essai', d)
    bpy.context.scene.collection.objects.link(o)
    for x in obstacles:
        x.modifiers.new('choc', 'COLLISION')
        x.collision.thickness_outer = 0.01
        x.collision.cloth_friction = 40
    k = o.modifiers.new('tissu', 'CLOTH')
    s = k.settings
    s.quality, s.mass, s.bending_stiffness, s.air_damping = 8, 0.35, 0.6, 2
    s.tension_stiffness = s.compression_stiffness = 20
    k.collision_settings.collision_quality = 4
    k.collision_settings.distance_min = 0.008
    k.point_cache.frame_end = images + 1
    for i in range(1, images + 1):
        bpy.context.scene.frame_set(i)
    fini = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    points = [v.co.copy() for v in fini.vertices]
    for x in obstacles:
        x.modifiers.remove(x.modifiers['choc'])
    bpy.data.objects.remove(o)
    return points


def decoller(points, obstacles, marge):
    """Lisse les faux plis du tissu, puis le tient à `marge` m des obstacles : rien ne le perce."""
    n = COTE + 1
    p = np.array([list(x) for x in points]).reshape(n, n, 3)
    arbres = [BVHTree.FromObject(o, bpy.context.evaluated_depsgraph_get()) for o in obstacles]
    for _ in range(14):
        q = np.pad(p, ((1, 1), (1, 1), (0, 0)), mode='edge')
        voisins = (q[:-2, 1:-1] + q[2:, 1:-1] + q[1:-1, :-2] + q[1:-1, 2:]) / 4
        p = p * 0.45 + voisins * 0.55
        for v in p.reshape(-1, 3):
            for arbre in arbres:
                ou, normale, _, d = arbre.find_nearest(V(v), 0.08)
                if ou is None:
                    continue
                dehors = (V(v) - ou).dot(normale)
                if dehors < marge:
                    v += np.array(normale * (marge - dehors))
    return [V(v) for v in p.reshape(-1, 3)]


def voile(pieces, armature, corps, tous, mat):
    """Le voile et ses quatre formes."""
    # Obstacles : la chambre sans son objectif, et le photographe penché, sans son melon
    def copie(o, garder):
        ev = o.evaluated_get(bpy.context.evaluated_depsgraph_get())
        d = bpy.data.meshes.new_from_object(ev)
        d.transform(o.matrix_world if o is not corps else Matrix.Translation(DERRIERE))
        bm = bmesh.new()
        bm.from_mesh(d)
        noms = [m.name for m in d.materials]
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if not garder(noms[f.material_index], f.calc_center_median())], context='FACES')
        bm.to_mesh(d)
        bm.free()
        c = bpy.data.objects.new('obstacle', d)
        bpy.context.scene.collection.objects.link(c)
        return c
    armature.animation_data.action = tous['voile']['action']
    bpy.context.scene.frame_set(84)
    # Sans les cheveux ni les mains (le tissu s'y accrocherait) ; le crâne grossi d'autant, les cheveux ne percent pas
    homme = copie(corps, lambda nom, c: nom == 'vetement' and c.z > 0.6 and c.y > 0.46 or nom == 'peau' and c.z > 1.4)
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=28, v_segments=18, radius=1)
    tete = armature.pose.bones['head']
    centre = DERRIERE + tete.head.lerp(tete.tail, 0.55)
    for v in bm.verts:
        v.co = centre + V((v.co.x * 0.112, v.co.y * 0.135, v.co.z * 0.145))
    d = bpy.data.meshes.new('crane')
    bm.to_mesh(d)
    bm.free()
    crane = bpy.data.objects.new('crane', d)
    bpy.context.scene.collection.objects.link(crane)
    boite = copie(pieces['chambre'], lambda nom, c: c.z > AXE - 0.25 and c.y > AVANT - 0.03)
    bouton = copie(pieces['molette'], lambda nom, c: True)
    armature.animation_data.action = None
    formes = {'rabattu': tomber((1.08, 0.5), (0, 0.0), AXE + 0.24, [boite, bouton], 60)}
    formes['couvert'] = tomber((1.3, 1.5), (0, 0.42), 1.98, [boite, bouton, homme, crane], 60)
    n = COTE + 1
    formes['rabattu'] = decoller(formes['rabattu'], [boite, bouton], 0.02)
    formes['couvert'] = decoller(formes['couvert'], [boite, bouton, homme, crane], 0.022)
    for o in (homme, boite, bouton, crane):
        bpy.data.objects.remove(o)
    # Serré sous le menton : les pans, entre la tête et la chambre, sont ramenés vers les mains
    serre = []
    for p in formes['couvert']:
        k = math.exp(-((p.y - 0.46) / 0.12) ** 2) * min(1, max(0, (1.52 - p.z) / 0.22)) * min(1, max(0, (abs(p.x) - 0.07) / 0.08))
        serre.append(V((p.x * (1 - 0.62 * k), p.y, p.z + 0.02 * k)))
    formes['serre'] = serre
    # Levé à bout de bras : de l'avant de la chambre aux mains, puis il pend derrière elles
    leve = []
    for i, p in enumerate(formes['rabattu']):
        u, t = (i % n) / COTE - 0.5, (i // n) / COTE
        if t < 0.72:
            k = t / 0.72
            y, z = -0.17 + 0.67 * k, AXE + 0.21 + 0.38 * k ** 1.5 - 0.05 * math.sin(math.pi * k)
        else:
            k = (t - 0.72) / 0.28
            y, z = 0.50 + 0.10 * math.sin(math.pi * k / 2), AXE + 0.59 - 0.34 * k ** 1.3
        large = 0.36 + 0.10 * min(1, t / 0.72)
        bord = max(0, abs(u) * 2 - 0.55) / 0.45
        x = math.copysign(min(abs(u) * 2 / 0.55, 1) * large / 2 + 0.05 * bord, u)
        leve.append(V((x, y + 0.012 * math.sin(14 * u + 5 * t), z - 0.30 * bord ** 1.2 * (1 - 0.35 * t) + 0.012 * math.sin(19 * u + 3 * t))))
    formes['leve'] = leve

    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=COTE, y_segments=COTE, size=0.5)
    for v, p in zip(bm.verts, formes['rabattu']):
        v.co = p
    o = objet('voile', bm, mat, 3.2)
    o.rotation_mode = 'QUATERNION'
    o.shape_key_add(name='rabattu', from_mix=False)
    for nom in ('leve', 'couvert', 'serre'):
        k = o.shape_key_add(name=nom, from_mix=False)
        for v, p in zip(k.data, formes[nom]):
            v.co = p
    return o


# --- Animations des pièces et export ----------------------------------------------------------------------------------

def animer_pieces(pieces, tous, mains):
    """
    Une piste par geste et par pièce, de même nom que le geste : l'export en fait une animation par geste. Les pièces
    absentes d'un geste (`montrees()`) y restent à leur place de repos : le jeu les cache.
    """
    repos = {n: o.location.copy() for n, o in pieces.items()}
    for geste, g in tous.items():
        fin = int(g['duree'] * IPS)
        # Le voile ne bouge que par ses formes, mais l'export n'échantillonne celles-ci que si l'objet a aussi sa piste
        for nom in ('molette', 'bouchon', 'chassis', 'tirette', 'loupe', 'voile'):
            o, cles = pieces[nom], g['pieces'].get(nom) if nom != 'voile' else None
            o.animation_data_create()
            action = bpy.data.actions.new(f'{geste}-{nom}')
            o.animation_data.action = action
            tenue = next((v for _, v in cles or [] if isinstance(v, tuple)), None)
            for image in sorted({0, fin, *(i for i, _ in cles or []), *(range(0, fin + 1, 2) if tenue else ())}):
                o.location, o.rotation_quaternion = repos[nom], Quaternion()
                avant = [(i, v) for i, v in cles or [] if i <= image]
                if avant:
                    i, v = avant[-1]
                    if isinstance(v, tuple):  # tenue : même place dans la main qu'au contact, à l'image v[2]
                        contact = Matrix.Translation(repos[nom])
                        ici = mains[geste][image][v[1]] @ mains[geste][v[2]][v[1]].inverted() @ contact
                        o.location, o.rotation_quaternion = ici.to_translation(), ici.to_quaternion()
                    elif nom == 'molette':
                        o.rotation_quaternion = Quaternion((1, 0, 0), v)
                    else:
                        o.location = repos[nom] + (V((0, 0, v)) if nom == 'tirette' else v)
                o.keyframe_insert('location', frame=image)
                o.keyframe_insert('rotation_quaternion', frame=image)
            piste(o, geste, action, fin)
            o.location, o.rotation_quaternion = repos[nom], Quaternion()
        formes = pieces['voile'].data.shape_keys
        formes.animation_data_create()
        action = bpy.data.actions.new(f'{geste}-voile')
        formes.animation_data.action = action
        formes_voulues = g['pieces'].get('voile', [(0, 'rabattu')])
        for image, forme in [*formes_voulues, (fin, formes_voulues[-1][1])]:
            for k in formes.key_blocks[1:]:
                k.value = 1.0 if k.name == forme else 0.0
                k.keyframe_insert('value', frame=image)
        piste(formes, geste, action, fin)
        for k in formes.key_blocks[1:]:
            k.value = 0


def montrees(g):
    """Pièces à montrer pendant un geste, en plus de la chambre et de sa molette."""
    return sorted(n for n in g['pieces'] if n != 'molette')


def piste(porteur, nom, action, fin):
    t = porteur.animation_data.nla_tracks.new()
    t.name = nom
    bande = t.strips.new(nom, 0, action)
    bande.action_frame_start, bande.action_frame_end = 0, fin
    porteur.animation_data.action = None
    t.mute = True


def ecrire_formes(chemin, tous):
    """
    Poids des formes du voile, écrits dans le .glb : l'export de Blender 5.2 n'y met qu'une valeur constante pour les pistes
    de formes. Même nombre d'images, mêmes octets : seules les valeurs changent. Passage adouci d'une forme à l'autre.
    """
    octets = bytearray(open(chemin, 'rb').read())
    long_ = int.from_bytes(octets[12:16], 'little')
    gltf, debut = json.loads(octets[20:20 + long_]), 28 + long_
    formes = next(m for m in gltf['meshes'] if m['name'] == 'voile')['extras']['targetNames']
    for animation in gltf['animations']:
        cles = tous[animation['name']]['pieces'].get('voile', [(0, 'rabattu')])
        for canal in animation['channels']:
            if canal['target']['path'] != 'weights':
                continue
            accesseur = gltf['accessors'][animation['samplers'][canal['sampler']]['output']]
            n = accesseur['count'] // len(formes)
            valeurs = np.zeros((n, len(formes)), dtype='<f4')
            for i in range(n):
                k = max(j for j, (image, _) in enumerate(cles) if image <= i)
                suite = cles[min(k + 1, len(cles) - 1)]
                t = 0 if suite[0] <= cles[k][0] else (i - cles[k][0]) / (suite[0] - cles[k][0])
                t = t * t * (3 - 2 * t)
                for forme, poids in ((cles[k][1], 1 - t), (suite[1], t)):
                    if forme in formes:
                        valeurs[i, formes.index(forme)] += poids
            ou = debut + gltf['bufferViews'][accesseur['bufferView']].get('byteOffset', 0) + accesseur.get('byteOffset', 0)
            octets[ou:ou + valeurs.nbytes] = valeurs.tobytes()
    open(chemin, 'wb').write(octets)


def triangles(o, compte):
    for p in o.data.polygons:
        nom = o.data.materials[p.material_index].name
        compte[nom] = compte.get(nom, 0) + len(p.vertices) - 2
    return compte


def exporter(fichier, objets, mode):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objets:
        o.select_set(True)
    os.makedirs(humains.SORTIE, exist_ok=True)
    cible = os.path.join(humains.SORTIE, fichier)
    bpy.ops.export_scene.gltf(
        filepath=cible, export_format='GLB', use_selection=True, export_yup=True, export_apply=False, export_animations=True,
        export_animation_mode=mode, export_optimize_animation_size=mode == 'ACTIONS',
        export_optimize_animation_keep_anim_object=mode != 'ACTIONS', export_draco_mesh_compression_enable=False,
        export_cameras=False, export_lights=False, export_morph=True, export_morph_normal=True, export_morph_animation=True,
        export_image_format='JPEG', export_jpeg_quality=85,
    )
    return os.path.getsize(cible)


def main():
    jeu = lambda v: [round(v.x, 4), round(v.z, 4), round(-v.y, 4)]  # noqa: E731  repère du jeu : y vers le haut, devant : +z
    armature, corps = photographe()
    tous = gestes()
    mains, angles = animer_corps(armature, tous)
    m = matieres()
    pieces = chambre(m)
    pieces['voile'] = voile(pieces, armature, corps, tous, m['voile'])
    if '--essai' in sys.argv:  # .blend de travail, pour regarder dans Blender
        bpy.ops.wm.save_as_mainfile(filepath=sys.argv[sys.argv.index('--essai') + 1])
    animer_pieces(pieces, tous, mains)
    armature.animation_data.action = None
    for p in armature.pose.bones:
        p.rotation_quaternion = (1, 0, 0, 0)
    # Seules les actions du corps doivent partir avec lui
    poids_corps = exporter(REGLAGES['personnage']['fichier'], [armature, corps], 'ACTIONS')
    poids_chambre = exporter(C['fichier'], list(pieces.values()), 'NLA_TRACKS')
    ecrire_formes(os.path.join(humains.SORTIE, C['fichier']), tous)
    meta = {
        'photographe': {'fichier': f"modeles/{REGLAGES['personnage']['fichier']}", 'poids': poids_corps, 'triangles': triangles(corps, {}),
                        'hauteur': round(max(v.co.z for v in corps.data.vertices), 3)},
        'chambre': {'fichier': f"modeles/{C['fichier']}", 'poids': poids_chambre,
                    'triangles': {n: sum(triangles(o, {}).values()) for n, o in pieces.items()},
                    'formes': [k.name for k in pieces['voile'].data.shape_keys.key_blocks],
                    'objectif': jeu(V((0, BOUT, AXE))), 'depoli': jeu(V((0, GLACE, AXE))), 'course': COURSE},
        'gestes': {n: {'duree': g['duree'], 'place': jeu(g['place']), 'coiffe': g['coiffe'], 'pieces': montrees(g), 'poignets': angles[n]} for n, g in tous.items()},
    }
    with open(METADONNEES, 'w', encoding='utf-8') as f:
        json.dump(meta, f, ensure_ascii=False, indent=2, sort_keys=True)
        f.write('\n')
    for n in ('photographe', 'chambre'):
        print(f"{meta[n]['fichier']} : {meta[n]['poids']} octets, {sum(meta[n]['triangles'].values())} triangles")


if __name__ == '__main__':
    main()
