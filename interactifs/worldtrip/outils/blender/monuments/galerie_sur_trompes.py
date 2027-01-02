"""
La galerie de Philibert Delorme, 8 rue Juiverie à Lyon (1536), décembre 1880 (#862) : au fond d'une petite cour, une galerie de trois arcades entre deux
tourelles rondes portées par des trompes, sans rien poser au sol.

Relevée sur des photographies d'aujourd'hui et un dessin ancien (regardés, non copiés). La tourelle de droite a deux étages, celle de gauche un seul ; puits sous la trompe de droite.
Dessin plausible : toutes les cotes (aucun relevé trouvé), la taille et l'orientation de la cour (le vide des maisons de l'IGN, sans la tourelle d'escalier qui le coupe), frise simplifiée.
On entre dans la cour par une allée (`passages` de 1880.json, #864).

Repère : u du mur du fond vers la cour, v vers la gauche du visiteur qui regarde la galerie ; hauteurs depuis les dalles.
"""
import math

import formes as f
import gothique as go
import notre_dame as nd
import ordonnance as o
import passages
import pierre_de_lyon as pl
import repere

TEXTURES = pl.TEXTURES
ENDUIT, MOULURE, TUILE, BOIS = '#eadcc2', '#e6d7b8', '#a8836a', '#6a4a33'
RAYON = 0.95                                        # tourelles
SOL_GALERIE, APPUI, DESSOUS, EGOUT = 8.0, 8.85, 10.7, 11.5
ARCADES = 3


def construire(a):
    c = pl.plan(a, ENDUIT, MOULURE)
    c.tuile, c.bois = a.rgb(TUILE), a.rgb(BOIS)
    demi = a.monument['repere']['demi']
    # Le mur du fond, vu de la cour : m.u va de gauche à droite pour le visiteur
    m = c.face(0, demi, 0, -demi)
    dalles(c, a)
    fond(c, m)
    galerie(c, m)
    for s, etages in ((-1, 1), (1, 2)):
        tourelle(c, m, m.lg / 2 + s * (demi - RAYON - 0.06), etages)
    puits(c, m, m.lg / 2 + demi - RAYON - 0.2)


def dalles(c, a):
    """Dalles au ras du sol où l'on marche, qu'elles suivent case par case : les pavés de la ville ne percent pas."""
    for triangle in passages.trianguler(a.monument['repere']['cour']):
        for m in passages.selon_le_relief(a.relief, triangle):
            m = f.orienter(m)
            c.a.ajouter('couleurs', go.ombrer(c.claire, 0.72), [(x, a.dessus_du_sol(x, z) + 0.03, z) for x, z in m], [tuple(range(len(m)))])


def fond(c, m):
    """Mur d'enduit, grand arc surbaissé à gauche avec sa porte en hauteur, porte basse à droite."""
    f.paroi(c.a, 'calcaire', c.pierre, m.p, m.q, c.g + c.bas, c.g + SOL_GALERIE - 0.7)
    u, d = m.lg * 0.4, m.lg * 0.24
    m.pan(go.ombrer(c.pierre, 0.6), [(*p, 0.03) for p in m.arc(u, d, 0, 4.2, d, 5)], (0, 0, 1))
    u2 = m.lg - RAYON - 0.5
    m.pan(c.bois, [(u2 - 1.35, 0, 0.06), (u2 - 0.45, 0, 0.06), (u2 - 0.45, 2.3, 0.06), (u2 - 1.35, 2.3, 0.06)], (0, 0, 1))
    if not c.detail:
        return
    m.ruban(c.claire, m.arc(u, d, 0, 4.2, d, 5), m.arc(u, d + 0.38, 0, 4.2, d + 0.38, 5), 0.1)
    m.barre(c.claire, u - d, u + d, 2.55, 2.8, 0.25)        # palier et sa porte, sous l'arc
    m.pan(c.bois, [(u - 0.5, 2.8, 0.07), (u + 0.5, 2.8, 0.07), (u + 0.5, 5.0, 0.07), (u - 0.5, 5.0, 0.07)], (0, 0, 1))
    for h in (0.45, 0.95):
        repere.perche(c, c.fer, m.pt(u - d, 2.8 + h, 0.2), m.pt(u + d, 2.8 + h, 0.2), 0.025)
    m.pan(c.bois, [(u - 0.55, 0, 0.07), (u + 0.55, 0, 0.07), (u + 0.55, 2.1, 0.07), (u - 0.55, 2.1, 0.07)], (0, 0, 1))


