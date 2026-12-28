"""
Hôtel de ville de La Rochelle vers 1880 (#721) : ON ENTRE DANS LA COUR par la grande porte du mur crénelé.

Enceinte de 1486-1498 (mur à mâchicoulis, porte et guichet, tour au coin de la place, tourelle), grande galerie de 1595-1606 sur la
cour (colonnes et arcs à clé pendante, statues entre les fenêtres, lucarnes), perron couvert et son lanternon, corps du sud refait par
Juste Lisch à partir de 1874, beffroi de bois et d'ardoise de 1878 sur la tour.

D'après : APMH00002354 (vers 1875, avant le beffroi), APMH00003542 (le beffroi en chantier), APMH00004199, 4202, 2355 et 2356,
élévation de Lisch (20 FI 251). Emprise : IGN. DESSIN PLAUSIBLE : hauteurs, couleur du beffroi, sculptures simplifiées, pièces derrière la
galerie ; façade de la rue de l'Hôtel-de-Ville dessinée finie (le chantier du sud dure jusqu'en 1885). Ni horloge, ni drapeaux, ni
créneaux refaits en 1904 : non attestés en 1880.

`repere` de 1880.json : `mur` et `nord` (les deux murs crénelés), `galerie`, `cour` (un point de la cour), `tour`, `tourelle`.
"""
import math

import facades as fa
import formes as f
import gothique as go
import ordonnance as o
import pierre_usee as pu
from facades import B

TEXTURES = fa.TEXTURES
ARDOISE, PLOMB, BOIS, ROUGE, OMBRE, FER = '#6d747e', '#7f858b', '#5a4030', '#6e3328', '#37352f', '#3a3732'
HAUT, MACHICOULIS, SAILLIE, EPAIS = 9.3, 8.5, 0.86, 1.2     # mur crénelé : appui des merlons, dessus des corbeaux, encorbellement, épaisseur
PORTE = (11.6, 1.35, 2.9, 1.5)                              # axe depuis le coin de la place, demi-largeur, naissance, montée
GUICHET = (8.3, 0.6, 1.9, 0.8)
FOND = 2.6                                                  # profondeur de la galerie du rez-de-chaussée
MASSIF = 6.2                                                # côté du massif carré qui porte la tour
PAS = 4.2                                                   # une fenêtre et une statue


def construire(a):
    r = a.monument['repere']
    pieces = {p['id']: [tuple(q) for q in p['emprise']] for p in a.monument['pieces']}
    cour = tuple(r['cour'])
    g = a.sol(*cour)
    patine = pu.Patine(a, '#fbf4e4', '#ecdcbc', '#a49c8b', g, (g + HAUT, g + 4.2), 211)
    enceinte(a, r, cour, g, patine)
    tour(a, r, g, patine)
    tourelle(a, r, g, patine)
    galerie(a, [tuple(p) for p in r['galerie']], cour, g, patine)
    perron(a, pieces, cour, g, patine)
    aile_sud(a, pieces['aile-sud'], cour, g, patine)
    echevins(a, pieces['echevins'], cour, g, patine)


# ---------- enceinte ----------

def enceinte(a, r, cour, g, patine):
    p, q = (tuple(x) for x in r['mur'])
    dehors = lambda p, q: (p[0] + q[0] - cour[0], p[1] + q[1] - cour[1])
    ouest = fa.vers(a, p, q, dehors(p, q))
    y0 = g - 1.2
    u, demi, nais, montee = PORTE
    for face, sens in ((ouest, 1), (o.Face(a, ouest.xz(ouest.lg, -EPAIS), ouest.xz(0, -EPAIS)), -1)):
        c = u if sens > 0 else ouest.lg - u
        mur = fa.Mur(face, patine)
        arc = [(x, g + nais + y) for x, y in o.arc_brise(demi, montee, 6 if a.detail else 3)]
        sommet = g + nais + montee
        baies = [B(GUICHET[0], GUICHET[1], g, g + GUICHET[2], True, BOIS, 0.35)] if sens > 0 else []
        mur.etage(y0, sommet, baies, 0, c - demi)
        mur.etage(y0, sommet, (), c + demi, face.lg)
        for (x0, h0), (x1, h1) in zip(arc, arc[1:]):
            mur.quad([(c - x0, h0), (c - x1, h1), (c - x1, sommet), (c - x0, sommet)])
            mur.quad([(c + x1, h1), (c + x0, h0), (c + x0, sommet), (c + x1, sommet)])
        mur.etage(sommet, g + HAUT)
    go.berceau(ouest, 'couleurs', patine.unie(*ouest.pt(u, g + 3), 0.72), u, demi, y0, g + nais, montee, 0.0, -EPAIS, 6 if a.detail else 3)
    couronnement(a, ouest, g, patine, MASSIF - 1.2, ouest.lg - 2.2)
    if a.detail:
        portail(a, ouest, g, patine)
    p, q = (tuple(x) for x in r['nord'])
    nord = fa.vers(a, p, q, dehors(p, q))
    mur = fa.Mur(nord, patine)
    mur.etage(y0, g + HAUT)
    # Dedans du mur du nord, le long de la cour, jusqu'au pavillon
    libre = r['nord_libre']
    dedans = o.Face(a, nord.xz(nord.lg, -EPAIS), nord.xz(nord.lg - libre, -EPAIS))
    fa.Mur(dedans, patine).etage(y0, g + HAUT)
    couronnement(a, nord, g, patine, 0.0, nord.lg - MASSIF + 1.2)
    # Massif du coin de la place, sous la tour
    coin = f.orienter([ouest.xz(0), ouest.xz(MASSIF), (ouest.xz(MASSIF)[0] - nord.ux * MASSIF, ouest.xz(MASSIF)[1] - nord.uz * MASSIF), nord.xz(nord.lg - MASSIF)])
    for i, p in enumerate(coin):
        face = o.Face(a, p, coin[(i + 1) % 4])
        if (cour[0] - p[0]) * face.nx + (cour[1] - p[1]) * face.nz > 0:
            fa.Mur(face, patine).etage(y0, g + HAUT)
        else:
            fa.Mur(face, patine).corniche(g + HAUT - 0.35, 0.5, 0.3)
    f.dessus(a, 'couleurs', patine.unie(*coin[0][:1], g + HAUT, coin[0][1], 0.85), coin, g + HAUT + 0.1)


