# Plan de partie : Quiz (#456)

Script : `specs/quiz.spec.js`. Jeux de données : `parties-test` (deux étapes, #591) et `test-minimal` (thème « Histoire », 10 questions). Deux joueurs invités,
Alice (A, hôte) et Bruno (B), chacun dans son navigateur.

| Partie | Déroulé | Vérifié | Mesuré (seuil proposé) |
|---|---|---|---|
| À 2 par le code | A crée, B saisit le code ; A lance (thème Histoire) ; à chaque question, les deux répondent | même question chez les deux, même classement à la fin, aucune erreur dans la console | chargement (3 s), entrée de B vue par A (1,5 s), écart de départ (1 s), écart par question, médiane (1 s) et max |
| Entrée par le lien | B ouvre `?nvgroupe=<code>` | B entre directement dans la partie ; fin identique | entrée par le lien (3 s) |
| Veille de B | à la question 3, B est caché et hors ligne 5 s puis réveillé | la partie continue chez B ; fin identique | écart à la reprise (1 s) |
| Rechargement de B | à la question 3, B recharge sa page | B revient à la question en cours, avec son score (`partie.reprendre()`, #505) et le temps qui lui restait (#566) | retour dans la partie (3 s) |
| « Reprendre » (#566) | A joue seul, répond à la question 1, s'absente 16 s, revient et touche « Reprendre » | question 2 (pas la 1), avec le temps restant | - |
| Temps par question (#586) | A joue seul en 375×812 : répond à la question 1, laisse passer le temps de la 2, répond à la 3 à la dernière seconde avec un réseau ralenti de 5 s | « Bonne réponse », puis deux fois le même écran « Temps écoulé » avec la bonne réponse ; la question 4 arrive | - |
| Réseau coupé (#586) | A répond à la question 1 hors ligne, le réseau revient | message de connexion perdue, puis la réponse compte | - |
| « Rejouer » trois fois | trois parties de suite sans recharger, « Rejouer » puis nouvelle partie | chaque fin identique | durée de chaque partie ; tas JS de A après chaque partie, hausse (25 %) |
| Tailles d'écran | A en 375×812, B en 640×360 ; à la question 3, A passe en 812×375 | rien ne déborde, les réponses restent entières dans l'écran ; fin identique | — |
| Téléphone d'entrée de gamme | B en 4G simulée et processeur ×4 | fin identique | chargement de B (8 s), entrée, écarts |
| Partie d'une autre étape (#591) | A lance « Quiz A », B « Quiz B » (375×812), C n'a pas de lancement ; B entre par le code, C par le lien ; A lance ; B rouvre ensuite « Quiz B » | la page de B change une seule fois ; mêmes questions pour les trois ; au retour, B est conduit dans sa partie | - |
| « Rejouer seul », puis à deux (#503) | A joue seul « Quiz A » (375×812), « Rejouer seul », puis « Créer une partie » ; B entre par le code | panneau « Rejouer avec d'autres » à la fin ; rien de la partie d'avant ; à deux : podium, sans panneau | - |
| Parties ouvertes à la fin (#503) | Malo ouvre sa partie ; Nour finit seule et touche « Rejoindre », d'abord refusée (partie complète), puis acceptée | refus : le résultat et le message restent ; puis salle d'attente de Malo | - |
| Partie ouverte, par le portail (#499) | Malo ouvre sa partie ; Nour suit le lien de la liste du portail et touche « Rejoindre la partie » dans la présentation du jeu | Nour entre directement dans la salle d'attente de Malo | - |
| Fini avant les autres (#609) | A et B en 375×812, « Quiz A » : A finit la première, B ensuite ; deuxième partie : A quitte l'écran de fin pendant que B joue ; troisième partie : A ferme sa page dès qu'elle a fini | « Les autres jouent encore » chez A, puis ses gains avec la victoire et « En équipe » ; ensuite A reste première au classement de B ; XP de A, lus sur le serveur, comptés une fois à chaque partie | - |

Ce que les tests unitaires couvrent déjà (codes faux, parties pleines, scores contrôlés…) n'est pas refait ici.
