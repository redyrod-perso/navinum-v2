"""
La colline de Fourvière, à Lyon, décembre 1880 (#862), vue de la ville : l'ancienne chapelle, son clocher et la statue dorée de 1852, et l'immense église neuve en chantier.

Monument lointain : on n'y monte pas, il reste à plus de 300 m du joueur. Un seul modèle, sans texture, dans <ville>-lointain.glb.
- Clocher : étages relevés sur le dessin coté de l'architecte Sainte-Marie-Perrin et sur une photographie prise entre 1865 et 1881 ; statue de 5,60 m, publiée.
- Hauteurs des murs, du clocher et de la statue : relevé LiDAR HD de l'IGN. Du pont La Feuillée, la statue dépasse juste le chevet, comme le veulent ces hauteurs.
- Église : commencée en 1872. Une photographie du chantier, datée de 1875, montre le chevet à jour, les murs finis et les tours arrêtées à leur hauteur. Le jeu garde cet état :
  **la hauteur des tours en décembre 1880 n'est pas établie**, l'échafaudage et la grue le disent. Ni la statue de saint Michel (1885), ni la tour métallique (années 1890).
Plan : photographie aérienne de l'IGN. Dessin plausible : baies, échafaudages, grue, maisons de la chapelle.

Repère : u vers le chevet et la ville, v vers le sud (la chapelle), hauteurs depuis l'esplanade. Les fondations descendent sous la colline, où le jeu les efface.
"""
import math

import formes as f
import gothique as go
import ordonnance as o
import repere

TEXTURES = {}
PIERRE, CLAIRE, OMBRE, TUILE, ARDOISE, BOIS, OR = '#f0e4cc', '#f8efdc', '#6f675c', '#a8836a', '#6f7780', '#7a5a3c', '#e0aa35'
ENFOUI = 46.0
DEMI, LONG, MURS, TOURS = 11.5, 57.5, 31.0, 31.6
CHOEUR, ROND = 64.5, 10.5
CLOCHER = (22.5, 36.5)                              # u, v de l'ancien clocher


def construire(a):
    c = repere.Plan(a)
    c.a, c.detail, c.g = a, True, a.monument['lointain']['sol']
    c.pierre, c.claire, c.ombre, c.verre = a.rgb(PIERRE), a.rgb(CLAIRE), a.rgb(OMBRE), a.rgb(OMBRE)
    c.tuile, c.ardoise, c.bois, c.dore = a.rgb(TUILE), a.rgb(ARDOISE), a.rgb(BOIS), a.rgb(OR)
    basilique(c)
    chevet(c)
    chantier(c)
    chapelle(c)
    clocher(c)


def octogone(c, u, v, r):
    return go.anneau(*c.xz(u, v), r, 8, math.atan2(c.uz, c.ux) + math.pi / 8)


def baie(c, m, u, demi, y0, naissance):
    """Baie sombre, 40 cm devant le mur : plus près, elle s'y mélangerait, vue de la ville."""
    m.pan(c.ombre, [(*p, 0.4) for p in m.arc(u, demi, y0, naissance, demi, 2)], (0, 0, 1))


def basilique(c):
    c.boite(0, LONG, -DEMI, DEMI, -ENFOUI, MURS, 'couleurs')
    for s in (-1, 1):
        m = c.face(0, DEMI, LONG, DEMI) if s > 0 else c.face(LONG, -DEMI, 0, -DEMI)
        for k in range(4):
            u = 7.2 + 14.4 * k
            baie(c, m, u, 2.2, 10.5, 21.5)
            m.barre(c.claire, u - 3.4, u + 3.4, MURS - 1.6, MURS - 0.4, 0.5)
            if k:                                           # contreforts à tête crénelée, plus hauts que le mur
                m.barre(c.pierre, u - 8.6, u - 5.8, -8.0, MURS + 2.6, 1.8)
                m.barre(c.claire, u - 8.9, u - 5.5, MURS + 1.0, MURS + 2.7, 2.2)
    for u, haut in ((0.0, 25.0), (LONG - 1.0, TOURS)):      # tours à huit pans, arrêtées
        for s in (-1, 1):
            v = s * (DEMI + 1.9)
            f.prisme(c.a, 'couleurs', c.pierre, octogone(c, u, v, 4.3), c.g - ENFOUI, c.g + haut)
            f.prisme(c.a, 'couleurs', c.claire, octogone(c, u, v, 4.6), c.g + haut - 1.4, c.g + haut)
            f.dessus(c.a, 'couleurs', c.ombre, octogone(c, u, v, 3.5), c.g + haut + 0.03)
            plan = octogone(c, u, v, 4.3)
            for p, q in zip(plan, plan[1:] + plan[:1]):
                m = repere.nd.Mur(c, p, q)
                for y in (7.0, 15.0) + ((23.0,) if haut > 30 else ()):
                    m.pan(c.ombre, [(m.lg / 2 + 0.5 * math.cos(math.pi * i / 3), y + 0.5 * math.sin(math.pi * i / 3), 0.3) for i in range(6)], (0, 0, 1))
    c.pan(c.ardoise, [(2, -DEMI + 1, MURS), (LONG - 2, -DEMI + 1, MURS), (LONG - 2, 0, MURS + 2.6), (2, 0, MURS + 2.6)], (0, -1, 2))
    c.pan(c.ardoise, [(2, DEMI - 1, MURS), (LONG - 2, DEMI - 1, MURS), (LONG - 2, 0, MURS + 2.6), (2, 0, MURS + 2.6)], (0, 1, 2))


