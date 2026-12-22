# Licence des graphismes

Les modèles 3D de `public/modeles/` (`marche.glb`, `village.glb`, `objets.glb`) sont
**construits par les scripts de `outils/blender/`** (`commun.py`, `marche.py`, `village.py`, `objets.py`) :
géométrie, couleurs et animations écrites dans le script, sans aucun modèle, texture ni ressource tierce. Les dessins
des fiches d'objets (`public/images/<forme>.svg`, un par forme) et la tête du compagnon (SVG de `src/ecrans/compagnon.js`) sont dessinés à la main en SVG, pour ce jeu.

Ils sont placés dans le **domaine public** : [CC0 1.0 Universel](https://creativecommons.org/publicdomain/zero/1.0/deed.fr).
Chacun peut les copier, modifier, distribuer et utiliser, même à des fins commerciales, sans demander l'autorisation
ni citer l'auteur.

**Grande scène « Marseille vers 1880 »** (`outils/blender/marseille.py`, modèles et terrains de `ressources/`,
publiés hors Git, #487) : construite d'après les données ouvertes de l'IGN (extrait `outils/ign/vieux-port.json`) :
**Source : IGN, BD TOPO, RGE ALTI, BD ORTHO, Licence Ouverte Etalab 2.0** (tracés des rues nommées : BD TOPO,
`voie_nommee`, extrait `outils/ign/voies.json`)
([Licence Ouverte 2.0](https://www.etalab.gouv.fr/licence-ouverte-open-licence/)). Emprises, hauteurs et relief
viennent de ces données ; la géométrie, les textures et les couleurs sont écrites par le script (CC0 ci-dessus pour
cette part). Toute réutilisation doit garder la mention de la source. Il en va de même du **plan de la mini-carte**
(`ressources/images/marseille-carte.webp`, dessiné par `outils/ign/carte.py` d'après le même extrait retouché, #492),
dont la source est rappelée sous la carte agrandie du jeu.

**Grande scène « Bordeaux vers 1880 »** (`outils/blender/bordeaux.py`, modèles et terrains de `ressources/`, publiés hors
Git, #551) : mêmes données, même licence et même partage que Marseille (extrait `outils/ign/bordeaux/extrait.json`, rues
`voies.json`) : **Source : IGN, BD TOPO, RGE ALTI, BD ORTHO, Licence Ouverte Etalab 2.0**. Le pont de pierre, provisoire,
est dessiné par le script d'après l'axe et les altitudes de la BD TOPO et les dimensions de 1822 données par
[Wikipédia](https://fr.wikipedia.org/wiki/Pont_de_pierre_(Bordeaux)) (faits seulement, aucune image copiée).

**Retouches de 1880 de Bordeaux** (`outils/ign/bordeaux/1880.json`, #552) : rives, cales, sols, arbres, rails, passerelle
et bâtiments d'après 1880, sources citées règle par règle ; ce qui n'a pas été trouvé y est marqué `provisoire` (dessin
plausible). Navires, grues, marchandises, fontaine et statues sont dessinés par `outils/blender/bordeaux.py` (CC0
ci-dessus), sans copie d'image. Sources :

- BD TOPO et RGE ALTI, IGN, https://geoservices.ign.fr/ (Licence Ouverte Etalab 2.0) ;
- carte de l'état-major (1820-1866) et photographies aériennes 1950-1965, IGN, https://remonterletemps.ign.fr/ (Licence
  Ouverte Etalab 2.0 ; tracés relevés, aucune image copiée) ;
- vues anciennes du domaine public, regardées pour les navires, la chèvre de levage, les réverbères et les arbres : Maxime
  Lalanne, « Bordeaux », eau-forte, 1873, https://commons.wikimedia.org/wiki/File:Bordeaux_(NYPL_b14945259-ps_prn_cd10_145).jpg ;
  Alfred Smith, « Tramway devant les Quinconces par temps de pluie »,
  https://commons.wikimedia.org/wiki/File:Alfred_Smith_-_Tramway_devant_les_Quinconces_par_temps_de_pluie.jpg ;
- articles de Wikipédia (CC BY-SA 4.0 ; faits seulement) : [Port de Bordeaux](https://fr.wikipedia.org/wiki/Port_de_Bordeaux),
  [Place des Quinconces](https://fr.wikipedia.org/wiki/Place_des_Quinconces),
  [Fontaine des Trois Grâces](https://fr.wikipedia.org/wiki/Fontaine_des_Trois_Gr%C3%A2ces_(Bordeaux)),
  [Passerelle Eiffel](https://fr.wikipedia.org/wiki/Passerelle_Eiffel),
  [Gare de Bordeaux-Bastide](https://fr.wikipedia.org/wiki/Gare_de_Bordeaux-Bastide),
  [Ancien tramway de Bordeaux](https://fr.wikipedia.org/wiki/Ancien_tramway_de_Bordeaux).

**Retouches de 1880** (`outils/ign/1880.json`, appliqué par `outils/ign/retouches.py`, #489) : les écarts à l'IGN
d'aujourd'hui (rive nord d'avant 1943 et vieux quartier derrière la Bourse redessinés, kiosques, pontons, Mucem et
tours modernes retirés, noms des rues de 1880, monuments faits à la main : fort Saint-Jean, hôtel de ville, Consigne sanitaire, chantier de la Major et
Notre-Dame-de-la-Garde au loin, #490)
s'appuient sur des sources du
domaine public ou sous licence ouverte, citées règle par règle dans le fichier :

- « Remonter le temps : cartes et photographies aériennes anciennes comparées à aujourd'hui », IGN,
  https://remonterletemps.ign.fr (Licence Ouverte Etalab 2.0) ;
- « Plans de la ville de Marseille du XIXe siècle (plan précis à retenir avec le musée) », Bibliothèque nationale de
  France, Gallica, https://gallica.bnf.fr (domaine public).

Les monuments faits à la main (`outils/blender/monuments/`, #490) sont dessinés par leur script, textures comprises
(pierre de taille, bossages, tuiles, bandes de la Major : motifs écrits dans `monuments/formes.py`, CC0 ci-dessus), sans modèle ni image
tierce. Les tracés marqués `provisoire` sont simplifiés (îlots tirés à graine fixe le long d'une rue) et restent à valider par
le musée d'après les plans de l'époque, comme tous les noms de rues de 1880.

**Humains réalistes** (`ressources/modeles/personnage.glb`, `homme.glb`, `femme.glb`, `ancien.glb` et `compagnon.glb`, publiés hors Git, construit par
`outils/blender/humains.py` et `outils/blender/mocap.py`, #519) :

- générés avec **MakeHuman / MPFB 2.0.18** (extension de Blender, http://static.makehumancommunity.org/mpfb.html) :
  les personnages exportés par MakeHuman et MPFB sont sous **CC0**. MPFB lui-même (GPL-3.0-or-later) est un outil de
  la chaîne, installé sur la machine du développeur, jamais copié dans le dépôt ni dans le build ;
- ressources du pack officiel **« makehuman_system_assets »** (MakeHuman Community,
  https://static.makehumancommunity.org/assets/assetpacks/makehuman_system_assets.html), **toutes sous CC0** (« This
  asset was explicitly released as CC0 in september 2020 ») : corps simplifié `proxymeshes/male1591`, peau
  `skins/young_caucasian_male`, yeux `eyes/low-poly` et texture `eyes/materials/brown_eye`, sourcils
  `eyebrows/eyebrow001`, cheveux `hair/short02`, costume `clothes/male_casualsuit06`, chaussures `clothes/shoes06`,
  chapeau `clothes/fedora01` ; depuis la partie 2 : corps `proxymeshes/female1605`, peaux
  `skins/middleage_caucasian_male`, `skins/young_caucasian_female` et `skins/old_caucasian_male`, textures d'yeux
  `eyes/materials/grey_eye` et `brownlight_eye`, sourcils `eyebrows/eyebrow002`, `eyebrow005` et `eyebrow010`, cheveux
  `hair/short01`, `short03`, `short04` et `braid01`, costumes `clothes/male_casualsuit03`, `male_casualsuit05` et
  `female_elegantsuit01`, chaussures `clothes/shoes01`, `shoes02` et `shoes03` ; depuis la partie 3 (coupes de
  l'avatar) : cheveux `hair/bob01`, `bob02`, `long01`, `afro01` et `ponytail01` (mention CC0 vérifiée dans chaque
  fichier). Leurs textures sont réduites et neutralisées par le script ; le pack reste hors du dépôt ;
- animations `marche` et `course` reciblées depuis la **CMU Graphics Lab Motion Capture Database**
  (http://mocap.cs.cmu.edu ; « The motion capture data may be copied, modified, or redistributed without
  permission » ; base créée avec le soutien de la NSF, EIA-0196217) : fichiers d'origine `07.asf` et `07_12.amc`
  (marche rapide), `16.asf` et `16_46.amc` (course), dans `outils/mocap/cmu/`. Aucune animation Mixamo ;
- sac à dos, ombre peinte, foulard, casquette et tablier (tirés du corps et du costume), animations `repos`,
  `interaction`, gestes de Lou (`saut`, `non`, `oui`, `signe`, `danse`) et lunettes de l'avatar : écrits par le
  script, CC0 ci-dessus.

Aucun autre modèle CC0 externe n'est utilisé à ce jour. Tout modèle ou texture ajouté (Kenney, Quaternius, Poly Haven…) sera
noté ici avec sa source, son auteur et sa licence, et retouché pour garder le style du jeu (low poly coloré, matières
unies).
