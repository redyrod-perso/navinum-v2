"""
La tour de l'Horloge du palais de la Cité, juillet 1880 (#753) : tour carrée de 47 m à l'angle du quai et du boulevard, restaurée de 1840 à 1861.

La grande horloge est sur la face du boulevard : fond bleu semé de fleurs de lis d'or sous un auvent cintré, cadran carré à chiffres romains,
la Loi et la Justice de chaque côté. Aiguilles de la grande (minutes) et de la petite (heures) : l'heure de la scène, 5 h 25 de l'après-midi.

Emprise : IGN (angle nord-est du palais). Hauteur publiée : 47 m, girouette comprise. Étages : relevés sur l'eau-forte de Meryon (1852) et sur
un dessin de 1867. Le cadran publié mesure 1,50 m ; il est agrandi à 2,20 m pour rester lisible sur un téléphone. Dessin plausible : inscriptions
(lignes claires), couronnes, moulures ; décor de l'horloge d'avant la restauration de 2012, connu seulement par des images.
"""
import math

import formes as f
import gothique as go
import notre_dame as nd

TEXTURES = nd.TEXTURES
BLEU, OR, OR_SOMBRE, ARDOISE, FOND = '#2f4a86', '#c79a3c', '#8a6a34', '#59626e', '#ece2c4'
SOCLE, CORPS, ENCORBELLEMENT, CORNICHE, TOIT, LANTERNE, HAUT = 9.3, 18.6, 27.6, 31.6, 36.6, 41.4, 47.0
CADRAN = 1.1                               # m : rayon du tour des heures
HEURE = 5 + 25 / 60


class Plan(nd.Plan):
    """Hauteurs depuis le trottoir ; les quatre coins de la tour viennent de l'emprise (nord-ouest, nord-est, sud-est, sud-ouest)."""

    def __init__(self, a):
        coins = a.monument['pieces'][0]['emprise']
        self.coins = [tuple(p) for p in coins]
        self.cx, self.cz = f.centre(self.coins)
        lg = math.hypot(coins[1][0] - coins[0][0], coins[1][1] - coins[0][1])
        self.ux, self.uz = (coins[1][0] - coins[0][0]) / lg, (coins[1][1] - coins[0][1]) / lg
        self.g = a.sol(self.cx, self.cz)
        self.bas = min(a.sol(*p) for p in self.coins) - 0.8 - self.g
        self.a = nd.Usee(a, self.g)
        self.detail = a.detail
        self.pierre, self.claire, self.ombre = a.rgb(nd.PIERRE), a.rgb(nd.CLAIRE), a.rgb(nd.OMBRE)
        self.verre, self.noir, self.plomb = a.rgb(nd.VERRE), a.rgb(nd.NOIR), a.rgb(ARDOISE)

    def murs(self, d=0.0):
        """Faces est (boulevard), nord (quai), ouest, sud, décalées de d."""
        nord_ouest, nord_est, sud_est, sud_ouest = self.carre(d)
        return [nd.Mur(self, *cote) for cote in ((sud_est, nord_est), (nord_est, nord_ouest), (nord_ouest, sud_ouest), (sud_ouest, sud_est))]

    def carre(self, d):
        """L'emprise élargie de d, coins dans le même ordre."""
        res = []
        for x, z in self.coins:
            k = 1 + d / 4.6
            res.append((self.cx + (x - self.cx) * k, self.cz + (z - self.cz) * k))
        return res


def construire(a):
    c = Plan(a)
    faces = c.murs()
    for m in faces:
        f.paroi(c.a, 'calcaire', c.pierre, m.p, m.q, c.g + c.bas, c.g + ENCORBELLEMENT)
    haut = f.orienter(c.carre(0.55))
    f.prisme(c.a, 'calcaire', c.pierre, haut, c.g + ENCORBELLEMENT, c.g + CORNICHE)
    f.dessus(c.a, 'couleurs', c.ombre, haut[::-1], c.g + ENCORBELLEMENT)
    toit(c)
    for k, m in enumerate(faces):
        etages(c, m, k)
    horloge(c, faces[0])


