"""
Robe d'époque des habitantes et des passantes (#728), appelée par humains.py quand un personnage a un réglage `robe`.

Le corps et le corsage restent ceux de MakeHuman ; ce module ajoute les pièces, une matière chacune (le jeu montre et teint
celles de l'apparence, src/logique/voyage.js) : `jupe` à fronces jusqu'aux chevilles, `chemisette` (col montant), `tablier`,
`chale`, `foulard` (fichu noué sous le menton), `bonnet` (coiffe de toile) et `chapeau`. `chignon` se montre avec le chapeau.

La jupe a ses os : OS_JUPE panneaux autour de la taille, chacun en deux segments (`jupe_haut_<i>`, `jupe_bas_<i>`), l'articulation
au genou. Pour chaque image de `marche` et de `course`, chaque panneau s'écarte juste assez pour passer devant les jambes :
l'ourlet s'ouvre et retombe à chaque pas, sans qu'une jambe le traverse (`controler()` le mesure et arrête la fabrication sinon).
Les doigts, toujours immobiles sur ces personnages, rendent leurs os : le squelette en a moins que celui des hommes.
Une pose de plus, `assis`, pour les voyageuses (src/scene/figurants.js) : la jupe se plie avec les cuisses.
"""
import math

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

import costumes1880 as costumes
import humains
import mocap

OS_JUPE = 8
TOUR = 48  # segments du tour de la jupe
DOIGTS = ('index', 'middle', 'ring', 'pinky', 'thumb')
JEU = 0.035  # m entre une jambe et l'étoffe


class Coupe:
    """Forme de la jupe au repos : `point(a, u, plus)`, a = angle autour de la taille (0 : devant), u = 0 (taille) à 1 (ourlet)."""

    def __init__(self, tenue, h, bas, r):
        self.haut, self.ourlet, self.genou = bas + 0.622 * h, bas + r.get('ourlet', 0.045) * h, bas + 0.29 * h
        taille = [v.co for o in tenue for v in o.data.vertices if abs(v.co.z - self.haut) < 0.015 and abs(v.co.x) < 0.2]
        self.x = max(abs(v.x) for v in taille) + 0.006
        avant, arriere = min(v.y for v in taille), max(v.y for v in taille)
        self.cy, self.y = (avant + arriere) / 2, (arriere - avant) / 2 + 0.006
        self.evase, self.tournure = r.get('evase', 0.17), r.get('tournure', 0.05)
        self.uh, self.ug = 0.05, (self.haut - self.genou) / (self.haut - self.ourlet)

    def point(self, a, u, plus=0.0, plis=True):
        evase = self.evase * max(0, u) ** 0.75
        pli = 0.011 * min(1, u * 4) * math.sin(TOUR / 4 * a) if plis else 0
        tournure = self.tournure * max(0.0, -math.cos(a)) ** 2 * math.sin(math.pi / 2 * min(1, u / 0.25))
        return Vector(((self.x + evase + pli + plus) * math.sin(a), self.cy - (self.y + 0.9 * evase + pli + tournure + plus) * math.cos(a),
                       self.haut * (1 - u) + self.ourlet * u))

    @staticmethod
    def angle(i):
        return 2 * math.pi * i / OS_JUPE

    def rayon(self, i, z):
        """Écart (m) du panneau `i` à l'axe, au repos, à la hauteur z."""
        u = min(1, max(0, (self.haut - z) / (self.haut - self.ourlet)))
        return (self.point(self.angle(i), u, plis=False) - Vector((0, self.cy, z))).dot(self.dehors(i))

    @classmethod
    def dehors(cls, i):
        return Vector((math.sin(cls.angle(i)), -math.cos(cls.angle(i)), 0))


# --- Squelette --------------------------------------------------------------------------------------------------------

