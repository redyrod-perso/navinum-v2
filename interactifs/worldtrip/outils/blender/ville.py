"""
Grandes scènes « … vers 1880 » (#487, #551) : une ville construite d'après l'extrait IGN (outils/ign/extraire.py),
découpée en quartiers (quartiers.json). Ce module ne connaît aucune ville : ce qui change est dans outils/ign/villes.py,
dans les fichiers de la ville (outils/ign/) et dans son lanceur, qui apporte ce qu'elle a de particulier (`habiller`).

    blender -b -P outils/blender/<ville>.py                  tout : détaillé, allégé, terrains
    blender -b -P outils/blender/<ville>.py -- --detaille    modèles détaillés seuls (écrit marche.json, bateaux.json)
    blender -b -P outils/blender/<ville>.py -- --allege      modèles allégés seuls
        → ressources/modeles/<ville>-<q>.glb         (détaillé)
          ressources/modeles/<ville>-<q>-allege.glb  (allégé : silhouettes, sans textures fines)
          ressources/modeles/<ville>-lointain.glb    (monuments lointains, hors de la zone, s'il y en a)
          ressources/terrains/<ville>-<q>.bin        (relief et obstacles, outils/ign/terrain.py)
          marche.json   (obstacles du mobilier, versionné, à côté de l'extrait)
          bateaux.json  (emprise des bateaux posés, versionné, #516)

Les deux versions sont indépendantes : `--detaille` et `--allege` peuvent tourner en même temps, puis
`python3 outils/ign/terrain.py <ville>` écrit les terrains. Ressources hors Git, publiées par
`bin/publier-ressources interactifs/worldtrip` (#485). Mêmes entrées → mêmes octets.

- Relief : grille RGE ALTI (pas de 10 m), affinée à 2 m le long de l'eau (détaillé) ; l'eau (bassin de la BD TOPO, ou
  altitude ≤ 0,1 m) est creusée à -3 m, la terre gardée au-dessus de 1,2 m. Eau : un plan à 0,05 m par quartier.
- Quais : murs verticaux de pierre le long du bassin (sauf une entrée de port, ouverte sur la mer).
- Bâtiments : emprise BD TOPO extrudée jusqu'à la hauteur IGN. Détaillé : façades texturées (motifs dessinés ici,
  teintés par la couleur de façade), rez-de-chaussée de 4,5 m puis étages de 3 m, travées de 3,2 m ; toits à quatre
  pans avec débord sur les emprises convexes (couleur de la photo aérienne ramenée à une petite palette), toit plat
  à acrotère sinon. Allégé : murs unis, toits sans débord ni acrotère.
- Ponts (#551) : tablier, piles et parapets simples des `ponts` de 1880.json ; on y marche (relief relevé sous le
  tablier par terrain.poser_ponts()).
- Rives en pente, rails, sols sans pavés et arbres (#552) : `cales`, `rails`, `sols` et `arbres` de 1880.json.
- Bateaux : barques le long des quais (détaillé), voiliers à trois mâts, jamais sur la route d'un ferry-boat (#516) ni
  sous un pont. Rien n'est posé sur un point du plan (src/scenes/<ville>/plan.json).
- Objets répétés (barques, voiliers, étals, réverbères…) : un maillage par modèle, posé en instances.
- Couleurs par sommet ; matières « couleurs », « paves », « etages », « rdc », « pierre » (quais), « tuiles » (toits en
  pente) (textures partagées, rendues FIN fois plus fines avec un grain, #520), « ecume » (bande au pied des quais,
  montrée par le jeu en cran « haute ») et « eau » ; un
  objet par case de TUILE m, par quartier et par matière (la caméra écarte les cases hors champ).
- Compression : KHR_mesh_quantization (outils/blender/quantifier.py), lisible sans wasm.

Bâtiments de l'IGN retouchés pour 1880 par terrain.charger() (1880.json et retouches.py, #489). Monuments faits à la main
(#490) : section `monuments` de 1880.json, chacun dessiné par outils/blender/monuments/<script>.py (voir
monuments/formes.py) à la place des bâtiments IGN de son emprise ; leurs textures sont dessinées par ces scripts. Un
monument « lointain » (hors de la zone) va dans <ville>-lointain.glb, que le jeu montre au-delà de la distance
d'affichage (src/logique/lointain.js), avec la silhouette des monuments de la ville qui en ont une (#554).
"""
import colorsys
import importlib
import json
import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Vector
from mathutils.geometry import tessellate_polygon

ICI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, ICI)
sys.path.insert(0, os.path.join(os.path.dirname(ICI), 'ign'))
sys.path.insert(0, os.path.join(ICI, 'monuments'))
from commun import DOSSIER_JEU, bl  # noqa: E402
from quantifier import quantifier  # noqa: E402
import galeries  # noqa: E402
import immeubles_combles  # noqa: E402
import immeubles_hauts  # noqa: E402
import immeubles_zinc  # noqa: E402
import passages  # noqa: E402
import passages_couverts  # noqa: E402
import paysage  # noqa: E402
import pont_levis  # noqa: E402
import pont_suspendu  # noqa: E402
import portes  # noqa: E402
import retouches  # noqa: E402
import terrain  # noqa: E402
import villes  # noqa: E402
from formes import MOTIF, dessin_pierre, dessin_tuiles, _bruit  # noqa: E402

TUILE = 250
PALETTE_TOITS = 10
PIERRE = '#b8a888'
SOL = '#cdbd9f'
RDC = 4.5
ETAGE = 3.0
TRAVEE = 3.2
PENTE = 0.38
DEBORD = 0.45
GRAINE = 7

VILLE = villes.courante()
FACADES = VILLE['facades']
ZINC = VILLE.get('immeubles') == 'zinc'  # immeubles de pierre à toit de zinc (#751) ; sinon façades enduites et toits de tuiles
HAUTS = VILLE.get('immeubles') == 'hauts'  # immeubles hauts et étroits, une texture pour deux sortes de façades (#860)
COMBLES = VILLE.get('immeubles') == 'combles'  # maisons à grands toits et à lucarnes, façades enduites ou à bois visibles (#886)
D, QUARTIERS = terrain.charger()
R = D['relief']
BASSIN = max(D['bassin'], key=len)
with open(os.path.join(DOSSIER_JEU, 'src', 'scenes', VILLE['nom'], 'plan.json'), encoding='utf-8') as f:
    PLAN = json.load(f)
BX = [p[0] for p in BASSIN]
BZ = [p[1] for p in BASSIN]
BOITE_BASSIN = (min(BX), min(BZ), max(BX), max(BZ))
RIVES = retouches.aretes(BASSIN)  # arêtes du bord de l'eau, îles comprises
# Eaux plus hautes que la mer (`nappes`, #717) : (contour, boîte, hauteur) ; BORDS : bords de toutes les eaux, avec leur eau
NAPPES = [(n['contour'], terrain.boite(n['contour']), n['hauteur']) for n in D.get('nappes', [])]
BORDS = [(a, b, None) for a, b in RIVES] + [(a, b, n) for n in NAPPES for a, b in retouches.aretes(n[0])]
SORTIE = os.path.join(DOSSIER_JEU, 'ressources')
CONTOUR = D.get('contour')
PONTS = D.get('ponts', [])
PAYSAGE = paysage.charger(VILLE) if D.get('paysage') else None  # relief autour de la ville (#859)
# Rives en pente (#552) : (cale, ligne du bord de l'eau)
CALES = [(c, terrain.bord_de_cale(c, BASSIN)) for c in D.get('cales', [])]
SOLS = [(s, terrain.boite(s['zone'])) for s in D.get('sols', [])]
MONUMENTS = [(m, importlib.import_module(m['script'])) for m in D.get('monuments', [])]


def altitude(x, z):
    return terrain.altitude(R, x, z)


dans = terrain.dans
ZONE = (R['x0'], R['z0'], R['x0'] + (R['nx'] - 1) * R['pas'], R['z0'] + (R['nz'] - 1) * R['pas'])


def dans_zone(x, z, marge=0):
    return ZONE[0] + marge <= x <= ZONE[2] - marge and ZONE[1] + marge <= z <= ZONE[3] - marge


def dans_contour(x, z):
    """Vrai dans le contour de la ville (quartiers.json), ou partout si elle n'en a pas."""
    return CONTOUR is None or dans(x, z, CONTOUR)


def dans_bassin(x, z):
    b = BOITE_BASSIN
    return b[0] <= x <= b[2] and b[1] <= z <= b[3] and dans(x, z, BASSIN)


def dans_nappe(x, z, nappe):
    contour, b, _ = nappe
    return b[0] <= x <= b[2] and b[1] <= z <= b[3] and dans(x, z, contour)


def sur_l_eau(x, z):
    return dans_bassin(x, z) or any(dans_nappe(x, z, n) for n in NAPPES)


def eau(x, z):
    return sur_l_eau(x, z) or altitude(x, z) <= terrain.MER_MAX


def sol(x, z):
    """Altitude du sol affiché : -3 dans l'eau, au moins 1,2 m sur la terre."""
    return -3.0 if eau(x, z) else max(altitude(x, z), terrain.SOL_MIN)


def quartier(x, z):
    return terrain.quartier_de(QUARTIERS, x, z)


def lot(x, z):
    """Quartier et case de TUILE m du point (x, z)."""
    return f'{quartier(x, z)}-{int((x - ZONE[0]) // TUILE)}-{int((z - ZONE[1]) // TUILE)}'


# ---------- textures (dessinées ici, domaine public) ----------

# Matières de 1880 (#520, partie 3) : chaque motif (dessiné en `taille` px) est rendu FIN fois plus fin, avec un grain
# déterministe par-dessus : taches douces d'un enduit, d'une pierre ou d'un bois patinés (GRAIN_TACHES, sur 32 px
# périodiques : pas de couture) et grain fin (GRAIN_FIN). Le jeu en tire les niveaux de détail (mipmaps).
FIN = 2
GRAIN_TACHES = 0.07
GRAIN_FIN = 0.035


def _taches(x, y, periode):
    """Bruit de valeur lissé, périodique de `periode` px, entre 0 et 1 (cellules de 32 px)."""
    c = 32
    i, j = x // c, y // c
    fx, fy = (x % c) / c, (y % c) / c
    fx, fy = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)
    n = periode // c
    a, b = _bruit(i % n, j % n, 9), _bruit((i + 1) % n, j % n, 9)
    cc, d = _bruit(i % n, (j + 1) % n, 9), _bruit((i + 1) % n, (j + 1) % n, 9)
    return (a + (b - a) * fx) * (1 - fy) + (cc + (d - cc) * fx) * fy


