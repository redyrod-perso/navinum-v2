"""
Décor du vestibule rendu dans Blender (#264, partie 1/3) : la scène est entièrement décrite par ce script (géométrie et
matières procédurales, aucune ressource téléchargée), reconstruite puis rendue à chaque lancement. Les images sont
placées dans le domaine public (CC0 1.0, voir ../../LICENCE-GRAPHISMES.md).

    blender -b -P outils/blender/vestibule.py        # depuis interactifs/archives-oubliees (Blender 4.2 ou plus)
    python3 outils/blender/assembler.py              # puis : planches de tuiles, optimisation, contrôle du poids

Projection du jeu (README, « Projection ») : tuile au sol 64 × 32, écran.x = (x − y) × 32, écran.y = (x + y) × 16.
Caméra orthographique, inclinée de 60° (losange 2:1), tournée de 135° autour de la verticale. Avec cette rotation,
l'axe x du jeu correspond à l'axe y de Blender et inversement : la face « gauche » d'une tuile (vers +y du jeu) est la
face +x de Blender, la face « droite » (vers +x du jeu) la face +y de Blender. Une tuile occupe [0, 1] × [0, 1].

Sorties (dossier blender/rendus/ du jeu, ignoré par git) : sol-<n>.png (64 × 32) et bloc-<n>.png (64 × 128), aux
indices des tilesets « sol » et « blocs » de la carte ; et blender/vestibule.blend, la scène reconstruite.
"""
import math
import os
import random

import bpy
from mathutils import Vector

ICI = os.path.dirname(os.path.abspath(__file__))
JEU = os.path.normpath(os.path.join(ICI, '..', '..'))
RENDUS = os.path.join(JEU, 'blender', 'rendus')
os.makedirs(RENDUS, exist_ok=True)

PX = 64 / math.sqrt(2)          # pixels par unité du monde, à l'horizontale (diagonale d'une tuile = 64 px)
PZ = PX * math.cos(math.radians(30))  # pixels par unité de hauteur


def hauteur(px):
    """Hauteur dans le monde d'un objet haut de `px` pixels à l'écran."""
    return px / PZ


# --- Palette « Archives 2049 » (la même que generer-graphismes.py) -------------------------------------------------
BOIS = (138, 92, 58)
BOIS_CLAIR = (170, 120, 76)
BOIS_SOMBRE = (96, 62, 40)
PIERRE = (60, 72, 92)
PIERRE_CLAIRE = (86, 100, 124)
PIERRE_SOMBRE = (40, 48, 64)
LAITON = (214, 168, 74)
CYAN = (96, 220, 230)
TAPIS = (126, 40, 52)
TAPIS_BORD = (196, 150, 70)
CONTOUR = (24, 22, 30)
PAPIER = (240, 232, 208)
TERRE_CUITE = (150, 80, 50)
FEUILLE = (60, 128, 70)
LIVRES = [(150, 46, 46), (46, 90, 140), (60, 120, 70), (200, 170, 90), (110, 70, 120), (180, 110, 50), (220, 210, 190)]


def lineaire(c):
    """Couleur sRGB 0-255 → couleur linéaire de Blender (RGBA)."""
    def canal(v):
        v /= 255
        return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4
    return (canal(c[0]), canal(c[1]), canal(c[2]), 1.0)


def assombrir(c, f):
    return tuple(max(0, min(255, int(v * f))) for v in c[:3])


# --- Scène --------------------------------------------------------------------------------------------------------
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = 64
scene.cycles.use_denoising = False
scene.cycles.seed = 264
scene.render.film_transparent = True
scene.render.filter_size = 1.0
scene.view_settings.view_transform = 'Standard'   # les couleurs de la palette telles quelles
scene.view_settings.look = 'None'
scene.render.image_settings.file_format = 'PNG'
scene.render.image_settings.color_mode = 'RGBA'

