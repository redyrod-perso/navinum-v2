"""
Place Royale (#665) : façades régulières dessinées par Mathurin Crucy en 1786 (immeubles.py) et fontaine de Driollet, 1865.

Fontaine : trois bassins de granit ; en haut, la ville de Nantes, une figure de marbre blanc, trident à la main ; en dessous, en
bronze, la Loire assise tournée comme elle, quatre affluents à demi couchés (Erdre, Sèvre, Cher, Loiret) et huit génies sur des
dauphins. Place et contour : BD ORTHO ; hauteurs : photographies citées dans 1880.json. Elle regarde l'ouest, vers la rue Crébillon.
"""
import math

import formes as f
import immeubles as im
import ordonnance as o

TEXTURES = im.TEXTURES
STYLE = {'pierre': '#f4eddc', 'boutique': ('#3a4038', '#4b3a2e', '#33404a'), 'travee': 2.9}
GRANIT, EAU, BRONZE, MARBRE = '#a39d95', '#7f9a9c', '#4a5148', '#f4f1ea'


def assise(a, couleur, x, z, y, haut, cap):
    """Figure drapée assise, de `haut` m, tournée vers `cap` (sin, cos) : bras écartés sur ses urnes."""
    k, s, c = haut / 6.0, math.sin(cap), math.cos(cap)

    def pt(d, h, e):
        return x - c * d * k + s * e * k, y + h * k, z + s * d * k + c * e * k
    ang = math.atan2(c, s)
    o.revolution(a, 'couleurs', couleur, x, z, [(1.2 * k, y), (1.1 * k, y + 1.8 * k), (0.75 * k, y + 2.6 * k), (0.95 * k, y + 4.0 * k),
                                                (0.3 * k, y + 4.6 * k), (0.42 * k, y + 5.2 * k), (0.4 * k, y + 5.6 * k), (0.0, y + 6.0 * k)], 8, 0.8, ang)
    for d in (-1, 1):
        o.membre(a, couleur, pt(d * 0.45, 1.9, 0.2), pt(d * 0.7, 2.0, 1.9), 0.62 * k, 0.48 * k)
        o.membre(a, couleur, pt(d * 0.7, 1.9, 1.9), pt(d * 0.75, -0.3, 2.2), 0.46 * k, 0.4 * k)
        o.membre(a, couleur, pt(d * 0.85, 4.0, 0), pt(d * 1.5, 2.9, 0.4), 0.24 * k, 0.19 * k)
        o.membre(a, couleur, pt(d * 1.5, 2.9, 0.4), pt(d * 1.75, 2.3, 1.1), 0.19 * k, 0.14 * k)
        o.membre(a, couleur, pt(d * 1.75, 2.2, 0.2), pt(d * 1.95, 1.6, 1.4), 0.46 * k, 0.24 * k, 8)     # urne
    # Pan de robe entre les genoux
    s_ = [pt(-0.7, 2.3, 1.9), pt(0.7, 2.3, 1.9), pt(0.8, -0.4, 2.3), pt(-0.8, -0.4, 2.3)]
    a.ajouter('couleurs', couleur, s_, [(0, 1, 2, 3), (3, 2, 1, 0)], None)


def couchee(a, couleur, x, z, y, long, cap):
    """Figure à demi couchée, accoudée sur son urne : étendue à droite de `cap`, buste relevé."""
    k, s, c = long / 6.0, math.sin(cap), math.cos(cap)

    def pt(d, h, e=0.0):
        return x - c * d * k + s * e * k, y + h * k, z + s * d * k + c * e * k
    for p, q, r0, r1 in ((pt(-0.9, 0.7), pt(0.9, 0.95, 0.4), 0.62, 0.58), (pt(0.9, 0.95, 0.5), pt(2.1, 1.15, 0.8), 0.46, 0.34),
                         (pt(2.1, 1.15, 0.8), pt(3.2, 0.3, 0.6), 0.32, 0.2), (pt(0.9, 0.7, 0.0), pt(3.0, 0.3, 0.0), 0.44, 0.24),
                         (pt(-0.8, 0.8), pt(-1.5, 2.1, 0.1), 0.56, 0.66), (pt(-2.0, 2.2), pt(-2.5, 1.2, 0.3), 0.24, 0.18),
                         (pt(-1.1, 2.3, 0.3), pt(-0.1, 1.6, 0.8), 0.22, 0.15), (pt(-2.6, 0.5, 0.0), pt(-2.3, 0.5, 1.3), 0.55, 0.28)):
        o.membre(a, couleur, p, q, r0 * k, r1 * k)
    hx, hy, hz = pt(-1.65, 2.5, 0.1)
    o.revolution(a, 'couleurs', couleur, hx, hz, [(0.25 * k, hy), (0.46 * k, hy + 0.4 * k), (0.42 * k, hy + 0.8 * k), (0.0, hy + 1.1 * k)], 7)


def genie(a, couleur, x, z, y, cap):
    """Génie assis sur un dauphin, une conque à la bouche."""
    s, c = math.sin(cap), math.cos(cap)

    def pt(h, e, d=0.0):
        return x + s * e - c * d, y + h, z + c * e + s * d
    for p, q, r0, r1 in ((pt(0.05, 0.7), pt(0.3, 0.2), 0.25, 0.24), (pt(0.3, 0.2), pt(0.3, -0.3), 0.23, 0.14), (pt(0.3, -0.3), pt(0.8, -0.65), 0.13, 0.05),
                         (pt(0.5, -0.05), pt(0.95, 0.0), 0.17, 0.2), (pt(0.52, 0.0, 0.12), pt(0.25, 0.5, 0.27), 0.1, 0.06),
                         (pt(0.52, 0.0, -0.12), pt(0.25, 0.5, -0.27), 0.1, 0.06), (pt(0.95, 0.05, 0.2), pt(1.1, 0.42, 0.05), 0.06, 0.08)):
        o.membre(a, couleur, p, q, r0, r1)
    hx, hy, hz = pt(1.02, 0.03)
    o.revolution(a, 'couleurs', couleur, hx, hz, [(0.1, hy), (0.16, hy + 0.14), (0.0, hy + 0.32)], 6)


