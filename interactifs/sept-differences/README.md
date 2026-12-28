# Interactif « 7 différences » (#100)

Jeu multijoueur React + Vite. Comme tout interactif, il ne parle à Navinum **que par `@navinum/api`** (chargée par
Navinum depuis `/build/navinum-api.js`, comme le thème `/theme/navinum.css` et `/config.js`).

```bash
npm ci
npm run build   # → public/interactifs/01a2240c-0aaa-7209-9a74-ca602ee32fd1/ (à committer ; la CI vérifie qu'il est à jour)
npm run dev     # serveur Vite ; /build et /theme sont relayés vers le Navinum local
```

- `public/navinum.json` : manifeste (schéma de configuration, champ **secret** `differences`, règles de gamification).
- `public/scenes/` : images (d'origine et modifiée). `cabinet-*` et `atelier-*` sont générées par IA (FLUX.2 Klein) pour
  Navinum. `image` et `imageModifiee` d'une scène sont des champs `navinum-media` (1.12.1, #631) : une image de la
  médiathèque, ou un fichier de ce dossier (`scenes/…`) ; une adresse `http` d'un autre site n'est plus acceptée. Les deux
  tableaux de la passion « Cuisine » (Vermeer, facile ; Louise Moillon, difficile) sont dans le jeu de données
  `passion-cuisine`, avec leurs différences secrètes ; les six scènes de « Faune marine » sont dans `passion-faune-marine`,
  et cinq tableaux retouchés dans `passion-peintres`, à côté des deux scènes de l'atelier reprises d'ici.
- `public/medailles/` : images des médailles « Œil de lynx », « Éclair », « Esprit d'équipe », déclarées dans le
  manifeste (`gamification.medailles`, #169) : l'import les crée en base, l'admin fait foi ensuite.
  « En équipe » (#502, partie terminée à plusieurs, avec 20 XP de bonus) est commune aux jeux et n'a pas d'image.
- Les différences (positions, anecdotes) ne sont **jamais** dans ce dossier : elles sont dans la configuration en base,
  chargée par le jeu de données `data/jeux/sept-differences` (`bin/console app:jeu charger sept-differences`).
- **Entrée en partie (1.5.0, #426)** : créer, rejoindre par le code à 4 caractères ou le lien partagé, « Jouer seul »
  et salle d'attente sont les écrans communs de la librairie (`api.multijoueur.entree`, plus de liste de groupes). À
  « Lancer la partie », le créateur choisit le niveau et la scène (panneau du jeu, à la place de la salle d'attente ;
  sauté s'il n'y a qu'une scène). Places : `x-navinum.joueurs` `{ min: 1, max: 50, seul: true }`, `joueursMax` de
  l'étape les réduit. Borne : le nom du joueur est demandé avant les écrans communs, sauf si un
  joueur est en place sur l'écran du musée (`api.auth.joueurDeBorne()`, #5 : « Rejouer » et « Terminer » à la fin).
- **Ergonomie téléphone (1.6.0, #427, partie 3/4)** : score façon arcade sous l'en-tête commun (#704) (« Trouvées 3/7 »,
  « Temps 1:24 », rouge sous 20 s, « Erreurs 01 » ; `compteurArcade` de `src/logique/partie.js`), une ligne d'annonce
  réservée (aucun saut de mise en page), outils (agrandir, réduire, indice) en boutons-icônes ronds : sous les images
  en portrait, en bas d'une bande à gauche en paysage. Sur téléphone, le titre de la scène n'est lu que par
  les lecteurs d'écran pendant la partie. Règles `nv-avec-bandeau` retirées.
- **Fin de partie (1.14.0)** : les images restent seules 1,5 s, puis le résultat se pose dessus. « Revoir les différences » le
  replie (images, repères et zoom), « Voir mon résultat » le ramène. Sous le résultat, le jeu est `inert`.
- **Éditeur des scènes et des zones (1.7.0, #412)** : page `editeur/index.html` (`src/editeur/`, React), ouverte par
  l'admin dans l'onglet « Éditeur du jeu » de la configuration (déclarée par `x-navinum.editeur`, avec
  `"secrets": true` pour recevoir les zones en clair). Choix des deux images dans la médiathèque ; un appui pose une
  zone, on la fait glisser, sa poignée règle le rayon ; au clavier, Entrée pose une zone au centre, Page suivante /
  précédente en choisit une, flèches (Maj : pas fin) la déplacent, + et − règlent le rayon, Suppr la retire. Contrôle :
  7 zones, aucune hors de l'image, aucun chevauchement fort (centres plus proches que la moitié de la somme des
  rayons), libellé présent. « Jouer cette scène » : aperçu avec le composant du jeu, vérifié dans la page (même règle
  que le serveur : rayon + tolérance), sans partie ni score. « Reporter dans l'admin » puis « Enregistrer » : le serveur
  valide tout. Logique pure dans `src/logique/editeur.js` (`tests/editeur.test.js`).
- Logique de partie : `api.multijoueur.partie({ interactif })`, `partie.demarrer(scene, { epreuve })`,
  `partie.verifier({ x, y })`, `partie.indice()` ; le serveur décide des trouvailles, du chrono et du gagnant.
- Logique côté jeu, sans React ni DOM, testée par `npm test` (`tests/logique.test.js`) : `src/logique/viseur.js`
  (point d'un clic, viseur au clavier, position décrite) et `src/logique/partie.js` (résultat annoncé, classement,
  durée, compteur arcade).
- **Clavier** (#233) : Tab jusqu'à une image, flèches pour déplacer le viseur (Maj : pas fin, Origine : centre),
  Entrée ou Espace pour désigner ; position et résultat lus par les lecteurs d'écran.

## Niveaux (#166)

Chaque scène a un `niveau` : **facile** (objets entiers changés, rayon 50 à 120 px) ou **difficile** (petits détails
discrets, rayon 7 à 30 px). Le choix de la scène, au lancement, propose le niveau dès qu'une scène difficile existe ; la partie affiche un
badge « Difficile ».

Les images difficiles (`public/scenes/*-difficile.jpg`) sont fabriquées **sans IA** par `outils/retouches.py`, à partir
de l'image d'origine et d'un fichier de retouches (`outils/<scene>-difficile.json`, reproductible) :

```bash
python3 outils/retouches.py public/scenes/cabinet-original.jpg public/scenes/cabinet-difficile.jpg outils/cabinet-difficile.json
```

Opérations, chacune sur un petit disque adouci : `teinte` (décalage de teinte, limité aux pixels d'une plage de teintes,
de luminosité ou de saturation), `colorer` (teinter une zone sombre), `miroir` (retourner le contenu), `effacer`
(remplir à partir du décor voisin, verticalement ou horizontalement, d'un côté ou des deux), `combler` (effacer un contour
quelconque par un dégradé tiré de tout son pourtour : mieux qu'`effacer` sur un mur ou une table), `coller` (poser un objet
détouré d'une autre image, avec son ombre). `polygone` limite une opération à un contour, pour suivre le bord d'un objet.
Un quatrième argument règle la qualité de l'image (92 par défaut).

La scène facile de la passion « Cuisine » est faite avec le même outil. Partir toujours de l'image d'origine publiée :

```bash
D=../../data/jeux/passion-cuisine/images/differences
python3 outils/retouches.py $D/laitiere-original.webp $D/laitiere-modifiee.webp outils/laitiere-modifiee.json 86
python3 outils/retouches.py $D/marchande-original.webp $D/marchande-difficile.webp outils/marchande-difficile.json 86

D=../../data/jeux/passion-faune-marine/images/differences   # « Faune marine » (#738)
for s in crustaces nus ange anemones goelands huile; do
  python3 outils/retouches.py $D/$s-original.webp $D/$s-modifiee.webp outils/faune-$s.json 86
done

D=../../data/jeux/passion-peintres/images/differences   # « Peintres » (#739)
for s in chambre jatte bohemienne folies canotiers; do
  python3 outils/retouches.py $D/$s-original.webp $D/$s-modifiee.webp outils/peintres-$s.json 86
done
```

Rien d'autre ne doit changer entre les deux images : `JeuPassionTestCase` compare leurs pixels hors des zones. Vérifier chaque retouche à
l'œil (avant/après zoomé), puis reporter `x`, `y`, `r`, `libelle` et une `anecdote` dans le jeu de données.
