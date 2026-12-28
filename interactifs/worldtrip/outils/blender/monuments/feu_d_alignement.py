"""
Feu d'alignement d'un port (#723) : petite tour blanche enduite, soubassement et corniche de pierre, galerie et lanterne de métal.
Ronde ou à pans (`repere.cotes`), sa hauteur est celle de sa pièce ; `repere.vers` : le point où regarde sa porte.
"""
import math

import formes as f

ENDUIT, PIERRE, METAL, VERRE, BOIS = '#f0ece0', '#c9bda2', '#4a5258', '#cfe0e0', '#5a4a3a'

TEXTURES = {}


def construire(a):
    m = a.monument
    piece, repere = m['pieces'][0], m['repere']
    cx, cz = f.centre(piece['emprise'])
    rayon = min(math.dist((cx, cz), p) for p in piece['emprise'])
    n = repere['cotes'] if a.detail else min(8, repere['cotes'])
    sol, haut = a.sol(cx, cz), piece['hauteur']
    depart = math.atan2(repere['vers'][1] - cz, repere['vers'][0] - cx) + math.pi / n  # une face, et non une arête, vers la porte

    def cercle(r, y):
        return [(cx + r * math.cos(depart + 2 * math.pi * i / n), sol + y, cz + r * math.sin(depart + 2 * math.pi * i / n)) for i in range(n)]

    def tronc(couleur, r0, y0, r1, y1, dessus=False):
        s = cercle(r0, y0) + cercle(r1, y1)
        a.ajouter('couleurs', a.rgb(couleur), s, [(n + i, n + (i + 1) % n, (i + 1) % n, i) for i in range(n)])
        if dessus:
            a.ajouter('couleurs', a.rgb(couleur), s, [tuple(range(2 * n - 1, n - 1, -1))])
    fut = haut - 3.2  # pied de la lanterne
    tronc(PIERRE, rayon, -0.6, rayon, 0.9, True)
    # Fût en tronçons : l'ombre cuite du sol et de la corniche reste près d'eux
    etages = [0.9, 2.2, fut / 2, fut - 1.6, fut - 0.4]
    larges = [rayon * (0.93 - 0.17 * y / fut) for y in etages]
    for y0, y1, r0, r1 in zip(etages, etages[1:], larges, larges[1:]):
        tronc(ENDUIT, r0, y0, r1, y1)
    tronc(PIERRE, larges[-1], fut - 0.4, rayon, fut - 0.1)
    tronc(PIERRE, rayon, fut - 0.1, rayon, fut + 0.1, True)
    tronc(METAL, 0.8, fut + 0.1, 0.8, fut + 0.9)
    tronc(VERRE, 0.76, fut + 0.9, 0.76, fut + 2.0)
    tronc(METAL, 1.0, fut + 2.0, 0.12, fut + 2.8)
    tronc(METAL, 0.12, fut + 2.8, 0.05, haut)
    if not a.detail:
        return
    cotes = [(math.cos(depart + math.pi * (2 * i - 1) / n), math.sin(depart + math.pi * (2 * i - 1) / n)) for i in range(n)]
    pan = math.cos(math.pi / n)
    ux, uz = cotes[0]
    angle = math.atan2(ux, uz)

    def panneau(couleur, y, large, hauteur, saillie):
        r = rayon * (0.93 - 0.17 * y / fut) * pan
        f.boite(a, 'couleurs', a.rgb(couleur), cx + ux * r, cz + uz * r, large, 2 * saillie, sol + y, sol + y + hauteur, angle)
    panneau(PIERRE, 0.2, 1.3, 2.5, 0.16)
    panneau(BOIS, 0.2, 0.95, 2.25, 0.2)
    for y in [fut * k / 4 for k in (2, 3)]:
        panneau(PIERRE, y - 0.12, 0.8, 1.34, 0.12)
        panneau('#2f3a40', y, 0.5, 1.1, 0.15)
    for px, pz in cotes:  # garde-corps de la galerie
        f.boite(a, 'couleurs', a.rgb(METAL), cx + px * (rayon * pan - 0.08), cz + pz * (rayon * pan - 0.08), 0.05, 0.05, sol + fut, sol + fut + 1.0, 0)
    for y in (0.5, 0.98):
        tronc(METAL, rayon - 0.1, fut + y, rayon - 0.1, fut + y + 0.05)
