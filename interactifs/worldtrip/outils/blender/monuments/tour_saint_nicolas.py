"""
Tour Saint-Nicolas de La Rochelle vers 1880 (#719), premier monument détaillé de près.

Donjon achevé en 1384, qui garde l'entrée du port : corps à quatre tourelles rondes engagées, tour carrée plus haute au sud-ouest,
37 m en tout. Le terrain a cédé sous elle : plus de 20 cm de dévers vers l'est.

ÉTAT DE 1880, avant les travaux de Juste Lisch (1884-1888) : parapet arasé au XVIIe siècle, SANS créneaux ; un rang de corbeaux en
partie tombés, des bouts de dalle, de petits toits sur la terrasse, une tourelle d'escalier et un mât (photographies 34FI 3513 et
34FI 3514, gravure de 1868). Aucun échafaudage : on ne le voit qu'en 1884. Rampe et courtine de 1695, à l'est.

Emprise : IGN ; place des tourelles, du cordon et des baies : photographies d'époque et d'aujourd'hui, regardées et non copiées.
Dessin plausible : nombre exact de meurtrières, corbeaux manquants un à un, toits de la terrasse, pente et bas de la rampe (fermée).
"""
import math

import formes as f
import pierre_usee as pu

TEXTURES = {'calcaire': pu.dessin_calcaire}

CLAIR, OCRE, SOMBRE = '#fbf4e4', '#e8d6b4', '#9a9384'
LAUZE, BOIS, FER, NOIR = '#a08f78', '#6b5642', '#4a4641', '#2f2d2a'

CORDON, CORPS, HAUT, ESCALIER = 11.8, 22.6, 30.4, 31.8      # m au-dessus du quai
DEVERS = 0.24                                               # m vers l'est, au sommet
# Angles du corps ; (x, z, centre et rayon de la tourelle ronde)
PLAN = [(18.5, 263.0), (18.0, 254.3, 20.0, 256.2, 3.3), (32.0, 254.3, 29.9, 256.1, 3.3), (33.6, 267.0, 31.2, 264.9, 3.4),
        (25.3, 270.6, 25.5, 268.1, 3.6), (19.5, 269.0)]
CARREE = [(12.7, 267.8), (20.2, 270.6), (22.7, 263.6), (15.2, 260.8)]
ANGLE = math.atan2(2.8, 7.5)
# (x, z visés, appui au-dessus du quai, largeur, hauteur) ; meurtrières de 16 cm
BAIES_CORPS = [
    (24.0, 254, 8.2, 0.75, 1.1), (26.2, 254, 8.2, 0.75, 1.1), (24.0, 254, 15.6, 0.7, 1.0), (26.2, 254, 13.0, 0.16, 1.3), (24.0, 254, 3.2, 0.5, 0.8),
    (31.6, 253.4, 16.0, 0.72, 1.7), (29.0, 252.9, 13.4, 0.16, 1.2), (27.8, 253.5, 17.8, 0.16, 1.2), (32.8, 254.7, 5.0, 0.16, 1.2),
    (19.0, 253.0, 18.6, 0.5, 0.9), (17.2, 254.5, 14.2, 0.16, 1.3), (20.5, 252.9, 5.5, 0.16, 1.2), (21.5, 253.3, 14.6, 0.16, 1.2),
    (17.6, 259.0, 13.8, 0.16, 1.3), (17.6, 259.0, 16.4, 0.16, 1.3), (17.6, 259.0, 8.4, 0.5, 1.2),
    (32.7, 260.4, 17.2, 0.6, 1.1), (32.5, 258.8, 14.0, 0.16, 1.4), (32.9, 261.6, 13.0, 0.16, 1.4),
    (34.5, 265.5, 17.0, 0.4, 0.8), (33.9, 263.0, 14.0, 0.16, 1.2), (33.0, 267.7, 13.4, 0.16, 1.2), (31.4, 268.3, 16.2, 0.16, 1.2),
    (25.5, 271.7, 14.4, 0.16, 1.3), (27.6, 271.0, 17.4, 0.16, 1.2), (23.5, 271.1, 13.2, 0.16, 1.2), (25.5, 271.7, 7.6, 0.16, 1.2),
    (29.3, 269.2, 1.6, 0.55, 0.9), (29.3, 269.2, 15.0, 0.16, 1.3)]