# Lumière fixe : soleil chaud en haut à gauche (dessus clair, face gauche moyenne, face droite sombre), ciel bleu nuit
monde = bpy.data.worlds.new('ciel')
scene.world = monde
monde.use_nodes = True
fond = monde.node_tree.nodes['Background']
fond.inputs['Color'].default_value = lineaire((70, 86, 120))
fond.inputs['Strength'].default_value = 1.1
soleil = bpy.data.objects.new('soleil', bpy.data.lights.new('soleil', 'SUN'))
soleil.data.energy = 4.2
soleil.data.color = (1.0, 0.94, 0.84)
soleil.data.angle = math.radians(8)
direction = Vector((0.75, 0.25, 1.0)).normalized()        # vers la lumière : plutôt la face +x de Blender
soleil.rotation_euler = direction.to_track_quat('Z', 'Y').to_euler()
scene.collection.objects.link(soleil)

camera = bpy.data.objects.new('camera', bpy.data.cameras.new('camera'))
camera.data.type = 'ORTHO'
camera.data.clip_end = 100
camera.rotation_euler = (math.radians(60), 0, math.radians(135))
scene.collection.objects.link(camera)
scene.camera = camera


def viser(largeur, haut, decalage_px):
    """Cadre la caméra sur le centre de la tuile (au sol), dessiné `decalage_px` pixels sous le centre de l'image."""
    scene.render.resolution_x, scene.render.resolution_y = largeur, haut
    scene.render.resolution_percentage = 100
    camera.data.ortho_scale = max(largeur, haut) / PX
    camera.data.shift_y = decalage_px / max(largeur, haut)
    cible = Vector((0.5, 0.5, 0))
    vers = camera.rotation_euler.to_matrix() @ Vector((0, 0, -1))
    camera.location = cible - vers * 30


# --- Matières procédurales ----------------------------------------------------------------------------------------
_matieres = {}


def matiere(nom, couleur, rugosite=0.75, metal=0.0, emission=0.0, motif=None, couleur2=None, echelle=4.0,
            brique=(0.5, 0.25), plan=False):
    """Principled BSDF ; `motif` : None, 'bruit' (légère variation), 'briques' (pierre jointoyée, ou planches avec
    `brique` = (longueur, largeur)), 'veines' (bois). `plan` : motif posé à plat (sol), sinon assises horizontales."""
    if nom in _matieres:
        return _matieres[nom]
    m = bpy.data.materials.new(nom)
    m.use_nodes = True
    noeuds, liens = m.node_tree.nodes, m.node_tree.links
    p = noeuds['Principled BSDF']
    p.inputs['Roughness'].default_value = rugosite
    p.inputs['Metallic'].default_value = metal
    if emission:
        p.inputs['Emission Color'].default_value = lineaire(couleur)
        p.inputs['Emission Strength'].default_value = emission
    if motif is None:
        p.inputs['Base Color'].default_value = lineaire(couleur)
    else:
        coord = noeuds.new('ShaderNodeTexCoord')
        if motif == 'briques':
            t = noeuds.new('ShaderNodeTexBrick')
            t.inputs['Color1'].default_value = lineaire(couleur)
            t.inputs['Color2'].default_value = lineaire(couleur2 or assombrir(couleur, 0.9))
            t.inputs['Mortar'].default_value = lineaire(assombrir(couleur, 0.7))
            t.inputs['Scale'].default_value = echelle
            t.inputs['Mortar Size'].default_value = 0.02
            t.inputs['Brick Width'].default_value = brique[0]
            t.inputs['Row Height'].default_value = brique[1]
            # Assises horizontales sur les faces verticales : vecteur (x + y, z) ; à plat (sol) : (x, y)
            sep = noeuds.new('ShaderNodeSeparateXYZ')
            som = noeuds.new('ShaderNodeMath')
            som.operation = 'ADD'
            comb = noeuds.new('ShaderNodeCombineXYZ')
            liens.new(coord.outputs['Object'], sep.inputs['Vector'])
            liens.new(sep.outputs['X'], som.inputs[0])
            liens.new(sep.outputs['Y'], som.inputs[1])
            liens.new(som.outputs['Value'], comb.inputs['X'])
            liens.new(sep.outputs['Z'], comb.inputs['Y'])
            liens.new(coord.outputs['Object'] if plan else comb.outputs['Vector'], t.inputs['Vector'])
            liens.new(t.outputs['Color'], p.inputs['Base Color'])
        else:
            t = noeuds.new('ShaderNodeTexWave' if motif == 'veines' else 'ShaderNodeTexNoise')
            t.inputs['Scale'].default_value = echelle
            if motif == 'veines':
                t.inputs['Distortion'].default_value = 4.0
            rampe = noeuds.new('ShaderNodeValToRGB')
            rampe.color_ramp.elements[0].color = lineaire(couleur)
            rampe.color_ramp.elements[1].color = lineaire(couleur2 or assombrir(couleur, 0.82))
            liens.new(coord.outputs['Object'], t.inputs['Vector'])
            liens.new(t.outputs['Fac'], rampe.inputs['Fac'])
            liens.new(rampe.outputs['Color'], p.inputs['Base Color'])
    _matieres[nom] = m
    return m


