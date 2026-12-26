"""
Église Sainte-Croix (#661) : façade classique du XVIIe siècle à deux ordres, clocher et beffroi de Driollet (1860), qui porte
l'horloge et la cloche de l'ancienne tour du Bouffay sous une lanterne entourée d'anges à trompette.

Emprise : IGN ; hauteurs relevées sur la lithographie d'Asselineau (`croix-litho` de 1880.json), à l'échelle de la largeur de la
façade (18,2 m), détails sur la photographie de 1880 (`croix-photo`) et l'état actuel. Flancs et chevet : dessin plausible.
Première pièce : `facade`, ses deux premiers sommets donnent la face de la place. Voir ordonnance.py.
"""
import math

import formes as f
import ordonnance as o

TEXTURES = {'taille': o.dessin_taille, 'ardoise': o.dessin_ardoise, 'modillons': o.dessin_modillons, 'balustres': o.dessin_balustres}

PIERRE, CLAIRE, STATUE = '#eee1c4', '#e8dcc2', '#cfc3a8'
OMBRE, BOIS, PLOMB, ARDOISE, OR, CADRAN, VITRAIL = '#3c3d40', '#4d3a2a', '#6e7780', '#717982', '#c9a13b', '#f2eee0', '#5d6870'
# Hauteurs au-dessus du parvis (m)
ORDRE1, NIVEAU1, ORDRE2, NIVEAU2, ARC, NIVEAU3 = 9.9, 11.8, 19.6, 21.6, 25.0, 30.6
CADRANS, BALCON, COURONNE = 35.6, 37.4, 41.4
ETAGE2, ETAGE3 = 6.7, 5.7                  # m : demi-largeurs du deuxième ordre et du clocher


def pilastre(face, couleur, u, y0, y1, demi=0.42, volutes=False):
    face.bloc(couleur, u - demi, u + demi, y0 + 0.5, y1 - 0.45, 0.22, 'taille', dessus=False)
    face.bloc(couleur, u - demi - 0.12, u + demi + 0.12, y0, y0 + 0.5, 0.3)
    face.bloc(couleur, u - demi - 0.14, u + demi + 0.14, y1 - 0.45, y1, 0.32, dessous=True)
    if volutes:
        for s in (-1, 1):
            c = u + s * (demi + 0.06)
            face.poly(couleur, [(c + 0.2 * math.cos(math.pi * k / 4), y1 - 0.3 + 0.2 * math.sin(math.pi * k / 4)) for k in range(8)], 0.35)


def niche(a, face, u, y0, haut, demi, statue):
    """Niche cintrée dans l'ombre et sa statue, sur un cul-de-lampe."""
    claire = a.rgb(CLAIRE)
    face.baie(claire, u, demi + 0.18, y0, y0 + haut, 0.05, 8)
    face.baie(a.rgb('#9a907b'), u, demi, y0, y0 + haut, 0.07, 8)
    face.bloc(claire, u - demi, u + demi, y0 - 0.45, y0, 0.55, dessous=True)
    x, z = face.xz(u, 0.32)
    o.statue(a, a.rgb(STATUE), x, z, y0, statue, math.atan2(face.nx, face.nz), 'plie')


def cadran(a, face, u, y, r, e):
    def rond(couleur, rayon, avance, cotes=16):
        face.poly(couleur, [(u + rayon * math.cos(2 * math.pi * k / cotes), y + rayon * math.sin(2 * math.pi * k / cotes)) for k in range(cotes)], avance)
    rond(a.rgb(CLAIRE), r * 1.3, e)
    rond(a.rgb(OMBRE), r * 1.06, e + 0.03)
    rond(a.rgb(CADRAN), r, e + 0.05)
    if not a.detail:
        return
    for k in range(12):
        t = math.pi * k / 6
        face.poly(a.rgb(OMBRE), [(u + r * (d * math.sin(t) + s * 0.035 * math.cos(t)), y + r * (d * math.cos(t) - s * 0.035 * math.sin(t)))
                                 for d, s in ((0.72, 1), (0.72, -1), (0.92, -1), (0.92, 1))][::-1], e + 0.07)
    for t, lg in ((math.radians(305), 0.5), (math.radians(60), 0.75)):  # dix heures dix
        face.poly(a.rgb(OR), [(u + r * (d * math.sin(t) + s * 0.05 * math.cos(t)), y + r * (d * math.cos(t) - s * 0.05 * math.sin(t)))
                              for d, s in ((-0.1, 1), (-0.1, -1), (lg, -1), (lg, 1))][::-1], e + 0.09)


