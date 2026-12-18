"""
Fort Saint-Jean (#490), à l'entrée nord du Vieux-Port, vers 1880 : remparts sur le bord du rocher (porte côté ville),
tour du roi René (XVe siècle, carrée, couronnée de mâchicoulis et de créneaux, avec sa tourelle d'angle), tour du
Fanal (1644, à la pointe ouest, avec sa lanterne) et une caserne. Emprises et tracé des murs : section `monuments`
de outils/ign/1880.json (obstacles des terrains) ; ce script dessine ce qui est posé dessus. Voir formes.py.
"""
import math

import formes as f
from formes import dessin_pierre, dessin_tuiles

TEXTURES = {'pierre': dessin_pierre, 'tuiles': dessin_tuiles}

CALCAIRE = '#dcc9a2'      # pierre du fort, calcaire clair un peu doré
CALCAIRE_HAUT = '#e6d6b4'  # couronnement, plus éclairé
OMBRE = '#3b342c'          # meurtrières, porte, fenêtres
VITRE = '#f1d27a'          # vitres de la lanterne du Fanal
PLOMB = '#5b6268'          # coupole de la lanterne
TUILE = '#b9643f'
PARAPET = 3.2              # m au-dessus du sol intérieur, au plus haut près du mur


def _piece(a, ident):
    return next(p for p in a.monument['pieces'] if p['id'] == ident)


def _sol_bas(a, poly):
    return min(a.sol(x, z) for x, z in poly)


def _haut_ligne(a, x, z, ux, uz):
    """Haut du rempart en (x, z) : sol le plus haut à 4 m de part et d'autre de la ligne, plus le parapet."""
    return max(a.sol(x - uz * d, z + ux * d) for d in (-4, -2, 0, 2, 4)) + PARAPET


