"""
Hôtel de ville de Marseille (#490), sur le quai du Port, vers 1880 : rez-de-chaussée à bossages percé d'arcades,
étage noble en pierre de taille rythmé de pilastres (fenêtres à frontons, balcon au milieu), blason de la ville
(d'argent à la croix d'azur, sous une couronne) au-dessus de la fenêtre du milieu, corniche, balustrade et toit de
tuiles à quatre pans. Emprise : section `monuments` de outils/ign/1880.json (celle de l'IGN, façade vers le port).
Voir formes.py.
"""
import math

import formes as f
from formes import dessin_bossages, dessin_pierre, dessin_tuiles

TEXTURES = {'pierre': dessin_pierre, 'bossages': dessin_bossages, 'tuiles': dessin_tuiles}

PIERRE = '#e9dcbc'
PIERRE_CLAIRE = '#f3ead3'
BAIE = '#39404a'        # vitres et arcades dans l'ombre
BOIS = '#5a3d27'        # portes
TUILE = '#b5603b'
AZUR = '#2c4f9e'        # croix du blason
ARGENT = '#f4f1ea'
OR = '#c9a443'          # couronne et cartouche du blason

RDC = 7.0
ETAGE = 7.0
ENTABLEMENT = 1.2
TRAVEES = 7             # façade sur le port


def facade_et_cotes(poly):
    """Côté tourné vers le port (normale la plus au sud, z croissant) en premier, puis les autres dans l'ordre."""
    i = max(range(4), key=lambda k: f.exterieure(poly[k], poly[(k + 1) % 4])[1])
    return [(poly[(i + k) % 4], poly[(i + k + 1) % 4]) for k in range(4)]


def baies_etage(a, p, q, g, n, milieu):
    """Fenêtres hautes de l'étage noble (encadrement clair, fronton triangulaire ; celle du milieu sans fronton, le
    blason la surmonte) et pilastres entre les travées."""
    lg = math.hypot(q[0] - p[0], q[1] - p[1])
    ux, uz = (q[0] - p[0]) / lg, (q[1] - p[1]) / lg
    nx, nz = f.exterieure(p, q)
    y0 = g + RDC + 1.2
    for k in range(n):
        u = (k + 0.5) * lg / n
        centrale = milieu and k == n // 2
        haut = y0 + (3.2 if centrale else 4.0)
        f.plaque(a, a.rgb(PIERRE_CLAIRE), p, q, u - 1.15, u + 1.15, y0 - 0.25, haut + 0.25, 0.03)
        f.plaque(a, a.rgb(BAIE), p, q, u - 0.85, u + 0.85, y0, haut, 0.06)
        f.plaque(a, a.rgb(PIERRE_CLAIRE), p, q, u - 0.06, u + 0.06, y0, haut, 0.08)  # meneau
        if not centrale:
            f.figure(a, a.rgb(PIERRE_CLAIRE), p, q, [(u - 1.35, haut + 0.35), (u + 1.35, haut + 0.35), (u, haut + 1.15)], 0.08)
        if k:  # pilastre entre deux travées
            up = k * lg / n
            f.boite(a, 'pierre', a.rgb(PIERRE_CLAIRE), p[0] + ux * up + nx * 0.12, p[1] + uz * up + nz * 0.12, 0.7, 0.25,
                    g + RDC + 0.3, g + RDC + ETAGE, math.atan2(uz, ux))


