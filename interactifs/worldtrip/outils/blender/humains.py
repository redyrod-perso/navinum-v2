"""
Humains réalistes de WorldTrip (#519), générés par MakeHuman / MPFB dans Blender, depuis des réglages versionnés.

    blender -b -P outils/blender/humains.py                 # depuis interactifs/worldtrip : tous les personnages
    blender -b -P outils/blender/humains.py -- personnage   # un seul (clé de outils/blender/humains.json)

→ ressources/modeles/<fichier>.glb (hors Git, publié par bin/publier-ressources) et src/personnages.json (versionné :
animations, foulées, triangles, matières, lus par le jeu et par les tests).

Prérequis (README du jeu, « Humains réalistes ») : l'extension MPFB de Blender et le pack de ressources CC0
« makehuman_system_assets » dans son dossier de données ; les captures de mouvement CMU dans outils/mocap/cmu/.

- Corps : maillage simplifié MakeHuman (proxy) déformé par le squelette « game_engine » de MPFB (53 os) ; vêtements,
  cheveux, sourcils et chaussures ajustés par MPFB puis allégés (budget de triangles des réglages).
- Matières **neutres** (aucun éclairage cuit, pas de carte d'occlusion) : la lumière du jeu les éclaire. Noms repris
  du personnage précédent (outils/blender/personnage.py), que le jeu teinte : `peau`, `cheveux`, `vetement`,
  `pantalon`, `chaussures`, `yeux`, `sourcils`, `sac`, `ombre-personnage` et les accessoires de 1880 (`chapeau`,
  `casquette`, `foulard`, `tablier`), cachés par le jeu sauf sur les PNJ qui les portent. Une texture « détail » est
  la texture MakeHuman divisée par sa couleur moyenne (moyenne ramenée à 80 % de gris) : la couleur vient du facteur de
  la matière, que le jeu change (avatar, apparences) sans perdre le grain de la peau ou du tissu.
- Animations glTF : `repos` et `interaction` posées ici ; `marche` et `course` reciblées depuis la base CMU
  (outils/blender/mocap.py), en boucle propre, sans avancer : le jeu règle leur vitesse sur celle du personnage
  (foulée / durée dans src/personnages.json), les pieds ne glissent pas.
- Ombre peinte (disque sous les pieds) gardée pour les crans sans ombres portées.
"""
import json
import math
import os
import sys

import addon_utils
import bmesh
import bpy
import numpy as np
from mathutils import Vector

ICI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, ICI)
import mocap  # noqa: E402

JEU = os.path.dirname(os.path.dirname(ICI))
SORTIE = os.path.join(JEU, 'ressources', 'modeles')
METADONNEES = os.path.join(JEU, 'src', 'personnages.json')
CAPTURES = os.path.join(JEU, 'outils', 'mocap', 'cmu')
IPS = 30  # images par seconde des animations

addon_utils.enable('bl_ext.blender_org.mpfb', default_set=True)
from bl_ext.blender_org.mpfb.services.humanservice import HumanService  # noqa: E402
from bl_ext.blender_org.mpfb.services.locationservice import LocationService  # noqa: E402
from bl_ext.blender_org.mpfb.services.clothesservice import ClothesService  # noqa: E402
from bl_ext.blender_org.mpfb.services.targetservice import TargetService  # noqa: E402

DONNEES = LocationService.get_user_data()
REGLAGES = json.load(open(os.path.join(ICI, 'humains.json'), encoding='utf-8'))

# Squelette CMU → squelette « game_engine » de MPFB (les mains suivent l'avant-bras : celles de la capture s'ouvrent en
# griffe sur ce squelette)
CORRESPONDANCE = {
    'pelvis': 'root', 'spine_01': 'lowerback', 'spine_02': 'upperback', 'spine_03': 'thorax', 'neck_01': 'lowerneck',
    'head': 'head', 'clavicle_l': 'lclavicle', 'upperarm_l': 'lhumerus', 'lowerarm_l': 'lradius',
    'clavicle_r': 'rclavicle', 'upperarm_r': 'rhumerus', 'lowerarm_r': 'rradius',
    'thigh_l': 'lfemur', 'calf_l': 'ltibia', 'foot_l': 'lfoot', 'ball_l': 'ltoes',
    'thigh_r': 'rfemur', 'calf_r': 'rtibia', 'foot_r': 'rfoot', 'ball_r': 'rtoes',
}


# --- Outils -----------------------------------------------------------------------------------------------------------

def lineaire(rgb):
    return tuple(((c / 255) / 12.92 if c / 255 <= 0.04045 else ((c / 255 + 0.055) / 1.055) ** 2.4) for c in rgb) + (1.0,)


def chemin(relatif):
    return os.path.join(DONNEES, relatif)


def triangles(obj):
    return sum(len(p.vertices) - 2 for p in obj.data.polygons)


