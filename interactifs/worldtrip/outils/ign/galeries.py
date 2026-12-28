"""
Galeries à arcades au pied des maisons d'une rue (#722) : le rez-de-chaussée recule sous l'étage, une rangée de piliers porte la façade.
Géométrie plane seulement, Python pur ; appelé par retouches.py. Le dessin est dans outils/blender/monuments/galerie_arcades.py.

Règle `galerie` d'un monument de 1880.json (rien d'autre à y écrire : ni `retirer`, ni `pieces`, ni `voutes`) :
    { rue: nom d'aujourd'hui (voies.json), cotes: ['ouest', 'est', 'nord', 'sud'], zone?: polygone, profondeur, travee, creux?: true }
- maisons prises : celles de l'IGN qui ont une façade (LONGUEUR m au moins) le long de la rue, du côté voulu, et HAUTEUR m de haut ;
- `profondeur` : recul du rez-de-chaussée (m) ; `travee` : largeur visée d'une arcade (m), un nombre entier par façade ;
- `creux: true` : décor seulement, les maisons gardent leur emprise pour la marche ; sinon on marche dessous : un obstacle par pilier et une
  voûte (qui n'arrête que la caméra) par maison.
Une maison dont les murs mitoyens ne permettent pas ce recul reste telle quelle.
"""
import math

PLAFOND = 3.9         # m : plafond de la galerie, depuis le sol de la façade
PILE = 0.8            # m : largeur d'un pilier, au moins
EPAISSEUR = 0.7       # m : épaisseur du mur des arcades
DEMI_MAX = 1.4        # m : demi-largeur d'une arcade, au plus (plein cintre sous le plafond)
LONGUEUR = 2.4
HAUTEUR = 8.0
PORTEE = 9.0          # m : distance de l'axe de la rue à une façade, au plus
COTES = {'est': (1, 0), 'ouest': (-1, 0), 'sud': (0, 1), 'nord': (0, -1)}


def aire(poly):
    return sum(x0 * z1 - x1 * z0 for (x0, z0), (x1, z1) in zip(poly, poly[1:] + poly[:1])) / 2


def dans(x, z, poly):
    c = False
    for (xi, zi), (xj, zj) in zip(poly, poly[-1:] + poly[:-1]):
        if (zi > z) != (zj > z) and x < (xj - xi) * (z - zi) / (zj - zi) + xi:
            c = not c
    return c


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


def sur_la_rue(p, q, axes, regle):
    """Le mur p-q (dehors à gauche du sens de parcours, aire négative) est-il une façade de la rue, du côté voulu ?"""
    lg = math.dist(p, q)
    if lg < LONGUEUR:
        return False
    x, z = (p[0] + q[0]) / 2, (p[1] + q[1]) / 2
    if 'zone' in regle and not dans(x, z, regle['zone']):
        return False
    nx, nz = -(q[1] - p[1]) / lg, (q[0] - p[0]) / lg      # vers le dehors
    for a, b in axes:
        l2 = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2
        t = max(0.0, min(1.0, ((x - a[0]) * (b[0] - a[0]) + (z - a[1]) * (b[1] - a[1])) / l2)) if l2 else 0.0
        dx, dz = a[0] + t * (b[0] - a[0]) - x, a[1] + t * (b[1] - a[1]) - z
        d = math.hypot(dx, dz)
        if 0.5 < d < PORTEE and (dx * nx + dz * nz) / d > 0.9 \
                and any(-(dx * COTES[c][0] + dz * COTES[c][1]) / d > 0.6 for c in regle['cotes']):
            return True
    return False


def croisement(p, d, q, e):
    """Point où la droite (p, direction d) coupe la droite (q, direction e), et sa position sur la seconde ; None si parallèles."""
    det = d[0] * e[1] - d[1] * e[0]
    if abs(det) < 1e-6:
        return None
    t = ((q[0] - p[0]) * d[1] - (q[1] - p[1]) * d[0]) / det
    return (q[0] + e[0] * t, q[1] + e[1] * t), t