M = {
    'pierre': lambda: matiere('pierre', PIERRE, 0.9, motif='briques', couleur2=assombrir(PIERRE, 0.92), echelle=1.0),
    'pierre_claire': lambda: matiere('pierre_claire', PIERRE_CLAIRE, 0.9, motif='bruit', echelle=6),
    'pierre_sombre': lambda: matiere('pierre_sombre', PIERRE_SOMBRE, 0.9, motif='bruit', echelle=6),
    'bois': lambda: matiere('bois', BOIS, 0.6, motif='veines', couleur2=BOIS_SOMBRE, echelle=3),
    'bois_clair': lambda: matiere('bois_clair', BOIS_CLAIR, 0.6, motif='veines', couleur2=BOIS, echelle=3),
    'bois_sombre': lambda: matiere('bois_sombre', BOIS_SOMBRE, 0.7),
    'laiton': lambda: matiere('laiton', LAITON, 0.35, metal=0.9),
    'cyan': lambda: matiere('cyan', CYAN, 0.3, emission=3.0),
    'noir': lambda: matiere('noir', (18, 20, 30), 0.95),
    'papier': lambda: matiere('papier', PAPIER, 0.9),
    'terre': lambda: matiere('terre', TERRE_CUITE, 0.8),
    'feuille': lambda: matiere('feuille', FEUILLE, 0.6, motif='bruit', couleur2=(40, 100, 60), echelle=8),
    'caisse': lambda: matiere('caisse', (160, 120, 70), 0.7, motif='briques', couleur2=(150, 110, 64), echelle=1.0,
                              brique=(2.0, 0.12)),
}


# --- Géométrie ----------------------------------------------------------------------------------------------------
def collection(nom):
    c = bpy.data.collections.new(nom)
    scene.collection.children.link(c)
    return c


