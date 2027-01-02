"""
Grandes scènes « … vers 1880 » (#489, #551) : retouches de 1880 appliquées à l'extrait IGN d'aujourd'hui.

    python3 outils/ign/retouches.py [ville]    → bilan des retouches (bâtiments retirés et ajoutés, par règle)
    python3 outils/ign/retouches.py --plan <dossier>   → en plus, plans avant / après en PNG (Pillow), hors du dépôt

Le fichier versionné 1880.json de la ville (villes.py) est la SEULE source des écarts à l'IGN : outils/ign/terrain.py et
outils/blender/ville.py lisent l'extrait par terrain.charger(), qui applique ces retouches (jamais de retouche à la
main dans Blender). Python 3 seul, sans réseau ; mêmes entrées → mêmes sorties (tirages à graine fixe par tissu).

Contenu de 1880.json (coordonnées du jeu : m, x vers l'est, z vers le sud, origine de la ville) :

- `sources` : { id : { titre, auteur, date, lien, licence } }, citées par les règles (`sources`) et reprises dans
  LICENCE-GRAPHISMES.md.
- `retirer` : règles qui ôtent des bâtiments de l'IGN. Un bâtiment est retiré si son centre remplit TOUTES les
  conditions de la règle : `zone` (polygone), `dans_bassin` (centre sur l'eau du bassin), `touche_bassin` (#659 : l'emprise mord sur l'eau), `pres_du_bassin` (à moins de
  tant de mètres du bord de l'eau), `hauteur_max`, `hauteur_min` (m), `annee_min` (#552 : construit cette année-là ou
  après, d'après l'IGN ; un bâtiment sans année connue ne remplit pas la condition), `sans_annee` (#660 : l'IGN ne donne pas
  son année). `garder` épargne les `natures` IGN
  listées (églises…) et les bâtiments qui contiennent l'un des `points`.
- `remplacer` (#552) : mêmes conditions que `retirer`, pour un tissu de rues resté en place : la parcelle est gardée, et
  le bâtiment d'aujourd'hui rend la hauteur de ses voisins d'alors (médiane des bâtiments d'avant `annee_min` à moins de
  `voisins` m), s'il est plus haut qu'eux. `avant` : l'année des voisins, pour une règle sans `annee_min` (bâtiments
  récents que l'IGN ne date pas, désignés par leur `zone` et leur `hauteur_min`).
- `aspects` (#860) : [{ id, raison, sources, provisoire?, aspect, natures?, points? }] : bâtiments (natures IGN, ou ceux qui contiennent l'un des
  `points`) dessinés autrement ; `aspect: 'pierre'` : volume simple d'un futur monument, sans fenêtre (blender/immeubles_hauts.py). Obstacle inchangé.
- `angles` (#864) : [{ id, raison, sources, provisoire?, points : [[point, place | null], …] }] : angles de bâtiments (à 10 cm près) déplacés, ou ôtés
  (null) : un ressaut qui cache un monument. Erreur si un point ne tombe sur aucun angle.
- `rives` (#552) : [{ id, raison, sources, provisoire?, trace }] : le bord du bassin est remplacé, entre les deux points
  du bord les plus proches des extrémités de `trace` ([[x, z], …]), par cette ligne (une rive avancée depuis 1880). Une
  trace qui remonte un bras comblé et revient par l'autre rive rouvre ce bras (#659).
- `iles` (#659) : [{ id, nom, raison, sources, provisoire?, trace }] : terre entourée d'eau, `trace` : son tour, tout entier
  dans le bassin (après `rives`). Le bassin reste un seul polygone : une fente sans largeur relie l'île à la rive la plus
  proche (percer()) ; ses deux côtés ne sont pas une rive, voir aretes().
- `nappes` (#717) : [{ id, nom, raison, sources, provisoire?, hauteur, contour }] : eau retenue plus haut que la mer (bassin à flot
  derrière ses portes), à `hauteur` m, à part du bassin. Murs de quai, bord qui arrête et relief comme au bord du bassin ; le jeu
  n'a rien à savoir : le relief y est à 0, il n'y marche pas. Laissez une bande de terre entre une nappe et la mer, sauf là où une
  chute les sépare (ci-dessous).
- `chutes` (#885) : [{ id, nom, raison, sources, provisoire?, nappe, forme, de, a }] : là où l'eau d'une nappe (`nappe` : son id) tombe dans
  le bassin, du point `de` au point `a` du bord de celui-ci. `forme` : 'deversoir' (l'eau passe par-dessus un seuil) ou 'portes' (portes de
  bois d'une écluse, fermées) : la nappe et le bassin se touchent le long de ce bord, sans terre ni mur de quai ; 'vanne' : l'eau sort d'une
  ouverture du mur de quai, après être passée sous une maison ; 'arche' (#887) : le bassin entre sous une maison, le mur de quai s'arrête là et
  c'est un monument qui dessine l'arche. Les deux points s'ajoutent seuls aux rives ; erreur s'ils en sont à plus de
  ECART_CHUTE m. Dessin seul (blender/ville.py) : on ne marche sur aucune des deux eaux.
- `vases` (#717) : [{ id, raison, sources, provisoire?, zone, pas, bord, pente, chenal, largeur }] : fond découvert à marée basse, dans
  la `zone` du bassin ; à `bord` m contre la rive, il descend sous l'eau sur `pente` m jusqu'au `chenal` ([[x, z], …], large de
  `largeur` m). Dessiné par mailles de `pas` m, jamais marché.
- `terres` (#717) : [{ id, raison, sources, provisoire?, hauteur, couleur, rive, contour }] : terre au loin, hors du contour de la ville
  (autre rive, alentours, digue), à plat, ses bords (`rive` : leur couleur) descendus sous l'eau. On n'y va pas. `quartier`
  (#750) : celui dont le modèle la porte ; absent, le premier.
- `pontons` : { retirer : true, raison } ôte les pontons de la BD TOPO (`quais` de l'extrait).
- `relief` (#512) : [{ id, raison, sources, zone, sol_min }] : les points de la grille du relief dans `zone`
  (polygone) et hors du bassin sont relevés à `sol_min` m au moins (creux d'aujourd'hui pris pour de l'eau, alors que
  le sol de 1880 y est à niveau). `sol_max` (#862), à la place : abaissés à cette altitude au plus (cour plate creusée dans une
  pente, que la grille de l'IGN ne voit pas). Le bassin n'est jamais touché : aucune eau n'est ouverte ni fermée.
- `tissus` : quartiers redessinés, faits de parcelles tirées le long d'une `facade` (ligne brisée, celle des maisons
  au bord du quai) : `cote` (gauche / droite de la ligne, vu du dessus, nord en haut) ; `rangees` (profondeur des
  îlots et largeur de la rue qui les suit, en s'éloignant de la façade ; un îlot profond est coupé en deux rangs de
  maisons dos à dos) ; `traverses` (écart [min, max] entre deux rues perpendiculaires, et leur `largeur`) ; `parcelle`
  (largeur de façade [min, max]) ; `hauteur` [min, max] (ou celle de la rangée) ; `toits` (couleurs) ; `zone` (polygone, ou id d'une
  règle `retirer` dont on reprend la zone : seules les parcelles dont le centre y est sont gardées) ; `vides` (places, parvis : aucune parcelle). Une parcelle qui touche un
  bâtiment gardé, une autre parcelle ou l'eau est abandonnée.
- `ajouter` : bâtiments dessinés un à un ({ id, emprise, hauteur, toit?, sources }).
- `rues` : noms de 1880 des rues d'aujourd'hui (tracés de outils/ign/voies.json, BD TOPO) : { raison, sources,
  provisoire, noms : [{ nom, aujourdhui (nom BAN, ou liste), zone?, provisoire?, raison?, sources? }], absentes? }.
  `sources` d'un nom (#556) : là où il se lit ; absent, c'est le nom d'aujourd'hui, non vérifié. `nom` nul
  (#584) : ancien nom non trouvé, la voie est dessinée sans nom ni plaque. `absentes` :
  [{ aujourdhui, raison, sources? }], voies laissées sans nom, pour mémoire. Seules les rues listées
  ont un nom en 1880 (une rue percée après 1880 n'en a pas) ; `zone` ne prend que les morceaux dont le milieu y est
  (la Canebière de 1880 s'arrête au cours Belsunce). Un morceau de rue qui passe sous une maison ajoutée (tissu,
  `ajouter`) disparaît. Résultat : `rues` de l'extrait retouché, [{ nom, aujourdhui, provisoire, lignes }], pour la
  mini-carte et les plaques de rue (#492).
- `monuments` (#490) : monuments faits à la main, dessinés par `outils/blender/monuments/<script>.py` (appelé par
  ville.py) : { id, nom, script, raison, sources, provisoire?, retirer, pieces, murs? }
  (ou `lointain` à la place de `retirer` et `pieces`, voir plus bas). `retirer` : { zone,
  garder? } comme une règle `retirer` (bâtiments IGN de l'emprise du monument, toutes natures, sauf `garder`) ;
  `pieces` : [{ id, emprise, hauteur }] (tours, corps de bâtiment) ; `murs` : [{ id, ligne, epaisseur, hauteur }]
  (remparts : une ligne brisée, changée en un rectangle par segment). Pièces et murs deviennent des bâtiments de
  l'extrait (`monument` : id du monument, `piece` : id de la pièce) : obstacles des terrains, rues coupées dessous,
  parcelles des tissus écartées ; ville.py ne les dessine pas en bâtiment ordinaire, le script du monument s'en
  charge. `voutes` (facultatif, #720) : [{ id, emprise, dessous, hauteur }], volumes au-dessus d'un passage, hauteurs depuis
  le sol : ils arrêtent la caméra, pas les personnages. Résultat : `monuments` de l'extrait retouché ({ id, nom, script, pieces, murs, lointain }).
  Monument lointain (hors de la zone, ex. Notre-Dame-de-la-Garde) : ni `retirer` ni `pieces`, mais `lointain` :
  { x, z, sol } (position et altitude du sol) ; ville.py le dessine dans son propre modèle
  (ressources/modeles/<ville>-lointain.glb), que le jeu montre au-delà de la distance d'affichage.
  Arcades au pied des maisons d'une rue (#722) : `galerie` à la place de `retirer` et `pieces`, avec `reparti: true` ; format et calcul
  dans galeries.py. Les maisons de l'IGN restent, leur rez-de-chaussée recule sous l'étage.
  Facultatifs (#553) : `retirer` absent quand l'IGN n'a pas de bâtiment à cet endroit ; `reparti: true` pour un monument
  étendu, dont la géométrie est rangée case par case et non dans celle de son centre (il s'affiche et se décharge par
  morceaux) ; `pont` : id du pont de `ponts` que le script dessine à la place du dessin simple (le pont nomme le monument
  en retour, `monument`) ; `repere` : { centre, axe } d'un monument dessiné de biais dans son propre repère, ou ce que son
  script y lit ; `silhouette: true` (#554) pour un monument de la ville qu'on voit de loin (flèche, clocher) : sa version
  allégée va aussi dans ressources/modeles/<ville>-lointain.glb, et le jeu la montre quand le vrai est dans la brume.
- `cales` (#552) : [{ id, nom, raison, sources, provisoire?, de, a, recul, profil }] : rive en pente (cale pavée, berge),
  du point du bord de l'eau le plus proche de `de` à celui de `a` ([x, z], par le plus court). Le sol descend du quai à
  la hauteur la plus basse où l'on marche (terrain.SOL_MIN) sur `recul` m (terrain.poser_cales()), puis ville.py le
  prolonge dans l'eau : `profil` : [{ large, altitude, couleur, pave? }], bandes de plus en plus au large, la dernière
  sous l'eau. Une rive sans cale garde son mur de quai vertical.
- `rails` (#552) : [{ id, nom, raison, sources, provisoire?, trace, ecartement, voies?, entraxe?, ligne? }] : rails posés au ras du
  sol le long de `trace` ([[x, z], …]). `sols` : [{ id, raison, sources, zone, couleur }] : sol sans pavés (terre battue,
  prés) ; `net: true` (#755) : les cases du relief sont coupées le long de la zone, sans dents de scie. `arbres` : [{ id, raison, sources, de, a, pas, rangs, entre, quinconce? }] : `rangs` rangs parallèles à [de, a],
  décalés d'un demi-pas un rang sur deux si `quinconce` ; `nu: true` (#863) : sans feuilles, pour une scène d'hiver.
- `abris` (#584) : [{ id, forme, raison, sources, provisoire?, x, z, angle, taille }] : tentes et baraques posées sur les
  quais, de `taille` [longueur, largeur] m, le faîtage le long de l'angle ; `forme` : un dessin du lanceur de la ville.
- `ponts` (#551) : [{ id, nom, raison, sources, de, a, largeur, profil, arches }] : tablier droit de `de` à `a`
  ([x, z]), large de `largeur` m, à l'altitude `profil` ([[m depuis `de`, altitude], …]) sur `arches` arches. On y
  marche : terrain.poser_ponts() relève le relief dessous, terrain.obstacles_ponts() pose les parapets, ville.py le
  dessine, sauf si `monument` nomme le monument fait à la main qui s'en charge (#553). `ferme` (#660) : m depuis `de` où une
  barrière de bois arrête le personnage (l'autre rive n'est qu'un décor). `decor: true` (#552) : pont de
  fer hors du contour, dessiné seulement (`arches` : un pont à arches, comme ci-dessous ; sinon poutres en croix de Saint-André de
  `poutre` m de haut, `travees` travées) ; on n'y marche pas, seules arrêtent ses culées dans le contour.
  `style: 'suspendu'` (#860) : piles, pylônes, câbles et suspentes (blender/pont_suspendu.py) ; `portees` d'un bout à l'autre du pont, `fleche` (m).
  `style` (#751) : `pierre` (bandeau d'arche, corniche, avant-becs) ou `fer` (arcs minces, garde-corps à jour) ; les `arches` se partagent alors
  la partie du pont qui passe au-dessus de l'eau ; `pile` : largeur d'une pile (m), `naissance` : altitude des naissances ;
  `portees` (#755) : largeurs relatives des arches depuis `de`, quand elles ne sont pas égales.
  `dessous` (#756) : true si un bateau passe sous ce pont à arches ; la caméra passe alors sous les arches, comme lui.
  `refuges` (#753) : { t : [m depuis `de`, …], rayon } : demi-lunes à banc au-dessus des piles, des deux côtés, où l'on entre (`t` : l'axe
  de chaque pile) ; `consoles` : pas (m) des consoles à tête sculptée sous la corniche. Pour un pont de pierre à `style`.
  `style: 'levis'` (#886) : pont-levis de bois, baissé (blender/pont_levis.py) ; `portique` (m depuis `de`), `volee` et `contrepoids` (m de part et
  d'autre du portique).
- `flottants` (#886) : [{ id, nom, forme, raison, sources, provisoire?, x, z, angle, taille }] : constructions de bois amarrées sur l'eau (bains…), de
  `taille` [longueur, largeur] m, leur long côté sur le cap `angle` (direction (sin, cos)) ; `forme` : un dessin du lanceur de la ville. Sans obstacle :
  tout entières sur l'eau, où l'on ne marche pas.
- `horizon` (#751) : { raison, sources, provisoire?, angle, ilots : [[long, large], …], distances : [[min, max], …], hauteur, vides } : îlots sans
  détail sur les `terres` hautes, à telle distance du contour, jamais dans le contour, le `decor` ni les `vides`. Tirage à graine fixe.
- `paysage` (#859) : { raison, sources, provisoire?, plaine, pente, rive } : couleurs du relief qui entoure la ville (`paysage` de villes.py,
  outils/blender/paysage.py) : sol plat, versant, bord des fleuves. Remplace `terres`.
- `passages` (#864) : [{ id, nom, raison, sources, provisoire?, entrees, couloirs, escaliers?, galeries? }] : passage sous les maisons où l'on marche,
  format des `couloirs` et des `escaliers` en tête de passages.py ; `entrees` : emplacements du plan qui y mènent ; `galeries` :
  [{ de, a, large, etages }], coursives de bois sur une cour. Une ville peut aussi n'avoir que `portes` (#860) : [[x, z], …], un point dans la rue
  par porte fermée, posée sur le mur le plus proche (blender/portes.py).
- `rampes` (#665) : [{ id, nom, raison, sources, provisoire?, monument, de, a, largeur, profil, creux? }] : escalier ou galerie où l'on
  marche, de `de` à `a`, large de `largeur` m, à l'altitude `profil` (comme un pont). Le relief au pas de 10 m ne sait faire ni un
  palier ni une volée étroite : recopiez la rampe dans `rampes` de src/scenes/<ville>/plan.json, le jeu y suit le profil exact.
  terrain.creuser_rampes() abaisse le relief dessous (de `creux` m sous le profil, 1 par défaut : plus au pied d'une volée
  raide), terrain.obstacles_ponts() pose les garde-corps, et le script du `monument` la dessine (`a.rampe`,
  blender/monuments/rampes.py). Aux deux bouts, le profil doit rejoindre le sol voisin.
- `ports` (#750) : [{ id, nom, raison, sources, provisoire?, de, a, largeur, profil }] : quai bas au bord d'un fleuve, sur l'eau du bassin,
  contre le mur du quai haut ; bande droite de `de` à `a`, large de `largeur` m, à l'altitude `profil` (comme un pont). Ses 7 premiers mètres
  (terrain.ACCES_PORT) sont au niveau de la rue : le bord du quai s'y ouvre, puis la pente descend le long du mur. Laissez-lui la place
  par une règle `rives` qui ramène l'eau au pied du mur, et recopiez-le dans `rampes` de plan.json.
"""
import json
import math
import os
import random
import sys

