"""
Essai de la cathédrale de Strasbourg vers 1880 (#883) : trois versions du même monument, écrites directement en glTF.

Repère local : `u` le long de la nef (0 : milieu du massif de façade, positif vers le chœur), `v` le long de la façade (positif vers le
sud), `y` la hauteur depuis le parvis. Mètres. Mesures : voir LISEZMOI.md.
    python3 cathedrale.py      (textures.py d'abord)
"""
import json
import math
import os
import struct

import numpy as np

from textures import CASES, T

ICI = os.path.dirname(os.path.abspath(__file__))
ANGLE = math.radians(28.95)  # de l'axe de la nef, vers le nord-est
MILIEU = -1.4  # axe de la nef, dans le repère `v`
CU, SU = math.cos(ANGLE), math.sin(ANGLE)
CUIVRE = (.17, .27, .23)
PIERRE = (.80, .70, .67)


def monde(u, y, v):
    return (u * CU + v * SU, y, -u * SU + v * CU)


class Modele:
    def __init__(self):
        self.lots = {'gres': [], 'dentelle': [], 'uni': []}  # (points, uv, teintes) par facette

    def face(self, pts, teinte=PIERRE, lot='gres', uv=None):
        """Facette convexe, sens direct vu de l'extérieur. Grès : texture posée en mètres, selon l'orientation."""
        p = np.array(pts, float)
        if uv is None:
            n = np.cross(p[1] - p[0], p[-1] - p[0])
            n = n / (np.linalg.norm(n) or 1)
            if abs(n[1]) > .8:
                uv = [(a[0] / 8, a[2] / 8) for a in p]
            else:
                t = np.array([n[2], 0, -n[0]]) / math.hypot(n[0], n[2])
                uv = [(float(a @ t) / 8, -a[1] / 8) for a in p]
        t = np.array(teinte, float)
        # Lumière cuite : plus sombre au pied et sous les saillies, comme les autres monuments du jeu
        tons = [t * (.74 + .26 * min(1, max(0, a[1]) / 9)) for a in p] if lot != 'uni' else [t] * len(p)
        self.lots[lot].append((p, uv, tons))

    def boite(self, u0, u1, y0, y1, v0, v1, teinte=PIERRE, lot='gres', dessus=True, dessous=False, arriere=True):
        f = lambda *q: self.face([monde(*a) for a in q], teinte, lot)
        f((u0, y0, v0), (u0, y0, v1), (u0, y1, v1), (u0, y1, v0))
        if arriere:
            f((u1, y0, v1), (u1, y0, v0), (u1, y1, v0), (u1, y1, v1))
        f((u1, y0, v0), (u0, y0, v0), (u0, y1, v0), (u1, y1, v0))
        f((u0, y0, v1), (u1, y0, v1), (u1, y1, v1), (u0, y1, v1))
        if dessus:
            f((u0, y1, v0), (u0, y1, v1), (u1, y1, v1), (u1, y1, v0))
        if dessous:
            f((u0, y0, v1), (u0, y0, v0), (u1, y0, v0), (u1, y0, v1))

    def tronc(self, u, v, y0, y1, r0, r1, n=8, tour=.5, teinte=PIERRE, lot='gres', dessus=False, saute=()):
        """Tronc de pyramide à `n` pans ; rayons aux sommets."""
        c = lambda r, y, i: monde(u + r * math.cos((i + tour) * 2 * math.pi / n), y, v + r * math.sin((i + tour) * 2 * math.pi / n))
        for i in range(n):
            if i in saute:
                continue
            bas = [c(r0, y0, i + 1), c(r0, y0, i)]
            self.face(bas + ([c(r1, y1, i), c(r1, y1, i + 1)] if r1 > 1e-6 else [c(0, y1, 0)]), teinte, lot)
        if dessus:
            self.face([c(r1, y1, i) for i in range(n)][::-1], teinte, lot)

    def plaque(self, nom, a, b, c, d, part=(0, 0, 1, 1), teinte=(1, 1, 1), dos=False):
        """Case de l'atlas sur le quadrilatère a (bas gauche), b (bas droite), c, d ; `part` : morceau de la case (x0, y0, x1, y1)."""
        x, y, l, h = CASES[nom]
        x0, y0, x1, y1 = part
        m = 1.5  # marge : les cases voisines ne débordent pas dans les versions réduites
        U = lambda t: (x + m + t * (l - 2 * m)) / T
        V = lambda t: (y + m + (1 - t) * (h - 2 * m)) / T
        uv = [(U(x0), V(y0)), (U(x1), V(y0)), (U(x1), V(y1)), (U(x0), V(y1))]
        pts = [monde(*q) for q in (a, b, c, d)]
        self.face(pts, teinte, 'dentelle', uv)
        if dos:
            self.face(pts[::-1], tuple(t * .7 for t in teinte), 'dentelle', uv[::-1])

    def front(self, nom, u, v0, v1, y0, y1, **k):
        """Plaque tournée vers le parvis."""
        self.plaque(nom, (u, y0, v0), (u, y0, v1), (u, y1, v1), (u, y1, v0), **k)

    def flanc(self, nom, v, u0, u1, y0, y1, sud, **k):
        if sud:
            self.plaque(nom, (u0, y0, v), (u1, y0, v), (u1, y1, v), (u0, y1, v), **k)
        else:
            self.plaque(nom, (u1, y0, v), (u0, y0, v), (u0, y1, v), (u1, y1, v), **k)

    def pinacle(self, u, v, y, h, r, teinte=PIERRE, n=4):
        self.tronc(u, v, y, y + h * .45, r, r * .9, n, teinte=teinte)
        self.tronc(u, v, y + h * .45, y + h, r * 1.25, 0, n, teinte=teinte)

    def statue(self, u, v, y, h=2.1, teinte=(.95, .84, .78), angle=0):
        """Une figure drapée : 40 triangles, toujours la même."""
        r = h * .17
        for y0, y1, a, b in ((0, .12, 1, .95), (.12, .62, .95, .8), (.62, .8, .95, .45)):
            self.tronc(u, v, y + h * y0, y + h * y1, r * a, r * b, 5, angle, teinte)
        self.tronc(u, v, y + h * .8, y + h * .9, r * .34, r * .5, 5, angle, teinte)
        self.tronc(u, v, y + h * .9, y + h, r * .5, 0, 5, angle, teinte)

    def triangles(self):
        return sum(len(p) - 2 for lot in self.lots.values() for p, _, _ in lot)

    def ecrire(self, chemin):
        """glTF binaire : positions et normales compactes (KHR_mesh_quantization), deux textures à part (communes aux trois versions)."""
        bloc, vues, acces, prims = bytearray(), [], [], []
        tous = np.concatenate([p for lot in self.lots.values() for p, _, _ in lot])
        bas, haut = tous.min(0), tous.max(0)
        centre, demi = (bas + haut) / 2, float((haut - bas).max() / 2)

        def ajouter(a, sorte, composant, norme=False, cible=34962, bornes=False):
            while len(bloc) % 4:
                bloc.append(0)
            o = len(bloc)
            bloc.extend(a.tobytes())
            vue = {'buffer': 0, 'byteOffset': o, 'byteLength': a.nbytes, 'target': cible}
            if cible == 34962:
                vue['byteStride'] = a.strides[0]
            vues.append(vue)
            n = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[sorte]
            x = {'bufferView': len(vues) - 1, 'componentType': composant, 'count': len(a), 'type': sorte}
            if norme:
                x['normalized'] = True
            if bornes:
                x['min'], x['max'] = [int(t) for t in a[:, :n].min(0)], [int(t) for t in a[:, :n].max(0)]
            acces.append(x)
            return len(acces) - 1

        noms = [n for n in self.lots if self.lots[n]]
        for nom in noms:
            P, N, V, C, I = [], [], [], [], []
            k = 0
            for p, uv, tons in self.lots[nom]:
                n = sum((np.cross(p[i] - p[0], p[i + 1] - p[0]) for i in range(1, len(p) - 1)), np.zeros(3))
                n = n / (np.linalg.norm(n) or 1)
                P += list(p); V += uv; N += [n] * len(p); C += tons
                I += [(k, k + i, k + i + 1) for i in range(1, len(p) - 1)]
                k += len(p)
            quatre = lambda a, t: np.pad(a, ((0, 0), (0, 1))).astype(t)
            pos = quatre(np.round((np.array(P) - centre) / demi * 32767), '<i2')
            attr = {
                'POSITION': ajouter(pos, 'VEC3', 5122, True, bornes=True),
                'NORMAL': ajouter(quatre(np.round(np.array(N) * 127), 'i1'), 'VEC3', 5120, True),
                'TEXCOORD_0': ajouter(np.array(V, '<f4'), 'VEC2', 5126),
                'COLOR_0': ajouter(np.pad(np.round(np.clip(np.array(C), 0, 1) * 255), ((0, 0), (0, 1)), constant_values=255).astype('u1'), 'VEC4', 5121, True),
            }
            prims.append({'attributes': attr, 'indices': ajouter(np.array(I).ravel().astype('<u4'), 'SCALAR', 5125, cible=34963), 'material': noms.index(nom)})
        matiere = lambda n: {
            'name': f'cathedrale-{n}',
            'pbrMetallicRoughness': {'metallicFactor': 0, 'roughnessFactor': .92},
        }
        g = {
            'asset': {'version': '2.0', 'generator': 'outils/essai-cathedrale'}, 'scene': 0, 'scenes': [{'nodes': [0]}],
            'extensionsUsed': ['KHR_mesh_quantization'], 'extensionsRequired': ['KHR_mesh_quantization'],
            'nodes': [{'name': os.path.basename(chemin)[:-4], 'mesh': 0, 'translation': centre.tolist(), 'scale': [demi] * 3}],
            'meshes': [{'primitives': prims}], 'materials': [matiere(n) for n in noms],
            'accessors': acces, 'bufferViews': vues, 'buffers': [{'byteLength': len(bloc)}],
        }
        j = json.dumps(g, separators=(',', ':')).encode()
        j += b' ' * (-len(j) % 4)
        bloc.extend(b'\0' * (-len(bloc) % 4))
        with open(chemin, 'wb') as f:
            f.write(struct.pack('<4sII', b'glTF', 2, 28 + len(j) + len(bloc)))
            f.write(struct.pack('<I4s', len(j), b'JSON') + j + struct.pack('<I4s', len(bloc), b'BIN\0') + bytes(bloc))
        print(f'{os.path.basename(chemin):28} {self.triangles():6} triangles  {os.path.getsize(chemin) / 1024:6.0f} Ko')