def boite(c, nom, x0, y0, z0, x1, y1, z1, mat, biseau=0.0):
    """Pavé [x0, x1] × [y0, y1] × [z0, z1] (coordonnées de Blender)."""
    bpy.ops.mesh.primitive_cube_add(size=1, location=((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2))
    o = bpy.context.object
    o.name = nom
    o.scale = (x1 - x0, y1 - y0, z1 - z0)
    bpy.ops.object.transform_apply(scale=True)
    if biseau:
        mod = o.modifiers.new('biseau', 'BEVEL')
        mod.width = biseau
        mod.segments = 2
    o.data.materials.append(M[mat]())
    for coll in o.users_collection:
        coll.objects.unlink(o)
    c.objects.link(o)
    return o


def cylindre(c, nom, x, y, z0, z1, r0, r1, mat, cotes=24):
    bpy.ops.mesh.primitive_cone_add(vertices=cotes, radius1=r0, radius2=r1, depth=z1 - z0, location=(x, y, (z0 + z1) / 2))
    o = bpy.context.object
    o.name = nom
    bpy.ops.object.shade_smooth()
    o.data.materials.append(M[mat]())
    for coll in o.users_collection:
        coll.objects.unlink(o)
    c.objects.link(o)
    return o


def lisser(o):
    mod = o.modifiers.new('biseau', 'BEVEL')
    mod.width = 0.02
    mod.segments = 2


# --- Tuiles hautes (indices du tileset « blocs ») -------------------------------------------------------------------
H_MUR = hauteur(96)
INCLINAISON = 12   # pupitre : plateau penché vers le spectateur (degrés)


def mur(c, face):
    """Mur de pierre du fond : socle, bandeau clair en haut, veine cyan sur la face `face` (« gauche », « droite » ou
    aucune)."""
    # Pièces empilées sans faces communes (Cycles rend noire une face coplanaire à une autre)
    boite(c, 'socle', 0, 0, 0, 1, 1, 0.12, 'pierre_sombre')
    boite(c, 'mur', 0, 0, 0.12, 1, 1, H_MUR - 0.08, 'pierre')
    boite(c, 'bandeau', 0, 0, H_MUR - 0.08, 1, 1, H_MUR, 'pierre_claire')
    z = hauteur(30)
    if face == 'gauche':
        boite(c, 'veine', 1.0, 0.1, z, 1.02, 0.9, z + 0.05, 'cyan')
    elif face == 'droite':
        boite(c, 'veine', 0.1, 1.0, z, 0.9, 1.02, z + 0.05, 'cyan')


def porte(c, face):
    """Mur percé d'une porte : chambranle de laiton, ouverture sombre, linteau éclairé en cyan."""
    mur(c, 'aucune')
    h = hauteur(62)
    if face == 'gauche':
        boite(c, 'chambranle', 1.0, 0.18, 0, 1.03, 0.82, h + 0.08, 'laiton')
        boite(c, 'ouverture', 1.03, 0.26, 0.04, 1.035, 0.74, h, 'noir')
        boite(c, 'linteau', 1.03, 0.26, h - 0.05, 1.04, 0.74, h, 'cyan')
    else:
        boite(c, 'chambranle', 0.18, 1.0, 0, 0.82, 1.03, h + 0.08, 'laiton')
        boite(c, 'ouverture', 0.26, 1.03, 0.04, 0.74, 1.035, h, 'noir')
        boite(c, 'linteau', 0.26, 1.03, h - 0.05, 0.74, 1.04, h, 'cyan')


def etagere(c):
    """Étagère d'archives : caisson de bois, trois rayons de livres sur les deux faces visibles."""
    h = hauteur(80)
    boite(c, 'fond', 0.02, 0.02, 0, 0.8, 0.8, h - 0.06, 'bois_sombre')
    boite(c, 'dessus', 0.0, 0.0, h - 0.06, 0.98, 0.98, h, 'bois_clair')
    for x, y in ((0.92, 0.0), (0.0, 0.92), (0.92, 0.92)):
        boite(c, 'montant', x, y, 0, x + 0.06, y + 0.06, h - 0.06, 'bois')
    rnd = random.Random(3)
    niveaux = [0.06, h / 3 + 0.02, 2 * h / 3 - 0.02]
    for n, z0 in enumerate(niveaux):
        boite(c, 'rayon', 0.0, 0.0, z0 - 0.05, 0.98, 0.98, z0, 'bois')
        for face in ('gauche', 'droite'):
            u = 0.06
            while u < 0.86:
                du = rnd.uniform(0.06, 0.11)
                haut = rnd.uniform(0.38, 0.55)
                nom = f'livre-{n}-{face}-{u:.2f}'
                teinte = rnd.choice(LIVRES)
                mat = matiere(f'livre-{teinte}', teinte, 0.7)
                M[f'livre-{teinte}'] = lambda m=mat: m
                if face == 'gauche':
                    boite(c, nom, 0.8, u, z0, 0.95, min(0.9, u + du), z0 + haut, f'livre-{teinte}')
                else:
                    boite(c, nom, u, 0.8, z0, min(0.9, u + du), 0.95, z0 + haut, f'livre-{teinte}')
                u += du + 0.01


def colonne(c):
    """Colonne de pierre : base, fût cannelé, chapiteau, anneau cyan."""
    h = hauteur(90)
    cylindre(c, 'base', 0.5, 0.5, 0, 0.16, 0.44, 0.4, 'pierre_sombre', 32)
    fut = cylindre(c, 'fut', 0.5, 0.5, 0.16, h - 0.2, 0.31, 0.28, 'pierre_claire', 16)
    fut.data.polygons.foreach_set('use_smooth', [False] * len(fut.data.polygons))  # cannelures : facettes visibles
    boite(c, 'chapiteau', 0.12, 0.12, h - 0.2, 0.88, 0.88, h, 'pierre_claire', biseau=0.02)
    cylindre(c, 'anneau', 0.5, 0.5, h * 0.5, h * 0.5 + 0.05, 0.3, 0.3, 'cyan', 32)


def caisses(c):
    """Deux caisses de bois empilées, la petite tournée."""
    h = hauteur(26)
    boite(c, 'caisse', 0.06, 0.06, 0, 0.94, 0.94, h, 'caisse', biseau=0.02)
    petite = boite(c, 'petite', -0.27, -0.27, 0, 0.27, 0.27, 0.5, 'caisse', biseau=0.02)
    petite.location = (0.5, 0.48, h)
    petite.rotation_euler = (0, 0, math.radians(18))
    for z in (0.08, h - 0.1):
        boite(c, 'cerclage', 0.055, 0.055, z, 0.945, 0.945, z + 0.04, 'bois_sombre')


def plante(c):
    """Plante en pot : pot de terre cuite, feuillage en touffes."""
    cylindre(c, 'pot', 0.5, 0.5, 0, 0.5, 0.2, 0.26, 'terre', 24)
    cylindre(c, 'bord', 0.5, 0.5, 0.46, 0.54, 0.28, 0.28, 'terre', 24)
    rnd = random.Random(11)
    for k in range(16):
        a = rnd.uniform(0, 2 * math.pi)
        r = rnd.uniform(0.0, 0.26)
        z = rnd.uniform(0.75, 1.6)
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=rnd.uniform(0.12, 0.2),
                                              location=(0.5 + r * math.cos(a), 0.5 + r * math.sin(a), z))
        o = bpy.context.object
        o.name = f'feuilles-{k}'
        o.scale = (1, 1, 0.7)
        o.data.materials.append(M['feuille']())
        for coll in o.users_collection:
            coll.objects.unlink(o)
        c.objects.link(o)
    boite(c, 'tige', 0.48, 0.48, 0.5, 0.52, 0.52, 1.2, 'bois_sombre')


