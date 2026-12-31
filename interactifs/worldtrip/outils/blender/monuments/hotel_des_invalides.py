"""
L'hôtel des Invalides (Bruant, 1671-1676) et son dôme (Hardouin-Mansart, 1706), vus du bateau, du Champ-de-Mars et du Pont Neuf, juillet 1880 (#836).

Un décor : on n'approche pas à moins de 720 m. Le bateau, dans l'axe de l'esplanade, voit toute la façade et le dôme derrière elle ; d'ailleurs, le dôme
ou sa lanterne dépassent des toits. En 1880 le dôme est doré : le guide de 1881 le dit et date la dorure de 1861. 107 m publiés, croix comprise ; dôme relevé
sur la coupe du XVIIIe siècle et la photographie de Baldus, façade nord sur des photographies d'aujourd'hui, emprise de l'IGN. Dessin plausible : nombre
exact de fenêtres et de lucarnes, dessin des trophées, cours et bâtiments de derrière, réduits à leurs toits.

Même dessin dans les deux versions du modèle ; silhouette plus légère au-delà d'un kilomètre.
Repère : u vers le levant, v vers le sud, 0 à l'axe du dôme ; hauteurs au-dessus de la cour.
"""
import math

import formes as f
import gothique as go
import palais_du_trocadero as pt
import pantheon as pn

TEXTURES = {}
PIERRE, CLAIRE, OMBRE, ARDOISE, VITRE = '#d6c4a0', '#e8dabb', '#7a6b56', '#6f7780', '#59616b'
OR, OR_CLAIR, PLOMB = '#d9a93a', '#efc65a', '#a89a6a'
SOL = 9.5                                  # 36 m d'altitude, la Seine à 26
SOMMET = 107.0
FACADE, DEMI, EPAISSEUR = -227.0, 100.0, 18.0     # v du front nord, demi-longueur, épaisseur du corps
CORNICHE, FAITE = 16.6, 25.4
# Dôme : (rayon, hauteur)
PROFIL = ((13.7, 60.6), (13.6, 63.6), (12.8, 67.4), (11.0, 71.0), (8.2, 74.2), (4.4, 76.6))
# Corps des cours : (u0, u1, v0, v1, corniche, montée du toit)
COURS = ((-51, -35, -209, -106, 15.5, 8.0), (35, 51, -209, -106, 15.5, 8.0), (-100, -84, -209, -106, 15.5, 7.0), (84, 100, -209, -106, 15.5, 7.0),
         (-100, 100, -118, -102, 15.5, 7.0), (-138, -124, -104, 14, 9.0, 5.0), (124, 138, -104, 14, 9.0, 5.0), (-124, -40, -2, 12, 9.0, 5.0),
         (40, 124, -2, 12, 9.0, 5.0))


# Esplanade bordée de plusieurs rangs d'arbres (guide de 1881) ; leur nombre et leur écart : dessin plausible
RANGS, ARBRES = (78.0, 97.0, 116.0), (-880.0, -262.0, 21.0)


def construire(a):
    c = pn.Plan(a, SOL, 'q3-invalides-loin')
    c.pierre, c.claire, c.ombre, c.verre = (a.rgb(x) for x in (PIERRE, CLAIRE, OMBRE, VITRE))
    c.ardoise, c.dore, c.brillant = (a.rgb(x) for x in (ARDOISE, OR, OR_CLAIR))
    front(c)
    portail(c)
    cours(c)
    eglise(c)
    tambour(c)
    dome(c)
    if c.fin:
        arbres(c)


def nord(c, couleur, u0, u1, y0, y1, e):
    """Rectangle sur le front nord, à `e` m devant lui."""
    v = FACADE - e
    c.pan(couleur, [(u0, v, y0), (u1, v, y0), (u1, v, y1), (u0, v, y1)], (0, -1, 0))


