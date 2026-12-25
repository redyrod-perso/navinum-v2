# Plan de partie : 7 différences (#456)

Script : `specs/sept-differences.spec.js`. Jeu de données : `parties-test`, étape « 7 différences (parties de
test) » : scène « cabinet » seule, mode course, 90 s. Lancée comme depuis le portail (`?nv=`). Les positions des
différences sont recopiées du jeu de données dans le script : le serveur ne les donne jamais au navigateur.

| Partie | Déroulé | Vérifié | Mesuré (seuil proposé) |
|---|---|---|---|
| Course à 2 | A crée, B saisit le code, A lance ; A et B trouvent les 7 différences à tour de rôle (clic sur l'image) | chaque différence comptée chez les deux, même classement final, aucune erreur dans la console | chargement (3 s), entrée (1,5 s), écart de départ (500 ms), différence vue par les deux : médiane (1 s) et max |
| Veille de B | B s'endort (caché, hors ligne 5 s) juste avant que A trouve la 3e différence ; au réveil, B trouve la 4e | B voit la 3e au réveil, sa 4e est vue par A ; fin identique | rattrapage au réveil (8 s), différence de B réveillé (1 s) |
| Téléphone d'entrée de gamme | B en 4G simulée et processeur ×4 | chaque différence comptée chez les deux, fin identique (échouait parfois : #507, #624, corrigés) | chargement de B (8 s), écart de départ, propagation |
| Réponse en retard (#624) | La réponse au toucher de B (6e différence) est retenue ; A trouve la 7e ; la réponse arrive | B lit son verdict, son compteur reste à 7, fin identique | - |
| « Rejouer seul », puis à deux (#503) | A finit seul, « Rejouer seul », finit, « Créer une partie » ; B entre par le code | panneau « Rejouer avec d'autres » à la fin ; à deux : classement, sans panneau | - |

La partie à 3 joueurs et la veille pendant une pause (#428) sont jouées sur Dévoilement.
