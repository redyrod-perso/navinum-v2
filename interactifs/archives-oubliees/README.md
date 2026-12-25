# Les Archives oubliées (#254)

Escape game coopératif en vue isométrique, avec **Phaser 3** (licence MIT). Spécifications : ticket #254.
**Phase 1 (#260)** : une salle jouable en solo (rendu, profondeur, collisions, caméra, trois objets à examiner).
**Phase 2 (#261)** : la même salle en équipe de 2 à 8 (l'hôte crée l'équipe et partage un code ou un lien, puis lance
la partie) : on voit bouger les autres, signaux prédéfinis, présence, chronomètre commun, aucune pause.
**Phase 3 (#262)** : les énigmes de la mission, **pilotées par la configuration** (une nouvelle énigme = des données,
jamais du code), vérifiées par le serveur. Voir « Énigmes » ci-dessous.
**Phase 4 (#263)** : trois salles reliées par des portes (vestibule, salle des chroniques, observatoire), qui
s'ouvrent au fil des énigmes (« Salles » ci-dessous), puis la mission complète « La bibliothèque interdite » :
briefing, alertes avant la fin, écran de résultats (« Mission » ci-dessous).

```bash
npm ci && npm test && npm run build      # build commité dans public/interactifs/<identifiant>/
npm run dev                              # Vite ; /build, /theme et /config.js relayés vers le Navinum local
python3 outils/generer-graphismes.py     # redessine public/graphismes/ (CC0, voir LICENCE-GRAPHISMES.md)
python3 outils/generer-carte.py          # recrée les cartes Tiled des trois salles (à ne plus lancer une fois retouchées dans Tiled)
for s in vestibule chroniques observatoire; do blender -b -P outils/blender/$s.py; done
python3 outils/blender/assembler.py      # décors des trois salles et torches (Blender, #264)
```

Ajouter `?fps` à l'adresse affiche les images par seconde dans le coin de la salle ; `?debug` journalise la
librairie et expose la partie (`window.archivesPartie`) pour les essais à plusieurs.

## Organisation

- `src/monde/` : la logique du monde, **sans DOM ni Phaser**, testée par `npm test` (`tests/monde.test.js`) :
  - `projection.js` : monde (grille Tiled, unités de tuile) ↔ écran (losange 64 × 32) ; direction demandée à
    l'écran → direction du monde ; orientation du personnage ;
  - `carte.js` : lecture de la carte Tiled (calques `sol`, `murs`, `obstacles`, `collisions`, objets) ;
  - `collisions.js` : le personnage est un disque au sol, glisse le long des murs, ne les traverse jamais ;
  - `profondeur.js` : tri de profondeur par x + y du monde (pieds du personnage, centre des tuiles) ;
  - `interactions.js` : objet à portée, fiches de la configuration, objets examinés ;
  - `camera.js` : bornes de la salle et zoom selon la vue ;
  - `salles.js` : salles de la configuration, accès (énigmes requises résolues), arrivée devant la porte du retour ;
  - `effets.js` : effets d'ambiance déclarés par la carte (torches, poussière, étincelles), selon le mouvement réduit ;
  - `animation.js` : planche du personnage (taille des images, directions, animations) et choix de l'animation
    (`tests/personnage.test.js`).
- `src/reseau/` : la logique du multijoueur, **sans DOM ni Phaser**, testée par `npm test` (`tests/reseau.test.js`) :
  - `interpolation.js` : les autres joueurs dessinés un peu dans le passé, entre deux positions reçues ; saut sans
    animation au-delà de 3 tuiles ; un joueur qui marchait continue au plus 200 ms ;
  - `positions.js` : forme de la position envoyée (`{ x, y, o, m, s }`, centièmes de tuile), battement de 5 s ;
    lecture prudente des positions reçues. Quand l'envoyer, c'est la brique `partie.positions()` de la librairie
    (#369) : seul ce qui change dans ces données part (départ, marche, orientation, arrêt, salle), un battement à
    l'arrêt, tout renvoyé quand un joueur arrive ;
  - `signaux.js` : les quatre signaux prédéfinis (pas de texte libre), leur lecture, la file affichée, l'anti-répétition ;
  - `equipe.js` : avatars, présence, ligne « Équipe » de l'écran de jeu (`texteEquipe`), joueur seul (`seulDans`),
    point de départ, chronomètre commun (l'écran selon l'étape : `NavinumAPI.equipe.ecranDe()`, brique d'équipe de
    la librairie, #369).
- `src/enigmes/` : les énigmes (#262), logique **sans DOM** testée par `npm test` (`tests/enigmes.test.js`) :
  - `mission.js` : lecture de `enigmes` de la configuration (rang = rang de l'élément de l'épreuve côté serveur),
    statut pour le joueur (ouverte, fermée par une dépendance, résolue), progression, débriefing, nouveautés à annoncer,
    issue de la mission pour l'écran de fin (`issueMission` : gagnée, titre, résumé) ;
  - `reponses.js` : mise en forme de la réponse selon le type (voir le tableau), messages après vérification ;
  - `indices.js` : mes indices répartis, indices partagés et indices progressifs de l'équipe ;
  - `affichage.js` : un affichage par **type générique** (DOM, clavier) ; aucune énigme n'a de code propre.
- `src/scenes/` : Phaser (chargé à l'entrée dans la salle). `salle.js` dessine et ne décide de rien ; `equipe.js` :
  les coéquipiers dans la scène (personnages, étiquettes, qui parle, signaux posés), méthodes de la même scène rangées
  à part (#370).
- Commandes : celles de Navinum (`api.commandes`, #427 : clavier et joystick du thème, placé par le jeu en bas à
  droite de la salle) ; aucune entrée Phaser : Espace et Entrée restent aux boutons de la page.
- **Organisation des sources de la page** (#370), comme le modèle (`docs/projet/kit-developpeur.md`) ; aucun fichier
  de plus de 400 lignes, Phaser reste dans `src/scenes/` :
  - `src/main.js` : le démarrage (configuration, joueur, reprise d'une partie) et le branchement sur Navinum
    (`partie.onChange`, `onSignal`, `onPart`, `onAttente`) ;
  - `src/etat.js` : l'état de la page, **à un seul endroit**, la librairie `api` créée une fois, et les accesseurs
    (titres d'un objet ou d'une salle, salle des coéquipiers, épreuve, joueur seul) ;
  - `src/ecrans/` : les écrans HTML : `accueil.js` (pseudo, puis les écrans communs d'entrée en partie), `salon.js` (lancement), `salle.js`
    (écran de jeu, lancement de Phaser, briefing), `enigmes.js` (panneau d'une énigme, indices), `tutoriel.js`,
    `fin.js` (bilan, débriefing), `orientation.js` (« Tourne ton téléphone »), `commun.js` (page, erreur, aide,
    journal de la salle) ;
  - `src/jeu/` : `partie.js` (écran selon l'étape, signaux reçus, équipe dans la salle, chronomètre, sortie),
    `salle.js` (portes, objet à portée, examen, panneau de fiche), `voix.js` (messages vocaux, touches des signaux).
  Les modules de `ecrans/` et `jeu/` s'appellent entre eux (imports circulaires sans risque : aucun n'utilise un
  import au chargement).
- `public/cartes/vestibule.json`, `chroniques.json`, `observatoire.json` : cartes **Tiled** (isométriques, s'ouvrent
  dans Tiled) ;
  `public/graphismes/` : tuiles et personnage (CC0).

## Projection

Le monde est la grille de la carte : la tuile (tx, ty) couvre [tx, tx + 1] × [ty, ty + 1]. Positions, vitesses,
collisions et portée des objets se calculent **dans le monde** ; l'écran ne sert qu'à dessiner :

    écran.x = (x − y) × 32        écran.y = (x + y) × 16

Une image de décor se pose par la pointe basse de son losange (`versEcran(tx + 1, ty + 1)`, origine (0,5 ; 1)), le
personnage par ses pieds. Profondeur : x + y. Le calque `sol` est dessiné par Phaser, placé en x = −32 (Phaser repère
une tuile par le coin de son rectangle, pas par la pointe du losange).

## Carte Tiled

Orientation isométrique, tuiles 64 × 32. Trois tilesets : `sol` (64 × 32), `blocs` (tuiles hautes 64 × 128 : murs,
meubles, objets), `collision` (pour peindre le calque `collisions`, non chargé par le jeu). Objets (calque `objets`) :
un point de type `depart`, un point par objet interactif avec les propriétés `id` (relie la fiche de la
configuration) et `image` (illustration par défaut), et un point de type `porte` par porte, avec la propriété `vers`
(identifiant de la salle où elle mène). Un objet interactif bloque sa tuile : la peindre aussi dans `collisions`. Une
porte se pose sur la tuile de sol **devant** l'ouverture (tuiles `porte-rangee`, `porte-colonne` du mur du fond), ou
dans une brèche du muret de l'avant (tuile laissée vide) ; on y arrive en venant de l'autre salle.

## Multijoueur (phase 2)

**Entrée en partie (0.13.0, #426)** : créer une équipe, la rejoindre par son code à 4 caractères ou le lien partagé,
« S'entraîner seul », salle d'attente et lancement sont les écrans communs de la librairie (`api.multijoueur.entree`) ;
la présentation de la mission s'affiche sous le premier choix. Places dans le manifeste : `x-navinum.joueurs`
`{ min: 1, seul: true }` (8 au plus par défaut).

| Signal (`partie.signaler`) | Données | Quand |
|---|---|---|
| `position` | `{ x, y, o, m }` (centièmes de tuile, orientation, marche) | départ, arrêt, direction, marche (≤ 1 par intervalle), battement 5 s |
| `viens-ici`, `trouve`, `aide` | `{ x, y }` (+ `objet` pour `trouve`) | bouton ou touches 1 à 3 |
| `repere` | `{ x, y }` | bouton ou touche 4, puis toucher la salle (Entrée : à ses pieds) |

Écran de jeu (#321) : la salle et les actions d'équipe (Indices, signaux, voix) sont deux zones distinctes, jamais
l'une sur l'autre : colonne opaque à droite (ordinateur, téléphone en paysage, sous l'avatar des coins Navinum),
barre en bas en portrait ; boutons de 56 px sur écran tactile. « Quitter » est sous les autres boutons, sauf sur un
téléphone en paysage : en haut de la colonne, à gauche de l'avatar, toujours visible ; seules les autres actions défilent
si elles dépassent (#622). Le HUD (chrono, énigmes, objets examinés) reste en
haut de la salle, entre les coins Navinum, sur une ligne en paysage ; joystick commun en bas à droite de la salle et
« Examiner » en bas à gauche sur un écran tactile (#427). En portrait sur
téléphone : « Tourne ton téléphone », qu'on peut ignorer (« Jouer quand même », pour toute la visite) ; en plein
écran, le paysage est verrouillé là où l'appareil le permet (Android, `api.pleinEcran.verrouillerOrientation`).

Appel d'attention (#322, `src/interface/attention.js`, testé) : un bouton qui devient utile se signale (contour
d'accent, trois pulsations au plus, contour seul si mouvement réduit), s'éteint dès qu'on agit et repart à l'occasion
suivante : « Examiner » devant un objet pas encore examiné ou devant l'objet d'une énigme à deux où un coéquipier
attend, « Entrer » devant une porte ouverte (et une flèche au-dessus de la porte dans la salle), « Parler » au premier
message vocal reçu. Annonce aux lecteurs d'écran (« Objet à examiner : … », « Un coéquipier t’attend : … »).
Pas de vibreur : la librairie ne l'offre pas. « Signaler » un message vocal se confirme (« Oui, signaler » /
« Annuler ») ; 44 px sur écran tactile.

Tutoriel (#323, `src/interface/tutoriel.js`, testé) : à la première partie, après le briefing (ou dès l'entrée s'il
n'y en a pas), une carte propose « Voir le tutoriel (1 min) » / « Passer ». Le choix est retenu dans la mémoire du
joueur (`api.memoire`, `{ tutoriel: true }`, le reste de la mémoire gardé) : proposé une seule fois, puis rouvert par
le bouton « ? » en haut à droite de la salle. Étapes courtes (se déplacer, examiner, énigme, indices, signaux, portes,
parler), seulement celles qui servent dans la partie, chacune montrant l'élément concerné (contour pointillé). La carte
ne bloque rien : la partie continue pour l'équipe et le chrono tourne (dit dans le texte). « Passer » à chaque étape,
Échap au clavier, annonce aux lecteurs d'écran ; sur petit téléphone en paysage, elle s'arrête au-dessus du joystick.
Textes réglables dans le manifeste (`tutoriel` : `proposer`, `proposition`, `avertissement`, `etapes.<id>.titre|texte`),
valeurs par défaut identiques dans le module (test).

Réglages : `duree` (s, chronomètre commun) et `x-navinum.signaux.intervalle` (ms) dans le manifeste. Avatars : rang
du joueur dans la partie (le même chez tous), 8 teintes. Rien d'important ne dépend des positions (on ne triche pas
en se déplaçant) : les données reçues sont seulement lues et bornées à la salle.

### Messages vocaux (#293)

Bouton **« Parler »** (colonne des actions, sous les signaux) : le maintenir enfoncé (souris, doigt, ou Espace /
Entrée quand il a le focus), ou maintenir la touche **V** n'importe où (hors d'un panneau ou d'un champ), puis
relâcher pour envoyer à l'équipe (20 s au plus : `x-navinum.vocal.duree` du manifeste). Tout passe par `api.voix` de la
librairie (micro demandé seulement au premier appui, envoi, lecture à la suite) ; le jeu n'en fait que l'affichage,
dont la logique est dans `src/reseau/voix.js` (testée).

- **Qui parle** : « 🔊 Nom » au-dessus du personnage pendant qu'on entend son message, « Nom parle (message vocal). »
  dans le journal (annoncé aux lecteurs d'écran) ; « 🎙 » au-dessus du sien pendant qu'on enregistre.
- **Couper le son** des messages reçus (bouton sous « Parler ») ; un message arrivé son coupé est annoncé dans le
  journal. Si le navigateur bloque la lecture automatique : bouton « Écouter les messages ».
- **Signaler** : le dernier message reçu d'un coéquipier reste affiché avec un bouton « Signaler » (journalisé pour
  l'organisateur).
- **Pas de bouton** en entraînement seul, à moins de deux joueurs, quand le musée a coupé la voix (configuration
  `vocal: false`, mode borne), ou avec une librairie sans `api.voix` : le jeu reste jouable sans la voix.
- Micro refusé : un message clair dans le journal (« Le jeu continue sans »), aucune nouvelle demande avant le prochain
  appui.

## Décors rendus dans Blender (#264)

Parties 1/3 (le vestibule), 2/3 (la salle des chroniques, l'observatoire et les effets) et 3/3 (le personnage).

- `outils/blender/commun.py` décrit tout : scène, lumière (soleil chaud fixe, ciel bleu nuit), caméra, matières
  procédurales de la palette « Archives 2049 » et **toutes les tuiles**, aux indices des tilesets. Aucune ressource
  téléchargée. Un script par salle (`vestibule.py`, `chroniques.py`, `observatoire.py`) choisit ses tuiles et ses
  variantes de sol, puis rend avec Cycles (CPU, graine fixe) : relancer le script redonne les mêmes images. Une seule
  lumière, une seule palette et une seule échelle : rien ne dépareille d'une salle à l'autre.
- Caméra orthographique inclinée de 60° (losange 2:1) et tournée de 135° : 1 unité de Blender = 1 tuile ; une hauteur
  de `px` pixels à l'écran vaut `px / 39,19` unités.
- Variantes : chroniques, tapis bleu nuit au galon doré ; observatoire, dalles bleu nuit et mosaïque du ciel étoilé
  sous la vitrine. Tuiles propres aux salles : table, globe, lutrin, porte du mur de gauche (chroniques) ; vitrine en
  verre (transparence partielle gardée) et lunette (observatoire).
- `outils/blender/assembler.py [salle…]` monte les rendus en `public/graphismes/<salle>/sol.png` (4 × 64 × 32, découpé
  au losange exact), `blocs.png` (15 × 64 × 128 ; les tuiles qu'une salle n'utilise pas sont reprises du prototype) et
  `effets.png` (torches), ajoute un contour sombre d'un pixel, puis optimise : **transparence franche et palette de
  256 couleurs avec Pillow** (`quantize`, `optimize`, la plus légère des deux versions est gardée). Le script vérifie
  que tous les graphismes du jeu restent sous 3 Mo.
- Chaque carte Tiled désigne les images de ses tilesets (`tilesets[].image`, relatif à la carte) : le jeu les charge
  salle par salle (`imagesTilesets()` dans `src/monde/carte.js`) ; `generer-carte.py` le reproduit (`graphismes`).
- **Scène du portail** (#605, `x-navinum.scene` du manifeste) : `blender -b -P outils/blender/scene-portail.py`, puis
  `python3 outils/blender/assembler.py scene-portail` → `public/scene/*.webp`. Mêmes modèles, rendus 8 fois plus grands.
- `blender/` (ignoré par git ; lien vers le dépôt séparé des sources Blender, voir le kit) : `<salle>.blend` et
  `personnage.blend` reconstruits par les scripts, `rendus/<salle>/` et `rendus/personnage/` (images brutes).

### Personnage (#264, partie 3/3)

`outils/blender/personnage.py` modèle l'archiviste (manteau sarcelle, badge, lunettes cyan) en volumes simples sur des
pivots (hanches, épaules, cou), le pose image par image et le rend avec la scène, la lumière et la caméra des salles ;
`assembler.py personnage` monte les images.

- `public/graphismes/personnage.png` : **22 images de 40 × 56 par rangée**, une rangée par direction de l'écran
  (`se`, `so`, `ne`, `no`, rendues chacune : aucune image retournée, la lumière reste du même côté) ; colonnes :
  repos (4), marche (8), interaction (4), victoire (6). Pieds à 52 px du haut (origine du sprite), ombre portée.
- `public/graphismes/personnage-vetement.png` : même disposition, le manteau seul en blanc éclairé (le reste du corps
  rendu en cache, contour retiré). Le jeu le superpose au personnage, teint à la couleur du joueur (avatars 1 à 7 ;
  l'avatar 0 garde le manteau sarcelle) : chacun reconnaît ses coéquipiers.
- `src/monde/animation.js` donne les numéros d'images et choisit l'animation : **victoire** (mission gagnée, tous les
  personnages de la salle sautent de joie, le bilan s'ouvre 1,8 s après), puis **interaction** (le joueur tend les
  mains vers l'objet qu'il examine ; un déplacement l'interrompt), puis marche ou repos. `npm test` vérifie que les
  planches livrées et les deux scripts Blender ont les mêmes tailles, directions et animations.
- `prefers-reduced-motion` : une pose fixe par animation (la marche garde la pose de repos), bilan après 0,9 s.

### Effets d'ambiance

Objets `effet` du calque `objets` (propriété `effet`), lus par `src/monde/effets.js` (testé) et dessinés par la scène :

| `effet` | Propriétés | Rendu |
|---|---|---|
| `torche` | `face` : `gauche` (mur du fond) ou `droite` (mur de gauche) ; posée sur la tuile du mur | applique et flamme rendues dans Blender (`effets.png`), halo additif ; la flamme vacille |
| `poussiere` | (aucune) | grains clairs qui flottent lentement dans toute la salle |
| `etincelles` | `rayon` (tuiles, 3 au plus) | reflets cyan qui scintillent autour du point (la vitrine de l'observatoire) |

`prefers-reduced-motion` : les torches restent allumées mais ne vacillent pas, la poussière et les étincelles ne sont
pas créées. Une torche se pose sur un mur sans meuble devant (vérifié par `npm test` sur les trois cartes).

## Choix de la phase 1

- **Pas de pause** : le jeu final se joue en direct à plusieurs (décision du porteur, q31). Aucune action n'est
  déclarée au bandeau ; l'option générique « pas de pause » de #253 n'existe pas encore et n'est pas nécessaire ici.
- **Pas de son** (`audio: { noAudio: true }`).
- Fiches des objets dans la configuration (`objets`) ; la mission complète viendra en phase 3–4.

## Énigmes (#262)

Configuration `enigmes` (formulaire de l'admin, ou jeu de données `data/jeux/archives-oubliees`, mission de
démonstration : une énigme de chaque type). Chaque énigme est cachée dans un **objet** de la salle (`objet` = `id` de
l'objet sur la carte) : « Examiner » l'objet liste ses énigmes et leur statut. Les champs **secrets** (`solution`,
`indices`, `indicesRepartis`, `explication`, `anecdote`) restent sur le serveur : le navigateur ne les reçoit jamais.

| Type | Le joueur | Réponse envoyée (et `solution` à saisir) |
|---|---|---|
| `code` | saisit un texte | le texte (`1455`) |
| `choix` | coche une réponse parmi `choix` | le texte du choix (`1991`) |
| `ordre` | classe les `choix` avec ↑ ↓ (donnés dans le désordre !) | numéros dans l'ordre choisi (`2,4,3,1`) |
| `association` | relie chaque `choix` (gauche) à un `associes` (droite) | pour chaque gauche, le numéro de droite (`3,1,2`) |
| `zone` | touche une case de l'image (`image`, grille `colonnes` × `lignes`) | la case (`F2`) |

Majuscules et espaces autour sont ignorés par le serveur (comparateur `egalite`). Ce que le socle apporte, sans rien
de propre au jeu (`x-navinum.epreuve` du champ `solution`) : dépendances `requiert` (une énigme fermée s'ouvre quand
celles qu'elle requiert sont résolues), validation **à deux** (`ensemble` : deux joueurs en 5 s ; seul, deux fois de
suite), indices progressifs d'**équipe** (« Demander un indice »), indices **répartis** entre les joueurs au lancement
(« Partager cet indice », panneau « Indices » : touche I), débriefing (explication et anecdote) pour toute l'équipe
une fois l'énigme résolue, et dans le bilan de fin. Mode `cooperatif` (défaut) : l'équipe gagne si tout est résolu
avant l'échéance (`duree`). **Entraînement seul** : une partie à un seul joueur, lancée sans salon.

Limite connue : une énigme `zone` se règle sur **une** case (le comparateur `egalite` n'accepte qu'une solution par
élément) ; choisir une grille dont une case contient bien la cible.

## Salles (#263)

Configuration `salles` (défaut : les trois salles de « La bibliothèque interdite ») : `id` (celui des portes des
cartes), `titre`, `carte`, `texte` (annoncé à l'entrée) et `requiert` (énigmes à résoudre pour y entrer). On entre
par la première. Devant une porte, le bouton devient « Entrer : … » (Entrée au clavier), ou « Fermée : … » avec les
énigmes qui manquent ; une porte fermée est marquée en rouge au sol, son ouverture est annoncée à toute l'équipe. La
scène Phaser redémarre avec la carte de l'autre salle, le joueur devant la porte du retour.

En équipe, chacun va où il veut : la salle voyage avec les positions et les signaux (`s`). On ne dessine que les
coéquipiers de sa salle ; la ligne « Équipe » dit où sont les autres, et un signal posé dans une autre salle est
annoncé (« Alice (La salle des chroniques) : Aide-moi »). Les objets examinés se comptent sur toute la mission ; une
salle entièrement examinée envoie `salle.exploree` (avec son identifiant). Le verrou des salles est une aide à la
progression : le serveur, lui, refuse de toute façon une énigme fermée (`requiert` des énigmes). Une page rechargée
repart de la première salle.

## Mission (#263)

Configuration `mission` : `titre` (accueil, résultats), `briefing` (montré à chaque joueur au début de la partie ;
vide : pas de briefing) et `alertes` (`{ restant, texte }` : message à toute l'équipe quand il reste ce nombre de
secondes ; défaut : 15, 10 et 5 minutes). Durée par défaut : 25 minutes (`duree`).

« La bibliothèque interdite » (jeu de données `archives-oubliees`) : cinq énigmes, une de chaque type, réparties dans
les salles : le **vestibule** pour la prise en main (le registre, code), la **salle des chroniques** pour l'histoire
(le lutrin, ordre, et le globe, choix, avec des indices répartis), l'**observatoire** pour la science (la lunette,
zone) et l'**épreuve finale à deux** (la vitrine, association, qui requiert toutes les autres). Le scénario PHP vérifie
que la mission se résout de salle en salle sans blocage.

Mission jouée seul (0.16.0, #503) : le bilan finit par le panneau « Rejouer avec d'autres » de la librairie (« Rejouer
seul » relance l'entraînement) ; une salle d'attente créée ou rejointe de là ferme la salle (`fermerSalle()`). En borne :
« Revenir à l'accueil », comme à plusieurs ; joueur en place sur l'écran du musée (`api.auth.joueurDeBorne()`, #5) : « Rejouer » et
« Terminer ».

Résultats de fin : mission réussie ou temps écoulé, temps mis, indices demandés, réponses fausses, énigmes de chaque
joueur, et le débriefing de chaque énigme à déplier. Grille des résultats : libellés (noms des joueurs) sur la moitié de la largeur au plus,
coupés s'ils sont trop longs ; valeurs chiffrées (« 10 min 54 s ») jamais coupées ; le bilan défile dans la fenêtre
sur téléphone (#320).

## Gamification (#263)

Tout est dans le manifeste (`gamification`), rien dans le code du jeu ni dans le socle. À la fin, chaque joueur envoie
`mission.terminee` (`{ groupe, joueur }`) ; règle `scoreSession` : le serveur reprend le résultat de la partie, le
navigateur ne peut rien gonfler. Les gains s'affichent dans le bandeau Navinum.

| Règle | Points ou condition |
|---|---|
| Énigmes résolues, indices utilisés | `trouvesEquipe × 20 + score × 10 − indicesEquipe × 5` (jamais négatif) |
| Mission réussie, temps restant | `50 + restant / 30` (1 XP par 30 s restantes) |
| Sans indice | 30, si l'équipe n'a demandé aucun indice |
| Coopération | `cooperation × 10` (indice de coopération du serveur) |
| Découvertes | `objet.examine` 2, `salle.exploree` 10 : une fois par partie et par objet ou salle (`x-navinum.decouvertes`, #587) ; rejouer les rapporte à nouveau. Sans équipe ni énigmes réglées, une fois par lancement. Un objet doit avoir sa fiche dans la configuration (`objets`) pour rapporter ses points |
| Médailles d'équipe (2 joueurs ou plus) | « Gardiens des archives » (réussite), « Sans un indice », « Contre la montre » (`medailles.rapideSecondes`, 900) |
| Bonus et médaille « En équipe » (#502) | 20 XP à chacun, mission terminée à plusieurs, réussie ou non ; médaille commune aux jeux, une fois |
| Médaille de coopération | « Main dans la main » (`cooperation ≥ medailles.cooperationMin`, 2) |

Les seuils se règlent dans la configuration (`medailles`). Médailles sans illustration pour l'instant (🏅 par défaut).

