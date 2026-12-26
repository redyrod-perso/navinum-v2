"""
Château des ducs de Bretagne (#664), vers 1880 : sept tours et leurs courtines sombres, à assises de schiste et de granit, autour
d'une cour où se dressent les logis de tuffeau. Le château est alors à l'armée, on ne le visite pas : la cour est fermée.

Ce qui le distingue d'aujourd'hui : plus de tour des Espagnols (elle explose en 1800, un mur à créneaux ferme la brèche) ; pas encore
les restaurations d'après 1880 : ni flèches sur la tour de la Couronne d'Or, ni campanile entre les tours de l'entrée, ni toits sur
le chemin de ronde des tours, ni lucarnes du Grand Logis du côté des douves. Le Grand Gouvernement a ses lucarnes gothiques de 1877.

Emprise : IGN (`pieces` de 1880.json) ; hauteurs relevées sur les photographies de V. Girard et de l'agence Rol, les vues de 1900 à
1910 et l'état actuel ; altitudes comptées au-dessus de l'eau, comme le relief. Nombre et place des baies : dessin plausible.
"""
import math

import formes as f
import gothique as go
import ordonnance as o


def dessin_assises(x, y):
    """Courtine : une assise de granit clair tous les 50 cm, entre des lits minces de schiste sombre."""
    if y % 32 < 11:
        bloc = (x + (7 if y % 32 < 6 else 19)) // 13
        dx = (x + (7 if y % 32 < 6 else 19)) % 13
        k = 0.8 if dx == 0 or y % 32 in (0, 5, 10) else 0.98 + 0.2 * f._bruit(bloc, y // 5, 41)
        return tuple(int(v * k) for v in (158, 156, 158))
    dx = (x + (20 if (y // 32) % 2 else 0)) % 128
    if dx % 43 == 0 or y % 32 == 31:
        return (170, 162, 150)
    v = 238 + int(22 * f._bruit(dx // 43, y // 32, 42)) - 11 + int(8 * f._bruit(x, y, 43)) - 4
    return (v, v - 4, v - 12)


def dessin_machicoulis(x, y):
    """Mâchicoulis bretons : consoles en pyramide renversée tous les 1 m, petits arcs entre elles, linteau clair."""
    dx = abs(x % 64 - 31.5)
    if y < 26:
        return (244, 238, 224) if y > 3 else (196, 190, 178)
    if y < 52 and math.hypot(31.5 - dx, y - 52) > 17 and dx < 31.5:
        return (236, 229, 214)
    large = 19 * (1 - (y - 26) / 118)
    if dx < large:
        return (212, 204, 190) if (y - 26) % 25 < 21 else (140, 133, 122)
    return (112, 107, 101)


def dessin_meneaux(x, y):
    """Fenêtre à croisée de pierre (une image) : encadrement, meneau et traverse, petits plombs."""
    if x < 14 or x > 113 or y < 9 or y > 121:
        return (262, 258, 248)
    if 57 < x < 70 or 44 < y < 54:
        return (246, 240, 226)
    if (x + y) % 14 == 0 or (x - y) % 14 == 0:
        return (66, 68, 72)
    return (92, 98, 106)


TEXTURES = {'assises': dessin_assises, 'machicoulis': dessin_machicoulis, 'meneaux': dessin_meneaux, 'taille': o.dessin_taille,
            'ardoise': o.dessin_ardoise, 'croisee': o.dessin_croisee}

MURAILLE, TUFFEAU, CLAIR, GRANIT = '#a39e96', '#e9e0ca', '#f0e8d4', '#a9a296'
ARDOISE, BAIE, BOIS, BRIQUE, ENDUIT = '#727a83', '#3f4246', '#5d4532', '#a5664d', '#b5aa97'
PIED = 1.0                                          # m : pied des murailles, sous le sol des douves
# Haut du parapet de chaque ouvrage (m au-dessus de l'eau)
TOURS = {'tour-des-jacobins': 20.5, 'tour-de-la-boulangerie': 19.0, 'tour-du-pied-de-biche': 19.0, 'tour-du-port': 17.5,
         'tour-de-la-riviere': 16.0, 'tour-du-fer-a-cheval': 17.5}
COURTINES = {'courtine-ouest': 18.0, 'courtine-du-port': 15.0, 'courtine-de-loire': 15.0, 'courtine-du-levant': 15.0,
             'courtine-nord': 14.5, 'chatelet': 17.5}
COUR = 6.8


def construire(a):
    pieces = {p['id']: f.orienter(p['emprise']) for p in a.monument['pieces']}
    for nom, haut in list(TOURS.items()) + list(COURTINES.items()):
        muraille(a, pieces[nom], haut, nom)
    f.prisme(a, 'assises', a.rgb(MURAILLE), pieces['bastion-saint-pierre'], PIED, 13.0, couleur_dessus=a.rgb('#8d9160'))
    croix_de_lorraine(a, pieces['courtine-du-levant'])
    entree(a, pieces['chatelet'])
    toit_du_fer_a_cheval(a, pieces['tour-du-fer-a-cheval'])
    grand_logis(a, pieces['grand-logis'])
    grand_gouvernement(a, pieces['grand-gouvernement'])
    couronne_d_or(a, pieces['couronne-d-or'])
    f.prisme(a, 'taille', a.rgb(TUFFEAU), pieces['salle-des-gardes'], 18.0, 21.0, couleur_dessus=a.rgb(ARDOISE))
    f.prisme(a, 'assises', a.rgb(MURAILLE), pieces['salle-des-gardes'], PIED, 18.0, couvrir=False)
    harnachement(a, pieces['harnachement'])
    logis_de_la_riviere(a, pieces['petit-gouvernement'], pieces['logis-de-la-riviere'])
    vieux_donjon(a, pieces['vieux-donjon'], pieces['conciergerie'])
    breche(a)


# ---------- murailles ----------

def muraille(a, poly, haut, nom):
    """Mur à assises, bande de mâchicoulis en encorbellement, parapet. Un côté court entre deux ouvrages n'a pas de bande."""
    pierre = a.rgb(MURAILLE)
    bande = haut - 3.6
    f.prisme(a, 'assises', pierre, poly, PIED, bande + (2.0 if a.detail else 3.6), couvrir=not a.detail, couleur_dessus=a.rgb(GRANIT))
    if not a.detail:
        return
    large = f.decaler(poly, 0.55)
    u = 0.0
    n = len(poly)
    for i in range(n):
        p, q, pl, ql = poly[i], poly[(i + 1) % n], large[i], large[(i + 1) % n]
        lg = math.dist(p, q)
        s = [(p[0], bande, p[1]), (q[0], bande, q[1]), (ql[0], bande + 2.0, ql[1]), (pl[0], bande + 2.0, pl[1])]
        a.ajouter('machicoulis', go.ombrer(pierre, 1.35), s, [(0, 1, 2, 3)], [[(u / 2, 0), ((u + lg) / 2, 0), ((u + lg) / 2, 1), (u / 2, 1)]])
        u += lg
    f.prisme(a, 'assises', pierre, large, bande + 2.0, haut, couleur_dessus=a.rgb(GRANIT))
    f.prisme(a, 'couleurs', a.rgb(GRANIT), f.decaler(large, 0.1), haut - 0.25, haut + 0.02)
    if nom.startswith('tour'):
        cx, cz = f.centre(poly)
        for i in range(0, n, 2):        # canonnières et petites baies
            face = o.Face(a, poly[i], poly[(i + 1) % n])
            m = face.lg / 2
            face.plaque(a.rgb(BAIE), m - 0.55, m + 0.55, 6.6, 7.1, 0.05)
            if i % 4 == 0:
                face.plaque(a.rgb(GRANIT), m - 0.75, m + 0.75, bande - 4.2, bande - 2.0, 0.04)
                face.plaque(a.rgb(BAIE), m - 0.5, m + 0.5, bande - 4.0, bande - 2.2, 0.07)
        parapet = [o.Face(a, large[i], large[(i + 1) % n]) for i in range(1, n, 2)]
        for face in parapet:            # embrasures
            face.plaque(a.rgb(BAIE), face.lg / 2 - 0.45, face.lg / 2 + 0.45, haut - 1.1, haut - 0.35, 0.05)


def croix_de_lorraine(a, poly):
    """Emblème du duc de Mercœur, en pierre claire sur la courtine du Levant qu'il a surélevée (fin du XVIe siècle)."""
    if not a.detail:
        return
    face = o.Face(a, *cote_vers(poly, 720.0, -330.0))
    for k in range(5):
        u = face.lg * (k + 0.6) / 5.2
        for demi, y0, y1 in ((0.14, 7.6, 10.4), (0.6, 9.5, 9.8), (0.85, 8.6, 8.9)):
            face.plaque(a.rgb(CLAIR), u - demi, u + demi, y0, y1, 0.05)


def cote_vers(poly, x, z):
    """Côté du polygone dont le milieu est le plus proche de (x, z)."""
    n = len(poly)
    i = min(range(n), key=lambda k: math.dist(((poly[k][0] + poly[(k + 1) % n][0]) / 2, (poly[k][1] + poly[(k + 1) % n][1]) / 2), (x, z)))
    return poly[i], poly[(i + 1) % n]


def entree(a, poly):
    """Entre les deux tours : grande porte et petite porte, rainures des ponts-levis, armoiries martelées ; chaussée à parapets."""
    r = a.monument['repere']
    face = o.Face(a, *cote_vers(poly, *r['porte']))
    m, y = face.lg / 2, a.sol(*face.xz(face.lg / 2, 0.6))
    face.baie(a.rgb(BAIE), m + 0.6, 1.5, y - 0.4, y + 2.8, 0.06)
    if not a.detail:
        return
    face.poly(a.rgb(GRANIT), [(m - 1.4, y), (m + 2.6, y), (m + 2.6, y + 8.2), (m - 1.4, y + 8.2)], 0.04)
    face.baie(a.rgb(GRANIT), m + 0.6, 1.8, y - 0.4, y + 2.8, 0.05)
    face.baie(a.rgb(BAIE), m + 0.6, 1.5, y - 0.4, y + 2.8, 0.08)
    face.plaque(a.rgb(BOIS), m - 0.8, m + 2.0, y - 0.3, y + 2.6, 0.1)
    face.baie(a.rgb(BAIE), m - 2.1, 0.5, y - 0.2, y + 1.7, 0.08)
    for u in (m - 0.75, m + 1.95, m - 2.1):
        face.plaque(a.rgb(BAIE), u - 0.14, u + 0.14, y + 4.6 if u > m - 2 else y + 2.8, y + 7.8, 0.09)
    for (x0, z0), (x1, z1) in r['parapets']:
        n = 7                               # par morceaux : le mur suit la pente de la chaussée
        bords = [(x0 + (x1 - x0) * k / n, z0 + (z1 - z0) * k / n) for k in range(n + 1)]
        for (xa, za), (xb, zb) in zip(bords, bords[1:]):
            s = max(a.sol(xa, za), a.sol(xb, zb))
            f.boite(a, 'taille', a.rgb(GRANIT), (xa + xb) / 2, (za + zb) / 2, math.dist((xa, za), (xb, zb)), 0.5, s - 4, s + 1.0, math.atan2(zb - za, xb - xa))
    (p, _), (q, _) = r['parapets']       # grille entre deux piles, au bord de la place
    for x, z in (p, q):
        s = a.sol(x, z)
        f.boite(a, 'taille', a.rgb(ENDUIT), x, z, 0.95, 0.95, s - 1, s + 3.4)
        f.boite(a, 'couleurs', a.rgb(GRANIT), x, z, 1.25, 1.25, s + 3.4, s + 3.7)


def breche(a):
    """Mur percé de créneaux qui ferme la brèche de l'explosion."""
    for m in a.monument['murs']:
        if m['id'] != 'breche':
            continue
        for p, q in zip(m['ligne'], m['ligne'][1:]):
            haut = 12.0
            face = f.rectangle((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, math.dist(p, q) + 0.5, m['epaisseur'], math.atan2(q[1] - p[1], q[0] - p[0]))
            f.prisme(a, 'taille', a.rgb(ENDUIT), face, PIED, haut - 1.0)
            if a.detail:
                f.creneaux(a, 'taille', a.rgb(ENDUIT), p, q, haut - 1.0, 1.0, 1.6, 0.6, 0.6, 1, -0.3)
            else:
                f.prisme(a, 'taille', a.rgb(ENDUIT), face, haut - 1.0, haut - 0.4)


def toit_du_fer_a_cheval(a, poly):
    """Pavillon de la plate-forme : murs bas et haut toit d'ardoise à faîtage court (vues de 1850 à 1880)."""
    cx, cz, angle = a.monument['repere']['pavillon']
    murs = f.rectangle(cx, cz, 15.0, 11.5, angle)
    f.prisme(a, 'taille', a.rgb(TUFFEAU), murs, 17.0, 20.0, couvrir=False)
    f.toit_croupe(a, 'ardoise', a.rgb(ARDOISE), murs, 20.0, 11.0, 0.5)
    if a.detail:
        for p, q in zip(murs, murs[1:] + murs[:1]):
            face = o.Face(a, p, q)
            for t in (0.3, 0.7):
                face.image('croisee', face.lg * t - 0.5, face.lg * t + 0.5, 17.9, 19.5)


# ---------- logis ----------

def grand_cote(poly):
    """Rectangle orienté, son grand côté en premier."""
    return poly if math.dist(poly[0], poly[1]) >= math.dist(poly[1], poly[2]) else poly[1:] + poly[:1]


def a_pignons(a, poly, y0, haut, mur, matiere='taille', toit='ardoise', pignons=True):
    """Toit à deux versants sur un rectangle, faîtage le long du grand côté, pignons du mur."""
    r = grand_cote(poly)
    m0, m1 = (((r[i][0] + r[j][0]) / 2, haut, (r[i][1] + r[j][1]) / 2) for i, j in ((3, 0), (1, 2)))
    cx, cz = f.centre(r)
    for i, j, s0, s1 in ((0, 1, m1, m0), (2, 3, m0, m1)):
        mx, mz = (r[i][0] + r[j][0]) / 2 - cx, (r[i][1] + r[j][1]) / 2 - cz
        go.pan(a, toit, a.rgb(ARDOISE), [(r[i][0], y0, r[i][1]), (r[j][0], y0, r[j][1]), s0, s1], (mx, 3, mz))
    if pignons:
        for i, j, m in ((3, 0, m0), (1, 2, m1)):
            go.pan(a, matiere, mur, [(r[i][0], y0, r[i][1]), (r[j][0], y0, r[j][1]), m], (m[0] - cx, 0, m[2] - cz))
    return r, m0, m1


def cote_cour(a, r):
    """Face du grand côté qui regarde la cour."""
    cour = a.monument['repere']['cour']
    return o.Face(a, *min(((r[0], r[1]), (r[2], r[3])), key=lambda s: math.dist(((s[0][0] + s[1][0]) / 2, (s[0][1] + s[1][1]) / 2), cour)))


def lucarne(a, face, u, y, large=2.4, haut=3.4, gable=4.4):
    """Grande lucarne gothique : mur, croisée, gâble à crochets entre deux pinacles, petit toit derrière."""
    clair = a.rgb(CLAIR)
    face.bloc(clair, u - large / 2, u + large / 2, y, y + haut, 0.12, 'taille', depuis=-3.0)
    face.image('meneaux', u - large * 0.33, u + large * 0.33, y + 0.4, y + haut - 0.3, 0.17)
    go.gable(face, clair, u, large * 0.6, y + haut - 0.1, gable, 0.2, 0.25, -0.2)
    d0, d1 = face.pt(u, y + haut + gable * 0.55, 0.0), face.pt(u, y + haut + gable * 0.55, -4.6)
    for s in (-1, 1):
        go.pan(a, 'ardoise', a.rgb(ARDOISE), [face.pt(u + s * large / 2, y + haut, 0), face.pt(u + s * large / 2, y + haut, -3.4), d1, d0], (face.ux * s, 1, face.uz * s))
        x, z = face.xz(u + s * large * 0.62, 0.15)
        go.pinacle(a, clair, x, z, y + haut * 0.5, 0.34, 1.9, 4.2, face.angle, 0)


def souche(a, x, z, y0, y1, lu, lv, angle, couleur=BRIQUE):
    f.boite(a, 'couleurs', a.rgb(couleur), x, z, lu, lv, y0, y1, angle)
    if a.detail:
        f.boite(a, 'couleurs', a.rgb(CLAIR), x, z, lu + 0.25, lv + 0.25, y1 - 0.7, y1 - 0.35, angle)


def grand_logis(a, poly):
    """Façade unie sur la cour, cinq grandes lucarnes ; du côté des douves, la courtine sombre, puis le mur clair sous le toit nu."""
    mur, eaux, faite = a.rgb(TUFFEAU), 23.8, 37.0
    f.prisme(a, 'taille', mur, poly, COUR - 1, eaux, couvrir=False)
    r, m0, m1 = a_pignons(a, poly, eaux, faite, mur)
    cour = cote_cour(a, r)
    dehors = o.Face(a, *((r[2], r[3]) if cour.p == r[0] else (r[0], r[1])))
    # Courtine haute de 18 m sous le logis, du côté des douves
    e = 0.7
    f.prisme(a, 'assises', a.rgb(MURAILLE), [dehors.xz(0, e), dehors.xz(dehors.lg, e), dehors.xz(dehors.lg, -1), dehors.xz(0, -1)], PIED, 19.6)
    if a.detail:
        s = [dehors.pt(0, 19.0, e), dehors.pt(dehors.lg, 19.0, e), dehors.pt(dehors.lg, 21.0, e + 0.6), dehors.pt(0, 21.0, e + 0.6)]
        a.ajouter('machicoulis', go.ombrer(a.rgb(MURAILLE), 1.45), s, [(0, 1, 2, 3)], [[(0, 0), (dehors.lg / 2, 0), (dehors.lg / 2, 1), (0, 1)]])
        dehors.bloc(a.rgb(GRANIT), 0, dehors.lg, 21.0, 22.0, e + 0.6, 'assises')
    for t in (0.06, 0.4, 0.62, 0.97):
        x, z = (m0[0] + (m1[0] - m0[0]) * t, m0[2] + (m1[2] - m0[2]) * t)
        souche(a, x, z, faite - 2.0, faite + 2.6, 1.1, 2.4, cour.angle)
    n = 5
    for k in range(n):
        u = cour.lg * (k + 0.6) / (n + 0.2)
        if not a.detail:
            cour.bloc(a.rgb(CLAIR), u - 1.3, u + 1.3, eaux, eaux + 5.0, 0.1, depuis=-2.5)
            continue
        lucarne(a, cour, u, eaux - 0.2, 2.8 if k % 2 == 0 else 2.2)
        for y, h, large in ((COUR + 8.6, 2.5, 1.7), (COUR + 13.3, 2.2, 1.7)):
            q = large if k % 2 == 0 else 1.1
            cour.image('meneaux', u - q / 2, u + q / 2, y, y + h)
            cour.bloc(a.rgb(CLAIR), u - q / 2 - 0.2, u + q / 2 + 0.2, y + h, y + h + 0.2, 0.18, dessous=True)
        cour.plaque(a.rgb(BOIS if k in (1, 3) else BAIE), u - 0.6, u + 0.6, COUR if k in (1, 3) else COUR + 1.8, COUR + 2.4 if k in (1, 3) else COUR + 3.2, 0.05)
    if a.detail:
        cour.bloc(a.rgb(CLAIR), 0, cour.lg, eaux - 0.4, eaux, 0.3, dessous=True)
        for t in (0.12, 0.35, 0.58, 0.82):      # jours étroits de la courtine et du dernier étage
            dehors.plaque(a.rgb(BAIE), dehors.lg * t - 0.3, dehors.lg * t + 0.3, 12.0, 14.4, e + 0.05)
            dehors.plaque(a.rgb(BAIE), dehors.lg * t - 0.5, dehors.lg * t + 0.5, 22.3, 23.4, 0.05)
        sud = o.Face(a, *min(((r[1], r[2]), (r[3], r[0])), key=lambda s: -(s[0][1] + s[1][1])))
        for u, y in ((0.35, 24.5), (0.62, 24.5), (0.5, 28.4), (0.5, 17.5)):
            sud.plaque(a.rgb(BAIE), sud.lg * u - 0.45, sud.lg * u + 0.45, y, y + 1.5, 0.05)


def grand_gouvernement(a, poly):
    """Façade classique du XVIIe siècle à grandes fenêtres, perron à deux volées et baldaquin ; lucarnes gothiques de 1877."""
    mur, eaux, faite = a.rgb(TUFFEAU), 21.5, 32.5
    f.prisme(a, 'taille', mur, poly, PIED, eaux, couvrir=False)
    r, m0, m1 = a_pignons(a, poly, eaux, faite, mur)
    cour = cote_cour(a, r)
    for t in (0.08, 0.5, 0.96):
        souche(a, m0[0] + (m1[0] - m0[0]) * t, m0[2] + (m1[2] - m0[2]) * t, faite - 2, faite + 2.4, 1.0, 2.2, cour.angle)
    if not a.detail:
        return
    n = 7
    for k in range(n):
        u = cour.lg * (k + 0.5) / n
        if k == n // 2:
            continue
        for y, h in ((COUR + 4.6, 3.4), (COUR + 10.2, 2.8)):
            cour.image('croisee', u - 0.8, u + 0.8, y, y + h)
        cour.plaque(a.rgb(BAIE), u - 0.5, u + 0.5, COUR + 0.8, COUR + 2.4, 0.05)
        lucarne(a, cour, u, eaux - 0.2, 2.0, 2.8, 3.4)
    cour.bloc(a.rgb(CLAIR), 0, cour.lg, eaux - 0.45, eaux, 0.35, dessous=True)
    m, clair = cour.lg / 2, a.rgb(CLAIR)
    cour.bloc(clair, m - 2.2, m + 2.2, COUR, eaux, 0.35, 'taille')
    cour.baie(clair, m, 2.3, eaux, eaux + 0.4, 0.35, 8, 1.9)
    cour.image('croisee', m - 0.85, m + 0.85, COUR + 10.2, COUR + 13.0, 0.4)
    cour.baie(a.rgb(BAIE), m, 0.9, COUR + 3.6, COUR + 6.2, 0.4)
    cour.bloc(clair, m - 3.0, m + 3.0, COUR - 0.5, COUR + 3.6, 3.0, 'taille')
    for s in (-1, 1):
        x, z = cour.xz(m + s * 1.7, 2.4)
        o.colonne(a, clair, x, z, COUR + 3.6, COUR + 6.9, 0.2, cour.angle, False, 8)
        for k in range(8):      # volées courbes, en marches
            t = math.pi / 2 * (k + 0.5) / 8
            x, z = cour.xz(m + s * (3.0 + 5.0 * math.sin(t)), 1.6 + 2.6 * (1 - math.cos(t)))
            f.boite(a, 'couleurs', clair, x, z, 1.15, 2.3, COUR - 0.5, COUR + 3.6 - 0.45 * (k + 0.5), cour.angle + s * t * 0.75)
    toit = [cour.xz(m + u, e) for u, e in ((-2.2, 0.3), (2.2, 0.3), (2.2, 2.8), (-2.2, 2.8))]
    f.prisme(a, 'couleurs', clair, toit, COUR + 6.9, COUR + 7.3)
    f.toit_croupe(a, 'ardoise', a.rgb(ARDOISE), toit, COUR + 7.3, 1.5, 0.2)


def couronne_d_or(a, poly):
    """Tour des escaliers, entre les deux logis : baies étagées, deux étages de loggias aveuglées, toit bas (les flèches ont disparu)."""
    tuffeau, clair, haut = a.rgb(CLAIR), a.rgb(TUFFEAU), 38.0
    f.prisme(a, 'taille', tuffeau, poly, COUR - 1, haut, couvrir=False)
    cx, cz = f.centre(poly)
    f.cone(a, 'ardoise', a.rgb(ARDOISE), f.decaler(poly, 0.45), haut, (cx, haut + 2.4, cz))
    if not a.detail:
        return
    for y in (13.0, 19.5, 26.0, 29.6, 33.8):
        f.prisme(a, 'couleurs', clair, f.decaler(poly, 0.25), y - 0.3, y)
    f.prisme(a, 'couleurs', clair, f.decaler(poly, 0.45), haut - 0.6, haut)
    for i, p in enumerate(poly):
        face = o.Face(a, p, poly[(i + 1) % len(poly)])
        m = face.lg / 2
        for k, y in enumerate((9.0, 15.2, 21.6)):
            if (i + k) % 2 == 0:
                face.image('meneaux', m - 0.55, m + 0.55, y, y + 2.0)
        for y in (29.9, 34.1):              # arcades des loggias, murées jusqu'aux restaurations de 1892-1907
            face.baie(clair, m, face.lg * 0.36, y, y + 2.1, 0.05)
            face.baie(go.ombrer(clair, 0.7), m, face.lg * 0.27, y + 0.1, y + 2.0, 0.09)


def harnachement(a, poly):
    """Magasin d'artillerie de 1784 : enduit et chaînes de pierre, treize travées, travée de levage au milieu, haut toit en croupe."""
    eaux, enduit, clair = 17.2, a.rgb(ENDUIT), a.rgb(CLAIR)
    f.prisme(a, 'couleurs', enduit, poly, COUR - 1.5, eaux, couvrir=False)
    f.toit_croupe(a, 'ardoise', a.rgb(ARDOISE), poly, eaux, 9.5, 0.5)
    if not a.detail:
        return
    f.prisme(a, 'couleurs', clair, f.decaler(poly, 0.35), eaux - 0.45, eaux, couvrir=False)
    for p, q in zip(poly, poly[1:] + poly[:1]):
        face = o.Face(a, p, q)
        n = 13 if face.lg > 30 else 5
        for u in (0.0, face.lg - 0.8):
            face.bloc(clair, u, u + 0.8, COUR - 1, eaux - 0.4, 0.08)
        for k in range(n):
            u = face.lg * (k + 0.5) / n
            if n == 13 and k == 6:
                face.bloc(clair, u - 1.8, u + 1.8, COUR - 1, eaux + 3.8, 0.15, 'taille', depuis=-3)
                for y in (COUR, COUR + 5.6, COUR + 10.6):
                    face.plaque(a.rgb(BOIS), u - 1.25, u + 1.25, y, y + (3.6 if y < 13 else 2.9), 0.2)
                f.toit_croupe(a, 'ardoise', a.rgb(ARDOISE), [face.xz(u - 1.9, 0.3), face.xz(u + 1.9, 0.3), face.xz(u + 1.9, -5), face.xz(u - 1.9, -5)], eaux + 3.8, 1.2)
                continue
            face.image('croisee', u - 0.8, u + 0.8, COUR + 0.9, COUR + 3.7)
            face.image('croisee', u - 0.8, u + 0.8, COUR + 5.8, COUR + 8.6)
            if n == 13 and 1 <= k <= 11 and k not in (5, 7):      # lucarnes carrées
                face.bloc(clair, u - 0.8, u + 0.8, eaux + 0.4, eaux + 2.4, -0.4, depuis=-3.0)
                face.plaque(a.rgb(BAIE), u - 0.5, u + 0.5, eaux + 0.8, eaux + 2.1, -0.35)


def logis_de_la_riviere(a, petit, haut):
    """Petit Gouvernement, son mur dans la courtine de Loire et ses hautes souches ; maison de quatre étages contre la tour."""
    mur = a.rgb(ENDUIT)
    f.prisme(a, 'assises', a.rgb(MURAILLE), petit, PIED, 17.0, couvrir=False)
    r, m0, m1 = a_pignons(a, petit, 17.0, 22.5, mur)
    for t, h in ((0.05, 28.0), (0.6, 26.0)):
        souche(a, m0[0] + (m1[0] - m0[0]) * t, m0[2] + (m1[2] - m0[2]) * t, 19.0, h, 1.4, 2.6, o.Face(a, r[0], r[1]).angle)
    f.prisme(a, 'couleurs', mur, haut, 15.0, 24.0, couvrir=False)
    f.prisme(a, 'assises', a.rgb(MURAILLE), haut, PIED, 15.0, couvrir=False)
    f.toit_croupe(a, 'ardoise', a.rgb(ARDOISE), haut, 24.0, 4.8, 0.4)
    cx, cz = f.centre(haut)
    for s in (-1, 1):
        souche(a, cx + 3.6 * s, cz + 2.0 * s, 25.0, 31.0, 1.2, 2.2, 0.5)
    if not a.detail:
        return
    cour = cote_cour(a, r)
    dehors = o.Face(a, *((r[2], r[3]) if cour.p == r[0] else (r[0], r[1])))
    for t in (0.2, 0.52, 0.84):
        dehors.image('croisee', dehors.lg * t - 0.7, dehors.lg * t + 0.7, 10.5, 13.6, 0.06)
        cour.image('croisee', cour.lg * t - 0.75, cour.lg * t + 0.75, COUR + 1.2, COUR + 3.8)
        cour.bloc(a.rgb(CLAIR), cour.lg * t - 1.0, cour.lg * t + 1.0, 16.6, 19.6, 0.15, 'taille', depuis=-2.4)      # lucarnes cintrées à pilastres
        cour.baie(a.rgb(CLAIR), cour.lg * t, 1.05, 19.5, 19.7, 0.15, 8)
        cour.image('croisee', cour.lg * t - 0.6, cour.lg * t + 0.6, 17.1, 19.2, 0.2)
    for p, q in zip(haut, haut[1:] + haut[:1]):
        face = o.Face(a, p, q)
        n = 3 if face.lg > 9 else 2
        for u in (0.0, face.lg - 0.6):
            face.bloc(a.rgb(CLAIR), u, u + 0.6, 15.0, 24.0, 0.07)
        for k in range(n):
            for y in (17.2, 20.6):
                face.image('croisee', face.lg * (k + 0.5) / n - 0.6, face.lg * (k + 0.5) / n + 0.6, y, y + 2.2)


def vieux_donjon(a, donjon, conciergerie):
    """Reste polygonal du château du XIVe siècle, et la conciergerie du XVIIIe siècle contre lui."""
    f.prisme(a, 'assises', a.rgb(MURAILLE), donjon, PIED, 22.0, couvrir=False)
    cx, cz = f.centre(donjon)
    f.cone(a, 'ardoise', a.rgb(ARDOISE), f.decaler(donjon, 0.5), 22.0, (cx, 31.0, cz))
    f.prisme(a, 'taille', a.rgb(TUFFEAU), conciergerie, COUR - 2, 21.0, couvrir=False)
    cx, cz = f.centre(conciergerie)
    f.cone(a, 'ardoise', a.rgb(ARDOISE), f.decaler(conciergerie, 0.4), 21.0, (cx, 27.5, cz))
    if not a.detail:
        return
    for poly, matiere, etages in ((donjon, 'meneaux', (15.0, 18.6)), (conciergerie, 'croisee', (8.2, 12.4, 16.6))):
        for p, q in zip(poly, poly[1:] + poly[:1]):
            face = o.Face(a, p, q)
            for y in etages:
                for t in ((0.5,) if face.lg < 6.5 else (0.27, 0.73)):
                    face.image(matiere, face.lg * t - 0.6, face.lg * t + 0.6, y, y + 2.0)