BAIES_CARREE = [
    (13.6, 265.2, 14.0, 1.25, 2.6), (13.6, 265.2, 7.0, 0.16, 1.4), (13.2, 266.6, 24.0, 0.5, 0.9), (14.4, 263.0, 24.0, 0.5, 0.9), (13.8, 264.8, 27.2, 0.45, 0.8),
    (15.2, 268.7, 14.2, 0.16, 1.4), (17.7, 269.7, 14.2, 0.16, 1.4), (15.2, 268.7, 23.6, 0.5, 0.9), (17.7, 269.7, 23.6, 0.5, 0.9),
    (16.4, 269.2, 27.0, 0.45, 0.8), (16.4, 269.2, 2.2, 0.16, 1.3), (15.2, 268.7, 8.6, 0.16, 1.3), (22.0, 265.6, 25.6, 0.4, 0.8)]
RAMPE = (34.2, 38.0, 57.0)                                  # x de la porte, du palier, du bas de l'escalier
SEUIL = 7.0                                                 # m au-dessus du quai : seuil de la porte de 1695
Z_RAMPE = (261.2, 264.6)                                    # mur nord, courtine
COURTINE = [(33.6, 265.6), (45, 266.2), (57, 266.6), (69.5, 267.0)]


class Penchee:
    """Atelier dont tout ce qui dépasse le quai penche vers l'est, de DEVERS au sommet. La rampe, plus récente, reste d'aplomb."""

    def __init__(self, a, quai):
        self.a, self.quai, self.detail, self.rgb = a, quai, a.detail, a.rgb

    def ajouter(self, matiere, couleur, sommets, faces, uvs=None):
        pente = DEVERS / HAUT
        self.a.ajouter(matiere, couleur, [(x + max(0.0, y - self.quai) * pente, y, z) for x, y, z in sommets], faces, uvs)


def construire(a):
    quai = a.sol(24, 262)
    b = Penchee(a, quai)
    lisse = not a.detail
    patine = pu.Patine(a, CLAIR, OCRE, SOMBRE, quai, (quai + CORDON, quai + CORPS - 0.4), 71)
    patine_haute = pu.Patine(a, CLAIR, OCRE, SOMBRE, quai, (quai + CORDON, quai + HAUT - 0.4), 72)
    fruit = [(quai - 1.5, 0.62), (quai + 2.5, 0.38), (quai + 7.5, 0.0)]
    carree = f.orienter(CARREE)
    plan = pu.contour(PLAN, 30 if lisse else 1.6, 30 if lisse else 13)

    def rangs(haut):
        ys = [-1.5, 1.5, 7.5, CORDON - 1.2, CORDON, CORDON + 1.4, haut - 3.2, haut - 1.6, haut] if lisse else [-1.5, 0.3, 1.4, 2.5, 4, 5.7, 7.5, 9.2, 10.6, CORDON, CORDON + 1.4, 15, 17, 19, 20.4]
        return [quai + y for y in ys if y < haut] + ([] if lisse else [quai + haut - k for k in ((0.9, 0) if haut < 25 else (7.5, 5.6, 3.8, 2.2, 0.9, 0))]) + [quai + haut]

    corps = pu.Murs(b, plan, fruit, set(rangs(CORPS)), patine, cache=lambda x, z: dans(x, z, carree))
    tour = pu.Murs(b, decouper(carree, 30 if lisse else 1.5), fruit, set(rangs(HAUT)), patine_haute)
    if not lisse:
        for murs, baies in ((corps, BAIES_CORPS), (tour, BAIES_CARREE)):
            for x, z, y, large, haut in baies:
                bouchee = large > 1.2               # grande baie murée de la tour carrée
                murs.baie(x, z, quai + y, large, haut, 0.22 if bouchee else 0.4, '#a98b62' if bouchee else None)
        corps.baie(33.0, 260.4 + 2.0, quai + SEUIL, 1.3, 2.3, 0.5, BOIS, cintre=True)
    corps.dessiner()
    tour.dessiner()
    for murs in (corps, tour):
        pu.cordon(murs, quai + CORDON)
    couronnement(b, corps, tour, quai, patine)
    terrasse(b, quai, patine)
    if not lisse:
        niche(b, quai, patine)
        breteche(b, quai, patine)
    rampe(a, quai, patine)


