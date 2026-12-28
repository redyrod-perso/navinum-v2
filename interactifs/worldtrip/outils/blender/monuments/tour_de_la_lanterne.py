"""
Tour de la Lanterne de La Rochelle vers 1880 (#720) : phare, puis prison (les quatre sergents, 1822), au bout ouest du mur de mer.

Tour ronde de 20 m, puis une flèche de pierre à huit pans, HAUTE ET POINTUE, jusqu'à 55 m : fenêtres sous leurs gâbles, contreforts, galerie
au tiers de la montée, crochets sur les arêtes ; tourelle d'escalier au nord-ouest.

ÉTAT DE 1880, avant les travaux du XXe siècle : parapet uni, SANS créneaux ni corbeaux ; galerie usée, sans balustrade ; tourelle au sommet
arrondi, sans pinacle (photographie 34FI 3514 de 1884, « état actuel » de Juste Lisch, gravure 16FI 16 de 1868, dessin 17FI 43 publié en 1873).

Emprise : IGN ; proportions : coupe cotée de Viollet-le-Duc, à l'échelle des 55 m. Dessin plausible : nombre et place exacts des baies, des
fenêtres et des contreforts, part de la galerie déjà tombée.
"""
import math

import formes as f
import gothique as go
import ordonnance as o
import pierre_usee as pu

TEXTURES = {'calcaire': pu.dessin_calcaire}

FER, BOIS = '#4a4641', '#6b5642'
CENTRE, RAYON = (-265.45, 259.95), 8.3
HAUT, SOL_HAUT = 20.0, 18.9             # m au-dessus du pied : parapet, terrasse
GALERIE, POINTE = 30.4, 53.6
BASE, EN_GALERIE, RETRAIT = 5.2, 3.75, 0.35      # apothèmes de la flèche : à la terrasse, sous la galerie ; retrait au-dessus
TOURELLE, FIN_TOURELLE = (-269.25, 255.75, 1.6), 38.2
BAIES = [(-90, 1.0, 0.16, 1.2), (-60, 7.5, 0.6, 1.1), (-110, 12.0, 0.5, 1.0), (-30, 14.0, 0.5, 0.9), (10, 13.0, 0.5, 1.3), (45, 5.2, 1.3, 1.5), (60, 12.0, 0.6, 1.3),
         (90, 9.0, 0.16, 1.3), (110, 5.0, 1.2, 1.5), (125, 12.4, 0.6, 1.3), (160, 8.0, 0.5, 1.0), (185, 13.0, 0.5, 1.1), (200, 4.0, 0.16, 1.3), (230, 9.0, 0.5, 1.0)]
PORTE = (-75, 0.05, 1.2, 2.3)


def au_pourtour(degres):
    t = math.radians(degres)
    return CENTRE[0] + RAYON * math.cos(t), CENTRE[1] + RAYON * math.sin(t)


def construire(a):
    pied = a.sol(*CENTRE)
    haut = a.sol(CENTRE[0] + 6, CENTRE[1] - 8.5)          # le sol monte côté ville
    patine = pu.Patine(a, *pu.TEINTES, min(pied, haut), (pied + HAUT, pied + GALERIE), 113)
    plan = f.cercle(*CENTRE, RAYON, 44 if a.detail else 16)
    rangs = [-2, 0.5, 2, 3.5, 5, 6.8, 8.6, 10.4, 12.2, 14, 15.8, 17.4, SOL_HAUT, HAUT] if a.detail else [-2, 1.5, 7, 13, SOL_HAUT - 0.8, HAUT]
    tour = pu.Murs(a, plan, [(pied - 2, 0.8), (pied + 2.5, 0.4), (pied + 8, 0.0)], [pied + y for y in rangs], patine)
    if a.detail:
        for degres, y, large, h in BAIES:
            tour.baie(*au_pourtour(degres), max(pied + y, haut + 0.4 if degres < 0 else 0), large, h)
        x, z = au_pourtour(PORTE[0])
        tour.baie(x, z, haut + PORTE[1], PORTE[2], PORTE[3], 0.5, BOIS, cintre=True)
    tour.dessiner()
    pu.cordon(tour, pied + SOL_HAUT - 0.3, 0.18, 0.4)
    pu.couronne(tour, pied + HAUT, 0.7, HAUT - SOL_HAUT, 0.9)
    fleche(a, pied, patine)
    tourelle(a, pied, patine)


