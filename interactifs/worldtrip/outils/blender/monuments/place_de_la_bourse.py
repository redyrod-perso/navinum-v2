"""
Place de la Bourse (#553), ancienne place Royale, Jacques puis Ange-Jacques Gabriel, 1730-1755 : hôtel de la Bourse au nord,
hôtel des Fermes (Douanes) au sud, pavillon central à fronton entre leurs ailes. Ordonnance commune : arcades à mascarons au
rez-de-chaussée, deux étages réunis par des pilastres ioniques, corniche, balustrade à pots à feu, combles brisés d'ardoise à
lucarnes ; aux angles sur le fleuve, des pavillons à quatre colonnes engagées et fronton sculpté, coiffés d'un lanternon.

Emprises : IGN, simplifiées dans 1880.json. Proportions relevées sur les photographies du domaine public citées par la règle
`place-de-la-bourse` (vers 1870 et 1900). Hauteurs déduites de ces vues et de la hauteur de l'IGN. Voir ordonnance.py.
"""
import math

import formes as f
import ordonnance as o

TEXTURES = {'taille': o.dessin_taille, 'croisee': o.dessin_croisee, 'balcon': o.dessin_balcon, 'refends': o.dessin_refends, 'ardoise': o.dessin_ardoise,
            'balustres': o.dessin_balustres, 'modillons': o.dessin_modillons}

PIERRE = '#ebdcb9'
CLAIRE = '#efe2c4'
SCULPTURE = '#d9c79f'
VITRE = '#4a555e'
OMBRE = '#3d4045'
BOIS = '#6b5a45'
FER = '#33363a'
ARDOISE = '#8b8e93'
PLOMB = '#a7adb2'

RDC, ETAGES, ENTABLEMENT, BALUSTRADE = 6.0, 7.8, 1.3, 1.0   # m
BRISIS = 4.0
TRAVEE = 4.1
PLACE = (-64, -10)   # la fontaine : les façades tournées vers elle sont ordonnancées


def dans(x, z, poly):
    """Vrai si (x, z) est dans le polygone."""
    c = False
    for (xa, za), (xb, zb) in zip(poly, poly[1:] + poly[:1]):
        if (za > z) != (zb > z) and x < (xb - xa) * (z - za) / (zb - za) + xa:
            c = not c
    return c


def noble(p, q):
    """Façade ordonnancée : tournée vers la place (à moins de 75 m) ou vers le fleuve."""
    nx, nz = f.exterieure(p, q)
    mx, mz = (p[0] + q[0]) / 2, (p[1] + q[1]) / 2
    dx, dz = PLACE[0] - mx, PLACE[1] - mz
    return nx > 0.6 or (math.hypot(dx, dz) < 75 and dx * nx + dz * nz > 8)


def nombre_de_travees(face, pavillon):
    if pavillon:
        return 5 if face.lg > 16 else 3
    return max(1, round(face.lg / TRAVEE))


def pilastre(face, u, y0, y1, claire, engagee=False):
    if engagee:  # colonne engagée des pavillons
        x, z = face.xz(u, 0.35)
        o.colonne(face.a, claire, x, z, y0, y1, 0.42, face.angle, False, 10)
        return
    face.bloc(claire, u - 0.36, u + 0.36, y0 + 0.5, y1 - 0.45, 0.16, 'taille', dessus=False)
    face.bloc(claire, u - 0.45, u + 0.45, y0, y0 + 0.5, 0.24)
    face.bloc(claire, u - 0.5, u + 0.5, y1 - 0.45, y1, 0.28, dessous=True)


def travee(a, face, u, g, riche, avant_corps=False, porte=False):
    """Une travée : arcade et mascaron, porte-fenêtre à balcon, fenêtre du second étage."""
    claire = a.rgb(CLAIRE)
    e1 = g + RDC
    if not riche:  # arrière et rues : baies seules
        face.baie(a.rgb(OMBRE), u, 0.85, g + 0.1, g + 3.6, 0.05, 4)
        face.image('croisee', u - 0.75, u + 0.75, e1 + 0.8, e1 + 3.7)
        face.image('croisee', u - 0.75, u + 0.75, e1 + 4.9, e1 + 6.8)
        return
    face.baie(claire, u, 1.42, g, g + 3.75, 0.05, 6)
    face.baie(a.rgb(BOIS if porte else VITRE), u, 1.15, g, g + 3.75, 0.09, 6)
    if not porte:
        for d in (-0.4, 0.4):
            face.plaque(claire, u + d - 0.04, u + d + 0.04, g, g + 4.75, 0.11)
    face.plaque(claire, u - 1.15, u + 1.15, g + 3.65, g + 3.85, 0.12)
    face.bloc(a.rgb(SCULPTURE), u - 0.3, u + 0.3, g + 4.75, g + 5.5, 0.38, dessous=True)  # mascaron
    if avant_corps:  # milieu du pavillon : grande baie cintrée et œil-de-bœuf
        face.baie(claire, u, 1.15, e1 + 0.45, e1 + 3.3, 0.05, 8)
        face.baie(a.rgb(VITRE), u, 0.92, e1 + 0.45, e1 + 3.3, 0.08, 8)
        for d in (-0.45, 0, 0.45):
            face.plaque(claire, u + d - 0.04, u + d + 0.04, e1 + 0.45, e1 + 4.05, 0.1)
        for y in (1.4, 2.35, 3.3):
            face.plaque(claire, u - 0.92, u + 0.92, e1 + y - 0.04, e1 + y + 0.04, 0.1)
        for r, c, e in ((0.85, SCULPTURE, 0.12), (0.55, VITRE, 0.15)):
            face.poly(a.rgb(c), [(u + r * math.cos(math.pi * k / 5), e1 + 5.75 + r * 1.1 * math.sin(math.pi * k / 5)) for k in range(10)], e)
    else:
        face.image('croisee', u - 0.9, u + 0.9, e1 + 0.4, e1 + 3.95)
        face.bloc(claire, u - 1.0, u + 1.0, e1 + 4.0, e1 + 4.2, 0.28)
        face.image('croisee', u - 0.85, u + 0.85, e1 + 4.85, e1 + 6.95)
        face.bloc(a.rgb(SCULPTURE), u - 0.2, u + 0.2, e1 + 6.8, e1 + 7.25, 0.2, dessous=True)  # agrafe
    face.image('balcon', u - 1.15, u + 1.15, e1 + 0.35, e1 + 1.2, 0.3)  # fer forgé


