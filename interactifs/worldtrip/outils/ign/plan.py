"""
Essai « Marseille vers 1880 » : données de jeu tirées de l'extrait IGN (outils/ign/vieux-port.json).

    python3 outils/ign/plan.py     → src/scenes/marseille/terrain.json (relief et obstacles, chargés à la demande)

- `relief` : la grille d'altitudes (le personnage marche dessus ; la mer, altitude ≤ 0,4 m, l'arrête) ;
- `obstacles` : un polygone par bâtiment (emprise au décimètre, boîte englobante pour les tests rapides et la caméra).
"""
import json
import os

ICI = os.path.dirname(os.path.abspath(__file__))
JEU = os.path.dirname(os.path.dirname(ICI))

with open(os.path.join(ICI, 'vieux-port.json')) as f:
    D = json.load(f)
R = D['relief']


def altitude(x, z):
    fi = min(max((x - R['x0']) / R['pas'], 0), R['nx'] - 1.001)
    fj = min(max((z - R['z0']) / R['pas'], 0), R['nz'] - 1.001)
    i, j = int(fi), int(fj)
    u, v = fi - i, fj - j
    a, n = R['altitudes'], R['nx']
    return ((a[j * n + i] * (1 - u) + a[j * n + i + 1] * u) * (1 - v)
            + (a[(j + 1) * n + i] * (1 - u) + a[(j + 1) * n + i + 1] * u) * v)


obstacles = []
for k, b in enumerate(D['batiments']):
    e = [[round(x, 1), round(z, 1)] for x, z in b['emprise']]
    if len(e) < 3:
        continue
    sol = min(altitude(x, z) for x, z in e)
    xs, zs = [p[0] for p in e], [p[1] for p in e]
    obstacles.append({
        'nom': f'batiment-{k}',
        'min': [min(xs), -1000, min(zs)],
        'max': [max(xs), round(sol + (b['hauteur'] or 6.0), 1), max(zs)],
        'polygone': e,
    })

# Étals, réverbères du marché (écrits par outils/blender/marseille.py)
chemin_marche = os.path.join(ICI, 'marche.json')
if os.path.exists(chemin_marche):
    with open(chemin_marche) as f:
        obstacles += json.load(f)

sortie = os.path.join(JEU, 'src', 'scenes', 'marseille', 'terrain.json')
os.makedirs(os.path.dirname(sortie), exist_ok=True)
with open(sortie, 'w') as f:
    # Même sol que le modèle (outils/blender/marseille.py) : la terre au moins à 1,2 m
    sol = dict(R, altitudes=[a if a <= 0.1 else max(a, 1.2) for a in R['altitudes']])
    json.dump({'relief': sol, 'obstacles': obstacles}, f, separators=(',', ':'))
print(f'{len(obstacles)} obstacles → {sortie} ({os.path.getsize(sortie)} octets)')
print('limites :', {'minX': R['x0'], 'maxX': R['x0'] + (R['nx'] - 1) * R['pas'],
                    'minZ': R['z0'], 'maxZ': R['z0'] + (R['nz'] - 1) * R['pas']})
for x, z in [(0, 0), (5, 0), (10, 0), (0, -10), (0, 10), (15, 5)]:
    print((x, z), round(altitude(x, z), 2))
