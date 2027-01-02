"""
L'église Saint-Nizier de Lyon, décembre 1880 (#862) : deux flèches différentes, la brique rose du XVe siècle au nord, la pierre ajourée finie en 1857 au sud.

- Façade ouest : étages relevés sur une photographie prise entre 1865 et 1881 (regardée, non copiée), l'écart des deux portails sur l'IGN servant d'échelle.
- Hauteurs des flèches, de la nef, des bas-côtés et du chevet : relevé LiDAR HD de l'IGN (le toit de la nef est presque plat).
- Au milieu, le porche Renaissance en cul-de-four et son fronton ; au-dessus, la grande fenêtre et le pignon du XIXe siècle.
- Horloge de la tour nord : elle est sur la même photographie ; la tour sud porte une petite rose au même étage.

Dessin plausible : remplages, nombre des crochets et des jours de la flèche, arcs-boutants, chevet, portes, hauteurs des étages. Saints des niches et caissons de la voûte non
détaillés. Les boutiques adossées au chevet ne sont pas dessinées : leur place en 1880 n'a pas été trouvée.

Repère : u vers le chevet, v vers le sud, hauteurs depuis le parvis. Portails et baies de clocher : ceux de la cathédrale (cathedrale_saint_jean.py).
"""
import math

import cathedrale_saint_jean as cj
import formes as f
import gothique as go
import ordonnance as o
import pierre_de_lyon as pl

TEXTURES = pl.TEXTURES
PIERRE, MOULURE, TUILE, PORTE, CADRAN, BRIQUE = '#fff1d8', '#e8d8b6', '#a8836a', '#5f4334', '#f1e6cb', '#c98b78'

DEMI = 12.6                                         # demi-largeur de la façade
TOURS, COTE = 9.1, 3.7                              # v de l'axe des tours (et des portails), demi-côté
BAS, CORNICHE, HAUT, PIGNON = 15.6, 27.8, 34.0, 33.6
PORCHE, NAISSANCE = 4.3, 11.2                       # cul-de-four : rayon, naissance
POINTE_BRIQUE, POINTE_PIERRE = 54.6, 57.0
NEF, MURS, FAITE, BAS_COTES = 7.2, 26.6, 29.2, 11.0
NORD, SUD = -16.5, 16.0
TRANSEPT, BRAS = (45.2, 56.6), 19.6
ABSIDE, RAYON, CHEVET = 59.0, 7.1, 8.3


def construire(a):
    c = pl.plan(a, PIERRE, MOULURE)
    c.tuile, c.porte, c.brique, c.cadran = a.rgb(TUILE), a.rgb(PORTE), a.rgb(BRIQUE), a.rgb(CADRAN)
    facade(c)
    for s in (-1, 1):
        tour(c, s)
    fleche_de_brique(c)
    fleche_de_pierre(c)
    nef(c)
    transept(c)
    choeur(c)


# ---------- façade ----------

