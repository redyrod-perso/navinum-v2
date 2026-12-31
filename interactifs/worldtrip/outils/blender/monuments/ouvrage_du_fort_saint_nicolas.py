"""
Ouvrage avancé du fort Saint-Nicolas de Marseille (#833), au bord de la falaise, au-dessus du bassin du carénage. L'IGN le nomme « Tour,
donjon » ; ce n'est pas une tour : deux massifs de pierre aveugles, une plate-forme et, devant elle, une terrasse plus basse.

Emprise : IGN ; partage en deux massifs et altitude de leurs sommets : relevé LiDAR HD de l'IGN. Pierre : calcaire rose de La Couronne,
comme le reste du fort (1660-1664) ; murs en talus et tablette de couronnement d'après les photographies de ses remparts. L'ouvrage est
sur la photographie aérienne de 1950-1965 ; sa date n'a pas été trouvée, sa présence en 1880 est plausible.
"""
import math

import formes as f
import pierre_usee as pu

TEXTURES = {'calcaire': pu.dessin_calcaire}

PIERRE = ('#ead3bd', '#d9b09a', '#96877a')
FRUIT = 0.09            # m de talus par mètre de mur
TABLETTE = 0.35


def decouper(poly, pas):
    res = []
    for p, q in zip(poly, poly[1:] + poly[:1]):
        n = max(1, round(math.dist(p, q) / pas))
        res += [(p[0] + (q[0] - p[0]) * k / n, p[1] + (q[1] - p[1]) * k / n) for k in range(n)]
    return res


def engager(poly, voisin):
    """Terrasse prolongée de 1,5 m dans la plate-forme : le talus des deux murs n'ouvre pas de fente entre eux."""
    cx, cz = f.centre(voisin)
    res = []
    for x, z in poly:
        k = 1.5 / math.dist((x, z), (cx, cz)) if [x, z] in voisin else 0
        res.append((x + (cx - x) * k, z + (cz - z) * k))
    return res


def construire(a):
    haute = a.monument['pieces'][0]['emprise']
    for n, piece in enumerate(a.monument['pieces']):
        poly = f.orienter(piece['emprise'] if n == 0 else engager(piece['emprise'], haute))
        bas = min(a.sol(x, z) for x, z in piece['emprise'])
        haut = bas + piece['hauteur']
        patine = pu.Patine(a, *PIERRE, bas, (haut - TABLETTE,), 95 + n)
        # Le talus s'arrête à l'emprise : le mur rentre en montant, l'obstacle reste au pied
        fruit = [(bas - 0.6, 0.0), (haut, -FRUIT * min(6.0, piece['hauteur']))]
        etages = max(1, round(piece['hauteur'] / (2.2 if a.detail else 30)))
        rangs = [bas - 0.6 + (haut - bas + 0.6) * k / etages for k in range(etages + 1)]
        rangs.insert(1, bas + 1.5)          # le pied humide ne remonte pas dans le mur
        murs = pu.Murs(a, decouper(poly, 2.4) if a.detail else poly, fruit, rangs, patine)
        murs.dessiner()
        if a.detail:
            pu.cordon(murs, haut - TABLETTE, 0.12, TABLETTE)
            pu.couronne(murs, haut, 0.9, 0.7)
        else:
            x, z = f.centre(poly)
            f.dessus(a, 'couleurs', patine.unie(x, haut, z, 0.9), murs.anneau(haut), haut)
