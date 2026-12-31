"""
Porte Saint-Pierre de Nantes (#832), dite aussi manoir Guéguen : porte de ville des XIIIe et XVe siècles, surélevée vers 1500 d'un
logis d'évêque. Murs de schiste brun, croisées de tuffeau, deux lucarnes à gâble du côté de la place, comble
d'ardoise à croupe, souche de brique, tourelle d'escalier claire au sud.

État de 1880 : la porte fait partie de l'évêché, dont elle n'est dégagée qu'en 1910. Dessin de 1893 (source `porte-karl`) : aile à deux
étages collée au sud, bâtiment bas le long de la rue de l'Évêché, mur de terrasse devant l'arche. On ne passe pas dessous.

Repère : u le long de la façade (du nord au sud), v vers la place, y depuis le sol.
"""
import math

import formes as f
import gothique as go
import ordonnance as o
from chateau_des_ducs import a_pignons, dessin_meneaux, lucarne, souche


def dessin_schiste(x, y):
    """Moellons plats de schiste : lits de 8 à 12 cm, pierres longues, brunes, grises ou rouille, joints clairs et fins."""
    lits = (0, 7, 13, 21, 27, 35, 42, 50, 56, 64, 71, 77, 85, 92, 99, 106, 114, 121, 128)
    k = next(i for i in range(len(lits) - 1) if y < lits[i + 1])
    decalage = int(37 * f._bruit(k, 3, 51))
    pierre, dx = divmod((x + decalage) % 128, 21 + k % 3 * 11)
    if y == lits[k] or dx == 0:
        return (250, 244, 232)
    t, v = f._bruit(pierre, k, 52), 196 + int(54 * f._bruit(pierre, k, 53)) + int(14 * f._bruit(x, y, 54)) - 7
    return (v, v - 4 - int(10 * t), v - 8 - int(26 * t))


TEXTURES = {'schiste': dessin_schiste, 'meneaux': dessin_meneaux, 'taille': o.dessin_taille, 'ardoise': o.dessin_ardoise,
            'croisee': o.dessin_croisee}

SCHISTE, TUFFEAU, CLAIR, ENDUIT = '#a29685', '#e9e0ca', '#f0e8d4', '#d8ceb8'
ARDOISE, OMBRE, BOIS, HERBE = '#727a83', '#3f3d3a', '#5d4532', '#8d9462'

EGOUT, FAITE = 20.5, 26.5                   # m : haut des murs (IGN : 21 m), faîtage
ARCHE, DEMI, NAISSANCE = 7.1, 1.9, 6.0      # m : axe en u, demi-largeur, naissance de l'arc brisé
TERRASSE, PARAPET, AVANT = 1.8, 2.6, 3.2   # m : sol et mur de la terrasse, au-dessus de la place ; sa profondeur devant la façade