def preparer_os(armature, objets, coupe):
    """Ôte les os des doigts (poids rendus à la main) et ajoute ceux de la jupe."""
    doigts = [b.name for b in armature.data.bones if b.name.split('_')[0] in DOIGTS]
    for o in objets:
        for nom in doigts:
            g = o.vertex_groups.get(nom)
            if not g:
                continue
            main = o.vertex_groups.get('hand_' + nom[-1]) or o.vertex_groups.new(name='hand_' + nom[-1])
            for v in o.data.vertices:
                poids = next((x.weight for x in v.groups if x.group == g.index), 0)
                if poids:
                    main.add([v.index], poids, 'ADD')
            o.vertex_groups.remove(g)
    bpy.ops.object.select_all(action='DESELECT')
    bpy.context.view_layer.objects.active = armature
    bpy.ops.object.mode_set(mode='EDIT')
    os_ = armature.data.edit_bones
    for nom in doigts:
        os_.remove(os_[nom])
    for i in range(OS_JUPE):
        a = coupe.angle(i)
        haut, genou, ourlet = (coupe.point(a, u, plis=False) for u in (coupe.uh, coupe.ug, 1))
        for nom, tete, bout, parent in ((f'jupe_haut_{i}', haut, genou, 'pelvis'), (f'jupe_bas_{i}', genou, ourlet, f'jupe_haut_{i}')):
            b = os_.new(nom)
            b.head, b.tail, b.parent = tete, bout, os_[parent]
    bpy.ops.object.mode_set(mode='OBJECT')


def attacher(nom, bm, armature, coupe, mat, corsage):
    """Étoffe de la jupe ou du tablier : poids répartis entre deux panneaux voisins, et entre leurs deux segments ; la taille
    suit le `corsage` (poids de son sommet le plus proche)."""
    donnees = bpy.data.meshes.new(nom)
    angle, haut = bm.verts.layers.float.get('angle'), bm.verts.layers.float.get('haut')
    places = [(v[angle], v[haut]) for v in bm.verts]
    bm.to_mesh(donnees)
    bm.free()
    o = bpy.data.objects.new(nom, donnees)
    bpy.context.scene.collection.objects.link(o)
    groupes = {}
    proches = KDTree(len(corsage.data.vertices))
    for v in corsage.data.vertices:
        proches.insert(v.co, v.index)
    proches.balance()
    noms = [g.name for g in corsage.vertex_groups]
    for v, (a, u) in enumerate(places):
        i = (a % (2 * math.pi)) / (2 * math.pi) * OS_JUPE
        k = i - int(i)
        bas = min(1, max(0, 0.5 + (u - coupe.ug) / 0.24))
        tient = min(1, u / 0.14)
        for x in corsage.data.vertices[proches.find(donnees.vertices[v].co)[1]].groups if tient < 1 else ():
            groupes.setdefault(noms[x.group], {}).setdefault(v, 0)
            groupes[noms[x.group]][v] += x.weight * (1 - tient)
        for j, part in ((int(i) % OS_JUPE, 1 - k), ((int(i) + 1) % OS_JUPE, k)):
            for g, poids in ((f'jupe_haut_{j}', part * (1 - bas) * tient), (f'jupe_bas_{j}', part * bas * tient)):
                if poids > 1e-4:
                    groupes.setdefault(g, {}).setdefault(v, 0)
                    groupes[g][v] += poids
    for g, poids in groupes.items():
        groupe = o.vertex_groups.new(name=g)
        for v, p in poids.items():
            groupe.add([v], p, 'REPLACE')
    o.parent = armature
    o.modifiers.new('squelette', 'ARMATURE').object = armature
    for p in donnees.polygons:
        p.use_smooth = True
    donnees.materials.append(mat)
    return o


def etoffe(coupe, angles, hauteurs, plus, ferme):
    """Grille de la jupe entre les `angles` et les `hauteurs` (0 à 1), écartée de `plus` m."""
    bm = bmesh.new()
    angle, haut = bm.verts.layers.float.new('angle'), bm.verts.layers.float.new('haut')
    grille = []
    for u in hauteurs:
        rang = []
        for a in angles:
            v = bm.verts.new(coupe.point(a, u, plus))
            v[angle], v[haut] = a, max(0, u)
            rang.append(v)
        grille.append(rang)
    n = len(angles)
    for a, b in zip(grille, grille[1:]):
        for i in range(n if ferme else n - 1):
            j = (i + 1) % n
            bm.faces.new((a[i], b[i], b[j], a[j]))
    return bm


# --- Pièces -----------------------------------------------------------------------------------------------------------

def garder(o, voulu):
    """Ne garde de l'objet que les faces dont `voulu(centre)` est vrai."""
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if not voulu(f.calc_center_median())], context='FACES')
    bm.to_mesh(o.data)
    bm.free()


