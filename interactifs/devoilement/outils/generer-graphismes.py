#!/usr/bin/env python3
"""
Graphismes du plateau de Dévoilement (#319), dessinés par ce script (Pillow) et placés dans le domaine public
(CC0 1.0, voir ../LICENCE-GRAPHISMES.md). Aucune ressource téléchargée : relancer le script redonne exactement les
mêmes fichiers.

    python3 outils/generer-graphismes.py        # depuis interactifs/devoilement

Sorties dans public/graphismes/ :
- mineur.png  le mineur (curseur du joueur), 5 images de 64 × 64 côte à côte :
              0 repos, 1 repos (clignement), 2 et 3 marche, 4 inquiet (la mèche brûle derrière lui)
- voile.png   matière du voile, 128 × 128, raccordable (se répète sans couture) : tissage fin et plis amples, en
              lumière (blanc) et ombre (noir) semi-transparentes, posée par le jeu sur la couleur du voile de la palette

Sorties dans public/scene/ (scène du portail, #605) :
- mineur.webp  le mineur au repos, 480 × 480, détouré
- sol.webp     le Colisée (public/images/colisee.jpg, photo CC0) à demi caché sous le voile, 640 × 640

Les couleurs du plateau (voile, bords, tracé, ennemis) ne sont pas dans ces images : elles viennent de la palette
d'ambiance du jeu (src/affichage/palette.js), elle-même dérivée du thème Navinum par défaut.
"""
import math
import os
import random

from PIL import Image, ImageDraw

ICI = os.path.dirname(os.path.abspath(__file__))
SORTIE = os.path.join(ICI, '..', 'public', 'graphismes')
os.makedirs(SORTIE, exist_ok=True)

TAILLE = 64        # une image du mineur
SUR = 4            # suréchantillonnage (dessin à 256 px, réduit à 64 : bords lissés)

CONTOUR = (28, 22, 30)
CASQUE = (242, 184, 48)
CASQUE_OMBRE = (196, 136, 28)
LAMPE = (255, 250, 214)
PEAU = (236, 186, 146)
PEAU_OMBRE = (206, 150, 112)
SALOPETTE = (58, 104, 168)
SALOPETTE_OMBRE = (40, 74, 124)
CHEMISE = (196, 64, 52)
BOTTE = (74, 52, 40)
MANCHE = (122, 84, 52)
FER = (176, 184, 196)
GOUTTE = (120, 200, 255)


def p(v):
    """Coordonnée du dessin à 64 px → suréchantillonné."""
    return round(v * SUR)


