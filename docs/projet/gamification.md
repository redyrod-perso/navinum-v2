# Gamification

> XP, médailles, règles JSON, scores contrôlés par le serveur. Index et règles communes : `CLAUDE.md`. À tenir à jour avec le code.

### Gamification (XP, médailles) — implémentée (#7)

- **Règles en JSON dans `Interactif.gamification`**, éditées dans l'admin (Interactifs › 🏆, formulaire généré depuis
  `App\Gamification\RulesSchema`, validation serveur de la structure et de la syntaxe des expressions) :
  ```json
  { "xp": [{ "evenement": "quiz.completed", "points": "score * 10", "typologie": "Joueur", "si": "victoire" }],
    "medailles": [{ "medaille": "Sans faute", "evenement": "quiz.completed", "si": "score == total" }],
    "attribuables": ["Explorateur"] }
  ```
- `evenement` exact ou préfixe (`quiz.*`) ; `points` et `si` sont des expressions sur les données de l'événement,
  évaluées par `SafeExpressionLanguage` (ExpressionLanguage **sans** `constant()`/`enum()`, seules `min`, `max`,
  `round`, `abs` ; variables scalaires uniquement : **aucune exécution de code**). Points arrondis, bornés à 0..100 000.
- `GamificationEngine` (logique pure, testée) décide ; `GamificationService` enregistre une ligne `Xp` par gain et les
  `VisiteurMedaille` (médaille `isUnique` : une seule fois par visiteur). Appelé à chaque `POST /api/launch/{jeton}/events`,
  résultat renvoyé dans `gamification` (`{ xp, medailles, totalXp }`, `null` sans visiteur identifié).
- **Gains d'une partie** (#602) : `Xp` et `VisiteurMedaille` gardent dans `connection` la partie où ils ont été gagnés
  (`launch:<début du jeton>`). `GET /api/visiteur/moi/progression?lancement=<jeton>` rend leur somme pour le joueur connecté
  (`gains`), montrée par le portail au retour d'un jeu (`portail.md`). Vide pour les XP d'avant le 24/12/2026.
- Fonctionne **sans n8n ni Internet**. Une règle qui ne s'applique pas (variable absente, expression en erreur, médaille
  inconnue) est ignorée et journalisée, jamais bloquante.
