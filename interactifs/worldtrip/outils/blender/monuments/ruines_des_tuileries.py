"""
Les ruines du palais des Tuileries, juillet 1880 (#755) : brûlé le 23 mai 1871 par des communards, rasé seulement en 1883.

Murs vides et noircis, sans toit ni décombres (guide de 1881) ; on n'y entre pas. Emprise : plan de Hoffbauer, qui montre le palais de 1878, déjà
séparé des pavillons de Flore et de Marsan. Façade du jardin : photographie de Godefroy (musée Carnavalet), prise après le déblaiement ; à droite du
pavillon de l'Horloge, le petit étage est tombé. Façade du Carrousel : même dessin, et l'étage complet comme sur le tableau de Jane de
Montchenu (1882). Aucune photographie de juillet 1880 n'a été trouvée. Dessin plausible : les hauteurs (mesurées sur la photographie), les murs
intérieurs, les bouts de la palissade.

Repère : u vers le nord, le long du palais, 0 à l'axe du pavillon de l'Horloge ; v vers le Carrousel (est) ; le jardin est du côté v < 0.
"""
import math

import brule
import formes as f
import gothique as go
import notre_dame as nd
import ordonnance as o
import palais_de_justice as pj
from brule import bandeau, mur, refend

TEXTURES = dict(nd.TEXTURES, **brule.repere.TEXTURES)
REZ, NOBLE, ATTIQUE, SECOND, HORLOGE = 8.4, 15.2, 19.4, 21.2, 25.2
ETAGES = ((0, REZ, 1.2, 0.3, 4.5, True), (REZ, NOBLE, 1.05, 9.5, 13.7, False), (NOBLE, ATTIQUE, 0.9, 16.2, 17.9, False))
ETAGES_HORLOGE = ((0, REZ, 1.45, 0.3, 4.6, True), (REZ, NOBLE, 1.25, 9.4, 13.5, False), (NOBLE, SECOND, 1.05, 16.4, 18.6, True), (SECOND, HORLOGE, 0.95, 22.3, 24.0, False))
BAIES = (5.7, 13.7, 17.9, 24.0)
# Corps du plan de 1878 : u0, u1, v0, v1
CENTRE = (-10.8, 10.8, -11.8, 14.4)
AILES = ((10.8, 56.3, -7.5, 11.5), (-56.3, -10.8, -7.5, 11.5))
BOUTS = ((56.3, 80.0, -11.5, 12.0), (-80.0, -56.3, -11.5, 12.0))
BOIS = ('#8f8674', '#7f7767', '#9a917e')


def construire(a):
    c = brule.Plan(a, BAIES)
    horloge(c)
    for aile in AILES:
        corps(c, aile, bout=False)
    for bout in BOUTS:
        corps(c, bout, bout=True)
    f.dessus(c.a, 'couleurs', a.rgb('#8f8471'), c.poly([(-79, -7), (79, -7), (79, 11), (-79, 11)]), c.g + 0.12)
    palissade(c, a.monument['murs'])


def corps(c, rect, bout):
    u0, u1, v0, v1 = rect
    nord = u0 + u1 > 0
    for k, m in enumerate(c.tour(*rect)):
        jardin, long_ = k == 3, k in (1, 3)

        def haut(i, n):
            if not long_:
                return ATTIQUE + (1.0 if bout else 0.0) - 4.2 * f._bruit(i, k + (7 if nord else 3), 74)
            if jardin and not nord and not bout:                # au sud, seules les deux travées contre le pavillon gardent leur petit étage
                return ATTIQUE if i < 2 else NOBLE
            if bout:
                return ATTIQUE + 1.0 if f._bruit(i, k * 5 + nord, 75) < 0.72 else NOBLE + 1.6
            return ATTIQUE if jardin or f._bruit(i, k + nord, 76) < 0.85 else NOBLE
        if not long_ and not bout:         # les ailes n'ont pas de bout à elles : pavillons de chaque côté
            continue
        t = mur(c, m, 3.8, ETAGES, haut)
        ornements(c, m, t, soigne=long_)
    n = 3 if not bout else 1
    for i in range(1, n + 1):
        u = u0 + (u1 - u0) * i / (n + 1)
        refend(c, c.face(u, v0 + 1, u, v1 - 1), NOBLE + 1.5, i + 5 * nord)
        if i == 2 or bout:                 # souche de cheminée restée debout contre le refend
            c.boite(u - 0.6, u + 0.7, 1.0, 4.4, NOBLE - 2, ATTIQUE + 2.6)


