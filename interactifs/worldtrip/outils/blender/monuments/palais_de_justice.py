"""
Le palais de Justice de Paris, juillet 1880 (#753) : la Conciergerie et ses trois tours rondes au bord de la Seine, la cour du Mai et sa grille, la
façade néo-grecque de la rue de Harlay, et ce que l'incendie de mai 1871 a laissé : un chantier et une aile vide.

La géométrie vient de `pieces` (1880.json de la ville) : chaque aile est un rectangle [p, q, q', p'] dont le côté p → q est la façade ; ce
script ne garde que le style de chacune (AILES). Une tour ronde est un polygone. Le palais n'est donc plus un bloc plein : les cours existent, on
les voit du drone et par-dessus les ailes basses.

- Quai de l'Horloge : façade gothique refaite au XIXe siècle, tours de César et d'Argent, tour Bonbec à créneaux (rehaussée sous le Second Empire).
- `chantier` : l'aile de la Cour de cassation, finie en 1881 seulement ; murs refaits, moitié du toit posée, échafaudage.
- `brulee` : aile du quai des Orfèvres, murs noircis sans toit. L'incendie du 24 mai 1871 est sûr ; la place exacte de ce qui en restait en
  juillet 1880 n'a pas été trouvée : dessin plausible.
- Cour du Mai : grand corps à quatre colonnes, dôme carré, perron, grille dorée d'après une photographie de la façade est.

Hauteurs des tours : relevées sur l'eau-forte de Meryon (1852), la tour de l'Horloge (47 m) servant d'échelle. Dessin plausible : nombre des
fenêtres, ailes sur cour, colonnade. La Sainte-Chapelle et la tour de l'Horloge ont leur propre script.
"""
import math

import formes as f
import gothique as go
import notre_dame as nd
import ordonnance as o

TEXTURES = nd.TEXTURES
ARDOISE, SUIE, DORE, BOIS = '#5f6873', '#4c4640', '#b8923f', '#a5835a'

# id de la pièce → (style de la façade, montée du toit)
AILES = {
    'conciergerie-est': ('gothique', 8.5), 'conciergerie-tours': ('gothique', 8.5), 'conciergerie-ouest': ('gothique', 8.0),
    'cour-de-cassation': ('chantier', 7.0),
    'boulevard-nord': ('colonnes', 5.5), 'mai-nord': ('classique', 5.0), 'mai-centre': ('mai', 5.0), 'mai-sud': ('basse', 2.6),
    'boulevard-sud': ('classique', 5.0), 'orfevres': ('brulee', 0.0),
    'harlay-nord': ('classique', 5.0), 'harlay-centre': ('harlay', 4.0), 'harlay-sud': ('classique', 5.0), 'harlay-angle': ('classique', 5.0),
    'grand-salle-nord': ('cour', 6.5), 'grand-salle-sud': ('cour', 6.5), 'traverse': ('cour', 5.0), 'longue': ('cour', 5.0),
}
TOURS = {'tour-cesar': (22.0, 38.5, False), 'tour-d-argent': (22.0, 38.5, False), 'tour-bonbec': (19.0, 33.0, True)}   # mur, pointe, créneaux


class Patine(nd.Usee):
    """Les fûts d'ordonnance.py demandent la matière `taille` : le même calcaire que les murs, une matière de moins."""

    def ajouter(self, matiere, couleur, sommets, faces, uvs=None):
        super().ajouter('calcaire' if matiere == 'taille' else matiere, couleur, sommets, faces, uvs)


class Plan(nd.Plan):
    def __init__(self, a):
        self.pieces = {p['id']: p for p in a.monument['pieces']}
        self.g = a.sol(*a.monument['repere']['centre'])
        (self.ux, self.uz) = a.monument['repere']['axe']
        self.cx, self.cz = a.monument['repere']['centre']
        self.sol = a.sol
        self.bas = -2.2
        self.a = Patine(a, self.g)
        self.detail = a.detail
        self.pierre, self.claire, self.ombre = a.rgb(nd.PIERRE), a.rgb(nd.CLAIRE), a.rgb(nd.OMBRE)
        self.verre, self.noir, self.plomb = a.rgb(nd.VERRE), a.rgb(nd.NOIR), a.rgb(ARDOISE)
        self.suie, self.dore, self.bois = a.rgb(SUIE), a.rgb(DORE), a.rgb(BOIS)