def construire(a):
    r = a.monument['repere']
    (cx, cz), (tx, tz) = r['centre'], r['axe']
    lg = math.hypot(tx, tz)
    tx, tz = tx / lg, tz / lg

    def monde(u, v):
        return cx + tx * u + tz * v, cz + tz * u - tx * v
    pieces = {p['id']: f.orienter(p['emprise']) for p in a.monument['pieces']}
    sols = [a.sol(*p) for poly in pieces.values() for p in poly]
    g, bas = sorted(sols)[len(sols) // 2], min(sols) - 0.6
    logis(a, monde, pieces['logis'], g, bas)
    tourelle(a, monde, g, bas)
    aile(a, monde, pieces['aile'], g, bas)
    batiment_bas(a, monde, pieces['batiment-bas'], g, bas)
    terrasse(a, monde, pieces['terrasse'], g, bas)


def logis(a, monde, poly, g, bas):
    schiste, clair = a.rgb(SCHISTE), a.rgb(CLAIR)
    f.prisme(a, 'schiste', schiste, poly, bas, g + EGOUT, couvrir=False)
    # Comble : croupe au nord, contre la tourelle au sud
    if a.detail:
        f.prisme(a, 'couleurs', go.ombrer(clair, 0.92), f.decaler(poly, 0.18), g + EGOUT - 0.3, g + EGOUT, couvrir=True)
    toit = f.decaler(poly, 0.25)
    n0, n1 = monde(4.4, -4.1), monde(15.2, -4.0)
    faite = [(x, g + FAITE, z) for x, z in (n0, n1)]
    centre = f.centre(toit)
    for p, q in zip(toit, toit[1:] + toit[:1]):
        m = ((p[0] + q[0]) / 2, (p[1] + q[1]) / 2)
        pts = [(p[0], g + EGOUT, p[1]), (q[0], g + EGOUT, q[1])]
        haut = [min(faite, key=lambda s, e=e: math.dist((s[0], s[2]), e)) for e in (q, p)]
        pts += haut if haut[0] != haut[1] else haut[:1]
        go.pan(a, 'ardoise', a.rgb(ARDOISE), pts, (m[0] - centre[0], 3, m[1] - centre[1]))

    place = o.Face(a, monde(15.6, 0), monde(0, 0))          # vue de la place : u de gauche (sud) à droite
    if (place.nx * (monde(0, 5)[0] - monde(0, 0)[0]) + place.nz * (monde(0, 5)[1] - monde(0, 0)[1])) < 0:
        place = o.Face(a, monde(0, 0), monde(15.6, 0))
    gauche = place.p == monde(15.6, 0)

    def u(depuis_le_nord):
        return 15.6 - depuis_le_nord if gauche else depuis_le_nord
    for x in (3.5, 10.5):
        if a.detail:
            lucarne(a, place, u(x), g + EGOUT - 0.1, 2.3, 2.7, 3.6)
        else:
            place.bloc(clair, u(x) - 1.15, u(x) + 1.15, g + EGOUT, g + EGOUT + 2.6, 0.1, depuis=-2.4)
            cote, y, sommet = 1.4, g + EGOUT + 2.6, g + EGOUT + 6.2
            place.poly(clair, [(u(x) - cote, y), (u(x) + cote, y), (u(x), sommet)], 0.1)
            for s in (-1, 1):
                go.pan(a, 'couleurs', a.rgb(ARDOISE), [place.pt(u(x) + s * cote, y, 0.1), place.pt(u(x), sommet, 0.1), place.pt(u(x), sommet - 1.6, -4.0),
                                                       place.pt(u(x) + s * cote, y, -2.6)], (place.ux * s, 1, place.uz * s))
    angle = place.angle
    souche(a, *monde(2.6, -4.1), g + FAITE - 5.0, g + FAITE + 2.6, 1.0, 2.0, angle)
    # Arche : pierres arrachées autour, porte de bois au fond de l'ombre
    demi = DEMI + 0.75
    arc = [(-1, 0.0), (1, 0.0)] + [(s * k, h) for s, k, h in ((1, 1.0, 0), (1, 0.8, 1.15), (1, 0.45, 1.95), (1, 0.0, 2.4), (-1, 0.45, 1.95), (-1, 0.8, 1.15), (-1, 1.0, 0))]
    pied = g + TERRASSE

    def ogive(d, plus):
        return [(u(ARCHE) + arc[0][0] * d, pied), (u(ARCHE) + d, pied)] + [(u(ARCHE) + x * d, g + NAISSANCE + h * d / DEMI + plus) for x, h in arc[2:]]
    if a.detail:
        place.poly(go.ombrer(schiste, 0.72), ogive(demi, 0.1), 0.05, 'schiste')
    place.poly(a.rgb(OMBRE), ogive(DEMI, 0.0), 0.09)
    if not a.detail:
        return
    place.plaque(a.rgb(BOIS), u(ARCHE) - DEMI + 0.25, u(ARCHE) + DEMI - 0.25, pied, g + NAISSANCE - 0.4, 0.13)
    for x in (-0.02, DEMI - 0.3, -DEMI + 0.26):
        place.plaque(a.rgb(OMBRE), u(ARCHE) + x, u(ARCHE) + x + 0.05, pied, g + NAISSANCE - 0.4, 0.15)
    for x, y, demi_l, h in ((9.6, 15.4, 0.8, 2.6), (12.6, 15.6, 0.45, 1.9), (9.6, 10.9, 0.8, 2.4)):
        fenetre(a, place, u(x), g + y, demi_l, h)
    # Bout nord, sur la rue : deux croisées l'une sur l'autre
    nord = max((o.Face(a, p, q) for p, q in zip(poly, poly[1:] + poly[:1])),
               key=lambda c: (c.nx * -tx_(monde)[0] + c.nz * -tx_(monde)[1]) if 4 < c.lg < 7 else -9)
    for y, h in ((15.4, 2.6), (10.9, 2.4)):
        fenetre(a, nord, nord.lg * 0.5, g + y, 0.8, h)
    # Côté ville : deux jours, rien de plus n'est connu
    ville = max((o.Face(a, p, q) for p, q in zip(poly, poly[1:] + poly[:1])), key=lambda c: c.lg if c.nx * place.nx + c.nz * place.nz < 0 else 0)
    for x, y in ((0.62, 15.6), (0.62, 10.8), (0.3, 15.6)):
        fenetre(a, ville, ville.lg * x, g + y, 0.6, 1.9)


def tx_(monde):
    """Direction du nord vers le sud, le long de la façade."""
    p, q = monde(0, 0), monde(1, 0)
    return q[0] - p[0], q[1] - p[1]


def fenetre(a, face, u, y, demi, haut):
    """Croisée de pierre, dans un encadrement de tuffeau harpé."""
    clair = go.ombrer(a.rgb(CLAIR), 0.93)
    face.plaque(clair, u - demi - 0.24, u + demi + 0.24, y - 0.24, y + haut + 0.28, 0.04)
    for k in range(3):
        v = y + haut * (0.08 + 0.36 * k)
        face.plaque(clair, u - demi - 0.46, u + demi + 0.46, v, v + 0.36, 0.035)
    face.image('meneaux', u - demi, u + demi, y, y + haut, 0.07)


def tourelle(a, monde, g, bas):
    """Vis d'escalier à six pans, au sud : bas empâté de schiste, haut de tuffeau, flèche d'ardoise."""
    clair = a.rgb(TUFFEAU)
    c = monde(17.0, -4.2)
    tour = math.atan2(tx_(monde)[1], tx_(monde)[0])
    pans = f.orienter([(c[0] + 2.4 * math.cos(tour + math.pi * k / 4 + math.pi / 8), c[1] + 2.4 * math.sin(tour + math.pi * k / 4 + math.pi / 8)) for k in range(8)])
    haut = EGOUT + 2.6
    f.prisme(a, 'schiste', a.rgb(SCHISTE), [monde(15.4, -1.9), monde(19.4, -1.9), monde(19.4, -6.6), monde(15.4, -6.6)], bas, g + 12.6,
             matiere_dessus='couleurs')
    f.prisme(a, 'taille', clair, pans, g + 12.0, g + haut, couvrir=False)
    if a.detail:
        f.prisme(a, 'couleurs', go.ombrer(clair, 0.9), f.decaler(pans, 0.22), g + haut - 0.4, g + haut)
    f.cone(a, 'ardoise', a.rgb(ARDOISE), f.decaler(pans, 0.35), g + haut, (c[0], g + haut + 6.6, c[1]))
    if a.detail:
        f.poutre(a, 'couleurs', a.rgb(OMBRE), (c[0], g + haut + 6.4, c[1]), (c[0], g + haut + 8.0, c[1]), 0.07)
        for p, q in zip(pans, pans[1:] + pans[:1]):
            face = o.Face(a, p, q)
            if face.nx * tx_(monde)[0] + face.nz * tx_(monde)[1] > 0.8:
                for y in (13.6, 16.6, 19.6):
                    face.plaque(a.rgb(OMBRE), face.lg / 2 - 0.25, face.lg / 2 + 0.25, g + y, g + y + 0.9, 0.05)


def aile(a, monde, poly, g, bas):
    """Aile de l'évêché : deux étages de fenêtres au-dessus de la terrasse, comble d'ardoise à lucarnes basses."""
    enduit, egout, faite = a.rgb(ENDUIT), 10.5, 15.5
    f.prisme(a, 'couleurs', enduit, poly, bas, g + egout, couvrir=False)
    a_pignons(a, poly, g + egout, g + faite, enduit, 'couleurs')
    souche(a, *monde(30.2, -6.2), g + faite - 1.5, g + faite + 1.6, 0.8, 1.6, math.atan2(tx_(monde)[1], tx_(monde)[0]))
    if not a.detail:
        return
    for face in (o.Face(a, p, q) for p, q in zip(poly, poly[1:] + poly[:1])):
        if face.lg < 10:
            continue
        devant = math.dist(face.xz(face.lg / 2), monde(23.3, 0)) < 6
        face.bloc(go.ombrer(enduit, 0.9), 0, face.lg, g + egout - 0.35, g + egout, 0.3, dessous=True)
        for k in range(5):
            u = face.lg * (k + 0.5) / 5
            if min(math.dist(face.xz(u), monde(17.0, -4.2)), 9) < 3.2:
                continue
            for y in (TERRASSE + 1.0, 6.9):
                face.plaque(go.ombrer(enduit, 1.1), u - 0.72, u + 0.72, g + y - 0.15, g + y + 2.25, 0.03)
                face.image('croisee', u - 0.55, u + 0.55, g + y, g + y + 2.1)
            if devant and k in (1, 3):
                face.bloc(go.ombrer(enduit, 0.95), u - 0.65, u + 0.65, g + egout + 0.4, g + egout + 2.0, -0.35, depuis=-2.2)
                face.plaque(a.rgb(OMBRE), u - 0.4, u + 0.4, g + egout + 0.75, g + egout + 1.75, -0.31)


def batiment_bas(a, monde, poly, g, bas):
    """Bâtiment bas de l'évêché, le long de la rue : mur presque aveugle."""
    mur, egout, faite = go.ombrer(a.rgb(ENDUIT), 0.94), 6.2, 9.5
    f.prisme(a, 'couleurs', mur, poly, bas, g + egout, couvrir=False)
    a_pignons(a, poly, g + egout, g + faite, mur, 'couleurs')
    if not a.detail:
        return
    for face in (o.Face(a, p, q) for p, q in zip(poly, poly[1:] + poly[:1])):
        if face.lg < 10:
            continue
        face.bloc(go.ombrer(mur, 0.86), 0, face.lg, g - 0.5, g + 0.9, 0.08)
        face.bloc(go.ombrer(mur, 0.9), 0, face.lg, g + egout - 0.25, g + egout, 0.22, dessous=True)
        for k in range(4):
            u = face.lg * (k + 0.5) / 4
            face.plaque(go.ombrer(mur, 1.08), u - 0.6, u + 0.6, g + 3.3, g + 5.2, 0.03)
            face.image('croisee', u - 0.45, u + 0.45, g + 3.45, g + 5.05)


def terrasse(a, monde, poly, g, bas):
    """Jardin de l'évêché au niveau de l'arche, derrière un mur bas."""
    schiste = a.rgb(SCHISTE)
    f.dessus(a, 'couleurs', a.rgb(HERBE), poly, g + TERRASSE)
    mur = [monde(0.05, 0.0), monde(0.4, AVANT), monde(33, AVANT), monde(33, -3), monde(31, -3)]
    for p, q in zip(mur, mur[1:]):
        face = o.Face(a, q, p)
        f.prisme(a, 'schiste', schiste, [face.xz(0, 0), face.xz(face.lg, 0), face.xz(face.lg, -0.5), face.xz(0, -0.5)], bas, g + PARAPET - 0.18, couvrir=False)
        f.prisme(a, 'couleurs', go.ombrer(a.rgb(TUFFEAU), 0.8), [face.xz(-0.06, 0.08), face.xz(face.lg + 0.06, 0.08), face.xz(face.lg + 0.06, -0.58), face.xz(-0.06, -0.58)],
                 g + PARAPET - 0.18, g + PARAPET)
