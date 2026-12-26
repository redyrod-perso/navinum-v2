"""
Maisons de l'île Feydeau (#661), XVIIIe siècle : quai Turenne, quai Duguay-Trouin, rue Kervégan et place de la Petite-Hollande.
Rez-de-chaussée et entresol de granit sous des arcades, étages de tuffeau, balcons de fer sur consoles, visages sculptés aux clés,
combles d'ardoise à lucarnes, hautes souches de brique. Les immeubles se sont affaissés dès leur construction : quelques-uns
penchent un peu.

Une pièce de 1880.json par maison, façade principale entre ses deux premiers sommets ; un côté sans voisin est une façade aussi.
Largeurs d'après les parcelles de l'IGN, ordonnance d'après les photographies citées ; la répartition des modèles, des balcons et
des visages d'une maison à l'autre est un dessin plausible, et quelle maison penche aussi. Les visages sont tous du même dessin
calme, sans expression ni attribut : aucun n'est la copie d'un visage réel de l'île.
"""
import math

import formes as f
import ordonnance as o

TEXTURES = {'taille': o.dessin_taille, 'refends': o.dessin_refends, 'croisee': o.dessin_croisee, 'ardoise': o.dessin_ardoise,
            'balcon': o.dessin_balcon}

GRANITS = ('#dccaa8', '#d5c4a9', '#e0d0b1')
TUFFEAUX = ('#efe8d8', '#e9e0cc', '#f1ebde', '#e3dac7')
VITRE, BOIS, FER = '#59656c', ('#5d6f78', '#6d5a42', '#4f6157'), '#33363a'
ARDOISE, BRIQUE = '#6f7780', '#7e4231'
RDC = 5.6                      # m : arcades, entresol compris
ETAGES = (4.3, 3.9, 3.3)       # m : premier, deuxième, troisième
# Affaissement : (dévers vers la droite, dévers vers la rue, pente des lignes), pour quelques maisons seulement
PENTES = {2: (0.013, 0.004, 0.007), 6: (-0.011, 0.0, -0.006), 11: (0.012, 0.005, 0.006), 15: (-0.014, 0.003, -0.008), 19: (0.010, 0.0, 0.006)}


class Penche:
    """Atelier d'une maison affaissée : mêmes formes, un peu inclinées autour du pied de la façade."""

    def __init__(self, a, face, bas, pente):
        self.a, self.face, self.bas, self.pente = a, face, bas, pente
        self.rgb, self.sol, self.detail = a.rgb, a.sol, a.detail

    def ajouter(self, matiere, couleur, sommets, faces, uvs=None):
        cote, rue, lignes = self.pente
        g, s = self.face, []
        for x, y, z in sommets:
            u, h = (x - g.p[0]) * g.ux + (z - g.p[1]) * g.uz - g.lg / 2, max(0.0, y - self.bas)
            s.append((x + h * (cote * g.ux + rue * g.nx), y + u * lignes, z + h * (cote * g.uz + rue * g.nz)))
        self.a.ajouter(matiere, couleur, s, faces, uvs)