def facade(c):
    ouest = c.face(0, -DEMI, 0, DEMI)
    m = DEMI
    for s in (-1, 1):
        u0, u1 = sorted((m + s * 5.4, m + s * DEMI))
        cj.portail(c, ouest, m + s * TOURS, 2.2, 2.9, 13.2, u0, u1)
        cj.mur(c, c.face(0, u0 - m, 0, u1 - m), 14.6, BAS)
        ouest.barre(c.claire, u0, u1, BAS - 0.5, BAS, 0.45)
        ouest.balustrade(BAS, 1.1, 0.4, 1.1, u0 + 0.3, u1 - 0.3)
    porche(c, ouest, m)
    # Étage du milieu, entre les tours, un peu en retrait : grande fenêtre, pignon à crochets
    k = 5.4
    haut = c.face(0.6, -k, 0.6, k)
    cj.mur(c, haut, 16.6, CORNICHE)
    haut.fenetre(k, 1.75, 21.3, 24.6, 2.4, oeil=True)
    if c.detail:
        haut.gable(k, 2.5, 25.2, 4.6, 0.4)
    for s, e in ((1, 0.0), (-1, -0.9)):
        go.pan(c.a, 'calcaire', c.pierre, [haut.pt(0.2, CORNICHE, e), haut.pt(2 * k - 0.2, CORNICHE, e), haut.pt(k, PIGNON, e)], (s * haut.nx, 0, s * haut.nz))
    for s in (-1, 1):
        haut.pan(c.claire, [(k + s * 5.4, CORNICHE, 0.3), (k, PIGNON + 0.5, 0.3), (k, PIGNON + 0.5, -1.1), (k + s * 5.4, CORNICHE, -1.1)], (s, 0.6, 0))
        haut.pan(c.claire, [(k + s * 5.4, CORNICHE, 0.3), (k, PIGNON + 0.5, 0.3), (k, PIGNON - 0.5, 0.3), (k + s * 4.8, CORNICHE, 0.3)], (0, 0, 1))
        for i in range(1, 9 if c.detail else 1):
            x, y, z = haut.pt(k + s * 5.4 * (1 - i / 9), CORNICHE + (PIGNON - CORNICHE) * i / 9, -0.3)
            go.crochet(c.a, c.claire, x, y + 0.3, z, haut.ux * s, haut.uz * s, 0.5)
    haut.pan(c.ombre, [(*p, 0.06) for p in haut.arc(k, 0.75, 29.0, 31.6, 1.0, 2)], (0, 0, 1))
    c.statue(0.9, 0, PIGNON + 0.3, 2.7, -1, 0)


