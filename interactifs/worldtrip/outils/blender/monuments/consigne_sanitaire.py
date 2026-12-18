"""
Consigne sanitaire (#490), au pied du fort Saint-Jean et de l'église Saint-Laurent, face à l'entrée du port, vers
1880 : corps tourné vers le port, à rez-de-chaussée en arcades (le parloir, où les capitaines présentaient leur
patente de santé), étage à fenêtres encadrées, corniche et toit de tuiles à quatre pans ; aile plus basse en arrière ;
mât portant le pavillon jaune de la santé. Emprises : section `monuments` de outils/ign/1880.json. Voir formes.py.
"""
import math

import formes as f
from formes import dessin_pierre, dessin_tuiles

TEXTURES = {'pierre': dessin_pierre, 'tuiles': dessin_tuiles}

PIERRE = '#e4d5b3'
PIERRE_CLAIRE = '#f1e6cc'
ENDUIT = '#e8d2a8'       # aile en arrière, enduite
BAIE = '#363c45'         # arcades dans l'ombre, vitres
VOLET = '#5f7a6a'        # volets de l'étage
TUILE = '#b8623d'
BOIS = '#6b4a2e'
JAUNE = '#e8c22e'        # pavillon de la santé

RDC = 5.5
ETAGE = 4.6


def _piece(a, ident):
    return next(p for p in a.monument['pieces'] if p['id'] == ident)


def facade_et_cotes(poly):
    """Côté tourné vers le port (normale la plus au sud) en premier, puis les autres dans l'ordre."""
    i = max(range(4), key=lambda k: f.exterieure(poly[k], poly[(k + 1) % 4])[1])
    return [(poly[(i + k) % 4], poly[(i + k + 1) % 4]) for k in range(4)]


def fenetres(a, p, q, y0, haut, n, volets=True):
    lg = math.hypot(q[0] - p[0], q[1] - p[1])
    for k in range(n):
        u = (k + 0.5) * lg / n
        f.plaque(a, a.rgb(PIERRE_CLAIRE), p, q, u - 0.85, u + 0.85, y0 - 0.2, y0 + haut + 0.25, 0.03)
        f.plaque(a, a.rgb(BAIE), p, q, u - 0.6, u + 0.6, y0, y0 + haut, 0.06)
        if volets:
            f.plaque(a, a.rgb(VOLET), p, q, u - 1.25, u - 0.62, y0, y0 + haut, 0.07)
            f.plaque(a, a.rgb(VOLET), p, q, u + 0.62, u + 1.25, y0, y0 + haut, 0.07)


def parloir(a, p, q, g, n):
    """Arcades du rez-de-chaussée sur le port, piliers clairs entre elles, porte au milieu."""
    lg = math.hypot(q[0] - p[0], q[1] - p[1])
    for k in range(n):
        u = (k + 0.5) * lg / n
        f.arc(a, a.rgb(PIERRE_CLAIRE), p, q, u - 1.45, u + 1.45, g, g + 3.0, 0.03, 8)
        f.arc(a, a.rgb(BOIS if k == n // 2 else BAIE), p, q, u - 1.15, u + 1.15, g, g + 3.0, 0.06, 8)


def pavillon(a, x, z, y):
    """Mât sur le toit et pavillon jaune (signal de la santé)."""
    f.poutre(a, 'couleurs', a.rgb(BOIS), (x, y, z), (x, y + 7.0, z), 0.16)
    s = [(x, y + 6.9, z), (x + 2.4, y + 6.7, z + 0.3), (x + 2.4, y + 5.3, z + 0.3), (x, y + 5.5, z)]
    a.ajouter('couleurs', a.rgb(JAUNE), s, [(0, 1, 2, 3), (3, 2, 1, 0)], None)


def corps(a, poly, g, bas, haut):
    cotes = facade_et_cotes(poly)
    corniche = g + RDC + ETAGE
    if not a.detail:
        f.prisme(a, 'couleurs', a.rgb(PIERRE), poly, bas, corniche + 0.5)
        f.toit_croupe(a, 'couleurs', a.rgb(TUILE), f.decaler(poly, 0.4), corniche + 0.5, haut - corniche - 0.5)
        return
    u = 0.0
    for p, q in cotes:
        f.paroi(a, 'pierre', a.rgb(PIERRE), p, q, bas, corniche, u)
        u += math.hypot(q[0] - p[0], q[1] - p[1])
    # Cordon entre les deux niveaux, corniche en saillie
    f.prisme(a, 'pierre', a.rgb(PIERRE_CLAIRE), f.decaler(poly, 0.12), g + RDC, g + RDC + 0.3, couvrir=False)
    f.prisme(a, 'pierre', a.rgb(PIERRE_CLAIRE), f.decaler(poly, 0.35), corniche, corniche + 0.5)
    for k, (p, q) in enumerate(cotes):
        lg = math.hypot(q[0] - p[0], q[1] - p[1])
        n = max(2, round(lg / 3.9))
        if k == 0:
            parloir(a, p, q, g, n)
        else:
            fenetres(a, p, q, g + 1.4, 2.2, n, volets=False)
        fenetres(a, p, q, g + RDC + 1.0, 2.5, n)
    f.toit_croupe(a, 'tuiles', a.rgb(TUILE), f.decaler(poly, 0.4), corniche + 0.5, haut - corniche - 0.5)
    pavillon(a, *f.centre(poly), haut - 0.6)


def aile(a, poly, g, bas, haut):
    corniche = g + 8.0
    if not a.detail:
        f.prisme(a, 'couleurs', a.rgb(ENDUIT), poly, bas, corniche)
        f.toit_croupe(a, 'couleurs', a.rgb(TUILE), f.decaler(poly, 0.3), corniche, haut - corniche)
        return
    f.prisme(a, 'couleurs', a.rgb(ENDUIT), poly, bas, corniche, couvrir=False)
    f.prisme(a, 'pierre', a.rgb(PIERRE_CLAIRE), f.decaler(poly, 0.25), corniche - 0.35, corniche)
    for p, q in facade_et_cotes(poly):
        n = max(2, round(math.hypot(q[0] - p[0], q[1] - p[1]) / 3.6))
        fenetres(a, p, q, g + 1.2, 2.0, n)
        fenetres(a, p, q, g + 4.6, 2.0, n)
    f.toit_croupe(a, 'tuiles', a.rgb(TUILE), f.decaler(poly, 0.3), corniche, haut - corniche)


def construire(a):
    for ident, dessin in (('aile', aile), ('corps', corps)):
        piece = _piece(a, ident)
        poly = f.orienter(piece['emprise'])
        bas = min(a.sol(x, z) for x, z in poly) - 0.6
        # Rez-de-chaussée au niveau du côté tourné vers le port : le terrain monte derrière vers Saint-Laurent, et
        # l'arrière du bâtiment s'adosse au rocher
        p, q = facade_et_cotes(poly)[0]
        g = max(a.sol(*p), a.sol(*q), a.sol((p[0] + q[0]) / 2, (p[1] + q[1]) / 2))
        dessin(a, poly, g, bas, g + piece['hauteur'])
