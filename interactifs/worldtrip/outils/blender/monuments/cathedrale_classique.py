"""
Cathédrale Saint-Louis de La Rochelle vers 1880 (#721), décor : église classique des Gabriel, commencée en 1742, ouverte en 1784, chevet achevé au XIXe siècle.
SANS SES DEUX TOURS : prévues au projet, elles n'ont jamais été bâties ; les deux travées du bord de la façade s'arrêtent à la corniche.

Ordonnance d'après APMH00014249 (ensemble sud-ouest), APMH00014251 (chevet, rotonde et vieux clocher) et des photographies de Wikimedia Commons. Plan : IGN, dans le repère
de l'édifice (`repere` : centre de la croisée, axe vers la façade) ; u vers la droite quand on regarde la façade de l'intérieur, v vers la place.
Dessin simple, comme demandé : pas de sculptures, contreforts plats. DESSIN PLAUSIBLE : hauteurs, baies des flancs ; clocher Saint-Barthélemy réduit à son volume.

Pièces : `nef`, `transept`, `choeur`, `chevet`, `rotonde`, `clocher`.
"""
import math

import facades as fa
import formes as f
import ordonnance as o
import pierre_usee as pu
from facades import B

TEXTURES = fa.TEXTURES
ARDOISE, ZINC, BOIS = '#646b74', '#858d94', '#5b4a3a'
BAS, HAUT, FAITE = 12.5, 19.5, 26.0                         # corniches des bas-côtés et de la nef, faîtage
NEF, FACADE = 7.6, 37.3


def construire(a):
    r = a.monument['repere']
    (cx, cz), (nx, nz) = r['centre'], r['axe']
    lg = math.hypot(nx, nz)
    nx, nz = nx / lg, nz / lg

    def m(u, v):
        return cx - nz * u + nx * v, cz + nx * u + nz * v
    pieces = {p['id']: f.orienter([tuple(q) for q in p['emprise']]) for p in a.monument['pieces']}
    g = a.sol(*m(0, FACADE + 1))
    bas = min(a.sol(*p) for poly in pieces.values() for p in poly) - 0.8
    patine = pu.Patine(a, '#f1e7d2', '#dfcdab', '#8f897c', g, (g + BAS, g + HAUT), 233)
    ardoise, zinc = a.rgb(ARDOISE), a.rgb(ZINC)
    devant = [m(-20, FACADE), m(20, FACADE)]

    def murs(poly, haut, baies=None, pilastres=0.0, saute=lambda face: False):
        for i, p in enumerate(poly):
            face = o.Face(a, p, poly[(i + 1) % len(poly)])
            if saute(face):
                continue
            mur = fa.Mur(face, patine, 4.5)
            n = max(1, round(face.lg / 6.2)) if baies and face.lg > 4 else 0
            mur.etage(bas, g + haut, [B(face.lg * (k + 0.5) / n, 0.95, g + baies[0], g + baies[1], True, fa.VITRE, 0.35) for k in range(n)])
            mur.corniche(g + haut - 0.7, 0.7, 0.5)
            for k in range(n + 1 if pilastres else 0):
                mur.pilastre(min(max(0.6, face.lg * k / n), face.lg - 0.6), 0.5, bas, g + haut - 0.7, pilastres)

    face_ = lambda face: abs(face.nx * nx + face.nz * nz) > 0.9
    murs(pieces['nef'], BAS, (3.5, 8.0), 0.35, lambda c: face_(c))
    f.dessus(a, 'couleurs', zinc, pieces['nef'], g + BAS)
    murs(pieces['choeur'], BAS, (3.5, 8.0), 0.35, lambda c: face_(c))
    f.dessus(a, 'couleurs', zinc, pieces['choeur'], g + BAS)
    murs(pieces['chevet'], BAS, (3.5, 8.0))
    f.dessus(a, 'couleurs', zinc, pieces['chevet'], g + BAS)
    # Transept, puis nef haute et chœur haut, sous leurs toits croisés
    t = [m(-23, -6.9), m(23, -6.9), m(23, 4.6), m(-23, 4.6)]
    murs(f.orienter(t), HAUT, (11.8, 15.0), 0.4)
    fa.toit(a, 'ardoise', ardoise, t, g + HAUT, FAITE - HAUT, 0.9, 0.9)
    n = 7 if a.detail else 4
    abside = [m(NEF * math.cos(math.pi * k / n), -25 - NEF * math.sin(math.pi * k / n)) for k in range(n + 1)]
    haute = [m(NEF, FACADE - 1), *abside, m(-NEF, FACADE - 1)]
    murs(f.orienter(haute), HAUT, (14.3, 16.6), 0, lambda c: c.lg < 16 and c.nx * nx + c.nz * nz > 0.9)
    fa.toit(a, 'ardoise', ardoise, [m(NEF, -25), m(NEF, FACADE - 1), m(-NEF, FACADE - 1), m(-NEF, -25)], g + HAUT, FAITE - HAUT, 0.0, 0.0)
    s = m(0, -25)
    for p, q in zip(abside, abside[1:]):
        pts = [(p[0], g + HAUT, p[1]), (q[0], g + HAUT, q[1]), (s[0], g + FAITE, s[1])]
        dessus = (pts[1][2] - pts[0][2]) * (pts[2][0] - pts[0][0]) - (pts[1][0] - pts[0][0]) * (pts[2][2] - pts[0][2]) > 0
        a.ajouter('couleurs', ardoise, pts, [(0, 1, 2) if dessus else (2, 1, 0)], None)
    facade(a, m, g, bas, patine, devant)
    rotonde(a, pieces['rotonde'], g, bas, patine)
    clocher(a, pieces['clocher'], next(p['hauteur'] for p in a.monument['pieces'] if p['id'] == 'clocher'), patine)


