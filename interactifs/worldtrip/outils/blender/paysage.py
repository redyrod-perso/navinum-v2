"""
Paysage d'une ville (#859) : le vrai relief de tout ce qui l'entoure, jusque dans la brume (collines, autre rive, fleuves), sans détail.

Appelé par ville.py quand la ville a `paysage` (ign/villes.py). Données : ign/<ville>/paysage.json (extraire.py --paysage) et les couleurs de
`paysage` dans 1880.json : { raison, sources, provisoire?, plaine, pente, rive }. Le sol suit exactement la limite de la ville et le bord des
fleuves (triangulation contrainte) ; il passe un peu sous la ville, dont le bord est en cases de 10 m. On n'y va pas : aucun obstacle.
Rangé en SECTEURS, pour que la caméra écarte ce qu'elle ne voit pas.
"""
import json
import math
import os

from mathutils import Vector
from mathutils.geometry import delaunay_2d_cdt

import terrain
import villes

SECTEURS = 12
SOUS_LA_VILLE = 12.0  # m : le paysage continue d'autant sous le bord de la ville
ENFOUI = 0.7          # m : et passe d'autant sous elle
BORD = 0.12           # m : juste sous le sol de la ville, à sa limite
GARDE = 0.05          # m : ce qui reste toujours entre le sol de la ville et le paysage qui passe dessous
RIVE = (4.0, 7.0)     # m : hauteur la plus basse et la plus haute d'un bord de fleuve
RAIDE = 0.22          # pente au-delà de laquelle c'est un versant


def charger(ville):
    """paysage.json de la ville, ou None."""
    chemin = villes.chemin(ville, 'paysage.json')
    if not ville.get('paysage') or not os.path.exists(chemin):
        return None
    with open(chemin) as f:
        return json.load(f)


def altitude(p, x, z):
    """Altitude du paysage en (x, z), sans ses bords : jamais plus basse que la plus basse des rives."""
    u = min(max((x - p['x0']) / p['pas'], 0), p['nx'] - 1.001)
    v = min(max((z - p['z0']) / p['pas'], 0), p['nz'] - 1.001)
    i, j = int(u), int(v)
    a, n = p['altitudes'], p['nx']
    c = [max(a[k], RIVE[0]) for k in (j * n + i, j * n + i + 1, (j + 1) * n + i, (j + 1) * n + i + 1)]
    u, v = u - i, v - j
    return (c[0] * (1 - u) + c[1] * u) * (1 - v) + (c[2] * (1 - u) + c[3] * u) * v


def _coupe(anneau, pas):
    """Anneau dont aucun côté ne dépasse `pas` m."""
    res = []
    for (xa, za), (xb, zb) in zip(anneau, anneau[1:] + anneau[:1]):
        n = max(1, math.ceil(math.hypot(xb - xa, zb - za) / pas))
        res += [(xa + (xb - xa) * k / n, za + (zb - za) * k / n) for k in range(n)]
    return res


def _centre(xz, f):
    return tuple(sum(xz[i][k] for i in f) / 3 for k in (0, 1))


def _enfouir(xz, h, faces, contour, sol):
    """Abaisse les points du paysage cachés sous la ville, tant qu'une face y dépasse du sol : sur une pente bombée, elle le perçait en plaques vertes
    au milieu de la rue (#863). Les points de la limite ne bougent pas : le paysage y rejoint la ville."""
    bord = list(zip(contour, contour[1:] + contour[:1]))
    caches = {i for f in faces for i in f if terrain.dans(*xz[i], contour) and min(terrain.distance_ligne(xz[i], s)[0] for s in bord) > 0.5}
    poids = [(a / 6, b / 6, (6 - a - b) / 6) for a in range(7) for b in range(7 - a)]
    essais = []
    for f in faces:
        if caches & set(f):
            for w in poids:
                q = [sum(k * xz[i][m] for k, i in zip(w, f)) for m in (0, 1)]
                part = sum(k for k, i in zip(w, f) if i in caches)
                if part > 0.1 and terrain.dans(*q, contour):
                    essais.append((f, w, part, sol(*q)))
    for _ in range(8):
        baisse = {}
        for f, w, part, y in essais:
            trop = sum(k * h[i] for k, i in zip(w, f)) - y + GARDE
            if trop > 0:
                for i in caches & set(f):
                    baisse[i] = max(baisse.get(i, 0), trop / part)
        if not baisse:
            break
        for i, b in baisse.items():
            h[i] -= b