def dans(x, z, poly):
    """Vrai dans un polygone convexe orienté (murs vers l'extérieur)."""
    return all((x - p[0]) * f.exterieure(p, q)[0] + (z - p[1]) * f.exterieure(p, q)[1] < 0 for p, q in zip(poly, poly[1:] + poly[:1]))


def decouper(poly, pas):
    res = []
    for p, q in zip(poly, poly[1:] + poly[:1]):
        n = max(1, round(math.dist(p, q) / pas))
        res += [(p[0] + (q[0] - p[0]) * k / n, p[1] + (q[1] - p[1]) * k / n) for k in range(n)]
    return res


# ---------- couronnement arasé ----------

def couronnement(b, corps, tour, quai, patine):
    pierre = patine.unie(24, quai + CORPS - 6, 262)
    for murs, y in ((corps, quai + CORPS), (tour, quai + HAUT)):
        f.dessus(b, 'couleurs', tuple(v * 0.8 for v in pierre[:3]) + (1.0,), murs.plan, y)
    # Tour carrée : corbeaux gardés vers la mer et le chenal seulement
    vers_la_mer = [i for i in tour.visibles if tour.milieu(i)[0] < 14.4 or tour.milieu(i)[1] > 267.9]
    tous, tour.visibles = tour.visibles, vers_la_mer
    if b.detail:
        pu.consoles(corps, quai + CORPS - 0.25, reste=0.82, graine='corps')
        pu.consoles(tour, quai + HAUT - 0.25, reste=0.7, graine='tour')
        garde_corps(b, quai)
    else:
        pu.bandeau(corps, quai + CORPS)
        pu.bandeau(tour, quai + HAUT)
    tour.visibles = tous


def garde_corps(b, quai):
    """Barrière de bois au sud de la terrasse (gravure de 1868)."""
    bois, y = b.rgb(BOIS), quai + CORPS
    pts = [(24.5, 271.1), (27.6, 270.6), (30.6, 268.2), (33.6, 266.8)]
    for p, q in zip(pts, pts[1:]):
        for h in (0.5, 1.0):
            f.poutre(b, 'couleurs', bois, (p[0], y + h, p[1]), (q[0], y + h, q[1]), 0.07)
        for k in range(3):
            x, z = p[0] + (q[0] - p[0]) * k / 3, p[1] + (q[1] - p[1]) * k / 3
            f.poutre(b, 'couleurs', bois, (x, y - 0.05, z), (x, y + 1.05, z), 0.08)


# ---------- terrasse ----------

def volume(b, patine, poly, y0, y1, dessus=True):
    """Petit volume de la même pierre."""
    murs = pu.Murs(b, f.orienter(poly), [(y0, 0.0)], [y0, y1], patine)
    murs.dessiner()
    if dessus:
        f.dessus(b, 'couleurs', tuple(v * 0.85 for v in patine.unie(*murs.point(0, 0, y1))[:3]) + (1.0,), murs.plan, y1)
    return murs