def trancher(o, plans, voulu, zone=lambda c: True):
    """Comme `garder`, après une coupe nette le long des `plans` (point, normale) des faces dont `zone(centre)` est vrai."""
    bm = bmesh.new()
    bm.from_mesh(o.data)
    for point, normale in plans:
        faces = [f for f in bm.faces if zone(f.calc_center_median())]
        bmesh.ops.bisect_plane(bm, geom=[*{v for f in faces for v in f.verts}, *{e for f in faces for e in f.edges}, *faces],
                               dist=1e-5, plane_co=point, plane_no=normale)
    bm.to_mesh(o.data)
    bm.free()
    garder(o, voulu)


def plus_grand_morceau(o):
    """Ne garde que le plus grand morceau d'un seul tenant (une découpe laisse parfois des miettes sur la manche)."""
    bm = bmesh.new()
    bm.from_mesh(o.data)
    vus, morceaux = set(), []
    for depart in bm.faces:
        if depart in vus:
            continue
        vus.add(depart)
        pile, morceau = [depart], []
        while pile:
            f = pile.pop()
            morceau.append(f)
            for voisine in {g for e in f.edges for g in e.link_faces} - vus:
                vus.add(voisine)
                pile.append(voisine)
        morceaux.append(morceau)
    garde = max(morceaux, key=len)
    bmesh.ops.delete(bm, geom=[f for m in morceaux if m is not garde for f in m], context='FACES')
    bm.to_mesh(o.data)
    bm.free()


def degager(o, dessous, ecart):
    """Repousse les sommets de `o` au-dessus des objets `dessous` (cheveux, corsage) : rien ne perce."""
    sommets, faces = [], []
    for d in dessous:
        n = len(sommets)
        sommets += [v.co.copy() for v in d.data.vertices]
        faces += [[n + i for i in p.vertices] for p in d.data.polygons]
    arbre = BVHTree.FromPolygons(sommets, faces)
    o.data.update()
    for v in o.data.vertices:
        n = v.normal.copy()
        touche = arbre.ray_cast(v.co + n * 0.12, -n, 0.14)[3]
        if touche is not None and touche < 0.12 + ecart:
            v.co += n * (0.12 - touche + ecart)


def chignon(cheveux, corps, armature, zy, couleur):
    """La queue de cheval de MakeHuman coupée derrière la tête ; un chignon bas la remplace, montré avec le chapeau seulement (fichu et coiffe le cachent)."""
    arriere = max(v.co.y for v in corps.data.vertices if v.co.z > zy)
    fin = arriere + 0.011
    trancher(cheveux, [(Vector((0, fin, 0)), Vector((0, 1, 0))), (Vector((0, 0, zy - 0.07)), Vector((0, 0, 1)))],
             lambda c: c.y < fin and c.z > zy - 0.07)
    centre = Vector((0, arriere + 0.006, zy - 0.02))
    anneaux = [[centre + Vector((0.043 * math.sin(t) * math.cos(a), -0.03 * math.cos(t), 0.04 * math.sin(t) * math.sin(a)))
                for a in (2 * math.pi * i / 10 for i in range(10))] for t in (math.pi * (0.03 + 0.94 * k / 6) for k in range(7))]
    costumes.rigide('chignon', costumes.nappe(anneaux), 'head', armature, humains.matiere('chignon', couleur, rugosite=0.55), angle=1.5)


