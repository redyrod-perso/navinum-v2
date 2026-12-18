# Licence des graphismes

Les modèles 3D de `public/modeles/` (`marche.glb`, `village.glb`, `personnage.glb` et ses animations, `objets.glb`, `compagnon.glb` et ses animations) sont
**construits par les scripts de `outils/blender/`** (`commun.py`, `marche.py`, `village.py`, `personnage.py`, `objets.py`, `compagnon.py`) :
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

Aucun modèle CC0 externe n'est utilisé à ce jour. Tout modèle ou texture ajouté (Kenney, Quaternius, Poly Haven…) sera
noté ici avec sa source, son auteur et sa licence, et retouché pour garder le style du jeu (low poly coloré, matières
unies).
