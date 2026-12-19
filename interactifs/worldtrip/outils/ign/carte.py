"""
Grande scène « Marseille vers 1880 » (#492) : plan vu du dessus de la mini-carte et plaques de rue des carrefours, tirés
de l'extrait IGN retouché pour 1880 (terrain.charger() : bâtiments, monuments, bassin, rues de 1880).

    python3 outils/ign/carte.py     → ressources/images/marseille-carte.webp (hors Git, publiée avec les ressources, #485)
                                      src/scenes/marseille/plaques.json      (versionné, lu par le jeu)

Sans Blender ni réseau : Python 3 et Pillow. Mêmes entrées, mêmes octets.

- Plan : il couvre exactement les `limites` du plan de la scène (src/scenes/marseille/plan.json), à ECHELLE pixels par
  mètre, nord en haut (z croît vers le sud, comme l'image) ; sol, rues de 1880, bassin, bâtiments à la couleur de leur
  toit, monuments en pierre, halles de Noailles à la couleur de leur toit (outils/ign/halles.py, #512). Rangé dans le
  plan de la scène sous `carte` ({ image, minX, minZ, maxX, maxZ }).
- Plaques : un carrefour est un point où se croisent (à moins de CROISEMENT m) au moins deux rues de 1880 de noms
  différents ; les carrefours à moins de REGROUPER m l'un de l'autre n'en font qu'un. Chacun donne
  { x, z, noms } (noms triés), les plaques posées à ce coin de rue.
"""
import json
import math
import os
import sys

ICI = os.path.dirname(os.path.abspath(__file__))
JEU = os.path.dirname(os.path.dirname(ICI))
sys.path.insert(0, ICI)
import terrain  # noqa: E402
from halles import HALLES, emprise_halle  # noqa: E402

PLAN = os.path.join(JEU, 'src', 'scenes', 'marseille', 'plan.json')
IMAGE = os.path.join(JEU, 'ressources', 'images', 'marseille-carte.webp')
PLAQUES = os.path.join(JEU, 'src', 'scenes', 'marseille', 'plaques.json')

ECHELLE = 2          # pixels par mètre (3 398 × 2 218 px pour la zone de 1,7 × 1,1 km)
QUALITE = 82         # WebP avec perte : aplats et contours, sans perte visible à cette échelle
CROISEMENT = 3.0     # m : deux rues se croisent quand un sommet de l'une est à moins de ceci de l'autre
REGROUPER = 12.0     # m : carrefours plus proches réunis en un seul
LARGEUR_RUE = 5.0    # m : trait des rues sur le plan

SOL = (214, 198, 164)
RUE = (232, 220, 192)
MER = (112, 152, 170)
MONUMENT = (200, 186, 160)
CONTOUR = (96, 78, 64)


def distance_segment(px, pz, a, b):
    ax, az = a
    bx, bz = b
    dx, dz = bx - ax, bz - az
    l2 = dx * dx + dz * dz
    t = 0 if l2 == 0 else max(0.0, min(1.0, ((px - ax) * dx + (pz - az) * dz) / l2))
    return math.hypot(px - (ax + t * dx), pz - (az + t * dz))