def coiffes(corps, cheveux, armature, zy, couleurs):
    """Fichu noué sous le menton, coiffe de toile et chapeau : une seule à la fois, choisie par l'apparence."""
    crane = [v.co for v in corps.data.vertices if v.co.z > zy + 0.03]
    avant, arriere, sommet = min(v.y for v in crane), max(v.y for v in crane), max(v.z for v in crane)
    # Le plan du visage : du haut du front à l'arrière de la mâchoire
    front, machoire = Vector((0, avant + 0.022, zy + 0.062)), Vector((0, avant + 0.085, zy - 0.09))
    pente = front - machoire
    dehors = Vector((0, -pente.z, pente.y)).normalized()
    nuque = zy - 0.1

    def tete(nom, bas, ecart, recul=0.0):
        point = front + Vector((0, recul, 0))
        o = costumes.tailler(corps, {'peau'}, [(point, dehors), (Vector((0, 0, bas)), Vector((0, 0, 1)))],
                             lambda c, n: (c - point).dot(dehors) < 0 and c.z > bas and abs(c.x) < 0.13, 0.012, nom,
                             humains.matiere(nom, couleurs[nom], rugosite=0.9))
        degager(o, [cheveux], ecart)
        return o
    fichu = tete('foulard', nuque, 0.006)
    tete('bonnet', zy - 0.06, 0.009, recul=0.012)
    # Pans du fichu : deux bandes de la mâchoire au nœud, sous le menton
    menton = min((v.co for v in corps.data.vertices if abs(v.co.x) < 0.012 and zy - 0.14 < v.co.z < zy - 0.08), key=lambda v: v.y)
    noeud = Vector((0, menton.y + 0.02, menton.z - 0.028))
    bm = bmesh.new()
    for s in (-1, 1):
        cote = max((v.co for v in fichu.data.vertices if abs(v.co.z - (zy - 0.07)) < 0.03), key=lambda v: s * v.x - v.y)
        a = [cote + Vector((s * 0.004, 0, 0.03)), cote + Vector((s * 0.004, 0.02, -0.025))]
        b = [cote.lerp(noeud, 0.55) + Vector((s * 0.012, -0.004, d)) for d in (0.012, -0.022)]
        c = [noeud + Vector((0, -0.006, d)) for d in (0.012, -0.012)]
        d = [noeud + Vector((s * 0.035, -0.02, -0.03)), noeud + Vector((s * 0.012, -0.018, -0.05))]
        rangs = [[bm.verts.new(p) for p in r] for r in (a, b, c, d)]
        for p, q in zip(rangs, rangs[1:]):
            bm.faces.new((p[0], q[0], q[1], p[1]))
    costumes.rigide('foulard-noeud', bm, 'head', armature, bpy.data.materials['foulard'], angle=1.5)
    # Ruche de la coiffe, autour du visage
    toile = bmesh.new()
    toile.from_mesh(bpy.data.objects['bonnet'].data)
    bmesh.ops.remove_doubles(toile, verts=toile.verts, dist=1e-5)
    visage = front + Vector((0, 0.012, 0))
    bord = [[v.co.copy() for v in e.verts] for e in toile.edges
            if e.is_boundary and all(abs((v.co - visage).dot(dehors)) < 0.02 for v in e.verts) and max(v.co.z for v in e.verts) > zy - 0.055]
    toile.free()
    centre = Vector((0, visage.y + 0.04, zy))
    ecarte = lambda p, e, d: p + (p - centre).normalized() * e + dehors * d  # noqa: E731
    bm = bmesh.new()
    for a, b in bord:
        rangs = [[bm.verts.new(ecarte(p, e, d)) for p in (a, b)] for e, d in ((-0.002, -0.006), (0.012, 0.012), (0.0, 0.016))]
        for p, q in zip(rangs, rangs[1:]):
            bm.faces.new((p[0], p[1], q[1], q[0]))
    costumes.rigide('bonnet-ruche', bm, 'head', armature, bpy.data.materials['bonnet'], angle=1.5)
    # Petit chapeau de feutre, posé en avant et un peu penché
    rx, ry = max(abs(v.x) for v in crane) + 0.016, (arriere - avant) / 2 + 0.016
    place = Vector((0, (avant + arriere) / 2 + 0.004, zy + 0.068))
    tourne = Matrix.Rotation(-0.1, 3, 'X')
    haut = sommet - place.z + 0.028
    profil = [(0.99, 0.02), (1.3, -0.04), (1.36, 0.06), (1.32, 0.1), (1.0, 0.12), (0.96, 0.75), (0.86, 1.0), (0.001, 1.04)]
    tours = [[place + tourne @ Vector((rx * q * math.sin(a), -ry * q * math.cos(a), z * haut)) for a in (2 * math.pi * i / 20 for i in range(20))]
             for q, z in profil]
    costumes.rigide('chapeau', costumes.nappe(tours), 'head', armature, humains.matiere('chapeau', couleurs['chapeau'], rugosite=0.9), angle=0.8)


