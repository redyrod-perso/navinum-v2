"""
Passage Pommeraye (#665), Buron et Durand-Gasselin, 1843 : on y marche, de la rue Santeuil (en haut) à la rue de la Fosse (en
bas), par la rampe du même nom (`rampes` de 1880.json).

Largeurs et hauteurs des porches (4,60 et 11,30 m, 4,20 et 13,10 m) et galerie de la Fosse (44,10 m) : source `pommeraye` ;
arcs doubleaux de la galerie Santeuil tous les 3,50 m. Cage de l'escalier : emprise de sa verrière dans la BD TOPO. Les vitres ne sont
pas dessinées, seulement leurs fers : le jeu n'a pas de matière transparente. Mezzanine en décor, nombre de statues plausible.
"""
import math

import formes as f
import immeubles as im
import ordonnance as o
from rampes import Rampe

TEXTURES = dict(im.TEXTURES)
STYLE = {'pierre': '#f2ebda', 'boutique': ('#6a2f2c', '#3c3f3a'), 'travee': 3.1}
STUC, BORDEAUX, VITRE, FER, SOL_, FILET, BOIS = '#f0eadc', '#6f2b2a', '#46525a', '#3b4144', '#d8d2c4', '#8c3a34', '#7a5a3c'
HALL = (38.0, 60.0, 5.2)       # m : début, fin et demi-largeur de la cage de l'escalier
SANTEUIL, FOSSE = 11.3, 13.1   # m : hauteur des galeries


def mur(r, v, t0, t1):
    """Façade intérieure à v m de l'axe, vue du passage : Face de o, u croissant le long du mur."""
    p, q = r.xz(t0, v), r.xz(t1, v)
    return o.Face(r.a, p, q) if v < 0 else o.Face(r.a, q, p)


def galerie(a, r, v, t0, t1, y, haut, entresol):
    """Boutiques sous des arcs, étage à pilastres, corniche ; `y` : sol de la galerie."""
    face = mur(r, v, t0, t1)
    stuc, blanc = a.rgb(STUC), a.rgb(STUC, 1.05)
    sommet = y + haut - 1.6
    face.plaque(stuc, 0, face.lg, y - 1.5, y + haut, 0.03, 'taille')
    n = max(1, round(face.lg / 3.5))
    pas = face.lg / n
    for k in range(n):
        u = pas * (k + 0.5)
        demi = pas / 2 - 0.35
        face.plaque(a.rgb(BORDEAUX), u - demi, u + demi, y, y + 3.1, 0.06)
        face.plaque(a.rgb(VITRE), u - demi + 0.15, u - 0.45, y + 0.6, y + 2.6, 0.09)
        face.plaque(a.rgb(VITRE), u + 0.45, u + demi - 0.15, y + 0.6, y + 2.6, 0.09)
        face.plaque(a.rgb(BOIS), u - 0.38, u + 0.38, y, y + 2.6, 0.09)
        if entresol:
            face.baie(a.rgb(VITRE), u, demi - 0.25, y + 3.5, y + 3.9, 0.07, 8)
        else:
            face.image('croisee', u - 0.6, u + 0.6, y + 3.9, y + 6.1, 0.07)
        face.image('croisee', u - 0.6, u + 0.6, sommet - 2.6, sommet - 0.6, 0.07)
    for k in range(n + 1):
        u = min(max(pas * k, 0.2), face.lg - 0.2)
        face.bloc(blanc, u - 0.2, u + 0.2, y, sommet, 0.14, dessus=False)
    for h in (3.2, 6.4 if entresol else 6.6):
        face.bloc(blanc, 0, face.lg, y + h, y + h + 0.2, 0.2, dessous=True)
    face.bloc(blanc, 0, face.lg, sommet, sommet + 0.35, 0.3, dessous=True)


