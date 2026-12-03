#!/usr/bin/env python3
"""
Assemble les rendus Blender d'une salle (#264) en tilesets pour Phaser, puis les optimise.

    blender -b -P outils/blender/<salle>.py              # 1. rendus bruts dans blender/rendus/<salle>/ (hors dépôt)
    python3 outils/blender/assembler.py <salle> [...]    # 2. public/graphismes/<salle>/{sol,blocs,effets}.png

Salles : vestibule, chroniques, observatoire (toutes si aucune n'est donnée).

- sol.png    : 4 tuiles 64 × 32, aux indices du tileset « sol » ; découpées au losange exact (bords nets, pas de joint) ;
- blocs.png  : 15 tuiles 64 × 128, aux indices du tileset « blocs ». Les tuiles rendues reçoivent un contour sombre
  d'un pixel (cohérence avec les tuiles dessinées) ; celles que la salle n'utilise pas sont reprises du prototype
  (public/graphismes/blocs.png). Le verre (vitrine) garde sa transparence partielle ;
- effets.png : torches murales (4 images 64 × 128 : applique de la face gauche, de la face droite, puis leurs flammes),
  posées sur le mur comme une tuile haute et animées par le jeu (src/monde/effets.js).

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
SALLES = ('vestibule', 'chroniques', 'observatoire')
POIDS_MAX = 3 * 1024 * 1024

L, HS, HB = 64, 32, 128
NB_BLOCS = 15
CONTOUR = (24, 22, 30, 255)
TRANSLUCIDES = {10}   # verre de la vitrine : transparence partielle gardée (commun.TRANSLUCIDES)
NB_EFFETS = 4


def losange(cx, cy, l=L, h=HS):
    return [(cx, cy), (cx + l // 2, cy + h // 2), (cx, cy + h), (cx - l // 2, cy + h // 2)]


def franchir(img, seuil=128, translucide=False):
    """Transparence franche : chaque pixel est opaque ou vide (rendu net, comme les tuiles dessinées). `translucide` :
    seuls les pixels presque vides disparaissent, le verre garde son alpha."""
    alpha = img.getchannel('A').point((lambda a: 0 if a < 24 else a) if translucide else (lambda a: 255 if a >= seuil else 0))
    img.putalpha(alpha)
    return img


def contourner(img):
    """Contour d'un pixel : un pixel visible voisin (4-connexité) d'un pixel vide prend la couleur du contour (avec
    son alpha : le bord du verre reste translucide)."""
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
                    dst[x, y] = CONTOUR[:3] + (src[x, y][3],)
                    break
    return out


def sol(rendus):
    planche = Image.new('RGBA', (L * 4, HS), (0, 0, 0, 0))
    masque = Image.new('L', (L, HS), 0)
    ImageDraw.Draw(masque).polygon(losange(32, 0), fill=255)
    for i in range(4):
        t = Image.open(os.path.join(rendus, f'sol-{i}.png')).convert('RGBA')
        t.putalpha(masque)
        planche.paste(t, (i * L, 0), t)
    return planche


def blocs(rendus_salle):
    prototype = Image.open(os.path.join(GRAPHISMES, 'blocs.png')).convert('RGBA')
    planche = Image.new('RGBA', (L * NB_BLOCS, HB), (0, 0, 0, 0))
    rendus = []
    for i in range(NB_BLOCS):
        chemin = os.path.join(rendus_salle, f'bloc-{i}.png')
        if os.path.exists(chemin):
            t = contourner(franchir(Image.open(chemin).convert('RGBA'), translucide=i in TRANSLUCIDES))
            rendus.append(i)
        else:
            t = prototype.crop((i * L, 0, (i + 1) * L, HB))
        planche.paste(t, (i * L, 0), t)
    return planche, rendus


def effets(rendus_salle):
    """Torches : appliques avec contour, flammes sans contour (lumière), transparence franche."""
    planche = Image.new('RGBA', (L * NB_EFFETS, HB), (0, 0, 0, 0))
    for i in range(NB_EFFETS):
        t = franchir(Image.open(os.path.join(rendus_salle, f'effet-{i}.png')).convert('RGBA'))
        if i < 2:
            t = contourner(t)
        planche.paste(t, (i * L, 0), t)
    return planche


def poids_png(img, **options):
    tampon = io.BytesIO()
    img.save(tampon, 'PNG', **options)
    return tampon.getvalue()


def optimiser(img):
    """Palette de 256 couleurs au plus (transparence comprise), compression maximale."""
    return img.quantize(colors=256, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE)


def taille_dossier(dossier):
    return sum(os.path.getsize(os.path.join(r, f)) for r, _, fichiers in os.walk(dossier) for f in fichiers)


def assembler(salle):
    rendus_salle = os.path.join(RENDUS, salle)
    if not os.path.isdir(rendus_salle):
        sys.exit(f'Rendus absents ({rendus_salle}) : lancer d\'abord blender -b -P outils/blender/{salle}.py')
    sortie = os.path.join(GRAPHISMES, salle)
    os.makedirs(sortie, exist_ok=True)
    planche_blocs, rendues = blocs(rendus_salle)
    planches = [('sol.png', sol(rendus_salle)), ('blocs.png', planche_blocs)]
    if os.path.exists(os.path.join(rendus_salle, 'effet-0.png')):
        planches.append(('effets.png', effets(rendus_salle)))
    for nom, img in planches:
        brut = poids_png(img)
        donnees = min(poids_png(optimiser(img), optimize=True), poids_png(img, optimize=True), key=len)  # le plus léger
        with open(os.path.join(sortie, nom), 'wb') as f:
            f.write(donnees)
        print(f'{salle}/{nom:11} {len(brut):>7} octets bruts → {len(donnees):>7} octets optimisés')
    print(f'{salle} : tuiles hautes rendues dans Blender : {rendues}')


def main():
    salles = sys.argv[1:] or list(SALLES)
    for salle in salles:
        if salle not in SALLES:
            sys.exit(f'Salle inconnue : {salle} ({", ".join(SALLES)})')
        assembler(salle)
    total = taille_dossier(GRAPHISMES)
    print(f'Graphismes du jeu (public/graphismes) : {total} octets (limite {POIDS_MAX})')
    if total > POIDS_MAX:
        sys.exit('Trop lourd : au-delà de 3 Mo')


if __name__ == '__main__':
    main()
