"""
« Marseille vers 1880 » (#487) : lanceur de la construction (outils/blender/ville.py) et ce que la ville a de
particulier : le marché du quai des Belges et les halles de Noailles (#491).

    blender -b -P outils/blender/marseille.py [-- --detaille | --allege]

Quai des Belges (détaillé) : criée, étals, marchandises du port, réverbères, bornes, tonneaux, charrettes. Halles de
Noailles : halle des Capucins et halles Delacroix, ouvertes, avec leurs étals (outils/ign/halles.py). Bâtiments
retouchés pour 1880 par outils/ign/1880.json (rive nord d'avant 1943 redessinée, #489).
"""
import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'ign'))
import villes  # noqa: E402

villes.choisir('marseille')
import terrain  # noqa: E402
from halles import HALLES, RANGEE_HALLE, dans_halle  # noqa: E402
from ville import (  # noqa: E402
    PILES, TOILES, Pieces, abri, altitude, boite_obstacle, borne, caisse_criee, cercle_obstacle, charrette,
    dans_bassin, degage, etal, lancer, pile, plaques_de_rue, polygone_obstacle, reverbere, rgb, sol, toit_en_croupe,
    tonneau,
)

# ---------- marché du quai des Belges et mobilier de rue (#491) ----------

def bord_du_quai(z):
    """x du bord du bassin à la hauteur z (en venant de l'est). Le bassin seul : un creux du relief sous 0,1 m, au
    milieu du quai, n'est pas le bord de l'eau."""
    x = 30.0
    while x > -150 and not dans_bassin(x, z):
        x -= 0.5
    return x


# Choix provisoire (#486, question 1, en attendant la réponse du musée) : le poisson se vend aux halles Delacroix ;
# le quai a la criée au retour des pêcheurs (caisses posées au bord de l'eau) et les marchandises débarquées du port.
MARCHANDISES = ['oranges', 'citrons', 'epices', 'cafe', 'huile', 'savon', 'coquillages', 'oranges']
# Recul depuis le bord de l'eau (m) : bornes d'amarrage, réverbères, criée, deux rangées d'étals, piles de marchandises
RECUL_BORNES, RECUL_REVERBERES, RECUL_CRIEE, RANGEES, RECUL_PILES = 1.0, 2.2, 4.6, (8.0, 13.0), 18.0
# Traverses laissées libres d'un bord à l'autre (z) : la sortie « Prendre le bateau » et deux passages
TRAVERSES = (-26.0, -2.5, 22.0)
LARGEUR_TRAVERSE = 3.0


def libre_de_traverse(z, demi):
    return all(abs(z - t) >= LARGEUR_TRAVERSE / 2 + demi for t in TRAVERSES)