def facade(a, m, g, bas, patine, devant):
    """Rez-de-chaussée large à trois portes, étage au milieu entre deux ailerons, fronton et croix."""
    face = fa.vers(a, *devant, m(0, 80))
    mur, lg, c = fa.Mur(face, patine, 4.0), face.lg, face.lg / 2
    portes = [B(c, 1.6, bas, g + 4.6, True, BOIS, 0.6)] + [B(c + s * 8.2, 1.1, bas, g + 3.9, False, BOIS, 0.5) for s in (-1, 1)]
    portes += [B(c + s * 15.6, 1.2, g + 3.2, g + 7.6, False, fa.VITRE, 0.4) for s in (-1, 1)]
    mur.etage(bas, g + BAS, portes)
    mur.corniche(g + BAS - 1.2, 1.2, 0.8, 1.6)
    for d in (3.0, 5.0, 11.5, 13.0, 18.6):
        for s in (-1, 1):
            mur.pilastre(c + s * d, 0.55, bas, g + BAS - 1.2, 0.55 if d < 6 else 0.25)
    y1 = g + 21.2
    mur.etage(g + BAS, y1, [B(c, 1.35, g + 14.4, g + 17.6, True, fa.VITRE, 0.5)], c - 8.0, c + 8.0)
    dos = o.Face(a, face.xz(c + 8.0, -1.4), face.xz(c - 8.0, -1.4))
    fa.Mur(dos, patine, 5).etage(g + BAS, y1)
    for u, s in ((c - 8.0, -1), (c + 8.0, 1)):
        q = [face.pt(u, g + BAS, 0), face.pt(u, g + BAS, -1.4), face.pt(u, y1, -1.4), face.pt(u, y1, 0)]
        a.ajouter('couleurs', mur.pierre(u, y1, 0.85), q, [(0, 1, 2, 3)[::s]], None)
        n = 7 if a.detail else 3
        courbe = [(5.0 * (1 - math.sin(math.pi / 2 * k / n)), 5.6 * (1 - math.cos(math.pi / 2 * k / n))) for k in range(n + 1)]
        for (xa, ya), (xb, yb) in zip(courbe, courbe[1:]):
            pts = [(u, g + BAS + ya), (u + s * xa, g + BAS + ya), (u + s * xb, g + BAS + yb), (u, g + BAS + yb)]
            mur.quad(pts if s > 0 else pts[::-1], 1.0, -0.2)
            mur.quad(pts[::-1] if s > 0 else pts, 0.8, -1.2)
            q = [face.pt(u + s * xa, g + BAS + ya, -0.2), face.pt(u + s * xa, g + BAS + ya, -1.2), face.pt(u + s * xb, g + BAS + yb, -1.2), face.pt(u + s * xb, g + BAS + yb, -0.2)]
            a.ajouter('couleurs', mur.pierre(u, g + BAS, 0.9), q, [(0, 1, 2, 3)[::s]], None)
    for d in (3.0, 4.9, 7.2):
        for s in (-1, 1):
            mur.pilastre(c + s * d, 0.5, g + BAS + 0.3, y1 - 0.9, 0.45)
    mur.corniche(y1 - 0.9, 0.9, 0.8, 1.2, c - 8.2, c + 8.2)
    mur.fronton(c, 8.8, y1, 3.9, 0.8)
    f.dessus(a, 'couleurs', mur.pierre(c, y1, 0.8), [face.xz(c - 8.2, 0.7), face.xz(c + 8.2, 0.7), face.xz(c + 8.2, -1.4), face.xz(c - 8.2, -1.4)], y1)
    x, y, z = face.pt(c, y1 + 3.8, 0.2)
    f.boite(a, 'couleurs', mur.pierre(c, y1, 0.9), x, z, 0.9, 0.9, y - 0.4, y + 0.7, face.angle)
    f.poutre(a, 'couleurs', mur.pierre(c, y1, 0.95), (x, y + 0.6, z), (x, y + 3.1, z), 0.35)
    f.poutre(a, 'couleurs', mur.pierre(c, y1, 0.95), face.pt(c - 0.8, y + 2.2, 0.2), face.pt(c + 0.8, y + 2.2, 0.2), 0.33)
    marches = f.orienter([face.xz(c - 11, 0), face.xz(c + 11, 0), face.xz(c + 11, 1.2), face.xz(c - 11, 1.2)])
    f.prisme(a, 'couleurs', mur.pierre(c, g, 0.85), marches, bas, g + 0.16)


