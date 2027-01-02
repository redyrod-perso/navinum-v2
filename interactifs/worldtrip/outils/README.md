# Outils de WorldTrip

Scripts lancés à la main par le développeur, jamais par le jeu ni par la CI.

- `schema.js` : réécrit le `configSchema` de `public/navinum.json` depuis le catalogue des scènes, les formes et les
  apparences (`node outils/schema.js`) ; garde la déclaration `x-navinum.ressources` écrite par
  `bin/publier-ressources`.
- `blender/` : modèles du jeu, construits par script (Blender 5.2 en ligne de commande, `commun.py` partagé) :
  `marche.py`, `village.py`, `objets.py`, `compagnon.py` → `public/modeles/` (dans le build) ;
  `humains.py` (humains réalistes MakeHuman / MPFB, réglages `humains.json`, captures `mocap.py` et `mocap/cmu/`,
  #519 : installation et licences dans le README du jeu) → `ressources/modeles/` et `src/personnages.json` ;
  `immeubles_zinc.py` (#751) : façades et toits de zinc, appelé par `ville.py` ;
  `robe.py` (#728) : robe de 1880 et os de la jupe, appelé par `humains.py` (réglage `robe`) ;
  `paysage.py` (#859) : relief autour d'une ville, appelé par `ville.py` ;
  `marseille.py`, `bordeaux.py`, `nantes.py`, `la-rochelle.py`, `paris.py`, `lyon.py` et `strasbourg.py` → `ressources/` (modèles hors Git, terrains dans Git, ci-dessous) : sept lanceurs de `ville.py`, le
  constructeur commun des grandes scènes (#551) ; `port.py`, formes communes aux ports (#660). `ville.py` appelle les scripts des monuments faits à la main
  (`monuments/<script>.py`, #490).
- `ign/` : données des grandes scènes « Marseille vers 1880 » (#486) et, dans `ign/bordeaux/`, « Bordeaux vers 1880 »
  (#548), et dans `ign/nantes/`, « Nantes vers 1880 » (#658) ; ce qui change d'une ville à l'autre est décrit dans
  `ign/villes.py`.
- `portraits/portraits.mjs` : portraits des personnages du tutoriel (#581), rendus depuis leurs modèles 3D vers
  `public/images/portraits/` ; à relancer quand une apparence ou un modèle change ;
- `costumes/costumes.mjs` : captures des costumes de 1880 de la photo souvenir (#653), avec la tête d'avatars du catalogue,
  vers un dossier hors du dépôt ; modèles : `blender/costumes1880.py` ;
- `sons/photographe.mjs` : sons du bouchon et de la tirette (#655), par calcul → `src/sons/` ;
- `sons/cable.mjs` : son d'un funiculaire (#866), par calcul → `src/sons/` ;
- `photographe/photographe.mjs` : captures du photographe de 1880, de sa chambre en bois et de ses gestes (#654), vers un dossier
  hors du dépôt ; modèles : `blender/photographe.py` ;
- `mesure/parcours.mjs` : parcours de mesure fixe du rendu (#520), rejoué avant et après chaque changement ; pilote un
  Chrome lancé à part (commandes en tête du fichier), écrit les mesures en JSON et des captures. Les mesures de
  référence (`mesure/reference.json`) sont vérifiées par `tests/qualite.test.js` (budgets des crans).

## Marseille vers 1880 : régénérer les ressources (#487)

Les modèles de Marseille sont trop lourds pour le build et pour l'historique du dépôt public : ils vivent dans
`ressources/` (ignoré par Git) et sont publiés à part (#485, `docs/projet/kit-developpeur.md`, « Ressources lourdes
hors du build »). Les **terrains**, petits, sont publiés avec eux mais aussi **suivis par Git** (#794), pour les tests. Tout se régénère depuis les fichiers versionnés de `outils/ign/` :

| Fichier versionné | Rôle |
|---|---|
| `ign/vieux-port.json` | extrait IGN (bâtiments, bassin, quais, relief au pas de 10 m), 1,2 Mo |
| `ign/quartiers.json` | limites des trois quartiers (polygones, coordonnées du jeu) |
| `ign/marche.json` | obstacles du quai des Belges, des halles de Noailles et du mobilier de rue : étals, criée, piles, tonneaux, charrettes, réverbères, bornes, poteaux des plaques, piliers et étals des halles (écrit par `marseille.py`, #491) |
| `ign/bateaux.json` | emprises des barques et voiliers posés (`[x, z, cap, longueur, largeur]`, écrit par `marseille.py`) : `tests/ferry.test.js` vérifie que la route du ferry-boat les évite (#516) |
| `ign/voies.json` | rues nommées d'aujourd'hui (BD TOPO, `voie_nommee`), tracés simplifiés, 65 ko |
| `ign/1880.json` | retouches de 1880 : seule source des écarts à l'IGN (#489, ci-dessous) |
| `ign/halles.py` | halles de Noailles (`HALLES` : centre, angle, taille, toit, étals), lues par `marseille.py` et `carte.py` (#512) |

Depuis `interactifs/worldtrip` :

```bash
# 1. (rarement) Extrait IGN : quelques minutes, réseau (Géoplateforme, data.geopf.fr), Python 3 + Pillow
python3 outils/ign/extraire.py
#    (rarement) rues nommées seules, sans toucher à l'extrait : python3 outils/ign/extraire.py --voies

# 2. Modèles et terrains : 80 s environ (dont l'occlusion ambiante cuite par Cycles, #520), sans réseau
blender -b -P outils/blender/marseille.py
#    Plus vite, les deux versions en même temps, puis les terrains :
#    blender -b -P outils/blender/marseille.py -- --detaille & blender -b -P outils/blender/marseille.py -- --allege & wait
#    python3 outils/ign/terrain.py
#   → ressources/modeles/marseille-q{1,2,3}.glb          détaillés
#     ressources/modeles/marseille-q{1,2,3}-allege.glb   allégés (silhouettes au loin)
#     ressources/terrains/marseille-q{1,2,3}.bin         relief et obstacles (outils/ign/terrain.py)
#     outils/ign/marche.json                             (inchangé si rien n'a bougé ; lit plan.json et
#                                                        plaques.json : rien n'est posé sur un point du plan)
#     outils/ign/bateaux.json                            (bateaux posés ; aucun sur la route du ferry-boat)

# Cases du sol dessinées autrement que la règle du jeu (#814) : à refaire après chaque reconstruction du terrain, 1 s
node outils/relief.mjs [ville…]            # → src/scenes/relief.json (versionné) ; --bilan : l'écart, sans rien écrire

# Terrains seuls, sans Blender (même résultat que l'étape 2 pour les .bin)
python3 outils/ign/terrain.py

# Plan de la mini-carte et plaques de rue (#492) : 2 s, Python 3 + Pillow
python3 outils/ign/carte.py
#   → ressources/images/marseille-carte.webp   plan vu du dessus, halles comprises (hors Git, publié avec les ressources)
#     src/scenes/marseille/plaques.json         plaques de rue des carrefours (versionné)

# Bilan des retouches de 1880 (et, avec --plan, plans avant / après en PNG, hors du dépôt)
python3 outils/ign/retouches.py [--plan /tmp/plans-1880]

# 3. Publication (depuis la racine du dépôt) : copie locale dans public/ressources/, manifestes mis à jour
cd ../.. && bin/publier-ressources interactifs/worldtrip
#    (refus si un fichier du manifeste manque dans ressources/ : récupérez-le, voir docs/projet/kit-developpeur.md)
#    puis : montez la version du jeu, npm run build, commitez les deux navinum.json et les terrains changés
#    (`git status` les montre ; les modèles et les images, jamais)
```

Les mêmes entrées donnent les mêmes octets (graine fixe, export glTF et compression déterministes) : publier deux
fois sans rien changer ne crée aucun nouveau fichier. Après un changement de `quartiers.json`, mettez aussi à jour
`quartiers` du plan de la scène (`tests/terrain.test.js` vérifie qu'ils concordent avec la déclaration du manifeste).

- **Compression** : `blender/quantifier.py` (`KHR_mesh_quantization`, lisible sans wasm ; la CSP interdit Draco).
- **Format du terrain** : en tête d'`ign/terrain.py` ; lu par `lireTerrain()` de `src/logique/terrain.js`. Le petit
  extrait des tests se régénère par `python3 outils/ign/terrain.py --fixture` (`tests/fixtures/terrain-essai.*`).
- **Retouches de 1880** (#489) : `ign/1880.json` est la **seule** source des écarts à l'IGN d'aujourd'hui ; on ne
  retouche jamais à la main dans Blender. `terrain.charger()` l'applique par `ign/retouches.py` : modèles et terrains
  en tiennent compte tous deux. Règles : `retirer` (bâtiments ôtés selon une zone, le bassin, la distance à l'eau, une
  hauteur maximale ou minimale ; `garder` épargne églises, monuments et les bâtiments qui contiennent un point donné,
  comme l'hôtel de ville), `pontons`, `relief` (#512 : points du relief d'une zone relevés à `sol_min` ou abaissés à `sol_max` (#862, cour plate dans une pente), hors du bassin,
  là où un creux d'aujourd'hui serait pris pour de l'eau, comme au nord du quai des Belges ; #522 : derrière la
  Bourse, ouest du Panier, abords du bassin de carénage et quatre petits creux ; `tests/creux.test.js` vérifie qu'il
  ne reste aucun creux sous le niveau de la mer hors du bord du bassin), `tissus` (quartier redessiné : îlots de maisons tirés à graine fixe le long
  d'une façade, avec rues, traverses et places laissées vides ; une parcelle qui touche un bâtiment gardé ou l'eau est
  abandonnée), `ajouter` (bâtiments dessinés un à un) et `rues` (noms de 1880 des rues d'aujourd'hui de
  `ign/voies.json` ; une rue non listée n'a pas de nom en 1880, un morceau qui passe sous une maison ajoutée
  disparaît ; résultat dans `rues` de l'extrait retouché, pour la mini-carte et les plaques de rue de #492) et
  `monuments` (#490 : bâtiments IGN de l'emprise retirés, `pieces` et `murs` devenus obstacles ; chaque monument est
  dessiné par `blender/monuments/<script>.py`, formes et textures partagées dans `blender/monuments/formes.py` ;
  un monument « lointain », hors de la zone comme Notre-Dame-de-la-Garde, va dans `ressources/modeles/marseille-lointain.glb` ;
  #553 : `reparti` range un monument étendu case par case, `pont` lui fait dessiner un pont de `ponts`, et
  `blender/monuments/ordonnance.py` partage l'architecture classique : ordres, frontons, balustrades, croisées, toits à
  la française, statues) ; #554 : `silhouette` range la version allégée du monument dans
  `ressources/modeles/<ville>-lointain.glb`, que le jeu montre quand le vrai se perd dans la brume, et
  `blender/monuments/gothique.py` partage l'architecture gothique : baies, roses, contreforts, pinacles, gâbles, flèches,
  arcs-boutants). Chaque règle a sa
  `raison` et ses `sources`, citées dans `LICENCE-GRAPHISMES.md` ; `provisoire` marque un tracé à valider par le
  musée. Format complet en tête de `ign/retouches.py` ; vérifié par `tests/retouches-1880.test.js`. Après un
  changement : étapes 2 et 3 ci-dessus.
- **Crédits** : « Source : IGN, BD TOPO, RGE ALTI, BD ORTHO, Licence Ouverte Etalab 2.0 » (`LICENCE-GRAPHISMES.md`), avec
  la **date des données**, demandée par la licence (#614). À refaire après chaque nouvel extrait, dans `credits` du manifeste :
  - BD TOPO : édition écrite dans le titre des couches `BDTOPO_V3` du catalogue du service
    (`https://data.geopf.fr/wfs/ows?SERVICE=WFS&REQUEST=GetCapabilities`). Extraits du 17/12/2026 (Marseille) et du 22/12/2026
    (Bordeaux) : édition du **15 septembre 2026**, vérifiée le 24/12 (tous leurs bâtiments s'y retrouvent à l'identique) ;
  - BD ORTHO : `date_vol` de la couche `ORTHOIMAGERY.ORTHOPHOTOS.GRAPHE-MOSAIQUAGE:graphe_bdortho`. Marseille : 24 juin 2023 et
    16 avril 2026 ; Bordeaux : 10 et 11 mai 2024 ; Nantes (extrait du 26/12/2026) : 15 mai 2025 ;
    La Rochelle (extrait du 27/12/2026) : 25 juillet 2024 ; Paris (extrait du 28/12/2026) : 22 et 27 août 2024 ;
  - RGE ALTI : le service ne donne **aucune date** pour ces zones ; le crédit porte le mois de l'extraction.

## Bordeaux vers 1880, et une ville de plus (#551)

Même chaîne, avec le nom de la ville (sans nom : Marseille). Les scripts ne contiennent rien de propre à une ville : sa
zone, son origine, son eau, ses façades et ses bateaux sont dans `ign/villes.py`, le reste dans ses fichiers.

| Fichier versionné de `ign/bordeaux/` | Rôle |
|---|---|
| `quartiers.json` | écrit à la main : `contour` (ce qui est construit et où l'on marche), polygone et plan d'`eau` de chaque quartier |
| `1880.json` | écrit à la main : retouches et `ponts` (format : `ign/retouches.py`) ; depuis #552, rives, cales, sols, arbres, rails et passerelle ; `rues` (#556) : noms de 1880, chacun avec les `sources` où il se lit, `nom` nul pour une voie laissée sans nom (#584), et voies `absentes` ; `abris` (#584) : tentes et baraques des quais |
| `extrait.json` | extrait IGN (1,3 Mo) : bâtiments du contour et de 60 m autour, au décimètre, avec leur `annee` de construction quand les fichiers fonciers la donnent (utile pour ôter ce qui est postérieur à 1880) ; la Garonne en un seul polygone ; relief |
| `voies.json` | rues nommées d'aujourd'hui (BD TOPO) dans le contour |
| `marche.json`, `bateaux.json` | obstacles du mobilier des quais et bateaux posés (`amarres` : navires à quai, #552), écrits par `bordeaux.py` |

```bash
python3 outils/ign/extraire.py bordeaux            # rarement : 3 à 4 min, réseau (le relief accepte 5 requêtes par seconde)
blender -b -P outils/blender/bordeaux.py -- --detaille & blender -b -P outils/blender/bordeaux.py -- --allege & wait   # 1 min
python3 outils/ign/terrain.py bordeaux
python3 outils/ign/carte.py bordeaux               # 2 s : mini-carte et plaques.json (`--plaques` : les plaques seules, l'image ne change pas) ; AVANT Blender si les rues ou les rails changent (poteaux)
python3 outils/ign/retouches.py bordeaux --plan /tmp/plans-bordeaux   # bilan, plans avant / après
node outils/mesure/parcours.mjs --scene bordeaux --angle gl --sortie /tmp/mesures/bordeaux
```

Ce que la chaîne sait faire de plus que pour Marseille, réglé par les données :

- **Contour** : la ville est grande, on n'en garde qu'un contour. Les bâtiments dont le centre est dehors sont ôtés, le
  sol s'arrête là, une bande invisible (plus basse que le sol : la caméra l'ignore) arrête le personnage.
- **Fleuve** (`niveau_eau`, `berges`) : les altitudes sont comptées depuis l'eau (2,2 m NGF pour la Garonne dans le RGE
  ALTI) et le haut du quai, 3 à 4 m au-dessus, est prolongé d'une case de relief au-dessus de l'eau ; sans cela, la grille de
  10 m fait descendre le quai en pente. Le sol est coupé au droit du mur (`bord_de_quai()` de `ville.py`).
- **Ponts** (`ponts` de `1880.json`) : axe, largeur, profil du tablier, nombre d'arches. Le relief est relevé sous le
  tablier (on y marche, le jeu n'a rien à savoir), les parapets sont des obstacles, le bord des quais s'ouvre dessous.
- **Reconstitution** (#552, tout dans `1880.json`, format en tête de `ign/retouches.py`) : `rives` (bord redessiné),
  `cales` (rive en pente ; ailleurs, mur vertical), `remplacer` et `annee_min` (immeuble récent ramené à la hauteur de ses
  voisins d'alors), `sols`, `arbres`, `rails`, pont `decor` (dessiné, hors du contour). Le lanceur de la ville dessine ce
  qui n'est qu'à elle : `lancer(habiller, amarres)`, où `habiller(lots, obstacles, detail)` pose le mobilier et `amarres`
  donne les navires à quai, dont les barques tirées au sort s'écartent.
- **Tentes et baraques** (`abris` de `1880.json`) : recopiez chacune dans **`toits`** de `src/scenes/<ville>/plan.json`,
  `{ id, x, z, bas, haut }` (hauteurs du bord et du faîte, en m depuis le sol, celles du dessin). Le terrain n'en garde qu'un bloc
  droit : sans `toits`, la caméra bute au bord de la toile contre un mur invisible. `tests/murs.test.js` échoue si l'une manque.

**Collectes d'une ville nouvelle** (#673) : pour chaque étape « rapporte un objet », remplir `ouChercher` si le texte de la mission dit
déjà où est l'objet (emplacement voisin, à 15 m au plus), sinon laisser vide et ajouter l'étape, avec sa raison, à la liste de
`JeuWorldTripMissionsTest::testLEndroitOuChercherEstPresDeLObjet`. Puis demander « Où aller ? » à Lou avant et après le ramassage.

**Recette de la caméra dans une ville nouvelle** (les murs, réverbères, étals et piles sont réglés par le code commun) : depuis le
départ, courir jusqu'à chaque sorte d'objet (tente, pile, étal, grue, coin d'immeuble), buter dedans, le longer, puis tourner la
caméra autour. Elle ne doit ni bondir vers le personnage, ni se rapprocher quand rien de visible ne la gêne.
Regarder aussi le **tour de drone de l'arrivée** en entier, puis **chaque véhicule** d'un bout à l'autre (#670) :
`tests/drone-villes.test.js` les vérifie sur les vrais obstacles, sans rien à ajouter pour une ville nouvelle. S'il échoue au départ,
déplacer le point de départ vers une place dégagée (7 m libres autour).
- **Haut de quai** (`combler()` de `terrain.py`, #552) : au bord, le relief de l'IGN mêle l'eau et la terre. Un point à terre
  au niveau de l'eau est comblé (le sol manquait), un point du bord est relevé à la hauteur de l'intérieur.
- **Couleur de l'eau** : `couleur_eau` de `ign/villes.py` dans les modèles, `couleurs.eau` et `eauPropre` du plan dans le jeu.
- **Bateaux** : écart entre les barques, nombre de voiliers, zone de mouillage, cap le long de la rive.

**Trois niveaux dans une ville** (#760) : départs dans `niveaux` du plan, quartiers et missions du niveau `troisieme`, `noms` et `durees` dans `fiches.js`, puis cocher le
niveau dans l'étape. Voir « Trois niveaux, un départ par niveau » dans le README du jeu.

**Recette d'une ville : sans revenir sur ses pas** (#759). Suivre la flèche d'une mission à l'autre et noter les monuments découverts en route (à 30 m). Un monument manqué fait revenir de plus de
100 m : l'écrire dans `enChemin` de la mission suivante. Descendre du véhicule à chaque arrêt : la ligne « À faire » mène au but, pas à l'arrêt qu'on vient de quitter.

**Recette d'une ville : le premier personnage se voit** (#848). À la prise en main, le personnage de la première mission est à l'écran, en portrait (390 × 844) et en paysage (844 × 390) : régler
l'`angle` du départ dans `plan.json`, et regarder. La boussole ne suffit pas.

**Recette d'une ville : « tout près » est vrai** (#848). Quand un indice dit qu'un objet est près d'un personnage, l'objet est à moins de 15 m de lui et rien ne se met entre les deux :
ni grille, ni étal, ni mur. Sinon, déplacer le personnage plutôt que l'objet, souvent posé sur un meuble du modèle 3D, et le tourner vers le joueur qui arrive. La consigne nomme un repère qu'on voit
sur place (« près de sa caisse de livres »), pas le quartier où l'on est déjà. `tests/indices-pres.test.js` lit les indices de toutes les villes, sans rien à ajouter.

**Une ville de plus** : une entrée dans `ign/villes.py`, `quartiers.json` et `1880.json` à la main dans
`ign/<ville>/`, un lanceur `blender/<ville>.py` (copie de `bordeaux.py`), `src/scenes/<ville>/plan.json` avec
`"enPreparation": true` (la scène s'ouvre par `?scene=<ville>` sans être proposée dans l'admin) et une ligne dans
`src/scenes/index.js`. **Les pieds sur le sol** (#814) : une fois les modèles construits, `node outils/relief.mjs <ville>` ; `tests/relief.test.js` échoue
tant que ce n'est pas fait, et vérifie chaque emplacement, lieu et départ. Après toute retouche des scripts communs, reconstruisez **Marseille** : ses fichiers doivent
rester identiques à l'octet près.

**Recette d'une ville : véhicule proposé** (#830). Donner à chaque arrêt `jusqua`, et au véhicule `court`. À chaque niveau, suivre les missions à plus de 500 m : Lou dit la direction, l'arrêt où
descendre et les mètres en moins ; vérifier qu'ils sont ceux du choix du conducteur et du trajet, puis que la flèche reprend vers le vrai but à la descente. La liste des missions
concernées est dans `tests/tramway-propose.test.js`, à compléter pour la ville.

**Recette d'une ville : guidage, Lou et arrivée** (#828). Courir (et super courir) vers trois buts sans suivre la flèche au degré près, un départ de chaque côté : aucun chevron opposé
à la boussole, ni quand le but est droit devant ; aucun à pied. Suivre Lou dans des rues qui tournent : sa bulle s'efface quand son côté n'est plus le bon. À l'arrivée : écran dégagé pendant
le tour, puis les blocs en fondu ; un toucher les montre aussitôt sans rien ouvrir. `tests/imparfait-villes.test.js` prend toute ville nouvelle qui a des missions.

**Recette d'une ville : les pieds sur le sol.** Poser le personnage sur chaque emplacement, lieu et départ, caméra basse : les chaussures se voient. Dans une
case du relief dont les deux diagonales ont la même pente, le jeu et le modèle peuvent s'écarter de 10 à 50 cm. Déplacer l'emplacement de quelques mètres.
Le test « aucun personnage les pieds dans le sol » de `tests/paris.test.js` les trouve : le reprendre pour toute nouvelle ville.

## Images de la fiche d'une ville (#724)

`NAVINUM_URL=http://localhost:8002 node outils/vues/prendre.mjs <scène> [--vue <nom>] [--sortie <dossier>]` ouvre le vrai jeu, cache les boutons et
prend chaque vue de `outils/vues/<scène>.json`, couchée (1 600 × 1 000) et debout (1 000 × 1 600). Le jeu de données et les ressources de la ville doivent être
chargés, et les paquets de `tests/parties` installés. Le format du fichier est en tête du script. Regarder chaque image avant de la convertir : personne coupé, tour entière ;
`attente` (s) laisse un passant s'éloigner.
`bord` : `{ "de", "vers", "secondes" }` montre le véhicule de la ville arrêté à cet instant de sa traversée (Paris).
`lueurs` : `true` allume toutes les lumières de la ville, comme pendant la photo. `habitant` : `{ "nom", "x", "z", "angle" }` déplace un habitant le temps de la vue (Lyon, #869).

## Nantes vers 1880 : une eau que l'IGN n'a plus (#659)

Mêmes fichiers et mêmes commandes que Bordeaux, avec `nantes` (dossier `ign/nantes/`, lanceur `blender/nantes.py`).
La Loire y passait au milieu de la ville ; ses bras et le bas de l'Erdre, comblés de 1926
à 1946, manquent à la BD TOPO. Ce que la chaîne a appris, utile à toute ville dont l'eau a changé :

- **Rouvrir un bras** : une règle `rives` dont la `trace` remonte le bras par une rive et revient par l'autre. Posez un point de la
  trace là où elle passe le `contour` : une arête à cheval sur lui n'a ni mur ni bord qui arrête (`tests/nantes.test.js`).
- **Une île** : règle `iles` (`trace` : son tour). Le bassin reste un seul polygone, relié à l'île par une fente sans largeur. Dans un
  script, parcourez le bord de l'eau par `retouches.aretes(bassin)`, jamais par les points du bassin : la fente n'est pas une rive.
- **Bâtiments sur l'eau** : `retirer` avec `touche_bassin` (l'emprise mord sur l'eau, même si son centre est à terre).
- **`bras_etroits`** (`ign/villes.py`) : affine toutes les cases que coupe le bord de l'eau (un bras de 20 m ou la pointe d'une île passe
  entre deux points du relief), et garde le sol à sa hauteur au pied des ponts courts.

Avec la reconstitution (#660) :

- **`sans_annee`** (`retirer`, `remplacer`) : bâtiments que l'IGN ne date pas (la moitié, à Nantes). Sans cette règle, tours et hôpitaux
  restent à leur hauteur d'aujourd'hui. Avec elle, épargnez les monuments (`garder` : natures et points).
- **`ferme`** (`ponts`) : barrière de bois à tant de mètres de `de` ; on voit le pont, on ne passe pas.
- **`blender/port.py`** : `Rive` (places le long d'un quai), trois-mâts, gabare, toits, `abris(lots, obstacles, formes)`. À importer après
  `villes.choisir()`. Une forme d'`abris` propre à la ville (la petite gare de Nantes) reste dans son lanceur.
- **Rails sur un quai étroit** : comptez 1,6 m de part et d'autre de l'axe, et vérifiez les coins des parapets, qui avancent sur le quai
  quand le pont est de biais (`tests/nantes.test.js`, « voie libre »).

Avec les monuments (#661) :

- **Rangée de maisons** (`monuments/ile_feydeau.py`) : une pièce par maison, façade principale entre ses deux premiers sommets. Le script
  dessine une façade sur chaque côté sans voisin : seules les emprises changent d'une rue à l'autre.
- **Partie d'un bâtiment ajoutée après 1880** : arrêtez la pièce `corps` au décrochement de l'emprise IGN, et laissez la zone `retirer`
  couvrir tout le bâtiment d'aujourd'hui.
- **Cale autour d'une pointe** : `cales` suit le bord le plus court de `de` à `a`, pointe comprise. Relevez d'abord les creux du terrain
  d'aujourd'hui par une règle `relief`, sinon la place voisine descend avec elle.

Avec le château et la cathédrale (#664) :

- **Enceinte fermée** : tours et courtines en pièces qui se recouvrent un peu, les brèches en `murs`. Un test remplit la cour de proche en proche : il
  échoue dès qu'une fente laisse passer le personnage.
- **Douves recreusées depuis** : relevez-les par `relief` (`sol_min`), et colorez l'herbe par `sols`. Un pont dormant devient une chaussée relevée de même,
  sur 14 m de large au moins (le relief est au pas de 10 m) ; prolongez-la sous la porte, sinon le sol replonge devant elle.
- **Chantier** (`formes.echafaudage`) : comptez l'échafaudage dans l'emprise de la pièce, sinon on marche au travers. Une palissade (`murs`) évite de rendre
  solides une à une les cordes et les perches.
- **Juger un monument** : les rendus du `.glb` dans Blender, au soleil, montrent mieux que le jeu une façade ou une bande de mâchicoulis.

Avec Graslin, la place Royale, le passage et l'escalier (#665) :

- **Escalier ou galerie où l'on marche** (`rampes`) : le relief au pas de 10 m ne sait faire ni un palier ni une volée étroite. Donnez l'axe, la
  largeur et le `profil` ([[m, altitude], …]), nommez le `monument` qui la dessine (`blender/monuments/rampes.py` : marches, murets), et
  **recopiez-la dans `rampes` du plan** : le jeu suit ce profil exact. La chaîne abaisse le relief dessous et pose les garde-corps. Les
  deux bouts doivent rejoindre le sol voisin. Si le relief perce au pied d'une volée raide, augmentez `creux`.
- **Comptez les marches avant de retoucher le relief** : 122 marches de 16 cm font 19,5 m, juste le dénivelé de l'IGN à Sainte-Anne.
- **Passage à travers un îlot** : ôtez les bâtiments traversés, redonnez-les en `pieces` de part et d'autre de la galerie. Les verrières
  sont souvent des bâtiments à part dans la BD TOPO : elles donnent l'axe et les largeurs.
- **Façades ordonnancées** (`blender/monuments/immeubles.py`) : une pièce par immeuble, `facades` : les côtés qui donnent sur une rue.

Avec les rues (#663) :

- **Classer toutes les voies** : chaque nom de `voies.json` va dans `noms` ou dans `absentes`, un test refuse un oubli. Cherchez d'abord un livre
  local sur les noms de rues, avec sa table des noms anciens : à Nantes, un seul ouvrage de 1906 en règle les trois quarts. Repérez dans ses
  notices les changements datés **après** 1880 : le nom donné en titre n'est alors pas le bon.
- **Rond-point d'aujourd'hui** : la `zone` d'un nom ne garde qu'un côté de l'anneau. Vérifiez que les carrefours voisins ont gardé leur plaque.

## La Rochelle vers 1880 : deux hauteurs d'eau, et la mer à l'horizon (#717)

Mêmes fichiers et mêmes commandes, avec `la-rochelle`. Règles nouvelles de `1880.json` (format en tête de `ign/retouches.py`) :

- **`nappes`** : eau retenue plus haut que la mer (bassin à flot, écluse, canal). Murs de quai, bord qui arrête, écume et mini-carte suivent. Laissez une
  bande de terre de 10 m entre une nappe et la mer, sinon le relief (pas de 10 m) n'a plus de quai où passer. Là où l'une tombe dans l'autre : `chutes` (Strasbourg, ci-dessous).
- **`vases`** : fond découvert à marée basse, au large du quai. **`niveau_eau`** (`ign/villes.py`) se compte alors depuis la basse mer.
- **`terres`** : ce qui entoure la ville jusque dans la brume. Prenez le même tracé que `rives` et `contour`, point par point : un écart fait un trou.
  Le plan d'`eau` du quartier du port doit dépasser la brume (1 800 m).
- **`pointes`** (`ign/villes.py`) : un bout de quai plus étroit que la maille du relief est prolongé, sinon il plonge dans l'eau.
- **`bateaux: None`** : aucun bateau tiré au sort (port à sec).
- **Mur au bord de la vase** : coupé au ras du sol et en panneaux de 5 m ; enfoui d'un seul tenant, il noircit à la cuisson de l'occlusion.

Avec la ville de 1880 (#718) :

- **Rempart ou fossé au loin** : une règle `terres` de plus, en bande (`hauteur` 11,5 m pour le talus, 0,3 m au-dessus du sol voisin pour l'eau d'un
  fossé). Gardez-la hors du `contour`.
- **Canal qui sort de la scène** : une seule `nappe`, plus longue que le `contour` ; les `terres` voisines suivent ses rives point par point.
- **Contour plus petit que la ville** : des maisons sans détail au-delà (`ville_au_loin()` du lanceur, lot `-loin`, sans occlusion) évitent une ville
  coupée net vue du drone. Assombrissez leurs couleurs : sans occlusion, elles paraissent plus claires que les vraies.
- **Mur en ruine** (`monuments/rempart_du_gabut.py`) : hauteurs, brèches et tas de pierres viennent des `murs` et `pieces` des données.
- **Avant de dessiner un bâtiment disparu**, cherchez ce qu'il en reste dans l'extrait : le clocher de Saint-Jean y est encore et place toute l'église.

Avec la tour Saint-Nicolas (#719), **le niveau de détail d'un monument qu'on voit de près**. À reprendre pour les monuments suivants, ici et ailleurs (#707) :

| | Règle | Tour Saint-Nicolas |
|---|---|---|
| Triangles, détaillé | 12 000 au plus | 8 323 |
| Triangles, allégé | 1 500 au plus | 1 127 |
| Poids ajouté au quartier | 0,8 Mo au plus | 0,65 Mo |
| Matières (appels de rendu) | 2 : une pierre et `couleurs` | 2 |

- **Modelé** : tout ce qui change la silhouette ou porte une ombre à plus de 10 cm. Tourelles, fruit du pied, cordon, corbeaux un à un, toits, baies
  creusées de 40 cm (tableaux et fond), marches, porte.
- **En texture** : joints et blocs de pierre, un motif de 3 m (`dessin_calcaire`), sans bloc qui tranche : l'œil le retrouve tous les 3 m.
- **En couleur des sommets** : la patine (taches, coulures sous les saillies, pied humide). `a.ajouter` accepte une couleur par sommet (liste), et
  une rangée de sommets tous les 1,5 à 2 m suffit. C'est elle qui cache la répétition du motif, sans image de plus.
- **`monuments/pierre_usee.py`** fait tout cela pour une tour ou une enceinte : `contour`, `Murs` (`baie`), `cordon`, `consoles`, `Patine`.
- **Version allégée** : même plan et mêmes hauteurs, tourelles à pans de 30°, corbeaux en `bandeau`, couleur multipliée par `MOYENNE` (la clarté du
  motif). Gardez une rangée de sommets à 1,5 m de chaque saillie : sinon son ombre cuite s'étale sur tout le mur. Un test compare l'étendue des deux
  versions (moins de 60 cm d'écart).
- **Face sans texture à côté d'un mur texturé** : `patine.unie()`, sinon elle paraît trop claire.
- **Monument où l'on passe dessous** (#720, `grosse_horloge.py`) : `pieces` ne compte que les piles ; `voutes` ({ id, emprise, dessous, hauteur }, hauteurs
  depuis le sol) dit où est la pierre au-dessus du passage, en trois à cinq bandes sous un arc. La caméra s'arrête dessous, les personnages passent.
- **Haut de tour ouvert** : `couronne` ; **petit volume accolé** : `volume` ; **flèche** : `Murs` sur un octogone, avec un `fruit` négatif vers le haut.
- **Moulure ou sculpture en `couleurs`** sur un mur texturé : ombre de 0,75 à 0,85, sinon elle paraît blanche au soleil.
- **Façade classique ou Renaissance** (#721, `monuments/facades.py`) : `vers` donne la face tournée vers un point ; `Mur.etage` perce des baies `B(u, demi,
  bas, haut, arc, fond, creux)` (`fond` vide : on voit au travers), puis `bandeau`, `corniche`, `cadre`, `fronton`, `pilastre`, `lucarne`, `figure`.
  Trois matières au plus : `calcaire`, `croisee` (fenêtres à petits bois), `ardoise`, et `couleurs`.
- **Arcade où l'on marche** : une `piece` par pile ou colonne, une `voute` pour le plafond. Dessinez aussi le **dos** du mur, écoinçons compris : dans la
  galerie, la caméra est plus haut que les chapiteaux et verrait l'intérieur du mur.
- **Rue à arcades** (#722, `ign/galeries.py`) : dans `monuments`, `script: galerie_arcades`, `reparti: true` et `galerie` { rue (nom d'aujourd'hui), cotes,
  zone?, profondeur, travee, creux? }, sans `retirer` ni `pieces` : maisons, piliers et voûtes sont calculés sur l'extrait de l'IGN. `creux: true` : décor
  seulement (0,7 m). Un monument à arcades au milieu de la rue ouvre ses bouts (`bouts: false` du `repere` de la Bourse), sinon ses murs coupent la galerie.
- **Port à sec sur la mini-carte** (#722) : `carte.py` peint les `vases` en brun et le chenal en eau ; rien à écrire de plus.
- **Port à sec habité** (#723, `blender/port.py`) : `echouer(lots, places, fond, detail)` couche des voiliers de pêche sur un fond (`fond_de_vase`), fondus dans
  les lots ; `ecrire_bateaux()` écrit leurs emprises dans `bateaux.json` pour les tests ; `pile_de_bois`, `filet`. Navire à flot dans une nappe :
  `lots.poser(nom, …, x, hauteur de la nappe, z, cap)`, puis `amarres` du plan. Une ville avec `vases` a une matière `vase` ; plus lisse que 0,6, elle passe
  pour de l'eau.
- **Soleil d'une ville** : vérifiez que sa direction existe à cette latitude (déclinaison de 23,44° au plus, test « matin rasant »).
- **Où vont les triangles** : colonnes, balustres et petites statues d'abord. Sept pans et peu d'anneaux suffisent ; une `figure` à plus de 5 m du sol
  prend le quart d'une statue vue de près.
- **Avant de dessiner** : une photo de chaque côté (Wikimedia Commons), et l'emprise de l'IGN pour savoir quelle tourelle est laquelle.

**Relever un tracé sur une carte ancienne** : la carte de l'état-major est décalée de 22 m en médiane, 47 m au plus. Relevez des angles de rues et de
façades encore debout sur les deux (47 à Nantes), déplacez chaque point du tracé selon ses voisins, et mesurez l'écart en retirant
tour à tour chaque point du calage : 12 m en médiane, 20 m pour neuf points sur dix. Contrôlez sur la photographie de 1950-1965
(couche `ORTHOIMAGERY.ORTHOPHOTOS.1950-1965`) : un bras comblé s'y lit encore (rangées d'arbres, terrains vagues).

## Paris, juillet 1880 : un fleuve, deux hauteurs de quai, un quartier à 4 km (#750)

Mêmes fichiers et mêmes commandes, avec `paris`. Ce que les scripts communs savent faire de plus (les quatre autres villes sont identiques à l'octet
près) :

- **`ports`** (`1880.json`) : quai bas au bord du fleuve, qui descend depuis la rue le long du mur (format en tête de `ign/retouches.py`). Le script
  ouvre le bord du quai sur les 7 premiers mètres, borde l'eau et dessine la rampe. Deux choses à faire à la main : une règle `rives` qui ramène l'eau
  au pied du mur, et la même rampe dans `rampes` de `plan.json` (un test compare les deux).
- **`decor`** (`quartiers.json`) : zones hors du `contour` dont les bâtiments sont dessinés sans détail ni obstacle. Pour une rive qu'on voit sans y aller.
- **`photo`** (`ign/villes.py`) : largeur de la photo aérienne qui donne la couleur des toits ; à baisser pour une ville très large.
- **Îles du fleuve** : `extraire.py` lit l'altitude des îles (trous de la surface d'eau). Avant, une île était à 0 m, comme l'eau.
- **`quartier`** d'une règle `terres` : le quartier dont le modèle la porte.
- **Terrain en version 2** : un polygone à plus de 3 276 m de l'origine ne tenait pas dans le format. Le script passe seul en version 2 (points comptés
  depuis le milieu du quartier) ; plus près, il écrit toujours la version 1.

Avec la ville de 1880 (#751) :

- **Immeubles à toit de zinc** : `'immeubles': 'zinc'` dans `ign/villes.py` (`blender/immeubles_zinc.py`). Une seule texture porte boutiques, cinq étages et
  comble : un quadrilatère par mur et par bande, une matière de moins que les villes à tuiles. L'emprise passe d'abord par une simplification de 60 cm.
- **Pont à `style`** (`pierre` ou `fer`) : les arches se partagent la partie au-dessus de l'eau. Le nombre d'arches est donc juste même si `de` et `a`
  débordent sur les quais. Avec `decor: true` et `arches`, le même dessin sert aux ponts qu'on voit sans y aller.
- **`horizon`** : îlots tirés au sort au-delà du décor. Sans eux, le drone voit la ville s'arrêter sur un aplat.
- **`remplacer` et les monuments** : l'IGN date un vieux bâtiment de ses derniers travaux (Louvre : 1993, tribunal de commerce : 2003). Listez-les dans
  `garder.points`, sinon ils sont rabotés.

Avec Notre-Dame (#752) :

- **Une cathédrale en deux matières** (`monuments/notre_dame.py`) : roses, meneaux et balustrades en géométrie, sans texture à eux. Une rose de 13 m coûte
  environ 270 triangles et reste nette de près ; Saint-André, à Bordeaux, a neuf matières, donc plus d'appels de rendu.
- **Patine sans toucher au dessin** : un atelier enveloppe (`Usee`) teinte chaque sommet au passage. Les fonctions de `gothique.py` et `formes.py` servent telles quelles.
- **Hauteurs relevées sur une photo de face** : prenez une hauteur publiée (tours, 69 m) comme échelle, puis lisez chaque étage en pixels.
- **Compter les triangles par fonction** avant de rendre : l'essentiel est toujours dans ce qui se répète (statues, colonnes, fenêtres).

Avec le palais de Justice et le Pont Neuf (#753) :

- **Un grand ensemble aile par aile** (`monuments/palais_de_justice.py`) : chaque pièce de `1880.json` est un rectangle `[p, q, q', p']` dont p → q est la
  façade ; le script ne garde que le style de chaque aile. Déplacer une aile ne touche que les données. Faites se chevaucher les ailes aux angles : un
  vide de 50 cm suffit pour entrer dans une cour fermée (un test le vérifie).
- **`refuges` et `consoles`** d'un pont de pierre : demi-lunes où l'on entre au-dessus des piles (`t` : l'axe de chaque pile, vérifié par un test), têtes sculptées
  sous la corniche. Absents, le pont est dessiné comme avant.
- **La matière `taille` des colonnes** (`ordonnance.py`) doit être dans `TEXTURES`, ou ramenée à celle du monument (classe `Patine`) : sinon Blender s'arrête à la fin.
- **Mobilier répété** : un pot de fleurs sans dessous ni couvercle caché coûte moitié moins, et il y en a des centaines.

Avec la rive droite (#754) :

- **`monuments/repere.py`** : base des monuments posés dans leur propre repère (`repere` de `1880.json` : `centre` et `axe`), avec la pierre claire (`Pierre`), les baies
  plates des faces qu'on ne voit pas de près (`vitre`, deux triangles) et les perches (`perche`, six triangles). À reprendre pour un nouveau monument.
- **Une façade trop sombre** : l'ombre est cuite aux sommets ; sur un grand mur d'un seul tenant, l'ombre des angles s'étale partout. Coupez le mur en trois bandes.
- **Tas répétés** : la boîte de `Pieces` a deux côtés par face et un dessous (24 triangles) ; pour un bloc plein posé au sol, dix suffisent (`tas_de_blocs`).
- **Horizon** : rangé en `SECTEURS`, pour que la caméra écarte ce qu'elle ne voit pas. Tout ce qui entoure la ville se coupe ainsi, jamais en un seul objet.

Avec les Tuileries (#755) :

- **Une ruine** (`monuments/brule.py`) : `mur()` perce de vraies baies, vues des deux côtés, à partir d'une liste d'étages ; `haut(k, n)` donne la hauteur de chaque travée,
  pour une crête rompue. L'épaisseur des murs n'est dessinée qu'en détaillé, les trous restent dans la version allégée. La suie est une teinte des sommets.
- **`net`** d'un sol (`sols`) : les cases du relief sont coupées le long de la zone. Sans lui, le bord est en dents de scie, visibles du drone.
- **`portees`** d'un pont à `style` : largeurs relatives des arches, quand elles ne sont pas égales.
- **Hors du relief** (décor de l'autre rive), donnez `sol` dans le `repere` du monument : la hauteur de sa `terre`. Sans `pieces`, il n'arrête personne.
- **`dessous: true`** d'un pont à arches (#756) : un bateau passe dessous, et la caméra avec lui. La chaîne écrit chaque arche en marches, et les parapets
  ne descendent plus jusqu'à l'eau pour la caméra (sortes 5 et 6 du terrain). Un piéton ne voit aucune différence. Une ville sans `dessous` garde ses fichiers à l'octet près.
- **Vitres et cadres à 2 cm l'un de l'autre se mélangent** dès 50 m : 12 cm d'écart suffisent (`croisee` de `pavillons_du_louvre.py`).
- **Une rue bordée par le décor léger n'est pas fermée** : il n'arrête personne. On contournait les ruines par la Grande Galerie ; un `murs` du monument voisin la ferme.

Avec la veille de la fête (#757) :

- **`fete.py`** : drapeau de façade, mât, guirlande, fontaine Wallace, caisse de livres, bateau-lavoir. `drapeaux_aux_facades()` cherche seul les façades sur rue ; donnez la part
  des maisons par quartier.
- **Une guirlande est rangée dans son carreau** (`lots.ajouter`), pas posée en instance : chaque longueur différente coûterait un appel de dessin.
- **Le total ne baisse pas quand on allège un monument** : baissez `dalles` du plan (README du jeu, « Faire de la place à la foule »), puis remesurez.
- **Ordre** : décor, terrain, puis trajets de `vie` : un mât ou une fontaine ajoutés après peuvent boucher un trajet (`tests/foule-villes.test.js`).

Avec le Panthéon et les Invalides (#836) :

- **Un monument de l'horizon, hors des quartiers où l'on marche** : `repere` seul (ni `pieces`, ni `murs`), `reparti` et `silhouette`. Le script choisit la clé `<quartier>-<nom>-loin`, sauf quand
  l'atelier lui donne une clé `lointain-…` : il dessine alors la silhouette, plus légère. `Plan` de `pantheon.py` fait ce choix (`fin`).
- **Écartez les îlots de l'horizon** (`horizon.vides`) de son emprise et de ce qui doit rester ouvert devant lui.
- **Avant de modeler, calculez d'où on le voit** : les toits de l'IGN sur chaque ligne de vue, d'un bout à l'autre. S'il manque un quartier entre les deux, le résultat est faux.

Avec le Champ-de-Mars et le Trocadéro (#758) :

- **Un grand monument de l'autre rive** : un seul objet dont la clé finit par `-loin`, matière `couleurs` seule, et sa colline avec lui (les terres du décor sont plates). Son pied suit la rive :
  vérifiez qu'aucun sommet n'est au-dessus de l'eau, la Seine n'est pas perpendiculaire à l'axe (`rive()`).
- **Une pelouse posée sur le relief** : le terrain est en facettes de 4 m, il perce un tapis à 10 cm. 36 cm suffisent ici ; un plan d'eau se pose au plus haut du sol de toute sa rive.
- **Fenêtres d'un monument qu'on approche de face** : 24 cm d'écart avec le mur (`vitre` de `ecole_militaire.py`). Avec moins, un téléphone en « basse » n'en dessine qu'un morceau : regardez-les
  en 375 × 812, l'ordinateur ne le montre pas.

**Piège : la limite de la ville qui coupe un mur de quai.** Un pan de mur dont le milieu est hors du `contour` n'arrête pas le personnage, même si un bout
est dedans : on passait sur la Seine à deux endroits. Ajoutez un point au mur là où la limite le coupe (règles `limite-…` de `rives`). Un test marche
partout depuis chaque départ et vérifie qu'on n'arrive jamais sur l'eau : reprenez-le pour toute nouvelle ville.

**Trajets d'une ville** : `node outils/ign/trajets.mjs <ville>` lit `ign/<ville>/niveaux.json` (départ de chaque niveau, puis les emplacements dans l'ordre
conseillé) et calcule, sur le vrai terrain, la longueur, la durée, la part déjà parcourue et le plus long retour sur ses pas. À lancer **avant** de
modeler les monuments : déplacer un personnage ne coûte alors qu'une ligne. Le jeu ne lit pas `niveaux.json`.

## Lyon, décembre 1880 : des collines, des immeubles hauts, des ponts suspendus (#859 à #863)

Mêmes fichiers et mêmes commandes, avec `lyon`. Ce que les scripts communs savent faire de plus (les cinq autres villes sont identiques à l'octet près) :

- **`paysage`** (`ign/villes.py` : zone et pas ; `1880.json` : couleurs) : le vrai relief de tout ce qui entoure la ville, jusque dans la brume, à la place des `terres`
  plates. `python3 outils/ign/extraire.py <ville> --paysage` (40 s, réseau) écrit `paysage.json` ; `blender/paysage.py` le dessine en suivant la limite de la
  ville et le bord des fleuves. Prenez une zone qui dépasse la brume (1 800 m) depuis tout point du `contour`. Décor seulement : aucun obstacle, pas de texture.
- **`decor` sur une pente** : avec un `paysage`, chaque bâtiment du décor léger est posé sur son propre sol, et ses murs descendent 6 m plus bas. Toits de tuile si
  la ville n'a pas d'`immeubles` de zinc.
- **`passages`** (`1880.json`) : tracé et entrées d'un passage réservé, sans rien construire ; un test vérifie que le détour par les rues existe. `portes` (#860) : un point dans la
  rue par porte fermée, posée par `blender/portes.py` sur le mur le plus proche (6 m au plus, sinon la construction s'arrête).
- **`'immeubles': 'hauts'`** (`ign/villes.py`, `blender/immeubles_hauts.py`, #860) : une seule texture de 512 × 2048 pour deux sortes de façades, `ancien` et `classique`, réparties par
  zone (`rues_facades`). Les murs mitoyens ne sont pas dessinés : c'est là que se gagnent les triangles d'une ville serrée. Pas de grain fin dans la texture : il coûtait 1 Mo par quartier.
- **`aspects`** (`1880.json`) : `pierre` fait d'un bâtiment un volume simple sans fenêtre, en attendant son monument ; l'obstacle ne change pas.
- **`style: 'suspendu'`** d'un pont (`blender/pont_suspendu.py`) : piles, pylônes, câbles ancrés dans des massifs, suspentes, tablier de planches. `portees` relatives, `fleche` en mètres.
- **Façade à l'ombre** (`blender/monuments/pierre_de_lyon.py`, #861) : avec la pierre de Paris, un mur à l'ombre devient brun sous des moulures blanches. Joints deux fois plus
  discrets, moulures à peine plus claires que le mur. À reprendre pour les autres monuments de la ville : une seule texture pour tous.
- **Hauteur d'un monument** (#862) : le LiDAR HD de l'IGN (surface moins terrain, 50 cm) donne flèches, faîtes et murs d'un monument resté debout ; à lire avant de dessiner. Les
  premières hauteurs, estimées sur photographie, étaient fausses de 2 à 12 m, et cachaient la statue de Fourvière derrière l'église.
- **Décor lointain à 700 m** (`monuments/basilique_en_chantier.py`) : baies à 40 cm du mur et pièces de bois de 70 cm au moins, sinon elles scintillent ou se coupent en pointillés.
- **Arbres d'hiver** : `nu: true` sur un groupe d'`arbres` (#863) ; tronc, cinq branches et leurs rameaux, trois branches en allégé.
- **Vitres et cadres** (`pierre_de_lyon.croisee`, `vitre`, #863) : vitre à 24 cm du mur, cadre à 12, croisillons de 18 cm. À 5 cm, comme dans `repere.py`, la vitre et la pierre se mélangeaient vues du milieu d'une place.
- **Paysage sous la ville** (`paysage.py`, #863) : la bande cachée sous le bord de la ville est abaissée point par point tant qu'elle dépasse du sol. Avant, une pente bombée la laissait percer en plaques vertes au milieu de la rue Terme.
- **Cour au pied d'une pente** : la grille du relief a un point tous les 10 m, elle y fait monter le sol de plus d'un mètre. Une règle `relief` avec `sol_max` l'aplanit ; vérifiez que les
  maisons voisines ne changent pas de hauteur (leur base est le point le plus bas de leur emprise).
- **`ferme` d'un pont** : distance de la barrière depuis `de`, en mètres. La passerelle du palais est ouverte sur 124 m : c'est le recul qu'il faut pour voir tout le palais, téléphone debout.
- **Photographie de 1950-1965** : elle montre les murs de quai d'avant les voies sur berge et les parkings. Plus nette que la carte de l'état-major, qui sert de contrôle.
- **Point de la limite sur un mur de quai** : calculez-le (croisement de la trace de `rives` et du `contour`), puis mettez le même point dans les deux fichiers.
- **Objet à rapporter et retour sur ses pas** : trois allers-retours dans la même rue s'additionnent, même courts (164 m ici). Décaler un personnage de 12 m, de l'autre
  côté de la rue, a suffi (84 m).

## Strasbourg, mai 1880 : une eau qui tombe dans l'autre (#885)

Mêmes fichiers et mêmes commandes, avec `strasbourg`. Ce que les scripts communs savent faire de plus (les six autres villes sont identiques à l'octet près) :

- **`chutes`** (`1880.json`, format en tête de `ign/retouches.py`) : l'endroit où l'eau d'une `nappe` tombe dans le bassin. `portes` (écluse fermée) et `deversoir` (seuil) : les deux eaux se touchent,
  sans mur de quai entre elles. `vanne` : l'eau sort d'une ouverture du mur, sous une maison. Donnez les deux bouts, sur la rive du bassin : ils s'y ajoutent seuls. Dessin fait par `ville.py`.
- **`eau_en`** (`ign/villes.py`) : un point de l'eau qui sert de bassin, quand plusieurs eaux de même nature se partagent la ville.
- **Rive coupée par la limite de la ville** : posez un point de `rives` à l'endroit exact où le `contour` la coupe, sinon on marche sur un liseré d'eau.
- **Limite de quartier le long d'un quai** : faites-la passer dans l'épaisseur du mur, sinon la barrière du quartier fermé se dresse au milieu de l'eau.
- **`paysage`** : il suit aussi le bord des `nappes`. Au pas de 50 m, il pesait trop pour le premier quartier ; 100 m suffisent en plaine.

Ajouté par #886, pour toute ville (les six autres restent identiques à l'octet près) :

- **`immeubles: 'combles'`** (`ign/villes.py`, `blender/immeubles_combles.py`) : maisons à grand toit de tuiles plates. Le plan de la maison est coupé en ailes à ses angles rentrants, chaque aile a son
  toit à deux pans. `part_bois` : part de façades à bois visibles ; `facades_bois` : leurs teintes. Un volume de pierre de plus de 40 m reçoit un toit plat.
- **Rue ou cour** : `Rues` remplit la ville depuis le départ du plan. Un mur qui ne donne sur aucun endroit atteignable reste nu : c'est ce qui fait tenir un quartier sous 5 Mo.
- **`ombre_par_sommet`** : l'ombre précalculée est la même pour les faces qui partagent un sommet. Modèle plus léger, ombres un peu plus douces.
- **Pont `style: 'levis'`** (`portique`, `volee`, `contrepoids` en mètres depuis le début du pont, `blender/pont_levis.py`) : pont-levis baissé, praticable.
- **`flottants`** (`1880.json`, format en tête de `ign/retouches.py`) : ce qui flotte sur l'eau. Le lanceur de la ville dit comment le dessiner (`FORMES`).

Ajouté par #887, pour toute ville (les six autres restent identiques à l'octet près) :

- **`blender/monuments/charpente.py`** : pièces communes des maisons à bois et des moulins. `Mur` (pans, bois, fenêtres, galerie ouverte, arcade, auvent) et `Toit` (pentes, toit brisé, croupes, rangs de
  lucarnes, épis). Le quadrilatère vient de `tourner(emprise, point regardé)`.
- **Chute `forme: 'arche'`** : l'eau d'aval entre sous une maison. Le mur de quai s'arrête, et c'est le monument du dessus qui dessine l'arche.
- **Grand mur nu** : découpez-le. L'ombre est calculée aux sommets ; d'un seul tenant, il prend partout celle de ses angles.
- **Deux plans presque confondus** (enduit contre quai) : fermez le dessus par un petit glacis, sinon la fente clignote de loin.