def terrasse(b, quai, patine):
    y, lauze = quai + CORPS, b.rgb(LAUZE)
    f.toit_croupe(b, 'couleurs', lauze, f.rectangle(26.6, 261.6, 8.4, 7.0, 0.1), y + 0.5, 2.3, 0.25)
    volume(b, patine, f.rectangle(26.6, 261.6, 8.4, 7.0, 0.1), y, y + 0.5, False)
    # Guérite carrée de la tourelle nord-est, guérite ronde de la tourelle sud
    volume(b, patine, f.rectangle(30.3, 256.0, 2.7, 2.7, 0.2), y, y + 2.7, False)
    f.cone(b, 'couleurs', lauze, f.decaler(f.rectangle(30.3, 256.0, 2.7, 2.7, 0.2), 0.2), y + 2.7, (30.3, y + 3.9, 256.0))
    volume(b, patine, f.cercle(25.6, 267.4, 1.75, 8), y, y + 2.6, False)
    f.cone(b, 'couleurs', lauze, f.cercle(25.6, 267.4, 2.0, 8), y + 2.6, (25.6, y + 4.5, 267.4))
    f.cone(b, 'couleurs', lauze, f.rectangle(31.0, 264.8, 2.8, 2.8, 0.1), y + 0.02, (31.0, y + 2.2, 264.8))
    # Contre la tour carrée : logis en appentis, tourelle d'escalier et mât
    logis = f.rectangle(20.6, 259.7, 5.0, 4.6, ANGLE)
    volume(b, patine, logis, y, y + 3.6, False)
    f.toit_croupe(b, 'couleurs', lauze, logis, y + 3.6, 1.2, 0.2)
    volume(b, patine, f.rectangle(22.6, 262.6, 3.1, 3.1, ANGLE), y, quai + ESCALIER)
    x, z, h = 22.6, 262.6, quai + ESCALIER
    f.poutre(b, 'couleurs', b.rgb(FER), (x, h, z), (x, h + 4.2, z), 0.12)
    if b.detail:
        for u in (-0.4, 0.5):               # deux jours dans la tourelle, une lucarne dans la guérite
            f.boite(b, 'couleurs', b.rgb(NOIR), 23.1 + u * 0.1, 261.1, 0.2, 0.16, y + 4.2 + 3 * u, y + 5.1 + 3 * u, ANGLE)
        f.boite(b, 'couleurs', b.rgb(NOIR), 30.55, 254.68, 0.6, 0.1, y + 0.9, y + 1.9, 0.2)
        volume(b, patine, f.rectangle(24.6, 260.6, 0.8, 0.8, 0.1), y + 1.5, y + 4.0)


# ---------- détails du pied et des faces ----------

def niche(b, quai, patine):
    """Niche sculptée de la tourelle nord-est, sous le cordon : cadre, dais, écu et figure usée."""
    o, r, t = (29.9, 256.1), 3.3, math.radians(-62)
    cx, cz = o[0] + r * math.cos(t), o[1] + r * math.sin(t)
    ang = t + math.pi / 2

    def bloc(u, large, saillie, y0, y1, ombre=1.0, retrait=0.0):
        d = (saillie - 0.3) / 2 + retrait
        x, z = cx + math.cos(ang) * u + math.cos(t) * d, cz + math.sin(ang) * u + math.sin(t) * d
        f.prisme(b, 'couleurs', patine.unie(x, quai + y0, z, 0.86 * ombre), f.rectangle(x, z, large, saillie + 0.3, ang), quai + y0, quai + y1)
    bloc(0, 1.5, 0.1, 8.0, 11.3, 0.72)
    for u in (-0.82, 0.82):
        bloc(u, 0.2, 0.3, 7.9, 11.4)
    bloc(0, 2.0, 0.42, 7.6, 7.9)
    bloc(0, 2.0, 0.4, 11.4, 11.66, 1.05)
    bloc(0, 1.5, 0.2, 9.0, 9.14)
    bloc(0, 0.7, 0.24, 8.15, 8.9, 1.05)     # écu
    bloc(0, 0.5, 0.26, 9.14, 10.3, 1.0)     # figure
    bloc(0, 0.27, 0.24, 10.3, 10.65, 1.05)
    bloc(-0.45, 0.24, 0.2, 9.14, 9.9)
    bloc(0.45, 0.24, 0.2, 9.14, 9.9)
    bloc(0, 0.9, 0.34, 10.85, 11.2, 1.05)