def couronnement(a, face, g, patine, u0, u1):
    """Mâchicoulis, chemin de ronde et merlons, en avant du mur."""
    clair, sombre = (patine.unie(*face.pt((u0 + u1) / 2, g + HAUT), k) for k in (0.95, 0.6))
    poly = f.orienter([face.xz(u0), face.xz(u1), face.xz(u1, -EPAIS), face.xz(u0, -EPAIS)])
    milieu = face.xz((u0 + u1) / 2)
    rang = pu.Murs(a, poly, [(g, 0.0)], [g, g + HAUT], patine, lambda x, z: math.dist((x, z), milieu) > 0.5)
    if a.detail:
        fa.corbeaux(face, patine, g + MACHICOULIS, u0, u1)
    else:
        pu.bandeau(rang, g + MACHICOULIS, SAILLIE)
    y1 = g + HAUT
    avant = o.Face(a, face.xz(u0, SAILLIE), face.xz(u1, SAILLIE))
    mur = fa.Mur(avant, patine)
    mur.etage(g + MACHICOULIS, y1)
    for u, sens in ((u0, 1), (u1, -1)):                    # bouts de l'encorbellement
        s = [face.pt(u, g + MACHICOULIS, 0), face.pt(u, g + MACHICOULIS, SAILLIE), face.pt(u, y1, SAILLIE), face.pt(u, y1, 0)]
        a.ajouter('couleurs', clair, s, [(0, 1, 2, 3)[::sens]], None)
    a.ajouter('couleurs', sombre, [face.pt(u0, g + MACHICOULIS + 0.01, 0), face.pt(u1, g + MACHICOULIS + 0.01, 0), face.pt(u1, g + MACHICOULIS + 0.01, SAILLIE), face.pt(u0, g + MACHICOULIS + 0.01, SAILLIE)], [(0, 1, 2, 3)[::-1]], None)
    f.dessus(a, 'couleurs', patine.unie(*face.pt(u0, y1), 0.8), [face.xz(u0, SAILLIE), face.xz(u1, SAILLIE), face.xz(u1, -EPAIS), face.xz(u0, -EPAIS)], y1)
    lg = u1 - u0
    n = max(2, round((lg + 0.95) / 2.85))
    vide = 0.95
    plein = (lg - vide * (n - 1)) / n
    for k in range(n):
        v = u0 + k * (plein + vide)
        s = [face.xz(v, SAILLIE), face.xz(v + plein, SAILLIE), face.xz(v + plein, SAILLIE - 0.5), face.xz(v, SAILLIE - 0.5)]
        f.prisme(a, 'calcaire', clair if not a.detail else patine(*face.pt(v, y1), 1.0), f.orienter(s), y1, y1 + 0.95)
        if a.detail:                                       # larmier sculpté des merlons
            face.bloc(clair, v - 0.07, v + plein + 0.07, y1 + 0.95, y1 + 1.12, SAILLIE + 0.08, depuis=SAILLIE - 0.58, dessous=True)
            face.bloc(patine.unie(*face.pt(v, y1), 0.78), v, v + plein, y1 + 0.62, y1 + 0.74, SAILLIE + 0.05, depuis=SAILLIE)