def lucarne(a, face, u, y, retrait):
    """Lucarne de pierre à fronton cintré sur le brisis."""
    claire = a.rgb(CLAIRE)
    avant, fond = -retrait + 0.1, -retrait - 1.9
    face.bloc(claire, u - 0.7, u + 0.7, y, y + 1.9, avant, depuis=fond, dessus=False)
    face.poly(claire, [(u - 0.85, y + 1.9), (u + 0.85, y + 1.9), (u + 0.45, y + 2.3), (u - 0.45, y + 2.3)], avant + 0.05)
    couverture = [(u - 0.85, y + 1.9), (u - 0.45, y + 2.3), (u + 0.45, y + 2.3), (u + 0.85, y + 1.9)]
    s = [face.pt(*c, avant + 0.05) for c in couverture] + [face.pt(*c, fond) for c in couverture]
    a.ajouter('couleurs', a.rgb(ARDOISE), s, [(k + 1, k, k + 4, k + 5) for k in range(3)], None)
    face.baie(a.rgb(VITRE), u, 0.42, y + 0.45, y + 1.45, avant + 0.04, 4, 0.25)
    face.plaque(claire, u - 0.03, u + 0.03, y + 0.45, y + 1.65, avant + 0.07)


def corps(a, poly, g, bas, pavillon, autres):
    """Un corps de bâtiment : murs, ordonnance, entablement, balustrade, combles. `autres` : les autres pièces, qui en cachent
    une partie (aucune baie n'y est dessinée)."""
    def cache(face, u):
        return any(dans(*face.xz(u, 0.8), p) for p in autres)
    pierre, claire = a.rgb(PIERRE), a.rgb(CLAIRE)
    poly = f.orienter(poly)
    e1, e2 = g + RDC, g + RDC + ETAGES
    toit = e2 + ENTABLEMENT
    montee = BRISIS + (1.1 if pavillon else 0.0)
    if not a.detail:
        f.prisme(a, 'couleurs', pierre, poly, bas, toit)
        o.toit_brisis(a, a.rgb(ARDOISE), poly, toit, 2.2, montee, 0.4)
        return
    u = 0.0
    n = len(poly)
    for i in range(n):
        p, q = poly[i], poly[(i + 1) % n]
        f.paroi(a, 'refends', pierre, p, q, bas, e1, u)
        f.paroi(a, 'taille', pierre, p, q, e1, e2, u)
        u += math.hypot(q[0] - p[0], q[1] - p[1])
    f.prisme(a, 'couleurs', claire, f.decaler(poly, 0.2), e1, e1 + 0.3)
    f.prisme(a, 'taille', claire, f.decaler(poly, 0.18), e2, e2 + 0.55, couvrir=False)
    o.corniche(a, claire, f.decaler(poly, 0.18), e2 + 0.55, ENTABLEMENT - 0.55, 0.65)
    o.balustrade(a, claire, f.decaler(poly, 0.3), toit, BALUSTRADE)
    o.toit_brisis(a, a.rgb(ARDOISE), poly, toit, 2.2, montee, 0.9)
    for i in range(n):
        p, q = poly[i], poly[(i + 1) % n]
        face = o.Face(a, p, q)
        if face.lg < 2.5:
            continue
        riche = noble(p, q) or (pavillon and face.nx > -0.3)
        nb = nombre_de_travees(face, pavillon)
        if cache(face, face.lg / 2) and pavillon:
            continue
        pas = face.lg / nb
        for k in range(nb):
            if cache(face, (k + 0.5) * pas):
                continue
            centre = pavillon and riche and k == nb // 2
            travee(a, face, (k + 0.5) * pas, g, riche, centre, centre)
            if riche and not (pavillon and 1 <= k <= nb - 2) and k % (1 if pavillon else 2) == 0:
                lucarne(a, face, (k + 0.5) * pas, toit + 0.25, 1.1)
        if not riche:
            continue
        for k in range(nb + 1):
            colonne = pavillon and 1 <= k <= nb - 1
            v = min(max(k * pas, 0.5), face.lg - 0.5)
            if cache(face, v):
                continue
            pilastre(face, v, e1 + 0.3, e2, claire, colonne)
            if not colonne:
                x, z = face.xz(v, 0.1)
                f.boite(a, 'couleurs', claire, x, z, 0.62, 0.62, toit, toit + BALUSTRADE + 0.12, face.angle)
                o.vase(a, claire, x, z, toit + BALUSTRADE + 0.12)
        if pavillon:
            avant_corps(a, face, pas, e2, toit)


