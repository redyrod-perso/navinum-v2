"""
Une petite gare urbaine des années 1870 (#862) : arcades au rez-de-chaussée, deux étages de fenêtres sous des frontons, comble d'ardoise à lucarnes, pavillon du
milieu et son horloge. Dessinée pour la gare Saint-Paul de Lyon (1876), d'après une carte postale de 1900 et une photographie d'aujourd'hui (regardées, non copiées).

Le plan vient de 1880.json : `repere.contour`, les points du bâtiment ([x, z]) ; `repere.centre` et `repere.axe` : milieu de la façade principale, vers le dedans. Chaque côté
reçoit ses travées ; là où la rue monte, le sol cache le bas des arcades. Dessin plausible : côtés, toit, nombre de travées hors de la façade. Ni quais ni trains.
"""
import math

import formes as f
import gothique as go
import notre_dame as nd
import pierre_de_lyon as pl
import repere as re

TEXTURES = pl.TEXTURES
PIERRE, MOULURE, BOIS, ARDOISE = '#fbedd2', '#eadbbd', '#6c5a48', '#7c838b'
REZ, ETAGE, CORNICHE, COMBLE, RETRAIT = 7.6, 12.5, 17.3, 20.4, 1.5
PAS, MILIEU = 4.1, 6.2


def construire(a):
    c = pl.plan(a, PIERRE, MOULURE)
    c.bois, c.ardoise = a.rgb(BOIS), a.rgb(ARDOISE)
    plan = f.orienter(a.monument['repere']['contour'])
    dedans = f.decaler(plan, -RETRAIT)
    for p, q, r, s in zip(plan, plan[1:] + plan[:1], dedans, dedans[1:] + dedans[:1]):
        m = nd.Mur(c, p, q)
        principale = m.nx * c.ux + m.nz * c.uz < -0.99
        cote(c, m, principale)
        (x0, z0), (x1, z1) = r, s
        go.pan(c.a, 'couleurs', c.ardoise, [m.pt(0, CORNICHE + 0.3, 0.1), m.pt(m.lg, CORNICHE + 0.3, 0.1), (x1, c.g + COMBLE, z1), (x0, c.g + COMBLE, z0)], (m.nx, 0.5, m.nz))
    f.dessus(c.a, 'couleurs', go.ombrer(c.ardoise, 1.15), dedans, c.g + COMBLE)


def cote(c, m, principale):
    for y0, y1 in ((c.bas, REZ), (REZ, CORNICHE)) if c.detail else ((c.bas, CORNICHE),):
        f.paroi(c.a, 'calcaire', c.pierre, m.p, m.q, c.g + y0, c.g + y1)
    for y, e in ((REZ, 0.3), (ETAGE, 0.2), (CORNICHE + 0.3, 0.55)):
        m.barre(c.claire, 0, m.lg, y - 0.45, y, e)
    if m.lg < 3.5:
        return
    n = max(1, round(m.lg / PAS))
    for k in range(n):
        u = m.lg * (k + 0.5) / n
        centre = principale and abs(u - m.lg / 2) < MILIEU
        m.pan(c.verre if k % 2 else c.bois, [(*p, 0.06) for p in m.arc(u, 1.3, 0.1, 4.7, 1.3, 3)], (0, 0, 1))
        for y0, y1 in ((8.9, 11.6), (13.3, 15.8)):
            (re.croisee if c.detail else re.vitre)(c, m, u, 0.68, y0, y1)
        if c.detail:
            m.ruban(c.claire, m.arc(u, 1.3, 0.1, 4.7, 1.3, 3), m.arc(u, 1.62, 0.1, 4.7, 1.62, 3), 0.16)
            m.pan(go.ombrer(c.bois, 0.8), [(u - 1.3, 4.6, 0.1), (u + 1.3, 4.6, 0.1), (u + 1.3, 4.8, 0.1), (u - 1.3, 4.8, 0.1)], (0, 0, 1))
            m.pan(go.ombrer(c.bois, 0.8), [(u - 0.06, 0.1, 0.1), (u + 0.06, 0.1, 0.1), (u + 0.06, 5.95, 0.1), (u - 0.06, 5.95, 0.1)], (0, 0, 1))
            m.barre(c.claire, u - 1.0, u + 1.0, 11.95, 12.15, 0.3)
            m.pan(c.claire, [(u - 1.0, 12.15, 0.28), (u + 1.0, 12.15, 0.28), (u, 12.62, 0.28)], (0, 0, 1))
            m.barre(c.claire, u - 0.9, u + 0.9, 16.1, 16.3, 0.2)
        if not centre:
            lucarne(c, m, u)
    if principale:
        pavillon(c, m)


