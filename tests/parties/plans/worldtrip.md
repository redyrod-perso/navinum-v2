# Plan de partie : WorldTrip (#456)

Script : `specs/worldtrip.spec.js`. Jeu de données : `worldtrip`, première étape « WorldTrip » (le marché). Scène
3D (Babylon.js), rendue sans carte graphique par SwiftShader (`playwright.config.js`). Les positions se lisent dans le
temps réel reçu (`tempsReel`, signal `pos`).

| Partie | Déroulé | Vérifié | Mesuré (seuil proposé) |
|---|---|---|---|
| À 2 | A crée, B saisit le code, A lance ; chacun touche « Entrer » quand la destination est chargée ; A puis B avancent | chacun voit l'autre dans l'équipe, chaque déplacement arrive chez l'autre, chacun voit l'autre dans sa scène (nom au-dessus de son personnage, #533), aucune erreur dans la console | chargement (3 s), entrée (1,5 s), écart de départ (1 s), scène 3D prête (15 s), déplacement vu par l'autre (1 s) |
| Rechargement de B | B recharge sa page en plein voyage | B revient dans le voyage du groupe (pas sur l'écran d'entrée), ses déplacements et ceux de A circulent de nouveau, chacun revoit l'autre dans sa scène | retour dans la scène (15 s), déplacements |

Non couvert : « une action commune » (mission de l'équipe, destination suivante). Elle demande d'aller parler à un
personnage de la scène ; à ajouter avec un repère de test, à décider.