def portail(a, face, g, patine):
    """Arcs moulurés, gâble du guichet, pinacles, tableau du navire au-dessus de la porte."""
    clair = patine.unie(*face.pt(PORTE[0], g + 5), 0.93)
    for (u, demi, nais, montee), rangs in ((PORTE, 2), (GUICHET, 1)):
        go.archivolte(face, clair, u, demi, g, g + nais, montee, rangs, 0.17, 0.05, 0.08, 5)
    go.gable(face, clair, GUICHET[0], 1.05, g + 2.9, 2.6, 0.22, 0.16, plein=False)
    for u, haut in ((GUICHET[0] - 1.15, 5.0), (GUICHET[0] + 1.12, 5.2), (PORTE[0] - 1.85, 5.4), (PORTE[0] + 1.85, 5.4)):
        x, z = face.xz(u, 0.16)
        go.pinacle(a, clair, x, z, g, 0.26, haut - 1.2, 1.3, face.angle, 2)
    u, y = PORTE[0], g + 5.0
    ombre = patine.unie(*face.pt(u, y), 0.72)
    face.bloc(clair, u - 1.05, u + 1.05, y, y + 0.3, 0.42, dessous=True)
    face.bloc(clair, u - 0.85, u + 0.85, y - 0.3, y, 0.25, dessous=True)
    for s in (-1, 1):
        face.bloc(clair, u + s * 0.88 - 0.1, u + s * 0.88 + 0.1, y + 0.3, y + 2.3, 0.3)
    face.bloc(clair, u - 1.0, u + 1.0, y + 2.3, y + 2.55, 0.36, dessous=True)
    face.plaque(ombre, u - 0.78, u + 0.78, y + 0.3, y + 2.3, 0.05)
    # Le navire des armes de la ville : coque, deux mâts, deux voiles
    face.poly(clair, [(u - 0.45, y + 0.5), (u + 0.4, y + 0.5), (u + 0.62, y + 0.95), (u - 0.62, y + 0.88)], 0.14)
    for du in (-0.28, 0.22):
        face.plaque(clair, u + du - 0.025, u + du + 0.025, y + 0.9, y + 2.0, 0.12)
        face.poly(clair, [(u + du - 0.05, y + 1.05), (u + du + 0.3, y + 1.15), (u + du + 0.22, y + 1.85), (u + du - 0.02, y + 1.9)], 0.15)


# ---------- tours ----------

def tour(a, r, g, patine):
    """Tour du coin de la place : massif carré, fût rond, galerie à pinacles, puis le beffroi de 1878."""
    x, z = r['tour']
    ouest = fa.vers(a, tuple(r['mur'][0]), tuple(r['mur'][1]), tuple(r['cour']))
    clair = patine.unie(x, g + 18, z, 0.95)
    n = 14 if a.detail else 8
    rangs = [g - 1.0, g + 3, g + 6, g + 9, g + 11.5, g + 14, g + 16.5, g + 18.6] if a.detail else [g - 1.0, g + 9, g + 17, g + 18.6]
    fut = pu.Murs(a, f.orienter(f.cercle(x, z, 3.1, n)), [(g, 0.0)], rangs, patine)
    if a.detail:
        for dx, dz, y in ((-3, 0.5, 11.2), (-2.4, 2, 15.4), (0.5, -3, 13.0), (2, 2.4, 14.2)):
            fut.baie(x + dx, z + dz, g + y, 0.55, 1.0, 0.35)
    fut.dessiner()
    # Motif d'angle : dais et niche sous un pinacle, tournés vers la place
    nx, nz = -ouest.nx, -ouest.nz
    if a.detail:
        px, pz = x + nx * 3.05, z + nz * 3.05
        o.revolution(a, 'couleurs', clair, px, pz, [(0.1, g + 9.9), (0.55, g + 10.6), (0.6, g + 10.9), (0.32, g + 10.95), (0.3, g + 12.6), (0.55, g + 12.7), (0.5, g + 13.2), (0.0, g + 14.8)], 8)
    if a.detail:
        pu.cordon(fut, g + 9.6, 0.3, 0.4)
    pu.cordon(fut, g + 18.4, 0.5, 0.5)
    y = g + 18.9
    galerie_ = f.orienter(f.cercle(x, z, 3.45, n))
    f.dessus(a, 'couleurs', patine.unie(x, y, z, 0.8), galerie_, y)
    f.prisme(a, 'calcaire', patine(x, y, z), galerie_, y - 0.1, y + 1.15, couvrir=False)
    for i, (p, q) in enumerate(zip(galerie_, galerie_[1:] + galerie_[:1])):   # dedans du parapet
        f.paroi(a, 'couleurs', patine.unie(x, y, z, 0.7), q, p, y, y + 1.15)
        if a.detail and i % 2 == 0:
            cap = math.atan2(p[1] - z, p[0] - x)
            f.boite(a, 'couleurs', clair, p[0], p[1], 0.36, 0.36, y - 0.5, y + 1.5, cap)
            f.cone(a, 'couleurs', clair, f.rectangle(p[0], p[1], 0.46, 0.46, cap), y + 1.5, (p[0], y + 2.8, p[1]))
        if a.detail:
            face = o.Face(a, p, q)
            face.plaque(patine.unie(x, y, z, 0.6), 0.3, face.lg - 0.3, y + 0.25, y + 0.85, 0.02)
            face.bloc(clair, 0, face.lg, y + 1.1, y + 1.28, 0.1, dessous=True)
    beffroi(a, x, z, g)