def carrefours(rues):
    """Carrefours [{ x, z, noms }] des rues de 1880 (voir l'en-tête), triés de l'ouest à l'est puis du nord au sud."""
    case = 20.0
    grille = {}
    for r in rues:
        for ligne in r['lignes']:
            for a, b in zip(ligne, ligne[1:]):
                for i in range(int(math.floor(min(a[0], b[0]) / case)), int(math.floor(max(a[0], b[0]) / case)) + 1):
                    for j in range(int(math.floor(min(a[1], b[1]) / case)), int(math.floor(max(a[1], b[1]) / case)) + 1):
                        grille.setdefault((i, j), []).append((r['nom'], a, b))
    points = []
    for r in rues:
        for ligne in r['lignes']:
            for p in ligne:
                i, j = int(math.floor(p[0] / case)), int(math.floor(p[1] / case))
                noms = {r['nom']}
                for di in (-1, 0, 1):
                    for dj in (-1, 0, 1):
                        for nom, a, b in grille.get((i + di, j + dj), []):
                            if nom not in noms and distance_segment(p[0], p[1], a, b) < CROISEMENT:
                                noms.add(nom)
                if len(noms) > 1:
                    points.append((p[0], p[1], noms))
    groupes = []
    for x, z, noms in points:
        g = next((g for g in groupes if math.hypot(g['x'] - x, g['z'] - z) < REGROUPER), None)
        if g:
            g['noms'] |= noms
        else:
            groupes.append({'x': x, 'z': z, 'noms': set(noms)})
    res = [{'x': round(g['x'], 1), 'z': round(g['z'], 1), 'noms': sorted(g['noms'])} for g in groupes]
    return sorted(res, key=lambda c: (c['x'], c['z']))


def couleur_toit(hexa):
    """Couleur d'un toit '#rrggbb' sur le plan (assombrie comme les toits des bâtiments)."""
    return tuple(round(int(hexa[i:i + 2], 16) * 0.92) for i in (1, 3, 5))


def dessiner(donnees, limites, chemin, format='WEBP'):
    """Plan vu du dessus dans `chemin` ; (largeur, hauteur) en pixels. `format` 'PNG' : sans perte (tests)."""
    from PIL import Image, ImageDraw
    x0, z0 = limites['minX'], limites['minZ']
    largeur = round((limites['maxX'] - x0) * ECHELLE)
    hauteur = round((limites['maxZ'] - z0) * ECHELLE)
    im = Image.new('RGB', (largeur, hauteur), SOL)
    d = ImageDraw.Draw(im)

    def p(q):
        return ((q[0] - x0) * ECHELLE, (q[1] - z0) * ECHELLE)

    for r in donnees.get('rues', []):
        for ligne in r['lignes']:
            d.line([p(q) for q in ligne], fill=RUE, width=round(LARGEUR_RUE * ECHELLE), joint='curve')
    for b in donnees['bassin']:
        d.polygon([p(q) for q in b], fill=MER)
    for b in donnees['batiments']:
        if len(b['emprise']) < 3:
            continue
        toit = MONUMENT if b.get('monument') else tuple(round(c * 0.92) for c in (b.get('toit') or (170, 120, 100)))
        d.polygon([p(q) for q in b['emprise']], fill=toit, outline=CONTOUR)
    for h in HALLES:  # dessinées par marseille.py, absentes de l'extrait (#512)
        d.polygon([p(q) for q in emprise_halle(h)], fill=couleur_toit(h['toit']), outline=CONTOUR)
    os.makedirs(os.path.dirname(chemin), exist_ok=True)
    if format == 'WEBP':
        im.save(chemin, 'WEBP', quality=QUALITE, method=6)
    else:
        im.save(chemin, format)
    return largeur, hauteur


if __name__ == '__main__':
    with open(PLAN) as f:
        limites = json.load(f)['limites']
    donnees, _ = terrain.charger()
    largeur, hauteur = dessiner(donnees, limites, IMAGE)
    print(f'plan {largeur} × {hauteur} px → {os.path.relpath(IMAGE, JEU)} ({os.path.getsize(IMAGE)} octets)')
    liste = carrefours(donnees.get('rues', []))
    with open(PLAQUES, 'w') as f:
        json.dump({'description': 'Plaques de rue des carrefours (#492), écrites par outils/ign/carte.py à partir des rues'
                   ' de 1880 (outils/ign/1880.json) : { x, z, noms }. Noms provisoires (à valider par le musée).',
                   'plaques': liste}, f, ensure_ascii=False, indent=1)
        f.write('\n')
    print(f'{len(liste)} carrefours → {os.path.relpath(PLAQUES, JEU)}')
