"""
Hôtel Fleuriau de La Rochelle vers 1880 (#721) : maison habitée entre cour et jardin, sans rien qui annonce un musée (il date de 1982).

Hôtel de 1740-1750 : corps de logis, deux ailes en retour, cour fermée sur la rue par un mur et son grand portail à corniche cintrée ; vers 1780,
second corps ajouté derrière, sur le jardin, à neuf travées d'arcades. Emprise : IGN et photographie aérienne ; élévations : photographies de
Wikimedia Commons, sans plaque, panneau ni statue d'aujourd'hui. La porte est close : on ne visite pas une maison habitée.
DESSIN PLAUSIBLE : hauteurs, couleur de la porte (bois brun ; le bleu d'aujourd'hui n'est pas attesté), pignon des ailes sur la rue, dos des ailes.

Pièces : `aile-ouest`, `aile-est`, `logis`, `jardin`, puis le mur `portail` (sa ligne : la face sur la rue). Emprises : côté de la rue d'abord.
"""
import math

import facades as fa
import formes as f
import ordonnance as o
import pierre_usee as pu
from facades import B

TEXTURES = fa.TEXTURES
ARDOISE, TUILE, BOIS, MASCARON = '#6f7680', '#b0826a', '#5d4632', '#d9cbb0'
RDC, CORNICHE = 4.5, 9.3
MUR, OUVERTURE, NAISSANCE = 5.0, 1.65, 3.0


def construire(a):
    pieces = {p['id']: [tuple(q) for q in p['emprise']] for p in a.monument['pieces']}
    rue = [tuple(p) for p in a.monument['repere']['portail']]
    cour = tuple(a.monument['repere']['cour'])
    g = a.sol(*[(rue[0][i] + rue[1][i]) / 2 for i in (0, 1)])
    patine = pu.Patine(a, '#f6ecd8', '#e6d3b0', '#a1998a', g, (g + RDC, g + CORNICHE), 223)
    aile(a, pieces['aile-ouest'], cour, g, patine, False)
    aile(a, pieces['aile-est'], cour, g, patine, True)
    logis(a, pieces['logis'], cour, g, patine)
    jardin(a, pieces['jardin'], g, patine)
    portail(a, rue, cour, g, patine)


def comble(a, mur, axes, y):
    for u in axes:
        fa.lucarne(mur, u, y + 0.1, 0.6, 1.5, 0.35, True, prof=1.5)


def volume(a, poly, cour, g, patine, travees, rue=None):
    """Corps de deux niveaux ; travées sur la cour (`travees` par face tournée vers elle) ; rend les murs vus de la cour."""
    vus = []
    c = f.centre(poly)
    for i, p in enumerate(poly):
        face = o.Face(a, p, poly[(i + 1) % len(poly)])
        mur, lg = fa.Mur(face, patine), face.lg
        m = face.xz(lg / 2)
        dx, dz = cour[0] - m[0], cour[1] - m[1]
        n = travees if lg > 9 and (dx * face.nx + dz * face.nz) > 0.8 * math.hypot(dx, dz) else 0
        axes = [lg * (k + 0.5) / n for k in range(n)]
        bas = [B(u, 0.55, g + (0.5 if k in (0, n - 1) else 1.2), g + 3.6) for k, u in enumerate(axes)]
        haut = [B(u, 0.55, g + 5.2, g + 8.3) for u in axes]
        if rue and {p, poly[(i + 1) % len(poly)]} == set(rue[0]):
            bas, haut = rue[1](lg)
        mur.etage(g - 0.9, g + RDC, bas)
        mur.etage(g + RDC, g + CORNICHE, haut)
        mur.bandeau(g + RDC - 0.1, g + RDC + 0.12, 0.12)
        mur.corniche(g + CORNICHE - 0.45, 0.45, 0.4)
        if n:
            vus.append((mur, axes))
    return vus


def aile(a, emprise, cour, g, patine, est):
    poly = f.orienter(emprise)
    cote = (emprise[0], emprise[1])

    def baies(lg):
        if not est:                                        # aile de l'ouest : pignon nu, chaînes d'angle
            return [], []
        return [B(lg / 2, 1.2, g, g + 2.4, True, BOIS, 0.4)], [B(lg / 2, 0.6, g + 5.2, g + 8.0)]
    vus = volume(a, poly, cour, g, patine, 3, (cote, baies))
    o.toit_brisis(a, a.rgb(ARDOISE), poly, g + CORNICHE, 0.9, 2.3, 0.15, 1.0, 2.3)
    for mur, axes in vus:
        comble(a, mur, axes, g + CORNICHE)
    face = fa.vers(a, *cote, (2 * emprise[0][0] - emprise[3][0], 2 * emprise[0][1] - emprise[3][1]))
    if a.detail:
        mur = fa.Mur(face, patine)
        for k in range(16):                                # chaînes d'angle, longues et courtes
            for bout in (0, 1):
                w = 0.75 if k % 2 else 0.5
                u0 = 0 if bout == 0 else face.lg - w
                face.bloc(mur.pierre(u0, g + 4, 0.9), u0, u0 + w, g + 0.3 + 0.54 * k, g + 0.8 + 0.54 * k, 0.05)


