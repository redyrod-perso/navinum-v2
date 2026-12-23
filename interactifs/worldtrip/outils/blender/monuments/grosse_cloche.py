"""
Porte de la Grosse Cloche (#554), ancienne porte Saint-Éloi, beffroi de l'hôtel de ville : deux tours rondes du XIIIe
siècle, exhaussées au XVe, 40 m jusqu'au léopard doré de la girouette ; entre elles, le passage en arc brisé, l'horloge et
la grande baie où pend la cloche de 1775 (7 800 kg, 2 m de haut et de diamètre). Combles et lanternon refaits après
l'incendie de 1755.

Emprise : IGN. Proportions relevées sur des photographies de l'état actuel, à l'échelle des 40 m et des tours de 8 m. Au
nord (rue Saint-James), cadran solaire doré dans son cadre sculpté ; au sud (cours des Fossés), l'horloge de 1759 sous son
demi-cadran. On passe dessous : `pieces` de 1880.json ne compte que les deux tours.
"""
import math

import formes as f
import gothique as go
import ordonnance as o

TEXTURES = {'taille': o.dessin_taille, 'ardoise': o.dessin_ardoise}

PIERRE = '#dccba6'
CLAIRE = '#e6d7b4'
OMBRE = '#3f3c38'
ARDOISE = '#7f868f'
PLOMB = '#8f969c'
BRONZE = '#4d5a4c'
BOIS = '#5f5142'
OR = '#d9ab3c'
CAISSE = '#a9614a'      # bois peint de l'horloge
CADRAN = '#66737f'
FER = '#4c3a34'

TOURS, RAYON, DEMI = 6.05, 4.0, 3.2     # m : écart des tours à l'axe, leur rayon, demi-épaisseur du corps central
PASSAGE, NAISSANCE, MONTEE = 1.95, 3.3, 2.7
BALCON, BAIE, ARC, CLE = 15.0, 2.4, 18.9, 2.9    # la baie de la cloche : sol, demi-largeur, naissance, montée
CORDON, EGOUT, HAUT = 23.0, 27.0, 40.0