def marche(lots, obstacles):
    """Quai des Belges (fond du port), du bord de l'eau vers les façades : bornes d'amarrage, réverbères, criée (caisses
    de poissons au sol), deux rangées d'étals face à face (allée au milieu), piles de marchandises débarquées et
    charrettes ; trois traverses libres d'un bord à l'autre (dont la sortie « Prendre le bateau »). Étals, piles,
    caisses, tonneaux, charrettes, réverbères, bornes et poteaux des plaques de rue sont des obstacles
    (outils/ign/marche.json, lu par outils/ign/terrain.py)."""
    n = 0
    for z in range(-42, 43, 4):
        if not libre_de_traverse(z, 1.6):
            continue
        bord = bord_du_quai(z)
        for k, recul in enumerate(RANGEES):
            if random.random() < 0.12:
                continue
            x = bord + recul
            if not degage(x, z, 1.8):
                continue
            y = max(altitude(x, z), terrain.SOL_MIN)
            sorte = random.choice(MARCHANDISES)
            toile = random.randrange(len(TOILES))
            # La rangée côté terre regarde l'eau : l'étal est tourné d'un demi-tour (toile en pente vers l'allée)
            angle = 0.0 if k == 0 else math.pi
            lots.poser(f'etal-{sorte}', lambda g, s_=sorte: etal(g, s_), x, y, z, angle)
            lots.poser(f'toile-{toile}', lambda g, t_=toile: abri(g, TOILES[t_]), x, y, z, angle)
            boite_obstacle(obstacles, f'etal-{n}', x, z, 1.8, 3.1, 2.3)
            n += 1
    # Criée : caisses posées au sol par petits groupes, au retour des pêcheurs
    caisses = 0
    for z in range(-46, 47, 5):
        if not libre_de_traverse(z, 1.2) or random.random() < 0.25:
            continue
        bord = bord_du_quai(z)
        x0 = bord + RECUL_CRIEE
        nb = random.randint(2, 4)
        if not degage(x0, z, 1.1):
            continue
        for i in range(nb):
            variante = 2 if random.random() < 0.2 else random.randrange(2)
            dx, dz = (i % 2) * 0.8 - 0.4, (i // 2) * 0.6 - (0.3 if nb > 2 else 0.0)
            lots.poser(f'caisse-criee-{variante}', lambda g, v_=variante: caisse_criee(g, v_), x0 + dx,
                       max(altitude(x0, z), terrain.SOL_MIN), z + dz, random.uniform(-0.15, 0.15))
            caisses += 1
        boite_obstacle(obstacles, f'criee-{z}', x0, z, 1.7, 1.3 if nb > 2 else 0.7, 0.4)
    # Marchandises débarquées, plus loin de l'eau, et tonneaux debout près des étals
    for z in range(-40, 41, 9):
        if not libre_de_traverse(z, 1.4) or random.random() < 0.3:
            continue
        bord = bord_du_quai(z)
        x = bord + RECUL_PILES + random.uniform(-0.5, 0.5)
        sorte = random.choice(PILES)
        if not degage(x, z, 1.7):
            continue
        lots.poser(f'pile-{sorte}', lambda g, s_=sorte: pile(g, s_), x, max(altitude(x, z), terrain.SOL_MIN), z)
        boite_obstacle(obstacles, f'pile-{z}', x, z, 2.0, 2.6, 1.8)
    for z in range(-38, 39, 8):
        if not libre_de_traverse(z, 0.6) or random.random() < 0.5:
            continue
        bord = bord_du_quai(z)
        x = bord + (RANGEES[0] + RANGEES[1]) / 2 + random.choice([-1.4, 1.4])
        if not degage(x, z, 0.5):
            continue
        zt = z + random.uniform(-0.3, 0.3)
        lots.poser('tonneau', tonneau, x, max(altitude(x, zt), terrain.SOL_MIN), zt)
        cercle_obstacle(obstacles, f'tonneau-{z}', x, zt, 0.45, 0.9)
    # Bord de l'eau : bornes d'amarrage, réverbères
    for z in range(-45, 46, 15):
        bord = bord_du_quai(z)
        lots.poser('reverbere', reverbere, bord + RECUL_REVERBERES, terrain.SOL_MIN, z)
        cercle_obstacle(obstacles, f'reverbere-{z}', bord + RECUL_REVERBERES, z, 0.2, 4.3)
    for z in range(-50, 51, 7):
        if not libre_de_traverse(z, 0.3):
            continue
        bord = bord_du_quai(z)
        lots.poser('borne', borne, bord + RECUL_BORNES, terrain.SOL_MIN, z)
        cercle_obstacle(obstacles, f'borne-{z}', bord + RECUL_BORNES, z, 0.24, 0.6)
    for z, a, charge, recul in ((-50, 0.3, 'tonneaux', 22), (48, -0.4, 'sacs', 22), (-14, 1.2, 'caisses', 24)):
        bord = bord_du_quai(z)
        x = bord + recul
        lots.poser(f'charrette-{charge}', lambda g, c_=charge: charrette(g, c_), x,
                   max(altitude(x, z), terrain.SOL_MIN), z, a)
        # emprise 1,8 × 3,9 m, brancards compris (centre à 0,75 m vers l'avant)
        boite_obstacle(obstacles, f'charrette-{z}', x + 0.75 * math.sin(a), z + 0.75 * math.cos(a), 1.8, 3.9, 1.4, a)
    plaques = plaques_de_rue(lots, obstacles)
    etals_halles = halles(lots, obstacles, True)
    return n, caisses, plaques, etals_halles


# ---------- halles de Noailles (#491, partie 2) ----------

# Données des halles (HALLES, repère (u, v), emplacements) : outils/ign/halles.py, partagé avec la carte (#512).


def piliers_de_halle(h):
    """(u, v) des piliers : tous les 4 m environ sur le pourtour."""
    a, b = h['long'] / 2, h['large'] / 2
    nu, nv = max(2, round(h['long'] / 4)), max(2, round(h['large'] / 4))
    res = [(-a + 2 * a * i / nu, s * b) for i in range(nu + 1) for s in (-1, 1)]
    res += [(s * a, -b + 2 * b * j / nv) for j in range(1, nv) for s in (-1, 1)]
    return res


def halle(geo, h, detail):
    """Halle h à l'origine (x = u, z = v) : piliers de pierre (Capucins, 1837 : arcades, toit de tuiles) ou colonnes
    de fonte (Delacroix : poutres de fer, toit de zinc) ; lanterneau à claire-voie le long du faîtage. Allégé :
    piliers et toit seulement. Les piliers descendent sous le sol (pente du terrain)."""
    pc = Pieces(geo)
    a, b = h['long'] / 2, h['large'] / 2
    pierre = h['piliers'] == 'pierre'
    corps = rgb('#e4d5b3') if pierre else rgb('#2f4a3a')
    clair = rgb('#f1e6cc') if pierre else rgb('#3d5a48')
    toit = rgb(h['toit'])
    haut = 5.2 if pierre else 4.8
    for u, v in piliers_de_halle(h):
        if pierre:
            pc.boite(u, -1.5, v, 0.7, haut + 1.5, 0.7, corps)
            if detail:
                pc.boite(u, 0, v, 0.85, 0.35, 0.85, clair)  # base
                pc.boite(u, haut - 0.3, v, 0.85, 0.3, 0.85, clair)  # chapiteau
        else:
            pc.cylindre(u, -1.5, v, 0.15, haut + 1.5, corps, cotes=6)
            if detail:
                pc.cylindre(u, 0, v, 0.22, 0.5, corps, cotes=6, r_haut=0.15)  # socle
                pc.cylindre(u, haut - 0.5, v, 0.15, 0.5, corps, cotes=6, r_haut=0.3)  # chapiteau évasé
    # Entablement (pierre) ou poutres de fer sur le pourtour
    ep, hp = (0.7, 0.9) if pierre else (0.3, 0.45)
    for s in (-1, 1):
        pc.boite(0, haut, s * b, 2 * a + ep, hp, ep, corps)
        pc.boite(s * a, haut, 0, ep, hp, 2 * b + ep, corps)
    y = haut + hp
    if detail and pierre:  # corniche, arcs entre les piliers des grands côtés
        pc.boite(0, y, 0, 2 * a + 1.1, 0.2, 2 * b + 1.1, clair)
        nu = max(2, round(h['long'] / 4))
        for i in range(nu):
            u = -a + 2 * a * (i + 0.5) / nu
            for s in (-1, 1):
                pc.boite(u, haut - 0.6, s * b, 2 * a / nu - 0.7, 0.6, 0.5, corps, haut_x=2 * a / nu + 0.3)
    elif detail:  # fermes de fer en travers
        for i in range(1, max(2, round(h['long'] / 4))):
            u = -a + 2 * a * i / max(2, round(h['long'] / 4))
            pc.boite(u, haut + 0.1, 0, 0.12, 0.3, 2 * b, corps)
    d = 0.6
    montee = 3.0 if pierre else 2.4
    if not detail:
        toit_en_croupe(pc, a + d, b + d, y, montee, toit)
        return
    # Toit coupé à mi-pente : pans bas, claire-voie (lames sombres), petit toit du lanterneau
    k = 0.6
    a1, b1 = a + d - (b + d) * k, (b + d) * (1 - k)
    y1 = y + montee * k
    for s in (-1, 1):
        pc.ajouter(toit, [(-(a + d), y, s * (b + d)), (a + d, y, s * (b + d)), (a1, y1, s * b1), (-a1, y1, s * b1)],
                   [(0, 1, 2, 3)])
        pc.ajouter(toit, [(s * (a + d), y, -(b + d)), (s * (a + d), y, b + d), (s * a1, y1, b1), (s * a1, y1, -b1)],
                   [(0, 1, 2, 3)])
    pc.boite(0, y1 - 0.05, 0, 2 * a1, 0.05, 2 * b1, rgb('#3a3530'))  # dessus du pan, sous la claire-voie
    for s in (-1, 1):
        pc.boite(0, y1, s * b1 * 0.9, 2 * a1, 0.9, 0.08, rgb('#4a4038'))
        pc.boite(s * a1 * 0.98, y1, 0, 0.08, 0.9, 2 * b1 * 0.9, rgb('#4a4038'))
    for i in range(int(2 * a1 / 0.9)):  # lames
        u = -a1 + 0.45 + i * 0.9
        for s in (-1, 1):
            pc.boite(u, y1 + 0.05, s * b1 * 0.92, 0.12, 0.8, 0.1, clair)
    toit_en_croupe(pc, a1 + 0.3, b1 + 0.3, y1 + 0.9, montee * 0.45, toit)


def halles(lots, obstacles, detail):
    """Halle des Capucins (fruits, légumes, épices) et halles Delacroix (poissons, coquillages), à Noailles ; réverbères
    et tonneaux autour. Obstacles (détaillé seulement) : piliers, étals, mobilier."""
    n = 0
    for h in HALLES:
        sols = [sol(*dans_halle(h, u, v)) for u, v in piliers_de_halle(h)]
        lots.poser(f"halle-{h['id']}{'' if detail else '-allegee'}", lambda g, h_=h: halle(g, h_, detail),
                   h['x'], max(sols), h['z'], h['angle'])
        if obstacles is None:
            continue
        rayon = 0.45 if h['piliers'] == 'pierre' else 0.2
        for k, (u, v) in enumerate(piliers_de_halle(h)):
            x, z = dans_halle(h, u, v)
            cercle_obstacle(obstacles, f"halle-{h['id']}-pilier-{k}", x, z, rayon, 6.0)
        sortes = iter(h['sortes'])
        for s in (-1, 1):
            for u in h['etals']:
                sorte = next(sortes)
                x, z = dans_halle(h, u, s * RANGEE_HALLE)
                # devanture (+x de l'étal) tournée vers l'allée centrale
                angle = h['angle'] + s * math.pi / 2
                lots.poser(f'etal-{sorte}', lambda g, s_=sorte: etal(g, s_), x, sol(x, z), z, angle)
                polygone_obstacle(obstacles, f"halle-{h['id']}-etal-{n}", x, z, 1.8, 3.1, 1.4, angle)
                n += 1
    if obstacles is None:
        return 0
    # Mobilier autour des halles, du côté le plus large de la rue
    for hid, u, v, quoi in (('capucins', -6.0, 8.0, 'reverbere'), ('capucins', 6.0, 8.5, 'reverbere'),
                            ('capucins', 11.6, 4.0, 'tonneau'), ('capucins', 11.6, 5.1, 'tonneau'),
                            ('delacroix', -10.0, -5.0, 'reverbere'), ('delacroix', -10.0, 5.0, 'reverbere'),
                            ('delacroix', -10.2, 0.6, 'tonneau')):
        h = next(x for x in HALLES if x['id'] == hid)
        x, z = dans_halle(h, u, v)
        if quoi == 'reverbere':
            lots.poser('reverbere', reverbere, x, sol(x, z), z)
            cercle_obstacle(obstacles, f'halle-{hid}-reverbere-{len(obstacles)}', x, z, 0.2, 4.3)
        else:
            lots.poser('tonneau', tonneau, x, sol(x, z), z)
            cercle_obstacle(obstacles, f'halle-{hid}-tonneau-{len(obstacles)}', x, z, 0.45, 0.9)
    return n


def habiller(lots, obstacles, detail):
    if not detail:
        return f'{halles(lots, None, False)} étals des halles'
    etals, caisses, plaques, etals_halles = marche(lots, obstacles)
    return (f'{etals} étals, {etals_halles} étals des halles, {caisses} caisses de la criée, '
            f'{plaques} poteaux de plaques')


lancer(habiller)
