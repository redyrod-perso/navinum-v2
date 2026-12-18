"""
Notre-Dame-de-la-Garde (#490), sur la colline de la Garde, à 1,2 km au sud du Vieux-Port, vers 1880 : silhouette au
loin. Sommet de la colline (rocher), murs de l'ancien fort qui la porte, basilique (1853-1864) : nef couverte de
coupoles, clocher carré à l'ouest, son haut socle, et la Vierge à l'Enfant dorée (1870) qui brille au soleil.

Monument « lointain » de outils/ign/1880.json ({ x, z, sol }) : hors de la zone, dessiné à l'échelle réelle dans son
propre modèle (ressources/modeles/marseille-lointain.glb), que le jeu montre au-delà de la distance d'affichage, sans
brume (src/scene/monde.js). Couleurs déjà voilées par la distance (perspective aérienne, vers le bleu du ciel) ;
seule la statue garde son or, matière « or » (émissive). Pas de texture : vue de si loin, elle ne se verrait pas.
Hauteurs : clocher 41 m, socle 12,5 m, statue 11,2 m. Voir formes.py.
"""
import math

import formes as f

TEXTURES = {}

COLLINE = '#9fae9f'      # garrigue et rocher, voilés
ROCHER = '#b9bfb6'
FORT = '#c4c8c1'
PIERRE = '#d3d6d0'       # basilique (pierre blanche et verte, confondues de loin)
COUPOLE = '#b9c0bf'
OR = '#ffd04a'

NEF_L, NEF_P, NEF_H = 36.0, 14.0, 17.0
CLOCHER, SOCLE, STATUE = 41.0, 12.5, 11.2


def colline(a, x, z, s):
    """Haut de la colline : couronnes irrégulières du sommet (s) vers le bas (s − 110 m), plateau au sommet."""
    anneaux = [(42, s), (75, s - 12), (130, s - 40), (210, s - 80), (300, s - 115)]
    cotes = 20
    sommets = []
    for k, (rayon, y) in enumerate(anneaux):
        for i in range(cotes):
            t = 2 * math.pi * i / cotes
            alea = 1 + 0.18 * math.sin(3 * t + k) * (k > 0)
            sommets.append((x + rayon * alea * math.cos(t), y, z + rayon * alea * math.sin(t)))
    faces = []
    for k in range(len(anneaux) - 1):
        for i in range(cotes):
            j = (i + 1) % cotes
            # (haut i, haut j, bas j, bas i) : normale vers l'extérieur
            faces.append((k * cotes + i, k * cotes + j, (k + 1) * cotes + j, (k + 1) * cotes + i))
    a.ajouter('couleurs', a.rgb(COLLINE), sommets, faces, None)
    f.dessus(a, 'couleurs', a.rgb(ROCHER), [(p[0], p[2]) for p in sommets[:cotes]], s)


def construire(a):
    lo = a.monument['lointain']
    x, z, s = lo['x'], lo['z'], lo['sol']
    colline(a, x, z, s)
    # Murs de l'ancien fort, autour du plateau, et terrasse
    enceinte = f.rectangle(x, z, 62, 30, 0.0)
    f.prisme(a, 'couleurs', a.rgb(FORT), enceinte, s - 6, s + 7)
    # Basilique : nef d'est en ouest, le clocher à l'ouest
    y0 = s + 7
    f.prisme(a, 'couleurs', a.rgb(PIERRE), f.rectangle(x + 6, z, NEF_L, NEF_P), y0, y0 + NEF_H)
    for dx, r in ((-2, 5.5), (10, 6.5), (20, 4.5)):  # coupoles sur tambour
        f.cylindre(a, 'couleurs', a.rgb(PIERRE), x + dx, z, r, y0 + NEF_H, y0 + NEF_H + 3, 12, couvrir=False)
        f.calotte(a, 'couleurs', a.rgb(COUPOLE), x + dx, y0 + NEF_H + 3, z, r, 1.0, 12, 4)
    cx = x - 17
    f.boite(a, 'couleurs', a.rgb(PIERRE), cx, z, 11, 11, y0, y0 + CLOCHER - 6)
    f.boite(a, 'couleurs', a.rgb(PIERRE), cx, z, 9, 9, y0 + CLOCHER - 6, y0 + CLOCHER)
    f.cylindre(a, 'couleurs', a.rgb(PIERRE), cx, z, 3.4, y0 + CLOCHER, y0 + CLOCHER + SOCLE, 12)
    # La Vierge dorée : robe en cône, buste, tête, l'Enfant sur le bras
    y = y0 + CLOCHER + SOCLE
    f.cone(a, 'or', a.rgb(OR), f.cercle(cx, z, 1.9, 10), y, (cx, y + 8.0, z))
    f.cylindre(a, 'or', a.rgb(OR), cx, z, 0.9, y + 5.5, y + 9.4, 8)
    f.calotte(a, 'or', a.rgb(OR), cx, y + 9.4, z, 0.9, 1.0, 8, 3)
    f.cylindre(a, 'or', a.rgb(OR), cx + 0.2, z - 1.0, 0.55, y + 6.6, y + 8.4, 6)
    f.calotte(a, 'or', a.rgb(OR), cx + 0.2, y + 8.4, z - 1.0, 0.5, 1.0, 6, 2)