def construire(a):
    repere = a.monument['repere']
    cx, cz = repere['centre']
    tx, tz = repere['axe']          # d'une tour à l'autre, de l'ouest à l'est
    lg = math.hypot(tx, tz)
    tx, tz = tx / lg, tz / lg
    nx, nz = -tz, tx                # vers le sud

    def monde(u, v):
        return cx + tx * u + nx * v, cz + tz * u + nz * v

    def rect(u0, u1, v0, v1):
        return f.orienter([monde(u, v) for u, v in ((u0, v0), (u1, v0), (u1, v1), (u0, v1))])
    pierre, claire, ardoise, ombre = a.rgb(PIERRE), a.rgb(CLAIRE), a.rgb(ARDOISE), a.rgb(OMBRE)
    sols = [a.sol(*monde(u, v)) for u in (-TOURS, 0, TOURS) for v in (-DEMI, DEMI)]
    g, bas = max(sols), min(sols) - 0.6
    tours = [monde(s * TOURS, 0) for s in (-1, 1)]
    demi = TOURS - 1.6              # le corps central s'enfonce dans les tours
    sud = o.Face(a, monde(-demi, DEMI), monde(demi, DEMI))
    nord = o.Face(a, monde(demi, -DEMI), monde(-demi, -DEMI))
    cotes = 20 if a.detail else 8

    for x, z in tours:
        f.cylindre(a, 'taille', pierre, x, z, RAYON, bas, g + EGOUT - 0.4, cotes, couvrir=False)
        f.cylindre(a, 'couleurs', claire, x, z, RAYON + 0.22, g + EGOUT - 0.4, g + EGOUT, cotes)
        f.cone(a, 'ardoise', ardoise, f.cercle(x, z, RAYON - 0.75, cotes), g + EGOUT, (x, g + 34.0, z))
    base, tete = rect(-2.9, 2.9, -2.9, 2.9), rect(-1.15, 1.15, -1.15, 1.15)
    x, z = monde(0, 0)
    f.prisme(a, 'couleurs', claire, rect(-demi, demi, -DEMI - 0.22, DEMI + 0.22), g + EGOUT - 0.4, g + EGOUT)
    go.tronc(a, 'ardoise', ardoise, base, g + EGOUT, tete, g + 32.3)
    if not a.detail:
        for s in (-1, 1):
            f.prisme(a, 'couleurs', pierre, rect(min(s * PASSAGE, s * demi), max(s * PASSAGE, s * demi), -DEMI, DEMI), bas, g + EGOUT - 0.4)
        f.prisme(a, 'couleurs', pierre, rect(-PASSAGE, PASSAGE, -DEMI, DEMI), g + 5.4, g + BALCON)
        f.prisme(a, 'couleurs', pierre, rect(-PASSAGE, PASSAGE, -DEMI, DEMI), g + ARC + 2, g + EGOUT - 0.4)
        for y, sens in ((g + 5.4, -1), (g + ARC + 2, -1)):
            go.pan(a, 'couleurs', ombre, [(px, y, pz) for px, pz in rect(-PASSAGE, PASSAGE, -DEMI, DEMI)], (0, sens, 0))
        f.cylindre(a, 'couleurs', a.rgb(BRONZE), x, z, 0.8, g + 16.6, g + 18.6, 6)
        f.cylindre(a, 'couleurs', a.rgb(PLOMB), x, z, 1.0, g + 32.3, g + 36.6, 6)
        f.cone(a, 'couleurs', ardoise, f.cercle(x, z, 1.1, 6), g + 36.6, (x, g + HAUT - 1, z))
        return

    for face in (sud, nord):
        m = face.lg / 2
        go.mur_perce(face, 'taille', pierre, bas, g + BALCON, m, PASSAGE, g + NAISSANCE, MONTEE)
        go.mur_perce(face, 'taille', pierre, g + BALCON, g + EGOUT - 0.4, m, BAIE, g + ARC, CLE)
    m = sud.lg / 2
    sombre = go.ombrer(pierre, 0.78)
    go.berceau(sud, 'taille', sombre, m, PASSAGE, bas, g + NAISSANCE, MONTEE, 0.0, -2 * DEMI)
    go.berceau(sud, 'taille', sombre, m, BAIE, g + BALCON, g + ARC, CLE, 0.0, -2 * DEMI)
    f.dessus(a, 'taille', claire, rect(-BAIE, BAIE, -DEMI, DEMI), g + BALCON)
    go.archivolte(sud, claire, m, PASSAGE, g + 0.1, g + NAISSANCE, MONTEE, 4, 0.3)
    go.archivolte(nord, claire, m, PASSAGE, g + 0.1, g + NAISSANCE, MONTEE, 2, 0.4)
    for face in (sud, nord):
        go.archivolte(face, claire, m, BAIE, g + ARC - 0.6, g + ARC, CLE, 1, 0.45, 0.05)
        for y in (13.0, CORDON):
            face.bloc(claire, 0, face.lg, g + y, g + y + 0.22, 0.2, dessous=True)
        for v in (-2.6, 0, 2.6):    # petites baies carrées sous l'égout
            face.plaque(claire, m + v - 0.5, m + v + 0.5, g + 24.0, g + 25.0, 0.05)
            face.plaque(ombre, m + v - 0.32, m + v + 0.32, g + 24.18, g + 24.82, 0.08)
        balcon(a, face, m, g)
    # Tours : cordons, archères, une fenêtre trilobée, les baies carrées du couronnement
    for k, (px, pz) in enumerate(tours):
        for y in (7.2, BALCON - 0.1, CORDON):
            f.cylindre(a, 'couleurs', claire, px, pz, RAYON + 0.16, g + y, g + y + 0.22, cotes)
        for sens in (-1, 1):
            for angle, y, genre in ((0.15, 4.2, 'archere'), (0.35, 10.2, 'archere'), (0.55, 17.0, 'baie'), (0.2, 20.4, 'archere'),
                                    (0.0, 24.0, 'carre'), (0.7, 24.0, 'carre')):
                t = angle * (1 if k else -1)
                dx, dz = tx * math.sin(t) + nx * sens * math.cos(t), tz * math.sin(t) + nz * sens * math.cos(t)
                qx, qz = px + dx * (RAYON * 0.985), pz + dz * (RAYON * 0.985)
                face = o.Face(a, (qx - dz, qz + dx), (qx + dz, qz - dx))
                if face.nx * dx + face.nz * dz < 0:
                    face = o.Face(a, (qx + dz, qz - dx), (qx - dz, qz + dx))
                if genre == 'archere':
                    face.plaque(ombre, 0.93, 1.07, g + y, g + y + 1.4, 0.1)
                elif genre == 'baie':
                    go.baie(face, claire, 1.0, 0.36, g + y, g + y + 1.0, matiere=None, e=0.08, cadre=0.2)
                else:
                    face.plaque(claire, 0.5, 1.5, g + y, g + y + 1.0, 0.1)
                    face.plaque(ombre, 0.68, 1.32, g + y + 0.18, g + y + 0.82, 0.13)
    horloge(a, sud, m, g, claire)
    cadran_solaire(a, nord, m, g, claire)
    for v in (-3.2, -1.6, 1.6, 3.2):    # gargouilles
        f.poutre(a, 'couleurs', claire, nord.pt(m + v, g + 22.7, 0), nord.pt(m + v, g + 22.9, 0.9), 0.24)
    cloche(a, monde, g)
    lanternon(a, monde, x, z, g, tete, ardoise)
    for px, pz in tours:
        f.poutre(a, 'couleurs', a.rgb(PLOMB), (px, g + 33.6, pz), (px, g + 35.2, pz), 0.1)


