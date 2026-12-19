"""
Captures de mouvement libres (base CMU, http://mocap.cs.cmu.edu : « may be copied, modified, or redistributed without
permission ») appliquées au squelette des humains MPFB (#519).

- `lire_asf()` / `lire_amc()` : format d'origine de la base CMU (ASF : squelette au repos, AMC : une pose par image,
  120 images par seconde), sans greffon Blender.
- `orientations()` : rotation de chaque os dans le monde, image par image (repère de la capture, y en haut).
- `cycle()` : un cycle de marche ou de course (deux appuis du pied gauche), sa durée et sa foulée.
- `recibler()` : clés de rotation sur un squelette Blender (correspondance des noms d'os), en boucle propre, sans
  avancer (le jeu déplace le personnage) ; le bassin garde son rebond vertical.
Le reciblage aligne chaque os du squelette cible sur la direction de l'os source au repos (pose en T de la CMU), puis
applique la rotation de l'os source image par image.
"""
import math

from mathutils import Euler, Matrix, Quaternion, Vector

POUCE = 0.0254
# Repère de la capture (y en haut, sujet tourné vers +z) → Blender (z en haut, personnage tourné vers -y)
P = Matrix(((1, 0, 0), (0, 0, -1), (0, 1, 0)))


def _euler(degres):
    return Euler([math.radians(a) for a in degres], 'XYZ').to_matrix()


def lire_asf(chemin):
    """Squelette ASF : { 'unite': m par unité, 'os': { nom: { direction, longueur, C, dof } }, 'enfants': {} }."""
    os_, enfants, section, courant = {}, {}, None, None
    unite = 1.0
    with open(chemin, encoding='latin-1') as f:
        for ligne in f:
            mots = ligne.split()
            if not mots or mots[0].startswith('#'):
                continue
            if mots[0].startswith(':'):
                section = mots[0]
                continue
            if section == ':units' and mots[0] == 'length':
                unite = POUCE / float(mots[1])
            elif section == ':bonedata':
                if mots[0] == 'begin':
                    courant = {'dof': []}
                elif mots[0] == 'end':
                    os_[courant['nom']] = courant
                elif mots[0] == 'name':
                    courant['nom'] = mots[1]
                elif mots[0] == 'direction':
                    courant['direction'] = Vector([float(v) for v in mots[1:4]])
                elif mots[0] == 'length':
                    courant['longueur'] = float(mots[1])
                elif mots[0] == 'axis':
                    courant['C'] = _euler([float(v) for v in mots[1:4]])
                elif mots[0] == 'dof':
                    courant['dof'] = mots[1:]
            elif section == ':hierarchy' and mots[0] not in ('begin', 'end'):
                enfants[mots[0]] = mots[1:]
    return {'unite': unite, 'os': os_, 'enfants': enfants}


def lire_amc(chemin):
    """Poses AMC : liste d'images, chacune { os: [valeurs] }."""
    images, image = [], None
    with open(chemin, encoding='latin-1') as f:
        for ligne in f:
            mots = ligne.split()
            if not mots or mots[0].startswith((':', '#')):
                continue
            if len(mots) == 1 and mots[0].isdigit():
                image = {}
                images.append(image)
            elif image is not None:
                image[mots[0]] = [float(v) for v in mots[1:]]
    return images


def orientations(asf, image):
    """{ os: rotation 3×3 dans le monde (repère de la capture) } et position de la racine (m), pour une image."""
    racine = image['root']
    G = {'root': _euler(racine[3:6])}
    a_voir = ['root']
    while a_voir:
        parent = a_voir.pop()
        for nom in asf['enfants'].get(parent, []):
            os_ = asf['os'][nom]
            valeurs = dict(zip(os_['dof'], image.get(nom, [])))
            M = _euler([valeurs.get('rx', 0), valeurs.get('ry', 0), valeurs.get('rz', 0)])
            G[nom] = G[parent] @ os_['C'] @ M @ os_['C'].inverted()
            a_voir.append(nom)
    return G, Vector(racine[0:3]) * asf['unite']


def cycle(asf, images, os_pied='lfemur', zone=(0.25,)):
    """
    Un cycle complet (deux passages successifs de la cuisse gauche le plus en avant), commencé après la fraction
    `zone[0]` du clip (on évite le départ). Rend (début, fin, foulée en m, direction de la marche dans Blender).
    """
    n = len(images)
    poses = [orientations(asf, im) for im in images]
    depl = (P @ (poses[-1][1] - poses[0][1]))
    avant = Vector((depl.x, depl.y, 0)).normalized()
    direction = P @ asf['os'][os_pied]['direction']
    signal = [(P @ g[os_pied] @ P.transposed() @ direction).dot(avant) for g, _ in poses]
    sommets = [i for i in range(2, n - 2) if signal[i] == max(signal[i - 2:i + 3]) and signal[i] > 0.2]
    # Début : premier sommet après le départ du clip ; fin : le sommet suivant, après un passage de la cuisse en
    # arrière (un cycle complet, pas un petit rebond du signal sur le même appui)
    for a in (i for i in sommets if i >= n * zone[0]):
        for b in (i for i in sommets if i > a):
            if min(signal[a:b]) < 0:
                d = P @ (poses[b][1] - poses[a][1])
                return a, b, Vector((d.x, d.y, 0)).length, Vector((d.x, d.y, 0)).normalized()
    raise ValueError('pas de cycle trouvé')


