# Données de la vue « en carte » (#874)

Une exposition du portail peut se montrer en carte : ses parcours y sont des lieux. Tout ce qui est propre à une région est ici,
jamais dans le code. Lu par `App\Portail\Cartes` et `assets/portail/carte/`. Ajouter un fond ou un repère, c'est ajouter des fichiers.

## Un fond : `fonds/<clé>/`

`<clé>` : minuscules, chiffres et tirets. Cinq fichiers, tous obligatoires :

| Fichier | Contenu |
|---|---|
| `carte.json` | nom, cadre, projection et crédits (ci-dessous) |
| `terre.webp` | couleur du sol et ombres, carré vu de haut |
| `traits.webp` | distances, en pixels codés : rouge, à la côte ; vert, aux fleuves et aux lacs. Code : 12 t + 108 t³ km, `t` de -1 à 1 sur 1 à 255, positif à l'intérieur. WebP sans perte |
| `hauteurs.bin` | relief : `mailles` × `mailles` entiers signés de 16 bits (petit-boutiste), ligne par ligne du nord au sud, chacun étant la différence avec son voisin de gauche, en pas de `pasAltitude` mètres |
| `fixe.webp` | carte vue de haut : petite carte, carte fixe et page du parcours dans l'admin |

`carte.json` :

| Clé | Valeur |
|---|---|
| `libelle` | nom montré dans l'admin |
| `bornes` | `sud`, `nord`, `ouest`, `est`, en degrés : un parcours hors de ce cadre n'est pas posé |
| `projection` | conique conforme de Lambert : `parallele1`, `parallele2`, `latitude0`, `longitude0` (degrés), `x0`, `y0` (km) |
| `x0`, `y1`, `cote` | coin nord-ouest et côté du carré représenté, en km projetés |
| `mailles`, `pasAltitude`, `exageration` | grille du relief, unité de ses hauteurs (m), relief exagéré tant de fois |
| `fixe` | `x0`, `y1`, `cote` : même chose pour `fixe.webp` |
| `credits` | source et licence de chaque donnée : `titre`, `auteur`, `source`, `licence`, `modifications` ; montrés sur `/credits` |

Aucune frontière et aucune teinte par pays (décision du 02/01/2027).

### Fond `france`

| Donnée | Source (relevée le 02/01/2027) | Licence |
|---|---|---|
| Relief | ETOPO1 Ice Surface, NOAA NCEI, 1 minute d'arc, doi:10.7289/V5C8276M | domaine public (agence fédérale américaine), citation demandée |
| Côtes, lacs, fleuves | Natural Earth 1:10m, version 5.1.2 | domaine public |

Refait par `bin/preparer-fond-france.py <sources> <sortie>` (numpy, scipy, Pillow) ; `<sources>` contient `etopo1/relief.tif` (longitudes -10
à 14,5, latitudes 38,5 à 54,5, 1470 × 960, entiers 16 bits) et `ne/*.geojson`. Il n'écrit pas `carte.json`.

## Un repère : `reperes/<clé>.json`

Un petit monument en volumes simples. `libelle` : nom dans l'admin ; `formes` : liste de pièces, `[sorte, …]`. Unité : le rayon du lieu ; x vers
la droite, z vers l'avant, hauteur `y` facultative (0).

| Pièce | Paramètres |
|---|---|
| `bloc` | teinte, x, z, largeur, profondeur, hauteur, y |
| `toit` | teinte, x, z, largeur, profondeur, hauteur, y : deux pentes |
| `tour` | teinte, x, z, rayon en bas, rayon en haut (0 : pointe), hauteur, y, côtés (10) |
| `maison` | x, z, largeur, profondeur, hauteur, teinte du toit |
| `face` | teinte, puis des points `[x, y, z]` d'un même plan |

Teintes : `mur`, `pierre`, `toit`, `ardoise`, `bois`, `voile`, `or`. Sans repère, un lieu a des maisons (`maisons`).