def chevet(c):
    """Abside ronde à hautes colonnes, face à la ville, sur sa galerie basse."""
    n = 9
    def tour(r):
        return [(CHOEUR + r * math.sin(math.pi * k / n), -r * math.cos(math.pi * k / n)) for k in range(n + 1)]
    plan = [(LONG, -ROND)] + tour(ROND) + [(LONG, ROND)]
    for p, q in zip(plan, plan[1:]):
        m = c.face(*q, *p)
        for y0, y1 in ((-ENFOUI, 3.0), (27.6, MURS)):
            f.paroi(c.a, 'couleurs', c.pierre, m.p, m.q, c.g + y0, c.g + y1)
        f.paroi(c.a, 'couleurs', go.ombrer(c.pierre, 0.9), m.p, m.q, c.g + 3.0, c.g + 27.6)
        baie(c, m, m.lg / 2, m.lg * 0.3, 6.6, 22.8)
        m.barre(c.claire, 0, m.lg, 27.0, 27.9, 0.7)
        m.barre(c.claire, 0, m.lg, MURS - 1.2, MURS, 0.6)
    for u, v in tour(ROND + 0.5):                           # colonnes entre les baies
        x, z = c.xz(u, v)
        o.revolution(c.a, 'couleurs', c.claire, x, z, [(0.95, c.g + 3.0), (0.7, c.g + 4.2), (0.65, c.g + 25.0), (1.05, c.g + 27.0)], 5)
    basse = tour(ROND + 3.6)
    for p, q in zip(basse, basse[1:]):
        m = c.face(*q, *p)
        f.paroi(c.a, 'couleurs', c.claire, m.p, m.q, c.g - ENFOUI, c.g + 3.0)
        for k in range(3):
            baie(c, m, m.lg * (k + 0.5) / 3, m.lg * 0.1, -2.6, 0.6)
    f.dessus(c.a, 'couleurs', go.ombrer(c.claire, 0.9), c.poly(basse), c.g + 3.0)
    f.dessus(c.a, 'couleurs', c.ombre, c.poly(plan), c.g + MURS - 0.5)


def chantier(c):
    """Échafaudages des tours et du chevet, grue de bois sur les murs."""
    def perche(p, q, r=0.28):
        repere.perche(c, c.bois, c.pt(*p), c.pt(*q), r * 1.3)
    for u, haut in ((0.0, 26.0), (LONG - 1.0, 30.4)):
        for s in (-1, 1):
            v, e = s * (DEMI + 1.9), 5.0
            coins = [(u - e, v - e), (u + e, v - e), (u + e, v + e), (u - e, v + e)]
            for (ua, va), (ub, vb) in zip(coins, coins[1:] + coins[:1]):
                perche((ua, va, 2.0 if haut < 28 else 14.0), (ua, va, haut + 1.5))
                perche(((ua + ub) / 2, (va + vb) / 2, 2.0 if haut < 28 else 14.0), ((ua + ub) / 2, (va + vb) / 2, haut + 1.5))
                for y in (haut - 9, haut - 4.5, haut):
                    perche((ua, va, y), (ub, vb, y))
                perche((ua, va, haut - 9), (ub, vb, haut - 4.5))
    u, v, y = LONG - 30, -3.0, MURS + 3.0                    # grue : mât, flèche, un hauban ; grosses pièces de bois, plus fines elles scintilleraient à 700 m ; à l'écart de la statue vue du pont
    perche((u, v, y), (u, v, y + 13), 0.55)
    perche((u, v, y + 2), (u - 13, v - 2, y + 14.5), 0.5)
    perche((u + 8, v - 5, y), (u, v, y + 13), 0.4)