def logis(a, emprise, cour, g, patine):
    poly = f.orienter(emprise)
    vus = volume(a, poly, cour, g, patine, 4)
    fa.toit(a, 'ardoise', a.rgb(ARDOISE), emprise, g + CORNICHE, 3.2, 0.2, 0.2)
    for mur, axes in vus:
        comble(a, mur, axes, g + CORNICHE)
        if a.detail:
            for u in axes:                                 # garde-corps de fer de l'étage
                for k in range(6):
                    f.poutre(a, 'couleurs', a.rgb('#3a3732'), mur.face.pt(u - 0.5 + 0.2 * k, g + 5.2, 0.06), mur.face.pt(u - 0.5 + 0.2 * k, g + 6.0, 0.06), 0.03)


def jardin(a, emprise, g, patine):
    """Corps de 1780 : neuf arcades au rez-de-chaussée, neuf hautes fenêtres à balustres, attique."""
    poly = f.orienter(emprise)
    nord = (emprise[2], emprise[3])
    b = a.sol(*[(nord[0][i] + nord[1][i]) / 2 for i in (0, 1)])
    y1, y2, y3 = b + 4.4, b + 8.8, b + 10.4
    for i, p in enumerate(poly):
        q = poly[(i + 1) % 4]
        face = o.Face(a, p, q)
        mur, lg = fa.Mur(face, patine), face.lg
        if {p, q} != set(nord):
            mur.etage(g - 0.6, y3)
            continue
        axes = [lg * (k + 0.5) / 9 for k in range(9)]
        mur.etage(b - 0.8, y1, [B(u, 0.6, b + (0.1 if k % 3 == 1 else 0.7), b + 2.8, True) for k, u in enumerate(axes)])
        mur.etage(y1, y2, [B(u, 0.58, b + 5.4, b + 8.1) for u in axes])
        mur.etage(y2, y3)
        mur.bandeau(y1, y1 + 0.2, 0.14)
        mur.bandeau(y2 - 0.1, y2 + 0.12, 0.14)
        mur.corniche(y3 - 0.5, 0.5, 0.5, 1.2)
        if a.detail:
            for u in axes:
                face.plaque(mur.pierre(u, y1, 0.7), u - 0.58, u + 0.58, b + 4.75, b + 5.25, 0.03)
                for k in range(5):
                    face.bloc(mur.pierre(u, y1, 0.95), u - 0.52 + 0.22 * k, u - 0.36 + 0.22 * k, b + 4.75, b + 5.25, 0.08)
    fa.toit(a, 'couleurs', a.rgb(TUILE), emprise, y3, 2.0, 0.3, 0.3)


