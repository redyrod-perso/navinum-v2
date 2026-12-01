# Revue 2 : socle et librairie `@navinum/api` (01/12/2026)

Ticket : #206 (parent #204). Code relu : `main` au 01/12/2026, librairie 0.37.0.

## Périmètre

- Socle générique : noms ou comportements de jeu dans `src/`, `config/`, `templates/`, les routes et la librairie ;
  ce que couvre `SocleGeneriqueTest`.
- Librairie : séparation `resources/` (HTTP) / `modules/` (logique), API publique, JSDoc, README, CHANGELOG, code
  mort, méthodes obsolètes ; correspondance du bundle.
- Format des erreurs d'API et catalogue des codes.
- Dette : couleurs en dur, doublons, services avec état (mode worker), tests manquants.
- Performance : requêtes N+1, lenteur de la configuration après un redémarrage.

## Ce qui est sain (vérifié)

- **Socle générique** : un grep complet, insensible à la casse, des noms de jeux (quiz, sept-différences, dévoilement,
  trouvailles, croquis, jeux de données) ne trouve rien dans `src/`, `config/`, `templates/`, `assets/controllers` ni
  dans la librairie, hors mots génériques. Les comportements propres à un jeu passent par `x-navinum.epreuve`,
  `verification`, `revele`, `secret` et `titre`.
- **Bundle** : `npm run build` dans une copie donne un fichier identique octet pour octet à
  `public/build/navinum-api.js`. La CI fait le même contrôle.
- **Tests de la librairie** : 70 tests, 0 échec. Le CHANGELOG est à jour (0.37.0, même version que `package.json`).
- **Erreurs** : `SessionController`, comptes, médailles et mémoire utilisent `{ error, code }` avec des codes du
  catalogue.
- **Mode worker** : pas de service avec un état propre à une requête. Les états volontaires sont `SignalWorker`
  (limiteur par worker), `FournisseursOAuth` (cache dérivé de l'environnement) et `JeuxDeDonnees`, réinitialisé à
  chaque appel et utilisé seulement en CLI ou dans l'admin.
- **N+1** : `Portail::catalogue` charge parcours, étapes et interactifs en jointure. Seul l'organisateur de chaque
  exposition reste chargé à la demande, ce qui est mineur.

## Lenteur de la configuration (environ 6 s après un redémarrage en prod)

**Non reproduite en local** : `GET /api/interactifs/{id}/configuration` répond en 4 à 16 ms (47 ms au premier appel).
Le chemin de la requête ne fait ni appel réseau, ni validation de schéma : un `find` Doctrine, une fusion de tableaux
et `MediasConfiguration::publique`.

Pistes, non prouvées : cache Symfony ou opcache froid au premier appel d'un worker, première connexion à PostgreSQL,
cache des métadonnées d'API Platform à reconstruire.

À mesurer en prod : `curl -w '%{time_starttransfer}'` juste après `docker restart`, puis une deuxième fois. Si seul le
premier appel est lent, un appel de chauffe dans la procédure de déploiement suffit. Remarque : `docker-entrypoint.sh`
n'est référencé par aucun Dockerfile ni compose, il est probablement mort.

## Tickets créés

| Ticket | Gravité | Sprint |
|---|---|---|
| #216 Librairie : retirer les méthodes qui appellent des routes inexistantes et les méthodes obsolètes | important | 7 |
| #218 Garde-fou du socle générique : vérifier tout `src/` et toute la librairie | important | 7 |
| #217 Librairie : sortir la logique de `resources/` vers des modules | important | 9 |
| #219 Erreurs d'API : codes manquants ou hors catalogue | mineur | 9 |
| #220 Librairie et thème : README incomplet, couleur en dur dans `.nv-medaille`, chemin faux dans `CLAUDE.md` | mineur | 9 |

Aucun défaut bloquant : le socle est une base saine pour les 8 nouveaux jeux.

## Recommandations

1. Avant le sprint 8 : #216 (que les jeux ne copient pas d'appels morts) et #218 (garde-fou sur tout le moteur).
2. Faire générer la table des méthodes du README depuis la JSDoc, pour qu'elle ne dérive plus.
3. Un test PHP qui vérifie que chaque code d'erreur émis existe dans `Erreurs.js` (inclus dans #219).
