# Plan : essai de charge, plusieurs jeux en même temps (#449)

Scripts : `etapes/` (navigateurs) et `charge/` (joueurs simulés). Vraies étapes du portail, invités « Charge … »
réutilisés. Aucun nombre de joueurs ni résultat de capacité n'est écrit ici : ils restent hors du dépôt public.

| Étape | Commande | Vérifié | Mesuré (seuil proposé) |
|---|---|---|---|
| Repère | `--etapes`, serveur au calme | chaque jeu se lance, se joue et se quitte sur sa vraie étape ; aucune erreur du jeu dans la console ; aucun bouton hors de l'écran ; tutoriel de WorldTrip lu en entier par un nouveau joueur | images par seconde de chaque appareil ; chargement (5 s, 10 s pour l'Android lent), entrée vue par le créateur (2 s), tous en jeu (30 s, scènes 3D comprises), réception (95e centile, 1 s), API (95e centile, 1 s) |
| Tous les jeux ensemble | `--ensemble`, tours 1 et 2 | idem, à 14 navigateurs ; aucun événement reçu par un joueur et pas par l'autre | idem, à comparer au repère |
| Montée en charge | `--charge --paliers …` | départ, positions, état partagé, coupure de 5 s et reprise | API et réception (95e centile, 1 s), événements perdus (1 %), réponses 5xx (5 %) |
| Historique du hub | `--historique` | un joueur d'une partie calme, coupé pendant que d'autres publient, retrouve les écritures manquées, sinon l'état relu par la librairie est à jour | événements publiés pendant la coupure, retrouvés, renvoyés en double |

Délai de réception : dans les navigateurs, de la publication (date de l'événement, décalage d'horloge mesuré) à l'arrivée
dans la page ; pour les joueurs simulés, de l'envoi à l'arrivée (même horloge), donc aller compris.

Limites : `--ensemble` ne coupe pas le réseau des navigateurs (les scripts complets le font, un jeu à la fois) ; les
joueurs simulés n'ont pas de page, leur retour après une coupure relance le flux comme le ferait l'événement `online`.