ICI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, ICI)
import galeries  # noqa: E402

CHEMIN = os.path.join(ICI, '1880.json')
PAS_RUE = 4.0          # m : longueur des morceaux de rue testés (sous une maison ajoutée, dans une zone)
MARGE = 0.5            # m : écart minimal entre une parcelle et un bâtiment gardé ou une autre parcelle
ECART_CHUTE = 0.5  # m : écart toléré entre le bout d'une chute et le bord de l'eau (#885)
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


def plus_proche(p, poly):
    """(rang de l'arête, point) du bord de poly le plus proche de p."""
    res = None
    for k, a in enumerate(poly):
        b = poly[(k + 1) % len(poly)]
        dx, dz = b[0] - a[0], b[1] - a[1]
        l2 = dx * dx + dz * dz
        t = 0.0 if l2 == 0 else max(0.0, min(1.0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l2))
        q = (a[0] + dx * t, a[1] + dz * t)
        d = math.hypot(p[0] - q[0], p[1] - q[1])
        if res is None or d < res[0]:
            res = (d, k, q)
    return res[1], res[2]


def longueur(ligne):
    return sum(math.hypot(b[0] - a[0], b[1] - a[1]) for a, b in zip(ligne, ligne[1:]))


def section(poly, de, a):
    """(section, reste) : ligne du bord de poly entre les points du bord les plus proches de `de` et de `a`, par le plus
    court, de `de` vers `a` ; et l'autre partie du bord, de `a` vers `de`."""
    (i, p), (j, q) = plus_proche(de, poly), plus_proche(a, poly)
    n = len(poly)

    def avancer(m, d, k, f):
        """De d (sur l'arête m) à f (sur l'arête k), dans le sens de poly."""
        pts = [d]
        if m != k or math.hypot(d[0] - poly[m][0], d[1] - poly[m][1]) > math.hypot(f[0] - poly[m][0], f[1] - poly[m][1]):
            r = (m + 1) % n
            while True:
                pts.append(tuple(poly[r]))
                if r == k:
                    break
                r = (r + 1) % n
        return pts + [f]

    direct, retour = avancer(i, p, j, q), avancer(j, q, i, p)
    if longueur(direct) <= longueur(retour):
        return direct, retour
    return retour[::-1], direct[::-1]