def figer(obj, budget=None):
    """Applique masques et allègement (Decimate) en gardant les poids des os ; le squelette reste en modificateur."""
    armature = next((m for m in obj.modifiers if m.type == 'ARMATURE'), None)
    if armature:
        armature.show_viewport = False
    if budget and triangles(obj) > budget:
        dec = obj.modifiers.new('alleger', 'DECIMATE')
        dec.ratio = budget / triangles(obj)
    dg = bpy.context.evaluated_depsgraph_get()
    donnees = bpy.data.meshes.new_from_object(obj.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
    if obj.data.shape_keys:
        obj.shape_key_clear()
    obj.data = donnees
    for m in list(obj.modifiers):
        if m.type != 'ARMATURE':
            obj.modifiers.remove(m)
    if armature:
        armature.show_viewport = True
    for p in obj.data.polygons:
        p.use_smooth = True
    return obj


def image_detail(source, taille, nom, alpha=False, gris=False, seuil=0.5):
    """
    Texture « détail » : la texture source réduite, divisée par sa couleur moyenne (moyenne → 80 % de gris), pour que
    la couleur vienne du facteur de la matière. `alpha` : garde la transparence (cheveux, sourcils), PNG ; sinon JPEG.
    `seuil` : transparence à partir de laquelle un texel est plein (plus bas : sourcils fins plus fournis).
    `gris` (cheveux) : seulement la luminosité, contraste adouci (0,8 ± 60 % de l'écart à la moyenne, entre 0,35 et 1) :
    une texture teinte ou en dégradé (pointes rouges de `long01`) ne colore plus des cheveux que l'avatar veut blonds.
    """
    img = bpy.data.images.load(source)
    img.scale(taille, taille)
    px = np.array(img.pixels[:], dtype=np.float32).reshape(taille, taille, 4)
    pleins = px[..., 3] > seuil if alpha else np.ones(px.shape[:2], bool)
    moyenne = px[pleins][:, :3].mean(axis=0)
    if gris:
        lum = px[..., :3] @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
        px[..., :3] = np.clip(0.8 + 0.6 * (lum / max(float(lum[pleins].mean()), 1e-3) - 1), 0.35, 1)[..., None]
    else:
        px[..., :3] = np.clip(px[..., :3] / np.maximum(moyenne, 1e-3) * 0.8, 0, 1)
    if alpha:
        # Poids (#519, partie 3) : transparence tout ou rien (le jeu la coupe à 50 % de toute façon), texels
        # transparents unis et couleurs sur 16 niveaux : le PNG se compresse plusieurs fois mieux, rendu identique
        px[..., 3] = pleins
        px[~pleins, :3] = 0.8
        px[..., :3] = np.round(px[..., :3] * 15) / 15
    else:
        px[..., 3] = 1
    sortie = bpy.data.images.new(nom, taille, taille, alpha=alpha)
    sortie.pixels[:] = px.ravel()
    sortie.file_format = 'PNG' if alpha else 'JPEG'
    sortie.pack()
    bpy.data.images.remove(img)
    return sortie


def image_brute(source, taille, nom, couleur=True):
    """Texture source réduite telle quelle (yeux, cartes de normales : `couleur=False`)."""
    img = bpy.data.images.load(source)
    img.scale(taille, taille)
    sortie = bpy.data.images.new(nom, taille, taille, alpha=False, is_data=not couleur)
    sortie.pixels[:] = img.pixels[:]
    if not couleur:
        sortie.colorspace_settings.name = 'Non-Color'
    sortie.file_format = 'JPEG'
    sortie.pack()
    bpy.data.images.remove(img)
    return sortie


def matiere(nom, couleur, *, detail=None, normale=None, rugosite=0.8, masque=False):
    """
    Matière PBR neutre : couleur (facteur, sRGB), texture détail multipliée, carte de normales ; `masque` : transparence
    coupée à 50 % (alphaMode MASK de glTF). Ni métal, ni émission, ni occlusion.
    """
    m = bpy.data.materials.new(nom)
    m.use_nodes = True
    n = m.node_tree.nodes
    liens = m.node_tree.links
    bsdf = n.get('Principled BSDF')
    bsdf.inputs['Roughness'].default_value = rugosite
    bsdf.inputs['Metallic'].default_value = 0.0
    if detail is not None:
        tex = n.new('ShaderNodeTexImage')
        tex.image = detail
        mult = n.new('ShaderNodeMix')
        mult.data_type = 'RGBA'
        mult.blend_type = 'MULTIPLY'
        mult.inputs['Factor'].default_value = 1.0
        liens.new(tex.outputs['Color'], mult.inputs[6])
        mult.inputs[7].default_value = lineaire(couleur)
        liens.new(mult.outputs[2], bsdf.inputs['Base Color'])
        if masque:
            arrondi = n.new('ShaderNodeMath')
            arrondi.operation = 'ROUND'
            liens.new(tex.outputs['Alpha'], arrondi.inputs[0])
            liens.new(arrondi.outputs[0], bsdf.inputs['Alpha'])
    else:
        bsdf.inputs['Base Color'].default_value = lineaire(couleur)
    if normale is not None:
        tex = n.new('ShaderNodeTexImage')
        tex.image = normale
        carte = n.new('ShaderNodeNormalMap')
        liens.new(tex.outputs['Color'], carte.inputs['Color'])
        liens.new(carte.outputs['Normal'], bsdf.inputs['Normal'])
    return m


def mettre(obj, mat):
    obj.data.materials.clear()
    obj.data.materials.append(mat)


def texture_de(mhmat, cle):
    """Fichier de texture `cle` (diffuseTexture, normalmapTexture…) d'un .mhmat, ou None."""
    dossier = os.path.dirname(mhmat)
    for ligne in open(mhmat, encoding='utf-8', errors='replace'):
        mots = ligne.split()
        if len(mots) >= 2 and mots[0] == cle:
            f = os.path.join(dossier, mots[1])
            return f if os.path.exists(f) else None
    return None


def mhmat_de(mhclo):
    dossier = os.path.dirname(mhclo)
    for ligne in open(mhclo, encoding='utf-8', errors='replace'):
        mots = ligne.split()
        if len(mots) >= 2 and mots[0] == 'material':
            return os.path.normpath(os.path.join(dossier, mots[1]))
    return os.path.splitext(mhclo)[0] + '.mhmat'


def separer_par_couleur(obj, pieces, diffuse):
    """Coupe le costume en pièces (`vetement`, `pantalon`…) : couleur de la texture au centre UV de chaque face, la plus
    proche d'un des `repere` de chaque pièce (une couleur ou une liste). Rend { pièce: objet }."""
    img = bpy.data.images.load(diffuse)
    l, h = img.size
    px = np.array(img.pixels[:], dtype=np.float32).reshape(h, l, 4)
    uv = obj.data.uv_layers.active.data
    reperes = {nom: np.array(p['repere'], dtype=float).reshape(-1, 3) / 255 for nom, p in pieces.items()}
    noms = list(pieces)
    choix = []
    for poly in obj.data.polygons:
        u = sum(uv[i].uv.x for i in poly.loop_indices) / poly.loop_total
        v = sum(uv[i].uv.y for i in poly.loop_indices) / poly.loop_total
        c = px[min(h - 1, max(0, int(v * h))), min(l - 1, max(0, int(u * l))), :3]
        choix.append(min(noms, key=lambda nom: float(((reperes[nom] - c) ** 2).sum(axis=1).min())))
    bpy.data.images.remove(img)
    # Vote par îlot UV (une pièce du patron : manche, jambe…) : toutes ses faces vont à la pièce de la majorité, si bien
    # qu'un motif imprimé (logo) ou un jean délavé ne fait pas changer des faces de pièce
    parent = list(range(len(obj.data.polygons)))

    def racine(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i
    par_arete = {}
    for poly in obj.data.polygons:
        for li in poly.loop_indices:
            boucle = obj.data.loops[li]
            arete = obj.data.edges[boucle.edge_index]
            # Côté de l'arête dans les UV de cette face : deux faces ne sont du même îlot que si leurs UV se touchent
            a, b = arete.vertices
            uv_de = {obj.data.loops[k].vertex_index: tuple(round(x, 5) for x in uv[k].uv) for k in poly.loop_indices}
            cle = (min(a, b), max(a, b), uv_de[min(a, b)], uv_de[max(a, b)])
            par_arete.setdefault(cle, []).append(poly.index)
    for faces in par_arete.values():
        for f in faces[1:]:
            parent[racine(f)] = racine(faces[0])
    votes = {}
    for i, nom in enumerate(choix):
        votes.setdefault(racine(i), {}).setdefault(nom, 0)
        votes[racine(i)][nom] += obj.data.polygons[i].area
    choix = [max(votes[racine(i)].items(), key=lambda kv: kv[1])[0] for i in range(len(choix))]
    resultat = {}
    for nom in noms:
        copie = obj.copy()
        copie.data = obj.data.copy()
        bpy.context.scene.collection.objects.link(copie)
        bm = bmesh.new()
        bm.from_mesh(copie.data)
        bm.faces.ensure_lookup_table()
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if choix[f.index] != nom], context='FACES')
        bm.to_mesh(copie.data)
        bm.free()
        copie.name = nom
        resultat[nom] = copie
    bpy.data.objects.remove(obj)
    return resultat


