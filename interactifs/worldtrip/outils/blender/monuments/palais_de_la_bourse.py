"""
Palais de la Bourse (#661), Mathurin Crucy, 1790-1811, tel qu'avant l'agrandissement de 1889-1891 : sur la place du Commerce,
sept fenêtres, une avancée à quatre colonnes doriques et les quatre marins ; à l'ouest, dix colonnes et leurs dix statues.

Emprise : IGN, arrêtée au décrochement des murs latéraux, limite de la partie ajoutée. Ordonnance relevée sur la photographie de
la place avant les comblements (`bourse-photo` de 1880.json), la lithographie de 1863-1864 (`bourse-litho`) et l'état actuel.
Première pièce : les deux premiers sommets de l'emprise donnent la façade de la place. Voir ordonnance.py.
"""
import math

import formes as f
import ordonnance as o

TEXTURES = {'taille': o.dessin_taille, 'croisee': o.dessin_croisee, 'ardoise': o.dessin_ardoise,
            'balustres': o.dessin_balustres, 'modillons': o.dessin_modillons}

PIERRE, CLAIRE, STATUE = '#f3ebd9', '#ece4d2', '#d8cfbb'
OMBRE, BOIS, ARDOISE, BRIQUE = '#3f4144', '#5b4a38', '#7f858d', '#8a4d3a'
SOCLE, MUR, TOIT = 1.2, 13.6, 4.2          # m : soubassement, haut des murs, montée du toit
AVANCEE, COLONNE = 2.4, 5.0                # m : porche de la place
PORTIQUE, GRANDES = 3.0, 10.2              # m : profondeur et hauteur des colonnes de l'ouest


def fenetres(face, claire, u, y0, haute=True, fronton=False):
    """Fenêtre du rez-de-chaussée et fenêtre de l'étage, sur le même axe."""
    for y, h in ((y0 + 1.2, 3.4), (y0 + 7.3, 3.3)) if haute else ((y0 + 7.3, 3.3),):
        face.image('croisee', u - 0.95, u + 0.95, y, y + h)
        face.bloc(claire, u - 1.15, u + 1.15, y - 0.22, y, 0.2)
    face.plaque(claire, u - 1.05, u + 1.05, y0 + 6.35, y0 + 7.08, 0.12, 'balustres')
    if fronton:
        y = y0 + 4.75
        face.bloc(claire, u - 1.2, u + 1.2, y, y + 0.16, 0.25)
        face.poly(claire, [(u - 1.2, y + 0.16), (u + 1.2, y + 0.16), (u, y + 0.75)], 0.2)


def marins(a, est, y):
    """Jean Bart, Duguay-Trouin, Duquesne et Cassard au-dessus des colonnes : gestes et ordre plausibles."""
    for k, (u, bras) in enumerate(zip(axes(est.lg), ('plie', 'baisses', 'tendu', 'plie'))):
        x, z = est.xz(u, AVANCEE - 0.45)
        f.boite(a, 'couleurs', a.rgb(CLAIRE), x, z, 0.8, 0.8, y, y + 0.95, est.angle)
        cap = math.atan2(est.nx, est.nz) + (0.2, -0.1, 0.1, -0.2)[k]
        o.statue(a, a.rgb(STATUE), x, z, y + 0.95, 2.0, cap, bras)
        # Bicorne et basques : des officiers, pas des drapés
        f.boite(a, 'couleurs', a.rgb(STATUE), x, z, 0.44, 0.2, y + 2.8, y + 2.92, math.atan2(est.uz, est.ux))


def axes(lg):
    """Les quatre colonnes de l'avancée, le long de la façade."""
    return [lg / 2 + d for d in (-6.0, -2.0, 2.0, 6.0)]


def clocheton(a, x, z, y, angle):
    claire = a.rgb(CLAIRE)
    f.boite(a, 'couleurs', claire, x, z, 2.2, 2.2, y - 2.5, y + 1.6, angle)
    f.boite(a, 'couleurs', claire, x, z, 2.6, 2.6, y + 1.6, y + 1.8, angle)
    ca, sa = math.cos(angle), math.sin(angle)
    for u in (-0.8, 0.8):
        for v in (-0.8, 0.8):
            f.boite(a, 'couleurs', claire, x + u * ca - v * sa, z + u * sa + v * ca, 0.32, 0.32, y + 1.8, y + 4.0, angle)
    f.boite(a, 'couleurs', claire, x, z, 2.4, 2.4, y + 4.0, y + 4.3, angle)
    o.revolution(a, 'couleurs', a.rgb(ARDOISE), x, z, [(1.25, y + 4.3), (1.05, y + 4.9), (0.35, y + 5.5), (0.1, y + 6.8), (0.0, y + 6.9)], 8)
    if a.detail:
        o.revolution(a, 'couleurs', a.rgb('#6b5a3c'), x, z, [(0.42, y + 2.7), (0.3, y + 3.2), (0.12, y + 3.45)], 8)  # cloche