def visage(face, couleur, u, y, k=1.0):
    """Visage sculpté à la clé d'une arcade : cartouche, ovale en faible relief, traits calmes et symétriques, chevelure en bandeau.
    Les traits sont des aplats de pierre plus ou moins ombrée : un relief à facettes, vu d'en bas, les déformerait."""
    a = face.a

    def ton(v):
        return tuple(min(1.0, c * v) for c in couleur[:3]) + (1.0,)

    def trait(v, points, e):
        face.poly(ton(v), [(u + k * x, y + k * h) for x, h in points], 0.07 + k * e)
    trait(0.8, [(-0.18, -0.12), (0.18, -0.12), (0.42, 0.12), (0.4, 0.62), (0.16, 0.86), (-0.16, 0.86), (-0.4, 0.62), (-0.42, 0.12)], 0.0)
    trait(0.62, [(0.3 * math.cos(math.pi * j / 5), 0.37 + 0.4 * math.sin(math.pi * j / 5)) for j in range(10)], 0.02)   # chevelure
    ovale = [(math.cos(2 * math.pi * j / 10), math.sin(2 * math.pi * j / 10)) for j in range(10)]
    bord = [(0.24 * c, 0.33 + 0.33 * s_) for c, s_ in ovale]
    dedans = [(0.2 * c, 0.33 + 0.28 * s_) for c, s_ in ovale]
    s = [face.pt(u + k * x, y + k * h, 0.07 + k * e) for pts, e in ((bord, 0.03), (dedans, 0.12)) for x, h in pts]
    a.ajouter('couleurs', ton(0.92), s, [(j, (j + 1) % 10, 10 + (j + 1) % 10, 10 + j) for j in range(10)], None)
    trait(1.0, dedans, 0.12)
    for d in (-1, 1):
        oeil = [(d * 0.095 + x, 0.385 + h) for x, h in ((-0.05, 0.0), (0.0, -0.02), (0.05, 0.0), (0.0, 0.022))]
        trait(0.6, oeil, 0.125)
        trait(0.75, [(d * 0.095 + x, 0.445 + h) for x, h in ((-0.06, -0.012), (0.06, -0.012), (0.045, 0.012), (-0.045, 0.012))], 0.125)
    trait(0.84, [(-0.035, 0.245), (0.035, 0.245), (0.014, 0.42), (-0.014, 0.42)], 0.13)
    trait(0.66, [(-0.065, 0.165), (0.0, 0.15), (0.065, 0.165), (0.0, 0.18)], 0.125)


def garde_corps(face, fer, u0, u1, y, e):
    """Garde-corps de fer à jour : trois lisses et des barreaux plats, sur le devant et les deux retours."""
    a, h = face.a, 0.95
    lignes = [(face.xz(u0, 0.05), face.xz(u0, e)), (face.xz(u0, e), face.xz(u1, e)), (face.xz(u1, e), face.xz(u1, 0.05))]
    for p, q in lignes:
        lg = math.hypot(q[0] - p[0], q[1] - p[1])
        ux, uz = (q[0] - p[0]) / lg, (q[1] - p[1]) / lg
        n = max(2, round(lg / 0.36))
        plats = [(0, lg, 0.02, 0.07), (0, lg, h - 0.2, h - 0.16), (0, lg, h - 0.05, h)]
        plats += [(lg * i / n - 0.02, lg * i / n + 0.02, 0.05, h - 0.03) for i in range(n + 1)]
        for a0, a1, y0, y1 in plats:
            s = [(p[0] + ux * a0, y + y0, p[1] + uz * a0), (p[0] + ux * a1, y + y0, p[1] + uz * a1),
                 (p[0] + ux * a1, y + y1, p[1] + uz * a1), (p[0] + ux * a0, y + y1, p[1] + uz * a0)]
            a.ajouter('couleurs', fer, s, [(0, 1, 2, 3), (3, 2, 1, 0)], None)


def balcon(face, pierre, fer, u0, u1, y, consoles):
    face.bloc(pierre, u0, u1, y - 0.2, y, 0.95, dessous=True)
    for u in consoles:
        face.bloc(pierre, u - 0.18, u + 0.18, y - 0.5, y - 0.2, 0.75, dessous=True)
        face.bloc(pierre, u - 0.16, u + 0.16, y - 0.95, y - 0.5, 0.4, dessous=True)
    garde_corps(face, fer, u0 + 0.05, u1 - 0.05, y, 0.88)