def rotonde(a, poly, g, bas, patine):
    """Chapelle ronde du chevet : tambour, coupole de métal à côtes."""
    x, z = f.centre(poly)
    r = math.dist((x, z), poly[0])
    tambour = pu.Murs(a, poly, [(g, 0.0)], [bas, g + 6, g + 11.5], patine)
    tambour.dessiner()
    pu.cordon(tambour, g + 11.2, 0.35, 0.5)
    n = 24 if a.detail else 10
    k = 6 if a.detail else 2
    profil = [(r * 0.97 * math.cos(math.pi / 2 * i / k), g + 11.6 + r * 0.72 * math.sin(math.pi / 2 * i / k)) for i in range(k + 1)]
    o.revolution(a, 'couleurs', a.rgb(ZINC), x, z, profil, n)
    f.cylindre(a, 'couleurs', patine.unie(x, g + 17, z, 0.9), x, z, 0.5, g + 11.6 + r * 0.7, g + 11.6 + r * 0.72 + 0.8, 6)


def clocher(a, poly, haut, patine):
    """Clocher Saint-Barthélemy, reste de l'église médiévale : tour carrée, baie des cloches, petit toit d'ardoise."""
    g = min(a.sol(*p) for p in poly)
    for i, p in enumerate(poly):
        face = o.Face(a, p, poly[(i + 1) % 4])
        mur, c = fa.Mur(face, patine, 4.5), face.lg / 2
        mur.etage(g - 0.8, g + haut * 0.62)
        mur.etage(g + haut * 0.62, g + haut, [B(c, 0.75, g + haut * 0.72, g + haut * 0.86, True, '#37352f', 0.5)])
        mur.bandeau(g + haut * 0.62, g + haut * 0.62 + 0.4, 0.3)
        mur.corniche(g + haut - 0.5, 0.5, 0.35)
        for u in (0.7, face.lg - 0.7):
            mur.pile(u - 0.7, u + 0.7, g - 0.8, g + haut * 0.62, 0.9)
    x, z = f.centre(poly)
    f.cone(a, 'couleurs', a.rgb(ARDOISE), f.decaler(poly, 0.2), g + haut, (x, g + haut + 3.6, z))