def breteche(b, quai, patine):
    """Petite loge en encorbellement sous le cordon, à l'angle rentrant du sud : trois corbeaux et un mur."""
    x, z = 20.9, 270.0
    for k in range(3):
        for r in range(2):
            f.boite(b, 'couleurs', patine.unie(x, quai + 8 + r, z, 0.85), x - 0.55 + 0.55 * k, z + 0.2 + 0.18 * r, 0.26, 0.5 + 0.36 * r, quai + 8.5 + 0.4 * r, quai + 8.9 + 0.4 * r)
    volume(b, patine, f.rectangle(x, z + 0.4, 1.5, 0.9), quai + 9.3, quai + 10.9)


# ---------- rampe de 1695 ----------

def bande(a, matiere, patine, p, q, bas, haut_p, haut_q, demi, dalle=0.12):
    """Mur de p à q, de demi-épaisseur `demi`, au couronnement en pente, coiffé d'une dalle qui déborde."""
    n = max(1, round(math.dist(p, q) / (1.8 if a.detail else 40)))
    lg = math.dist(p, q)
    nx, nz = -(q[1] - p[1]) / lg, (q[0] - p[0]) / lg
    for k in range(n):
        t0, t1 = k / n, (k + 1) / n
        (x0, z0), (x1, z1) = ((p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t) for t in (t0, t1))
        h0, h1 = haut_p + (haut_q - haut_p) * t0, haut_p + (haut_q - haut_p) * t1

        def quad(s, ombre, mat, uv):
            teinte = patine.unie if mat == 'couleurs' else patine
            a.ajouter(mat, [teinte(*v, ombre) for v in s], s, [(0, 1, 2, 3)], [uv])
        for cote in (1, -1):
            d = demi * cote
            s = [(x0 + nx * d, bas, z0 + nz * d), (x1 + nx * d, bas, z1 + nz * d), (x1 + nx * d, h1, z1 + nz * d), (x0 + nx * d, h0, z0 + nz * d)]
            uv = [((lg * t0) / pu.MOTIF, bas / pu.MOTIF), (lg * t1 / pu.MOTIF, bas / pu.MOTIF), (lg * t1 / pu.MOTIF, h1 / pu.MOTIF), (lg * t0 / pu.MOTIF, h0 / pu.MOTIF)]
            quad(s if cote == 1 else s[::-1], 1.0, matiere, uv if cote == 1 else uv[::-1])
            e = (demi + dalle) * cote
            s = [(x0 + nx * e, h0, z0 + nz * e), (x1 + nx * e, h1, z1 + nz * e), (x1 + nx * e, h1 + 0.22, z1 + nz * e), (x0 + nx * e, h0 + 0.22, z0 + nz * e)]
            quad(s if cote == 1 else s[::-1], 0.9, 'couleurs', uv)
        e = demi + dalle
        s = [(x0 + nx * e, h0 + 0.22, z0 + nz * e), (x1 + nx * e, h1 + 0.22, z1 + nz * e), (x1 - nx * e, h1 + 0.22, z1 - nz * e), (x0 - nx * e, h0 + 0.22, z0 - nz * e)]
        quad(s, 0.92, 'couleurs', [(0, 0)] * 4)
    for (x, z), h, sens in ((p, haut_p, -1), (q, haut_q, 1)):   # bouts
        s = [(x + nx * demi, bas, z + nz * demi), (x - nx * demi, bas, z - nz * demi), (x - nx * demi, h + 0.22, z - nz * demi), (x + nx * demi, h + 0.22, z + nz * demi)]
        a.ajouter('couleurs', [patine.unie(*v, 0.9) for v in s], s, [(0, 1, 2, 3)[::sens]])