def etages(c, m, k):
    """Bandeaux, contreforts plats, baies étroites, petites fenêtres carrées sous le toit."""
    est = k == 0
    m.barre(c.claire, -0.1, m.lg + 0.1, SOCLE - 0.4, SOCLE, 0.3)
    m.barre(c.claire, -0.1, m.lg + 0.1, CORPS - 0.35, CORPS, 0.25)
    if not c.detail:
        return
    for u in (0.55, m.lg - 0.55):
        m.pile(u - 0.55, u + 0.55, CORPS, ENCORBELLEMENT, 0.22)
    g = m.lg / 2
    for u in (g - 1.3, g + 1.3):
        for y in (19.4, 22.4):
            rectangle(c, m, u, 0.42, y, y + 2.2)
    if not est:                            # la face de l'horloge n'a rien au-dessous d'elle qu'une porte
        for u in (g - 1.6, g + 1.6):
            for y in (10.6, 14.2):
                rectangle(c, m, u, 0.5, y, y + 2.4)
        rectangle(c, m, g, 0.5, 4.2, 6.4)
    else:
        m.fenetre(g, 0.5, 5.6, 6.9, 0.5, meneau=False, cadre=0.18)
        m.pan(c.noir, [(g - 0.55, 0.3, 0.04), (g + 0.55, 0.3, 0.04), (g + 0.55, 4.2, 0.04), (g - 0.55, 4.2, 0.04)], (0, 0, 1))
    large = c.murs(0.55)[k]
    for y, h, e in ((ENCORBELLEMENT - 0.1, 0.45, 0.12), (CORNICHE - 0.4, 0.4, 0.3)):
        large.barre(c.claire, -0.2, large.lg + 0.2, y, y + h, e)
    for i in range(7):                     # corbeaux
        u = m.lg * (i + 0.5) / 7
        m.barre(c.claire, u - 0.22, u + 0.22, ENCORBELLEMENT - 0.9, ENCORBELLEMENT, 0.5)
    for i in range(4):
        rectangle(c, large, large.lg * (i + 0.5) / 4, 0.42, 29.4, 30.5)


def rectangle(c, m, u, demi, y0, y1):
    """Fenêtre droite : appui et linteau clairs, vitre sombre, meneau."""
    m.pan(c.claire, [(u - demi - 0.2, y0 - 0.2, 0.03), (u + demi + 0.2, y0 - 0.2, 0.03), (u + demi + 0.2, y1 + 0.25, 0.03), (u - demi - 0.2, y1 + 0.25, 0.03)], (0, 0, 1))
    m.pan(c.verre, [(u - demi, y0, 0.05), (u + demi, y0, 0.05), (u + demi, y1, 0.05), (u - demi, y1, 0.05)], (0, 0, 1))
    m.pan(c.claire, [(u - demi, (y0 + y1) / 2 - 0.05, 0.07), (u + demi, (y0 + y1) / 2 - 0.05, 0.07), (u + demi, (y0 + y1) / 2 + 0.05, 0.07), (u - demi, (y0 + y1) / 2 + 0.05, 0.07)], (0, 0, 1))


