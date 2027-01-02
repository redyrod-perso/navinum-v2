# Administration

> Médiathèque, santé, jeux de données, rôles de l'admin, nettoyage de l'héritage V1. Index et règles communes : `CLAUDE.md`. À tenir à jour avec le code.

- **Interface (#776, reprise de #621), « L'établi »** : habillage de Bootstrap par ses variables, sans changer ses composants
  (`assets/styles/admin.css`). Tout écran d'admin suit ces règles :
  - **Couleurs** : variables `--adm-*` seulement, jamais une couleur en dur dans un gabarit. Turquoise : agir ; or : attention ; corail :
    vous êtes ici. Clair ou sombre d'après le système, ou le choix fait par le bouton du haut (gardé sur l'appareil). Contrastes AA
    dans les deux. `bin/verifier-pr.sh` n'accepte de couleur que dans les définitions `--adm-*` de cette feuille.
  - **Police** : Atkinson Hyperlegible Next (licence OFL 1.1, `@fontsource-variable`, par `importmap.php`), servie par Navinum.
  - **Menu** (`App\Admin\Menu`, `templates/admin/_menu.html.twig`), court et fixe : ni exposition, ni parcours, ni jeu. Une section
    s'ajoute à `Menu::GROUPES`, une seule fois, avec son rôle et ses mots de recherche. Le rôle montre ou cache l'entrée ; le
    contrôle reste `#[IsGranted]` du contrôleur. La section « Listes » mène aux listes complètes : Expositions et Parcours (organisateur,
    dans son périmètre), Interactifs (le catalogue des jeux, administrateur). Leurs fiches marquent leur entrée ; `/admin` marque « Programmation ».
  - **Recherche rapide** « Aller à… » (Ctrl+K ou « / ») : `/admin/aller`, `assets/admin/aller.js`. Pages, expositions, parcours, jeux
    placés que le compte gère, et catalogue (admin) ; jamais de visiteur ni de donnée personnelle.
  - Sans JavaScript : menu, listes et pages complètes marchent ; manquent la page « Programmation », la recherche et le choix du thème.
