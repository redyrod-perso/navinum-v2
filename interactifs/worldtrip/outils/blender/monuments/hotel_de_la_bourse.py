"""
Hôtel de la Bourse de La Rochelle vers 1880 (#721), Matthieu Hue, bâti de 1760 à 1766 pour la Bourse et la Chambre de commerce.

Façade sur la rue du Palais : sept arcades à refends où l'on marche à couvert, étage de sept hautes fenêtres entre des pilastres plats, frise à
panneaux sculptés, grosse corniche à consoles. Emprise : IGN ; ordonnance : photographies de Wikimedia Commons et dessin de Couneau.
DESSIN PLAUSIBLE : hauteurs (corniche à 13 m, comme l'IGN), nombre exact de travées, panneaux simplifiés, grilles et porte du fond. La cour à colonnade n'est
pas faite : aucun plan sûr de sa place, et la porte est close ; les bâtiments de derrière sont de simples volumes sous un toit.

Pièces : `galerie` (le corps en retrait des arcades), `pile-…` (une par pilier), puis les volumes de derrière (`arriere-…`). `repere.facade` : la face sur la rue.
"""
import math

import facades as fa
import formes as f
import ordonnance as o
import pierre_usee as pu
from facades import B

TEXTURES = fa.TEXTURES
ARDOISE, TUILE, BOIS, FER, NOIR = '#6f7680', '#b0826a', '#6b4a30', '#33322f', '#34332f'
TRAVEES, DEMI, NAISSANCE = 7, 1.55, 3.0
RETRAIT, PILE = 3.3, 0.9                                    # profondeur de la galerie, épaisseur des piliers
ETAGE, FRISE, CORNICHE = 5.6, 11.0, 12.4


def construire(a):
    pieces = {p['id']: p for p in a.monument['pieces']}
    p, q = (tuple(x) for x in a.monument['repere']['facade'])
    face = fa.vers(a, p, q, (p[0] + 50, p[1]) if a.monument['repere']['vers'] == 'est' else (p[0] - 50, p[1]))
    lg = face.lg
    g = max(a.sol(*face.xz(lg * t, 0.5)) for t in (0, 0.5, 1))
    bas = min(a.sol(*face.xz(lg * t, 0.5)) for t in (0, 0.5, 1)) - 0.8
    patine = pu.Patine(a, '#f8f0de', '#e9d8b6', '#a29a8a', g, (g + ETAGE, g + CORNICHE), 227)
    mur = fa.Mur(face, patine)
    axes = [lg * (k + 0.5) / TRAVEES for k in range(TRAVEES)]
    arcs = [B(u, DEMI, bas, g + NAISSANCE, True, None, PILE) for u in axes]
    mur.etage(bas, g + ETAGE - 0.4, arcs)
    galerie(a, face, g, bas, patine, axes)
    mur.bandeau(g + ETAGE - 0.4, g + ETAGE, 0.3)
    fen = [B(u, 0.95, g + 6.4, g + 10.2) for u in axes]
    mur.etage(g + ETAGE - 0.4, g + FRISE, fen)
    for b in fen:
        mur.cadre(b, 0.2)
    mur.etage(g + FRISE, g + CORNICHE)
    mur.bandeau(g + FRISE - 0.1, g + FRISE + 0.14, 0.18)
    mur.corniche(g + CORNICHE - 0.1, 0.95, 0.85)
    y = g + CORNICHE + 0.85
    bords = [lg * k / TRAVEES for k in range(TRAVEES + 1)]
    for k, u in enumerate(bords):                          # pilastres jumeaux entre les fenêtres
        for s in (-1, 1):
            v = u + s * 0.55
            if 0.25 < v < lg - 0.25:
                mur.pilastre(v, 0.3, g + ETAGE, g + FRISE - 0.1, 0.1)
    if a.detail:
        ornements(a, mur, g, axes, bords)
    dos = [face.xz(0, 0), face.xz(lg, 0), face.xz(lg, -9.0), face.xz(0, -9.0)]
    arriere = f.orienter(dos)
    for i, p in enumerate(arriere):
        cote = o.Face(a, p, arriere[(i + 1) % 4])
        devant = cote.nx * face.nx + cote.nz * face.nz
        if devant < 0.9:
            mur_cote = fa.Mur(cote, patine)
            if abs(devant) < 0.5 and not a.monument['repere'].get('bouts', True):   # la galerie continue sous les maisons voisines
                rue = [abs(u) for u in (math.dist(cote.p, dos[k]) for k in (0, 1))]
                u0, u1 = (RETRAIT, cote.lg) if min(rue) < 0.1 else (0.0, cote.lg - RETRAIT)
                mur_cote.etage(bas, g + ETAGE - 0.6, u0=u0, u1=u1)
                mur_cote.etage(g + ETAGE - 0.6, y)
            else:
                mur_cote.etage(bas, y)
    fa.toit(a, 'ardoise', a.rgb(ARDOISE), dos, y, 2.6, 0.9, 0.9)
    for nom, piece in pieces.items():
        if nom.startswith('arriere'):
            volume(a, [tuple(x) for x in piece['emprise']], piece['hauteur'], patine)


