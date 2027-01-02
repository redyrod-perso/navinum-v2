"""
Passages couverts où l'on marche, sous les maisons (#864) : `couloirs` d'un passage de 1880.json. Sans Blender : lu par terrain.py (obstacles),
outils/blender/passages_couverts.py (dessin) et les tests ; `python3 outils/ign/passages.py <ville>` écrit src/scenes/<ville>/passages.json.

Un couloir : { de, a, largeur, haut, portes } : un rectangle droit de `de` à `a` ([x, z]), haut de `haut` m ; `portes` : les bouts (« de », « a ») qui
donnent sur l'air libre, rue ou cour. Ce bout est ramené sur le mur de la maison, percé d'une porte plus étroite que le couloir. Deux couloirs qui se
touchent communiquent. Les cours ne sont pas des couloirs : ce sont les vides que l'IGN laisse entre les maisons. `escaliers` : { x, z, rayon, haut }.

Lumière : calculée ici, par une formule (ciel vu par les portes, lanternes, rien derrière un angle), pas mesurée. Elle sert au dessin et à la clarté
des personnages.
"""
import json
import math
import os
import sys

PORTE_LARGE, PORTE_HAUTE, MUR = 1.5, 2.5, 0.35   # m : ouverture d'une porte, épaisseur du mur percé
DEHORS = 0.5                                     # m : la percée dépasse la façade, qui n'est pas toujours d'équerre
MORCEAU = 3.0                                    # m : longueur d'un morceau de plafond, qui suit la pente du sol
PAS_LANTERNES, HAUT_LANTERNE = 6.5, 2.1          # m
PAS_CLARTE = 1.0
SOMBRE = 0.07                                    # au fond d'un couloir, sans lanterne : jamais de noir pur


def dans(p, poly, marge=0.0):
    """Le point est-il dans le polygone convexe, à `marge` m près ?"""
    s = aire(poly)
    for (xa, za), (xb, zb) in zip(poly, poly[1:] + poly[:1]):
        d = ((xb - xa) * (p[1] - za) - (zb - za) * (p[0] - xa)) / (math.hypot(xb - xa, zb - za) or 1)
        if d * (1 if s > 0 else -1) < -marge:
            return False
    return True


def aire(poly):
    return sum(x0 * z1 - x1 * z0 for (x0, z0), (x1, z1) in zip(poly, poly[1:] + poly[:1])) / 2


def rectangle(de, u, t0, t1, demi):
    """Rectangle de t0 à t1 m le long de l'axe (`u`, unitaire, depuis `de`), de `demi` m de chaque côté."""
    return [[de[0] + u[0] * t - u[1] * v, de[1] + u[1] * t + u[0] * v] for t, v in ((t0, -demi), (t1, -demi), (t1, demi), (t0, demi))]


def sur_le_mur(p, u, batiments, portee=1.5):
    """Le point où l'axe (p, u) croise le mur de maison le plus proche de p."""
    mieux = None
    for b in batiments:
        e = b['emprise']
        if math.dist(e[0], p) > 120:
            continue
        for (xa, za), (xb, zb) in zip(e, e[1:] + e[:1]):
            ex, ez = xb - xa, zb - za
            det = u[0] * ez - u[1] * ex
            if abs(det) < 0.3 * math.hypot(ex, ez):
                continue
            t = ((xa - p[0]) * ez - (za - p[1]) * ex) / det
            s = ((xa - p[0]) * u[1] - (za - p[1]) * u[0]) / det
            if 0 <= s <= 1 and abs(t) < portee and (mieux is None or abs(t) < abs(mieux)):
                mieux = t
    if mieux is None:
        raise SystemExit(f'passage : aucun mur à percer près de {p}')
    return [p[0] + u[0] * mieux, p[1] + u[1] * mieux]