def front(c):
    """Deux cents mètres : quatre rangs d'ouvertures, grand toit d'ardoise à lucarnes de pierre, un pavillon à chaque bout."""
    v0, v1 = FACADE, FACADE + EPAISSEUR
    c.boite(-DEMI, DEMI, v0, v1, -3, CORNICHE, 'couleurs', c.pierre, False)
    c.croupe(c.ardoise, -DEMI, DEMI, v0, v1, CORNICHE, FAITE - CORNICHE, 0.6)
    nord(c, c.claire, -DEMI, DEMI, 5.0, 5.6, 0.25)
    nord(c, c.claire, -DEMI, DEMI, CORNICHE - 1.0, CORNICHE + 0.3, 0.7)
    for s in (-1, 1):
        u0, u1 = sorted((s * (DEMI - 15), s * (DEMI + 1)))
        c.boite(u0, u1, v0 - 2.4, v1, -3, CORNICHE + 1.6, 'couleurs', c.claire, False)
        c.croupe(c.ardoise, u0, u1, v0 - 2.4, v1, CORNICHE + 1.6, FAITE - CORNICHE, 0.6)
    if not c.fin:
        for y0, y1 in ((0.6, 3.6), (6.6, 8.8), (10.0, 12.0), (13.2, 14.6)):
            nord(c, c.ombre, -DEMI + 16, DEMI - 16, y0, y1, 0.3)
        return
    pas = 4.0
    for k in range(-24, 25):
        u = k * pas
        if abs(u) < 14 or abs(u) > DEMI - 1:
            continue
        e = 2.7 if abs(u) > DEMI - 15 else 0.3
        for demi, y0, y1 in ((1.15, 0.2, 3.9), (0.75, 6.5, 9.0), (0.75, 10.1, 12.2), (0.7, 13.2, 14.7)):
            nord(c, c.verre, u - demi, u + demi, y0, y1, e)
        if k % 2 == 0 and abs(u) < DEMI - 15:   # lucarne à trophée : œil d'ombre dans la pierre
            c.boite(u - 1.1, u + 1.1, v0 - 0.4, v0 + 3.0, CORNICHE, CORNICHE + 3.6, 'couleurs', c.claire)
            c.pan(c.claire, [(u - 1.1, v0 - 0.4, CORNICHE + 3.6), (u + 1.1, v0 - 0.4, CORNICHE + 3.6), (u, v0 - 0.4, CORNICHE + 4.9)], (0, -1, 0))
            nord(c, c.verre, u - 0.55, u + 0.55, CORNICHE + 1.0, CORNICHE + 2.8, 0.7)
    for k in range(-5, 6):                 # souches de cheminée au faîte
        if k:
            c.boite(k * 16 - 0.9, k * 16 + 0.9, v0 + 7.0, v0 + 11.0, FAITE - 2, FAITE + 2.6, 'couleurs', c.ombre)


def arche(c, couleur, r, y0, yc, e, trou=None):
    """Arc en plein cintre devant le portail ; `trou` : rayon intérieur."""
    n, v = 12, FACADE - e
    pts = [(math.cos(math.pi * k / n), math.sin(math.pi * k / n)) for k in range(n + 1)]
    if trou is None:
        c.pan(couleur, [(-r, v, y0), (r, v, y0), *((r * x, v, yc + r * y) for x, y in pts)], (0, -1, 0))
        return
    for (x0, h0), (x1, h1) in zip(pts, pts[1:]):
        c.pan(couleur, [(trou * x0, v, yc + trou * h0), (r * x0, v, yc + r * h0), (r * x1, v, yc + r * h1), (trou * x1, v, yc + trou * h1)], (0, -1, 0))


