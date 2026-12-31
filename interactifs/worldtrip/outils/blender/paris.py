"""
« Paris, juillet 1880 » (#750) : lanceur de la construction (outils/blender/ville.py) et ce que la ville a de particulier.

    blender -b -P outils/blender/paris.py [-- --detaille | --allege]

- La Seine et ses deux bras, l'île de la Cité, les ponts, les quais bas des pontons, les rives et le décor léger : données de
  outils/ign/paris/1880.json (`iles`, `rives`, `ponts`, `ports`, `terres`) et `decor` de quartiers.json, avec leurs sources.
- Bâti et ponts de 1880 (#751) : mêmes données (`retirer`, `remplacer`, `ponts`, `horizon`) ; façades et toits : immeubles_zinc.py.
- Monuments (monuments/<script>.py, appelés par ville.py) : Notre-Dame (#752) ; palais de Justice, Sainte-Chapelle, tour de l'Horloge et
  statue d'Henri IV (#753). Demi-lunes et consoles du Pont Neuf : `refuges` et `consoles` du pont.
- Dessiné ici (#753) : le marché aux fleurs, la caisse du bouquiniste et les candélabres du Pont Neuf.
- Rive droite et parvis (#754) : Hôtel de Ville en chantier, tour Saint-Jacques, place du Châtelet, Hôtel-Dieu ; blocs de pierre du chantier : ici.
- Tuileries (#755) : ruines, jardin, pavillons de Flore et de Marsan, arc du Carrousel, palais d'Orsay ; becs de gaz devant la palissade : ici.
- Veille de la fête (#757) : drapeaux et lanternes, sur l'île surtout, jamais aux ruines ; caisses de livres, fontaines Wallace, bateaux-lavoirs : fete.py,
  places dans FETE. Les passants et les omnibus sont dans src/scenes/paris/plan.json (`vie`).
- Champ-de-Mars (#758) : palais et colline du Trocadéro, École militaire, jardin des deux lacs : monuments/ ; rangs d'arbres : `arbres` de 1880.json.
- Horizon (#836) : Panthéon et hôtel des Invalides, monuments/, avec leurs silhouettes ; `horizon.vides` leur laisse la place.
"""
import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'ign'))
import villes  # noqa: E402

villes.choisir('paris')
import terrain  # noqa: E402
import fete  # noqa: E402
from ville import D, PONTS, Pieces, charrette, degage, lancer, plaques_de_rue, polygone_obstacle, reverbere, rgb, sol  # noqa: E402

BOIS, BOIS_SOMBRE, TERRE, VERT, TOILE = '#8a6440', '#6b4a2e', '#b5653c', '#5d8040', '#e6dcc4'
FLEURS = {'roses': ('#d9627a', '#f0d5d0', '#b8323f'), 'marguerites': ('#f4f0e2', '#f1d25a', '#f4f0e2'), 'geraniums': ('#c8322c', '#d9552f', '#e78fa0'),
          'lavande': ('#7a6bb0', '#8f82c4', '#6c5a9c')}

