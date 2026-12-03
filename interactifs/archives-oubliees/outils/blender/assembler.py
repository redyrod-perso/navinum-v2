#!/usr/bin/env python3
"""
Assemble les rendus Blender du vestibule (#264, partie 1/3) en tilesets pour Phaser, puis les optimise.

    blender -b -P outils/blender/vestibule.py      # 1. rendus bruts dans blender/rendus/ (hors dépôt)
    python3 outils/blender/assembler.py            # 2. public/graphismes/vestibule/{sol,blocs}.png

- sol.png   : 4 tuiles 64 × 32, aux indices du tileset « sol » ; découpées au losange exact (bords nets, pas de joint) ;
- blocs.png : 15 tuiles 64 × 128, aux indices du tileset « blocs ». Les tuiles rendues reçoivent un contour sombre
  d'un pixel, comme les tuiles dessinées des autres salles ; celles que le vestibule n'utilise pas (table, globe,
  vitrine, porte de l'autre mur, lutrin, lunette) sont reprises du prototype (public/graphismes/blocs.png).

Optimisation (Pillow) : transparence franche (pixel-art), puis quantification en palette de 256 couleurs au plus et
compression PNG maximale (`optimize`). Le script affiche le poids avant et après, et celui de tous les graphismes du
jeu, qui doit rester sous 3 Mo (règle du kit, docs/projet/kit-developpeur.md).
"""
import io
import os
import sys

from PIL import Image, ImageDraw

ICI = os.path.dirname(os.path.abspath(__file__))
JEU = os.path.normpath(os.path.join(ICI, '..', '..'))
RENDUS = os.path.join(JEU, 'blender', 'rendus')
GRAPHISMES = os.path.join(JEU, 'public', 'graphismes')
SORTIE = os.path.join(GRAPHISMES, 'vestibule')
POIDS_MAX = 3 * 1024 * 1024

L, HS, HB = 64, 32, 128
NB_BLOCS = 15
CONTOUR = (24, 22, 30, 255)


def losange(cx, cy, l=L, h=HS):
    return [(cx, cy), (cx + l // 2, cy + h // 2), (cx, cy + h), (cx - l // 2, cy + h // 2)]


def franchir(img, seuil=128):
    """Transparence franche : chaque pixel est opaque ou vide (rendu net, comme les tuiles dessinées)."""
    alpha = img.getchannel('A').point(lambda a: 255 if a >= seuil else 0)
    img.putalpha(alpha)
    return img


def contourner(img):
    """Contour d'un pixel : un pixel opaque voisin (4-connexité) d'un pixel vide prend la couleur du contour."""
    src = img.load()
    out = img.copy()
    dst = out.load()
    w, h = img.size
    for y in range(h):
        for x in range(w):
            if src[x, y][3] == 0:
                continue
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                nx, ny = x + dx, y + dy
                if not (0 <= nx < w and 0 <= ny < h) or src[nx, ny][3] == 0:
                    dst[x, y] = CONTOUR
                    break
    return out


def sol():
    planche = Image.new('RGBA', (L * 4, HS), (0, 0, 0, 0))
    masque = Image.new('L', (L, HS), 0)
    ImageDraw.Draw(masque).polygon(losange(32, 0), fill=255)
    for i in range(4):
        t = Image.open(os.path.join(RENDUS, f'sol-{i}.png')).convert('RGBA')
        t.putalpha(masque)
        planche.paste(t, (i * L, 0), t)
    return planche


def blocs():
    prototype = Image.open(os.path.join(GRAPHISMES, 'blocs.png')).convert('RGBA')
    planche = Image.new('RGBA', (L * NB_BLOCS, HB), (0, 0, 0, 0))
    rendus = []
    for i in range(NB_BLOCS):
        chemin = os.path.join(RENDUS, f'bloc-{i}.png')
        if os.path.exists(chemin):
            t = contourner(franchir(Image.open(chemin).convert('RGBA')))
            rendus.append(i)
        else:
            t = prototype.crop((i * L, 0, (i + 1) * L, HB))
        planche.paste(t, (i * L, 0), t)
    return planche, rendus


def poids_png(img, **options):
    tampon = io.BytesIO()
    img.save(tampon, 'PNG', **options)
    return tampon.getvalue()


def optimiser(img):
    """Palette de 256 couleurs au plus (transparence comprise), compression maximale."""
    return img.quantize(colors=256, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE)


def taille_dossier(dossier):
    return sum(os.path.getsize(os.path.join(r, f)) for r, _, fichiers in os.walk(dossier) for f in fichiers)


def main():
    if not os.path.isdir(RENDUS):
        sys.exit(f'Rendus absents ({RENDUS}) : lancer d\'abord blender -b -P outils/blender/vestibule.py')
    os.makedirs(SORTIE, exist_ok=True)
    planche_blocs, rendus = blocs()
    for nom, img in (('sol.png', sol()), ('blocs.png', planche_blocs)):
        brut = poids_png(img)
        donnees = poids_png(optimiser(img), optimize=True)
        with open(os.path.join(SORTIE, nom), 'wb') as f:
            f.write(donnees)
        print(f'{nom:10} {len(brut):>7} octets bruts → {len(donnees):>7} octets optimisés')
    print(f'Tuiles hautes rendues dans Blender : {rendus}')
    total = taille_dossier(GRAPHISMES)
    print(f'Graphismes du jeu (public/graphismes) : {total} octets (limite {POIDS_MAX})')
    if total > POIDS_MAX:
        sys.exit('Trop lourd : au-delà de 3 Mo')


if __name__ == '__main__':
    main()
