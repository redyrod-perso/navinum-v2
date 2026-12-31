"""
Repère d'un monument posé de biais (#754) : `repere` de 1880.json (centre, axe) donne u le long de l'axe et v à sa droite, les hauteurs partent
du sol sous le centre. Partagé par les monuments parisiens de la rive droite et l'Hôtel-Dieu ; murs, statues et baies : notre_dame.py.
"""
import math

import formes as f
import notre_dame as nd
import palais_de_justice as pj

croisee, travees = pj.croisee, pj.travees


MOYENNE = (0.92, 0.91, 0.89)               # clarté du dessin, pour la version allégée


def dessin_pierre_claire(x, y):
    """dessin_pierre, éclairci : ville.texture() assombrit chaque motif (puissance 2,2), ce qui rend brune une pierre pâle."""
    return tuple(255 * (v / 255) ** (1 / 2.2) for v in f.dessin_pierre(x, y))


TEXTURES = {'pierre-claire': dessin_pierre_claire}


class Pierre(pj.Patine):
    """Murs coupés en trois bandes ; `claire` : pierre du Second Empire, régulière et pâle, à la place du calcaire usé des monuments médiévaux.

    L'ombre ambiante de ville.py est cuite aux sommets : un mur d'un seul tenant n'en a qu'au sol et sous la corniche, là où elle est la plus
    forte, et le pan entier devient sombre. Deux rangs de sommets à découvert rendent au mur sa couleur (quatre triangles par mur)."""

    def __init__(self, a, g, claire):
        super().__init__(a, g)
        self.claire = claire

    def ajouter(self, matiere, couleur, sommets, faces, uvs=None):
        if matiere in ('calcaire', 'taille') and self.claire:
            matiere = 'pierre-claire'
            if not self.detail:
                couleur = tuple(k * m for k, m in zip(couleur, MOYENNE)) + (1.0,)
        if self.detail and uvs and matiere in ('calcaire', 'taille', 'pierre-claire') and faces == [(0, 1, 2, 3)]:
            y0, y1 = max(sommets[0][1], sommets[1][1]), min(sommets[2][1], sommets[3][1])
            bandes = [y for y in (self.g + 1.6, y1 - 1.6) if y0 + 1 < y < y1 - 1]
            if bandes and sommets[0][::2] == sommets[3][::2]:
                rangs = [0.0] + [(y - y0) / (y1 - y0) for y in bandes] + [1.0]

                def entre(p, q, t):
                    return tuple(a_ + (b - a_) * t for a_, b in zip(p, q))
                for t0, t1 in zip(rangs, rangs[1:]):
                    coins, uv = ([entre(x[0], x[3], t0), entre(x[1], x[2], t0), entre(x[1], x[2], t1), entre(x[0], x[3], t1)] for x in (sommets, uvs[0]))
                    super().ajouter(matiere, couleur, coins, faces, [uv])
                return
        super().ajouter(matiere, couleur, sommets, faces, uvs)


class Plan(nd.Plan):
    """`pierre` : teinte de la pierre claire ; absente, le calcaire patiné de Notre-Dame."""

    def __init__(self, a, ardoise=pj.ARDOISE, pierre=None):
        self.cx, self.cz = a.monument['repere']['centre']
        ux, uz = a.monument['repere']['axe']
        lg = math.hypot(ux, uz)
        self.ux, self.uz = ux / lg, uz / lg
        self.pieces = {p['id']: p for p in a.monument.get('pieces', [])}
        coins = [p for x in a.monument.get('pieces', []) for p in x['emprise']] or [(self.cx, self.cz)]
        self.sol = a.sol
        self.g = a.sol(self.cx, self.cz)
        self.bas = min(a.sol(*p) for p in coins) - 0.8 - self.g
        self.a = Pierre(a, self.g, bool(pierre))
        self.detail = a.detail
        self.pierre, self.claire, self.ombre = a.rgb(pierre or nd.PIERRE), a.rgb('#f4ecda' if pierre else nd.CLAIRE), a.rgb(nd.OMBRE)
        self.verre, self.noir, self.plomb = a.rgb(nd.VERRE), a.rgb(nd.NOIR), a.rgb(ardoise)
        self.fer = a.rgb(nd.FER)


def vitre(c, m, u, demi, y0, y1):
    """Baie sans cadre, deux triangles : façades sur cour, que seul le drone voit, ou monument vu de loin."""
    m.pan(c.verre, [(u - demi, y0, 0.05), (u + demi, y0, 0.05), (u + demi, y1, 0.05), (u - demi, y1, 0.05)], (0, 0, 1))


def perche(c, couleur, p, q, r=0.08):
    """Perche ou tringle : prisme à trois pans sans bouts (6 triangles), entre deux points (x, y, z)."""
    d = [q[k] - p[k] for k in range(3)]
    lg = math.sqrt(sum(v * v for v in d)) or 1.0
    d = [v / lg for v in d]
    ref = (0.0, 1.0, 0.0) if abs(d[1]) < 0.9 else (1.0, 0.0, 0.0)
    e1 = (d[1] * ref[2] - d[2] * ref[1], d[2] * ref[0] - d[0] * ref[2], d[0] * ref[1] - d[1] * ref[0])
    n1 = math.sqrt(sum(v * v for v in e1))
    e1 = [v / n1 for v in e1]
    e2 = (d[1] * e1[2] - d[2] * e1[1], d[2] * e1[0] - d[0] * e1[2], d[0] * e1[1] - d[1] * e1[0])
    s = [tuple(o[k] + r * (math.cos(t) * e1[k] + math.sin(t) * e2[k]) for k in range(3)) for o in (p, q) for t in (0.5, 0.5 + 2 * math.pi / 3, 0.5 + 4 * math.pi / 3)]
    c.a.ajouter('couleurs', couleur, s, [(i, (i + 1) % 3, (i + 1) % 3 + 3, i + 3) for i in range(3)])
