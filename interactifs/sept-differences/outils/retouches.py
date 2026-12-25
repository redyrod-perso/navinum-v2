"""Retouches discrètes pour le niveau difficile des 7 différences (#166).

Chaque retouche agit sur un petit disque de l'image d'origine, avec un masque adouci (pas de couture visible) :
- teinte : décale la teinte (et éventuellement la saturation / la luminosité) ;
- miroir : retourne horizontalement le contenu du disque ;
- combler : efface le contenu d'un contour en prolongeant doucement le décor qui l'entoure (mur, table) ;
- colorer : teinte une zone neutre ou sombre vers une couleur, en gardant ses ombres ;
- coller : pose un morceau détouré d'une autre image (`source`, chemin relatif au fichier des retouches) ;
- effacer : remplit le disque colonne par colonne entre les pixels au-dessus et en dessous (garde le fil vertical du
  bois), avec un léger bruit pour imiter le grain.
Toute opération accepte `polygone` (liste de points [x, y]) : la retouche ne sort pas de ce contour.
Usage : python3 retouches.py <entrée> <sortie> <fichier json des retouches> [qualité, 92 par défaut]
"""
import json
import os
import sys

import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter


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
    for x in range(max(0, int(cx - largeur - adoucir - 3)), min(w, int(cx + largeur + adoucir + 4))):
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


def contour(h, w, polygone, adoucir=1.0):
    """Masque 0..1 d'un polygone, au bord adouci."""
    m = Image.new('L', (w, h), 0)
    ImageDraw.Draw(m).polygon([tuple(p) for p in polygone], fill=255)
    return np.asarray(m.filter(ImageFilter.GaussianBlur(adoucir))).astype(float)[..., None] / 255


def combler(img, trou, exclure=None, bruit=3.0, graine=1, tours=6000):
    """Remplit le contour `trou` d'un dégradé régulier (équation de Laplace) tiré du décor autour, avec un léger grain.
    `exclure` : contour d'un objet voisin, qui ne doit pas déteindre sur le remplissage et n'est pas modifié."""
    h, w, _ = img.shape
    ecrit = contour(h, w, trou)
    inconnu = contour(h, w, trou, 2.0)[..., 0] > 0.01
    if exclure:
        voisin = contour(h, w, exclure, 2.0)[..., 0] > 0.01
        inconnu |= voisin
        ecrit = ecrit * (1 - contour(h, w, exclure))
    ys, xs = np.nonzero(inconnu)
    a, b, c, d = max(1, ys.min()) - 1, min(h - 1, ys.max() + 1) + 1, max(1, xs.min()) - 1, min(w - 1, xs.max() + 1) + 1
    # décor lissé : une fissure ou un reflet du bord ne laisse pas de traînée
    lisse = np.asarray(Image.fromarray(img.astype(np.uint8)).filter(ImageFilter.MedianFilter(5))).astype(float)
    zone, libre = lisse[a:b, c:d].copy(), inconnu[a:b, c:d]
    zone[libre] = zone[~libre].mean(axis=0)
    for _ in range(tours):
        p = np.pad(zone, ((1, 1), (1, 1), (0, 0)), mode='edge')
        zone[libre] = ((p[:-2, 1:-1] + p[2:, 1:-1] + p[1:-1, :-2] + p[1:-1, 2:]) / 4)[libre]
    grain = np.random.default_rng(graine).normal(0, bruit, zone.shape[:2])[..., None]
    modifie = img.copy()
    modifie[a:b, c:d] = zone + grain
    return img * (1 - ecrit) + modifie * ecrit


def coller(img, source, decoupe, x, y, echelle=1.0, retourner=False, luminosite=1.0, adoucir=1.0, ombre=0.0, decalage=(8, 6),
           fond_sombre=None):
    """Pose le contour `decoupe` (points de l'image `source`) centré en (x, y) ; `ombre` : force de son ombre portée ;
    `fond_sombre` : luminosité (0..255) sous laquelle le bord du morceau est du décor, à ne pas emporter."""
    h, w, _ = img.shape
    morceau = Image.open(source).convert('RGB')
    xs, ys = [p[0] for p in decoupe], [p[1] for p in decoupe]
    marge = 6
    boite = (int(min(xs)) - marge, int(min(ys)) - marge, int(max(xs)) + marge, int(max(ys)) + marge)
    masque_source = Image.new('L', morceau.size, 0)
    ImageDraw.Draw(masque_source).polygon([tuple(p) for p in decoupe], fill=255)
    if fond_sombre is not None:
        clair = morceau.convert('L').point(lambda v: 255 if v >= fond_sombre else 0)
        # fermeture : les creux sombres entre deux parties claires restent, la frange du bord s'en va
        clair = clair.filter(ImageFilter.MaxFilter(7)).filter(ImageFilter.MinFilter(7))
        masque_source = ImageChops.multiply(masque_source, clair)
    taille = (round((boite[2] - boite[0]) * echelle), round((boite[3] - boite[1]) * echelle))
    morceau, m = (i.crop(boite).resize(taille, Image.LANCZOS) for i in (morceau, masque_source))
    if retourner:
        morceau, m = (i.transpose(Image.FLIP_LEFT_RIGHT) for i in (morceau, m))
    m = m.filter(ImageFilter.GaussianBlur(adoucir))
    coin = (round(x - taille[0] / 2), round(y - taille[1] / 2))
    pose, alpha, portee = Image.new('RGB', (w, h)), Image.new('L', (w, h), 0), Image.new('L', (w, h), 0)
    pose.paste(morceau, coin)
    alpha.paste(m, coin)
    portee.paste(m, (coin[0] + decalage[0], coin[1] + decalage[1]))
    noir = np.asarray(portee.filter(ImageFilter.GaussianBlur(5))).astype(float)[..., None] / 255 * ombre
    a = np.asarray(alpha).astype(float)[..., None] / 255
    return img * (1 - noir) * (1 - a) + np.asarray(pose).astype(float) * luminosite * a


OPERATIONS = {'teinte': teinte, 'miroir': miroir, 'effacer': effacer, 'colorer': colorer, 'coller': coller,
              'combler': combler}

if __name__ == '__main__':
    entree, sortie, fichier = sys.argv[1:4]
    img = np.asarray(Image.open(entree).convert('RGB')).astype(float)
    for r in json.load(open(fichier)):
        params = {k: v for k, v in r.items() if k not in ('op', 'libelle', 'polygone')}
        if 'source' in params:
            params['source'] = os.path.join(os.path.dirname(fichier), params['source'])
        retouchee = OPERATIONS[r['op']](img, **params)
        if 'polygone' in r:
            m = contour(*img.shape[:2], r['polygone'])
            retouchee = img * (1 - m) + retouchee * m
        img = retouchee
    Image.fromarray(np.clip(img, 0, 255).astype(np.uint8)).save(sortie, quality=int(sys.argv[4]) if len(sys.argv) > 4 else 92)
    print('écrit', sortie)
