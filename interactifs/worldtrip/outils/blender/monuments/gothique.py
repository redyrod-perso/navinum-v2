"""
Éléments d'architecture gothique partagés par les monuments faits à la main (#554), au-dessus de formes.py et
d'ordonnance.py : contreforts à ressauts, pinacles à crochets, fenêtres à remplages, archivoltes, gâbles, flèches ajourées,
galeries, roses, arcs-boutants.

Python pur (pas de bpy), mêmes conventions que formes.py. Les remplages, les jours d'une flèche et les quadrilobes d'une
galerie sont des textures de 128 px, pas de la géométrie : une flèche de 60 m tient en quelques centaines de faces.
"""
import math

import formes as f
import ordonnance as o
from formes import MOTIF

NOIR = (70, 68, 66)
CLAIR = (262, 260, 254)


# ---------- textures (y depuis le haut) ----------

def _lobes(dx, dy, r, n=4, tour=0.0):
    """Vrai si (dx, dy) est dans un jour à n lobes de rayon hors tout r."""
    if math.hypot(dx, dy) < r * 0.45:
        return True
    return any(math.hypot(dx - r * 0.52 * math.cos(tour + 2 * math.pi * k / n), dy - r * 0.52 * math.sin(tour + 2 * math.pi * k / n)) < r * 0.46
               for k in range(n))


def dessin_ajours(x, y):
    """Un pan de flèche, un étage : deux nervures sur les bords, une assise, un quadrilobe ouvert dans son cercle."""
    if x < 9 or x > 118:
        return CLAIR
    if y < 5 or 60 < y < 64:
        return (214, 206, 190)
    dx, dy = x - 63.5, y - 66
    if _lobes(dx, dy, 34):
        return NOIR
    if math.hypot(dx, dy) < 40:
        return CLAIR
    return (240, 235, 222)


def dessin_quadrilobes(x, y):
    """Galerie ajourée, un quadrilobe tous les 1 m sur la hauteur de la galerie (moitié du motif)."""
    v = y % 64
    if v < 9 or v > 55:
        return CLAIR if v < 7 or v > 57 else (190, 182, 166)
    dx, dy = x % 64 - 31.5, v - 32
    if _lobes(dx, dy, 23):
        return (112, 106, 98)
    return (250, 246, 236)


def _dans_lancette(x, y, x0, x1, naissance, bas):
    """Vrai dans une lancette en arc brisé de x0 à x1 (px), de la naissance (y) au bas."""
    if not x0 <= x <= x1 or y > bas:
        return False
    if y >= naissance:
        return True
    large = x1 - x0  # arc en tiers point : centres sur les naissances
    return math.hypot(x - x0, y - naissance) <= large and math.hypot(x - x1, y - naissance) <= large