def chale(vetement, armature, h, bas, couleur):
    """Châle plié en triangle : sur les épaules, croisé sur la poitrine, la pointe au creux du dos."""
    cou = armature.data.bones['neck_01'].head_local
    pointe_dos, pointe_devant, epaule = bas + 0.63 * h, bas + 0.7 * h, 0.12 * h
    pente = (cou.z - 0.03 - pointe_dos) / (epaule + 0.05)
    milieu = armature.data.bones['upperarm_l'].head_local.y
    v = lambda z: Vector((0, 0, z))  # noqa: E731
    plans = [(v(pointe_dos), Vector((s * -pente, 0, 1))) for s in (-1, 1)] + [(Vector((s * epaule, 0, 0)), Vector((1, 0, 0))) for s in (-1, 1)] \
        + [(v(pointe_devant), Vector((s * -0.35, 0, 1))) for s in (-1, 1)] + [(Vector((0, milieu, 0)), Vector((0, 1, 0)))]

    aisselle = armature.data.bones['upperarm_l'].head_local.z - 0.045

    def dedans(c, n):
        if abs(c.x) > epaule or (c.z < aisselle and abs(c.x) > 0.085 * h):  # plus bas et sur le côté : la manche
            return False
        if c.y > milieu:
            return c.z > pointe_dos + pente * abs(c.x)
        return c.z > pointe_devant + 0.35 * abs(c.x)
    o = costumes.tailler(vetement, {'vetement'}, plans, dedans, 0.014, 'chale', humains.matiere('chale', couleur, rugosite=0.95))
    plus_grand_morceau(o)
    degager(o, [vetement], 0.012)
    return o


def habiller(pieces, armature, r):
    """Complète `pieces` (peau, cheveux, vetement, pantalon, chaussures…) : os et étoffes de la robe. Rend la coupe de la jupe."""
    corps, vetement = pieces['peau'], pieces['vetement']
    bas = min(v.co.z for v in pieces['chaussures'].data.vertices)  # la peau, elle, s'arrête dans la chaussure
    h = max(v.co.z for v in corps.data.vertices) - bas
    coupe = Coupe([vetement, pieces['pantalon']], h, bas, r)
    zy = sum(v.co.z for v in pieces['yeux'].data.vertices) / len(pieces['yeux'].data.vertices)
    preparer_os(armature, list(pieces.values()), coupe)
    bpy.data.objects.remove(pieces.pop('pantalon'))
    # Sous la robe : ni jambes au-dessus de la cheville, ni bas du corsage
    buste = lambda c: abs(c.x) < 0.2  # noqa: E731 (le reste : les manches)
    fin = coupe.haut - 0.02
    trancher(vetement, [(Vector((0, 0, fin)), Vector((0, 0, 1)))], lambda c: c.z > fin or not buste(c), buste)
    for v in vetement.data.vertices:  # le bas du corsage rentre dans la jupe
        if v.co.z < coupe.haut + 0.03 and buste(v.co):
            tour = math.hypot(v.co.x / (coupe.x - 0.012), (v.co.y - coupe.cy) / (coupe.y - 0.012))
            if tour > 1:
                v.co.x, v.co.y = v.co.x / tour, coupe.cy + (v.co.y - coupe.cy) / tour
    garder(corps, lambda c: c.z > bas + 0.6 * h or abs(c.x) > 0.24 or c.z < bas + 0.13 * h)

    tour = [2 * math.pi * i / TOUR for i in range(TOUR)]
    attacher('jupe', etoffe(coupe, tour, [-0.03, 0, 0.05, 0.14, 0.28, 0.42, 0.54, 0.66, 0.8, 0.92, 1], 0, True), armature, coupe,
             humains.matiere('jupe', r['jupe'], rugosite=0.92), vetement)
    devant = [2 * math.pi * i / TOUR for i in range(-9, 10)]
    tablier = etoffe(coupe, devant, [0.0, 0.05, 0.14, 0.28, 0.42, 0.54, 0.66, 0.78], 0.012, False)
    mat = humains.matiere('tablier', r['tablier'], rugosite=0.9)
    attacher('tablier', tablier, armature, coupe, mat, vetement)
    attacher('tablier-ceinture', etoffe(coupe, tour[::2], [-0.035, 0.012], 0.014, True), armature, coupe, mat, vetement)

    # Col montant
    os_ = armature.data.bones
    haut = os_['neck_01'].head_local.lerp(os_['head'].head_local, 0.45).z
    cou = os_['neck_01'].head_local
    costumes.tailler(corps, {'peau'}, [(Vector((0, 0, haut)), Vector((0, -0.25, 1))), (cou, Vector((0, 0.9, 1)))],
                     lambda c, n: cou.z - 0.2 < c.z and (c.z - haut) - 0.25 * c.y < 0 and abs(c.x) < 0.1 and (c.y < cou.y - 0.02 or c.z > cou.z + 0.005),
                     0.004, 'chemisette', humains.matiere('chemisette', r['chemisette'], rugosite=0.85))
    chale(vetement, armature, h, bas, r['chale'])
    chignon(pieces['cheveux'], corps, armature, zy, r['cheveux'])
    coiffes(corps, pieces['cheveux'], armature, zy, r)
    return coupe