def fontaine(a):
    (cx, cz), angle = a.monument['repere']['fontaine'], a.monument['repere']['angle']
    ca, sa = math.cos(angle), math.sin(angle)

    def pt(u, v):
        return cx + u * ca - v * sa, cz + u * sa + v * ca

    def tour(r, k):
        return f.orienter([pt(*q) for q in ((-r, -k), (-k, -r), (k, -r), (r, -k), (r, k), (k, r), (-k, r), (-r, k))])
    granit, clair, eau, bronze, marbre = a.rgb(GRANIT), a.rgb(GRANIT, 1.12), a.rgb(EAU), a.rgb(BRONZE), a.rgb(MARBRE)
    y0 = max(a.sol(*pt(u, v)) for u in (-8, 0, 8) for v in (-8, 0, 8))
    bas = min(a.sol(*pt(u, v)) for u in (-10, 0, 10) for v in (-10, 0, 10)) - 0.5
    front = angle + math.pi                                  # vers l'ouest de la place
    cap = math.atan2(math.cos(front), math.sin(front))       # (sin, cos) en (x, z)
    if not a.detail:
        f.prisme(a, 'couleurs', granit, tour(7.4, 4.2), bas, y0 + 0.9)
        f.prisme(a, 'couleurs', bronze, tour(3.6, 2.4), y0 + 0.9, y0 + 3.4)
        f.cylindre(a, 'couleurs', granit, cx, cz, 1.6, y0 + 3.4, y0 + 5.2, 8)
        f.cylindre(a, 'couleurs', marbre, cx, cz, 0.5, y0 + 5.2, y0 + 7.4, 6)
        return
    f.prisme(a, 'couleurs', clair, tour(10.2, 5.6), bas, y0 + 0.12)
    for (r, k, h, dedans) in ((7.4, 4.2, 0.95, 0.55), (4.9, 3.2, 1.85, 0.4)):
        f.prisme(a, 'taille', granit, tour(r, k), y0 - 0.2, y0 + h, couvrir=False)
        dehors, bord = tour(r + 0.12, k + 0.06), tour(r - dedans, k - dedans * 0.5)
        f.prisme(a, 'couleurs', clair, dehors, y0 + h - 0.18, y0 + h)
        f.dessus(a, 'couleurs', eau, bord, y0 + h + 0.02)
    f.prisme(a, 'taille', granit, tour(3.5, 2.3), y0 + 1.7, y0 + 2.5)
    f.prisme(a, 'taille', granit, tour(1.9, 1.2), y0 + 2.4, y0 + 3.5)
    # La Loire devant, un affluent à chaque angle, deux génies par côté
    x, z = pt(-3.3, 0)
    assise(a, bronze, x, z, y0 + 2.2, 2.3, cap)
    for u, v in ((-1, -1), (-1, 1), (1, -1), (1, 1)):
        x, z = pt(u * 3.1, v * 3.1)
        d = math.atan2(u * ca - v * sa, u * sa + v * ca)
        couchee(a, bronze, x, z, y0 + 2.1, 2.7, d)
    for k in range(4):
        d = angle + math.pi / 2 * k
        for v in (-1.05, 1.05):
            x, z = cx + math.cos(d) * 2.15 - math.sin(d) * v, cz + math.sin(d) * 2.15 + math.cos(d) * v
            genie(a, bronze, x, z, y0 + 2.75, math.atan2(math.cos(d), math.sin(d)))
    o.revolution(a, 'couleurs', granit, cx, cz, [(1.0, y0 + 3.4), (0.6, y0 + 3.7), (0.8, y0 + 3.95), (2.5, y0 + 4.35), (2.6, y0 + 4.55)], 20)
    f.dessus(a, 'couleurs', eau, f.cercle(cx, cz, 2.4, 20), y0 + 4.57)
    o.revolution(a, 'couleurs', granit, cx, cz, [(0.95, y0 + 4.5), (0.75, y0 + 4.8), (0.7, y0 + 5.3), (0.9, y0 + 5.4), (0.9, y0 + 5.55)], 12)
    o.statue(a, marbre, cx, cz, y0 + 5.55, 2.5, cap, 'plie')
    # Trident, tenu de côté
    s, c = math.sin(cap), math.cos(cap)
    x, z = cx - c * 0.55 + s * 0.35, cz + s * 0.55 + c * 0.35
    f.poutre(a, 'couleurs', marbre, (x, y0 + 5.55, z), (x, y0 + 8.1, z), 0.07)
    f.poutre(a, 'couleurs', marbre, (x + c * 0.2, y0 + 7.85, z - s * 0.2), (x - c * 0.2, y0 + 7.85, z + s * 0.2), 0.06)
    for d in (-0.2, 0.2):
        f.poutre(a, 'couleurs', marbre, (x + c * d, y0 + 7.85, z - s * d), (x + c * d, y0 + 8.1, z - s * d), 0.05)


def construire(a):
    for piece in a.monument['pieces']:
        if piece['id'] != 'fontaine':
            im.immeuble(a, piece, STYLE)
    fontaine(a)