def toit(c):
    """Pavillon d'ardoise, deux souches, lanternon à jour, flèche à chevrons dorés, girouette."""
    a, g, ardoise, dore = c.a, c.g, c.plomb, c.a.rgb(OR)
    bas, haut = f.orienter(c.carre(0.95)), f.orienter(c.carre(-2.6))
    go.tronc(a, 'couleurs', ardoise, bas, g + CORNICHE, haut, g + TOIT)
    f.dessus(a, 'couleurs', ardoise, haut, g + TOIT)
    x, z = c.cx, c.cz
    tour_ = math.atan2(c.uz, c.ux) + math.pi / 8

    def anneau(r):
        return go.anneau(x, z, r, 8, tour_)
    f.prisme(a, 'couleurs', ardoise, anneau(1.75), g + TOIT - 0.6, g + 38.2)
    if not c.detail:
        f.prisme(a, 'couleurs', ardoise, anneau(1.5), g + 38.2, g + LANTERNE)
        f.cone(a, 'couleurs', ardoise, anneau(1.9), g + LANTERNE, (x, g + HAUT, z))
        return
    f.prisme(a, 'couleurs', c.noir, anneau(0.7), g + 38.2, g + LANTERNE, False)
    for px, pz in anneau(1.55):
        f.poutre(a, 'couleurs', ardoise, (px, g + 38.2, pz), (px, g + LANTERNE, pz), 0.24)
    poly = anneau(1.6)
    for p, q in zip(poly, poly[1:] + poly[:1]):
        m = nd.Mur(c, p, q)
        m.barre(ardoise, 0, m.lg, 38.2, 39.0, 0.06)
        m.barre(dore, 0, m.lg, 39.0, 39.1, 0.1)
        m.pan(ardoise, [(0, LANTERNE - 0.9, 0.02), (m.lg / 2, LANTERNE - 0.25, 0.02), (m.lg, LANTERNE - 0.9, 0.02), (m.lg, LANTERNE, 0.02), (0, LANTERNE, 0.02)], (0, 0, 1))
    f.prisme(a, 'couleurs', dore, anneau(1.95), g + LANTERNE, g + LANTERNE + 0.14)
    etapes = 5
    for k in range(etapes):                # plomb et or alternés
        t0, t1 = k / etapes, (k + 1) / etapes
        go.tronc(a, 'couleurs', go.ombrer(dore, 0.85) if k % 2 else ardoise, anneau(1.85 * (1 - t0) + 0.05), g + LANTERNE + 0.14 + 3.7 * t0,
                 anneau(1.85 * (1 - t1) + 0.05), g + LANTERNE + 0.14 + 3.7 * t1)
    f.poutre(a, 'couleurs', c.a.rgb(nd.FER), (x, g + 45.0, z), (x, g + HAUT, z), 0.1)
    dx, _, dz = c.dir(1, 0)
    f.poutre(a, 'couleurs', dore, (x - dx * 0.6, g + 46.5, z - dz * 0.6), (x + dx * 0.6, g + 46.5, z + dz * 0.6), 0.14)
    for s in (-1, 1):
        sx, sz = c.xz(s * 3.1, 1.6)
        f.boite(a, 'calcaire', c.pierre, sx, sz, 1.0, 1.7, g + 32.6, g + 38.4, math.atan2(c.uz, c.ux))


# ---------- l'horloge ----------