def ornements(c, m, t, soigne):
    bandeau(c, m, t, REZ - 0.55, REZ, 0.35)
    bandeau(c, m, t, NOBLE - 0.6, NOBLE, 0.5)
    bandeau(c, m, t, ATTIQUE - 0.35, ATTIQUE, 0.4)
    if not c.detail:
        return
    pas = m.lg / len(t) / 2
    for k, (u, h) in enumerate(t):
        for x in (u - pas * 0.74, u + pas * 0.74):              # pilastres de l'étage noble, colonnes baguées du rez-de-chaussée
            m.barre(c.claire, x - 0.24, x + 0.24, REZ, NOBLE - 0.6, 0.16, dessous=False)
            if soigne:
                m.barre(c.claire, x - 0.3, x + 0.3, 0.0, REZ - 0.55, 0.22, dessous=False)
        d = 1.05
        for a_, b in ((u - d - 0.24, u - d), (u + d, u + d + 0.24)):
            m.barre(c.claire, a_, b, 9.3, 13.95, 0.1, dessous=False)
        m.barre(c.claire, u - d - 0.35, u + d + 0.35, 13.95, 14.2, 0.22)
        if h >= ATTIQUE and soigne:        # balustrade au-dessus du petit étage
            m.barre(c.claire, u - pas, u + pas, h + 0.75, h + 0.95, 0.1, -0.35)
            for i in range(5):
                x = u - pas + pas * 2 * (i + 0.5) / 5
                m.barre(c.claire, x - 0.13, x + 0.13, h, h + 0.75, 0.0, -0.25, dessous=False)


def horloge(c):
    """Pavillon de l'Horloge : trois étages d'ordres, avant-corps à fronton, dernier étage carré et balustrade."""
    u0, u1, v0, v1 = CENTRE
    for k, m in enumerate(c.tour(*CENTRE)):
        if k in (0, 2):
            t = mur(c, m, 4.6, ETAGES_HORLOGE, lambda i, n: HORLOGE - 2.5 * f._bruit(i, k, 77))
        else:
            t = mur(c, m, 4.32, ETAGES_HORLOGE, lambda i, n: HORLOGE)
        for y, e in ((REZ, 0.45), (NOBLE, 0.6), (SECOND, 0.6), (HORLOGE, 0.5)):
            bandeau(c, m, t, y - 0.55, y, e, 0.2)
        if k in (1, 3):
            avant_corps(c, m)
    for u in (-4.0, 4.0):
        refend(c, c.face(u, v0 + 1, u, v1 - 1), SECOND, 11 + int(u))