def verriere(a, r, demi, t0, t1, y, montee, pas):
    """Fers d'une verrière à deux pans : fermes, faîtage, pannes."""
    fer = a.rgb(FER)
    n = max(2, round((t1 - t0) / pas))
    for k in range(n + 1):
        t = t0 + (t1 - t0) * k / n
        for s in (-1, 1):
            f.poutre(a, 'couleurs', fer, r.pt(t, s * demi, y), r.pt(t, 0, y + montee), 0.09)
    for v, h in ((0, montee), (-demi / 2, montee / 2), (demi / 2, montee / 2)):
        f.poutre(a, 'couleurs', fer, r.pt(t0, v, y + h), r.pt(t1, v, y + h), 0.07)


def doubleau(a, r, t, demi, y, montee, epais, sommet, couleur, porte=None):
    """Mur percé d'un arc en travers du passage : naissance à y, clé à y + montee, plein au-dessus jusqu'à `sommet`."""
    n = 10
    arc = [(demi * math.cos(math.pi * k / n), y + montee * math.sin(math.pi * k / n)) for k in range(n + 1)]
    for (v0, y0), (v1, y1) in zip(arc, arc[1:]):
        for tt, sens in ((t, -1), (t + epais, 1)):
            s = [r.pt(tt, v0, y0), r.pt(tt, v1, y1), r.pt(tt, v1, sommet), r.pt(tt, v0, sommet)]
            a.ajouter('couleurs', couleur, s, [(0, 1, 2, 3) if sens > 0 else (3, 2, 1, 0)], None)
        s = [r.pt(t, v0, y0), r.pt(t, v1, y1), r.pt(t + epais, v1, y1), r.pt(t + epais, v0, y0)]
        a.ajouter('couleurs', tuple(c * 0.9 for c in couleur[:3]) + (1.0,), s, [(0, 1, 2, 3), (3, 2, 1, 0)], None)


def entree(a, r, bout, demi, y, haut, total, profond=3.6):
    """Porche sur la rue : voûte, façade au-dessus, archivolte et enseigne. `bout` : 0 (Santeuil) ou 1 (Fosse)."""
    pierre, claire = a.rgb(STYLE['pierre']), a.rgb(STYLE['pierre'], 1.05)
    t0, t1 = (0.0, profond) if bout == 0 else (r.lg - profond, r.lg - 0.15)
    naissance = y + haut - demi
    doubleau(a, r, t0, demi, naissance, demi, t1 - t0, total, pierre)
    for v in (-demi, demi):
        mur(r, v, t0, t1).plaque(pierre, 0, t1 - t0, y - 1.5, naissance, 0.02, 'taille')
    f.dessus(a, 'couleurs', a.rgb(im.ARDOISE), [r.xz(t0, -demi), r.xz(t0, demi), r.xz(t1, demi), r.xz(t1, -demi)], total)
    p, q = (r.xz(t0, -demi), r.xz(t0, demi)) if bout == 0 else (r.xz(t1, demi), r.xz(t1, -demi))
    if o.Face(a, p, q).nx * r.ux * (1 if bout else -1) < 0:
        p, q = q, p
    face = o.Face(a, p, q)
    n = 12
    for k in range(n):
        c0, c1 = math.pi * k / n, math.pi * (k + 1) / n
        face.poly(claire, [(demi + e * math.cos(c), naissance + e * math.sin(c)) for e, c in ((demi, c0), (demi + 0.4, c0), (demi + 0.4, c1), (demi, c1))], 0.12)
    y1 = naissance + demi + 0.7
    face.bloc(claire, -0.3, face.lg + 0.3, y1, y1 + 0.22, 0.75, dessous=True)
    face.plaque((0.95, 0.95, 0.95, 1.0), -0.25, face.lg + 0.25, y1 + 0.22, y1 + 1.15, 0.7, 'balcon')
    while y1 + 3.6 < total:
        for u in (demi - 0.95, demi + 0.95):
            face.baie(claire, u, 0.8, y1 + 0.3, y1 + 2.2, 0.05, 8)
            face.baie(a.rgb(VITRE), u, 0.62, y1 + 0.3, y1 + 2.2, 0.08, 8)
        y1 += 3.7
        face.bloc(claire, 0, face.lg, y1 - 0.2, y1, 0.15, dessous=True)
    face.bloc(claire, 0, face.lg, total - 0.3, total, 0.5, dessous=True)


