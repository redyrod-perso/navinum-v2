# Licence des graphismes du plateau

Les fichiers de `public/graphismes/` (`mineur.png` : le mineur en 5 poses ; `voile.png` : la matière du voile) sont
**dessinés par le script `outils/generer-graphismes.py`** (Pillow), sans aucune image ni ressource tierce. Relancer le
script redonne exactement les mêmes fichiers.

Ils sont placés dans le **domaine public** : [CC0 1.0 Universel](https://creativecommons.org/publicdomain/zero/1.0/deed.fr).
Chacun peut les copier, modifier, distribuer et utiliser, même à des fins commerciales, sans demander l'autorisation
ni citer l'auteur.

Scène du portail (`public/scene/`, #605), dessinée par le même script et sous la même licence : `mineur.webp` (le mineur en
grand) et `sol.webp`, le voile posé sur la photo du Colisée de Jebulon (`public/images/colisee.jpg`, elle aussi CC0, via
Wikimedia Commons).

Le reste du plateau (bords, tracé, ennemis, objets, effets) est dessiné par le jeu sur le canvas
(`src/affichage/plateau.js`), sans image. Les photos des monuments (`public/images/`) ne relèvent pas de ce fichier :
leurs crédits et licences sont dans chaque niveau du manifeste et dans `data/jeux/devoilement/jeu.yaml`.

Tout graphisme ajouté ici doit être sous licence CC0 (ou compatible, à noter dans ce fichier avec sa source et son
auteur), et **livré dans le dossier du jeu** : aucune ressource chargée en ligne.