def beffroi(a, x, z, g):
    ardoise, plomb, bois, sombre = a.rgb(ARDOISE), a.rgb(PLOMB), a.rgb(ROUGE), a.rgb(ROUGE, 0.75)
    anneau = lambda r: go.anneau(x, z, r, 8, math.pi / 8)
    b0, b1, b2, b3 = g + 18.9, g + 23.4, g + 27.4, g + 34.6
    if a.detail:                                           # rangs d'ardoises : deux teintes
        for k in range(4):
            t0, t1 = k / 4, (k + 1) / 4
            go.tronc(a, 'couleurs', go.ombrer(ardoise, 1.0 if k % 2 else 0.9), anneau(2.35 - 0.6 * t0), b0 + (b1 - b0) * t0, anneau(2.35 - 0.6 * t1), b0 + (b1 - b0) * t1)
    else:
        go.tronc(a, 'couleurs', ardoise, anneau(2.35), b0, anneau(1.75), b1)
    f.prisme(a, 'couleurs', bois, anneau(1.95), b1, b1 + 0.3)
    poteaux = anneau(1.6)
    if not a.detail:
        f.prisme(a, 'couleurs', sombre, anneau(1.35), b1 + 0.3, b2, couvrir=False)
    for i, p in enumerate(poteaux if a.detail else ()):
        q = poteaux[(i + 1) % 8]
        f.poutre(a, 'couleurs', bois, (p[0], b1 + 0.3, p[1]), (p[0], b2, p[1]), 0.26)
        if a.detail:
            face = o.Face(a, p, q)
            face.bloc(sombre, 0, face.lg, b1 + 0.3, b1 + 1.15, 0.05, depuis=-0.05)
            for s in (-1, 1):                              # aisseliers
                pts = [(face.lg / 2 + s * 0.62, b2 - 0.9), (face.lg / 2 + s * 0.62, b2 - 0.15), (face.lg / 2 + s * 0.05, b2 - 0.15)]
                face.poly(bois, pts[::-s], 0.02)
    f.prisme(a, 'couleurs', bois, anneau(1.8), b2 - 0.15, b2 + 0.15)
    if a.detail:                                           # la cloche
        o.revolution(a, 'couleurs', a.rgb('#4d5a4c'), x, z, [(0.8, b1 + 1.2), (0.62, b1 + 1.7), (0.5, b1 + 2.3), (0.1, b1 + 2.6)], 6)
    a.ajouter('couleurs', a.rgb(OMBRE), [(px, b2 - 0.16, pz) for px, pz in anneau(1.8)[::-1]], [tuple(range(8))], None)
    k = 5 if a.detail else 1                               # flèche : évasée au pied
    prof = lambda t: 2.15 * (1 - t) ** 1.25 + 0.1
    pans = [i / k for i in range(k + 1)]
    for i, (t0, t1) in enumerate(zip(pans, pans[1:])):
        go.tronc(a, 'couleurs', go.ombrer(ardoise, 1.0 if i % 2 else 0.9), anneau(prof(t0)), b2 + 0.15 + (b3 - b2) * t0, anneau(prof(t1)), b2 + 0.15 + (b3 - b2) * t1)
    f.poutre(a, 'couleurs', plomb, (x, b3, z), (x, b3 + 2.6, z), 0.12)
    if a.detail:
        o.revolution(a, 'couleurs', plomb, x, z, [(0.1, b3), (0.34, b3 + 0.4), (0.1, b3 + 0.7), (0.24, b3 + 1.1), (0.0, b3 + 1.4)], 8)


def tourelle(a, r, g, patine):
    """Tourelle du bout sud du mur, coiffée d'un cône d'ardoise."""
    x, z = r['tourelle']
    n = 14 if a.detail else 7
    fut = pu.Murs(a, f.orienter(f.cercle(x, z, 1.95, n)), [(g, 0.0)], [g - 1, g + 4, g + 8, g + 11, g + 14] if a.detail else [g - 1, g + 13, g + 14], patine)
    if a.detail:
        fut.baie(x - 2, z, g + 11.6, 0.4, 0.9)
    fut.dessiner()
    if a.detail:
        pu.cordon(fut, g + 13.8, 0.22, 0.3)
    f.cone(a, 'ardoise', a.rgb(ARDOISE), f.cercle(x, z, 2.3, n), g + 14.1, (x, g + 19.0, z))
    f.poutre(a, 'couleurs', a.rgb(PLOMB), (x, g + 18.8, z), (x, g + 20.0, z), 0.12)


# ---------- grande galerie ----------

def axes(lg):
    """Cinq fenêtres et quatre statues entre elles."""
    u0 = (lg - 4 * PAS) / 2
    return [u0 + PAS * k for k in range(5)], [u0 + PAS * (k + 0.5) for k in range(4)]


def colonnes(lg):
    """Colonnes du rez-de-chaussée : deux par statue, et une à chaque bout."""
    fen, stat = axes(lg)
    return [fen[0] - 1.35] + [u + s * 0.75 for u in stat for s in (-1, 1)] + [fen[-1] + 1.35]