def porche(c, m, u):
    """Porche Renaissance : niche en cul-de-four entre quatre colonnes doriques, fronton, petite niche à statue."""
    w0, w1 = u - 5.4, u + 5.4
    fond = -3.1
    if not c.detail:
        f.paroi(c.a, 'calcaire', c.pierre, m.xz(w0), m.xz(w1), c.g + c.bas, c.g + 16.6, w0)
        m.pan(go.ombrer(c.claire, 0.62), [(*p, 0.05) for p in m.arc(u, PORCHE, 0, NAISSANCE, PORCHE, 3)], (0, 0, 1))
        m.pan(c.porte, [(u - 1.3, 0, 0.1), (u + 1.3, 0, 0.1), (u + 1.3, 5.2, 0.1), (u - 1.3, 5.2, 0.1)], (0, 0, 1))
    else:
        m.perce(u, PORCHE, NAISSANCE, PORCHE, c.bas, 16.6, w0, w1)
        # Fond de la niche : cinq pans en demi-cercle aplati, puis la voûte en quatre anneaux
        n = 6
        plan = [(u - PORCHE * math.cos(math.pi * k / n), fond * math.sin(math.pi * k / n)) for k in range(n + 1)]
        for k, ((ua, ea), (ub, eb)) in enumerate(zip(plan, plan[1:])):
            m.pan(go.ombrer(c.claire, 0.84 if k % 2 else 0.9), [(ua, 0, ea), (ub, 0, eb), (ub, NAISSANCE, eb), (ua, NAISSANCE, ea)], (u - (ua + ub) / 2, 0, 1.5))
            for i in range(4):
                t0, t1 = (math.pi / 2 * j / 4 for j in (i, i + 1))
                coin = [(u + (ux - u) * math.cos(t), NAISSANCE + PORCHE * math.sin(t), e * math.cos(t)) for (ux, e), t in (((ua, ea), t0), ((ub, eb), t0), ((ub, eb), t1), ((ua, ea), t1))]
                m.pan(go.ombrer(c.claire, 0.6 if (i + k) % 2 else 0.72), coin if i < 3 else coin[:3], (u - (ua + ub) / 2, -2, 1.5))
        m.pan(go.ombrer(c.claire, 0.7), [(x, 0.03, e) for x, e in plan], (0, 1, 0))
        m.pan(c.porte, [(u - 1.3, 0, fond + 0.45), (u + 1.3, 0, fond + 0.45), (u + 1.3, 5.2, fond + 0.45), (u - 1.3, 5.2, fond + 0.45)], (0, 0, 1))
        m.barre(c.claire, u - 1.7, u + 1.7, 5.2, 5.7, fond + 0.9, fond + 0.2)
        m.pan(c.claire, [(u - 1.8, 5.7, fond + 0.9), (u + 1.8, 5.7, fond + 0.9), (u, 6.8, fond + 0.9)], (0, 0, 1))
        for k, (ux, e) in enumerate(plan):
            if 0 < k < n:
                x, z = m.xz(ux, e + 0.15)
                o.revolution(c.a, 'couleurs', c.claire, x, z, [(0.3, c.g), (0.24, c.g + NAISSANCE - 0.5), (0.36, c.g + NAISSANCE)], 6)
        m.ruban(c.claire, m.arc(u, PORCHE, NAISSANCE - 0.01, NAISSANCE, PORCHE, 5), m.arc(u, PORCHE + 0.45, NAISSANCE - 0.01, NAISSANCE, PORCHE + 0.45, 5), 0.12)
    for s in (-1, 1):                                       # colonnes doriques et leur entablement
        x, z = m.xz(u + s * 4.9, 0.75)
        if c.detail:
            o.revolution(c.a, 'couleurs', c.claire, x, z, [(0.55, c.g + c.bas), (0.55, c.g + 0.7), (0.44, c.g + 0.8), (0.38, c.g + NAISSANCE - 0.9), (0.55, c.g + NAISSANCE - 0.6)], 10)
        lo, hi = sorted((u + s * 4.3, u + s * 5.5))
        m.barre(c.claire, lo, hi, NAISSANCE - 0.6, NAISSANCE + 0.5, 1.35)
    m.barre(c.claire, u - 5.5, u + 5.5, 16.2, 17.0, 0.9)
    m.pan(go.ombrer(c.claire, 0.85), [(u - 5.3, 17.0, 0.5), (u + 5.3, 17.0, 0.5), (u, 19.6, 0.5)], (0, 0, 1))
    for s in (-1, 1):
        m.pan(c.claire, [(u + s * 5.6, 17.0, 0.9), (u, 19.9, 0.9), (u, 19.9, -0.6), (u + s * 5.6, 17.0, -0.6)], (s, 2, 0))
        m.pan(c.claire, [(u + s * 5.6, 17.0, 0.9), (u, 19.9, 0.9), (u, 19.3, 0.9), (u + s * 4.5, 17.0, 0.9)], (0, 0, 1))
    if c.detail:
        m.pile(u - 1.0, u + 1.0, 17.0, 21.0, 0.7)
        m.pan(c.ombre, [(*p, 0.75) for p in m.arc(u, 0.6, 17.5, 19.8, 0.7, 2)], (0, 0, 1))
        c.statue(-0.85, 0, 17.5, 2.0, -1, 0)