def rives_1880(bassin, regles):
    """Bord du bassin redessiné par les règles `rives` (voir l'en-tête)."""
    for regle in regles:
        trace = [tuple(p) for p in regle['trace']]
        _, reste = section(bassin, trace[0], trace[-1])
        poly = trace[1:-1] + reste
        bassin = [[round(x, 2), round(z, 2)] for k, (x, z) in enumerate(poly)
                  if math.hypot(x - poly[k - 1][0], z - poly[k - 1][1]) > 0.05]
    return bassin


def percer(bassin, ile):
    """Bassin où `ile` devient de la terre : un seul polygone, l'île reliée au bord par une fente parcourue dans les deux sens."""
    if not all(dans(x, z, bassin) for x, z in ile):
        raise ValueError('île hors du bassin, ou à cheval sur sa rive')
    i, j = min(((i, j) for i in range(len(bassin)) for j in range(len(ile))),
               key=lambda c: math.hypot(bassin[c[0]][0] - ile[c[1]][0], bassin[c[0]][1] - ile[c[1]][1]))
    tour = [[round(x, 2), round(z, 2)] for x, z in ile[j:] + ile[:j + 1]]
    return bassin[:i + 1] + tour + bassin[i:]


def aretes(bassin):
    """Arêtes (a, b) du bord de l'eau, dans l'ordre, sans les fentes qui relient les îles à la rive (percer())."""
    toutes = [(tuple(a), tuple(b)) for a, b in zip(bassin, bassin[1:] + bassin[:1])]
    connues = set(toutes)
    return [(a, b) for a, b in toutes if a == b or (b, a) not in connues]


