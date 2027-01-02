"""
Immeubles hauts et étroits, enduits, à toit de tuiles et longues cheminées (#860). Choisis par `'immeubles': 'hauts'` de outils/ign/villes.py ;
appelés par ville.py (batiment()).

- **Une seule texture pour deux sortes de façades** (`facade`, 7,2 m × 41 m : trois travées, rez-de-chaussée et cinq étages de chaque sorte, l'une
  au-dessus de l'autre) : `ancien` (arcs de boutique en pierre, fenêtres à croisée, cordons) et `classique` (devantures, hautes fenêtres, lambrequins).
  Un appel de rendu de moins que `rdc` + `etages`. La sorte et les couleurs viennent de `rues_facades` (villes.py), par zone.
- **Murs mitoyens** : rien n'est dessiné contre un voisin aussi haut ; au-dessus d'un voisin plus bas, un pignon uni, sans fenêtre.
- **Toit** : pans de tuiles vers l'intérieur, même pour une emprise en L ou à cour ; toit plat si elle se replie.
- `aspect: 'pierre'` (règle `aspects` de 1880.json) : volume simple d'un futur monument, pierre unie, sans fenêtre.
Dessin plausible d'après des photographies du XIXe siècle, pas le relevé d'immeubles réels.
"""
import colorsys
import math

import immeubles_zinc as iz
from formes import MOTIF

LARGE, TRAVEES = 7.2, 3                   # m : largeur du motif, et ses travées
T = LARGE / TRAVEES
RDC = 4.4
ETAGES = [3.5, 3.3, 3.2, 3.2, 2.8]        # m : du premier au cinquième
HAUT = RDC + sum(ETAGES)
NIVEAUX = [0.0, RDC]
for _e in ETAGES:
    NIVEAUX.append(NIVEAUX[-1] + _e)
STYLES = ('ancien', 'classique')
TOTAL = HAUT * len(STYLES)
PX, PY = 512, 2048
MITOYEN = 0.15                            # m : écart où l'on cherche le voisin d'un mur ; plus large, on verrait le jour dans la fente
BANDE = 0.4                               # m : ce qu'un pignon descend sous le toit du voisin
APPUIS = {'ancien': 0.8, 'classique': 0.35}   # m : appui des fenêtres au-dessus de leur plancher
FENETRES = []                             # façades sur l'air libre : {a, b, travees, appuis: [altitude par étage], graine} (outils/blender/lumignons.py)
CHEMINEES = []                            # [x, altitude du haut des mitrons, z]
PERCEES = []                              # portes ouvertes des passages (#864) : (x, z, demi-largeur, altitude du haut)
MURS = []                                 # façades sur l'air libre, en détaillé : (a, b, bas, haut, ouvertures)
VITRE, JOINT = (124, 136, 146), (226, 222, 212)


