"""
Colonnes rostrales de l'esplanade des Quinconces (#553), 1828-1829, architecte Poitevin : 21 m, piédestal carré à porte, fût
orné de quatre proues de galères au tiers inférieur (ornemaniste Bonino), d'ancres, de caducées et d'étoiles, tailloir à
garde-corps, édicule rond à coupole et statue de Monsau : la Navigation au nord (bras tendu vers le fleuve, rame), le
Commerce au sud (Mercure). Proportions relevées sur la photographie ancienne « Bordeaux. Colonnes rostrales » (source
`rostrales-photo` de 1880.json). Pierre ou fonte des statues en 1880 : non trouvé ; teinte de la pierre patinée.
"""
import math

import formes as f
import ordonnance as o

TEXTURES = {'taille': o.dessin_taille}

PIERRE = '#e8dab8'
CLAIRE = '#eaddbd'
OMBRE = '#4a4640'
FER = '#4b4f52'
STATUE = '#b9ad92'

# Altitudes au-dessus du sol (m), statue comprise : 21 m
PIEDESTAL, BASE, FUT, TAILLOIR, DOME, STATUE_Y, SOMMET = 3.9, 4.6, 15.9, 16.7, 17.9, 18.85, 21.0
PROUES = 8.0


def proue(a, x, y, z, angle):
    """Proue de galère qui sort du fût dans la direction `angle` : coque relevée, bordages, éperon à trois glaives, aplustre."""
    ca, sa = math.cos(angle), math.sin(angle)

    def pt(avant, cote, haut):
        return x + ca * avant - sa * cote, y + haut, z + sa * avant + ca * cote
    pierre, claire = a.rgb(PIERRE), a.rgb(CLAIRE)
    s = [pt(0.6, -0.78, 0.6), pt(1.5, -0.5, 0.62), pt(2.1, 0, 0.9), pt(1.5, 0.5, 0.62), pt(0.6, 0.78, 0.6),
         pt(0.6, -0.5, -0.75), pt(1.3, -0.26, -0.6), pt(1.7, 0, -0.4), pt(1.3, 0.26, -0.6), pt(0.6, 0.5, -0.75)]
    cotes = [(0, 1, 6, 5), (1, 2, 7, 6), (2, 3, 8, 7), (3, 4, 9, 8)]
    a.ajouter('couleurs', pierre, s, [c[::-1] for c in cotes] + [(4, 3, 2, 1, 0), (5, 6, 7, 8, 9)], None)
    a.ajouter('couleurs', pierre, s, cotes, None)
    f.poutre(a, 'couleurs', claire, pt(0.7, -0.76, 0.3), pt(2.0, 0, 0.55), 0.14)
    f.poutre(a, 'couleurs', claire, pt(0.7, 0.76, 0.3), pt(2.0, 0, 0.55), 0.14)
    f.poutre(a, 'couleurs', claire, pt(1.95, 0, 0.75), pt(1.8, 0, 1.2), 0.34)   # aplustre recourbé
    f.poutre(a, 'couleurs', claire, pt(1.85, 0, 1.2), pt(1.45, 0, 1.28), 0.34)
    for d in (-0.13, 0, 0.13):  # rostre : faisceau de glaives
        f.poutre(a, 'couleurs', claire, pt(1.3, d, -0.2 - abs(d)), pt(2.45, d * 1.4, -0.15), 0.12)


def ornements(a, x, z, g, angle):
    """Sur le fût, dans l'axe de chaque proue : ancre, caducée ailé, étoile."""
    or_ = a.rgb(CLAIRE)
    ca, sa = math.cos(angle), math.sin(angle)

    def barre(u0, y0, u1, y1, e=0.13):
        r = 1.02
        f.poutre(a, 'couleurs', or_, *((x + ca * r - sa * u, g + y, z + sa * r + ca * u) for u, y in ((u0, y0), (u1, y1))), e)
    barre(0, 10.1, 0, 11.4)
    barre(-0.3, 11.2, 0.3, 11.2)
    barre(-0.42, 10.45, 0, 10.05)
    barre(0.42, 10.45, 0, 10.05)
    barre(0, 12.2, 0, 13.4, 0.1)
    barre(-0.42, 13.3, 0.42, 13.3, 0.16)
    barre(-0.2, 12.5, 0.2, 12.9, 0.1)
    barre(0.2, 12.5, -0.2, 12.9, 0.1)
    barre(-0.16, 14.6, 0.16, 14.6, 0.16)


