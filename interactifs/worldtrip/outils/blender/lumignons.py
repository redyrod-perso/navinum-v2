"""
Places des lumignons aux fenêtres et des cheminées qui fument (#865), d'après les façades et les toits que vient de dessiner immeubles_hauts.py.

Rien n'est ajouté aux modèles : les places vont dans `src/scenes/<ville>/lueurs.json`, et le jeu ne pose que les plus proches
(src/logique/lueurs.js). Rien d'une ville ici : elle dit quelle part des maisons y participe (lyon.py).
Tirage à graine fixe, maison par maison. Dessin plausible : les sources disent que les fenêtres en portent, pas lesquelles.
"""
import json
import math
import os
import random

import terrain
from commun import DOSSIER_JEU
from ville import D, PLAN, VILLE, dans_contour
from immeubles_hauts import CHEMINEES, FENETRES

ETAGES = 2                                # étages illuminés : plus haut, on ne les voit pas d'une rue étroite
RUE = 20.0                                # m : une façade plus loin de toute rue donne sur une cour ; une place est large


def sur_rue(f):
    """La façade donne-t-elle sur une rue où l'on marche ?"""
    (ax, az), (bx, bz) = f['a'], f['b']
    lg = math.dist(f['a'], f['b'])
    x, z = (ax + bx) / 2 - (bz - az) / lg * 3, (az + bz) / 2 + (bx - ax) / lg * 3
    return dans_contour(x, z) and any(terrain.distance_ligne((x, z), ligne)[0] < RUE for r in D['rues'] for ligne in r['lignes'])


BATIS = [(min(p[0] for p in b['emprise']), min(p[1] for p in b['emprise']), max(p[0] for p in b['emprise']), max(p[1] for p in b['emprise']), b['emprise']) for b in D['batiments']]


def libre(x, z):
    """Ce point n'est dans aucun bâtiment."""
    return not any(x0 <= x <= x1 and z0 <= z <= z1 and terrain.dans(x, z, e) for x0, z0, x1, z1, e in BATIS)


def pans_libres(f):
    """Morceaux (début, fin, fenêtres) du mur dont les fenêtres ne donnent pas contre le voisin : un mur long peut n'être dégagé qu'en partie."""
    (ax, az), (bx, bz), n = f['a'], f['b'], f['travees']
    lg = math.dist(f['a'], f['b'])
    nx, nz = -(bz - az) / lg, (bx - ax) / lg

    def au(t):
        return ax + (bx - ax) * t, az + (bz - az) * t
    degagees = []
    for k in range(n):
        x, z = au((k + 0.5) / n)
        degagees.append(all(libre(x + nx * r, z + nz * r) for r in (0.3, 0.6, 1.2, 2.0, 3.5)))
    k = 0
    while k < n:
        fin = k
        while fin < n and degagees[fin]:
            fin += 1
        if fin > k:
            yield au(k / n), au(fin / n), fin - k
        k = fin + 1


def en_fete(f):
    """Façade d'un endroit où les lumignons sont allumés (`vie.lumignons.allumes` du plan) : toutes y participent."""
    x, z = (f['a'][0] + f['b'][0]) / 2, (f['a'][1] + f['b'][1]) / 2
    return any(math.dist((x, z), (c['x'], c['z'])) < c['rayon'] for c in PLAN.get('vie', {}).get('lumignons', {}).get('allumes', []))


def ecrire(part, fument):
    """Écrit lueurs.json : `part` des maisons ont des lumignons (toutes là où ils sont allumés), `fument` des cheminées sont allumées. Rend leurs nombres."""
    facades = []
    for f in FENETRES:
        if (en_fete(f) or random.Random(f"lumignons-{f['graine']}").random() < part) and sur_rue(f):
            facades += [[round(10 * v) for v in (*a, *b)] + [n] + [round(10 * y) for y in f['appuis'][:ETAGES]] for a, b, n in pans_libres(f)]
    cheminees = [[round(10 * v) for v in c] for k, c in enumerate(CHEMINEES) if dans_contour(c[0], c[2]) and random.Random(f'fumee-{k}').random() < fument]
    texte = {'description': "Écrit par outils/blender/lumignons.py : ne pas modifier à la main. En décimètres. `facades` : [x, z du début du mur, x, z de sa fin, "
                            "fenêtres par étage, altitude des appuis de chaque étage illuminé] ; `cheminees` : [x, altitude, z] de celles qui fument."}
    chemin = os.path.join(DOSSIER_JEU, 'src', 'scenes', VILLE['nom'], 'lueurs.json')
    with open(chemin, 'w') as s:
        s.write(json.dumps({**texte, 'facades': facades, 'cheminees': cheminees}, ensure_ascii=False, separators=(',', ':')) + '\n')
    return sum(f[4] * (len(f) - 5) for f in facades), len(cheminees)