def avant_corps(c, m):
    """Colonnes des trois ordres, fronton sculpté à œil rond, bloc de l'horloge au-dessus."""
    g = m.lg / 2
    axes = (-6.1, -4.9, -2.3, 2.3, 4.9, 6.1)
    if c.detail:
        for y0, y1, r in ((0.0, REZ - 0.55, 0.5), (REZ, NOBLE - 0.55, 0.42), (NOBLE, SECOND - 0.55, 0.36)):
            for x in axes:
                pj.colonne(c, m, g + x, y0, y1, r, 0.75, 7)
            for x in (-3.6, 3.6):          # niches et tables entre les colonnes
                m.pan(c.ombre, [(g + x - 0.42, y0 + 1.6, 0.04), (g + x + 0.42, y0 + 1.6, 0.04), (g + x + 0.42, y1 - 1.7, 0.04), (g + x, y1 - 1.3, 0.04), (g + x - 0.42, y1 - 1.7, 0.04)], (0, 0, 1))
    for y in (REZ, NOBLE, SECOND):
        m.barre(c.claire, g - 6.9, g + 6.9, y - 0.75, y, 1.35)
    # Fronton : tympan, rampants, œil par où passe le ciel
    e = 1.1
    m.pan(c.pierre, [(g - 6.8, SECOND, e - 0.3), (g + 6.8, SECOND, e - 0.3), (g, SECOND + 3.4, e - 0.3)], (0, 0, 1))
    m.pan(c.pierre, [(g - 6.8, SECOND, e - 0.4), (g + 6.8, SECOND, e - 0.4), (g, SECOND + 3.4, e - 0.4)], (0, 0, -1))
    for s in (-1, 1):
        for sens in (1, -1):
            m.pan(c.claire, [(g + s * 7.1, SECOND, e), (g + s * 6.0, SECOND, e), (g, SECOND + 3.0, e), (g, SECOND + 3.7, e)], (0, 0, sens))
        m.pan(c.claire, [(g + s * 7.1, SECOND, e), (g, SECOND + 3.7, e), (g, SECOND + 3.7, 0), (g + s * 7.1, SECOND, 0)], (s, 2, 0))
    if c.detail:
        m.anneau(c.claire, g, SECOND + 1.45, 0.62, 0.95, e - 0.2, 12)
        m.pan(c.noir, disque(g, SECOND + 1.45, 0.62, e - 0.22), (0, 0, 1))
        for s in (-1, 1):                  # figures couchées du tympan
            for x, h in ((1.7, 1.5), (2.6, 1.1), (3.6, 0.7)):
                m.barre(c.claire, g + s * x - 0.4, g + s * x + 0.4, SECOND + 0.1, SECOND + h, e, 0.6, False)
    # Bloc carré au-dessus du fronton
    m.bloc(c.pierre, g - 6.4, g + 6.4, c.g + HORLOGE, c.g + HORLOGE + 1.9, 0.0, 'calcaire', -0.9)
    m.pan(c.dedans, [(g - 6.4, HORLOGE, -0.9), (g + 6.4, HORLOGE, -0.9), (g + 6.4, HORLOGE + 1.9, -0.9), (g - 6.4, HORLOGE + 1.9, -0.9)], (0, 0, -1))
    m.barre(c.claire, g - 6.6, g + 6.6, HORLOGE + 1.75, HORLOGE + 2.05, 0.2, -1.0)
    if c.detail:
        n = 10
        for i in range(n):
            x = g - 5.8 + 11.6 * i / (n - 1)
            m.barre(c.ombre, x - 0.28, x + 0.28, HORLOGE + 0.45, HORLOGE + 1.5, 0.03, dessous=False)


def disque(u, y, r, e, n=12):
    return [(u + r * math.cos(2 * math.pi * k / n), y + r * math.sin(2 * math.pi * k / n), e) for k in range(n)]


def palissade(c, murs):
    """Clôture de planches de la photographie : elle ferme les ruines du côté du jardin, d'un pavillon à l'autre."""
    bois = [c.a.rgb(x) for x in BOIS]
    for ligne in murs:
        p, q = (tuple(x) for x in ligne['ligne'])
        m = o.Face(c.a, p, q)
        n = max(1, round(m.lg / (1.6 if c.detail else 10.0)))
        haut = ligne['hauteur']
        for k in range(n):
            u0, u1 = m.lg * k / n, m.lg * (k + 1) / n
            y0, y1 = (c.sol(*m.xz(u)) for u in (u0, u1))
            for s in (1, -1):
                go.pan(c.a, 'couleurs', bois[k * 7 % 3], [m.pt(u0, y0 - 0.4), m.pt(u1, y1 - 0.4), m.pt(u1, y1 + haut), m.pt(u0, y0 + haut)], (m.nx * s, 0, m.nz * s))
            if c.detail:                   # lisse et poteau, côté jardin
                for y in (0.5, haut - 0.35):
                    go.pan(c.a, 'couleurs', bois[1], [m.pt(u0, y0 + y, 0.07), m.pt(u1, y1 + y, 0.07), m.pt(u1, y1 + y + 0.14, 0.07), m.pt(u0, y0 + y + 0.14, 0.07)], (m.nx, 0, m.nz))