def horloge(c, m):
    a, u = c.a, m.lg / 2
    bleu, dore, sombre, fond, noir = a.rgb(BLEU), a.rgb(OR), a.rgb(OR_SOMBRE), a.rgb(FOND), c.noir
    demi, y0, naissance = m.lg / 2 - 0.55, SOCLE + 0.1, 14.2
    montee = demi                          # plein cintre
    contour = [(u - demi, y0)] + [(u - demi * math.cos(math.pi * k / 10), naissance + montee * math.sin(math.pi * k / 10)) for k in range(11)] + [(u + demi, y0)]
    m.pan(bleu, [(*p, 0.06) for p in contour], (0, 0, 1))
    axe = 12.9
    if not c.detail:
        m.pan(dore, [(u - 1.6, axe - 1.6, 0.1), (u + 1.6, axe - 1.6, 0.1), (u + 1.6, axe + 1.6, 0.1), (u - 1.6, axe + 1.6, 0.1)], (0, 0, 1))
        m.pan(fond, [(u + CADRAN * math.cos(math.pi * k / 4), axe + CADRAN * math.sin(math.pi * k / 4), 0.14) for k in range(8)], (0, 0, 1))
        return
    # Auvent : intrados à caissons, tranche dorée
    dehors = [(u + (x - u) * 1.09, y + (0.35 if y > naissance else 0)) for x, y in contour[1:-1]]
    for (p, q), (p1, q1) in zip(zip(contour[1:-1], contour[2:-1]), zip(dehors, dehors[1:])):
        mu, my = (p[0] + q[0]) / 2 - u, (p[1] + q[1]) / 2 - naissance
        m.pan(sombre, [(*p, 0.05), (*q, 0.05), (*q, 1.15), (*p, 1.15)], (-mu, -my - 0.01, 0))
        m.pan(dore, [(*p, 1.15), (*q, 1.15), (*q1, 1.15), (*p1, 1.15)], (0, 0, 1))
        m.pan(c.plomb, [(*p1, 0.0), (*q1, 0.0), (*q1, 1.15), (*p1, 1.15)], (mu, my + 0.01, 0))
    for s in (-1, 1):                      # consoles de l'auvent
        x = u + s * demi * 1.04
        m.barre(dore, x - 0.16, x + 0.16, naissance - 1.3, naissance, 0.9)
    # Semis de fleurs de lis
    for r in range(9):
        for k in range(-5, 6):
            x, y = u + (k + (0.5 if r % 2 else 0)) * 0.72, y0 + 0.35 + r * 0.88
            if abs(x - u) < 2.05 and y < 16.0 or abs(x - u) > demi - 0.25 or (y > naissance and math.hypot(x - u, y - naissance) > demi - 0.4):
                continue
            m.pan(dore, [(x - 0.13, y, 0.08), (x, y - 0.17, 0.08), (x + 0.13, y, 0.08), (x, y + 0.2, 0.08)], (0, 0, 1))
    # Cadre : soubassement et fronton à inscriptions, pilastres, cadran carré
    m.barre(dore, u - 1.75, u + 1.75, axe - 1.75, axe + 1.75, 0.22)
    m.pan(sombre, [(u - 1.5, axe - 1.5, 0.24), (u + 1.5, axe - 1.5, 0.24), (u + 1.5, axe + 1.5, 0.24), (u - 1.5, axe + 1.5, 0.24)], (0, 0, 1))
    for y, demi_ in ((axe - 2.55, 1.45), (axe + 1.95, 1.15)):
        m.barre(dore, u - demi_, u + demi_, y, y + 0.72, 0.26)
        m.pan(noir, [(u - demi_ + 0.12, y + 0.1, 0.28), (u + demi_ - 0.12, y + 0.1, 0.28), (u + demi_ - 0.12, y + 0.62, 0.28), (u - demi_ + 0.12, y + 0.62, 0.28)], (0, 0, 1))
        for k in range(3):
            m.pan(dore, [(u - demi_ + 0.24, y + 0.18 + k * 0.15, 0.29), (u + demi_ - 0.24, y + 0.18 + k * 0.15, 0.29), (u + demi_ - 0.24, y + 0.23 + k * 0.15, 0.29), (u - demi_ + 0.24, y + 0.23 + k * 0.15, 0.29)], (0, 0, 1))
    m.pan(dore, [(u - 1.5, axe + 2.67, 0.3), (u + 1.5, axe + 2.67, 0.3), (u, axe + 3.4, 0.3)], (0, 0, 1))
    m.barre(dore, u - 0.45, u + 0.45, axe + 3.3, axe + 4.1, 0.3)
    for s in (-1, 0, 1):                   # couronnes royales
        m.pan(dore, [(u + s * 0.4 - 0.16, axe + 4.1, 0.28), (u + s * 0.4 + 0.16, axe + 4.1, 0.28), (u + s * 0.4, axe + 4.6, 0.28)], (0, 0, 1))
    # Cadran : tour des heures clair, soleil doré au centre, douze chiffres, deux aiguilles
    m.pan(fond, [(u + (CADRAN + 0.22) * math.cos(2 * math.pi * k / 24), axe + (CADRAN + 0.22) * math.sin(2 * math.pi * k / 24), 0.27) for k in range(24)], (0, 0, 1))
    m.anneau(dore, u, axe, CADRAN + 0.2, CADRAN + 0.32, 0.3, 24)
    for k in range(16):
        t0, t1, r = 2 * math.pi * (k - 0.32) / 16, 2 * math.pi * (k + 0.32) / 16, 0.62 if k % 2 else 0.5
        m.pan(dore, [(u + 0.12 * math.cos(t0), axe + 0.12 * math.sin(t0), 0.29), (u + 0.12 * math.cos(t1), axe + 0.12 * math.sin(t1), 0.29),
                     (u + r * math.cos((t0 + t1) / 2), axe + r * math.sin((t0 + t1) / 2), 0.29)], (0, 0, 1))
    for h in range(1, 13):
        chiffre(m, noir, u, axe, h)
    minutes = (HEURE % 1) * 2 * math.pi
    for angle, longue, large in ((minutes, 1.02, 0.07), (HEURE / 12 * 2 * math.pi, 0.68, 0.12)):
        aiguille(m, noir, u, axe, angle, longue, large)
    m.pan(dore, [(u + 0.1 * math.cos(math.pi * k / 3), axe + 0.1 * math.sin(math.pi * k / 3), 0.35) for k in range(6)], (0, 0, 1))
    # La Loi et la Justice, debout sur leurs consoles
    for s in (-1, 1):
        x = u + s * 2.45
        m.barre(dore, x - 0.42, x + 0.42, axe - 2.1, axe - 1.6, 0.6)
        px, pz = m.xz(x, 0.38)
        nd.o.statue(a, sombre if s > 0 else go.ombrer(dore, 0.9), px, pz, c.g + axe - 1.6, 2.7, math.atan2(m.nx, m.nz), 'plie')