def octogone(apotheme):
    """Huit pans, quatre tournés vers les points cardinaux."""
    return go.anneau(*CENTRE, apotheme / math.cos(math.pi / 8), 8, math.pi / 8)


def apotheme(y):
    """Demi-largeur de la flèche à y m du pied."""
    if y <= GALERIE:
        return BASE + (EN_GALERIE - BASE) * (y - SOL_HAUT) / (GALERIE - SOL_HAUT)
    return (EN_GALERIE - RETRAIT) * (POINTE - y) / (POINTE - GALERIE) + 0.16


def fleche(a, pied, patine):
    bas = pu.Murs(a, octogone(EN_GALERIE), [(pied + SOL_HAUT, BASE - EN_GALERIE), (pied + GALERIE, 0.0)],
                  [pied + SOL_HAUT + (GALERIE - SOL_HAUT) * k / (6 if a.detail else 2) for k in range(7 if a.detail else 3)], patine)
    bas.dessiner()
    r0 = EN_GALERIE - RETRAIT
    n = 12 if a.detail else 3
    haut = pu.Murs(a, octogone(r0), [(pied + GALERIE, 0.16), (pied + POINTE, 0.16 - r0)], [pied + GALERIE + (POINTE - GALERIE) * k / n for k in range(n + 1)], patine)
    haut.dessiner()
    f.dessus(a, 'couleurs', patine.unie(CENTRE[0], pied + GALERIE, CENTRE[1], 0.9), octogone(EN_GALERIE), pied + GALERIE + 0.01)
    if a.detail:
        pu.consoles(bas, pied + GALERIE - 0.1, pas=0.85, large=0.32, reste=0.86, graine='galerie')
    else:
        pu.bandeau(bas, pied + GALERIE)
    x, z = CENTRE
    clair = patine.unie(x, pied + POINTE, z)
    o.revolution(a, 'couleurs', clair, x, z, [(0.18, pied + POINTE - 0.3), (0.42, pied + POINTE + 0.1), (0.34, pied + POINTE + 0.5), (0.05, pied + POINTE + 0.75)], 8 if a.detail else 4)
    f.poutre(a, 'couleurs', a.rgb(FER), (x, pied + POINTE + 0.6, z), (x, pied + 55.4, z), 0.07)
    for k in range(8):
        t = math.pi / 4 * k
        dx, dz = math.cos(t), math.sin(t)
        if k % 2 == 0:
            fenetre(a, pied, patine, dx, dz)
        elif math.dist((x + dx * 5, z + dz * 5), TOURELLE[:2]) > 2:
            contrefort(a, pied, patine, dx, dz)
    if a.detail:
        crochets(a, pied, patine)


def crochets(a, pied, patine):
    """Crochets de pierre sur les huit arêtes, de plus en plus petits."""
    for k in range(8):
        t = math.pi / 8 + math.pi / 4 * k
        dx, dz = math.cos(t), math.sin(t)
        for y in [SOL_HAUT + 2.2 + 2.2 * i for i in range(4)] + [GALERIE + 1.6 + 1.95 * i for i in range(11)]:
            r = apotheme(y) / math.cos(math.pi / 8) - 0.05
            px, pz = CENTRE[0] + dx * r, CENTRE[1] + dz * r
            go.crochet(a, patine.unie(px, pied + y, pz, 0.95), px, pied + y, pz, dx, dz, 0.42 if y < GALERIE + 12 else 0.3)