def coquille(source, garder, epaisseur, nom):
    """Copie des faces de `source` retenues par `garder(centre, normale)`, gonflées de `epaisseur` m le long des
    normales : foulard ou calotte de casquette (sur la tête), tablier (sur le costume). Poids des os copiés."""
    copie = source.copy()
    copie.data = source.data.copy()
    bpy.context.scene.collection.objects.link(copie)
    bm = bmesh.new()
    bm.from_mesh(copie.data)
    bm.normal_update()
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if not garder(f.calc_center_median(), f.normal)], context='FACES')
    for v in bm.verts:
        v.co += v.normal * epaisseur
    bm.to_mesh(copie.data)
    bm.free()
    copie.name = nom
    return copie


def anneau(bm, centre, rayon, epaisseur, n=14, m=4):
    """Tore de `rayon` m (tube de `epaisseur` m) dans le plan XZ (face à l'axe Y), autour de `centre`."""
    grille = [[bm.verts.new(centre + Vector(((rayon + epaisseur * math.cos(b)) * math.cos(a), epaisseur * math.sin(b),
                                              (rayon + epaisseur * math.cos(b)) * math.sin(a))))
               for b in (2 * math.pi * j / m for j in range(m))] for a in (2 * math.pi * i / n for i in range(n))]
    for i in range(n):
        for j in range(m):
            bm.faces.new((grille[i][j], grille[(i + 1) % n][j], grille[(i + 1) % n][(j + 1) % m], grille[i][(j + 1) % m]))


def barre(bm, a, b, epaisseur):
    """Boîte fine de `a` à `b` (branches et pont des lunettes)."""
    milieu, d = (a + b) / 2, b - a
    res = bmesh.ops.create_cube(bm, size=1)
    for v in res['verts']:
        v.co = Vector((v.co.x * (abs(d.x) + epaisseur), v.co.y * (abs(d.y) + epaisseur), v.co.z * epaisseur)) + milieu