def ouvrir(anneau, chute):
    """Anneau de l'eau où les deux bouts de la chute (`chutes`, #885) sont des sommets : le mur de quai s'y arrête juste. Erreur s'il n'y passe pas."""
    res = [tuple(p) for p in anneau]
    for bout in (tuple(chute['de']), tuple(chute['a'])):
        if bout in res:
            continue
        k = min(range(len(res)), key=lambda i: distance_segment(bout, res[i], res[(i + 1) % len(res)]))
        if distance_segment(bout, res[k], res[(k + 1) % len(res)]) > ECART_CHUTE:
            raise SystemExit(f"{chute['id']} : {list(bout)} n'est pas au bord de l'eau")
        res.insert(k + 1, bout)
    return res


def distance_rive(p, bassin):
    return min(distance_segment(p, a, b) for a, b in aretes(bassin))


def touche_l_eau(poly, bassin):
    """Vrai si le polygone est sur l'eau, même en partie."""
    x0, z0, x1, z1 = boite(poly)
    if any(dans(x, z, bassin) for x, z in poly):
        return True
    proches = [(a, b) for a, b in aretes(bassin) if max(a[0], b[0]) >= x0 and min(a[0], b[0]) <= x1
               and max(a[1], b[1]) >= z0 and min(a[1], b[1]) <= z1]
    return any(_croise(p, q, a, b) for p, q in zip(poly, poly[1:] + poly[:1]) for a, b in proches)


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
    if 'hauteur_min' in regle and (b.get('hauteur') or 0) < regle['hauteur_min']:
        return False
    if 'annee_min' in regle and (b.get('annee') or 0) < regle['annee_min']:
        return False
    if regle.get('sans_annee') and b.get('annee'):
        return False
    if regle.get('dans_bassin') and not (bassin and dans(*c, bassin)):
        return False
    if regle.get('touche_bassin') and not (bassin and touche_l_eau(e, bassin)):
        return False
    if 'pres_du_bassin' in regle:
        if not bassin or dans(*c, bassin) or distance_rive(c, bassin) > regle['pres_du_bassin']:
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


