"""
Temple protestant de La Rochelle (#721), rue Saint-Michel, décor : ancienne église des Récollets de 1691, rebâtie en 1705, au culte réformé depuis 1798.

Façade d'après les photographies de Wikimedia Commons : porte à fronton courbe, haute baie cintrée, deux niches vides sur des culs-de-lampe, chaînes à
refends, ailerons, deux pyramides, fronton. Emprise et toit de tuiles : IGN. DESSIN PLAUSIBLE : hauteurs, baies des flancs, sculptures simplifiées, porte de bois brun
(le bleu d'aujourd'hui n'est pas attesté). Pièce `nef` : ses deux premiers sommets donnent la façade.
"""
import math

import facades as fa
import formes as f
import ordonnance as o
import pierre_usee as pu
from facades import B

TEXTURES = fa.TEXTURES
TUILE, BOIS, NICHE = '#b0826a', '#5d4632', '#c3b596'
ORDRE, HAUT, FAITE = 9.8, 12.9, 15.0
CENTRE = 3.1                                                # demi-largeur de la travée du milieu


def construire(a):
    emprise = [tuple(p) for p in a.monument['pieces'][0]['emprise']]
    p, q, q2, p2 = emprise
    face = fa.vers(a, p, q, (2 * p[0] - p2[0], 2 * p[1] - p2[1]))
    lg, m = face.lg, face.lg / 2
    g = max(a.sol(*face.xz(m + s, 0.6)) for s in (-5, 0, 5))
    patine = pu.Patine(a, '#f3e9d3', '#e2cfaa', '#98907f', g, (g + ORDRE, g + FAITE), 229)
    mur = fa.Mur(face, patine)
    cotes = [m - 5.1, m + 5.1]
    mur.etage(g - 1.0, g + 4.2, [B(m, 1.0, g + 0.35, g + 3.5, False, BOIS, 0.45)])
    baies = [B(m, 1.05, g + 5.5, g + 9.2, True, fa.VITRE, 0.4)]
    if a.detail:
        baies += [B(u, 0.75, g + 4.6, g + 6.9, True, NICHE, 0.5) for u in cotes]
    mur.etage(g + 4.2, g + 10.3, baies)
    mur.etage(g + 10.3, g + HAUT, (), m - CENTRE, m + CENTRE)
    for s in (-1, 1):                                       # entablement des côtés, chaînes à refends, ailerons, pyramides
        u0, u1 = sorted((m + s * CENTRE, m + s * m))
        mur.corniche(g + ORDRE, 0.6, 0.45, 0, u0, u1)
        for u in (m + s * (CENTRE - 0.45), m + s * (m - 0.6)):
            haut = HAUT if abs(u - m) < CENTRE else ORDRE
            mur.pile(u - 0.45, u + 0.45, g - 0.6, g + haut, 0.2)
            for k in range(int(haut / 0.5) if a.detail else 0):
                face.bloc(mur.pierre(u, g + 5, 0.66), u - 0.46, u + 0.46, g + 0.4 + 0.5 * k, g + 0.46 + 0.5 * k, 0.21)
        n = 6 if a.detail else 3
        courbe = [(CENTRE + 2.6 * (1 - math.sin(math.pi / 2 * k / n)), ORDRE + 0.6 + 2.5 * (1 - math.cos(math.pi / 2 * k / n))) for k in range(n + 1)]
        for (xa, ya), (xb, yb) in zip(courbe, courbe[1:]):
            pts = [(m + s * CENTRE, g + ya), (m + s * xa, g + ya), (m + s * xb, g + yb), (m + s * CENTRE, g + yb)]
            mur.quad(pts if s > 0 else pts[::-1])
            mur.quad(pts[::-1] if s > 0 else pts, 0.8, -0.6)
            dessus = [face.pt(m + s * xa, g + ya, 0), face.pt(m + s * xa, g + ya, -0.6), face.pt(m + s * xb, g + yb, -0.6), face.pt(m + s * xb, g + yb, 0)]
            a.ajouter('couleurs', mur.pierre(m, g + 11, 0.9), dessus, [(0, 1, 2, 3)[::s]], None)
        x, z = face.xz(m + s * (m - 0.7), -0.5)
        base = g + ORDRE + 0.6
        f.boite(a, 'couleurs', mur.pierre(m, base, 0.9), x, z, 1.1, 0.9, base, base + 0.5, face.angle)
        f.cone(a, 'couleurs', mur.pierre(m, base, 0.92), f.rectangle(x, z, 0.85, 0.75, face.angle), base + 0.5, (x, base + 3.0, z))
    mur.corniche(g + HAUT - 0.05, 0.4, 0.35, 0, m - CENTRE - 0.1, m + CENTRE + 0.1)
    o.fronton(face, mur.pierre(m, g + HAUT, 0.95), m - CENTRE - 0.3, m + CENTRE + 0.3, g + HAUT + 0.35, 1.75, 0.35, -0.6) if a.detail else \
        mur.fronton(m, CENTRE + 0.3, g + HAUT + 0.35, 1.75, 0.35)
    f.prisme(a, 'couleurs', mur.pierre(m, g + 11, 0.8), f.orienter([face.xz(m - CENTRE, -0.1), face.xz(m + CENTRE, -0.1), face.xz(m + CENTRE, -0.6), face.xz(m - CENTRE, -0.6)]), g + ORDRE, g + HAUT)
    # Porte, cadres, palmes et guirlandes
    mur.cadre(B(m, 1.0, g + 0.35, g + 3.5), 0.32, 0.14)
    mur.bandeau(g + 3.95, g + 4.25, 0.35, m - 1.6, m + 1.6)
    mur.fronton(m, 1.6, g + 4.25, 0.85, 0.35, True)
    f.prisme(a, 'couleurs', mur.pierre(m, g, 0.85), f.orienter([face.xz(m - 1.8), face.xz(m + 1.8), face.xz(m + 1.8, 0.8), face.xz(m - 1.8, 0.8)]), g - 0.5, g + 0.2)
    if a.detail:
        clair = mur.pierre(m, g + 7, 1.0)
        for u in cotes:
            x, z = face.xz(u, 0.0)
            o.revolution(a, 'couleurs', clair, x, z, [(0.05, g + 2.9), (0.35, g + 3.5), (0.6, g + 4.1), (0.95, g + 4.35), (0.95, g + 4.55)], 10)
            for k in range(7):                              # guirlande
                t = (k - 3) / 3
                y = g + 8.15 - 0.3 * (1 - t * t)
                face.bloc(clair, u + t * 0.95 - 0.16, u + t * 0.95 + 0.16, y, y + 0.3, 0.14, dessous=True)
        for s in (-1, 1):                                   # palmes au-dessus de la baie
            for k in range(5):
                t = 0.35 + 0.28 * k
                f.poutre(a, 'couleurs', clair, face.pt(m + s * 0.15 + s * 0.25 * k, g + 11.1 + 0.15 * k * (1 - k / 6), 0.06),
                         face.pt(m + s * (0.45 + 0.3 * k), g + 11.75 - 0.18 * k, 0.1), 0.16)
        for k in range(1, 4):                               # barres de la verrière
            face.plaque(a.rgb('#8e8b80'), m - 1.05, m + 1.05, g + 5.5 + 1.0 * k, g + 5.55 + 1.0 * k, -0.36)
        for d in (-0.35, 0.35):
            face.plaque(a.rgb('#8e8b80'), m + d - 0.025, m + d + 0.025, g + 5.5, g + 10.1, -0.36)
    # Nef : murs aveugles contre les voisins, baies hautes, toit de tuiles
    poly = f.orienter(emprise)
    for i, r in enumerate(poly):
        t = poly[(i + 1) % 4]
        if {r, t} == {p, q}:
            continue
        cote = o.Face(a, r, t)
        n = round(cote.lg / 6.5) if cote.lg > 20 else 0
        fa.Mur(cote, patine).etage(g - 1.0, g + 8.8, [B(cote.lg * (k + 0.5) / n, 0.8, g + 5.2, g + 7.4, True, fa.VITRE) for k in range(n)])
    fa.toit(a, 'couleurs', a.rgb(TUILE), [face.xz(lg, -0.65) if face.p == p else face.xz(0, -0.65), q2, p2, face.xz(0, -0.65) if face.p == p else face.xz(lg, -0.65)], g + 8.8, 3.0, 0.0, 0.9)