def facade(a, face, k, y0, etages, principale):
    """Arcades et entresol, étages, balcons ; `k` : numéro de la maison (modèle)."""
    granit, claire, fer, vitre = a.rgb(GRANITS[k % 3]), a.rgb(TUFFEAUX[k % 4], 1.03), a.rgb(FER), a.rgb(VITRE)
    lg = face.lg
    n = max(2, round((lg - 1.0) / 3.1))
    if principale and n % 2 == 0 and lg / (n + 1) > 2.7:
        n += 1                                       # une travée au milieu, pour la porte
    axes = [0.5 + (lg - 1.0) * (i + 0.5) / n for i in range(n)]
    milieu = [i for i in range(n) if abs(i - (n - 1) / 2) <= (1.1 if n % 2 else 0.6)] if principale and n > 2 else []
    porte = n // 2 if principale else -1
    face.bloc(granit, 0, lg, y0 - 1.0, y0 + 0.5, 0.08)
    for i, u in enumerate(axes):
        face.baie(claire if k % 2 else granit, u, 1.05, y0 + 0.02, y0 + 3.55, 0.06, 8)
        if i == porte:
            face.baie(vitre, u, 0.9, y0 + 0.02, y0 + 3.55, 0.09, 8)
            face.plaque(a.rgb(BOIS[k % 3]), u - 0.9, u + 0.9, y0 + 0.02, y0 + 3.3, 0.12)
            face.plaque(a.rgb(BOIS[k % 3], 0.75), u - 0.03, u + 0.03, y0 + 0.1, y0 + 3.2, 0.14)
        else:
            face.baie(vitre, u, 0.85, y0 + 0.6, y0 + 3.55, 0.09, 8)
            face.plaque(claire, u - 0.85, u + 0.85, y0 + 2.45, y0 + 2.7, 0.12)
            face.plaque(claire, u - 0.04, u + 0.04, y0 + 0.6, y0 + 4.3, 0.11)
        if principale and (i == porte or (k % 2 == 0 and abs(i - porte) == 1)):
            visage(face, claire, u, y0 + 4.38, 1.05 if i == porte else 0.85)
    face.bloc(claire, 0, lg, y0 + RDC - 0.28, y0 + RDC, 0.16)
    y = y0 + RDC
    for e, h in enumerate(etages):
        haut = h - 1.15
        for i, u in enumerate(axes):
            large = 0.68 if e < 2 else 0.62
            grand = i in milieu and e < 2
            bas_ = y + (0.05 if grand else 0.4)
            sommet = y + 0.4 + haut * 0.93
            face.plaque(claire, u - large - 0.17, u + large + 0.17, bas_, sommet + 0.17, 0.05)
            if grand:  # porte-fenêtre cintrée sur le balcon
                face.baie(claire, u, large + 0.17, bas_, sommet - 0.3, 0.06, 6)
                face.baie(vitre, u, large, bas_, sommet - 0.3, 0.07, 6)
                sommet -= 0.3
            face.image('croisee', u - large, u + large, bas_, sommet, 0.09)
            if not grand:
                face.image('balcon', u - large - 0.1, u + large + 0.1, bas_, bas_ + 0.75, 0.2, tuple([0.95, 0.95, 0.95, 1.0]))
            elif e == 0 and k % 2 == 0:
                visage(face, claire, u, sommet + large + 0.04, 0.62)
        if milieu and (e == 0 or (e == 1 and k % 3 != 1)):
            u0, u1 = axes[milieu[0]] - 1.2, axes[milieu[-1]] + 1.2
            pas = (u1 - u0 - 0.6) / len(milieu)
            balcon(face, claire, fer, u0, u1, y + 0.03, [u0 + 0.3 + pas * j for j in range(len(milieu) + 1)])
        y += h
        if e < len(etages) - 1:
            face.bloc(claire, 0, lg, y - 0.12, y + 0.06, 0.1)
    if principale and k % 4 == 1 and milieu:  # fronton au-dessus des travées du milieu
        u0, u1 = axes[milieu[0]] - 1.5, axes[milieu[-1]] + 1.5
        face.poly(claire, [(u0, y), (u1, y), ((u0 + u1) / 2, y + 1.7)], 0.3)
        for ua, s in ((u0, 1), (u1, -1)):
            f.poutre(a, 'couleurs', claire, face.pt(ua, y + 0.1, 0.35), face.pt((u0 + u1) / 2, y + 1.75, 0.35), 0.28)
    return axes


