"""
Gare basse du funiculaire de la rue Terme (#863), à Lyon : la halle de bois de 1862, remplacée en 1907-1908.

Grand pignon de planches sur des poteaux à jambes de force, grand arc dessiné au milieu, frise claire, panneaux à jour aux deux bouts, bureau vitré,
barrières de bois ; deux petits wagons derrière et, au fond, l'entrée voûtée du tunnel. Façade, places des poteaux et wagons : cartes postales prises
avant 1907 et une vue des quais vers 1890 (regardées, non copiées). Hauteurs déduites des passants. Dessin plausible : profondeur, dedans, teintes (le vert
vient d'une carte coloriée à la main en 1903). Les inscriptions ne sont pas reprises : leur date n'est pas connue.
Repère : u vers le tunnel, v vers l'est.
"""
import math

import formes as f
import gothique as go
import pierre_de_lyon as pl
import repere as re

TEXTURES = pl.TEXTURES
PIERRE, MOULURE, BOIS, PLANCHE, JOUR, TOIT, WAGON, FOND = '#e6d8bd', '#d9ccb2', '#66795d', '#8b9a7c', '#d9d3b4', '#7a746c', '#5b3f33', '#4b463f'
DEMI, LONG, LINTEAU, EGOUT, FAITE, PORTAIL = 16.4, 17.6, 4.1, 4.9, 11.0, 19.2
POTEAUX = (-16.2, -9.2, -5.3, 4.6, 9.2, 16.2)
BUREAU = (-5.3, 9.2, 4.2)                                  # de, à, profondeur


def construire(a):
    c = pl.plan(a, PIERRE, MOULURE)
    c.bois, c.planche, c.jour, c.toit, c.wagon, c.fond = (a.rgb(x) for x in (BOIS, PLANCHE, JOUR, TOIT, WAGON, FOND))
    m = c.face(0, -DEMI, 0, DEMI)
    pignon(c, m)
    poteaux(c, m)
    bureau(c)
    toit(c)
    tunnel(c)
    for v in (-10.8, 12.7):
        wagon(c, v)
    if c.detail:
        for v0, v1 in ((POTEAUX[0], POTEAUX[2]), (POTEAUX[4], POTEAUX[5])):
            barriere(c, m, v0 + DEMI + 0.2, v1 + DEMI - 0.2)


def pente(v):
    return EGOUT + (FAITE - EGOUT) * (1 - abs(v) / DEMI)


def pignon(c, m):
    for s in (1, -1):
        m.pan(go.ombrer(c.planche, 1.0 if s > 0 else 0.6), [(0, EGOUT, 0), (2 * DEMI, EGOUT, 0), (DEMI, FAITE, 0)], (0, 0, s))
    m.barre(c.bois, 0, 2 * DEMI, LINTEAU, EGOUT, 0.18, -0.2)
    m.pan(c.jour, [(0.4, LINTEAU + 0.25, 0.2), (2 * DEMI - 0.4, LINTEAU + 0.25, 0.2), (2 * DEMI - 0.4, EGOUT - 0.2, 0.2), (0.4, EGOUT - 0.2, 0.2)], (0, 0, 1))
    for s in (-1, 1):                                       # rives du pignon, panneaux à jour des deux bouts
        m.pan(c.bois, [(DEMI + s * (DEMI + 0.5), EGOUT - 0.2, 0.25), (DEMI, FAITE + 0.1, 0.25), (DEMI, FAITE - 0.5, 0.25), (DEMI + s * (DEMI - 1.0), EGOUT - 0.2, 0.25)], (0, 0, 1))
        m.pan(c.jour, [(DEMI + s * 14.2, EGOUT + 0.15, 0.06), (DEMI + s * 9.8, EGOUT + 0.15, 0.06), (DEMI + s * 9.8, pente(9.8) - 0.55, 0.06)], (0, 0, 1))
    n, r = (10, 2.3) if c.detail else (5, 2.3)
    arcs = [[(DEMI + q * math.cos(math.pi * k / n), EGOUT + 0.5 + q * math.sin(math.pi * k / n)) for k in range(n + 1)] for q in (r - 0.55, r)]
    m.pan(go.ombrer(c.planche, 0.8), [(*p, 0.05) for p in arcs[0]], (0, 0, 1))
    m.ruban(c.jour, arcs[0][::-1], arcs[1][::-1], 0.12)
    if not c.detail:
        return
    m.anneau(c.jour, DEMI, FAITE - 1.3, 0.3, 0.5, 0.12, 8)
    for v in POTEAUX[1:-1]:                                 # montants, puis couvre-joints
        m.barre(c.bois, v + DEMI - 0.15, v + DEMI + 0.15, EGOUT, pente(v) - 0.3, 0.16)
    for k in range(1, 33):
        v = -DEMI + k
        bas = EGOUT + 0.5 + math.sqrt(max(0.0, r * r - v * v)) if abs(v) < r else EGOUT
        if abs(v) < 9.6 or abs(v) > 14.3:
            m.pan(go.ombrer(c.planche, 0.72), [(v + DEMI - 0.04, bas, 0.03), (v + DEMI + 0.04, bas, 0.03), (v + DEMI + 0.04, pente(v) - 0.3, 0.03), (v + DEMI - 0.04, pente(v) - 0.3, 0.03)], (0, 0, 1))
    for s in (-1, 1):                                       # bois découpé des panneaux et crête du faîte
        for k in range(8):
            v = s * (10.1 + 0.48 * k)
            h = (pente(v) - EGOUT - 0.7) * 0.92
            if h > 0.15:
                m.pan(c.ombre, [(DEMI + v - 0.12, EGOUT + 0.28, 0.09), (DEMI + v + 0.12, EGOUT + 0.28, 0.09), (DEMI + v, EGOUT + 0.2 + h, 0.09)], (0, 0, 1))
        for k in range(30):
            v = s * (DEMI + 0.3) * (k + 0.5) / 30
            for sens in (1, -1):
                m.pan(c.bois, [(DEMI + w, pente(w) + 0.12 + h, 0.3) for w, h in ((v - 0.2, 0), (v + 0.2, 0), (v, 0.34))], (0, 0, sens))
    f.poutre(c.a, 'couleurs', c.bois, c.pt(-0.3, 0, FAITE), c.pt(-0.3, 0, FAITE + 1.0), 0.14)