def lunettes(yeux, armature, r):
    """Monture ronde et verres devant les yeux (centres lus sur le maillage des yeux), branches jusqu'aux oreilles."""
    cotes = []
    for signe in (-1, 1):
        vs = [v.co for v in yeux.data.vertices if v.co.x * signe > 0]
        centre = sum(vs, Vector()) / len(vs)
        devant = min(v.y for v in vs)
        cotes.append(Vector((centre.x, devant - r.get('avance', 0.012), centre.z)))
    rayon = r.get('rayon', 0.021)
    bm = bmesh.new()
    for c in cotes:
        anneau(bm, c, rayon, 0.0022)
        x = c.x + math.copysign(rayon, c.x)
        barre(bm, Vector((x, c.y, c.z)), Vector((x * 1.12, c.y + 0.1, c.z + 0.004)), 0.004)
    barre(bm, Vector((cotes[0].x + rayon, cotes[0].y, cotes[0].z + 0.006)), Vector((cotes[1].x - rayon, cotes[1].y, cotes[1].z + 0.006)), 0.004)
    monture = objet_rigide('lunettes', bm, 'head', armature)
    monture.data.materials.append(matiere('lunettes', r.get('couleur', [28, 28, 32]), rugosite=0.4))
    bm = bmesh.new()
    for c in cotes:
        disque = bmesh.ops.create_circle(bm, cap_ends=True, segments=14, radius=rayon)
        for v in disque['verts']:
            v.co = Vector((v.co.x, 0, v.co.y)) + c + Vector((0, 0.001, 0))
    verres = objet_rigide('verres', bm, 'head', armature)
    verres.data.materials.append(matiere('verres', r.get('verres', [24, 28, 34]), rugosite=0.15))


def objet_rigide(nom, bm, os_, armature):
    """Maillage `bm` attaché à un seul os (poids 1)."""
    donnees = bpy.data.meshes.new(nom)
    bm.to_mesh(donnees)
    bm.free()
    obj = bpy.data.objects.new(nom, donnees)
    bpy.context.scene.collection.objects.link(obj)
    obj.vertex_groups.new(name=os_).add(range(len(donnees.vertices)), 1.0, 'REPLACE')
    obj.parent = armature
    obj.modifiers.new('squelette', 'ARMATURE').object = armature
    return obj


PREFIXE_FORME = 'forme:'  # attributs des sommets : déplacement de chaque forme de visage


def noter_formes(base, objets, formes, traits=None):
    """
    Formes de visage (#653) : chaque forme { cible MakeHuman: poids } est appliquée au corps de base, les `objets` (peau,
    yeux, cheveux, dents…) y sont réajustés, et leur déplacement est gardé dans un attribut des sommets (`forme:<nom>`),
    qui survit à l'allègement et à l'assemblage ; le corps revient ensuite à sa forme neutre. L'appelant en fait des
    formes glTF (`morph targets`). `traits` { cible: poids } : retouches gardées dans la forme neutre.
    """
    def positions(o):
        co = np.empty(len(o.data.vertices) * 3, dtype=np.float32)
        o.data.vertices.foreach_get('co', co)
        return co

    def ajuster():
        for o in objets:
            ClothesService.fit_clothes_to_human(o, base, set_parent=False)

    for i, (cible, poids) in enumerate((traits or {}).items()):
        TargetService.load_target(base, os.path.join(LocationService.get_mpfb_data('targets'), cible + '.target.gz'), weight=poids, name=f'trait{i}')
    ajuster()
    neutres = [positions(o) for o in objets]
    for nom, cibles in formes.items():
        cles_forme = [TargetService.load_target(base, os.path.join(LocationService.get_mpfb_data('targets'), c + '.target.gz'),
                                                weight=1.0, name=f'forme{i}') for i, c in enumerate(cibles)]
        noms = [k.name for k in cles_forme]
        for n, poids in zip(noms, cibles.values()):
            k = base.data.shape_keys.key_blocks[n]
            k.slider_max = max(1.0, poids)
            k.value = poids
        ajuster()
        for o, neutre in zip(objets, neutres):
            attribut = o.data.attributes.new(PREFIXE_FORME + nom, 'FLOAT_VECTOR', 'POINT')
            attribut.data.foreach_set('vector', positions(o) - neutre)
        for n in noms:
            base.shape_key_remove(base.data.shape_keys.key_blocks[n])
    ajuster()


# --- Génération d'un personnage -------------------------------------------------------------------------------------

