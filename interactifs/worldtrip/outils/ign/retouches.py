"""
Grande scène « Marseille vers 1880 » (#489) : retouches de 1880 appliquées à l'extrait IGN d'aujourd'hui.

    python3 outils/ign/retouches.py            → bilan des retouches (bâtiments retirés et ajoutés, par règle)
    python3 outils/ign/retouches.py --plan <dossier>   → en plus, plans avant / après en PNG (Pillow), hors du dépôt

Le fichier versionné outils/ign/1880.json est la SEULE source des écarts à l'IGN : outils/ign/terrain.py et
outils/blender/marseille.py lisent l'extrait par terrain.charger(), qui applique ces retouches (jamais de retouche à la
main dans Blender). Python 3 seul, sans réseau ; mêmes entrées → mêmes sorties (tirages à graine fixe par tissu).

Contenu de 1880.json (coordonnées du jeu : m, x vers l'est, z vers le sud, origine au quai des Belges) :

- `sources` : { id : { titre, auteur, date, lien, licence } }, citées par les règles (`sources`) et reprises dans
  LICENCE-GRAPHISMES.md.
- `retirer` : règles qui ôtent des bâtiments de l'IGN. Un bâtiment est retiré si son centre remplit TOUTES les
  conditions de la règle : `zone` (polygone), `dans_bassin` (centre sur l'eau du bassin), `pres_du_bassin` (à moins de
  tant de mètres du bord de l'eau), `hauteur_max` (m). `garder` épargne les `natures` IGN listées (églises…) et les
  bâtiments qui contiennent l'un des `points`.
- `pontons` : { retirer : true, raison } ôte les pontons de la BD TOPO (`quais` de l'extrait).
- `tissus` : quartiers redessinés, faits de parcelles tirées le long d'une `facade` (ligne brisée, celle des maisons
  au bord du quai) : `cote` (gauche / droite de la ligne, vu du dessus, nord en haut) ; `rangees` (profondeur des
  îlots et largeur de la rue qui les suit, en s'éloignant de la façade ; un îlot profond est coupé en deux rangs de
  maisons dos à dos) ; `traverses` (écart [min, max] entre deux rues perpendiculaires, et leur `largeur`) ; `parcelle`
  (largeur de façade [min, max]) ; `hauteur` [min, max] (ou celle de la rangée) ; `toits` (couleurs) ; `zone` (polygone, ou id d'une
  règle `retirer` dont on reprend la zone : seules les parcelles dont le centre y est sont gardées) ; `vides` (places, parvis : aucune parcelle). Une parcelle qui touche un
  bâtiment gardé, une autre parcelle ou l'eau est abandonnée.
- `ajouter` : bâtiments dessinés un à un ({ id, emprise, hauteur, toit?, sources }).
"""
import json
import math
import os
import random
import sys

ICI = os.path.dirname(os.path.abspath(__file__))
CHEMIN = os.path.join(ICI, '1880.json')
MARGE = 0.5            # m : écart minimal entre une parcelle et un bâtiment gardé ou une autre parcelle
NATURE = 'Indifférenciée'


# ---------- géométrie plane ----------

def dans(x, z, poly):
    c = False
    j = len(poly) - 1
    for i in range(len(poly)):
        xi, zi = poly[i]
        xj, zj = poly[j]
        if (zi > z) != (zj > z) and x < (xj - xi) * (z - zi) / (zj - zi) + xi:
            c = not c
        j = i
    return c


def centre(poly):
    return sum(p[0] for p in poly) / len(poly), sum(p[1] for p in poly) / len(poly)


def boite(poly, marge=0.0):
    xs = [p[0] for p in poly]
    zs = [p[1] for p in poly]
    return min(xs) - marge, min(zs) - marge, max(xs) + marge, max(zs) + marge


def distance_segment(p, a, b):
    dx, dz = b[0] - a[0], b[1] - a[1]
    l2 = dx * dx + dz * dz
    t = 0.0 if l2 == 0 else max(0.0, min(1.0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l2))
    return math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dz)


def distance_bord(p, poly):
    return min(distance_segment(p, poly[i], poly[(i + 1) % len(poly)]) for i in range(len(poly)))


def _croise(a, b, c, d):
    def o(p, q, r):
        v = (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])
        return (v > 1e-9) - (v < -1e-9)
    return o(a, b, c) * o(a, b, d) < 0 and o(c, d, a) * o(c, d, b) < 0