def se_touchent(v, o):
    """Deux vides communiquent-ils ? Un coin, ou un milieu de bout, de l'un est dans l'autre."""
    def bouts(a):
        return [[a['de'][k] + a['u'][k] * t for k in (0, 1)] for t in (a['t0'], a['t1'])]
    return any(dans(p, b['poly'], 0.001) for a, b in ((v, o), (o, v)) for p in bouts(a))


def lire(donnees):
    """Passages construits : [{ id, vides : [{ poly, haut, de, u, lg, demi, porte }], portes : [{ x, z, nx, nz }], lanternes, escaliers }]. `porte` d'un
    vide : 1 ou -1, le sens de l'axe qui sort à l'air libre ; (nx, nz) : vers dehors."""
    res = []
    for p in donnees.get('passages', []):
        if not p.get('couloirs'):
            continue
        vides, portes, lanternes = [], [], []
        for c in p['couloirs']:
            lg = math.dist(c['de'], c['a'])
            u = [(c['a'][k] - c['de'][k]) / lg for k in (0, 1)]
            bouts = {k: sur_le_mur(c[k], u, donnees['batiments']) if k in c.get('portes', []) else c[k] for k in ('de', 'a')}
            de, lg, demi = bouts['de'], math.dist(bouts['de'], bouts['a']), c['largeur'] / 2
            t0, t1 = (MUR if 'de' in c.get('portes', []) else 0), lg - (MUR if 'a' in c.get('portes', []) else 0)
            base = {'de': de, 'u': u, 'couloir': c}
            vides.append({**base, 'poly': rectangle(de, u, t0, t1, demi), 't0': t0, 't1': t1, 'demi': demi, 'haut': c['haut'], 'porte': 0})
            for k, sens, a, b in (('de', -1, 0, MUR), ('a', 1, lg - MUR, lg)):
                if k in c.get('portes', []):
                    vides.append({**base, 'poly': rectangle(de, u, a, b, PORTE_LARGE / 2), 't0': a, 't1': b, 'demi': PORTE_LARGE / 2, 'haut': PORTE_HAUTE, 'porte': sens})
                    portes.append({'x': bouts[k][0], 'z': bouts[k][1], 'nx': u[0] * sens, 'nz': u[1] * sens})
            n = max(1, round((t1 - t0) / PAS_LANTERNES)) if t1 - t0 > 2 else 0
            for k in range(n):                     # sur un mur puis sur l'autre
                t, v = t0 + (t1 - t0) * (k + 0.5) / n, (demi - 0.14) * (1 if k % 2 else -1)
                lanternes.append([de[0] + u[0] * t - u[1] * v, HAUT_LANTERNE, de[1] + u[1] * t + u[0] * v])
        for c in p['couloirs']:                    # 3 cm d'écart feraient une cloison
            ici = [v for v in vides if v['couloir'] is c]
            if len(c.get('portes', [])) < 2 and not any(se_touchent(v, o) for v in ici for o in vides if o['couloir'] is not c):
                raise SystemExit(f"passage {p['id']} : le couloir qui part de {c['de']} ne débouche pas dans un autre")
        res.append({'id': p['id'], 'vides': vides, 'portes': portes, 'lanternes': lanternes, 'escaliers': p.get('escaliers', []), 'galeries': p.get('galeries', [])})
    return res


# ---------- maisons percées ----------

def trianguler(poly):
    """Triangles (sens direct) d'un polygone simple, par découpe d'oreilles."""
    pts = [tuple(p) for k, p in enumerate(poly) if tuple(p) != tuple(poly[k - 1])]
    if aire(pts) < 0:
        pts.reverse()
    res = []
    while len(pts) > 3:
        for k in range(len(pts)):
            a, b, c = pts[k - 1], pts[k], pts[(k + 1) % len(pts)]
            s = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
            if s <= 1e-9:
                if abs(s) <= 1e-9:                 # trois points alignés
                    del pts[k]
                    break
                continue
            if any(q not in (a, b, c) and dans(q, [a, b, c]) for q in pts):
                continue
            res.append([a, b, c])
            del pts[k]
            break
        else:
            raise ValueError('emprise qui se croise')
    return res + ([pts] if aire(pts) > 1e-9 else [])


