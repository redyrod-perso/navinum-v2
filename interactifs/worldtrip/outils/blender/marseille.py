"""
Grande scène « Marseille vers 1880 » (#487) : le Vieux-Port construit d'après l'extrait IGN (outils/ign/vieux-port.json),
découpé en quartiers (outils/ign/quartiers.json).

    blender -b -P outils/blender/marseille.py
        → ressources/modeles/marseille-<q>.glb         (détaillé)
          ressources/modeles/marseille-<q>-allege.glb  (allégé : silhouettes, sans textures fines)
          ressources/modeles/marseille-lointain.glb    (monuments lointains, hors de la zone : Notre-Dame-de-la-Garde)
          ressources/terrains/marseille-<q>.bin        (relief et obstacles, outils/ign/terrain.py)
          outils/ign/marche.json                       (obstacles du marché, versionné)

Ressources hors Git, publiées par `bin/publier-ressources interactifs/worldtrip` (#485). Mêmes entrées → mêmes octets.

- Relief : grille RGE ALTI (pas de 10 m), affinée à 2 m le long de l'eau (détaillé) ; la mer (bassin de la BD TOPO, ou
  altitude ≤ 0,1 m) est creusée à -3 m, la terre gardée au-dessus de 1,2 m. Mer : un plan à 0,05 m par quartier.
- Quais : murs verticaux de pierre le long du bassin portuaire (sauf l'entrée du port, ouverte sur la mer).
- Bâtiments : emprise BD TOPO extrudée jusqu'à la hauteur IGN. Détaillé : façades texturées (motifs dessinés ici,
  teintés par la couleur de façade), rez-de-chaussée de 4,5 m puis étages de 3 m, travées de 3,2 m ; toits à quatre
  pans avec débord sur les emprises convexes (couleur de la photo aérienne ramenée à une petite palette), toit plat
  à acrotère sinon. Allégé : murs unis, toits sans débord ni acrotère.
- Bateaux : barques le long des quais (détaillé), voiliers à trois mâts dans le bassin. Marché du quai des Belges
  (détaillé) : étals, réverbères, bornes, tonneaux, charrettes.
- Objets répétés (barques, voiliers, étals, réverbères…) : un maillage par modèle, posé en instances.
- Couleurs par sommet ; matières « couleurs », « paves », « etages », « rdc » (textures partagées) et « eau » ; un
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

def texture(nom, taille, dessin):
    img = bpy.data.images.new(nom, taille, taille, alpha=False)
    px = [1.0] * (taille * taille * 4)
    for y in range(taille):
        for x in range(taille):
            r, g, b = dessin(x, taille - 1 - y)  # y depuis le haut
            k = (y * taille + x) * 4
            px[k:k + 3] = [((c / 255) ** 2.2) for c in (r, g, b)]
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
    """Pavés de 30 cm posés en rangs décalés (128 px pour 2,4 m), joints sombres, teintes variées."""
    rang = y // 16
    dx = (x + (8 if rang % 2 else 0)) % 128
    if y % 16 in (0, 15) or dx % 16 in (0, 15):
        return (196, 188, 174)
    graine = ((dx // 16) * 7 + rang * 13) % 5
    base = (238, 233, 222) if graine == 0 else (228, 222, 210) if graine < 3 else (248, 244, 234)
    bord = 1 if (y % 16 in (1, 14) or dx % 16 in (1, 14)) else 0
    return tuple(c - 8 * bord for c in base)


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


def quais(lots):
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
        lots.ajouter(lot(mx, mz), 'couleurs', pierre, pts, [face, tuple(reversed(face))])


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
        ca, sa = math.cos(angle), math.sin(angle)

        def p(u, v, y):
            return (cx + u * ca + v * sa, y, cz - u * sa + v * ca)
        s = [p(l / 2, 0, cy), p(0, l * 0.14, cy), p(-l * 0.32, 0, cy), p(0, -l * 0.14, cy), p(0, 0, cy + l * 0.08),
             p(-l / 2, l * 0.12, cy), p(-l / 2, -l * 0.12, cy)]
        self.ajouter(couleur, s, [(0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4), (2, 5, 6)])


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


def bateaux(lots, detail):
    """Barques le long des quais (détaillé ; trois longueurs, six teintes) et voiliers au milieu du bassin. Les tirages
    au sort sont les mêmes dans les deux versions : les voiliers sont aux mêmes places."""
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
            if detail:
                lots.poser(f'barque-{taille}-{teinte}-{mats}',
                           lambda g, t_=taille, c_=teinte, m_=mats: coque(g, 4.5 + 1.5 * t_, 1.6 + 0.3 * t_, 0.7,
                                                                         rgb(TEINTES_BARQUES[c_]), m_),
                           x, 0, z, math.atan2(nx, nz))
            n += 1
        acc += lg - t
    voiliers = 0
    for _ in range(400):
        if voiliers >= 9:
            break
        x, z = random.uniform(ZONE[0], ZONE[2]), random.uniform(ZONE[1], ZONE[3])
        if all(dans_bassin(x + dx, z + dz) for dx, dz in [(0, 0), (25, 0), (-25, 0), (0, 25), (0, -25)]):
            taille = random.randrange(3)
            lots.poser(f'voilier-{taille}', lambda g, t_=taille: coque(g, 30 + 4 * t_, 7.5, 2.2, rgb('#3a3530'), 3),
                       x, 0, z, random.uniform(1.3, 1.8))
            voiliers += 1
    return n, voiliers


# ---------- marché du quai des Belges ----------

def bord_du_quai(z):
    """x du bord de l'eau à la hauteur z (en venant de l'est)."""
    x = 30.0
    while x > -150 and not eau(x, z):
        x -= 0.5
    return x


MARCHANDISES = ['poissons', 'poissons', 'coquillages', 'agrumes', 'legumes', 'epices', 'huile', 'poissons']
TOILES = [('#c0392b', '#f4ede0'), ('#2f5d8a', '#f4ede0'), ('#3e7d5a', '#efe3c8'), ('#d68a1f', '#f4ede0')]


def etal(geo, sorte, toile):
    """Étal de 1,6 × 3 m (le long de z) à l'origine : tréteaux, plateau, marchandise, toile rayée sur quatre perches."""
    pc = Pieces(geo)
    x = y = z = 0.0
    bois, bois_f = rgb('#8a6440'), rgb('#6b4a2e')
    for dx in (-0.7, 0.7):
        for dz in (-1.35, 1.35):
            pc.boite(x + dx, y, z + dz, 0.08, 0.85, 0.08, bois_f)
    pc.boite(x, y + 0.85, z, 1.6, 0.06, 3.0, bois)
    plateau = y + 0.91
    if sorte == 'poissons':
        pc.boite(x, plateau, z, 1.5, 0.05, 2.9, rgb('#eef4f6'))  # lit de glace
        couleurs = [rgb('#9fb3bf'), rgb('#7d93a3'), rgb('#c9a27a'), rgb('#b84a3a'), rgb('#c0c8cc')]
        for i in range(18):
            pc.poisson(x - 0.55 + (i % 3) * 0.55, plateau + 0.05, z - 1.2 + (i // 3) * 0.48,
                       random.uniform(0.3, 0.5), random.uniform(1.3, 1.8), random.choice(couleurs))
    elif sorte == 'coquillages':
        for i in range(6):
            cx, cz = x - 0.4 + (i % 2) * 0.8, z - 1.0 + (i // 2) * 1.0
            pc.cylindre(cx, plateau, cz, 0.3, 0.22, rgb('#a07c4f'), cotes=8, r_haut=0.34)
            for _ in range(5):
                pc.boule(cx + random.uniform(-0.2, 0.2), plateau + 0.24, cz + random.uniform(-0.2, 0.2), 0.07,
                         random.choice([rgb('#3b3f55'), rgb('#e8d9c4'), rgb('#c47a5a')]))
    elif sorte in ('agrumes', 'legumes'):
        fruits = [rgb('#f0b429'), rgb('#e8792a'), rgb('#f6d44a')] if sorte == 'agrumes' else \
                 [rgb('#c0392b'), rgb('#4e8a3a'), rgb('#7a4c8a'), rgb('#e0c27a')]
        for i in range(6):
            cx, cz = x - 0.4 + (i % 2) * 0.8, z - 1.0 + (i // 2) * 1.0
            pc.boite(cx, plateau, cz, 0.7, 0.18, 0.85, rgb('#c9a46a'))  # cagette
            teinte = random.choice(fruits)
            for _ in range(7):
                pc.boule(cx + random.uniform(-0.25, 0.25), plateau + 0.22, cz + random.uniform(-0.3, 0.3), 0.08, teinte)
    elif sorte == 'epices':
        for i in range(8):
            cx, cz = x - 0.45 + (i % 2) * 0.9, z - 1.1 + (i // 2) * 0.72
            pc.boite(cx, plateau, cz, 0.5, 0.35, 0.5, rgb('#d9c9a3'), haut_x=0.42)  # sac
            pc.boite(cx, plateau + 0.35, cz, 0.4, 0.06, 0.4,
                     random.choice([rgb('#c0392b'), rgb('#e0a526'), rgb('#8a5a2b'), rgb('#6f8a3a'), rgb('#d4772c')]))
    else:  # huile
        for i in range(5):
            pc.cylindre(x - 0.35 + (i % 2) * 0.7, plateau, z - 1.1 + i * 0.55, 0.2, 0.5, rgb('#b5653c'), cotes=8, r_haut=0.1)
    # balance
    pc.cylindre(x + 0.65, plateau, z + 1.3, 0.03, 0.4, rgb('#4a4a4a'), cotes=4)
    pc.boite(x + 0.65, plateau + 0.4, z + 1.3, 0.5, 0.03, 0.06, rgb('#4a4a4a'))
    # toile rayée : quatre perches, toit à une pente vers l'allée
    for dx in (-0.85, 0.85):
        for dz in (-1.5, 1.5):
            pc.boite(x + dx, y, z + dz, 0.06, 2.3 if dx > 0 else 2.0, 0.06, bois_f)
    bandes = 6
    for b in range(bandes):
        z0 = z - 1.6 + 3.2 * b / bandes
        z1 = z - 1.6 + 3.2 * (b + 1) / bandes
        s = [(x - 1.0, y + 2.0, z0), (x + 1.0, y + 2.3, z0), (x + 1.0, y + 2.3, z1), (x - 1.0, y + 2.0, z1)]
        geo.ajouter(rgb(toile[b % 2]), s, [(0, 1, 2, 3), (3, 2, 1, 0)])
    # caisses et paniers au pied de l'étal
    for _ in range(random.randint(1, 3)):
        pc.boite(x + random.uniform(-0.5, 0.5), y, z + random.choice([-1, 1]) * random.uniform(1.6, 2.0), 0.5, 0.35, 0.4,
                 rgb('#a07c4f'), angle=random.uniform(0, 1))


def reverbere(geo):
    pc = Pieces(geo)
    fonte = rgb('#2e3436')
    pc.cylindre(0, 0, 0, 0.16, 0.5, fonte, cotes=6, r_haut=0.1)
    pc.cylindre(0, 0.5, 0, 0.06, 3.3, fonte, cotes=6)
    pc.boite(0, 3.8, 0, 0.36, 0.45, 0.36, rgb('#f3e3a0'), haut_x=0.46)  # lanterne
    pc.boite(0, 4.25, 0, 0.5, 0.12, 0.5, fonte, haut_x=0.1)


def borne(geo):
    Pieces(geo).cylindre(0, 0, 0, 0.18, 0.7, rgb('#3d3d3d'), cotes=6, r_haut=0.14)


def tonneau(geo):
    pc = Pieces(geo)
    pc.cylindre(0, 0, 0, 0.3, 0.45, rgb('#7a5636'), cotes=8, r_haut=0.36)
    pc.cylindre(0, 0.45, 0, 0.36, 0.45, rgb('#7a5636'), cotes=8, r_haut=0.3)
    pc.cylindre(0, 0.43, 0, 0.37, 0.05, rgb('#3d3d3d'), cotes=8)


def charrette(geo):
    """Charrette à l'origine, brancards vers +z."""
    pc = Pieces(geo)
    bois = rgb('#8a6440')
    pc.boite(0, 0.7, 0, 1.4, 0.12, 2.4, bois)
    pc.boite(0, 0.82, 0, 1.4, 0.35, 2.4, rgb('#9c7550'), haut_x=1.45)
    for cote in (-1, 1):
        s = [(cote * 0.8, 0.6 + 0.6 * math.sin(2 * math.pi * i / 10), 0.6 * math.cos(2 * math.pi * i / 10))
             for i in range(10)]
        geo.ajouter(rgb('#5a3e26'), s, [tuple(range(10)), tuple(reversed(range(10)))])
    for cote in (-0.4, 0.4):  # brancards
        pc.boite(cote, 0.65, 1.6, 0.08, 0.08, 1.4, bois)


def marche(lots):
    """Bout de marché sur le quai des Belges (fond du port) : deux rangées d'étals le long du quai, allée au milieu,
    réverbères et bornes au bord de l'eau, tonneaux et charrettes ; étals et réverbères notés pour les collisions
    (outils/ign/marche.json, lu par outils/ign/terrain.py)."""
    obstacles = []
    n = 0
    for z in range(-42, 43, 4):
        bord = bord_du_quai(z)
        for k, recul in enumerate((7.0, 14.0)):
            if random.random() < 0.18:
                continue
            x = bord + recul
            y = max(altitude(x, z), terrain.SOL_MIN)
            sorte = random.choice(MARCHANDISES[:3] if k == 0 else MARCHANDISES)
            toile = random.randrange(len(TOILES))
            lots.poser(f'etal-{sorte}-{toile}', lambda g, s_=sorte, t_=toile: etal(g, s_, TOILES[t_]), x, y, z)
            obstacles.append({'nom': f'etal-{n}', 'min': [round(x - 0.9, 2), 0, round(z - 1.55, 2)],
                              'max': [round(x + 0.9, 2), 2.3, round(z + 1.55, 2)]})
            n += 1
            if random.random() < 0.4:
                lots.poser('tonneau', tonneau, x + random.choice([-1.3, 1.3]), y, z + random.uniform(-1, 1))
    for z in range(-45, 46, 15):  # réverbères et bornes au bord du quai
        bord = bord_du_quai(z)
        lots.poser('reverbere', reverbere, bord + 2.0, terrain.SOL_MIN, z)
        obstacles.append({'nom': f'reverbere-{z}', 'cercle': {'x': bord + 2.0, 'z': z, 'r': 0.2},
                          'min': [bord + 1.8, 0, z - 0.2], 'max': [bord + 2.2, 4.3, z + 0.2]})
        for dz in (-5, 5):
            lots.poser('borne', borne, bord + 1.0, terrain.SOL_MIN, z + dz)
    for z, a in ((-50, 0.3), (48, -0.4), (20, 1.4)):
        bord = bord_du_quai(z)
        lots.poser('charrette', charrette, bord + 22, max(altitude(bord + 22, z), terrain.SOL_MIN), z, a)
    with open(os.path.join(DOSSIER_JEU, 'outils', 'ign', 'marche.json'), 'w') as f:
        json.dump(obstacles, f)
    return n


# ---------- construction et export ----------

def construire(detail):
    """Construit la scène (détaillée ou allégée) et exporte un .glb par quartier ; renvoie { quartier : octets }."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    random.seed(GRAINE)
    lots = Lots()
    relief(lots, detail)
    quais(lots)
    mers(lots)
    batiments = [b for b in D['batiments'] if len(b['emprise']) >= 3]
    centres, tuiles = palette_toits([b['toit'] for b in batiments if b['toit']], PALETTE_TOITS)
    stats = {'pentes': 0, 'plats': 0}
    for b in batiments:
        if not b.get('monument'):  # dessiné par le script de son monument
            batiment(lots, b, centres, tuiles, stats, detail)
    barques, voiliers = bateaux(lots, detail)
    etals = marche(lots) if detail else 0
    matieres = {'couleurs': matiere_couleurs('couleurs'), 'eau': materiau_eau()}
    if detail:
        matieres['paves'] = matiere_couleurs('paves', texture('paves', 128, dessin_paves))
        matieres['etages'] = matiere_couleurs('etages', texture('etage', 128, dessin_etage))
        matieres['rdc'] = matiere_couleurs('rdc', texture('rdc', 128, dessin_rdc))
    nb_monuments = monuments(lots, matieres, detail)
    lots.creer(matieres)
    print(f"{'détaillé' if detail else 'allégé'} : {stats['pentes']} toits en pente, {stats['plats']} toits plats, "
          f"{barques} barques, {voiliers} voiliers, {etals} étals, {nb_monuments} monuments, {len(lots.lots)} lots, {len(lots.poses)} instances")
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
