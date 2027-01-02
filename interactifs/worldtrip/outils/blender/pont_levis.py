"""
Pont-levis de bois à `style: 'levis'` (#886, `ponts` de 1880.json) : baissé, on le passe. Un portique, deux grands bras posés dessus, leurs chaînes, un
tablier de planches sur des pieux et des garde-corps de fer. Dessiné par ville.py (ponts()) ; sur le terrain, c'est un pont comme un autre.

- `portique` : m depuis `de` où se dresse le portique ; les bras vont vers `a`.
- `volee` : m de tablier mobile après le portique ; les chaînes en tiennent le bout.
- `contrepoids` : m de bras derrière le portique.
Le portique est en dehors des garde-corps et ses bras passent à 5 m : rien ne gêne la marche.
"""
import math

BOIS, PLANCHE, FER = '#6d5644', '#a08c70', '#3f4543'
HAUT = 5.0            # m : du tablier à la traverse du portique
EPAIS = 0.4           # m : épaisseur du tablier et de ses longerons
PAS_PLANCHES = 0.9    # m


def dessiner(v, lots, pont, detail):
    """`v` : le module ville.py."""
    terrain = v.terrain
    lg, demi = terrain.repere_pont(pont)[4], pont['largeur'] / 2
    portique, volee, contrepoids = pont['portique'], pont['volee'], pont['contrepoids']
    bois, fer = v.rgb(BOIS), v.rgb(FER)

    def p(t, w, y):
        x, z = terrain.point_pont(pont, t, w)
        return (x, y, z)

    def dessus(t, w=0.0):
        return v.altitude(*terrain.point_pont(pont, t, w)) + 0.03

    def face(pts, centre, couleur):
        """Quadrilatère tourné à l'opposé de `centre`, rangé dans la case de son milieu."""
        m = [sum(q[k] for q in pts) / 4 for k in range(3)]
        i, j = ([q[k] - pts[0][k] for k in range(3)] for q in (pts[2], pts[1]))
        normale = (i[1] * j[2] - i[2] * j[1], i[2] * j[0] - i[0] * j[2], i[0] * j[1] - i[1] * j[0])
        f = (0, 1, 2, 3) if sum(a * (b - c) for a, b, c in zip(normale, m, centre)) < 0 else (3, 2, 1, 0)
        lots.ajouter(v.lot(m[0], m[2]), 'couleurs', couleur, pts, [f])

    def piece(a, b, large, haut, couleur):
        """Pièce de bois de a à b ((t, w, y)), de section `large` × `haut`."""
        a, b = p(*a), p(*b)
        d = [q - r for r, q in zip(a, b)]
        l = math.sqrt(sum(x * x for x in d))
        d = [x / l for x in d]
        _, _, ux, uz, _ = terrain.repere_pont(pont)
        e1 = (-uz, 0.0, ux) if abs(d[0] * -uz + d[2] * ux) < 0.9 else (ux, 0.0, uz)       # en travers du pont, ou le long
        e2 = (d[1] * e1[2] - d[2] * e1[1], d[2] * e1[0] - d[0] * e1[2], d[0] * e1[1] - d[1] * e1[0])
        bouts = [[tuple(c[k] + i * large / 2 * e1[k] + j * haut / 2 * e2[k] for k in range(3)) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))] for c in (a, b)]
        centre = [(x + y) / 2 for x, y in zip(a, b)]
        for k in range(4):
            m = (k + 1) % 4
            face([bouts[0][k], bouts[0][m], bouts[1][m], bouts[1][k]], centre, couleur)
        for bout in bouts:
            face(bout, centre, couleur)

    n = max(1, round(lg / (PAS_PLANCHES if detail else 6)))
    for k in range(n):                     # planches, dessous et rives du tablier
        t0, t1 = lg * k / n, lg * (k + 1) / n
        y0, y1 = ((dessus(t, -demi), dessus(t, demi)) for t in (t0, t1))
        teinte = v.rgb(PLANCHE, 0.9 + 0.05 * (k * 7 % 5))
        face([p(t0, -demi, y0[0]), p(t1, -demi, y1[0]), p(t1, demi, y1[1]), p(t0, demi, y0[1])], p((t0 + t1) / 2, 0, y0[0] - 5), teinte)
        face([p(t0, -demi, y0[0] - EPAIS), p(t1, -demi, y1[0] - EPAIS), p(t1, demi, y1[1] - EPAIS), p(t0, demi, y0[1] - EPAIS)], p((t0 + t1) / 2, 0, y0[0] + 5), v.rgb(BOIS, 0.8))
        for i, w in enumerate((-demi, demi)):
            face([p(t0, w, y0[i] - EPAIS), p(t1, w, y1[i] - EPAIS), p(t1, w, y1[i]), p(t0, w, y0[i])], p((t0 + t1) / 2, 0, y0[i]), bois)
    bout = portique + volee
    for t in (portique, bout + 0.3):       # pieux sous le portique et sous le bout de la volée
        for w in (-demi + 0.2, 0.0, demi - 0.2):
            piece((t, w, -1.0), (t, w, dessus(t) - EPAIS), 0.34, 0.34, bois)
        piece((t, -demi - 0.2, dessus(t) - EPAIS - 0.15), (t, demi + 0.2, dessus(t) - EPAIS - 0.15), 0.3, 0.3, bois)
    y = dessus(portique)
    w = demi + terrain.PARAPET / 2 + 0.05
    for cote in (-1, 1):
        piece((portique, cote * w, y - EPAIS), (portique, cote * w, y + HAUT), 0.36, 0.36, bois)
        if detail:                         # jambes de force
            piece((portique - 1.9, cote * w, y), (portique - 0.1, cote * w, y + 2.7), 0.16, 0.16, bois)
        a, b = (portique - contrepoids, cote * (demi - 0.35), y + HAUT + 0.25), (bout, cote * (demi - 0.35), y + HAUT + 0.75)
        piece(a, b, 0.34, 0.42, bois)      # bras
        piece((bout - 0.1, cote * (demi - 0.35), y + HAUT + 0.6), (bout - 0.1, cote * demi, dessus(bout)), 0.06, 0.06, fer)   # chaîne
    piece((portique, -w - 0.25, y + HAUT), (portique, w + 0.25, y + HAUT), 0.36, 0.36, bois)
    for t in (contrepoids - 0.3, contrepoids - 0.9) if detail else (contrepoids - 0.5,):   # traverses du contrepoids
        piece((portique - t, -demi + 0.2, y + HAUT + 0.3), (portique - t, demi - 0.2, y + HAUT + 0.3), 0.45, 0.5, bois)
    hp = terrain.HAUT_PARAPET
    n = max(1, round(lg / (1.6 if detail else 6)))
    for cote in (-1, 1):                   # garde-corps de fer
        r = cote * (demi + 0.05)
        for k in range(n):
            t0, t1 = lg * k / n, lg * (k + 1) / n
            for h in (hp - 0.05, hp * 0.5) if detail else (hp - 0.05,):
                piece((t0, r, dessus(t0) + h), (t1, r, dessus(t1) + h), 0.05, 0.05, fer)
            if detail:
                piece((t0, r, dessus(t0)), (t0, r, dessus(t0) + hp), 0.05, 0.05, fer)