def balcon(a, face, m, g):
    """Balcon de la cloche : dalle, grille de fer forgé, armes de la ville dorées."""
    fer, dore = a.rgb(FER), a.rgb(OR)
    face.bloc(a.rgb(CLAIRE), m - BAIE - 0.6, m + BAIE + 0.6, g + BALCON - 0.35, g + BALCON, 0.6, dessous=True)
    u0, u1, y = m - BAIE - 0.5, m + BAIE + 0.5, g + BALCON
    for h in (0.12, 0.95, 1.1):
        f.poutre(a, 'couleurs', fer, face.pt(u0, y + h, 0.5), face.pt(u1, y + h, 0.5), 0.06)
    n = 17
    for k in range(n + 1):
        u = u0 + (u1 - u0) * k / n
        f.poutre(a, 'couleurs', fer, face.pt(u, y, 0.5), face.pt(u, y + 1.1, 0.5), 0.045)
        if k < n:   # volutes : une écharpe par travée
            f.poutre(a, 'couleurs', fer, face.pt(u, y + (0.2 if k % 2 else 0.9), 0.5), face.pt(u + (u1 - u0) / n, y + (0.9 if k % 2 else 0.2), 0.5), 0.035)
    face.poly(dore, [(m - 0.3, y + 0.3), (m, y + 0.1), (m + 0.3, y + 0.3), (m + 0.34, y + 0.95), (m - 0.34, y + 0.95)], 0.58)
    for s in (-1, 1):
        pts = [(m + s * 0.35, y + 0.15), (m + s * 1.1, y + 0.45), (m + s * 1.25, y + 0.75), (m + s * 0.35, y + 0.6)]
        face.poly(dore, pts if s > 0 else pts[::-1], 0.56)


def disque(face, couleur, u, y, r, e, n=20, demi=False):
    fin = math.pi if demi else 2 * math.pi
    face.poly(couleur, [(u + r * math.cos(fin * k / n), y + r * math.sin(fin * k / n)) for k in range(n + (1 if demi else 0))], e)


