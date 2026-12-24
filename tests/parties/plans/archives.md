# Plan de partie : Les Archives oubliées (#456)

Script : `specs/archives.spec.js`. Jeu de données : `archives-oubliees`, étape « Les Archives oubliées ». Joué en
paysage (844×390). La salle est un canvas (Phaser) : les positions se lisent dans le temps réel reçu (`tempsReel`,
signal `position`).

| Partie | Déroulé | Vérifié | Mesuré (seuil proposé) |
|---|---|---|---|
| À 2 | A crée, B saisit le code, A lance ; chacun ferme le briefing et le tutoriel ; A puis B se déplacent | départ chez les deux (« Énigmes : 0 / 5 »), même chronomètre, chaque déplacement arrive chez l'autre, aucune erreur dans la console | chargement (3 s), entrée (1,5 s), écart de départ (1 s), écart des chronomètres (1 s), déplacement vu par l'autre (1 s) |
| Téléphone d'entrée de gamme | B en 4G simulée et processeur ×4 | idem | chargement de B (8 s), écart de départ, déplacements |
| Après une mission seul (#503) | mission d'une énigme (`parties-test`, `?debug`) : A finit seul, « Rejouer seul », finit, « Créer une partie » ; B entre par le code | salle d'attente (pas de départ tout seul), puis une seule salle chez chacun | - |

Non couvert : « une énigme résolue par A est vue par B ». Il faudrait conduire l'archiviste jusqu'à un objet de la
salle ; ce serait possible avec un repère de test (position des objets) exposé par le jeu, à décider.