def cage(a, r, haut_, bas_):
    """Cage de l'escalier : murs, côtés à mi-hauteur et mezzanine en décor, garde-corps, statues porte-lumière."""
    t0, t1, demi = HALL
    mi = (haut_ + bas_) / 2      # sol des côtés : celui du palier, au-dessus du relief
    stuc, blanc, fer = a.rgb(STUC), a.rgb(STUC, 1.05), a.rgb(FER)
    sommet = haut_ + SANTEUIL - 1.0
    for v in (-demi, demi):
        face = mur(r, v, t0, t1)
        face.plaque(stuc, 0, face.lg, bas_ - 1.5, sommet, 0.03, 'taille')
        n = 6
        for k in range(n):
            u = face.lg * (k + 0.5) / n
            for y in (mi + 0.1, haut_ + 0.2, haut_ + 4.6):
                face.baie(blanc, u, 1.1, y, y + 2.3, 0.05, 8)
                face.baie(a.rgb(VITRE), u, 0.92, y, y + 2.3, 0.08, 8)
        for y in (haut_ - 0.15, haut_ + 4.1, sommet - 0.35):
            face.bloc(blanc, 0, face.lg, y, y + 0.3, 0.3, dessous=True)
    for s in (-1, 1):   # planchers des côtés : en haut le long de la cage, à mi-hauteur au-delà
        va, vb = s * r.demi, s * demi
        for ta, tb, y in ((t0, 40.0, haut_), (40.0, t1, mi)):
            r.bloc('couleurs', a.rgb(SOL_, 0.92), ta, tb, min(va, vb), max(va, vb), bas_ - 1.0, y - 0.02)
        r.bloc('couleurs', blanc, 40.0, t1, *sorted((s * (demi - 1.3), vb)), haut_ - 0.3, haut_)              # mezzanine
        for t, y in ((t, haut_) for t in (40.0, 45.0, 50.0, 55.0, 59.8)):
            f.poutre(a, 'couleurs', fer, r.pt(t, s * (demi - 1.25), mi), r.pt(t, s * (demi - 1.25), y + 1.0), 0.12)
        for h in (0.5, 1.0):
            f.poutre(a, 'couleurs', fer, r.pt(40.0, s * (demi - 1.25), haut_ + h), r.pt(t1, s * (demi - 1.25), haut_ + h), 0.05)
        for h in (0.5, 0.95):       # garde-corps des côtés, au-dessus de la volée du bas
            f.poutre(a, 'couleurs', fer, r.pt(49.6, s * (r.demi + 0.2), mi + h), r.pt(t1 - 0.4, s * (r.demi + 0.2), mi + h), 0.05)
        for k in range(24):
            t = 49.8 + 0.42 * k
            f.poutre(a, 'couleurs', fer, r.pt(t, s * (r.demi + 0.2), mi), r.pt(t, s * (r.demi + 0.2), mi + 0.95), 0.03)
        # Garde-corps de l'escalier, au bord de la volée
        points = [(t, y) for t, y in r.profil if t0 < t < t1]
        for (ta, ya), (tb, yb) in zip(points, points[1:]):
            for h in (0.15, 0.95):
                f.poutre(a, 'couleurs', fer, r.pt(ta, s * (r.demi + 0.1), ya + h), r.pt(tb, s * (r.demi + 0.1), yb + h), 0.07)
            m = max(1, round((tb - ta) / 0.45))
            for k in range(m + 1):
                t = ta + (tb - ta) * k / m
                f.poutre(a, 'couleurs', fer, r.pt(t, s * (r.demi + 0.1), r.sol(t)), r.pt(t, s * (r.demi + 0.1), r.sol(t) + 0.95), 0.03)
            f.paroi(a, 'couleurs', a.rgb(BOIS), *((r.xz(tb, s * r.demi), r.xz(ta, s * r.demi)) if s < 0 else (r.xz(ta, s * r.demi), r.xz(tb, s * r.demi))),
                    bas_ - 0.5, (yb, ya) if s < 0 else (ya, yb))
        for t in (41.0, 47.4, 50.6, 58.4):
            x, z = r.xz(t, s * (r.demi + 0.6))
            pied = mi if t > 40 else haut_
            haut = max(r.sol(t), mi) + 1.2
            f.cylindre(a, 'couleurs', stuc, x, z, 0.26, pied - 0.2, haut, 10)
            f.boite(a, 'couleurs', blanc, x, z, 0.62, 0.62, haut, haut + 0.12, r.angle)
            cap = math.atan2(r.uz * s, -r.ux * s)
            o.statue(a, blanc, x, z, haut + 0.12, 1.35, cap, 'plie')
            f.poutre(a, 'couleurs', fer, (x, haut + 1.3, z), (x, haut + 2.0, z), 0.06)
            o.revolution(a, 'couleurs', a.rgb('#f7edcf'), x, z, [(0.05, haut + 1.95), (0.17, haut + 2.12), (0.0, haut + 2.32)], 7)
    verriere(a, r, demi, t0, t1, sommet, 2.2, 2.4)