def poteaux(c, m):
    for v in POTEAUX:
        c.boite(0, 0.35, v - 0.18, v + 0.18, c.bas, LINTEAU, 'couleurs', c.bois, False)
        c.boite(-0.08, 0.43, v - 0.28, v + 0.28, c.bas, 0.5, 'couleurs', c.claire)
        if c.detail:
            for s in (-1, 1):
                if abs(v + s * 1.1) < DEMI:
                    f.poutre(c.a, 'couleurs', c.bois, c.pt(0.15, v + s * 0.1, LINTEAU - 1.3), c.pt(0.15, v + s * 1.1, LINTEAU), 0.16)
    for v in (-DEMI + 0.2, DEMI - 0.2):                     # côtés : soubassement de pierre et poteaux
        c.boite(0.4, LONG, v - 0.2, v + 0.2, c.bas, 1.1)
        for k in range(1, 5):
            c.boite(LONG * k / 4 - 0.3, LONG * k / 4, v - 0.15, v + 0.15, 1.1, LINTEAU + 0.4, 'couleurs', c.bois, False)
        c.boite(0, LONG, v - 0.15, v + 0.15, LINTEAU + 0.1, EGOUT, 'couleurs', c.bois)


def bureau(c):
    v0, v1, fond = BUREAU
    c.boite(0.3, fond, v0, v1, c.bas, LINTEAU, 'couleurs', c.planche, False)
    m = c.face(0.3, v0, 0.3, v1)
    m.barre(c.bois, 0, m.lg, c.bas, 0.9, 0.05)
    m.pan(c.verre, [(0.3, 2.5, 0.04), (m.lg - 0.3, 2.5, 0.04), (m.lg - 0.3, 3.9, 0.04), (0.3, 3.9, 0.04)], (0, 0, 1))
    for u, large in ((4.0, 1.5), (11.2, 1.1), (13.0, 1.1)):
        m.pan(c.fond, [(u - large / 2, 0.1, 0.07), (u + large / 2, 0.1, 0.07), (u + large / 2, 2.35, 0.07), (u - large / 2, 2.35, 0.07)], (0, 0, 1))
    if c.detail:
        for k in range(12):
            u = 0.3 + (m.lg - 0.6) * k / 11
            m.pan(c.bois, [(u - 0.05, 2.45, 0.07), (u + 0.05, 2.45, 0.07), (u + 0.05, 3.95, 0.07), (u - 0.05, 3.95, 0.07)], (0, 0, 1))
        for u, large in ((4.0, 1.5), (11.2, 1.1), (13.0, 1.1)):
            m.pan(c.verre, [(u - large / 2 + 0.12, 1.1, 0.1), (u + large / 2 - 0.12, 1.1, 0.1), (u + large / 2 - 0.12, 2.2, 0.1), (u - large / 2 + 0.12, 2.2, 0.1)], (0, 0, 1))