def portail(c):
    """Avant-corps du milieu : grand arc au-dessus du toit, relief de Louis XIV à cheval, pilastres, porte."""
    r, yc, v0 = 11.4, 16.0, FACADE - 2.2
    c.boite(-r, r, v0, FACADE + 6, -3, yc, 'couleurs', c.pierre, False)
    n = 12
    for k in range(n):                     # dos de l'arc, en berceau
        t0, t1 = math.pi * k / n, math.pi * (k + 1) / n
        p, q = ((r * math.cos(t), yc + r * math.sin(t)) for t in (t0, t1))
        c.pan(c.ardoise, [(p[0], v0, p[1]), (q[0], v0, q[1]), (q[0], FACADE + 9, q[1]), (p[0], FACADE + 9, p[1])], (math.cos((t0 + t1) / 2), 0, math.sin((t0 + t1) / 2)))
    arche(c, c.pierre, r, yc - 0.1, yc, 2.2)
    arche(c, c.claire, r + 0.2, yc, yc, 2.6, r - 1.9)
    arche(c, c.ombre, 2.4, 0.0, 4.4, 2.6)
    if not c.fin:
        return
    nord(c, c.claire, -r, r, yc - 1.4, yc - 0.3, 2.6)
    for s in (-1, 1):
        for u in (3.6, 6.0, 9.6):
            nord(c, c.claire, s * u - 0.6, s * u + 0.6, 1.0, yc - 1.4, 2.6)
        nord(c, c.verre, s * 7.8 - 0.8, s * 7.8 + 0.8, 8.6, 12.6, 2.5)
    nord(c, c.verre, -1.0, 1.0, 8.6, 12.6, 2.5)
    # Le roi à cheval, entre deux figures : trois taches claires sur le fond du relief
    arche(c, c.ombre, 7.4, yc + 0.6, yc + 0.8, 2.4)
    for u0, u1, y0, y1 in ((-2.6, 2.2, 2.6, 4.8), (-0.9, 0.7, 4.8, 7.2), (-2.4, -1.7, 1.2, 2.6), (1.4, 2.1, 1.2, 2.6), (-5.4, -4.0, 1.2, 4.4), (4.0, 5.4, 1.2, 4.4)):
        nord(c, c.claire, u0, u1, yc + y0, yc + y1, 2.7)


def cours(c):
    """Ce qui est derrière le front, vu seulement d'en haut : des murs et des toits."""
    for u0, u1, v0, v1, y, montee in COURS:
        c.boite(u0, u1, v0, v1, -3, y, 'couleurs', c.pierre, False)
        c.croupe(c.ardoise, u0, u1, v0, v1, y, montee, 0.5)
    # Église des Soldats, de la cour d'honneur au dôme
    c.boite(-12, 12, -104, -26, -3, 19.0, 'couleurs', c.pierre, False)
    c.croupe(c.ardoise, -12, 12, -106, -20, 19.0, 9.0, 0.5)


def eglise(c):
    """Église du Dôme : carré de 55 m à deux ordres, balustrade, avant-corps à fronton au sud."""
    c.boite(-27.5, 27.5, -27.5, 27.5, -3, 29.0, 'couleurs', c.pierre, False)
    c.corps(c.claire, -28.2, 28.2, -28.2, 28.2, 14.0, 15.4)
    c.corps(c.claire, -28.3, 28.3, -28.3, 28.3, 28.4, 30.6, c.a.rgb(PLOMB))
    c.boite(-13.5, 13.5, 26, 32, -3, 30.6, 'couleurs', c.claire)
    c.pan(c.claire, [(-13.5, 32, 30.6), (13.5, 32, 30.6), (0, 32, 35.4)], (0, 1, 0))
    for s in (-1, 1):
        c.pan(c.ardoise, [(s * 13.5, 32, 30.6), (0, 32, 35.4), (0, 14, 35.4), (s * 13.5, 14, 30.6)], (s * 4.8, 0, 13.5))
    if not c.fin:
        return
    for s in (-1, 1):                      # deux rangs de baies sur les flancs, que l'on voit du Champ-de-Mars et des quais
        for v in (-19, 0, 19):
            for y0, y1 in ((4.0, 10.5), (18.5, 25.0)):
                c.pan(c.verre, [(s * 27.8, v - 1.7, y0), (s * 27.8, v + 1.7, y0), (s * 27.8, v + 1.7, y1), (s * 27.8, v - 1.7, y1)], (s, 0, 0))
        for u in (-19, 19):
            for y0, y1 in ((4.0, 10.5), (18.5, 25.0)):
                c.pan(c.verre, [(u - 1.7, s * 27.8, y0), (u + 1.7, s * 27.8, y0), (u + 1.7, s * 27.8, y1), (u - 1.7, s * 27.8, y1)], (0, s, 0))


