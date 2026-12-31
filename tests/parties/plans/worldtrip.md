# Plan de partie : WorldTrip (#456)

Script : `specs/worldtrip.spec.js`. Jeu de données : `worldtrip`, première étape « WorldTrip » (le marché). Scène
3D (Babylon.js), rendue sans carte graphique par SwiftShader (`playwright.config.js`). Les positions se lisent dans le
temps réel reçu (`tempsReel`, signal `pos`).

| Partie | Déroulé | Vérifié | Mesuré (seuil proposé) |
|---|---|---|---|
| À 2 | A crée, B saisit le code, A lance ; chacun lit le tutoriel jusqu'au bout, puis touche « Entrer » quand la destination est chargée ; A puis B avancent | chacun voit l'autre dans l'équipe, chaque déplacement arrive chez l'autre, chacun voit l'autre dans sa scène (nom au-dessus de son personnage, #533), aucune erreur dans la console | chargement (3 s), entrée (1,5 s), écart de départ (1 s), scène 3D prête (15 s), déplacement vu par l'autre (1 s) |
| Rechargement de B | Tutoriel lu par les deux ; B recharge sa page en plein voyage | le tutoriel déjà lu ne revient pas ; B revient dans le voyage du groupe (pas sur l'écran d'entrée), ses déplacements et ceux de A circulent de nouveau, chacun revoit l'autre dans sa scène | retour dans la scène (15 s), déplacements |
| Quitter le groupe (#532) | B quitte le groupe par le menu, puis recharge | B continue seul, et revient seul (écran d'entrée) au rechargement | — |
| Choix du niveau (#574) | Marseille ; A et B ont déjà fini le niveau 1 (mémoire) ; A coche « 2 · Toute la ville » sur l'écran de chargement, puis « Entrer » ; B entre ensuite, puis recharge sa page | B voit les cartes en lecture seule, le choix de A en direct, « Entrer » inactif jusqu'à ce que A entre ; tous deux jouent au niveau 2, rappelé dans le menu de B ; après le rechargement, B retrouve ce niveau sans choix | — |
| Second niveau fermé (#697) | Marseille ; seule A a déjà fini le niveau 1 ; B part avant le départ | « 1 joueur sur 2 a fini Premiers pas : il en faut 2 » chez les deux, carte inactive ; B parti, A peut la cocher et entre au niveau 2 | — |
| Ferry-boat à deux (#547) | Grande scène de Marseille (étape du parcours « Marseille vers 1880 », `?debug`) ; A et B posés au quai du passeur ; A va au passeur par « Autour de moi », bouton d'action, « Monter à bord » ; B touche « Monter à bord » dans la bulle ; A « Partir », puis « Passer la traversée » | B en affichage téléphone (390 × 844, toucher, `pointer: coarse`) ; invitation chez B, « Tu es à bord », 2 passagers chez A, seul le lanceur peut passer la traversée, les deux descendent en face (place aux Huiles), aucune erreur dans la console | invitation vue par B (2 s), tout le bateau descendu en face après « Passer » (5 s) |
| Ferry-boat, panneau ouvert (#535) | Même partie ; B ouvre son carnet avant que A lance le bateau, le ferme, puis monte | pas d'invitation chez B tant que le carnet est ouvert (page inerte) ; elle revient à la fermeture et le bouton répond au toucher ; puis même traversée | idem |
| Tramway à deux (#555) | Grande scène de Bordeaux (`?scene=bordeaux`, `?debug`) ; A et B posés à l'arrêt « Place de la Bourse », chacun ouvre le panneau du cocher ; A choisit Saint-Michel et monte ; B monte par son panneau resté ouvert ; A « Partir », puis « Passer le trajet » | le panneau de B annonce la voiture de A et cache le choix de l'arrêt ; 2 passagers, même voiture, pas de « Descendre » à plusieurs, tous descendent à Saint-Michel, aucune erreur dans la console | — |
| Partie d'une autre étape (#591) | A lance Bordeaux ; B arrive de Marseille par le code, ou du lien sans lancement (375×812) ; chacun lit le tutoriel | la page de B change une seule fois ; même ville pour les deux, chacun voit l'autre dans sa scène | - |
| Refusé dans une autre ville (#790) | B a une mission à Bordeaux ; il tape des codes faux, en efface, en colle un, puis entre celui de A (Marseille), qui lance pendant le changement de page (375×812) | après un refus, la saisie repart aussitôt ; à Marseille, B lit le refus et la page ne repart pas seule ; « Revenir à ta partie » le ramène à sa mission |
| Rejouer avec d'autres (#503) | Le marché (375×812, `?debug&tutoriel=non`) ; A finit seul la mission de Rosa ; panneau de fin, menu, code inconnu ; A crée une partie, B y entre, la mission se refait à deux ; tous deux quittent le groupe ; B crée une seconde partie, A y entre avec le code depuis le panneau, la mission se refait encore | « Voyage terminé » après la réussite, jamais à deux ; code refusé : le panneau reste ; XP pour chacun aux deux parties, sans recharger la page ; aucune erreur dans la console | - |
| Revenir en partie (#842) | Le marché (375×812) ; B ouvre le menu, ferme sa page et la rouvre aussitôt, puis « une heure après » (dates de l'appareil reculées), puis par `?nvnouvelle=1` ; A joue toujours | le menu donne le code et la façon de revenir ; retour en silence, puis par « Une partie t'attend » ; « Nouvelle partie » dit qu'Alice joue encore, « Reprendre » ramène, un second « Nouvelle partie » quitte l'équipe | - |
| Lien d'une partie ouverte (#503) | Malo ouvre sa partie ; Nour, connecté sur le portail mais inconnu du jeu, ouvre `?nvouverte=<id>` | passage par la connexion du portail, puis salle d'attente de Malo ; paramètre retiré de l'adresse | - |

Les deux parties du ferry-boat échouent sur le build d'avant #535 (vérifié le 22/12 : ni « Tu es à bord », ni
bouton « Monter à bord » utilisable après la fermeture du carnet) et réussissent après. Le quai du passeur est à 260 m
du départ et le voyage rapide n'y mène pas (lieu à découvrir) : les deux voyageurs y sont posés par la téléportation
de recette de `?debug` (`window.worldtrip.jeu.monde.teleporter`), tout le reste passe par l'interface.

**Tutoriel** (#531, #625) : il s'ouvre par-dessus l'écran de chargement la première fois qu'un joueur vient, et recouvre
« Entrer ». Les joueurs des parties sont toujours nouveaux. Dans les parties « À 2 », « Rechargement de B » et « Partie d'une
autre étape », chacun le lit comme un vrai joueur, de « Suivant » à « Terminer » (`lib/worldtrip.js`, au moins deux écrans
exigés). Les autres l'ouvrent avec `tutoriel=non`. La destination charge pendant la lecture : « scène 3D prête » se compte
après elle dans les parties qui le lisent, depuis le lancement dans les autres (« Quitter le groupe »).

**Retour de B après un rechargement** (seuil 15 s) : 8,5 à 9,7 s sur six essais du 25/12, et une
fois 13,5 s (rendu logiciel, deux scènes sur un PC). Jusqu'à 16 s quand le PC faisait autre chose : au-delà du seuil, refaire la
mesure au calme avant de chercher un défaut.

Non couvert : la destination suivante, ensemble.
