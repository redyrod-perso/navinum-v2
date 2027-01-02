"""
Maisons de tanneurs (#887) : bois à nu, galeries et greniers ouverts pour sécher les cuirs à l'air. Deux maisons voisines et parentes, une par monument.

- `corps` et `aile` : corps en travers au bord de l'eau, enduit en bas, deux étages à pans de bois, une frise de croix, une galerie ouverte sous un toit
  en croupe percé de longs greniers ; derrière, une aile plus ancienne au pignon ajouré. D'après la photographie de 1871 (`eckert-tanneurs`).
- `grenier` : longue maison au pignon tourné vers l'eau, galerie de bois à trois arcs sous un petit auvent, loges dans le pignon, toit immense à quatre
  rangs de petites ouvertures triangulaires. D'après les vues de 1850 à 1877 (`craie`).
`repere.vers` : un point devant la façade sur l'eau. Hauteurs plausibles, recoupées avec l'IGN pour la maison encore debout. Ni enseigne, ni fleurs.
"""
import charpente as c
import formes as f

TEXTURES = {}
ENDUIT, PANS, PIED = '#dccdb2', '#eaddc4', '#b09c84'


def corps(a, q, g):
    rdc, etages, frise, galerie = g + 2.8, g + 7.6, g + 8.2, g + 9.5
    enduit, pans, bois = a.rgb(ENDUIT), a.rgb(PANS), a.rgb(c.BOIS)

    def cote(m, k):
        m.pan(enduit, 0, m.lg, g - 0.6, rdc)
        m.facade('bois', pans, rdc, etages, 2)
        m.pan(enduit, 0, m.lg, etages, frise)
        if k != 2:
            m.galerie(frise, galerie)
        else:
            m.pan(a.rgb(c.PLANCHE), 0, m.lg, frise, galerie)
        if not a.detail:
            return
        m.pan(a.rgb(PIED), 0, m.lg, g - 0.6, g + 0.5, 0.05)
        m.pan(bois, 0, m.lg, rdc - 0.12, rdc + 0.14, 0.08)
        m.pan(bois, 0, m.lg, etages - 0.08, etages + 0.08, 0.06)
        if k == 2:
            return
        n = round(m.lg / 1.1)                               # frise de croix sous la galerie
        for i in range(n):
            u0, u1 = m.lg * i / n, m.lg * (i + 1) / n
            m.bois(bois, u0, etages, u1, frise, 0.11, 0.04)
            m.bois(bois, u0, frise, u1, etages, 0.11, 0.045)
    c.murs(a, q, cote)
    m = c.Mur(a, q[0], q[1])
    if a.detail:                                             # claies de séchage, porte et fenêtres du bas
        m.pan(a.rgb(c.SOMBRE), 0.6, 5.4, g + 0.3, rdc - 0.3, 0.07)
        for i in range(6):
            m.pan(a.rgb(c.PLANCHE), 0.6, 5.4, g + 0.4 + i * 0.37, g + 0.62 + i * 0.37, 0.13)
        m.pan(a.rgb(c.BOIS), 7.0, 8.1, g, g + 2.1, 0.08)
        for u in (9.6, 11.9):
            m.fenetre(u, g + 1.0, 1.0, 1.2)
    t = c.Toit(a, q, galerie, [(0, 0), (0.8, 0.6), (3.3, 5.6)], (0.75, 0.75)).dessiner(0.9)
    for u in (0.3, 0.68):
        t.lucarne(0, t.long * u, 0.75, 4.2 if u < 0.5 else 3.0, 0.75, 'ouvert', 0.3)
    t.lucarne(0, t.long * 0.5, 1.95, 4.6, 0.75, 'ouvert', 0.3)
    t.epis()


def aile(a, q, g):
    haut, pans, bois = g + 8.2, a.rgb(PANS), a.rgb(c.BOIS)
    hauteur = 5.2

    def cote(m, _):
        m.facade('bois', pans, g - 0.6, g + 3.0)
        m.facade('bois', pans, g + 3.0, haut, 2)
    c.murs(a, q, cote, (0, 1, 2))
    c.Toit(a, q, haut, [(0, 0), (4.4, hauteur)], (None, None), mur=PANS).dessiner(0.5)
    m = c.Mur(a, q[1], q[2])                                 # pignon sur rue, entièrement ajouré
    if a.detail:
        for k in range(4):
            y, reste = haut + 0.25 + k * 1.15, (1 - (0.25 + (k + 0.8) * 1.15) / hauteur) * m.lg / 2 - 0.1
            if reste > 0.35:
                m.pan(a.rgb(c.SOMBRE), m.lg / 2 - reste, m.lg / 2 + reste, y, y + 0.75, 0.05)
                m.pan(bois, m.lg / 2 - reste - 0.1, m.lg / 2 + reste + 0.1, y + 0.3, y + 0.42, 0.09)
        m.bois(bois, 0, haut, m.lg / 2, haut + hauteur, 0.24)
        m.bois(bois, m.lg / 2, haut + hauteur, m.lg, haut, 0.24)
        m.pan(bois, 0, m.lg, haut - 0.1, haut + 0.14, 0.07)