def galerie(a, emprise, cour, g, patine):
    d, c, c2, d2 = emprise                                 # bout nord et bout sud sur la cour, puis derrière
    face = fa.vers(a, d, c, cour)
    mur = fa.Mur(face, patine)
    lg = face.lg
    fen, stat = axes(lg)
    y1, y2, y3 = g + 4.3, g + 9.2, g + 10.2
    clair, sombre = (patine.unie(*face.pt(lg / 2, y2), k) for k in (0.97, 0.7))
    # Rez-de-chaussée : arcs étroits sous les statues, arcs jumeaux à clé pendante sous les fenêtres
    bord = colonnes(lg)
    arcs = [B(u, 0.42, g + 2.6, g + 2.6, True, None, 0.45) for u in stat]
    arcs += [B(u + s * 0.52, 0.47, g + 2.6, g + 2.6, True, None, 0.45) for u in fen for s in (-1, 1)]
    if a.detail:
        mur.etage(g + 2.6, y1, arcs)
        fa.Mur(o.Face(a, face.xz(lg, -0.45), face.xz(0, -0.45)), patine).etage(g + 3.1, y1)
        suite = sorted(arcs, key=lambda b: b.u)            # au dos, les écoinçons entre deux arcs : sinon on voit dans le mur depuis la galerie
        for b, c in zip(suite, suite[1:]):
            teinte = mur.pierre((b.u + c.u) / 2, g + 3, 0.8)
            rangs = [(b.u + b.demi * r, c.u - c.demi * r, g + 2.6 + 0.47 * h) for r, h in ((1.0, 0.0), (0.7, 0.72), (0.0, 1.07))]
            for (u0, u1, bas), (v0, v1, haut) in zip(rangs, rangs[1:]):
                face.poly(teinte, [(u0, bas), (v0, haut), (v1, haut), (u1, bas)], -0.45)
    else:
        mur.etage(g + 3.1, y1)
    for u0, u1 in ((0.0, bord[0] - 0.33), (bord[-1] + 0.33, lg)):
        mur.etage(g - 0.6, g + 2.6, (), u0, u1)
    for u in bord:
        x, z = face.xz(u, -0.22)
        if a.detail:                                       # tambours alternés, comme sur les photographies
            o.revolution(a, 'couleurs', clair, x, z, [(0.42, g - 0.3), (0.4, g + 0.3), (0.32, g + 0.32), (0.32, g + 0.95), (0.38, g + 0.97), (0.37, g + 1.45), (0.31, g + 1.47),
                                                     (0.3, g + 2.3), (0.44, g + 2.6)], 7)
        else:
            fa.colonnette(a, clair, x, z, g - 0.3, g + 3.1, 0.36)
    if a.detail:
        for u in fen:
            x, z = face.xz(u, -0.2)
            o.revolution(a, 'couleurs', clair, x, z, [(0.02, g + 2.15), (0.14, g + 2.35), (0.2, g + 2.62)], 4)
    fond = o.Face(a, face.xz(0, -FOND), face.xz(lg, -FOND))
    baies = [B(u, 0.6 if k % 2 else 0.5, g + (0.0 if k % 2 else 0.9), g + 2.4, False, BOIS if k % 2 else fa.VITRE, 0.2) for k, u in enumerate(fen)]
    fa.Mur(fond, patine).etage(g - 0.6, g + 4.0, baies)
    dalle = [face.pt(0, g + 4.0, 0), face.pt(lg, g + 4.0, 0), face.pt(lg, g + 4.0, -FOND), face.pt(0, g + 4.0, -FOND)]
    a.ajouter('couleurs', sombre, dalle, [(0, 1, 2, 3)], None)
    # Étage noble
    mur.etage(y1, g + 5.2)
    mur.bandeau(y1 - 0.05, y1 + 0.2, 0.22)
    mur.bandeau(g + 5.0, g + 5.2, 0.3)
    baies = [B(u, 0.98, g + 5.3, g + 8.6, False, 'croisee', 0.32) for u in fen]
    if a.detail:
        baies += [B(u, 0.46, g + 5.6, g + 7.9, True, '#b9ab8e', 0.4) for u in stat]
    mur.etage(g + 5.2, y2, baies)
    for u in stat:
        for s in (-1, 1) if a.detail else ():
            x, z = face.xz(u + s * 0.78, 0.12)
            fa.colonnette(a, clair, x, z, g + 5.2, y2, 0.19, 6)
        if a.detail:
            x, z = face.xz(u, 0.02)
            o.revolution(a, 'couleurs', clair, x, z, [(0.05, g + 5.1), (0.4, g + 5.62)], 6)
            fa.figure(a, patine.unie(x, g + 6, z, 1.0), x, z, g + 5.62, 2.1, math.atan2(face.nx, face.nz), 1 if stat.index(u) % 2 else -1)
    mur.etage(y2, y3)
    mur.corniche(y3 - 0.45, 0.45, 0.5, 1.05)
    mur.bandeau(y2, y2 + 0.16, 0.3)
    if a.detail:                                           # frises : métopes du bas, rinceaux du haut
        for k in range(20):
            u = lg * (k + 0.5) / 20
            for y, h in ((y1 + 0.24, 0.4), (y2 + 0.2, 0.3)):
                face.plaque(sombre if k % 2 else clair, u - 0.27, u + 0.27, y, y + h, 0.04)
    # Toit et lucarnes ; la grande au milieu
    poly = [face.xz(lg, 0), face.xz(0, 0), (d2[0], d2[1]), (c2[0], c2[1])]
    ardoise = a.rgb(ARDOISE)
    arriere = fa.vers(a, c2, d2, (2 * c2[0] - c[0], 2 * c2[1] - c[1]))
    fa.Mur(arriere, patine).etage(g - 0.6, y3)
    f0, f1 = fa.toit(a, 'ardoise', ardoise, poly, y3, 7.0, 0.0, 0.0)
    for (p, q), s in (((poly[1], poly[2]), f1), ((poly[3], poly[0]), f0)):       # pignons
        a.ajouter('couleurs', sombre, [(p[0], y3, p[1]), (q[0], y3, q[1]), s], [(0, 1, 2), (2, 1, 0)], None)
        fa.souche(a, clair, s[0], s[2], y3 + 4.5, y3 + 9.0, 1.7, 1.0, face.angle)
    for k, u in enumerate(fen):
        grand = k == 2
        fa.lucarne(mur, u, y3, 0.95 if grand else 0.72, 2.5 if grand else 1.55, 0.1, k % 2 == 1, prof=3.0 if grand else 1.8)
        if a.detail:
            for s in (-1, 1):                              # ailerons ; pots à feu de la grande lucarne
                w = 0.95 if grand else 0.72
                face.poly(clair, [(u + s * w, y3), (u + s * (w + 0.55), y3), (u + s * w, y3 + 1.0)][::s], 0.02 - 0.1)
                if grand:
                    o.vase(a, clair, *face.xz(u + s * (w + 0.42), -0.25), y3 + 0.1, 1.0)
            o.vase(a, clair, *face.xz(u, -0.2), y3 + (3.0 if grand else 2.0), 0.9)
    if a.detail:
        for u in stat:
            face.bloc(clair, u - 0.4, u + 0.4, y3, y3 + 0.8, -0.05, depuis=-0.5)


