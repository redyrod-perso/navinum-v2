"""
Pont suspendu à `style: 'suspendu'` (#860, `ponts` de 1880.json) : piles de pierre dans l'eau, deux pylônes par pile, câbles en parabole, suspentes,
tablier mince et garde-corps. Dessiné par ville.py (ponts()) ; sur le terrain, c'est un pont comme un autre (tablier, parapets, `ferme`).

- `portees` : largeurs relatives des travées, d'un bout à l'autre du pont (pas seulement au-dessus de l'eau) ; une pile entre deux travées.
- `fleche` : m entre le haut des pylônes et le bas du câble, au milieu de la plus grande travée. Les câbles des travées de rive descendent au tablier.
- `decor: true` : vu de loin, sans suspentes ni obstacle.
Pylônes et câbles sont en dehors des garde-corps : rien ne gêne la marche.
"""
import math

BOIS, CABLE, GARDE = '#8b7a60', '#3c4144', '#4b5250'
PAS_SUSPENTES = 2.4   # m
PILE = 2.6            # m : épaisseur d'une pile, dans le sens du pont
PYLONE = 1.0          # m : côté d'un pylône à sa base
TABLIER = 0.45        # m : épaisseur du tablier


def dessiner(v, lots, pont, detail):
    """`v` : le module ville.py."""
    terrain, decor = v.terrain, pont.get('decor')
    detail = detail and not decor
    lg, demi = terrain.repere_pont(pont)[4], pont['largeur'] / 2
    portees, fleche = pont['portees'], pont['fleche']
    limites = [lg * sum(portees[:a]) / sum(portees) for a in range(len(portees) + 1)]
    pierre, clair = v.rgb(v.PIERRE, 1.12), v.rgb(v.PIERRE, 1.24)
    cable, garde = v.rgb(CABLE), v.rgb(GARDE)

    def p(t, w, y):
        x, z = terrain.point_pont(pont, t, w)
        return (x, y, z)

    def niveau(t):
        return terrain.niveau_tablier(pont, t)

    def dessus(t, w=0):
        return niveau(t) if decor else v.altitude(*terrain.point_pont(pont, t, w)) + 0.03

    def face(pts, centre, couleur, matiere='couleurs', uv=None):
        """Quadrilatère tourné à l'opposé de `centre`, rangé dans la case de son milieu."""
        m = [sum(q[k] for q in pts) / 4 for k in range(3)]
        cle = f'{v.quartier(m[0], m[2])}-loin' if decor else v.lot(m[0], m[2])
        i, j = ([q[k] - pts[0][k] for k in range(3)] for q in (pts[2], pts[1]))
        normale = (i[1] * j[2] - i[2] * j[1], i[2] * j[0] - i[0] * j[2], i[0] * j[1] - i[1] * j[0])
        f = (0, 1, 2, 3) if sum(a * (b - c) for a, b, c in zip(normale, m, centre)) < 0 else (3, 2, 1, 0)
        garni = detail and uv is not None
        lots.ajouter(cle, matiere if garni else 'couleurs', couleur, pts, [f], [[uv[k] for k in f]] if garni else None)

    def prisme(bas, haut, couleur, chapeau=True, matiere='couleurs'):
        """Solide entre deux contours de quatre points (le dessous n'est pas dessiné)."""
        centre = [sum(q[k] for q in bas + haut) / 8 for k in range(3)]
        for k in range(4):
            l = (k + 1) % 4
            cote, h = math.dist(bas[k], bas[l]) / v.MOTIF, math.dist(bas[k], haut[k]) / v.MOTIF
            face([bas[k], bas[l], haut[l], haut[k]], centre, couleur, matiere, [(0, 0), (cote, 0), (cote, h), (0, h)])
        if chapeau:
            face(haut, centre, couleur)

    def barre(t0, y0, t1, y1, w, e, couleur, cotes=4):
        """Barre carrée de côté `e` dans le plan vertical w ; `cotes` : 2 pour une suspente, vue de chaque côté du pont."""
        oblique = math.hypot(t1 - t0, y1 - y0) or 1
        dt, dy = -(y1 - y0) / oblique * e / 2, (t1 - t0) / oblique * e / 2
        if cotes == 2:
            pts = [p(t0 - dt, w, y0 - dy), p(t1 - dt, w, y1 - dy), p(t1 + dt, w, y1 + dy), p(t0 + dt, w, y0 + dy)]
            for s in (-1, 1):
                face(pts, p((t0 + t1) / 2, w + s, (y0 + y1) / 2), couleur)
            return
        bouts = [[p(t + a * dt, w + b * e / 2, y + a * dy) for a, b in ((-1, -1), (-1, 1), (1, 1), (1, -1))] for t, y in ((t0, y0), (t1, y1))]
        prisme(bouts[0], bouts[1], couleur, False)

    # Tablier, par morceaux de 4 m : il suit le relief posé par terrain.poser_ponts()
    ts = v.decoupe(0, lg, 4 if detail else 12)
    for t0, t1 in zip(ts, ts[1:]):
        h = [[dessus(t, w) for w in (-demi, demi)] for t in (t0, t1)]
        m = p((t0 + t1) / 2, 0, (h[0][0] + h[1][1]) / 2 - TABLIER / 2)
        face([p(t0, -demi, h[0][0]), p(t1, -demi, h[1][0]), p(t1, demi, h[1][1]), p(t0, demi, h[0][1])], m, v.rgb(v.SOL, 0.86), 'paves',
             [(t / v.PAVE, w / v.PAVE / 7) for t, w in ((t0, -demi), (t1, -demi), (t1, demi), (t0, demi))])   # le motif des pavés, étiré en planches
        face([p(t0, -demi, h[0][0] - TABLIER), p(t1, -demi, h[1][0] - TABLIER), p(t1, demi, h[1][1] - TABLIER), p(t0, demi, h[0][1] - TABLIER)], m, v.rgb(BOIS, 0.6))
        for k, w in enumerate((-demi, demi)):
            a, b = h[0][k], h[1][k]
            face([p(t0, w, a - TABLIER), p(t1, w, b - TABLIER), p(t1, w, b), p(t0, w, a)], m, v.rgb(BOIS, 0.8))
            for y in ((0.55, 1.05) if detail else (1.0,)):
                barre(t0, a + y, t1, b + y, w, 0.09, garde, 4 if detail else 2)
    for a, limite in enumerate(limites[1:-1]):       # piles et pylônes
        y, sommet = niveau(limite), niveau(limite) + fleche + 1.2
        large = demi + 1.7

        def carre(r, w0, w1, y_, t=limite):
            return [p(t - r, w0, y_), p(t + r, w0, y_), p(t + r, w1, y_), p(t - r, w1, y_)]
        prisme(carre(PILE / 2 + 0.35, -large - 0.3, large + 0.3, -3), carre(PILE / 2, -large, large, y - TABLIER), pierre, True, 'pierre')
        for s in (-1, 1):
            w = s * (demi + 0.95)
            c, d = PYLONE / 2, PYLONE * 0.34
            prisme(carre(c + 0.12, w - c - 0.12, w + c + 0.12, y - TABLIER), carre(c + 0.12, w - c - 0.12, w + c + 0.12, y + 0.5), clair)
            prisme(carre(c, w - c, w + c, y + 0.5), carre(d, w - d, w + d, sommet), pierre, False, 'pierre')
            prisme(carre(c, w - c, w + c, sommet), carre(c, w - c, w + c, sommet + 0.3), clair)
    for t in (limites[0], limites[-1]):              # massifs où les câbles s'ancrent, sur les quais
        for s in (-1, 1):
            w, y = s * (demi + 0.5), niveau(t)
            prisme(*([p(t - 0.7, w - 0.4, h), p(t + 0.7, w - 0.4, h), p(t + 0.7, w + 0.4, h), p(t - 0.7, w + 0.4, h)] for h in (y - 2, y + 1.15)), clair)
    hauts = [niveau(limites[0]) + 1.0] + [niveau(t) + fleche + 1.2 for t in limites[1:-1]] + [niveau(lg) + 1.0]
    grande = max(b - a for a, b in zip(limites, limites[1:]))
    for a, (t0, t1) in enumerate(zip(limites, limites[1:])):
        # Parabole de même courbure que celle de la grande travée, entre les deux points d'attache
        creux = fleche * ((t1 - t0) / grande) ** 2

        def cable_en(t, a=a, t0=t0, t1=t1, creux=creux):
            u = (t - t0) / (t1 - t0)
            return hauts[a] + (hauts[a + 1] - hauts[a]) * u - 4 * creux * u * (1 - u)
        morceaux = v.decoupe(t0, t1, (t1 - t0) / (12 if detail else 6))
        for s in (-1, 1):
            w = s * (demi + 0.5)
            for u0, u1 in zip(morceaux, morceaux[1:]):
                barre(u0, cable_en(u0), u1, cable_en(u1), w, 0.16, cable, 4 if detail else 2)
            if detail:
                for t in v.decoupe(t0, t1, PAS_SUSPENTES)[1:-1]:
                    bas, haut = niveau(t) - 0.2, cable_en(t)
                    if haut - bas > 0.4:
                        barre(t, bas, t, haut, w, 0.06, garde, 2)
    if pont.get('ferme') is not None and detail:
        v.barriere(lots, pont, dessus)
