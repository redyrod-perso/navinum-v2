# Administration

> Médiathèque, santé, jeux de données, rôles de l'admin, nettoyage de l'héritage V1. Index et règles communes : `CLAUDE.md`. À tenir à jour avec le code.

- **Médiathèque (#83)** : Admin › Médiathèque (`MediaAdminController`, service `Mediatheque`, entité `Media`).
  Fichiers dans `public/medias/AAAA/MM/<uuid>.<ext>` (**hors git**, à sauvegarder avec la base), contrôlés d'après
  leur contenu (JPEG, PNG, WebP, GIF, SVG nettoyé par `enshrined/svg-sanitize`), 8 Mo et 6 000 px au plus,
  miniature WebP 480 px (extension PHP **gd**, image Docker). Titre, texte alternatif, auteur, source, licence.
  Champs image des formulaires : `ImageMediaType` (aperçu + sélecteur). Suppression réservée à ROLE_ADMIN et
  refusée tant que l'image est utilisée (médaille, interactif, exposition, et champs `navinum-media` des
  configurations d'un interactif ou d'une étape, #223 ; `app:jeu retirer` garde aussi une image utilisée ailleurs). Les entités gardent l'adresse relative `/medias/…` ; ce qui sort de
  Navinum (interactifs, webhooks) passe par `AdressesMedias::absolue()`. `/medias/*` servi avec CSP `sandbox`,
  lisible en CORS par le seul sous-domaine des interactifs (moteurs de jeu, #232).
- **Validation des formulaires (#222)** : chaque champ obligatoire a sa contrainte sur l'entité (`Assert\NotBlank`,
  `Assert\Length`, `UniqueEntity` pour les libellés uniques : expositions, parcours, interactifs, organisateurs,
  flottes, adresse MAC des périphériques, UID des badges RFID) et `'empty_data' => ''` dans le formulaire : un champ
  vide ou en double réaffiche le formulaire avec un message (422), jamais une erreur 500 (`AdminCrudTest`).
- **Héritage V1 supprimé (nettoyage)** : entités et tables sans usage retirées (synchronisation `DeleteLog`/`SyncLog`,
  `Rulerz*`, `Notification`, `SentMessage`, `TemplateMail`, `Evenement`, `ExpositionVisiteurNeeds`), anciennes pages
  publiques et `base.html.twig`. Restent à traiter à part : champs `is_tosync`, `Visite`, `Peripherique`/`Flotte`
  (refonte en postes connectés).

- **Santé (#86)** : Admin › Réglages › Santé (`App\Sante\Sante`, ROLE_ADMIN) — base, worker (signal de vie en cache
  écrit par `SignalWorker` à chaque tour de boucle, muet au-delà de 2 min), hub Mercure, file d'envoi, envois en
  échec (file `failed` : réessayer ou supprimer depuis l'admin), webhooks en échec, espace disque. Alerte sur le
  tableau de bord (échecs, worker arrêté).
- **Jeux de données (#84)** : `data/jeux/<nom>/jeu.yaml` + images, chargés par `App\JeuxDeDonnees\JeuxDeDonnees`
  (commande `app:jeu`). Éléments suivis (`jeu_donnees_element`) : recharger met à jour, retirer supprime exactement
  ce qui a été créé ; interactif et typologie existants partagés sans modification ; conflit de nom refusé ;
  transaction. `--dry-run` vaut pour `charger` et `retirer` (transaction annulée, aucun fichier touché) ; `retirer`
  demande une confirmation (`-n` pour un script). `demo-musee` (dev, prod), `test-minimal` (tests : `$this->chargerJeu()` du `DatabaseTestTrait`).

### Rôles de l'admin

- `ROLE_ADMIN` : tout. `ROLE_ORGANISATEUR` : expositions de son organisateur (éditeur ou diffuseur) et leurs parcours.
  Un compte organisateur sans organisateur (le sien a été supprimé) ne peut plus se connecter (`UserChecker`) et ne
  voit aucune exposition. Les formulaires ne proposent que ce qui appartient à l'organisateur ; le lien entre un
  parcours et ses expositions se fait depuis le formulaire du parcours (`ParcoursType`, option `restreint`).
- **Formulaire d'exposition (#228)** : pour un organisateur, l'éditeur d'une exposition qu'il crée est son
  organisateur (pas de champ éditeur) ; il ne change pas l'éditeur d'une exposition existante. Le diffuseur se choisit
  parmi son organisateur et celui déjà enregistré par un admin (`ExpositionType`, options `organisateur`,
  `diffuseurActuel`, `restreint`). Seul l'admin choisit librement l'éditeur et le diffuseur.
- **Cloisonnement vérifié par test (#228)** : `tests/Functional/AdminCloisonnementTest.php` lit toutes les routes
  `admin_*` (et `/admin/*`) du routeur ; chacune doit avoir une règle dans `REGLES` (`admin`, `ressource`, `liste`,
  `creation`, `commun`), sinon le test échoue. Une route qui n'accepte que POST déclare l'identifiant de son jeton CSRF
  dans `JETONS` : les requêtes portent un jeton valide, c'est donc le périmètre qui refuse. **Nouvelle route de
  l'admin → lui donner sa règle.**
- Comptes en base (`admin_user`) ; plus d'utilisateur en mémoire.