def tambour(c):
    """Tambour à colonnes jumelées et huit massifs, puis attique à douze fenêtres cintrées et consoles."""
    n = 24 if c.fin else 12
    c.tourner(c.pierre, [(18.4, 29.0), (18.4, 33.6), (17.6, 34.0), (14.6, 34.05), (14.6, 46.4)], n)
    for k in range(12):
        t = 2 * math.pi * (k + 0.5) / 12
        pn.mur(c, c.verre, 14.6 * math.cos(math.pi / n) + 0.3, t, 1.5, 36.4, 43.2, 1.1)
        t = 2 * math.pi * k / 12
        for d in (-0.075, 0.075):
            u, v = 16.7 * math.cos(t + d), 16.7 * math.sin(t + d)
            c.tourner(c.claire, [(0.85, 34.0), (0.72, 44.6), (1.05, 46.2)], 6 if c.fin else 3, u, v)
        if c.fin:                          # massif derrière chaque paire
            cu, cv = math.cos(t), math.sin(t)
            for s in (-1, 1):
                c.pan(c.pierre, [(14.2 * cu - s * 1.5 * cv, 14.2 * cv + s * 1.5 * cu, 34.0), (16.4 * cu - s * 1.5 * cv, 16.4 * cv + s * 1.5 * cu, 34.0),
                                 (16.4 * cu - s * 1.5 * cv, 16.4 * cv + s * 1.5 * cu, 46.2), (14.2 * cu - s * 1.5 * cv, 14.2 * cv + s * 1.5 * cu, 46.2)], (-s * cv, s * cu, 0))
            pn.mur(c, c.pierre, 16.4, t, 1.5, 34.0, 46.2)
    c.anneau(c.ombre, 17.6, 46.0, 14.6, 46.01, -math.pi, math.pi, n)
    c.tourner(c.claire, [(17.3, 45.9), (17.3, 47.4), (18.4, 48.0), (18.4, 48.6), (14.9, 48.7)], n)
    c.tourner(c.pierre, [(14.3, 48.6), (14.3, 58.2), (15.4, 58.8), (15.4, 59.8), (13.9, 60.5)], n)
    for k in range(12):
        t = 2 * math.pi * (k + 0.5) / 12
        if c.fin:
            pn.mur(c, c.claire, 14.3 * math.cos(math.pi / n) + 0.15, t, 1.75, 50.2, 54.6, 1.75)
        pn.mur(c, c.verre, 14.3 * math.cos(math.pi / n) + 0.4, t, 1.3, 50.4, 54.6, 1.3)
        if not c.fin:
            continue
        t = 2 * math.pi * k / 12           # console renversée, puis pot à feu sur la corniche
        cu, cv = math.cos(t), math.sin(t)
        profil = [(14.0, 48.6), (17.4, 48.6), (17.0, 51.0), (15.4, 53.6), (15.0, 58.2), (14.0, 58.2)]
        for s in (-1, 1):
            c.pan(c.claire, [(r * cu - s * 0.7 * cv, r * cv + s * 0.7 * cu, y) for r, y in profil], (-s * cv, s * cu, 0))
        for (r0, y0), (r1, y1) in zip(profil[1:4], profil[2:5]):
            c.pan(c.claire, [(r0 * cu - 0.7 * cv, r0 * cv + 0.7 * cu, y0), (r0 * cu + 0.7 * cv, r0 * cv - 0.7 * cu, y0),
                             (r1 * cu + 0.7 * cv, r1 * cv - 0.7 * cu, y1), (r1 * cu - 0.7 * cv, r1 * cv + 0.7 * cu, y1)], (cu, cv, 0.4))
        c.tourner(c.claire, [(0.5, 59.8), (0.65, 61.2), (0.3, 61.8), (0.0, 63.4)], 4, 14.7 * cu, 14.7 * cv)