def horloge(a, face, m, g, claire):
    """Horloge de 1759 : caisse de bois peint, cadran bleu-gris chiffré, demi-cadran au-dessus ; petite niche dessous."""
    caisse, dore, bleu = a.rgb(CAISSE), a.rgb(OR), a.rgb(CADRAN)
    y = g + 11.2
    face.bloc(caisse, m - 1.55, m + 1.55, y - 1.7, y + 1.75, 0.5, dessous=True)
    face.bloc(caisse, m - 1.75, m + 1.75, y + 1.75, y + 1.98, 0.62, dessous=True)
    face.bloc(a.rgb(OMBRE), m - 1.62, m + 1.62, y - 1.86, y - 1.7, 0.56, dessous=True)
    n = 12
    for k in range(n):  # tambour du demi-cadran
        t0, t1 = math.pi * k / n, math.pi * (k + 1) / n
        p, q = [(m + 1.5 * math.cos(t), y + 1.98 + 1.5 * math.sin(t)) for t in (t0, t1)]
        go.pan(a, 'couleurs', caisse, [face.pt(*p, 0), face.pt(*p, 0.5), face.pt(*q, 0.5), face.pt(*q, 0)],
               (face.ux * math.cos(t0), math.sin(t0) + 0.01, face.uz * math.cos(t0)))
    disque(face, caisse, m, y + 1.98, 1.5, 0.5, 14, True)
    disque(face, bleu, m, y + 2.02, 1.18, 0.53, 14, True)
    disque(face, a.rgb('#b9c0c4'), m, y + 2.02, 0.78, 0.55, 14, True)
    face.plaque(dore, m - 1.38, m + 1.38, y - 1.42, y + 1.42, 0.52)
    disque(face, a.rgb('#e4dfd0'), m, y, 1.34, 0.54, 28)
    disque(face, bleu, m, y, 1.27, 0.555, 28)
    for k in range(12):
        t = 2 * math.pi * k / 12
        c, s = math.cos(t), math.sin(t)
        long, large = 0.3, 0.075
        pts = [(m + c * (0.86 + long * i) - s * large * j, y + s * (0.86 + long * i) + c * large * j) for i, j in ((0, -1), (1, -1), (1, 1), (0, 1))]
        face.poly(a.rgb('#f0ece0'), pts, 0.575)
    for t, long in ((math.radians(200), 0.62), (math.radians(95), 0.95)):    # aiguilles
        c, s = math.cos(t), math.sin(t)
        face.poly(dore, [(m - s * 0.07 - c * 0.2, y + c * 0.07 - s * 0.2), (m + s * 0.07 - c * 0.2, y - c * 0.07 - s * 0.2), (m + c * long, y + s * long)], 0.6)
    disque(face, dore, m, y, 0.13, 0.62, 8)
    # Niche à inscription, sous l'horloge
    go.baie(face, claire, m, 0.38, g + 7.95, g + 8.45, matiere=None, unie='#6f716e', e=0.05, cadre=0.18)


def cadran_solaire(a, face, m, g, claire):
    """Côté rue Saint-James : cadre sculpté à colonnettes, cadran doré, armes couronnées, inscription de 1592."""
    dore = a.rgb(OR)
    y = g + 8.6
    face.plaque(claire, m - 1.7, m + 1.7, y - 0.1, y + 4.0, 0.08)
    for s in (-1, 1):
        for d in (1.25, 1.55):
            face.bloc(claire, m + s * d - 0.1, m + s * d + 0.1, y, y + 2.7, 0.3)
    face.bloc(claire, m - 1.8, m + 1.8, y + 2.7, y + 3.0, 0.42, dessous=True)
    face.bloc(claire, m - 1.8, m + 1.8, y - 0.25, y, 0.4, dessous=True)
    face.plaque(a.rgb('#8b7340'), m - 0.85, m + 0.85, y + 0.55, y + 2.25, 0.12)
    disque(face, dore, m, y + 1.4, 0.22, 0.17, 10)
    for k in range(12):
        t = 2 * math.pi * k / 12
        c, s = math.cos(t), math.sin(t)
        face.poly(dore, [(m + c * 0.28 - s * 0.05, y + 1.4 + s * 0.28 + c * 0.05), (m + c * 0.28 + s * 0.05, y + 1.4 + s * 0.28 - c * 0.05),
                         (m + c * 0.74, y + 1.4 + s * 0.74)], 0.15)
    face.poly(dore, [(m - 0.32, y + 3.45), (m, y + 3.15), (m + 0.32, y + 3.45), (m + 0.36, y + 3.95), (m - 0.36, y + 3.95)], 0.16)
    face.poly(dore, [(m - 0.3, y + 4.0), (m + 0.3, y + 4.0), (m + 0.42, y + 4.35), (m - 0.42, y + 4.35)], 0.16)
    face.plaque(a.rgb('#2f3033'), m - 0.9, m + 0.9, y - 1.3, y - 0.4, 0.07)


