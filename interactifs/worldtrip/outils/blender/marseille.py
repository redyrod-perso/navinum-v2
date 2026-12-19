"""
Grande scène « Marseille vers 1880 » (#487) : le Vieux-Port construit d'après l'extrait IGN (outils/ign/vieux-port.json),
découpé en quartiers (outils/ign/quartiers.json).

    blender -b -P outils/blender/marseille.py
        → ressources/modeles/marseille-<q>.glb         (détaillé)
          ressources/modeles/marseille-<q>-allege.glb  (allégé : silhouettes, sans textures fines)
          ressources/modeles/marseille-lointain.glb    (monuments lointains, hors de la zone : Notre-Dame-de-la-Garde)
          ressources/terrains/marseille-<q>.bin        (relief et obstacles, outils/ign/terrain.py)
          outils/ign/marche.json                       (obstacles du quai, des halles et du mobilier, versionné)
          outils/ign/bateaux.json                      (emprise des bateaux posés, versionné, #516)

Ressources hors Git, publiées par `bin/publier-ressources interactifs/worldtrip` (#485). Mêmes entrées → mêmes octets.

- Relief : grille RGE ALTI (pas de 10 m), affinée à 2 m le long de l'eau (détaillé) ; la mer (bassin de la BD TOPO, ou
  altitude ≤ 0,1 m) est creusée à -3 m, la terre gardée au-dessus de 1,2 m. Mer : un plan à 0,05 m par quartier.
- Quais : murs verticaux de pierre le long du bassin portuaire (sauf l'entrée du port, ouverte sur la mer).
- Bâtiments : emprise BD TOPO extrudée jusqu'à la hauteur IGN. Détaillé : façades texturées (motifs dessinés ici,
  teintés par la couleur de façade), rez-de-chaussée de 4,5 m puis étages de 3 m, travées de 3,2 m ; toits à quatre
  pans avec débord sur les emprises convexes (couleur de la photo aérienne ramenée à une petite palette), toit plat
  à acrotère sinon. Allégé : murs unis, toits sans débord ni acrotère.
- Bateaux : barques le long des quais (détaillé), voiliers à trois mâts dans le bassin, jamais sur la route du
  ferry-boat (plan.json, #516). Quai des Belges (détaillé,
  #491) : criée, étals, marchandises du port, réverbères, bornes, tonneaux, charrettes ; poteaux des plaques de rue
  (src/scenes/marseille/plaques.json). Rien n'est posé sur un point du plan (src/scenes/marseille/plan.json).
  Halles de Noailles (#491, partie 2) : halle des Capucins et halles Delacroix, ouvertes, avec leurs étals (HALLES).
- Objets répétés (barques, voiliers, étals, réverbères…) : un maillage par modèle, posé en instances.
- Couleurs par sommet ; matières « couleurs », « paves », « etages », « rdc », « pierre » (quais), « tuiles » (toits en
  pente) (textures partagées, rendues FIN fois plus fines avec un grain, #520), « ecume » (bande au pied des quais,
  montrée par le jeu en cran « haute ») et « eau » ; un
  objet par case de TUILE m, par quartier et par matière (la caméra écarte les cases hors champ).
- Compression : KHR_mesh_quantization (outils/blender/quantifier.py), lisible sans wasm.

Bâtiments de l'IGN retouchés pour 1880 par terrain.charger() (outils/ign/1880.json et retouches.py, #489 : rive nord
d'avant 1943 redessinée, kiosques et pontons d'aujourd'hui retirés). Monuments faits à la main (#490) : section
`monuments` de 1880.json, chacun dessiné par outils/blender/monuments/<script>.py (voir monuments/formes.py) à la
place des bâtiments IGN de son emprise ; leurs textures (pierre de taille, bossages, tuiles, bandes de la Major) sont
dessinées par ces scripts. Un monument « lointain » (hors de la zone) va dans marseille-lointain.glb, que le jeu montre
au-delà de la distance d'affichage (src/logique/lointain.js).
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

ICI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, ICI)
sys.path.insert(0, os.path.join(os.path.dirname(ICI), 'ign'))
sys.path.insert(0, os.path.join(ICI, 'monuments'))
from commun import DOSSIER_JEU, bl  # noqa: E402
from quantifier import quantifier  # noqa: E402
import terrain  # noqa: E402
from halles import HALLES, RANGEE_HALLE, dans_halle  # noqa: E402

from formes import MOTIF, dessin_pierre, dessin_tuiles, _bruit  # noqa: E402

TUILE = 250
FACADES = ['#f3e6cc', '#ecd3a6', '#e2bb92', '#f4ede0', '#ebcdb8', '#dfc8a4', '#f0dcc0', '#e8c49c']
PALETTE_TOITS = 10
PIERRE = '#b8a888'
SOL = '#cdbd9f'
RDC = 4.5
ETAGE = 3.0
TRAVEE = 3.2
PENTE = 0.38
DEBORD = 0.45
GRAINE = 7

D, QUARTIERS = terrain.charger()
R = D['relief']
BASSIN = max(D['bassin'], key=len)
with open(os.path.join(DOSSIER_JEU, 'src', 'scenes', 'marseille', 'plan.json'), encoding='utf-8') as f:
    PLAN = json.load(f)
BX = [p[0] for p in BASSIN]
BZ = [p[1] for p in BASSIN]
BOITE_BASSIN = (min(BX), min(BZ), max(BX), max(BZ))
SORTIE = os.path.join(DOSSIER_JEU, 'ressources')
MONUMENTS = [(m, importlib.import_module(m['script'])) for m in D.get('monuments', [])]


def altitude(x, z):
    return terrain.altitude(R, x, z)


dans = terrain.dans
ZONE = (R['x0'], R['z0'], R['x0'] + (R['nx'] - 1) * R['pas'], R['z0'] + (R['nz'] - 1) * R['pas'])


def dans_zone(x, z, marge=0):
    return ZONE[0] + marge <= x <= ZONE[2] - marge and ZONE[1] + marge <= z <= ZONE[3] - marge


def dans_bassin(x, z):
    b = BOITE_BASSIN
    return b[0] <= x <= b[2] and b[1] <= z <= b[3] and dans(x, z, BASSIN)


def eau(x, z):
    return dans_bassin(x, z) or altitude(x, z) <= terrain.MER_MAX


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


def materiau_eau():
    m = bpy.data.materials.new('eau')
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = (0.05, 0.27, 0.38, 1)
    bsdf.inputs['Roughness'].default_value = 0.4
    return m


# ---------- géométrie accumulée ----------

def rgb(hexa, f=1.0):
    hexa = hexa.lstrip('#')
    return tuple(min(1.0, int(hexa[i:i + 2], 16) / 255 * f) for i in (0, 2, 4)) + (1.0,)


class Geo:
    """Sommets (coordonnées du jeu), faces, couleur et coordonnées de texture par face."""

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
            for n, k in enumerate(poly.loop_indices):
                couleurs.data[k].color_srgb = self.c[poly.index]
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
                                                                        matiere not in ('couleurs', 'eau')))
            bpy.context.collection.objects.link(obj)
        maillages = {nom: geo.maillage(nom, matieres['couleurs'], False) for nom, geo in self.pieces.items()}
        for n, (nom, x, y, z, angle) in enumerate(self.poses):
            obj = bpy.data.objects.new(f'{quartier(x, z)}-{nom}-{n}', maillages[nom])
            obj.location = bl(x, y, z)
            obj.rotation_euler = (0.0, 0.0, angle)
            bpy.context.collection.objects.link(obj)


def quad_haut(lots, pts, couleur, detail):
    """Quadrilatère de sol (x, z dans l'ordre de la grille) tourné vers le haut, pavé en détaillé."""
    face = (0, 3, 2, 1)
    cle = lot(sum(p[0] for p in pts) / 4, sum(p[2] for p in pts) / 4)
    if detail:
        uv = [(pts[i][0] / PAVE, -pts[i][2] / PAVE) for i in face]
        lots.ajouter(cle, 'paves', couleur, pts, [face], [uv])
    else:
        lots.ajouter(cle, 'couleurs', couleur, pts, [face])


# ---------- relief et quais ----------

def relief(lots, detail):
    n, pas = R['nx'], R['pas']
    a = R['altitudes']
    terre = rgb(SOL)
    for j in range(R['nz'] - 1):
        for i in range(n - 1):
            x0, z0 = R['x0'] + i * pas, R['z0'] + j * pas
            coins = [(x0, z0), (x0 + pas, z0), (x0 + pas, z0 + pas), (x0, z0 + pas)]
            mouille = [eau(x, z) for x, z in coins]
            if all(mouille):
                continue
            if any(mouille) or any(dans_bassin(x, z) for x, z in coins):
                k = 5 if detail else 1  # case du bord de l'eau : affinée à 2 m
                for b in range(k):
                    for c in range(k):
                        xa, za = x0 + c * pas / k, z0 + b * pas / k
                        pts = [(xa, 0, za), (xa + pas / k, 0, za), (xa + pas / k, 0, za + pas / k), (xa, 0, za + pas / k)]
                        h = [sol(p[0], p[2]) for p in pts]
                        if max(h) < 0:
                            continue
                        quad_haut(lots, [(p[0], hh, p[2]) for p, hh in zip(pts, h)], terre, detail)
            else:
                quad_haut(lots, [(x, max(a[(j + dj) * n + i + di], terrain.SOL_MIN), z)
                                 for (x, z), (di, dj) in zip(coins, [(0, 0), (1, 0), (1, 1), (0, 1)])], terre, detail)


ECUME = 0.9  # m : largeur de la bande d'écume au pied des quais (détaillé ; montrée par le jeu en cran « haute »)


def quais(lots, detail):
    """Murs de quai ; détaillé : pierre de taille (texture des monuments, MOTIF m) et bande d'écume côté mer."""
    pierre = rgb(PIERRE)
    for k in range(len(BASSIN)):
        (xa, za), (xb, zb) = BASSIN[k], BASSIN[(k + 1) % len(BASSIN)]
        lg = math.hypot(xb - xa, zb - za)
        if lg < 0.2:
            continue
        mx, mz = (xa + xb) / 2, (za + zb) / 2
        if not dans_zone(mx, mz):
            continue
        nx, nz = -(zb - za) / lg, (xb - xa) / lg
        # côté terre : le point voisin hors du bassin ; si c'est encore la mer (entrée du port), pas de mur
        cote = 1 if not dans_bassin(mx + nx * 1.5, mz + nz * 1.5) else -1
        tx, tz = mx + cote * nx * 1.5, mz + cote * nz * 1.5
        if altitude(tx, tz) <= terrain.MER_MAX:
            continue
        ha, hb = max(altitude(xa, za), terrain.SOL_MIN), max(altitude(xb, zb), terrain.SOL_MIN)
        pts = [(xa, -3, za), (xb, -3, zb), (xb, hb, zb), (xa, ha, za)]
        face = (0, 1, 2, 3) if cote < 0 else (0, 3, 2, 1)
        if not detail:
            lots.ajouter(lot(mx, mz), 'couleurs', pierre, pts, [face, tuple(reversed(face))])
            continue
        coords = [(0, -3 / MOTIF), (lg / MOTIF, -3 / MOTIF), (lg / MOTIF, hb / MOTIF), (0, ha / MOTIF)]
        envers = tuple(reversed(face))
        lots.ajouter(lot(mx, mz), 'pierre', pierre, pts, [face, envers],
                     [[coords[i] for i in face], [coords[i] for i in envers]])
        # Écume : bande horizontale côté mer, u le long du quai (4 m par motif), v de 0 (au mur) à 1 (au large)
        ex, ez = -cote * nx * ECUME, -cote * nz * ECUME
        bande = [(xa, 0.08, za), (xb, 0.08, zb), (xb + ex, 0.08, zb + ez), (xa + ex, 0.08, za + ez)]
        haut_ = (0, 1, 2, 3) if (ex * (zb - za) - ez * (xb - xa)) > 0 else (0, 3, 2, 1)  # tournée vers le haut
        uv = [(0, 0), (lg / 4, 0), (lg / 4, 1), (0, 1)]
        lots.ajouter(lot(mx, mz), 'ecume', (1, 1, 1, 1), bande, [haut_], [[uv[i] for i in haut_]])


def mers(lots):
    """Un plan d'eau par quartier : son polygone, borné à 400 m autour de l'extrait."""
    for q in QUARTIERS:
        x0, z0, x1, z1 = terrain.boite(q['polygone'])
        x0, z0 = max(x0, ZONE[0] - 400), max(z0, ZONE[1] - 400)
        x1, z1 = min(x1, ZONE[2] + 400), min(z1, ZONE[3] + 400)
        lots.ajouter(f"{q['id']}-mer", 'eau', (1, 1, 1, 1),
                     [(x0, 0.05, z0), (x1, 0.05, z0), (x1, 0.05, z1), (x0, 0.05, z1)], [(0, 3, 2, 1)])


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


def simplifier(poly):
    """Sans points doublés ni quasi alignés (moins de faces, toits plus nets)."""
    pts = []
    for p in poly:
        if not pts or math.hypot(p[0] - pts[-1][0], p[1] - pts[-1][1]) > 0.3:
            pts.append(tuple(p))
    if len(pts) > 2 and math.hypot(pts[0][0] - pts[-1][0], pts[0][1] - pts[-1][1]) <= 0.3:
        pts.pop()
    change = True
    while change and len(pts) > 3:
        change = False
        for i in range(len(pts)):
            (xa, za), (xb, zb), (xc, zc) = pts[i - 1], pts[i], pts[(i + 1) % len(pts)]
            cr = abs((xb - xa) * (zc - za) - (zb - za) * (xc - xa))
            if cr < 0.15 * math.hypot(xc - xa, zc - za):
                pts.pop(i)
                change = True
                break
    return pts


def murs(lots, cle, poly, y0, y1, matiere, couleur, pas_v, largeur_motif=1):
    """Murs de y0 à y1, travées de TRAVEE m (nombre entier par arête), v en étages entiers."""
    k = len(poly)
    etages = max(1, round((y1 - y0) / pas_v)) if pas_v else 1
    sommets, faces, uvs = [], [], []
    for i in range(k):
        (xa, za), (xb, zb) = poly[i], poly[(i + 1) % k]
        lg = math.hypot(xb - xa, zb - za)
        travees = max(1, round(lg / TRAVEE)) if lg > 1.5 else 0.3
        b = len(sommets)
        sommets += [(xa, y0, za), (xb, y0, zb), (xb, y1, zb), (xa, y1, za)]
        faces.append((b, b + 1, b + 2, b + 3))
        u = travees / largeur_motif
        uvs.append([(0, 0), (u, 0), (u, etages), (0, etages)])
    lots.ajouter(cle, matiere, couleur, sommets, faces, uvs if matiere != 'couleurs' else None)


def batiment(lots, b, centres, tuiles, stats, detail):
    poly = simplifier(b['emprise'])
    if len(poly) < 3:
        return
    aire = sum(x0 * z1 - x1 * z0 for (x0, z0), (x1, z1) in zip(poly, poly[1:] + poly[:1])) / 2
    if abs(aire) < 4:
        return
    if aire > 0:
        poly = poly[::-1]
    sols = [altitude(x, z) for x, z in poly]
    bas = max(min(sols), terrain.SOL_MIN) - 0.6
    haut = max(min(sols), terrain.SOL_MIN) + (b['hauteur'] or terrain.HAUTEUR_DEFAUT)
    cx = sum(p[0] for p in poly) / len(poly)
    cz = sum(p[1] for p in poly) / len(poly)
    cle = lot(cx, cz)
    graine = int(abs(cx * 7.3 + cz * 3.1))
    facade = rgb(FACADES[graine % len(FACADES)], 0.93 + (graine % 7) / 60)
    tuile = tuiles[min(range(len(centres)), key=lambda g: sum((a - c) ** 2 for a, c in zip(b['toit'], centres[g])))] \
        if b['toit'] else tuiles[0]
    # Murs : rez-de-chaussée, puis étages (sauf construction basse) ; murs unis en allégé
    if not detail:
        murs(lots, cle, poly, bas, haut, 'couleurs', facade, None)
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
             and not o.name.endswith(('-eau', '-ecume')) and 'Col' in o.data.color_attributes]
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
        for c, a in zip(col.data, ao.data):
            f = AO_PLANCHER + (1 - AO_PLANCHER) * a.color[0]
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
        # Monument lointain : à part, dans marseille-lointain.glb
        self.cle = 'lointain' if 'lointain' in monument else \
            lot(sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts))
        self.rgb = rgb
        self.sol = sol

    def ajouter(self, matiere, couleur, sommets, faces, uvs=None):
        if not self.detail or matiere == 'couleurs':
            matiere, uvs = 'couleurs', None
        self.lots.ajouter(self.cle, matiere, couleur, sommets, faces, uvs)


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