def dome(c):
    """Dôme de plomb doré : douze côtes et douze trophées d'or vif, lanterne et flèche tout en or, croix."""
    n = 24 if c.fin else 12
    c.tourner(c.dore, PROFIL, n)
    for k in range(12):
        for t, large, bornes in ((2 * math.pi * k / 12, 0.75, (0, 5)), (2 * math.pi * (k + 0.5) / 12, 1.5, (1, 4))):
            if large > 1 and not c.fin:
                continue
            cu, cv = math.cos(t), math.sin(t)
            for i in range(*bornes):
                (r0, y0), (r1, y1) = PROFIL[i], PROFIL[i + 1]
                d0, d1 = (large * r / PROFIL[0][0] for r in (r0, r1))
                k_ = 1.0 if c.fin and large < 1 else math.cos(math.pi / n)     # la côte est sur une arête, le trophée au milieu d'un pan
                r0, r1 = r0 * k_ + 0.3, r1 * k_ + 0.3
                c.pan(c.brillant if large < 1 else c.a.rgb(PLOMB), [(r0 * cu - d0 * cv, r0 * cv + d0 * cu, y0), (r0 * cu + d0 * cv, r0 * cv - d0 * cu, y0),
                                                                   (r1 * cu + d1 * cv, r1 * cv - d1 * cu, y1), (r1 * cu - d1 * cv, r1 * cv + d1 * cu, y1)], (cu, cv, (r0 - r1) / (y1 - y0)))
            if large > 1:                  # trophée doré sur le plomb du compartiment
                r, y = (PROFIL[2][0] + PROFIL[3][0]) / 2 + 0.55, 69.2
                c.pan(c.brillant, [(r * cu, r * cv, y - 3.0), (r * cu - 1.0 * cv, r * cv + 1.0 * cu, y), (r * cu * 0.86, r * cv * 0.86, y + 2.8), (r * cu + 1.0 * cv, r * cv - 1.0 * cu, y)], (cu, cv, 0.5))
    m = 12 if c.fin else 6
    c.tourner(c.dore, [(4.6, 76.4), (4.6, 77.6), (3.6, 78.4), (4.3, 80.2), (4.3, 81.4), (3.2, 81.5)], m)
    # Lanterne carrée ouverte sur quatre côtés : le ciel passe entre ses piles
    for su in (-1, 1):
        for sv in (-1, 1):
            c.boite(su * 2.2 - 0.6, su * 2.2 + 0.6, sv * 2.2 - 0.6, sv * 2.2 + 0.6, 81.4, 88.6, 'couleurs', c.dore, False)
            if c.fin:                      # une Vertu à chaque angle
                c.tourner(c.brillant, [(0.4, 90.0), (0.5, 91.4), (0.15, 92.2), (0.28, 92.7), (0.0, 93.1)], 4, su * 2.7, sv * 2.7)
    c.corps(c.brillant, -3.3, 3.3, -3.3, 3.3, 88.4, 90.0)
    c.pan(c.ombre, [(-3.2, -3.2, 88.4), (3.2, -3.2, 88.4), (3.2, 3.2, 88.4), (-3.2, 3.2, 88.4)], (0, 0, -1))
    c.tourner(c.dore, [(2.4, 89.9), (1.5, 91.6), (1.0, 92.6), (0.9, 93.4), (0.28, 103.4)], 6 if c.fin else 4)
    c.tourner(c.brillant, [(0.2, 103.2), (0.55, 103.8), (0.2, 104.4)], 6)
    c.croix(c.brillant, 104.0, SOMMET, 0.95, 0.16, 105.9)


def arbres(c):
    """Rangs d'arbres de chaque côté de l'esplanade ; un tronc et une cime ronde pour ceux que le bateau longe, une simple boule plus loin."""
    debut, fin, pas = ARBRES
    for s in (-1, 1):
        for r, rang in enumerate(RANGS):
            v = debut + pas / 2 * (r % 2)
            while v < fin:
                k = int(v) + r * 7 + s
                h = 10.5 + 2.5 * f._bruit(k, r, 836)
                pres = v < -680
                profil = [(0.3, 0.27), (0.36, 0.42), (0.38, 0.62), (0.24, 0.87), (0.0, 1.0)] if pres else [(0.12, 0.1), (0.4, 0.5), (0.25, 0.9)]
                teinte = go.ombrer(c.a.rgb(pt.VERTS[k % 3]), 0.86 + 0.2 * f._bruit(k, 3, 837))
                c.tourner(teinte, [(x * h, y * h - 2.0) for x, y in profil], 7 if pres else 5, s * rang, v)
                if pres:
                    c.tourner(c.ombre, [(0.32, -2.0), (0.24, h * 0.27 - 1.6)], 4, s * rang, v)
                    x, y = profil[0]       # dessous de la cime, que l'on voit du fleuve
                    dessous(c, go.ombrer(teinte, 0.6), s * rang, v, x * h, y * h - 2.0)
                v += pas


def dessous(c, teinte, u, v, r, y):
    c.pan(teinte, [(u + r * math.cos(2 * math.pi * i / 7), v + r * math.sin(2 * math.pi * i / 7), y) for i in range(7)], (0, 0, -1))