def construire(a):
    r = Rampe(a)
    haut_, bas_ = r.profil[0][1], 4.4
    for piece in a.monument['pieces']:
        im.immeuble(a, piece, dict(STYLE, niveau=(haut_ if 'santeuil' in piece['id'] else bas_)), mansarde=False)
    corniche = {0: haut_ + im.RDC + sum(im.ETAGES), 1: bas_ + im.RDC + sum(im.ETAGES)}
    if not a.detail:
        for bout, t in ((0, 0.0), (1, r.lg - 3.6)):
            r.bloc('couleurs', a.rgb(STYLE['pierre']), t, t + 3.5, -r.demi - 0.1, r.demi + 0.1, (haut_ if bout == 0 else bas_) + 7.5, corniche[bout])
        r.marches('couleurs', a.rgb(SOL_), a.rgb(SOL_), -r.demi, r.demi)
        return
    dalle = r.demi + 0.05   # devant les murs des immeubles, dont l'emprise est arrondie au décimètre
    r.marches('couleurs', a.rgb(SOL_), a.rgb(BOIS), -dalle, dalle)
    for ta, tb, y in ((3.6, 38.0, haut_), (60.0, 96.0, bas_)):   # filets rouges du dallage
        for v in (-1.35, 1.35):
            r.pan('couleurs', a.rgb(FILET), v - 0.06, v + 0.06, ta, y + 0.015, tb, y + 0.015)
    for s in (-1, 1):
        galerie(a, r, s * dalle, 3.6, HALL[0], haut_, SANTEUIL, True)
        galerie(a, r, s * dalle, HALL[1], r.lg - 3.6, bas_, FOSSE, False)
    n = 9
    for k in range(1, n):
        doubleau(a, r, 3.6 + (HALL[0] - 3.6) * k / n, dalle, haut_ + SANTEUIL - 3.2, 2.0, 0.45, haut_ + SANTEUIL, a.rgb(STUC, 1.03))
    verriere(a, r, dalle, 3.6, HALL[0], haut_ + SANTEUIL, 1.0, 1.75)
    verriere(a, r, dalle, HALL[1], r.lg - 3.6, bas_ + FOSSE, 1.1, 2.2)
    # Murs de bout de la cage, percés d'un arc
    doubleau(a, r, HALL[0], dalle, haut_ + 6.2, dalle, 0.4, haut_ + SANTEUIL + 0.5, a.rgb(STUC))
    doubleau(a, r, HALL[1] - 0.4, dalle, bas_ + 9.0, dalle, 0.4, haut_ + SANTEUIL + 0.5, a.rgb(STUC))
    for t in (HALL[0], HALL[1] - 0.4):
        for s in (-1, 1):
            r.bloc('couleurs', a.rgb(STUC), t, t + 0.4, *sorted((s * dalle, s * HALL[2])), bas_ - 1, haut_ + SANTEUIL + 0.5)
    cage(a, r, haut_, bas_)
    entree(a, r, 0, dalle, haut_, 7.6, corniche[0])
    entree(a, r, 1, dalle, bas_, 8.0, corniche[1])