# ---------------------------------------------------------------- mesures
MUR = -18.9          # nu de la façade
AVANT = -22.4        # devant des contreforts
FOND = .8            # arrière du massif
PLATEFORME = 66.0
GALERIE = 40.5       # haut du deuxième étage
CONTREFORTS = (-22.0, -9.55, 6.8, 19.4)
TRAVEES = ((-20.4, -11.2), (-7.9, 5.1), (8.5, 17.8))
TOUR_U, TOUR_V = -9.2, -15.6   # axe de l'octogone


def massif(m, fin):
    """Massif de façade : trois étages, quatre contreforts. `fin` : 3 (de près), 2 (moyenne), 1 (au loin)."""
    v0, v1 = -23.6, 21.1
    m.boite(MUR, FOND, 0, PLATEFORME, v0, v1, (.60, .51, .49))  # plus sombre : la dentelle claire se détache devant
    clair = (.86, .76, .72)
    for v in CONTREFORTS:
        e = 1.62
        m.boite(AVANT, MUR, 0, 21, v - e, v + e, arriere=False)
        m.boite(AVANT + .5, MUR, 21, GALERIE, v - e + .12, v + e - .12, arriere=False)
        m.boite(AVANT + 1.1, MUR, GALERIE, PLATEFORME, v - e + .3, v + e - .3, arriere=False)
        if fin == 1:
            continue
        for y, a in ((GALERIE - .7, .1), (PLATEFORME - .8, .6)):  # balcons en saillie
            m.boite(AVANT + a - .5, MUR + .1, y, y + .8, v - e - .25, v + e + .25, clair, dessous=True, arriere=False)
            u = AVANT + a - .45
            m.front('balustrade', u, v - e - .2, v + e + .2, y + .8, y + 2, part=(0, 0, .3, 1), dos=True)
            for s, sud in ((v - e - .2, False), (v + e + .2, True)):
                m.flanc('balustrade', s, u, MUR, y + .8, y + 2, sud, part=(0, 0, .3, 1), dos=True)
        # Niches à figure et pinacles devant les contreforts
        for y, a in ((21, 0), (44.5, .65)) if fin == 2 else ((9, -.2), (21, 0), (30.5, .5), (44.5, .65), (54, 1.1)):
            u = AVANT + a - .1
            for s in (-.95, .95):
                m.boite(u - .28, u + .1, y, y + 4.6, v + s - .2, v + s + .2, clair, arriere=False)
                m.pinacle(u - .1, v + s, y + 4.6, 2.2, .32, clair)
            m.boite(u - .55, u + .1, y - .5, y, v - 1.15, v + 1.15, clair, dessous=True, arriere=False)
            a0, b0, c0 = monde(u - .3, y + 4.3, v - 1.1), monde(u - .3, y + 4.3, v + 1.1), monde(u - .3, y + 7.4, v)
            m.face([a0, b0, c0], clair)
            m.face([b0, a0, c0], PIERRE)
            if fin == 3:
                m.statue(u - .25, v, y, 2.6)
        if fin == 3:  # arêtes vives : deux colonnettes par contrefort, jamais plus fines que 36 cm (un pixel à 130 m en « basse »)
            for s in (-1.4, 1.4):
                m.boite(AVANT - .16, AVANT + .02, 1, 20.6, v + s - .18, v + s + .18, clair, arriere=False)
                m.boite(AVANT + .34, AVANT + .52, 21, GALERIE - .8, v + s * .92 - .18, v + s * .92 + .18, clair, arriere=False)
    if fin == 1:
        # Ouvertures peintes en sombre : elles se fondent dans la pierre à mesure qu'on s'éloigne
        creux = (.34, .27, .27)
        q = lambda v0, v1, y0, y1: m.face([monde(MUR - .08, y, v) for y, v in ((y0, v0), (y0, v1), (y1, v1), (y1, v0))], creux, 'uni')
        n = 14
        m.face([monde(MUR - .1, 28.6 + 6 * math.sin(i * 2 * math.pi / n), MILIEU + 6 * math.cos(-i * 2 * math.pi / n)) for i in range(n)][::-1], creux, 'uni')
        for a, b in (TRAVEES[0], TRAVEES[2]):
            c = (a + b) / 2
            q(c - 2, c + 2, 23.5, 34.5); q(c - 1.7, c + 1.7, 1, 10)
            for d in (-3.2, 0, 3.2):
                q(c + d - .8, c + d + .8, 44.5, 58)
        for d in (-2.4, 2.4):
            q(MILIEU + d - 1.5, MILIEU + d + 1.5, 44.5, 56)
        q(MILIEU - 3, MILIEU + 3, 1, 12)
        return
    # Corniches
    for y in (21, GALERIE, PLATEFORME - .7):
        m.boite(MUR - .55, MUR + .1, y - .35, y + .35, v0 + 3, v1 - 3, clair, dessous=True, arriere=False)
    m.front('frise', MUR - .5, v0 + 3, v1 - 3, PLATEFORME - 2.2, PLATEFORME - 1.05)
    m.front('balustrade', MUR - .45, v0 + 2, v1 - 2, PLATEFORME, PLATEFORME + 1.35, dos=True)
    for v, sud in ((v0, False), (v1, True)):
        m.flanc('balustrade', v, MUR, FOND, PLATEFORME, PLATEFORME + 1.35, sud, part=(0, 0, .6, 1), dos=True)
    m.plaque('balustrade', (FOND, PLATEFORME, v1), (FOND, PLATEFORME, v0), (FOND, PLATEFORME + 1.35, v0), (FOND, PLATEFORME + 1.35, v1), dos=True)
    # Centre : rose, galerie des apôtres, deux fenêtres du beffroi
    a, b = TRAVEES[1]
    m.front('rose', MUR - .12, MILIEU - 6.5, MILIEU + 6.5, 21.9, 35)
    m.front('galerie', MUR - .5, a, b, 35.6, GALERIE - .3)
    m.boite(MUR - .6, MUR, 35.1, 35.6, a, b, clair, dessous=True, arriere=False)
    m.front('balustrade', MUR - .5, a, b, GALERIE + .35, GALERIE + 1.6, part=(0, 0, .95, 1))
    for d in (-2.45, 2.45):
        c = MILIEU + d
        m.front('fenetre', MUR - .1, c - 1.75, c + 1.75, 44.2, 57)
        m.front('gable', MUR - .45, c - 2.3, c + 2.3, 54, 62.5)
        for s in (-2.35, 2.35):
            m.pinacle(MUR - .3, c + s, 44.5, 18, .36, clair)
    # Travées des tours
    for a, b in (TRAVEES[0], TRAVEES[2]):
        c = (a + b) / 2
        m.front('fenetre', MUR - .06, c - 2.1, c + 2.1, 22.5, 36)
        for d, l, h in ((-3.25, .95, 57.5), (0, 1.35, 60), (3.25, .95, 57.5)):
            m.front('jumelle', MUR - .06, c + d - l, c + d + l, 43.5, h)
            m.front('gable', MUR - .35, c + d - l - .25, c + d + l + .25, h - 2.2, h + 3.6)
        for s in (-4.35, -1.85, 1.85, 4.35):
            m.boite(MUR - .42, MUR, 41, 60.5, c + s - .24, c + s + .24, clair, arriere=False)
            m.pinacle(MUR - .22, c + s, 60.5, 3.4, .36, clair)
        # La « harpe » : colonnettes à 60 cm devant le mur, sur deux étages
        m.front('harpe', MUR - .62, a, b, 21.3, GALERIE - .8, dos=True)
        m.front('harpe', MUR - .62, a, b, 11.5, 20.6, part=(0, .45, 1, 1), dos=True)
    # Harpe du premier étage, de part et d'autre du grand gâble
    a, b = TRAVEES[1]
    m.front('harpe', MUR - .75, a, MILIEU - 2, 11, 20.8, part=(0, .4, .5, 1), dos=True)
    m.front('harpe', MUR - .75, MILIEU + 2, b, 11, 20.8, part=(.5, .4, 1, 1), dos=True)
    for i, ((a, b), h, l) in enumerate(zip(TRAVEES, (9.6, 13.2, 9.6), (3.3, 4.7, 3.3))):
        porche(m, MILIEU if i == 1 else (a + b) / 2, l, h, fin, 24.5 if i == 1 else 17.5)
    # Côtés nord et sud du massif
    for v, sud in ((v0, False), (v1, True)):
        d = .08 if sud else -.08
        for y0, y1 in ((23, 37), (43.5, 60)):
            for u in (-14.3, -6.5):
                m.flanc('fenetre', v + d, u - 2, u + 2, y0, y1, sud)
                m.flanc('gable', v + 4 * d, u - 2.5, u + 2.5, y1 - 2.5, y1 + 3.4, sud)
        m.flanc('harpe', v + 7.5 * d, -18.4, -2.4, 21.3, GALERIE - .8, sud)
        for y in (21, GALERIE, PLATEFORME - .7):
            m.boite(MUR, FOND, y - .35, y + .35, min(v, v + 7 * d), max(v, v + 7 * d), clair, dessous=True)
        for u in (-17.2, -3.9):  # contreforts latéraux
            a, b = (v, v + 3.5) if sud else (v - 3.5, v)
            m.boite(u - 1.6, u + 1.6, 0, GALERIE, a, b)
            m.boite(u - 1.3, u + 1.3, GALERIE, PLATEFORME - .5, a + (0 if sud else .9), b - (.9 if sud else 0))
            m.pinacle(u, (a + b) / 2, PLATEFORME - .5, 4, .5, clair)
    for u0 in (FOND + .06,):  # vers la nef, au-dessus du toit
        for c in (-15.8, 13):
            m.plaque('jumelle', (u0, 44, c + 1.6), (u0, 44, c - 1.6), (u0, 59, c - 1.6), (u0, 59, c + 1.6))