def texture(nom, taille, dessin):
    cote = taille * FIN
    img = bpy.data.images.new(nom, cote, cote, alpha=False)
    px = [1.0] * (cote * cote * 4)
    for y in range(cote):
        for x in range(cote):
            r, g, b = dessin(x // FIN, (cote - 1 - y) // FIN)  # y depuis le haut
            f = 1 - GRAIN_TACHES * _taches(x, y, cote) - GRAIN_FIN * _bruit(x, y, 11)
            k = (y * cote + x) * 4
            px[k:k + 3] = [((min(255, c * f) / 255) ** 2.2) for c in (r, g, b)]
    img.pixels = px
    img.file_format = 'PNG'
    img.pack()
    return img


def dessin_etage(x, y):
    """Une travée d'un étage (128 × 128 px pour 3,2 × 3 m) : fenêtre, volets, appui, cordon."""
    if y < 5:
        return (222, 214, 200)  # cordon d'étage
    if 22 <= y <= 100:
        if 44 <= x <= 84:
            if x in (44, 45, 83, 84) or y in (22, 23, 99, 100):
                return (240, 236, 226)  # encadrement
            if x in (63, 64) or y in (48, 49, 74, 75):
                return (210, 205, 195)  # petits bois
            return (64, 76, 88)  # vitre
        if 28 <= x < 44 or 84 < x <= 100:
            return (96, 138, 118) if (y // 4) % 2 else (80, 120, 102)  # volets persiennés
    if 100 < y <= 106 and 40 <= x <= 88:
        return (236, 230, 218)  # appui
    return (255, 255, 255)


def dessin_rdc(x, y):
    """Deux travées de rez-de-chaussée (128 × 128 px pour 6,4 × 4,5 m) : une porte cintrée en bois, une fenêtre à
    volets ; soubassement de pierre, bandeau en haut."""
    if y > 118:
        return (200, 188, 168)  # soubassement
    if y < 6:
        return (222, 214, 200)  # bandeau
    # porte : x 18-46, cintre centré en (32, 46) de rayon 14
    if 18 <= x <= 46 and y >= 32 and (y >= 46 or (x - 32) ** 2 + (y - 46) ** 2 <= 14 ** 2):
        if 18 <= x <= 46 and y >= 46 and (x in (18, 19, 45, 46) or y in (82, 83)):
            return (92, 64, 44)
        if y < 46:
            return (86, 98, 106)  # imposte vitrée
        return (128, 90, 60) if (x // 7) % 2 else (116, 82, 54)  # bois
    if 14 <= x <= 50 and y >= 28 and (y >= 46 or (x - 32) ** 2 + (y - 46) ** 2 <= 18 ** 2):
        return (236, 228, 214)  # encadrement de pierre
    # fenêtre : x 84-108, y 40-92 ; volets 74-84 et 108-118
    if 40 <= y <= 92:
        if 84 <= x <= 108:
            if x in (84, 85, 107, 108) or y in (40, 41, 91, 92):
                return (240, 236, 226)
            if x in (95, 96) or y in (66, 67):
                return (210, 205, 195)
            return (64, 76, 88)
        if 74 <= x < 84 or 108 < x <= 118:
            return (96, 138, 118) if (y // 4) % 2 else (80, 120, 102)
    if 92 < y <= 97 and 80 <= x <= 112:
        return (236, 230, 218)
    return (255, 255, 255)


PAVE = 1.8  # m couverts par un motif de pavés


def dessin_paves(x, y):
    """Pavés de 30 cm posés en rangs décalés (128 px pour 2,4 m), teintes voisines (#491 : plus doux, sans damier) ;
    joints fins et clairs, arêtes adoucies sur deux pixels."""
    rang = y // 16
    dx = (x + (8 if rang % 2 else 0)) % 128
    if y % 16 == 0 or dx % 16 == 0:
        return (220, 213, 200)
    graine = ((dx // 16) * 7 + rang * 13) % 7
    base = (244, 240, 230) if graine in (0, 4) else (238, 233, 222) if graine < 4 else (248, 245, 237)
    bord = min(y % 16, 16 - y % 16, dx % 16, 16 - dx % 16)
    return tuple(c - (6 if bord == 1 else 3 if bord == 2 else 0) for c in base)


def matiere_couleurs(nom, image=None):
    m = bpy.data.materials.new(nom)
    m.use_nodes = True
    noeuds = m.node_tree.nodes
    liens = m.node_tree.links
    bsdf = noeuds.get('Principled BSDF')
    attribut = noeuds.new('ShaderNodeVertexColor')
    attribut.layer_name = 'Col'
    if image is None:
        liens.new(attribut.outputs['Color'], bsdf.inputs['Base Color'])
    else:
        tex = noeuds.new('ShaderNodeTexImage')
        tex.image = image
        mix = noeuds.new('ShaderNodeMix')
        mix.data_type = 'RGBA'
        mix.blend_type = 'MULTIPLY'
        mix.inputs['Factor'].default_value = 1.0
        liens.new(tex.outputs['Color'], mix.inputs[6])
        liens.new(attribut.outputs['Color'], mix.inputs[7])
        liens.new(mix.outputs[2], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 0.9
    bsdf.inputs['Metallic'].default_value = 0.0
    return m


def materiau_vase():
    """Vase découverte, encore mouillée : comme `couleurs`, en plus lisse."""
    m = matiere_couleurs('vase')
    m.node_tree.nodes.get('Principled BSDF').inputs['Roughness'].default_value = 0.64
    return m


def materiau_eau():
    m = bpy.data.materials.new('eau')
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = (*VILLE.get('couleur_eau', (0.05, 0.27, 0.38)), 1)
    bsdf.inputs['Roughness'].default_value = 0.4
    return m


# ---------- géométrie accumulée ----------

def rgb(hexa, f=1.0):
    hexa = hexa.lstrip('#')
    return tuple(min(1.0, int(hexa[i:i + 2], 16) / 255 * f) for i in (0, 2, 4)) + (1.0,)


class Geo:
    """Sommets (coordonnées du jeu), faces, couleur et coordonnées de texture par face. Une couleur peut être une liste, une par
    sommet de la face : pierre patinée en dégradé (#719)."""

    def __init__(self):
        self.s, self.f, self.c, self.u = [], [], [], []

    def ajouter(self, couleur, sommets, faces, uvs=None):
        base = len(self.s)
        self.s.extend(sommets)
        for k, face in enumerate(faces):
            self.f.append(tuple(base + i for i in face))
            self.c.append(couleur)
            self.u.append(uvs[k] if uvs else [(0.0, 0.0)] * len(face))

    def maillage(self, nom, matiere, avec_uv):
        mesh = bpy.data.meshes.new(nom)
        # Une face doublée (recto verso) reçoit ses propres sommets : sinon Blender la tient pour invalide
        sommets = [bl(*p) for p in self.s]
        faces, vues = [], set()
        for face in self.f:
            cle = tuple(sorted(face))
            if cle in vues:
                face = tuple(range(len(sommets), len(sommets) + len(face)))
                sommets.extend(sommets[i] for i in self.f[len(faces)])
            vues.add(cle)
            faces.append(face)
        mesh.from_pydata(sommets, [], faces)
        couleurs = mesh.color_attributes.new('Col', 'BYTE_COLOR', 'CORNER')
        uv = mesh.uv_layers.new(name='UVMap') if avec_uv else None
        for poly in mesh.polygons:
            c = self.c[poly.index]
            for n, k in enumerate(poly.loop_indices):
                couleurs.data[k].color_srgb = c[n] if isinstance(c, list) else c
                if uv:
                    uv.data[k].uv = self.u[poly.index][n]
        bm = bmesh.new()
        bm.from_mesh(mesh)
        bmesh.ops.triangulate(bm, faces=bm.faces)
        bm.to_mesh(mesh)
        bm.free()
        mesh.materials.append(matiere)
        return mesh


class Lots:
    """Géométrie fusionnée par (case, matière) ; pièces répétées posées en instances."""

    def __init__(self):
        self.lots = {}
        self.pieces = {}
        self.poses = []

    def ajouter(self, cle, matiere, couleur, sommets, faces, uvs=None):
        self.lots.setdefault((cle, matiere), Geo()).ajouter(couleur, sommets, faces, uvs)

    def poser(self, nom, construire, x, y, z, angle=0.0):
        """Pose une instance de la pièce `nom` (construite une fois par `construire(geo)` autour de l'origine)."""
        if nom not in self.pieces:
            geo = Geo()
            construire(geo)
            self.pieces[nom] = geo
        self.poses.append((nom, x, y, z, angle))

    def creer(self, matieres):
        for (cle, matiere), geo in self.lots.items():
            obj = bpy.data.objects.new(f'{cle}-{matiere}', geo.maillage(f'{cle}-{matiere}', matieres[matiere],
                                                                        matiere not in ('couleurs', 'eau', 'vase', 'flamme')))
            bpy.context.collection.objects.link(obj)
        maillages = {nom: geo.maillage(nom, matieres['couleurs'], False) for nom, geo in self.pieces.items()}
        for n, (nom, x, y, z, angle) in enumerate(self.poses):
            obj = bpy.data.objects.new(f'{quartier(x, z)}-{nom}-{n}', maillages[nom])
            obj.location = bl(x, y, z)
            obj.rotation_euler = (0.0, 0.0, angle)
            bpy.context.collection.objects.link(obj)


def sol_nu(x, z):
    """Couleur du sol sans pavés (`sols` de 1880.json) en (x, z), ou None."""
    for s, (x0, z0, x1, z1) in SOLS:
        if x0 <= x <= x1 and z0 <= z <= z1 and dans(x, z, s['zone']):
            return s['couleur']
    return None


def bords_nets(x0, z0, cote):
    """Arêtes des sols à bord net (`net`, #755) qui traversent la case carrée de coin (x0, z0)."""
    res = []
    for s, (xa, za, xb, zb) in SOLS:
        if s.get('net') and xa <= x0 + cote and xb >= x0 and za <= z0 + cote and zb >= z0:
            res += [(a, b) for a, b in zip(s['zone'], s['zone'][1:] + s['zone'][:1]) if traverse(a, b, x0, z0, x0 + cote, z0 + cote)]
    return res


def teinte_du_sol(hexa, x, z):
    """Terre ou pré : la couleur varie doucement d'un endroit à l'autre (taches de 45 m), sinon une grande surface sans
    texture paraît vide."""
    u, v = x / 45 + 100, z / 45 + 100
    i, j = int(u), int(v)
    a, b = u - i, v - j
    n = (_bruit(i, j, 21) * (1 - a) + _bruit(i + 1, j, 21) * a) * (1 - b) + \
        (_bruit(i, j + 1, 21) * (1 - a) + _bruit(i + 1, j + 1, 21) * a) * b
    return rgb(hexa, 0.94 + 0.11 * n)


def quad_haut(lots, pts, couleur, detail):
    """Quadrilatère de sol (x, z dans l'ordre de la grille), ou morceau convexe de case, tourné vers le haut, pavé en détaillé."""
    face = (0, *range(len(pts) - 1, 0, -1))
    cx, cz = sum(p[0] for p in pts) / len(pts), sum(p[2] for p in pts) / len(pts)
    cle = lot(cx, cz)
    nu = sol_nu(cx, cz)
    if nu:
        lots.ajouter(cle, 'couleurs', teinte_du_sol(nu, cx, cz), pts, [face])
    elif detail:
        uv = [(pts[i][0] / PAVE, -pts[i][2] / PAVE) for i in face]
        lots.ajouter(cle, 'paves', couleur, pts, [face], [uv])
    else:
        lots.ajouter(cle, 'couleurs', couleur, pts, [face])


# ---------- relief et quais ----------

# m : là où le sol garde sa hauteur au bord d'un tablier. Un petit pont (`bras_etroits`, #659) est plus court que les cases du
# relief : le sol abaissé jusqu'à son bord ouvrait des fentes à son pied. Ici, plus d'une diagonale de case affinée (2 m).
BORD_TABLIER = 3.0 if VILLE.get('bras_etroits') else 0.0


def sous_un_tablier(x, z):
    """Abaissement (m) du sol dessiné sous un pont, pour qu'il ne perce pas la chaussée posée à la même altitude."""
    for pont in PONTS:
        t, v = terrain.sur_pont(pont, x, z)
        if BORD_TABLIER < t < terrain.repere_pont(pont)[4] - BORD_TABLIER and abs(v) < pont['largeur'] / 2 - BORD_TABLIER:
            return 0.4
    return 0.0


def relief(lots, detail):
    n, pas = R['nx'], R['pas']
    a = R['altitudes']
    terre = rgb(SOL)
    for j in range(R['nz'] - 1):
        for i in range(n - 1):
            x0, z0 = R['x0'] + i * pas, R['z0'] + j * pas
            coins = [(x0, z0), (x0 + pas, z0), (x0 + pas, z0 + pas), (x0, z0 + pas)]
            if not dans_contour(x0 + pas / 2, z0 + pas / 2):
                continue
            mouille = [eau(x, z) for x, z in coins]
            etroit = VILLE.get('bras_etroits') and coupee(x0, z0, pas)
            if all(mouille) and not etroit:
                continue
            if etroit or any(mouille) or any(sur_l_eau(x, z) for x, z in coins):
                k = 5 if detail else 1  # case du bord de l'eau : affinée à 2 m
                for b in range(k):
                    for c in range(k):
                        xa, za = x0 + c * pas / k, z0 + b * pas / k
                        pts = [(xa, 0, za), (xa + pas / k, 0, za), (xa + pas / k, 0, za + pas / k), (xa, 0, za + pas / k)]
                        h = [sol(p[0], p[2]) for p in pts]
                        rive = etroit and coupee(xa, za, pas / k)
                        if max(h) < 0 and not rive:
                            continue
                        if (min(h) < 0 or rive) and VILLE.get('berges'):
                            bord_de_quai(lots, pts, terre, detail)
                            continue
                        quad_haut(lots, [(p[0], hh - sous_un_tablier(p[0], p[2]), p[2]) for p, hh in zip(pts, h)], terre,
                                  detail)
            elif bords := bords_nets(x0, z0, pas):  # bord net d'un sol sans pavés : la case est coupée le long du bord
                morceaux = [coins]
                for bord in bords:
                    morceaux = [m for poly in morceaux for m in partager(poly, *bord)]
                for poly in morceaux:
                    quad_haut(lots, [(x, max(altitude(x, z), terrain.SOL_MIN) - sous_un_tablier(x, z), z) for x, z in poly], terre, detail)
            elif detail and len({sol_nu(x, z) for x, z in coins}) > 1:  # bord d'un sol sans pavés : affiné à 5 m
                for b in range(2):
                    for c in range(2):
                        xa, za, d = x0 + c * pas / 2, z0 + b * pas / 2, pas / 2
                        quad_haut(lots, [(x, max(altitude(x, z), terrain.SOL_MIN) - sous_un_tablier(x, z), z)
                                         for x, z in ((xa, za), (xa + d, za), (xa + d, za + d), (xa, za + d))], terre, detail)
            else:
                quad_haut(lots, [(x, max(a[(j + dj) * n + i + di], terrain.SOL_MIN) - sous_un_tablier(x, z), z)
                                 for (x, z), (di, dj) in zip(coins, [(0, 0), (1, 0), (1, 1), (0, 1)])], terre, detail)


def traverse(a, b, x0, z0, x1, z1):
    """Vrai si le segment [a, b] passe dans le rectangle."""
    k0, k1 = 0.0, 1.0
    for p, d, bas, haut in ((a[0], b[0] - a[0], x0, x1), (a[1], b[1] - a[1], z0, z1)):
        if abs(d) < 1e-9:
            if not bas <= p <= haut:
                return False
            continue
        u, w = sorted(((bas - p) / d, (haut - p) / d))
        k0, k1 = max(k0, u), min(k1, w)
    return k0 < k1


def coupee(x, z, cote):
    """Vrai si le bord de l'eau traverse la case carrée de coin (x, z)."""
    return any(max(a[0], b[0]) >= x and min(a[0], b[0]) <= x + cote and max(a[1], b[1]) >= z and min(a[1], b[1]) <= z + cote
               and traverse(a, b, x, z, x + cote, z + cote) for a, b, _ in BORDS)


def partager(poly, a, b):
    """Les deux morceaux du polygone convexe poly de part et d'autre de la droite (a, b), sans les miettes."""
    lg = math.hypot(b[0] - a[0], b[1] - a[1])
    nx, nz = -(b[1] - a[1]) / lg, (b[0] - a[0]) / lg
    cotes = [(x - a[0]) * nx + (z - a[1]) * nz for x, z in poly]
    res = []
    for signe in (1, -1):
        morceau = []
        for i, (p, d) in enumerate(zip(poly, cotes)):
            q, e = poly[(i + 1) % len(poly)], cotes[(i + 1) % len(poly)]
            if d * signe >= 0:
                morceau.append(p)
            if d * e < 0:
                morceau.append((p[0] + (q[0] - p[0]) * d / (d - e), p[1] + (q[1] - p[1]) * d / (d - e)))
        if len(morceau) >= 3 and max(d * signe for d in cotes) > 0.001:
            res.append(morceau)
    return res


def bord_de_quai(lots, pts, couleur, detail):
    """Case du sol à cheval sur le bord d'un quai haut (`berges`) : coupée au droit du mur. Ailleurs, la case plonge vers
    l'eau, ce qui ne se voit pas derrière un quai bas. Seules coupent les arêtes du bassin qui traversent la case (#552 : une
    longue arête de biais trouait le sol bien au-delà d'elle) ; on garde les morceaux à terre."""
    x0, z0, x1, z1 = terrain.boite([(p[0], p[2]) for p in pts])
    morceaux = [[(p[0], p[2]) for p in pts]]
    for a, b, _ in BORDS:
        if max(a[0], b[0]) < x0 or min(a[0], b[0]) > x1 or max(a[1], b[1]) < z0 or min(a[1], b[1]) > z1:
            continue
        if math.hypot(b[0] - a[0], b[1] - a[1]) >= 0.2 and traverse(a, b, x0, z0, x1, z1):
            morceaux = [m for poly in morceaux for m in partager(poly, a, b)]
    for poly in morceaux:
        c = terrain.centre(poly)
        if sur_l_eau(*c):
            continue
        sommets = [(x, max(altitude(x, z), terrain.SOL_MIN) - sous_un_tablier(x, z), z) for x, z in poly]
        face = tuple(range(len(poly)))[::-1]  # même sens que quad_haut()
        nu = sol_nu(*c)
        if nu:
            lots.ajouter(lot(*c), 'couleurs', teinte_du_sol(nu, *c), sommets, [face])
        elif detail:
            lots.ajouter(lot(*c), 'paves', couleur, sommets, [face],
                         [[(sommets[i][0] / PAVE, -sommets[i][2] / PAVE) for i in face]])
        else:
            lots.ajouter(lot(*c), 'couleurs', couleur, sommets, [face])


def cale_en(x, z):
    """La cale (`cales`) dont le bord de l'eau passe par le point (x, z) du bord du bassin, ou None."""
    return next((c for c, ligne in CALES if terrain.distance_ligne((x, z), ligne)[0] < 0.05), None)


def glacis(lots, detail):
    """Partie des rives en pente qui plonge dans l'eau (`profil` des `cales`) : bandes de plus en plus au large, pavées puis
    couvertes de vase, et une joue de pierre à chaque bout, contre le mur de quai voisin."""
    for cale, ligne in CALES:
        pts = [ligne[0]] + [q for p, q in zip(ligne, ligne[1:]) if math.hypot(q[0] - p[0], q[1] - p[1]) > 0.5]
        normales_ = []
        for (xa, za), (xb, zb) in zip(pts, pts[1:]):
            lg = math.hypot(xb - xa, zb - za)
            nx, nz = -(zb - za) / lg, (xb - xa) / lg
            mx, mz = (xa + xb) / 2, (za + zb) / 2
            if not dans_bassin(mx + nx * 0.5, mz + nz * 0.5):
                nx, nz = -nx, -nz
            normales_.append((nx, nz))
        large = []  # direction du large en chaque point : bissectrice des deux arêtes
        for k in range(len(pts)):
            (ax, az), (bx, bz) = normales_[max(0, k - 1)], normales_[min(k, len(normales_) - 1)]
            lg = math.hypot(ax + bx, az + bz) or 1.0
            large.append(((ax + bx) / lg, (az + bz) / lg))
        rangs = [[(x, max(altitude(x, z), terrain.SOL_MIN), z) for x, z in pts]]
        for bande in cale['profil']:
            rangs.append([(x + u * bande['large'], bande['altitude'], z + w * bande['large'])
                          for (x, z), (u, w) in zip(pts, large)])
        for bande, haut, bas in zip(cale['profil'], rangs, rangs[1:]):
            for k in range(len(pts) - 1):
                quad = [haut[k], haut[k + 1], bas[k + 1], bas[k]]
                mx, mz = sum(p[0] for p in quad) / 4, sum(p[2] for p in quad) / 4
                if not dans_contour(mx, mz):
                    continue
                aire = sum(p[0] * q[2] - q[0] * p[2] for p, q in zip(quad, quad[1:] + quad[:1]))
                face = (0, 1, 2, 3) if aire < 0 else (3, 2, 1, 0)  # tournée vers le haut
                pave = detail and bande.get('pave')
                lots.ajouter(lot(mx, mz), 'paves' if pave else 'couleurs', rgb(bande['couleur']), quad, [face],
                             [[(quad[i][0] / PAVE, -quad[i][2] / PAVE) for i in face]] if pave else None)
        for k in (0, -1):  # joues : du quai voisin jusqu'au fond de la pente
            joue = [r[k] for r in rangs]
            (x, _, z), (u, w) = joue[0], large[k]
            haut_ = max(altitude(x - u * cale['recul'], z - w * cale['recul']), terrain.SOL_MIN)
            contour_ = [(x - u * cale['recul'], haut_, z - w * cale['recul'])] + joue
            contour_ += [(joue[-1][0], -3.0, joue[-1][2]), (contour_[0][0], -3.0, contour_[0][2])]
            face = tuple(range(len(contour_)))
            if dans_contour(x, z):
                lots.ajouter(lot(x, z), 'couleurs', rgb(PIERRE), contour_, [face, face[::-1]])


PIED_MOUILLE = '#6a614e'  # pied des murs que la vase touche, à marée basse (#717)
ECUME = 0.9  # m : largeur de la bande d'écume au pied des quais (détaillé ; montrée par le jeu en cran « haute »)


def quais(lots, detail):
    """Murs de quai ; détaillé : pierre de taille (texture des monuments, MOTIF m) et bande d'écume côté mer."""
    pierre = rgb(PIERRE)
    for (xa, za), (xb, zb), nappe in BORDS:
        lg = math.hypot(xb - xa, zb - za)
        if lg < 0.2 or terrain.sur_une_chute(D, (xa, za), (xb, zb)):
            continue
        niveau = nappe[2] if nappe else 0
        mx, mz = (xa + xb) / 2, (za + zb) / 2
        if not dans_zone(mx, mz):
            continue
        nx, nz = -(zb - za) / lg, (xb - xa) / lg
        # côté terre : le point voisin hors du bassin ; si c'est encore la mer (entrée du port), pas de mur
        dedans = (lambda x, z, n=nappe: dans_nappe(x, z, n)) if nappe else dans_bassin
        cote = 1 if not dedans(mx + nx * 1.5, mz + nz * 1.5) else -1
        tx, tz = mx + cote * nx * 1.5, mz + cote * nz * 1.5
        if altitude(tx, tz) <= terrain.MER_MAX or not dans_contour(tx, tz):
            continue
        if cale_en(mx, mz):  # rive en pente, dessinée par glacis()
            continue
        ha, hb = max(altitude(xa, za), terrain.SOL_MIN), max(altitude(xb, zb), terrain.SOL_MIN)
        pied = -3
        face = (0, 1, 2, 3) if cote < 0 else (0, 3, 2, 1)
        if D.get('vases') and not nappe:
            # Mur coupé au ras de la vase et en petits panneaux (#717) : enfoui, son pied est noir à la cuisson, et le noir
            # remontait en triangle jusqu'en haut
            pied = terrain.SOL_MIN + 0.1
            fond = [(xa, -3, za), (xb, -3, zb), (xb, pied, zb), (xa, pied, za)]
            lots.ajouter(lot(mx, mz), 'couleurs', rgb(PIED_MOUILLE), fond, [face, tuple(reversed(face))])
            if detail:
                n = math.ceil(lg / 5)
                for k in range(n):
                    t0, t1 = k / n, (k + 1) / n
                    for p0, p1 in ((0, 0.25), (0.25, 1)):
                        pts = [(xa + (xb - xa) * t, pied + (ha + (hb - ha) * t - pied) * p, za + (zb - za) * t)
                               for t, p in ((t0, p0), (t1, p0), (t1, p1), (t0, p1))]
                        uv = [(t * lg / MOTIF, q[1] / MOTIF) for t, q in zip((t0, t1, t1, t0), pts)]
                        envers = tuple(reversed(face))
                        lots.ajouter(lot(mx, mz), 'pierre', pierre, pts, [face, envers], [[uv[m] for m in f] for f in (face, envers)])
                continue
        pts = [(xa, pied, za), (xb, pied, zb), (xb, hb, zb), (xa, ha, za)]
        if not detail:
            lots.ajouter(lot(mx, mz), 'couleurs', pierre, pts, [face, tuple(reversed(face))])
            continue
        coords = [(0, pied / MOTIF), (lg / MOTIF, pied / MOTIF), (lg / MOTIF, hb / MOTIF), (0, ha / MOTIF)]
        envers = tuple(reversed(face))
        lots.ajouter(lot(mx, mz), 'pierre', pierre, pts, [face, envers],
                     [[coords[i] for i in face], [coords[i] for i in envers]])
        # Écume : bande horizontale côté mer, u le long du quai (4 m par motif), v de 0 (au mur) à 1 (au large)
        ex, ez = -cote * nx * ECUME, -cote * nz * ECUME
        y = niveau + 0.08
        bande = [(xa, y, za), (xb, y, zb), (xb + ex, y, zb + ez), (xa + ex, y, za + ez)]
        haut_ = (0, 1, 2, 3) if (ex * (zb - za) - ez * (xb - xa)) > 0 else (0, 3, 2, 1)  # tournée vers le haut
        uv = [(0, 0), (lg / 4, 0), (lg / 4, 1), (0, 1)]
        lots.ajouter(lot(mx, mz), 'ecume', (1, 1, 1, 1), bande, [haut_], [[uv[i] for i in haut_]])


def mers(lots):
    """Un plan d'eau par quartier : son polygone `eau` (quartiers.json, vide : pas d'eau), ou à défaut tout le quartier,
    borné à 400 m autour de l'extrait."""
    for q in QUARTIERS:
        if 'eau' in q:
            if q['eau']:
                e = q['eau']
                aire = sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(e, e[1:] + e[:1]))
                haut = tuple(range(len(e)))
                lots.ajouter(f"{q['id']}-mer", 'eau', (1, 1, 1, 1), [(x, 0.05, z) for x, z in e],
                             [haut if aire < 0 else haut[::-1]])
            continue
        x0, z0, x1, z1 = terrain.boite(q['polygone'])
        x0, z0 = max(x0, ZONE[0] - 400), max(z0, ZONE[1] - 400)
        x1, z1 = min(x1, ZONE[2] + 400), min(z1, ZONE[3] + 400)
        lots.ajouter(f"{q['id']}-mer", 'eau', (1, 1, 1, 1),
                     [(x0, 0.05, z0), (x1, 0.05, z0), (x1, 0.05, z1), (x0, 0.05, z1)], [(0, 3, 2, 1)])


def nappes(lots):
    """Plan d'eau de chaque nappe (#717), à sa hauteur : un objet à part, le jeu y lit la hauteur de ses reflets."""
    for k, (contour, _, hauteur) in enumerate(NAPPES):
        aplat(lots, f'{quartier(*terrain.centre(contour))}-nappe{k}', 'eau', (1, 1, 1, 1), contour, hauteur + 0.05)


def chutes(lots, detail):
    """Là où l'eau d'une nappe tombe dans le bassin (`chutes`, #885, format dans ign/retouches.py) : portes d'écluse, seuil, ou vanne dans le mur."""
    hauteurs = {n['id']: n['hauteur'] for n in D.get('nappes', [])}
    bois, ferrure, pierre, ombre, clair, ecume = (rgb(c) for c in ('#5b4a37', '#3d3a36', PIERRE, '#23241f', '#a9b8a4', '#e3e9e0'))
    for chute in D.get('chutes', []):
        if chute['forme'] == 'arche':  # dessinée par le monument qui est au-dessus (#887)
            continue
        haut, forme = hauteurs[chute['nappe']], chute['forme']
        (xa, za), (xb, zb) = chute['de'], chute['a']
        lg = math.hypot(xb - xa, zb - za)
        ux, uz = (xb - xa) / lg, (zb - za) / lg
        nx, nz = -uz, ux
        if not dans_bassin((xa + xb) / 2 + nx, (za + zb) / 2 + nz):  # vers l'eau basse
            nx, nz = -nx, -nz
        cle = lot((xa + xb) / 2, (za + zb) / 2)

        def panneau(t0, t1, y0, y1, v0, v1, couleur):
            """Panneau de t0 à t1 le long du bord ; son bas est à v1 m vers l'aval, son haut à v0 m."""
            pts = [(xa + ux * t + nx * v, y, za + uz * t + nz * v) for t, y, v in ((t0, y0, v1), (t1, y0, v1), (t1, y1, v0), (t0, y1, v0))]
            lots.ajouter(cle, 'couleurs', couleur, pts, [(0, 1, 2, 3), (3, 2, 1, 0)])

        if forme == 'portes':  # deux vantaux qui butent vers l'amont, tenus par l'eau haute
            busc, dessus = lg / 6, haut + 0.9
            for p, q in ((0, lg / 2), (lg, lg / 2)):
                bouts = [(xa + ux * t - nx * v, za + uz * t - nz * v) for t, v in ((p, 0), (q, busc))]
                (x0, z0), (x1, z1) = bouts
                n = 5 if detail else 1
                for k in range(n):  # bordages, avec un joint sombre
                    y0, y1 = -1 + (dessus + 1) * k / n, -1 + (dessus + 1) * (k + 1) / n - (0.06 if detail else 0)
                    for cote in (0, 0.25):
                        pts = [(x - nx * cote, y, z - nz * cote) for (x, z), y in ((bouts[0], y0), (bouts[1], y0), (bouts[1], y1), (bouts[0], y1))]
                        lots.ajouter(cle, 'couleurs', bois, pts, [(0, 1, 2, 3), (3, 2, 1, 0)])
                cap = [(x0, dessus, z0), (x1, dessus, z1), (x1 - nx * 0.25, dessus, z1 - nz * 0.25), (x0 - nx * 0.25, dessus, z0 - nz * 0.25)]
                lots.ajouter(cle, 'couleurs', ferrure, cap, [(0, 1, 2, 3), (3, 2, 1, 0)])
            continue
        if forme == 'vanne':  # bouche sombre dans le mur, encadrée de pierre
            panneau(0, lg, -0.5, haut + 0.8, 0.06, 0.06, ombre)
            for t0, t1, y0, y1 in ((-0.4, 0, -0.5, haut + 1.2), (lg, lg + 0.4, -0.5, haut + 1.2), (0, lg, haut + 0.8, haut + 1.2)):
                panneau(t0, t1, y0, y1, 0.12, 0.12, pierre)
            nappe_ = haut - 0.3
        else:  # seuil de pierre, sous la lame d'eau
            panneau(0, lg, -3, haut - 0.1, 0, 0, pierre)
            nappe_ = haut + 0.05
        # Lame d'eau courbe, rayée de clair, puis l'écume à son pied ; aucune animation
        profil = [(0.0, nappe_), (0.5, nappe_ * 0.86), (0.95, nappe_ * 0.5), (1.2, 0.0)] if detail else [(0.0, nappe_), (1.2, 0.0)]
        n = max(1, round(lg / (0.35 if detail else 2)))
        for k in range(n):
            part = _bruit(k + 40, 7, 11)
            teinte = tuple(a + (b - a) * part for a, b in zip(clair, ecume))
            for (v0, y1), (v1, y0) in zip(profil, profil[1:]):
                panneau(lg * k / n, lg * (k + 1) / n, y0, y1, v0 + 0.08, v1 + 0.08, teinte)
            # Écume au pied, en langues inégales qui s'effilent vers l'aval
            t0, t1, large = lg * k / n, lg * (k + 1) / n, 1.9 + 2.4 * _bruit(k + 70, 3, 11)
            pts = [(xa + ux * t + nx * v, 0.09, za + uz * t + nz * v) for t, v in ((t0, 1.1), (t1, 1.1), (t1, 1.7), ((t0 + t1) / 2, large), (t0, 1.7))]
            lots.ajouter(cle, 'couleurs', ecume, pts, [(0, 1, 2, 3, 4), (4, 3, 2, 1, 0)])


def aplat(lots, cle, matiere, couleur, contour, y):
    """Polygone quelconque à plat, tourné vers le haut."""
    faces = []
    for t in tessellate_polygon([[Vector((x, z, 0)) for x, z in contour]]):
        (ax, az), (bx, bz), (cx, cz) = (contour[i] for i in t)
        faces.append(tuple(t) if (bx - ax) * (cz - az) - (cx - ax) * (bz - az) < 0 else tuple(t)[::-1])
    lots.ajouter(cle, matiere, couleur, [(x, y, z) for x, z in contour], faces)


def fond_de_vase(vase, x, z):
    """Altitude de la vase : `bord` contre la rive, sous l'eau dans le chenal."""
    d = terrain.distance_ligne((x, z), vase['chenal'])[0] - vase['largeur'] / 2
    part = min(1.0, max(0.0, d / vase['pente']))
    ride = 0.12 * (_bruit(int(x // 5) + 900, int(z // 5) + 900, 5) - 0.5) * part
    return -0.4 + (vase['bord'] + 0.4) * math.sqrt(part) + ride


VASE = '#7d7361'


def vases(lots, detail):
    """Fond découvert à marée basse (`vases`, #717), plus sombre près du chenal, encore mouillé. Tout est au large du quartier."""
    for vase in D.get('vases', []):
        pas = vase['pas'] if detail else max(vase['pas'], 10)
        x0, z0, x1, z1 = terrain.boite(vase['zone'])
        for j in range(int((z1 - z0) / pas)):
            for i in range(int((x1 - x0) / pas)):
                xa, za = x0 + i * pas, z0 + j * pas
                coins = [(xa, za), (xa + pas, za), (xa + pas, za + pas), (xa, za + pas)]
                if not any(dans_bassin(x, z) for x, z in coins + [(xa + pas / 2, za + pas / 2)]):
                    continue
                pts = [(x, fond_de_vase(vase, x, z), z) for x, z in coins]
                h = sum(p[1] for p in pts) / 4
                cle = f'{quartier(xa, za)}-loin' if vase['pas'] > 10 else lot(xa + pas / 2, za + pas / 2)
                sec = min(1.0, max(0.0, h / vase['bord']))
                r, g, b, _ = teinte_du_sol(VASE, xa * 3, za * 3)
                f = 0.72 + 0.28 * sec
                # Près du quartier, une matière à elle : la vase mouillée luit au soleil (#723)
                lots.ajouter(cle, 'couleurs' if cle.endswith('-loin') else 'vase', (r * f, g * f, b * f, 1.0), pts, [(0, 3, 2, 1)])


def terres(lots):
    """Terres au loin (`terres`, #717) : un aplat et ses bords, un seul objet par quartier."""
    for t in D.get('terres', []):
        c, y = t['contour'], t['hauteur']
        cle = f"{t.get('quartier', QUARTIERS[0]['id'])}-loin"
        aplat(lots, cle, 'couleurs', rgb(t['couleur']), c, y)
        for (xa, za), (xb, zb) in zip(c, c[1:] + c[:1]):
            lots.ajouter(cle, 'couleurs', rgb(t['rive']), [(xa, -3, za), (xb, -3, zb), (xb, y, zb), (xa, y, za)], [(0, 1, 2, 3), (3, 2, 1, 0)])


def ports(lots, detail):
    """Quais bas au bord du fleuve (`ports`, #750) : le dessus, en pente depuis la rue puis à plat, et ses murs côté eau."""
    for port in D.get('ports', []):
        lg, demi = terrain.repere_pont(port)[4], port['largeur'] / 2
        coupes = sorted({0.0, lg, *(t for t, _ in port['profil'] if 0 < t < lg), *(8.0 * k for k in range(1, int(lg // 8) + 1))})

        def p(t, v, y=None, port_=port):
            x, z = terrain.point_pont(port_, t, v)
            return (x, terrain.niveau_tablier(port_, t) if y is None else y, z)
        for t0, t1 in zip(coupes, coupes[1:]):
            pts = [p(t0, -demi), p(t1, -demi), p(t1, demi), p(t0, demi)]
            cle, face = lot((pts[0][0] + pts[2][0]) / 2, (pts[0][2] + pts[2][2]) / 2), (3, 2, 1, 0)
            if detail:
                uv = [(q[0] / PAVE, -q[2] / PAVE) for q in pts]
                lots.ajouter(cle, 'paves', rgb(SOL, 0.92), pts, [face], [[uv[k] for k in face]])
            else:
                lots.ajouter(cle, 'couleurs', rgb(SOL, 0.92), pts, [face])
        for (xa, za), (xb, zb), _ in terrain.bords_port(port, BASSIN):
            n = max(1, math.ceil(math.hypot(xb - xa, zb - za) / 8))
            for k in range(n):
                q = [(xa + (xb - xa) * u, za + (zb - za) * u) for u in (k / n, (k + 1) / n)]
                hauts = [terrain.niveau_tablier(port, terrain.sur_pont(port, *c)[0]) for c in q]
                pts = [(q[0][0], -3, q[0][1]), (q[1][0], -3, q[1][1]), (q[1][0], hauts[1], q[1][1]), (q[0][0], hauts[0], q[0][1])]
                faces = [(0, 1, 2, 3), (3, 2, 1, 0)]
                large = math.dist(*q)
                uv = [(0, -3 / MOTIF), (large / MOTIF, -3 / MOTIF), (large / MOTIF, hauts[1] / MOTIF), (0, hauts[0] / MOTIF)]
                lots.ajouter(lot(*q[0]), 'pierre' if detail else 'couleurs', rgb(PIERRE), pts, faces, [[uv[i] for i in f] for f in faces] if detail else None)
    return len(D.get('ports', []))


DECOR_BAS = 2.0      # m : pied des murs du décor léger, sous le niveau des `terres`
DECOR_PIED = 6.0     # m : sur un `paysage` en pente, pied des murs sous le sol du milieu du bâtiment (#859)
TOITS_DECOR = ('#9a6a55', '#8d5f4d', '#a37560')  # tuiles ; une ville à toits de zinc a ses propres façades
DECOR_SIMPLE = 1.5   # m : détail oublié dans le contour d'un bâtiment du décor léger
DECOR_AIRE = 60      # m² : au-dessous, un bâtiment du décor léger n'est pas dessiné


def decor_leger(lots, detail):
    """Bâtiments hors du contour (`decor` de quartiers.json, #750) : murs et toit sans détail, un seul objet par quartier, sans obstacle ni
    occlusion (couleurs assombries, sinon ils paraissent plus clairs que les vrais). Le sol est celui des `terres`, ou du `paysage` sous chacun."""
    if not D.get('decor'):
        return 0
    plat = None if PAYSAGE else max(t['hauteur'] for t in D['terres'])
    n = 0
    for b in D['decor']:
        e = [tuple(p) for p in b['emprise']]
        k = len(e) // 2
        poly = retouches.simplifier(e[:k + 1], DECOR_SIMPLE)[:-1] + retouches.simplifier(e[k:] + e[:1], DECOR_SIMPLE)[:-1]
        aire = sum(a[0] * c[1] - c[0] * a[1] for a, c in zip(poly, poly[1:] + poly[:1])) / 2
        if len(poly) < 3 or abs(aire) < DECOR_AIRE:
            continue
        if aire > 0:
            poly = poly[::-1]
        cx, cz = terrain.centre(poly)
        graine = int(abs(cx * 7.3 + cz * 3.1))
        sol_ = paysage.altitude(PAYSAGE, cx, cz) if PAYSAGE else plat
        haut = sol_ + (b.get('hauteur') or terrain.HAUTEUR_DEFAUT)
        if ZINC:
            immeubles_zinc.immeuble(sys.modules[__name__], lots, f'{quartier(cx, cz)}-loin', poly, sol_, haut, graine, detail, 0.82, False, cote_vu)
            n += 1
            continue
        cle, toit = f'{quartier(cx, cz)}-loin', rgb(TOITS_DECOR[graine % 3], 0.9)
        if COMBLES:
            immeubles_combles.decor(sys.modules[__name__], lots, cle, poly, sol_, sol_ - DECOR_PIED if PAYSAGE else DECOR_BAS, haut, graine, 0.8 + (graine % 5) / 40, toit, detail)
            n += 1
            continue
        if HAUTS and detail:  # de vraies façades : on passe devant, au bord de la promenade (#860)
            immeubles_hauts.decor(sys.modules[__name__], lots, cle, poly, sol_, haut, graine, 0.8 + (graine % 5) / 40)
        murs(lots, cle, poly, sol_ - DECOR_PIED if PAYSAGE else DECOR_BAS, sol_ if HAUTS and detail else haut, 'couleurs', rgb(FACADES[graine % len(FACADES)], 0.72 + (graine % 5) / 40), None)
        k = len(poly)
        if convexe(poly) and k <= 6 and largeur_min(poly) > 5:  # comble à pans coupés
            faite = decaler(poly, -min(0.3 * largeur_min(poly), 3.5))
            sommets = [(x, haut, z) for x, z in poly] + [(x, haut + 3, z) for x, z in faite]
            lots.ajouter(cle, 'couleurs', toit, sommets, [(i, (i + 1) % k, k + (i + 1) % k, k + i) for i in range(k)] + [tuple(k + i for i in range(k))])
        else:
            aplat(lots, cle, 'couleurs', toit, poly, haut)
        n += 1
    return n


RECUL_CAMERA = 90    # m : la caméra ne s'éloigne pas plus du joueur (src/logique/qualite.js)


def _enveloppe(points):
    """Enveloppe convexe."""
    points = sorted(set(map(tuple, points)))

    def demi(suite):
        bord = []
        for p in suite:
            while len(bord) > 1 and (bord[-1][0] - bord[-2][0]) * (p[1] - bord[-2][1]) <= (bord[-1][1] - bord[-2][1]) * (p[0] - bord[-2][0]):
                bord.pop()
            bord.append(p)
        return bord[:-1]
    return demi(points) + demi(points[::-1])


# D'où l'on regarde : la ville où l'on marche et la ligne du véhicule
REGARDS = _enveloppe([*(CONTOUR or []), *PLAN.get('vehicule', {}).get('trace', [])]) if D.get('decor') or D.get('horizon') else []


def cote_vu(poly, k):
    """Vrai si le côté `k` d'un bâtiment du décor peut se voir : ni le joueur ni sa caméra ne passent derrière ceux qui tournent le dos à toute la
    ville (#757). Ne pas les dessiner ne change donc aucune image."""
    (ax, az), (bx, bz) = poly[k], poly[(k + 1) % len(poly)]
    lg = math.hypot(bx - ax, bz - az)
    if lg < 0.01:
        return True
    signe = 1 if sum(p[0] * q[1] - q[0] * p[1] for p, q in zip(poly, poly[1:] + poly[:1])) > 0 else -1
    return any(signe * ((bz - az) * (x - ax) - (bx - ax) * (z - az)) / lg > -RECUL_CAMERA for x, z in REGARDS)


SECTEURS = 16  # secteurs de l'horizon, écartés un à un quand la caméra ne les voit pas


def horizon(lots, detail):
    """Ville au-delà du décor (`horizon` de 1880.json, #751) : îlots sans détail sur les `terres`, jusque dans la brume, pour qu'on ne voie pas
    la ville s'arrêter. Une trame oblique d'îlots, plus grands au loin ; ceux de la première distance ont des façades (immeubles_zinc.py).
    Rangés par secteur autour du centre de la zone : d'un seul tenant, l'horizon entier serait dessiné dans toutes les vues (#754)."""
    h = D.get('horizon')
    if not h:
        return 0
    prises = [CONTOUR, *D['zones_decor'], *h.get('vides', [])]
    tirage = random.Random('horizon')
    ux, uz = math.cos(h['angle']), math.sin(h['angle'])
    cx, cz = terrain.centre(CONTOUR)
    n = 0
    for t in D['terres']:
        if t['hauteur'] < 5:
            continue
        c, q = t['contour'], t.get('quartier', QUARTIERS[0]['id'])
        us, vs = [x * ux + z * uz for x, z in c], [z * ux - x * uz for x, z in c]
        for rang, ((long, large), (dmin, dmax)) in enumerate(zip(h['ilots'], h['distances'])):
            for i in range(int(min(us) // long), int(max(us) // long) + 1):
                for j in range(int(min(vs) // large), int(max(vs) // large) + 1):
                    hasard = tirage.random(), tirage.random(), tirage.randrange(1000)
                    u, v = (i + 0.5) * long, (j + 0.5) * large
                    a, b = long / 2 - 6, large / 2 - 6
                    e = [((u + s * a) * ux - (v + w * b) * uz, (u + s * a) * uz + (v + w * b) * ux) for s, w in ((-1, -1), (-1, 1), (1, 1), (1, -1))]
                    x, z = terrain.centre(e)
                    if not dmin <= terrain.distance_ligne((x, z), CONTOUR + CONTOUR[:1])[0] < dmax:
                        continue
                    essais = e + [((p[0] + r[0]) / 2, (p[1] + r[1]) / 2) for p, r in zip(e, e[1:] + e[:1])] + [(x, z)]
                    if not all(terrain.dans(*p, c) for p in essais) or any(terrain.dans(*p, zone) for p in essais for zone in prises):
                        continue
                    pied, haut = t['hauteur'] - 1, t['hauteur'] + h['hauteur'][0] + (h['hauteur'][1] - h['hauteur'][0]) * hasard[0]
                    n += 1
                    cle = f'{q}-h{int((math.atan2(z - cz, x - cx) / math.tau + 1) * SECTEURS) % SECTEURS}-loin'
                    if rang == 0:
                        immeubles_zinc.immeuble(sys.modules[__name__], lots, cle, e, pied + 1, haut, hasard[2], detail, 0.82, False, cote_vu)
                        continue
                    murs(lots, cle, e, pied, haut, 'couleurs', rgb(FACADES[hasard[2] % len(FACADES)], 0.66 + 0.12 * hasard[1]), None, vu=cote_vu)
                    faite = decaler(e, -4.0)
                    s = [(px, haut, pz) for px, pz in e] + [(px, haut + 3.5, pz) for px, pz in faite]
                    gris = rgb(immeubles_zinc.ZINC[hasard[2] % 4], 0.86)
                    lots.ajouter(cle, 'couleurs', gris, s, [(k, (k + 1) % 4, 4 + (k + 1) % 4, 4 + k) for k in range(4)] + [(4, 5, 6, 7)])
    return n


# ---------- rails et arbres (#552) ----------

RAIL = 0.09       # m : largeur dessinée d'un rail
PAS_RAILS = 10.0  # m : longueur d'un morceau de rail, coupé en deux là où le sol le dépasserait (SAILLIE m)
SAILLIE = 0.03    # m : hauteur du rail au-dessus du sol


def dessus_du_sol(x, z):
    """Altitude au-dessus du sol dessiné : chaque case de la grille est coupée en deux triangles, d'un côté ou de l'autre ;
    on prend la plus haute des deux surfaces possibles."""
    pas, n = R['pas'], R['nx']
    i = min(max(int((x - R['x0']) // pas), 0), n - 2)
    j = min(max(int((z - R['z0']) // pas), 0), R['nz'] - 2)
    u, v = (x - R['x0']) / pas - i, (z - R['z0']) / pas - j
    a, b, c, d = (max(R['altitudes'][q * n + p], terrain.SOL_MIN) for p, q in ((i, j), (i + 1, j), (i, j + 1), (i + 1, j + 1)))
    une = a + (b - a) * u + (d - b) * v if u >= v else a + (d - c) * u + (c - a) * v
    autre = a + (b - a) * u + (c - a) * v if u + v <= 1 else d + (c - d) * (1 - u) + (b - d) * (1 - v)
    return max(une, autre)


def suivre_le_sol(p, q):
    """Points de p à q assez serrés pour qu'un rail tendu entre eux ne passe nulle part sous le sol."""
    lg = math.dist(p, q)
    hp, hq = dessus_du_sol(*p), dessus_du_sol(*q)
    if lg > 0.6 and any(dessus_du_sol(p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f) - hp - (hq - hp) * f > SAILLIE / 2
                        for f in (k / 8 for k in range(1, 8))):
        m = ((p[0] + q[0]) / 2, (p[1] + q[1]) / 2)
        return suivre_le_sol(p, m)[:-1] + suivre_le_sol(m, q)
    return [p, q]


def rails(lots, detail):
    """Rails au ras du sol (`rails` de 1880.json) : deux filets par voie. Rien en allégé : invisibles de loin."""
    if not detail:
        return 0
    fer = rgb('#4b4641')
    for ligne in D.get('rails', []):
        trace = [tuple(p) for p in ligne['trace']]
        n = ligne.get('voies', 1)
        axes = [(k - (n - 1) / 2) * ligne.get('entraxe', 3.5) for k in range(n)]
        for v in [axe + cote * ligne['ecartement'] / 2 for axe in axes for cote in (-1, 1)]:
            decale = []  # tracé décalé de v, onglets aux angles
            for k, (x, z) in enumerate(trace):
                ns = [(-(q[1] - p[1]) / math.dist(p, q), (q[0] - p[0]) / math.dist(p, q))
                      for p, q in zip(trace[max(0, k - 1):k + 1], trace[max(1, k):k + 2])]
                mx, mz = sum(t[0] for t in ns), sum(t[1] for t in ns)
                lg = math.hypot(mx, mz)
                f = v * len(ns) / (lg * lg)
                decale.append((x + mx * f, z + mz * f))
            for (xa, za), (xb, zb) in zip(decale, decale[1:]):
                lg = math.dist((xa, za), (xb, zb))
                morceaux = max(1, math.ceil(lg / PAS_RAILS))
                nx, nz = -(zb - za) / lg * RAIL / 2, (xb - xa) / lg * RAIL / 2
                pts = [(xa + (xb - xa) * k / morceaux, za + (zb - za) * k / morceaux) for k in range(morceaux + 1)]
                pts = [c for p, q in zip(pts, pts[1:]) for c in suivre_le_sol(p, q)[:-1]] + pts[-1:]
                for p, q in zip(pts, pts[1:]):
                    if not dans_contour(*p) or not dans_contour(*q):
                        continue
                    quad = [(p[0] - nx, 0, p[1] - nz), (q[0] - nx, 0, q[1] - nz), (q[0] + nx, 0, q[1] + nz),
                            (p[0] + nx, 0, p[1] + nz)]
                    quad = [(x, dessus_du_sol(x, z) + SAILLIE, z) for x, _, z in quad]
                    lots.ajouter(lot((p[0] + q[0]) / 2, (p[1] + q[1]) / 2), 'couleurs', fer, quad, [(3, 2, 1, 0)])
    return len(D.get('rails', []))


def arbre(geo, sorte, detail):
    """Arbre d'alignement (orme ou platane taillé haut) : tronc et deux masses de feuillage à six pans."""
    pc = Pieces(geo)
    vert = [rgb('#6f8449'), rgb('#7d8f4f'), rgb('#647a45')][sorte]
    haut = 6.6 + sorte * 0.8
    tronc = Geo()
    Pieces(tronc).cylindre(0, 0, 0, 0.2, haut * 0.5, rgb('#6b5a45'), cotes=5 if detail else 3, r_haut=0.14)
    geo.ajouter(rgb('#6b5a45'), tronc.s, tronc.f[:5 if detail else 3])
    if not detail:
        pc.boule(0, haut * 0.75, 0, haut * 0.36, vert)
        return
    # Houppier : une boule à trois rangs de six points un peu irréguliers, plus sombre dessous
    n = 6
    rangs = ((0.42, 0.20, 0.0), (0.62, 0.33, 0.5), (0.84, 0.25, 0.0))
    s = [(0, haut * 0.36, 0)]
    for k, (y, r, a0) in enumerate(rangs):
        for i in range(n):
            t, f = 2 * math.pi * (i + a0) / n, 0.9 + 0.22 * _bruit(i, k, 30 + sorte)
            s.append((haut * r * f * math.cos(t), haut * y * (0.98 + 0.04 * (i % 2)), haut * r * f * math.sin(t)))
    s.append((0, haut, 0))
    teintes = [tuple(min(1.0, c * f) for c in vert[:3]) + (1.0,) for f in (0.6, 0.82, 1.0, 1.15)]
    geo.ajouter(teintes[0], s, [(0, 1 + i, 1 + (i + 1) % n) for i in range(n)])
    for k in range(2):
        a, b = 1 + k * n, 1 + (k + 1) * n
        d = 0 if k == 0 else 1  # le rang du dessus est décalé d'un demi-pas, dans un sens puis dans l'autre
        for i in range(n):
            j_ = (i + 1) % n
            faces = [(a + i, b + i, a + j_), (a + j_, b + i, b + j_)] if d == 0 else \
                    [(a + i, b + j_, a + j_), (a + i, b + i, b + j_)]
            geo.ajouter(teintes[k + 1], s, faces)
    geo.ajouter(teintes[3], s, [(3 * n + 1, 1 + 2 * n + (i + 1) % n, 1 + 2 * n + i) for i in range(n)])


def arbre_nu(geo, sorte, detail):
    """Le même arbre en hiver (`nu`, #863) : tronc, cinq branches maîtresses, rameaux. De loin : tronc et trois branches."""
    pc, couleur = Pieces(geo), rgb('#6b5a45')
    haut = 6.6 + sorte * 0.8
    pc.cylindre(0, 0, 0, 0.2, haut * 0.4, couleur, cotes=5 if detail else 3, r_haut=0.15)
    n = 5 if detail else 3
    for k in range(n):
        t = 2 * math.pi * (k + 0.5 * _bruit(k, sorte, 31)) / n
        r, y = haut * (0.17 + 0.05 * _bruit(k, sorte, 32)), haut * (0.66 + 0.1 * _bruit(k, sorte, 33))
        coude = (r * math.cos(t), y, r * math.sin(t))
        branches = [((0, haut * 0.36, 0), coude, 0.11, 0.07)]
        for d in (-0.5, 0.45) if detail else (0.0,):
            branches.append((coude, (1.75 * r * math.cos(t + d), haut * (0.9 + 0.1 * _bruit(k, sorte, 34 + int(d > 0))), 1.75 * r * math.sin(t + d)), 0.06, 0.02))
        for p, q, r0, r1 in branches:
            d = [b - a for a, b in zip(p, q)]
            cote, devant = (-d[2], 0.0, d[0]), (0.0, 1.0, 0.0)
            lg = math.hypot(cote[0], cote[2]) or 1.0
            axes = [tuple(v / lg for v in cote), devant, tuple(-v / lg - w for v, w in zip(cote, devant))]
            s = [tuple(c + e * u for c, u in zip(o_, axe)) for o_, e in ((p, r0), (q, r1)) for axe in axes]
            for f in ((0, 1, 4, 3), (1, 2, 5, 4), (2, 0, 3, 5)):
                geo.ajouter(couleur, s, [f])


def arbres(lots, obstacles, detail):
    """Rangs d'arbres (`arbres` de 1880.json ; `nu` : sans feuilles) ; le tronc est un obstacle (`obstacles` en détaillé)."""
    n = 0
    for groupe in D.get('arbres', []):
        (xa, za), (xb, zb) = groupe['de'], groupe['a']
        lg = math.hypot(xb - xa, zb - za)
        ux, uz = (xb - xa) / lg, (zb - za) / lg
        for rang in range(groupe['rangs']):
            t = groupe['pas'] / 2 if groupe.get('quinconce') and rang % 2 else 0.0
            v = rang * groupe['entre']
            while t <= lg:
                x, z = xa + ux * t - uz * v, za + uz * t + ux * v
                sorte = int(_bruit(int(t), rang, 5) * 3) % 3
                angle = _bruit(int(t), rang, 6) * 2 * math.pi
                t += groupe['pas']
                if eau(x, z) or not degage(x, z, 0.3):
                    continue
                nu = groupe.get('nu')
                lots.poser(f"arbre-{'nu-' if nu else ''}{sorte}{'' if detail else '-allege'}", lambda g, s_=sorte, dessin=arbre_nu if nu else arbre: dessin(g, s_, detail),
                           x, sol(x, z) - 0.1, z, angle)
                if detail:
                    cercle_obstacle(obstacles, f"arbre-{groupe['id']}-{n}", x, z, 0.3, 3.0)
                n += 1
    return n


# ---------- ponts (#551) ----------

def ponts_decor(lots, detail, obstacles):
    """Ponts de fer du décor (`ponts` à `decor` de 1880.json, #552), hors du contour : poutres droites en croix de
    Saint-André, piles et culées de pierre."""
    fer, pierre = rgb('#4d4a48'), rgb(PIERRE)
    for pont in D.get('ponts_decor', []):
        if 'arches' in pont or pont.get('style') == 'suspendu':  # voir ponts()
            continue
        xa, za, ux, uz, lg = terrain.repere_pont(pont)
        travee, demi, haut = lg / pont['travees'], pont['largeur'] / 2, pont['poutre']
        angle = math.atan2(-uz, ux)

        def pose(t0, t1, v, y, large, epais, couleur, y1=None):
            """Barre de t0 à t1 le long du pont, à v m de l'axe, de l'altitude y à y1."""
            y1 = y if y1 is None else y1
            cle = lot(*terrain.point_pont(pont, (t0 + t1) / 2, v))
            s = []
            for t, y_ in ((t0, y), (t1, y1)):
                for dv, dy in ((-large / 2, 0), (large / 2, 0), (large / 2, epais), (-large / 2, epais)):
                    x, z = terrain.point_pont(pont, t, v + dv)
                    s.append((x, y_ + dy, z))
            f = [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
            lots.ajouter(cle, 'couleurs', couleur, s, f + [tuple(reversed(q)) for q in f])

        for a in range(pont['travees']):
            t0, t1 = a * travee, (a + 1) * travee
            y = terrain.niveau_tablier(pont, (t0 + t1) / 2)
            pose(t0, t1, 0, y - 0.6, pont['largeur'], 0.6, fer)
            for cote in (-1, 1):
                pose(t0, t1, cote * demi, y + haut - 0.4, 0.4, 0.4, fer)
                pose(t0, t1, cote * demi, y, 0.4, 0.4, fer)
                n = max(1, round(travee / haut)) if detail else max(1, round(travee / haut / 2))
                for k in range(n):
                    u0, u1 = t0 + travee * k / n, t0 + travee * (k + 1) / n
                    pose(u0, u1, cote * demi, y, 0.2, 0.3, fer, y + haut - 0.3)
                    pose(u0, u1, cote * demi, y + haut - 0.3, 0.2, 0.3, fer, y)
        for a in range(pont['travees'] + 1):
            t = a * travee
            x, z = terrain.point_pont(pont, t, 0)
            geo = Geo()
            culee = a in (0, pont['travees'])
            Pieces(geo).boite(x, -3, z, 22.0 if culee else 3.6, terrain.niveau_tablier(pont, t) - 0.6 + 3,
                              pont['largeur'] + (6 if culee else 2), pierre, angle=angle)
            lots.ajouter(lot(x, z), 'couleurs', pierre, geo.s, geo.f)
            if culee and dans_contour(x, z):
                polygone_obstacle(obstacles, f"{pont['id']}-culee-{a}", x, z, 22.0, pont['largeur'] + 6,
                                  terrain.niveau_tablier(pont, t), angle)
    return sum('arches' not in p for p in D.get('ponts_decor', []))


CHAUSSEE = 1.2   # m : épaisseur du tablier au-dessus des arches
PILE = 4.0       # m : largeur d'une pile
MONTANTS = 8     # morceaux par arche


def ponts(lots, detail):
    """Ponts praticables (`ponts` de 1880.json) : tablier au niveau du relief (terrain.poser_ponts()), arches en plein
    ou anse de panier, piles et parapets. Un dessin simple, qu'un monument fait à la main peut remplacer."""
    pierre, sombre = rgb(PIERRE, 1.12), rgb(PIERRE, 0.8)
    au_loin = [dict(p, ferme=None) for p in D.get('ponts_decor', []) if 'arches' in p or p.get('style') == 'suspendu']  # hors de la promenade (#751)
    for pont in PONTS + au_loin:
        if pont.get('monument'):  # dessiné par le script de son monument (#553)
            continue
        if pont.get('style') == 'suspendu':
            pont_suspendu.dessiner(sys.modules[__name__], lots, pont, detail)
            continue
        if pont.get('style') == 'levis':
            pont_levis.dessiner(sys.modules[__name__], lots, pont, detail)
            continue
        if pont.get('style'):
            pont_soigne(lots, pont, detail)
            continue
        lg = terrain.repere_pont(pont)[4]
        arches, demi = pont['arches'], pont['largeur'] / 2
        travee = lg / arches

        def p(t, v, y, pont_=pont):
            x, z = terrain.point_pont(pont_, t, v)
            return (x, y, z)

        def plaque(pts, vers, couleur, matiere='couleurs', uv=None):
            """Quadrilatère tourné vers `vers` ((t, v, y) dans le repère du pont), rangé dans la case de son centre."""
            cle = lot(sum(q[0] for q in pts) / 4, sum(q[2] for q in pts) / 4)
            _, _, ux, uz, _ = terrain.repere_pont(pont)
            dehors = (ux * vers[0] - uz * vers[1], vers[2], uz * vers[0] + ux * vers[1])
            i, j = ([q[k] - pts[0][k] for k in range(3)] for q in (pts[2], pts[1]))
            normale = (i[1] * j[2] - i[2] * j[1], i[2] * j[0] - i[0] * j[2], i[0] * j[1] - i[1] * j[0])
            face = (0, 1, 2, 3) if sum(m * n for m, n in zip(normale, dehors)) < 0 else (3, 2, 1, 0)
            if not detail or uv is None:
                lots.ajouter(cle, 'couleurs', couleur, pts, [face])
            else:
                lots.ajouter(cle, matiere, couleur, pts, [face], [[uv[k] for k in face]])

        def dessus(t, v):
            return altitude(*terrain.point_pont(pont, t, v)) + 0.03

        for a in range(arches):
            for m in range(MONTANTS):
                t0, t1 = (travee * (a + k / MONTANTS) for k in (m, m + 1))
                # Sous-face de l'arche : du niveau de l'eau aux piles, jusque sous la chaussée au milieu
                bas = []
                for t in (t0, t1):
                    u = min(1.0, abs(t - travee * (a + 0.5)) / (travee / 2 - PILE / 2))
                    cle_ = terrain.niveau_tablier(pont, travee * (a + 0.5)) - CHAUSSEE
                    bas.append(min(1.0 + (cle_ - 1.0) * math.sqrt(max(0.0, 1 - u * u)),
                                   terrain.niveau_tablier(pont, t) - CHAUSSEE))
                hauts = [[dessus(t, v) for v in (-demi, demi)] for t in (t0, t1)]
                # Chaussée en trois bandes : l'ombre cuite au pied des parapets reste au bord
                for va, vb in ((-demi, 1.5 - demi), (1.5 - demi, demi - 1.5), (demi - 1.5, demi)):
                    coins = ((t0, va), (t1, va), (t1, vb), (t0, vb))
                    plaque([p(t, v, dessus(t, v)) for t, v in coins], (0, 0, 1), rgb(SOL), 'paves',
                           [(t / PAVE, v / PAVE) for t, v in coins])
                plaque([p(t0, -demi, bas[0]), p(t1, -demi, bas[1]), p(t1, demi, bas[1]), p(t0, demi, bas[0])],
                       (0, 0, -1), sombre)
                for cote in (-1, 1):
                    v, y = cote * demi, (cote + 1) // 2
                    plaque([p(t0, v, bas[0]), p(t1, v, bas[1]), p(t1, v, hauts[1][y]), p(t0, v, hauts[0][y])],
                           (0, cote, 0), pierre, 'pierre', [(t0 / MOTIF, bas[0] / MOTIF), (t1 / MOTIF, bas[1] / MOTIF),
                                      (t1 / MOTIF, hauts[1][y] / MOTIF), (t0 / MOTIF, hauts[0][y] / MOTIF)])
                    w = v + cote * terrain.PARAPET
                    h0, h1 = (hauts[k][y] + terrain.HAUT_PARAPET for k in (0, 1))
                    plaque([p(t0, v, hauts[0][y]), p(t1, v, hauts[1][y]), p(t1, v, h1), p(t0, v, h0)],
                           (0, -cote, 0), pierre)
                    plaque([p(t0, v, h0), p(t1, v, h1), p(t1, w, h1), p(t0, w, h0)], (0, 0, 1), pierre)
                    plaque([p(t0, w, h0 - 1.4), p(t1, w, h1 - 1.4), p(t1, w, h1), p(t0, w, h0)],
                           (0, cote, 0), pierre)
        for a in range(1, arches):  # piles, avec un peu d'avance sur le fleuve
            t, large = travee * a, demi + 1.6
            coins = [(t - PILE / 2, -large), (t + PILE / 2, -large), (t + PILE / 2, large), (t - PILE / 2, large)]
            haut = 3.2
            for (ta, va), (tb, vb) in zip(coins, coins[1:] + coins[:1]):
                plaque([p(ta, va, -3), p(tb, vb, -3), p(tb, vb, haut), p(ta, va, haut)],
                       (ta + tb - 2 * t, va + vb, 0), pierre)
            plaque([p(t_, v_, haut) for t_, v_ in coins], (0, 0, 1), pierre)
        if pont.get('ferme') is not None and detail:
            barriere(lots, pont, dessus)
    return len(PONTS) + len(au_loin)


PAS_ARCHE = 10   # morceaux par arche d'un pont soigné
FER, GARDE_CORPS = '#4a5550', '#3c4440'


def decoupe(t0, t1, pas):
    """De t0 à t1, en morceaux égaux de `pas` m au plus."""
    n = max(1, math.ceil((t1 - t0) / pas))
    return [t0 + (t1 - t0) * k / n for k in range(n + 1)]


def au_dessus_de_l_eau(pont):
    """(début, fin) de la partie du pont qui passe au-dessus de l'eau : c'est elle que ses arches se partagent."""
    lg = terrain.repere_pont(pont)[4]
    ts = [t for t in decoupe(0, lg, 0.5) if sur_l_eau(*terrain.point_pont(pont, t, 0)[:2])]
    return (ts[0], ts[-1]) if ts else (0, lg)


def pont_soigne(lots, pont, detail):
    """Pont à `style` (#751) : `pierre` (bandeau d'arche, corniche, avant-becs arrondis) ou `fer` (arcs minces, montants, garde-corps à jour).
    Même tablier et mêmes parapets que ponts() : le terrain n'en sait rien. `pile` : largeur d'une pile (m) ; `naissance` : altitude des
    naissances de l'arche."""
    decor = pont.get('decor')
    detail = detail and not decor
    fer = pont['style'] == 'fer'
    lg = terrain.repere_pont(pont)[4]
    arches, demi, pile = pont['arches'], pont['largeur'] / 2, pont.get('pile', PILE)
    naissance = pont.get('naissance', 1.0)
    debut, fin = au_dessus_de_l_eau(pont)
    travee_egale = (fin - debut) / arches
    # Bords des arches, en t, d'une rive à l'autre ; `portees` (#755) : largeurs relatives, si elles ne sont pas toutes égales
    portees = pont.get('portees')
    limites = [debut + (fin - debut) * sum(portees[:a]) / sum(portees) for a in range(arches + 1)] if portees else [debut + travee_egale * a for a in range(arches + 1)]
    _, _, ux, uz, _ = terrain.repere_pont(pont)
    pierre, clair, sombre = rgb(PIERRE, 1.12), rgb(PIERRE, 1.24), rgb(PIERRE, 0.8)
    metal, garde = rgb(FER), rgb(GARDE_CORPS)
    epais = 0.7 if fer else CHAUSSEE
    refuges = pont.get('refuges') if detail else None
    refuges = refuges or {'t': [], 'rayon': 0}

    def p(t, v, y):
        x, z = terrain.point_pont(pont, t, v)
        return (x, y, z)

    def plaque(pts, vers, couleur, matiere='couleurs', uv=None):
        """Quadrilatère tourné vers `vers` ((t, v, y) dans le repère du pont)."""
        cx, cz = sum(q[0] for q in pts) / 4, sum(q[2] for q in pts) / 4
        cle = f'{quartier(cx, cz)}-loin' if decor else lot(cx, cz)
        dehors = (ux * vers[0] - uz * vers[1], vers[2], uz * vers[0] + ux * vers[1])
        i, j = ([q[k] - pts[0][k] for k in range(3)] for q in (pts[2], pts[1]))
        normale = (i[1] * j[2] - i[2] * j[1], i[2] * j[0] - i[0] * j[2], i[0] * j[1] - i[1] * j[0])
        face = (0, 1, 2, 3) if sum(m * n for m, n in zip(normale, dehors)) < 0 else (3, 2, 1, 0)
        if not detail or uv is None:
            lots.ajouter(cle, 'couleurs', couleur, pts, [face])
        else:
            lots.ajouter(cle, matiere, couleur, pts, [face], [[uv[k] for k in face]])

    def portee(a):
        return limites[a + 1] - limites[a] if portees else travee_egale

    def dessus(t, v=0):
        return terrain.niveau_tablier(pont, t) if decor else altitude(*terrain.point_pont(pont, t, v)) + 0.03

    def intrados(t, a):
        """Dessous de l'arche `a`, en t ; hors des arches, la naissance : un mur plein."""
        travee = portee(a)
        milieu = limites[a] + travee * 0.5 if portees else debut + travee * (a + 0.5)
        u = min(1.0, abs(t - milieu) / (travee / 2 - pile / 2))
        cle_ = terrain.niveau_tablier(pont, milieu) - epais
        return min(naissance + (cle_ - naissance) * math.sqrt(max(0.0, 1 - u * u)), terrain.niveau_tablier(pont, t) - epais)

    for a in range(arches):
        # Plus de points aux naissances, où l'arche est raide
        travee = portee(a)
        ouverture = travee / 2 - pile / 2
        d = limites[a]
        ts = [d] + [d + travee / 2 - ouverture * math.cos(math.pi * k / PAS_ARCHE) for k in range(PAS_ARCHE + 1)] + [d + travee]
        bords = [r + s * refuges['rayon'] for r in refuges['t'] for s in (-1, 1)]  # le parapet s'ouvre devant les refuges (#753)
        if bords:
            ts = sorted(set(ts) | {b for b in bords if d < b < d + travee})
        if a == 0 and debut > 0:  # abords, sur la terre : morceaux de 8 m au plus, le tablier suit le relief
            ts = decoupe(0, debut, 8)[:-1] + ts
        if a == arches - 1 and fin < lg:
            ts += decoupe(fin, lg, 8)[1:]
        for t0, t1 in zip(ts, ts[1:]):
            b0, b1 = intrados(t0, a), intrados(t1, a)
            hauts = [[dessus(t, v) for v in (-demi, demi)] for t in (t0, t1)]
            bandes = ((-demi, 1.5 - demi), (1.5 - demi, demi - 1.5), (demi - 1.5, demi)) if not decor else ((-demi, demi),)
            for k, (va, vb) in enumerate(bandes):  # trottoirs clairs de part et d'autre de la chaussée
                coins = ((t0, va), (t1, va), (t1, vb), (t0, vb))
                plaque([p(t, v, dessus(t, v)) for t, v in coins], (0, 0, 1), rgb(SOL, 1.0 if k == 1 or decor else 1.12), 'paves',
                       [(t / PAVE, v / PAVE) for t, v in coins])
            plaque([p(t0, -demi, b0), p(t1, -demi, b1), p(t1, demi, b1), p(t0, demi, b0)], (0, 0, -1), rgb(FER, 0.7) if fer else sombre)
            for cote in (-1, 1):
                v, y = cote * demi, (cote + 1) // 2
                h0, h1 = hauts[0][y], hauts[1][y]
                w = v + cote * terrain.PARAPET
                if fer:
                    for y0, y1, e in ((b0, b1, 0.75), (h0 - 0.75, h1 - 0.75, 0.75)):  # arc de rive, longeron
                        plaque([p(t0, v, y0), p(t1, v, y1), p(t1, v, y1 + e), p(t0, v, y0 + e)], (0, cote, 0), metal)
                        plaque([p(t0, v, y0), p(t1, v, y1), p(t1, v, y1 + e), p(t0, v, y0 + e)], (0, -cote, 0), metal)
                    if h0 - 0.7 - b0 > 0.9:  # montant entre l'arc et le longeron
                        for sens in (cote, -cote):
                            plaque([p(t0 - 0.14, v, b0), p(t0 + 0.14, v, b0), p(t0 + 0.14, v, h0), p(t0 - 0.14, v, h0)], (0, sens, 0), metal)
                else:
                    plaque([p(t0, v, b0), p(t1, v, b1), p(t1, v, h1), p(t0, v, h0)], (0, cote, 0), pierre, 'pierre',
                           [(t0 / MOTIF, b0 / MOTIF), (t1 / MOTIF, b1 / MOTIF), (t1 / MOTIF, h1 / MOTIF), (t0 / MOTIF, h0 / MOTIF)])
                    s = v + cote * 0.06
                    if b0 > naissance or b1 > naissance:  # bandeau de l'arche, un peu en avant du tympan
                        plaque([p(t0, s, b0), p(t1, s, b1), p(t1, s, min(b1 + 0.6, h1)), p(t0, s, min(b0 + 0.6, h0))], (0, cote, 0), clair)
                    if any(abs((t0 + t1) / 2 - r) < refuges['rayon'] for r in refuges['t']):
                        continue
                    c = v + cote * 0.45  # corniche au pied du parapet
                    plaque([p(t0, c, h0 - 0.35), p(t1, c, h1 - 0.35), p(t1, c, h1), p(t0, c, h0)], (0, cote, 0), clair)
                    plaque([p(t0, v, h0 - 0.35), p(t1, v, h1 - 0.35), p(t1, c, h1 - 0.35), p(t0, c, h0 - 0.35)], (0, 0, -1), sombre)
                    plaque([p(t0, v, h0), p(t1, v, h1), p(t1, c, h1), p(t0, c, h0)], (0, 0, 1), clair)
                hp = terrain.HAUT_PARAPET
                if fer:  # garde-corps à jour : deux lisses, un poteau par morceau
                    for e, haut in ((0.1, 0.12), (hp - 0.1, 0.1)):
                        for sens in (cote, -cote):
                            plaque([p(t0, v, h0 + e), p(t1, v, h1 + e), p(t1, v, h1 + e + haut), p(t0, v, h0 + e + haut)], (0, sens, 0), garde)
                    n = max(1, round((t1 - t0) / 1.2)) if detail else 1
                    for k in range(n):
                        t = t0 + (t1 - t0) * k / n
                        h = h0 + (h1 - h0) * k / n
                        for sens in (cote, -cote):
                            plaque([p(t - 0.04, v, h), p(t + 0.04, v, h), p(t + 0.04, v, h + hp), p(t - 0.04, v, h + hp)], (0, sens, 0), garde)
                else:
                    plaque([p(t0, v, h0), p(t1, v, h1), p(t1, v, h1 + hp), p(t0, v, h0 + hp)], (0, -cote, 0), pierre)
                    plaque([p(t0, v, h0 + hp), p(t1, v, h1 + hp), p(t1, w, h1 + hp), p(t0, w, h0 + hp)], (0, 0, 1), clair)
                    plaque([p(t0, w, h0), p(t1, w, h1), p(t1, w, h1 + hp), p(t0, w, h0 + hp)], (0, cote, 0), pierre)
    for r in refuges['t']:
        refuge(pont, r, refuges['rayon'], min(naissance + 2.4, dessus(r) - 2.5), plaque, p, dessus, pierre, clair)
    if pont.get('consoles') and detail:
        consoles(pont, lg, debut, fin, plaque, p, dessus, clair, sombre)
    for a in range(1, arches):  # piles et leurs becs, coiffés d'un chaperon
        t, r = limites[a], pile / 2
        haut = min(naissance + 2.4, intrados(limites[a] + portee(a) * 0.5 if portees else debut + travee_egale * (a + 0.5), a) - 0.4)
        bec = [(t - r, demi), (t - r * 0.7, demi + r * 0.72), (t, demi + r * 1.15), (t + r * 0.7, demi + r * 0.72), (t + r, demi)]
        for cote in (-1, 1):
            for (ta, va), (tb, vb) in zip(bec, bec[1:]):
                vers = ((ta + tb) / 2 - t, cote * ((va + vb) / 2 - demi), 0)
                plaque([p(ta, cote * va, -3), p(tb, cote * vb, -3), p(tb, cote * vb, haut), p(ta, cote * va, haut)], vers, pierre, 'pierre',
                       [(ta / MOTIF, -3 / MOTIF), (tb / MOTIF, -3 / MOTIF), (tb / MOTIF, haut / MOTIF), (ta / MOTIF, haut / MOTIF)])
                sommet = p(t, cote * demi, haut + r * 0.8)
                plaque([p(ta, cote * va, haut), p(tb, cote * vb, haut), sommet, sommet], (vers[0], vers[1], 1), clair)
        for bord in (-1, 1):  # flancs de la pile, sous l'arche
            plaque([p(t + bord * r, -demi, -3), p(t + bord * r, demi, -3), p(t + bord * r, demi, naissance), p(t + bord * r, -demi, naissance)],
                   (bord, 0, 0), sombre)
    for t, bord in ((debut + pile / 2, 1), (fin - pile / 2, -1)):  # culées
        plaque([p(t, -demi, -3), p(t, demi, -3), p(t, demi, naissance), p(t, -demi, naissance)], (bord, 0, 0), sombre)
        for cote in (-1, 1):
            u = debut if bord > 0 else fin
            plaque([p(t, cote * demi, -3), p(u, cote * demi, -3), p(u, cote * demi, naissance), p(t, cote * demi, naissance)], (0, cote, 0), pierre)
    if pont.get('ferme') is not None and detail:
        barriere(lots, pont, dessus)


def refuge(pont, t, rayon, bas, plaque, p, dessus, pierre, clair):
    """Demi-lunes d'une pile (#753) : tourelle montée sur le bec, sol, parapet arrondi, banc de pierre à l'intérieur."""
    y, banc, hp = dessus(t), 0.46, terrain.HAUT_PARAPET
    for cote in (-1, 1):
        dehors, mur, siege = (terrain.contour_refuge(pont, t, cote, r) for r in (rayon, rayon - terrain.PARAPET, rayon - terrain.BANC))
        for k in range(terrain.PANS_REFUGE):
            (ta, va), (tb, vb) = dehors[k], dehors[k + 1]
            (tc, vc), (td, vd) = mur[k], mur[k + 1]
            (te, ve), (tf, vf) = siege[k], siege[k + 1]
            vers = ((ta + tb) / 2 - t, (va + vb) / 2 - cote * pont['largeur'] / 2, 0)
            rentre = (-vers[0], -vers[1], 0)
            plaque([p(ta, va, bas), p(tb, vb, bas), p(tb, vb, y + hp), p(ta, va, y + hp)], vers, pierre, 'pierre',
                   [(rayon * 0.4 * k / MOTIF, bas / MOTIF), (rayon * 0.4 * (k + 1) / MOTIF, bas / MOTIF),
                    (rayon * 0.4 * (k + 1) / MOTIF, (y + hp) / MOTIF), (rayon * 0.4 * k / MOTIF, (y + hp) / MOTIF)])
            for y0, y1, e in ((y - 0.35, y, 0.3), (y + hp - 0.16, y + hp, 0.1)):  # corniche et tablette en saillie
                (tg, vg), (th, vh) = ((t + (a - t) * (1 + e / rayon), b + vers_v * e) for a, b, vers_v in
                                      ((ta, va, cote * math.sin(math.pi * k / terrain.PANS_REFUGE)), (tb, vb, cote * math.sin(math.pi * (k + 1) / terrain.PANS_REFUGE))))
                plaque([p(tg, vg, y0), p(th, vh, y0), p(th, vh, y1), p(tg, vg, y1)], vers, clair)
                plaque([p(tg, vg, y1), p(th, vh, y1), p(tb, vb, y1), p(ta, va, y1)], (0, 0, 1), clair)
                plaque([p(tg, vg, y0), p(th, vh, y0), p(tb, vb, y0), p(ta, va, y0)], (0, 0, -1), pierre)
            plaque([p(ta, va, y + hp), p(tb, vb, y + hp), p(td, vd, y + hp), p(tc, vc, y + hp)], (0, 0, 1), clair)
            plaque([p(tc, vc, y + banc), p(td, vd, y + banc), p(td, vd, y + hp), p(tc, vc, y + hp)], rentre, pierre)
            plaque([p(tc, vc, y + banc), p(td, vd, y + banc), p(tf, vf, y + banc), p(te, ve, y + banc)], (0, 0, 1), clair)
            plaque([p(te, ve, y - 0.1), p(tf, vf, y - 0.1), p(tf, vf, y + banc), p(te, ve, y + banc)], rentre, pierre)
            v0 = cote * pont['largeur'] / 2  # sol, du tablier au pied du banc
            plaque([p(te, v0, y), p(tf, v0, y), p(tf, vf, y), p(te, ve, y)], (0, 0, 1), rgb(SOL, 1.12))


def consoles(pont, lg, debut, fin, plaque, p, dessus, clair, sombre):
    """Consoles à tête sculptée sous la corniche, tous les `consoles` m, entre les refuges (#753) : un coin et un visage à peine indiqué."""
    demi, r = pont['largeur'] / 2, pont.get('refuges')
    n = int((fin - debut) / pont['consoles'])
    for k in range(n):
        t = debut + (fin - debut) * (k + 0.5) / n
        if r and any(abs(t - x) < r['rayon'] + 0.3 for x in r['t']):
            continue
        y = dessus(t) - 0.36
        for cote in (-1, 1):
            v, e = cote * demi, cote * (demi + 0.42)
            plaque([p(t - 0.2, v + cote * 0.08, y - 0.75), p(t + 0.2, v + cote * 0.08, y - 0.75), p(t + 0.24, e, y), p(t - 0.24, e, y)], (0, cote, -0.3), clair)
            for s in (-1, 1):
                plaque([p(t + s * 0.2, v, y - 0.75), p(t + s * 0.24, v, y), p(t + s * 0.24, e, y), p(t + s * 0.2, v + cote * 0.08, y - 0.75)], (s, 0, 0), sombre)
            plaque([p(t - 0.13, v + cote * 0.34, y - 0.28), p(t + 0.13, v + cote * 0.34, y - 0.28), p(t + 0.13, v + cote * 0.42, y - 0.18), p(t - 0.13, v + cote * 0.42, y - 0.18)], (0, cote, 0), sombre)


def barriere(lots, pont, dessus):
    """Barrière de bois d'un pont fermé (#660) : poteaux et trois lisses."""
    t, demi = pont['ferme'], pont['largeur'] / 2
    x, z = terrain.point_pont(pont, t, 0)
    _, _, ux, uz, _ = terrain.repere_pont(pont)
    bois = rgb('#7a5f42')
    pc = Pieces(lots.lots.setdefault((lot(x, z), 'couleurs'), Geo()))
    y, n = dessus(t, 0), max(2, round(pont['largeur'] / 2))
    angle = math.atan2(-ux, -uz)  # long côté en travers du tablier
    for k in range(n + 1):
        a, b = terrain.point_pont(pont, t, (2 * k / n - 1) * (demi - 0.12))
        pc.boite(a, y - 0.2, b, 0.16, terrain.HAUT_BARRIERE + 0.2, 0.16, bois, angle)
    for h in (0.3, 0.65, 1.0):
        pc.boite(x, y + h, z, 2 * demi, 0.12, 0.07, bois, angle)


def pres_d_un_pont(x, z, marge):
    """Vrai si (x, z) est sous un pont ou à moins de `marge` m de lui."""
    for pont in PONTS:
        t, v = terrain.sur_pont(pont, x, z)
        if -marge <= t <= terrain.repere_pont(pont)[4] + marge and abs(v) <= pont['largeur'] / 2 + marge:
            return True
    return False


# ---------- bâtiments ----------

def palette_toits(couleurs, k):
    centres = random.sample(couleurs, k)
    for _ in range(12):
        groupes = [[] for _ in centres]
        for c in couleurs:
            groupes[min(range(k), key=lambda g: sum((a - b) ** 2 for a, b in zip(c, centres[g])))].append(c)
        centres = [[sum(v[i] for v in g) / len(g) for i in range(3)] if g else centres[n] for n, g in enumerate(groupes)]
    ravivees = []
    for c in centres:
        h, s, v = colorsys.rgb_to_hsv(*(x / 255 for x in c))
        # tuiles : tirées vers l'ocre rouge, plus saturées que sur la photo
        r, g, b = colorsys.hsv_to_rgb(h, min(1, s * 1.5 + 0.08), min(1, v * 1.2 + 0.08))
        ravivees.append((r, g, b, 1.0))
    return centres, ravivees


def normales(poly):
    """Normales extérieures des arêtes d'un polygone d'aire signée négative en (x, z)."""
    out = []
    for i in range(len(poly)):
        (xa, za), (xb, zb) = poly[i], poly[(i + 1) % len(poly)]
        lg = math.hypot(xb - xa, zb - za) or 1
        out.append((-(zb - za) / lg, (xb - xa) / lg))
    return out


def decaler(poly, d):
    """Polygone décalé de d (d > 0 vers l'extérieur), sommets déplacés sur leur bissectrice."""
    ns = normales(poly)
    res = []
    for i, (x, z) in enumerate(poly):
        a, b = ns[i - 1], ns[i]
        mx, mz = a[0] + b[0], a[1] + b[1]
        lg = math.hypot(mx, mz) or 1
        mx, mz = mx / lg, mz / lg
        k = d / max(0.35, mx * a[0] + mz * a[1])
        res.append((x + mx * k, z + mz * k))
    return res


def convexe(poly):
    signes = []
    for i in range(len(poly)):
        (xa, za), (xb, zb), (xc, zc) = poly[i - 1], poly[i], poly[(i + 1) % len(poly)]
        cr = (xb - xa) * (zc - zb) - (zb - za) * (xc - xb)
        if abs(cr) > 1e-6:
            signes.append(cr > 0)
    return len(set(signes)) <= 1


def largeur_min(poly):
    best = float('inf')
    for (nx, nz) in normales(poly):
        proj = [x * nx + z * nz for x, z in poly]
        best = min(best, max(proj) - min(proj))
    return best


def murs(lots, cle, poly, y0, y1, matiere, couleur, pas_v, largeur_motif=1, vu=None):
    """Murs de y0 à y1, travées de TRAVEE m (nombre entier par arête), v en étages entiers. `vu(poly, k)` : faux pour un côté à ne pas dessiner."""
    k = len(poly)
    etages = max(1, round((y1 - y0) / pas_v)) if pas_v else 1
    sommets, faces, uvs = [], [], []
    for i in range(k):
        if vu and not vu(poly, i):
            continue
        (xa, za), (xb, zb) = poly[i], poly[(i + 1) % k]
        lg = math.hypot(xb - xa, zb - za)
        travees = max(1, round(lg / TRAVEE)) if lg > 1.5 else 0.3
        b = len(sommets)
        sommets += [(xa, y0, za), (xb, y0, zb), (xb, y1, zb), (xa, y1, za)]
        faces.append((b, b + 1, b + 2, b + 3))
        u = travees / largeur_motif
        uvs.append([(0, 0), (u, 0), (u, etages), (0, etages)])
    lots.ajouter(cle, matiere, couleur, sommets, faces, uvs if matiere != 'couleurs' else None)


def batiment(lots, b, centres, tuiles, stats, detail, voisins=None, rues=None):
    poly = galeries.simplifier(b['emprise'])
    if len(poly) < 3:
        return
    aire = sum(x0 * z1 - x1 * z0 for (x0, z0), (x1, z1) in zip(poly, poly[1:] + poly[:1])) / 2
    if abs(aire) < 4:
        return
    if aire > 0:
        poly = poly[::-1]
    sols = [altitude(x, z) for x, z in poly]
    bas = max(min(sols), terrain.SOL_MIN) - 0.6
    haut = max(min(sols), terrain.SOL_MIN) + (b.get('hauteur') or terrain.HAUTEUR_DEFAUT)
    cx = sum(p[0] for p in poly) / len(poly)
    cz = sum(p[1] for p in poly) / len(poly)
    cle = lot(cx, cz)
    graine = int(abs(cx * 7.3 + cz * 3.1))
    facade = rgb(FACADES[graine % len(FACADES)], 0.93 + (graine % 7) / 60)
    if ZINC:
        poly = immeubles_zinc.contour_simple(b['emprise'], 0.6) or poly
        immeubles_zinc.immeuble(sys.modules[__name__], lots, cle, poly, bas + 0.6, haut, graine, detail)
        stats['pentes'] += 1
        return
    tuile = tuiles[min(range(len(centres)), key=lambda g: sum((a - c) ** 2 for a, c in zip(b['toit'], centres[g])))] \
        if b.get('toit') else tuiles[0]
    if HAUTS:
        poly = immeubles_zinc.contour_simple(b['emprise'], 0.2) or poly
        pentu = immeubles_hauts.immeuble(sys.modules[__name__], lots, cle, poly, bas + 0.6, haut, graine, detail, tuile, voisins, b['emprise'], b.get('aspect') == 'pierre',
                                         immeubles_zinc.contour_simple(b['emprise'], 0.8))
        stats['pentes' if pentu else 'plats'] += 1
        return
    if COMBLES:
        poly = immeubles_zinc.contour_simple(b['emprise'], 0.45 if detail else 1.0) or poly
        stats['lucarnes'] = stats.get('lucarnes', 0) + immeubles_combles.maison(sys.modules[__name__], lots, cle, poly, bas + 0.6, haut, graine, detail, tuile, voisins,
                                                                                 rues, b['emprise'], b.get('aspect') == 'pierre')
        stats['pentes'] += 1
        return
    # Murs : rez-de-chaussée, puis étages (sauf construction basse) ; murs unis en allégé
    if not detail:
        murs(lots, cle, poly, bas, haut, 'couleurs', facade, None)
    elif b.get('galerie'):  # rez-de-chaussée en retrait sous l'étage ; le mur des arcades est dessiné par son monument (#722)
        plafond = max(sol(x, z) for x, z in b['galerie']['face']) + galeries.PLAFOND
        murs(lots, cle, b['galerie']['sol'], bas, plafond, 'rdc', facade, None, 2)
        murs(lots, cle, poly, plafond, haut, 'etages', facade, ETAGE)
    elif haut - bas > RDC + 2:
        murs(lots, cle, poly, bas, bas + RDC, 'rdc', facade, None, 2)
        murs(lots, cle, poly, bas + RDC, haut, 'etages', facade, ETAGE)
    else:
        murs(lots, cle, poly, bas, haut, 'rdc', facade, None, 2)
    # Toit
    w = largeur_min(poly)
    k = len(poly)
    if convexe(poly) and k <= 12 and 3 < w < 30 and abs(aire) < 1500:
        debord = DEBORD if detail else 0.0
        r = min(0.48 * w, 7.0) + debord
        bord = decaler(poly, debord)
        faite = decaler(poly, -r + debord) if r < 0.5 * w + debord else decaler(poly, -(0.5 * w - 0.05))
        rise = r * PENTE
        sommets = [(x, haut, z) for x, z in poly] + [(x, haut - debord * PENTE, z) for x, z in bord] + \
                  [(x, haut + rise - debord * PENTE, z) for x, z in faite]
        faces = [(k + i, k + (i + 1) % k, 2 * k + (i + 1) % k, 2 * k + i) for i in range(k)]  # pans
        if detail:  # tuiles canal (texture des monuments) : u le long de l'égout, v dans la pente (#520, partie 3)
            uvs = []
            for i, f in enumerate(faces):
                (xa, za), (xb, zb) = bord[i], bord[(i + 1) % k]
                lg = math.hypot(xb - xa, zb - za) or 1.0
                dx, dz = (xb - xa) / lg, (zb - za) / lg
                uvs.append([((((sommets[n][0] - xa) * dx + (sommets[n][2] - za) * dz) / MOTIF),
                             abs((sommets[n][0] - xa) * dz - (sommets[n][2] - za) * dx) * math.hypot(1, PENTE) / MOTIF)
                            for n in f])
            lots.ajouter(cle, 'tuiles', tuile, sommets, faces, uvs)
            faces = []
        faces.append(tuple(2 * k + i for i in range(k)))  # faîtage (presque une ligne)
        lots.ajouter(cle, 'couleurs', tuile, sommets, faces)
        if detail:
            dessous = [(i, k + i, k + (i + 1) % k, (i + 1) % k) for i in range(k)]  # sous-face du débord
            lots.ajouter(cle, 'couleurs', rgb('#8a7a66'), sommets, dessous)
        stats['pentes'] += 1
    else:
        sommets = [(x, haut, z) for x, z in poly]
        lots.ajouter(cle, 'couleurs', tuple(c * 0.92 for c in tuile[:3]) + (1.0,), sommets, [tuple(range(k))])
        if detail:  # acrotère : un petit muret au bord du toit plat
            dedans = decaler(poly, -0.35)
            s2 = [(x, haut, z) for x, z in poly] + [(x, haut + 0.7, z) for x, z in poly] + \
                 [(x, haut + 0.7, z) for x, z in dedans]
            f2 = [(i, (i + 1) % k, k + (i + 1) % k, k + i) for i in range(k)] + \
                 [(k + i, k + (i + 1) % k, 2 * k + (i + 1) % k, 2 * k + i) for i in range(k)]
            lots.ajouter(cle, 'couleurs', facade, s2, f2)
        stats['plats'] += 1


# ---------- éclairage précalculé (#520) ----------

# Occlusion ambiante « cuite » dans les couleurs des sommets : le pied des murs, les rues étroites, les cours et le
# dessous des avancées s'assombrissent doucement, sans aucun coût au rendu (même nombre de sommets, même matière).
# Seulement l'occlusion (la part du ciel vue de chaque point) : elle ne dépend pas de la direction du soleil, donc
# reste juste pour toutes les ambiances de lumière ; les ombres du soleil sont calculées par le jeu (#520, partie 2).
AO_DISTANCE = 7.0   # m : au-delà, un obstacle n'assombrit plus (une rue de 7 m garde du ciel au milieu)
AO_ECHANTILLONS = 64  # rayons par sommet (Cycles) : assez pour un dégradé lisse, quelques secondes
AO_PLANCHER = 0.42   # part de la lumière gardée au fond d'un recoin fermé (jamais de noir pur)


def cuire_occlusion():
    """Cuit l'occlusion ambiante (Cycles, cible « couleurs des sommets ») et la multiplie dans la couleur `Col` de
    chaque maillage du décor. Les pièces répétées (maillages partagés : étals, tonneaux, bateaux) et l'eau ne sont pas
    cuites, mais assombrissent leurs voisins. Graine fixe : mêmes entrées, mêmes couleurs."""
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = AO_ECHANTILLONS
    scene.cycles.seed = GRAINE
    scene.cycles.use_denoising = False
    if scene.world is None:
        scene.world = bpy.data.worlds.new('ciel')
    scene.world.light_settings.distance = AO_DISTANCE
    cuits = [o for o in scene.objects if o.type == 'MESH' and o.data.users == 1
             and not o.name.endswith(('-eau', '-ecume', '-loin-couleurs', '-loin-facade', '-loin-zinc')) and 'Col' in o.data.color_attributes]
    if not cuits:
        return 0
    for o in scene.objects:
        o.select_set(False)
    for o in cuits:
        ao = o.data.color_attributes.new('AO', 'BYTE_COLOR', 'CORNER')
        o.data.color_attributes.active_color = ao
        o.select_set(True)
    bpy.context.view_layer.objects.active = cuits[0]
    bpy.ops.object.bake(type='AO', target='VERTEX_COLORS')
    for o in cuits:
        col = o.data.color_attributes['Col']
        ao = o.data.color_attributes['AO']
        ombres = [a.color[0] for a in ao.data]
        if VILLE.get('ombre_par_sommet'):  # les deux triangles d'un rectangle ont la même ombre à leurs sommets communs (#886)
            groupes = {}
            for t in o.data.polygons:
                n = tuple(round(x, 2) for x in t.normal)
                for k in t.loop_indices:
                    groupes.setdefault((o.data.loops[k].vertex_index, n), []).append(k)
            for g in groupes.values():
                m = sum(ombres[k] for k in g) / len(g)
                for k in g:
                    ombres[k] = m
        for c, ombre in zip(col.data, ombres):
            f = AO_PLANCHER + (1 - AO_PLANCHER) * ombre
            r, g, b, al = c.color
            c.color = (r * f, g * f, b * f, al)
        o.data.color_attributes.remove(ao)
        o.data.color_attributes.active_color = col
    return len(cuits)


# ---------- monuments faits à la main (#490) ----------

class Atelier:
    """Ce que voit le script d'un monument (outils/blender/monuments/formes.py) : sa géométrie va dans la case du
    centre du monument ; en allégé, les matières texturées deviennent des couleurs unies."""

    def __init__(self, lots, monument, detail):
        self.lots = lots
        self.monument = monument
        self.detail = detail
        pts = [p for x in monument.get('pieces', []) for p in x['emprise']] + \
              [p for x in monument.get('murs', []) for p in x['ligne']]
        # Monument lointain : à part, dans <ville>-lointain.glb
        self.cle = 'lointain' if 'lointain' in monument else None if monument.get('reparti') or not pts else \
            lot(sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts))
        self.rgb = rgb
        self.sol, self.dessus_du_sol = sol, dessus_du_sol
        self.reparti = monument.get('reparti', False)
        # Monument qui est un pont : son entrée de `ponts`, le relief et les outils de terrain.py (#553)
        self.pont = next((p for p in PONTS if p['id'] == monument.get('pont')), None)
        # Escalier ou galerie où l'on marche (`rampes`, #665)
        self.rampe = next((r for r in D.get('rampes', []) if r['monument'] == monument['id']), None)
        self.terrain = terrain
        self.relief = D['relief']

    def ajouter(self, matiere, couleur, sommets, faces, uvs=None):
        if not self.detail or matiere == 'couleurs':
            matiere, uvs = 'couleurs', None
        cle = self.cle
        if self.reparti:  # monument étendu : la case de cette face, pas celle du centre
            cle = lot(sum(s[0] for s in sommets) / len(sommets), sum(s[2] for s in sommets) / len(sommets))
        self.lots.ajouter(cle, matiere, couleur, sommets, faces, uvs)


PIED_SILHOUETTE = 15.0                  # m : murs prolongés sous le sol, l'horizon coupe leur pied (sinon ils y flotteraient)


class Silhouette(Atelier):
    """Monument de la ville qu'on voit de loin (`silhouette` de 1880.json, #554) : sa version allégée, d'une seule matière, dans
    son propre objet de <ville>-lointain.glb. Le jeu la montre quand le vrai monument se perd dans la brume, et la voile de sa
    propre brume (src/logique/lointain.js)."""

    def __init__(self, lots, monument):
        super().__init__(lots, dict(monument, reparti=False), False)
        self.cle = f"lointain-{monument['id']}"

    def ajouter(self, matiere, couleur, sommets, faces, uvs=None):
        enfouis = [(x, y - PIED_SILHOUETTE if y < sol(x, z) + 0.3 else y, z) for x, y, z in sommets]
        super().ajouter('couleurs', couleur, enfouis, faces)


def silhouettes():
    """Objets des silhouettes, créés après la cuisson de l'occlusion : ils ne doivent pas assombrir les vrais monuments."""
    lots = Lots()
    for m, script in MONUMENTS:
        if m.get('silhouette'):
            script.construire(Silhouette(lots, m))
    if lots.lots:
        lots.creer({'couleurs': matiere_couleurs('silhouettes')})


def interieurs(lus, batiments, matieres):
    """Objets des passages couverts (#864), créés après la cuisson de l'occlusion : leur lumière est calculée à part. Matières à une seule face."""
    if not lus:
        return
    lots = Lots()
    passages_couverts.dessiner(sys.modules[__name__], lots, lus, batiments)
    images = {nom: next(n.image for n in matieres[nom].node_tree.nodes if n.type == 'TEX_IMAGE') for nom in ('paves', 'pierre')}
    propres = {nom: matiere_couleurs(f'passage-{nom}', images.get(nom)) for nom in {m for _, m in lots.lots}}
    for nom, m in propres.items():
        m.use_backface_culling = True
        if nom == 'flamme':
            bsdf = m.node_tree.nodes.get('Principled BSDF')
            bsdf.inputs['Emission Color'].default_value = (1.0, 0.6, 0.22, 1)
            bsdf.inputs['Emission Strength'].default_value = 1.0
    lots.creer(propres)
    for obj in bpy.context.scene.objects:          # un sommet par coin de carreau, pas quatre
        if obj.name.startswith('passage-') and obj.name.endswith(('-paves', '-pierre')):
            bm = bmesh.new()
            bm.from_mesh(obj.data)
            bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.002)
            bm.to_mesh(obj.data)
            bm.free()


def materiau_or():
    """Or de la statue d'un monument lointain : couleur des sommets, un peu métallique, émissive (elle brille de
    loin, même à contre-jour ; le jeu la fait scintiller)."""
    m = matiere_couleurs('or')
    bsdf = m.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Metallic'].default_value = 0.6
    bsdf.inputs['Roughness'].default_value = 0.35
    bsdf.inputs['Emission Color'].default_value = (1.0, 0.62, 0.12, 1)
    bsdf.inputs['Emission Strength'].default_value = 1.0
    return m


def monuments(lots, matieres, detail):
    """Monuments faits à la main ; les lointains (un seul modèle, détaillé) seulement en détaillé."""
    for m, script in MONUMENTS:
        if 'lointain' in m and not detail:
            continue
        script.construire(Atelier(lots, m, detail))
        if 'lointain' in m and 'or' not in matieres:
            matieres['or'] = materiau_or()
        if detail:
            for nom, dessin in script.TEXTURES.items():
                if nom not in matieres:
                    matieres[nom] = matiere_couleurs(nom, texture(nom, 128, dessin))
    return len(MONUMENTS)


# ---------- pièces (construites autour de l'origine, posées en instances) ----------

class Pieces:
    """Petites formes à couleurs par sommet, ajoutées à une géométrie (pièce instanciée ou lot)."""

    def __init__(self, geo):
        self.geo = geo

    def ajouter(self, couleur, s, f):
        self.geo.ajouter(couleur, s, f + [tuple(reversed(x)) for x in f])

    def boite(self, cx, y0, cz, lx, hy, lz, couleur, angle=0.0, haut_x=None):
        """Boîte de base (lx × lz) centrée en (cx, cz), de y0 à y0 + hy, tournée de `angle` ; `haut_x` : largeur du
        dessus (sacs, jarres coniques)."""
        ca, sa = math.cos(angle), math.sin(angle)

        def p(u, v, y):
            return (cx + u * ca + v * sa, y, cz - u * sa + v * ca)
        hx, hz = lx / 2, lz / 2
        tx = (haut_x if haut_x is not None else lx) / 2
        tz = hz * (tx / hx) if haut_x is not None else hz
        s = [p(-hx, -hz, y0), p(hx, -hz, y0), p(hx, hz, y0), p(-hx, hz, y0),
             p(-tx, -tz, y0 + hy), p(tx, -tz, y0 + hy), p(tx, tz, y0 + hy), p(-tx, tz, y0 + hy)]
        self.ajouter(couleur, s, [(4, 5, 6, 7), (0, 3, 2, 1), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)])

    def cylindre(self, cx, y0, cz, r, hy, couleur, cotes=8, r_haut=None):
        rh = r if r_haut is None else r_haut
        s = [(cx + r * math.cos(2 * math.pi * i / cotes), y0, cz + r * math.sin(2 * math.pi * i / cotes)) for i in range(cotes)]
        s += [(cx + rh * math.cos(2 * math.pi * i / cotes), y0 + hy, cz + rh * math.sin(2 * math.pi * i / cotes)) for i in range(cotes)]
        f = [(i, (i + 1) % cotes, cotes + (i + 1) % cotes, cotes + i) for i in range(cotes)]
        f += [tuple(cotes + i for i in range(cotes)), tuple(reversed(range(cotes)))]
        self.ajouter(couleur, s, f)

    def boule(self, cx, cy, cz, r, couleur):
        """Octaèdre aplati (agrume, pomme, oignon) : 8 faces."""
        s = [(cx + r, cy, cz), (cx, cy, cz + r), (cx - r, cy, cz), (cx, cy, cz - r), (cx, cy + r * 0.9, cz), (cx, cy - r * 0.8, cz)]
        self.ajouter(couleur, s, [(0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4), (1, 0, 5), (2, 1, 5), (3, 2, 5), (0, 3, 5)])

    def poisson(self, cx, cy, cz, l, angle, couleur):
        """Poisson couché sur le flanc (#491, en relief) : museau, deux sections en losange, pédoncule, queue en V ; dos
        sombre, ventre clair, œil."""
        ca, sa = math.cos(angle), math.sin(angle)

        def p(u, v, y):
            return (cx + u * ca + v * sa, y, cz - u * sa + v * ca)
        e = l * 0.06  # demi-épaisseur
        sections = [(l * 0.2, l * 0.15), (-l * 0.1, l * 0.13)]
        s = [p(l / 2, 0, cy + e)]
        for u, w in sections:  # dos, dessus, ventre, dessous
            s += [p(u, w, cy + e), p(u, 0, cy + 2 * e), p(u, -w, cy + e), p(u, 0, cy)]
        s += [p(-l * 0.33, 0, cy + e), p(-l / 2, l * 0.15, cy + e * 1.2), p(-l / 2, -l * 0.15, cy + e * 1.2)]
        dos = tuple(min(1.0, c * 0.55) for c in couleur[:3]) + (1.0,)
        ventre = tuple(min(1.0, c * 1.25 + 0.1) for c in couleur[:3]) + (1.0,)
        self.ajouter(dos, s, [(0, 1, 2), (1, 5, 6, 2), (5, 9, 6), (0, 4, 1), (1, 4, 8, 5), (5, 8, 9)])
        self.ajouter(ventre, s, [(0, 2, 3), (2, 6, 7, 3), (6, 9, 7), (0, 3, 4), (3, 7, 8, 4), (7, 9, 8)])
        self.ajouter(couleur, s, [(9, 10, 11)])
        r = l * 0.025
        u0, v0, y0 = l * 0.32, l * 0.04, cy + 1.75 * e + 0.004
        self.ajouter((0.08, 0.08, 0.08, 1.0), [p(u0 + r, v0, y0), p(u0, v0 + r, y0), p(u0 - r, v0, y0), p(u0, v0 - r, y0)],
                     [(0, 1, 2, 3)])


def coque(geo, longueur, largeur, hauteur, couleur, mats=0):
    """Bateau à l'origine, proue vers +z : coque, pont, mâts et (trois mâts) vergues."""
    def p(u, v, y):  # u le long, v en travers
        return (v, y, u)
    L, W = longueur / 2, largeur / 2
    contour = [(L, 0), (L * 0.55, W), (-L * 0.8, W), (-L, W * 0.6), (-L, -W * 0.6), (-L * 0.8, -W), (L * 0.55, -W)]
    k = len(contour)
    sommets = [p(u * 0.85, v * 0.7, -0.2) for u, v in contour] + [p(u, v, hauteur) for u, v in contour]
    faces = [(i, (i + 1) % k, k + (i + 1) % k, k + i) for i in range(k)]
    geo.ajouter(couleur, sommets, faces + [tuple(reversed(f)) for f in faces])
    geo.ajouter(rgb('#a07c55'), sommets, [tuple(k + i for i in range(k))])  # pont
    for m in range(mats):
        u = (m - (mats - 1) / 2) * longueur * 0.28
        h = hauteur + longueur * (0.75 if m == mats // 2 else 0.62)
        r = max(0.12, longueur * 0.008)
        bx, by, bz = p(u, 0, hauteur)
        mat = [(bx - r, by, bz - r), (bx + r, by, bz - r), (bx + r, by, bz + r), (bx - r, by, bz + r)]
        mat += [(a, h, c) for a, _, c in mat]
        geo.ajouter(rgb('#5a4632'), mat, [(i, (i + 1) % 4, 4 + (i + 1) % 4, 4 + i) for i in range(4)])
        for hv in ((h * 0.55, h * 0.8) if mats >= 3 else ()):  # vergues : deux barres en travers
            a1, a2 = p(u, -largeur * 0.9, hv), p(u, largeur * 0.9, hv)
            vg = [(a1[0], hv, a1[2]), (a2[0], hv, a2[2]), (a2[0], hv + 0.25, a2[2]), (a1[0], hv + 0.25, a1[2])]
            geo.ajouter(rgb('#5a4632'), vg, [(0, 1, 2, 3), (3, 2, 1, 0)])


TEINTES_BARQUES = ['#f2efe6', '#2f5d8a', '#b8432f', '#e8c34a', '#3e7d5a', '#f2efe6']

# Route du ferry-boat (#516) : couloir balayé par sa coque (13,4 × 4 m, COQUE de tests/vehicule-scene.test.js) d'un
# embarcadère à l'autre, à quai aux deux bouts compris, élargi de DEGAGEMENT_FERRY de chaque côté. Aucun bateau du
# décor n'y est posé (tests/ferry.test.js le vérifie sur outils/ign/bateaux.json, avec la même géométrie).
COQUE_FERRY = (13.4, 4.0)
DEGAGEMENT_FERRY = 2.0


def rectangle(x, z, angle, longueur, largeur):
    """Coins d'un rectangle centré en (x, z), long côté sur le cap `angle` (direction (sin, cos), repère du jeu)."""
    s, c = math.sin(angle), math.cos(angle)
    return [(x + s * u + c * v, z + c * u - s * v)
            for u, v in ((longueur / 2, largeur / 2), (longueur / 2, -largeur / 2),
                         (-longueur / 2, -largeur / 2), (-longueur / 2, largeur / 2))]


def se_coupent(p, q):
    """Vrai si les polygones convexes p et q se chevauchent (axes séparateurs) ; se toucher ne compte pas."""
    for poly in (p, q):
        for i, (xa, za) in enumerate(poly):
            xb, zb = poly[(i + 1) % len(poly)]
            ax, az = -(zb - za), xb - xa
            a = [x * ax + z * az for x, z in p]
            b = [x * ax + z * az for x, z in q]
            if max(a) <= min(b) or max(b) <= min(a):
                return False
    return True


def couloir_du_ferry():
    """Rectangle de la route du ferry-boat du plan (élargi du dégagement), ou None si la scène n'a pas de ferry."""
    embarcaderes = PLAN.get('ferry', {}).get('embarcaderes', [])
    if len(embarcaderes) != 2:
        return None
    a, b = (e['bateau'] for e in embarcaderes)
    longueur, largeur = COQUE_FERRY
    return rectangle((a['x'] + b['x']) / 2, (a['z'] + b['z']) / 2, math.atan2(b['x'] - a['x'], b['z'] - a['z']),
                     math.hypot(b['x'] - a['x'], b['z'] - a['z']) + longueur + 2 * DEGAGEMENT_FERRY,
                     largeur + 2 * DEGAGEMENT_FERRY)


def sur_la_route_du_ferry(x, z, angle, longueur, largeur):
    couloir = couloir_du_ferry()
    return couloir is not None and se_coupent(couloir, rectangle(x, z, angle, longueur, largeur))


def cap_de_la_rive(x, z):
    """Cap le long de la rive la plus proche, à quelques degrés près : un navire à l'ancre dans un fleuve suit le
    courant (l'avant tourné d'un côté ou de l'autre, selon la marée)."""
    def ecart(k):
        (xa, za), (xb, zb) = RIVES[k]
        return math.hypot(x - (xa + xb) / 2, z - (za + zb) / 2) if math.hypot(xb - xa, zb - za) > 15 else math.inf
    k = min(range(len(RIVES)), key=ecart)
    (xa, za), (xb, zb) = RIVES[k]
    cap = math.atan2(xb - xa, zb - za) + random.uniform(-0.12, 0.12)
    return cap + math.pi if random.random() < 0.5 else cap


def bateaux(lots, detail, amarres=()):
    """Barques le long des quais (détaillé ; trois longueurs, six teintes) et voiliers au milieu du bassin. Les tirages
    au sort sont les mêmes dans les deux versions : les voiliers sont aux mêmes places. Une place sur la route du
    ferry-boat reste vide, sans changer les tirages suivants (#516). `amarres` (#552) : navires de la ville posés à quai par
    son lanceur, { nom, construire(geo), x, z, cap, longueur, largeur } ; leur place est réservée. Détaillé : emprises écrites dans
    bateaux.json ([x, z, cap, longueur, largeur] de la coque, repère du jeu)."""
    reglage = VILLE['bateaux']
    pas = reglage['pas']
    emprises = {'barques': [], 'voiliers': []}
    reserves = []
    for a in amarres:
        lots.poser(a['nom'], a['construire'], a['x'], 0, a['z'], a['cap'])
        reserves.append(rectangle(a['x'], a['z'], a['cap'], a['longueur'] + 6, a['largeur'] + 4))
        emprises.setdefault('amarres', []).append([round(a['x'], 2), round(a['z'], 2), round(a['cap'], 4), a['longueur'],
                                                   a['largeur']])

    def reservee(x, z, cap, longueur, largeur):
        return any(se_coupent(r, rectangle(x, z, cap, longueur, largeur)) for r in reserves)

    n = 0
    acc = 0.0
    for (xa, za), (xb, zb) in RIVES:
        lg = math.hypot(xb - xa, zb - za)
        if lg < 0.1:
            continue
        nx, nz = -(zb - za) / lg, (xb - xa) / lg
        if not dans_bassin((xa + xb) / 2 + nx * 4, (za + zb) / 2 + nz * 4):
            nx, nz = -nx, -nz
        t = 0.0
        while acc + (lg - t) >= pas:
            t += pas - acc
            acc = 0.0
            if random.random() < 0.35:
                continue
            cale = cale_en(xa + (xb - xa) * t / lg, za + (zb - za) * t / lg)
            # Au large de la pente d'une cale (#552) : là où elle est sous l'eau
            recul = 5 if cale is None else next(b['large'] for b in cale['profil'] if b['altitude'] < 0) + 3
            x, z = xa + (xb - xa) * t / lg + nx * recul, za + (zb - za) * t / lg + nz * recul
            if not dans_zone(x, z, 20) or not dans_bassin(x, z) or not dans_bassin(x + nx * 4, z + nz * 4):
                continue
            taille = random.randrange(3)
            teinte = random.randrange(len(TEINTES_BARQUES))
            mats = 1 if random.random() < 0.3 else 0
            longueur, largeur, cap = 4.5 + 1.5 * taille, 1.6 + 0.3 * taille, math.atan2(nx, nz)
            if sur_la_route_du_ferry(x, z, cap, longueur, largeur) or pres_d_un_pont(x, z, 5) or not dans_contour(x, z) \
                    or reservee(x, z, cap, longueur, largeur):
                continue
            if detail:
                lots.poser(f'barque-{taille}-{teinte}-{mats}',
                           lambda g, t_=taille, c_=teinte, m_=mats: coque(g, 4.5 + 1.5 * t_, 1.6 + 0.3 * t_, 0.7,
                                                                         rgb(TEINTES_BARQUES[c_]), m_),
                           x, 0, z, cap)
                emprises['barques'].append([round(x, 2), round(z, 2), round(cap, 4), round(longueur, 2), round(largeur, 2)])
            n += 1
        acc += lg - t
    voiliers = 0
    places = []
    mouillage = reglage.get('zone')
    x0, z0, x1, z1 = terrain.boite(mouillage) if mouillage else ZONE
    for _ in range(400):
        if len(places) >= reglage['voiliers']:
            break
        x, z = random.uniform(x0, x1), random.uniform(z0, z1)
        if mouillage and not dans(x, z, mouillage):
            continue
        if any(math.hypot(x - a, z - b) < reglage.get('ecart', 0) for a, b in places):
            continue
        if all(dans_bassin(x + dx, z + dz) for dx, dz in [(0, 0), (25, 0), (-25, 0), (0, 25), (0, -25)]):
            taille = random.randrange(3)
            cap = random.uniform(*reglage['cap']) if 'cap' in reglage else cap_de_la_rive(x, z)
            places.append((x, z))
            if sur_la_route_du_ferry(x, z, cap, 30 + 4 * taille, 7.5) or pres_d_un_pont(x, z, 25) \
                    or reservee(x, z, cap, 30 + 4 * taille, 7.5):
                continue
            lots.poser(f'voilier-{taille}', lambda g, t_=taille: coque(g, 30 + 4 * t_, 7.5, 2.2, rgb('#3a3530'), 3),
                       x, 0, z, cap)
            emprises['voiliers'].append([round(x, 2), round(z, 2), round(cap, 4), 30 + 4 * taille, 7.5])
            voiliers += 1
    if detail:
        with open(villes.chemin(VILLE, 'bateaux.json'), 'w') as f:
            f.write('{\n' + ',\n'.join(f'"{cle}": [\n' + ',\n'.join(json.dumps(e) for e in liste) + '\n]'
                                       for cle, liste in emprises.items()) + '\n}\n')
    return n, voiliers


# ---------- mobilier de rue et marchandises (#491) ----------

TOILES = [('#c0392b', '#f4ede0'), ('#2f5d8a', '#f4ede0'), ('#3e7d5a', '#efe3c8'), ('#d68a1f', '#f4ede0'),
          ('#7a3b5e', '#f1e6d2')]
POISSONS = ['#9fb3bf', '#7d93a3', '#c9a27a', '#b84a3a', '#c0c8cc', '#d9b25a']


def points_du_plan(plan):
    """(x, z) des emplacements, des lieux du voyage rapide, du départ, de la sortie, des quais du ferry-boat et des arrêts
    de la ligne (#556) du plan de la scène : rien n'y est posé (on y pose le personnage, un PNJ ou un objet)."""
    points = plan['emplacements'] + plan.get('lieux', []) + [plan['depart'], plan['sortie']]
    for e in plan.get('ferry', {}).get('embarcaderes', []) + plan.get('vehicule', {}).get('arrets', []):
        points += [e['passeur'], e['arrivee']]
    return [(p['x'], p['z']) for p in points]


POINTS_DU_PLAN = points_du_plan(PLAN)
DEGAGEMENT = 1.5  # m laissés libres autour d'un point du plan, en plus de l'emprise de l'objet


def degage(x, z, demi):
    """Vrai si un objet de demi-emprise `demi` posé en (x, z) laisse libres les points du plan."""
    return all(math.hypot(x - px, z - pz) >= demi + DEGAGEMENT for px, pz in POINTS_DU_PLAN)


def boite_obstacle(obstacles, nom, x, z, lx, lz, haut, angle=0.0):
    """Boîte (lx × lz, tournée de `angle`) écrite dans marche.json, alignée sur les axes (enveloppe)."""
    ca, sa = abs(math.cos(angle)), abs(math.sin(angle))
    dx, dz = (lx * ca + lz * sa) / 2, (lx * sa + lz * ca) / 2
    obstacles.append({'nom': nom, 'min': [round(x - dx, 2), 0, round(z - dz, 2)],
                      'max': [round(x + dx, 2), haut, round(z + dz, 2)]})


def cercle_obstacle(obstacles, nom, x, z, r, haut):
    x, z = round(x, 2), round(z, 2)
    obstacles.append({'nom': nom, 'cercle': {'x': x, 'z': z, 'r': r},
                      'min': [round(x - r, 2), 0, round(z - r, 2)], 'max': [round(x + r, 2), haut, round(z + r, 2)]})


def lit_de_poissons(pc, x, y, z, lx, lz, couches=2, ecart=0.1):
    """Poissons couchés en travers (le long de x), en rangs serrés (tous les `ecart` m) le long de z, têtes alternées,
    sur `couches` couches décalées ; rectangle lx × lz centré en (x, z)."""
    rangs = max(1, int(lz / ecart))
    for c in range(couches):
        for r in range(rangs - c):
            cz = z - lz / 2 + lz * (r + 0.5 + c / 2) / rangs
            pc.poisson(x + random.uniform(-0.04, 0.04), y + c * 0.035, cz, lx * random.uniform(0.85, 1.0),
                       (0 if (r + c) % 2 else math.pi) + random.uniform(-0.12, 0.12), rgb(random.choice(POISSONS)))


def caisse_criee(geo, variante):
    """Caisse de la criée (0,7 × 0,5 m, posée au sol) pleine de poissons ; variante 2 : panier rond de coquillages."""
    pc = Pieces(geo)
    if variante == 2:
        pc.cylindre(0, 0, 0, 0.3, 0.28, rgb('#a8834f'), cotes=10, r_haut=0.36)
        for _ in range(12):
            pc.boule(random.uniform(-0.2, 0.2), 0.3, random.uniform(-0.2, 0.2), 0.07,
                     random.choice([rgb('#3b3f55'), rgb('#5a2f4a'), rgb('#e8d9c4')]))
        return
    bois = rgb('#b08a5a' if variante == 0 else '#8f6c45')
    pc.boite(0, 0, 0, 0.7, 0.05, 0.5, bois)
    for dz in (-0.23, 0.23):
        pc.boite(0, 0.05, dz, 0.7, 0.16, 0.04, bois)
    for dx in (-0.33, 0.33):
        pc.boite(dx, 0.05, 0, 0.04, 0.16, 0.46, bois)
    lit_de_poissons(pc, 0, 0.1, 0, 0.6, 0.4)


def etal(geo, sorte):
    """Étal de 1,6 × 3 m (le long de z) à l'origine : tréteaux, plateau, marchandise, balance ; caisses sous le plateau
    (sa toile est une autre pièce, abri())."""
    pc = Pieces(geo)
    bois, bois_f = rgb('#8a6440'), rgb('#6b4a2e')
    for dx in (-0.7, 0.7):
        for dz in (-1.35, 1.35):
            pc.boite(dx, 0, dz, 0.08, 0.85, 0.08, bois_f)
    pc.boite(0, 0.85, 0, 1.6, 0.06, 3.0, bois)
    pc.boite(0.78, 0.6, 0, 0.04, 0.3, 3.0, rgb('#7a5636'))  # devanture
    plateau = 0.91
    if sorte == 'poissons':
        pc.boite(0, plateau, 0, 1.5, 0.05, 2.9, rgb('#eef4f6'))  # lit de glace
        for cx in (-0.35, 0.35):
            lit_de_poissons(pc, cx, plateau + 0.05, 0, 0.6, 2.7, couches=1, ecart=0.15)
    elif sorte == 'coquillages':
        for i in range(6):
            cx, cz = -0.4 + (i % 2) * 0.8, -1.0 + (i // 2) * 1.0
            pc.cylindre(cx, plateau, cz, 0.3, 0.22, rgb('#a07c4f'), cotes=8, r_haut=0.34)
            for _ in range(6):
                pc.boule(cx + random.uniform(-0.2, 0.2), plateau + 0.24, cz + random.uniform(-0.2, 0.2), 0.07,
                         random.choice([rgb('#3b3f55'), rgb('#e8d9c4'), rgb('#c47a5a'), rgb('#5a2f4a')]))
    elif sorte in ('oranges', 'citrons'):
        fruits = [rgb('#e8792a'), rgb('#f08a1c'), rgb('#d9661f')] if sorte == 'oranges' else \
                 [rgb('#f6d44a'), rgb('#e8c62e'), rgb('#9cb83a')]
        for i in range(6):
            cx, cz = -0.4 + (i % 2) * 0.8, -1.0 + (i // 2) * 1.0
            pc.boite(cx, plateau, cz, 0.7, 0.18, 0.85, rgb('#c9a46a'))  # cagette
            for k in range(9):  # fruits en pyramide
                h = 0.0 if k < 6 else 0.12
                pc.boule(cx + (k % 3 - 1) * 0.2 * (1 if k < 6 else 0.5), plateau + 0.24 + h,
                         cz + ((k // 3) % 2 - 0.5) * 0.3, 0.09, random.choice(fruits))
        pc.boite(-0.55, plateau, 1.25, 0.3, 0.04, 0.3, rgb('#f4ede0'))  # papiers de soie
    elif sorte in CAGETTES:  # halle des Capucins : légumes ou fruits par cagettes
        for i in range(6):
            cx, cz = -0.4 + (i % 2) * 0.8, -1.0 + (i // 2) * 1.0
            couleurs, r = CAGETTES[sorte][i % len(CAGETTES[sorte])]
            pc.boite(cx, plateau, cz, 0.7, 0.16, 0.85, rgb('#c9a46a'))  # cagette
            n = max(4, int(0.22 / r) * 3)
            for k in range(n):
                pc.boule(cx + random.uniform(-0.3 + r, 0.3 - r), plateau + 0.16 + r * random.uniform(0.7, 1.3),
                         cz + random.uniform(-0.38 + r, 0.38 - r), r, rgb(random.choice(couleurs)))
    elif sorte == 'epices':
        for i in range(8):
            cx, cz = -0.45 + (i % 2) * 0.9, -1.1 + (i // 2) * 0.72
            pc.boite(cx, plateau, cz, 0.5, 0.35, 0.5, rgb('#d9c9a3'), haut_x=0.42)  # sac ouvert
            couleur = random.choice([rgb('#c0392b'), rgb('#e0a526'), rgb('#8a5a2b'), rgb('#6f8a3a'), rgb('#d4772c')])
            pc.boite(cx, plateau + 0.35, cz, 0.4, 0.08, 0.4, couleur, haut_x=0.2)  # tas d'épice
    elif sorte == 'cafe':
        for i in range(4):
            pc.boite(-0.35 + (i % 2) * 0.7, plateau, -0.8 + (i // 2) * 1.0, 0.6, 0.45, 0.8, rgb('#c8b48a'), haut_x=0.5)
            pc.boite(-0.35 + (i % 2) * 0.7, plateau + 0.45, -0.8 + (i // 2) * 1.0, 0.4, 0.05, 0.5, rgb('#4a2e1c'))
        for k in range(3):  # moulin et boîtes
            pc.cylindre(-0.4 + k * 0.4, plateau, 1.15, 0.12, 0.22, rgb('#8a5a2b' if k != 1 else '#2e3436'), cotes=8)
    elif sorte == 'savon':
        for i in range(12):  # pains de savon empilés, verts (huile d'olive) et blancs
            cx, cz = -0.45 + (i % 3) * 0.45, -1.1 + (i // 3) * 0.7
            couleur = rgb('#8a9a5b') if (i + i // 3) % 2 else rgb('#efe6cf')
            for k in range(3 - i % 2):
                pc.boite(cx, plateau + k * 0.12, cz, 0.3, 0.11, 0.3, couleur, angle=0.1 * k)
    else:  # huile : jarres
        for i in range(5):
            cx, cz = -0.35 + (i % 2) * 0.7, -1.1 + i * 0.55
            pc.cylindre(cx, plateau, cz, 0.14, 0.18, rgb('#b5653c'), cotes=8, r_haut=0.22)
            pc.cylindre(cx, plateau + 0.18, cz, 0.22, 0.3, rgb('#b5653c'), cotes=8, r_haut=0.1)
            pc.cylindre(cx, plateau + 0.48, cz, 0.08, 0.06, rgb('#8f4a2a'), cotes=8)
    # balance
    pc.cylindre(0.65, plateau, 1.3, 0.03, 0.4, rgb('#4a4a4a'), cotes=4)
    pc.boite(0.65, plateau + 0.4, 1.3, 0.5, 0.03, 0.06, rgb('#4a4a4a'))
    for dz in (-0.22, 0.22):
        pc.cylindre(0.65, plateau + 0.28, 1.3 + dz, 0.1, 0.03, rgb('#b08d3a'), cotes=8)
    for _ in range(random.randint(1, 3)):  # sous le plateau : dans l'emprise de l'étal (obstacle)
        pc.boite(random.uniform(-0.4, 0.4), 0, random.uniform(-1.0, 1.0), 0.5, 0.35, 0.4,
                 rgb('#a07c4f'), angle=random.uniform(0, 1))


def abri(geo, toile):
    """Toile rayée de l'étal, posée à part (une pièce par toile, quelle que soit la marchandise : le modèle reste
    léger) : quatre perches, toit à une pente, lambrequin du côté de l'allée (+x)."""
    pc = Pieces(geo)
    bois_f = rgb('#6b4a2e')
    for dx in (-0.85, 0.85):
        for dz in (-1.5, 1.5):
            pc.boite(dx, 0, dz, 0.06, 2.3 if dx > 0 else 2.0, 0.06, bois_f)
    bandes = 6
    for b in range(bandes):
        z0, z1 = -1.6 + 3.2 * b / bandes, -1.6 + 3.2 * (b + 1) / bandes
        s = [(-1.0, 2.0, z0), (1.0, 2.3, z0), (1.0, 2.3, z1), (-1.0, 2.0, z1)]
        geo.ajouter(rgb(toile[b % 2]), s, [(0, 1, 2, 3), (3, 2, 1, 0)])
        geo.ajouter(rgb(toile[b % 2]), [(1.0, 2.3, z0), (1.0, 2.3, z1), (1.0, 2.05, z1), (1.0, 2.05, z0)],
                    [(0, 1, 2, 3), (3, 2, 1, 0)])  # lambrequin


def sac(pc, x, y, z, angle, couleur):
    """Sac de toile couché (0,9 × 0,5 m), ventru."""
    pc.boite(x, y, z, 0.9, 0.18, 0.5, couleur, angle=angle)
    pc.boite(x, y + 0.18, z, 0.9, 0.14, 0.5, couleur, angle=angle, haut_x=0.75)


def pile(geo, sorte):
    """Marchandises débarquées, 2 × 2,5 m à l'origine : sacs de blé ou de café, tonneaux couchés, caisses d'oranges,
    balles de coton cerclées."""
    pc = Pieces(geo)
    if sorte == 'sacs':
        couleurs = [rgb('#d6c49a'), rgb('#c8b48a'), rgb('#b9a57a')]
        for etage, n in enumerate((3, 2, 1)):
            for k in range(n):
                for dx in (-0.5, 0.5):
                    sac(pc, dx, etage * 0.3, (k - (n - 1) / 2) * 0.55 * 1.5, math.pi / 2, random.choice(couleurs))
    elif sorte == 'tonneaux':
        for etage, n in enumerate((3, 2)):
            for k in range(n):
                zc = (k - (n - 1) / 2) * 0.8
                y = 0.36 + etage * 0.62
                # tonneau couché le long de x : deux troncs de cône (polygones dans le plan y-z)
                for x0, x1, r0, r1 in ((-0.55, 0.0, 0.3, 0.36), (0.0, 0.55, 0.36, 0.3)):
                    s = [(x0, y + r0 * math.sin(2 * math.pi * i / 8), zc + r0 * math.cos(2 * math.pi * i / 8)) for i in range(8)]
                    s += [(x1, y + r1 * math.sin(2 * math.pi * i / 8), zc + r1 * math.cos(2 * math.pi * i / 8)) for i in range(8)]
                    f = [(i, (i + 1) % 8, 8 + (i + 1) % 8, 8 + i) for i in range(8)]
                    f += [tuple(range(8)), tuple(8 + i for i in range(8))]
                    pc.ajouter(rgb('#7a5636'), s, f)
                pc.boite(0, y - 0.37, zc, 0.06, 0.74, 0.74, rgb('#3d3d3d'))  # cercle de fer
    elif sorte == 'caisses':
        for etage in range(3):
            for k in range(4 - etage):
                for dx in (-0.45, 0.45):
                    if etage == 2 and dx > 0:
                        continue
                    cz = (k - (3 - etage) / 2) * 0.55
                    pc.boite(dx, etage * 0.4, cz, 0.8, 0.38, 0.5, rgb('#c9a46a'))
                    pc.boite(dx, etage * 0.4 + 0.12, cz, 0.82, 0.1, 0.52, rgb('#e8792a'))  # étiquette « oranges »
    else:  # balles de coton cerclées
        for etage, n in enumerate((2, 1)):
            for k in range(n):
                cz = (k - (n - 1) / 2) * 1.1
                pc.boite(0, etage * 0.85, cz, 1.4, 0.85, 1.0, rgb('#ece4d2'))
                for dx in (-0.4, 0.0, 0.4):
                    pc.boite(dx, etage * 0.85, cz, 0.04, 0.87, 1.02, rgb('#5a4632'))


PILES = ['sacs', 'tonneaux', 'caisses', 'coton']
# Étals des Capucins : par cagette, (teintes, rayon des boules)
CAGETTES = {
    'legumes': [(['#4f7d34', '#6b9a3f'], 0.13),  # choux
                (['#c0392b', '#d9472e'], 0.06),  # tomates
                (['#c99a4a', '#b5833a', '#e8d9b0'], 0.055),  # oignons, aulx
                (['#4a2a4f', '#5a2f5e'], 0.07),  # aubergines
                (['#7a9a3a', '#5c8a2e'], 0.08),  # artichauts
                (['#d4772c', '#e08a35'], 0.05)],  # carottes
    'fruits': [(['#b8312a', '#8fb03a', '#c94a2a'], 0.07),  # pommes
               (['#c8c24a', '#a8b23a'], 0.07),  # poires
               (['#5a2f5e', '#3e2244'], 0.035),  # raisin noir
               (['#c8d06a', '#b0c050'], 0.035),  # raisin blanc
               (['#7a3b5e', '#4a2a4f'], 0.045),  # figues
               (['#e8792a', '#f08a1c'], 0.08)],  # oranges
}


def reverbere(geo):
    """Candélabre de fonte : socle mouluré, fût, bague, lanterne à quatre vitres, chapeau et pointe."""
    pc = Pieces(geo)
    fonte = rgb('#2e3436')
    pc.cylindre(0, 0, 0, 0.2, 0.25, fonte, cotes=8, r_haut=0.17)
    pc.cylindre(0, 0.25, 0, 0.17, 0.35, fonte, cotes=8, r_haut=0.09)
    pc.cylindre(0, 0.6, 0, 0.065, 2.9, fonte, cotes=8, r_haut=0.05)
    pc.cylindre(0, 2.0, 0, 0.09, 0.08, fonte, cotes=8)  # bague
    pc.boite(0, 3.4, 0, 0.6, 0.04, 0.06, fonte)  # porte-échelle
    pc.cylindre(0, 3.5, 0, 0.08, 0.15, fonte, cotes=4, r_haut=0.18)
    pc.boite(0, 3.65, 0, 0.34, 0.5, 0.34, rgb('#f3e3a0'), haut_x=0.44)  # vitres
    for dx, dz in ((-1, -1), (-1, 1), (1, -1), (1, 1)):
        pc.boite(dx * 0.19, 3.65, dz * 0.19, 0.03, 0.5, 0.03, fonte)
    pc.boite(0, 4.15, 0, 0.56, 0.1, 0.56, fonte, haut_x=0.12)
    pc.cylindre(0, 4.25, 0, 0.03, 0.15, fonte, cotes=4, r_haut=0.0)


def borne(geo):
    """Borne d'amarrage (bitte) en fonte, tête en champignon."""
    pc = Pieces(geo)
    fonte = rgb('#3d3d3d')
    pc.cylindre(0, 0, 0, 0.2, 0.45, fonte, cotes=8, r_haut=0.16)
    pc.cylindre(0, 0.45, 0, 0.24, 0.12, fonte, cotes=8, r_haut=0.18)


def tonneau(geo):
    pc = Pieces(geo)
    pc.cylindre(0, 0, 0, 0.3, 0.45, rgb('#7a5636'), cotes=8, r_haut=0.36)
    pc.cylindre(0, 0.45, 0, 0.36, 0.45, rgb('#7a5636'), cotes=8, r_haut=0.3)
    for y in (0.12, 0.43, 0.75):
        pc.cylindre(0, y, 0, 0.37 if y == 0.43 else 0.33, 0.05, rgb('#3d3d3d'), cotes=8)


def roue(geo, x, couleur, rayon=0.6, rayons=8):
    """Roue dans le plan y-z, en x : jante (anneau de 12 segments), moyeu, rayons."""
    pc = Pieces(geo)
    n = 12
    for i in range(n):
        a0, a1 = 2 * math.pi * i / n, 2 * math.pi * (i + 1) / n
        s = []
        for r in (rayon, rayon - 0.07):
            s += [(x, rayon + r * math.sin(a0), r * math.cos(a0)), (x, rayon + r * math.sin(a1), r * math.cos(a1))]
        s += [(x + 0.08, y, z) for _, y, z in s]
        pc.ajouter(couleur, s, [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6)])
    pc.boite(x, rayon - 0.08, 0, 0.14, 0.16, 0.16, couleur)
    for i in range(rayons):
        a = math.pi * i / rayons
        ca, sa = math.cos(a), math.sin(a)
        r = rayon - 0.05
        s = [(x + 0.03, rayon + r * sa - 0.02 * ca, r * ca + 0.02 * sa), (x + 0.03, rayon + r * sa + 0.02 * ca, r * ca - 0.02 * sa),
             (x + 0.03, rayon - r * sa + 0.02 * ca, -r * ca - 0.02 * sa), (x + 0.03, rayon - r * sa - 0.02 * ca, -r * ca + 0.02 * sa)]
        pc.ajouter(couleur, s, [(0, 1, 2, 3)])


def charrette(geo, charge):
    """Charrette à bras (1,6 × 2,4 m, brancards vers +z) à roues à rayons, chargée de tonneaux, de sacs ou de caisses."""
    pc = Pieces(geo)
    bois = rgb('#8a6440')
    pc.boite(0, 0.7, 0, 1.4, 0.1, 2.4, bois)
    for cote in (-0.68, 0.68):
        pc.boite(cote, 0.8, 0, 0.05, 0.35, 2.4, rgb('#9c7550'))  # ridelles
    pc.boite(0, 0.8, -1.18, 1.4, 0.35, 0.05, rgb('#9c7550'))
    pc.boite(0, 0.55, 0, 1.7, 0.08, 0.1, rgb('#4a3a2a'))  # essieu
    for cote in (-0.86, 0.78):
        roue(geo, cote, rgb('#5a3e26'))
    for cote in (-0.4, 0.4):  # brancards
        pc.boite(cote, 0.66, 1.9, 0.08, 0.08, 1.6, bois)
    if charge == 'tonneaux':
        for dz in (-0.55, 0.45):
            pc.cylindre(0.0, 0.8, dz, 0.3, 0.7, rgb('#7a5636'), cotes=8, r_haut=0.3)
            pc.cylindre(0.0, 1.1, dz, 0.31, 0.05, rgb('#3d3d3d'), cotes=8)
    elif charge == 'sacs':
        for k in range(4):
            sac(pc, 0, 0.8 + (k // 2) * 0.3, -0.6 + (k % 2) * 1.0 - (k // 2) * 0.4, math.pi / 2,
                rgb(['#d6c49a', '#c8b48a'][k % 2]))
    else:
        for k in range(3):
            pc.boite(0, 0.8 + (k // 2) * 0.4, -0.6 + (k % 2) * 0.9, 0.8, 0.38, 0.5, rgb('#c9a46a'))
            pc.boite(0, 0.92 + (k // 2) * 0.4, -0.6 + (k % 2) * 0.9, 0.82, 0.1, 0.52, rgb('#e8792a'))


def support_plaque(geo):
    """Poteau de fonte des plaques de rue (#492 : les noms, émaillés, sont affichés par le jeu à 2,4 m) : tête plate
    bleu nuit sous la plaque."""
    pc = Pieces(geo)
    fonte = rgb('#2e3436')
    pc.cylindre(0, 0, 0, 0.11, 0.3, fonte, cotes=8, r_haut=0.07)
    pc.cylindre(0, 0.3, 0, 0.05, 1.85, fonte, cotes=6)
    pc.boite(0, 2.15, 0, 0.5, 0.18, 0.04, rgb('#1f3b63'))
    pc.boite(0, 2.15, 0, 0.04, 0.18, 0.5, rgb('#1f3b63'))


def plaques_de_rue(lots, obstacles):
    """Un poteau par carrefour des plaques de rue (src/scenes/<ville>/plaques.json, écrit par outils/ign/carte.py),
    sauf dans l'eau ou sur un point du plan (lieu du voyage rapide au même carrefour) : la plaque y reste seule."""
    chemin = os.path.join(DOSSIER_JEU, 'src', 'scenes', VILLE['nom'], 'plaques.json')
    if not os.path.exists(chemin):
        return 0
    with open(chemin, encoding='utf-8') as f:
        plaques = json.load(f)['plaques']
    n = 0
    for k, p in enumerate(plaques):
        x, z = p['x'], p['z']
        if eau(x, z) or not degage(x, z, 0.12):
            continue
        lots.poser('support-plaque', support_plaque, x, sol(x, z), z, 0.3)
        cercle_obstacle(obstacles, f'plaque-{k}', x, z, 0.12, 2.3)
        n += 1
    return n


def toit_en_croupe(pc, a, b, y0, montee, couleur):
    """Toit à quatre pans sur le rectangle (±a, ±b), faîtage le long de x."""
    f = max(0.0, a - b)
    h = y0 + montee
    pc.ajouter(couleur, [(-a, y0, -b), (a, y0, -b), (f, h, 0), (-f, h, 0)], [(0, 1, 2, 3)])
    pc.ajouter(couleur, [(-a, y0, b), (a, y0, b), (f, h, 0), (-f, h, 0)], [(0, 1, 2, 3)])
    pc.ajouter(couleur, [(a, y0, -b), (a, y0, b), (f, h, 0)], [(0, 1, 2)])
    pc.ajouter(couleur, [(-a, y0, -b), (-a, y0, b), (-f, h, 0)], [(0, 1, 2)])


def polygone_obstacle(obstacles, nom, x, z, lx, lz, haut, angle):
    """Rectangle lx × lz (axes de la pièce posée de `angle`) écrit dans marche.json en polygone : sans l'enveloppe
    d'une boîte, les allées d'une halle de biais restent ouvertes."""
    ca, sa = math.cos(angle), math.sin(angle)
    pts = [[round(x + u * ca + v * sa, 2), round(z - u * sa + v * ca, 2)]
           for u, v in ((-lx / 2, -lz / 2), (lx / 2, -lz / 2), (lx / 2, lz / 2), (-lx / 2, lz / 2))]
    xs, zs = [p[0] for p in pts], [p[1] for p in pts]
    obstacles.append({'nom': nom, 'polygone': pts, 'min': [min(xs), 0, min(zs)], 'max': [max(xs), haut, max(zs)]})


# ---------- construction et export ----------

def construire(detail, habiller, amarres=()):
    """Construit la scène (détaillée ou allégée) et exporte un .glb par quartier ; renvoie { quartier : octets }."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    random.seed(GRAINE)
    lots = Lots()
    relief(lots, detail)
    quais(lots, detail)
    glacis(lots, detail)
    mers(lots)
    nappes(lots)
    chutes(lots, detail)
    vases(lots, detail)
    terres(lots)
    if PAYSAGE:
        paysage.dessiner(sys.modules[__name__], lots, PAYSAGE)
    ports(lots, detail)
    nb_decor = decor_leger(lots, detail) + horizon(lots, detail)
    obstacles = []
    nb_ponts = ponts(lots, detail) + ponts_decor(lots, detail, obstacles)
    nb_rails = rails(lots, detail)
    batiments = [b for b in D['batiments'] if len(b['emprise']) >= 3]
    centres, tuiles = palette_toits([b['toit'] for b in batiments if b.get('toit')], PALETTE_TOITS)
    tuiles = immeubles_hauts.tuiles(tuiles) if HAUTS or COMBLES else tuiles
    stats = {'pentes': 0, 'plats': 0}
    lus = passages.lire(D)  # passages sous les maisons (#864) : leurs portes percent les façades
    immeubles_hauts.PERCEES[:] = [(p['x'], p['z'], passages.PORTE_LARGE / 2, sol(p['x'], p['z']) + passages.PORTE_HAUTE) for l in lus for p in l['portes']]
    immeubles_hauts.MURS.clear()
    voisins = immeubles_hauts.Voisins(sys.modules[__name__], [b for b in batiments if not b.get('monument')]) if HAUTS or COMBLES else None
    rues = immeubles_combles.Rues(sys.modules[__name__], [b['emprise'] for b in batiments]) if COMBLES else None
    for b in batiments:
        if not b.get('monument'):  # dessiné par le script de son monument
            batiment(lots, b, centres, tuiles, stats, detail, voisins, rues)
    nb_portes = portes.dessiner(sys.modules[__name__], lots, D.get('passages', []), batiments) if detail else 0
    barques, voiliers = bateaux(lots, detail, amarres) if VILLE['bateaux'] else (0, 0)
    nb_arbres = arbres(lots, obstacles, detail)
    habillage = habiller(lots, obstacles, detail)
    if nb_rails or nb_arbres:
        habillage += f', {nb_rails} lignes de rails, {nb_arbres} arbres'
    if nb_portes or lus:
        habillage += f', {nb_portes} portes fermées, {len(lus)} passages ouverts'
    if nb_decor:
        habillage += f', {nb_decor} bâtiments de décor'
    if detail:
        with open(villes.chemin(VILLE, 'marche.json'), 'w') as f:
            json.dump(obstacles, f)
    matieres = {'couleurs': matiere_couleurs('couleurs'), 'eau': materiau_eau()}
    if D.get('vases'):
        matieres['vase'] = materiau_vase()
    if detail and ZINC:
        matieres['facade'] = matiere_couleurs('facade', immeubles_zinc.image_facade(bpy))
        matieres['zinc'] = matiere_couleurs('zinc', texture('zinc', 128, immeubles_zinc.dessin_zinc))
    if detail and HAUTS:
        matieres['facade'] = matiere_couleurs('facade', immeubles_hauts.image_facade(sys.modules[__name__], bpy))
    if detail and COMBLES:
        matieres['facade'] = matiere_couleurs('facade', immeubles_combles.image_facade(sys.modules[__name__], bpy))
    if detail:
        matieres['paves'] = matiere_couleurs('paves', texture('paves', 128, dessin_paves))
        if not HAUTS and not COMBLES:
            matieres['etages'] = matiere_couleurs('etages', texture('etage', 128, dessin_etage))
            matieres['rdc'] = matiere_couleurs('rdc', texture('rdc', 128, dessin_rdc))
        # Quais et toits (#520, partie 3) : mêmes textures que les monuments (partagées, pas de mémoire en plus)
        matieres['pierre'] = matiere_couleurs('pierre', texture('pierre', 128, dessin_pierre))
        matieres['tuiles'] = matiere_couleurs('tuiles', texture('tuiles', 128, immeubles_combles.dessin_tuiles if COMBLES else dessin_tuiles))
        matieres['ecume'] = matiere_couleurs('ecume')
    nb_monuments = monuments(lots, matieres, detail)
    lots.creer(matieres)
    cuits = cuire_occlusion()
    if detail:
        silhouettes()
        interieurs(lus, batiments, matieres)
    print(f"{'détaillé' if detail else 'allégé'} : {stats['pentes']} toits en pente, {stats['plats']} toits plats, "
          f"{str(stats['lucarnes']) + ' lucarnes, ' if 'lucarnes' in stats else ''}"
          f"{barques} barques, {voiliers} voiliers, {habillage}, "
          f"{nb_ponts} pont(s), {nb_monuments} monuments, {len(lots.lots)} lots, {len(lots.poses)} instances, "
          f"{cuits} maillages à l'occlusion cuite")
    tailles = {}
    os.makedirs(os.path.join(SORTIE, 'modeles'), exist_ok=True)
    for q in QUARTIERS:
        for obj in bpy.context.scene.objects:
            obj.select_set(obj.name.startswith(f"{q['id']}-"))
        chemin = os.path.join(SORTIE, 'modeles', f"{VILLE['nom']}-{q['id']}{'' if detail else '-allege'}.glb")
        bpy.ops.export_scene.gltf(filepath=chemin, export_format='GLB', use_selection=True, export_yup=True,
                                  export_apply=False, export_texcoords=True, export_normals=True,
                                  export_cameras=False, export_lights=False, export_extras=False,
                                  export_draco_mesh_compression_enable=False, export_image_format='AUTO')
        quantifier(chemin)
        tailles[q['id']] = os.path.getsize(chemin)
        print(f'  {os.path.relpath(chemin, DOSSIER_JEU)} : {tailles[q["id"]]} octets')
    if detail and any('lointain' in m or m.get('silhouette') for m, _ in MONUMENTS):
        exporter_a_part(tailles, 'lointain')
    if detail and lus:
        exporter_a_part(tailles, 'passages', 'passage-')
    return tailles


def exporter_a_part(tailles, nom, prefixe='lointain-'):
    """Objets d'un `prefixe` dans leur propre modèle, <ville>-<nom>.glb : monuments lointains et silhouettes (#554), montrés au-delà de la distance
    d'affichage (« lointain » du plan de la scène) ; intérieur des passages couverts (#864), montré de près (« modelePassages »)."""
    for obj in bpy.context.scene.objects:
        obj.select_set(obj.name.startswith(prefixe))
    chemin = os.path.join(SORTIE, 'modeles', f"{VILLE['nom']}-{nom}.glb")
    bpy.ops.export_scene.gltf(filepath=chemin, export_format='GLB', use_selection=True, export_yup=True,
                              export_apply=False, export_texcoords=True, export_normals=True,
                              export_cameras=False, export_lights=False, export_extras=False,
                              export_draco_mesh_compression_enable=False, export_image_format='AUTO')
    quantifier(chemin)
    tailles[nom] = os.path.getsize(chemin)
    print(f'  {os.path.relpath(chemin, DOSSIER_JEU)} : {tailles[nom]} octets')


def sans_habillage(lots, obstacles, detail):
    """Ville sans rien de particulier : les poteaux des plaques de rue seulement."""
    return f'{plaques_de_rue(lots, obstacles) if detail else 0} poteaux de plaques'


def lancer(habiller=sans_habillage, amarres=()):
    """Construit la ville choisie : `--detaille` ou `--allege` pour une seule version, sans les terrains.
    `habiller(lots, obstacles, detail)` pose ce qui est propre à la ville (son marché, ses halles) après les bateaux, note
    les obstacles du mobilier dans `obstacles` (écrits dans marche.json en détaillé) et rend un résumé. `amarres` : navires à
    quai (bateaux())."""
    seules = [v for v, option in ((True, '--detaille'), (False, '--allege')) if option in sys.argv]
    for detail in seules or (True, False):
        construire(detail, habiller, amarres)
    if not seules:
        for qid, (n, taille) in terrain.ecrire_terrains(D, QUARTIERS, os.path.join(SORTIE, 'terrains')).items():
            print(f"  ressources/terrains/{VILLE['nom']}-{qid}.bin : {n} obstacles, {taille} octets")