def simplifier(points, tolerance=0.5):
    """Ligne simplifiée (Douglas-Peucker) : on ôte les points à moins de `tolerance` m du tracé."""
    if len(points) < 3:
        return points
    (ax, az), (bx, bz) = points[0], points[-1]
    lg = math.hypot(bx - ax, bz - az) or 1e-9
    loin, k = 0.0, 0
    for i in range(1, len(points) - 1):
        d = abs((bx - ax) * (az - points[i][1]) - (ax - points[i][0]) * (bz - az)) / lg
        if d > loin:
            loin, k = d, i
    if loin <= tolerance:
        return [points[0], points[-1]]
    return simplifier(points[:k + 1], tolerance)[:-1] + simplifier(points[k:], tolerance)


def morceaux(ligne, garder):
    """Parties de la ligne dont chaque morceau (de PAS_RUE m au plus) a son milieu accepté par garder(x, z)."""
    res, courant = [], []
    for i in range(len(ligne) - 1):
        (ax, az), (bx, bz) = ligne[i], ligne[i + 1]
        n = max(1, math.ceil(math.hypot(bx - ax, bz - az) / PAS_RUE))
        for k in range(n):
            p = (round(ax + (bx - ax) * k / n, 2), round(az + (bz - az) * k / n, 2))
            q = (round(ax + (bx - ax) * (k + 1) / n, 2), round(az + (bz - az) * (k + 1) / n, 2))
            if garder((p[0] + q[0]) / 2, (p[1] + q[1]) / 2):
                if not courant:
                    courant = [p]
                courant.append(q)
            elif courant:
                res.append(courant)
                courant = []
    if courant:
        res.append(courant)
    return [simplifier(m) for m in res]


