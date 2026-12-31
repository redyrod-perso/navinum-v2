"""
Le jardin du Champ-de-Mars, côté Seine (#758) : deux petits lacs de l'Exposition de 1878, gardés par la Ville, et la balustrade de pierre qui les
sépare de la grande place de sable.

Seule description trouvée : Ernest Maindron, 1889 (jardin d'une centaine de mètres de profondeur, « encadrant les deux petits lacs », limité par
« une balustrade en pierre, surmontant une terrasse »). Sa date d'ouverture n'est pas connue et le plan de 1880 ne le montre pas : simple décor,
fermé, dont aucun personnage ne parle. Dessin plausible : tracé des massifs, des lacs et des allées, grille basse, passage de sable au milieu.

Repère : u vers l'École militaire, 0 au bout du pont d'Iéna ; v vers Grenelle.
"""
import math

import formes as f
import gothique as go
import notre_dame as nd
import ordonnance as o
import repere
from jardin_des_tuileries import tapis

TEXTURES = {}
HERBE, ALLEE, EAU, ROCHE, VERTS = '#86a058', '#cdbb90', '#7f9c94', '#a79a84', ('#5f7a45', '#6d8850', '#54703f')
FER = '#3f4a42'


class Uni:
    """Atelier sans texture : la pierre de la balustrade est une couleur."""

    def __init__(self, a):
        self._a = a

    def __getattr__(self, nom):
        return getattr(self._a, nom)

    def ajouter(self, matiere, couleur, sommets, faces, uvs=None):
        self._a.ajouter('couleurs', couleur, sommets, faces, None)


def construire(a):
    c = repere.Plan(a)
    c.a, c.claire = Uni(a), a.rgb('#ded3ba')
    for s, (v0, v1) in zip((-1, 1), a.monument['repere']['massifs']):
        parterre(c, s, v0, v1, *a.monument['repere']['fond'])
    for m in a.monument['murs']:
        for p, q in zip(m['ligne'], m['ligne'][1:]):
            (balustrade if m['id'].startswith('balustrade') else grille)(c, p, q)


def sol(c, u, v):
    return c.sol(*c.xz(u, v))


def parterre(c, s, v0, v1, u0, u1):
    tapis(c, u0, u1, v0, v1, HERBE, 0.36)
    mu, mv = u0 + (u1 - u0) * 0.52, (v0 + v1) / 2
    ru, rv = (u1 - u0) * 0.24, (v1 - v0) * 0.26
    n = 22 if c.detail else 10

    def contour(k):
        """Rive en haricot, creusée du côté de la Seine."""
        return [(mu + ru * k * (math.sin(t) + 0.34 * math.cos(2 * t)), mv + rv * k * math.cos(t)) for t in (2 * math.pi * i / n for i in range(n))]
    y = max(sol(c, *p) for k in (1.0, 1.14, 1.28) for p in contour(k)) + 0.42
    couronne(c, contour(1.28), contour(1.12), ALLEE, y + 0.02)
    couronne(c, contour(1.09), contour(1.0), ROCHE, y + 0.12)
    # Deux couronnes et un fond : l'ombre du bord ne s'étale pas sur tout le lac
    for k0, k1 in ((1.01, 0.88), (0.88, 0.6)):
        couronne(c, contour(k0), contour(k1), EAU, y + 0.02)
    f.dessus(c.a, 'couleurs', c.a.rgb(EAU), c.poly(contour(0.6)), y + 0.02)
    # Arbres et buissons : le long des côtés, jamais entre l'allée centrale et le lac
    k = 0
    for i in range(7):
        for j in range(12):
            u, v = u0 + 5 + (u1 - u0 - 10) * (i + 0.8 * f._bruit(i, j, 770)) / 7, v0 + 5 + (v1 - v0 - 10) * (j + 0.8 * f._bruit(j, i, 771)) / 12
            k += 1
            pres = ((u - mu) / (ru * 1.7)) ** 2 + ((v - mv) / (rv * 1.5)) ** 2 < 1
            bord = abs(v) < min(abs(v0), abs(v1)) + 12
            if pres or f._bruit(i + 3, j, 772) < 0.3:
                continue
            arbuste(c, u, v, 2.0 + 1.2 * f._bruit(i, j, 773) if bord or f._bruit(i, j, 774) < 0.4 else 6.0 + 3.0 * f._bruit(i, j, 775), k)