def une_colonne(a, piece):
    poly = f.orienter(piece['emprise'])
    cx, cz = f.centre(poly)
    g = max(a.sol(x, z) for x, z in poly)
    bas = min(a.sol(x, z) for x, z in poly) - 0.4
    pierre, claire = a.rgb(PIERRE), a.rgb(CLAIRE)
    navigation = piece['id'] == 'navigation'
    if not a.detail:
        f.prisme(a, 'couleurs', pierre, f.decaler(poly, -0.3), bas, g + PIEDESTAL)
        f.cylindre(a, 'couleurs', pierre, cx, cz, 1.0, g + PIEDESTAL, g + FUT, 6)
        f.boite(a, 'couleurs', pierre, cx, cz, 2.8, 2.8, g + FUT, g + TAILLOIR)
        f.cone(a, 'couleurs', a.rgb(STATUE), f.cercle(cx, cz, 0.95, 6), g + TAILLOIR, (cx, g + SOMMET, cz))
        return
    f.prisme(a, 'taille', pierre, poly, bas, g + 0.45)  # degré
    corps = f.decaler(poly, -0.35)
    f.prisme(a, 'taille', pierre, corps, g + 0.45, g + PIEDESTAL - 0.5, couvrir=False)
    f.prisme(a, 'couleurs', claire, f.decaler(corps, 0.12), g + 0.45, g + 0.85)
    dehors = f.decaler(corps, 0.3)
    f.prisme(a, 'couleurs', claire, dehors, g + PIEDESTAL - 0.5, g + PIEDESTAL)
    s = [(x, g + PIEDESTAL - 0.5, z) for x, z in dehors[::-1]]
    a.ajouter('couleurs', pierre, s, [(0, 1, 2, 3)], None)
    # Porte de l'escalier, côté esplanade (ouest)
    k = min(range(4), key=lambda i: f.exterieure(corps[i], corps[(i + 1) % 4])[0])
    face = o.Face(a, corps[k], corps[(k + 1) % 4])
    face.plaque(claire, face.lg / 2 - 0.7, face.lg / 2 + 0.7, g + 0.85, g + 3.05, 0.13)
    face.plaque(a.rgb(OMBRE), face.lg / 2 - 0.5, face.lg / 2 + 0.5, g + 0.5, g + 2.85, 0.16)
    angle = face.angle
    o.revolution(a, 'couleurs', claire, cx, cz, [(1.35, g + PIEDESTAL), (1.38, g + PIEDESTAL + 0.3), (1.12, g + BASE)], 16)
    o.revolution(a, 'taille', pierre, cx, cz, [(1.06, g + BASE), (1.0, g + 9), (0.88, g + FUT - 0.6)], 16)
    o.revolution(a, 'couleurs', claire, cx, cz, [(0.98, g + FUT - 0.75), (0.98, g + FUT - 0.6), (0.92, g + FUT - 0.5), (1.3, g + FUT)], 16)
    haut = f.rectangle(cx, cz, 3.0, 3.0, angle)
    f.prisme(a, 'couleurs', claire, haut, g + FUT, g + TAILLOIR)
    a.ajouter('couleurs', pierre, [(x, g + FUT, z) for x, z in haut[::-1]], [(0, 1, 2, 3)], None)
    for i in range(4):  # garde-corps de fer
        p, q = ((x + (cx - x) * 0.05, z + (cz - z) * 0.05) for x, z in (haut[i], haut[(i + 1) % 4]))
        for y in (0.5, 1.0):
            f.poutre(a, 'couleurs', a.rgb(FER), (p[0], g + TAILLOIR + y, p[1]), (q[0], g + TAILLOIR + y, q[1]), 0.05)
        for n in range(6):
            x, z = p[0] + (q[0] - p[0]) * n / 6, p[1] + (q[1] - p[1]) * n / 6
            f.poutre(a, 'couleurs', a.rgb(FER), (x, g + TAILLOIR, z), (x, g + TAILLOIR + 1.0, z), 0.05)
    # Édicule rond percé de quatre baies, coupole, socle de la statue
    o.revolution(a, 'couleurs', pierre, cx, cz, [(0.95, g + TAILLOIR), (0.95, g + DOME - 0.12), (1.08, g + DOME), (0.98, g + DOME + 0.08),
                                                 (0.85, g + DOME + 0.45), (0.5, g + STATUE_Y - 0.12), (0.5, g + STATUE_Y)], 14)
    for i in range(4):
        t = angle + math.pi / 2 * i
        x, z = cx + 0.9 * math.cos(t), cz + 0.9 * math.sin(t)
        d = (-math.sin(t) * 0.28, math.cos(t) * 0.28)
        # mur p → q tourné vers (cos t, sin t) : q − p = (sin t, −cos t)
        petite = o.Face(a, (x + d[0], z + d[1]), (x - d[0], z - d[1]))
        petite.baie(a.rgb(OMBRE), petite.lg / 2, 0.26, g + TAILLOIR + 0.05, g + TAILLOIR + 0.75, 0.09, 5)
        proue(a, cx, g + PROUES, cz, t)
        ornements(a, cx, cz, g, t)
    est = math.pi / 2  # les deux figures regardent la Garonne
    o.statue(a, a.rgb(STATUE), cx, cz, g + STATUE_Y, SOMMET - STATUE_Y, est, 'tendu' if navigation else 'plie',
             'rame' if navigation else 'caducee')


def construire(a):
    for piece in a.monument['pieces']:
        une_colonne(a, piece)