def tour(c, s):
    v0, v1 = s * TOURS - COTE, s * TOURS + COTE
    faces = c.tour(0.0, 7.6, v0, v1)
    for k, m in enumerate(faces):
        milieu = m.lg / 2
        depuis = BAS if k in (0, 3 if s < 0 else 1) else BAS_COTES
        for y0, y1 in ((depuis, CORNICHE), (CORNICHE, HAUT)) if c.detail else ((depuis, HAUT),):
            cj.mur(c, m, y0, y1)
        m.barre(c.claire, -0.2, m.lg + 0.2, CORNICHE - 0.45, CORNICHE, 0.4)
        for x in (-0.95, 0.95):
            cj.baie(c, m, milieu + x, 0.68, 28.4, 31.5, 1.1)
        m.barre(c.claire, -0.3, m.lg + 0.3, HAUT - 0.4, HAUT, 0.45)
        m.balustrade(HAUT, 1.2, 0.45, 1.05)
        for x in (0.55, m.lg - 0.55):                       # contreforts d'angle
            m.pile(x - 0.55, x + 0.55, BAS if k == 0 else depuis, 27.0, 0.7)
            if c.detail:
                m.pile(x - 0.45, x + 0.45, 27.0, 32.6, 0.45)
    devant = faces[0]
    m = devant.lg / 2
    if s < 0:
        horloge(c, devant, m, 22.9)
    else:
        devant.rose(m, 23.4, 1.35)
        for x in (-1.6, 0.0, 1.6) if c.detail else ():      # niches vides sous leurs dais
            devant.pan(c.ombre, [(*p, 0.06) for p in devant.arc(m + x, 0.5, 17.8, 19.9, 0.7, 2)], (0, 0, 1))
            devant.gable(m + x, 0.62, 20.4, 1.5, 0.3)
    f.dessus(c.a, 'couleurs', go.ombrer(c.claire, 0.75), c.poly([(0, v0), (7.6, v0), (7.6, v1), (0, v1)]), c.g + HAUT)
    for u, v in ((0, v0), (0, v1), (7.6, v0), (7.6, v1)):
        c.pinacle(u, v, HAUT - 0.2, 0.85, 1.9, 5.2)
    if c.detail:                                            # contrefort du coin de la façade
        x = s * (DEMI + 0.5)
        c.boite(0.6, 3.6, min(x - 0.9, x + 0.9), max(x - 0.9, x + 0.9), c.bas, 20.5)
        c.pinacle(2.1, x, 20.4, 1.3, 1.2, 4.6)


def horloge(c, m, u, y):
    n = 20 if c.detail else 10
    m.pan(c.cadran, [(u + 2.05 * math.cos(2 * math.pi * k / n), y + 2.05 * math.sin(2 * math.pi * k / n), 0.22) for k in range(n)], (0, 0, 1))
    if not c.detail:
        return
    m.anneau(c.claire, u, y, 2.05, 2.4, 0.34, n, 0.05)
    for k in range(12):
        t = math.pi * k / 6
        cu, cy = math.cos(t), math.sin(t)
        m.pan(c.noir, [(u + cu * r - cy * 0.09 * s, y + cy * r + cu * 0.09 * s, 0.26) for r, s in ((1.45, -1), (1.9, -1), (1.9, 1), (1.45, 1))], (0, 0, 1))
    for t, lg in ((1.15, 1.1), (2.6, 1.6)):
        cu, cy = math.cos(t), math.sin(t)
        m.pan(c.noir, [(u - cy * 0.1, y + cu * 0.1, 0.3), (u + cy * 0.1, y - cu * 0.1, 0.3), (u + cu * lg, y + cy * lg, 0.3)], (0, 0, 1))
    accolade = [(2.5, 0.6), (2.0, 1.9), (0.8, 2.7), (0.0, 4.2)]           # arc en accolade au-dessus du cadran
    for (xa, ya), (xb, yb) in zip(accolade, accolade[1:]):
        for s in (-1, 1):
            m.pan(c.claire, [(u + s * xa, y + ya, 0.5), (u + s * xb, y + yb, 0.5), (u + s * xb, y + yb - 0.45, 0.5), (u + s * (xa - 0.35), y + ya - 0.2, 0.5)], (0, 0, 1))


# ---------- flèches ----------

def octogone(c, v, r, n=8):
    x, z = c.xz(3.8, v)
    return go.anneau(x, z, r, n, math.atan2(c.uz, c.ux) + math.pi / n)