def se_touchent(p, q):
    """Vrai si les polygones p et q se chevauchent (arêtes qui se croisent, ou l'un dans l'autre)."""
    bp, bq = boite(p), boite(q)
    if bp[2] < bq[0] or bq[2] < bp[0] or bp[3] < bq[1] or bq[3] < bp[1]:
        return False
    for i in range(len(p)):
        for j in range(len(q)):
            if _croise(p[i], p[(i + 1) % len(p)], q[j], q[(j + 1) % len(q)]):
                return True
    return dans(*centre(p), q) or dans(*centre(q), p) or dans(*p[0], q) or dans(*q[0], p)


def grossir(poly, d):
    """Polygone convexe agrandi de d autour de son centre (assez juste pour les parcelles, petites et presque carrées)."""
    cx, cz = centre(poly)
    res = []
    for x, z in poly:
        n = math.hypot(x - cx, z - cz) or 1.0
        res.append((x + (x - cx) / n * d * math.sqrt(2), z + (z - cz) / n * d * math.sqrt(2)))
    return res


class Grille:
    """Polygones rangés par cases de 50 m : on ne compare une parcelle qu'aux voisins."""

    def __init__(self, pas=50.0):
        self.pas = pas
        self.cases = {}

    def _cles(self, poly):
        x0, z0, x1, z1 = boite(poly)
        for i in range(int(math.floor(x0 / self.pas)), int(math.floor(x1 / self.pas)) + 1):
            for j in range(int(math.floor(z0 / self.pas)), int(math.floor(z1 / self.pas)) + 1):
                yield i, j

    def ajouter(self, poly):
        for c in self._cles(poly):
            self.cases.setdefault(c, []).append(poly)

    def touche(self, poly):
        vus = set()
        for c in self._cles(poly):
            for q in self.cases.get(c, []):
                if id(q) not in vus:
                    vus.add(id(q))
                    if se_touchent(poly, q):
                        return True
        return False


# ---------- retouches ----------

def charger(chemin=CHEMIN):
    with open(chemin) as f:
        return json.load(f)


def bassin_de(donnees):
    return max(donnees['bassin'], key=len) if donnees.get('bassin') else None


def a_retirer(b, regle, bassin):
    """Vrai si le bâtiment b de l'IGN tombe sous la règle `retirer`."""
    e = b['emprise']
    if len(e) < 3:
        return False
    c = centre(e)
    garder = regle.get('garder', {})
    if b.get('nature') in garder.get('natures', []):
        return False
    if any(dans(x, z, e) for x, z in garder.get('points', [])):
        return False
    if 'zone' in regle and not dans(*c, regle['zone']):
        return False
    if 'hauteur_max' in regle and (b.get('hauteur') or 0) > regle['hauteur_max']:
        return False
    if regle.get('dans_bassin') and not (bassin and dans(*c, bassin)):
        return False
    if 'pres_du_bassin' in regle:
        if not bassin or dans(*c, bassin) or distance_bord(c, bassin) > regle['pres_du_bassin']:
            return False
    return True


def parcelles(tissu):
    """Parcelles du tissu (quadrilatères dans l'ordre), chacune { emprise, hauteur, toit }, avant tout tri."""
    tirage = random.Random(tissu['id'])
    ligne = tissu['facade']
    sens = 1 if tissu.get('cote', 'gauche') == 'gauche' else -1
    ecart = tissu['traverses']['ecart']
    largeur_traverse = tissu['traverses']['largeur']
    res = []
    for k in range(len(ligne) - 1):
        (ax, az), (bx, bz) = ligne[k], ligne[k + 1]
        lg = math.hypot(bx - ax, bz - az)
        tx, tz = (bx - ax) / lg, (bz - az) / lg
        nx, nz = sens * tz, -sens * tx  # gauche de (tx, tz), vu du dessus avec le nord (-z) en haut

        def point(u, v):
            return (round(ax + tx * u + nx * v, 2), round(az + tz * u + nz * v, 2))

        v = 0.0
        for rangee in tissu['rangees']:
            prof = rangee['profondeur']
            hauteur = rangee.get('hauteur', tissu['hauteur'])
            rangs = [(v, v + prof)] if prof < 22 else [(v, v + prof / 2), (v + prof / 2, v + prof)]
            # Îlots entre deux traverses (une demi-traverse à chaque bout du segment)
            u = largeur_traverse / 2
            while u < lg - largeur_traverse / 2 - 4:
                fin = min(u + tirage.uniform(*ecart), lg - largeur_traverse / 2)
                if lg - largeur_traverse / 2 - fin < 12:  # pas de bout d'îlot trop court avant la fin
                    fin = lg - largeur_traverse / 2
                for v0, v1 in rangs:
                    a = u
                    while a < fin - 2:
                        b = min(a + tirage.uniform(*tissu['parcelle']), fin)
                        if fin - b < tissu['parcelle'][0] * 0.6:
                            b = fin
                        res.append({
                            'emprise': [point(a, v0), point(b, v0), point(b, v1), point(a, v1)],
                            'hauteur': round(tirage.uniform(*hauteur), 1),
                            'toit': tirage.choice(tissu['toits']),
                        })
                        a = b
                u = fin + largeur_traverse
            v += prof + rangee.get('rue', 0)
    return res


