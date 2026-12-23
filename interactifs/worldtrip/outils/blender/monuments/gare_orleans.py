"""
Gare d'Orléans (#554), rive droite : tête de la ligne de Paris, inaugurée le 20 septembre 1852 (architecte Darru). Façade de
58 m sur la Garonne : deux pavillons d'angle de trois travées, arcades basses entre eux, portique et figure assise dans sa niche
sous l'horloge ; derrière, le pignon percé d'une demi-rosace et la halle de fer et de verre, longue de 90 m (effondrée en 1950) ;
deux ailes basses à arcades le long des voies.

Emprise : IGN. Proportions relevées sur la lithographie du XIXe siècle et sur des photographies de 1905, à l'échelle de la
façade. Charpente et verrière de la halle, bout côté voies : dessin plausible. La grille de la cour n'est pas dessinée.
"""
import math

import formes as f
import gothique as go
import ordonnance as o


def dessin_eventail(x, y):
    """Demi-rosace de fonte (une image, à poser sur un demi-disque) : neuf rayons, trois couronnes, vitres sombres."""
    dx, dy = x - 63.5, 127 - y
    r = math.hypot(dx, dy / 2)
    t = math.atan2(dy / 2, dx) / math.pi * 10
    if r > 61 or r < 12 or abs(r - 28) < 1.2 or abs(r - 45) < 1.2 or abs(t - round(t)) * r * 0.314 < 1.1:
        return (232, 228, 216)
    return (84, 92, 98)