# --- Mouvement de la jupe ---------------------------------------------------------------------------------------------

def raccourcir(armature, n, pas):
    """
    Pas plus courts sous une jupe longue : chaque os des jambes garde la part `pas` de son écart à sa position moyenne, et le
    bassin redescend ce qu'il faut pour que les pieds touchent le sol. Rend la part de la foulée gardée (les pieds ne glissent pas).
    """
    scene, pb = bpy.context.scene, armature.pose.bones
    jambes = [f'{os_}_{c}' for os_ in ('thigh', 'calf', 'foot', 'ball') for c in 'lr']

    def releve():
        """Course d'avant en arrière et hauteur la plus basse des chevilles, locales des os, bassin."""
        y, z, locales, bassin = [], [], [], []
        for image in range(n + 1):
            scene.frame_set(image)
            bpy.context.view_layer.update()
            y.append(pb['foot_l'].head.y - pb['pelvis'].head.y)
            z.append(humains.pieds(armature))
            locales.append({j: pb[j].rotation_quaternion.copy() for j in jambes})
            bassin.append(pb['pelvis'].location.copy())
        return max(y) - min(y), min(z), locales, bassin
    course, bas, locales, bassin = releve()
    for j in jambes:
        somme = sum((np.array(q[j]) * (1 if q[j].dot(locales[0][j]) > 0 else -1) for q in locales[:n]), np.zeros(4))
        moyenne = Quaternion(somme / np.linalg.norm(somme))
        for image, q in enumerate(locales):
            pb[j].rotation_quaternion = moyenne.slerp(q[j], pas)
            pb[j].keyframe_insert('rotation_quaternion', frame=image)
    courte, plus_bas, *_ = releve()
    baisse = armature.data.bones['pelvis'].matrix_local.to_3x3().inverted() @ Vector((0, 0, bas - plus_bas))
    for image, p in enumerate(bassin):
        pb['pelvis'].location = p + baisse
        pb['pelvis'].keyframe_insert('location', frame=image)
    return courte / course


def points_jambes(armature):
    """Points des jambes de la pose en cours, dans le repère du bassin au repos : [(point, rayon)]."""
    pb, os_ = armature.pose.bones, armature.data.bones
    vers = os_['pelvis'].matrix_local @ pb['pelvis'].matrix.inverted()
    points = []
    for c in 'lr':
        chaine = [pb[f'thigh_{c}'].head, pb[f'calf_{c}'].head, pb[f'foot_{c}'].head, pb[f'ball_{c}'].head]
        bout = pb[f'ball_{c}'].tail
        sens = (chaine[3] - chaine[2]).normalized()
        semelle = [(chaine[2] - sens * 0.05 + Vector((0, 0, -0.02)), 0.04), (bout + sens * 0.02, 0.04), (chaine[3], 0.045)]
        for a, b, ra, rb in ((chaine[0], chaine[1], 0.085, 0.062), (chaine[1], chaine[2], 0.062, 0.045), (chaine[2], chaine[3], 0.045, 0.045)):
            points += [(a.lerp(b, k / 6), ra + (rb - ra) * k / 6) for k in range(1, 7)]
        points += semelle
    return [(vers @ p, r) for p, r in points]


