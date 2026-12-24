# Licence des graphismes et de la carte

Les fichiers de `public/graphismes/` (tuiles, personnage, indications, illustrations des objets) et la carte
`public/cartes/salle-archives.json` sont **dessinés par les scripts de `outils/`** (`generer-graphismes.py`,
`generer-carte.py`, Pillow), sans aucune image ni ressource tierce.

Ils sont placés dans le **domaine public** : [CC0 1.0 Universel](https://creativecommons.org/publicdomain/zero/1.0/deed.fr).
Chacun peut les copier, modifier, distribuer et utiliser, même à des fins commerciales, sans demander l'autorisation
ni citer l'auteur.

Décors des trois salles et torches (`public/graphismes/vestibule/`, `chroniques/`, `observatoire/`, #264) : rendus
dans Blender par `outils/blender/<salle>.py` et la bibliothèque commune `outils/blender/commun.py` (géométrie et
matières procédurales écrites dans le script, aucun modèle ni texture tiers), montés par `outils/blender/assembler.py`.
Personnage (`public/graphismes/personnage.png` et `personnage-vetement.png`, #264) : modelé, posé et rendu par
`outils/blender/personnage.py`, monté par `assembler.py personnage` (aucun modèle ni texture tiers). Il remplace celui
du prototype. Halo des torches, poussière et étincelles : dessinés par le jeu (`src/scenes/salle.js`), sans image. Même licence : **CC0 1.0**. Aucun modèle CC0 externe n'est utilisé à ce jour ; tout
modèle ou texture ajouté (Poly Haven, Kenney, ambientCG…) sera noté ici avec sa source, son auteur et sa licence.

Scène du portail (`public/scene/`, #605) : lutrin, globe, étagères et sol, mêmes modèles et mêmes matières, rendus en
grand par `outils/blender/scene-portail.py` et montés par `assembler.py scene-portail`. Même licence : **CC0 1.0**.

Graphismes de prototype (phase 1, #260) : ils seront remplacés par les décors définitifs (#264). Tout lot ajouté ici
doit être sous licence CC0 (ou compatible, à noter dans ce fichier avec sa source et son auteur), et **livré dans le
dossier du jeu** : aucune ressource chargée en ligne.