def rues_1880(voies, regles, ajoutes):
    """Rues de 1880 : les rues d'aujourd'hui listées dans `regles` (section `rues` de 1880.json), sous leur nom de
    1880, sans les morceaux qui passent sous une maison ajoutée."""
    if not regles or not voies:
        return []
    maisons = Grille()
    for a in ajoutes:
        maisons.ajouter([tuple(p) for p in a['emprise']])

    def sous_une_maison(x, z):
        return maisons.touche([(x - 0.5, z - 0.5), (x + 0.5, z - 0.5), (x + 0.5, z + 0.5), (x - 0.5, z + 0.5)])

    par_nom = {v['nom']: v['lignes'] for v in voies}
    res = []
    for r in regles.get('noms', []):
        noms = r['aujourdhui'] if isinstance(r['aujourdhui'], list) else [r['aujourdhui']]
        zone = r.get('zone')
        lignes = []
        for n in noms:
            for ligne in par_nom.get(n, []):
                lignes += morceaux(ligne, lambda x, z: (not zone or dans(x, z, zone)) and not sous_une_maison(x, z))
        if lignes:
            provisoire = r.get('provisoire', regles.get('provisoire', False))
            res.append({'nom': r['nom'], 'aujourdhui': noms, 'provisoire': provisoire,
                        'lignes': [[list(p) for p in m] for m in lignes]})
    return res


def segments_mur(ligne, epaisseur):
    """Un rectangle (emprise d'aire signée négative, comme l'IGN retouché) par segment de la ligne, prolongé d'une
    demi-épaisseur à chaque bout pour fermer les angles."""
    res = []
    e = epaisseur / 2
    for (xa, za), (xb, zb) in zip(ligne, ligne[1:]):
        lg = math.hypot(xb - xa, zb - za)
        if lg < 1e-6:
            continue
        ux, uz = (xb - xa) / lg, (zb - za) / lg
        nx, nz = -uz, ux
        a = (xa - ux * e, za - uz * e)
        b = (xb + ux * e, zb + uz * e)
        poly = [(a[0] + nx * e, a[1] + nz * e), (b[0] + nx * e, b[1] + nz * e),
                (b[0] - nx * e, b[1] - nz * e), (a[0] - nx * e, a[1] - nz * e)]
        if sum(x0 * z1 - x1 * z0 for (x0, z0), (x1, z1) in zip(poly, poly[1:] + poly[:1])) > 0:
            poly = poly[::-1]
        res.append([[round(x, 2), round(z, 2)] for x, z in poly])
    return res


def pieces_monument(m):
    """Bâtiments de l'extrait pour les pièces et les murs du monument m (section `monuments`)."""
    res = []
    for p in m.get('pieces', []):
        res.append({'emprise': [list(q) for q in p['emprise']], 'hauteur': p['hauteur'], 'sol': None,
                    'nature': 'Monument', 'toit': None, 'retouche': m['id'], 'monument': m['id'], 'piece': p['id']})
    for mur in m.get('murs', []):
        for k, e in enumerate(segments_mur(mur['ligne'], mur['epaisseur'])):
            res.append({'emprise': e, 'hauteur': mur['hauteur'], 'sol': None, 'nature': 'Monument', 'toit': None,
                        'retouche': m['id'], 'monument': m['id'], 'piece': f"{mur['id']}-{k}"})
    return res