def portail(a, rue, cour, g, patine):
    dehors = (rue[0][0] + rue[1][0] - cour[0], rue[0][1] + rue[1][1] - cour[1])
    face = fa.vers(a, *rue, dehors)
    mur, lg, m = fa.Mur(face, patine), face.lg, face.lg / 2
    demi = 2.75
    porte = B(m, OUVERTURE, g - 0.05, g + NAISSANCE, True, BOIS, 0.55)
    mur.etage(g - 0.9, g + MUR, [porte])
    dos = fa.Mur(o.Face(a, face.xz(lg, -0.7), face.xz(0, -0.7)), patine)
    dos.etage(g - 0.6, g + MUR)
    f.dessus(a, 'couleurs', mur.pierre(m, g + MUR, 0.85), [face.xz(0, 0.1), face.xz(lg, 0.1), face.xz(lg, -0.8), face.xz(0, -0.8)], g + MUR)
    mur.bandeau(g + MUR - 0.25, g + MUR + 0.02, 0.16, 0, m - demi)
    mur.bandeau(g + MUR - 0.25, g + MUR + 0.02, 0.16, m + demi, lg)
    # Avant-corps : deux pilastres à refends, architrave et corniche cintrées
    for s in (-1, 1):
        u = m + s * (demi - 0.35)
        mur.pile(u - 0.4, u + 0.4, g - 0.4, g + 5.3, 0.35)
        if a.detail:
            face.bloc(mur.pierre(u, g + 1, 0.9), u - 0.5, u + 0.5, g - 0.4, g + 0.5, 0.5)
            for k in range(10):
                face.bloc(mur.pierre(u, g + 1, 0.66), u - 0.41, u + 0.41, g + 0.7 + 0.45 * k, g + 0.76 + 0.45 * k, 0.36)
    n = 10 if a.detail else 5
    courbe = lambda u: 0.95 * math.cos((u - m) / (demi + 0.45) * math.pi / 2)
    pas = [m - demi - 0.35 + (2 * demi + 0.7) * k / n for k in range(n + 1)]
    for u0, u1 in zip(pas, pas[1:]):
        h0, h1 = g + 5.3 + courbe(u0), g + 5.3 + courbe(u1)
        mur.quad([(u0, g + MUR - 0.02), (u1, g + MUR - 0.02), (u1, h1), (u0, h0)], 0.95, 0.12)
        mur.quad([(u1, g + MUR - 0.02), (u0, g + MUR - 0.02), (u0, h0), (u1, h1)], 0.9, -0.5)
        for bas, haut, e, ombre in ((0.0, 0.32, 0.4, 0.84), (0.32, 0.62, 0.75, 0.96)):
            avant = [face.pt(u0, h0 + bas, e), face.pt(u1, h1 + bas, e), face.pt(u1, h1 + haut, e), face.pt(u0, h0 + haut, e)]
            arr = [face.pt(u0, h0 + bas, -0.55), face.pt(u1, h1 + bas, -0.55), face.pt(u1, h1 + haut, -0.55), face.pt(u0, h0 + haut, -0.55)]
            c = mur.pierre(m, g + 5, ombre)
            a.ajouter('couleurs', c, avant + arr, [(0, 1, 2, 3), (3, 2, 6, 7), (1, 0, 4, 5), (5, 4, 7, 6)], None)
    for u, h, s in ((pas[0], courbe(pas[0]), 1), (pas[-1], courbe(pas[-1]), -1)):
        for bas, haut, e in ((0.0, 0.32, 0.4), (0.32, 0.62, 0.75)):
            q = [face.pt(u, g + 5.3 + h + y, d) for y, d in ((bas, -0.55), (bas, e), (haut, e), (haut, -0.55))]
            a.ajouter('couleurs', mur.pierre(m, g + 5, 0.85), q, [(0, 1, 2, 3)[::s]], None)
    if not a.detail:
        return
    # Encadrement de l'arc, masque à la clé, vantaux à panneaux
    arc = [(m + (OUVERTURE + d) * math.cos(math.pi * k / 12), g + NAISSANCE + (OUVERTURE + d) * math.sin(math.pi * k / 12)) for d in (0.0, 0.42) for k in range(13)]
    for k in range(12):
        face.poly(mur.pierre(m, g + 4, 0.92 if k % 2 else 0.86), [arc[k], arc[13 + k], arc[14 + k], arc[k + 1]], 0.12)
    for s in (-1, 1):
        u = m + s * (OUVERTURE + 0.21)
        face.bloc(mur.pierre(u, g + 1, 0.9), u - 0.21, u + 0.21, g - 0.3, g + NAISSANCE, 0.12)
    x, y, z = face.pt(m, g + NAISSANCE + OUVERTURE + 0.1, 0.25)
    o.revolution(a, 'couleurs', a.rgb(MASCARON, 0.95), x, z, [(0.05, y - 0.4), (0.24, y - 0.2), (0.3, y + 0.1), (0.34, y + 0.35), (0.12, y + 0.6)], 8)
    clair, sombre = a.rgb(BOIS, 1.18), a.rgb(BOIS, 0.7)
    face.plaque(sombre, m - 0.03, m + 0.03, g, g + NAISSANCE, -0.52)
    face.bloc(clair, m - OUVERTURE, m + OUVERTURE, g + NAISSANCE - 0.1, g + NAISSANCE + 0.12, -0.44, depuis=-0.55, dessous=True)
    for s in (-1, 1):
        for y0, y1 in ((0.25, 0.95), (1.1, 2.75)):
            face.plaque(sombre, *sorted((m + s * 0.2, m + s * 1.45)), g + y0, g + y1, -0.52)
            face.bloc(clair, *sorted((m + s * 0.28, m + s * 1.37)), g + y0 + 0.08, g + y1 - 0.08, -0.47, depuis=-0.55)