def ange(a, x, z, y, cap):
    """Ange de plomb sonnant de la trompette, ailes repliées dans le dos."""
    plomb = a.rgb(PLOMB)
    o.statue(a, plomb, x, z, y, 1.9, cap, 'tendu')
    s, c = math.sin(cap), math.cos(cap)
    f.poutre(a, 'couleurs', a.rgb(OR), (x + s * 0.18, y + 1.68, z + c * 0.18), (x + s * 1.15, y + 1.5, z + c * 1.15), 0.07)
    f.poutre(a, 'couleurs', a.rgb(OR), (x + s * 1.1, y + 1.51, z + c * 1.1), (x + s * 1.32, y + 1.47, z + c * 1.32), 0.2)
    for d in (-1, 1):
        aile = [(x - s * 0.15 + c * d * 0.08, y + 1.5, z - c * 0.15 - s * d * 0.08), (x - s * 0.3 + c * d * 0.62, y + 1.75, z - c * 0.3 - s * d * 0.62),
                (x - s * 0.35 + c * d * 0.42, y + 0.65, z - c * 0.35 - s * d * 0.42)]
        a.ajouter('couleurs', plomb, aile, [(0, 1, 2), (2, 1, 0)], None)


def beffroi(a, cx, cz, y, angle):
    """Étage des quatre cadrans, puis la lanterne de la cloche."""
    pierre, claire, plomb = a.rgb(PIERRE), a.rgb(CLAIRE), a.rgb(PLOMB)
    y3, yc, yb, yh = y + NIVEAU3, y + CADRANS, y + BALCON, y + COURONNE
    carre = f.rectangle(cx, cz, 6.6, 6.6, angle)
    f.prisme(a, 'taille', pierre, carre, y3, y3 + 3.0)
    for p, q in zip(carre, carre[1:] + carre[:1]):
        face = o.Face(a, p, q)
        # Fronton rond qui encadre le cadran
        face.baie(pierre, 3.3, 2.5, y3 + 0.4, y3 + 3.0, 0.1, 10)
        s = [face.pt(3.3 + 2.5 * math.cos(math.pi * k / 10), y3 + 3.0 + 2.5 * math.sin(math.pi * k / 10), e) for e in (0.1, -2.2) for k in range(11)]
        a.ajouter('couleurs', claire, s, [(k, k + 11, k + 12, k + 1) for k in range(10)] + [(k + 1, k + 12, k + 11, k) for k in range(10)], None)
        cadran(a, face, 3.3, y3 + 2.9, 1.55, 0.14)
        if a.detail:
            face.bloc(claire, 0.0, 6.6, y3, y3 + 0.45, 0.4)
            for u in (0.55, 6.05):
                face.bloc(claire, u - 0.4, u + 0.4, y3 + 0.45, y3 + 2.4, 0.3)
    cotes = 12 if a.detail else 8
    o.revolution(a, 'ardoise', a.rgb(ARDOISE), cx, cz, [(3.15, y3 + 2.9), (2.95, yc), (2.7, yb - 0.8)], cotes)
    o.revolution(a, 'couleurs', plomb, cx, cz, [(2.7, yb - 0.8), (3.2, yb - 0.25), (3.3, yb)], cotes)
    # Lanterne : colonnettes, cloche, couronne, dôme et croix
    n = 8
    for k in range(n):
        t = 2 * math.pi * k / n + angle
        f.cylindre(a, 'couleurs', plomb, cx + 1.75 * math.cos(t), cz + 1.75 * math.sin(t), 0.17, yb, yh - 0.9, 5, False)
        if a.detail:
            t += math.pi / n
            x, z = cx + 2.3 * math.cos(t), cz + 2.3 * math.sin(t)
            f.boite(a, 'couleurs', plomb, x, z, 0.5, 0.5, yb, yb + 0.95, t)
            ange(a, x, z, yb + 0.95, math.pi / 2 - t)
    o.revolution(a, 'couleurs', a.rgb('#5f523a'), cx, cz, [(1.15, yb + 0.9), (0.85, yb + 1.5), (0.7, yb + 2.3), (0.3, yb + 2.7)], cotes)
    o.revolution(a, 'couleurs', plomb, cx, cz, [(1.9, yh - 0.9), (2.35, yh - 0.55), (2.4, yh - 0.1), (2.1, yh), (1.7, yh + 0.75), (0.9, yh + 1.35),
                                                (0.25, yh + 1.65), (0.1, yh + 2.0)], cotes)
    a.ajouter('couleurs', a.rgb(OMBRE), [(cx + 1.9 * math.cos(-2 * math.pi * k / 8), yh - 0.9, cz + 1.9 * math.sin(-2 * math.pi * k / 8)) for k in range(8)],
              [tuple(range(8)), tuple(reversed(range(8)))], None)
    f.poutre(a, 'couleurs', a.rgb(OR), (cx, yh + 1.9, cz), (cx, yh + 3.6, cz), 0.1)
    ca, sa = math.cos(angle), math.sin(angle)
    f.poutre(a, 'couleurs', a.rgb(OR), (cx - 0.4 * ca, yh + 3.0, cz - 0.4 * sa), (cx + 0.4 * ca, yh + 3.0, cz + 0.4 * sa), 0.1)
    if a.detail:  # garde-corps du balcon, dents d'or de la couronne
        for h in (0.45, 0.95):
            pts = [(cx + 3.15 * math.cos(math.pi * k / 8), yb + h, cz + 3.15 * math.sin(math.pi * k / 8)) for k in range(16)]
            for p, q in zip(pts, pts[1:] + pts[:1]):
                f.poutre(a, 'couleurs', a.rgb(OMBRE), p, q, 0.06)
        for k in range(16):
            t = math.pi * k / 8
            x, z = cx + 3.15 * math.cos(t), cz + 3.15 * math.sin(t)
            f.poutre(a, 'couleurs', a.rgb(OMBRE), (x, yb, z), (x, yb + 0.95, z), 0.06)
            f.boite(a, 'couleurs', a.rgb(OR), cx + 2.2 * math.cos(t), cz + 2.2 * math.sin(t), 0.2, 0.2, yh, yh + 0.28, t)


