"""
Marché couvert de la Petite-Hollande (#661), ingénieur Lechalas, 1867 (démoli en 1932), à la pointe de l'île Feydeau : halle de fer
et de bois sur un mur bas, haute nef entre deux bas-côtés, grandes baies cintrées fermées d'un treillis ; quai en hémicycle, dont le
parapet s'arrête de chaque côté pour laisser descendre à la cale (`cales` de 1880.json).

Forme relevée sur les vues prises de l'île Gloriette vers 1890-1900 (`halle-vue`, `halle-vue-2` de 1880.json) et sur la vue des
îles vers 1905 ; longueur, travées des côtés et couleurs : dessin plausible. `repere` : { centre, rayon, debut, fin } de l'hémicycle.
Première pièce : les deux premiers sommets donnent le pignon tourné vers la pointe.
"""
import math

import formes as f
import ordonnance as o


def dessin_treillis(x, y):
    """Treillis de fer en losanges devant l'ombre de la halle."""
    if (x + y) % 32 < 5 or (x - y) % 32 < 5:
        return (214, 212, 200)
    return (92, 98, 100)


TEXTURES = {'taille': o.dessin_taille, 'treillis': dessin_treillis, 'ardoise': o.dessin_ardoise}

FER, MUR, TOIT, VERRE, PIERRE = '#5a4a3c', '#b9a98c', '#757c84', '#aebcc0', '#c4b699'
SOCLE, BAS_COTE, NEF, FAITE = 1.0, 6.2, 9.6, 13.4       # m : mur bas, égouts, faîte
LANTERNON = 1.3


def travee(face, u0, u1, y0, y1, fer):
    """Baie cintrée d'une travée : treillis, arc et poteaux de fer."""
    um, demi = (u0 + u1) / 2, (u1 - u0) / 2 - 0.2
    montee = min(demi, (y1 - y0) * 0.45)
    face.baie((1.0, 1.0, 1.0, 1.0), um, demi, y0, y1 - montee - 0.25, 0.06, 8, montee)
    s = face.a
    pts = [(um + demi * math.cos(math.pi * i / 8), y1 - montee - 0.25 + montee * math.sin(math.pi * i / 8)) for i in range(9)]
    face_treillis = [(um - demi, y0), (um + demi, y0)] + pts
    face.poly((1.0, 1.0, 1.0, 1.0), face_treillis, 0.08, 'treillis')
    for (ua, ya), (ub, yb) in zip(pts, pts[1:]):
        f.poutre(s, 'couleurs', fer, face.pt(ua, ya, 0.12), face.pt(ub, yb, 0.12), 0.16)
    for u in (u0, u1):
        face.bloc(fer, u - 0.14, u + 0.14, y0, y1, 0.2)
    face.bloc(fer, u0, u1, y1 - 0.18, y1, 0.22, dessous=True)