# Le marché se tient le mercredi et le samedi (guide de 1881) ; le mardi 13 juillet, on l'installe. Étals en plein air et disposition : hypothèse.
# Rangs d'étals sur la place, le long du tribunal de commerce : (écart à l'axe de l'allée, début, fin, pas), en m
MARCHE = {'centre': (-100.0, -235.0), 'axe': (-0.39, 0.92), 'rangs': ((-11.5, -24, 14, 6.2), (-6.5, -24, 14, 6.2), (7.0, -28, 26, 6.2), (12.0, -28, 26, 6.2), (24.0, -24, 26, 6.2))}
# Au bout du marché, côté parvis : quelques marchandes le long de la rue, dos au couchant (x, z, angle)
BOUT_DU_MARCHE = ((-88.5, -31.0, 0.35), (-86.4, -25.2, 0.35), (-84.3, -19.4, 0.35))
CAISSE = (-575.4, -402.2, -0.44)           # caisse du bouquiniste, à côté de l'emplacement de l'affiche
# Blocs de pierre devant l'Hôtel de Ville (tableau de Dargaud, 1880), dans le repère du monument : u le long de la façade, v vers elle.
# Une case sur la grille porte un tas ; `allees` : bandes de u laissées vides, dont celle qui ouvre la vue depuis l'emplacement du monument.
BLOCS = {'monument': 'hotel-de-ville', 'u': (2.0, 140.0, 6.2), 'v': (-33.0, -10.5, 5.5), 'allees': ((38.0, 53.0), (90.0, 95.0)), 'autour': 5.5}
PIERRES = ('#d2c6aa', '#c2b496', '#dad0b8', '#b3a88e')
# Becs de gaz de la rue ouverte devant les ruines (photographie de Godefroy) : v dans le repère du monument, u de l'un à l'autre
BECS = {'monument': 'ruines-des-tuileries', 'v': -28.0, 'u': (-135.0, -105.0, -78.0, -46.0, -14.0, 14.0, 46.0, 78.0, 105.0, 135.0)}
# La veille de la fête (#757). Aucune source ne donne ces places : dessin plausible.
FETE = {
    # Part des maisons qui pavoisent, par quartier ; ni les Tuileries, ni le Champ-de-Mars
    'facades': (('q1', 0.8), ('q2', 0.3)),
    # Deux rangs de mâts qui mènent à la façade de Notre-Dame, dans le repère du monument : v de chaque rang, u de chaque mât
    'mats': {'monument': 'notre-dame', 'v': (-25.0, 25.0), 'u': (-152.0, -140.0, -128.0, -116.0, -104.0, -92.0)},
    # Caisses de livres au parapet : (de, vers, recul depuis le bord de l'eau, première, dernière, pas), en m
    'livres': (((-546, -368), (-421, -205), 1.3, 8.0, 74.0, 5.5), ((-485, -424), (-419, -408), 1.3, 6.0, 40.0, 5.5)),
    'fontaines': ((-92.0, -20.0), (-541.0, -398.0), (-66.0, -480.0), (150.0, -451.0)),
    # Bateaux-lavoirs le long d'un quai : (de, vers, place entre les deux), l'eau à gauche en allant de l'un à l'autre
    'lavoirs': (((-421, -205), (-546, -368), 0.42), ((-346, -391), (-286, -373), 0.45), ((-1577.8, -792.0), (-1510.5, -745.5), 0.5)),
}
CANDELABRES = 5.5                          # m entre l'axe d'une demi-lune et son candélabre


def tronc(geo, couleur, x, z, r0, y0, r1, y1, cotes, fermer=False):
    """Tronc de cône sans dessous (ni dessus, sauf `fermer`) : on ne paie que les faces qu'on voit."""
    s = [(x + r * math.cos(2 * math.pi * k / cotes), y, z + r * math.sin(2 * math.pi * k / cotes)) for r, y in ((r0, y0), (r1, y1)) for k in range(cotes)]
    faces = [(k, k + cotes, (k + 1) % cotes + cotes, (k + 1) % cotes) for k in range(cotes)]
    geo.ajouter(rgb(couleur), s, faces + ([tuple(range(2 * cotes - 1, cotes - 1, -1))] if fermer else []))


def touffe(geo, x, y, z, r, couleur):
    """Bouquet : feuillage à cinq pans, dessus de fleurs."""
    tronc(geo, VERT, x, z, r * 0.7, y, r, y + r * 0.8, 5)
    tronc(geo, couleur, x, z, r, y + r * 0.8, r * 0.35, y + r * 1.5, 5, True)