def generer(cle, r):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    # Côté des textures plafonné (`textures`, px) : PNJ et compagnon, jamais vus en gros plan, à 512
    px = lambda n: min(n, r.get('textures', 1024))  # noqa: E731
    addon_utils.enable('bl_ext.blender_org.mpfb', default_set=True)
    bpy.context.scene.render.fps = IPS
    info = {
        'phenotype': r['phenotype'], 'rig': 'game_engine', 'proxy': r['corps']['proxy'],
        'eyes': r['yeux']['mhclo'], 'eyebrows': r['sourcils']['mhclo'], 'eyelashes': '', 'hair': r['cheveux']['mhclo'],
        'teeth': r.get('dents', {}).get('mhclo', ''), 'tongue': '', 'clothes': [r['costume']['mhclo'], r['chaussures']['mhclo']]
        + ([r['chapeau']['mhclo']] if 'chapeau' in r else []),
        'skin_mhmat': r['corps']['peau'], 'skin_material_type': 'MAKESKIN', 'eyes_material_type': 'MAKESKIN',
        'clothes_material_type': 'MAKESKIN', 'targets': [], 'name': cle,
    }
    reglage = HumanService.get_default_deserialization_settings()
    reglage['subdiv_levels'] = 0
    base = HumanService.deserialize_from_dict(info, reglage)
    for c in r.get('coiffures', {}).values():  # coupes de l'avatar : des cheveux de plus, ajustés au même corps
        HumanService.add_mhclo_asset(chemin(c['mhclo']), base, asset_type='Hair', subdiv_levels=0, material_type='MAKESKIN')
    armature = base.parent
    armature.name = cle
    nom_de = {
        os.path.splitext(os.path.basename(r['corps']['proxy']))[0]: 'peau',
        os.path.splitext(os.path.basename(r['yeux']['mhclo']))[0]: 'yeux',
        os.path.splitext(os.path.basename(r['sourcils']['mhclo']))[0]: 'sourcils',
        os.path.splitext(os.path.basename(r['cheveux']['mhclo']))[0]: 'cheveux',
        os.path.splitext(os.path.basename(r['costume']['mhclo']))[0]: 'costume',
        os.path.splitext(os.path.basename(r['chaussures']['mhclo']))[0]: 'chaussures',
    }
    if 'dents' in r:
        nom_de[os.path.splitext(os.path.basename(r['dents']['mhclo']))[0]] = 'dents'
    if 'chapeau' in r:
        nom_de[os.path.splitext(os.path.basename(r['chapeau']['mhclo']))[0]] = 'chapeau'
    # Coupes de l'avatar (#519, partie 3) : d'autres cheveux MakeHuman ajustés au même corps, une matière chacune
    # (`cheveux_<coupe>`), que le jeu montre selon les réglages de l'avatar ; `cheveux` reste la coupe par défaut
    for nom, c in r.get('coiffures', {}).items():
        nom_de[os.path.splitext(os.path.basename(c['mhclo']))[0]] = nom
    pieces = {}
    for obj in [o for o in bpy.data.objects if o.type == 'MESH']:
        if obj is base:
            continue
        cle_piece = next((v for k, v in nom_de.items() if obj.name.endswith('.' + k) or obj.name == k), None)
        if cle_piece is None:
            bpy.data.objects.remove(obj)
            continue
        pieces[cle_piece] = obj
    if r.get('formes'):
        noter_formes(base, [o for k, o in pieces.items() if k not in ('costume', 'chaussures', 'chapeau')], r['formes'],
                     r.get('traits'))
    bpy.data.objects.remove(base)

    # Allègement et matières
    budget = {'sourcils': r['sourcils'].get('triangles'), 'cheveux': r['cheveux'].get('triangles'),
              'costume': r['costume'].get('triangles'), 'chaussures': r['chaussures'].get('triangles'),
              'chapeau': r.get('chapeau', {}).get('triangles'),
              **{nom: c.get('triangles') for nom, c in r.get('coiffures', {}).items()}}
    for k, obj in pieces.items():
        figer(obj, budget.get(k))
        obj.name = k

    peau = r['corps']
    mettre(pieces['peau'], matiere('peau', peau['couleur'], rugosite=0.6,
                                   detail=image_detail(texture_de(chemin(peau['peau']), 'diffuseTexture'), px(1024), 'peau')))
    mettre(pieces['yeux'], matiere('yeux', [255, 255, 255], rugosite=0.3,
                                   detail=image_brute(chemin(r['yeux']['texture']), r['yeux'].get('taille', 256), 'yeux')))
    if 'dents' in pieces:
        mettre(pieces['dents'], matiere('dents', r['dents'].get('couleur', [255, 255, 255]), rugosite=0.3, detail=image_brute(
            texture_de(mhmat_de(chemin(r['dents']['mhclo'])), 'diffuseTexture'), 256, 'dents')))
    mhmat = mhmat_de(chemin(r['sourcils']['mhclo']))
    mettre(pieces['sourcils'], matiere('sourcils', r['cheveux']['couleur'], rugosite=0.7, masque=True,
                                       detail=image_detail(texture_de(mhmat, 'diffuseTexture'), r['sourcils'].get('taille', 256), 'sourcils', alpha=True,
                                                           gris=r['sourcils'].get('gris', False), seuil=r['sourcils'].get('seuil', 0.5))))
    mhmat = mhmat_de(chemin(r['cheveux']['mhclo']))
    mettre(pieces['cheveux'], matiere('cheveux', r['cheveux']['couleur'], rugosite=0.55, masque=True,
                                      detail=image_detail(texture_de(mhmat, 'diffuseTexture'), px(512), 'cheveux', alpha=True, gris=True)))
    for nom, c in r.get('coiffures', {}).items():
        mhmat = mhmat_de(chemin(c['mhclo']))
        mettre(pieces[nom], matiere(nom, r['cheveux']['couleur'], rugosite=0.55, masque=True,
                                    detail=image_detail(texture_de(mhmat, 'diffuseTexture'), px(512), nom, alpha=True, gris=True)))
    mhmat = mhmat_de(chemin(r['chaussures']['mhclo']))
    normale = texture_de(mhmat, 'normalmapTexture')
    mettre(pieces['chaussures'], matiere('chaussures', r['chaussures']['couleur'], rugosite=0.6,
                                         normale=image_brute(normale, 256, 'chaussures-n', couleur=False) if normale else None))
    if 'chapeau' in pieces:
        mettre(pieces['chapeau'], matiere('chapeau', r['chapeau']['couleur'], rugosite=0.9))
        if r['chapeau'].get('gonfler'):  # les cheveux ne percent pas le chapeau
            for v in pieces['chapeau'].data.vertices:
                v.co += v.normal * r['chapeau']['gonfler']

    mhmat = mhmat_de(chemin(r['costume']['mhclo']))
    diffuse = texture_de(mhmat, 'diffuseTexture')
    normale = texture_de(mhmat, 'normalmapTexture')
    carte = image_brute(normale, px(512), 'costume-n', couleur=False) if normale and 'robe' not in r else None
    detail = image_detail(diffuse, px(1024), 'costume') if any(p.get('detail') for p in r['costume']['pieces'].values()) else None
    morceaux = separer_par_couleur(pieces.pop('costume'), r['costume']['pieces'], diffuse)
    for nom, obj in morceaux.items():
        p = r['costume']['pieces'][nom]
        mettre(obj, matiere(nom, p['couleur'], rugosite=0.85, normale=carte, detail=detail if p.get('detail') else None))
        pieces[nom] = obj

    # Accessoires de 1880 tirés du corps et du costume (une matière chacun, cachés par le jeu sauf sur les PNJ qui les
    # portent) : foulard et calotte de la casquette sur le crâne, tablier sur le devant du costume. Mesures relatives à
    # la taille du personnage (adulte ou enfant).
    corps = pieces['peau']
    zs = [v.co.z for v in corps.data.vertices]
    sommet, bas = max(zs), min(zs)
    h = sommet - bas
    if r.get('accessoires'):
        front = sommet - 0.072 * h  # ligne des sourcils, à peu près
        tete = lambda c, n: c.z > front and not (c.y < -0.06 and c.z < sommet - 0.038 * h)  # noqa: E731
        pieces['foulard'] = coquille(corps, tete, 0.018, 'foulard')
        mettre(pieces['foulard'], matiere('foulard', [196, 72, 52], rugosite=0.9))
        pieces['casquette'] = coquille(corps, lambda c, n: c.z > front + 0.025, 0.014, 'casquette')
        bm = bmesh.new()
        bmesh.ops.create_circle(bm, cap_ends=True, segments=12, radius=0.085)
        for v in bm.verts:
            v.co.y = -abs(v.co.y)  # demi-disque devant
            v.co += Vector((0, -0.075, front + 0.03))
        visiere = objet_rigide('visiere', bm, 'head', armature)
        mettre(pieces['casquette'], matiere('casquette', [30, 35, 50], rugosite=0.9))
        visiere.data.materials.append(pieces['casquette'].data.materials[0])
        taille = bas + h * 0.74
        hanche = bas + h * 0.58
        tablier = lambda c, n: n.y < -0.35 and bas + 0.29 * h < c.z < taille and abs(c.x) < (0.12 if c.z > hanche else 0.19)  # noqa: E731
        mat_tablier = matiere('tablier', [238, 234, 222], rugosite=0.9)
        for k in ('vetement', 'pantalon'):
            mettre(coquille(pieces[k], tablier, 0.012, f'tablier-{k}'), mat_tablier)

    # Robe d'époque (#728, outils/blender/robe.py) : jupe et ses os, tablier, châle, coiffes
    coupe = None
    if r.get('robe'):
        import robe
        coupe = robe.habiller(pieces, armature, r['robe'])

    # Lunettes de l'avatar (#519, partie 3) : monture (`lunettes`) et verres teintés (`verres`, lunettes de soleil),
    # dessinées ici devant les yeux, attachées à la tête ; cachées par le jeu sauf si l'avatar les porte
    if r.get('lunettes'):
        lunettes(pieces['yeux'], armature, r['lunettes'])

    # Sac à dos (le voyageur, Lou), attaché au haut du dos
    if 'sac' in r:
        dos = max(v.co.y for v in corps.data.vertices if bas + 0.68 * h < v.co.z < bas + 0.82 * h)
        l, e, t = r['sac'].get('taille', [0.3, 0.13, 0.36])
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1)
        for v in bm.verts:
            v.co = Vector((v.co.x * l, v.co.y * e, v.co.z * t)) + Vector((0, dos + e / 2 + 0.005, bas + h * 0.73))
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=0.03, segments=2, affect='EDGES')
        sac = objet_rigide('sac', bm, 'spine_03', armature)
        sac.data.materials.append(matiere('sac', r['sac']['couleur'], rugosite=0.85))

    # Ombre peinte sous les pieds (suit la racine)
    bm = bmesh.new()
    bmesh.ops.create_circle(bm, cap_ends=True, segments=16, radius=0.38 * h / 1.7)
    for v in bm.verts:
        v.co.z = 0.006
    ombre = objet_rigide('ombre', bm, 'Root', armature)
    ombre.data.materials.append(matiere(r.get('ombre', 'ombre-personnage'), [180, 157, 120], rugosite=1.0))

    # Un seul maillage déformé par le squelette (une primitive glTF par matière)
    maillages = [o for o in bpy.data.objects if o.type == 'MESH']
    bpy.ops.object.select_all(action='DESELECT')
    for o in maillages:
        o.select_set(True)
    bpy.context.view_layer.objects.active = corps
    bpy.ops.object.join()
    corps = bpy.context.active_object
    corps.name = 'corps'
    for m in list(corps.modifiers):
        if m.type == 'ARMATURE':
            m.object = armature
    tri_par_matiere = {}
    for p in corps.data.polygons:
        nom = corps.data.materials[p.material_index].name
        tri_par_matiere[nom] = tri_par_matiere.get(nom, 0) + len(p.vertices) - 2

    # Version allégée pour la foule vue de loin (même squelette, mêmes matières ; le jeu la montre au-delà d'une
    # distance qui dépend du cran) : sans les yeux ni les sourcils, invisibles de loin
    loin = None
    if r.get('loin'):
        loin = corps.copy()
        loin.data = corps.data.copy()
        bpy.context.scene.collection.objects.link(loin)
        bm = bmesh.new()
        bm.from_mesh(loin.data)
        sans = {i for i, m in enumerate(loin.data.materials) if m.name in ('yeux', 'sourcils')}
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index in sans], context='FACES')
        bm.to_mesh(loin.data)
        bm.free()
        figer(loin, int(sum(tri_par_matiere.values()) * r['loin']))
        loin.name = 'loin'
        loin.parent = armature
        if not any(m.type == 'ARMATURE' for m in loin.modifiers):
            loin.modifiers.new('squelette', 'ARMATURE').object = armature
    tri_loin = triangles(loin) if loin else None

    animations = animer(armature, r.get('gestes', False))
    if coupe:
        robe.animer(armature, coupe, animations, r['robe'].get('pas', 1.0))
        for allure, part in robe.controler(armature, corps, animations).items():
            animations[allure]['traverse'] = part  # tests/personnages.test.js
    return armature, corps, animations, tri_par_matiere, sommet, tri_loin