def toit(c):
    for s in (-1, 1):
        for dessus, k in ((1, 1.0), (-1, 0.5)):
            c.pan(go.ombrer(c.toit, k), [(-0.7, s * (DEMI + 0.6), EGOUT - 0.15 + 0.03 * dessus), (LONG + 0.3, s * (DEMI + 0.6), EGOUT - 0.15 + 0.03 * dessus), (LONG + 0.3, 0, FAITE + 0.1 + 0.03 * dessus),
                                         (-0.7, 0, FAITE + 0.1 + 0.03 * dessus)], (0, s * 0.35 * dessus, dessus))
    dos = c.face(LONG, DEMI, LONG, -DEMI)
    dos.pan(go.ombrer(c.planche, 0.8), [(0, EGOUT, 0), (2 * DEMI, EGOUT, 0), (DEMI, FAITE, 0)], (0, 0, 1))


def tunnel(c):
    """Mur de soutènement, et la voûte par où montent les deux voies."""
    m = c.face(PORTAIL, -DEMI, PORTAIL, DEMI)
    f.paroi(c.a, 'calcaire', c.pierre, m.p, m.q, c.g + c.bas, c.g + 8.6)
    f.dessus(c.a, 'couleurs', c.claire, c.poly([(PORTAIL, -DEMI), (PORTAIL + 0.9, -DEMI), (PORTAIL + 0.9, DEMI), (PORTAIL, DEMI)]), c.g + 8.6)
    voute = [(DEMI + 4.6 * math.cos(math.pi * k / 8), 1.4 + 4.0 * math.sin(math.pi * k / 8)) for k in range(9)]
    m.pan(c.noir, [(DEMI - 4.6, 0, 0.05), (DEMI + 4.6, 0, 0.05)] + [(*p, 0.05) for p in voute], (0, 0, 1))
    if c.detail:
        m.ruban(c.claire, voute[::-1], [(DEMI + (x - DEMI) * 1.13, 1.4 + (y - 1.4) * 1.13) for x, y in voute][::-1], 0.12)
        for v in (-10.8, 12.7):                             # deux voies, qui se rejoignent sous la voûte
            for e in (-0.72, 0.72):
                re.perche(c, c.fer, c.pt(4.5, v + e, 0.12), c.pt(LONG - 3, v + e, 0.12), 0.05)
                re.perche(c, c.fer, c.pt(LONG - 3, v + e, 0.12), c.pt(PORTAIL - 0.1, math.copysign(3.2, v) + e, 0.12), 0.05)


def wagon(c, v):
    """Petit wagon : caisse de bois, baies arrondies, toit un peu bombé."""
    u0, u1 = 5.0, 12.0
    c.boite(u0, u1, v - 1.15, v + 1.15, 0.5, 2.9, 'couleurs', c.wagon, False)
    c.boite(u0 - 0.25, u1 + 0.25, v - 1.3, v + 1.3, 2.9, 3.08, 'couleurs', go.ombrer(c.jour, 0.75))
    c.boite(u0 + 0.5, u1 - 0.5, v - 0.8, v + 0.8, 0.1, 0.5, 'couleurs', c.noir, False)
    for m in c.tour(u0, u1, v - 1.15, v + 1.15):
        n = 2 if m.lg < 4 else 5
        for k in range(n):
            u = m.lg * (k + 0.5) / n
            d = m.lg / n / 2 - 0.16
            m.pan(c.verre, [(u - d, 1.6, 0.03), (u + d, 1.6, 0.03), (u + d, 2.4, 0.03), (u + d * 0.6, 2.68, 0.03), (u - d * 0.6, 2.68, 0.03), (u - d, 2.4, 0.03)], (0, 0, 1))
        m.pan(c.jour, [(0, 1.38, 0.04), (m.lg, 1.38, 0.04), (m.lg, 1.48, 0.04), (0, 1.48, 0.04)], (0, 0, 1))


def barriere(c, m, u0, u1):
    for h in (0.35, 1.15):
        m.barre(c.planche, u0, u1, h, h + 0.1, -0.05, -0.12, False)
    n = round((u1 - u0) / 0.3)
    for k in range(n):
        u = u0 + (u1 - u0) * (k + 0.5) / n
        for s in (1, -1):
            m.pan(c.planche, [(u - 0.05, 0.1, -0.04), (u + 0.05, 0.1, -0.04), (u + 0.05, 1.35, -0.04), (u, 1.45, -0.04), (u - 0.05, 1.35, -0.04)], (0, 0, s))