def cloche(a, monde, g):
    """Cloche de 1775 sous son mouton, entre deux montants de bois."""
    bronze, bois = a.rgb(BRONZE), a.rgb(BOIS)
    x, z = monde(0, 0)
    y = g + 16.7
    o.revolution(a, 'couleurs', bronze, x, z, [(1.0, y), (1.02, y + 0.12), (0.82, y + 0.45), (0.66, y + 1.0), (0.6, y + 1.55), (0.5, y + 1.8), (0.16, y + 1.95), (0.16, y + 2.15)], 18)
    a.ajouter('couleurs', a.rgb(OMBRE), [(px, y, pz) for px, pz in f.cercle(x, z, 0.98, 18)[::-1]], [tuple(range(18))], None)
    f.poutre(a, 'couleurs', bronze, (x, y - 0.35, z), (x, y + 0.5, z), 0.2)
    p, q = monde(-1.75, 0), monde(1.75, 0)
    f.poutre(a, 'couleurs', bois, (p[0], y + 2.3, p[1]), (q[0], y + 2.3, q[1]), 0.42)
    for u in (-1.6, 1.6):
        for v in (-1.0, 1.0):
            (px, pz), (qx, qz) = monde(u, v), monde(u, v * 0.3)
            f.poutre(a, 'couleurs', bois, (px, g + BALCON, pz), (qx, y + 2.3, qz), 0.26)


def lanternon(a, monde, x, z, g, tete, ardoise):
    """Lanternon octogonal ajouré, dôme d'ardoise, boule et léopard doré de la girouette."""
    plomb, dore = a.rgb(PLOMB), a.rgb(OR)
    f.dessus(a, 'couleurs', plomb, tete, g + 32.3)
    f.cylindre(a, 'couleurs', plomb, x, z, 1.1, g + 32.3, g + 32.9, 8)
    f.cylindre(a, 'couleurs', a.rgb(OMBRE), x, z, 0.62, g + 32.9, g + 34.9, 8, couvrir=False)
    ring = f.cercle(x, z, 0.98, 8)
    for i, (px, pz) in enumerate(ring):
        f.poutre(a, 'couleurs', plomb, (px, g + 32.9, pz), (px, g + 35.0, pz), 0.24)
        qx, qz = ring[(i + 1) % 8]
        face = o.Face(a, (px, pz), (qx, qz))
        for s in (0, 1):    # cintre des baies
            pts = [(face.lg * s, g + 34.3), (face.lg / 2, g + 35.0), (face.lg * s, g + 35.0)]
            face.poly(plomb, pts if s == 0 else pts[::-1], 0.02)
    f.cylindre(a, 'couleurs', plomb, x, z, 1.25, g + 35.0, g + 35.3, 8)
    o.revolution(a, 'ardoise', ardoise, x, z, [(1.15, g + 35.3), (1.12, g + 36.0), (0.85, g + 36.7), (0.35, g + 37.1), (0.16, g + 37.3)], 8)
    o.revolution(a, 'couleurs', plomb, x, z, [(0.12, g + 37.2), (0.14, g + 37.8), (0.36, g + 38.1), (0.36, g + 38.35), (0.08, g + 38.6)], 8)
    f.poutre(a, 'couleurs', plomb, (x, g + 38.5, z), (x, g + 39.2, z), 0.08)

    def p(u, y):
        qx, qz = monde(u, 0)
        return qx, g + y, qz
    f.poutre(a, 'couleurs', dore, p(-0.7, 39.42), p(0.6, 39.5), 0.32)       # corps
    f.poutre(a, 'couleurs', dore, p(0.55, 39.55), p(0.95, 39.75), 0.34)     # tête
    for u, d in ((-0.62, -0.25), (-0.4, 0.1), (0.35, -0.05), (0.55, 0.35)):
        f.poutre(a, 'couleurs', dore, p(u, 39.35), p(u + d, 38.98), 0.11)
    f.poutre(a, 'couleurs', dore, p(-0.7, 39.5), p(-1.15, 39.7), 0.08)      # queue relevée
    f.poutre(a, 'couleurs', dore, p(-1.15, 39.7), p(-0.95, 40.0), 0.08)