def dessiner(v, lots, p):
    """Dessine le paysage `p` dans les lots ; `v` : module ville.py. Rend le nombre de triangles."""
    reglage, contour = v.D['paysage'], [tuple(c) for c in v.CONTOUR]
    x0, z0 = p['x0'], p['z0']
    x1, z1 = x0 + (p['nx'] - 1) * p['pas'], z0 + (p['nz'] - 1) * p['pas']
    bassin = [tuple(c) for c in v.BASSIN]
    eaux = [bassin] + [[tuple(c) for c in n[0]] for n in v.NAPPES] + [[tuple(c) for c in e] for e in p['eaux']]
    boites = [terrain.boite(e) for e in eaux]

    def mouille(x, z):
        return any(b[0] <= x <= b[2] and b[1] <= z <= b[3] and terrain.dans(x, z, e) for e, b in zip(eaux, boites))
    aire = sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(contour, contour[1:] + contour[:1]))
    dedans = v.decaler(contour if aire < 0 else contour[::-1], -SOUS_LA_VILLE)
    points, hauteurs, aretes = [], [], []

    def anneau(ligne, hauteur):
        k = len(points)
        points.extend(ligne)
        hauteurs.extend(hauteur(x, z) for x, z in ligne)
        aretes.extend((k + i, k + (i + 1) % len(ligne)) for i in range(len(ligne)))
    sol = lambda x, z: max(v.altitude(x, z), terrain.SOL_MIN)  # noqa: E731
    anneau(_coupe(dedans, 15), lambda x, z: sol(x, z) - ENFOUI)
    anneau(_coupe(contour, 10), lambda x, z: sol(x, z) - BORD)
    for e in eaux:
        anneau(_coupe([c for c in e if x0 <= c[0] <= x1 and z0 <= c[1] <= z1], 60), lambda x, z: min(altitude(p, x, z), RIVE[1]))
    bord = list(zip(contour, contour[1:] + contour[:1]))
    for j in range(p['nz']):
        for i in range(p['nx']):
            x, z = x0 + i * p['pas'], z0 + j * p['pas']
            if not terrain.dans(x, z, contour) and not mouille(x, z) and min(terrain.distance_ligne((x, z), s)[0] for s in bord) > p['pas'] / 3:
                points.append((x, z))
                hauteurs.append(altitude(p, x, z))
    sommets, _, faces, origines, _, _ = delaunay_2d_cdt([Vector(q) for q in points], aretes, [], 0, 0.05)
    h = [hauteurs[o[0]] if o else None for o in origines]
    xz = [(s.x, s.y) for s in sommets]
    # Croisement de deux bords : sous la ville, il reste sous son sol (un décrochement étroit du contour recoupe la bande, #863)
    h = [(sol(*c) - ENFOUI if terrain.dans(*c, contour) else altitude(p, *c)) if y is None else y for c, y in zip(xz, h)]
    _enfouir(xz, h, [f for f in faces if not terrain.dans(*_centre(xz, f), dedans) and not mouille(*_centre(xz, f))], contour, sol)
    cx, cz = terrain.centre(contour)
    plaine, pente, rive = (v.rgb(reglage[k]) for k in ('plaine', 'pente', 'rive'))
    n = 0
    for f in faces:
        gx, gz = _centre(xz, f)
        if terrain.dans(gx, gz, dedans) or mouille(gx, gz):
            continue
        (ax, az), (bx, bz), (ex, ez) = (xz[i] for i in f)
        aire = (bx - ax) * (ez - az) - (ex - ax) * (bz - az)
        if abs(aire) < 0.01:
            continue
        f = tuple(f) if aire < 0 else tuple(f)[::-1]  # tourné vers le haut
        ys = [h[i] for i in f]
        raide = (max(ys) - min(ys)) / max(math.sqrt(abs(aire)), 1.0)
        t = min(1.0, raide / RAIDE)
        cle = f"{v.QUARTIERS[0]['id']}-p{int((math.atan2(gz - cz, gx - cx) / math.tau + 1) * SECTEURS) % SECTEURS}-loin"
        lots.ajouter(cle, 'couleurs', tuple(a + (b - a) * t for a, b in zip(plaine, pente)), [(xz[i][0], h[i], xz[i][1]) for i in f], [(0, 1, 2)])
        n += 1
    for e in eaux:  # bord des fleuves, hors de la ville (elle a ses murs de quai)
        for (xa, za), (xb, zb) in zip(e, e[1:] + e[:1]):
            m = ((xa + xb) / 2, (za + zb) / 2)
            if terrain.dans(*m, contour) or not (x0 < m[0] < x1 and z0 < m[1] < z1):
                continue
            ya, yb = (min(altitude(p, *c), RIVE[1]) for c in ((xa, za), (xb, zb)))
            lots.ajouter(f"{v.QUARTIERS[0]['id']}-p{int((math.atan2(m[1] - cz, m[0] - cx) / math.tau + 1) * SECTEURS) % SECTEURS}-loin", 'couleurs', rive,
                         [(xa, -3, za), (xb, -3, zb), (xb, yb, zb), (xa, ya, za)], [(0, 1, 2, 3), (3, 2, 1, 0)])
            n += 4
    return n