def construire(a):
    c = Plan(a)
    for ident, (style, montee) in AILES.items():
        p = c.pieces[ident]
        aile(c, [tuple(x) for x in p['emprise']], p['hauteur'], style, montee)
    for ident, (mur, pointe, creneaux) in TOURS.items():
        tour(c, [tuple(x) for x in c.pieces[ident]['emprise']], mur, pointe, creneaux)
    perron(c)
    grille(c, a.monument['murs'])


# ---------- ailes ----------

def aile(c, rect, haut, style, montee):
    p, q, q1, p1 = rect
    faces = [nd.Mur(c, *cote) for cote in ((p, q), (q, q1), (q1, p1), (p1, p))]
    if style == 'brulee':
        for k, m in enumerate(faces):
            ruine(c, m, haut, k)
        f.dessus(c.a, 'couleurs', c.suie, rect, c.g + 0.5)
        return
    for m in faces:
        f.paroi(c.a, 'calcaire', c.pierre, m.p, m.q, c.g + c.bas, c.g + haut)
    couvert = 1.0
    if style == 'chantier':                # le toit n'est posé que sur la moitié la plus à l'est
        couvert = 0.5
        f.dessus(c.a, 'couleurs', c.bois, rect, c.g + haut - 0.6)
    k = couvert
    toit = [p, (p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k), (p1[0] + (q1[0] - p1[0]) * k, p1[1] + (q1[1] - p1[1]) * k), p1]
    f.toit_croupe(c.a, 'couleurs', c.plomb, toit, c.g + haut, montee, 0.45)
    if style == 'chantier' and c.detail:
        fermes(c, rect, haut, montee, couvert)
    FACADES[style](c, faces[0], haut)
    if c.detail:
        cour(c, faces[2], haut)
        for m in faces:
            m.barre(c.claire, -0.2, m.lg + 0.2, haut - 0.5, haut, 0.45)


def travees(m, pas):
    n = max(1, round(m.lg / pas))
    return [m.lg * (k + 0.5) / n for k in range(n)]


def croisee(c, m, u, demi, y0, y1, noir=False, cintre=False):
    """Fenêtre droite ou cintrée : encadrement clair, vitre, croisillons ; allégé : la vitre seule."""
    verre = c.noir if noir else c.verre
    haut = [(u + demi, y1), (u - demi, y1)] if not cintre else [(u + demi * math.cos(math.pi * k / 4), y1 + demi * math.sin(math.pi * k / 4)) for k in range(5)]
    m.pan(verre, [(x, y, 0.05) for x, y in [(u - demi, y0), (u + demi, y0)] + haut], (0, 0, 1))
    if not c.detail:
        return
    d, t = demi + 0.22, y1 + (demi if cintre else 0) + 0.28
    m.pan(c.claire, [(u - d, y0 - 0.22, 0.03), (u + d, y0 - 0.22, 0.03), (u + d, t, 0.03), (u - d, t, 0.03)], (0, 0, 1))
    if not noir:
        m.pan(c.claire, [(u - 0.05, y0, 0.07), (u + 0.05, y0, 0.07), (u + 0.05, y1, 0.07), (u - 0.05, y1, 0.07)], (0, 0, 1))
        y = y0 + (y1 - y0) * 0.62
        m.pan(c.claire, [(u - demi, y - 0.05, 0.07), (u + demi, y - 0.05, 0.07), (u + demi, y + 0.05, 0.07), (u - demi, y + 0.05, 0.07)], (0, 0, 1))