def porche(m, c, l, h, fin, sommet):
    """Porche ébrasé : arcs brisés en gradins, statues des piédroits, gâble ajouré. `l` demi-largeur, `h` hauteur de l'arc."""
    ordres = 4 if fin == 3 else 2
    pts = 7 if fin == 3 else 4
    naissance = h - 1.55 * l

    def arc(r):
        """Points (v, y) de gauche à droite d'une ouverture de demi-largeur `r`."""
        R = 2 * r * 1.0
        g = [(c + r - R * math.cos(t), naissance + R * math.sin(t) * (1.55 / 1.732)) for t in np.linspace(0, math.pi / 3, pts)]
        g[-1] = (c, g[-1][1])
        return [(c - r, 0)] + g + [(2 * c - a, b) for a, b in g[-2::-1]] + [(c + r, 0)]

    clair = (.84, .74, .70)
    u = AVANT + .9
    pas = (MUR - .25 - u) / ordres
    rayons = [l - i * l * .36 / ordres for i in range(ordres + 1)]
    for i in range(ordres):
        A, B = arc(rayons[i]), arc(rayons[i + 1])
        u0, u1 = u + i * pas, u + (i + 1) * pas
        for j in range(len(A) - 1):
            # intrados, puis ressaut vers le rang suivant
            m.face([monde(u0, A[j][1], A[j][0]), monde(u1, A[j][1], A[j][0]), monde(u1, A[j + 1][1], A[j + 1][0]), monde(u0, A[j + 1][1], A[j + 1][0])],
                   tuple(t * (.8 - .08 * i) for t in clair))
            m.face([monde(u1, A[j][1], A[j][0]), monde(u1, B[j][1], B[j][0]), monde(u1, B[j + 1][1], B[j + 1][0]), monde(u1, A[j + 1][1], A[j + 1][0])],
                   tuple(t * (.95 - .08 * i) for t in clair))
        if fin == 3:
            for s in (-1, 1):
                r = (rayons[i] + rayons[i + 1]) / 2
                m.statue(u1 - .32, c + s * r, 2.3, 2.5 if l > 4 else 2)
                m.tronc(u1 - .32, c + s * r, 0, 2.3, .34, .34, 6, teinte=clair, dessus=True)
                m.tronc(u1 - .32, c + s * r, 5.1, 6.3, .4, 0, 5, teinte=clair)
    fond = arc(rayons[-1])
    r, top = rayons[-1], max(b for _, b in fond)
    x, y, L, H = CASES['portail']
    uv = [((x + 2 + (v - c + r) / (2 * r) * (L - 4)) / T, (y + 2 + (1 - b / top) * (H - 4)) / T) for v, b in fond]
    m.face([monde(MUR - .24, b, v) for v, b in fond][::-1], (1, 1, 1), 'dentelle', uv[::-1])
    # Mur du porche, percé par l'arc : bandes entre l'arc et le bord
    A, L2, H2 = arc(l), l + .75, h + 1.2
    haut = lambda v: H2
    m.face([monde(u, 0, c - L2), monde(u, 0, A[0][0]), monde(u, A[1][1], A[1][0]), monde(u, A[1][1], c - L2)], PIERRE)
    m.face([monde(u, 0, A[-1][0]), monde(u, 0, c + L2), monde(u, A[-2][1], c + L2), monde(u, A[-2][1], A[-2][0])], PIERRE)
    for j in range(1, len(A) - 2):
        (v0, y0), (v1, y1) = A[j], A[j + 1]
        m.face([monde(u, y0, v0), monde(u, y1, v1), monde(u, haut(v1), v1), monde(u, haut(v0), v0)], PIERRE)
    for s in (-1, 1):
        a, b = sorted((c + s * l, c + s * L2))
        m.face([monde(u, A[1][1], a), monde(u, A[1][1], b), monde(u, H2, b), monde(u, H2, a)], PIERRE)
        a = c + s * L2
        q = [monde(u, 0, a), monde(MUR, 0, a), monde(MUR, H2, a), monde(u, H2, a)]
        m.face(q if s > 0 else q[::-1], PIERRE)
    m.face([monde(u, H2, c - L2), monde(u, H2, c + L2), monde(MUR, H2, c + L2), monde(MUR, H2, c - L2)], clair)
    m.front('gable', u - .15, c - l - .6, c + l + .6, h - 2.4 if l > 4 else h - 2, sommet, dos=True)
    for s in (-1, 1):
        m.boite(u - .35, u + .35, 0, h + 1, c + s * (l + .7) - .35, c + s * (l + .7) + .35, clair, arriere=False)
        m.pinacle(u, c + s * (l + .7), h + 1, 5.2, .42, clair)
    m.pinacle(u - .15, c, sommet - .8, 2.6, .22, clair)
    m.boite(u - 1.3, MUR, 0, .32, c - l + .05, c + l - .05, (.7, .62, .6))