def dessin_verriere(x, y):
    """Fenêtre entière (une image) : quatre formes sous deux arcs, une rose à lobes en tête, vitres sombres à plombs."""
    if any(_dans_lancette(x, y, a, a + 24, 64, 124) for a in (6, 35, 69, 98)) or _lobes(x - 64, y - 27, 19, 6) or \
            any(_lobes(x - a, y - 49, 7, 3) for a in (32.5, 95.5)):
        if y % 13 == 0:
            return (58, 60, 64)
        teinte = f._bruit(x // 6, y // 13, 31)
        return (int(66 + 34 * teinte), int(72 + 26 * f._bruit(x // 6, y // 13, 32)), int(88 + 34 * teinte))
    return (246, 241, 228)


def dessin_abat_sons(x, y):
    """Baie de clocher (une image) : deux lancettes sous un trilobe, lames d'abat-sons dans l'ombre."""
    if _dans_lancette(x, y, 9, 57, 58, 125) or _dans_lancette(x, y, 71, 119, 58, 125):
        return (104, 98, 90) if y % 12 < 4 else (48, 46, 45)
    if _lobes(x - 64, y - 24, 15, 3, math.pi / 6):
        return (48, 46, 45)
    return (248, 243, 230)


def dessin_rose(x, y):
    """Rose rayonnante (une image, à poser sur un disque) : douze pétales, deux couronnes de lobes."""
    dx, dy = x - 63.5, y - 63.5
    r, t = math.hypot(dx, dy), math.atan2(dy, dx)
    if r > 58 or r < 4:
        return CLAIR
    part = (t / (2 * math.pi) * 12) % 1 - 0.5
    verre = (74, 80, 96)
    if r < 12:
        return verre
    if 16 < r < 38:
        return verre if abs(part) < 0.36 * min(1.0, (r - 12) / 14) else (246, 241, 228)
    k = math.floor(t / (2 * math.pi) * 12) + 0.5
    a = 2 * math.pi * k / 12
    if math.hypot(dx - 47 * math.cos(a), dy - 47 * math.sin(a)) < 8.5:
        return verre
    return (246, 241, 228)


# ---------- outils ----------

def pan(a, matiere, couleur, pts, dehors, uv=None):
    """Polygone plan tourné vers la direction `dehors` (x, y, z), quel que soit l'ordre des sommets ; coordonnées de
    texture dans son plan (horizontale, plus grande pente) si `uv` n'est pas donné."""
    n = [0.0, 0.0, 0.0]
    for p, q in zip(pts, pts[1:] + pts[:1]):
        n[0] += (p[1] - q[1]) * (p[2] + q[2])
        n[1] += (p[2] - q[2]) * (p[0] + q[0])
        n[2] += (p[0] - q[0]) * (p[1] + q[1])
    lg = math.sqrt(sum(c * c for c in n))
    if lg < 1e-9:
        return
    n = [c / lg for c in n]
    if uv is None:
        h = math.hypot(n[0], n[2])
        t = (n[2] / h, 0.0, -n[0] / h) if h > 1e-6 else (1.0, 0.0, 0.0)
        m = (n[1] * t[2] - n[2] * t[1], n[2] * t[0] - n[0] * t[2], n[0] * t[1] - n[1] * t[0])
        uv = [(sum(c * d for c, d in zip(p, t)) / MOTIF, sum(c * d for c, d in zip(p, m)) / MOTIF) for p in pts]
    if sum(c * d for c, d in zip(n, dehors)) < 0:
        pts, uv = pts[::-1], uv[::-1]
    a.ajouter(matiere, couleur, list(pts), [tuple(range(len(pts)))], [list(uv)])


def ombrer(couleur, k):
    return tuple(c * k for c in couleur[:3]) + (1.0,)


def anneau(cx, cz, r, cotes, tour=0.0):
    """Sommets d'un polygone régulier, orienté ; `tour` : angle (radians) du premier sommet."""
    return f.orienter([(cx + r * math.cos(tour + 2 * math.pi * i / cotes), cz + r * math.sin(tour + 2 * math.pi * i / cotes))
                       for i in range(cotes)])


def tronc(a, matiere, couleur, bas, y0, haut, y1):
    """Pans entre deux polygones orientés semblables."""
    cx, cz = f.centre(bas)
    n = len(bas)
    for i in range(n):
        j = (i + 1) % n
        mx, mz = (bas[i][0] + bas[j][0]) / 2 - cx, (bas[i][1] + bas[j][1]) / 2 - cz
        pan(a, matiere, couleur, [(bas[i][0], y0, bas[i][1]), (bas[j][0], y0, bas[j][1]),
                                  (haut[j][0], y1, haut[j][1]), (haut[i][0], y1, haut[i][1])], (mx, 0.2, mz))


# ---------- éléments ----------

def crochet(a, couleur, x, y, z, dx, dz, t):
    """Feuille recourbée sur une arête, tournée vers (dx, dz) : une pointe de trois faces."""
    px, pz = -dz, dx
    base = [(x + px * t * 0.45, y, z + pz * t * 0.45), (x - px * t * 0.45, y, z - pz * t * 0.45), (x, y + t * 0.9, z)]
    bout = (x + dx * t, y + t * 0.75, z + dz * t)
    pan(a, 'couleurs', couleur, [base[0], base[1], bout], (dx, -1, dz))
    pan(a, 'couleurs', couleur, [base[1], base[2], bout], (-px, 0.6, -pz))
    pan(a, 'couleurs', couleur, [base[2], base[0], bout], (px, 0.6, pz))


def fleuron(a, couleur, x, y, z, t):
    """Bouquet au sommet : un bouton entre deux pointes."""
    o.revolution(a, 'couleurs', couleur, x, z, [(t * 0.16, y - t * 0.6), (t * 0.5, y), (t * 0.16, y + t * 0.35), (0.0, y + t)], 4)


def pinacle(a, couleur, x, z, y0, cote, fut, haut, angle=0.0, crochets=3):
    """Pinacle : fût carré de `fut` m, quatre gâbles, flèche à crochets jusqu'à y0 + `haut`, fleuron. Allégé : fût et flèche."""
    base = f.rectangle(x, z, cote, cote, angle)
    f.prisme(a, 'couleurs', couleur, base, y0, y0 + fut, couvrir=False)
    y1, y2 = y0 + fut, y0 + haut
    f.cone(a, 'couleurs', couleur, base if not a.detail else f.decaler(base, -cote * 0.08), y1, (x, y2, z))
    if not a.detail:
        return
    s = [(px, y0, pz) for px, pz in base] + [(x, y0 - cote * 1.1, z)]   # cul-de-lampe, visible quand le pinacle déborde du mur
    a.ajouter('couleurs', ombrer(couleur, 0.85), s, [((i + 1) % 4, i, 4) for i in range(4)], None)
    for p, q in zip(base, base[1:] + base[:1]):
        face = o.Face(a, p, q)
        face.poly(ombrer(couleur, 0.62), [(cote * 0.2, y0 + fut * 0.12), (cote * 0.8, y0 + fut * 0.12), (cote * 0.8, y1 - cote * 0.3),
                                          (cote / 2, y1 + cote * 0.1), (cote * 0.2, y1 - cote * 0.3)], 0.02)
        face.poly(couleur, [(-0.05, y1 - 0.05), (cote + 0.05, y1 - 0.05), (cote / 2, y1 + cote * 0.95)], 0.05)
    for sx, sz in base:
        dx, dz = sx - x, sz - z
        lg = math.hypot(dx, dz)
        for k in range(crochets):
            t = (k + 0.8) / (crochets + 0.6)
            r = 0.92 * (1 - t)
            crochet(a, couleur, x + dx * r, y1 + (y2 - y1) * t, z + dz * r, dx / lg, dz / lg, cote * 0.3)
    fleuron(a, couleur, x, y2, z, cote * 0.42)


def contrefort(a, couleur, x, z, dx, dz, large, etages, matiere='taille', depuis=0.0):
    """Contrefort à ressauts contre un mur, au point (x, z), vers (dx, dz) unitaire. `etages` : [(bas, haut, saillie), …] de
    bas en haut ; un glacis (pente) rattrape chaque ressaut, le dernier finit en glacis jusqu'au mur."""
    px, pz = -dz, dx

    def pt(e, y, s):
        return x + dx * e + px * s * large / 2, y, z + dz * e + pz * s * large / 2
    chaine = []
    for k, (bas, haut, saillie) in enumerate(etages):
        suite = etages[k + 1][2] if k + 1 < len(etages) else depuis
        fin = etages[k + 1][0] if k + 1 < len(etages) else haut + (saillie - depuis) * 1.2
        chaine += [((saillie, bas), (saillie, haut)), ((saillie, haut), (suite, fin))]
    for (e0, y0), (e1, y1) in chaine:
        if abs(e0 - e1) < 1e-6 and abs(y0 - y1) < 1e-6:
            continue
        pan(a, matiere, couleur, [pt(e0, y0, -1), pt(e0, y0, 1), pt(e1, y1, 1), pt(e1, y1, -1)], (dx, 0.3 if e0 != e1 else 0, dz))
        if y1 - y0 < 1e-6:
            continue
        for s in (-1, 1):
            cote = [pt(depuis, y0, s), pt(e0, y0, s), pt(e1, y1, s)] + ([pt(depuis, y1, s)] if e1 > depuis + 1e-6 else [])
            pan(a, matiere, couleur, cote, (px * s, 0, pz * s))


def contour_brise(u, demi, y0, naissance, montee, cotes=5):
    """Contour d'une baie en arc brisé, en (u, y), sens trigonométrique."""
    arc = o.arc_brise(demi, montee, cotes)
    return [(u - demi, y0), (u + demi, y0)] + [(u + x, naissance + y) for x, y in arc] + \
        [(u - x, naissance + y) for x, y in arc[:-1][::-1]]


def baie(face, couleur, u, demi, y0, naissance, montee=None, matiere='verriere', e=0.05, cadre=0.28, unie='#4b4d52'):
    """Fenêtre en arc brisé : encadrement en saillie, remplage et vitres (texture `matiere`, une image) ; allégé : unie."""
    montee = montee or demi * 1.5
    a = face.a
    if cadre:
        face.poly(ombrer(couleur, 0.88), contour_brise(u, demi + cadre, y0 - cadre * 0.6, naissance, montee + cadre * 1.2), e)
    points = contour_brise(u, demi, y0, naissance, montee)
    haut = naissance + montee
    if matiere is None or not a.detail:
        face.poly(a.rgb(unie), points, e + 0.04)
        return
    s = [face.pt(v, y, e + 0.04) for v, y in points]
    a.ajouter(matiere, (1.0, 1.0, 1.0, 1.0), s, [tuple(range(len(s)))],
              [[((v - u + demi) / (2 * demi), (y - y0) / (haut - y0)) for v, y in points]])


def rose(face, couleur, u, y, r, e=0.06):
    """Rose dans son cercle mouluré."""
    a = face.a
    tour = [(math.cos(2 * math.pi * k / 20), math.sin(2 * math.pi * k / 20)) for k in range(20)]
    face.poly(ombrer(couleur, 0.85), [(u + (r + 0.45) * c, y + (r + 0.45) * s) for c, s in tour], e)
    if not a.detail:
        face.poly(a.rgb('#6d6b66'), [(u + r * c, y + r * s) for c, s in tour], e + 0.04)
        return
    a.ajouter('rose', (1.0, 1.0, 1.0, 1.0), [face.pt(u + r * c, y + r * s, e + 0.04) for c, s in tour], [tuple(range(20))],
              [[(0.5 + c / 2, 0.5 + s / 2) for c, s in tour]])


def archivolte(face, couleur, u, demi, y0, naissance, montee, rangs=3, pas=0.4, e=0.06, saillie=0.09, cotes=5):
    """Rouleaux d'un portail en arc brisé, de plus en plus larges et saillants, avec leurs piédroits depuis y0."""
    for r in range(rangs):
        d0, d1 = demi + pas * r, demi + pas * (r + 1)
        teinte = couleur if r % 2 == 0 else ombrer(couleur, 0.72)
        arcs = [[(d, y0)] + [(x, naissance + y) for x, y in o.arc_brise(d, montee * d / demi, cotes)] for d in (d0, d1)]
        for s in (-1, 1):
            for (xa, ya), (xb, yb), (xc, yc), (xd, yd) in zip(arcs[0], arcs[1], arcs[1][1:], arcs[0][1:]):
                pts = [(u + s * xa, ya), (u + s * xb, yb), (u + s * xc, yc), (u + s * xd, yd)]
                face.poly(teinte, pts if s > 0 else pts[::-1], e + saillie * r)


def gable(face, couleur, u, demi, y, haut, e=0.3, epais=0.35, depuis=0.0, plein=True):
    """Gâble : rampants moulurés à crochets, fleuron ; `plein` : tympan de pierre et trèfle."""
    a = face.a
    if plein:
        face.poly(ombrer(couleur, 0.9), [(u - demi, y), (u + demi, y), (u, y + haut)], e - 0.06)
    lg = math.hypot(demi, haut)
    dy = epais * lg / demi
    for s in (-1, 1):
        avant = [(u + s * demi, y), (u, y + haut), (u, y + haut - dy), (u + s * (demi - epais * lg / haut), y)]
        face.poly(couleur, avant if s > 0 else avant[::-1], e)
        nx, nz = face.nx * 0 + face.ux * s, face.uz * s
        pan(a, 'couleurs', couleur, [face.pt(u + s * demi, y, depuis), face.pt(u + s * demi, y, e), face.pt(u, y + haut, e), face.pt(u, y + haut, depuis)],
            (nx, demi / haut + 0.1, nz))
        if a.detail:
            for k in range(1, 5):
                x, y_, z = face.pt(u + s * demi * (1 - k / 5), y + haut * k / 5, e / 2)
                crochet(a, couleur, x, y_, z, face.ux * s, face.uz * s, max(0.18, demi * 0.11))
    if a.detail:
        if plein:
            face.poly(ombrer(couleur, 0.5), [(u + demi * 0.2 * math.cos(math.pi * k / 4), y + haut * 0.36 + demi * 0.2 * math.sin(math.pi * k / 4))
                                             for k in range(8)], e - 0.03)
        x, y_, z = face.pt(u, y + haut, e / 2)
        fleuron(a, couleur, x, y_ + demi * 0.15, z, demi * 0.3)


def galerie(a, couleur, poly, y, haut=1.1, epais=0.3):
    """Galerie ajourée (quadrilobes dessinés) sur le tour du polygone."""
    o.balustrade(a, couleur, poly, y, haut, epais, 'quadrilobes')


def fleche(a, couleur, cx, cz, r, y0, y1, cotes=8, tour=0.0, etages=10, crochets=22, taille=0.34, matiere='ajours', fin=0.05):
    """Flèche de pierre à `cotes` pans : étages de plus en plus petits, un jour dessiné par pan et par étage, crochets sur les
    arêtes. `r` : rayon de la base, `fin` : rayon au sommet (part de r)."""
    if not a.detail:
        tronc(a, 'couleurs', couleur, anneau(cx, cz, r, cotes, tour), y0, anneau(cx, cz, r * fin, cotes, tour), y1)
        return
    q = (fin + 0.12) ** (1 / etages)  # hauteur d'un étage proportionnelle à sa largeur
    total = sum(q ** k for k in range(etages))
    fait = 0.0
    for k in range(etages):
        t0, fait = fait / total, fait + q ** k
        t1 = fait / total
        bas, haut = (anneau(cx, cz, r * (1 - t * (1 - fin)), cotes, tour) for t in (t0, t1))
        for i in range(cotes):
            j = (i + 1) % cotes
            pts = [(bas[i][0], y0 + (y1 - y0) * t0, bas[i][1]), (bas[j][0], y0 + (y1 - y0) * t0, bas[j][1]),
                   (haut[j][0], y0 + (y1 - y0) * t1, haut[j][1]), (haut[i][0], y0 + (y1 - y0) * t1, haut[i][1])]
            a.ajouter(matiere, couleur, pts, [(0, 1, 2, 3)], [[(0, 0), (1, 0), (1, 1), (0, 1)]])
    for sx, sz in anneau(0, 0, 1.0, cotes, tour):
        for k in range(crochets):
            t = (k + 0.6) / crochets
            ray = r * (1 - t * (1 - fin))
            crochet(a, couleur, cx + sx * ray, y0 + (y1 - y0) * t, cz + sz * ray, sx, sz, taille * (1 - 0.45 * t))


def croix(a, couleur, x, z, y0, y1, bras, dx=1.0, dz=0.0, section=0.14):
    """Croix de fer au sommet d'une flèche, dans le plan (dx, dz)."""
    f.poutre(a, 'couleurs', couleur, (x, y0, z), (x, y1, z), section)
    y = y0 + (y1 - y0) * 0.68
    f.poutre(a, 'couleurs', couleur, (x - dx * bras, y, z - dz * bras), (x + dx * bras, y, z + dz * bras), section)


def arc_boutant(a, couleur, p, yp, q, yq, large=0.7, epais=0.9, cotes=5):
    """Arc-boutant du mur haut (p, à yp) à la culée (q, à yq < yp) : dessus en pente droite, dessous en quart de cercle."""
    dx, dz = q[0] - p[0], q[1] - p[1]
    lg = math.hypot(dx, dz)
    dx, dz = dx / lg, dz / lg
    creux = min(lg, yp - yq) * 0.42

    def pt(t, y, s):
        return p[0] + dx * lg * t - dz * s * large / 2, y, p[1] + dz * lg * t + dx * s * large / 2
    haut = [(k / cotes, yp + (yq - yp) * k / cotes) for k in range(cotes + 1)]
    bas = [(t, y - epais - creux * (1 - math.sqrt(max(0.0, 1 - t * t)))) for t, y in haut]
    pan(a, 'couleurs', ombrer(couleur, 1.04), [pt(*haut[0], -1), pt(*haut[0], 1), pt(*haut[-1], 1), pt(*haut[-1], -1)], (0, 1, 0))
    for h0, h1, b0, b1 in zip(haut, haut[1:], bas, bas[1:]):
        for s in (-1, 1):
            pan(a, 'couleurs', couleur, [pt(*b0, s), pt(*b1, s), pt(*h1, s), pt(*h0, s)], (-dz * s, 0, dx * s))
        pan(a, 'couleurs', ombrer(couleur, 0.7), [pt(*b0, -1), pt(*b0, 1), pt(*b1, 1), pt(*b1, -1)], (0, -1, 0))


def mur_perce(face, matiere, couleur, bas, haut, u, demi, naissance, montee, y0=None, u0=0.0, u1=None, cotes=5):
    """Mur de `bas` à `haut` entre u0 et u1, percé en u d'une baie en arc brisé (ouverte jusqu'à `y0`, par défaut `bas`)."""
    a, u1 = face.a, face.lg if u1 is None else u1
    if y0 is not None and y0 > bas:
        f.paroi(a, matiere, couleur, face.xz(u - demi), face.xz(u + demi), bas, y0, u - demi)
    f.paroi(a, matiere, couleur, face.xz(u0), face.xz(u - demi), bas, haut, u0)
    f.paroi(a, matiere, couleur, face.xz(u + demi), face.xz(u1), bas, haut, u + demi)
    arc = [(x, naissance + y) for x, y in o.arc_brise(demi, montee, cotes)]
    for (x0, y_0), (x1, y_1) in zip(arc, arc[1:]):
        f.paroi(a, matiere, couleur, face.xz(u - x0), face.xz(u - x1), (y_0, y_1), haut, u - x0)
        f.paroi(a, matiere, couleur, face.xz(u + x1), face.xz(u + x0), (y_1, y_0), haut, u + x1)


def berceau(face, matiere, couleur, u, demi, y0, naissance, montee, e0, e1, cotes=5):
    """Dedans d'un passage en arc brisé : piédroits et voûte, de e0 à e1 m devant le mur `face` (négatif : derrière)."""
    a = face.a
    profil = [(demi, y0)] + [(x, naissance + y) for x, y in o.arc_brise(demi, montee, cotes)]
    for (xa, ya), (xb, yb) in zip(profil, profil[1:]):
        for s in (-1, 1):
            pan(a, matiere, couleur, [face.pt(u + s * xa, ya, e0), face.pt(u + s * xa, ya, e1), face.pt(u + s * xb, yb, e1), face.pt(u + s * xb, yb, e0)],
                (-s * face.ux, -0.4 if yb > naissance + 0.01 else 0, -s * face.uz))