- **Typologies** : facultatives, « Général » par défaut (créée automatiquement). Admin › Visiteurs : Médailles, Typologies.
- **Manifeste** : section `gamification` `{ regles, medailles }` ; à l'import, jamais d'écrasement des réglages de
  l'admin : un interactif sans règles reçoit celles du manifeste, sinon **seules les clés absentes** sont ajoutées
  (ex. nouvelle règle `scoreSession`) — une clé présente, même vide, est conservée (#63). **Nouvelle `version` du
  manifeste** (#185) : les règles nouvelles sont aussi ajoutées une à une dans les listes existantes (règle XP d'un
  `evenement` qui n'en a pas, règle d'une `medaille` qui n'en a pas, entrée absente de `attribuables`/`scoreSession`),
  sans rien modifier ni retirer ; à version égale, une règle supprimée dans l'admin ne revient pas. Les médailles absentes sont
  créées. Rapport dans la commande et l'admin ; `app:interactif:import … --dry-run` montre l'effet sans rien écrire
  (images des médailles comprises : mêmes contrôles de format, poids et dimensions, #226). **Ce qui n'est pas
  appliqué est signalé** en alerte (#226) : règles du manifeste absentes ou différentes de celles que garde
  l'interactif (`reglesNonAppliquees`, ex. `xp:jeu.fini` réglée autrement dans l'admin, ou nouvelle règle d'une
  version déjà importée), médailles déjà déclarées par un autre interactif (`medaillesPartagees` : ni recréées ni
  rattachées), configurations de l'interactif ou de ses étapes qui ne respectent plus le nouveau `configSchema`
  (`configurationsInvalides`). Rien n'est modifié pour autant : à reporter dans l'admin si besoin.
  **Image d'une médaille** (#147) : `{ "libelle": …, "image": "medailles/eclair.jpg", "texteAlternatif": "…" }`, chemin
  relatif au dossier de l'interactif (`public/interactifs/<id>/`, ou dossier du manifeste pour la commande), importé
  dans la médiathèque avec les contrôles d'un envoi admin (titre « Médaille <libellé> ») ; seulement pour une médaille
  créée (jamais d'écrasement) ; image introuvable, hors du dossier ou refusée → import refusé, rien d'enregistré.
- **Une seule source pour les médailles d'un jeu** (#169) : le créateur d'un interactif (ou un agent) les décrit dans
  son manifeste (`gamification.medailles` : libellé, description, condition, unique, image) ; l'import les crée en base,
  rattachées à l'interactif, puis **l'admin fait foi** : un nouvel import ne réécrit jamais une médaille existante et la
  signale (« déjà présentes », commande et admin). Un jeu de données ne redéclare pas une médaille du manifeste
  (chargement refusé) ; il peut ajouter des médailles propres à un musée. Seuils réglables par la configuration
  (`medailles.*`).
- **Médaille demandée par l'interactif** (#8) : `POST /api/launch/{jeton}/medailles` `{medaille}` (JS :
  `ctx.demanderMedaille()`), visiteur rattaché requis, médaille listée dans `attribuables` des règles (anti-triche ;
  aucune par défaut), idempotent (unique : une fois par visiteur ; sinon une fois par partie), tracé dans le
  `LogVisite` (`navinum.medaille`).
- Le quiz affiche XP et médailles gagnés en fin de partie (#9).
- **Catalogue des médailles pour les interactifs** : `GET /api/launch/{jeton}/medailles` → médailles rattachées à
  l'interactif ou citées par ses règles (`medailles`, `attribuables`), avec `attribuable`, `obtenue`/`obtenueLe`
  pour le joueur (Bearer, sinon visiteur rattaché ; null sans joueur). JS : `api.gamification.medailles()`.
- **Médailles du joueur, tous jeux confondus** (#603) : `GET /api/visiteur/moi/medailles` (Bearer) → `{ medailles: [{ libelle,
  description, image, condition, interactif, exposition, obtenue, obtenueLe }] }`, montrées sur le profil du portail
  (`portail.md`, « Mon profil »). JS : `api.portail.medailles()`. La **condition** y est lue par le visiteur : l'écrire pour lui,
  sans détail de réglage. Une médaille du musée (sans exposition ni interactif) sans condition n'est montrée qu'une fois obtenue.
  - **Médaille impossible** (#641) : une médaille citée par des règles n'est proposée « à gagner » que si un jeu du portail peut
    la donner (`GamificationEngine::medaillesPossibles()`) : elle est dans ses `attribuables`, ou une de ses règles la donne sur un
    événement de `scoreSession` (motifs `jeu.*` compris), sans condition, ou avec une condition qui ne lit que `evenement` et, si
    le jeu déclare des niveaux, `difficulte`. Le jeu nommé est celui qui peut la donner. Déjà obtenue, elle reste affichée.
    Une médaille qu'aucune règle ne cite peut être donnée autrement (admin, clé d'intégration) : elle reste proposée. Aujourd'hui
    absentes : les cinq de Dévoilement (#477) ; elles reviendront d'elles-mêmes si le jeu passe par une épreuve.
    `GET /api/launch/{jeton}/medailles` (catalogue d'un jeu) ne fait pas ce tri.
- Totaux d'XP hérités de la V1 : espace admin uniquement (`/admin/api/xp/total`, `/admin/api/xp/totalBestVisiteur`,
  ROLE_ADMIN).
- **Scores contrôlés par le serveur** (#57) : règle `scoreSession` (ex. `["quiz.completed"]`) — pour ces événements,
  `SessionScoreVerifier` reprend le résultat de la session multijoueur (`payload.groupe`, joueur = visiteur crédité) :
  avec une épreuve, tout ce qui suit ; sans épreuve, seul `score` (contrôlé point par point) est fiable, `total` et
  `victoire` déclarés sont ignorés ; sans session retrouvée : score 0, `verifie: false`, et l'événement ne rapporte rien,
  même par une règle fixe (#587 ; de même pour une partie pas encore commencée). Un jeu dont le `configSchema` déclare
  des éléments vérifiables (`x-navinum.verification`) marque ses points par une épreuve : une partie lancée sans épreuve
  (entraînement de la Malle, exploration de WorldTrip) démarre comme avant, avec un `score` de 0.
- **Récompenses sur des valeurs contrôlées seulement** (#477, décision du porteur du 16/12) : XP et médailles sont
  évaluées sur les seules valeurs contrôlées par le serveur (`SessionScoreVerifier::controler()`, `controle`) ; le
  journal garde le payload déclaré, complété par ces valeurs. Événement absent de `scoreSession` : aucune variable
  (hors `evenement`, et `difficulte` si le jeu déclare des niveaux, voir plus bas), donc seules les règles fixes
  s'appliquent ; événement de `scoreSession` : les champs déclarés
  non repris de la partie sont absents des règles. Classement (`LogVisiteService::getHighScore`) : seulement les
  scores contrôlés (`log_visite.score_controle`) ; un score déclaré reste dans l'historique du joueur (portail, export).
  Dévoilement, qui calcule ses résultats dans le navigateur, ne rapporte plus rien tant qu'il ne passe pas par une
  épreuve.
- Joueur non rattaché à un lancement réutilisé (#56) : ni gains, ni événements dans le journal du titulaire ; ses
  événements vont dans son propre `LogVisite` (`connection` = `launch:<jeton>:<visiteur>`).
- **Épreuves** (#100, #149) : pour une partie avec `epreuve`, `SessionScoreVerifier` reprend `score`
  (éléments trouvés par le joueur), `total`, `trouvesEquipe`, `erreurs`, `indices`, `mode`, `victoire`, `termine`,
  `duree` (secondes, côté serveur), `restant` (secondes qui restaient avant l'échéance à la fin, null sans échéance),
  `indicesEquipe` (indices demandés par tout le groupe), `cooperation` (indice de coopération du joueur, #283, #263),
  `joueurs`, et pour un tirage par lots d'une épreuve partagée `lotsTrouves` (lots tout trouvés par le groupe) et
  `lotsSansErreur` (ceux-là sans aucune réponse fausse) (#348, null sinon), `activitesReussies` et `activitesPassees`
  (éléments joués dans le navigateur, #850 ; 0 hors épreuve), plus les **seuils** `medailles.*` de la configuration du lancement (une
  règle `score >= lynxMin` est ainsi réglable par `configSchema`, jamais par le navigateur).
  Si le jeu envoie `gagnant` (Quiz), le journal et le webhook `partie.terminee` ont celui du serveur, calculé à la fin, même
  pour le joueur qui a fini le premier (#629) ; null à égalité, en coopératif ou avant la fin.
- **Épreuves enchaînées** (#467, #481) : valeurs de l'épreuve en cours ou juste terminée (`epreuveRang`, `duree` de
  l'épreuve seule). Un événement qui nomme son épreuve (`payload.epreuveRang`, entier) est jugé sur elle : une épreuve
  déjà remplacée par la suivante l'est telle qu'à sa fin (`session.epreuvesRecentes`, les 3 dernières, interne au
  serveur, `Enchainement::epreuveRecente()`) si elle a fini depuis moins de 10 min (`Enchainement::RETARD_MAX`) ;
  sinon (trop ancienne, jamais jouée) : score 0, `verifie: false`. Cas visé : l'envoi d'un joueur hors ligne qui arrive
  après le lancement de l'épreuve suivante. Test : `JeuWorldTripVoyageAPlusieursTest` (mission de Rosa jugée pendant
  celle de Marco). **Même résultat envoyé deux fois** (#563 : même visiteur, même partie, même épreuve finie, même
  type) : compté une fois, le second envoi reçoit la réponse du premier (`SessionScoreVerifier::uneFois()`).
- **Un résultat d'épreuve compte une fois, dans toutes les parties** (#577) : même règle pour une épreuve unique (partie
  sans enchaînement). Un envoi arrivé avant la fin de l'épreuve est retenu dès qu'il rapporte (XP ou médaille) : ce premier
  gain est définitif ; sans gain, il est oublié et le résultat final compte. Une nouvelle partie, même dans le même
  groupe, est un nouveau résultat. Tests : `QuizVerifieTest`, `PartieTrouvaillesTest`, `JeuArchivesGamificationTest`,
  `JeuMalleARangerGamificationTest`, `ModeleInteractifTest`, `JeuWorldTripVoyageAPlusieursTest`.
- **Joueur qui finit avant les autres** (#609, épreuve `partage: false`) : `victoire` et `termine` ne sont vrais qu'à la fin de
  l'épreuve. Son résultat est donc **gardé dans la partie** (`epreuve.aCrediter`, interne au serveur), la réponse porte
  `enAttente: true` et rien n'est encore compté.
  - **Jugement** à la fin de l'épreuve, quelle qu'en soit la cause (dernière réponse, temps écoulé, dernier joueur attendu parti,
    partie close ou groupe reparti) : `App\Gamification\ResultatsEnAttente`, sous le verrou de la partie, sur les valeurs
    contrôlées de la fin, toujours une seule fois (`uneFois()`).
  - **Joueur parti** : il est crédité quand même, qu'il ait quitté l'écran de fin ou fermé la page. Il reste au classement et
    compte dans `joueurs`. Un joueur qui quitte la partie **sans avoir fini sa part** ne compte pas, comme avant.
  - **Enregistrement en erreur** (#629) : rien de l'essai manqué ne reste en base, l'erreur est au journal, et le résultat est
    retenté par la tâche `app:parties:abandons`, même dans une partie finie et sans le joueur. Premier nouvel essai après
    1 min, puis l'attente double à chaque échec, tant que la partie est gardée (2 jours). S'il l'envoie de nouveau entre-temps,
    il est compté tout de suite, et toujours une seule fois. Tant qu'un résultat attend, un joueur qui quitte la partie finie
    reste au classement (`sorti`) : `joueurs` et `victoire` ne changent pas. Groupe qui rejoue ou partie close pendant la panne : la
    partie jouée est mise de côté sous le nom `resultats-<uuid>`, sans code, et le résultat y est jugé.
  - **Borne** : les gains vont au joueur qui a joué, même si le lancement est passé au joueur suivant.
  - Le résultat d'un joueur qui n'a pas fini sa part, ou d'une épreuve partagée, suit la règle d'avant (premier gain définitif).
  - Jeux : Quiz et modèle du kit (`api.gamification.resultat()`). Les autres ont une épreuve partagée, que le serveur termine pour
    tous. Tests : `PartieDernierAttenduTest`, `QuizVerifieTest`, `ModeleInteractifTest`.
- **Partie sans épreuve** (#587) : même règle, un résultat (`scoreSession`) qui a rapporté compte une fois par partie
  (réponse gardée dans `session.recus`, interne au serveur). Test : `DecouvertesTest`.
- **Découvertes** (#587, décision du porteur du 23/12) : un objet examiné, une salle explorée rapportent leurs points
  **une fois par partie**, par joueur et par élément. Rejouer (nouvelle partie, même dans le même groupe) les rapporte à
  nouveau.
  - **Déclaration** à la racine du `configSchema` (format : `kit-developpeur.md`) : `"x-navinum": { "decouvertes": {
    "objet.examine": { "champ": "objet", "parmi": "/objets/*/id" } } }`. Elle suit le manifeste à chaque import, sans
    réglage dans l'admin ; les points restent dans les règles (`xp`, règle fixe).
  - **Identifiant** : `payload.<champ>` doit être dans la configuration du lancement, au chemin `parmi`. Absent ou
    inconnu : événement gardé au journal, aucun gain.
  - **Portée** : la partie commencée du `payload.groupe` si le visiteur crédité y joue (reconnu par le serveur) ; sinon
    le lancement. Une page rouverte en pleine partie (autre lancement) reste dans la même partie.
  - **Premier de la partie** (#770) : avec `"premier": true`, l'élément ne compte que pour le premier joueur de la partie qui l'envoie, et seulement
    dans une partie commencée où sont au moins deux joueurs (sinon `seul`, aucun gain). L'ordre est celui des enregistrements du serveur : deux
    envois au même instant attendent l'un l'autre (verrou PostgreSQL le temps de la transaction). Premier usage : l'objet de mission de WorldTrip.
  - **Une fois par jour** (`"parJour": true`, décision du porteur du 01/01/2027, #854) : l'élément ne rapporte qu'une fois par jour et par joueur pour cet
    interactif, même en relançant le jeu ou dans une autre partie. Le jour est celui du serveur, à l'heure de Paris (portée `jour:<date>:<interactif>` ; même clé
    primaire, donc deux envois simultanés comptent une fois). Un gain plafonné n'est pas une erreur : 202, événement au journal, `deja`, gains vides.
    Incompatible avec `premier`. Premier usage : les mini-jeux joués seuls ; dans une mission de WorldTrip, leurs XP viennent de l'épreuve et n'en
    dépendent pas. Limite connue : le serveur ne vérifie pas que la partie a été jouée. Tests : `DecouvertesTest`, `JeuWorldTripGamificationTest`.
  - **Réponse** : champ `decouverte` en plus, `nouvelle`, `deja`, `inconnue` ou `seul` ; `gamification` garde sa forme (gains
    vides, `totalXp` à jour).
  - **Stockage** : table `decouverte` (visiteur, portée, événement, élément = clé primaire), écrite dans la même
    transaction que les gains ; deux envois simultanés comptent une fois, un échec n'enregistre rien. Effacée après
    30 jours par `app:rgpd:purger`, et avec le visiteur. Code : `App\Gamification\Decouvertes`.
  - Un événement non déclaré garde son comportement. Premier jeu : les Archives oubliées. Tests : `DecouvertesTest`,
    `JeuArchivesGamificationTest`.
- **« En équipe »** (#502) : une partie terminée à plusieurs rapporte à chaque joueur 20 XP de plus (typologie « En équipe »,
  pour que le bonus se lise à part) et, la première fois, la médaille « En équipe », la même pour tous les jeux.
  - **Règles** des manifestes : `"si": "termine and joueurs > 1"`, `joueurs` et `termine` venant du serveur. Un robot ne
    compte pas ; un joueur qui a quitté la partie sans avoir fini sa part non plus (#609). Gagner n'est pas nécessaire.
  - **Jeux** : Quiz, 7 différences, Archives oubliées, malle à ranger, WorldTrip et le modèle. WorldTrip : bonus à chaque
    mission de l'équipe. Malle : `joueurs > 1 and (termine or trouvesEquipe > 0)`, sa fin étant parfois envoyée juste avant la
    clôture de l'épreuve (le premier envoi qui rapporte est définitif, #577).
  - **Pas Dévoilement** : ses résultats sont calculés dans le navigateur (#477) et ses événements ne nomment pas la partie.
  - **Interactif déjà installé** : l'import crée la médaille et ajoute sa règle ; la règle d'XP, elle, est signalée « non
    appliquée » (l'événement a déjà les siennes) et se reporte dans l'admin (Interactifs › 🏆).
  - Tests : `QuizVerifieTest`, `JeuSeptDifferencesTest`, `JeuArchivesGamificationTest`, `JeuMalleARangerGamificationTest`,
    `JeuWorldTripVoyageAPlusieursTest`.
- **Médaille commune à plusieurs jeux** (#502) : `"partagee": true` dans sa déclaration (`gamification.medailles`). Chaque jeu qui
  la donne la déclare à l'identique ; le premier importé la crée, sans la rattacher à un interactif, et l'import des autres
  ne la signale pas dans `medaillesPartagees`. Le profil du portail ne nomme alors aucun jeu. Un jeu de données retiré la
  laisse tant qu'un autre interactif la cite dans ses règles.
- **Niveau de difficulté** (#571, jeux qui déclarent `x-navinum.difficultes`, voir `interactifs.md`) : variable
  `difficulte` des règles, l'`id` du niveau (texte). Ex. : `"si": "termine and difficulte == 'decouverte'"`, ou
  `"points": "score * (difficulte == 'aventure' ? 20 : 10)"`.
  - **Événement de `scoreSession`** : niveau de la partie (`session.difficulte.id`) ; null si le jeu ne déclare pas de
    niveaux, ou si la partie, l'épreuve nommée ou le joueur est introuvable. Un niveau déclaré par le navigateur est
    ignoré.
  - **Événement hors `scoreSession`** (ex. `monuments.decouverts`) : valeur **bornée**, seule exception à #477
    (décision du porteur du 22/12). `payload.difficulte` compte s'il est proposé par le placement du lancement ;
    absent ou hors liste : niveau par défaut du placement. Si le payload nomme un `groupe` où joue le visiteur crédité,
    c'est le niveau de cette partie qui l'emporte. Le joueur peut donc choisir ce qu'il déclare parmi les niveaux
    proposés : pour une récompense qui dépend vraiment du niveau joué, passer par une partie. Jeu sans niveaux : rien ne
    change (la variable est absente, le journal garde ce que le jeu envoie).
  - **Récompense propre à un lieu, une ville, une salle** : les règles ne lisent pas ce que le jeu déclare (#477), `scene` par
    exemple. Le jeu envoie donc un événement par lieu (WorldTrip : `monuments.decouverts` pour Marseille,
    `monuments.decouverts.bordeaux`, #557, `monuments.decouverts.nantes`, #667, `monuments.decouverts.la-rochelle`, #724, `monuments.decouverts.paris`, #759), chacun avec ses règles.
  - **Journal** (`LogVisite`), export et webhook `partie.terminee` : `difficulte` y a la valeur contrôlée.
  - **Condition d'une médaille** : quand sa règle dépend du niveau, la `condition` en clair du manifeste le nomme (« Niveau
    1 · Premiers pas : … ») : c'est elle que lisent l'admin (🏆) et le joueur (`api.gamification.medailles()`).
  - Test : `tests/Functional/GamificationDifficulteTest.php` (quiz fictif à trois niveaux, WorldTrip).
- Webhooks n8n (#10) : `docs/projet/n8n.md`.