def galerie(c, m):
    """Allège, trois arcs en anse de panier entre des pilastres, frise à triglyphes, toit bas."""
    w0, w1, e = 2 * RAYON + 0.1, m.lg - 2 * RAYON - 0.1, 0.5
    f.paroi(c.a, 'calcaire', c.pierre, m.xz(0, e), m.xz(m.lg, e), c.g + SOL_GALERIE - 0.7, c.g + APPUI)
    f.paroi(c.a, 'calcaire', c.pierre, m.xz(0, e), m.xz(m.lg, e), c.g + DESSOUS, c.g + EGOUT)
    m.pan(go.ombrer(c.pierre, 0.6), [(0, SOL_GALERIE - 0.7, 0), (m.lg, SOL_GALERIE - 0.7, 0), (m.lg, SOL_GALERIE - 0.7, e), (0, SOL_GALERIE - 0.7, e)], (0, -1, 0))
    m.pan(c.ombre, [(w0, APPUI, 0.04), (w1, APPUI, 0.04), (w1, DESSOUS, 0.04), (w0, DESSOUS, 0.04)], (0, 0, 1))
    pas = (w1 - w0) / ARCADES
    for k in range(ARCADES + 1):
        u = w0 + pas * k
        m.barre(c.pierre, u - 0.12, u + 0.12, APPUI, DESSOUS, e, 0.05)
        m.barre(c.claire, u - 0.07, u + 0.07, APPUI, DESSOUS, e + 0.09, e)
        m.barre(c.claire, u - 0.17, u + 0.17, DESSOUS - 0.2, DESSOUS, e + 0.13, e)
    for k in range(ARCADES):                                # écoinçons des arcs
        u, d = w0 + pas * (k + 0.5), pas / 2 - 0.12
        for s in (-1, 1):
            coin = [(u + s * d, DESSOUS), (u + s * d, DESSOUS - 0.65)] + [(u + s * d * math.cos(t), DESSOUS - 0.65 + 0.6 * math.sin(t)) for t in (math.pi / 6, math.pi / 3)] + [(u, DESSOUS - 0.05), (u, DESSOUS)]
            m.pan(c.pierre, [(x, y, e) for x, y in coin], (0, 0, 1))
    m.barre(c.claire, w0, w1, APPUI - 0.15, APPUI, e + 0.14, e)
    m.barre(c.claire, w0, w1, SOL_GALERIE - 0.2, SOL_GALERIE, e + 0.2, e)
    m.barre(c.claire, w0, w1, EGOUT - 0.25, EGOUT, e + 0.4, 0)
    if c.detail:
        n = round((w1 - w0) / 0.45)
        for k in range(n):
            x = w0 + (w1 - w0) * (k + 0.5) / n
            m.pan(go.ombrer(c.claire, 0.72), [(x - 0.07, EGOUT - 0.55, e + 0.03), (x + 0.07, EGOUT - 0.55, e + 0.03), (x + 0.07, EGOUT - 0.27, e + 0.03), (x - 0.07, EGOUT - 0.27, e + 0.03)], (0, 0, 1))
    m.pan(c.tuile, [(0, EGOUT + 0.05, e + 0.45), (m.lg, EGOUT + 0.05, e + 0.45), (m.lg, EGOUT + 0.6, -0.3), (0, EGOUT + 0.6, -0.3)], (0, 2, 1))


def demi_tour(c, m, u, r, n):
    """Points d'une demi-tour ronde posée contre le mur, de gauche à droite : [(x, z)]."""
    return [m.xz(u - r * math.cos(math.pi * k / n), r * math.sin(math.pi * k / n)) for k in range(n + 1)]