# --- Animations -----------------------------------------------------------------------------------------------------

def nouvelle_action(armature, nom):
    armature.animation_data_create()
    action = bpy.data.actions.new(nom)
    action.use_fake_user = True
    armature.animation_data.action = action
    for p in armature.pose.bones:
        p.rotation_mode = 'QUATERNION'
        p.rotation_quaternion = (1, 0, 0, 0)
        p.location = (0, 0, 0)
    return action


def cles(armature, image, locales):
    for nom, q in locales.items():
        pb = armature.pose.bones[nom]
        pb.rotation_quaternion = q
        pb.keyframe_insert('rotation_quaternion', frame=image)


def pieds(armature):
    """Hauteur du plus bas des deux pieds (cheville et bout), pose en cours."""
    bpy.context.view_layer.update()
    pb = armature.pose.bones
    return min((armature.matrix_world @ pb[n].head).z for n in ('foot_l', 'foot_r', 'ball_l', 'ball_r'))


def animer(armature, gestes=False):
    """Actions `repos`, `interaction` (posées), `marche` et `course` (captures CMU) ; `gestes` : ceux du compagnon
    (`saut`, `non`, `oui`, `signe`, `danse`, durées de GESTES de src/logique/compagnon.js). Rend leurs métadonnées."""
    meta = {}
    au_repos = pieds(armature)
    bras_bas = {
        'upperarm_l': Vector((0.16, 0.02, -1)), 'lowerarm_l': Vector((0.08, -0.12, -1)),
        'upperarm_r': Vector((-0.16, 0.02, -1)), 'lowerarm_r': Vector((-0.08, -0.12, -1)),
    }

    # Repos : bras le long du corps, souffle (2 s)
    nouvelle_action(armature, 'repos')
    for image, v in ((0, 0), (30, 1), (60, 0)):
        cles(armature, image, mocap.poser(armature, bras_bas, {'spine_03': ('X', -0.025 * v), 'head': ('X', 0.03 * v)}))
    meta['repos'] = {'duree': 2.0}

    # Interaction : main droite tendue vers l'avant (examiner, saluer), petit signe de tête (1 s, une fois)
    nouvelle_action(armature, 'interaction')
    tendu = dict(bras_bas, upperarm_r=Vector((-0.15, -0.85, -0.4)), lowerarm_r=Vector((-0.1, -1, 0.05)))
    for image, pose, tete in ((0, bras_bas, 0), (8, tendu, 0.15), (20, tendu, 0.15), (30, bras_bas, 0)):
        cles(armature, image, mocap.poser(armature, pose, {'head': ('X', tete)}))
    meta['interaction'] = {'duree': 1.0}

    if gestes:
        meta.update(gestes_compagnon(armature, bras_bas))

    # Marche et course : captures CMU reciblées
    for nom, capture in REGLAGES['captures'].items():
        asf = mocap.lire_asf(os.path.join(CAPTURES, capture['asf']))
        images = mocap.lire_amc(os.path.join(CAPTURES, capture['amc']))
        debut, fin, foulee, avant = mocap.cycle(asf, images)
        jambe_src = (asf['os']['lfemur']['longueur'] + asf['os']['ltibia']['longueur']) * asf['unite']
        b = armature.data.bones
        echelle = (b['thigh_l'].length + b['calf_l'].length) / jambe_src
        duree = (fin - debut) / 120
        n = max(8, round(duree * IPS))
        decalage = 0.0
        for _ in range(2):  # 2e passage : pieds posés au sol (le plus bas des pieds à sa hauteur au repos)
            action = nouvelle_action(armature, nom)
            mocap.recibler(armature, asf, images, CORRESPONDANCE, debut, fin, avant, images_cible=n,
                           echelle=echelle, action=action, decalage=decalage)
            plus_bas = min(pieds_a(armature, i) for i in range(n + 1))
            if abs(plus_bas - au_repos) < 0.004:
                break
            bpy.data.actions.remove(action)
            decalage += au_repos - plus_bas
        meta[nom] = {'duree': round(n / IPS, 4), 'foulee': round(foulee * echelle, 4), 'capture': capture['note']}
    armature.animation_data.action = None
    for p in armature.pose.bones:
        p.rotation_quaternion = (1, 0, 0, 0)
        p.location = (0, 0, 0)
    return meta