def construire(a):
    poly = [tuple(p) for p in next(p for p in a.monument['pieces'] if p['id'] == 'corps')['emprise']]
    est = o.Face(a, poly[0], poly[1])
    if f.orienter(poly)[0] != poly[0]:
        raise SystemExit('palais-de-la-bourse : emprise à donner dans le sens de formes.orienter()')
    pierre, claire, ombre, ardoise = a.rgb(PIERRE), a.rgb(CLAIRE), a.rgb(OMBRE), a.rgb(ARDOISE)
    bas = min(a.sol(x, z) for x, z in poly) - 0.6
    y0 = max(a.sol(x, z) for x, z in poly) + 0.1
    y1 = y0 + MUR
    ouest = o.Face(a, poly[2], poly[3])
    fond = [ouest.xz(0, -PORTIQUE), ouest.xz(ouest.lg, -PORTIQUE)]
    corps = [poly[0], poly[1], fond[0], fond[1]]
    cour = f.decaler(poly, 0.45)
    if not a.detail:
        f.prisme(a, 'couleurs', pierre, corps, bas, y1)
        f.prisme(a, 'couleurs', claire, poly, bas, y0 + SOCLE)
        f.prisme(a, 'couleurs', claire, poly, y0 + SOCLE + GRANDES, y1)
        a.ajouter('couleurs', ombre, [(x, y0 + SOCLE + GRANDES, z) for x, z in poly[::-1]], [(0, 1, 2, 3)], None)
        for k in range(10):
            x, z = ouest.xz(0.8 + (ouest.lg - 1.6) * k / 9, -0.8)
            f.cylindre(a, 'couleurs', claire, x, z, 0.5, y0 + SOCLE, y0 + SOCLE + GRANDES, 5, False)
        f.toit_croupe(a, 'couleurs', ardoise, cour, y1, TOIT)
        p = [est.xz(est.lg / 2 + u, e) for u, e in ((-6.7, 0), (6.7, 0), (6.7, AVANCEE), (-6.7, AVANCEE))]
        f.prisme(a, 'couleurs', claire, f.orienter(p), y0 + 5.4, y0 + 6.3)
        x, z = est.xz(est.lg / 2, -5)
        clocheton(a, x, z, y1 + 3.0, est.angle)
        return
    # Murs, soubassement, bandeau, corniche
    f.prisme(a, 'taille', claire, poly, bas, y0 + 0.02)
    u = 0.0
    for p, q in zip(corps, corps[1:] + corps[:1]):
        f.paroi(a, 'taille', pierre, p, q, bas, y1, u)
        u += math.hypot(q[0] - p[0], q[1] - p[1])
    for face, n in ((o.Face(a, poly[1], fond[0]), 8), (o.Face(a, fond[1], poly[0]), 8)):  # rue Thurot et quai
        face.bloc(claire, 0, face.lg, bas, y0 + 0.9, 0.12)
        face.bloc(claire, 0, face.lg, y0 + 5.9, y0 + 6.2, 0.15)
        for k in range(n):
            fenetres(face, claire, (k + 0.5) * face.lg / n, y0, fronton=k % 2 == 0)
    # Façade de la place : 2 + 3 + 2 fenêtres, trois portes sous l'avancée
    lg, m = est.lg, est.lg / 2
    est.bloc(claire, 0, lg, bas, y0 + 0.9, 0.12)
    est.bloc(claire, 0, lg, y0 + 5.9, y0 + 6.2, 0.15)
    for u in (m - 13.2, m - 9.0, m + 9.0, m + 13.2):
        fenetres(est, claire, u, y0)
    for u in (m - 4.0, m, m + 4.0):
        est.plaque(a.rgb(BOIS), u - 1.0, u + 1.0, y0 + 0.5, y0 + 4.0, 0.06)
        est.image('croisee', u - 1.0, u + 1.0, y0 + 2.4, y0 + 4.0, 0.08)
        est.image('croisee', u - 0.95, u + 0.95, y0 + 7.2, y0 + 10.6)
    # Horloge de 1857, entre l'étage et la corniche
    est.bloc(claire, m - 0.85, m + 0.85, y0 + 10.95, y0 + 12.5, 0.18)
    for r, c, e in ((0.66, OMBRE, 0.2), (0.58, '#f4f0e4', 0.22)):
        est.poly(a.rgb(c), [(m + r * math.cos(math.pi * k / 6), y0 + 11.72 + r * math.sin(math.pi * k / 6)) for k in range(12)], e)
    est.plaque(ombre, m - 0.03, m + 0.03, y0 + 11.72, y0 + 12.2, 0.24)
    est.plaque(ombre, m, m + 0.32, y0 + 11.69, y0 + 11.75, 0.24)
    # Avancée : trois marches, quatre colonnes doriques, balcon à balustrade, quatre marins
    for k in range(3):
        d = 0.35 * (2 - k)
        est.bloc(claire, m - 6.9 - d, m + 6.9 + d, bas if k == 0 else y0 + 0.16 * k - 0.05, y0 + 0.16 * (k + 1), AVANCEE + 0.3 + d)
    y = y0 + 0.48
    for u in axes(lg):
        x, z = est.xz(u, AVANCEE - 0.45)
        o.colonne(a, claire, x, z, y, y + COLONNE, 0.42, est.angle, feuilles=False)
        est.bloc(claire, u - 0.4, u + 0.4, y, y + COLONNE, 0.12)
    p = f.orienter([est.xz(m + s * 6.7, e) for s, e in ((-1, 0), (1, 0), (1, AVANCEE), (-1, AVANCEE))])
    f.prisme(a, 'couleurs', claire, p, y + COLONNE, y + COLONNE + 0.8)
    a.ajouter('couleurs', ombre, [(x, y + COLONNE, z) for x, z in p[::-1]], [(0, 1, 2, 3)], None)
    o.corniche(a, claire, p, y + COLONNE + 0.5, 0.35, 0.25)
    o.balustrade(a, claire, p, y + COLONNE + 0.85, 0.9, 0.25)
    marins(a, est, y + COLONNE + 0.85)
    # Façade ouest : mur en retrait, dix colonnes à volutes sur un haut soubassement, dix statues
    mur = o.Face(a, fond[0], fond[1])
    ys, yc = y0 + SOCLE, y0 + SOCLE + GRANDES
    f.prisme(a, 'taille', claire, f.orienter([poly[2], poly[3], fond[1], fond[0]]), bas, ys)
    for k in range(7):
        u = 2.6 + (mur.lg - 5.2) * (k + 0.5) / 7
        fenetres(mur, claire, u, y0 + 0.4, fronton=k % 2 == 1)
    f.prisme(a, 'taille', claire, f.orienter([poly[2], poly[3], fond[1], fond[0]]), yc, y1)
    a.ajouter('couleurs', a.rgb('#a39a86'), [(p_[0], yc, p_[1]) for p_ in f.orienter([poly[2], poly[3], fond[1], fond[0]])[::-1]], [(0, 1, 2, 3)], None)
    cap = math.atan2(ouest.nx, ouest.nz)
    for k in range(10):
        u = 0.85 + (ouest.lg - 1.7) * k / 9
        x, z = ouest.xz(u, -0.85)
        o.colonne(a, claire, x, z, ys, yc, 0.56, ouest.angle, feuilles=False)
        for s in (-1, 1):  # volutes
            ouest.poly(claire, [(u + s * 0.62 + 0.24 * math.cos(math.pi * i / 4), yc - 0.38 + 0.24 * math.sin(math.pi * i / 4)) for i in range(8)], -0.06)
        f.boite(a, 'couleurs', claire, x, z, 0.95, 0.95, y1, y1 + 0.5, ouest.angle)
        o.statue(a, a.rgb(STATUE), x, z, y1 + 0.5, 2.1, cap + (0.15 if k % 3 == 0 else -0.12), ('baisses', 'plie', 'baisses', 'tendu', 'plie')[k % 5])
    o.corniche(a, claire, poly, y1 - 0.7, 0.7, 0.7)
    f.prisme(a, 'couleurs', claire, f.decaler(poly, 0.06), yc + 0.75, yc + 0.92)
    # Toit d'ardoise à quatre pans, souches, clocheton au-dessus de l'entrée
    f.toit_croupe(a, 'ardoise', ardoise, f.decaler(poly, -1.0), y1, TOIT)
    for u, e in ((6, -7), (lg - 6, -7), (6, -20), (lg - 6, -20)):
        x, z = est.xz(u, e)
        f.boite(a, 'couleurs', claire, x, z, 1.9, 0.8, y1, y1 + 4.4, est.angle)
        f.boite(a, 'couleurs', a.rgb(BRIQUE), x, z, 1.5, 0.5, y1 + 4.4, y1 + 4.9, est.angle)
    x, z = est.xz(m, -5)
    clocheton(a, x, z, y1 + 3.0, est.angle)