# Route du ferry-boat (#516) : couloir balayé par sa coque (13,4 × 4 m, construireBateau() de src/scene/monde.js) d'un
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


def bateaux(lots, detail):
    """Barques le long des quais (détaillé ; trois longueurs, six teintes) et voiliers au milieu du bassin. Les tirages
    au sort sont les mêmes dans les deux versions : les voiliers sont aux mêmes places. Une place sur la route du
    ferry-boat reste vide, sans changer les tirages suivants (#516). Détaillé : emprises écrites dans
    outils/ign/bateaux.json ([x, z, cap, longueur, largeur] de la coque, repère du jeu)."""
    emprises = {'barques': [], 'voiliers': []}
    n = 0
    acc = 0.0
    for k in range(len(BASSIN)):
        (xa, za), (xb, zb) = BASSIN[k], BASSIN[(k + 1) % len(BASSIN)]
        lg = math.hypot(xb - xa, zb - za)
        if lg < 0.1:
            continue
        nx, nz = -(zb - za) / lg, (xb - xa) / lg
        if not dans_bassin((xa + xb) / 2 + nx * 4, (za + zb) / 2 + nz * 4):
            nx, nz = -nx, -nz
        t = 0.0
        while acc + (lg - t) >= 2.6:
            t += 2.6 - acc
            acc = 0.0
            if random.random() < 0.35:
                continue
            x, z = xa + (xb - xa) * t / lg + nx * 5, za + (zb - za) * t / lg + nz * 5
            if not dans_zone(x, z, 20) or not dans_bassin(x, z) or not dans_bassin(x + nx * 4, z + nz * 4):
                continue
            taille = random.randrange(3)
            teinte = random.randrange(len(TEINTES_BARQUES))
            mats = 1 if random.random() < 0.3 else 0
            longueur, largeur, cap = 4.5 + 1.5 * taille, 1.6 + 0.3 * taille, math.atan2(nx, nz)
            if sur_la_route_du_ferry(x, z, cap, longueur, largeur):
                continue
            if detail:
                lots.poser(f'barque-{taille}-{teinte}-{mats}',
                           lambda g, t_=taille, c_=teinte, m_=mats: coque(g, 4.5 + 1.5 * t_, 1.6 + 0.3 * t_, 0.7,
                                                                         rgb(TEINTES_BARQUES[c_]), m_),
                           x, 0, z, cap)
                emprises['barques'].append([round(x, 2), round(z, 2), round(cap, 4), round(longueur, 2), round(largeur, 2)])
            n += 1
        acc += lg - t
    voiliers = places = 0
    for _ in range(400):
        if places >= 9:
            break
        x, z = random.uniform(ZONE[0], ZONE[2]), random.uniform(ZONE[1], ZONE[3])
        if all(dans_bassin(x + dx, z + dz) for dx, dz in [(0, 0), (25, 0), (-25, 0), (0, 25), (0, -25)]):
            taille = random.randrange(3)
            cap = random.uniform(1.3, 1.8)
            places += 1
            if sur_la_route_du_ferry(x, z, cap, 30 + 4 * taille, 7.5):
                continue
            lots.poser(f'voilier-{taille}', lambda g, t_=taille: coque(g, 30 + 4 * t_, 7.5, 2.2, rgb('#3a3530'), 3),
                       x, 0, z, cap)
            emprises['voiliers'].append([round(x, 2), round(z, 2), round(cap, 4), 30 + 4 * taille, 7.5])
            voiliers += 1
    if detail:
        with open(os.path.join(DOSSIER_JEU, 'outils', 'ign', 'bateaux.json'), 'w') as f:
            f.write('{\n' + ',\n'.join(f'"{cle}": [\n' + ',\n'.join(json.dumps(e) for e in liste) + '\n]'
                                       for cle, liste in emprises.items()) + '\n}\n')
    return n, voiliers


