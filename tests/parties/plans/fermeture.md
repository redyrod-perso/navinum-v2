# Plan de partie : partie fermée pendant une veille (#609)

Script : `specs/fermeture.spec.js`, dans tous les jeux multijoueurs. Jeux de données : ceux des autres scripts
(`parties-test`, `archives-oubliees`, `worldtrip`). Téléphone en 375 × 812 (Archives : 812 × 375).

| Partie | Déroulé | Vérifié |
|---|---|---|
| Salle d'attente | l'hôte crée, sa page dort (gelée, réseau coupé), la partie est supprimée, il revient | « Ta partie s'est arrêtée pendant ton absence », une nouvelle partie se crée |
| Seul, par jeu | « Jouer seul », veille plus longue que le minuteur du jeu, suppression, réveil en plein jeu | même message, sans erreur brute en plus, sur l'accueil du jeu (WorldTrip : « Mission arrêtée »), rien à reprendre au rechargement, aucune erreur dans la console |
| À deux, par jeu (`NAVINUM_ABANDON=1`) | A et B jouent, les deux dorment ; la tâche planifiée du worker ferme la partie ; les deux reviennent | la partie est vraiment close, message chez les deux, ils refont une partie ensemble |

La dernière demande un **worker** à côté du serveur d'essai (`messenger:consume scheduler_default`, avec `MERCURE_URL`
vers le hub du serveur d'essai) et dure le délai de retour de chaque jeu, plus une à deux minutes (WorldTrip : un quart d'heure) :

```bash
NAVINUM_ABANDON=1 npx playwright test specs/fermeture.spec.js --fully-parallel --workers=3
```
