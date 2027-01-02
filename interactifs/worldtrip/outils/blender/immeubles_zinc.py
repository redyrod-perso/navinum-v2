"""
Immeubles de pierre à toit de zinc (#751) : boutiques, étages à balcons, comble brisé à lucarnes, terrasson à joints debout, souches de
cheminées. Choisis par `'immeubles': 'zinc'` de outils/ign/villes.py ; appelés par ville.py (batiment(), decor_leger(), horizon()).

- **Une seule texture pour toute la façade** (`facade`, 6,4 m × 22,5 m : boutiques, cinq étages, comble), étirée à la hauteur de
  l'immeuble : un quadrilatère par mur et par bande, et un appel de rendu de moins que `rdc` + `etages` + `tuiles`.
- Un étage de moins ou de plus : la bande des étages s'arrête plus bas, ou l'étage courant se répète.
- Comble : la même texture, en gris (lucarnes peintes). Emprise en retrait ; si elle se replie, toit plat en zinc.
Hauteurs, nombre d'étages et couleurs : dessin plausible d'un immeuble de cinq ou six étages, pas le relevé d'un immeuble réel.
"""
import math

from formes import _bruit
from retouches import _croise, simplifier

LARGE = 6.4                               # m : largeur du motif, deux travées
RDC = 4.4
ETAGES = [3.3, 3.2, 3.1, 3.0, 2.8]        # m : du premier au cinquième
BRISIS = 2.7
TOTAL = RDC + sum(ETAGES) + BRISIS
NIVEAUX = [0.0, RDC]                      # altitude du sol de chaque niveau dans le motif
for _e in ETAGES:
    NIVEAUX.append(NIVEAUX[-1] + _e)
RETRAIT = 1.0                             # m : recul du comble en haut du brisis
ZINC = ('#8d979f', '#98a1a8', '#828c95', '#a1a8ac')
ARDOISE = ('#6d7682', '#78818b', '#656e7a')
MOTIF_ZINC = 4.0                          # m couverts par le motif du terrasson
PX = 256                                  # largeur du dessin ; il en a deux fois plus en hauteur
BALCONS = (2, 5)                          # étages à balcon filant


def dessin_facade(x, y):
    """Point du motif (x : 0 à PX, y : 0 à 2 PX depuis le bas) : deux travées de façade, puis le comble."""
    u, h = x * LARGE / PX, y * TOTAL / (2 * PX)
    t = u % (LARGE / 2)                   # dans la travée
    d = abs(t - LARGE / 4)                # au milieu de la travée
    if h < RDC:
        if h > RDC - 0.35:
            return (226, 218, 204)
        if h > RDC - 0.95 and 0.2 < u < 6.2:  # bandeau d'enseigne
            return (84, 100, 90) if u < 3.2 else (122, 80, 64)
        if u < 3.2:                       # boutique vitrée
            if h < 0.6:
                return (76, 90, 82)
            return (92, 108, 100) if d > 1.35 or abs(d - 0.45) < 0.05 else (112, 126, 132)
        if d < 0.85 and h < 3.0:          # porte d'allée
            return (104, 74, 54) if d > 0.05 else (60, 44, 36)
        if d < 1.05 and h < 3.2:
            return (236, 230, 216)
        return (206, 197, 180) if (h % 0.55) < 0.06 else (242, 238, 230)
    if h >= NIVEAUX[-1]:                  # brisis : une lucarne par travée, dessinée en clair sur l'ardoise
        v = h - NIVEAUX[-1]
        if v < 0.12:
            return (150, 150, 150)
        if d < 0.5 and 0.35 < v < 1.95:
            return (70, 78, 88) if d < 0.4 and 0.45 < v < 1.85 and d > 0.04 else (225, 225, 220)
        if d < 0.75 and 0.2 < v < 2.2:
            return (255, 255, 250)
        return (188, 188, 190) if (v % 0.3) < 0.05 else (214, 214, 216)
    n = next(k for k in range(1, 6) if h < NIVEAUX[k + 1])
    v, haut = h - NIVEAUX[n], ETAGES[n - 1]
    if n in BALCONS and v < 1.0:          # garde-corps de fer : lisses et barreaux
        if v < 0.14:
            return (212, 203, 188)        # dalle
        if v > 0.92 or v < 0.24 or (u % 0.2) < 0.06:
            return (52, 54, 58)
    elif v < 0.16:
        return (214, 206, 192)            # bandeau d'étage
    bas, dessus = (0.14 if n in BALCONS else 0.55), haut - 0.55
    if d < 0.56 and bas < v < dessus:
        if d > 0.5 or dessus - v < 0.07:
            return (236, 234, 228)
        return (208, 206, 200) if d < 0.04 or abs(v - bas - 1.5) < 0.04 else (70, 80, 90)
    if 0.56 <= d < 1.0 and bas < v < dessus:
        return (196, 194, 186) if (v % 0.16) < 0.05 else (222, 220, 212)  # persiennes ouvertes, gris clair
    if d < 1.1 and dessus <= v < dessus + 0.22:
        return (250, 246, 238)            # linteau
    if n == 5 and v > haut - 0.3:
        return (232, 226, 212)            # corniche
    return (240, 236, 228)