def muret(c):
    """Rebord bas de l'avant de la salle (ne cache jamais le personnage)."""
    boite(c, 'muret', 0, 0, 0, 1, 1, hauteur(14) - 0.05, 'pierre')
    boite(c, 'chaperon', 0, 0, hauteur(14) - 0.05, 1, 1, hauteur(14), 'pierre_claire')


def pupitre(c):
    """Pupitre de l'archiviste : pied, plateau incliné, registre ouvert, plume de laiton."""
    boite(c, 'pied-base', 0.28, 0.28, 0, 0.72, 0.72, 0.06, 'bois_sombre', biseau=0.01)
    boite(c, 'pied', 0.44, 0.44, 0.06, 0.56, 0.56, 0.95, 'bois')
    plateau = boite(c, 'plateau', -0.3, -0.4, -0.03, 0.3, 0.4, 0.03, 'bois_clair', biseau=0.01)
    plateau.location = (0.5, 0.5, 1.0)
    plateau.rotation_euler = (0, math.radians(INCLINAISON), math.radians(45))
    for k, (dy, teinte) in enumerate(((-0.17, 'papier'), (0.17, 'papier'))):
        page = boite(c, f'page-{k}', -0.24, -0.15, 0.0, 0.24, 0.15, 0.02, teinte)
        page.parent = plateau
        page.location = (0, dy, 0.03)
        page.rotation_euler = (math.radians(6 if dy < 0 else -6), 0, 0)
    plume = cylindre(c, 'plume', 0.5, 0.5, 0, 0.32, 0.012, 0.004, 'laiton', 8)
    plume.location = (0.58, 0.42, 1.18)
    plume.rotation_euler = (math.radians(35), 0, math.radians(30))