def grenier(a, q, g):
    """Le pignon sur l'eau est le côté 1."""
    bas, etage, pans, haut = g + 4.0, g + 7.0, g + 8.9, g + 10.1
    enduit, teinte, bois = a.rgb(ENDUIT), a.rgb(PANS), a.rgb(c.BOIS)
    faite = 9.4

    def cote(m, k):
        m.pan(enduit, 0, m.lg, g - 0.6, bas)
        if k == 1:                                           # pignon : dessiné ouverture par ouverture, plus bas
            m.pan(enduit, 0, m.lg, bas, etage)
            m.pan(teinte, 0, m.lg, etage, haut)
        else:
            m.facade('enduit', enduit, bas, etage, 1)
            m.facade('bois', teinte, etage, pans, 1)
        if k in (0, 2):
            m.galerie(pans, haut, 2.4)
        elif k == 3:
            m.pan(a.rgb(c.PLANCHE), 0, m.lg, pans, haut)
        if a.detail:
            m.pan(a.rgb(PIED), 0, m.lg, g - 0.6, g + 0.6, 0.05)
            if k in (0, 2):
                for i in range(round(m.lg / 6)):
                    m.fenetre((i + 0.5) * m.lg / round(m.lg / 6), g + 1.5, 0.8, 1.0)
    c.murs(a, q, cote)
    m = c.Mur(a, q[1], q[2])
    u0, u1, av = 0.4, 10.0, 1.25                             # galerie en avancée, trois arcs et son auvent
    for v, e0, e1 in ((u0, av, 0), (u1, 0, av)):
        c.quad(a, 'couleurs', a.rgb(c.PLANCHE), [m.pt(v, bas, e1), m.pt(v, bas, e0), m.pt(v, bas + 2.4, e0), m.pt(v, bas + 2.4, e1)])
    m.pan(teinte, u0, u1, bas, bas + 2.4, av)
    c.quad(a, 'couleurs', a.rgb(c.BOIS, 0.7), [m.pt(u0, bas, 0), m.pt(u1, bas, 0), m.pt(u1, bas, av), m.pt(u0, bas, av)])
    for k in range(3):
        m.arcade(u0 + (u1 - u0) * (k + 0.5) / 3, bas + 0.75, 2.7, 1.45, av + 0.03)
    m.auvent(u0 - 0.3, u1 + 0.3, bas + 3.35, av + 0.55, 1.0)
    if a.detail:
        m.pan(bois, u0, u1, bas - 0.12, bas + 0.12, av + 0.05)
        for k in range(7):                                   # écharpes sous les arcs, corbeaux dessous
            u = u0 + (u1 - u0) * k / 6
            m.bois(bois, min(u, u1 - 0.1), bas, min(u, u1 - 0.1), bas + 0.7, 0.16, av + 0.05)
            m.bois(bois, max(u, u0 + 0.1), bas - 1.0, max(u, u0 + 0.1), bas, 0.2, 0.1)
        for u in (2.0, 12.0):
            m.fenetre(u, g + 1.3, 0.8, 1.1)
        m.fenetre(12.3, bas + 0.9, 1.0, 1.4)
    for u in (2.6, 7.2, 11.8):
        m.fenetre(u, etage + 0.75, 1.1, 1.5)
    t = c.Toit(a, q, haut, [(0, 0), (1.0, 0.8), (7.25, faite)], (None, 0.35), mur=PANS).dessiner(0.7)
    for y, n, large in ((0.15, 3, 2.1), (3.0, 2, 1.7), (5.6, 1, 1.3)):   # loges du pignon, sous leurs auvents
        demi = (1 - (y + 2.5) / (faite + 0.6)) * m.lg / 2
        for k in range(n):
            m.arcade(m.lg / 2 + (k - (n - 1) / 2) * (2 * demi / n if n > 1 else 0), haut + y + 0.55, large, 1.6)
        if a.detail:
            bord = (1 - y / (faite + 0.6)) * m.lg / 2
            m.auvent(m.lg / 2 - bord + 0.1, m.lg / 2 + bord - 0.1, haut + y + 0.3, 0.75, 0.45)
            m.pan(bois, m.lg / 2 - demi, m.lg / 2 + demi, haut + y + 2.3, haut + y + 2.48, 0.07)
            for k in range(n + 1):                           # poteaux entre les loges, et une écharpe dans l'angle
                u = m.lg / 2 + (k - n / 2) * 2 * demi / n
                m.bois(bois, u, haut + y + 0.3, u, haut + y + 2.3, 0.18)
            for s in (-1, 1):
                m.bois(bois, m.lg / 2 + s * (bord - 0.5), haut + y + 0.35, m.lg / 2 + s * demi, haut + y + 1.7, 0.16)
    if a.detail:
        m.bois(bois, 0, haut, m.lg / 2, haut + faite, 0.26, 0.08)
        m.bois(bois, m.lg / 2, haut + faite, m.lg, haut, 0.26, 0.08)
    for r, (d, n) in enumerate(((1.3, 6), (2.9, 5), (4.5, 6), (5.9, 5))):
        for cote_ in (0, 2):
            t.rang(cote_, n, d, large=0.95, haut=0.75, genre='triangle')
    x, _, z = t.point(0.72, 0.3, 0)
    c.souche(a, x, z, haut + 4, haut + faite + 1.2)
    t.epis()


DESSINS = {'corps': (corps, 0), 'aile': (aile, 1), 'grenier': (grenier, 1)}


def construire(a):
    for p in a.monument['pieces']:
        dessin, rang = DESSINS[p['id']]
        q = c.tourner(p['emprise'], p.get('vers') or a.monument['repere'][p['id']], rang)
        dessin(a, q, min(a.sol(*s) for s in f.orienter(p['emprise'])))