def cour(c, m, haut):
    """Côté cour : deux rangs de fenêtres simples."""
    for u in travees(m, 5.5):
        for y in (2.2, 7.6) if haut < 13 else (2.2, 7.6, 12.6):
            if y + 2.8 < haut - 0.6:
                m.pan(c.verre, [(u - 0.7, y, 0.05), (u + 0.7, y, 0.05), (u + 0.7, y + 2.6, 0.05), (u - 0.7, y + 2.6, 0.05)], (0, 0, 1))


def gothique(c, m, haut):
    """Conciergerie : fenêtres en arc brisé, contreforts, lucarnes à gâble."""
    pas = travees(m, 4.6)
    for k, u in enumerate(pas):
        m.fenetre(u, 0.75, 2.6, 4.6, 1.1, cadre=0.22)
        m.fenetre(u, 0.95, 7.4, 10.6, 1.5, cadre=0.25)
        if k and c.detail:
            x = (u + pas[k - 1]) / 2
            m.pile(x - 0.4, x + 0.4, c.bas, haut - 2.2, 0.7)
        if c.detail and k % 2 == 0:        # lucarne de pierre au bord du toit
            m.barre(c.claire, u - 0.9, u + 0.9, haut, haut + 2.4, 0.1, -2.4)
            m.gable(u, 1.05, haut + 2.4, 1.9, 0.14)
            croisee(c, m, u, 0.5, haut + 0.5, haut + 2.0)
    m.barre(c.claire, 0, m.lg, 6.2, 6.5, 0.25)


def classique(c, m, haut):
    """Rez-de-chaussée à arcades, étage noble, petit étage."""
    for u in travees(m, 4.4):
        croisee(c, m, u, 0.95, 1.4, 3.6, cintre=True)
        croisee(c, m, u, 0.8, 7.2, 10.4)
        if haut > 15:
            croisee(c, m, u, 0.75, 12.2, 14.2)
    for y in (5.6, 11.2):
        m.barre(c.claire, 0, m.lg, y - 0.35, y, 0.3)


def colonnes(c, m, haut):
    """Façade de Duc sur le boulevard : la même, avec des colonnes engagées à l'étage."""
    classique(c, m, haut)
    if c.detail:
        us = travees(m, 4.4)
        for a, b in zip(us, us[1:]):
            colonne(c, m, (a + b) / 2, 5.6, haut - 1.2, 0.42)


def colonne(c, m, u, y0, y1, r, e=0.25, cotes=8):
    x, z = m.xz(u, e)
    o.colonne(c.a, c.claire, x, z, c.g + y0, c.g + y1, r, m.angle, False, cotes)


def basse(c, m, haut):
    """Aile sud de la cour du Mai : un étage et demi, pavillon à colonnes sur la rue."""
    for u in travees(m, 4.0):
        croisee(c, m, u, 0.8, 1.2, 3.6, cintre=True)
        croisee(c, m, u, 0.65, 6.8, 9.0)
    m.barre(c.claire, 0, m.lg, 5.2, 5.6, 0.3)
    if c.detail:
        for u in (0.9, 3.0, 6.9, 9.0):
            colonne(c, m, u, 5.6, haut - 0.7, 0.38, 0.35)