def fleche_de_brique(c):
    """Brique rose, à peine percée de lucarnes ; arêtes et boule de pierre."""
    v, r, y0, y1 = -TOURS, 2.75, HAUT, POINTE_BRIQUE - 2.2
    rangs = 9 if c.detail else 1
    for k in range(rangs):                                  # lits de brique, un ton sur deux
        t0, t1 = k / rangs, (k + 1) / rangs
        go.tronc(c.a, 'couleurs', go.ombrer(c.brique, 1.0 if k % 2 == 0 else 0.92), octogone(c, v, r * (1 - 0.94 * t0)), c.g + y0 + (y1 - y0) * t0,
                 octogone(c, v, r * (1 - 0.94 * t1)), c.g + y0 + (y1 - y0) * t1)
    x, z = c.xz(3.8, v)
    if not c.detail:
        f.cone(c.a, 'couleurs', c.brique, octogone(c, v, 0.2), c.g + y1, (x, c.g + POINTE_BRIQUE, z))
        return
    for y, lg in ((HAUT + 2.0, 0.95), (HAUT + 7.6, 0.6)):   # lucarnes sur quatre pans
        for du, dv in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            e = r * (1 - 0.94 * (y - y0) / (y1 - y0)) * 0.93 + 0.1
            pu, pv = 3.8 + du * e, v + dv * e
            tu, tv = -dv * lg / 2, du * lg / 2
            c.pan(c.ombre, [(pu - tu, pv - tv, y), (pu + tu, pv + tv, y), (pu + tu, pv + tv, y + lg * 1.3), (pu, pv, y + lg * 2.1), (pu - tu, pv - tv, y + lg * 1.3)], (du, dv, 0.1))
    o.revolution(c.a, 'couleurs', c.claire, x, z, [(0.2, c.g + y1), (0.42, c.g + y1 + 0.5), (0.12, c.g + y1 + 1.0)], 6)
    go.croix(c.a, c.fer, x, z, c.g + y1 + 0.9, c.g + POINTE_BRIQUE, 0.5, c.uz, -c.ux)


def fleche_de_pierre(c):
    """Pierre claire ajourée : huit arêtes à crochets, des jours sombres de plus en plus petits."""
    v, r, y0, y1 = TOURS, 2.85, HAUT, POINTE_PIERRE - 1.6
    x, z = c.xz(3.8, v)
    go.tronc(c.a, 'couleurs', c.claire, octogone(c, v, r), c.g + y0, octogone(c, v, r * 0.05), c.g + y1)
    if c.detail:
        ring, rangs = octogone(c, 0, 1.0), 7
        ox, oz = c.xz(3.8, 0)
        dirs = [(px - ox, pz - oz) for px, pz in ring]

        def pt(i, t, dans):
            (ax, az), (bx, bz) = dirs[i], dirs[(i + 1) % 8]
            e = r * (1 - 0.95 * t) + 0.04
            return x + (ax + (bx - ax) * dans) * e, c.g + y0 + (y1 - y0) * t, z + (az + (bz - az) * dans) * e
        q = 0.8
        total, t = sum(q ** k for k in range(rangs)), 0.0
        for k in range(rangs):
            haut = q ** k / total
            for i in range(8):
                (ax, az), (bx, bz) = dirs[i], dirs[(i + 1) % 8]
                go.pan(c.a, 'couleurs', c.ombre, [pt(i, t + haut * h, d) for d, h in ((0.24, 0.12), (0.76, 0.12), (0.76, 0.66), (0.5, 0.92), (0.24, 0.66))], (ax + bx, 0.2, az + bz))
            t += haut
        for dx, dz in dirs:
            for k in range(11):
                t = (k + 0.6) / 11.4
                e = r * (1 - 0.95 * t)
                go.crochet(c.a, c.claire, x + dx * e, c.g + y0 + (y1 - y0) * t, z + dz * e, dx, dz, 0.5 - 0.2 * t)
        for du, dv in ((-1, 0), (1, 0), (0, -1), (0, 1)):   # petits gâbles au pied
            u_, v_ = 3.8 + du * 2.75, v + dv * 2.75
            c.face(u_ - dv * 1.1, v_ + du * 1.1, u_ + dv * 1.1, v_ - du * 1.1).gable(1.1, 1.1, HAUT + 0.9, 3.6, 0.25)
        go.croix(c.a, c.fer, x, z, c.g + y1, c.g + POINTE_PIERRE, 0.5, c.uz, -c.ux)
    else:
        f.cone(c.a, 'couleurs', c.claire, octogone(c, v, 0.16), c.g + y1, (x, c.g + POINTE_PIERRE, z))