# ---------- marché du quai des Belges et mobilier de rue (#491) ----------

def bord_du_quai(z):
    """x du bord du bassin à la hauteur z (en venant de l'est). Le bassin seul : un creux du relief sous 0,1 m, au
    milieu du quai, n'est pas le bord de l'eau."""
    x = 30.0
    while x > -150 and not dans_bassin(x, z):
        x -= 0.5
    return x


# Choix provisoire (#486, question 1, en attendant la réponse du musée) : le poisson se vend aux halles Delacroix ;
# le quai a la criée au retour des pêcheurs (caisses posées au bord de l'eau) et les marchandises débarquées du port.
MARCHANDISES = ['oranges', 'citrons', 'epices', 'cafe', 'huile', 'savon', 'coquillages', 'oranges']
TOILES = [('#c0392b', '#f4ede0'), ('#2f5d8a', '#f4ede0'), ('#3e7d5a', '#efe3c8'), ('#d68a1f', '#f4ede0'),
          ('#7a3b5e', '#f1e6d2')]
POISSONS = ['#9fb3bf', '#7d93a3', '#c9a27a', '#b84a3a', '#c0c8cc', '#d9b25a']
# Recul depuis le bord de l'eau (m) : bornes d'amarrage, réverbères, criée, deux rangées d'étals, piles de marchandises
RECUL_BORNES, RECUL_REVERBERES, RECUL_CRIEE, RANGEES, RECUL_PILES = 1.0, 2.2, 4.6, (8.0, 13.0), 18.0
# Traverses laissées libres d'un bord à l'autre (z) : la sortie « Prendre le bateau » et deux passages
TRAVERSES = (-26.0, -2.5, 22.0)
LARGEUR_TRAVERSE = 3.0