def etal_de_fleurs(geo, sorte):
    """Étal de 1,9 × 3 m, le long de z : table sur tréteaux et pots, seaux au pied ; `vide` : on déballe encore."""
    pc = Pieces(geo)
    for dz in (-1.2, 1.2):
        pc.boite(-0.3, 0, dz, 1.1, 0.72, 0.08, rgb(BOIS_SOMBRE))
    pc.boite(-0.3, 0.72, 0, 1.3, 0.06, 3.0, rgb(BOIS))
    if sorte == 'vide':
        for k, (x, z, h) in enumerate(((-0.5, -0.9, 0.35), (-0.15, -0.2, 0.35), (-0.4, 0.9, 0.3))):
            pc.boite(x, 0.78, z, 0.7, h, 0.6, rgb('#c9a46a'), angle=0.2 * k)
        touffe(geo, -0.15, 1.13, -0.2, 0.26, FLEURS['roses'][0])
        pc.boite(0.68, 0, 0.4, 0.5, 0.3, 1.6, rgb(TOILE))      # bâche roulée
        return
    teintes = FLEURS[sorte]
    for k in range(6):
        x, z = -0.62 + 0.64 * (k % 2), -1.05 + 1.05 * (k // 2) + 0.2 * (k % 2)
        tronc(geo, TERRE, x, z, 0.13, 0.78, 0.17, 1.0, 5)
        touffe(geo, x, 0.98, z, 0.33, teintes[k % 3])
    for k in range(3):
        tronc(geo, '#7d8488', 0.68, -0.9 + 0.9 * k, 0.2, 0, 0.24, 0.32, 5)
        touffe(geo, 0.68, 0.3, -0.9 + 0.9 * k, 0.32, teintes[(k + 1) % 3])


def toile(geo):
    """Tente de toile écrue au-dessus d'un étal : quatre perches, deux pentes."""
    pc = Pieces(geo)
    for dx in (-0.95, 0.95):
        for dz in (-1.6, 1.6):
            pc.boite(dx, 0, dz, 0.06, 2.1, 0.06, rgb(BOIS_SOMBRE))
    for s in (-1, 1):
        pts = [(s * 1.25, 2.05, -1.75), (0, 2.6, -1.75), (0, 2.6, 1.75), (s * 1.25, 2.05, 1.75)]
        geo.ajouter(rgb(TOILE), pts, [(0, 1, 2, 3), (3, 2, 1, 0)])
        pts = [(s * 1.25, 2.05, -1.75), (s * 1.25, 2.05, 1.75), (s * 1.25, 1.85, 1.75), (s * 1.25, 1.85, -1.75)]
        geo.ajouter(rgb('#d3c6a8'), pts, [(0, 1, 2, 3), (3, 2, 1, 0)])


def caisse_de_livres(geo):
    """Caisse du bouquiniste, le long de z : tréteaux, bac de bois, couvercle relevé, livres rangés dos en l'air."""
    pc = Pieces(geo)
    tirage = random.Random('livres')
    for dz in (-0.7, 0.7):
        pc.boite(0, 0, dz, 0.6, 0.7, 0.07, rgb(BOIS_SOMBRE))
    pc.boite(0, 0.7, 0, 0.8, 0.08, 2.0, rgb(BOIS))
    for dx in (-0.38, 0.38):
        pc.boite(dx, 0.78, 0, 0.04, 0.26, 2.0, rgb(BOIS))
    for dz in (-0.98, 0.98):
        pc.boite(0, 0.78, dz, 0.8, 0.26, 0.04, rgb(BOIS))
    pc.boite(-0.44, 1.04, 0, 0.05, 0.7, 2.0, rgb(BOIS_SOMBRE))
    for rang in (-0.18, 0.18):
        z = -0.92
        while z < 0.88:
            e = tirage.uniform(0.05, 0.1)
            pc.boite(rang, 0.78, z + e / 2, 0.28, tirage.uniform(0.26, 0.36), e * 0.92, rgb(tirage.choice(('#7a3b32', '#3f5a48', '#8a6a3c', '#e2d6bb', '#44506b', '#5b3a2e'))))
            z += e


def poser(lots, obstacles, nom, piece, x, z, angle, taille, haut):
    lots.poser(piece[0], piece[1], x, sol(x, z), z, angle)
    polygone_obstacle(obstacles, nom, x, z, *taille, haut, angle)


def marche(lots, obstacles):
    (cx, cz), (ax, az) = MARCHE['centre'], MARCHE['axe']
    angle, n = math.atan2(ax, az), 0
    places = []
    for r, (ecart, debut, fin, pas) in enumerate(MARCHE['rangs']):
        t = debut
        while t <= fin:
            places.append((cx + ax * t + az * ecart, cz + az * t - ax * ecart, angle + (math.pi if r in (1, 4) else 0)))
            t += pas
    sortes = list(FLEURS)
    for k, (x, z, a) in enumerate(places + list(BOUT_DU_MARCHE)):
        au_bout = k >= len(places)
        if not degage(x, z, 1.8) or (not au_bout and k % 7 == 3):           # une place sur sept attend encore sa marchande
            continue
        sorte = 'vide' if not au_bout and k % 5 == 1 else sortes[k * 3 % 4 if au_bout else (k + k // 4) % 4]
        poser(lots, obstacles, f'fleurs-{k}', (f'fleurs-{sorte}', lambda g, s=sorte: etal_de_fleurs(g, s)), x, z, a, (2.0, 3.3), 2.4)
        if k % 3 == 0 or au_bout and k % 3 == 1:
            lots.poser('fleurs-toile', toile, x, sol(x, z), z, a)
        n += 1
    for x, z, a in ((-70.5, -252.0, 0.4), (-104.5, -197.0, 2.4)):
        if degage(x, z, 2.2):
            poser(lots, obstacles, f'charrette-{x}', ('charrette-caisses', lambda g: charrette(g, 'caisses')), x, z, a, (1.8, 6.2), 1.4)
    return n


def tas_de_blocs(geo, k):
    """Blocs bruts en attente d'être taillés, dans une emprise de 3,6 × 2,6 m : couchés, debout, ou l'un sur l'autre."""
    teinte = [rgb(c) for c in PIERRES]
    formes = (
        ((-0.6, 0, 0.2, 2.3, 0.95, 1.2, 0.04, 0), (1.15, 0, -0.35, 0.95, 1.7, 1.1, -0.1, 1), (-0.5, 0.95, 0.15, 1.3, 0.5, 0.9, 0.25, 2)),
        ((0, 0, -0.5, 3.4, 0.8, 1.05, 0.02, 1), (-0.8, 0, 0.75, 1.3, 1.25, 0.95, -0.12, 2)),
        ((-0.95, 0, 0, 1.2, 2.0, 1.5, 0.08, 2), (0.65, 0, 0.35, 1.7, 0.7, 1.4, -0.15, 0), (0.75, 0, -0.85, 1.4, 1.1, 0.7, 0.1, 3)),
        ((-0.7, 0, -0.2, 1.9, 0.6, 1.9, 0.05, 3), (-0.7, 0.6, -0.2, 1.7, 0.6, 1.6, -0.1, 0), (1.05, 0, 0.1, 0.8, 1.35, 1.5, 0.12, 2)),
    )[k]
    for x, y, z, lx, h, lz, angle, c in formes:
        ca, sa = math.cos(angle) / 2, math.sin(angle) / 2
        s = [(x + a * lx * ca + b * lz * sa, y + e * h, z - a * lx * sa + b * lz * ca) for e in (0, 1) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        # Un seul côté par face et pas de dessous : il y a des dizaines de tas, une boîte de Pieces pèse plus du double
        geo.ajouter(teinte[c], s, [(7, 6, 5, 4)] + [(4 + i, 4 + (i + 1) % 4, (i + 1) % 4, i) for i in range(4)])


def blocs(lots, obstacles):
    m = next(m for m in D['monuments'] if m['id'] == BLOCS['monument'])
    (cx, cz), (ux, uz) = m['repere']['centre'], m['repere']['axe']
    (u0, u1, pu), (v0, v1, pv) = BLOCS['u'], BLOCS['v']
    n, tirage, u = 0, random.Random('blocs'), u0
    while u <= u1:
        v = v0
        while v <= v1:
            du, dv, tour, sorte, vide = tirage.uniform(-0.35, 0.35), tirage.uniform(-0.35, 0.35), tirage.uniform(-0.25, 0.25), tirage.randrange(4), tirage.random() < 0.12
            x, z = cx + ux * (u + du) - uz * (v + dv), cz + uz * (u + du) + ux * (v + dv)
            v += pv
            if vide or any(a < u < b for a, b in BLOCS['allees']) or not degage(x, z, BLOCS['autour']):
                continue
            poser(lots, obstacles, f'blocs-{n}', (f'blocs-{sorte}', lambda g, s=sorte: tas_de_blocs(g, s)), x, z, tour - math.atan2(uz, ux), (3.6, 2.6), 1.6)
            n += 1
        u += pu
    return n


def pont_neuf(lots, obstacles):
    """Candélabres contre le parapet, de part et d'autre des demi-lunes, et la caisse du bouquiniste."""
    n = 0
    for pont in PONTS:
        for t in pont.get('refuges', {}).get('t', []):
            for cote in (-1, 1):
                x, z = terrain.point_pont(pont, t + CANDELABRES, cote * (pont['largeur'] / 2 - 0.35))
                if t + CANDELABRES < pont.get('ferme', 1e9):
                    lots.poser('reverbere', reverbere, x, terrain.niveau_tablier(pont, t + CANDELABRES), z)
                    obstacles.append({'nom': f'candelabre-{n}', 'cercle': {'x': round(x, 2), 'z': round(z, 2), 'r': 0.2},
                                      'min': [round(x - 0.2, 2), 0, round(z - 0.2, 2)], 'max': [round(x + 0.2, 2), 3.0, round(z + 0.2, 2)]})
                    n += 1
    x, z, a = CAISSE
    poser(lots, obstacles, 'caisse-du-bouquiniste', ('caisse-de-livres', caisse_de_livres), x, z, a, (1.0, 2.1), 1.7)
    return n


def becs_de_gaz(lots, obstacles):
    m = next(m for m in D['monuments'] if m['id'] == BECS['monument'])
    (cx, cz), (ux, uz) = m['repere']['centre'], m['repere']['axe']
    for k, u in enumerate(BECS['u']):
        x, z = cx + ux * u - uz * BECS['v'], cz + uz * u + ux * BECS['v']
        lots.poser('reverbere', reverbere, x, sol(x, z), z)
        obstacles.append({'nom': f'bec-de-gaz-{k}', 'cercle': {'x': round(x, 2), 'z': round(z, 2), 'r': 0.2},
                          'min': [round(x - 0.2, 2), 0, round(z - 0.2, 2)], 'max': [round(x + 0.2, 2), 3.0, round(z + 0.2, 2)]})
    return len(BECS['u'])


def lavoirs(lots, detail):
    for (ax, az), (bx, bz), t in FETE['lavoirs']:
        lg = math.hypot(bx - ax, bz - az)
        ux, uz = (bx - ax) / lg, (bz - az) / lg
        recul = fete.LAVOIR[1] / 2 + 1.2
        x, z = ax + (bx - ax) * t + uz * recul, az + (bz - az) * t - ux * recul
        lots.poser('bateau-lavoir', lambda g: fete.bateau_lavoir(g, detail), x, 0, z, math.atan2(ux, uz))
    return len(FETE['lavoirs'])


def pavois(lots, obstacles):
    """Drapeaux aux façades, mâts du parvis et leurs guirlandes, guirlandes du Pont Neuf d'un candélabre à l'autre."""
    drapeaux = fete.drapeaux_aux_facades(lots, FETE['facades'])
    lanternes, mats = 0, 0
    m = next(m for m in D['monuments'] if m['id'] == FETE['mats']['monument'])
    (cx, cz), (ux, uz) = m['repere']['centre'], m['repere']['axe']
    for v in FETE['mats']['v']:
        avant = None
        for u in FETE['mats']['u']:
            x, z = cx + ux * u - uz * v, cz + uz * u + ux * v
            if not fete.libre(x, z, 1.0):
                avant = None
                continue
            y = sol(x, z)
            lots.poser('mat-pavoise', fete.mat_pavoise, x, y, z, -math.atan2(uz, ux) + (math.pi if v < 0 else 0))
            obstacles.append({'nom': f'mat-{mats}', 'cercle': {'x': round(x, 2), 'z': round(z, 2), 'r': 0.24},
                              'min': [round(x - 0.24, 2), 0, round(z - 0.24, 2)], 'max': [round(x + 0.24, 2), 7.5, round(z + 0.24, 2)]})
            mats += 1
            if avant:
                lanternes += fete.guirlande(lots, avant, (x, y + 5.2, z))
            avant = (x, y + 5.2, z)
    for pont in PONTS:
        axes = [t + CANDELABRES for t in pont.get('refuges', {}).get('t', []) if t + CANDELABRES < pont.get('ferme', 1e9)]
        for cote in (-1, 1):
            hauts = [(p[0], terrain.niveau_tablier(pont, t) + 3.5, p[1]) for t in axes for p in [terrain.point_pont(pont, t, cote * (pont['largeur'] / 2 - 0.35))]]
            for p, q in zip(hauts, hauts[1:]):
                lanternes += fete.guirlande(lots, p, q, 0.8)
    return f'{drapeaux} drapeaux aux façades, {mats} mâts, {lanternes} lanternes'


def rue(lots, obstacles):
    """Caisses de livres au bord des quais et fontaines Wallace."""
    livres = fontaines = place = 0
    for (ax, az), (bx, bz), recul, debut, fin, pas in FETE['livres']:
        lg = math.hypot(bx - ax, bz - az)
        ux, uz = (bx - ax) / lg, (bz - az) / lg
        cote = 1 if sol(ax + ux * debut - uz * 3, az + uz * debut + ux * 3) > 3 and not terrain.dans(ax + ux * debut - uz * 3, az + uz * debut + ux * 3, max(D['bassin'], key=len)) else -1
        t = debut
        while t <= fin:
            x, z = ax + ux * t - cote * uz * recul, az + uz * t + cote * ux * recul
            t += pas
            place += 1
            if place % 5 == 4 or not degage(x, z, 1.5):                        # une place vide de temps en temps
                continue
            # Le bac s'ouvre vers la rue : son +x tourne le dos à l'eau
            angle = math.atan2(ux, uz) if cote < 0 else math.atan2(-ux, -uz)
            g = livres % 3
            poser(lots, obstacles, f'livres-{livres}', (f'caisse-legere-{g}', lambda geo, k=g: fete.caisse_de_livres(geo, k)), x, z, angle, (0.95, 2.05), 1.6)
            livres += 1
    for x, z in FETE['fontaines']:
        if not fete.libre(x, z, 0.8):
            print(f'  fontaine Wallace impossible en {x}, {z}')
            continue
        lots.poser('fontaine-wallace', fete.fontaine_wallace, x, sol(x, z), z)
        obstacles.append({'nom': f'fontaine-{fontaines}', 'cercle': {'x': x, 'z': z, 'r': 0.48}, 'min': [round(x - 0.48, 2), 0, round(z - 0.48, 2)],
                          'max': [round(x + 0.48, 2), 2.7, round(z + 0.48, 2)]})
        fontaines += 1
    return f'{livres} caisses de livres, {fontaines} fontaines'


def habiller(lots, obstacles, detail):
    if not detail:
        return f'0 étal, {lavoirs(lots, False)} bateaux-lavoirs'
    poteaux = plaques_de_rue(lots, obstacles)
    return f'{poteaux} poteaux de plaques, {marche(lots, obstacles)} étals de fleurs, {pont_neuf(lots, obstacles)} candélabres, {blocs(lots, obstacles)} tas de blocs, {becs_de_gaz(lots, obstacles)} becs de gaz, ' \
        f'{pavois(lots, obstacles)}, {rue(lots, obstacles)}, {lavoirs(lots, True)} bateaux-lavoirs'


lancer(habiller)
