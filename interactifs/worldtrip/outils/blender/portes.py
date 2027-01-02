"""
Portes des passages. Ouvertes (#864) aux bouts de leurs couloirs (`ouvertes`, passages.py) : le cadre seul, sans vantaux, autour de la percée de la
façade. Fermées, pour un passage seulement réservé (#860) : `portes` d'un passage de 1880.json ([[x, z], …]). Chacune est posée sur le mur sur rue le plus proche :
cadre de pierre et imposte cintrée, deux vantaux de bois, un seuil. Un décor de 15 cm d'épaisseur, sans obstacle : on ne l'ouvre pas.
"""
import math

LARGE, HAUTE, CADRE = 1.5, 2.5, 0.24       # m : vantaux, puis largeur du cadre
PORTEE = 6.0                               # m : distance maximale entre le point donné et le mur


def mur_proche(batiments, x, z):
    """(point du mur, direction du mur, normale vers la rue) du mur le plus proche de (x, z), lui-même dans la rue."""
    mieux = None
    for b in batiments:
        e = b['emprise']
        if math.dist(e[0], (x, z)) > 120:
            continue
        for (xa, za), (xb, zb) in zip(e, e[1:] + e[:1]):
            lg = math.hypot(xb - xa, zb - za)
            if lg < LARGE + 2 * CADRE:
                continue
            marge = (LARGE / 2 + CADRE) / lg
            t = max(marge, min(1 - marge, ((x - xa) * (xb - xa) + (z - za) * (zb - za)) / lg ** 2))
            px, pz = xa + (xb - xa) * t, za + (zb - za) * t
            d = math.hypot(x - px, z - pz)
            if mieux is None or d < mieux[0]:
                ux, uz = (xb - xa) / lg, (zb - za) / lg
                nx, nz = -uz, ux
                if (x - px) * nx + (z - pz) * nz < 0:
                    ux, uz, nx, nz = -ux, -uz, -nx, -nz
                mieux = (d, (px, pz), (ux, uz), (nx, nz))
    if mieux is None or mieux[0] > PORTEE:
        raise SystemExit(f'porte en ({x}, {z}) : aucun mur à moins de {PORTEE} m')
    return mieux[1:]


def dessiner(v, lots, passages, batiments, ouvertes=(), chez=None):
    """Pose les portes ; rend leur nombre. `v` : le module ville.py ; `chez` : lot où ranger les portes, sinon celui de leur case."""
    bois, sombre, pierre, vitre = v.rgb('#6d4a33'), v.rgb('#523726'), v.rgb('#ded2b8'), v.rgb('#5b666c')
    n = 0
    for passage in [*passages, {'ouvertes': ouvertes}]:
        ouverte = 'ouvertes' in passage
        for x, z in passage['ouvertes'] if ouverte else passage.get('portes', []):
            (px, pz), (ux, uz), (nx, nz) = mur_proche(batiments, x, z)
            y, cle = v.sol(px + nx * 0.3, pz + nz * 0.3), chez or v.lot(px, pz)

            def pose(points, recul, couleur):
                s = [(px + ux * u + nx * recul, y + h, pz + uz * u + nz * recul) for u, h in points]
                # Ordre des points : face visible depuis la rue
                lots.ajouter(cle, 'couleurs', couleur, s, [tuple(range(len(s)))])

            def boite(u0, u1, h0, h1, recul, couleur):
                pose([(u0, h0), (u1, h0), (u1, h1), (u0, h1)], recul, couleur)
                for u, sens in ((u0, 1), (u1, -1)):
                    s = [(px + ux * u + nx * r, y + h, pz + uz * u + nz * r) for r, h in ((0, h0), (recul, h0), (recul, h1), (0, h1))]
                    lots.ajouter(cle, 'couleurs', couleur, s, [(0, 1, 2, 3)[::sens]])
                s = [(px + ux * u + nx * r, y + h1, pz + uz * u + nz * r) for u, r in ((u0, 0), (u1, 0), (u1, recul), (u0, recul))]
                lots.ajouter(cle, 'couleurs', couleur, s, [(3, 2, 1, 0)])

            a, r = LARGE / 2, LARGE / 2
            arc = [(r * math.cos(math.pi * k / 8), HAUTE + r * math.sin(math.pi * k / 8)) for k in range(9)]
            dehors = [((r + CADRE) * math.cos(math.pi * k / 8), HAUTE + (r + CADRE) * math.sin(math.pi * k / 8)) for k in range(9)]
            for s in (-1, 1):
                boite(min(s * a, s * (a + CADRE)), max(s * a, s * (a + CADRE)), -0.3, HAUTE, 0.15, pierre)
                if ouverte:
                    continue
                boite(min(0.02 * s, s * a), max(0.02 * s, s * a), -0.3, HAUTE - 0.12, 0.08, bois)
                for h0, h1 in ((0.25, 1.05), (1.25, 2.2)):   # panneaux
                    u0, u1 = sorted((s * 0.14, s * (a - 0.12)))
                    pose([(u0, h0), (u1, h0), (u1, h1), (u0, h1)], 0.11, sombre)
            boite(-a, a, HAUTE - 0.12, HAUTE, 0.12, pierre)
            pose(arc, 0.07, vitre)
            for k in range(8):
                pose([arc[k], dehors[k], dehors[k + 1], arc[k + 1]], 0.15, pierre)
            boite(-a - CADRE, a + CADRE, -0.3, 0.06, 0.3, pierre)
            n += 1
    return n