def gestes_compagnon(armature, bras_bas):
    """Gestes du compagnon, posés (une fois chacun) : saut 0,8 s, non 1 s, oui 0,7 s, signe 1,2 s, danse 2 s."""
    meta = {}
    hauteur = armature.data.bones['thigh_l'].length + armature.data.bones['calf_l'].length
    bras_haut = dict(bras_bas, upperarm_l=Vector((0.35, 0, 1)), lowerarm_l=Vector((0.2, 0, 1)),
                     upperarm_r=Vector((-0.35, 0, 1)), lowerarm_r=Vector((-0.2, 0, 1)))
    accroupi = {'thigh_l': Vector((0.05, -0.6, -1)), 'calf_l': Vector((0.03, 0.5, -1)),
                'thigh_r': Vector((-0.05, -0.6, -1)), 'calf_r': Vector((-0.03, 0.5, -1))}

    def bassin(image, z):
        pb = armature.pose.bones['pelvis']
        pb.location = armature.data.bones['pelvis'].matrix_local.to_3x3().inverted() @ Vector((0, 0, z))
        pb.keyframe_insert('location', frame=image)

    # Saut de joie : s'accroupir, bondir bras en l'air, retomber (24 images)
    nouvelle_action(armature, 'saut')
    for image, pose, z in ((0, bras_bas, 0), (5, dict(bras_bas, **accroupi), -0.12 * hauteur), (12, bras_haut, 0.3 * hauteur),
                           (18, dict(bras_bas, **accroupi), -0.06 * hauteur), (24, bras_bas, 0)):
        cles(armature, image, mocap.poser(armature, pose))
        bassin(image, z)
    meta['saut'] = {'duree': 0.8}
    # Non : la tête tourne de gauche à droite (30 images)
    nouvelle_action(armature, 'non')
    for image, angle in ((0, 0), (7, 0.4), (15, -0.4), (22, 0.35), (30, 0)):
        cles(armature, image, mocap.poser(armature, bras_bas, {'head': ('Z', angle), 'neck_01': ('Z', angle * 0.4)}))
    meta['non'] = {'duree': 1.0}
    # Oui : deux signes de tête (21 images)
    nouvelle_action(armature, 'oui')
    for image, angle in ((0, 0), (5, 0.3), (10, 0), (15, 0.3), (21, 0)):
        cles(armature, image, mocap.poser(armature, bras_bas, {'head': ('X', angle)}))
    meta['oui'] = {'duree': 0.7}
    # Signe de la main droite levée (36 images)
    nouvelle_action(armature, 'signe')
    for image, cote in ((0, None), (7, 0.5), (13, -0.1), (19, 0.5), (25, -0.1), (30, 0.5), (36, None)):
        pose = bras_bas if cote is None else dict(bras_bas, upperarm_r=Vector((-1, -0.2, 0.6)), lowerarm_r=Vector((-cote, -0.2, 1)))
        cles(armature, image, mocap.poser(armature, pose))
    meta['signe'] = {'duree': 1.2}
    # Danse : balancement des hanches, bras en l'air qui ondulent (60 images)
    nouvelle_action(armature, 'danse')
    for k in range(9):
        image = round(k * 60 / 8)
        v = math.sin(k * math.pi / 2)
        pose = dict(bras_haut, upperarm_l=Vector((0.35 + 0.3 * v, 0, 1)), upperarm_r=Vector((-0.35 + 0.3 * v, 0, 1)))
        cles(armature, image, mocap.poser(armature, pose, {'spine_01': ('Y', 0.12 * v), 'head': ('Y', -0.1 * v)}))
        bassin(image, -0.02 * hauteur * abs(v))
    meta['danse'] = {'duree': 2.0}
    return meta