def ouvertures(armature, coupe):
    """Angles (haut, bas) d'ouverture de chaque panneau pour la pose en cours."""
    points = points_jambes(armature)
    resultat = []
    for i in range(OS_JUPE):
        e = coupe.dehors(i)
        ecarts = [((p - Vector((0, coupe.cy, 0))).dot(e) + r + JEU, p.z) for p, r in points]
        tete, genou = (coupe.point(coupe.angle(i), u, plis=False) for u in (coupe.uh, coupe.ug))
        rt, rg = coupe.rayon(i, tete.z), coupe.rayon(i, genou.z)

        def ouvrir(pivot_r, pivot_z, dr, dz, passe):
            """Angle dont tourner le segment (dr, dz) autour du pivot pour laisser `passe` [(écart, hauteur)] dessous."""
            repos = math.atan2(dr, dz)
            return max([0.0, *(math.atan2(x - pivot_r, pivot_z - z) - repos for x, z in passe if pivot_z - z > 0.12)])
        haut = ouvrir(rt, tete.z, rg - rt, tete.z - genou.z, [q for q in ecarts if q[1] > genou.z - 0.05])
        # Position du genou du panneau une fois ouvert, puis le bas : il pend, sauf si une jambe le pousse
        l, a = math.hypot(rg - rt, tete.z - genou.z), math.atan2(rg - rt, tete.z - genou.z) + haut
        pr, pz = rt + l * math.sin(a), tete.z - l * math.cos(a)
        dr, dz = coupe.rayon(i, coupe.ourlet) - rg, genou.z - coupe.ourlet
        bas = ouvrir(pr, pz, dr, dz, [q for q in ecarts if q[1] <= genou.z + 0.02])
        resultat.append((min(haut, 1.2), min(bas, 1.3)))
    return resultat


def tourner_panneau(armature, i, haut, bas, image):
    axe = Coupe.dehors(i).cross(Vector((0, 0, 1)))
    for nom, angle in ((f'jupe_haut_{i}', haut), (f'jupe_bas_{i}', bas - haut)):
        B = armature.data.bones[nom].matrix_local.to_3x3()
        pb = armature.pose.bones[nom]
        pb.rotation_quaternion = (B.inverted() @ Matrix.Rotation(angle, 3, axe) @ B).to_quaternion()
        pb.keyframe_insert('rotation_quaternion', frame=image)


def ecarter_bras(armature, animations, angle=0.09):
    """Bras un peu écartés dans toutes les animations : les mains passent à côté de la jupe, pas dedans."""
    for nom, a in animations.items():
        armature.animation_data.action = bpy.data.actions[nom]
        for cote, sens in (('l', -1), ('r', 1)):
            B = armature.data.bones[f'upperarm_{cote}'].matrix_local.to_3x3()
            tourne = (B.inverted() @ Matrix.Rotation(sens * angle, 3, 'Y') @ B).to_quaternion()
            pb = armature.pose.bones[f'upperarm_{cote}']
            poses = []
            for image in range(round(a['duree'] * humains.IPS) + 1):
                bpy.context.scene.frame_set(image)
                poses.append(tourne @ pb.rotation_quaternion)
            for image, q in enumerate(poses):
                pb.rotation_quaternion = q
                pb.keyframe_insert('rotation_quaternion', frame=image)


def animer(armature, coupe, animations, pas=1.0):
    """Ouvre la jupe devant les jambes à chaque image des allures qui avancent, puis ajoute la pose `assis`."""
    scene = bpy.context.scene
    ecarter_bras(armature, animations)
    for nom in ('marche', 'course'):
        action = bpy.data.actions[nom]
        armature.animation_data.action = action
        n = round(animations[nom]['duree'] * humains.IPS)
        animations[nom]['foulee'] = round(animations[nom]['foulee'] * raccourcir(armature, n, pas), 4)
        mesures = []
        for image in range(n):
            scene.frame_set(image)
            bpy.context.view_layer.update()
            mesures.append(ouvertures(armature, coupe))
        m = np.array(mesures)  # image × panneau × segment
        large = np.maximum.reduce([np.roll(m, d, axis=0) for d in (-1, 0, 1)])  # l'étoffe part un peu avant, retombe un peu après
        doux = (np.roll(large, 1, axis=0) + large + np.roll(large, -1, axis=0)) / 3
        for image in range(n + 1):
            for i in range(OS_JUPE):
                tourner_panneau(armature, i, *map(float, doux[image % n][i]), image)
    asseoir(armature, coupe)
    animations['assis'] = {'duree': round(1 / humains.IPS, 4)}