def reculer(poly, i, n, profondeur):
    """Ligne du fond de la galerie derrière les `n` façades qui commencent au point i, et emprise du rez-de-chaussée ; None si impossible."""
    k = len(poly)
    face = [poly[(i + j) % k] for j in range(n + 1)]
    lignes = []
    for p, q in zip(face, face[1:]):
        lg = math.dist(p, q)
        d = ((q[0] - p[0]) / lg, (q[1] - p[1]) / lg)
        lignes.append(((p[0] + d[1] * profondeur, p[1] - d[0] * profondeur), d))
    reste = [poly[(i + n + j) % k] for j in range(k - n + 1)]   # du bout de la façade à son début, par l'arrière

    def couper(ligne, chemin):
        """Premier mur du chemin que coupe la ligne : point, et ce qui reste du chemin après lui."""
        for j, (p, q) in enumerate(zip(chemin, chemin[1:])):
            c = croisement(*ligne, p, (q[0] - p[0], q[1] - p[1]))
            if c and 0 <= c[1] <= 1:
                return c[0], chemin[j + 1:]
        return None, None
    fin, reste = couper(lignes[-1], reste)
    if not fin or len(reste) < 2:
        return None
    debut, reste = couper(lignes[0], [fin] + reste if len(reste) < 2 else reste[::-1])
    if not debut or len(reste) < 1:
        return None
    fond = [debut]
    for a, b in zip(lignes, lignes[1:]):
        c = croisement(*a, *b)
        if not c:
            return None
        fond.append(c[0])
    fond.append(fin)
    # Un mur mitoyen très de biais ferait un fond bien plus long ou plus court que la façade
    if any(not 0.5 < math.dist(a, b) / math.dist(p, q) < 1.6 for a, b, p, q in zip(fond, fond[1:], face, face[1:])):
        return None
    sol = fond + reste[::-1]
    return (face, fond, sol) if aire(sol) < -8 else None


def arcades(p, q, travee):
    """Arcades d'une façade p-q : [(milieu, demi-largeur)] en mètres depuis p."""
    lg = math.dist(p, q)
    n = max(1, round(lg / travee))
    demi = min(DEMI_MAX, (lg / n - PILE) / 2)
    return [(lg * (j + 0.5) / n, demi) for j in range(n)]


def piliers(p, q, travee):
    """Emprises des piliers de la façade p-q, demi-piliers des bouts compris (aire négative)."""
    lg = math.dist(p, q)
    ux, uz = (q[0] - p[0]) / lg, (q[1] - p[1]) / lg
    bords = [0.0] + [v for u, demi in arcades(p, q, travee) for v in (u - demi, u + demi)] + [lg]
    res = []
    for a, b in zip(bords[::2], bords[1::2]):
        res.append([[round(p[0] + ux * u + uz * e, 2), round(p[1] + uz * u - ux * e, 2)] for u, e in ((a, 0), (b, 0), (b, EPAISSEUR), (a, EPAISSEUR))])
    return res


def poser(batiments, voies, monument):
    """Galeries de la rue sur les maisons : (bâtiments, monument complété de `maisons`, `pieces` et `voutes`)."""
    regle = monument['galerie']
    axes = [s for v in voies if v['nom'] == regle['rue'] for ligne in v['lignes'] for s in zip(ligne, ligne[1:])]
    if not axes:
        raise ValueError(f"{monument['id']} : rue inconnue, {regle['rue']}")
    x0, x1 = min(p[0] for s in axes for p in s) - 40, max(p[0] for s in axes for p in s) + 40
    z0, z1 = min(p[1] for s in axes for p in s) - 40, max(p[1] for s in axes for p in s) + 40
    res, maisons, pieces, voutes = [], [], [], []
    for b in batiments:
        res.append(b)
        if b.get('monument') or b.get('galerie') or len(b['emprise']) < 3 or (b.get('hauteur') or 0) < HAUTEUR \
                or not any(x0 < x < x1 and z0 < z < z1 for x, z in b['emprise']):
            continue
        poly = simplifier(b['emprise'])
        if aire(poly) > 0:
            poly = poly[::-1]
        k = len(poly)
        faces = [sur_la_rue(poly[j], poly[(j + 1) % k], axes, regle) for j in range(k)]
        if not any(faces) or all(faces):
            continue
        i = next(j for j in range(k) if faces[j] and not faces[j - 1])
        n = next(j for j in range(1, k) if not faces[(i + j) % k])
        r = reculer(poly, i, n, regle['profondeur'])
        if not r:
            continue
        face, fond, sol = ([[round(x, 2), round(z, 2)] for x, z in ligne] for ligne in r)
        nom = f"{monument['id']}-{len(maisons) + 1}"
        ouverte = not regle.get('creux')
        res[-1] = dict(b, emprise=[list(p) for p in poly], galerie={'face': face, 'sol': sol, 'ouverte': ouverte})
        maisons.append({'face': face, 'fond': fond, 'graine': len(maisons)})
        if ouverte:
            for j, (p, q) in enumerate(zip(face, face[1:])):
                pieces += [{'id': f'{nom}-pilier-{j}-{m}', 'emprise': e, 'hauteur': PLAFOND} for m, e in enumerate(piliers(p, q, regle['travee']))]
                voutes.append({'id': f'{nom}-{j}', 'emprise': [p, q, fond[j + 1], fond[j]], 'dessous': PLAFOND, 'hauteur': b['hauteur']})
    return res, dict(monument, maisons=maisons, pieces=pieces, voutes=voutes)