def tour(m, fin):
    """Octogone à jour (66 à 104 m), quatre escaliers détachés, flèche ajourée jusqu'à 142 m."""
    U, V = TOUR_U, TOUR_V
    r, haut = 7.1, 103.0
    clair = (.88, .77, .73)
    pan = lambda R, y, i: (U + R * math.cos(i * math.pi / 4 + math.pi / 8), y, V + R * math.sin(i * math.pi / 4 + math.pi / 8))
    interieur = tuple(t * .55 for t in PIERRE)
    for i in range(8):
        # Angles de l'octogone : huit piles, et le ciel entre elles
        a = i * math.pi / 4 + math.pi / 8
        u, v = U + (r - .75) * math.cos(a), V + (r - .75) * math.sin(a)
        m.tronc(u, v, PLATEFORME, haut, 1.28, 1.1, 4 if fin == 1 else 6, teinte=PIERRE)
        if fin > 1:
            m.pinacle(U + (r + .45) * math.cos(a), V + (r + .45) * math.sin(a), 90, 9, .4, clair)
        # Pans : allège, linteau entre les deux baies, bandeau haut
        for y0, y1 in ((PLATEFORME, 68.5), (91, 95), (100.5, haut)):
            p = [pan(r - .35, y0, i + 1), pan(r - .35, y0, i), pan(r - .35, y1, i), pan(r - .35, y1, i + 1)]
            m.face([monde(*q) for q in p], clair if y0 > 90 else PIERRE)
            if fin > 1:
                p = [pan(r - 1.5, y0, i), pan(r - 1.5, y0, i + 1), pan(r - 1.5, y1, i + 1), pan(r - 1.5, y1, i)]
                m.face([monde(*q) for q in p], interieur)
                for y, s in ((y1, 1), (y0, -1)):
                    q = [monde(*pan(r - .35, y, i + 1)), monde(*pan(r - .35, y, i)), monde(*pan(r - 1.5, y, i)), monde(*pan(r - 1.5, y, i + 1))]
                    m.face(q if s > 0 else q[::-1], interieur)
        if fin > 1:
            R = r - .7
            for y0, y1, part in ((68.5, 91.3, (0, 0, 1, 1)), (95, 100.8, (0, .5, 1, 1))):
                m.plaque('baie', pan(R, y0, i + 1), pan(R, y0, i), pan(R, y1, i), pan(R, y1, i + 1), part=part, dos=True)
            m.plaque('gable', pan(r + .1, 89, i + 1), pan(r + .1, 89, i), pan(r + .1, 96.5, i), pan(r + .1, 96.5, i + 1), dos=True)
            m.plaque('balustrade', pan(r, haut, i + 1), pan(r, haut, i), pan(r, haut + 1.4, i), pan(r, haut + 1.4, i + 1), part=(0, 0, .35, 1), dos=True)
    m.tronc(U, V, haut - .6, haut, r + .1, r + .1, 8, teinte=clair, dessus=True)
    # Les quatre escaliers
    for s, t in ((-1, -1), (-1, 1), (1, -1), (1, 1)):
        u, v, R = U + s * 6.0, V + t * 6.0, 1.8
        top = 103.4 if (s, t) != (1, 1) else 98
        if fin == 1:
            m.tronc(u, v, PLATEFORME, top, R * .9, R * .9, 6, teinte=(.72, .62, .6), dessus=True)
            continue
        m.tronc(u, v, PLATEFORME, top, .95, .95, 6, teinte=interieur)
        n = 4
        for k in range(n):
            y0, y1 = PLATEFORME + (top - PLATEFORME) * k / n, PLATEFORME + (top - PLATEFORME) * (k + 1) / n
            for i in range(6):
                c = lambda y, j: (u + R * math.cos(j * math.pi / 3), y, v + R * math.sin(j * math.pi / 3))
                m.plaque('escalier', c(y0, i + 1), c(y0, i), c(y1, i), c(y1, i + 1), dos=True)
            m.tronc(u, v, y1 - .45, y1, R + .16, R + .16, 6, 0, clair, dessus=k == n - 1)
        for i in range(6):
            m.plaque('balustrade', (u + R * math.cos((i + 1) * math.pi / 3), top, v + R * math.sin((i + 1) * math.pi / 3)),
                     (u + R * math.cos(i * math.pi / 3), top, v + R * math.sin(i * math.pi / 3)),
                     (u + R * math.cos(i * math.pi / 3), top + 1.3, v + R * math.sin(i * math.pi / 3)),
                     (u + R * math.cos((i + 1) * math.pi / 3), top + 1.3, v + R * math.sin((i + 1) * math.pi / 3)), part=(0, 0, .15, 1), dos=True)
    # Flèche : rayon (aux angles) de chaque étage, d'après une photographie ancienne (LISEZMOI.md)
    etages = [(103, 5.6), (107.6, 4.95), (111.8, 4.3), (115.8, 3.65), (119.6, 3.05), (123, 2.5), (126.2, 1.95), (129, 1.45)]
    for k in range(len(etages) - 1):
        (y0, r0), (y1, r1) = etages[k], etages[k + 1]
        if fin == 1:
            m.tronc(U, V, y0, y1 + .3, r0 * .97, r1 * 1.02, 8, teinte=(.66, .56, .54), dessus=True)
            continue
        # Volume simple à l'intérieur : la silhouette ne disparaît jamais, le ciel passe entre lui et la dentelle
        m.tronc(U, V, y0, y1, r0 * .5, r1 * .5, 8, teinte=interieur)
        m.tronc(U, V, y0 - .3, y0 + .25, r0 + .1, r0 + .02, 8, teinte=clair, dessus=True)
        for i in range(8):
            h = (y1 - y0) * 1.32
            p = lambda R, y, j: pan(R, y, j)
            r2 = r0 - (r0 - r1) * .55
            m.plaque('fleche', p(r0, y0, i + 1), p(r0, y0, i), p(r2, y0 + h, i), p(r2, y0 + h, i + 1), dos=True)
            a = i * math.pi / 4 + math.pi / 8
            # Petits escaliers des arêtes : ce sont eux qui font les dents de la silhouette
            m.pinacle(U + r0 * math.cos(a), V + r0 * math.sin(a), y0, (y1 - y0) * 1.5, .36 if k < 5 else .26, clair, 4)
            if fin == 3:
                R = r0 - (r0 - r1) * .5
                m.pinacle(U + R * math.cos(a), V + R * math.sin(a), y0 + (y1 - y0) * .5, (y1 - y0) * 1.35, .28 if k < 5 else .2, clair, 4)
    m.tronc(U, V, 129, 132.5, .95, .8, 8, teinte=clair)
    m.tronc(U, V, 132.5, 133.3, 1.5, 1.6, 8, teinte=clair, dessus=True)
    if fin > 1:
        for i in range(8):
            a = i * math.pi / 4
            m.pinacle(U + 1.25 * math.cos(a), V + 1.25 * math.sin(a), 133, 3.4, .18, clair, 4)
    m.tronc(U, V, 133.3, 138, .85, .35, 8, teinte=clair)
    m.tronc(U, V, 138, 138.6, .6, .6, 6, teinte=clair, dessus=True)
    m.tronc(U, V, 138.6, 142, .32, .1, 4, teinte=clair, dessus=True)
    m.boite(U - .12, U + .12, 140, 140.4, V - .95, V + .95, clair, dessous=True)