def mai(c, m, haut):
    """Grand corps de la cour du Mai : quatre colonnes, attique à quatre statues et horloge, dôme carré."""
    u = m.lg / 2
    for x in travees(m, 4.1):
        if abs(x - u) > 6.5:
            croisee(c, m, x, 0.95, 5.0, 7.2, cintre=True)
            croisee(c, m, x, 0.85, 10.6, 13.2)
    for x in (u - 4.4, u, u + 4.4):
        croisee(c, m, x, 1.1, 4.6, 7.6, cintre=True)
        croisee(c, m, x, 0.95, 11.0, 13.6)
    m.barre(c.claire, 0, m.lg, 9.2, 9.6, 0.35)
    m.pile(u - 7.4, u + 7.4, haut - 3.2, haut, 1.7)                 # entablement, puis attique en retrait
    base = [m.xz(u - 7.4, 1.0), m.xz(u + 7.4, 1.0), m.xz(u + 7.4, -12.5), m.xz(u - 7.4, -12.5)]
    f.prisme(c.a, 'calcaire', c.pierre, base, c.g + haut, c.g + haut + 2.6)
    # Dôme à quatre pans bombés, terrasson à balustrade
    bas = f.orienter(base)
    for k in range(4):
        t0, t1 = k / 4, (k + 1) / 4
        r0, r1 = (-0.4 - 4.2 * (1 - math.cos(t * math.pi / 2)) for t in (t0, t1))
        go.tronc(c.a, 'couleurs', c.plomb, f.decaler(bas, r0), c.g + haut + 2.6 + 6.6 * math.sin(t0 * math.pi / 2),
                 f.decaler(bas, r1), c.g + haut + 2.6 + 6.6 * math.sin(t1 * math.pi / 2))
    sommet = f.decaler(bas, -4.6)
    f.prisme(c.a, 'couleurs', c.claire, sommet, c.g + haut + 9.2, c.g + haut + 10.2)
    if not c.detail:
        return
    for x in (u - 6.0, u - 2.2, u + 2.2, u + 6.0):
        colonne(c, m, x, 4.2, haut - 3.2, 0.68, 1.0, 12)
        px, pz = m.xz(x, 1.35)
        o.statue(c.a, c.claire, px, pz, c.g + haut + 0.1, 2.9, math.atan2(m.nx, m.nz))
    m.anneau(c.claire, u, haut + 1.4, 0.0, 0.85, 1.06, 14)
    m.anneau(c.dore, u, haut + 1.4, 0.85, 1.05, 1.1, 14)
    for ang, r in ((math.pi / 2 - 5.42 / 12 * 2 * math.pi, 0.45), (math.pi / 2 - 25 / 60 * 2 * math.pi, 0.7)):
        cx, sx = math.cos(ang), math.sin(ang)
        m.pan(c.noir, [(u - sx * 0.05, haut + 1.4 + cx * 0.05, 1.13), (u + cx * r, haut + 1.4 + sx * r, 1.13), (u + sx * 0.05, haut + 1.4 - cx * 0.05, 1.13)], (0, 0, 1))
    for x in travees(m, 6.0):              # œils-de-bœuf du comble
        if abs(x - u) > 9:
            m.barre(c.claire, x - 0.9, x + 0.9, haut, haut + 2.6, 0.1, -4.4)
            m.anneau(c.noir, x, haut + 1.4, 0.0, 0.55, 0.14, 8)


def harlay(c, m, haut):
    """Façade de la rue de Harlay (Duc) : huit colonnes engagées entre de hautes baies, frise."""
    us = travees(m, m.lg / 9)
    for u in us:
        croisee(c, m, u, 1.35, 7.0, 13.2)
    m.barre(c.claire, 0, m.lg, haut - 3.6, haut - 2.9, 0.9)
    m.barre(c.claire, 0, m.lg, 5.4, 5.9, 0.7)
    if c.detail:
        for a, b in zip(us, us[1:]):
            colonne(c, m, (a + b) / 2, 5.9, haut - 3.6, 0.75, 0.35, 12)
        for u in us:
            m.pan(c.ombre, [(u - 0.9, haut - 2.4, 0.04), (u + 0.9, haut - 2.4, 0.04), (u + 0.9, haut - 1.2, 0.04), (u - 0.9, haut - 1.2, 0.04)], (0, 0, 1))


# ---------- l'incendie de 1871 ----------

def tache(c, m, u, demi, y, haut):
    """Suie au-dessus d'une baie."""
    m.pan(c.suie, [(u - demi, y, 0.02), (u + demi, y, 0.02), (u + demi * 0.7, y + haut * 0.7, 0.02), (u, y + haut, 0.02), (u - demi * 0.75, y + haut * 0.6, 0.02)], (0, 0, 1))