def _rotation_vers_moins_y(avant):
    """Rotation autour de z qui tourne `avant` vers -y (le personnage regarde vers -y de Blender)."""
    angle = math.atan2(avant.x, -avant.y)
    return Matrix.Rotation(angle, 3, 'Z')


def recibler(armature, asf, images, correspondance, debut, fin, avant, *, images_cible, echelle, action, decalage=0.0):
    """
    Pose les clés de `action` (déjà affectée à `armature`) : `images_cible` + 1 images, de l'image 0, (la dernière = la première), les
    rotations des os de `correspondance` { os cible: os source }, et la hauteur du bassin (rebond, `echelle` : rapport
    des longueurs de jambes ; `decalage` : en m, ajouté à la hauteur du bassin pour poser les pieds au sol). Les autres os
    restent au repos par rapport à leur parent.
    """
    os_cible = armature.data.bones
    H = _rotation_vers_moins_y(avant)
    B = {b.name: b.matrix_local.to_3x3() for b in os_cible}
    alignes = {}
    for cible, source in correspondance.items():
        if source == 'root':
            alignes[cible] = B[cible]
            continue
        d_t = (B[cible] @ Vector((0, 1, 0))).normalized()
        u_s = (P @ asf['os'][source]['direction']).normalized()
        alignes[cible] = d_t.rotation_difference(u_s).to_matrix() @ B[cible]
    ordre = [b.name for b in os_cible]  # parents avant enfants (ordre des os de Blender)
    pose = armature.pose.bones
    hauteurs = [orientations(asf, images[i])[1] for i in range(debut, fin + 1)]
    hauteur_moyenne = sum((P @ h).z for h in hauteurs) / len(hauteurs)

    def pose_a(t):
        """Rotations locales (quaternions) et hauteur du bassin au temps t (images de la capture, fractionnaire)."""
        i = min(int(t), fin - 1)
        k = t - i
        G0, r0 = orientations(asf, images[i])
        G1, r1 = orientations(asf, images[i + 1])
        monde = {}
        for cible, source in correspondance.items():
            q = (P @ G0[source] @ P.transposed()).to_quaternion().slerp(
                (P @ G1[source] @ P.transposed()).to_quaternion(), k)
            monde[cible] = H @ q.to_matrix() @ alignes[cible]
        locales = {}
        M = {}
        for nom in ordre:
            b = os_cible[nom]
            if b.parent is None:
                M[nom] = B[nom]
                locales[nom] = Quaternion()
                continue
            p = b.parent.name
            if nom in monde:
                M[nom] = monde[nom]
            else:
                M[nom] = M[p] @ B[p].inverted() @ B[nom]
            locales[nom] = (B[nom].inverted() @ B[p] @ M[p].inverted() @ M[nom]).to_quaternion()
        z = ((P @ r0).z * (1 - k) + (P @ r1).z * k - hauteur_moyenne) * echelle + decalage
        return locales, z

    poses = [pose_a(debut + (fin - debut) * j / images_cible) for j in range(images_cible + 1)]
    # Boucle propre : l'écart entre la dernière pose et la première est réparti sur tout le cycle
    premiere, derniere = poses[0][0], poses[-1][0]
    for j, (locales, _) in enumerate(poses):
        f = j / images_cible
        for nom, q in locales.items():
            ecart = derniere[nom].rotation_difference(premiere[nom])
            locales[nom] = Quaternion().slerp(ecart, f) @ q
    racine_bassin = next(nom for nom, s in correspondance.items() if s == 'root')
    for nom in ordre:
        pose[nom].rotation_mode = 'QUATERNION'
    for j, (locales, z) in enumerate(poses):
        image = j
        for nom in ordre:
            if os_cible[nom].parent is None:
                continue
            q = locales[nom]
            if j and pose[nom].rotation_quaternion.dot(q) < 0:
                q = -q  # pas de demi-tour parasite entre deux clés
            pose[nom].rotation_quaternion = q
            pose[nom].keyframe_insert('rotation_quaternion', frame=image)
        b = os_cible[racine_bassin]
        hauteur = B[racine_bassin].inverted() @ Vector((0, 0, z if j < images_cible else poses[0][1]))
        pose[racine_bassin].location = hauteur
        pose[racine_bassin].keyframe_insert('location', frame=image)
    return action


def poser(armature, directions, tourner=None):
    """
    Rotations locales (quaternions, par os) qui font pointer les os de `directions` { os: Vector } dans la direction
    donnée (repère de l'armature) ; `tourner` { os: (axe, angle) } ajoute une rotation dans le monde après l'alignement
    (souffle, signe de tête). Les autres os suivent leur parent sans tourner.
    """
    os_cible = armature.data.bones
    B = {b.name: b.matrix_local.to_3x3() for b in os_cible}
    M, locales = {}, {}
    for b in os_cible:
        nom = b.name
        if b.parent is None:
            M[nom], locales[nom] = B[nom], Quaternion()
            continue
        p = b.parent.name
        M[nom] = M[p] @ B[p].inverted() @ B[nom]
        if nom in directions:
            d = (M[nom] @ Vector((0, 1, 0))).normalized()
            M[nom] = d.rotation_difference(directions[nom].normalized()).to_matrix() @ M[nom]
        if tourner and nom in tourner:
            axe, angle = tourner[nom]
            M[nom] = Matrix.Rotation(angle, 3, axe) @ M[nom]
        locales[nom] = (B[nom].inverted() @ B[p] @ M[p].inverted() @ M[nom]).to_quaternion()
    return locales