def construire(a):
    poly = [tuple(p) for p in next(p for p in a.monument['pieces'] if p['id'] == 'halle')['emprise']]
    if f.orienter(poly)[0] != poly[0]:
        raise SystemExit('marche-de-la-petite-hollande : emprise à donner dans le sens de formes.orienter()')
    fer, mur, toit, pierre = a.rgb(FER), a.rgb(MUR), a.rgb(TOIT), a.rgb(PIERRE)
    pignon = o.Face(a, poly[0], poly[1])
    lg, long = pignon.lg, math.dist(poly[1], poly[2])
    sols = [a.sol(x, z) for x, z in poly]
    bas, y0 = min(sols) - 0.8, max(sols) + 0.05
    cote = lg * 0.27                                     # largeur d'un bas-côté
    xz = pignon.xz
    nef = [xz(cote), xz(lg - cote), xz(lg - cote, -long), xz(cote, -long)]
    f.prisme(a, 'taille', mur, poly, bas, y0 + SOCLE, couvrir=False)
    f.prisme(a, 'couleurs', fer, poly, y0 + SOCLE, y0 + BAS_COTE, couvrir=False)
    f.prisme(a, 'couleurs', fer, nef, y0 + BAS_COTE, y0 + NEF, couvrir=False)
    # Toits : deux appentis, puis la nef à deux pans, qui débordent un peu
    d = 0.6
    for u0, u1 in ((-d, cote), (lg + d, lg - cote)):
        yb, yh = y0 + BAS_COTE - 0.15, y0 + BAS_COTE + 1.9
        s = [pignon.pt(u0, yb, d), pignon.pt(u1, yh, d), pignon.pt(u1, yh, -long - d), pignon.pt(u0, yb, -long - d)]
        uv = [(0, 0), (0, 4), (long / 2, 4), (long / 2, 0)]
        a.ajouter('ardoise', toit, s, [(0, 1, 2, 3), (3, 2, 1, 0)], [uv, uv[::-1]])
        for e in (0.0, -long):  # joue de l'appentis
            s = [pignon.pt(min(max(u0, 0), lg), yb, e), pignon.pt(u1, yb, e), pignon.pt(u1, yh, e)]
            a.ajouter('couleurs', fer, s, [(0, 1, 2), (2, 1, 0)], None)
    m = lg / 2
    for u0 in (cote - d, lg - cote + d):
        yb, yh = y0 + NEF - 0.2, y0 + FAITE
        s = [pignon.pt(u0, yb, d), pignon.pt(m, yh, d), pignon.pt(m, yh, -long - d), pignon.pt(u0, yb, -long - d)]
        uv = [(0, 0), (0, 5), (long / 2, 5), (long / 2, 0)]
        a.ajouter('ardoise', toit, s, [(0, 1, 2, 3), (3, 2, 1, 0)], [uv, uv[::-1]])
    for e in (0.0, -long):
        s = [pignon.pt(cote, y0 + NEF, e), pignon.pt(lg - cote, y0 + NEF, e), pignon.pt(m, y0 + FAITE - 0.15, e)]
        a.ajouter('couleurs', fer, s, [(0, 1, 2), (2, 1, 0)], None)
    # Lanternon d'aération sur le faîte
    p = f.orienter([xz(m - 1.3, -2.5), xz(m + 1.3, -2.5), xz(m + 1.3, -long + 2.5), xz(m - 1.3, -long + 2.5)])
    f.prisme(a, 'couleurs', a.rgb(VERRE), p, y0 + FAITE - 1.2, y0 + FAITE + LANTERNON * 0.6, couvrir=False)
    f.toit_croupe(a, 'couleurs', toit, f.decaler(p, 0.35), y0 + FAITE + LANTERNON * 0.6, 0.8)
    parapet(a, pierre)
    if not a.detail:
        return
    for face in (pignon, o.Face(a, poly[2], poly[3])):  # pignons : deux niveaux de baies dans la nef, un dans les bas-côtés
        travee(face, 0.2, cote, y0 + SOCLE, y0 + BAS_COTE - 0.2, fer)
        travee(face, lg - cote, lg - 0.2, y0 + SOCLE, y0 + BAS_COTE - 0.2, fer)
        travee(face, cote, m, y0 + SOCLE, y0 + BAS_COTE - 0.2, fer)
        travee(face, m, lg - cote, y0 + SOCLE, y0 + BAS_COTE - 0.2, fer)
        demi = m - cote - 0.7
        pts = [(m + demi * math.cos(math.pi * i / 10), y0 + BAS_COTE + 0.5 + (FAITE - BAS_COTE - 2.0) * math.sin(math.pi * i / 10)) for i in range(11)]
        face.poly((1.0, 1.0, 1.0, 1.0), pts, 0.08, 'treillis')
        for (ua, ya), (ub, yb) in zip(pts, pts[1:]):
            f.poutre(a, 'couleurs', fer, face.pt(ua, ya, 0.12), face.pt(ub, yb, 0.12), 0.2)
        face.bloc(fer, cote, lg - cote, y0 + BAS_COTE - 0.1, y0 + BAS_COTE + 0.3, 0.2, dessous=True)
        # Porte à deux battants, au milieu
        face.plaque(a.rgb('#6f5b42'), m - 1.4, m + 1.4, y0, y0 + 3.0, 0.26)
        face.plaque(fer, m - 0.05, m + 0.05, y0, y0 + 3.0, 0.29)
        face.bloc(fer, m - 1.6, m + 1.6, y0 + 3.0, y0 + 3.2, 0.32)
    for p_, q_ in ((poly[1], poly[2]), (poly[3], poly[0])):
        face = o.Face(a, p_, q_)
        n = round(face.lg / 4.4)
        for k in range(n):
            travee(face, face.lg * k / n, face.lg * (k + 1) / n, y0 + SOCLE, y0 + BAS_COTE - 0.4, fer)
    for p_, q_ in ((nef[1], nef[2]), (nef[3], nef[0])):  # jour de la nef, au-dessus des appentis
        face = o.Face(a, p_, q_)
        face.plaque((1.0, 1.0, 1.0, 1.0), 0.3, face.lg - 0.3, y0 + BAS_COTE + 2.0, y0 + NEF - 0.35, 0.05, 'treillis')


def parapet(a, pierre):
    """Mur du quai en hémicycle : du pied de la cale jusqu'à hauteur d'appui, tablette de pierre."""
    for mur in a.monument['murs']:
        ligne, e = mur['ligne'], mur['epaisseur'] / 2
        cx, cz = a.monument['repere']['centre']
        for p, q in zip(ligne, ligne[1:]):
            quad = []
            for (x, z), s in ((p, -1), (q, -1), (q, 1), (p, 1)):
                r = math.hypot(x - cx, z - cz)
                quad.append((x + (x - cx) / r * e * s, z + (z - cz) / r * e * s))
            quad = f.orienter(quad)
            sols = [a.sol(x, z) for x, z in quad]
            haut = max(sols) + mur['hauteur']
            f.prisme(a, 'taille', pierre, quad, min(sols) - 1.2, haut)
            f.prisme(a, 'couleurs', a.rgb('#d6cbb4'), f.decaler(quad, 0.08), haut, haut + 0.14)