def image_facade(bpy, nom='facade'):
    """Le motif, deux fois plus fin, avec un grain léger (mêmes entrées, mêmes octets) ; plus clair que texture() : pierre de Paris, pas enduit."""
    l, h = 2 * PX, 4 * PX
    img = bpy.data.images.new(nom, l, h, alpha=False)
    px = [1.0] * (l * h * 4)
    for y in range(h):
        for x in range(l):
            f = 1 - 0.05 * _bruit(x // 8, y // 8, 5)
            k = (y * l + x) * 4
            px[k:k + 3] = [(c * f / 255) ** 1.5 for c in dessin_facade(x / 2, y / 2)]
    img.pixels = px
    img.file_format = 'PNG'
    img.pack()
    return img


def dessin_zinc(x, y):
    """Terrasson : feuilles de zinc de 50 cm entre joints debout, ressauts décalés (128 px pour 4 m)."""
    if x % 16 == 0:
        return (176, 178, 180)
    if x % 16 == 1:
        return (255, 255, 255)
    if (y + 40 * (x // 16 % 3)) % 128 == 0:
        return (196, 198, 200)
    v = 232 + int(12 * _bruit(x // 16, (y + 40 * (x // 16 % 3)) // 128, 6))
    return (v, v, v)


def bandes(haut):
    """[(v bas, v haut)] du motif, pour un mur de `haut` m : boutiques, puis les étages, l'étage courant répété au besoin."""
    n = max(0, round((haut - RDC) / 3.08))
    if n <= 5:
        return [(0.0, RDC)] + ([(RDC, NIVEAUX[n + 1])] if n else [])
    return [(0.0, RDC), (RDC, NIVEAUX[4])] + [(NIVEAUX[3], NIVEAUX[4])] * (n - 5) + [(NIVEAUX[4], NIVEAUX[6])]


def se_replie(poly):
    """Vrai si deux côtés du polygone se croisent, ou s'il s'est retourné."""
    n = len(poly)
    if sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(poly, poly[1:] + poly[:1])) > -8:
        return True
    return any(_croise(poly[i], poly[(i + 1) % n], poly[j], poly[(j + 1) % n])
               for i in range(n) for j in range(i + 2, n) if (j + 1) % n != i)


def contour_simple(poly, tolerance):
    """Emprise sans ses petits redans, tournée comme l'attend murs() (aire négative) ; None si trop petite."""
    e, k = [tuple(p) for p in poly], len(poly) // 2
    e = simplifier(e[:k + 1], tolerance)[:-1] + simplifier(e[k:] + e[:1], tolerance)[:-1]
    aire = sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(e, e[1:] + e[:1])) / 2
    if len(e) < 3 or abs(aire) < 4:
        return None
    return e[::-1] if aire > 0 else e


def immeuble(v, lots, cle, poly, bas, haut, graine, detail, teinte=1.0, cheminees=True, vu=None):
    """Dessine un immeuble. `v` : le module ville.py ; `poly` : emprise d'aire négative ; `bas` : sol, `haut` : corniche (m) ;
    `vu(poly, k)` : faux pour un côté que personne ne verra."""
    facade = v.rgb(v.FACADES[graine % len(v.FACADES)], (0.95 + (graine % 7) / 70) * teinte)
    brisis = v.rgb(ARDOISE[graine % 3], 1.15 * teinte)
    zinc = v.rgb(ZINC[graine // 3 % 4], teinte)
    n = len(poly)
    comble = haut - bas > 5 and v.largeur_min(poly) > 4
    sommet = v.decaler(poly, -RETRAIT) if comble else poly
    if comble and se_replie(sommet):
        comble, sommet = False, poly
    y = haut + (BRISIS if comble else 0)

    def pan(k, y0, y1, a, b, matiere, couleur, v0, v1):
        """Côté `k`, de l'emprise `a` (en y0) à l'emprise `b` (en y1)."""
        (xa, za), (xb, zb) = a[k], a[(k + 1) % n]
        (xc, zc), (xd, zd) = b[(k + 1) % n], b[k]
        s = [(xa, y0, za), (xb, y0, zb), (xc, y1, zc), (xd, y1, zd)]
        if matiere == 'couleurs':
            lots.ajouter(cle, matiere, couleur, s, [(0, 1, 2, 3)])
            return
        lg = math.dist(a[k], a[(k + 1) % n])
        u = max(1, round(2 * lg / LARGE)) / 2 if lg > 1.8 else 0.06   # des travées entières ; un redan n'en a pas
        lots.ajouter(cle, matiere, couleur, s, [(0, 1, 2, 3)], [[(0, v0 / TOTAL), (u, v0 / TOTAL), (u, v1 / TOTAL), (0, v1 / TOTAL)]])

    lignes = bandes(haut - bas)
    ech = (haut - bas) / sum(b - a for a, b in lignes)
    for k in range(n):
        if vu and not vu(poly, k):
            continue
        if detail:
            y0 = bas
            for v0, v1 in lignes:
                y1 = y0 + (v1 - v0) * ech
                pan(k, y0 - (0.6 if y0 == bas else 0), y1, poly, poly, 'facade', facade, v0, v1)
                y0 = y1
        else:
            pan(k, bas - 0.6, haut, poly, poly, 'couleurs', tuple(c * 0.8 for c in facade[:3]) + (1.0,), 0, 0)
        if comble:
            pan(k, haut, y, poly, sommet, 'facade' if detail else 'couleurs', brisis, NIVEAUX[-1] + 0.02, TOTAL - 0.02)
    dessus = [(x, y, z) for x, z in sommet]
    if detail:
        (xa, za), (xb, zb) = max(zip(poly, poly[1:] + poly[:1]), key=lambda c: math.dist(*c))
        lg = math.dist((xa, za), (xb, zb))
        ux, uz = (xb - xa) / lg, (zb - za) / lg
        lots.ajouter(cle, 'zinc', zinc, dessus, [tuple(range(n))],
                     [[((x * ux + z * uz) / MOTIF_ZINC, (z * ux - x * uz) / MOTIF_ZINC) for x, _, z in dessus]])
    else:
        lots.ajouter(cle, 'couleurs', zinc, dessus, [tuple(range(n))])
    if comble and cheminees:
        souches(v, lots, cle, sommet, y, graine, teinte)


def souches(v, lots, cle, poly, y, graine, teinte, montee=1.6, rangs=2):
    """Souches de cheminées, hautes de `montee` m, `rangs` au plus : un mur bas en travers du toit au milieu des plus longs côtés, et sa rangée de mitrons. Rend [x, altitude du
    haut, z] de chacune."""
    n, faites = len(poly), []
    cotes = sorted(range(n), key=lambda k: -math.dist(poly[k], poly[(k + 1) % n]))[:rangs if n > 3 else 1]

    def bloc(x, z, ux, uz, long, large, y0, y1, couleur):
        """Cinq faces, le long de (ux, uz)."""
        a, b = long / 2, large / 2
        c = [(x + s * a * ux - t * b * uz, z + s * a * uz + t * b * ux) for s, t in ((-1, -1), (-1, 1), (1, 1), (1, -1))]
        s = [(px, y0, pz) for px, pz in c] + [(px, y1, pz) for px, pz in c]
        lots.ajouter(cle, 'couleurs', couleur, s, [(i, (i + 1) % 4, 4 + (i + 1) % 4, 4 + i) for i in range(4)] + [(4, 5, 6, 7)])
    for r, k in enumerate(cotes):
        a, b = poly[k], poly[(k + 1) % n]
        lg = math.dist(a, b)
        if lg < 7:
            continue
        ux, uz = (b[0] - a[0]) / lg, (b[1] - a[1]) / lg
        t = lg * (0.3 + 0.1 * ((graine + r) % 5))
        x, z = a[0] + ux * t + uz * 2.0, a[1] + uz * t - ux * 2.0   # 2 m vers l'intérieur, en travers du toit
        if not all(v.terrain.dans(x + c * uz, z - c * ux, poly) for c in (-1.4, 1.4)):
            continue
        bloc(x, z, uz, -ux, 2.6, 0.6, y - 0.1, y + montee, v.rgb('#b9a78c', 0.9 * teinte))
        bloc(x, z, uz, -ux, 2.2, 0.26, y + montee, y + montee + 0.45, v.rgb('#a9583c', teinte))
        faites.append([x, y + montee + 0.45, z])
    return faites