def appliquer(donnees, retouches):
    """Extrait retouché (nouvel objet, l'extrait n'est pas modifié) et bilan { règle : nombre }."""
    bassin = bassin_de(donnees)
    bilan = {}
    gardes = []
    for b in donnees['batiments']:
        regle = next((r for r in retouches.get('retirer', []) if a_retirer(b, r, bassin)), None)
        if regle:
            bilan[regle['id']] = bilan.get(regle['id'], 0) - 1
        else:
            gardes.append(b)
    occupe = Grille()
    for b in gardes:
        if len(b['emprise']) >= 3:
            occupe.ajouter([tuple(p) for p in b['emprise']])
    nouvelles = Grille()
    ajoutes = []
    for a in retouches.get('ajouter', []):
        ajoutes.append({'emprise': [list(p) for p in a['emprise']], 'hauteur': a['hauteur'], 'sol': None,
                        'nature': NATURE, 'toit': a.get('toit'), 'retouche': a['id']})
        occupe.ajouter([tuple(p) for p in a['emprise']])
        bilan[a['id']] = 1
    zones = {r['id']: r['zone'] for r in retouches.get('retirer', []) if 'zone' in r}
    for tissu in retouches.get('tissus', []):
        zone = tissu.get('zone')
        if isinstance(zone, str):  # zone d'une règle `retirer`, par son id
            zone = zones[zone]
        n = 0
        for p in parcelles(tissu):
            e = p['emprise']
            c = centre(e)
            if zone and not dans(*c, zone):
                continue
            if any(dans(*c, v) for v in tissu.get('vides', [])):
                continue
            if bassin and any(dans(x, z, bassin) for x, z in e):
                continue
            # Écart minimal avec les bâtiments gardés ; entre parcelles, un mur mitoyen est permis, pas un chevauchement
            if occupe.touche(grossir(e, MARGE)) or nouvelles.touche(grossir(e, -0.1)):
                continue
            nouvelles.ajouter(e)
            ajoutes.append({'emprise': [list(q) for q in e], 'hauteur': p['hauteur'], 'sol': None,
                            'nature': NATURE, 'toit': p['toit'], 'retouche': tissu['id']})
            n += 1
        bilan[tissu['id']] = n
    res = dict(donnees, batiments=gardes + ajoutes)
    if retouches.get('pontons', {}).get('retirer'):
        bilan['pontons'] = -len(donnees.get('quais', []))
        res['quais'] = []
    return res, bilan


def plan(donnees, chemin, fenetre, echelle=1.5):
    """Plan du dessus (bâtiments, bassin) dans la fenêtre (x0, z0, x1, z1) : bâtiments retouchés en rouge."""
    from PIL import Image, ImageDraw
    x0, z0, x1, z1 = fenetre
    im = Image.new('RGB', (int((x1 - x0) * echelle), int((z1 - z0) * echelle)), (236, 228, 212))
    dessin = ImageDraw.Draw(im)

    def p(q):
        return ((q[0] - x0) * echelle, (q[1] - z0) * echelle)

    for b in donnees['bassin']:
        dessin.polygon([p(q) for q in b], fill=(150, 185, 215))
    for b in donnees['batiments']:
        if len(b['emprise']) >= 3:
            dessin.polygon([p(q) for q in b['emprise']], outline=(60, 50, 40),
                           fill=(196, 92, 70) if b.get('retouche') else (170, 160, 145))
    im.save(chemin)


if __name__ == '__main__':
    sys.path.insert(0, ICI)
    import terrain  # noqa: E402
    brut, _ = terrain.charger(retouches=False)
    retouche, bilan = appliquer(brut, charger())
    for regle, n in bilan.items():
        print(f'{regle} : {"+" if n > 0 else ""}{n}')
    print(f"{len(brut['batiments'])} bâtiments IGN → {len(retouche['batiments'])} après retouches")
    if '--plan' in sys.argv:
        dossier = sys.argv[sys.argv.index('--plan') + 1]
        os.makedirs(dossier, exist_ok=True)
        for nom, d in [('avant', brut), ('apres', retouche)]:
            plan(d, os.path.join(dossier, f'1880-rive-nord-{nom}.png'), (-1000, -420, 0, 80))
            plan(d, os.path.join(dossier, f'1880-fond-du-port-{nom}.png'), (-450, -250, 150, 200))
        print(f'plans → {dossier}')