def dessin_ancien(u, h):
    """Un point (m) de la façade ancienne : arcs de pierre, allée étroite, fenêtres à croisée de pierre entre deux cordons."""
    k, t = int(u // T), u % T
    d = abs(t - T / 2)
    if h < RDC:
        pierre = (214, 206, 190) if (h % 0.45) < 0.04 else (234, 228, 214)
        if h > RDC - 0.25:
            return (240, 232, 214)        # cordon
        if k == 1:                        # allée : porte étroite et haute, imposte
            if d < 0.55 and h < 2.9:
                if h > 2.3:
                    return VITRE if (t % 0.2) > 0.04 else (96, 86, 76)
                return (118, 90, 70) if d < 0.03 or (h % 0.75) < 0.05 else (152, 118, 92)
            return pierre
        r = 0.98                          # arc de boutique, volets de bois au pied
        if d < r and (h < 2.5 or d * d + (h - 2.5) ** 2 < r * r):
            if h < 0.9:
                return (150, 122, 96) if (t % 0.3) > 0.03 else (114, 92, 72)
            return (136, 112, 88) if d < 0.05 or abs(d - 0.5) < 0.03 or abs(h - 2.5) < 0.06 else (140, 148, 150)
        if d < r + 0.17 and (h < 2.5 or d * d + (h - 2.5) ** 2 < (r + 0.17) ** 2):
            return (246, 238, 220)
        return pierre
    n = next(i for i in range(1, 6) if h < NIVEAUX[i + 1])
    v, e = h - NIVEAUX[n], ETAGES[n - 1]
    bas, haut = 0.8, e - 0.55
    if bas - 0.14 < v <= bas or haut <= v < haut + 0.14:
        return (236, 226, 206)            # cordons d'appui et de linteau, filants
    if d < 0.72 and bas < v < haut:
        if d > 0.58:
            return (238, 228, 208)        # cadre
        if d < 0.07 or abs(v - bas - (haut - bas) * 0.62) < 0.07:
            return (230, 220, 200)        # croisée de pierre
        return VITRE if (d % 0.25) > 0.03 and (v % 0.4) > 0.03 else (158, 156, 150)
    return (255, 252, 246)


def dessin_classique(u, h):
    """Un point (m) de la façade du XIXe siècle : devantures de bois, hautes fenêtres, lambrequins, appuis de fer."""
    k, t = int(u // T), u % T
    d = abs(t - T / 2)
    if h < RDC:
        if h > RDC - 0.3:
            return (238, 232, 220)
        if k == 1:                        # porte d'allée entre deux devantures
            if d < 0.62 and h < 3.2:
                if h > 2.6:
                    return VITRE
                return (92, 98, 88) if d < 0.03 or (h % 0.85) < 0.05 else (124, 134, 120)
            if d < 0.8 and h < 3.38:
                return (244, 238, 226)
            return (214, 206, 192) if (h % 0.5) < 0.04 else (234, 228, 214)
        bois = (132, 150, 140) if k == 0 else (174, 128, 106)
        if d > 1.08:
            return (226, 218, 204)
        if h > 3.3:
            return bois if h < 3.95 else (222, 214, 200)   # bandeau, sans enseigne
        if h < 0.6 or d > 0.98 or abs(d - 0.34) < 0.03:
            return bois
        return (154, 164, 166)
    n = next(i for i in range(1, 6) if h < NIVEAUX[i + 1])
    v, e = h - NIVEAUX[n], ETAGES[n - 1]
    bas, haut = 0.35, e - 0.5
    if v < 0.12:
        return (236, 230, 218)            # bandeau d'étage
    if d < 0.56 and bas < v < haut:
        if haut - v < 0.34:               # lambrequin découpé
            return (232, 228, 214) if haut - v < 0.25 or (t % 0.16) < 0.1 else VITRE
        if v < bas + 0.5:                 # appui de fer
            return (76, 78, 80) if (t % 0.14) < 0.05 or v > bas + 0.43 else VITRE
        return JOINT if d < 0.035 or d > 0.51 or abs((v - bas - 0.5) % 0.62) < 0.035 else VITRE
    if d < 0.74 and bas - 0.1 < v < haut + 0.16:
        return (242, 236, 224)            # encadrement
    if n == 5 and v > e - 0.25:
        return (238, 232, 218)            # corniche
    return (255, 252, 246)


def dessin_facade(u, h):
    """Un point du motif entier, en mètres depuis le bas."""
    return dessin_ancien(u, h) if h < HAUT else dessin_classique(u, h - HAUT)


def image_facade(v, bpy, nom='facade'):
    """Le motif, avec les taches douces d'un enduit patiné (mêmes entrées, mêmes octets)."""
    img = bpy.data.images.new(nom, PX, PY, alpha=False)
    px = [1.0] * (PX * PY * 4)
    for y in range(PY):
        h = (y + 0.5) * TOTAL / PY
        for x in range(PX):
            f = 1 - round(8 * v._taches(x, y, PX)) / 100  # par paliers : un grain fin doublerait le poids de l'image
            k = (y * PX + x) * 4
            px[k:k + 3] = [(c * f / 255) ** 1.8 for c in dessin_facade((x + 0.5) * LARGE / PX, h)]
    img.pixels = px
    img.file_format = 'PNG'
    img.pack()
    return img


def bandes(haut):
    """[(bas, haut)] du motif d'une sorte, pour un mur de `haut` m : rez-de-chaussée, étages, étage courant répété au besoin."""
    n = max(0, round((haut - RDC) / 3.2))
    if n <= 5:
        return [(0.0, RDC)] + ([(RDC, NIVEAUX[n + 1])] if n else [])
    return [(0.0, RDC), (RDC, NIVEAUX[5])] + [(NIVEAUX[4], NIVEAUX[5])] * (n - 5) + [(NIVEAUX[5], NIVEAUX[6])]


def ouvertures(a, b):
    """Portes ouvertes percées dans le mur a → b : [(début, fin, altitude du haut)], parts de sa longueur."""
    lg = math.dist(a, b) or 1
    res = []
    for x, z, demi, haut in PERCEES:
        t = ((x - a[0]) * (b[0] - a[0]) + (z - a[1]) * (b[1] - a[1])) / lg ** 2
        e = abs((x - a[0]) * (b[1] - a[1]) - (z - a[1]) * (b[0] - a[0])) / lg
        if e < 0.35 and demi / lg <= t <= 1 - demi / lg:
            res.append((t - demi / lg, t + demi / lg, haut))
    return sorted(res)


def autour(trous, y0, y1):
    """Rectangles (t0, t1, bas, haut) d'un mur de y0 à y1, sans ses ouvertures."""
    res, t = [], 0.0
    for t0, t1, h in trous:
        res += [(t, t0, y0, y1)] + ([(t0, t1, max(h, y0), y1)] if h < y1 else [])
        t = t1
    return res + [(t, 1.0, y0, y1)]


def rue(v, x, z):
    """(sorte, couleurs) des façades de la rue où se trouve ce point (`rues_facades` de villes.py)."""
    for r in v.VILLE.get('rues_facades', []):
        if v.terrain.dans(x, z, r['zone']):
            return r['style'], r['facades']
    return 'classique', v.FACADES


def tuiles(teintes):
    """Teintes des toits ramenées à la tuile : rouge à ocre, patinée (la photo aérienne d'aujourd'hui a des toits de métal, bleus ou gris)."""
    res = []
    for r, g, b, _ in teintes:
        h, s, val = colorsys.rgb_to_hsv(r, g, b)
        h = h if 0.01 < h < 0.09 else 0.045
        res.append((*colorsys.hsv_to_rgb(h, min(max(s, 0.35), 0.55), min(max(val, 0.6), 0.78)), 1.0))
    return res


def decor(v, lots, cle, poly, bas, haut, graine, teinte):
    """Murs d'un bâtiment hors de la promenade : la même façade, d'un seul tenant, sur les côtés que l'on peut voir."""
    cx, cz = v.terrain.centre(poly)
    style, couleurs = rue(v, cx, cz)
    couleur = v.rgb(couleurs[graine % len(couleurs)], teinte)
    b0, v0 = bandes(haut - bas), HAUT * STYLES.index(style)
    w0, w1 = v0 / TOTAL, (v0 + b0[min(len(b0), 2) - 1][1]) / TOTAL
    for k in range(len(poly)):
        if not v.cote_vu(poly, k):
            continue
        a, b = poly[k], poly[(k + 1) % len(poly)]
        u = max(1, round(math.dist(a, b) / T)) / TRAVEES if math.dist(a, b) > 1.6 else 0.05
        lots.ajouter(cle, 'facade', couleur, [(a[0], bas, a[1]), (b[0], bas, b[1]), (b[0], haut, b[1]), (a[0], haut, a[1])], [(0, 1, 2, 3)],
                     [[(0, w0), (u, w0), (u, w1), (0, w1)]])


class Voisins:
    """Bâtiments rangés par cases de 20 m, avec l'altitude de leur égout : pour trouver celui qui touche un mur."""
    CASE = 20

    def __init__(self, v, batiments):
        self.cases, self.dans = {}, v.terrain.dans
        for b in batiments:
            e = b['emprise']
            haut = max(min(v.altitude(x, z) for x, z in e), v.terrain.SOL_MIN) + (b.get('hauteur') or v.terrain.HAUTEUR_DEFAUT)
            xs, zs = [p[0] for p in e], [p[1] for p in e]
            for i in range(int(min(xs) // self.CASE), int(max(xs) // self.CASE) + 1):
                for j in range(int(min(zs) // self.CASE), int(max(zs) // self.CASE) + 1):
                    self.cases.setdefault((i, j), []).append((e, haut))

    def cache(self, a, b, soi):
        """Altitude jusqu'où le mur a → b (l'intérieur à sa droite, emprise d'aire négative) est caché par ses voisins (sauf `soi`, sa propre emprise) ; None s'il donne sur l'air libre."""
        lg = math.dist(a, b) or 1
        nx, nz = -(b[1] - a[1]) / lg * MITOYEN, (b[0] - a[0]) / lg * MITOYEN
        bas = None
        for t in (0.08, 0.3, 0.5, 0.7, 0.92):
            x, z = a[0] + (b[0] - a[0]) * t + nx, a[1] + (b[1] - a[1]) * t + nz
            hauts = [h for e, h in self.cases.get((int(x // self.CASE), int(z // self.CASE)), []) if e is not soi and self.dans(x, z, e)]
            if not hauts:
                return None
            bas = max(hauts) if bas is None else min(bas, max(hauts))
        return bas


def pans(v, poly):
    """(emprise du haut des pans, recul) d'un toit de tuiles ; None si l'emprise se replie."""
    w = v.largeur_min(poly)
    for r in (min(0.46 * w, 6.0), min(0.3 * w, 3.5), 2.2, 1.4, 0.8):
        if r < 0.5:
            break
        haut = v.decaler(poly, -r)
        # Un sommet rentrant recule plus que le pan ne monte : au-delà du double, le toit se tordrait
        if not iz.se_replie(haut) and all(math.dist(p, q) < 2.2 * r for p, q in zip(poly, haut)):
            return haut, r
    return None


def immeuble(v, lots, cle, poly, bas, haut, graine, detail, tuile, voisins, soi, pierre=False, simple=None):
    """Dessine un immeuble. `v` : le module ville.py ; `poly` : emprise d'aire négative ; `bas` : sol, `haut` : égout (m) ; `soi` : son emprise
    d'origine ; `simple` : la même
    emprise sans ses petits redans, pour le toit quand celui de `poly` se replie."""
    cx, cz = v.terrain.centre(poly)
    style, couleurs = rue(v, cx, cz)
    f = 0.93 + (graine % 7) / 60
    facade = v.rgb(v.PIERRE, 1.2) if pierre else v.rgb(couleurs[graine % len(couleurs)], f)
    n, v0 = len(poly), HAUT * STYLES.index(style)
    lignes = bandes(haut - bas)
    ech = (haut - bas) / sum(b - a for a, b in lignes)
    depart = (graine % TRAVEES) / TRAVEES
    ouverts = []
    for k in range(n):
        a, b = poly[k], poly[(k + 1) % n]
        lg = math.dist(a, b)
        cache = voisins.cache(a, b, soi)
        if cache is not None and cache >= haut - 0.3:
            continue

        def mur(y0, y1, matiere, couleur, uv=None):
            s = [(a[0], y0, a[1]), (b[0], y0, b[1]), (b[0], y1, b[1]), (a[0], y1, a[1])]
            lots.ajouter(cle, matiere, couleur, s, [(0, 1, 2, 3)], [uv] if uv else None)

        if cache is not None and cache > bas + 2:   # pignon au-dessus du voisin
            mur(cache - BANDE, haut, 'couleurs', tuple(c * 0.9 for c in facade[:3]) + (1.0,))
            continue
        ouverts.append((lg, k))
        trous = ouvertures(a, b) if detail else []
        if detail:
            MURS.append((a, b, bas, haut, trous))
        if not detail:
            teinte = 0.94 if pierre else 0.84        # les fenêtres de la façade détaillée, en moyenne
            mur(bas - 0.6, haut, 'couleurs', tuple(c * teinte for c in facade[:3]) + (1.0,))
        elif pierre:
            mur(bas - 0.6, haut, 'pierre', facade, [(0, 0), (lg / MOTIF, 0), (lg / MOTIF, (haut - bas) / MOTIF), (0, (haut - bas) / MOTIF)])
        else:
            u = max(1, round(lg / T)) / TRAVEES if lg > 1.6 else 0.05  # des travées entières ; un redan n'en a pas
            u0 = depart if lg > 1.6 else 0.0
            if lg > 1.6 and len(lignes) > 1:
                etages = max(1, round((haut - bas - RDC) / 3.2))
                FENETRES.append({'a': a, 'b': b, 'travees': max(1, round(lg / T)), 'graine': graine,
                                 'appuis': [bas + (NIVEAUX[i] + APPUIS[style]) * ech for i in range(1, min(etages, 5) + 1)]})
            y0 = bas
            for b0, b1 in lignes:
                y1 = y0 + (b1 - b0) * ech
                w0, w1 = (v0 + b0) / TOTAL, (v0 + b1) / TOTAL
                pied = y0 - (0.6 if y0 == bas else 0)
                for t0, t1, h0, h1 in autour(trous, pied, y1) if trous and y0 == bas else []:   # porte ouverte d'un passage (#864)
                    (xa, za), (xb, zb) = ((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t) for t in (t0, t1))
                    f0, f1 = (w0 + (w1 - w0) * (h - pied) / (y1 - pied) for h in (h0, h1))
                    lots.ajouter(cle, 'facade', facade, [(xa, h0, za), (xb, h0, zb), (xb, h1, zb), (xa, h1, za)], [(0, 1, 2, 3)],
                                 [[(u0 + u * t0, f0), (u0 + u * t1, f0), (u0 + u * t1, f1), (u0 + u * t0, f1)]])
                if not (trous and y0 == bas):
                    mur(pied, y1, 'facade', facade, [(u0, w0), (u0 + u, w0), (u0 + u, w1), (u0, w1)])
                y0 = y1
    if simple and not pans(v, poly) and pans(v, simple):
        poly, ouverts = simple, [(0, k) for k in range(len(simple)) if voisins.cache(simple[k], simple[(k + 1) % len(simple)], soi) is None]
    return toit(v, lots, cle, poly, haut, graine, detail, tuile, ouverts, facade, not pierre)


def toit(v, lots, cle, poly, haut, graine, detail, tuile, ouverts, facade, cheminees):
    """Pans de tuiles, sous-face des débords sur rue, cheminées. Faux si le toit est plat."""
    n, pente = len(poly), v.PENTE
    res = pans(v, poly)
    if not res:
        lots.ajouter(cle, 'tuiles' if detail else 'couleurs', tuple(c * 0.92 for c in tuile[:3]) + (1.0,), [(x, haut, z) for x, z in poly], [tuple(range(n))],
                     [[(x / MOTIF, z / MOTIF) for x, z in poly]] if detail else None)
        return False
    faite, r = res
    debord = v.DEBORD if detail else 0.0
    bord = v.decaler(poly, debord) if detail else poly
    y0, y1 = haut - debord * pente, haut + r * pente
    for i in range(n):
        j = (i + 1) % n
        (xa, za), (xb, zb) = bord[i], bord[j]
        s = [(xa, y0, za), (xb, y0, zb), (faite[j][0], y1, faite[j][1]), (faite[i][0], y1, faite[i][1])]
        lg = math.hypot(xb - xa, zb - za) or 1.0
        dx, dz = (xb - xa) / lg, (zb - za) / lg
        uv = [(((x - xa) * dx + (z - za) * dz) / MOTIF, abs((x - xa) * dz - (z - za) * dx) * math.hypot(1, pente) / MOTIF) for x, _, z in s]
        lots.ajouter(cle, 'tuiles' if detail else 'couleurs', tuile, s, [(0, 1, 2, 3)], [uv] if detail else None)
    dessus = [(x, y1, z) for x, z in faite]
    lots.ajouter(cle, 'tuiles' if detail else 'couleurs', tuile, dessus, [tuple(range(n))], [[(x / MOTIF, z / MOTIF) for x, _, z in dessus]] if detail else None)
    if detail:
        for _, i in ouverts:              # dessous du débord, là où on le voit de la rue
            j = (i + 1) % n
            s = [(poly[i][0], haut, poly[i][1]), (bord[i][0], y0, bord[i][1]), (bord[j][0], y0, bord[j][1]), (poly[j][0], haut, poly[j][1])]
            lots.ajouter(cle, 'couleurs', v.rgb('#8a7a66'), s, [(0, 1, 2, 3)])
        if cheminees:
            CHEMINEES.extend(iz.souches(v, lots, cle, poly, haut + 0.35, graine, 1.0, 2.6, 1 + graine % 2))
    return True