def lucarnes(a, face, k, axes, y):
    claire, ardoise = a.rgb(TUFFEAUX[k % 4], 1.03), a.rgb(ARDOISE)
    for i, u in enumerate(axes):
        if k % 4 == 1 and abs(i - (len(axes) - 1) / 2) < 1.2:
            continue
        face.bloc(claire, u - 0.75, u + 0.75, y, y + 1.55, -0.45, depuis=-1.9)
        face.baie(claire, u, 0.75, y + 1.5, y + 1.55, -0.44, 6)
        face.baie(a.rgb(VITRE), u, 0.5, y + 0.25, y + 1.45, -0.42, 6)
        s = [face.pt(u + 0.8 * math.cos(math.pi * j / 3), y + 1.55 + 0.8 * math.sin(math.pi * j / 3), e) for e in (-0.4, -2.2) for j in range(4)]
        a.ajouter('couleurs', ardoise, s, [(j, j + 4, j + 5, j + 1) for j in range(3)] + [(j + 1, j + 5, j + 4, j) for j in range(3)], None)


def maison(a, piece, k, libres):
    poly = [tuple(p) for p in piece['emprise']]
    if f.orienter(poly)[0] != poly[0]:
        raise SystemExit(f"{piece['id']} : emprise à donner dans le sens de formes.orienter()")
    sols = [a.sol(x, z) for x, z in poly]
    bas, y0 = min(sols) - 0.6, sum(sols[:2]) / 2
    etages = ETAGES if piece['hauteur'] > 17 else ETAGES[:2] + (2.9,)
    y1 = y0 + RDC + sum(etages)
    principale = o.Face(a, poly[0], poly[1])
    pierre, ardoise = a.rgb(TUFFEAUX[k % 4]), a.rgb(ARDOISE, 0.95 + (k % 3) * 0.05)
    if not a.detail:
        f.prisme(a, 'couleurs', a.rgb(GRANITS[k % 3]), poly, bas, y0 + RDC, couvrir=False)
        f.prisme(a, 'couleurs', pierre, poly, y0 + RDC, y1, couvrir=False)
        f.toit_croupe(a, 'couleurs', ardoise, poly, y1, 4.4)
        return
    if k in PENTES:
        a = Penche(a, principale, y0, PENTES[k])
    u = 0.0
    for p, q in zip(poly, poly[1:] + poly[:1]):
        f.paroi(a, 'refends', a.rgb(GRANITS[k % 3]), p, q, bas, y0 + RDC, u)
        f.paroi(a, 'taille', pierre, p, q, y0 + RDC, y1, u)
        u += math.hypot(q[0] - p[0], q[1] - p[1])
    f.prisme(a, 'couleurs', a.rgb(TUFFEAUX[k % 4], 1.03), f.decaler(poly, 0.02), y1 - 0.02, y1)
    for i in libres:
        face = o.Face(a, poly[i], poly[(i + 1) % 4])
        axes = facade(a, face, k, y0, etages, i == 0)
        # Corniche, seulement sur la rue ; comble brisé et ses lucarnes
        for v, (h, e) in enumerate(((0.35, 0.28), (0.18, 0.5))):
            face.bloc(a.rgb(TUFFEAUX[k % 4], 1.03), 0, face.lg, y1 - 0.45 + 0.35 * v, y1 - 0.45 + 0.35 * v + h, e, dessous=True)
        lucarnes(a, face, k, axes, y1 + 0.08)
    o.toit_brisis(a, ardoise, poly, y1 + 0.05, 0.9, 2.5, 0.25, 1.7, 4.2)
    # Souches de brique sur les murs mitoyens
    for w in (0.9, principale.lg - 0.9):
        for e in (-5.2, -11.5):
            x, z = principale.xz(w, e)
            f.boite(a, 'couleurs', a.rgb(BRIQUE, 0.92 + ((k + int(w)) % 3) * 0.07), x, z, 0.75, 3.0 + (k % 3) * 0.6, y1 + 1, y1 + 5.6 + (k % 2) * 0.7, principale.angle)


def construire(a):
    pieces = a.monument['pieces']
    for k, piece in enumerate(pieces):
        poly = piece['emprise']
        libres = []
        for i in range(4):
            x, z = o.Face(a, poly[i], poly[(i + 1) % 4]).xz(math.dist(poly[i], poly[(i + 1) % 4]) / 2, 1.0)
            if not any(a.terrain.dans(x, z, p['emprise']) for p in pieces):
                libres.append(i)
        maison(a, piece, k, libres)
