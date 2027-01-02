"""
La ville en boîtes grises de l'essai (#883) : emprises et hauteurs d'aujourd'hui (IGN, BD TOPO, Licence Ouverte Etalab 2.0), toits
simplifiés, sol plat. Aucune retouche vers 1880 : ce n'est qu'un décor d'échelle.
    python3 place.py ign.json      (ign.json : extrait de la BD TOPO, voir LISEZMOI.md ; hors du dépôt)
"""
import json
import math
import sys

import numpy as np

from cathedrale import AVANT, FOND, ICI, MILIEU, TOUR_U, TOUR_V, Modele, monde

MURS = [(.36, .34, .32), (.40, .37, .33), (.33, .32, .31), (.38, .35, .33)]
TOIT = (.24, .18, .17)


def aire(p):
    return sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(p, p[1:] + p[:1])) / 2


def oreilles(p):
    """Triangulation d'un polygone simple, sens direct."""
    i, t = list(range(len(p))), []
    c = lambda a, b, d: (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0])
    while len(i) > 3:
        for k in range(len(i)):
            a, b, d = p[i[k - 1]], p[i[k]], p[i[(k + 1) % len(i)]]
            if c(a, b, d) <= 1e-9:
                continue
            x0, x1, z0, z1 = min(a[0], b[0], d[0]), max(a[0], b[0], d[0]), min(a[1], b[1], d[1]), max(a[1], b[1], d[1])
            if any(x0 <= p[n][0] <= x1 and z0 <= p[n][1] <= z1 and p[n] not in (a, b, d) and c(a, b, p[n]) >= 0 and c(b, d, p[n]) >= 0 and c(d, a, p[n]) >= 0 for n in i):
                continue
            t.append((a, b, d))
            i.pop(k)
            break
        else:
            i.pop(0)
    return t + [tuple(p[n] for n in i)]


def simplifier(p, tol=.35):
    """Sans les points alignés ni les décrochements de quelques centimètres."""
    change = True
    while change and len(p) > 4:
        change = False
        for k in range(len(p)):
            a, b, c = p[k - 1], p[k], p[(k + 1) % len(p)]
            l = math.dist(a, c) or 1
            if abs((c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])) / l < tol:
                p = p[:k] + p[k + 1:]
                change = True
                break
    return p


def polygone(nom, p, haut, bas=0):
    xs, zs = [a[0] for a in p], [a[1] for a in p]
    return {'nom': nom, 'min': [min(xs), bas, min(zs)], 'max': [max(xs), haut, max(zs)], 'polygone': [[round(a, 1) for a in q] for q in p]}


def main():
    d = json.load(open(sys.argv[1]))
    lots = {}
    obstacles = []
    for n, b in enumerate(d['b']):
        p = [tuple(q) for q in b['p'][:-1]]
        cx, cz = np.mean(p, 0)
        if b['n'] == 'Eglise' and abs(cx) < 110 and abs(cz) < 80:
            continue  # la cathédrale, modelée à part
        p = simplifier(p)
        if abs(aire(p)) < 12:
            continue
        if aire(p) < 0:
            p = p[::-1]
        h = min(max(b['h'], 3), 26)
        m = lots.setdefault(f"ville-{int((cx + 900) // 180)}", Modele())
        mur = MURS[n % 4]
        for a, c in zip(p, p[1:] + p[:1]):
            m.face([(a[0], 0, a[1]), (c[0], 0, c[1]), (c[0], h, c[1]), (a[0], h, a[1])][::-1], mur, 'uni')
        c = np.mean(p, 0)
        convexe = all((b2[0] - a2[0]) * (c2[1] - b2[1]) - (b2[1] - a2[1]) * (c2[0] - b2[0]) > -2 for a2, b2, c2 in zip(p, p[1:] + p[:1], p[2:] + p[:2]))
        monte = min(8, math.sqrt(aire(p)) * .42) if convexe and h > 6 else 0
        if monte:
            q = [tuple(c + (np.array(a) - c) * .38) for a in p]
            for a, b2, e, f in zip(p, p[1:] + p[:1], q[1:] + q[:1], q):
                m.face([(a[0], h, a[1]), (b2[0], h, b2[1]), (e[0], h + monte, e[1]), (f[0], h + monte, f[1])][::-1], TOIT, 'uni')
        else:
            q = p
        for t in oreilles(q):
            m.face([(a[0], h + monte, a[1]) for a in t][::-1], TOIT if monte else (.27, .24, .23), 'uni')
        obstacles.append(polygone(f'maison-{n}', p, round(h + monte * .5, 1)))
    sol = Modele()
    for x in range(-1400, 800, 200):
        for z in range(-900, 1100, 200):
            uv = [(a / 3, b / 3) for a, b in ((x, z), (x, z + 200), (x + 200, z + 200), (x + 200, z))]
            sol.face([(x, 0, z), (x, 0, z + 200), (x + 200, 0, z + 200), (x + 200, 0, z)], (.34, .41, .43), 'gres', uv)
    eau = Modele()
    for n, w in enumerate(d['w']):
        p = simplifier([tuple(q) for q in w[:-1]], 1.5)
        p = p if aire(p) > 0 else p[::-1]
        for t in oreilles(p):
            eau.face([(a[0], .04, a[1]) for a in t][::-1], (.10, .16, .15), 'uni')
        obstacles.append(polygone(f'eau-{n}', p, .3))
    total = 0
    for nom, m in [('sol', sol), ('eau', eau), *sorted(lots.items())]:
        m.ecrire(f'{ICI}/modeles/{nom}.glb')
        total += m.triangles()
    print('ville :', len(d['b']), 'bâtiments,', total, 'triangles')
    # La cathédrale, pour les pas et pour la caméra : ses grands volumes
    loc = lambda nom, pts, h, bas=0: obstacles.append(polygone(nom, [(monde(u, 0, v)[0], monde(u, 0, v)[2]) for u, v in pts], h, bas))
    rect = lambda u0, u1, v0, v1: [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
    loc('massif', rect(-18.9, FOND, -27, 24.6), 66)
    for v in (-22.0, -9.55, 6.8, 19.4):
        loc('contrefort', rect(AVANT - .2, -18.9, v - 1.7, v + 1.7), 60)
    loc('nef', rect(FOND, 58, -24, 20), 20)
    loc('transept', rect(41, 86, -36, 34.7), 20)
    loc('tour', [(TOUR_U + 8 * math.cos(i * math.pi / 4), TOUR_V + 8 * math.sin(i * math.pi / 4)) for i in range(8)], 104)
    # Points de vue au bord de l'eau : les plus dégagés d'une grille de 20 m (vue sur la tour et la façade calculée une fois), à la
    # distance demandée de la tour
    tx, _, tz = monde(TOUR_U, 0, TOUR_V)
    vers = lambda x, z: {'x': x, 'z': z, 'angle': round(math.atan2(tx - x, tz - z), 3)}
    vues = {'ponts': vers(-860, 90), 'quai': vers(230, 130)}
    face = lambda u, v: (lambda p: {'x': round(p[0], 1), 'z': round(p[2], 1), 'angle': round(math.pi / 2 + math.radians(28.95), 3)})(monde(u, 0, v))
    vues['parvis'] = face(-55, 1)
    vues['rue'] = face(-98, -2)
    json.dump({'obstacles': obstacles, 'vues': vues}, open(f'{ICI}/modeles/place.json', 'w'), separators=(',', ':'))


main()