def baies_rdc(a, p, q, g, n, arcades):
    """Rez-de-chaussée : arcades cintrées sur le port (porte de bois au milieu), fenêtres cintrées ailleurs."""
    lg = math.hypot(q[0] - p[0], q[1] - p[1])
    for k in range(n):
        u = (k + 0.5) * lg / n
        if arcades:
            f.arc(a, a.rgb(PIERRE_CLAIRE), p, q, u - 1.5, u + 1.5, g, g + 3.9, 0.03, 8)
            f.arc(a, a.rgb(BOIS if k == n // 2 else BAIE), p, q, u - 1.2, u + 1.2, g, g + 3.9, 0.06, 8)
        else:
            f.arc(a, a.rgb(PIERRE_CLAIRE), p, q, u - 1.0, u + 1.0, g + 1.4, g + 4.0, 0.03, 6)
            f.arc(a, a.rgb(BAIE), p, q, u - 0.75, u + 0.75, g + 1.4, g + 4.0, 0.06, 6)


def blason(a, p, q, g):
    """Blason de Marseille au-dessus de la fenêtre du milieu : cartouche doré, écu d'argent à la croix d'azur,
    couronne."""
    lg = math.hypot(q[0] - p[0], q[1] - p[1])
    u = lg / 2
    y0 = g + RDC + 4.65   # au-dessus de la fenêtre du milieu (plus courte)
    h = 2.1
    cartouche = [(u - 1.2, y0 + 0.5), (u - 0.5, y0 - 0.15), (u + 0.5, y0 - 0.15), (u + 1.2, y0 + 0.5),
                 (u + 1.25, y0 + h), (u, y0 + h + 0.25), (u - 1.25, y0 + h)]
    f.figure(a, a.rgb(OR), p, q, cartouche, 0.1)
    ecu = [(u - 0.85, y0 + 0.75), (u - 0.45, y0 + 0.2), (u, y0 + 0.02), (u + 0.45, y0 + 0.2), (u + 0.85, y0 + 0.75),
           (u + 0.85, y0 + h - 0.15), (u - 0.85, y0 + h - 0.15)]
    f.figure(a, a.rgb(ARGENT), p, q, ecu, 0.14)
    # Croix d'azur : une barre verticale, une barre horizontale
    f.plaque(a, a.rgb(AZUR), p, q, u - 0.17, u + 0.17, y0 + 0.12, y0 + h - 0.15, 0.17)
    f.plaque(a, a.rgb(AZUR), p, q, u - 0.85, u + 0.85, y0 + 1.15, y0 + 1.48, 0.17)
    couronne = [(u - 0.7, y0 + h), (u + 0.7, y0 + h), (u + 0.8, y0 + h + 0.55), (u + 0.4, y0 + h + 0.35),
                (u, y0 + h + 0.7), (u - 0.4, y0 + h + 0.35), (u - 0.8, y0 + h + 0.55)]
    f.figure(a, a.rgb(OR), p, q, [couronne[i] for i in (0, 1, 2, 4, 6)], 0.16)


def balcon(a, p, q, g):
    """Balcon de pierre devant la fenêtre du milieu : dalle, balustres, main courante."""
    lg = math.hypot(q[0] - p[0], q[1] - p[1])
    ux, uz = (q[0] - p[0]) / lg, (q[1] - p[1]) / lg
    nx, nz = f.exterieure(p, q)
    ang = math.atan2(uz, ux)
    u = lg / 2
    y = g + RDC + 0.3
    f.boite(a, 'pierre', a.rgb(PIERRE_CLAIRE), p[0] + ux * u + nx * 0.6, p[1] + uz * u + nz * 0.6, 3.6, 1.2, y - 0.35, y, ang)
    for k in range(-6, 7):
        bu = u + k * 0.27
        f.boite(a, 'couleurs', a.rgb(PIERRE_CLAIRE), p[0] + ux * bu + nx * 1.1, p[1] + uz * bu + nz * 1.1, 0.14, 0.14,
                y, y + 0.85, ang)
    f.boite(a, 'pierre', a.rgb(PIERRE_CLAIRE), p[0] + ux * u + nx * 1.1, p[1] + uz * u + nz * 1.1, 3.6, 0.25,
            y + 0.85, y + 1.0, ang)


def balustrade(a, poly, y):
    """Balustrade sur la corniche : socle, balustres tous les 50 cm, tablette."""
    dedans = f.decaler(poly, -0.25)
    for i, p in enumerate(dedans):
        q = dedans[(i + 1) % 4]
        lg = math.hypot(q[0] - p[0], q[1] - p[1])
        ux, uz = (q[0] - p[0]) / lg, (q[1] - p[1]) / lg
        ang = math.atan2(uz, ux)
        cx, cz = (p[0] + q[0]) / 2, (p[1] + q[1]) / 2
        f.boite(a, 'pierre', a.rgb(PIERRE_CLAIRE), cx, cz, lg, 0.45, y, y + 0.25, ang)
        f.boite(a, 'pierre', a.rgb(PIERRE_CLAIRE), cx, cz, lg, 0.45, y + 0.9, y + 1.1, ang)
        for k in range(1, int(lg / 0.5)):
            u = k * lg / int(lg / 0.5)
            f.boite(a, 'couleurs', a.rgb(PIERRE_CLAIRE), p[0] + ux * u, p[1] + uz * u, 0.17, 0.17, y + 0.25, y + 0.9, ang)


def construire(a):
    piece = next(p for p in a.monument['pieces'] if p['id'] == 'corps')
    poly = f.orienter(piece['emprise'])
    cotes = facade_et_cotes(poly)
    bas = min(a.sol(x, z) for x, z in poly) - 0.6
    g = max(a.sol(x, z) for x, z in poly)
    corniche = g + RDC + ETAGE
    toit = corniche + ENTABLEMENT
    if not a.detail:
        f.prisme(a, 'couleurs', a.rgb(PIERRE), poly, bas, toit)
        f.toit_croupe(a, 'couleurs', a.rgb(TUILE), f.decaler(poly, -0.9), toit, g + piece['hauteur'] - toit)
        return
    # Murs : rez-de-chaussée à bossages, étage en pierre de taille (bandeau entre les deux)
    u = 0.0
    for p, q in cotes:
        f.paroi(a, 'bossages', a.rgb(PIERRE), p, q, bas, g + RDC, u)
        f.paroi(a, 'pierre', a.rgb(PIERRE), p, q, g + RDC, corniche, u)
        u += math.hypot(q[0] - p[0], q[1] - p[1])
    f.prisme(a, 'pierre', a.rgb(PIERRE_CLAIRE), f.decaler(poly, 0.15), g + RDC, g + RDC + 0.3, couvrir=False)
    # Entablement en saillie, puis corniche couverte
    f.prisme(a, 'pierre', a.rgb(PIERRE_CLAIRE), f.decaler(poly, 0.2), corniche, corniche + ENTABLEMENT - 0.35, couvrir=False)
    f.prisme(a, 'pierre', a.rgb(PIERRE_CLAIRE), f.decaler(poly, 0.5), corniche + ENTABLEMENT - 0.35, toit)
    # Baies : 7 travées sur le port, moins sur les côtés et l'arrière
    for k, (p, q) in enumerate(cotes):
        lg = math.hypot(q[0] - p[0], q[1] - p[1])
        n = TRAVEES if k == 0 else max(2, round(lg / 4.6))
        baies_rdc(a, p, q, g, n, k == 0)
        baies_etage(a, p, q, g, n, k == 0)
    p, q = cotes[0]
    balcon(a, p, q, g)
    blason(a, p, q, g)
    balustrade(a, f.decaler(poly, 0.5), toit)
    f.toit_croupe(a, 'tuiles', a.rgb(TUILE), f.decaler(poly, -0.9), toit, g + piece['hauteur'] - toit)
