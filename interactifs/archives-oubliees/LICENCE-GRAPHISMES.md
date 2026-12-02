# Licence des graphismes et de la carte

Les fichiers de `public/graphismes/` (tuiles, personnage, indications, illustrations des objets) et la carte
`public/cartes/salle-archives.json` sont **dessinés par les scripts de `outils/`** (`generer-graphismes.py`,
`generer-carte.py`, Pillow), sans aucune image ni ressource tierce.

Ils sont placés dans le **domaine public** : [CC0 1.0 Universel](https://creativecommons.org/publicdomain/zero/1.0/deed.fr).
Chacun peut les copier, modifier, distribuer et utiliser, même à des fins commerciales, sans demander l'autorisation
ni citer l'auteur.

Décors du vestibule (`public/graphismes/vestibule/`, #264) : rendus dans Blender par `outils/blender/vestibule.py`
(géométrie et matières procédurales écrites dans le script, aucun modèle ni texture tiers), montés par
`outils/blender/assembler.py`. Même licence : **CC0 1.0**. Aucun modèle CC0 externe n'est utilisé à ce jour ; tout
modèle ou texture ajouté (Poly Haven, Kenney, ambientCG…) sera noté ici avec sa source, son auteur et sa licence.

Graphismes de prototype (phase 1, #260) : ils seront remplacés par les décors définitifs (#264). Tout lot ajouté ici
doit être sous licence CC0 (ou compatible, à noter dans ce fichier avec sa source et son auteur), et **livré dans le
dossier du jeu** : aucune ressource chargée en ligne.