# Tuiles hautes rendues, à leur indice dans le tileset « blocs » (les autres indices, absents du vestibule, gardent le
# dessin du prototype : voir assembler.py)
BLOCS = {
    0: lambda c: mur(c, 'gauche'),
    1: lambda c: mur(c, 'droite'),
    2: etagere,
    4: colonne,
    5: caisses,
    6: plante,
    7: muret,
    8: pupitre,
    11: lambda c: porte(c, 'gauche'),
}


# --- Sol (tileset « sol ») : parquet, parquet clair, tapis, dalle -------------------------------------------------
def sol(c, indice):
    if indice in (0, 1):
        base = BOIS if indice == 0 else BOIS_CLAIR
        mat = matiere(f'parquet-{indice}', base, 0.55, motif='briques', couleur2=assombrir(base, 0.9), echelle=1.0,
                      brique=(0.75, 0.25), plan=True)
        M[f'parquet-{indice}'] = lambda m=mat: m
        boite(c, 'parquet', 0, 0, -0.05, 1, 1, 0, f'parquet-{indice}')
    else:
        mat = matiere('dalle', PIERRE_CLAIRE, 0.85, motif='briques', couleur2=assombrir(PIERRE_CLAIRE, 0.95), echelle=1.0,
                      brique=(0.5, 0.5), plan=True)
        M['dalle'] = lambda m=mat: m
        boite(c, 'dalle', 0, 0, -0.05, 1, 1, 0, 'dalle')


M['tapis'] = lambda: matiere('tapis', TAPIS, 0.95)
M['tapis_bord'] = lambda: matiere('tapis_bord', TAPIS_BORD, 0.6)


def tapis(c):
    boite(c, 'tapis', 0, 0, -0.05, 1, 1, 0, 'tapis')
    # Galon doré à 0,1 du bord (le tapis se prolonge d'une tuile à l'autre : un liseré par tuile, comme le prototype)
    for x0, y0, x1, y1 in ((0.1, 0.1, 0.9, 0.13), (0.1, 0.87, 0.9, 0.9), (0.1, 0.1, 0.13, 0.9), (0.87, 0.1, 0.9, 0.9)):
        boite(c, 'galon', x0, y0, 0, x1, y1, 0.004, 'tapis_bord')
    motif = boite(c, 'motif', -0.12, -0.12, 0, 0.12, 0.12, 0.004, 'tapis_bord')
    motif.location = (0.5, 0.5, 0)


SOLS = {0: lambda c: sol(c, 0), 1: lambda c: sol(c, 1), 2: tapis, 3: lambda c: sol(c, 3)}


# --- Rendu --------------------------------------------------------------------------------------------------------
def rendre(tuiles, prefixe, largeur, haut, decalage):
    collections = {}
    for indice, construire in tuiles.items():
        c = collection(f'{prefixe}-{indice}')
        construire(c)
        collections[indice] = c
    viser(largeur, haut, decalage)
    for indice, c in collections.items():
        for autre in collections.values():
            autre.hide_render = autre is not c
        scene.render.filepath = os.path.join(RENDUS, f'{prefixe}-{indice}.png')
        bpy.ops.render.render(write_still=True)
    for c in collections.values():
        c.hide_render = True


rendre(SOLS, 'sol', 64, 32, 0)
rendre(BLOCS, 'bloc', 64, 128, 48)   # centre de la tuile : 16 px au-dessus du bas de l'image

for c in bpy.data.collections:
    c.hide_render = False
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(JEU, 'blender', 'vestibule.blend'))