def relief_1880(relief, regles, bassin):
    """(relief retouché, bilan { règle : points changés }) : règles `relief` (voir l'en-tête), hors du bassin."""
    altitudes = list(relief['altitudes'])
    bilan = {}
    for regle in regles:
        x0, z0, x1, z1 = boite(regle['zone'])
        n = 0
        for j in range(relief['nz']):
            z = relief['z0'] + j * relief['pas']
            if not z0 <= z <= z1:
                continue
            for i in range(relief['nx']):
                x = relief['x0'] + i * relief['pas']
                k = j * relief['nx'] + i
                voulue = min(max(altitudes[k], regle.get('sol_min', -math.inf)), regle.get('sol_max', math.inf))
                if x0 <= x <= x1 and voulue != altitudes[k] and dans(x, z, regle['zone']) and not (bassin and dans(x, z, bassin)):
                    altitudes[k] = voulue
                    n += 1
        bilan[regle['id']] = n
    return dict(relief, altitudes=altitudes), bilan


def remplacer(batiments, regle, bassin):
    """(bâtiments, nombre) : les bâtiments récents de la règle `remplacer` ramenés à la hauteur de leurs voisins d'alors."""
    anciens = {}
    portee = regle['voisins']
    for b in batiments:
        if b.get('annee') and b['annee'] < regle.get('avant', regle.get('annee_min')) and b.get('hauteur') and len(b['emprise']) >= 3:
            x, z = centre(b['emprise'])
            anciens.setdefault((int(x // portee), int(z // portee)), []).append((x, z, b['hauteur']))
    res, n = [], 0
    for b in batiments:
        if a_retirer(b, regle, bassin):
            x, z = centre(b['emprise'])
            i, j = int(x // portee), int(z // portee)
            autour = sorted(h for di in (-1, 0, 1) for dj in (-1, 0, 1) for u, w, h in anciens.get((i + di, j + dj), [])
                            if math.hypot(u - x, w - z) <= portee)
            if autour and (b.get('hauteur') or 0) > autour[len(autour) // 2]:
                b = dict(b, hauteur=autour[len(autour) // 2], remplace=regle['id'])
                n += 1
        res.append(b)
    return res, n


def bouger_angles(batiments, regle):
    """Bâtiments dont les angles de `regle` sont déplacés ou ôtés."""
    res = batiments
    for point, place in regle['points']:
        def ici(p):
            return math.dist(p, point) < 0.1
        if not any(ici(p) for b in res for p in b['emprise']):
            raise ValueError(f"{regle['id']} : aucun angle en {point}")
        res = [dict(b, emprise=[list(place) if ici(p) else p for p in b['emprise'] if place or not ici(p)]) if any(ici(p) for p in b['emprise']) else b for b in res]
    return res


def appliquer(donnees, retouches):
    """Extrait retouché (nouvel objet, l'extrait n'est pas modifié) et bilan { règle : nombre }."""
    bassin = bassin_de(donnees)
    bilan = {}
    gardes = []
    if retouches.get('rives'):
        ancien, bassin = bassin, rives_1880(bassin, retouches['rives'])
        donnees = dict(donnees, bassin=[bassin if b is ancien else b for b in donnees['bassin']])
        bilan['rives'] = len(retouches['rives'])
    if retouches.get('iles'):
        ancien = bassin
        for ile in retouches['iles']:
            bassin = percer(bassin, ile['trace'])
        donnees = dict(donnees, bassin=[bassin if b is ancien else b for b in donnees['bassin']])
        bilan['iles'] = len(retouches['iles'])
    if retouches.get('chutes'):
        ancien, nappes = bassin, {n['id']: dict(n) for n in retouches['nappes']}
        for chute in retouches['chutes']:
            bassin = ouvrir(bassin, chute)
            if chute['forme'] not in ('vanne', 'arche'):
                nappes[chute['nappe']]['contour'] = ouvrir(nappes[chute['nappe']]['contour'], chute)
        donnees = dict(donnees, bassin=[bassin if b is ancien else b for b in donnees['bassin']])
        retouches = dict(retouches, nappes=list(nappes.values()))
    eaux = [bassin] + [n['contour'] for n in retouches.get('nappes', [])]
    regles = retouches.get('retirer', []) + [dict(m['retirer'], id=m['id']) for m in retouches.get('monuments', [])
                                             if 'retirer' in m]
    for b in donnees['batiments']:
        regle = next((r for r in regles if any(a_retirer(b, r, e) for e in eaux)), None)
        if regle:
            bilan[regle['id']] = bilan.get(regle['id'], 0) - 1
        else:
            gardes.append(b)
    for regle in retouches.get('remplacer', []):
        gardes, bilan[regle['id']] = remplacer(gardes, regle, bassin)
    for regle in retouches.get('angles', []):
        gardes = bouger_angles(gardes, regle)
        bilan[regle['id']] = len(regle['points'])
    for regle in retouches.get('aspects', []):
        vus = [b for b in gardes if b.get('nature') in regle.get('natures', []) or any(dans(x, z, b['emprise']) for x, z in regle.get('points', []))]
        gardes = [dict(b, aspect=regle['aspect']) if b in vus else b for b in gardes]
        bilan[regle['id']] = len(vus)
    occupe = Grille()
    for b in gardes:
        if len(b['emprise']) >= 3:
            occupe.ajouter([tuple(p) for p in b['emprise']])
    nouvelles = Grille()
    ajoutes = []
    liste_monuments = []
    for m in retouches.get('monuments', []):  # arcades au pied des maisons (#722)
        if 'galerie' in m:
            gardes, m = galeries.poser(gardes, donnees.get('voies', []), m)
            bilan[f"{m['id']} (maisons)"] = len(m['maisons'])
        liste_monuments.append(m)
    for m in liste_monuments:  # avant les tissus : leurs parcelles s'écartent des monuments
        pieces = pieces_monument(m)
        for p in pieces:
            occupe.ajouter([tuple(q) for q in p['emprise']])
        ajoutes += pieces
        bilan[f"{m['id']} (pièces)"] = len(pieces)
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
    if retouches.get('relief'):
        res['relief'], bilan_relief = relief_1880(donnees['relief'], retouches['relief'], bassin)
        bilan.update(bilan_relief)
    res['monuments'] = [{k: m[k] for k in ('id', 'nom', 'script', 'pieces', 'murs', 'voutes', 'lointain', 'pont', 'repere', 'reparti', 'silhouette', 'galerie', 'maisons') if k in m}
                        for m in liste_monuments]
    if 'voies' in donnees:
        res['rues'] = rues_1880(donnees['voies'], retouches.get('rues'), ajoutes)
        bilan['rues'] = len(res['rues'])
    for cle in ('ponts', 'cales', 'rails', 'sols', 'arbres', 'abris', 'rampes', 'ports', 'nappes', 'chutes', 'vases', 'terres', 'horizon', 'paysage', 'passages', 'flottants'):
        if retouches.get(cle):
            res[cle] = retouches[cle]
            bilan[cle] = len(retouches[cle]) if cle not in ('horizon', 'paysage') else 1
    if retouches.get('pontons', {}).get('retirer'):
        bilan['pontons'] = -len(donnees.get('quais', []))
        res['quais'] = []
    return res, bilan


def plan(donnees, chemin, fenetre, echelle=1.5):
    """Plan du dessus (bâtiments, bassin, rues de 1880 nommées) dans la fenêtre (x0, z0, x1, z1) : bâtiments
    retouchés en rouge, rues de 1880 en bleu (trait fin : nom provisoire), nom au milieu de la plus longue ligne."""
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
    # Avant : rues d'aujourd'hui (gris) ; après : rues de 1880 (bleu)
    rues = donnees.get('rues', [{'nom': v['nom'], 'lignes': v['lignes'], 'provisoire': True, 'gris': True}
                                 for v in donnees.get('voies', [])])
    for r in rues:
        couleur = (120, 120, 120) if r.get('gris') else (40, 80, 170)
        for ligne in r['lignes']:
            dessin.line([p(q) for q in ligne], fill=couleur, width=1 if r['provisoire'] else 2)
        ligne = max(r['lignes'], key=len)
        x, z = ligne[len(ligne) // 2]
        if r['nom']:
            dessin.text(p((x, z)), r['nom'], fill=couleur)
    im.save(chemin)


if __name__ == '__main__':
    sys.path.insert(0, ICI)
    import terrain  # noqa: E402
    import villes  # noqa: E402
    ville = villes.courante()
    brut, _ = terrain.charger(retouches=False)
    retouche, bilan = appliquer(brut, charger(villes.chemin(ville, '1880.json')))
    for regle, n in bilan.items():
        print(f'{regle} : {"+" if n > 0 else ""}{n}')
    print(f"{len(brut['batiments'])} bâtiments IGN → {len(retouche['batiments'])} après retouches")
    if '--plan' in sys.argv:
        dossier = sys.argv[sys.argv.index('--plan') + 1]
        os.makedirs(dossier, exist_ok=True)
        rl = brut['relief']
        ensemble = (rl['x0'], rl['z0'], rl['x0'] + (rl['nx'] - 1) * rl['pas'], rl['z0'] + (rl['nz'] - 1) * rl['pas'])
        for nom, d in [('avant', brut), ('apres', retouche)]:
            if ville['nom'] == villes.PAR_DEFAUT:
                plan(d, os.path.join(dossier, f'1880-rive-nord-{nom}.png'), (-1000, -420, 0, 80))
                plan(d, os.path.join(dossier, f'1880-fond-du-port-{nom}.png'), (-450, -250, 150, 200))
                plan(d, os.path.join(dossier, f'1880-bourse-{nom}.png'), (-100, -500, 350, -50), 2)
                plan(d, os.path.join(dossier, f'1880-j4-{nom}.png'), (-1300, -450, -800, 0))
                plan(d, os.path.join(dossier, f'1880-ensemble-{nom}.png'), (-1300, -650, 480, 650), 1)
            else:
                plan(d, os.path.join(dossier, f"{ville['nom']}-{nom}.png"), ensemble, 1)
        print(f'plans → {dossier}')