def couper(poly, a, b):
    """(gauche, droite) du polygone convexe de part et d'autre de la droite (a, b) ; None pour un côté vide."""
    d = [(b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (x - a[0]) for x, z in poly]
    res = []
    for s in (1, -1):
        m = []
        for k, (p, e) in enumerate(zip(poly, d)):
            q, f = poly[(k + 1) % len(poly)], d[(k + 1) % len(poly)]
            if e * s >= 0:
                m.append(p)
            if e * f < 0:
                m.append((p[0] + (q[0] - p[0]) * e / (e - f), p[1] + (q[1] - p[1]) * e / (e - f)))
        res.append(m if len(m) >= 3 and abs(aire(m)) > 0.01 else None)
    return res


def retrancher(morceaux, trou):
    """Morceaux convexes, sans le trou convexe (d'aire positive)."""
    res = []
    for m in morceaux:
        for a, b in zip(trou, trou[1:] + trou[:1]):
            dedans, dehors = couper(m, a, b)
            if dehors:
                res.append(dehors)
            m = dedans
            if not m:
                break
    return res


def trous(passages):
    """Emprises à ôter des maisons : les couloirs, et leurs portes prolongées jusque dehors."""
    res = []
    for p in passages:
        for v in p['vides']:
            t0, t1 = v['t0'] - (DEHORS if v['porte'] < 0 else 0), v['t1'] + (DEHORS if v['porte'] > 0 else 0)
            r = rectangle(v['de'], v['u'], t0, t1, v['demi'])
            res.append(r if aire(r) > 0 else r[::-1])
    return res


def touche(a, b):
    return all(min(p[k] for p in a) < max(p[k] for p in b) and min(p[k] for p in b) < max(p[k] for p in a) for k in (0, 1))


def percer(emprise, ouvertures):
    """Morceaux convexes d'une maison traversée par un passage, ou None s'il ne la touche pas."""
    utiles = [t for t in ouvertures if touche(emprise, t)]
    if not utiles:
        return None
    entiers = morceaux = trianguler(emprise)
    for t in utiles:
        morceaux = retrancher(morceaux, t)
    return None if abs(sum(map(aire, entiers)) - sum(map(aire, morceaux))) < 0.01 else morceaux


def plafonds(passages):
    """[(emprise, dessous)] : ce qui est au-dessus des couloirs, par morceaux courts."""
    res = []
    for p in passages:
        for v in p['vides']:
            n = max(1, math.ceil((v['t1'] - v['t0']) / MORCEAU))
            pas = (v['t1'] - v['t0']) / n
            res += [(rectangle(v['de'], v['u'], v['t0'] + pas * k, v['t0'] + pas * (k + 1), v['demi']), v['haut']) for k in range(n)]
    return res


# ---------- lumière ----------

def voit(p, q, vides):
    """Rien entre deux points ({x, z}) d'un passage : tout le trajet reste dans ses couloirs."""
    n = max(2, math.ceil(math.dist(p, q) / 0.3))
    return all(any(dans((p[0] + (q[0] - p[0]) * k / n, p[1] + (q[1] - p[1]) * k / n), v['poly'], 0.02) for v in vides) for k in range(n + 1))


def lumiere(passage, p, n):
    """(ciel, lanternes) reçus en p (x, hauteur depuis le sol, z) par une face tournée vers n."""
    vides, ciel, feu = passage['vides'], 0.0, 0.0
    ici = (p[0] + n[0] * 0.06, p[2] + n[2] * 0.06)
    for o in passage['portes']:
        d = (o['x'] - o['nx'] * 0.05 - p[0], PORTE_HAUTE / 2 - p[1], o['z'] - o['nz'] * 0.05 - p[2])
        r2 = sum(c * c for c in d)
        if r2 > 400 or not voit(ici, (p[0] + d[0], p[2] + d[2]), vides):
            continue
        r = math.sqrt(r2) or 1e-6
        face = max(0.0, (d[0] * o['nx'] + d[2] * o['nz']) / r)
        vue = max(0.0, sum(a * b for a, b in zip(d, n)) / r)
        part = PORTE_LARGE * PORTE_HAUTE * face / (math.pi * r2 + PORTE_LARGE * PORTE_HAUTE)
        ciel += part * (0.35 + 0.65 * vue)         # la première part : ce que les murs voisins renvoient
    for x, y, z in passage['lanternes']:
        d = (x - p[0], y - p[1], z - p[2])
        r2 = sum(c * c for c in d)
        if r2 > 100 or not voit(ici, (x, z), vides):
            continue
        feu += max(0.0, 0.25 + 0.75 * sum(a * b for a, b in zip(d, n)) / (math.sqrt(r2) or 1e-6)) * 0.75 / (r2 + 0.6)
    return ciel, feu


def clarte(ciel):
    return min(1.0, max(SOMBRE, (ciel / 0.3) ** 0.7))


def clartes(passages):
    """[x, z, clarté de 0 à 1] à mi-corps, tous les PAS_CLARTE m au milieu des couloirs, lanternes comprises."""
    res = []
    for p in passages:
        for v in p['vides']:
            n = max(1, round((v['t1'] - v['t0']) / PAS_CLARTE))
            for k in range(n):
                t = v['t0'] + (v['t1'] - v['t0']) * (k + 0.5) / n
                x, z = v['de'][0] + v['u'][0] * t, v['de'][1] + v['u'][1] * t
                vus = [lumiere(p, (x, 1.1, z), d) for d in ((1, 0, 0), (-1, 0, 0), (0, 0, 1), (0, 0, -1), (0, 1, 0))]
                c = clarte(sum(a for a, _ in vus) / 5) + 4 * sum(b for _, b in vus) / 5
                res.append([round(x, 1), round(z, 1), round(min(1.0, c), 2)])
    return res


def selon_le_relief(relief, poly):
    """Le polygone convexe, coupé le long des cases du relief et de leurs diagonales : posé à plat sur chacune, il ne laisse rien percer."""
    morceaux, cote = [poly], relief['pas']
    for a, b in ((1, 0), (0, 1), (1, 1), (1, -1)):         # a·x + b·z = un multiple du pas
        rangs = [(a * (x - relief['x0']) + b * (z - relief['z0'])) / cote for x, z in poly]
        for k in range(math.ceil(min(rangs)), math.floor(max(rangs)) + 1):
            p = (relief['x0'] + (k * cote if a else 0), relief['z0'] + (0 if a else k * cote))
            morceaux = [m for poly_ in morceaux for m in couper(poly_, p, (p[0] - b, p[1] + a)) if m]
    return morceaux


def scene(donnees):
    """Ce que le jeu lit : { passages : [{ id, emprise, haut }], clarte }."""
    passages = lire(donnees)
    return {'description': "Écrit par outils/ign/passages.py d'après outils/ign/<ville>/1880.json : ne pas modifier à la main. `passages` : couloirs sous les maisons ; "
                           "`clarte` : [x, z, clarté] au milieu des couloirs.",
            'passages': [{'id': p['id'], 'emprise': [[round(c, 2) for c in q] for q in v['poly']], 'haut': v['haut']} for p in passages for v in p['vides']],
            'clarte': clartes(passages)}


def principal():
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import terrain
    import villes
    ville = villes.choisir(sys.argv[1]) or villes.courante()
    chemin = os.path.join(terrain.JEU, 'src', 'scenes', ville['nom'], 'passages.json')
    res = scene(terrain.charger()[0])
    with open(chemin, 'w', encoding='utf-8') as f:
        f.write(json.dumps(res, ensure_ascii=False, separators=(',', ':')) + '\n')
    print(f"{len(res['passages'])} morceaux de couloirs, {len(res['clarte'])} clartés → {os.path.relpath(chemin, terrain.JEU)}")


if __name__ == '__main__':
    principal()
