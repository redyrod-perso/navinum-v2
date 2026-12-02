#!/usr/bin/env python3
"""
Graphismes du prototype (phase 1, #260) : tuiles isométriques, personnage et illustrations des objets, dessinés par
ce script (Pillow) et placés dans le domaine public (CC0 1.0, voir ../LICENCE-GRAPHISMES.md). Aucune ressource
téléchargée : relancer le script redonne exactement les mêmes fichiers.

    python3 outils/generer-graphismes.py        # depuis interactifs/archives-oubliees

Sorties dans public/graphismes/ :
- sol.png         4 tuiles de sol 64 × 32 (parquet, parquet clair, tapis, dalle)        → tileset « sol » de la carte
- blocs.png       tuiles hautes 64 × 128 (murs, meubles, objets, portes et objets #263)   → tileset « blocs »
- collision.png   1 tuile 64 × 32, pour éditer le calque collisions dans Tiled (pas chargée par le jeu)
- personnage.png  planche 8 × 2 images de 32 × 48 (repos ×2, marche ×4, interaction ×2 ; face puis dos)
- loupe.png       indication « à examiner » 16 × 16
- examen-*.png    illustrations des panneaux d'examen, 320 × 200
- enigme-ciel.png  carte du ciel de l’énigme « zone » de démonstration (#262), 320 × 200, grille 8 × 5
"""
import os
import random

from PIL import Image, ImageDraw

ICI = os.path.dirname(os.path.abspath(__file__))
SORTIE = os.path.join(ICI, '..', 'public', 'graphismes')
os.makedirs(SORTIE, exist_ok=True)

L, HS = 64, 32           # tuile au sol (losange 2:1)
HB = 128                 # hauteur d'une tuile haute (tileset « blocs »)

# Palette « Archives 2049 » : bois chaud, pierre bleu nuit, laiton, lumière cyan des écrans
BOIS = (138, 92, 58)
BOIS_CLAIR = (170, 120, 76)
BOIS_SOMBRE = (96, 62, 40)
PIERRE = (60, 72, 92)
PIERRE_CLAIRE = (86, 100, 124)
PIERRE_SOMBRE = (40, 48, 64)
LAITON = (214, 168, 74)
CYAN = (96, 220, 230)
TAPIS = (126, 40, 52)
TAPIS_BORD = (196, 150, 70)
CONTOUR = (24, 22, 30)


def assombrir(c, f):
    return tuple(max(0, min(255, int(v * f))) for v in c[:3]) + ((c[3],) if len(c) == 4 else ())