def maison(c, u0, u1, v0, v1, mur, faite, fenetres=0):
    c.boite(u0, u1, v0, v1, -ENFOUI, mur, 'couleurs', go.ombrer(c.pierre, 0.93), couvrir=False)
    milieu = (v0 + v1) / 2
    for v, s in ((v0, -1), (v1, 1)):
        c.pan(c.tuile, [(u0 - 0.4, v + s * 0.4, mur - 0.1), (u1 + 0.4, v + s * 0.4, mur - 0.1), (u1 + 0.4, milieu, faite), (u0 - 0.4, milieu, faite)], (0, s, 1.5))
    for u, s in ((u0, -1), (u1, 1)):
        c.pan(go.ombrer(c.pierre, 0.93), [(u, v0, mur), (u, v1, mur), (u, milieu, faite)], (s, 0, 0))
    est = c.face(u1, v1, u1, v0)
    for y in range(fenetres):
        for k in range(3):
            x = est.lg * (k + 0.5) / 3
            est.pan(c.ombre, [(x - 0.5, 1.5 + 3.4 * y, 0.06), (x + 0.5, 1.5 + 3.4 * y, 0.06), (x + 0.5, 3.4 + 3.4 * y, 0.06), (x - 0.5, 3.4 + 3.4 * y, 0.06)], (0, 0, 1))


def chapelle(c):
    """Ancienne chapelle, son chœur tourné vers la ville, et les maisons serrées autour."""
    u, v = CLOCHER
    maison(c, u + 3.5, 52.0, v - 6.0, v + 4.5, 8.2, 11.8)
    maison(c, 52.0, 59.0, v - 7.5, v + 6.0, 9.6, 12.4, 2)
    maison(c, 30.0, 47.0, v + 4.5, v + 13.0, 7.0, 9.8, 2)
    nord = c.face(52.0, v - 6.0, u + 3.5, v - 6.0)
    for k in range(4):
        baie(c, nord, 4.0 + 6.2 * k, 0.8, 3.2, 5.6)


def clocher(c):
    u, v = CLOCHER
    def carre(d):
        return c.poly([(u - d, v - d), (u + d, v - d), (u + d, v + d), (u - d, v + d)])
    go.tronc(c.a, 'couleurs', c.pierre, carre(4.92), c.g - ENFOUI, carre(4.32), c.g + 17.9)
    f.prisme(c.a, 'couleurs', c.pierre, carre(4.08), c.g + 17.9, c.g + 25.1)
    f.prisme(c.a, 'couleurs', c.claire, carre(4.56), c.g + 17.5, c.g + 18.2)
    f.prisme(c.a, 'couleurs', c.claire, carre(4.68), c.g + 24.3, c.g + 26.1)
    for m in c.tour(u - 4.3, u + 4.3, v - 4.3, v + 4.3):
        for s in (-1, 1):
            m.pan(c.ombre, [(*p, 0.22) for p in m.arc(m.lg / 2 + s * 1.6, 1.15, 10.2, 14.2, 1.15, 2)], (0, 0, 1))
        for s in (-1, 0, 1):
            m.pan(c.ombre, [(*p, 0.15) for p in m.arc(m.lg / 2 + s * 1.15, 0.45, 19.3, 22.1, 0.45, 2)], (0, 0, 1))
    f.prisme(c.a, 'couleurs', c.claire, octogone(c, u, v, 3.9), c.g + 26.1, c.g + 32.0)
    plan = octogone(c, u, v, 3.9)
    for p, q in zip(plan, plan[1:] + plan[:1]):             # lanterne à jour, un gâble par pan
        m = repere.nd.Mur(c, p, q)
        m.pan(c.ombre, [(*x, 0.05) for x in m.arc(m.lg / 2, 0.95, 26.8, 30.2, 0.95, 2)], (0, 0, 1))
        m.pan(c.claire, [(0, 31.9, 0.1), (m.lg, 31.9, 0.1), (m.lg / 2, 34.6, 0.1)], (0, 0, 1))
    x, z = c.xz(u, v)
    o.revolution(c.a, 'couleurs', c.ardoise, x, z, [(3.72, c.g + 32.0), (3.3, c.g + 35.1), (2.28, c.g + 38.1), (1.14, c.g + 40.0)], 8)
    o.revolution(c.a, 'couleurs', c.claire, x, z, [(1.38, c.g + 39.9), (1.5, c.g + 40.6), (0.96, c.g + 41.0), (0.96, c.g + 42.2), (1.26, c.g + 42.8)], 8)
    # La Vierge dorée de Joseph-Hugues Fabisch, tournée vers la ville, les mains ouvertes
    y, h = c.g + 42.8, 5.6
    o.revolution(c.a, 'or', c.dore, x, z, [(0.95, y), (0.85, y + 0.35 * h), (0.7, y + 0.55 * h), (0.78, y + 0.72 * h), (0.3, y + 0.82 * h), (0.42, y + 0.9 * h), (0.3, y + h)], 8)
    for s in (-1, 1):
        f.poutre(c.a, 'or', c.dore, c.pt(u, v + s * 0.5, 42.8 + 0.7 * h), c.pt(u + 1.1, v + s * 1.2, 42.8 + 0.45 * h), 0.36)