def galerie(a, face, g, bas, patine, axes):
    """Dedans des arcades : dos des piliers, mur du fond (porte de bois au milieu, grilles), plafond."""
    lg = face.lg
    dedans = fa.Mur(o.Face(a, face.xz(lg, -PILE), face.xz(0, -PILE)), patine)
    dedans.etage(bas, g + ETAGE - 0.6, [B(lg - u, DEMI, bas, g + NAISSANCE, True, None, 0.0) for u in axes])
    fond = o.Face(a, face.xz(0, -RETRAIT), face.xz(lg, -RETRAIT))
    milieu = TRAVEES // 2
    baies = [B(u, 1.35, g - 0.1 if k == milieu else g + 0.5, g + 2.9, True, BOIS if k == milieu else NOIR, 0.35) for k, u in enumerate(axes) if abs(k - milieu) <= 1]
    baies += [B(u, 0.6, g + 0.9, g + 3.0) for k, u in enumerate(axes) if abs(k - milieu) > 1]
    fa.Mur(fond, patine).etage(bas, g + ETAGE - 0.6, baies)
    sombre = patine.unie(*face.pt(lg / 2, g + ETAGE), 0.72)
    a.ajouter('couleurs', sombre, [face.pt(u, g + ETAGE - 0.6, e) for u, e in ((0, -PILE), (lg, -PILE), (lg, -RETRAIT), (0, -RETRAIT))], [(0, 1, 2, 3)], None)
    for u, s in ((0.0, 1), (lg, -1)) if a.monument['repere'].get('bouts', True) else ():   # murs des bouts, sauf si les maisons voisines ont leurs arcades
        q = [face.pt(u, bas, -PILE), face.pt(u, bas, -RETRAIT), face.pt(u, g + ETAGE - 0.6, -RETRAIT), face.pt(u, g + ETAGE - 0.6, -PILE)]
        a.ajouter('couleurs', sombre, q, [(0, 1, 2, 3)[::s], (3, 2, 1, 0)[::s]], None)
    if not a.detail:
        return
    fer = a.rgb(FER)
    for k in (milieu - 1, milieu + 1):                     # grilles
        for i in range(12):
            u = axes[k] - 1.25 + 2.5 * i / 11
            h = g + 2.9 + math.sqrt(max(0.0, 1.35 ** 2 - (u - axes[k]) ** 2)) * 0.55
            f.poutre(a, 'couleurs', fer, fond.pt(u, g + 0.5, -0.15), fond.pt(u, h, -0.15), 0.045)
        for h in (0.7, 2.7):
            f.poutre(a, 'couleurs', fer, fond.pt(axes[k] - 1.33, g + h, -0.15), fond.pt(axes[k] + 1.33, g + h, -0.15), 0.06)
    clair, creux, u = a.rgb(BOIS, 1.2), a.rgb(BOIS, 0.7), axes[milieu]
    fond.plaque(creux, u - 0.03, u + 0.03, g, g + 2.9, -0.32)
    fond.bloc(clair, u - 1.35, u + 1.35, g + 2.8, g + 3.0, -0.25, depuis=-0.35, dessous=True)
    for s in (-1, 1):
        for y0, y1 in ((0.2, 0.95), (1.1, 2.65)):
            fond.plaque(creux, *sorted((u + s * 0.15, u + s * 1.22)), g + y0, g + y1, -0.33)
            fond.bloc(clair, *sorted((u + s * 0.22, u + s * 1.15)), g + y0 + 0.07, g + y1 - 0.07, -0.29, depuis=-0.35)