def contrefort(a, pied, patine, dx, dz):
    """Contrefort à un ressaut, du pied de la flèche presque à la galerie."""
    r = 3.4
    x, z = CENTRE[0] + dx * r, CENTRE[1] + dz * r
    y = pied + SOL_HAUT
    go.contrefort(a, patine(x + dx * 2, y + 5, z + dz * 2), x, z, dx, dz, 1.0, [(y, y + 4.6, 2.75), (y + 5.6, y + 9.0, 1.75)], 'calcaire', depuis=0.2)


def fenetre(a, pied, patine, dx, dz):
    """Fenêtre à deux lancettes dans sa lucarne de pierre, sous un gâble à crochets entre deux pinacles."""
    y, demi = pied + SOL_HAUT, 1.15
    x, z = CENTRE[0] + dx * (BASE + 0.12), CENTRE[1] + dz * (BASE + 0.12)
    p, q = (x + dz * demi, z - dx * demi), (x - dz * demi, z + dx * demi)
    face = o.Face(a, p, q)
    if face.nx * dx + face.nz * dz < 0:
        face = o.Face(a, q, p)
    pierre = patine.unie(x, y + 3, z, 0.84)
    face.bloc(patine(x, y + 3, z), 0, 2 * demi, y, y + 3.9, 0.0, 'calcaire', depuis=-1.3)
    go.baie(face, pierre, demi, 0.62, y + 0.7, y + 2.5, 1.0, matiere=None, unie='#2f2d2a', e=0.03, cadre=0.2)
    go.gable(face, pierre, demi, demi, y + 3.4, 2.5, e=0.16, epais=0.2, depuis=-0.9)
    if a.detail:
        face.bloc(pierre, demi - 0.05, demi + 0.05, y + 0.7, y + 2.75, 0.14, depuis=0.05)
        for s in (-1, 1):               # têtes des deux lancettes : un meneau qui s'ouvre en deux branches
            face.poly(pierre, [(demi, y + 2.45), (demi + 0.07, y + 2.45), (demi + 0.62, y + 3.0), (demi + 0.5, y + 3.05)] if s > 0 else [(demi, y + 2.45), (demi - 0.5, y + 3.05), (demi - 0.62, y + 3.0), (demi - 0.07, y + 2.45)], 0.1)
        for s in (-1, 1):
            px, pz = face.xz(demi + s * (demi - 0.02), 0.02)
            go.pinacle(a, pierre, px, pz, y + 2.2, 0.34, 1.6, 3.4, face.angle, 2)


def tourelle(a, pied, patine):
    """Tourelle d'escalier, contre la flèche au nord-ouest : fût uni, sommet arrondi, passage vers la galerie."""
    x, z, r = TOURELLE
    y0, y1 = pied + SOL_HAUT, pied + FIN_TOURELLE
    n = 14 if a.detail else 8
    rangs = [y0 + (y1 - y0) * k / (9 if a.detail else 2) for k in range(10 if a.detail else 3)]
    murs = pu.Murs(a, f.cercle(x, z, r, n), [(y0, 0.0)], rangs, patine)
    if a.detail:
        for k, y in enumerate((3, 6.5, 10, 13.5, 16.5)):
            t = math.radians(200 + 35 * (k % 3))
            murs.baie(x + r * math.cos(t), z + r * math.sin(t), y0 + y, 0.2, 0.9, 0.25)
        pu.cordon(murs, y0 + 13, 0.12, 0.25)
    murs.dessiner()
    pu.cordon(murs, y1 - 0.25, 0.14, 0.25)
    coul = patine.unie(x, y1, z, 0.92)
    o.revolution(a, 'couleurs', coul, x, z, [(r, y1), (r * 0.88, y1 + 0.55), (r * 0.6, y1 + 1.0), (0.15, y1 + 1.25)], n)
    dx, dz = CENTRE[0] - x, CENTRE[1] - z
    lg = math.hypot(dx, dz)
    m = r + (lg - r - 3.3) / 2
    f.boite(a, 'couleurs', patine.unie(x, pied + GALERIE, z, 0.9), x + dx / lg * m, z + dz / lg * m, lg - r - 2.4, 1.3, pied + GALERIE - 1.2, pied + GALERIE, math.atan2(dz, dx))