def couronne(c, dehors, dedans, teinte, y):
    p, q = ([(*c.xz(*w),) for w in r] for r in (dehors, dedans))
    for i in range(len(p)):
        j = (i + 1) % len(p)
        go.pan(c.a, 'couleurs', c.a.rgb(teinte), [(p[i][0], max(y - 0.05, c.sol(*p[i]) + 0.39), p[i][1]), (p[j][0], max(y - 0.05, c.sol(*p[j]) + 0.39), p[j][1]),
                                                  (q[j][0], y, q[j][1]), (q[i][0], y, q[i][1])], (0, 1, 0))


def arbuste(c, u, v, haut, k):
    x, z = c.xz(u, v)
    y, n = c.sol(x, z), 6 if c.detail else 4
    teinte = go.ombrer(c.a.rgb(VERTS[k % 3]), 0.9 + 0.2 * f._bruit(k, 5, 776))
    if haut > 4:
        o.revolution(c.a, 'couleurs', c.a.rgb('#6b5a45'), x, z, [(0.2, y - 0.1), (0.16, y + haut * 0.4)], 4)
    bas = haut * 0.3 if haut > 4 else 0.0
    o.revolution(c.a, 'couleurs', teinte, x, z, [(0.12 * haut, y + bas), (0.4 * haut, y + bas + (haut - bas) * 0.35), (0.3 * haut, y + bas + (haut - bas) * 0.75), (0.02, y + haut)], n, 1.0, k * 0.8)


def balustrade(c, p, q):
    """Mur de la terrasse (0,9 m), balustres, tablette, dés ; vases aux deux bouts."""
    m = nd.o.Face(c.a, p, q)
    n = max(1, round(m.lg / 6))
    for k in range(n):
        ua, ub = m.lg * k / n, m.lg * (k + 1) / n
        y = min(c.sol(*m.xz(u)) for u in (ua, ub))
        rect = [m.xz(ua, 0.3), m.xz(ub, 0.3), m.xz(ub, -0.3), m.xz(ua, -0.3)]
        f.prisme(c.a, 'couleurs', c.claire, rect, y - 0.6, y + 0.9)
        f.prisme(c.a, 'couleurs', c.claire, rect, y + 1.65, y + 1.85)
        if not c.detail:
            for e in (0.05, -0.05):
                go.pan(c.a, 'couleurs', go.ombrer(c.claire, 0.8), [m.pt(ua, y + 0.9, e), m.pt(ub, y + 0.9, e), m.pt(ub, y + 1.65, e), m.pt(ua, y + 1.65, e)], (m.nx * e, 0, m.nz * e))
            continue
        for i in range(9):
            x, z = m.xz(ua + (ub - ua) * (i + 0.9) / 9.8)
            o.revolution(c.a, 'couleurs', c.claire, x, z, [(0.08, y + 0.9), (0.14, y + 1.15), (0.06, y + 1.65)], 4)
        x, z = m.xz(ua)
        f.boite(c.a, 'couleurs', c.claire, x, z, 0.75, 0.75, y - 0.6, y + 2.0, m.angle)
        if k == 0 or k == n - 1:
            x, z = m.xz(0.0 if k == 0 else m.lg)
            f.boite(c.a, 'couleurs', c.claire, x, z, 0.8, 0.8, y - 0.6, y + 2.05, m.angle)
            o.vase(c.a, c.claire, x, z, y + 2.05, 1.1)


def grille(c, p, q):
    """Garde-corps de fer à hauteur de hanche : deux lisses et un montant par 2,5 m."""
    m = nd.o.Face(c.a, p, q)
    fer = c.a.rgb(FER)
    n = max(1, round(m.lg / 2.5))
    ys = [c.sol(*m.xz(m.lg * k / n)) for k in range(n + 1)]
    for k in range(n + 1):
        if c.detail:
            x, z = m.xz(m.lg * k / n)
            repere.perche(c, fer, (x, ys[k] - 0.1, z), (x, ys[k] + 1.05, z), 0.05)
        if k < n:
            for h in (0.45, 0.95) if c.detail else (0.95,):
                repere.perche(c, fer, m.pt(m.lg * k / n, ys[k] + h), m.pt(m.lg * (k + 1) / n, ys[k + 1] + h), 0.04)