def chantier(c, m, haut):
    """Aile refaite, pas finie : baies encore vides, traces de feu à l'ouest, échafaudage devant la moitié sans toit."""
    for u in travees(m, 4.8):
        vide = u > m.lg * 0.45
        croisee(c, m, u, 0.95, 1.4, 3.6, vide, True)
        for y0, y1 in ((7.0, 10.2), (12.4, 14.8)):
            croisee(c, m, u, 0.85, y0, y1, vide)
        if c.detail and u > m.lg * 0.78:
            for y in (4.8, 10.5):
                tache(c, m, u, 1.2, y, 2.6)
    for y in (5.9, 11.4):
        m.barre(c.claire, 0, m.lg, y - 0.35, y, 0.3)
    if c.detail:
        p, q = m.xz(m.lg * 0.5), m.xz(m.lg * 0.98)
        f.echafaudage(c.a, c.bois, p, q, c.g + 5.0, c.g + haut + 1.5, 0.35, 1.1, 3.4, 2.6)


def fermes(c, rect, haut, montee, depuis):
    """Charpente posée, pas encore couverte."""
    p, q, q1, p1 = rect
    for k in range(6):
        t = depuis + (1 - depuis) * (k + 0.6) / 6.4
        a, b = ((r[0] + (s[0] - r[0]) * t, r[1] + (s[1] - r[1]) * t) for r, s in ((p, q), (p1, q1)))
        som = ((a[0] + b[0]) / 2, c.g + haut + montee, (a[1] + b[1]) / 2)
        for x, z in (a, b):
            f.poutre(c.a, 'couleurs', c.bois, (x, c.g + haut, z), som, 0.32)
        f.poutre(c.a, 'couleurs', c.bois, (a[0], c.g + haut, a[1]), (b[0], c.g + haut, b[1]), 0.32)


def ruine(c, m, haut, rang):
    """Mur calciné, à ciel ouvert : baies vides vues des deux côtés, crête irrégulière."""
    us = travees(m, 4.6)
    large = m.lg / len(us)
    for k, u in enumerate(us):
        h = haut - 5.5 * f._bruit(k, rang, 71) ** 2
        p, q = m.xz(u - large / 2), m.xz(u + large / 2)
        teinte = go.ombrer(c.pierre, 0.62 + 0.24 * f._bruit(k, rang, 72))
        f.paroi(c.a, 'calcaire', teinte, p, q, c.g + c.bas, c.g + h)
        p2, q2 = m.xz(u - large / 2, -0.8), m.xz(u + large / 2, -0.8)
        f.paroi(c.a, 'calcaire', go.ombrer(teinte, 0.7), q2, p2, c.g + 0.4, c.g + h)
        f.dessus(c.a, 'couleurs', teinte, [p, q, q2, p2], c.g + h)
        for y0, y1 in ((1.4, 4.0), (6.8, 9.8), (11.6, 13.4)):
            if y1 + 0.6 < h:
                croisee(c, m, u, 0.85, y0, y1, True)
                if c.detail:
                    tache(c, m, u, 1.1, y1 + 0.28, 2.0)


# ---------- tours, perron, grille ----------