# ---------- perron et pavillon du nord ----------

def perron(a, pieces, cour, g, patine):
    pavillon, loge, marches = pieces['pavillon'], pieces['loggia'], pieces['perron']
    y1, y2 = g + 4.5, g + 9.0
    clair, ardoise = patine.unie(*[pavillon[0][0], g + 8, pavillon[0][1]], 0.96), a.rgb(ARDOISE)
    # Pavillon : deux étages de petites fenêtres vers la cour, haut toit en croupe
    poly = f.orienter(pavillon)
    for i, p in enumerate(poly):
        q = poly[(i + 1) % 4]
        face = o.Face(a, p, q)
        mur = fa.Mur(face, patine)
        nord = {tuple(p), tuple(q)} == {tuple(pavillon[1]), tuple(pavillon[2])}
        if nord:                                           # déjà fait : le mur crénelé
            continue
        baies = [B(face.lg * t, 0.45, g + 1.4, g + 3.0) for t in (0.3, 0.72)] if face.lg < 8 else []
        mur.etage(g - 0.8, y1, baies)
        mur.etage(y1, g + 10.2, [b._replace(bas=g + 5.6, haut=g + 7.6) for b in baies])
        mur.corniche(g + 9.8, 0.4, 0.4)
    fa.toit(a, 'ardoise', ardoise, [pavillon[1], pavillon[2], pavillon[3], pavillon[0]], g + 10.2, 5.2, 0.8, 0.8)
    # Loggia : soubassement plein, étage ouvert par des arcs, fronton, lanternon
    poly = f.orienter(loge)
    cx, cz = f.centre(poly)
    for i, p in enumerate(poly):
        face = o.Face(a, p, poly[(i + 1) % 4])
        mur, m = fa.Mur(face, patine), face.lg / 2
        dehors = (cour[0] - cx) * face.nx + (cour[1] - cz) * face.nz > 0
        mur.etage(g - 0.6, y1, [B(m, 0.6, g, g + 1.9, True, OMBRE, 0.35)] if dehors else [])
        if dehors:
            mur.etage(y1, y2, [B(m, min(1.25, m - 0.7), y1 + (0.0 if face.lg < 4.6 else 0.0), y1 + 2.4, True, None, 0.5)])
            dedans = o.Face(a, face.xz(face.lg, -0.5), face.xz(0, -0.5))
            if a.detail:
                fa.Mur(dedans, patine).etage(y1, y2, [B(m, min(1.25, m - 0.7), y1, y1 + 2.4, True, None, 0.0)])
            if a.detail:
                for s in (-1, 1):
                    fa.colonnette(a, clair, *face.xz(m + s * (m - 0.3), 0.2), y1, y2, 0.2)
                for k in range(7):                         # balustrade
                    fa.balustre(a, clair, *face.xz(m - 1.05 + 0.35 * k, -0.2), y1, y1 + 0.85)
                face.bloc(clair, m - 1.25, m + 1.25, y1 + 0.85, y1 + 1.0, 0.05, depuis=-0.4, dessous=True)
        else:
            mur.etage(y1, y2)
        mur.bandeau(y1 - 0.15, y1 + 0.1, 0.22)
        mur.corniche(y2, 0.6, 0.45)
        mur.fronton(m, m + 0.2, y2 + 0.6, 1.2, 0.35)
    f.dessus(a, 'couleurs', patine.unie(cx, y1, cz, 0.7), poly, y1 + 0.02)
    f.dessus(a, 'couleurs', patine.unie(cx, y2, cz, 0.85), poly, y2 + 0.6)
    a.ajouter('couleurs', patine.unie(cx, y2, cz, 0.6), [(x, y2 - 0.02, z) for x, z in poly[::-1]], [(0, 1, 2, 3)], None)
    y = y2 + 0.6
    carre = lambda r: f.rectangle(cx, cz, 2 * r, 2 * r, o.Face(a, poly[0], poly[1]).angle)
    f.prisme(a, 'couleurs', clair, carre(1.3), y, y + 1.1)
    for x, z in carre(0.95):
        f.boite(a, 'couleurs', clair, x, z, 0.36, 0.36, y + 1.1, y + 3.7, o.Face(a, poly[0], poly[1]).angle)
    f.prisme(a, 'couleurs', clair, carre(1.4), y + 3.7, y + 4.05)
    o.revolution(a, 'couleurs', clair, cx, cz, [(1.2, y + 4.05), (1.05, y + 4.6), (0.6, y + 5.1), (0.25, y + 5.3), (0.3, y + 5.7), (0.0, y + 6.3)], 8 if a.detail else 4)
    if a.detail:                                           # statue d'Henri IV sous le lanternon, simplifiée
        fa.figure(a, patine.unie(cx, y, cz, 0.85), cx, cz, y + 1.1, 1.9, math.atan2(cour[0] - cx, cour[1] - cz))
    # Escalier : de la cour à la loggia
    bas, haut = ((marches[0], marches[1]), (marches[3], marches[2]))
    n = 14 if a.detail else 3
    mel = lambda p, q, t: (p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t)
    for k in range(n):
        s = [mel(bas[0], haut[0], k / n), mel(bas[1], haut[1], k / n), haut[1], haut[0]]
        f.prisme(a, 'couleurs', patine.unie(*[s[0][0], g + 2, s[0][1]], 1.0 if k % 2 else 0.92), f.orienter(s), g - 0.4, g + 4.5 * (k + 1) / n)
    if a.detail:
        for p, q in zip(bas, haut):
            f.poutre(a, 'couleurs', clair, (p[0], g + 1.2, p[1]), (q[0], y1 + 0.95, q[1]), 0.24)
            for k in range(1, 10, 2):
                x, z = mel(p, q, k / 10)
                fa.balustre(a, clair, x, z, g + 4.5 * k / 10, g + 1.1 + (y1 - g - 0.3) * k / 10)
            f.boite(a, 'couleurs', clair, *p, 0.45, 0.45, g - 0.3, g + 1.5)