# ---------- nef, transept, chevet ----------

def nef(c):
    debut, fin = 7.6, TRANSEPT[0]
    hauts = c.tour(debut, fin, -NEF, NEF)
    piles = [debut + 3.2 + 6.1 * k for k in range(6)]
    for s, m, bord in ((-1, hauts[3], NORD), (1, hauts[1], SUD)):
        cj.mur(c, m, BAS_COTES, MURS)
        depart = 3.0 if s < 0 else 3.6
        bas = c.face(fin, bord, depart, bord) if s < 0 else c.face(depart, bord, fin, bord)
        cj.mur(c, bas, c.bas, BAS_COTES)
        bout = c.face(depart, bord, depart, -DEMI) if s < 0 else c.face(depart, DEMI, depart, bord)
        cj.mur(c, bout, c.bas, BAS_COTES)
        bas.barre(c.claire, 0, bas.lg, BAS_COTES - 0.4, BAS_COTES, 0.35)
        bas.balustrade(BAS_COTES, 1.0, 0.35, 1.3)
        cj.toit(c, [(depart, bord, BAS_COTES), (fin, bord, BAS_COTES), (fin, s * NEF, BAS_COTES + 2.6), (depart, s * NEF, BAS_COTES + 2.6)], None, (0, s, 2))
        m.barre(c.claire, 0, m.lg, MURS - 0.4, MURS, 0.3)
        m.balustrade(MURS, 1.0, 0.3, 1.4)
        for k, u in enumerate(piles):
            milieu = u + 3.05
            if milieu < fin - 1:
                m.fenetre(milieu - debut if s > 0 else fin - milieu, 1.7, 16.2, 22.0, 2.6)
                bas.fenetre(milieu - depart if s > 0 else fin - milieu, 1.45, 2.8, 7.4, 2.1)
            if u > fin - 2:
                continue
            v = s * (abs(bord) - 1.0)
            c.boite(u - 0.5, u + 0.5, min(v - 1.0, v + 1.0), max(v - 1.0, v + 1.0), BAS_COTES - 0.3, 21.4, couvrir=c.detail)
            c.pinacle(u, v, 21.2, 0.95, 1.0, 4.4, fin=False)
            go.arc_boutant(c.a, c.claire, c.xz(u, s * NEF), c.g + 24.4, c.xz(u, v - s), c.g + 20.4, 0.6, 0.7, 3 if c.detail else 1)
            if c.detail:
                x = u - depart if s > 0 else fin - u
                bas.pile(x - 0.4, x + 0.4, c.bas, 9.8, 0.7)
    for s in (-1, 1):
        cj.toit(c, [(1.2, s * (NEF - 0.4), MURS), (ABSIDE, s * (NEF - 0.4), MURS), (ABSIDE, 0, FAITE), (1.2, 0, FAITE)], None, (0, s, 1))