def tour(c, poly, mur, pointe, creneaux):
    """Tour ronde à toit conique."""
    a, g = c.a, c.g
    poly = f.orienter(poly)
    x, z = f.centre(poly)
    f.prisme(a, 'calcaire', c.pierre, poly, g + c.bas, g + mur)
    f.cone(a, 'couleurs', c.plomb, f.decaler(poly, -0.7 if creneaux else 0.5), g + mur + (0.4 if creneaux else 0), (x, g + pointe, z))
    if not c.detail:
        return
    for y in (7.0, mur - 3.0):
        f.prisme(a, 'couleurs', c.claire, f.decaler(poly, 0.18), g + y - 0.3, g + y)
    dehors = f.decaler(poly, 0.45)
    f.prisme(a, 'calcaire', c.pierre, dehors, g + mur - 1.3, g + mur)
    f.dessus(a, 'couleurs', c.ombre, dehors[::-1], g + mur - 1.3)
    for k, (p, q) in enumerate(zip(poly, poly[1:] + poly[:1])):
        m = nd.Mur(c, p, q)
        if k % 2 == 0:
            for y in (9.0, 14.0):
                m.fenetre(m.lg / 2, 0.42, y, y + 1.5, 0.5, meneau=False, cadre=0.16)
    if creneaux:
        for p, q in zip(dehors, dehors[1:] + dehors[:1]):
            f.creneaux(a, 'couleurs', c.claire, p, q, g + mur, 1.1, 1.2, 0.8, 0.5, -1.0)
    f.poutre(a, 'couleurs', a.rgb(nd.FER), (x, g + pointe - 0.4, z), (x, g + pointe + 2.6, z), 0.12)


def perron(c):
    """Grand escalier de la cour du Mai et marches de la rue de Harlay : gradins pleins, qu'on ne monte pas."""
    for ident, n in (('perron-mai', 10), ('perron-harlay', 8)):
        p, q, q1, p1 = [tuple(x) for x in c.pieces[ident]['emprise']]      # p → q : la marche du bas
        haut = c.pieces[ident]['hauteur']
        n = n if c.detail else 3
        for k in range(n):
            t = k / n
            a_, b = ((r[0] + (s[0] - r[0]) * t, r[1] + (s[1] - r[1]) * t) for r, s in ((p, p1), (q, q1)))
            f.prisme(c.a, 'couleurs', c.claire if k % 2 else go.ombrer(c.claire, 0.93), [a_, b, q1, p1], c.g + (c.bas if k == 0 else haut * k / n), c.g + haut * (k + 1) / n)


def grille(c, murs):
    """Grille de fer et d'or, d'un pilier à l'autre ; un des vantaux du milieu est resté ouvert (le passage entre les deux lignes)."""
    fer = c.a.rgb(nd.FER)
    for mur in murs:
        p, q = (tuple(x) for x in mur['ligne'])
        m = nd.Mur(c, p, q)
        base = c.sol(*m.xz(m.lg / 2)) - c.g
        haut = mur['hauteur']
        for u in (0.35, m.lg - 0.35):
            x, z = m.xz(u)
            f.boite(c.a, 'couleurs', c.claire if u < 1 and 'nord' in mur['id'] or u > 1 and 'sud' in mur['id'] else fer, x, z, 0.7, 0.7, c.g + base - 0.5, c.g + base + haut + 0.7, m.angle)
            f.cone(c.a, 'couleurs', c.dore, f.rectangle(x, z, 0.5, 0.5, m.angle), c.g + base + haut + 0.7, (x, c.g + base + haut + 1.6, z))
        if not c.detail:
            continue
        for y in (0.3, haut * 0.5, haut - 0.35):
            a_, b = m.pt(0.7, base + y), m.pt(m.lg - 0.7, base + y)
            f.poutre(c.a, 'couleurs', fer, a_, b, 0.09)
        n = round((m.lg - 1.4) / 0.3)
        for k in range(n + 1):
            u = 0.7 + (m.lg - 1.4) * k / n
            for s in (1, -1):              # barreau plat vu des deux côtés, pointe dorée
                m.pan(fer, [(u - 0.03, base + 0.1, 0), (u + 0.03, base + 0.1, 0), (u + 0.03, base + haut, 0), (u - 0.03, base + haut, 0)], (0, 0, s))
                m.pan(c.dore, [(u - 0.06, base + haut, 0), (u + 0.06, base + haut, 0), (u, base + haut + 0.35, 0)], (0, 0, s))


FACADES = {'gothique': gothique, 'classique': classique, 'colonnes': colonnes, 'basse': basse, 'mai': mai, 'harlay': harlay, 'chantier': chantier,
           'cour': cour}