def libre_de_traverse(z, demi):
    return all(abs(z - t) >= LARGEUR_TRAVERSE / 2 + demi for t in TRAVERSES)


def points_du_plan(plan):
    """(x, z) des emplacements, des lieux du voyage rapide, du départ, de la sortie et des quais du ferry-boat du plan
    de la scène : rien n'y est posé (on y pose le personnage, un PNJ ou un objet)."""
    points = plan['emplacements'] + plan.get('lieux', []) + [plan['depart'], plan['sortie']]
    for e in plan.get('ferry', {}).get('embarcaderes', []):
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
    """Un poteau par carrefour des plaques de rue (src/scenes/marseille/plaques.json, écrit par outils/ign/carte.py),
    sauf dans l'eau ou sur un point du plan (lieu du voyage rapide au même carrefour) : la plaque y reste seule."""
    with open(os.path.join(DOSSIER_JEU, 'src', 'scenes', 'marseille', 'plaques.json'), encoding='utf-8') as f:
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


def marche(lots):
    """Quai des Belges (fond du port), du bord de l'eau vers les façades : bornes d'amarrage, réverbères, criée (caisses
    de poissons au sol), deux rangées d'étals face à face (allée au milieu), piles de marchandises débarquées et
    charrettes ; trois traverses libres d'un bord à l'autre (dont la sortie « Prendre le bateau »). Étals, piles,
    caisses, tonneaux, charrettes, réverbères, bornes et poteaux des plaques de rue sont des obstacles
    (outils/ign/marche.json, lu par outils/ign/terrain.py)."""
    obstacles = []
    n = 0
    for z in range(-42, 43, 4):
        if not libre_de_traverse(z, 1.6):
            continue
        bord = bord_du_quai(z)
        for k, recul in enumerate(RANGEES):
            if random.random() < 0.12:
                continue
            x = bord + recul
            if not degage(x, z, 1.8):
                continue
            y = max(altitude(x, z), terrain.SOL_MIN)
            sorte = random.choice(MARCHANDISES)
            toile = random.randrange(len(TOILES))
            # La rangée côté terre regarde l'eau : l'étal est tourné d'un demi-tour (toile en pente vers l'allée)
            angle = 0.0 if k == 0 else math.pi
            lots.poser(f'etal-{sorte}', lambda g, s_=sorte: etal(g, s_), x, y, z, angle)
            lots.poser(f'toile-{toile}', lambda g, t_=toile: abri(g, TOILES[t_]), x, y, z, angle)
            boite_obstacle(obstacles, f'etal-{n}', x, z, 1.8, 3.1, 2.3)
            n += 1
    # Criée : caisses posées au sol par petits groupes, au retour des pêcheurs
    caisses = 0
    for z in range(-46, 47, 5):
        if not libre_de_traverse(z, 1.2) or random.random() < 0.25:
            continue
        bord = bord_du_quai(z)
        x0 = bord + RECUL_CRIEE
        nb = random.randint(2, 4)
        if not degage(x0, z, 1.1):
            continue
        for i in range(nb):
            variante = 2 if random.random() < 0.2 else random.randrange(2)
            dx, dz = (i % 2) * 0.8 - 0.4, (i // 2) * 0.6 - (0.3 if nb > 2 else 0.0)
            lots.poser(f'caisse-criee-{variante}', lambda g, v_=variante: caisse_criee(g, v_), x0 + dx,
                       max(altitude(x0, z), terrain.SOL_MIN), z + dz, random.uniform(-0.15, 0.15))
            caisses += 1
        boite_obstacle(obstacles, f'criee-{z}', x0, z, 1.7, 1.3 if nb > 2 else 0.7, 0.4)
    # Marchandises débarquées, plus loin de l'eau, et tonneaux debout près des étals
    for z in range(-40, 41, 9):
        if not libre_de_traverse(z, 1.4) or random.random() < 0.3:
            continue
        bord = bord_du_quai(z)
        x = bord + RECUL_PILES + random.uniform(-0.5, 0.5)
        sorte = random.choice(PILES)
        if not degage(x, z, 1.7):
            continue
        lots.poser(f'pile-{sorte}', lambda g, s_=sorte: pile(g, s_), x, max(altitude(x, z), terrain.SOL_MIN), z)
        boite_obstacle(obstacles, f'pile-{z}', x, z, 2.0, 2.6, 1.8)
    for z in range(-38, 39, 8):
        if not libre_de_traverse(z, 0.6) or random.random() < 0.5:
            continue
        bord = bord_du_quai(z)
        x = bord + (RANGEES[0] + RANGEES[1]) / 2 + random.choice([-1.4, 1.4])
        if not degage(x, z, 0.5):
            continue
        zt = z + random.uniform(-0.3, 0.3)
        lots.poser('tonneau', tonneau, x, max(altitude(x, zt), terrain.SOL_MIN), zt)
        cercle_obstacle(obstacles, f'tonneau-{z}', x, zt, 0.45, 0.9)
    # Bord de l'eau : bornes d'amarrage, réverbères
    for z in range(-45, 46, 15):
        bord = bord_du_quai(z)
        lots.poser('reverbere', reverbere, bord + RECUL_REVERBERES, terrain.SOL_MIN, z)
        cercle_obstacle(obstacles, f'reverbere-{z}', bord + RECUL_REVERBERES, z, 0.2, 4.3)
    for z in range(-50, 51, 7):
        if not libre_de_traverse(z, 0.3):
            continue
        bord = bord_du_quai(z)
        lots.poser('borne', borne, bord + RECUL_BORNES, terrain.SOL_MIN, z)
        cercle_obstacle(obstacles, f'borne-{z}', bord + RECUL_BORNES, z, 0.24, 0.6)
    for z, a, charge, recul in ((-50, 0.3, 'tonneaux', 22), (48, -0.4, 'sacs', 22), (-14, 1.2, 'caisses', 24)):
        bord = bord_du_quai(z)
        x = bord + recul
        lots.poser(f'charrette-{charge}', lambda g, c_=charge: charrette(g, c_), x,
                   max(altitude(x, z), terrain.SOL_MIN), z, a)
        # emprise 1,8 × 3,9 m, brancards compris (centre à 0,75 m vers l'avant)
        boite_obstacle(obstacles, f'charrette-{z}', x + 0.75 * math.sin(a), z + 0.75 * math.cos(a), 1.8, 3.9, 1.4, a)
    plaques = plaques_de_rue(lots, obstacles)
    etals_halles = halles(lots, obstacles, True)
    with open(os.path.join(DOSSIER_JEU, 'outils', 'ign', 'marche.json'), 'w') as f:
        json.dump(obstacles, f)
    return n, caisses, plaques, etals_halles


# ---------- halles de Noailles (#491, partie 2) ----------

# Données des halles (HALLES, repère (u, v), emplacements) : outils/ign/halles.py, partagé avec la carte (#512).


def piliers_de_halle(h):
    """(u, v) des piliers : tous les 4 m environ sur le pourtour."""
    a, b = h['long'] / 2, h['large'] / 2
    nu, nv = max(2, round(h['long'] / 4)), max(2, round(h['large'] / 4))
    res = [(-a + 2 * a * i / nu, s * b) for i in range(nu + 1) for s in (-1, 1)]
    res += [(s * a, -b + 2 * b * j / nv) for j in range(1, nv) for s in (-1, 1)]
    return res


def toit_en_croupe(pc, a, b, y0, montee, couleur):
    """Toit à quatre pans sur le rectangle (±a, ±b), faîtage le long de x."""
    f = max(0.0, a - b)
    h = y0 + montee
    pc.ajouter(couleur, [(-a, y0, -b), (a, y0, -b), (f, h, 0), (-f, h, 0)], [(0, 1, 2, 3)])
    pc.ajouter(couleur, [(-a, y0, b), (a, y0, b), (f, h, 0), (-f, h, 0)], [(0, 1, 2, 3)])
    pc.ajouter(couleur, [(a, y0, -b), (a, y0, b), (f, h, 0)], [(0, 1, 2)])
    pc.ajouter(couleur, [(-a, y0, -b), (-a, y0, b), (-f, h, 0)], [(0, 1, 2)])


def halle(geo, h, detail):
    """Halle h à l'origine (x = u, z = v) : piliers de pierre (Capucins, 1837 : arcades, toit de tuiles) ou colonnes
    de fonte (Delacroix : poutres de fer, toit de zinc) ; lanterneau à claire-voie le long du faîtage. Allégé :
    piliers et toit seulement. Les piliers descendent sous le sol (pente du terrain)."""
    pc = Pieces(geo)
    a, b = h['long'] / 2, h['large'] / 2
    pierre = h['piliers'] == 'pierre'
    corps = rgb('#e4d5b3') if pierre else rgb('#2f4a3a')
    clair = rgb('#f1e6cc') if pierre else rgb('#3d5a48')
    toit = rgb(h['toit'])
    haut = 5.2 if pierre else 4.8
    for u, v in piliers_de_halle(h):
        if pierre:
            pc.boite(u, -1.5, v, 0.7, haut + 1.5, 0.7, corps)
            if detail:
                pc.boite(u, 0, v, 0.85, 0.35, 0.85, clair)  # base
                pc.boite(u, haut - 0.3, v, 0.85, 0.3, 0.85, clair)  # chapiteau
        else:
            pc.cylindre(u, -1.5, v, 0.15, haut + 1.5, corps, cotes=6)
            if detail:
                pc.cylindre(u, 0, v, 0.22, 0.5, corps, cotes=6, r_haut=0.15)  # socle
                pc.cylindre(u, haut - 0.5, v, 0.15, 0.5, corps, cotes=6, r_haut=0.3)  # chapiteau évasé
    # Entablement (pierre) ou poutres de fer sur le pourtour
    ep, hp = (0.7, 0.9) if pierre else (0.3, 0.45)
    for s in (-1, 1):
        pc.boite(0, haut, s * b, 2 * a + ep, hp, ep, corps)
        pc.boite(s * a, haut, 0, ep, hp, 2 * b + ep, corps)
    y = haut + hp
    if detail and pierre:  # corniche, arcs entre les piliers des grands côtés
        pc.boite(0, y, 0, 2 * a + 1.1, 0.2, 2 * b + 1.1, clair)
        nu = max(2, round(h['long'] / 4))
        for i in range(nu):
            u = -a + 2 * a * (i + 0.5) / nu
            for s in (-1, 1):
                pc.boite(u, haut - 0.6, s * b, 2 * a / nu - 0.7, 0.6, 0.5, corps, haut_x=2 * a / nu + 0.3)
    elif detail:  # fermes de fer en travers
        for i in range(1, max(2, round(h['long'] / 4))):
            u = -a + 2 * a * i / max(2, round(h['long'] / 4))
            pc.boite(u, haut + 0.1, 0, 0.12, 0.3, 2 * b, corps)
    d = 0.6
    montee = 3.0 if pierre else 2.4
    if not detail:
        toit_en_croupe(pc, a + d, b + d, y, montee, toit)
        return
    # Toit coupé à mi-pente : pans bas, claire-voie (lames sombres), petit toit du lanterneau
    k = 0.6
    a1, b1 = a + d - (b + d) * k, (b + d) * (1 - k)
    y1 = y + montee * k
    for s in (-1, 1):
        pc.ajouter(toit, [(-(a + d), y, s * (b + d)), (a + d, y, s * (b + d)), (a1, y1, s * b1), (-a1, y1, s * b1)],
                   [(0, 1, 2, 3)])
        pc.ajouter(toit, [(s * (a + d), y, -(b + d)), (s * (a + d), y, b + d), (s * a1, y1, b1), (s * a1, y1, -b1)],
                   [(0, 1, 2, 3)])
    pc.boite(0, y1 - 0.05, 0, 2 * a1, 0.05, 2 * b1, rgb('#3a3530'))  # dessus du pan, sous la claire-voie
    for s in (-1, 1):
        pc.boite(0, y1, s * b1 * 0.9, 2 * a1, 0.9, 0.08, rgb('#4a4038'))
        pc.boite(s * a1 * 0.98, y1, 0, 0.08, 0.9, 2 * b1 * 0.9, rgb('#4a4038'))
    for i in range(int(2 * a1 / 0.9)):  # lames
        u = -a1 + 0.45 + i * 0.9
        for s in (-1, 1):
            pc.boite(u, y1 + 0.05, s * b1 * 0.92, 0.12, 0.8, 0.1, clair)
    toit_en_croupe(pc, a1 + 0.3, b1 + 0.3, y1 + 0.9, montee * 0.45, toit)


def polygone_obstacle(obstacles, nom, x, z, lx, lz, haut, angle):
    """Rectangle lx × lz (axes de la pièce posée de `angle`) écrit dans marche.json en polygone : sans l'enveloppe
    d'une boîte, les allées d'une halle de biais restent ouvertes."""
    ca, sa = math.cos(angle), math.sin(angle)
    pts = [[round(x + u * ca + v * sa, 2), round(z - u * sa + v * ca, 2)]
           for u, v in ((-lx / 2, -lz / 2), (lx / 2, -lz / 2), (lx / 2, lz / 2), (-lx / 2, lz / 2))]
    xs, zs = [p[0] for p in pts], [p[1] for p in pts]
    obstacles.append({'nom': nom, 'polygone': pts, 'min': [min(xs), 0, min(zs)], 'max': [max(xs), haut, max(zs)]})


def halles(lots, obstacles, detail):
    """Halle des Capucins (fruits, légumes, épices) et halles Delacroix (poissons, coquillages), à Noailles ; réverbères
    et tonneaux autour. Obstacles (détaillé seulement) : piliers, étals, mobilier."""
    n = 0
    for h in HALLES:
        sols = [sol(*dans_halle(h, u, v)) for u, v in piliers_de_halle(h)]
        lots.poser(f"halle-{h['id']}{'' if detail else '-allegee'}", lambda g, h_=h: halle(g, h_, detail),
                   h['x'], max(sols), h['z'], h['angle'])
        if obstacles is None:
            continue
        rayon = 0.45 if h['piliers'] == 'pierre' else 0.2
        for k, (u, v) in enumerate(piliers_de_halle(h)):
            x, z = dans_halle(h, u, v)
            cercle_obstacle(obstacles, f"halle-{h['id']}-pilier-{k}", x, z, rayon, 6.0)
        sortes = iter(h['sortes'])
        for s in (-1, 1):
            for u in h['etals']:
                sorte = next(sortes)
                x, z = dans_halle(h, u, s * RANGEE_HALLE)
                # devanture (+x de l'étal) tournée vers l'allée centrale
                angle = h['angle'] + s * math.pi / 2
                lots.poser(f'etal-{sorte}', lambda g, s_=sorte: etal(g, s_), x, sol(x, z), z, angle)
                polygone_obstacle(obstacles, f"halle-{h['id']}-etal-{n}", x, z, 1.8, 3.1, 1.4, angle)
                n += 1
    if obstacles is None:
        return 0
    # Mobilier autour des halles, du côté le plus large de la rue
    for hid, u, v, quoi in (('capucins', -6.0, 8.0, 'reverbere'), ('capucins', 6.0, 8.5, 'reverbere'),
                            ('capucins', 11.6, 4.0, 'tonneau'), ('capucins', 11.6, 5.1, 'tonneau'),
                            ('delacroix', -10.0, -5.0, 'reverbere'), ('delacroix', -10.0, 5.0, 'reverbere'),
                            ('delacroix', -10.2, 0.6, 'tonneau')):
        h = next(x for x in HALLES if x['id'] == hid)
        x, z = dans_halle(h, u, v)
        if quoi == 'reverbere':
            lots.poser('reverbere', reverbere, x, sol(x, z), z)
            cercle_obstacle(obstacles, f'halle-{hid}-reverbere-{len(obstacles)}', x, z, 0.2, 4.3)
        else:
            lots.poser('tonneau', tonneau, x, sol(x, z), z)
            cercle_obstacle(obstacles, f'halle-{hid}-tonneau-{len(obstacles)}', x, z, 0.45, 0.9)
    return n


# ---------- construction et export ----------

def construire(detail):
    """Construit la scène (détaillée ou allégée) et exporte un .glb par quartier ; renvoie { quartier : octets }."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    random.seed(GRAINE)
    lots = Lots()
    relief(lots, detail)
    quais(lots, detail)
    mers(lots)
    batiments = [b for b in D['batiments'] if len(b['emprise']) >= 3]
    centres, tuiles = palette_toits([b['toit'] for b in batiments if b['toit']], PALETTE_TOITS)
    stats = {'pentes': 0, 'plats': 0}
    for b in batiments:
        if not b.get('monument'):  # dessiné par le script de son monument
            batiment(lots, b, centres, tuiles, stats, detail)
    barques, voiliers = bateaux(lots, detail)
    etals, caisses, plaques, etals_halles = marche(lots) if detail else (0, 0, 0, halles(lots, None, False))
    matieres = {'couleurs': matiere_couleurs('couleurs'), 'eau': materiau_eau()}
    if detail:
        matieres['paves'] = matiere_couleurs('paves', texture('paves', 128, dessin_paves))
        matieres['etages'] = matiere_couleurs('etages', texture('etage', 128, dessin_etage))
        matieres['rdc'] = matiere_couleurs('rdc', texture('rdc', 128, dessin_rdc))
        # Quais et toits (#520, partie 3) : mêmes textures que les monuments (partagées, pas de mémoire en plus)
        matieres['pierre'] = matiere_couleurs('pierre', texture('pierre', 128, dessin_pierre))
        matieres['tuiles'] = matiere_couleurs('tuiles', texture('tuiles', 128, dessin_tuiles))
        matieres['ecume'] = matiere_couleurs('ecume')
    nb_monuments = monuments(lots, matieres, detail)
    lots.creer(matieres)
    cuits = cuire_occlusion()
    print(f"{'détaillé' if detail else 'allégé'} : {stats['pentes']} toits en pente, {stats['plats']} toits plats, "
          f"{barques} barques, {voiliers} voiliers, {etals} étals, {etals_halles} étals des halles, "
          f"{caisses} caisses de la criée, "
          f"{plaques} poteaux de plaques, {nb_monuments} monuments, {len(lots.lots)} lots, {len(lots.poses)} instances, "
          f"{cuits} maillages à l'occlusion cuite")
    tailles = {}
    os.makedirs(os.path.join(SORTIE, 'modeles'), exist_ok=True)
    for q in QUARTIERS:
        for obj in bpy.context.scene.objects:
            obj.select_set(obj.name.startswith(f"{q['id']}-"))
        chemin = os.path.join(SORTIE, 'modeles', f"marseille-{q['id']}{'' if detail else '-allege'}.glb")
        bpy.ops.export_scene.gltf(filepath=chemin, export_format='GLB', use_selection=True, export_yup=True,
                                  export_apply=False, export_texcoords=True, export_normals=True,
                                  export_cameras=False, export_lights=False, export_extras=False,
                                  export_draco_mesh_compression_enable=False, export_image_format='AUTO')
        quantifier(chemin)
        tailles[q['id']] = os.path.getsize(chemin)
        print(f'  {os.path.relpath(chemin, DOSSIER_JEU)} : {tailles[q["id"]]} octets')
    if detail and any('lointain' in m for m, _ in MONUMENTS):
        exporter_lointain(tailles)
    return tailles


def exporter_lointain(tailles):
    """Monuments lointains (Notre-Dame-de-la-Garde) : un modèle à part, montré par le jeu au-delà de la distance
    d'affichage (« lointain » du plan de la scène)."""
    for obj in bpy.context.scene.objects:
        obj.select_set(obj.name.startswith('lointain-'))
    chemin = os.path.join(SORTIE, 'modeles', 'marseille-lointain.glb')
    bpy.ops.export_scene.gltf(filepath=chemin, export_format='GLB', use_selection=True, export_yup=True,
                              export_apply=False, export_texcoords=True, export_normals=True,
                              export_cameras=False, export_lights=False, export_extras=False,
                              export_draco_mesh_compression_enable=False, export_image_format='AUTO')
    quantifier(chemin)
    tailles['lointain'] = os.path.getsize(chemin)
    print(f'  {os.path.relpath(chemin, DOSSIER_JEU)} : {tailles["lointain"]} octets')


construire(True)
construire(False)
for qid, (n, taille) in terrain.ecrire_terrains(D, QUARTIERS, os.path.join(SORTIE, 'terrains')).items():
    print(f'  ressources/terrains/marseille-{qid}.bin : {n} obstacles, {taille} octets')
