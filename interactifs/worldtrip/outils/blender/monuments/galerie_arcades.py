"""
Arcades au pied des maisons d'une rue (#722) : le mur percé d'arcs en plein cintre, ses piliers et le plafond. Les maisons elles-mêmes (rez-de-chaussée
en retrait, étages, toit) restent dessinées par ville.py ; tout vient de `maisons`, calculé par outils/ign/galeries.py. Aucun nom de ville ici.
DESSIN PLAUSIBLE : une arcade par travée régulière et des piliers unis ; chaque maison a sa teinte, comme dans une rue bâtie peu à peu.

En allégé : un arc sombre posé sur la façade, sans creux.
"""
import math

import facades as fa
import galeries as g
import ordonnance as o
import pierre_usee as pu
from facades import B

TEXTURES = {'calcaire': fa.TEXTURES['calcaire']}
OMBRE = '#4a443c'
TEINTES = [('#f8f0de', '#e9d8b6', '#a29a8a'), ('#f1e8d6', '#e0d0b2', '#9a9283'), ('#fbf5e8', '#ecdfc4', '#aaa294')]
SOCLE = 0.75
JOINT = 0.3


def construire(a):
    regle = a.monument['galerie']
    bouts = [(k, tuple(m['face'][i])) for k, m in enumerate(a.monument['maisons']) for i in (0, -1)]
    for k, m in enumerate(a.monument['maisons']):
        bas = max(a.sol(*p) for p in m['face'])
        haut = bas + g.PLAFOND
        pied = min(a.sol(*p) for p in m['face']) - 0.6
        patine = pu.Patine(a, *TEINTES[m['graine'] % len(TEINTES)], bas, (haut,), 31 + m['graine'])
        for j, (p, q) in enumerate(zip(m['face'], m['face'][1:])):
            arcs = g.arcades(p, q, regle['travee'])
            face = o.Face(a, tuple(p), tuple(q))
            if not a.detail:
                for u, demi in arcs:
                    face.plaque(a.rgb(OMBRE), u - demi, u + demi, pied, bas + 2.05 + demi * 0.8, 0.05)
                continue
            fond = [m['fond'][j], m['fond'][j + 1]]
            facade(a, face, patine, arcs, pied, bas, haut, regle.get('creux'), regle['profondeur'])
            for u, bout in ((-JOINT, p), (face.lg, q)):   # fente entre deux maisons voisines : fermée derrière leurs piliers
                if any(autre != k and 0.02 < math.dist(x, bout) < JOINT * 2 for autre, x in bouts):
                    joint(a, face, patine, u, pied, haut, min(regle['profondeur'], g.EPAISSEUR))
            sombre = patine.unie(*face.pt(face.lg / 2, haut), 0.8)
            jx, jz = face.ux * JOINT, face.uz * JOINT     # sous la maison voisine : sinon un filet de jour entre deux plafonds
            coins = [(x + s * jx, haut - 0.02, z + s * jz) for (x, z), s in ((p, -1), (q, 1), (fond[1], 1), (fond[0], -1))]
            a.ajouter('couleurs', sombre, coins, [(0, 1, 2, 3)[::sens_dessous(coins)]], None)


def joint(a, face, patine, u, pied, haut, epais):
    s = [face.pt(u, pied, -epais / 2), face.pt(u + JOINT, pied, -epais / 2), face.pt(u + JOINT, haut, -epais / 2), face.pt(u, haut, -epais / 2)]
    a.ajouter('couleurs', patine.unie(*s[0], 0.7), s, [(0, 1, 2, 3), (3, 2, 1, 0)], None)


def sens_dessous(coins):
    """1 ou -1 : ordre des points pour que la face regarde vers le bas."""
    aire = sum(p[0] * q[2] - q[0] * p[2] for p, q in zip(coins, coins[1:] + coins[:1]))
    return 1 if aire > 0 else -1


def facade(a, face, patine, arcs, pied, bas, haut, creux, profondeur):
    lg, naissance = face.lg, bas + 2.05
    epais = min(profondeur, g.EPAISSEUR)
    mur = fa.Mur(face, patine)
    mur.etage(pied, haut, [B(u, demi, pied, naissance, True, None, epais) for u, demi in arcs])
    bords = [0.0] + [v for u, demi in arcs for v in (u - demi, u + demi)] + [lg]
    for u0, u1 in zip(bords[::2], bords[1::2]):
        if u1 - u0 > 0.1:
            face.bloc(mur.pierre(u0, bas + SOCLE, 0.86), u0, u1, pied, bas + SOCLE, 0.06)
            face.bloc(mur.pierre(u0, naissance, 0.9), u0, u1, naissance - 0.16, naissance, 0.07, dessous=True)
    mur.bandeau(haut - 0.12, haut + 0.06, 0.1)
    if creux:
        return
    dos = fa.Mur(o.Face(a, face.xz(lg, -epais), face.xz(0, -epais)), patine)   # vu de la galerie
    dos.etage(pied, haut, [B(lg - u, demi, pied, naissance, True, None, 0.0) for u, demi in arcs])
    for u, vers in ((0.0, 1), (lg, -1)):                                       # flancs des demi-piliers des bouts
        s = [face.pt(u, pied, 0.0), face.pt(u, pied, -epais), face.pt(u, haut, -epais), face.pt(u, haut, 0.0)]
        a.ajouter('couleurs', patine.unie(*face.pt(u, bas + 2), 0.85), s, [(0, 1, 2, 3)[::vers]], None)