def remparts(a, mur):
    """Un rempart par segment de la ligne : murs descendus jusqu'au sol de chaque côté, haut continu d'un segment à
    l'autre, créneaux du côté du vide (le sol le plus bas)."""
    ligne = mur['ligne']
    e = mur['epaisseur'] / 2
    pierre = 'pierre' if a.detail else 'couleurs'
    # Haut à chaque sommet de la ligne (moyenne des directions voisines), donc sans marche entre deux segments
    hauts = []
    for i, (x, z) in enumerate(ligne):
        p, q = ligne[max(0, i - 1)], ligne[min(len(ligne) - 1, i + 1)]
        lg = math.hypot(q[0] - p[0], q[1] - p[1]) or 1.0
        hauts.append(_haut_ligne(a, x, z, (q[0] - p[0]) / lg, (q[1] - p[1]) / lg))
    for k, ((xa, za), (xb, zb)) in enumerate(zip(ligne, ligne[1:])):
        lg = math.hypot(xb - xa, zb - za)
        ux, uz = (xb - xa) / lg, (zb - za) / lg
        nx, nz = -uz, ux
        pa, pb = (xa - ux * e, za - uz * e), (xb + ux * e, zb + uz * e)
        poly = [(pa[0] + nx * e, pa[1] + nz * e), (pb[0] + nx * e, pb[1] + nz * e),
                (pb[0] - nx * e, pb[1] - nz * e), (pa[0] - nx * e, pa[1] - nz * e)]
        ha, hb = hauts[k], hauts[k + 1]

        def haut(x, z):  # interpolé le long du segment
            t = ((x - pa[0]) * ux + (z - pa[1]) * uz) / (lg + 2 * e)
            return ha + (hb - ha) * max(0.0, min(1.0, t))
        poly = f.orienter(poly)
        u = 0.0
        for i, p in enumerate(poly):
            q = poly[(i + 1) % 4]
            # Par tronçons de 3 m au plus : le pied du mur suit le sol (fossé, pente du rocher)
            n = max(1, math.ceil(math.hypot(q[0] - p[0], q[1] - p[1]) / 3.0))
            for t in range(n):
                r = (p[0] + (q[0] - p[0]) * t / n, p[1] + (q[1] - p[1]) * t / n)
                s = (p[0] + (q[0] - p[0]) * (t + 1) / n, p[1] + (q[1] - p[1]) * (t + 1) / n)
                f.paroi(a, pierre, a.rgb(CALCAIRE), r, s, (a.sol(*r) - 1.0, a.sol(*s) - 1.0), (haut(*r), haut(*s)), u)
                u += math.hypot(s[0] - r[0], s[1] - r[1])
        s = [(x, haut(x, z), z) for x, z in poly]
        a.ajouter(pierre, a.rgb(CALCAIRE_HAUT), s, [(0, 1, 2, 3)], [[(x / f.MOTIF, -z / f.MOTIF) for x, _, z in s]])
        if not a.detail:
            continue
        # Créneaux du côté le plus bas (le vide), meurtrières sur la face extérieure
        mx, mz = (xa + xb) / 2, (za + zb) / 2
        cote = 1.0 if a.sol(mx + nx * 5, mz + nz * 5) < a.sol(mx - nx * 5, mz - nz * 5) else -1.0
        p0, p1 = (xa, za), (xb, zb)
        if lg > 2.5:
            pas = 1.6 + 1.0
            n = max(1, int((lg + 1.0) // pas))
            marge = (lg - n * 1.6 - (n - 1) * 1.0) / 2
            for c in range(n):
                u = marge + c * pas + 0.8
                cx = p0[0] + ux * u + nx * cote * (e - 0.3)
                cz = p0[1] + uz * u + nz * cote * (e - 0.3)
                y = ha + (hb - ha) * (u / lg)
                f.boite(a, 'pierre', a.rgb(CALCAIRE_HAUT), cx, cz, 1.6, 0.6, y - 0.05, y + 1.1, math.atan2(uz, ux))
            # Meurtrières (fentes sombres) sur la face extérieure, tous les 6 m
            face = (pa, pb) if cote > 0 else (pb, pa)
            fp = (face[0][0] + nx * cote * e, face[0][1] + nz * cote * e)
            fq = (face[1][0] + nx * cote * e, face[1][1] + nz * cote * e)
            for m in range(1, int(lg // 6) + 1):
                u = m * lg / (int(lg // 6) + 1) + e
                y = (ha + (hb - ha) * (u / (lg + 2 * e))) - 2.2
                f.plaque(a, a.rgb(OMBRE), fp, fq, u - 0.12, u + 0.12, y, y + 1.2, 0.05)


def tour_roi_rene(a, piece):
    """Tour carrée de 15 m de côté : fût en pierre, cordon, couronne de mâchicoulis en encorbellement, créneaux,
    tourelle ronde à l'angle nord-est, quelques baies étroites."""
    poly = f.orienter(piece['emprise'])
    pierre = 'pierre' if a.detail else 'couleurs'
    bas = _sol_bas(a, poly) - 1.0
    sol = _sol_bas(a, poly) + 1.0
    # Le relief au pas de 10 m tasse le pied de la tour : elle dépasse d'au moins 9 m le rocher qui l'entoure
    cx, cz = f.centre(poly)
    rocher = max(a.sol(cx + 12 * math.cos(t / 4 * math.pi), cz + 12 * math.sin(t / 4 * math.pi)) for t in range(8))
    fut = max(sol + piece['hauteur'] - 3.0, rocher + PARAPET + 9.0)
    f.prisme(a, pierre, a.rgb(CALCAIRE), poly, bas, fut, couvrir=False)
    couronne = f.decaler(poly, 0.7)
    f.prisme(a, pierre, a.rgb(CALCAIRE_HAUT), couronne, fut, fut + 2.2, couvrir=True)
    if a.detail:
        # Mâchicoulis : consoles sous la couronne, ombre des trous entre elles
        for i, p in enumerate(couronne):
            q = couronne[(i + 1) % 4]
            lg = math.hypot(q[0] - p[0], q[1] - p[1])
            f.plaque(a, a.rgb(OMBRE), p, q, 0.3, lg - 0.3, fut - 0.02, fut + 0.5, 0.02)
            pp, qq = poly[i], poly[(i + 1) % 4]
            lg2 = math.hypot(qq[0] - pp[0], qq[1] - pp[1])
            ux, uz = (qq[0] - pp[0]) / lg2, (qq[1] - pp[1]) / lg2
            nx, nz = f.exterieure(pp, qq)
            for k in range(1, int(lg2 // 1.5)):
                u = k * lg2 / int(lg2 // 1.5)
                f.boite(a, 'pierre', a.rgb(CALCAIRE), pp[0] + ux * u + nx * 0.35, pp[1] + uz * u + nz * 0.35,
                        0.4, 0.7, fut - 1.2, fut, math.atan2(uz, ux))
            f.creneaux(a, 'pierre', a.rgb(CALCAIRE_HAUT), p, q, fut + 2.2, plein=1.4, vide=0.9, cote=-1.0)
            # Baies étroites sur deux niveaux, et un cordon à mi-hauteur
            for y in (fut - 16, fut - 9):
                f.plaque(a, a.rgb(OMBRE), pp, qq, lg2 / 2 - 0.35, lg2 / 2 + 0.35, y, y + 1.8, 0.05)
            f.plaque(a, a.rgb(CALCAIRE_HAUT), pp, qq, -0.05, lg2 + 0.05, fut - 12, fut - 11.65, 0.08, pierre)
    # Tourelle d'angle, au coin le plus au nord-est
    coin = max(poly, key=lambda p: p[0] - p[1])
    tx, tz = coin[0] + (cx - coin[0]) * 0.12, coin[1] + (cz - coin[1]) * 0.12
    f.cylindre(a, pierre, a.rgb(CALCAIRE), tx, tz, 1.9, fut + 2.2, fut + 6.0, cotes=10 if a.detail else 6)
    if a.detail:
        for i in range(10):
            t0, t1 = 2 * math.pi * i / 10, 2 * math.pi * (i + 0.55) / 10
            pts = [(tx + 1.9 * math.cos(t0), tz + 1.9 * math.sin(t0)), (tx + 1.9 * math.cos(t1), tz + 1.9 * math.sin(t1)),
                   (tx + 1.5 * math.cos(t1), tz + 1.5 * math.sin(t1)), (tx + 1.5 * math.cos(t0), tz + 1.5 * math.sin(t0))]
            f.prisme(a, 'pierre', a.rgb(CALCAIRE_HAUT), pts, fut + 6.0, fut + 6.9)


def tour_du_fanal(a, piece):
    """Tour carrée de 9 m : fût, corniche, parapet, et au milieu la lanterne (vitres, coupole de plomb, épi)."""
    poly = f.orienter(piece['emprise'])
    pierre = 'pierre' if a.detail else 'couleurs'
    bas = _sol_bas(a, poly) - 1.0
    sol = max(a.sol(x, z) for x, z in poly)
    haut = sol + piece['hauteur'] - 4.0
    f.prisme(a, pierre, a.rgb(CALCAIRE), poly, bas, haut, couvrir=False)
    corniche = f.decaler(poly, 0.45)
    f.prisme(a, pierre, a.rgb(CALCAIRE_HAUT), corniche, haut, haut + 0.6)
    cx, cz = f.centre(poly)
    if a.detail:
        dedans = f.decaler(poly, 0.1)
        for i, p in enumerate(dedans):  # parapet plein sur la corniche
            q = dedans[(i + 1) % 4]
            lg = math.hypot(q[0] - p[0], q[1] - p[1])
            ux, uz = (q[0] - p[0]) / lg, (q[1] - p[1]) / lg
            nx, nz = f.exterieure(p, q)
            f.boite(a, 'pierre', a.rgb(CALCAIRE_HAUT), (p[0] + q[0]) / 2 - nx * 0.2, (p[1] + q[1]) / 2 - nz * 0.2,
                    lg, 0.4, haut + 0.6, haut + 1.6, math.atan2(uz, ux))
        for i, p in enumerate(poly):  # une baie par face, à mi-hauteur
            q = poly[(i + 1) % 4]
            lg = math.hypot(q[0] - p[0], q[1] - p[1])
            f.arc(a, a.rgb(OMBRE), p, q, lg / 2 - 0.5, lg / 2 + 0.5, haut - 6.5, haut - 5.0, 0.05)
    # Lanterne : socle, cage vitrée à huit pans, coupole et épi
    f.cylindre(a, pierre, a.rgb(CALCAIRE_HAUT), cx, cz, 1.9, haut + 0.6, haut + 1.3, cotes=8)
    f.cylindre(a, 'couleurs', a.rgb(VITRE), cx, cz, 1.5, haut + 1.3, haut + 3.6, cotes=8, couvrir=False)
    if a.detail:
        for i in range(8):  # montants de la cage
            t = 2 * math.pi * (i + 0.5) / 8
            f.boite(a, 'couleurs', a.rgb(PLOMB), cx + 1.52 * math.cos(t), cz + 1.52 * math.sin(t), 0.14, 0.14,
                    haut + 1.3, haut + 3.6, t)
    f.cylindre(a, 'couleurs', a.rgb(PLOMB), cx, cz, 1.75, haut + 3.6, haut + 3.85, cotes=8)
    f.cone(a, 'couleurs', a.rgb(PLOMB), f.cercle(cx, cz, 1.7, 8), haut + 3.85, (cx, haut + 5.2, cz))
    if a.detail:
        f.cylindre(a, 'couleurs', a.rgb(PLOMB), cx, cz, 0.08, haut + 5.0, haut + 6.0, cotes=4)


def caserne(a, piece):
    """Caserne du fort : corps de deux niveaux en pierre, fenêtres régulières, toit de tuiles à quatre pans."""
    poly = f.orienter(piece['emprise'])
    pierre = 'pierre' if a.detail else 'couleurs'
    bas = _sol_bas(a, poly) - 0.6
    sol = max(a.sol(x, z) for x, z in poly)
    haut = sol + piece['hauteur'] - 2.6
    f.prisme(a, pierre, a.rgb(CALCAIRE), poly, bas, haut, couvrir=False)
    f.toit_croupe(a, 'tuiles' if a.detail else 'couleurs', a.rgb(TUILE), poly, haut, 2.6, 0.4 if a.detail else 0.0)
    if a.detail:
        for i, p in enumerate(poly):
            q = poly[(i + 1) % 4]
            lg = math.hypot(q[0] - p[0], q[1] - p[1])
            n = int(lg // 3.2)
            for k in range(n):
                u = (k + 0.5) * lg / n
                for y in (sol + 1.4, sol + 4.8):
                    f.plaque(a, a.rgb(OMBRE), p, q, u - 0.5, u + 0.5, y, y + 1.6, 0.05)


def porte(a, nord, sud):
    """Porte du fort, côté ville : arc de pierre entre les deux bouts de rempart (au-dessus du passage)."""
    pierre = 'pierre' if a.detail else 'couleurs'
    (xa, za), (xb, zb) = nord, sud
    lg = math.hypot(xb - xa, zb - za)
    ang = math.atan2(zb - za, xb - xa)
    cx, cz = (xa + xb) / 2, (za + zb) / 2
    sol = max(a.sol(xa, za), a.sol(xb, zb), a.sol(cx, cz))
    f.boite(a, pierre, a.rgb(CALCAIRE_HAUT), cx, cz, lg, 2.8, sol + 4.2, sol + 6.0, ang)
    if a.detail:
        f.creneaux(a, 'pierre', a.rgb(CALCAIRE_HAUT), (xa, za), (xb, zb), sol + 6.0, cote=1.0, retrait=0.5)
        f.creneaux(a, 'pierre', a.rgb(CALCAIRE_HAUT), (xa, za), (xb, zb), sol + 6.0, cote=-1.0, retrait=0.5)


def construire(a):
    for mur in a.monument.get('murs', []):
        remparts(a, mur)
    tour_roi_rene(a, _piece(a, 'tour-du-roi-rene'))
    tour_du_fanal(a, _piece(a, 'tour-du-fanal'))
    caserne(a, _piece(a, 'caserne'))
    murs = {m['id']: m['ligne'] for m in a.monument['murs']}
    porte(a, murs['enceinte-nord'][-1], murs['enceinte-est'][0])