- **Sans CDN (#224)** : Bootstrap 5.3.3 (CSS et JS, avec Popper), Bootstrap Icons 1.11.3 (polices comprises) et
  json-editor 2.15.1 sont servis par Navinum via AssetMapper (`importmap.php`, point d'entrée `assets/admin.js`,
  `{{ importmap('admin') }}` dans `templates/admin/layout.html.twig`). L'admin garde donc sa mise en page sans accès à
  Internet (réseau du musée). Les fichiers sont téléchargés une fois par `importmap:install` (lancé par
  `composer install`) dans `assets/vendor/`, hors git ; en production, **`bin/console asset-map:compile`** après chaque
  déploiement. `bootstrap` reste global (`window.bootstrap`) : un script de page qui s'en sert, ou qui importe
  json-editor (`import { JSONEditor } from '@json-editor/json-editor'`), est en `<script type="module">`, exécuté
  après le module de l'admin. **Secours** (`templates/admin/_editeur_secours.html.twig`) : si l'éditeur de
  formulaire ne se charge pas, un message le remplace et le JSON brut s'ouvre (configuration et règles de
  gamification), le serveur validant toujours. Sans JavaScript, le JSON complet de la configuration est affiché et reste
  modifiable (#580). Aucune adresse `cdn.` dans `templates/`.
- **Scène du portail (#604)** : onglet « Scène » de la fiche d'une exposition (`/admin/expositions/<id>/scene`) et de la page
  d'une étape (`/admin/parcours/<id>/interactifs/<étape>/scene`), avec son propre « Enregistrer ». Format, contrôles et
  ordre de choix : `portail.md`, « Scènes du portail animé ».
  - **« Automatique »** (défaut, `scene` à null) ou **« Composée »** : sol, forme, couleur, 0 à 5 objets de la médiathèque
    (image, taille, animation), à ajouter, retirer, monter et descendre. Le formulaire composé part de l'image actuelle
    (exposition ou jeu), posée au sol si elle est dans la médiathèque. « Revenir à la scène automatique » supprime la scène
    composée, après confirmation ; ses images restent dans la médiathèque.
  - **Étape** : la page dit d'où vient la scène montrée (la sienne, l'image de l'étape, la scène du jeu, l'image du jeu).
  - **Cadrage du sol** : trois curseurs, zoom (100 à 800 %), gauche-droite, haut-bas. `SaisieDeScene` en fait une
    partie de l'image, enregistrée en pourcentage, aux proportions que le portail choisit lui-même (`cadrerSol()`) : la
    photo ne saute pas au premier cran. 100 %, centré : aucun cadrage, le portail prend le sien. À 100 %, une photo 4:3
    est montrée entière : les deux autres curseurs n'ont d'effet qu'en zoomant. Un cadrage plus fin, écrit
    dans un jeu de données, est gardé tant qu'on ne touche ni l'image ni les curseurs.
  - **Contrôles** : ceux de `App\Portail\Scenes`, sous chaque champ et résumés en haut avec un lien ; rien n'est enregistré
    s'il y a une erreur. Un objet PNG ou WebP **sans fond transparent** est enregistré, avec un avertissement
    (`Mediatheque::aUnFondTransparent()`).
  - **Aperçu** à côté du formulaire, dessiné par le moteur du portail : écran d'ordinateur et écran de téléphone ensemble à
    partir de 1200 px, un seul avec une bascule en dessous (au-dessus du formulaire sur un téléphone debout, où il reste
    visible). Il suit chaque réglage sans rien enregistrer, entoure et numérote l'objet en cours de réglage, rejoue
    l'ouverture et montre le mouvement réduit. Une image hors de la médiathèque, ou une couleur refusée, n'y est pas dessinée.
    Un objet sans image n'y prend pas de place : les autres se rangent comme dans le portail. Sans JavaScript ou sans canvas,
    le formulaire reste seul.
  - **Cadrage calculé deux fois** : au serveur (`SaisieDeScene`, enregistré) et dans l'aperçu (`cadrageDe()`). Changer l'un,
    c'est changer l'autre ; les deux tests lisent les mêmes cas, `tests/Portail/cadrages.json`.
  - **Code** : `SceneAdminTrait` (les deux contrôleurs), `SceneType`, `templates/admin/scene/`, `assets/admin/scene.js`
    (formulaire) et `scene-apercu.js` (aperçu, aux couleurs de `public/theme/navinum.css`). Les
    noms des places viennent du moteur du portail (`nomDePlace()`). Droits : ceux de l'exposition ou du parcours.
    Tests : `AdminSceneTest`, `tests/Portail/scene-admin.test.mjs`.
- **Fiche du portail (#705)** : onglet d'une étape (`/admin/parcours/<id>/interactifs/<étape>/fiche`) : sous-titre, durée et texte de
  l'affiche, 4 étapes du chemin et l'arrivée (titre, texte, image de la médiathèque, « Ne pas montrer »).
  - **Un champ vide suit le jeu** : le texte livré est montré dessous. « Reprendre » vide un champ ; « Revenir à la fiche du jeu » les vide
    tous. Un nouvel import du manifeste change les textes du jeu, jamais ceux du musée.
  - **Phrase de chaque niveau** (#706, jeu à niveaux de difficulté) : montrée au choix du niveau dans le jeu ; vide, celle du jeu.
  - Titre et image de l'affiche : ceux de l'étape, onglet Réglages.
  - **Contrôles** (`App\Portail\Fiches`) : longueurs, pas de balise HTML, image dans la médiathèque, un titre et un texte par étape montrée (du
    musée ou du jeu). Une erreur : rien n'est enregistré. Image de plus de 600 Ko : enregistrée, avec un avertissement.
  - **Aperçu** (téléphone, couché, ordinateur) : le gabarit du portail dans un cadre (`…/fiche/apercu`), envoyé avec la saisie et jamais
    enregistré. Il suit la saisie (`assets/admin/fiche.js`) ; sans script, bouton « Actualiser l'aperçu ».
- **Titre, image et adresse d'une étape (#464, #650, #399)** : en haut de la page de configuration d'une étape
  (`/admin/parcours/<id>/interactifs/<étape>/config`), un formulaire « Titre de l'étape » (colonne `titre` de
  `ParcoursInteractif`, 255 caractères au plus ; vide : nom de l'élément unique, sinon libellé de l'interactif, montré
  en exemple), « Image de l'étape » (colonne `image`, `ImageMediaType` : choisir, remplacer ou retirer ; vide : l'image du
  jeu, `portail.md`, « Image d'une étape ») et « Adresse de l'étape dans le portail » (slug), enregistrés ensemble (route
  `admin_parcours_adresse`) ; un champ refusé, rien n'est enregistré.
  Changer le titre ne change pas l'adresse ; vider l'adresse la recalcule depuis le nouveau titre. Le titre n'est pas
  un réglage du jeu : il n'est pas dans la configuration (JSON) de l'étape.
  Réglés d'habitude avec le jeu, dans la page des réglages d'une étape (#822, #824, plus bas) ; `config` en est le secours.
- **Configuration en onglets (#410)** : pages de configuration d'un interactif (`/admin/interactifs/<id>/configuration`)
  et d'une étape (`…/config`), communes (`_config_formulaire.html.twig`, `_config_script.html.twig`, module
  `assets/admin/configuration.js`, service `App\Service\OngletsConfiguration`, `OngletsConfigurationTrait`). Onglets
  ARIA (`tablist`, flèches, Début, Fin) : **Général** (réglages communs construits par Navinum d'après les déclarations
  `x-navinum` : joueurs maximum, niveau du bot, niveaux de difficulté (#570), messages vocaux, et pour tous les jeux
  le bandeau, plus le mode borne pour un interactif, #313), les
  onglets du jeu (`x-navinum.ui.onglets`, sinon « Jeu »), **Configuration complète** (le JSON entier). `?onglet=<id>` ouvre un onglet (inconnu : Général) et l'adresse suit l'onglet
  ouvert (sans script, la page du parcours donne, sous chaque étape, une ligne « Onglets : » qui y mène). Un éditeur json-editor par
  onglet ; vue JSON par onglet (« Vérifier », « Appliquer », clé d'un autre onglet refusée). Chaque champ dit s'il est
  **modifié ici** ou **repris** (de l'interactif pour une étape, du manifeste pour l'interactif), avec retour à la
  valeur reprise par champ, par onglet, ou pour tout (« Tout revenir… », qui efface la configuration). Les **secrets
  sont masqués `•••`** dans les vues JSON ; un masque laissé tel quel garde la valeur (navigateur et serveur :
  `OngletsConfiguration::restaurerSecrets`, `assets/admin/schema.js`, où que le secret soit déclaré, #589). Le serveur valide toujours le tout (schéma complété des réglages communs)
  et range ses erreurs par onglet (compteur sur l'onglet, focus sur le premier en erreur) ; seuls les écarts à la base
  sont enregistrés (une valeur restée au défaut d'un réglage commun ne l'est jamais). Un avertissement retient la page
  quand des changements ne sont pas enregistrés. Une **partie commencée garde ses réglages** jusqu'à sa fin ; la suivante prend les nouveaux
  (#821, `interactifs.md`). Secours : si le module ne se charge pas, le JSON complet s'affiche.
- **Champs inconnus (#567)** : une configuration (interactif, étape, fichier importé) qui contient un champ que le
  schéma ne déclare pas est refusée, avec le même contrôle que `app:jeu` (`ConfigSchema::champsInconnus()`, #483).
  Chaque champ est nommé là où il se corrige : l'onglet qui le contient (« couleur » (Questions › Question 2) : réglage
  inconnu.), ou « Configuration complète » pour un champ de premier niveau ; la saisie reste affichée. Les réglages
  communs ne sont jamais inconnus (`OngletsConfiguration::schemaDesChamps()`). Un objet que le schéma laisse libre
  (`additionalProperties`, `oneOf`…) n'est pas contrôlé et garde ses clés.
  **Ancien champ, retiré du manifeste depuis** : il ne bloque rien. L'éditeur prévient (« Des réglages enregistrés ne
  font plus partie du jeu », avec leur liste), ne les montre plus, et le prochain enregistrement les supprime ;
  « Télécharger le JSON » en garde une copie avant. Une étape n'annonce que les siens : ceux de l'interactif se
  retirent sur la page de l'interactif. Tant que rien n'est enregistré, la configuration en base ne change pas.
- **Niveaux de difficulté (#570)** : si le jeu déclare `x-navinum.difficultes`, l'onglet Général a deux réglages,
  pour l'interactif comme pour chaque étape (seuls les écarts sont enregistrés) : « Niveaux de difficulté proposés »
  (cases à cocher, au moins une ; tous par défaut, sauf ceux que le jeu déclare optionnels, à cocher seulement si le contenu
  choisi les prévoit, #760 ; noms du contenu de l'étape si la fiche du jeu en donne) et « Niveau par défaut » (liste ; celui du manifeste par défaut).
  Le niveau par défaut doit être parmi les niveaux proposés, valeurs reprises comprises : sinon « « Niveau par
  défaut » : choisissez un des niveaux proposés. » (`OngletsConfiguration::erreursDesReglagesCommuns`, aussi au
  chargement d'un jeu de données). Un seul niveau proposé : le joueur n'a pas de choix à faire. La **fiche** de
  l'interactif (Interactifs › Modifier, ou l'icône « Niveaux de difficulté » de la liste, à côté de 🏆) montre en
  lecture seule ce que chaque niveau contient : nom, description, durée, détails, niveau par défaut du manifeste.
- **Éditeur du jeu (#411)** : si le schéma déclare `x-navinum.editeur.page` (vérifiée à l'import,
  `App\Service\EditeurInteractif`), un onglet « Éditeur du jeu » (avant Configuration complète, aussi sur la ligne
  « Onglets : » du parcours) ouvre cette page du build dans un `iframe` sur le sous-domaine des interactifs
  (`sandbox="allow-scripts allow-same-origin"`, chargé à l'ouverture de l'onglet, `?admin=<origine de l'admin>`).
  Dialogue par `postMessage` seulement (`assets/admin/editeur.js`, origine des interactifs et fenêtre de l'iframe
  vérifiées, réponses vers cette origine seulement) : lecture de la configuration composée (secrets masqués `•••`, sauf si la déclaration porte `"secrets": true`, #412 :
  un éditeur qui place les zones secrètes d'une scène doit les voir),
  configuration proposée reportée dans les onglets et vérifiée (erreurs affichées dans l'onglet et rendues à la
  page), médiathèque dans un `<dialog>` (`MediasConfiguration::catalogue`). Rien n'est enregistré par l'éditeur : le
  serveur valide tout à « Enregistrer ». Page absente du build, interactif externe ou `INTERACTIFS_URL` sur l'origine de
  l'admin (l'iframe sortirait de son bac à sable) : message, pas d'iframe. Droits :
  ceux de la page de configuration (organisateur limité à ses expositions). Côté jeu : `api.editeur` (kit).
  Les droits par onglet viendront avec #466.
- **Aperçu du jeu (#580)** : si le schéma déclare `x-navinum.apercu` (`page`, `onglets` facultatif, vérifiés à l'import,
  `App\Service\ApercuInteractif`), cette page du build s'affiche à droite des onglets déclarés (au-dessus sous 1 200 px), avec les
  changements non enregistrés. Même `iframe`, mêmes contrôles et mêmes messages d'indisponibilité que l'éditeur du jeu
  (`EditeurInteractif::ouvrir()`, `repondreALaPage()` de `assets/admin/editeur.js`) ; côté admin : `assets/admin/apercu.js`.
  - **Écran simulé** : portrait 375 × 812, paysage 812 × 375, ordinateur 1280 × 720, réduit à la place disponible ; « Plein
    écran » pour l'agrandir. « Afficher / Masquer l'aperçu » dans la barre de chaque onglet concerné ; ouvert d'avance dans le
    premier. La page n'est chargée qu'au premier affichage, et l'admin prévient si elle ne répond pas en 10 s.
  - **Ce que reçoit la page** : la configuration comme le jeu la recevrait (`pourLeJeu()` : **secrets retirés**, images en
    adresse absolue), les images des textes mis en forme, le champ en cours de saisie, le format, et les erreurs de l'onglet, que
    l'admin affiche aussi au-dessus de l'aperçu. Un champ de texte est suivi pendant la frappe (0,3 s de pause).
  - **Ce qu'elle peut faire** : changer un champ d'un onglet de l'aperçu (un repère posé en cliquant), jamais un secret ;
    afficher une phrase d'aide sous l'aperçu. Rien n'est enregistré avant « Enregistrer », et le serveur valide tout.
  - Côté jeu : `api.apercu` (kit). Tests : `apercu-admin.test.cjs` (librairie), `AdminEditeurInteractifTest`.
- **Import, export, recherche et aperçus de la configuration (#465)** (`App\Service\FormulaireConfiguration`) :
  - **Export** : « Télécharger le JSON » (`…/configuration/export` pour l'interactif, `…/config/export` pour une
    étape) donne la configuration complète enregistrée (valeurs effectives, réglages communs, anciens champs retirés du
    manifeste (#567) ; pas les changements non enregistrés de la page), en pièce jointe,
    `Cache-Control: no-store`. **Les secrets ne sont exportés que pour un admin** (la page le prévient : « ne le
    partagez pas ») ; un organisateur reçoit `•••`, qu'un import laisse inchangés (`restaurerSecrets`). Mêmes droits
    que la page (organisateur : ses expositions ; interactif : admin).
  - **Import** : « Importer et enregistrer » envoie un fichier JSON (1 Mo au plus) que le serveur valide comme les
    onglets (erreurs rangées par onglet, champ nommé) avant d'enregistrer les écarts ; refusé, il reste affiché pour
    être corrigé. Pour coller du JSON : onglet « Configuration complète », puis « Appliquer aux onglets ». Export
    puis import redonnent la même configuration (un ancien champ est à retirer du fichier, #567).
  - **Recherche** au-dessus des onglets : index construit par le serveur (titre, nom, aide de chaque champ ; numéro,
    résumé et textes de chaque élément de liste ; jamais la valeur d'un secret). Un résultat ouvre l'onglet, passe en
    vue formulaire, déplie les listes repliées, met le champ en évidence et lui donne le focus.
  - **Indications `x-navinum.ui` d'un champ** : `replie` (liste repliée, résumé par élément), `ordre`
    (`propertyOrder`), `aide` (remplace la description affichée). Voir le kit, « Le manifeste ».
  - **Images** (`format: navinum-media`) : liste des images livrées et de la médiathèque, avec une vignette de
    l'image choisie, partout où le champ peut être déclaré (`$ref` et `additionalProperties` compris, #594).
  - **Textes mis en forme** (`format: navinum-texte`, #578, éditeur #580) : éditeur **Tiptap** 3.35.3 (licence MIT, servi
    par Navinum comme json-editor, versions fixées dans `importmap.php`) réduit au gras, à l'italique, aux listes, aux
    retours à la ligne et aux images de la médiathèque. **Un confort seulement** : le serveur nettoie toujours le texte.
    - `assets/admin/texte.js` (sans dépendance, testé dans `texte-admin.test.cjs` de la librairie) apprend le champ à
      json-editor, écrit la valeur (`versTexte`), mesure la longueur et nettoie les collages ;
      `assets/admin/texte-editeur.js` (Tiptap, barre, dialogue de l'image) n'est chargé que si la page a un tel champ
      (`textes` dans `config-donnees`, `TextesConfiguration::present()`).
    - **La zone de texte de json-editor garde la valeur** : l'éditeur se place devant et y écrit 0,3 s après la frappe, en
      quittant le champ, ou quand la configuration est lue (`finirSaisies()`). S'il ne se charge pas, la zone de texte reste,
      avec un mot d'explication. Un texte non modifié, ou rétabli par « Annuler », reste écrit à l'identique : « Repris du
      manifeste » et « Revenir à la valeur… » marchent comme pour les autres champs.
    - **Image** : dialogue avec les images de la médiathèque ; texte de remplacement obligatoire, proposé d'après celui de la
      médiathèque. Image choisie puis Entrée, double-clic ou bouton : la modifier.
    - **Collage** (Word, Google Docs, LibreOffice, page web) : listes de Word reconnues, gras et italique gardés, titres en
      gras, le reste en texte ; les images collées ou déposées sont retirées, avec un message.
    - **Longueur** : compteur sans les balises ; au-delà de `maxLength`, rien n'est coupé, l'enregistrement est retenu.
    - **Clavier et lecteur d'écran** : barre `toolbar` en un seul arrêt de tabulation (flèches, Début, Fin), Ctrl+B,
      Ctrl+I, Ctrl+Maj+7 et 8 ; Tab sort toujours du champ (il ne décale donc pas les listes).
- **CRUD de l'admin (#227)** :
  - **CSRF** : `checkCsrf($request, $id)` (`VerificationCsrfTrait`, utilisé par `AbstractCrudController` et par les
    contrôleurs hors CRUD : intégrations, médiathèque, pages légales, santé). Un jeton invalide donne partout une
    **403**, et rien n'est modifié. Le sélecteur d'images (fetch) reçoit la même 403, en JSON.
  - **Pagination** (`admin/_pagination.html.twig`, `App\Admin\Pagination`, fonction Twig `pagination_admin`) :
    précédente, première, deux pages de chaque côté, dernière, suivante, avec une ellipse ; neuf numéros au plus. Les
    paramètres de l'adresse, dont la recherche, sont gardés. La liste des parcours d'un organisateur filtre par une
    sous-requête : un parcours présent dans plusieurs de ses expositions n'apparaît qu'une fois.
  - **Liens et filtres (#315)** : `liens` dans la config d'un contrôleur CRUD rend une colonne cliquable vers une
    autre liste ; `filtres` ajoute des listes déroulantes au-dessus de la liste (relation filtrée, éventuellement à
    travers une entité intermédiaire : `parcoursInteractifs.parcours`), dont les choix viennent de `choixFiltre()`,
    limités au périmètre de l'utilisateur (un identifiant hors des choix est ignoré). Le filtre passe par une
    sous-requête : un élément lié plusieurs fois n'apparaît qu'une fois. Usages :
    - expositions : le nombre de parcours mène à `/admin/parcours?exposition=<id>` (filtre « Exposition » appliqué) ;
    - parcours : le nombre d'interactifs mène, pour l'admin, à `/admin/interactifs?parcours=<id>` (filtre « Parcours »,
      bouton « Ordre et configuration » vers la page du parcours) ; pour l'organisateur, sans accès au catalogue, à la
      page des interactifs du parcours. Plus de colonne « Expositions » ni de bouton « Interactifs » dans la liste.
  - **Confirmation de suppression** : elle chiffre ce qui part en cascade, d'après le nombre réel en base.
    `cascades()` d'un contrôleur CRUD donne `[classe liée, champ, singulier, pluriel]` ; le compte se fait en une
    requête groupée par cascade, pour toute la page. Les cascades déclarées :
    - typologie : lignes d'XP ;
    - médaille : médailles gagnées ;
    - exposition : postes ;
    - interactif : étapes de parcours, jetons de lancement, mémoires de joueurs ;
    - parcours : étapes ;
    - visiteur : XP, médailles gagnées, mémoires, visites.

- **Médiathèque (#83)** : Admin › Médiathèque (`MediaAdminController`, service `Mediatheque`, entité `Media`).
  Fichiers dans `public/medias/AAAA/MM/<uuid>.<ext>` (**hors git**, à sauvegarder avec la base), contrôlés d'après
  leur contenu (JPEG, PNG, WebP, GIF, SVG nettoyé par `enshrined/svg-sanitize`), 8 Mo et 6 000 px au plus,
  miniature WebP 480 px (extension PHP **gd**, image Docker). Titre, texte alternatif, auteur, source, licence : ces trois
  derniers, et le titre, sont publiés sur la page « Crédits » du portail dès que l'image est montrée (#447, `portail.md`).
  Champs image des formulaires : `ImageMediaType` (aperçu + sélecteur), dont celle d'une étape (#650). L'image d'un parcours, que le portail ne montre pas, n'y est plus (#819) : la colonne et l'API la gardent. Suppression réservée à ROLE_ADMIN et
  refusée tant que l'image est utilisée (médaille, interactif, exposition, parcours, étape, champs `navinum-media` et images
  citées par les textes `navinum-texte` des configurations d'un interactif ou d'une étape, où que le champ soit déclaré,
  #223, #578, #594 ; scène du portail d'une exposition ou d'une étape, #597 ; `app:jeu retirer` garde aussi une image
  utilisée ailleurs). Les entités gardent l'adresse relative `/medias/…` ; ce qui sort de
  Navinum (interactifs, webhooks) passe par `AdressesMedias::absolue()`. `/medias/*` servi avec CSP `sandbox`,
  lisible en CORS par le seul sous-domaine des interactifs (moteurs de jeu, #232).
  - **Champs comptés comme une utilisation (#612, `Mediatheque::utilisations()`)** : image d'une médaille, d'un
    parcours et d'une étape (#650), logo et illustration (`url_illustration`) d'une exposition, logo, images 1 à 3 et illustration d'un
    interactif, valeurs par défaut du schéma d'un interactif (`navinum-media`, `navinum-texte`), images citées dans le
    Markdown des pages légales. Non comptés, car jamais affichés comme image : `url_studio`, `url_pierre_de_rosette`
    (liens) et `url_avatar` (nom d'un avatar du portail). **Un nouveau champ d'image s'ajoute à `utilisations()`** :
    `MediathequeTest::testAucunChampDImageOublie` échoue sinon.
- **Validation des formulaires (#222)** : chaque champ obligatoire a sa contrainte sur l'entité (`Assert\NotBlank`,
  `Assert\Length`, `UniqueEntity` pour les libellés uniques : expositions, parcours, interactifs, organisateurs,
  numéro des badges, nom des groupes de badges) et `'empty_data' => ''` dans le formulaire : un champ
  vide ou en double réaffiche le formulaire avec un message (422), jamais une erreur 500 (`AdminCrudTest`).
- **Héritage V1 supprimé (nettoyage)** : entités et tables sans usage retirées (synchronisation `DeleteLog`/`SyncLog`,
  `Rulerz*`, `Notification`, `SentMessage`, `TemplateMail`, `Evenement`, `ExpositionVisiteurNeeds`), anciennes pages
  publiques et `base.html.twig`. `Peripherique` et `Flotte` (adresse MAC, adresse IP) sont remplacés par les postes (#128), les
  champs `is_tosync` (« À synchroniser ») retirés de 19 tables. Reste à traiter à part : `Visite`.

- **Postes (#128)** : Admin › Matériel › Écrans du musée (`/admin/postes`, `PosteAdminController`, entité `Poste`, service
  `App\Service\Postes`). Un poste est un écran du musée : nom, exposition (obligatoire) et **destination**, ce qu'il
  ouvre : le portail, la page de l'exposition, ou une étape de cette exposition. Son mode, en ligne ou sur place, est celui
  de son exposition (#313) : rien à régler sur le poste.
  - **Droits** : un organisateur voit et gère les postes de ses expositions (éditeur ou diffuseur), et ne choisit que ces
    expositions et leurs étapes ; l'admin, tous. Pas de ressource API.
  - **Liste** : nom, exposition, ce qu'il ouvre, « Joueur » (« Un joueur en place » ou « Libre », jamais son nom), « Vu » (dernier
    contact : « jamais », « il y a 5 min »…), état. **« Fermer la session »** déconnecte le joueur en place ; il garde ses gains.
  - **Réglages** : « Toujours là ? » après 45 s sans action (de 20 à 600), fermeture 15 s plus tard (de 10 à 60), « Cet écran a un
    lecteur de badges ». Utilisés par le portail et les jeux avec la connexion par badge (`visiteurs.md`).
  - **Secret** : `nvp1.…`, donné à l'écran quand on l'enregistre, jamais affiché ; la base ne garde que son empreinte SHA-256,
    comme pour une clé d'intégration.
  - **Enregistrer cet écran** (liste) : un lien et un QR code à ouvrir sur l'écran du musée, dans le
    navigateur qu'il utilisera. Usage unique, 10 minutes (`Postes::LIEN_MINUTES`) ; en demander un autre annule le précédent ; seule
    l'empreinte du code est gardée. L'écran reçoit un nouveau secret dans un cookie : celui qui était enregistré avant pour ce
    poste redevient un visiteur ordinaire, sa session se ferme et les jeux qui y sont ouverts ne valent plus. Refusé pour un poste révoqué. Côté écran : `portail.md`, « Écran du musée ».
  - **Page d'accueil du navigateur de l'écran** : la régler sur `/poste`, qui ouvre la destination du moment. Un changement dans
    l'admin vaut alors au démarrage suivant. Y couper aussi l'enregistrement des mots de passe et le remplissage automatique : un
    visiteur peut s'y connecter par e-mail (#5).
  - **« Vu »** : dernière requête d'une page du portail ou d'un jeu ouverts sur l'écran, à la minute près ; une page laissée
    ouverte fait signe toutes les 5 minutes. Au-delà de quelques minutes, l'écran est éteint, hors ligne ou sur un autre site. Un
    interactif externe qui n'utilise pas la librairie ne fait pas signe.
  - **Révoquer** garde le poste dans la liste, « Révoqué », sans retour ; **supprimer** l'efface.
  - **Exposition supprimée** : ses postes partent avec elle, la confirmation les compte. **Étape supprimée, ou retirée de
    l'exposition** : le poste reste et ouvre la page de l'exposition (`Poste::getEtapeOuverte()` renvoie null).
  - **Migration** : elle s'arrête sans rien changer si `peripherique` ou `flotte` contient des lignes ; les vérifier et
    vider la table avant de la relancer.
  - **Pas encore fait** : l'écran de veille (#583).
  - Tests : `PostesTest`, `PosteEcranTest`, `ConnexionParBadgeTest`, `AdminCloisonnementTest`.

- **Santé (#86)** : Admin › Réglages › Santé (`App\Sante\Sante`, ROLE_ADMIN) — base, worker (signal de vie en cache
  écrit par `SignalWorker` à chaque tour de boucle, muet au-delà de 2 min), hub Mercure vu de l'application, puis **vu du worker** (#609 : autre conteneur, autre adresse ; lui
  seul suit la présence, les parties abandonnées et les rendez-vous), file d'envoi, envois en
  échec (file `failed` : réessayer ou supprimer depuis l'admin), webhooks en échec, espace disque, réglages de
  production (secrets propres au serveur, en `prod` seulement, #474, `App\Sante\ReglagesProduction`), ressources
  lourdes déclarées par les interactifs (en ligne, bonne taille, CORS, #485, `App\Service\RessourcesLourdes`). Alerte sur la
  page « Programmation » (échecs, worker arrêté ou sans temps réel).
  - **Chronologie d'une partie (#448)** : Admin › Santé › « Chronologie d'une partie » (`/admin/sante/chronologie`,
    ROLE_ADMIN). Un champ « code de partie » (code des joueurs, clé du topic ou début de clé) ; sans code, les parties
    actives depuis 24 h (`Parties::recentes()` : code, groupe, nombre de joueurs, dernière activité) mènent chacune à
    sa chronologie. Le tableau (heure de Paris, joueur ou appareil, source navigateur/serveur, événement ; un texte
    long se replie) vient du service de la commande `app:temps-reel:chronologie` (`App\TempsReel\Chronologie` :
    `journaux()`, `lignes()`, `assembler()`, `avecActeurs()`), sans logique propre au contrôleur hors filtres.
    Filtres par joueur (pseudo dans la partie ; un appareil sans pseudo connu apparaît par son identifiant de
    connexion) et par source, case « sans les signaux » (bilans par minute, #609 ; les refus restent) ; 2 000 événements affichés au plus. Seul
    le journal `temps_reel` est lu : les connexions vues par le hub restent en ligne de commande (`--hub`). Aucune
    donnée personnelle au-delà du pseudo. Tests : `tests/Functional/SanteChronologieTest.php`.
  - **Incidents des interactifs (#564)** : Admin › Santé › « Incidents des interactifs » (`/admin/sante/incidents`,
    ROLE_ADMIN). Derniers incidents remontés par la librairie (#546, journal `incidents`), le plus récent (heure de
    réception, à Paris) en premier : interactif, type (`module` : `api`, `temps-reel` ou celui du jeu), code et nombre,
    message court ; « Détail » déplie le contexte de la ligne (appel en cause, versions, appareil, empreinte du
    visiteur, connexion), sans rien ajouter à ce que le journal contient. Filtres par interactif (« Inconnu » : absent
    du catalogue ou non transmis), par type et par période (aujourd'hui, 7 jours par défaut, 14 jours) ; une valeur
    inconnue est ignorée. `App\Incidents\LecteurIncidents` lit les fichiers du jour et des jours précédents **depuis la
    fin, par blocs**, jamais en entier : 20 000 lignes ou 20 Mo au plus (la page le dit quand la limite est atteinte),
    200 incidents affichés. Le contenu vient de navigateurs, donc de n'importe qui : champs connus seulement, tout est
    échappé par Twig (jamais de `raw` sur cette page), une ligne illisible ou démesurée est passée, et les filtres ne
    servent jamais à construire un nom de fichier. Tests : `tests/Functional/SanteIncidentsTest.php`,
    `tests/Unit/Incidents/LecteurIncidentsTest.php`.
- **Rendez-vous programmés (#501)** : Admin › Rendez-vous (`/admin/rendez-vous`, `RendezVousAdminController`, entité
  `RendezVous`). Un organisateur gère ceux des jeux de ses expositions, l'admin tous. Champs : titre (100 caractères), jeu
  (une étape de parcours dont le jeu se joue à plusieurs, `x-navinum.joueurs` ou `joueursMax`), répétition (« une fois »,
  « chaque jour d'ouverture », « certains jours »), jour ou jours de la semaine, heure (Paris), ouverture avant l'heure
  (0 à 60 min, 10 par défaut), places (de 2 au maximum du jeu dans cette étape ; vide : ce maximum), compte à rebours sur
  le portail (décoché, l'annonce reste, sans le temps restant), actif. La liste montre le prochain rendez-vous. Ce que voit le
  visiteur : `portail.md`, « Rendez-vous programmés sur le chemin ».
  - **Surtout en ligne** : rejoindre demande un compte qui se montre aux autres ; sur une borne, un badge ou un simple pseudo n'a que
    l'annonce, sans « Rejoindre ». Le formulaire le dit.
  - **Jour d'ouverture** = jour où une exposition qui contient l'étape est en cours (dates de l'exposition), quelle que soit
    la répétition : Navinum ne connaît pas les jours de fermeture du musée. « Une fois » un jour sans exposition est refusé.
  - Retirer l'étape de son parcours supprime ses rendez-vous. Ce que fait le serveur à l'heure dite : `interactifs.md`,
    « Rendez-vous programmés ».
- **Essayer un jeu à badges sans lecteur (#619)** : Interactifs › « Aperçu » (triangle vert) ; le jeu montre « Simuler un badge »
  tant qu'il en attend un. « Lancer » depuis un parcours montre le jeu comme un visiteur le voit, sans ces boutons.
- **Badges (#5)** : Admin › Visiteurs › « Badges RFID » et « Groupes de badges » (admin seulement). Le numéro d'un badge se
  saisit ou se lit (lecteur USB) mais ne s'affiche jamais : le champ « Repère » (« Badge 12 ») sert à le reconnaître.
  **« Enregistrer des badges »** : choisir le groupe, puis passer les badges l'un après l'autre ; chacun reçoit le repère suivant
  (« Badge 12 », puis « Badge 13 »). Un badge déjà connu est signalé, sans rien changer. Seuls les badges enregistrés ici, ou remis
  depuis la fiche d'un visiteur, sont acceptés par le profil et les écrans.
  « Retrouver », en haut de la liste, ouvre la fiche du badge passé sur le lecteur (en POST : le numéro ne va pas dans une
  adresse). « Remettre à zéro » détache le badge de son joueur : sur un badge, ou sur tout un groupe (jamais ceux du
  personnel ni ceux marqués à garder, à retirer depuis la fiche du visiteur). Fiche d'un visiteur : associer, remplacer
  ou retirer son badge. Supprimer un groupe garde ses badges, sans groupe. Règles : `visiteurs.md`, « Badges des visiteurs ».
- **Points d'extension du contrôleur commun** : `preparerListe()` complète les éléments de la page affichée, `beforeDelete()` est
  appelé juste avant une suppression.
- **Données de plus sur une fiche** : `donneesFiche()` (`AbstractCrudController`) les passe au gabarit spécifique.
- **Réglages du portail (#504)** : dans la page du portail (#820, plus bas ; `/admin/portail`, `ReglagesPortailAdminController`, admin seulement :
  le réglage vaut pour tout le musée). Mode « en ligne » (au départ) ou « sur place » des pages communes (accueil, « En ce
  moment », profil), proposé aussi à la création d'une exposition, et textes de présence du musée, d'une
  exposition et d'un jeu, au singulier et au pluriel : 40 caractères au plus, `{n}` obligatoire à la place du nombre, vide pour le
  texte du mode. Ce que voit le visiteur : `portail.md`, « Mode et textes de présence » ; pour ses jeux : ci-dessous.
- **Mode borne d'après l'exposition (#313)** : dans une exposition sur place, une étape s'ouvre toujours en mode borne ; en
  ligne, jamais (`App\Service\ModeBorne`, règle complète dans `visiteurs.md`). Le réglage n'est plus dans le formulaire d'une
  étape. Une valeur enregistrée avant n'est plus lue et disparaît au prochain enregistrement ; dans un JSON importé ou saisi à la
  main, elle est acceptée, sans effet, et un message le dit. Il reste dans la configuration de l'**interactif**, pour un
  lancement hors exposition (« Aperçu », jeu ouvert seul).
  - **Avertissement, jamais un blocage** : un interactif qui ne déclare pas `modeBorne` dans son `configSchema` ne sait pas
    tourner sur un appareil partagé. S'il est dans une exposition sur place, l'admin le dit dans la fiche de l'exposition (et après
    son enregistrement), sur la page du parcours et dans la configuration de l'étape.
  - « Essayer », sur la page du parcours, prend la première exposition ouverte du parcours, donc son mode.
  - Tests : `tests/Functional/ModeBorneTest.php`.
- **Jeux de données (#84)** : `data/jeux/<nom>/jeu.yaml` + images, chargés par `App\JeuxDeDonnees\JeuxDeDonnees`
  (commande `app:jeu`). Éléments suivis (`jeu_donnees_element`) : recharger met à jour, retirer supprime exactement
  ce qui a été créé, même déplacé ; interactif et typologie existants partagés sans modification ; conflit de nom refusé ;
  transaction. `--dry-run` vaut pour `charger` et `retirer` (transaction annulée, aucun fichier touché) ; `retirer`
  demande une confirmation (`-n` pour un script). Un `jeu.yaml` mal formé donne un message avec la ligne de l'erreur
  (`JeuInvalide`, #226), pour `lister` comme pour `charger`. **Contrôles du chargement (#483)**, aussi en
  `--dry-run` : un interactif en base dans une version plus ancienne que le manifeste désigné par le jeu bloque le
  chargement (message avec la commande `app:interactif:import` à lancer ; le jeu n'importe jamais un interactif
  partagé) ; un champ de configuration absent du schéma de l'interactif est refusé
  (`ConfigSchema::champsInconnus()`, objets libres du schéma non contrôlés) ; `@image:cle` dans une configuration (#631) vaut
  dans les champs `navinum-media` du schéma, et une clé inconnue ou un autre champ est refusé avec son chemin ; une scène du portail (`scene` d'une
  exposition ou d'un placement, #597) a les mêmes contrôles que dans l'admin (`App\Portail\Scenes`), comme `ordre`, `question` et `reponse` d'une exposition ; une exposition du jeu
  ne dépasse pas 5 parcours (20 en carte, #875), ceux ajoutés dans l'admin compris (#598). Un jeu par interactif (`devoilement`, `sept-differences`, `archives-oubliees`,
  `rangement-voyage` avec ses deux thèmes, `worldtrip`) plus `demo-musee` (dev, prod), `passion-cuisine`, `passion-faune-marine` et `passion-peintres` (un thème décliné sur plusieurs jeux, #409, #738, #739) et `test-minimal` (tests : `$this->chargerJeu()` du
  `DatabaseTestTrait`).
  **Rechargement et arbre du musée (#778)** : place, ordre, noms et adresses changés dans l'admin sont gardés, un élément supprimé ne
  revient pas, une étape garde son identifiant ; contenu et réglages reviennent au fichier. `JeuDonneesElement::rangement` retient ce que le
  fichier donnait : une valeur différente en base vient de l'admin. Option `--remettre` pour revenir au fichier. Étapes suivies une par une
  (`etape:<parcours>/<clé>`) ; celles d'un jeu chargé avant ce suivi sont reconnues au premier rechargement (`reconnaitre()`). Tests :
  `JeuxDeDonneesRangementTest`.
  **Rôle (#446)** : installer un contenu jouable d'un coup. Il crée une exposition et un parcours parce qu'un visiteur
  ne lance un interactif que depuis une étape de parcours (configuration du musée, adresse du portail, QR code, jeton
  `?nv=`). `retirer` supprime ce que le jeu a créé (médailles gagnées pour ses médailles comprises, et l'XP d'une
  typologie qu'il a créée), garde un interactif ou une typologie déjà présents (en prod, interactifs importés par
  `bin/deployer`), les comptes et le journal des visites. Démo et
  tests, pas encore de contenu réel. Détail et exemple : `data/jeux/README.md`, « À quoi sert un jeu de données ».

### Arbre du musée : les actions du serveur (#774)

Expositions, parcours et étapes en un seul arbre, dans l'ordre du portail : `App\Arbre\ArbreDuMusee` (service) et
`ArbreAdminController` (`/admin/arbre`, réponses JSON).

**La page « Programmation » (#776)**, accueil de l'admin (`/admin`, `templates/admin/musee.html.twig`, `assets/admin/musee.js`), s'en sert :
créer (exposition, parcours, jeu du catalogue) et renommer sur place (crayon ou F2 ; Entrée valide, Échap annule), et un panneau
pour le reste : dates, présentation (`synopsis`), mode, liens vers les réglages, la scène, les QR codes et le portail. Les chiffres et les
dernières sessions, qui étaient à l'accueil, sont dans Visiteurs › Activité (`/admin/activite`, admin seulement).

- Enregistrement immédiat, une action à la fois, chacune avec l'état laissé par la précédente. La page redessine l'arbre renvoyé
  par le serveur. Refus ou réseau coupé : l'ancienne valeur revient, message près du champ ; une création refusée garde la saisie.
- Un lien suivi pendant un enregistrement attend la réponse : la page suivante montre la nouvelle valeur.
- Adresse d'un élément : `/admin#<exposition>[/<parcours>[/<étape>]]` (`-` : dans aucune exposition) ; elle le déplie et l'ouvre.
- Écran étroit (moins de 1200 px) : le panneau passe par-dessus, en bas sur un téléphone debout. Au téléphone, seule la première
  exposition est dépliée.
- **Déplacer (#777)** : par la poignée, à la souris ou au doigt (SortableJS, MIT, par `importmap.php`, chargé sur cette page seulement ; sans lui,
  le reste marche) ; aux flèches sur la poignée ; dans le panneau, « Monter » / « Descendre » (« Avancer » / « Reculer » pour un jeu) et
  « Dans l'exposition » / « Dans le parcours » (à la fin de la liste choisie). Au doigt, il faut un appui court sur la poignée : un
  balayage fait défiler la page. Pendant le geste, une exposition pleine ou qui a déjà le parcours est en rouge (dépôt refusé, avec la raison),
  une exposition repliée s'ouvre quand on reste dessus, et les expositions qu'on range sont montrées sans leurs parcours. Un parcours dans
  aucune exposition n'a pas de rang : on peut seulement le ranger dans une exposition.
- **Supprimer (#777)** : la corbeille (toujours visible sur une exposition et un parcours, sur un jeu quand il est choisi) ouvre le bilan
  du serveur et la confirmation dans le panneau. Bilan relu si l'arbre a changé entre-temps. Pas de corbeille pour un diffuseur (`supprimable`).
- **Annuler (#777)** : bouton du message pendant 8 secondes, ou Ctrl+Z hors d'un champ ; la dernière action seulement. Déplacement, nom et
  création : déjà enregistrés, l'action inverse part au serveur (une création où quelqu'un a déjà ajouté quelque chose est gardée).
  **Suppression : l'élément est seulement caché**, et envoyée à la fin du délai, à l'action suivante (ouvrir un autre bilan compte), ou en
  quittant la page (`pagehide`, requête `keepalive`). Refusée ou perdue : l'élément est encore là. Les champs du panneau (dates, présentation,
  mode) ne s'annulent pas.
- Messages dans la barre du haut (juste dessous au téléphone), cachés pendant un geste ; ils annoncent la nouvelle place aux lecteurs d'écran.
- Tests : `AdminMuseeTest`, `musee-admin.test.cjs` (tests de la librairie).

| Route | Paramètres (formulaire, plus `_token` : jeton CSRF `arbre`) |
|---|---|
| `GET /admin/arbre` | l'arbre que voit le compte ; `sans_exposition` pour l'administrateur seulement |
| `POST …/exposition` | `nom`, `place` (celle de l'arbre) |
| `POST …/exposition/{id}/parcours` | `nom`, `place` (celle de l'exposition) |
| `POST …/parcours/{id}/etape` | `interactif`, `place` (celle du parcours) |
| `POST …/{type}/{id}/renommer` | `nom`, `etat` ; une étape au nom vide reprend le titre du jeu |
| `POST …/exposition/{id}/modifier` | `champ` (`synopsis`, `mode`, `debut`, `fin`), `valeur` (dates : AAAA-MM-JJ, vide pour aucune), `etat` |
| `POST …/parcours/{id}/modifier` | `champ` (`successif` : `1` ou `0` ; `slug` : vide, calculé depuis le nom ; `position` : « latitude, longitude » ou vide ; `phrase` ; `repere`), `valeur`, `etat` |
| `POST …/etape/{id}/modifier` | `champ` (`minutes` : 1 à 240 ; `image` ; vides : ce que donne le jeu), `valeur`, `etat` |
| `POST …/exposition/{id}/deplacer` | `position`, `etat`, `place` |
| `POST …/parcours/{id}/deplacer` | `depuis`, `vers` (expositions), `position`, `etat`, `place_depart`, `place_arrivee` |
| `POST …/etape/{id}/deplacer` | `vers` (parcours), `position`, `etat`, `place_depart`, `place_arrivee` |
| `GET …/{type}/{id}/bilan` | parcours : `?exposition=` d'où on le supprime |
| `POST …/{type}/{id}/supprimer` | `etat` **du bilan** ; parcours : `exposition`, `portee`, `confirme` |

`{type}` : `exposition`, `parcours` ou `etape`. `position` : rang voulu dans la liste d'arrivée, à partir de 0, l'élément déplacé
non compté.

- **Réponse** : `{ element: { type, id }, arbre }` (201 pour une création) ; avec `page=<id d'un parcours>` (#819), `page` au lieu d'`arbre` : ce parcours en
  détail, null s'il n'est plus là ou plus à ce compte. Refus : `{ error, code }`, 422 (règle), 403 (droit
  ou jeton) ou 409. Rien n'est modifié.
- **Deux personnes en même temps** : chaque élément de l'arbre a un `etat`, chaque liste une `place` (ses éléments et leur ordre).
  L'action renvoie ceux qu'elle connaît ; s'ils ont changé, ou si l'élément n'existe plus : 409 `CONFLIT`, « L'arbre a changé »,
  avec l'arbre à jour. Les actions de l'arbre passent une par une (verrou PostgreSQL).
- **`Parcours.ordre` est commun à toutes ses expositions** : ranger un parcours partagé peut changer son rang dans les autres.
  D'où l'arbre entier renvoyé après chaque action. Un rangement redistribue les numéros existants ; il ne renumérote la liste que s'il
  en manque ou s'il y a des égalités.
- **Dates (#776)** : depuis l'arbre, une fin avant le début est refusée. La page complète, elle, ne le contrôle pas.
- **Expositions d'un organisateur** : il range les siennes entre elles ; celles des autres gardent leur rang.
- **Déplacer** : une étape garde son identifiant (réglages, scène, scores, rendez-vous, écrans et parties en cours la suivent) ;
  adresse déjà prise à l'arrivée : `-2`, `-3`… Un écran du musée réglé sur une étape sortie de son exposition ouvre la page de
  l'exposition. Un parcours partagé ne quitte que l'exposition de départ. Refus : exposition pleine (5 parcours, 20 en carte), parcours déjà
  présent. `vers` vide (« dans aucune exposition ») : administrateur seulement.
- **Supprimer** : le bilan dit ce qui part (parcours, jeux placés, rendez-vous, écrans), ce qui est gardé et où. Un parcours utilisé
  ailleurs demande `portee=exposition` (le retirer d'ici) ou `portee=partout` avec `confirme=1`. Les expositions et les écrans d'un
  autre organisateur sont comptés (`expositions_masquees`, `ecrans_masques`), jamais nommés. Scores et journal des visites gardés.
- **En préparation (#818)** : `en_preparation` de chaque exposition, modifiable (`modifier`, `1` ou `0`) ; `successif` de chaque parcours, réglé sur sa
  page (#819) ou sa fiche (« Ordre de jeu »). Effets : `portail.md`.
- **Dans le portail ou non (#775)** : `dans_le_portail` de chaque exposition ; faux si elle est `terminee`, en préparation ou n'a aucun jeu. La liste et
  la fiche des expositions disent alors « Pas encore dans le portail : ajoute un jeu », et « Voir dans le portail » (fiche) est
  désactivé. Un parcours sans jeu porte la même mention sur sa page.
- Tests : `tests/Functional/ArbreDuMuseeTest.php`. Une nouvelle route qui reçoit un élément a son cas dans `actionsChezUnAutre()`.

### Page d'un parcours (#819)

`/admin/parcours/<id>` (`templates/admin/parcours/show.html.twig`, `assets/admin/parcours.js`, données : `App\Arbre\PageDeParcours`). Créer un parcours, le
ranger ailleurs ou le supprimer : dans « Programmation ». Les réglages d'un jeu, ses textes avant de jouer et sa scène gardent leur page.

- **Les jeux dans l'ordre**, avec le titre de l'étape, son image et sa durée. Toucher un jeu ouvre ses réglages sur place : titre, durée, image,
  QR code, « Essayer », « Avancer » / « Reculer », « Retirer du parcours ». Ordre : poignée (souris, doigt) ou flèches du clavier dessus.
- **Durée** : `ParcoursInteractif.minutes`, facultative, de 1 à 240. Le total du parcours n'additionne que ces minutes et dit combien de jeux n'en
  ont pas : une durée écrite en texte (« De 15 à 45 min ») ne se compte pas. Ce que lit le visiteur : `portail.md`, « Fiche d'un jeu ».
- **Ordre de jeu** : « Libre » ou « Un jeu après l'autre » (#818).
- **Enregistrement immédiat** par les actions de l'arbre, « Annuler » 8 secondes (la dernière action), refus sous le champ, conflit : le parcours à jour.
  Retirer un jeu n'est envoyé qu'à la fin du délai ; s'il a des rendez-vous ou des écrans du musée, une fenêtre le dit d'abord.
- **Ce que voit le visiteur** : la vraie page de l'exposition (`…/apercu/<exposition>`) ou la fiche du jeu, dans un cadre à la taille d'un téléphone,
  debout ou couché, ou d'un ordinateur ; exposition en préparation comprise. La page reçoit `apercu` : ni joueur, ni présence, ni partie, aucun lien suivi
  (contrôleur `portail--apercu`). Toucher un jeu dans l'aperçu ouvre ses réglages. Écran étroit : « Régler » ou « Aperçu », en bas.
- Parcours partagé : un changement vaut pour toutes ses expositions ; celle d'un autre organisateur est comptée, jamais nommée ni montrée.
- Sans JavaScript : la liste et ses formulaires (`data-secours`).
- Tests : `PageDeParcoursTest`, `parcours-admin.test.cjs` (tests de la librairie).

### Réglages d'un jeu dans un parcours (#822, #823, #824)

`/admin/parcours/<id>/interactifs/<étape>/reglages` (organisateur, dans son périmètre) : la page où mènent tous les liens de l'admin.
« …/config » reste le secours, sans JavaScript ou sans JSON Schema. Un interactif au catalogue, hors parcours, garde le formulaire à onglets.

- **Une page à la fois** : sommaire à gauche, un élément au centre, l'essentiel d'abord, « Autres réglages » replié (réglage avancé,
  identifiant, facultatif encore vide). Ordre : réglages du jeu, réglages communs, puis titre, image et adresse de l'étape. Écran étroit en
  portrait : le sommaire, ou une page et son bouton de retour. La page ouverte est dans l'adresse (`#…`), le bouton Retour du navigateur marche.
- **Fabriquée depuis le JSON Schema**, sans rien de propre à un jeu : `assets/admin/reglages-modele.js` (chemins, pages, noms, recherche,
  changements ; n'affiche rien) et `assets/admin/reglages.js` (affichage, saisie). Ce que la page ne sait pas dessiner (types multiples, listes
  de listes, objet sans `properties`) se règle en JSON sur place. Indications facultatives des jeux : `x-navinum.ui`, kit du développeur.
- **Listes (#823)** : glisser la poignée (SortableJS), ou ses flèches du clavier ; « Ajouter » (qui ouvre la page du nouvel élément),
  dupliquer (`id` libre calculé), supprimer, dans la liste ou depuis la page de l'élément ; `minItems` et `maxItems` coupent les boutons. « Annuler » (8 s) défait le dernier geste ; rien n'est
  enregistré avant « Enregistrer ». Chaque élément porte une identité, jamais envoyée : déplacé, il garde ses changements et se compare à lui-même.
- **Bonne réponse** (`designe`) cochée à côté du texte, une ou plusieurs selon le type. Elle suit son élément quand la liste change d'ordre ;
  s'il est supprimé, elle reste à choisir : jamais une autre à sa place.
- **Images et longues listes (#823)** : une image de la médiathèque, ou d'un choix avec `images`, se prend en vignettes (miniatures), avec
  recherche et ajout à la médiathèque ; un choix de plus de 14 valeurs s'ouvre en liste, avec recherche, rangée par « Groupe · nom ».
- **Recherche** dans les noms des réglages et dans les textes, sans accent ; jamais dans la valeur d'un secret.
- **Enregistrer** envoie tout d'un coup (`donnees` : `{ config, etape, etat }`) ; mêmes contrôles que la page habituelle (`controler()`,
  `retenir()`, `poserEtape()`, communs aux deux). Un refus (422) : rien n'est enregistré, messages par section. `etat` est l'empreinte des
  réglages, de l'étape et des valeurs reprises du jeu : s'ils ont changé depuis l'ouverture, 409. Une partie en cours garde les siens (#821).
- **Barre des changements (#824)** : leur nombre, et leur liste (avant, après), chacun annulable ; « Tout annuler » se défait lui-même.
- **Erreurs près du champ (#824)** : le serveur les rend avec leur chemin (`erreurs: [{ section, message, chemin }]`,
  `OngletsConfiguration::erreursParChamp()`, `MediasConfiguration::erreursParChamp()`) ; la page montre le message sous le réglage, compte les erreurs dans le
  sommaire et ouvre la première. `POST …/reglages/verifier` fait les mêmes contrôles sans rien enregistrer (import, JSON, éditeur du jeu).
- **Essayer le jeu (#824)** : `POST …/reglages/essayer` contrôle les réglages de la page, puis rend l'adresse d'un lancement qui les porte
  (`LaunchToken::reglagesEssayes`, `LaunchService::creerEssai()`), valable une heure. L'étape ne change pas. Rien n'est compté : ni journal, ni XP, ni
  médaille, ni présence. Ses parties sont privées et n'acceptent que les pages ouvertes avec ce même lien ; pas de lien d'invitation, et
  « partie ouverte » y reste sans effet. Se connecter pendant l'essai ne crée pas de lancement ordinaire : on revient au même lien. Le titre, l'image et
  l'adresse de l'étape ne sont pas dans l'essai. « Essayer la version enregistrée » (menu « Plus ») ouvre le jeu comme un visiteur anonyme, et compte.
- **Aperçu et éditeur du jeu (#824)** : ceux que le jeu livre (`x-navinum.apercu`, `x-navinum.editeur`, kit du développeur). L'aperçu suit la saisie, à
  droite ou au-dessus de la page ; l'éditeur s'ouvre dans une fenêtre, et ce qu'il rend est vérifié par le serveur, puis posé dans la page.
- **Menu « Plus » (#824)** : télécharger les réglages enregistrés (secrets en clair : administrateur seulement), ouvrir un fichier, voir ou coller le JSON,
  remettre les valeurs du jeu. Tout se pose dans la page : rien n'est enregistré avant « Enregistrer ». Un réglage inconnu du jeu est laissé de côté, et nommé.
- **Secrets** (`x-navinum.secret`, cachés aux joueurs) : visibles dans leur champ pour qui règle le jeu ; `•••` dans le JSON, l'aperçu et l'éditeur, et
  `•••` renvoyé garde la valeur.
- Tests : `ReglagesDEtapeTest`, `PartieAutreEtapeTest` (partie d'essai), `reglages-admin.test.cjs`.

### Page du portail (#820)

`/admin/portail`, Réglages › Portail, administrateur seulement (`templates/admin/reglages_portail.html.twig`, `assets/admin/portail.js`, données et règles :
`App\Arbre\PageDuPortail`). Un organisateur règle ses expositions dans « Programmation » et leur fiche.

- **Expositions dans l'ordre du portail**, en préparation et sans jeu comprises ; les terminées sont comptées et gardent leur rang. Ordre : poignée, flèches
  du clavier ou boutons. Réglages sur place : montrée ou en préparation (#818), présentation, couleur et forme de la scène, question à découvrir et sa réponse,
  où l'on joue. Le nom et les dates restent dans « Programmation », le sol et les objets dans l'onglet « Scène ».
- **Couleur ou forme d'une scène automatique** : la scène tirée de l'image de l'exposition devient une scène composée, avec cette image au sol ; changer ensuite
  l'image de l'exposition ne la change plus. Sans image de la médiathèque, il n'y a rien à colorer.
- **Pages communes** : mode et textes de présence (#504).
- **Mettre en ligne** : rien n'est public avant ; les changements ne sont que dans la page (pas de brouillon, elle prévient avant d'être quittée). La fenêtre les
  liste, avec « Défaire » pour chacun. `POST /admin/portail/mettre-en-ligne` : `changements` (JSON, seulement les différences), `etat` ; tout est enregistré, ou
  rien. Refus : `erreurs` par champ ; portail changé par quelqu'un d'autre (409) : les changements sont reposés sur le portail à jour, à relire. « Annuler »,
  8 secondes, remet l'ancien portail.
- **Aperçu** : les vraies pages (`POST /admin/portail/apercu`), avec les changements posés sur des copies que Doctrine n'enregistre pas ; accueil ou exposition,
  trois appareils (téléphone debout ou couché, ordinateur), nombres de joueurs d'exemple, « Voir l'actuel ». Toucher une exposition, une question ou le nombre de joueurs ouvre son réglage (messages
  du contrôleur `portail--apercu`).
- Sans JavaScript : le formulaire du mode et des textes de présence.
- Tests : `PageDuPortailTest`, `ReglagesPortailTest`, `portail-admin.test.cjs` (tests de la librairie).

### Rôles de l'admin

- `ROLE_ADMIN` : tout. `ROLE_ORGANISATEUR` : expositions de son organisateur (éditeur ou diffuseur) et leurs parcours.
  Un compte organisateur sans organisateur (le sien a été supprimé) ne peut plus se connecter (`UserChecker`) et ne
  voit aucune exposition. Les formulaires ne proposent que ce qui appartient à l'organisateur ; le lien entre un
  parcours et ses expositions se fait depuis le formulaire du parcours (`ParcoursType`, option `restreint`).
- **Formulaire d'exposition (#228)** : pour un organisateur, l'éditeur d'une exposition qu'il crée est son
  organisateur (pas de champ éditeur) ; il ne change pas l'éditeur d'une exposition existante. Le diffuseur se choisit
  parmi son organisateur et celui déjà enregistré par un admin (`ExpositionType`, options `organisateur`,
  `diffuseurActuel`, `restreint`). Seul l'admin choisit librement l'éditeur et le diffuseur.
- **Mode de visite d'une exposition (#313)** : « en ligne » ou « sur place », dans sa fiche (`Exposition::mode`, mots et constantes
  de `ReglagesPortail`). Obligatoire dans le formulaire ; à la création, celui du portail est proposé. Un organisateur le règle
  pour ses expositions. Migration `Version20261225010000` : les expositions existantes ont pris le mode du portail. Effet pour
  le visiteur : `portail.md`, « Mode et textes de présence ».
- **Exposition dans le portail (#598)** : la liste suit l'ordre du portail (colonne « Ordre », puis la plus récente d'abord).
  Recharger un jeu de données garde l'ordre choisi ici (#778). « Ordre dans le portail », « Question à découvrir » et « Réponse à la question »
  (la question sans la réponse, ou l'inverse, est refusée) ; détail dans `portail.md`.
- **5 parcours au plus par exposition (#598)** : le contrôle est sur le parcours (contrainte
  `App\Validator\ExpositionsNonPleines`), puisque le lien se règle dans son formulaire ; le message nomme l'exposition
  pleine. Seul un **nouveau** lien est refusé : une exposition à 5 parcours, ou qui en avait déjà plus avant la règle, et
  ses parcours restent modifiables. Expositions au-dessus du maximum :
  `SELECT e.libelle, COUNT(*) FROM exposition e JOIN exposition_parcours ep ON ep.exposition_id = e.id GROUP BY e.id HAVING COUNT(*) > 5;`
- **Exposition en carte (#875)** : « Affichage dans le portail » (`affichage`, « Un chemin » ou « Une carte ») et « Fond de la carte » (`fondCarte`), dans la fiche. En carte : 20 parcours
  au plus (`Exposition::parcoursMax()`, aussi dans l'arbre, `parcours_max` de chaque exposition). Un fond est obligatoire ; revenir au chemin avec plus de
  5 parcours est refusé, avec le nombre. Chaque parcours a sa place, sa phrase et son repère : section « Sur la carte » de sa page (toucher la carte ou coller
  « latitude, longitude ») ou sa fiche. Sans place, ou hors du fond : signalé dans la fiche de l'exposition, dans l'arbre (`hors_carte`) et sur la page du
  parcours, jamais bloquant. Aperçu : `/admin/expositions/<id>/apercu`, la vraie page, où rien n'est compté. « Prochain lieu, annoncé « Bientôt » »
  (#877, `BientotType`, `BientotValide`) : nom et place obligatoires ensemble, sur le fond ; tout vide, aucun. Ajouter un fond ou un repère :
  `public/cartes/README.md`. Tests : `VueEnCarteTest`, `parcours-admin.test.cjs`.
- **Périmètre d'un compte** : `App\Arbre\Perimetre` (ce qu'il gère, ce qu'il supprime), utilisé par `OrganisateurScopeTrait`
  comme par l'arbre du musée. Une règle de droits sur une exposition ou un parcours s'écrit là, une seule fois.
- **Supprimer une exposition supprime aussi ses parcours utilisés nulle part ailleurs (#774)**, avec leurs étapes ; ceux d'une
  autre exposition sont seulement détachés. La confirmation de la liste les compte (`autresPertes()`). L'API d'administration
  (`DELETE /api/expositions/{id}`) et le retrait d'un jeu de données ne suivent pas cette règle.
- **Supprimer un parcours (#774)** : un organisateur ne le peut pas s'il est aussi dans l'exposition d'un autre (403, pas de
  bouton) ; il le retire de la sienne.
- **Suppression d'une exposition (#475)** : le diffuseur gère l'exposition (modification, parcours, étapes) mais ne
  la supprime pas ; seuls son éditeur et l'admin la suppriment. Point d'extension générique du CRUD :
  `canDelete()` (`AbstractCrudController`, vrai par défaut) refuse la suppression (403) et retire le bouton de la liste.
- **Comptes administrateurs (#475)** : on ne retire pas son propre rôle admin et on ne désactive pas son propre compte
  (en plus de ne pas le supprimer) ; le dernier administrateur actif ne perd ni son rôle ni son activation. Refus avec
  un message dans le formulaire (`UserAdminController::resteUnAdminActif`).
- **Adresse externe d'un interactif (#475)** : adresse complète en `http://` ou `https://` seulement (`InteractifType`).
- Règles vérifiées par `tests/Functional/AdminReglesDeGestionTest.php`.
- **Cloisonnement vérifié par test (#228)** : `tests/Functional/AdminCloisonnementTest.php` lit toutes les routes
  `admin_*` (et `/admin/*`) du routeur ; chacune doit avoir une règle dans `REGLES` (`admin`, `ressource`, `liste`,
  `creation`, `commun`, `arbre`), sinon le test échoue. Une route qui n'accepte que POST déclare l'identifiant de son jeton CSRF
  dans `JETONS` : les requêtes portent un jeton valide, c'est donc le périmètre qui refuse. **Nouvelle route de
  l'admin → lui donner sa règle.**
- Comptes en base (`admin_user`) ; plus d'utilisateur en mémoire.