def ornements(a, mur, g, axes, bords):
    face, lg = mur.face, mur.face.lg
    creux = mur.pierre(lg / 2, g + 2, 0.62)
    piles = list(zip([0.0] + [u + DEMI for u in axes], [u - DEMI for u in axes] + [lg]))
    for u0, u1 in piles:
        for k in range(6):                                 # refends des piliers
            face.bloc(creux, u0, u1, g + 0.35 + 0.5 * k, g + 0.4 + 0.5 * k, 0.015)
        face.bloc(mur.pierre(u0, g + 3, 0.88), u0, u1, g + NAISSANCE - 0.22, g + NAISSANCE, 0.12, dessous=True)
    for u in axes:
        for k in range(1, 10):                             # refends rayonnants autour des arcs
            t = math.pi * k / 10
            c, s = math.cos(t), math.sin(t)
            fin = min((lg / TRAVEES / 2 - 0.02) / max(0.01, abs(c)), 2.0 / max(0.01, s))
            pts = [(u + r * c + d * s, g + NAISSANCE + r * s - d * c) for r, d in ((DEMI, 0.025), (fin, 0.025), (fin, -0.025), (DEMI, -0.025))]
            face.poly(creux, pts, 0.012)
        face.bloc(mur.pierre(u, g + 5, 0.95), u - 0.2, u + 0.2, g + NAISSANCE + DEMI - 0.05, g + ETAGE - 0.4, 0.16, dessous=True)
        # Frise : panneau en creux et frette
        face.plaque(mur.pierre(u, g + FRISE, 0.74), u - 1.1, u + 1.1, g + FRISE + 0.4, g + FRISE + 1.1, 0.02)
        for k in range(6):
            v = u - 0.95 + 0.33 * k
            face.bloc(mur.pierre(u, g + FRISE, 0.96), v, v + 0.24, g + FRISE + 0.5, g + FRISE + 1.0, 0.07)
    for u in bords:                                        # consoles de la corniche, à l'aplomb des pilastres
        for s in (-0.55, 0.55):
            v = u + s
            if 0.2 < v < lg - 0.2:
                face.bloc(mur.pierre(v, g + CORNICHE, 0.86), v - 0.22, v + 0.22, g + FRISE + 0.5, g + CORNICHE + 0.3, 0.3, dessous=True)
                face.bloc(mur.pierre(v, g + CORNICHE, 0.9), v - 0.25, v + 0.25, g + CORNICHE - 0.45, g + CORNICHE + 0.3, 0.6, dessous=True)


def volume(a, poly, haut, patine):
    g = min(a.sol(*p) for p in poly)
    c = patine.unie(*[poly[0][0], g + 4, poly[0][1]], 0.92)
    f.prisme(a, 'couleurs', c, f.orienter(poly), g - 0.6, g + haut)
    fa.toit(a, 'couleurs', a.rgb(TUILE), poly, g + haut, 2.4, 0.9, 0.9)