ROMAINS = {1: 'I', 2: 'II', 3: 'III', 4: 'IIII', 5: 'V', 6: 'VI', 7: 'VII', 8: 'VIII', 9: 'IX', 10: 'X', 11: 'XI', 12: 'XII'}
TRAITS = {'I': [((0.5, 0), (0.5, 1))], 'V': [((0.0, 1), (0.5, 0)), ((0.5, 0), (1.0, 1))], 'X': [((0.0, 0), (1.0, 1)), ((0.0, 1), (1.0, 0))]}
LARGEURS = {'I': 0.5, 'V': 0.9, 'X': 0.95}


def chiffre(m, couleur, u, axe, h):
    """Chiffre romain h, debout sur le rayon de son heure, pied vers le centre."""
    ang, haut, mot = h / 12 * 2 * math.pi, 0.34, ROMAINS[h]
    pas = 0.17
    total = sum(LARGEURS[x] for x in mot) * pas
    (rx, ry), (tx, ty) = (math.sin(ang), math.cos(ang)), (math.cos(ang), -math.sin(ang))
    debut = -total / 2
    for lettre in mot:
        l = LARGEURS[lettre] * pas
        for (a0, b0), (a1, b1) in TRAITS[lettre]:
            t = 0.026
            p = [(debut + a0 * l - t, b0), (debut + a0 * l + t, b0), (debut + a1 * l + t, b1), (debut + a1 * l - t, b1)]
            m.pan(couleur, [(u + tx * x + rx * (0.8 + haut * b), axe + ty * x + ry * (0.8 + haut * b), 0.3) for x, b in p], (0, 0, 1))
        debut += l


def aiguille(m, couleur, u, axe, angle, longue, large):
    """Aiguille : contre-aiguille courte, tige, fer de lance."""
    (rx, ry), (tx, ty) = (math.sin(angle), math.cos(angle)), (math.cos(angle), -math.sin(angle))

    def pt(r, t):
        return u + rx * r + tx * t, axe + ry * r + ty * t, 0.33
    m.pan(couleur, [pt(-0.25, -large / 2), pt(-0.25, large / 2), pt(longue * 0.75, large / 2), pt(longue * 0.75, -large / 2)], (0, 0, 1))
    m.pan(couleur, [pt(longue * 0.7, 0), pt(longue * 0.8, large * 1.3), pt(longue, 0), pt(longue * 0.8, -large * 1.3)], (0, 0, 1))
