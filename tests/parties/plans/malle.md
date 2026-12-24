# Plan de partie : La malle à ranger (#456)

Script : `specs/malle.spec.js`. Jeu de données : `parties-test`, étape « Malle à ranger (parties de test) » : un
entrepôt facile de 3 caisses, 30 s (zones, marchandises et carnet recopiés de `rangement-voyage`). Le plateau est un
canvas : les positions des dockers se lisent dans le temps réel reçu (`tempsReel`, signal `pos`).

| Partie | Déroulé | Vérifié | Mesuré (seuil proposé) |
|---|---|---|---|
| À 2 | A crée, B saisit le code, A lance ; A puis B se déplacent ; fin au temps | l'entrepôt s'ouvre chez les deux, chaque déplacement arrive chez l'autre, même score d'équipe à la fin, aucune erreur dans la console | chargement (3 s), entrée (1,5 s), écart d'ouverture (500 ms), déplacement vu par l'autre (1 s) |
| L'arbitre part (#441) | A (hôte et arbitre) ferme son onglet en pleine partie | B continue (ses déplacements partent toujours) et l'entrepôt se termine au temps : B a pris la main d'arbitre | déplacement de B après le départ (1 s), fin de l'entrepôt après le départ |
| Même joueur dans deux onglets (cas 1) | A ouvre le jeu une seconde fois dans un autre onglet, puis lance depuis le premier | aucun onglet bloqué en « Préparation de l'entrepôt… », le second dit « Ce jeu est déjà ouvert dans un autre onglet » (un seul onglet par jeu et par joueur, #506), la partie va au bout | contenu du second onglet |
| Après une partie seul (#503) | A finit avec le bot, puis « Rejouer seul » ; ou « Créer une partie », B entre par le code | panneau « Rejouer avec d'autres » ; nouvel entrepôt ouvert ; à deux : « Quitter l'équipe » | écart d'ouverture (500 ms) |

Non couvert : « un objet rangé par A est vu par B ». Pousser une caisse jusqu'à sa zone demande de connaître le
plateau tiré par le serveur ; ce serait possible avec un repère de test exposé par le jeu, à décider.
