"""
Porte de Bourgogne (#829), dite aussi des Salinières, 1750-1755 : arc de triomphe de pierre au débouché du pont. Côté fleuve, deux
paires de colonnes doriques engagées sur un même piédestal ; côté ville, des pilastres. Murs à refends, archivolte à claveaux et clé
saillante, frise à triglyphes, corniche à mutules, attique plein à deux corps en avancée. Ni armoiries ni trophées : jamais posés.

Emprise et hauteur : IGN (19,2 × 7,9 m à la corniche, 19,3 m). Proportions : stéréogramme de 1862-1876 (source `bourgogne-stereo`), cartes
postales des années 1900 et photographies de l'état actuel. On passe dessous : `pieces` ne compte que les piles, `voutes` arrête la caméra.

Repère : u le long de la façade (du nord au sud), v vers le fleuve, y depuis le sol.
"""
import math

import formes as f
import ordonnance as o

TEXTURES = {'taille': o.dessin_taille, 'refends': o.dessin_refends}

PIERRE = '#d9c8a1'
CLAIRE = '#dfcfa9'
PATINE = '#b9ab8c'      # dessus et moulures lavés par la pluie, plus gris

DEMI, VILLE, FLEUVE = 8.6, -2.7, 2.15           # m : demi-largeur du corps, nus des murs côté ville et côté fleuve
PASSAGE, NAISSANCE = 2.9, 8.2                   # m : demi-largeur du passage, naissance de son plein cintre (clé à 11,1 m)
PIEDESTAL, ARCHITRAVE = 2.0, 12.7
FRISE, CORNICHE, ATTIQUE, SOMMET = 13.75, 15.15, 16.25, 19.3
COLONNES, AXE, RAYON = (4.55, 6.95), 2.3, 0.78  # m : place des colonnes en u, en v, rayon au pied
SOCLE = (3.45, 8.05)                            # m : piédestal commun à deux colonnes ou à deux pilastres
AVANT, ARRIERE = 3.4, -3.1                      # m : nus des piédestaux
TRAVEE = 1.62                                   # m : entre deux triglyphes, un mutule au-dessus de chacun

ENTABLEMENT = [(-8.7, -2.9), (8.7, -2.9), (8.7, 2.3), (7.95, 2.3), (7.95, 3.15), (-7.95, 3.15), (-7.95, 2.3), (-8.7, 2.3)]
COMBLE = [((-8.35, -3.6), (-2.85, 2.75)), ((-3.6, 3.6), (-2.45, 2.35)), ((3.6, 8.35), (-2.85, 2.75))]     # attique : (u), (v)


def ombrer(couleur, k):
    return tuple(min(1.0, c * k) for c in couleur[:3]) + (1.0,)