def asseoir(armature, coupe):
    """Pose `assis` : cuisses à plat, mollets pendants, mains sur les genoux ; les panneaux de la jupe suivent."""
    os_ = armature.data.bones
    humains.nouvelle_action(armature, 'assis')
    pli = 1.48
    directions = {
        'upperarm_l': Vector((0.2, -0.42, -1)), 'lowerarm_l': Vector((-0.16, -1, -0.32)),
        'upperarm_r': Vector((-0.2, -0.42, -1)), 'lowerarm_r': Vector((0.16, -1, -0.32)),
        'thigh_l': Vector((0.04, -1, -0.09)), 'calf_l': Vector((0, 0.02, -1)), 'foot_l': os_['foot_l'].tail_local - os_['foot_l'].head_local,
        'thigh_r': Vector((-0.04, -1, -0.09)), 'calf_r': Vector((0, 0.02, -1)), 'foot_r': os_['foot_r'].tail_local - os_['foot_r'].head_local,
    }
    locales = mocap.poser(armature, directions)
    for image in (0, 1):
        humains.cles(armature, image, locales)
    bpy.context.scene.frame_set(0)
    bpy.context.view_layer.update()
    hanche = (os_['thigh_l'].head_local + os_['thigh_r'].head_local) / 2
    genou = (os_['calf_l'].head_local + os_['calf_r'].head_local) / 2
    autour = lambda p, angle: Matrix.Translation(p) @ Matrix.Rotation(angle, 4, 'X') @ Matrix.Translation(-p)  # noqa: E731
    cuisse = autour(hanche, -pli)
    mollet = cuisse @ autour(genou, pli)
    for i in range(OS_JUPE):
        e = coupe.dehors(i)
        for nom, suit in ((f'jupe_haut_{i}', cuisse), (f'jupe_bas_{i}', mollet)):
            B = os_[nom].matrix_local
            tete = os_[nom].head_local
            # Étoffe tombée sur les cuisses : le tour s'aplatit d'avant en arrière, le panneau devient droit
            r = tete.y - genou.y
            serre = Vector((0, -math.copysign(max(0, abs(r) - 0.095), r), 0))
            droit = Matrix.Translation(tete) @ Matrix.Rotation(-0.16, 4, e.cross(Vector((0, 0, 1)))) @ Matrix.Translation(-tete)
            pb = armature.pose.bones[nom]
            pb.matrix = suit @ Matrix.Translation(serre) @ droit @ B
            bpy.context.view_layer.update()
            for image in (0, 1):
                pb.keyframe_insert('rotation_quaternion', frame=image)
                pb.keyframe_insert('location', frame=image)
    armature.animation_data.action = None
    for pb in armature.pose.bones:  # les autres animations ne fixent pas la place de ces os
        pb.rotation_quaternion, pb.location = (1, 0, 0, 0), (0, 0, 0)


def controler(armature, corps, animations):
    """Part des sommets des chaussures et des chevilles qui traversent la jupe, par allure."""
    noms = [m.name for m in corps.data.materials]
    jupe = [tuple(p.vertices) for p in corps.data.polygons if noms[p.material_index] == 'jupe']
    jambes = sorted({v for p in corps.data.polygons if noms[p.material_index] in ('chaussures', 'peau') for v in p.vertices
                     if corps.data.vertices[v].co.z < 0.4 and abs(corps.data.vertices[v].co.x) < 0.24})
    bilan = {}
    for nom in ('marche', 'course'):
        armature.animation_data.action = bpy.data.actions[nom]
        dehors = total = 0
        for image in range(round(animations[nom]['duree'] * humains.IPS)):
            bpy.context.scene.frame_set(image)
            dg = bpy.context.evaluated_depsgraph_get()
            maillage = corps.evaluated_get(dg).to_mesh()
            co = [v.co.copy() for v in maillage.vertices]
            arbre = BVHTree.FromPolygons(co, jupe)
            milieu = sum((co[v] for p in jupe[::7] for v in p), Vector()) / sum(len(p) for p in jupe[::7])
            for v in jambes:
                # Du milieu de la jupe, à la même hauteur, vers la jambe : l'étoffe rencontrée avant elle est traversée. Sous
                # l'ourlet, rien à rencontrer : un pied qui dépasse dessous est normal.
                centre = Vector((milieu.x, milieu.y, co[v].z))
                vers = co[v] - centre
                total += 1
                dehors += arbre.ray_cast(centre, vers.normalized(), vers.length)[0] is not None
            corps.evaluated_get(dg).to_mesh_clear()
        bilan[nom] = round(dehors / max(1, total), 4)
    armature.animation_data.action = None
    return bilan