def construire(a):
    pieces = {p['id']: f.orienter([tuple(q) for q in p['emprise']]) for p in a.monument['pieces']}
    fac, nef, choeur = pieces['facade'], pieces['nef'], pieces['choeur']
    face = o.Face(a, *[tuple(p) for p in a.monument['repere']['facade']])
    lg, m, prof = face.lg, face.lg / 2, a.monument['repere']['profondeur']
    pierre, claire, ardoise, ombre = a.rgb(PIERRE), a.rgb(CLAIRE), a.rgb(ARDOISE), a.rgb(OMBRE)
    bas = min(a.sol(x, z) for x, z in fac + nef + choeur) - 0.6
    y = max(a.sol(*face.xz(t * lg, 0.6)) for t in (0, 0.5, 1)) + 0.15

    def bloc(demi, e0, e1, y0, y1, couvrir=True):
        poly = f.orienter([face.xz(m - demi, e0), face.xz(m + demi, e0), face.xz(m + demi, e1), face.xz(m - demi, e1)])
        f.prisme(a, 'taille', pierre, poly, y0, y1, couvrir)
        return poly
    # Volumes : façade, clocher, nef sous un grand toit, chœur à pans
    f.prisme(a, 'taille', pierre, fac, bas, y + NIVEAU1)
    deux = bloc(ETAGE2, 0, -prof, y + NIVEAU1, y + NIVEAU2)
    bloc(ETAGE3, -0.3, -prof - 5.0, y + NIVEAU1 + 1, y + NIVEAU3)
    f.prisme(a, 'taille', pierre, nef, bas, y + NIVEAU1 - 1.0)
    f.toit_croupe(a, 'ardoise', ardoise, f.decaler(nef, 0.35), y + NIVEAU1 - 1.0, 8.6)
    f.prisme(a, 'taille', pierre, choeur, bas, y + NIVEAU1 - 2.0)
    cx, cz = f.centre(choeur)
    f.cone(a, 'couleurs', ardoise, f.decaler(choeur, 0.3), y + NIVEAU1 - 2.0, (cx, y + NIVEAU1 + 4.6, cz))
    # Fronton cintré du deuxième ordre
    arc = [(m + ETAGE2 * math.cos(math.pi * k / 12), y + NIVEAU2 + (ARC - NIVEAU2) * math.sin(math.pi * k / 12)) for k in range(13)]
    face.poly(pierre, arc, 0.05)
    s = [face.pt(u, v, e) for e in (0.5, -0.4) for u, v in arc]
    a.ajouter('couleurs', claire, s, [(k, k + 13, k + 14, k + 1) for k in range(12)] + [(k + 1, k + 14, k + 13, k) for k in range(12)], None)
    beffroi(a, *face.xz(m, -4.2), y, face.angle)
    if not a.detail:
        face.baie(a.rgb(BOIS), m, 1.35, y, y + 3.6, 0.1, 6)
        face.baie(a.rgb(VITRAIL), m, 1.6, y + 13.0, y + 17.0, 0.1, 6)
        return
    face.poly(claire, [(m + (ETAGE2 - 0.7) * math.cos(math.pi * k / 12), y + NIVEAU2 + 0.35 + (ARC - NIVEAU2 - 0.7) * math.sin(math.pi * k / 12)) for k in range(13)], 0.12)
    for r, c, e in ((0.95, PIERRE, 0.16), (0.7, OMBRE, 0.19)):
        face.poly(a.rgb(c), [(m + 1.25 * r * math.cos(math.pi * k / 6), y + NIVEAU2 + 1.6 + r * math.sin(math.pi * k / 6)) for k in range(12)], e)
    # Premier ordre : portail entre deux colonnes, fronton, pilastres, deux niches à fronton
    face.bloc(claire, 0, lg, bas, y + 1.1, 0.25)
    for u in (0.75, 4.4, lg - 4.4, lg - 0.75):
        pilastre(face, claire, u, y + 1.1, y + ORDRE1, 0.5)
    for u in (m - 2.5, m + 2.5):
        x, z = face.xz(u, 0.75)
        f.boite(a, 'couleurs', claire, x, z, 1.4, 1.4, bas, y + 1.1, face.angle)
        o.colonne(a, claire, x, z, y + 1.1, y + ORDRE1, 0.5, face.angle, feuilles=False)
    face.baie(claire, m, 1.75, y, y + 4.0, 0.1, 10)
    face.baie(a.rgb(BOIS), m, 1.4, y, y + 4.0, 0.13, 10)
    face.plaque(ombre, m - 0.04, m + 0.04, y, y + 4.0, 0.16)
    face.plaque(a.rgb(BOIS, 0.75), m - 1.4, m + 1.4, y + 3.9, y + 4.1, 0.16)
    face.plaque(claire, m - 1.6, m + 1.6, y + 6.6, y + 8.4, 0.12)
    face.bloc(claire, m - 1.9, m + 1.9, bas, y + 0.02, 1.5)
    for u in (m - 5.0 + 0.0, m + 5.0):
        niche(a, face, u, y + 2.6, 1.9, 0.6, 1.7)
        face.poly(claire, [(u - 1.0, y + 5.7), (u + 1.0, y + 5.7), (u, y + 6.4)], 0.2)
    f.prisme(a, 'couleurs', claire, f.decaler(fac, 0.2), y + ORDRE1, y + ORDRE1 + 0.7)
    o.corniche(a, claire, fac, y + NIVEAU1 - 0.6, 0.6, 0.6)
    face.bloc(claire, m - 3.3, m + 3.3, y + ORDRE1, y + NIVEAU1, 1.4, dessous=True)
    o.fronton(face, claire, m - 3.7, m + 3.7, y + NIVEAU1, 1.9, 1.5, 0.0)
    # Deuxième ordre : grande baie, deux niches, quatre pilastres à volutes, ailerons et boules
    y1 = y + NIVEAU1
    face.bloc(claire, m - ETAGE2, m + ETAGE2, y1, y1 + 1.3, 0.2)
    for u in (m - 6.1, m - 2.6, m + 2.6, m + 6.1):
        pilastre(face, claire, u, y1 + 1.3, y + ORDRE2, 0.42, volutes=True)
    face.baie(claire, m, 1.95, y1 + 1.4, y + 17.0, 0.06, 10)
    face.baie(a.rgb(VITRAIL), m, 1.6, y1 + 1.5, y + 17.0, 0.09, 10)
    for k in range(1, 4):
        face.plaque(ombre, m - 1.6 + 0.8 * k - 0.03, m - 1.6 + 0.8 * k + 0.03, y1 + 1.5, y + 17.9, 0.11)
    for k in range(1, 6):
        face.plaque(ombre, m - 1.6, m + 1.6, y1 + 1.5 + 0.75 * k, y1 + 1.55 + 0.75 * k, 0.11)
    for u in (m - 4.35, m + 4.35):
        niche(a, face, u, y1 + 3.0, 2.3, 0.65, 2.1)
    f.prisme(a, 'couleurs', claire, f.decaler(deux, 0.2), y + ORDRE2, y + ORDRE2 + 0.8)
    o.corniche(a, claire, deux, y + NIVEAU2 - 0.55, 0.55, 0.5)
    for s_ in (-1, 1):
        # Aileron : courbe creuse, de la corniche haute au bout de la façade
        courbe = [(m + s_ * (ETAGE2 + (lg / 2 - 1.4 - ETAGE2) * t), y1 + 1.2 + 6.0 * (1 - math.sin(math.pi / 2 * t))) for t in (0, 0.2, 0.4, 0.6, 0.8, 1)]
        for (ua, ya), (ub, yb) in zip(courbe, courbe[1:]):
            quad = [(ua, y1), (ub, y1), (ub, yb), (ua, ya)]
            quad = quad if s_ > 0 else quad[::-1]
            face.poly(pierre, quad, -0.1, 'taille')
            face.poly(pierre, quad[::-1], -1.0)
            t = [face.pt(ua, ya, -0.1), face.pt(ub, yb, -0.1), face.pt(ub, yb, -1.0), face.pt(ua, ya, -1.0)]
            a.ajouter('couleurs', claire, t, [(0, 1, 2, 3), (3, 2, 1, 0)], None)
        x, z = face.xz(m + s_ * (lg / 2 - 0.75), -0.75)
        f.boite(a, 'taille', pierre, x, z, 1.3, 1.3, y1, y1 + 3.0, face.angle)
        f.boite(a, 'couleurs', claire, x, z, 1.6, 1.6, y1 + 3.0, y1 + 3.25, face.angle)
        o.revolution(a, 'couleurs', claire, x, z, [(0.25, y1 + 3.25), (0.55, y1 + 3.65), (0.55, y1 + 4.0), (0.0, y1 + 4.4)], 8)
    # Clocher : baie à abat-son, deux niches, pilastres, vases d'angle ; mêmes baies sur les côtés
    y2 = y + NIVEAU2
    coins = [face.xz(m + s_ * ETAGE3, e) for s_, e in ((-1, -0.3), (1, -0.3), (1, -prof - 5.0), (-1, -prof - 5.0))]
    tour = f.orienter(coins)
    devant = o.Face(a, coins[0], coins[1])
    for p, q in zip(tour, tour[1:] + tour[:1]):
        cote = o.Face(a, p, q)
        c = cote.lg / 2
        haut0 = y + ARC + 0.2 if abs(cote.nx - face.nx) + abs(cote.nz - face.nz) < 0.1 else y2 + 1.0
        for u in (0.6, c - 1.7, c + 1.7, cote.lg - 0.6):
            pilastre(cote, claire, u, haut0, y + NIVEAU3 - 1.0, 0.34)
        cote.baie(claire, c, 1.2, haut0 + 0.3, y + 28.0, 0.06, 8)
        cote.baie(ombre, c, 0.95, haut0 + 0.4, y + 28.0, 0.09, 8)
        k = 0
        while haut0 + 0.6 + 0.45 * k < y + 28.4:
            cote.plaque(a.rgb('#8b7d66'), c - 0.95, c + 0.95, haut0 + 0.6 + 0.45 * k, haut0 + 0.8 + 0.45 * k, 0.12)
            k += 1
    for u in (2.55, devant.lg - 2.55):
        niche(a, devant, u, y + ARC + 0.9, 1.7, 0.5, 1.7)
    f.prisme(a, 'couleurs', claire, f.decaler(tour, 0.15), y + NIVEAU3 - 1.0, y + NIVEAU3 - 0.6)
    o.corniche(a, claire, tour, y + NIVEAU3 - 0.6, 0.6, 0.5)
    for x, z in f.decaler(tour, -0.55):
        f.boite(a, 'couleurs', claire, x, z, 0.9, 0.9, y + NIVEAU3, y + NIVEAU3 + 0.9, face.angle)
        o.vase(a, claire, x, z, y + NIVEAU3 + 0.9, 1.2)
    # Flancs : contreforts et baies en arc brisé (la nef est gothique flamboyante)
    for poly, h in ((nef, NIVEAU1 - 1.0), (choeur, NIVEAU1 - 2.0)):
        for p, q in zip(poly, poly[1:] + poly[:1]):
            cote = o.Face(a, p, q)
            if cote.nx * face.nx + cote.nz * face.nz > 0.7 or cote.lg < 2.5 or (poly is choeur and any(a.terrain.dans(*cote.xz(cote.lg / 2, 0.6), nef) for _ in (0,))):
                continue
            cote.bloc(claire, 0, cote.lg, y + h - 0.4, y + h, 0.3, dessous=True)
            n = max(1, round(cote.lg / 5.2))
            for k in range(n):
                u = cote.lg * (k + 0.5) / n
                profil = o.arc_brise(1.05, 1.7)
                pts = [(u - 1.05, y + 2.6), (u + 1.05, y + 2.6)] + [(u + d, y + 6.0 + v) for d, v in profil] + [(u - d, y + 6.0 + v) for d, v in profil[-2::-1]]
                cote.poly(a.rgb(VITRAIL), pts, 0.06)
                for d in (-0.35, 0.35):
                    cote.plaque(claire, u + d - 0.06, u + d + 0.06, y + 2.6, y + 6.9, 0.09)
            for k in range(1, n):
                cote.bloc(pierre, cote.lg * k / n - 0.4, cote.lg * k / n + 0.4, bas, y + h - 1.4, 0.9, 'taille')