def tourelle(c, m, u, etages):
    n = 8 if c.detail else 4
    bas = SOL_GALERIE - 0.3 - 3.3 * (etages - 1)
    plan = demi_tour(c, m, u, RAYON, n)
    for p, q in zip(plan, plan[1:]):
        f.paroi(c.a, 'calcaire', c.pierre, p, q, c.g + bas, c.g + EGOUT)
    for k in range(etages):                                 # fenêtres, leur fronton, corniches qui suivent l'arrondi
        y = SOL_GALERIE - 3.3 * k
        devant = nd.Mur(c, m.xz(u - 0.5, RAYON - 0.06), m.xz(u + 0.5, RAYON - 0.06))
        devant.pan(c.claire, [(0.02, y + 0.85, 0.0), (0.98, y + 0.85, 0.0), (0.98, y + 2.35, 0.0), (0.02, y + 2.35, 0.0)], (0, 0, 1))
        devant.pan(c.verre, [(0.16, y + 0.95, 0.03), (0.84, y + 0.95, 0.03), (0.84, y + 2.2, 0.03), (0.16, y + 2.2, 0.03)], (0, 0, 1))
        if c.detail:
            devant.pan(c.claire, [(-0.1, y + 2.35, 0.1), (1.1, y + 2.35, 0.1), (0.5, y + 2.75, 0.1)], (0, 0, 1))
            for x in (0.36, 0.5, 0.64):
                repere.perche(c, c.fer, devant.pt(x, y + 0.95, 0.06), devant.pt(x, y + 2.2, 0.06), 0.015)
            for h in (1.3, 1.7):
                repere.perche(c, c.fer, devant.pt(0.16, y + h, 0.06), devant.pt(0.84, y + h, 0.06), 0.015)
            for y0, y1, e in ((y + 0.6, y + 0.72, 0.1), (y - 0.3, y, 0.22)):
                bandeau(c, m, u, y0, y1, e, n)
    bandeau(c, m, u, EGOUT - 0.25, EGOUT, 0.4, n)
    toit = demi_tour(c, m, u, RAYON + 0.45, n)
    sommet = m.pt(u, EGOUT + 0.75, -0.2)
    for p, q in zip(toit, toit[1:]):
        go.pan(c.a, 'couleurs', c.tuile, [(p[0], c.g + EGOUT + 0.05, p[1]), (q[0], c.g + EGOUT + 0.05, q[1]), sommet], (m.nx, 2, m.nz))
    trompe(c, m, u, bas, n)


def bandeau(c, m, u, y0, y1, e, n):
    a_, b = demi_tour(c, m, u, RAYON, n), demi_tour(c, m, u, RAYON + e, n)
    for p, q, r, s in zip(a_, a_[1:], b, b[1:]):
        f.paroi(c.a, 'couleurs', c.claire, r, s, c.g + y0, c.g + y1)
        if c.detail:
            for y, sens in ((y0, -1), (y1, 1)):
                go.pan(c.a, 'couleurs', go.ombrer(c.claire, 1.0 if sens > 0 else 0.7), [(p[0], c.g + y, p[1]), (q[0], c.g + y, q[1]), (s[0], c.g + y, s[1]), (r[0], c.g + y, r[1])], (0, sens, 0))


def trompe(c, m, u, y, n):
    """Coquille de pierre qui porte la tourelle : elle part d'un point du mur et s'ouvre jusqu'à l'arrondi."""
    bandeau(c, m, u, y - 0.25, y, 0.18, n)
    pied, profil = y - 1.75, ((0.0, 0.12), (0.45, 0.42), (0.8, 0.75), (1.0, 1.0))
    anneaux = [[(*p, t) for p in demi_tour(c, m, u, RAYON * r, n)] for t, r in profil]
    for bas, haut in zip(anneaux, anneaux[1:]):
        for k in range(n):
            pts = [(x, c.g + pied + 1.5 * t, z) for x, z, t in (bas[k], bas[k + 1], haut[k + 1], haut[k])]
            go.pan(c.a, 'couleurs', go.ombrer(c.claire, 0.82 if k % 2 else 0.74), pts, (sum(p[0] for p in pts) / 4 - m.xz(u)[0], -0.6, sum(p[2] for p in pts) / 4 - m.xz(u)[1]))


def puits(c, m, u):
    x, z = m.xz(u, 1.05)
    n = 12 if c.detail else 6
    o.revolution(c.a, 'couleurs', go.ombrer(c.claire, 0.86), x, z, [(0.95, c.g), (0.95, c.g + 0.2), (0.78, c.g + 0.3), (0.84, c.g + 0.7), (0.92, c.g + 0.8), (0.92, c.g + 0.95)], n)
    f.dessus(c.a, 'couleurs', c.noir, f.cercle(x, z, 0.66, n), c.g + 0.97)