def vaisseau(m, fin):
    """Nef, bas-côtés, transept, chœur et tour de croisée neuve (1879) ; toits de cuivre."""
    c = MILIEU
    fenetre = lambda nom, v, u, l, y0, y1, sud: fin > 1 and m.flanc(nom, v + (.08 if sud else -.08), u - l, u + l, y0, y1, sud)

    def toit(u0, u1, v0, v1, y0, y1, en_u=True, teinte=CUIVRE, pignons=True):
        f = lambda *q: m.face([monde(*a) for a in q], teinte, 'uni')
        if en_u:
            k = (v0 + v1) / 2
            f((u0, y0, v1), (u1, y0, v1), (u1, y1, k), (u0, y1, k))
            f((u1, y0, v0), (u0, y0, v0), (u0, y1, k), (u1, y1, k))
            if pignons:
                m.face([monde(u1, y0, v1), monde(u1, y0, v0), monde(u1, y1, k)])
                m.face([monde(u0, y0, v0), monde(u0, y0, v1), monde(u0, y1, k)])
        else:
            k = (u0 + u1) / 2
            f((u1, y0, v1), (u1, y0, v0), (k, y1, v0), (k, y1, v1))
            f((u0, y0, v0), (u0, y0, v1), (k, y1, v1), (k, y1, v0))
            m.face([monde(u0, y0, v1), monde(u1, y0, v1), monde(k, y1, v1)])
            m.face([monde(u1, y0, v0), monde(u0, y0, v0), monde(k, y1, v0)])

    m.boite(FOND, 58, 0, 32, c - 8.6, c + 8.6, dessus=False)
    toit(FOND, 58, c - 9, c + 9, 32, 42)
    for s, sud in ((-1, False), (1, True)):
        b = -21.3 if not sud else 17
        a = c + s * 8.6
        m.boite(FOND, 39, 0, 15.5, min(a, b), max(a, b), dessus=False)
        q = [monde(FOND, 15.5, b), monde(39, 15.5, b), monde(39, 20, a), monde(FOND, 20, a)]
        m.face(q if sud else q[::-1], CUIVRE, 'uni')
        if fin > 1:
            m.flanc('balustrade', b + s * .1, FOND, 39, 15.5, 16.8, sud, dos=True)
            m.flanc('balustrade', c + s * 9, FOND, 58, 32, 33.2, sud, dos=True)
        for k, u in enumerate((5.8, 14.4, 22.9, 31.2)):
            m.boite(u - .65, u + .65, 0, 18.5, min(b, b + s * 3), max(b, b + s * 3))
            if fin > 1:
                m.pinacle(u, b + s * 1.6, 18.5, 8.5, .75, (.86, .76, .72))
                # Arc-boutant
                p = [(21, b + s * 1), (29.5, a), (27.2, a), (18.6, b + s * 1)]
                for e in (-.35, .35):
                    q = [monde(u + e, y, v) for y, v in p]
                    m.face(q if (e < 0) == sud else q[::-1])
                q = [monde(u + .35, 21, b + s), monde(u + .35, 29.5, a), monde(u - .35, 29.5, a), monde(u - .35, 21, b + s)]
                m.face(q if sud else q[::-1])
        for u in (1.6, 10.1, 18.6, 27, 35.4, 43.8, 52.2):
            l = 1.3 if u < 2 else 2.9
            fenetre('fenetre', a, u + 1, l, 21.5, 31.3, sud)
            if u < 36:
                fenetre('fenetre', b, u, l * .85, 3.5, 13.8, sud)
    # Bas-côtés et chapelles basses près du transept
    m.boite(39, 58, 0, 17, c + 8.6, 24.2)
    m.boite(39, 58, 0, 17, -33.8, c - 8.6)
    m.boite(41, 56, 0, 7.5, 24.2, 34.7)  # galerie Saint-Laurent et annexes, au sud et au nord
    # Transept roman, plus sombre et plus nu
    roman = (.72, .63, .60)
    m.boite(58, 76.3, 0, 27, -36, 26.6, roman, dessus=False)
    toit(58, 76.3, -36, 26.6, 27, 35, en_u=False)
    for v, sud in ((26.6, True), (-36, False)):
        for u in (63, 71.3):
            fenetre('jumelle', v, u, 1.5, 13, 20, sud)
            fenetre('jumelle', v, u, 1.1, 2 if u > 65 else 3, 9, sud)
        if fin > 1:
            m.flanc('rose', v + (.1 if sud else -.1), 64.8, 69.4, 21.5, 26.1, sud)
    for u, v in ((58.5, 26), (76, 26), (58.5, -35.5), (76, -35.5)):
        m.pinacle(u, v, 27, 9, .9, roman)
    # Chœur
    m.boite(76.3, 84, 0, 26, c - 9, c + 9, roman, dessus=False)
    toit(76.3, 84, c - 9, c + 9, 26, 31, teinte=CUIVRE)
    for v in (c - 9.3, c + 9.3):  # tourelles du chevet
        m.tronc(84, v, 0, 34, 2, 2, 8, teinte=roman)
        m.tronc(84, v, 34, 41, 2.4, 0, 8, teinte=roman)
    # Tour de croisée neuve (1879) : octogone, galerie d'arcs, toit brisé
    U, V = 67, c - 1.5
    m.tronc(U, V, 30, 47, 10, 10, 8, teinte=roman)
    m.tronc(U, V, 47, 48, 10.6, 10.6, 8, teinte=(.8, .7, .67), dessus=True)
    m.tronc(U, V, 48, 55, 9.6, 3.4, 8, teinte=CUIVRE, lot='uni')
    m.tronc(U, V, 55, 60, 3.4, 0, 8, teinte=CUIVRE, lot='uni')
    if fin > 1:
        for i in range(8):
            p = lambda y, j: (U + 10.08 * math.cos(j * math.pi / 4 + math.pi / 8), y, V + 10.08 * math.sin(j * math.pi / 4 + math.pi / 8))
            m.plaque('galerie', p(37, i + 1), p(37, i), p(44, i), p(44, i + 1), part=(0, .25, .36, 1))
            m.plaque('frise', p(45.4, i + 1), p(45.4, i), p(46.8, i), p(46.8, i + 1), part=(0, 0, .3, 1))
            a = i * math.pi / 4 + math.pi / 8
            m.pinacle(U + 10.2 * math.cos(a), V + 10.2 * math.sin(a), 48, 4, .5, roman)


def construire(fin):
    m = Modele()
    massif(m, fin)
    tour(m, fin)
    vaisseau(m, fin)
    return m


if __name__ == '__main__':
    for fin, nom in ((1, 'cathedrale-lointaine'), (2, 'cathedrale-moyenne'), (3, 'cathedrale-proche')):
        construire(fin).ecrire(f'{ICI}/modeles/{nom}.glb')
