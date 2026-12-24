# Plan de partie : Dévoilement (#456)

Script : `specs/devoilement.spec.js`. Jeu de données : `parties-test`, étape « Dévoilement (parties de test) » : deux
manches de 20 s, un rôdeur, objectif hors d'atteinte (la manche finit au temps). Lancée comme depuis le portail
(`?nv=`), pour que chaque joueur ait la configuration de l'étape. Joueurs invités, Alice hôte.

| Partie | Déroulé | Vérifié | Mesuré (seuil proposé) |
|---|---|---|---|
| À 2 par le code | A crée, B saisit le code, A lance ; A puis B capturent une zone au clavier ; fin de manche au temps, cartel, « Manche suivante » ; manche 2 ; « Voir le résultat » | même classement final, aucune erreur dans la console | chargement (3 s), entrée (1,5 s), écart de départ des manches 1 et 2 (500 ms), capture vue par l'autre (1 s), images par seconde |
| Veille à l'annonce (#428) | B s'endort (caché, page gelée, hors ligne 20 s) avant la fin de la manche 1 : l'hôte annonce la manche 2 pendant son sommeil ; au réveil, B touche « Reprendre la partie », puis cartel et « Manche suivante » | B part à la manche 2 avec A et joue (sa capture est vue par A) ; fin identique | écart de départ de la manche 2 (500 ms), capture de B réveillé (1 s) |
| À 3 joueurs | Chloé entre aussi par le code | départs communs, capture de C vue par A et B, fin identique chez les trois | écarts de départ, propagation |
| Téléphone d'entrée de gamme | B en 4G simulée et processeur ×4 | fin identique | chargement de B (8 s), images par seconde de B, écarts, propagation |
| « Commencer maintenant » (#541) | à 2, fin de la manche 1 : A (hôte) voit le bouton sur l'attente, B seulement le décompte ; A le touche | les deux partent ensemble à la manche 2 sans attendre les 50 s, B joue (capture vue par A), fin identique | écart de départ de la manche avancée (500 ms), délai clic → manche 2 (6 s) |
| Seul : « Commencer maintenant » (#541) | « Jouer seul », fin de la manche 1, cartel, bouton | la manche 2 part dès son chargement (sans « Départ dans ») | délai clic → manche 2 (3 s) |
| Après une partie seul (#503) | A finit seul, « Créer une partie », B entre par le code ; ou A abandonne puis « Rejouer seul » | la manche 1 dure ses 20 s et la manche 2 est annoncée ; une partie repart | - |

Entre deux manches, la pause (environ 50 s, lecture du cartel) est celle du jeu, sauf si l'hôte touche « Commencer
maintenant » : une partie dure 2 min environ.

**Limite (#428)** : ce scénario réussit aussi sur la version d'avant #428 (essayé le 18/12 en servant le build de
Dévoilement et la librairie de `015004c^1`). Une coupure réseau ferme le flux, et la librairie se reconnecte puis
relit l'état. Le défaut de #428 venait d'un flux « à moitié mort » (connexion ouverte, plus rien ne passe), que le
navigateur ne sait pas simuler sans un relais qui avale les messages du hub. Ce cas reste couvert par les tests de la
librairie (`library.test.cjs`, relecture au retour et attente garantie).