# ---------- corps du sud et maison des échevins ----------

def aile_sud(a, emprise, cour, g, patine):
    """Corps de Lisch : pavillon à l'angle de la galerie, puis trois niveaux ; mêmes travées sur la rue."""
    rue, coin, angle, fond = emprise                       # A et B sur la rue, C contre la galerie, puis derrière
    ardoise = a.rgb(ARDOISE)
    dehors = (2 * rue[0] - fond[0], 2 * rue[1] - fond[1])
    y1, y2, y3 = g + 4.6, g + 9.7, g + 12.6
    for face, axes_, u0 in ((fa.vers(a, rue, coin, dehors), None, 0.0), (fa.vers(a, coin, angle, cour), (7.9, 13.2), 5.0)):
        mur, lg = fa.Mur(face, patine), face.lg
        axes_ = axes_ or [lg * t for t in (0.2, 0.5, 0.8)]
        niches = [(p + q) / 2 for p, q in zip(axes_, axes_[1:])]
        mur.etage(g - 1.0, y1, [B(u + s * 0.55, 0.38, g + 1.5, g + 3.6) for u in axes_ for s in (-1, 1)], u0)
        etage = [B(u, 0.85, g + 5.5, g + 8.8) for u in axes_]
        if a.detail:
            etage += [B(u, 0.42, g + 5.9, g + 8.0, True, '#b9ab8e', 0.35) for u in niches]
        mur.etage(y1, y2, etage, u0)
        attique = [B(u, 0.6, g + 10.6, g + 12.1) for u in axes_]
        mur.etage(y2, y3, attique, u0)
        for b in etage[:len(axes_)]:
            mur.cadre(b)
        mur.bandeau(y1 - 0.1, y1 + 0.15, 0.2, u0)
        mur.bandeau(g + 5.1, g + 5.3, 0.16, u0)
        mur.corniche(y2, 0.45, 0.4, 0, u0)
        mur.corniche(y3 - 0.35, 0.35, 0.35, 0, u0)
        for k, u in enumerate(axes_):
            mur.fronton(u, 1.15, y3, 0.75, 0.32, k % 2 == 1 and len(axes_) == 3)
        if a.detail:
            for y in (1.2, 2.2, 3.2, 4.1):                 # refends du bas
                face.bloc(patine.unie(*face.pt(u0, g + y), 0.7), u0, lg, g + y, g + y + 0.05, 0.015)
            for k, u in enumerate(niches):
                x, z = face.xz(u, 0.02)
                o.revolution(a, 'couleurs', mur.pierre(u, y1), x, z, [(0.05, g + 5.4), (0.4, g + 5.92)], 6)
                fa.figure(a, patine.unie(x, g + 6, z), x, z, g + 5.92, 2.0, math.atan2(face.nx, face.nz), 1 - 2 * k)
    dos = fa.vers(a, fond, rue, (2 * fond[0] - angle[0], 2 * fond[1] - angle[1]))
    fa.Mur(dos, patine).etage(g - 0.6, y3)
    est = fa.vers(a, angle, fond, (2 * angle[0] - coin[0], 2 * angle[1] - coin[1]))
    fa.Mur(est, patine).etage(g - 0.6, y3)
    fa.toit(a, 'ardoise', ardoise, [coin, angle, fond, rue], y3, 3.6, 0.7, 0.7)
    # Pavillon de l'angle
    cote = fa.vers(a, coin, angle, cour)
    pied = [cote.xz(0, 0.5), cote.xz(5.0, 0.5), cote.xz(5.0, -4.5), cote.xz(0, -4.5)]
    if math.dist(cote.p, angle) > 0.1:
        pied = [cote.xz(cote.lg - 5.0, 0.5), cote.xz(cote.lg, 0.5), cote.xz(cote.lg, -4.5), cote.xz(cote.lg - 5.0, -4.5)]
    poly = f.orienter(pied)
    for i, p in enumerate(poly):
        face = o.Face(a, p, poly[(i + 1) % 4])
        mur, m = fa.Mur(face, patine), face.lg / 2
        devant = (cour[0] - p[0]) * face.nx + (cour[1] - p[1]) * face.nz > 0 and abs(face.ux * cote.ux + face.uz * cote.uz) > 0.9
        mur.etage(g - 0.8, y1, [B(m, 0.85, g, g + 2.4, True, BOIS, 0.4)] if devant else [])
        mur.etage(y1, g + 10.2, [B(m + s * 0.62, 0.42, g + 5.7, g + 7.7, True, fa.VITRE, 0.3) for s in (-1, 1)] if devant else [])
        mur.bandeau(y1 - 0.1, y1 + 0.15, 0.2)
        mur.corniche(g + 9.8, 0.45, 0.4)
        if devant:
            mur.fronton(m, 1.4, g + 3.5, 0.7, 0.3, True)
            fa.lucarne(mur, m, g + 10.25, 0.75, 1.4, 0.2, True, prof=1.6)
    x, z = f.centre(poly)
    f.cone(a, 'ardoise', ardoise, f.decaler(poly, 0.35), g + 10.2, (x, g + 18.4, z))
    f.poutre(a, 'couleurs', a.rgb(PLOMB), (x, g + 18.2, z), (x, g + 20.2, z), 0.12)