def construire(a):
    repere = a.monument['repere']
    cx, cz = repere['centre']
    tx, tz = repere['axe']
    lg = math.hypot(tx, tz)
    tx, tz = tx / lg, tz / lg

    def monde(u, v):
        return cx + tx * u + tz * v, cz + tz * u - tx * v
    pierre, claire, patine = a.rgb(PIERRE), a.rgb(CLAIRE), a.rgb(PATINE)
    pied = [a.sol(*monde(u, v)) for u in (-DEMI, 0, DEMI) for v in (ARRIERE, 0, AVANT)]
    g, bas = sorted(pied)[len(pied) // 2], min(pied) - 0.6
    mur, lisse = ('refends', 'taille') if a.detail else ('couleurs', 'couleurs')

    def poly(points):
        return f.orienter([monde(u, v) for u, v in points])

    def rect(u0, u1, v0, v1):
        return poly([(u0, v0), (u1, v0), (u1, v1), (u0, v1)])

    fleuve = o.Face(a, monde(DEMI, FLEUVE), monde(-DEMI, FLEUVE))
    ville = o.Face(a, monde(-DEMI, VILLE), monde(DEMI, VILLE))
    n = 26 if a.detail else 6      # deux pans par claveau
    cintre = [(PASSAGE * math.cos(math.pi * k / n), NAISSANCE + PASSAGE * math.sin(math.pi * k / n)) for k in range(n + 1)]

    # Corps : deux faces percées, deux bouts, passage voûté
    for face in (fleuve, ville):
        m = DEMI
        f.paroi(a, mur, pierre, face.xz(0), face.xz(m - PASSAGE), bas, g + ARCHITRAVE)
        f.paroi(a, mur, pierre, face.xz(m + PASSAGE), face.xz(2 * m), bas, g + ARCHITRAVE, m + PASSAGE)
        for (u1, y1), (u0, y0) in zip(cintre, cintre[1:]):
            f.paroi(a, mur, pierre, face.xz(m + u0), face.xz(m + u1), (g + y0, g + y1), g + ARCHITRAVE, m + u0)
    for s in (-1, 1):
        f.paroi(a, mur, pierre, *[monde(s * DEMI, v) for v in ((VILLE, FLEUVE) if s > 0 else (FLEUVE, VILLE))], bas, g + ARCHITRAVE)
        f.paroi(a, lisse, ombrer(pierre, 0.86), *[monde(s * PASSAGE, v) for v in ((FLEUVE, VILLE) if s > 0 else (VILLE, FLEUVE))], bas, g + NAISSANCE)
    long = 0.0
    for (u0, y0), (u1, y1) in zip(cintre, cintre[1:]):
        pas = math.dist((u0, y0), (u1, y1))
        pts = [(*monde(u, v), y) for u, y, v in ((u0, y0, FLEUVE), (u0, y0, VILLE), (u1, y1, VILLE), (u1, y1, FLEUVE))]
        e = (FLEUVE - VILLE) / f.MOTIF
        a.ajouter(lisse, ombrer(pierre, 0.8), [(x, g + y, z) for x, z, y in pts], [(0, 1, 2, 3)],
                  [[(0, long / f.MOTIF), (e, long / f.MOTIF), (e, (long + pas) / f.MOTIF), (0, (long + pas) / f.MOTIF)]])
        long += pas

    # Piédestaux, colonnes côté fleuve, pilastres côté ville
    for s in (-1, 1):
        u0, u1 = sorted(s * u for u in SOCLE)
        for v0, v1 in ((FLEUVE - 0.1, AVANT), (ARRIERE, VILLE + 0.1)):
            f.prisme(a, lisse, pierre, rect(u0, u1, v0, v1), bas, g + PIEDESTAL)
            if a.detail:
                sens = 1 if v0 > 0 else -1
                f.prisme(a, 'couleurs', ombrer(pierre, 0.86), rect(u0 - 0.1, u1 + 0.1, *sorted((v0 if sens > 0 else v1, (v1 if sens > 0 else v0) + sens * 0.1))),
                         g + PIEDESTAL - 0.24, g + PIEDESTAL + 0.02)
        for u in COLONNES:
            x, z = monde(s * u, AXE)
            if a.detail:
                o.colonne(a, claire, x, z, g + PIEDESTAL, g + ARCHITRAVE, RAYON, math.atan2(tz, tx), feuilles=False, cotes=16)
            else:
                f.cylindre(a, 'couleurs', claire, x, z, RAYON * 0.95, g + PIEDESTAL, g + ARCHITRAVE, 6, False)
            pilastre(ville, DEMI + s * u, g, pierre, claire, mur)

    if a.detail:
        for face in (fleuve, ville):
            archivolte(face, g, claire)
    entablement(a, poly, monde, g, claire, patine, lisse)
    attique(a, rect, g, claire, patine, lisse)


def pilastre(face, u, g, pierre, claire, mur):
    """Pilastre à refends comme le mur, base et chapiteau dorique."""
    y0, y1 = g + PIEDESTAL, g + ARCHITRAVE
    face.bloc(pierre, u - 0.75, u + 0.75, y0, y1, 0.2, mur, dessus=False)
    if face.a.detail:
        moulure = ombrer(claire, 0.86)
        for bas, haut, plus in ((y0, y0 + 0.34, 0.14), (y1 - 0.72, y1 - 0.6, 0.07), (y1 - 0.34, y1 - 0.16, 0.12), (y1 - 0.16, y1, 0.2)):
            face.bloc(moulure, u - 0.75 - plus, u + 0.75 + plus, bas, haut, 0.2 + plus * 0.8, dessous=True)


def archivolte(face, g, claire):
    """Claveaux en relief, de plus en plus longs vers le haut comme des assises qui s'arrêtent sur l'arc ; clé plus saillante."""
    n, m, dedans = 13, DEMI, PASSAGE + 0.02
    for k in range(n):
        t0, t1 = (math.pi * (k + d) / n for d in (0.05, 0.95))
        milieu = math.sin((t0 + t1) / 2)
        cle = k == n // 2
        dehors = 3.62 + 0.62 * milieu + (0.22 if cle else 0.16 if k % 2 else 0.0)
        pts = [(m + r * math.cos(t), g + NAISSANCE + r * math.sin(t)) for r, t in ((dedans, t0), (dehors, t0), (dehors, t1), (dedans, t1))]
        relief(face, claire if cle else ombrer(claire, 0.95), pts, 0.26 if cle else 0.09)


def relief(face, couleur, pts, e):
    """Pièce plate en saillie de `e` : dessus et tranches ; `pts` en (u, y), sens trigonométrique."""
    face.poly(couleur, pts, e, 'taille')
    tranche = ombrer(couleur, 0.78)
    for p, q in zip(pts, pts[1:] + pts[:1]):
        face.a.ajouter('couleurs', tranche, [face.pt(*p, -0.15), face.pt(*q, -0.15), face.pt(*q, e), face.pt(*p, e)], [(0, 1, 2, 3)], None)


def anneau(a, couleur, dedans, dehors, y, vers_le_haut):
    """Bande horizontale entre deux polygones orientés de même nombre de sommets."""
    for i in range(len(dedans)):
        j = (i + 1) % len(dedans)
        s = [(p[0], y, p[1]) for p in (dedans[i], dedans[j], dehors[j], dehors[i])]
        a.ajouter('couleurs', couleur, s, [(3, 2, 1, 0) if vers_le_haut else (0, 1, 2, 3)], None)


def entablement(a, poly, monde, g, claire, patine, lisse):
    plan = poly(ENTABLEMENT)
    f.prisme(a, lisse, claire, plan, g + ARCHITRAVE, g + CORNICHE + 0.55, couvrir=False)
    # Dessous de l'architrave, en avant des murs
    for v0, v1 in ((FLEUVE, 3.15), (-2.9, VILLE)):
        s = [(x, g + ARCHITRAVE, z) for x, z in poly([(-7.95, v0), (7.95, v0), (7.95, v1), (-7.95, v1)])[::-1]]
        a.ajouter('couleurs', ombrer(claire, 0.7), s, [(0, 1, 2, 3)], None)
    larmier, cimaise = f.decaler(plan, 0.88), f.decaler(plan, 0.98)
    anneau(a, ombrer(claire, 0.66), plan, larmier, g + CORNICHE + 0.55, False)
    f.prisme(a, 'couleurs', ombrer(claire, 0.92), larmier, g + CORNICHE + 0.55, g + ATTIQUE - 0.2, couvrir=False)
    f.prisme(a, 'couleurs', ombrer(patine, 0.95), cimaise, g + ATTIQUE - 0.2, g + ATTIQUE, couvrir=False)
    anneau(a, patine, f.decaler(plan, -0.9), cimaise, g + ATTIQUE, True)
    if not a.detail:
        return
    anneau(a, ombrer(claire, 0.6), larmier, cimaise, g + ATTIQUE - 0.2, False)
    for y, h, e in ((FRISE - 0.16, 0.16, 0.09), (CORNICHE - 0.04, 0.2, 0.14)):
        tour = f.decaler(plan, e)
        f.prisme(a, 'couleurs', ombrer(claire, 0.86), tour, g + y, g + y + h, couvrir=False)
        anneau(a, ombrer(claire, 0.9), plan, tour, g + y + h, True)
        anneau(a, ombrer(claire, 0.66), plan, tour, g + y, False)
    # Un triglyphe et un mutule par travée, sur chaque pan assez long
    for i, p in enumerate(plan):
        face = o.Face(a, p, plan[(i + 1) % len(plan)])
        if face.lg < 2:
            continue
        nombre = max(1, round((face.lg - 0.8) / TRAVEE))
        for k in range(nombre + 1):
            u = 0.42 + (face.lg - 0.84) * k / nombre
            triglyphe(face, u, g, claire)
            face.bloc(ombrer(claire, 0.84), u - 0.42, u + 0.42, g + CORNICHE + 0.2, g + CORNICHE + 0.55, 0.8, dessous=True, dessus=False)
            if k < nombre:      # métope : une table nue
                v = u + (face.lg - 0.84) / nombre / 2
                relief(face, ombrer(claire, 0.97), [(v + x * 0.4, g + y) for x, y in ((-1, FRISE + 0.24), (1, FRISE + 0.24), (1, CORNICHE - 0.26), (-1, CORNICHE - 0.26))], 0.05)


def triglyphe(face, u, g, claire):
    for d in (-0.24, 0.0, 0.24):
        face.bloc(ombrer(claire, 0.94), u + d - 0.085, u + d + 0.085, g + FRISE, g + CORNICHE - 0.04, 0.1, dessus=False)
    face.bloc(ombrer(claire, 0.8), u - 0.33, u + 0.33, g + FRISE - 0.32, g + FRISE - 0.16, 0.08, dessous=True, dessus=False)     # gouttes


def attique(a, rect, g, claire, patine, lisse):
    for (u0, u1), (v0, v1) in COMBLE:
        f.prisme(a, lisse, ombrer(claire, 0.96), rect(u0, u1, v0, v1), g + ATTIQUE, g + SOMMET - 0.3, couvrir=False)
        for y0, y1, e in ((ATTIQUE, ATTIQUE + 0.42, 0.12), (SOMMET - 0.3, SOMMET, 0.16)):
            if not a.detail and y0 == ATTIQUE:
                continue
            tour = rect(u0 - e, u1 + e, v0 - e, v1 + e)
            f.prisme(a, 'couleurs', ombrer(patine, 0.98), tour, g + y0, g + y1)
            if a.detail and y0 > ATTIQUE:
                anneau(a, ombrer(claire, 0.62), rect(u0, u1, v0, v1), tour, g + y0, False)