def dessin_verriere_de_fer(x, y):
    """Couverture de verre d'une halle : fers tous les 50 cm, pannes tous les 2 m."""
    if x % 32 < 3 or y < 5:
        return (112, 118, 122)
    v = int(14 * f._bruit(x // 32, y // 32, 41))
    return (206 + v, 216 + v, 220 + v)


TEXTURES = {'taille': o.dessin_taille, 'refends': o.dessin_refends, 'croisee': o.dessin_croisee, 'balustres': o.dessin_balustres,
            'modillons': o.dessin_modillons, 'eventail': dessin_eventail, 'verriere-fer': dessin_verriere_de_fer}

PIERRE = '#dccba4'
CLAIRE = '#e9dcbb'
SCULPTURE = '#d0bf98'
OMBRE = '#3e4043'
VITRE = '#4b555d'
BOIS = '#5d6a63'
ZINC = '#8d969b'
VERRE = '#b9c8cc'
FER = '#4a5356'

LARGE, PAVILLON, PROFOND = 58.0, 14.0, 14.0     # m : façade, côté d'un pavillon
BAS, ETAGE2, HAUT = 7.0, 11.4, 15.2             # m : corniche basse, second étage, corniche haute
RETRAIT, PIGNON = 0.7, 5.0                      # m : retrait du corps bas et du pignon de la halle
EGOUT, FAITE, ROSACE = 10.8, 17.4, 5.7          # m : halle, rayon de la demi-rosace
HALLE, AILES = 95.0, 133.0                      # m depuis la façade : bout de la halle, bout des ailes


def construire(a):
    e = a.monument['repere']
    (px, pz), (qx, qz) = e['facade']
    face = o.Face(a, (px, pz), (qx, qz))    # la façade, vue de la Garonne

    def rect(u0, u1, d0, d1):
        return f.orienter([face.xz(u, -d) for u, d in ((u0, d0), (u1, d0), (u1, d1), (u0, d1))])
    pierre, claire, ombre, zinc = a.rgb(PIERRE), a.rgb(CLAIRE), a.rgb(OMBRE), a.rgb(ZINC)
    sols = [a.sol(*face.xz(u, -d)) for u in (0, LARGE / 2, LARGE) for d in (0, PROFOND)]
    g, bas = max(sols), min(a.sol(*face.xz(u, -d)) for u in (0, LARGE) for d in (0, 40, 80, AILES)) - 0.6
    pavillons = [rect(0, PAVILLON, 0, PROFOND), rect(LARGE - PAVILLON, LARGE, 0, PROFOND)]
    corps = rect(PAVILLON, LARGE - PAVILLON, RETRAIT, PIGNON)
    ailes = [rect(0, PAVILLON, PROFOND, AILES), rect(LARGE - PAVILLON, LARGE, PROFOND, AILES)]
    milieu = LARGE / 2

    halle(a, face, g, bas, pierre, claire, milieu)
    if not a.detail:
        for poly in pavillons:
            f.prisme(a, 'couleurs', pierre, poly, bas, g + HAUT + 1.0)
        f.prisme(a, 'couleurs', claire, corps, bas, g + BAS + 0.9)
        for poly in ailes:
            f.prisme(a, 'couleurs', pierre, poly, bas, g + BAS, couleur_dessus=zinc)
        return

    # Pavillons : arcades, deux étages, balustrade, chaînes de refends aux angles
    for poly in pavillons:
        f.prisme(a, 'taille', pierre, poly, bas, g + HAUT, couvrir=False)
        f.prisme(a, 'couleurs', claire, f.decaler(poly, 0.12), bas, g + 0.7)
        for i, p in enumerate(poly):
            cote = o.Face(a, p, poly[(i + 1) % 4])
            pavillon(a, cote, g, claire)
        f.prisme(a, 'couleurs', claire, f.decaler(poly, 0.45), g + BAS - 0.35, g + BAS)
        f.prisme(a, 'couleurs', claire, f.decaler(poly, 0.16), g + ETAGE2 - 0.1, g + ETAGE2 + 0.15)
        o.corniche(a, claire, poly, g + HAUT - 0.6, 0.6, 0.6)
        o.balustrade(a, claire, f.decaler(poly, 0.1), g + HAUT, 1.1)
        f.dessus(a, 'couleurs', zinc, f.decaler(poly, -0.35), g + HAUT + 0.3)
        cx, cz = f.centre(poly)
        for s in (-1, 1):   # souches de cheminée
            f.boite(a, 'couleurs', pierre, cx + face.ux * 4.2 * s, cz + face.uz * 4.2 * s, 2.0, 0.8, g + HAUT, g + HAUT + 2.4, face.angle + math.pi / 2)

    # Corps bas : six arcades, portique et niche au milieu, balustrade
    avant = o.Face(a, face.xz(PAVILLON, -RETRAIT), face.xz(LARGE - PAVILLON, -RETRAIT))
    f.prisme(a, 'taille', pierre, corps, bas, g + BAS, couvrir=False)
    f.dessus(a, 'couleurs', zinc, corps, g + BAS + 0.1)
    avant.bloc(claire, 0, avant.lg, bas, g + 0.7, 0.12)
    avant.bloc(claire, 0, avant.lg, g + BAS - 0.35, g + BAS, 0.4, dessous=True)
    avant.bloc(claire, 0, avant.lg, g + 6.0, g + 6.2, 0.12, dessous=True)
    f.prisme(a, 'couleurs', claire, rect(PAVILLON, LARGE - PAVILLON, RETRAIT - 0.1, RETRAIT + 0.3), g + BAS, g + BAS + 1.0)
    avant.plaque(claire, 0, avant.lg, g + BAS + 0.05, g + BAS + 1.0, 0.13, 'balustres')
    m = avant.lg / 2
    for s in (-1, 1):
        for v in (4.6, 8.4, 12.2):
            arcade(a, avant, m + s * v, g, 0.95, 3.7, claire)
    portique(a, avant, m, g, claire)

    # Ailes : une arcade tous les 4,2 m du côté de la rue, mur plein sur les voies
    for n, poly in enumerate(ailes):
        f.prisme(a, 'taille', pierre, poly, bas, g + BAS, couvrir=False)
        f.dessus(a, 'couleurs', zinc, poly, g + BAS + 0.1)
        f.prisme(a, 'couleurs', claire, f.decaler(poly, 0.3), g + BAS - 0.35, g + BAS, couvrir=False)
        o.balustrade(a, claire, f.decaler(poly, 0.1), g + BAS, 0.9)
        for i, p in enumerate(poly):
            cote = o.Face(a, p, poly[(i + 1) % 4])
            sens = cote.nx * face.ux + cote.nz * face.uz
            if (sens < -0.9 and n == 0) or (sens > 0.9 and n == 1):
                nb = int(cote.lg // 4.2)
                for k in range(nb):
                    arcade(a, cote, (k + 0.5) * cote.lg / nb, g, 1.15, 3.6, claire, k % 5 == 2)


def arcade(a, cote, u, g, demi, naissance, claire, porte=False):
    """Baie en plein cintre, encadrée, clé saillante."""
    cote.baie(claire, u, demi + 0.32, g + 0.1, g + naissance, 0.06, 8)
    cote.baie(a.rgb(BOIS if porte else VITRE), u, demi, g + 0.1, g + naissance, 0.1, 8)
    cote.plaque(claire, u - demi, u + demi, g + naissance - 0.06, g + naissance + 0.08, 0.13)
    cote.plaque(claire, u - 0.05, u + 0.05, g + 0.1, g + naissance, 0.13)
    cote.bloc(claire, u - 0.16, u + 0.16, g + naissance + demi - 0.1, g + naissance + demi + 0.5, 0.2)


def pavillon(a, cote, g, claire):
    lg = cote.lg
    for k in range(3):
        u = lg * (k + 0.5) / 3 + (k - 1) * -0.35
        arcade(a, cote, u, g, 1.45, 3.6, claire)
        cote.plaque(claire, u - 0.95, u + 0.95, g + BAS + 0.75, g + BAS + 3.75, 0.05)
        cote.image('croisee', u - 0.75, u + 0.75, g + BAS + 0.95, g + BAS + 3.5, 0.08)
        cote.bloc(claire, u - 1.1, u + 1.1, g + BAS + 3.75, g + BAS + 3.95, 0.28, dessous=True)
        cote.bloc(claire, u - 1.0, u + 1.0, g + BAS + 0.6, g + BAS + 0.75, 0.2, dessous=True)
        cote.plaque(claire, u - 0.85, u + 0.85, g + ETAGE2 + 0.65, g + ETAGE2 + 2.65, 0.05)
        cote.image('croisee', u - 0.65, u + 0.65, g + ETAGE2 + 0.8, g + ETAGE2 + 2.45, 0.08)
    for u0, u1 in ((0, 0.9), (lg - 0.9, lg)):
        cote.bloc(claire, u0, u1, g + 0.7, g + BAS - 0.35, 0.1, 'refends', dessus=False)
        cote.bloc(claire, u0, u1, g + BAS, g + HAUT - 0.6, 0.1, 'refends', dessus=False)


def portique(a, face, m, g, claire):
    """Deux colonnes doriques, niche et figure assise, horloge sous son cartouche."""
    face.bloc(claire, m - 2.4, m + 2.4, g, g + 0.5, 1.5)
    face.baie(claire, m, 1.5, g + 0.5, g + 3.9, 0.06, 8)
    face.baie(a.rgb('#8f8266'), m, 1.25, g + 0.5, g + 3.9, 0.1, 8)
    angle = face.angle
    for s in (-1, 1):
        x, z = face.xz(m + s * 1.95, 1.0)
        o.colonne(a, claire, x, z, g + 0.5, g + 5.7, 0.34, angle, False, 14)
        face.bloc(claire, m + s * 1.95 - 0.3, m + s * 1.95 + 0.3, g + 0.5, g + 5.7, 0.2)
    face.bloc(claire, m - 2.5, m + 2.5, g + 5.7, g + 6.5, 1.4, dessous=True)
    face.bloc(claire, m - 2.7, m + 2.7, g + 6.5, g + BAS + 0.1, 1.6, dessous=True)
    # Figure assise : socle, drapé des genoux, buste
    pierre = a.rgb(SCULPTURE)
    x, z = face.xz(m, 0.55)
    f.boite(a, 'couleurs', pierre, x, z, 1.7, 1.0, g + 0.5, g + 1.9, angle)
    x, z = face.xz(m, 0.45)
    o.statue(a, pierre, x, z, g + 1.0, 3.4, math.atan2(face.nx, face.nz), 'plie')
    face.bloc(pierre, m - 0.62, m + 0.62, g + 0.9, g + 2.55, 1.15)
    # Horloge et cartouche sur la balustrade
    y = g + BAS + 0.95
    face.bloc(claire, m - 1.15, m + 1.15, g + BAS, y + 0.75, 0.5, depuis=-0.4)
    tour = [(math.cos(2 * math.pi * k / 18), math.sin(2 * math.pi * k / 18)) for k in range(18)]
    face.poly(claire, [(m + 0.95 * c, y + 0.95 * s) for c, s in tour], 0.55)
    face.poly(a.rgb('#f1ede2'), [(m + 0.72 * c, y + 0.72 * s) for c, s in tour], 0.58)
    for t, long in ((math.radians(65), 0.42), (math.radians(-30), 0.6)):
        c, s = math.cos(t), math.sin(t)
        face.poly(a.rgb(OMBRE), [(m - s * 0.05, y + c * 0.05), (m + s * 0.05, y - c * 0.05), (m + c * long, y + s * long)], 0.6)
    for s in (-1, 1):   # volutes, puis un bouquet
        pts = [(m + s * 0.9, y - 0.8), (m + s * 1.7, y - 0.8), (m + s * 1.0, y + 0.6)]
        face.poly(claire, pts if s > 0 else pts[::-1], 0.5)
    x, z = face.xz(m, 0.2)
    o.revolution(a, 'couleurs', claire, x, z, [(0.3, y + 0.75), (0.6, y + 1.2), (0.25, y + 1.6), (0.0, y + 2.0)], 7)


def halle(a, face, g, bas, pierre, claire, m):
    """Halle : pignon de pierre à demi-rosace, deux versants, lanterneau, rideau vitré au-dessus des voies."""
    demi = LARGE / 2 - PAVILLON
    zinc, verre, fer = a.rgb(ZINC), a.rgb(VERRE), a.rgb(FER)
    devant = o.Face(a, face.xz(m - demi, -PIGNON), face.xz(m + demi, -PIGNON))
    fond = o.Face(a, face.xz(m + demi, -HALLE), face.xz(m - demi, -HALLE))
    pente = (FAITE - EGOUT) / demi
    for mur in (devant, fond):
        base = bas if mur is devant else g + 5.2
        f.paroi(a, 'taille' if mur is devant else 'verriere-fer', pierre if mur is devant else verre, mur.xz(0), mur.xz(2 * demi), base, g + EGOUT)
        mur.poly(pierre if mur is devant else verre, [(0, g + EGOUT), (2 * demi, g + EGOUT), (demi, g + FAITE)], 0.0,
                 'taille' if mur is devant else 'verriere-fer')
    # Bout côté voies : l'ombre de la halle, en retrait sous le rideau, et ses poteaux de fonte
    fond.poly(a.rgb(OMBRE), [(0, bas), (2 * demi, bas), (2 * demi, g + 5.2), (0, g + 5.2)], -0.4)
    n = 10 if a.detail else 1
    for s in (-1, 1):
        for k in range(n):  # versants, tranche par tranche : verre au faîte, zinc en bas
            d0, d1 = PIGNON - 0.4 + (HALLE + 0.4 - PIGNON) * k / n, PIGNON - 0.4 + (HALLE + 0.4 - PIGNON) * (k + 1) / n
            for v0, v1, matiere, couleur in ((0.0, demi * 0.5, 'verriere-fer', verre), (demi * 0.5, demi + 0.4, 'couleurs', zinc)):
                pts = [(*face.xz(m + s * v, -d), g + FAITE - pente * v + 0.05) for v, d in ((v0, d0), (v1, d0), (v1, d1), (v0, d1))]
                go.pan(a, matiere, couleur, [(x, y, z) for x, z, y in pts], (0, 1, 0))
    if not a.detail:
        return
    # Rampants à modillons, demi-rosace
    for s in (-1, 1):
        for y, e, c in ((0.12, 0.45, claire), (-0.38, 0.22, claire)):
            pts = [(demi + s * (demi + 0.3), g + EGOUT + y - 0.13), (demi, g + FAITE + y), (demi, g + FAITE + y - 0.45), (demi + s * (demi + 0.3), g + EGOUT + y - 0.58)]
            devant.poly(c, pts if s > 0 else pts[::-1], e)
            go.pan(a, 'couleurs', c, [devant.pt(*pts[0], 0), devant.pt(*pts[0], e), devant.pt(*pts[1], e), devant.pt(*pts[1], 0)], (0, 1, 0))
        for k in range(1, 15):
            v = demi * k / 15
            devant.bloc(claire, demi + s * v - 0.16, demi + s * v + 0.16, g + FAITE - pente * v - 1.1, g + FAITE - pente * v - 0.75, 0.32, dessous=True)
    y = g + BAS + 1.3
    tour = [(math.cos(math.pi * k / 20), math.sin(math.pi * k / 20)) for k in range(21)]
    for r, e, c in ((ROSACE + 0.75, 0.06, claire), (ROSACE + 0.35, 0.1, go.ombrer(pierre, 0.8)), (ROSACE + 0.2, 0.13, claire)):
        devant.poly(c, [(demi + r * u, y + r * v) for u, v in tour], e)
    a.ajouter('eventail', (1.0, 1.0, 1.0, 1.0), [devant.pt(demi + ROSACE * u, y + ROSACE * v, 0.16) for u, v in tour], [tuple(range(21))],
              [[(0.5 + u / 2, v) for u, v in tour]])
    # Lanterneau au faîte et poteaux du bout de la halle
    for s in (-1, 1):
        pts = [(*face.xz(m + s * v, -d), g + h) for v, d, h in ((0, 10, FAITE + 0.9), (1.7, 10, FAITE + 0.35), (1.7, HALLE - 6, FAITE + 0.35), (0, HALLE - 6, FAITE + 0.9))]
        go.pan(a, 'couleurs', zinc, [(x, yy, z) for x, z, yy in pts], (0, 1, 0))
        pts = [(*face.xz(m + s * 1.6, -d), g + h) for d, h in ((10, FAITE - 0.8), (HALLE - 6, FAITE - 0.8), (HALLE - 6, FAITE + 0.4), (10, FAITE + 0.4))]
        go.pan(a, 'couleurs', fer, [(x, yy, z) for x, z, yy in pts], (face.ux * s, 0, face.uz * s))
    for d in (10, HALLE - 6):
        pts = [(*face.xz(m + v, -d), g + h) for v, h in ((-1.6, FAITE - 0.8), (1.6, FAITE - 0.8), (1.6, FAITE + 0.4), (0, FAITE + 0.9), (-1.6, FAITE + 0.4))]
        go.pan(a, 'couleurs', fer, [(x, yy, z) for x, z, yy in pts], (face.nx if d < 20 else -face.nx, 0, face.nz if d < 20 else -face.nz))
    for k in range(7):
        u = 2 * demi * k / 6
        u = min(max(u, 0.2), 2 * demi - 0.2)
        p, q = fond.pt(u, bas, 0.05), fond.pt(u, g + EGOUT, 0.05)
        f.poutre(a, 'couleurs', fer, p, q, 0.34)
    for h in (5.2, EGOUT):
        fond.bloc(fer, 0, 2 * demi, g + h - 0.2, g + h + 0.2, 0.25, dessous=True)