def losange(cx, cy, l=L, h=HS):
    """Les quatre pointes d'un losange au sol dont la pointe haute est en (cx, cy)."""
    return [(cx, cy), (cx + l // 2, cy + h // 2), (cx, cy + h), (cx - l // 2, cy + h // 2)]


def faces(H, hauteur, largeur=L):
    """Faces d'un bloc posé au fond d'une image de hauteur H : dessus, gauche (vers +y du monde), droite (vers +x)."""
    m = largeur // 2
    b = H - 1
    dessus = [(m, b - HS - hauteur + 1), (largeur - 1, b - HS // 2 - hauteur), (m, b - hauteur), (0, b - HS // 2 - hauteur)]
    gauche = [(0, b - HS // 2 - hauteur), (m, b - hauteur), (m, b), (0, b - HS // 2)]
    droite = [(m, b - hauteur), (largeur - 1, b - HS // 2 - hauteur), (largeur - 1, b - HS // 2), (m, b)]
    return dessus, gauche, droite


def point_face(H, cote, u, v):
    """Point d'une face latérale : u ∈ [0, 1] le long de l'arête au sol (de gauche à droite), v en pixels vers le haut."""
    b = H - 1
    if cote == 'gauche':
        return (32 * u, b - HS // 2 + 16 * u - v)
    return (32 + 32 * u, b - 16 * u - v)


def quad_face(d, H, cote, u0, u1, v0, v1, couleur, contour=None):
    pts = [point_face(H, cote, u0, v0), point_face(H, cote, u1, v0), point_face(H, cote, u1, v1), point_face(H, cote, u0, v1)]
    d.polygon(pts, fill=couleur, outline=contour)


def bloc(d, H, hauteur, c_dessus, c_gauche, c_droite, contour=CONTOUR, decale=(0, 0)):
    dessus, gauche, droite = faces(H, hauteur)
    dx, dy = decale
    t = lambda pts: [(x + dx, y + dy) for x, y in pts]
    d.polygon(t(gauche), fill=c_gauche, outline=contour)
    d.polygon(t(droite), fill=c_droite, outline=contour)
    d.polygon(t(dessus), fill=c_dessus, outline=contour)


def tuile_haute():
    return Image.new('RGBA', (L, HB), (0, 0, 0, 0))


# --- Sol --------------------------------------------------------------------------------------------------------------
def sol():
    img = Image.new('RGBA', (L * 4, HS), (0, 0, 0, 0))
    rnd = random.Random(7)
    for i, (base, motif) in enumerate([(BOIS, 'lames'), (BOIS_CLAIR, 'lames'), (TAPIS, 'tapis'), (PIERRE_CLAIRE, 'dalle')]):
        t = Image.new('RGBA', (L, HS), (0, 0, 0, 0))
        d = ImageDraw.Draw(t)
        d.polygon(losange(32, 0, L, HS), fill=base)
        if motif == 'lames':
            # Lames de parquet parallèles à l'axe x du monde, joints décalés
            for k in range(1, 4):
                a = (32 - 8 * k, 4 * k)
                b = (64 - 8 * k, 16 + 4 * k)
                d.line([a, b], fill=assombrir(base, 0.78))
            for k in range(4):
                u = rnd.uniform(0.2, 0.8)
                x = 32 - 8 * k - 4 + 32 * u
                y = 4 * k + 2 + 16 * u
                d.line([(x, y), (x - 4, y + 2)], fill=assombrir(base, 0.7))
        elif motif == 'tapis':
            d.polygon(losange(32, 3, L - 12, HS - 6), outline=TAPIS_BORD)
            d.polygon(losange(32, 12, 16, 8), fill=assombrir(TAPIS_BORD, 0.9))
        else:
            d.line([(16, 8), (48, 24)], fill=assombrir(base, 0.8))
            d.line([(48, 8), (16, 24)], fill=assombrir(base, 0.8))
        # Arêtes : une ombre discrète en bas pour lire la grille sans la dessiner
        d.line([(0, 16), (32, 31)], fill=assombrir(base, 0.85))
        d.line([(32, 31), (63, 16)], fill=assombrir(base, 0.85))
        img.paste(t, (i * L, 0), t)
    img.save(os.path.join(SORTIE, 'sol.png'), optimize=True)


# --- Tuiles hautes ----------------------------------------------------------------------------------------------------
def mur(cote_visible):
    """Mur de pierre du fond (bloc épais, 96 px), avec joints et une veine lumineuse cyan (2049)."""
    t = tuile_haute()
    d = ImageDraw.Draw(t)
    h = 96
    bloc(d, HB, h, PIERRE_CLAIRE, PIERRE, PIERRE_SOMBRE)
    for cote, base in (('gauche', PIERRE), ('droite', PIERRE_SOMBRE)):
        for r, v in enumerate(range(12, h, 12)):
            a, b = point_face(HB, cote, 0, v), point_face(HB, cote, 1, v)
            d.line([a, b], fill=assombrir(base, 0.75))
            for u in ((0.25, 0.75) if r % 2 else (0.5,)):
                p, q = point_face(HB, cote, u, v), point_face(HB, cote, u, v + 12)
                d.line([p, q], fill=assombrir(base, 0.75))
    # Veine lumineuse sur la face qui regarde la salle
    face = 'gauche' if cote_visible == 'x' else 'droite'
    d.line([point_face(HB, face, 0.1, 30), point_face(HB, face, 0.9, 30)], fill=CYAN, width=2)
    return t


def etagere():
    """Étagère d'archives pleine de livres et de boîtes (80 px)."""
    t = tuile_haute()
    d = ImageDraw.Draw(t)
    h = 80
    bloc(d, HB, h, BOIS_CLAIR, BOIS, BOIS_SOMBRE)
    rnd = random.Random(3)
    couleurs = [(150, 46, 46), (46, 90, 140), (60, 120, 70), (200, 170, 90), (110, 70, 120), (180, 110, 50), (220, 210, 190)]
    for cote in ('gauche', 'droite'):
        ombre = 1.0 if cote == 'gauche' else 0.75
        for v0 in (4, 30, 56):
            quad_face(d, HB, cote, 0.06, 0.94, v0, v0 + 22, assombrir(BOIS_SOMBRE, 0.7 * ombre))
            u = 0.08
            while u < 0.9:
                du = rnd.uniform(0.05, 0.1)
                haut = rnd.randint(14, 21)
                quad_face(d, HB, cote, u, min(0.92, u + du), v0, v0 + haut, assombrir(rnd.choice(couleurs), ombre))
                u += du + 0.01
        for v in (3, 29, 55, 79):
            d.line([point_face(HB, cote, 0, v), point_face(HB, cote, 1, v)], fill=BOIS_SOMBRE)
    return t


def table():
    t = tuile_haute()
    d = ImageDraw.Draw(t)
    for u, cote in ((0.12, 'gauche'), (0.88, 'gauche'), (0.88, 'droite')):
        quad_face(d, HB, cote, u - 0.05, u + 0.05, 0, 24, BOIS_SOMBRE, CONTOUR)
    bloc(d, HB, 30, BOIS_CLAIR, BOIS, BOIS_SOMBRE, decale=(0, 0))
    # Le plateau ne descend que de 6 px : on recouvre le bas des faces par le vide
    dessus, gauche, droite = faces(HB, 24)
    d.polygon(gauche, fill=(0, 0, 0, 0))
    d.polygon(droite, fill=(0, 0, 0, 0))
    for u, cote in ((0.12, 'gauche'), (0.88, 'gauche'), (0.88, 'droite')):
        quad_face(d, HB, cote, u - 0.05, u + 0.05, 0, 25, BOIS_SOMBRE, CONTOUR)
    d.polygon(dessus, fill=BOIS_CLAIR, outline=CONTOUR)
    # Papiers sur la table
    d.polygon(losange(30, HB - 1 - HS - 30 + 8, 22, 11), fill=(232, 224, 200), outline=assombrir((232, 224, 200), 0.7))
    return t


def colonne():
    t = tuile_haute()
    d = ImageDraw.Draw(t)
    b = HB - 1
    d.ellipse([12, b - 28, 52, b - 8], fill=PIERRE_SOMBRE, outline=CONTOUR)
    d.rectangle([18, b - 100, 46, b - 18], fill=PIERRE)
    d.rectangle([32, b - 100, 46, b - 18], fill=PIERRE_SOMBRE)
    for x in (22, 28, 38, 42):
        d.line([(x, b - 96), (x, b - 22)], fill=assombrir(PIERRE, 0.8))
    d.line([(18, b - 100), (18, b - 18)], fill=CONTOUR)
    d.line([(46, b - 100), (46, b - 18)], fill=CONTOUR)
    d.rectangle([14, b - 108, 50, b - 98], fill=PIERRE_CLAIRE, outline=CONTOUR)
    d.line([(20, b - 60), (44, b - 60)], fill=CYAN)
    return t


def caisses():
    t = tuile_haute()
    d = ImageDraw.Draw(t)
    c = (160, 120, 70)
    bloc(d, HB, 26, assombrir(c, 1.15), c, assombrir(c, 0.75))
    for cote in ('gauche', 'droite'):
        d.line([point_face(HB, cote, 0, 0), point_face(HB, cote, 1, 26)], fill=assombrir(c, 0.6))
    # Seconde caisse, plus petite, posée dessus
    petite = Image.new('RGBA', (L, HB), (0, 0, 0, 0))
    dp = ImageDraw.Draw(petite)
    bloc(dp, HB, 20, assombrir(c, 1.2), assombrir(c, 0.95), assombrir(c, 0.7))
    petite = petite.resize((44, 88), Image.NEAREST)
    t.paste(petite, (12, HB - 88 - 30), petite)
    return t


def plante():
    t = tuile_haute()
    d = ImageDraw.Draw(t)
    b = HB - 1
    d.polygon([(22, b - 30), (42, b - 30), (39, b - 10), (25, b - 10)], fill=(150, 80, 50), outline=CONTOUR)
    rnd = random.Random(11)
    for _ in range(26):
        x = rnd.randint(14, 50)
        y = rnd.randint(b - 74, b - 30)
        r = rnd.randint(4, 8)
        vert = (rnd.randint(40, 70), rnd.randint(110, 150), rnd.randint(60, 80))
        d.ellipse([x - r, y - r // 2, x + r, y + r // 2], fill=vert, outline=assombrir(vert, 0.6))
    return t


def porte(cote_visible):
    """Porte vers une autre salle (#263) : le mur, percé sur la face qui regarde la salle d'une ouverture encadrée de laiton."""
    t = mur(cote_visible)
    d = ImageDraw.Draw(t)
    face = 'gauche' if cote_visible == 'x' else 'droite'
    quad_face(d, HB, face, 0.2, 0.8, 0, 66, LAITON, CONTOUR)              # chambranle
    quad_face(d, HB, face, 0.28, 0.72, 0, 60, (18, 20, 30))              # ouverture sombre
    quad_face(d, HB, face, 0.28, 0.72, 0, 6, assombrir(PIERRE_CLAIRE, 0.6))  # seuil
    d.line([point_face(HB, face, 0.28, 58), point_face(HB, face, 0.72, 58)], fill=CYAN, width=2)
    return t


def chronique():
    """Lutrin des chroniques (#263) : un grand livre ouvert sur un pied de bois, un ruban rouge."""
    t = tuile_haute()
    d = ImageDraw.Draw(t)
    b = HB - 1
    d.polygon(losange(32, b - 24, 30, 15), fill=BOIS_SOMBRE, outline=CONTOUR)
    d.rectangle([29, b - 56, 35, b - 12], fill=BOIS_SOMBRE, outline=CONTOUR)
    d.polygon([(8, b - 60), (32, b - 72), (56, b - 60), (32, b - 48)], fill=BOIS, outline=CONTOUR)
    papier = (236, 226, 196)
    d.polygon([(12, b - 62), (32, b - 71), (32, b - 54), (13, b - 55)], fill=papier, outline=assombrir(papier, 0.6))
    d.polygon([(32, b - 71), (52, b - 62), (51, b - 55), (32, b - 54)], fill=assombrir(papier, 0.94), outline=assombrir(papier, 0.6))
    for k in range(4):
        d.line([(16, b - 62 + 2 * k), (29, b - 67 + 2 * k)], fill=(110, 100, 90))
        d.line([(35, b - 67 + 2 * k), (48, b - 62 + 2 * k)], fill=(110, 100, 90))
    d.line([(32, b - 54), (33, b - 44)], fill=(170, 40, 50), width=2)  # ruban
    return t


def lunette():
    """Lunette astronomique (#263) sur trépied de laiton, tube pointé vers le ciel."""
    t = tuile_haute()
    d = ImageDraw.Draw(t)
    b = HB - 1
    for pied in ((18, b - 6), (46, b - 6), (32, b - 2)):
        d.line([(32, b - 40), pied], fill=LAITON, width=2)
    d.ellipse([28, b - 44, 36, b - 36], fill=LAITON, outline=CONTOUR)
    d.polygon([(14, b - 46), (48, b - 80), (54, b - 74), (20, b - 40)], fill=(70, 80, 110), outline=CONTOUR)
    d.polygon([(46, b - 82), (52, b - 88), (58, b - 80), (52, b - 74)], fill=LAITON, outline=CONTOUR)  # objectif
    d.line([(14, b - 46), (20, b - 40)], fill=LAITON, width=3)  # oculaire
    d.line([(22, b - 50), (50, b - 78)], fill=CYAN)  # reflet
    return t


def muret():
    """Rebord bas des bords avant de la salle : ne cache jamais le personnage (16 px)."""
    t = tuile_haute()
    d = ImageDraw.Draw(t)
    bloc(d, HB, 14, PIERRE_CLAIRE, PIERRE, PIERRE_SOMBRE)
    return t


def pupitre():
    t = tuile_haute()
    d = ImageDraw.Draw(t)
    b = HB - 1
    d.polygon(losange(32, b - 26, 34, 17), fill=BOIS_SOMBRE, outline=CONTOUR)
    d.rectangle([28, b - 50, 36, b - 12], fill=BOIS, outline=CONTOUR)
    # Plateau incliné et registre ouvert
    d.polygon([(12, b - 54), (32, b - 64), (52, b - 54), (32, b - 44)], fill=BOIS_CLAIR, outline=CONTOUR)
    d.polygon([(17, b - 56), (32, b - 63), (32, b - 50), (18, b - 50)], fill=(240, 232, 208), outline=assombrir((240, 232, 208), 0.6))
    d.polygon([(32, b - 63), (47, b - 56), (46, b - 50), (32, b - 50)], fill=(226, 218, 194), outline=assombrir((240, 232, 208), 0.6))
    for k in range(3):
        d.line([(20, b - 57 + 2 * k), (30, b - 61 + 2 * k)], fill=(120, 110, 100))
    d.line([(26, b - 72), (32, b - 64)], fill=LAITON, width=2)  # plume
    return t


def globe():
    t = tuile_haute()
    d = ImageDraw.Draw(t)
    b = HB - 1
    d.polygon(losange(32, b - 22, 30, 15), fill=BOIS_SOMBRE, outline=CONTOUR)
    d.rectangle([30, b - 40, 34, b - 12], fill=LAITON, outline=CONTOUR)
    d.ellipse([14, b - 76, 50, b - 40], fill=(60, 110, 160), outline=CONTOUR)
    for forme in ([(20, b - 66), (30, b - 70), (34, b - 60), (26, b - 52)], [(38, b - 64), (46, b - 60), (44, b - 50), (36, b - 54)]):
        d.polygon(forme, fill=(200, 180, 110))
    d.arc([10, b - 80, 54, b - 36], 200, 340, fill=LAITON, width=2)
    d.ellipse([20, b - 72, 26, b - 68], fill=(150, 190, 220))
    return t


def vitrine():
    t = tuile_haute()
    d = ImageDraw.Draw(t)
    b = HB - 1
    bloc(d, HB, 30, BOIS_CLAIR, BOIS, BOIS_SOMBRE)
    # Cloche de verre (contour cyan, intérieur translucide) et un sceau dedans
    verre = Image.new('RGBA', (L, HB), (0, 0, 0, 0))
    dv = ImageDraw.Draw(verre)
    bloc(dv, HB, 30, (180, 230, 240, 70), (160, 210, 230, 60), (140, 190, 210, 60), contour=CYAN, decale=(0, -30))
    d.ellipse([26, b - 62, 38, b - 50], fill=LAITON, outline=CONTOUR)
    d.ellipse([29, b - 59, 35, b - 53], fill=(150, 40, 40))
    t.alpha_composite(verre)
    return t


def blocs():
    tuiles = [mur('x'), mur('y'), etagere(), table(), colonne(), caisses(), plante(), muret(), pupitre(), globe(), vitrine(),
              porte('x'), porte('y'), chronique(), lunette()]
    img = Image.new('RGBA', (L * len(tuiles), HB), (0, 0, 0, 0))
    for i, t in enumerate(tuiles):
        img.paste(t, (i * L, 0), t)
    img.save(os.path.join(SORTIE, 'blocs.png'), optimize=True)
    return tuiles


def collision():
    t = Image.new('RGBA', (L, HS), (0, 0, 0, 0))
    ImageDraw.Draw(t).polygon(losange(32, 0), fill=(220, 40, 40, 110), outline=(220, 40, 40, 255))
    t.save(os.path.join(SORTIE, 'collision.png'), optimize=True)


# --- Personnage : une archiviste en manteau, vue de face (vers le bas) et de dos (vers le haut) ----------------------
PEAU = (226, 178, 140)
CHEVEUX = (70, 44, 30)
MANTEAU = (40, 110, 120)
MANTEAU_SOMBRE = (28, 80, 90)
PANTALON = (44, 46, 62)
CHAUSSURE = (30, 26, 28)


def personnage_image(dos, phase, action):
    """Une image 32 × 48, tournée vers la droite (le jeu la retourne pour la gauche)."""
    t = Image.new('RGBA', (32, 48), (0, 0, 0, 0))
    d = ImageDraw.Draw(t)
    d.ellipse([8, 42, 24, 47], fill=(0, 0, 0, 70))  # ombre portée
    balancement = [0, 2, 0, -2][phase] if action == 'marche' else 0
    souffle = 1 if (action == 'repos' and phase == 1) else 0
    # Jambes
    for cote, sens in ((12, 1), (18, -1)):
        dx = balancement * sens
        d.rectangle([cote + dx, 32, cote + 3 + dx, 42], fill=PANTALON)
        d.rectangle([cote - 1 + dx, 42, cote + 4 + dx, 44], fill=CHAUSSURE)
    # Manteau
    haut = 18 + souffle
    d.polygon([(10, haut), (22, haut), (24, 36), (8, 36)], fill=MANTEAU, outline=CONTOUR)
    d.line([(16, haut + 2), (16, 35)], fill=MANTEAU_SOMBRE)
    if not dos:
        d.rectangle([14, haut + 1, 18, haut + 4], fill=LAITON)  # badge des Archives
    # Bras : balancés en marchant, tendu vers l'avant pour interagir
    if action == 'interaction':
        lev = 4 if phase == 0 else 7
        d.line([(21, haut + 3), (27, haut + 3 - lev)], fill=MANTEAU_SOMBRE, width=3)
        d.ellipse([25, haut - lev, 29, haut + 4 - lev], fill=PEAU)
        d.line([(11, haut + 3), (9, 30)], fill=MANTEAU_SOMBRE, width=3)
    else:
        d.line([(11, haut + 3), (9 - balancement, 30)], fill=MANTEAU_SOMBRE, width=3)
        d.line([(21, haut + 3), (23 + balancement, 30)], fill=MANTEAU_SOMBRE, width=3)
    # Tête
    ht = 6 + souffle
    d.ellipse([10, ht, 22, ht + 13], fill=PEAU, outline=CONTOUR)
    if dos:
        d.ellipse([10, ht - 1, 22, ht + 11], fill=CHEVEUX)
        d.rectangle([14, ht + 9, 18, ht + 14], fill=CHEVEUX)  # nuque
    else:
        d.chord([10, ht - 1, 22, ht + 9], 180, 360, fill=CHEVEUX)
        d.point([(17, ht + 7), (20, ht + 7)], fill=CONTOUR)  # yeux (tournés vers la droite)
        d.line([(17, ht + 10), (19, ht + 10)], fill=(170, 100, 90))
    # Lunettes connectées (2049) : un trait cyan
    if not dos:
        d.line([(15, ht + 6), (21, ht + 6)], fill=CYAN)
    return t


def personnage():
    planche = Image.new('RGBA', (32 * 8, 48 * 2), (0, 0, 0, 0))
    for rang, dos in enumerate((False, True)):
        images = [personnage_image(dos, 0, 'repos'), personnage_image(dos, 1, 'repos')]
        images += [personnage_image(dos, p, 'marche') for p in range(4)]
        images += [personnage_image(dos, p, 'interaction') for p in range(2)]
        for i, im in enumerate(images):
            planche.paste(im, (32 * i, 48 * rang), im)
    planche.save(os.path.join(SORTIE, 'personnage.png'), optimize=True)


def loupe():
    t = Image.new('RGBA', (16, 16), (0, 0, 0, 0))
    d = ImageDraw.Draw(t)
    d.ellipse([1, 1, 11, 11], fill=(255, 255, 255, 230), outline=CONTOUR, width=2)
    d.ellipse([4, 4, 8, 8], fill=CYAN)
    d.line([(10, 10), (14, 14)], fill=CONTOUR, width=3)
    t.save(os.path.join(SORTIE, 'loupe.png'), optimize=True)


def examens(tuiles):
    """Illustrations des panneaux d'examen : l'objet agrandi (pixels nets) sur un fond de la salle."""
    for nom, indice in (('pupitre', 8), ('globe', 9), ('vitrine', 10), ('chronique', 13), ('lunette', 14)):
        fond = Image.new('RGBA', (320, 200), PIERRE_SOMBRE)
        d = ImageDraw.Draw(fond)
        for y in range(120, 200, 8):
            d.line([(0, y), (320, y)], fill=assombrir(BOIS, 0.6 + (y - 120) / 400))
        d.rectangle([0, 0, 319, 199], outline=LAITON, width=3)
        objet = tuiles[indice].crop((0, 24, L, HB)).resize((L * 2, (HB - 24) * 2), Image.NEAREST)
        fond.alpha_composite(objet, ((320 - objet.width) // 2, 200 - objet.height + 8))
        fond.convert('RGB').save(os.path.join(SORTIE, f'examen-{nom}.png'), optimize=True)


def etoile(d, x, y, eclat):
    """Étoile en pixels : un point, et une croix pour les plus brillantes."""
    blanc = (250, 244, 214)
    d.point((x, y), fill=blanc)
    if eclat >= 2:
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            d.point((x + dx, y + dy), fill=assombrir(blanc, 0.8))
    if eclat >= 3:
        for dx, dy in ((2, 0), (-2, 0), (0, 2), (0, -2)):
            d.point((x + dx, y + dy), fill=assombrir(blanc, 0.5))


def carte_du_ciel():
    """
    Énigme « zone » de démonstration (#262) : carte du ciel 320 × 200, grille de 8 × 5 cases de 40 px. La Grande
    Ourse (reliée) est en bas à gauche ; l'étoile Polaire, dans le prolongement des deux étoiles du bord de la
    « casserole », est dans la case F2. Les autres étoiles brouillent la recherche.
    """
    img = Image.new('RGB', (320, 200), (14, 20, 44))
    d = ImageDraw.Draw(img)
    rnd = random.Random(1492)
    for _ in range(70):  # étoiles faibles, hors de la case de la Polaire
        x, y = rnd.randrange(6, 314), rnd.randrange(6, 194)
        if not (196 <= x <= 244 and 36 <= y <= 84):
            etoile(d, x, y, 1)
    grande_ourse = [(74, 152), (100, 144), (124, 150), (152, 158), (146, 182), (186, 178), (192, 154)]
    for a, b in zip(grande_ourse, grande_ourse[1:]):
        d.line([a, b], fill=(70, 86, 130))
    d.line([grande_ourse[3], grande_ourse[6]], fill=(70, 86, 130))  # la casserole se ferme
    for x, y in grande_ourse:
        etoile(d, x, y, 2)
    # Polaire (case F2), puis d'autres étoiles brillantes pour ne pas la désigner trop vite
    for x, y in ((216, 58), (262, 40), (282, 66), (300, 42), (52, 40), (120, 70), (164, 28), (276, 118), (40, 104)):
        etoile(d, x, y, 3 if (x, y) == (216, 58) else 2)
    d.rectangle([0, 0, 319, 199], outline=LAITON, width=2)
    img.save(os.path.join(SORTIE, 'enigme-ciel.png'), optimize=True)


if __name__ == '__main__':
    sol()
    carte_du_ciel()
    examens(blocs())
    collision()
    personnage()
    loupe()
    print('Graphismes écrits dans', os.path.normpath(SORTIE))