def pieds_a(armature, image):
    bpy.context.scene.frame_set(image)
    return pieds(armature)


# --- Export ---------------------------------------------------------------------------------------------------------

def exporter(fichier):
    os.makedirs(SORTIE, exist_ok=True)
    cible = os.path.join(SORTIE, fichier)
    bpy.ops.export_scene.gltf(
        filepath=cible, export_format='GLB', export_yup=True, export_apply=False, export_animations=True,
        export_animation_mode='ACTIONS', export_optimize_animation_size=True, export_draco_mesh_compression_enable=False,
        export_cameras=False, export_lights=False, export_morph=False, export_image_format='JPEG',
        export_jpeg_quality=85,
    )
    return os.path.getsize(cible)


def main():
    demandes = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else list(REGLAGES['personnages'])
    meta = json.load(open(METADONNEES, encoding='utf-8')) if os.path.exists(METADONNEES) else {}
    for cle in demandes:
        r = REGLAGES['personnages'][cle]
        armature, corps, animations, tri, hauteur, tri_loin = generer(cle, r)
        armature.name = 'personnage'
        poids = exporter(r['fichier'])
        meta[cle] = {
            'fichier': f"modeles/{r['fichier']}",
            'hauteur': round(hauteur, 3),
            'animations': animations,
            'triangles': tri,
            'os': len(armature.data.bones),
            'poids': poids,
        }
        if tri_loin:
            meta[cle]['loin'] = tri_loin
        print(f"{r['fichier']} : {poids} octets, {sum(tri.values())} triangles, {meta[cle]['animations']}")
    with open(METADONNEES, 'w', encoding='utf-8') as f:
        json.dump(meta, f, ensure_ascii=False, indent=2, sort_keys=True)
        f.write('\n')


if __name__ == '__main__':
    main()
