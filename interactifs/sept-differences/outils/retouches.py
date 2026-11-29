"""Retouches discrètes pour le niveau difficile des 7 différences (#166).

Chaque retouche agit sur un petit disque de l'image d'origine, avec un masque adouci (pas de couture visible) :
- teinte : décale la teinte (et éventuellement la saturation / la luminosité) ;
- miroir : retourne horizontalement le contenu du disque ;
- effacer : remplit le disque colonne par colonne entre les pixels au-dessus et en dessous (garde le fil vertical du
  bois), avec un léger bruit pour imiter le grain.
Usage : python3 retouches.py <entrée> <sortie> <fichier json des retouches>
"""
import json
import sys

import numpy as np
from PIL import Image


def masque(h, w, cx, cy, r, adoucir, rx=None):
    """Disque (ou ellipse de demi-largeur `rx`) adouci sur `adoucir` pixels."""
    yy, xx = np.mgrid[0:h, 0:w]
    rx = rx or r
    d = np.hypot((xx - cx) * r / rx, yy - cy)
    return np.clip((r + adoucir - d) / (2 * adoucir), 0, 1)[..., None]


def selection(hsv, plage=None, vmin=None, smin=None):
    """Poids 0..1 des pixels de l'objet : teinte dans `plage` (degrés, peut passer par 0), luminosité >= vmin,
    saturation >= smin (0..255). Adouci pour éviter les bords francs."""
    poids = np.ones(hsv.shape[:2])
    if plage is not None:
        hdeg = hsv[..., 0] * 360 / 255
        a, b = plage
        dans = (hdeg >= a) & (hdeg <= b) if a <= b else (hdeg >= a) | (hdeg <= b)
        poids *= dans
    if vmin is not None:
        poids *= np.clip((hsv[..., 2] - vmin) / 25 + 0.5, 0, 1)
    if smin is not None:
        poids *= np.clip((hsv[..., 1] - smin) / 20 + 0.5, 0, 1)
    # léger flou 3x3 pour adoucir la sélection
    p = np.pad(poids, 1, mode='edge')
    return sum(p[dy:dy + poids.shape[0], dx:dx + poids.shape[1]] for dy in range(3) for dx in range(3)) / 9


def teinte(img, cx, cy, r, decalage=0.0, saturation=1.0, luminosite=1.0, adoucir=4, plage=None, vmin=None, smin=None):
    h, w, _ = img.shape
    hsv = np.asarray(Image.fromarray(img.astype(np.uint8)).convert('HSV')).astype(float)
    choix = selection(hsv, plage, vmin, smin)[..., None]
    hsv[..., 0] = (hsv[..., 0] + decalage * 255 / 360) % 256
    hsv[..., 1] = np.clip(hsv[..., 1] * saturation, 0, 255)
    hsv[..., 2] = np.clip(hsv[..., 2] * luminosite, 0, 255)
    modifie = np.asarray(Image.fromarray(hsv.astype(np.uint8), 'HSV').convert('RGB')).astype(float)
    m = masque(h, w, cx, cy, r, adoucir) * choix
    return img * (1 - m) + modifie * m


def miroir(img, cx, cy, r, adoucir=4):
    h, w, _ = img.shape
    a, b = int(cx - r - adoucir - 2), int(cx + r + adoucir + 2)
    modifie = img.copy()
    modifie[:, a:b] = img[:, a:b][:, ::-1]
    m = masque(h, w, cx, cy, r, adoucir)
    return img * (1 - m) + modifie * m


def effacer(img, cx, cy, r, adoucir=5, bruit=3.0, graine=1, sens='vertical', rx=None, cote=None):
    """`cote` ('avant' | 'apres') : remplir à partir d'un seul côté (l'autre touche un objet voisin)."""
    h, w, _ = img.shape
    if sens == 'horizontal':
        # même remplissage, ligne par ligne entre les pixels à gauche et à droite (objet étroit et vertical)
        tourne = np.ascontiguousarray(img.transpose(1, 0, 2))
        res = effacer(tourne, cy, cx, rx or r, adoucir, bruit, graine, 'vertical', r, cote)
        return np.ascontiguousarray(res.transpose(1, 0, 2))
    modifie = img.copy()
    haut, bas = int(cy - r - adoucir - 3), int(cy + r + adoucir + 3)
    hauteur = bas - haut
    rng = np.random.default_rng(graine)
    largeur = rx or r
    for x in range(int(cx - largeur - adoucir - 3), int(cx + largeur + adoucir + 4)):
        # moyenne de 3 pixels au-dessus et en dessous du trou, interpolée verticalement
        dessus = img[haut - 3:haut, x].mean(axis=0)
        dessous = img[bas:bas + 3, x].mean(axis=0)
        if cote == 'avant':
            dessous = dessus
        elif cote == 'apres':
            dessus = dessous
        t = np.linspace(0, 1, hauteur)[:, None]
        modifie[haut:bas, x] = dessus * (1 - t) + dessous * t
    modifie[haut:bas] += rng.normal(0, bruit, modifie[haut:bas].shape)
    m = masque(h, w, cx, cy, r, adoucir, rx)
    return img * (1 - m) + modifie * m


def colorer(img, cx, cy, r, couleur, force=0.6, eclaircir=1.6, adoucir=3):
    """Teinte une zone sombre ou neutre vers `couleur` en gardant ses ombres et lumières."""
    h, w, _ = img.shape
    lum = img.mean(axis=2, keepdims=True) / 255.0
    teinte_cible = np.array(couleur, float)[None, None, :] * np.clip(lum * eclaircir, 0, 1)
    modifie = img * (1 - force) + teinte_cible * force
    m = masque(h, w, cx, cy, r, adoucir)
    return img * (1 - m) + modifie * m


OPERATIONS = {'teinte': teinte, 'miroir': miroir, 'effacer': effacer, 'colorer': colorer}

if __name__ == '__main__':
    entree, sortie, fichier = sys.argv[1:4]
    img = np.asarray(Image.open(entree).convert('RGB')).astype(float)
    for r in json.load(open(fichier)):
        params = {k: v for k, v in r.items() if k not in ('op', 'libelle')}
        img = OPERATIONS[r['op']](img, **params)
    Image.fromarray(np.clip(img, 0, 255).astype(np.uint8)).save(sortie, quality=92)
    print('écrit', sortie)