def transept(c):
    u0, u1 = TRANSEPT
    milieu = (u0 + u1) / 2
    for s in (-1, 1):
        v0, v1 = (NEF, BRAS) if s > 0 else (-BRAS, -NEF)
        ouest, est = c.face(u0, v0, u0, v1), c.face(u1, v1, u1, v0)
        bout = c.face(u1, -BRAS, u0, -BRAS) if s < 0 else c.face(u0, BRAS, u1, BRAS)
        for m in (ouest, est, bout):
            cj.mur(c, m, c.bas, MURS)
            m.barre(c.claire, 0, m.lg, MURS - 0.4, MURS, 0.3)
        est.fenetre(est.lg / 2, 1.5, 12.0, 20.5, 2.3)
        k = bout.lg / 2
        go.pan(c.a, 'calcaire', c.pierre, [bout.pt(0.3, MURS), bout.pt(bout.lg - 0.3, MURS), bout.pt(k, FAITE + 1.0)], (bout.nx, 0, bout.nz))
        bout.fenetre(k, 2.4, 10.5, 19.2, 3.8, oeil=True)
        bout.pan(c.porte, [(*p, 0.08) for p in bout.arc(k, 1.3, 0, 3.0, 1.6, 2)], (0, 0, 1))
        if c.detail:
            bout.ruban(c.claire, bout.arc(k, 1.3, 0, 3.0, 1.6, 3), bout.arc(k, 1.8, 0, 3.0, 2.3, 3), 0.3, 0.1)
        for u in (u0 + 0.5, u1 - 0.5):                      # tourelles d'angle
            f.prisme(c.a, 'calcaire', c.pierre, f.cercle(*c.xz(u, s * BRAS), 1.3, 8 if c.detail else 5), c.g + c.bas, c.g + 29.0)
            x, z = c.xz(u, s * BRAS)
            f.cone(c.a, 'couleurs', c.claire, f.cercle(x, z, 1.45, 8 if c.detail else 5), c.g + 29.0, (x, c.g + 33.6, z))
        for du in (-1, 1):
            cj.toit(c, [(milieu + du * 5.5, s * (BRAS - 0.3), MURS), (milieu, s * (BRAS - 0.3), FAITE), (milieu, 0, FAITE), (milieu + du * 5.5, 0, MURS)], None, (du, 0, 1))


def choeur(c):
    u1 = TRANSEPT[1]
    plan = [(u1, -RAYON), (ABSIDE, -RAYON)] + [(ABSIDE + RAYON * math.cos(t), RAYON * math.sin(t)) for t in (math.radians(d) for d in (-54, -18, 18, 54))] + [(ABSIDE, RAYON), (u1, RAYON)]
    for k, (p, q) in enumerate(zip(plan, plan[1:])):
        m = c.face(*q, *p)
        cj.mur(c, m, CHEVET - 0.5, MURS - 1)
        m.barre(c.claire, -0.1, m.lg + 0.1, MURS - 1.4, MURS - 1, 0.35)
        m.balustrade(MURS - 1, 1.0, 0.35, 1.2)
        if 0 < k < len(plan) - 2:
            m.fenetre(m.lg / 2, 1.1, 11.0, 20.6, 2.0)
        if k and c.detail:
            c.pinacle(*p, MURS - 1.5, 0.7, 1.6, 4.0, fin=False)
        if 0 < k < len(plan) - 2:                           # toit de l'abside, en éventail depuis le bout du faîte
            cj.toit(c, [(*p, MURS - 0.4), (*q, MURS - 0.4), (ABSIDE, 0, FAITE)], None, (p[0] + q[0] - 2 * ABSIDE + 2, p[1] + q[1], 20))
    bas = [(u1, -18.5), (65.0, -17.0), (71.5, -11.0), (71.5, 11.0), (65.0, 17.0), (u1, 18.5)]     # chapelles et sacristies basses
    for p, q in zip(bas, bas[1:]):
        m = c.face(*q, *p)
        cj.mur(c, m, c.bas, CHEVET)
        m.barre(c.claire, 0, m.lg, CHEVET - 0.4, CHEVET, 0.3)
        n = max(1, round(m.lg / 4.6))
        for k in range(n):
            m.fenetre(m.lg * (k + 0.5) / n, 0.85, 3.0, 5.6, 1.2)
    f.dessus(c.a, 'couleurs', go.ombrer(c.tuile, 0.95), c.poly(bas), c.g + CHEVET - 0.1)