def rect(d, x0, y0, x1, y1, couleur, rayon=0, epaisseur=2):
    d.rounded_rectangle([p(x0), p(y0), p(x1), p(y1)], radius=p(rayon), fill=couleur, outline=CONTOUR, width=p(epaisseur) // 2)


def ellipse(d, x0, y0, x1, y1, couleur, epaisseur=2):
    d.ellipse([p(x0), p(y0), p(x1), p(y1)], fill=couleur, outline=CONTOUR, width=p(epaisseur) // 2)


def mineur(pose, entier=False):
    """Une image du mineur. pose : repos, cligne, marcheA, marcheB, inquiet. `entier` : sans la réduire."""
    im = Image.new('RGBA', (TAILLE * SUR, TAILLE * SUR), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    bond = -2 if pose == 'marcheA' else (-1 if pose == 'marcheB' else 0)

    # Pioche portée sur l'épaule, derrière le personnage : manche en diagonale, fer en croissant
    d.line([p(14), p(46 + bond), p(44), p(14 + bond)], fill=CONTOUR, width=p(4.2))
    d.line([p(14), p(46 + bond), p(44), p(14 + bond)], fill=MANCHE, width=p(2.4))
    d.arc([p(34), p(6 + bond), p(56), p(26 + bond)], start=200, end=330, fill=CONTOUR, width=p(5))
    d.arc([p(34), p(6 + bond), p(56), p(26 + bond)], start=203, end=327, fill=FER, width=p(2.6))

    # Jambes et bottes (alternées en marchant)
    gauche, droite = {'marcheA': (-3, 2), 'marcheB': (2, -3)}.get(pose, (0, 0))
    rect(d, 23 + gauche, 49, 30 + gauche, 58, SALOPETTE_OMBRE, 1)
    rect(d, 34 + droite, 49, 41 + droite, 58, SALOPETTE_OMBRE, 1)
    rect(d, 21 + gauche, 56, 31 + gauche, 61, BOTTE, 2)
    rect(d, 33 + droite, 56, 43 + droite, 61, BOTTE, 2)

    # Corps : chemise, salopette, bretelles, bras
    rect(d, 19, 34 + bond, 45, 52 + bond, CHEMISE, 6)
    rect(d, 22, 39 + bond, 42, 53 + bond, SALOPETTE, 3)
    d.rectangle([p(24), p(41 + bond), p(40), p(43 + bond)], fill=SALOPETTE_OMBRE)
    ellipse(d, 15, 38 + bond, 22, 47 + bond, PEAU)       # main gauche
    ellipse(d, 42, 37 + bond, 49, 46 + bond, PEAU)       # main droite, qui tient la pioche

    # Tête
    ellipse(d, 20, 15 + bond, 44, 38 + bond, PEAU)
    d.chord([p(21), p(26 + bond), p(43), p(38 + bond)], start=10, end=170, fill=PEAU_OMBRE)
    # Yeux
    if pose == 'cligne':
        for x in (27, 37):
            d.line([p(x - 2), p(27 + bond), p(x + 2), p(27 + bond)], fill=CONTOUR, width=p(1.4))
    else:
        for x in (27, 37):
            d.ellipse([p(x - 2), p(25 + bond), p(x + 2), p(29.5 + bond)], fill=(255, 255, 255), outline=CONTOUR, width=p(0.8))
            d.ellipse([p(x - 1), p(26.5 + bond), p(x + 1.2), p(29 + bond)], fill=CONTOUR)
    if pose == 'inquiet':
        # Sourcils levés et goutte de sueur : la mèche brûle sur le tracé
        d.line([p(24), p(22 + bond), p(29), p(23.5 + bond)], fill=CONTOUR, width=p(1.3))
        d.line([p(40), p(22 + bond), p(35), p(23.5 + bond)], fill=CONTOUR, width=p(1.3))
        d.polygon([(p(46), p(18 + bond)), (p(49), p(24 + bond)), (p(43), p(24 + bond))], fill=GOUTTE, outline=CONTOUR)
        d.ellipse([p(43), p(22 + bond), p(49), p(27 + bond)], fill=GOUTTE, outline=CONTOUR, width=p(0.6))
        d.arc([p(28), p(31 + bond), p(36), p(36 + bond)], start=200, end=340, fill=CONTOUR, width=p(1.2))
    else:
        d.arc([p(28), p(29 + bond), p(36), p(34 + bond)], start=20, end=160, fill=CONTOUR, width=p(1.2))

    # Casque et sa lampe
    d.chord([p(17), p(6 + bond), p(47), p(32 + bond)], start=180, end=360, fill=CASQUE, outline=CONTOUR, width=p(1))
    d.chord([p(17), p(6 + bond), p(47), p(32 + bond)], start=300, end=360, fill=CASQUE_OMBRE)
    rect(d, 14, 18 + bond, 50, 21.5 + bond, CASQUE_OMBRE, 1.5)
    ellipse(d, 27.5, 7 + bond, 36.5, 16 + bond, LAMPE)
    d.ellipse([p(30), p(9 + bond), p(33), p(12 + bond)], fill=(255, 255, 255))

    return im if entier else im.resize((TAILLE, TAILLE), Image.LANCZOS)


def planche_mineur():
    poses = ['repos', 'cligne', 'marcheA', 'marcheB', 'inquiet']
    planche = Image.new('RGBA', (TAILLE * len(poses), TAILLE), (0, 0, 0, 0))
    for k, pose in enumerate(poses):
        planche.paste(mineur(pose), (k * TAILLE, 0))
    planche.save(os.path.join(SORTIE, 'mineur.png'), optimize=True)


def voile():
    """Tissage fin (fils croisés) et plis amples, raccordables : toutes les périodes divisent 128."""
    n = 128
    rnd = random.Random(319)
    bruit = [[rnd.random() for _ in range(n)] for _ in range(n)]
    im = Image.new('RGBA', (n, n))
    px = im.load()
    for y in range(n):
        for x in range(n):
            # Fils : trame horizontale et chaîne verticale, période 4 px, alternés (armure toile)
            dessus = ((x // 4) + (y // 4)) % 2 == 0
            fil = math.sin(math.pi * ((y if dessus else x) % 4) / 4)
            tissage = 0.10 * (fil - 0.5)
            # Plis : ondulations amples en diagonale, comme un tissu qu'on va soulever
            plis = (0.12 * math.sin(2 * math.pi * (x + y) / 64) + 0.09 * math.sin(2 * math.pi * (2 * x - y) / 128)
                    + 0.07 * math.sin(2 * math.pi * (x - 2 * y) / 128))
            grain = 0.08 * (bruit[y][x] - 0.5)
            v = tissage + plis + grain                    # environ -0,4 … +0,4
            a = min(255, round(abs(v) * 255 * 0.9))
            px[x, y] = (255, 255, 255, a) if v > 0 else (0, 0, 0, a)
    im.save(os.path.join(SORTIE, 'voile.png'), optimize=True)


def scene_du_portail():
    """Objet et sol de la scène du portail (`x-navinum.scene` du manifeste) ; `voile.png` doit être dessiné avant."""
    global SUR
    dossier = os.path.join(SORTIE, '..', 'scene')
    os.makedirs(dossier, exist_ok=True)
    normal, SUR = SUR, 16
    im = mineur('repos', entier=True)
    SUR = normal
    im = im.crop(im.getbbox())
    im.thumbnail((480, 480), Image.LANCZOS)
    im.save(os.path.join(dossier, 'mineur.webp'), 'WEBP', quality=88, method=6)

    n = 640
    sol = Image.open(os.path.join(SORTIE, '..', 'images', 'colisee.jpg')).convert('RGB').crop((350, 250, 1350, 1000)).resize((n, n), Image.LANCZOS)
    matiere = Image.open(os.path.join(SORTIE, 'voile.png'))
    toile = Image.new('RGBA', (n, n), (44, 63, 102, 255))
    for y in range(0, n, 128):
        for x in range(0, n, 128):
            toile.alpha_composite(matiere, (x, y))
    # Ce qui reste du voile : découpé en lignes droites, comme les tracés du jeu
    reste = [(0, 0), (n, 0), (n, 400), (520, 400), (520, 260), (400, 260), (400, 130), (190, 130), (190, 300), (90, 300), (90, 440), (0, 440)]
    cache = Image.new('L', (n, n), 0)
    ImageDraw.Draw(cache).polygon(reste, fill=255)
    sol.paste(toile.convert('RGB'), (0, 0), cache)
    ImageDraw.Draw(sol).line(reste[2:], fill=(92, 194, 181), width=8, joint='curve')
    sol.save(os.path.join(dossier, 'sol.webp'), 'WEBP', quality=80, method=6)


if __name__ == '__main__':
    planche_mineur()
    voile()
    scene_du_portail()
    for nom in ('mineur.png', 'voile.png'):
        print(nom, os.path.getsize(os.path.join(SORTIE, nom)), 'octets')