def echevins(a, emprise, cour, g, patine):
    """Bâtiment de la rue des Gentilshommes : refends, cinq fenêtres cintrées, œils-de-bœuf sous des frontons."""
    p, q, q2, p2 = emprise                                 # façade sur la rue, puis derrière
    face = fa.vers(a, p, q, (2 * p[0] - p2[0], 2 * p[1] - p2[1]))
    mur, lg = fa.Mur(face, patine), face.lg
    b = min(a.sol(*face.xz(lg * t, 0.5)) for t in (0, 0.5, 1))
    y1, y2, y3 = b + 4.6, b + 9.4, b + 12.2
    axes_ = [lg * (k + 0.5) / 5 for k in range(5)]
    rdc = [B(u + s * 0.5, 0.3, b + 1.5, b + 3.3) for k, u in enumerate(axes_) if k != 3 for s in (-1, 1)] + [B(axes_[3], 0.9, b, b + 2.5, True, BOIS, 0.4)]
    mur.etage(b - 0.8, y1, rdc)
    mur.etage(y1, y2, [B(u, 0.85, b + 5.3, b + 7.8, True) for u in axes_])
    mur.etage(y2, y3)
    mur.bandeau(y1 - 0.1, y1 + 0.2, 0.22)
    mur.corniche(y2 - 0.1, 0.4, 0.35)
    mur.corniche(y3 - 0.4, 0.4, 0.45, 1.3)
    for k, u in enumerate(axes_):
        n = 10 if a.detail else 6
        rond = lambda r: [(u + r * math.cos(2 * math.pi * i / n), b + 10.7 + r * 1.2 * math.sin(2 * math.pi * i / n)) for i in range(n)]
        face.poly(mur.pierre(u, y2, 0.82), rond(0.62), 0.05)
        face.poly(a.rgb(OMBRE), rond(0.42), 0.08)
        mur.fronton(u, 1.3, y3, 0.8, 0.4, k % 2 == 1)
        if k:
            mur.pilastre(lg * k / 5, 0.25, y1 + 0.2, y2 - 0.1)
    for y in (0.9, 1.9, 2.9, 3.8) if a.detail else ():
        face.bloc(patine.unie(*face.pt(0, b + y), 0.7), 0, lg, b + y, b + y + 0.05, 0.015)
    poly = f.orienter(emprise)
    for i, r in enumerate(poly):
        s = poly[(i + 1) % 4]
        if {r, s} != {tuple(p), tuple(q)}:
            fa.Mur(o.Face(a, r, s), patine).etage(b - 0.6, y3)
    fa.toit(a, 'ardoise', a.rgb(ARDOISE), [p, q, q2, p2], y3, 3.2, 0.7, 0.7)