def lucarne(c, m, u):
    m.barre(c.claire, u - 0.75, u + 0.75, CORNICHE + 0.3, CORNICHE + 2.5, -0.15, -1.5)
    m.pan(c.verre, [(u - 0.45, CORNICHE + 0.7, -0.1), (u + 0.45, CORNICHE + 0.7, -0.1), (u + 0.45, CORNICHE + 2.0, -0.1), (u - 0.45, CORNICHE + 2.0, -0.1)], (0, 0, 1))
    if c.detail:
        m.pan(c.claire, [(u + 0.85 * math.cos(math.pi * k / 4), CORNICHE + 2.5 + 0.5 * math.sin(math.pi * k / 4), -0.1) for k in range(5)], (0, 0, 1))


def pavillon(c, m):
    """Milieu de la façade, un peu en avant : étage d'attique, fronton et horloge, balcon de fer."""
    u, haut = m.lg / 2, COMBLE - 0.2
    for s in (-1, 1):
        m.pile(u + s * MILIEU - 0.45, u + s * MILIEU + 0.45, c.bas, CORNICHE, 0.35)
    for sens, e in ((1, 0.15), (-1, -2.0)):
        pts = [(u - MILIEU, CORNICHE + 0.3), (u + MILIEU, CORNICHE + 0.3), (u + MILIEU, haut), (u, haut + 2.4), (u - MILIEU, haut)]
        go.pan(c.a, 'calcaire', c.pierre, [m.pt(*p, e) for p in pts], (sens * m.nx, 0, sens * m.nz))
    for s in (-1, 1):
        x = u + s * MILIEU
        m.pan(c.pierre, [(x, CORNICHE + 0.3, 0.15), (x, haut, 0.15), (x, haut, -2.0), (x, CORNICHE + 0.3, -2.0)], (s, 0, 0))
        m.pan(c.claire, [(u + s * (MILIEU + 0.4), haut - 0.1, 0.5), (u, haut + 2.6, 0.5), (u, haut + 2.6, -2.1), (u + s * (MILIEU + 0.4), haut - 0.1, -2.1)], (s, 2, 0))
        m.pan(c.claire, [(u + s * (MILIEU + 0.4), haut - 0.1, 0.5), (u, haut + 2.6, 0.5), (u, haut + 2.1, 0.5), (u + s * (MILIEU - 0.8), haut - 0.1, 0.5)], (0, 0, 1))
        re.vitre(c, _avance(m), u + s * 4.1, 0.6, CORNICHE + 0.8, CORNICHE + 2.4)
    y = haut + 0.1
    n = 16 if c.detail else 8
    m.pan(c.claire, [(u + 1.3 * math.cos(2 * math.pi * k / n), y + 1.3 * math.sin(2 * math.pi * k / n), 0.3) for k in range(n)], (0, 0, 1))
    m.pan(c.noir, [(u + 0.95 * math.cos(2 * math.pi * k / n), y + 0.95 * math.sin(2 * math.pi * k / n), 0.34) for k in range(n)], (0, 0, 1))
    if not c.detail:
        return
    for t, lg in ((1.15, 0.5), (2.6, 0.8)):
        cu, cy = math.cos(t), math.sin(t)
        m.pan(c.claire, [(u - cy * 0.06, y + cu * 0.06, 0.37), (u + cy * 0.06, y - cu * 0.06, 0.37), (u + cu * lg, y + cy * lg, 0.37)], (0, 0, 1))
    m.barre(c.claire, u - MILIEU, u + MILIEU, REZ, REZ + 0.2, 1.1)
    for h in (0.35, 1.15):
        re.perche(c, c.fer, m.pt(u - MILIEU, REZ + h, 1.0), m.pt(u + MILIEU, REZ + h, 1.0), 0.04)
    for k in range(25):
        x = u - MILIEU + 2 * MILIEU * k / 24
        re.perche(c, c.fer, m.pt(x, REZ + 0.2, 1.0), m.pt(x, REZ + 1.15, 1.0), 0.025)


def _avance(m, e=0.15):
    return nd.Mur(m.c, m.xz(0, e), m.xz(m.lg, e))