def avant_corps(a, face, pas, e2, toit):
    """Entablement en saillie sur les quatre colonnes, fronton sculpté, grands pots à feu de part et d'autre, yeux-de-bœuf."""
    claire = a.rgb(CLAIRE)
    marge = pas - 0.8 if face.lg > 16 else 0.2
    u0, u1 = marge, face.lg - marge
    face.bloc(claire, u0, u1, e2, toit, 1.05, 'taille', dessous=True)
    o.fronton(face, claire, u0 - 0.35, u1 + 0.35, toit, (u1 - u0) * 0.21, 1.4)
    for u in (u0 + 0.9, u1 - 0.9):
        x, z = face.xz(u, 0.1)
        f.boite(a, 'couleurs', claire, x, z, 1.1, 0.7, toit, toit + BALUSTRADE + 0.15, face.angle)
        o.vase(a, claire, x, z, toit + BALUSTRADE + 0.15, 2.0)
    for u in (face.lg / 2 - 2.1, face.lg / 2 + 2.1):
        face.bloc(claire, u - 0.75, u + 0.75, toit + 2.2, toit + 3.9, -1.2, depuis=-3.0)
        face.poly(a.rgb(VITRE), [(u + 0.48 * math.cos(math.pi * k / 4), toit + 3.0 + 0.55 * math.sin(math.pi * k / 4)) for k in range(8)], -1.15)


def lanternon(a, cx, cz, y, angle):
    """Lanternon de pierre à huit baies sous une coupole de plomb, sur le terrasson du pavillon ; mât."""
    claire = a.rgb(CLAIRE)
    f.boite(a, 'couleurs', claire, cx, cz, 4.2, 4.2, y - 0.6, y + 0.35, angle)
    for k in range(4):
        t = angle + math.pi / 4 + math.pi / 2 * k
        p = (cx + 2.8 * math.cos(t), cz + 2.8 * math.sin(t))
        q = (cx + 2.8 * math.cos(t + math.pi / 2), cz + 2.8 * math.sin(t + math.pi / 2))
        for h in (0.7, 1.15):
            f.poutre(a, 'couleurs', a.rgb(FER), (p[0], y + h, p[1]), (q[0], y + h, q[1]), 0.07)
    for k in range(8):
        t = angle + math.pi / 8 + math.pi / 4 * k
        x, z = cx + 1.25 * math.cos(t), cz + 1.25 * math.sin(t)
        f.poutre(a, 'couleurs', claire, (x, y + 0.35, z), (x, y + 3.3, z), 0.42)
    o.revolution(a, 'couleurs', claire, cx, cz, [(1.3, y + 2.95), (1.5, y + 3.3), (1.72, y + 3.55)], 12)
    o.revolution(a, 'couleurs', a.rgb(PLOMB), cx, cz, [(1.6, y + 3.55), (1.55, y + 4.1), (1.2, y + 4.8), (0.6, y + 5.25), (0.22, y + 5.4),
                                                       (0.25, y + 5.9), (0.0, y + 6.7)], 12)
    f.poutre(a, 'couleurs', a.rgb(FER), (cx, y + 6.4, cz), (cx, y + 10.5, cz), 0.09)


def construire(a):
    pieces = {p['id']: f.orienter(p['emprise']) for p in a.monument['pieces']}
    for id_, poly in pieces.items():
        g = max(a.sol(x, z) for x, z in poly)
        bas = min(a.sol(x, z) for x, z in poly) - 0.6
        corps(a, poly, g, bas, id_.startswith('pavillon'), [q for k, q in pieces.items() if k != id_])
        if id_.endswith('-place'):  # pavillons d'angle sur la place : lanternon
            cx, cz = f.centre(poly)
            y = g + RDC + ETAGES + ENTABLEMENT + BRISIS + 1.7
            p, q = poly[0], poly[1]
            if a.detail:
                lanternon(a, cx, cz, y, math.atan2(q[1] - p[1], q[0] - p[0]))
            else:
                f.cylindre(a, 'couleurs', a.rgb(CLAIRE), cx, cz, 1.5, y - 0.5, y + 3.5, 6)
                f.cone(a, 'couleurs', a.rgb(PLOMB), f.cercle(cx, cz, 1.7, 6), y + 3.5, (cx, y + 6.2, cz))
