"""
Immeubles de rue à façades régulières (#665), partagés par les scripts de ce dossier : boutiques et entresol, étages à croisées,
balcons, corniche, combles d'ardoise à lucarnes, souches de brique. Python pur, mêmes conventions que formes.py.

`facades` d'une pièce de 1880.json : numéros des côtés de l'emprise qui donnent sur une rue (les autres sont aveugles).
"""
import math

import formes as f
import ordonnance as o

TEXTURES = {'taille': o.dessin_taille, 'croisee': o.dessin_croisee, 'ardoise': o.dessin_ardoise, 'balcon': o.dessin_balcon}
VITRE, ARDOISE, BRIQUE = '#4d585f', '#6f7780', '#8a4a36'
RDC = 5.4                    # m : boutique et entresol
ETAGES = (4.0, 3.7, 3.2)     # m


def facade(a, face, y0, style, bas):
    """Une façade : `style` : { pierre, boutique (couleurs), travee (m) }."""
    pierre, claire = a.rgb(style['pierre']), a.rgb(style['pierre'], 1.05)
    lg = face.lg
    n = max(1, round((lg - 0.8) / style.get('travee', 3.0)))
    axes = [0.4 + (lg - 0.8) * (i + 0.5) / n for i in range(n)]
    y1 = y0 + RDC
    if lg < 1.8:
        return []
    for i, u in enumerate(axes):
        demi = min(1.15, (lg - 0.8) / n / 2 - 0.2)
        if demi > 0.35:
            face.plaque(a.rgb(style['boutique'][i // 3 % len(style['boutique'])]), u - demi - 0.12, u + demi + 0.12, bas, y0 + 3.3, 0.06)
            face.plaque(a.rgb(VITRE), u - demi, u + demi, y0 + 0.7, y0 + 2.75, 0.09)
        large = min(0.62, demi)
        face.image('croisee', u - large, u + large, y0 + 3.55, y0 + 4.95, 0.07)
    face.bloc(claire, 0, lg, y1 - 0.25, y1, 0.3, dessous=True)      # dalle du balcon filant
    face.plaque((0.95, 0.95, 0.95, 1.0), 0.05, lg - 0.05, y1, y1 + 0.9, 0.3, 'balcon')
    y = y1
    for e, h in enumerate(ETAGES):
        for u in axes:
            large = 0.6
            if lg / n < 1.6:
                large = 0.42
            pied = y + (0.05 if e == 0 else 0.45)
            face.image('croisee', u - large, u + large, pied, y + h - 0.75, 0.07)
            if e:
                face.image('balcon', u - large - 0.12, u + large + 0.12, pied, pied + 0.7, 0.2, (0.95, 0.95, 0.95, 1.0))
        y += h
    face.bloc(claire, 0, lg, y - 0.42, y - 0.18, 0.25, dessous=True)
    face.bloc(claire, 0, lg, y - 0.18, y, 0.5, dessous=True)
    return axes


def lucarnes(a, face, axes, y, style):
    claire, ardoise = a.rgb(style['pierre'], 1.05), a.rgb(ARDOISE)
    for u in axes:
        face.bloc(claire, u - 0.62, u + 0.62, y, y + 1.6, -0.4, depuis=-1.7)
        face.image('croisee', u - 0.45, u + 0.45, y + 0.2, y + 1.45, -0.37)
        s = [face.pt(u - 0.75, y + 1.6, -0.3), face.pt(u + 0.75, y + 1.6, -0.3), face.pt(u, y + 2.1, -0.3),
             face.pt(u - 0.75, y + 1.6, -2.2), face.pt(u + 0.75, y + 1.6, -2.2), face.pt(u, y + 2.1, -2.2)]
        a.ajouter('couleurs', ardoise, s, [(0, 1, 2), (0, 2, 5, 3), (3, 5, 2, 0), (1, 4, 5, 2), (2, 5, 4, 1)], None)
        a.ajouter('couleurs', claire, s[:3], [(0, 1, 2)], None)


def immeuble(a, piece, style, mansarde=True):
    """Immeuble sur l'emprise de la pièce (sens de formes.orienter()) ; rend la hauteur de sa corniche."""
    poly = [tuple(p) for p in piece['emprise']]
    if f.orienter(poly)[0] != poly[0]:
        raise SystemExit(f"{piece['id']} : emprise à donner dans le sens de formes.orienter()")
    n = len(poly)
    sols = [a.sol(x, z) for x, z in poly]
    rues = piece['facades']
    y0 = style['niveau'] if 'niveau' in style else max(max(sols[i], sols[(i + 1) % n]) for i in rues)
    bas, y1 = min(sols) - 1.2, y0 + RDC + sum(ETAGES)
    pierre, ardoise = a.rgb(style['pierre']), a.rgb(ARDOISE)
    if not a.detail:
        f.prisme(a, 'couleurs', pierre, poly, bas, y1, couleur_dessus=ardoise)
        if mansarde:
            f.prisme(a, 'couleurs', ardoise, f.decaler(poly, -1.0), y1, y1 + 2.4)
        return y1
    u = 0.0
    for p, q in zip(poly, poly[1:] + poly[:1]):
        f.paroi(a, 'taille', pierre, p, q, bas, y1, u)
        u += math.dist(p, q)
    f.dessus(a, 'couleurs', ardoise, poly, y1)
    for i in rues:
        face = o.Face(a, poly[i], poly[(i + 1) % n])
        axes = facade(a, face, y0, style, min(sols[i], sols[(i + 1) % n]) - 0.3)
        if mansarde and face.lg > 5:
            lucarnes(a, face, [v for v in axes if 1.6 < v < face.lg - 1.6], y1 + 0.05, style)
    if mansarde:
        o.toit_brisis(a, ardoise, poly, y1, 1.0, 2.5, 0.2, 1.2, 2.6)
    for i in rues:  # souches de brique, en retrait de la rue
        face = o.Face(a, poly[i], poly[(i + 1) % n])
        for k in range(int(face.lg // 11)):
            x, z = face.xz(5.5 + 11 * k, -4.0)
            if a.terrain.dans(x, z, poly):
                f.boite(a, 'couleurs', a.rgb(BRIQUE, 0.92 + 0.08 * (k % 3)), x, z, 0.7, 2.6, y1, y1 + 5.4, face.angle)
    return y1
