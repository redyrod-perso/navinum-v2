# Plan de partie : WorldTrip (#456)

Script : `specs/worldtrip.spec.js`. Jeu de données : `worldtrip`, première étape « WorldTrip » (le marché). Scène
3D (Babylon.js), rendue sans carte graphique par SwiftShader, ou par la carte avec `--carte-graphique`
(`lib/navigateurs.js`). Les positions se lisent dans le
temps réel reçu (`tempsReel`, signal `pos`).

| Partie | Déroulé | Vérifié | Mesuré (seuil proposé) |
|---|---|---|---|
| À 2 | A crée, B saisit le code, A lance ; chacun touche « Entrer » quand la destination est chargée ; A puis B avancent | chacun voit l'autre dans l'équipe, chaque déplacement arrive chez l'autre, chacun voit l'autre dans sa scène (nom au-dessus de son personnage, #533), aucune erreur dans la console | chargement (3 s), entrée (1,5 s), écart de départ (1 s), scène 3D prête (15 s), déplacement vu par l'autre (1 s) |
| Rechargement de B | B recharge sa page en plein voyage | B revient dans le voyage du groupe (pas sur l'écran d'entrée), ses déplacements et ceux de A circulent de nouveau, chacun revoit l'autre dans sa scène | retour dans la scène (15 s), déplacements |
| Quitter le groupe (#532) | B quitte le groupe par le menu, puis recharge | B continue seul, et revient seul (écran d'entrée) au rechargement | — |
| Choix du niveau (#574) | Marseille ; A coche Explorateur sur l'écran de chargement, puis « Entrer » ; B entre ensuite, puis recharge sa page | B voit les cartes en lecture seule, le choix de A en direct, « Entrer » inactif jusqu'à ce que A entre ; tous deux jouent en Explorateur, rappelé dans le menu de B ; après le rechargement, B retrouve ce niveau sans choix | — |
| Ferry-boat à deux (#547) | Grande scène de Marseille (étape du parcours « Marseille vers 1880 », `?debug`) ; A et B posés au quai du passeur ; A va au passeur par « Autour de moi », bouton d'action, « Monter à bord » ; B touche « Monter à bord » dans la bulle ; A « Partir », puis « Passer la traversée » | B en affichage téléphone (390 × 844, toucher, `pointer: coarse`) ; invitation chez B, « Vous êtes à bord », 2 passagers chez A, seul le lanceur peut passer la traversée, les deux descendent en face (place aux Huiles), aucune erreur dans la console | invitation vue par B (2 s), tout le bateau descendu en face après « Passer » (5 s) |
| Ferry-boat, panneau ouvert (#535) | Même partie ; B ouvre son carnet avant que A lance le bateau, le ferme, puis monte | pas d'invitation chez B tant que le carnet est ouvert (page inerte) ; elle revient à la fermeture et le bouton répond au toucher ; puis même traversée | idem |
| Tramway à deux (#555) | Grande scène de Bordeaux (`?scene=bordeaux`, `?debug`) ; A et B posés à l'arrêt « Place de la Bourse », chacun ouvre le panneau du cocher ; A choisit Saint-Michel et monte ; B monte par son panneau resté ouvert ; A « Partir », puis « Passer le trajet » | le panneau de B annonce la voiture de A et cache le choix de l'arrêt ; 2 passagers, même voiture, pas de « Descendre » à plusieurs, tous descendent à Saint-Michel, aucune erreur dans la console | — |
| Partie d'une autre étape (#591) | A lance Bordeaux ; B arrive de Marseille par le code, ou du lien sans lancement (375×812) | la page de B change une seule fois ; même ville pour les deux, chacun voit l'autre dans sa scène | - |

Les deux parties du ferry-boat échouent sur le build d'avant #535 (vérifié le 22/12 : ni « Vous êtes à bord », ni
bouton « Monter à bord » utilisable après la fermeture du carnet) et réussissent après. Le quai du passeur est à 260 m
du départ et le voyage rapide n'y mène pas (lieu à découvrir) : les deux voyageurs y sont posés par la téléportation
de recette de `?debug` (`window.worldtrip.jeu.monde.teleporter`), tout le reste passe par l'interface.

Non couvert : « une action commune » (mission de l'équipe, destination suivante). Elle demande d'aller parler à un
personnage de la scène ; à ajouter avec un repère de test, à décider.

Tutoriel (#531) : les joueurs sont nouveaux à chaque partie, chacun le lit donc jusqu'au bout avant « Entrer » (au moins deux
écrans exigés, `lib/worldtrip.js`) ; après un rechargement, il ne revient pas.
