"""Prépare le fond « france » de la vue en carte à partir de sources libres (public/cartes/README.md).

    python3 bin/preparer-fond-france.py <dossier des sources> <dossier de sortie>

Écrit : hauteurs.bin (relief, entiers 16 bits), terre.webp (couleur et ombres), traits.webp (distances à la côte, aux
fleuves) et fixe.webp (carte vue de haut, pour la petite carte et l'affichage sans 3D). Les mêmes nombres sont dans
carte.json, écrit à la main.
"""
import json
import sys

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi

src, sortie = sys.argv[1], sys.argv[2]
COTE = 1440            # km, côté du carré représenté
X0, Y1 = -110.0, 7300.0  # coin haut gauche, Lambert-93 en km
N = 1440               # pixels des images
K = 3                  # finesse du tracé des masques
MAILLES = 240          # côté de la grille du relief
EXAG = 9               # relief exagéré
GRANDS = {'Seine': 3, 'Loire': 4, 'Garonne': 3, 'Rhône': 4, 'Rhin': 4, 'Rhine': 4, 'Dordogne': 2, 'Saône': 3, 'Sane': 3, 'Rhne': 4}

# Lambert-93 (conique conforme, sphère GRS80 traitée en ellipsoïde)
a, e = 6378.137, 0.0818191910428158
p1, p2, p0, l0 = map(np.radians, (44, 49, 46.5, 3))
def _m(p): return np.cos(p) / np.sqrt(1 - (e * np.sin(p)) ** 2)
def _t(p): return np.tan(np.pi / 4 - p / 2) / ((1 - e * np.sin(p)) / (1 + e * np.sin(p))) ** (e / 2)
n = (np.log(_m(p1)) - np.log(_m(p2))) / (np.log(_t(p1)) - np.log(_t(p2)))
F = _m(p1) / (n * _t(p1) ** n)
r0 = a * F * _t(p0) ** n
def projeter(lon, lat):
    r = a * F * _t(np.radians(lat)) ** n
    g = n * (np.radians(lon) - l0)
    return 700 + r * np.sin(g), 6600 + r0 - r * np.cos(g)
def deprojeter(x, y):
    dx, dy = x - 700, r0 - (y - 6600)
    t = (np.hypot(dx, dy) / (a * F)) ** (1 / n)
    lat = np.pi / 2 - 2 * np.arctan(t)
    for _ in range(5):
        s = e * np.sin(lat)
        lat = np.pi / 2 - 2 * np.arctan(t * ((1 - s) / (1 + s)) ** (e / 2))
    return np.degrees(np.arctan2(dx, dy) / n + l0), np.degrees(lat)

def lire(nom): return json.load(open(f'{src}/ne/{nom}.geojson'))['features']
def polygones(g): return [] if not g else [g['coordinates']] if g['type'] == 'Polygon' else g['coordinates']
def pixels(anneau):
    c = np.array([p[:2] for p in anneau], float)
    c[:, 1] = np.clip(c[:, 1], 20, 75)
    x, y = projeter(np.clip(c[:, 0], -40, 45), c[:, 1])
    return list(map(tuple, np.stack([(x - X0) / COTE, (Y1 - y) / COTE], 1) * N * K))
def masque(formes):
    im = Image.new('1', (N * K, N * K)); d = ImageDraw.Draw(im)
    for f in formes:
        for anneaux in polygones(f['geometry']):
            if not any(-14 < p[0] < 20 and 34 < p[1] < 58 for p in anneaux[0][::5]): continue
            d.polygon(pixels(anneaux[0]), fill=1)
            for trou in anneaux[1:]: d.polygon(pixels(trou), fill=0)
    return np.array(im)