def rampe(a, quai, patine):
    """Courtine et escalier droit jusqu'à la porte du premier étage ; une porte de planches ferme le bas."""
    x0, x1, x2 = RAMPE
    zn, zs = Z_RAMPE
    seuil, pied = quai + SEUIL, a.sol(x2, 263)
    hauts = [quai + h for h in (9.6, 9.0, 7.8, 6.9)]
    for (p, q), (hp, hq) in zip(zip(COURTINE, COURTINE[1:]), zip(hauts, hauts[1:])):
        bande(a, 'calcaire', patine, p, q, min(a.sol(*p), a.sol(*q)) - 0.6, hp, hq, 0.75)
    bande(a, 'calcaire', patine, (x0 - 0.6, zn), (x1, zn), a.sol(x0, zn) - 0.6, seuil + 1.0, seuil + 1.0, 0.3)
    bande(a, 'calcaire', patine, (x1, zn), (x2, zn), a.sol(x1, zn) - 0.6, seuil + 1.0, pied + 1.2, 0.3)
    n = round((seuil - pied) / 0.165) if a.detail else 1
    marche, giron = (seuil - pied) / n, (x2 - x1) / n
    fond = zs + 1.4                         # jusqu'à la courtine
    for k in range(n):
        xa, xb, y = x2 - k * giron, x2 - (k + 1) * giron, pied + (k + 1) * marche
        clair, ombre = patine.unie(xb, y, 263, 0.95), patine.unie(xb, y, 263, 0.72)
        if a.detail:
            a.ajouter('couleurs', ombre, [(xa, y - marche, fond), (xa, y - marche, zn), (xa, y, zn), (xa, y, fond)], [(0, 1, 2, 3)])
            a.ajouter('couleurs', clair, [(xa, y, fond), (xa, y, zn), (xb, y, zn), (xb, y, fond)], [(0, 1, 2, 3)])
        else:
            a.ajouter('couleurs', patine.unie(48, y, 263, 0.85), [(xa, pied, fond), (xa, pied, zn), (xb, seuil, zn), (xb, seuil, fond)], [(0, 1, 2, 3)])
    a.ajouter('couleurs', patine.unie(36, seuil, 263, 0.95), [(x1, seuil, fond), (x1, seuil, zn), (x0 - 1.2, seuil, zn), (x0 - 1.2, seuil, fond)], [(0, 1, 2, 3)])
    # Porte de planches, entre deux piles
    for z in (zn, fond - 0.45):
        f.boite(a, 'calcaire', patine(x2, pied + 1, z), x2 + 0.3, z, 0.75, 0.75, pied - 0.5, pied + 2.5)
        f.boite(a, 'couleurs', patine.unie(x2, pied + 3, z, 0.95), x2 + 0.3, z, 0.95, 0.95, pied + 2.5, pied + 2.7)
    m = (zn + fond - 0.45) / 2
    f.boite(a, 'couleurs', a.rgb(BOIS), x2 + 0.3, m, 0.09, fond - 0.45 - zn - 0.7, pied + 0.05, pied + 2.2)
    if a.detail:
        for y in (0.5, 1.75):
            f.boite(a, 'couleurs', a.rgb(FER), x2 + 0.36, m, 0.06, fond - zn - 1.3, pied + y, pied + y + 0.1)
        for k in range(1, 7):
            f.boite(a, 'couleurs', a.rgb('#4f3f30'), x2 + 0.35, zn + 0.35 + (fond - zn - 1.15) * k / 7, 0.02, 0.03, pied + 0.05, pied + 2.2)
