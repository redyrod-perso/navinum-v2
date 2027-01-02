"""
« Strasbourg, mai 1880 » (#885) : lanceur de la construction (outils/blender/ville.py) et ce que la ville a de particulier.

    blender -b -P outils/blender/strasbourg.py [-- --detaille | --allege]

- Deux hauteurs d'eau : l'Ill en aval (0 m) et ses quatre bras retenus en amont (`nappes`), avec l'écluse, le déversoir et la sortie des moulins
  (`chutes`) ; données de outils/ign/strasbourg/1880.json, avec leurs sources.
- La plaine autour de la ville : vrai relief (`paysage`, outils/blender/paysage.py).
- Maisons à grands toits et à lucarnes, enduites ou à bois visibles (#886) : immeubles_combles.py ; pont-levis : pont_levis.py.
- Ici : les bains de bois sur l'eau (`flottants`). Places et dessin plausibles, sans inscription.
- Monuments du niveau 1 (#887) : tours de brique, grande écluse, maisons de tanneurs, moulins, sas (monuments/, formes communes dans charpente.py).
- Encore à venir : autres monuments (#888 à #890), vie de la ville (#891).
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'ign'))
import villes  # noqa: E402

villes.choisir('strasbourg')
from ville import D, NAPPES, dans_nappe, lancer, lot, rgb  # noqa: E402

PLANCHE, TOIT, PONTON = '#a8967c', '#8a5a48', '#6f6152'


def bain(lots, f, detail):
    """Bain flottant : un ponton, une longue cabane de planches à fenêtres hautes et un toit de tuiles à deux pans."""
    niveau = next((n[2] for n in NAPPES if dans_nappe(f['x'], f['z'], n)), 0.0)
    (long, large), s, c, cle = f['taille'], math.sin(f['angle']), math.cos(f['angle']), lot(f['x'], f['z'])

    def p(u, w, y):
        return (f['x'] + s * u + c * w, niveau + y, f['z'] + c * u - s * w)

    def boite(u0, u1, w0, w1, y0, y1, couleur):
        q = [p(u, w, y) for y in (y0, y1) for u, w in ((u0, w0), (u1, w0), (u1, w1), (u0, w1))]
        lots.ajouter(cle, 'couleurs', couleur, q, [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7), (4, 5, 6, 7)])
    a, b = long / 2, large / 2
    boite(-a, a, -b, b, -0.3, 0.45, rgb(PONTON))
    boite(-a + 1, a - 1, -b + 0.9, b - 0.9, 0.45, 2.9, rgb(PLANCHE))
    if detail:
        n = int((long - 3) // 2)
        for k in range(n):                 # fenêtres des cabines, sous le toit
            u = (k - (n - 1) / 2) * 2
            for w in (-1, 1):
                v = w * (b - 0.9 + 0.03)
                q = [p(u - 0.35, v, 1.9), p(u + 0.35, v, 1.9), p(u + 0.35, v, 2.5), p(u - 0.35, v, 2.5)]
                lots.ajouter(cle, 'couleurs', rgb('#4a4640'), q, [(0, 1, 2, 3) if w < 0 else (3, 2, 1, 0)])
    u, w, h = a - 0.6, b - 0.4, 4.5
    q = [p(-u, -w, 2.75), p(u, -w, 2.75), p(u, 0, h), p(-u, 0, h), p(u, w, 2.75), p(-u, w, 2.75)]
    lots.ajouter(cle, 'couleurs', rgb(TOIT), q, [(0, 1, 2, 3), (3, 2, 4, 5)])
    for e in (-1, 1):
        q = [p(e * (a - 1), -b + 0.9, 2.9), p(e * (a - 1), b - 0.9, 2.9), p(e * (a - 1), 0, h - 0.1)]
        lots.ajouter(cle, 'couleurs', rgb(PLANCHE, 0.9), q, [(0, 1, 2) if e > 0 else (2, 1, 0)])


FORMES = {'bain': bain}


def habiller(lots, obstacles, detail):
    for f in D['flottants']:
        FORMES[f['forme']](lots, f, detail)
    return f"{len(D['flottants'])} bains"


if __name__ == '__main__':
    lancer(habiller)
