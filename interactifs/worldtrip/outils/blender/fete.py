"""
Fête et mobilier de rue des années 1880 (#757) : drapeaux tricolores aux façades et en haut des mâts, guirlandes de lanternes en papier, fontaine
Wallace, caisse de livres légère, bateau-lavoir. Rien d'une ville ici : elle dit où les poser (paris.py).

Chaque objet est répété des dizaines de fois : une face par côté visible, pas de dessous. Le tissu et le papier se voient des deux côtés.
Dessins plausibles, pas des relevés : tailles, teintes et nombre de lanternes n'ont pas de source.
"""
import math
import random

import terrain
from ville import CONTOUR, D, degage, lot, quartier, rgb, sol, sur_l_eau

BLEU, BLANC, ROUGE = '#27407f', '#f2eee4', '#b5302f'
BOIS, BOIS_SOMBRE, FONTE, DORE = '#8a6440', '#6b4a2e', '#2f5442', '#c9a24a'
PAPIER = ('#e8584a', '#f4ead2', '#4f74b8', '#f0b445')
RELIURES = ('#7a3b32', '#3f5a48', '#8a6a3c', '#e2d6bb', '#44506b', '#5b3a2e')


def bloc(geo, couleur, x, y, z, lx, h, lz, angle=0.0):
    """Boîte sans dessous, vue du dehors : 10 triangles."""
    ca, sa = math.cos(angle) / 2, math.sin(angle) / 2
    s = [(x + a * lx * ca + b * lz * sa, y + e * h, z - a * lx * sa + b * lz * ca) for e in (0, 1) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    geo.ajouter(rgb(couleur), s, [(7, 6, 5, 4)] + [(4 + i, 4 + (i + 1) % 4, (i + 1) % 4, i) for i in range(4)])


def fut(geo, couleur, x, z, rangs, cotes=6, ferme=True):
    """Pièce ronde debout : `rangs` = [(rayon, hauteur), …] de bas en haut."""
    s = [(x + r * math.cos(2 * math.pi * k / cotes), y, z + r * math.sin(2 * math.pi * k / cotes)) for r, y in rangs for k in range(cotes)]
    faces = [(i * cotes + k, (i + 1) * cotes + k, (i + 1) * cotes + (k + 1) % cotes, i * cotes + (k + 1) % cotes) for i in range(len(rangs) - 1) for k in range(cotes)]
    n = len(s)
    geo.ajouter(rgb(couleur), s, faces + ([tuple(range(n - 1, n - cotes - 1, -1))] if ferme else []))


def hampe(geo, couleur, p, q, r):
    """Perche à trois pans entre deux points, sans bouts (6 triangles)."""
    d = [b - a for a, b in zip(p, q)]
    lg = math.sqrt(sum(v * v for v in d))
    d = [v / lg for v in d]
    e1 = (d[1], -d[0], 0.0) if abs(d[2]) < 0.9 else (0.0, d[2], -d[1])
    n = math.sqrt(sum(v * v for v in e1))
    e1 = [v / n for v in e1]
    e2 = (d[1] * e1[2] - d[2] * e1[1], d[2] * e1[0] - d[0] * e1[2], d[0] * e1[1] - d[1] * e1[0])
    s = [tuple(o[k] + r * (math.cos(t) * e1[k] + math.sin(t) * e2[k]) for k in range(3)) for o in (p, q) for t in (0, 2 * math.pi / 3, 4 * math.pi / 3)]
    geo.ajouter(rgb(couleur), s, [(i, (i + 1) % 3, (i + 1) % 3 + 3, i + 3) for i in range(3)])


def tissu(geo, coin, pli, morceaux=2):
    """Drapeau tricolore : `coin(s, w)` donne le point à la part `s` de la hampe et `w` du flottant, bleu contre la hampe."""
    for b, couleur in enumerate((BLEU, BLANC, ROUGE)):
        s = [coin(i / morceaux, (b + e) / 3, pli) for i in range(morceaux + 1) for e in (0, 1)]
        faces = [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(morceaux)]
        geo.ajouter(rgb(couleur), s, faces + [tuple(reversed(f)) for f in faces])


def drapeau_de_facade(geo, pli):
    """Hampe plantée dans le mur (z = 0), vers +z et le haut ; le tissu pend dessous. `pli` : sens du creux."""
    hampe(geo, BOIS, (0, 0, 0), (0, 1.25, 1.35), 0.028)

    def coin(s, w, p):
        t = 0.3 + 0.7 * s
        return (p * 0.16 * math.sin(math.pi * (0.7 * s + w)), 1.25 * t - 1.15 * w, 1.35 * t + 0.12 * w)
    tissu(geo, coin, pli)


def mat_pavoise(geo):
    """Mât de 7,5 m planté dans un socle, boule dorée, grand drapeau qui flotte vers +x."""
    fut(geo, BOIS_SOMBRE, 0, 0, ((0.24, 0), (0.2, 0.5)), 6)
    fut(geo, BLANC, 0, 0, ((0.075, 0.5), (0.05, 7.5)), 5, False)
    fut(geo, DORE, 0, 0, ((0.0, 7.45), (0.11, 7.56), (0.0, 7.7)), 5, False)
    tissu(geo, lambda s, w, p: (0.05 + 2.3 * w, 7.35 - 1.55 * s - 0.25 * w * w, p * 0.2 * math.sin(5 * w + s)), 1)
    # Écusson et deux petits drapeaux croisés, à mi-hauteur
    for cote in (-1, 1):
        hampe(geo, BOIS, (0, 3.3, 0.1), (cote * 0.75, 4.3, 0.22), 0.02)
        tissu(geo, lambda s, w, p, c=cote: (c * (0.3 + 0.45 * s + 0.12 * w), 3.7 + 0.6 * s - 0.62 * w, 0.17 + 0.05 * s + 0.03 * p * w), 1, 1)


def guirlande(lots, p, q, fleche=0.9, pas=1.6):
    """Cordelette et lanternes de papier entre les points p et q (x, y, z), rangées dans la case de leur milieu : aucun appel de dessin en plus."""
    class Case:
        def ajouter(self, couleur, sommets, faces):
            lots.ajouter(lot((p[0] + q[0]) / 2, (p[2] + q[2]) / 2), 'couleurs', couleur, sommets, faces)
    geo, lg = Case(), math.dist(p, q)
    n = max(3, round(lg / pas))

    def point(t):
        return tuple(a + (b - a) * t for a, b in zip(p, q))[:1] + (p[1] + (q[1] - p[1]) * t - 4 * fleche * t * (1 - t),) + (p[2] + (q[2] - p[2]) * t,)
    for k in range(0, n, 2):
        a, b = point(k / n), point(min(n, k + 2) / n)
        s = [a, b, (b[0], b[1] + 0.03, b[2]), (a[0], a[1] + 0.03, a[2])]
        geo.ajouter(rgb(BOIS_SOMBRE), s, [(0, 1, 2, 3), (3, 2, 1, 0)])
    for k in range(1, n):
        x, y, z = point(k / n)
        # Alternée : boule ou lampion allongé
        rangs = ((0.09, y - 0.4), (0.19, y - 0.22), (0.09, y - 0.03)) if k % 2 else ((0.1, y - 0.5), (0.12, y - 0.04))
        fut(geo, PAPIER[k % len(PAPIER)], x, z, rangs, 5, False)
    return n - 1


def fontaine_wallace(geo):
    """Petite fontaine de fonte verte, 2,70 m : socle, quatre femmes debout, dôme à écailles et pointe."""
    fut(geo, FONTE, 0, 0, ((0.46, 0), (0.46, 0.12), (0.3, 0.2), (0.3, 0.72), (0.42, 0.8), (0.42, 0.88)), 8)
    fut(geo, '#8fb0ad', 0, 0, ((0.03, 0.88), (0.02, 1.6)), 4, False)          # filet d'eau
    for k in range(4):
        a = math.pi / 4 + k * math.pi / 2
        x, z = 0.27 * math.cos(a), 0.27 * math.sin(a)
        fut(geo, FONTE, x, z, ((0.1, 0.88), (0.085, 1.2), (0.1, 1.42), (0.05, 1.5), (0.065, 1.6), (0.04, 1.7)), 5, False)
    fut(geo, FONTE, 0, 0, ((0.42, 1.7), (0.45, 1.8), (0.36, 1.95), (0.2, 2.2), (0.06, 2.35), (0.07, 2.45), (0.0, 2.7)), 8, False)
    fut(geo, FONTE, 0, 0, ((0.0, 1.72), (0.42, 1.7)), 8, False)


def caisse_de_livres(geo, graine):
    """Caisse de bouquiniste, 2 m le long de z, ouverte vers +x : tréteaux, bac, couvercle relevé, livres par paquets de même reliure."""
    tirage = random.Random(graine)
    for dz in (-0.7, 0.7):
        bloc(geo, BOIS_SOMBRE, 0, 0, dz, 0.55, 0.7, 0.07)
    bloc(geo, BOIS, 0, 0.7, 0, 0.8, 0.24, 2.0)
    bloc(geo, BOIS_SOMBRE, -0.43, 0.94, 0, 0.05, 0.62, 2.0)
    for rang in (-0.17, 0.2):
        z = -0.92
        while z < 0.8:
            e = tirage.uniform(0.16, 0.42)
            bloc(geo, tirage.choice(RELIURES), rang, 0.94, z + e / 2, 0.27, tirage.uniform(0.07, 0.2), e * 0.94)
            z += e


LAVOIR = (27.0, 5.6)                       # m : longueur (le long de z) et largeur


def bateau_lavoir(geo, detail):
    """Bateau-lavoir, amarré, flanc du quai vers -x : coque plate, salle ouverte où l'on lave au ras de l'eau, séchoir à claire-voie dessus."""
    lg, la = LAVOIR
    bloc(geo, '#4c4136', 0, -0.5, 0, la, 1.1, lg)
    bloc(geo, '#6f7f74' if detail else '#66706a', 0, 0.6, 0, la - 1.4, 2.3, lg - 1.2)
    bloc(geo, '#9a8a6c', 0, 2.9, 0, la, 0.16, lg - 0.4)
    bloc(geo, '#b49f78', 0, 3.06, 0, la - 0.4, 1.9, lg - 0.8)
    y, h, x, z = 4.96, 0.7, la / 2, lg / 2 - 0.1
    s = [(-x, y, -z), (x, y, -z), (x, y, z), (-x, y, z), (0, y + h, -z), (0, y + h, z)]
    geo.ajouter(rgb('#7e8587'), s, [(0, 3, 5, 4), (2, 1, 4, 5), (1, 0, 4), (3, 2, 5)])
    if not detail:
        return
    for cote in (-1, 1):
        for k in range(10):                                                    # poteaux et baies de la salle, linge entre deux
            dz = -lg / 2 + 1.2 + k * (lg - 2.4) / 9
            bloc(geo, BOIS_SOMBRE, cote * (la / 2 - 0.12), 0.6, dz, 0.14, 2.3, 0.14)
            if k < 9:
                m = dz + (lg - 2.4) / 18
                bloc(geo, '#2b2a28', cote * (la / 2 - 0.68), 1.15, m, 0.06, 1.35, 1.7)
                # Séchoir : draps clairs derrière les lattes
                bloc(geo, BLANC if (k + (cote > 0)) % 3 else '#c9d2da', cote * (la / 2 - 0.19), 3.35, m, 0.05, 1.25, 1.5)
                for i in range(4):
                    bloc(geo, '#8d7a58', cote * (la / 2 - 0.14), 3.3 + 0.38 * i, m, 0.05, 0.09, 2.6)
        bloc(geo, BOIS, cote * (la / 2 - 0.2), 0.6, 0, 0.32, 0.5, lg - 2.6)    # banc à laver
    for dz in (-6.5, 5.5):
        fut(geo, '#3a3431', 0.9, dz, ((0.2, 5.0), (0.17, 7.6)), 6)             # cheminées de la buanderie


# ---------- pose aux façades ----------

def _boites():
    for b in D['batiments']:
        xs, zs = [p[0] for p in b['emprise']], [p[1] for p in b['emprise']]
        yield (min(xs), min(zs), max(xs), max(zs)), b


def drapeaux_aux_facades(lots, zones, ecart=9.0, hauteur=6.7):
    """Drapeaux au-dessus des boutiques, sur les façades qui donnent sur une rue où l'on marche. `zones` : [(quartier, part des maisons)] ; un quartier absent
    n'en a aucun. Tirage à graine fixe, maison par maison : tout le monde ne pavoise pas. Rend leur nombre."""
    boites = list(_boites())
    n = 0
    for k, ((x0, z0, x1, z1), b) in enumerate(boites):
        if b.get('monument') or b.get('hauteur', 0) < 11:
            continue
        part = dict(zones).get(quartier((x0 + x1) / 2, (z0 + z1) / 2), 0)
        tirage = random.Random(f'pavois-{k}')
        if tirage.random() >= part:
            continue
        e = b['emprise']
        aire = sum(p[0] * q[1] - q[0] * p[1] for p, q in zip(e, e[1:] + e[:1]))
        for (ax, az), (bx, bz) in zip(e, e[1:] + e[:1]):
            lg = math.hypot(bx - ax, bz - az)
            if lg < 5:
                continue
            nx, nz = ((bz - az) / lg, -(bx - ax) / lg) if aire > 0 else (-(bz - az) / lg, (bx - ax) / lg)
            combien = max(1, int(lg / ecart))
            for i in range(combien):
                t = (i + 0.5 + tirage.uniform(-0.18, 0.18)) / combien
                x, z = ax + (bx - ax) * t, az + (bz - az) * t
                if any(not terrain.dans(x + nx * r, z + nz * r, CONTOUR) or sur_l_eau(x + nx * r, z + nz * r) for r in (3.0, 6.0)):
                    continue                                                   # façade sur l'eau ou hors de la ville
                if any(u0 - 1 < x + nx * 5 < u1 + 1 and v0 - 1 < z + nz * 5 < v1 + 1 and any(terrain.dans(x + nx * r, z + nz * r, c['emprise']) for r in (1.0, 3.0, 5.0))
                       for (u0, v0, u1, v1), c in boites if c is not b):
                    continue                                                   # cour ou mur mitoyen
                pli = tirage.choice((-1, 1))
                y = max(sol(x + nx, z + nz), sol(x, z)) + hauteur + tirage.choice((0, 0, 3.0))
                lots.poser(f'drapeau-{pli + 1}', lambda g, p=pli: drapeau_de_facade(g, p), x + nx * 0.05, y, z + nz * 0.05, math.atan2(nx, nz))
                n += 1
    return n


def libre(x, z, marge):
    """Place où poser un objet : à terre, loin des points du plan et des murs."""
    return degage(x, z, marge) and terrain.dans(x, z, CONTOUR) and not any(sur_l_eau(x + marge * dx, z + marge * dz) for dx, dz in ((1, 0), (-1, 0), (0, 1), (0, -1))) \
        and not any(x0 - marge < x < x1 + marge and z0 - marge < z < z1 + marge and any(terrain.dans(x + marge * dx, z + marge * dz, b['emprise'])
                    for dx, dz in ((0, 0), (1, 0), (-1, 0), (0, 1), (0, -1))) for (x0, z0, x1, z1), b in _boites())