def distance(m):
    """Distance signée au bord, en km : positive dedans."""
    d = ndi.distance_transform_edt(m).astype('f4') - ndi.distance_transform_edt(~m).astype('f4')
    return ndi.zoom(ndi.uniform_filter(d, K)[K // 2::K, K // 2::K], 1) * COTE / (N * K)

terre_d = distance(masque(lire('ne_10m_land')))
im = Image.new('1', (N * K, N * K)); d = ImageDraw.Draw(im)
for f in lire('ne_10m_rivers_lake_centerlines') + lire('ne_10m_rivers_europe'):
    larg, g = GRANDS.get(f['properties'].get('name')), f['geometry']
    if not larg or not g: continue
    for l in [g['coordinates']] if g['type'] == 'LineString' else g['coordinates']:
        if any(-14 < p[0] < 20 and 34 < p[1] < 58 for p in l): d.line(pixels(l), fill=1, width=larg, joint='curve')
# Raccord : Natural Earth laisse 9 km de vide sur la Saône, entre ses deux jeux de fleuves
d.line(pixels([[5.013357, 46.904283], [4.951101, 46.83336]]), fill=1, width=3)
eau_d = np.maximum(distance(np.array(im)), distance(masque([f for f in lire('ne_10m_lakes') if (f['properties'].get('scalerank') or 9) <= 6])))

# Relief, reprojeté sur la grille des images
alt = np.array(Image.open(f'{src}/etopo1/relief.tif')).astype('f4')
px = (np.arange(N) + .5) / N * COTE
X, Y = np.meshgrid(X0 + px, Y1 - px)
lon, lat = deprojeter(X, Y)
z = ndi.map_coordinates(alt, [(54.5 - lat) * 60 - .5, (lon + 10) * 60 - .5], order=3, mode='nearest')
z = np.where(terre_d > 0, np.maximum(z, 0), 0)
# Gorges adoucies près des fleuves : l'eau ne grimpe pas sur les versants
z = ndi.gaussian_filter(z, .7)
fin = z * np.clip(terre_d / 6, 0, 1)

h = fin / 1000 * EXAG * .62 + 0.0   # km sur la carte ; ombres un peu moins fortes que le relief
gy, gx = np.gradient(h, COTE / N)
L = np.array([-.62, -.5, .6]); L /= np.linalg.norm(L)   # lumière chaude, du nord-ouest
norme = np.sqrt(gx ** 2 + gy ** 2 + 1)
jour = np.clip((-gx * L[0] - gy * L[1] + L[2]) / norme, 0, 1) / L[2]
# Ombres portées : on remonte vers la lumière
ombre = np.zeros_like(h)
for k in range(1, 46):
    dec = ndi.shift(h, (-L[1] * k * 1.25, -L[0] * k * 1.25), order=1, mode='nearest')
    ombre = np.maximum(ombre, np.clip((dec - h - k * 1.25 * L[2] / np.hypot(L[0], L[1]) * .9) / 5, 0, 1))
ombre = ndi.gaussian_filter(ombre, 1.2)
creux = np.clip((ndi.gaussian_filter(h, 9) - h) / 14, -.25, .55)   # creux sombres, crêtes claires
eclat = np.clip((.42 + .62 * jour) * (1 - .42 * ombre) * (1 - .55 * creux), .25, 1.35)

paliers = np.array([0, 90, 220, 450, 800, 1300, 1900, 2600, 3300, 4800], float)
teintes = np.array([[224, 216, 184], [231, 218, 182], [236, 214, 170], [232, 200, 146], [221, 177, 115], [200, 148, 90],
                    [184, 134, 92], [206, 176, 146], [244, 236, 222], [255, 252, 245]], float)
couleur = np.stack([np.interp(z, paliers, teintes[:, c]) for c in range(3)], -1)
froid, chaud = np.array([.80, .78, .92]), np.array([1.0, .985, .95])
t = np.clip(eclat, 0, 1)[..., None]
rgb = np.clip(couleur * eclat[..., None] * (froid * (1 - t) + chaud * t), 0, 255)
# Montagnes sans arêtes dures (demande du porteur, 02/01/2027) : flou fait ici, pour ne rien coûter au téléphone
def flou(s): return ndi.gaussian_filter(rgb, (s, s, 0))
rgb = .08 * rgb + .48 * flou(1.8) + .44 * flou(6)
Image.fromarray(rgb.astype('u1')).save(f'{sortie}/terre.webp', quality=82, method=6)

def coder(d):
    """12 t + 108 t³ : fin près du bord, jusqu'à 120 km."""
    t = np.linspace(-1, 1, 4001)
    return np.round(np.interp(d, 12 * t + 108 * t ** 3, t) * 127 + 128).astype('u1')
traits = np.stack([coder(terre_d), coder(eau_d), np.zeros_like(coder(eau_d))], -1)
Image.fromarray(traits).save(f'{sortie}/traits.webp', lossless=True, quality=100, method=6, exact=True)

# Grille du relief : moyenne et sommets mêlés, pour garder les crêtes ; différences successives, mieux compressées
b = N // MAILLES
blocs = fin.reshape(MAILLES, b, MAILLES, b)
g = .5 * blocs.mean((1, 3)) + .5 * blocs.max((1, 3))
g = np.round(ndi.gaussian_filter(g, .45) / 6).astype('<i2')
np.diff(g, axis=1, prepend=0).astype('<i2').tofile(f'{sortie}/hauteurs.bin')

# Carte fixe, vue de haut, avec les mêmes règles de couleur que la page
def lisse(v, a, b): t = np.clip((v - a) / (b - a), 0, 1); return (t * t * (3 - 2 * t))[..., None]
mer = np.array([92, 158, 156.]) * (1 - lisse(-terre_d, 0, 140)) + np.array([44, 105, 116.]) * lisse(-terre_d, 0, 140)
sol = rgb   # aucune frontière ni teinte par pays : choix du porteur, 02/01/2027
sol = sol * (1 - lisse(eau_d, -1.3, -.5)) + np.array([62, 128, 136.]) * lisse(eau_d, -1.3, -.5)
fixe = mer * (1 - lisse(terre_d, -.6, .6)) + sol * lisse(terre_d, -.6, .6)
cote = (1 - lisse(np.abs(terre_d), .6, 1.8)); fixe = fixe * (1 - .45 * cote) + np.array([70, 52, 40.]) * .45 * cote
CX0, CY1, C = 50.0, 7140.0, 1200   # cadre de la carte fixe, en km : la France entière
i, j = int((Y1 - CY1)), int(CX0 - X0)
Image.fromarray(np.clip(fixe, 0, 255).astype('u1')[i:i + C, j:j + C]).resize((900, 900), Image.LANCZOS).save(f'{sortie}/fixe.webp', quality=80, method=6)
