# Kit du développeur d'interactif (#101)

> Créer un jeu (un « interactif ») pour Navinum : modèle de départ, règles, tests et mise en ligne. À tenir à jour avec
> le code. Référence de la librairie : `/docs/librairie/index.html` (générée, voir `docs/projet/librairie-js.md`) et
> `assets/lib/navinum-api/README.md` ; détails des interactifs :
> `docs/projet/interactifs.md` ; contrat de lancement : `docs/projet/contrat-lancement.md`.

> **Nouvelle ville de WorldTrip ?** Lire d'abord [« Recette d'une ville : par où commencer »](../../interactifs/worldtrip/README.md#recette-dune-ville--par-où-commencer).

## En cinq minutes

```bash
bin/nouvel-interactif chasse-au-tresor "Chasse au trésor"   # copie le modèle avec un nouvel identifiant
cd interactifs/chasse-au-tresor && npm ci && npm test && npm run build
bin/console app:interactif:import public/interactifs/<identifiant>/navinum.json
```

`npm ci` installe exactement ce que fixe le `package-lock.json` copié du modèle, comme la CI. `npm install` ne sert
que pour ajouter ou changer une dépendance (il met à jour le `package-lock.json`, à commiter). La CI vérifie aussi que
le modèle donne, par `bin/nouvel-interactif`, un jeu qui passe ses tests et se construit sans retouche.

**Ce que `bin/nouvel-interactif` change dans la copie** : identifiant, libellé (titre de la page, manifeste,
médaille), nom du paquet dans `package.json` **et** `package-lock.json`, un `README.md` court au nom du jeu, le
**préfixe des événements** (`enigmes.terminees` → `chasse-au-tresor.terminees`, dans le manifeste et dans
les sources `src/`), et le vocabulaire du modèle : ses « énigmes » deviennent des « questions » (clés de configuration
`questions` et `nbQuestions`, épreuve `/questions`, `src/logique/questions.js`). Le script vérifie à la fin qu'il ne
reste rien du nom du modèle. Ajouter un mot propre au modèle oblige donc à compléter sa table `VOCABULAIRE`.

**Renommer un événement** (ou en ajouter un) : il apparaît des deux côtés, à changer ensemble.

- Dans `public/navinum.json` : `events[].type`, et chaque règle qui le cite (`gamification.regles.xp[].evenement`,
  `medailles[].evenement`, liste `scoreSession`).
- Dans le code : l'appel `api.gamification.evenement('<type>', …)`.

Puis **monter la `version`** du manifeste (sinon les nouvelles règles ne sont pas importées), avec celle de
`package.json` (voir « Le manifeste »), et réimporter. Un
événement envoyé sans règle ne rapporte rien, sans erreur : vérifier dans l'admin (Interactifs › Gamification).

**Écrire le scénario PHP du jeu** (règle du dépôt : un scénario par jeu) : un test dans `tests/Functional/` qui
importe le manifeste et joue une partie par l'API, comme la librairie le ferait. Il vérifie notamment les réponses
vérifiées par le serveur, les événements et l'XP ou les médailles attendus. Points de départ :
`tests/Functional/ModeleInteractifTest.php` (import du manifeste du modèle, solutions gardées secrètes) et
`PartieArchivesEnigmesTest.php` (partie complète jouée par l'API).

Puis, dans l'admin : **Interactifs › « Aperçu »** lance le jeu avec sa configuration par défaut, sans parcours ni
exposition (le **bac à sable**). Un jeu qui attend un badge y montre « Simuler un badge » (#619). Pour le placer dans un parcours : admin › Programmation, « Ajouter un jeu ».

**« Essayer le jeu »** (#824), dans la page des réglages d'une étape, ouvre le jeu avec les changements **non enregistrés** : `ctx.config`
les porte, `ctx.mercure` est `null` (les réglages de cet essai ne changent plus : `ctx.onConfigChange` n'est pas appelé), sans visiteur connu ;
`api` accepte vos événements mais rien n'est compté (`gamification: null`). Le lien vaut une heure. À plusieurs : ouvrez le **même lien** sur
les autres appareils, la partie n'accepte que lui, et n'a pas de lien d'invitation.

Pendant le développement, `npm run dev` sert le jeu avec Vite (rechargement à chaud) ; la librairie, le thème et
`/config.js` viennent du Navinum local. Pour tester avec un vrai lancement, ajouter à l'adresse de Vite le paramètre
`?nv=<jeton>` d'un lancement « Aperçu ».

## Le modèle : « Énigmes »

`interactifs/modele/` est un vrai petit jeu, en JavaScript sans framework (Vite seulement), construit dans
`public/interactifs/fd9e9d66-cccc-46d9-b387-1a90f0d3022a/`. Un groupe résout des énigmes ; le serveur vérifie chaque
réponse, tient les scores et désigne le gagnant. Son organisation est **celle à garder dans un nouveau jeu** (#370) :

- `src/logique/` : les règles, en fonctions pures, testées par `npm test` (`tests/*.test.js`, `node --test`). Tout ce
  qui peut se calculer sans DOM ni librairie y va (règles, mais aussi textes calculés, décisions d'un arbitre…), avec
  son test. Seule exception : les briques d'équipe de la librairie, fonctions pures elles aussi, par
  `src/logique/briques.js` (voir « Briques d'équipe ») ;
- `src/etat.js` : l'état de la page, **à un seul endroit**, et la librairie `api` créée une fois ;
- `src/ecrans/` : un fichier par écran (accueil, jeu, fin…), `commun.js` pour ce qu'ils partagent, `rendre.js`
  qui choisit l'écran d'après l'état de la partie ;
- `src/jeu/` : ce que fait le jeu en réponse au joueur et à la partie (actions, déroulement ; dans un jeu plus riche :
  arbitrage, verdict, bot, commandes…) ;
- `src/affichage/` : le rendu (DOM créé élément par élément, jamais de HTML à partir de textes) ;
- `src/main.js` : seulement le démarrage et le branchement sur Navinum.

Chaque module importe ce dont il a besoin, et aucun fichier ne dépasse 400 lignes : au-delà, il se découpe. Exemple
de jeux complets ainsi rangés : « La malle à ranger » (`interactifs/rangement`, voir son README, « Organisation des
sources ») et « Les Archives oubliées » (`interactifs/archives-oubliees`, avec Phaser à part dans `src/scenes/`).

**Rendu en multijoueur** : l'écran se redessine quand un autre joueur marque. `remplacer()` (`src/affichage/dom.js`)
garde le texte saisi et le focus ; un champ qui change de sens prend une autre `data-cle` et repart vide. Le focus
n'est donné qu'à l'arrivée d'une nouvelle question, jamais repris pendant que le joueur fait autre chose. Les
annonces aux lecteurs d'écran passent par une zone `aria-live` dédiée (`annoncer()` de `src/affichage/dom.js`, qui
appelle `api.accessibilite.annoncer()` de la librairie, #454), pas par tout l'écran.

Il montre, dans `src/main.js`, `src/ecrans/` et `src/jeu/` :

| Besoin | Dans le modèle |
|---|---|
| Configuration réglée dans l'admin (sans les champs secrets) | `api.configuration.charger()` |
| Lancement inconnu ou expiré (`?nv=`) : « Ce jeu doit être relancé » et « Retour à l'accueil » | rien à faire : la librairie l'affiche dès `api.launch()` ou `api.configuration.charger()` (0.100.0), et lève toujours l'erreur |
| Session du joueur expirée, page restée ouverte | rien à faire : la librairie la reprend en silence et rejoue l'appel (0.106.0, #671). Si c'est impossible, elle affiche « Ta session a expiré » : voir « Session expirée » |
| Joueur connecté par le portail, en place sur un écran du musée, ou pseudo saisi sur une borne | `api.auth.exigerJoueur()` / `api.auth.joueurDeBorne()` / `api.auth.connecter({ pseudo, memoriser: false })` |
| Fin de partie d'un joueur de l'écran du musée : « Rejouer » et « Terminer » | `api.poste.terminer()` (`src/ecrans/fin.js`, #5) |
| En-tête commun (accueil, retour, nom de l'étape, XP, profil) | `api.bandeau.afficher({ entete: true })` |
| Commande générale du jeu (bascule « Règles ») dans l'écran du jeu ; score façon arcade | bouton du jeu ; classes `nv-arcade`, `api.arcade.formaterScore()` |
| Mémoire du joueur d'une partie à l'autre (record) | `api.memoire.lire()` / `ecrire()` |
| Partie de groupe : créateur, démarrage commun, temps réel ; retour après un rechargement | `api.multijoueur.partie()`, `demarrer`, `partie.reprendre()` |
| Écrans d'entrée en partie à plusieurs (créer, rejoindre par code ou lien, jouer seul, salle d'attente, lancer), communs à tous les jeux ; places déclarées dans `x-navinum.joueurs` | `api.multijoueur.entree(partie, { lancer, seulChoisi })`, `entree.afficher(element)`, `entree.demarrer()` (`src/ecrans/accueil.js`, #426, #433, voir ci-dessous) ; en mode borne, nom demandé avant |
| Après une partie jouée seul : rejoindre une partie ouverte ou en créer une | `api.multijoueur.rejouerAvecDautres({ partie, element, seul, rejointe })` (0.87.0, #499 ; « Rejoindre avec un code » depuis 0.88.0 ; voir « Parties ouvertes ») |
| Réponses vérifiées par le serveur (solutions jamais envoyées au navigateur) | épreuve `/enigmes`, `partie.verifier(reponse, { element })` |
| Énigme réglée en passant un badge, ou par un bouton sans lecteur | `api.rfid.surBadge()` (`src/jeu/reponse.js`, #619) ; `badge: true` dans la configuration |
| XP et médailles, à la fin de la partie, même pour qui finit avant les autres | `api.gamification.resultat(partie, 'enigmes.terminees', …)` (`src/jeu/partie.js`, #609) + règles du manifeste |
| Dire que le joueur a fini : dans un parcours dont les jeux s'ouvrent l'un après l'autre (#818), cela ouvre le suivant | type d'événement finissant par `.completed`, `.ended`, `.termine(s)` ou `.terminee(s)` (jeu, niveau ou mission), ou fin de partie déclarée (ligne suivante) ; sans aucun, le parcours resterait bloqué à ce jeu |
| Dire que la **partie** est finie (#855) : le portail montre le jeu « Exploré » et ne propose plus « Reprendre » | type finissant par `.completed` ou `.ended`, `partie.terminee`, ou type à vous déclaré dans le manifeste (`x-navinum.finDePartie`) ; l'envoyer aussi quand la partie est perdue |
| Thème marque blanche (facultatif) | classes `nv-*`, variables `--nv-*` (`src/styles.css`) |
| Animation avec sa version sans mouvement | `@media (prefers-reduced-motion: reduce)` (`src/styles.css`) |
| Logique testée | `npm test` (`tests/logique.test.js`), lancé par la CI |

React est possible (les 7 différences l'utilisent avec `NavinumAPI.creerHooksReact(React)`), mais le modèle reste
sans framework pour être lisible par tous.

## Ce que la librairie offre au jeu

Les modules dont un interactif se sert. Référence complète : `/docs/librairie/index.html`. **Ce tableau est tenu à
jour à chaque module ajouté ou modifié, et à chaque nouvel état ou comportement visible du jeu** (règle de
`CLAUDE.md`).

| Module | Pour quoi faire | L'essentiel |
|---|---|---|
| `api.configuration` | Réglages de l'admin (par interactif, par placement), **nom du jeu** | `charger()` → `{ config, ctx, manifest, interactif }` (`interactif.libelle` : nom saisi dans l'admin, à afficher) ; `ctx.onConfigChange()` à chaud, jamais pendant une partie (0.121.0) |
| `api.difficultes` | **Niveaux de difficulté** au choix du joueur (#572, 0.84.0), réglés par le musée pour chaque placement | `proposes()` → `{ niveaux, defaut, choix }`, `valide(id)`, `declaration()` ; à plusieurs : `partie.regler({ difficulte, figer })`, `figerDifficulte()`, `etat.difficulte` ; voir [ci-dessous](#niveaux-de-difficulté-apidifficultes-0840-572) |
| `api.texte` | **Textes mis en forme** écrits par le musée (#578, 0.85.0) : gras, italique, listes, images de la médiathèque, mots variables | `afficher(element, texte, { variables })`, `rendre(texte, options)` ; jamais `innerHTML` ; voir [ci-dessous](#textes-mis-en-forme-apitexte-0850-578) |
| `api.auth` | Le joueur (boîte noire : le mode de connexion ne regarde pas le jeu) | `exigerJoueur()` (rejette `NON_IDENTIFIE` si le joueur ne peut pas être remis : voir ci-dessous) ; borne : `joueurDeBorne()` (0.98.0), sinon `connecter({ pseudo, memoriser: false })` et `deconnecter()` en fin de partie ; `genre()` (0.103.0) : voir « Genre du joueur » ; `allerSeConnecter()` (0.104.0) : voir « Un jeu qui s'ouvre sans joueur » |
| `api.poste` | **Écran du musée** (#5, 0.98.0), où un joueur est peut-être déjà en place (badge) | `actif`, `terminer()`, `surFermeture(rappel)`, `signalerActivite()` ; voir [ci-dessous](#écran-du-musée-apiposte-0980-5) |
| `api.bandeau` | **En-tête commun** (#704), le même que sur le portail : accueil, retour, nom de l'étape, XP et avatar (« Se connecter » sans joueur) ; l'avatar ouvre le panneau du profil (XP, médailles, dernières notifications, « Mon profil » en popin au-dessus du jeu, « Ce n'est pas moi », « Crédits ») ; pastille dorée quand il y a du nouveau ; gains animés | `afficher({ entete: true, avantPortail })`, `ecran({ nom, enPartie, retour })`, `notifier({ texte })` ; le jeu commence sous l'en-tête (`--nv-entete-place`) |
| `api.commandes` | **Clavier et joystick communs** (#427) : flèches, ZQSD, WASD, Entrée ; joystick tactile à droite, sous le pouce | `ecouter({ actif, onAction })` → `direction()`, `onChange()`, `arreter()` ; `NavinumAPI.commandes.directionCardinale(d)` |
| `api.accessibilite` | **Lecteurs d'écran et clavier** (#454) : annonces `aria-live`, y compris sous un `<dialog>` modal ; focus gardé dans un panneau puis rendu | `annoncer(texte)`, `pieger(panneau, { echap })` → `liberer()` ; liste de contrôle : [Accessibilité](#accessibilité--liste-de-contrôle-de-la-recette-454) |
| `api.arcade` | **Score façon arcade dans le jeu** (#427) : chiffres à largeur fixe, vies en cœurs | `creer(parent, { vies })` → `score(n)`, `vies(r)` ; `formaterScore(n)` |
| `api.pleinEcran` | Plein écran de la page (masqué si impossible, iPhone) ; orientation verrouillée en plein écran (Android) | `possible()`, `basculer()`, `onChange()`, `verrouillerOrientation('landscape')` |
| `api.multijoueur` | Partie de groupe : lobby, hôte (leader), invitation par code ou lien, démarrage, scores, épreuve vérifiée par le serveur, **signaux éphémères** (positions, signaux prédéfinis, réactions) | `partie()`, `creer`, `rejoindreParCode`, `rejoindre`, `regler`, `figerDifficulte`, `exclure`, `demarrer`, `verifier`, `commencerElement`, `terminer`, `signaler`, `onSignal`, `etatPartage` (`lire`, `ecrire`, `modifier`, `actuel`), `onEtatPartage`, `attendre` (attente garantie), `part`, `onPart`, `partager` ; `codeInvitation()` |
| `api.horloge` | Heure du serveur, chrono commun | `synchroniser()`, temps restant avant une échéance |
| `api.tempsReel.journal` | **Repères du journal temps réel** (#425) : ce qui s'est passé sur chaque appareil pendant une partie (le reste est noté seul) | `noter('manche.depart', { manche: 3 })`, voir ci-dessous |
| `api.gamification` | Événements de jeu → XP et médailles (règles du manifeste) | `evenement(type, payload)`, fin de partie : `resultat(partie, type, donnees, { surAttente })` (0.95.0), `medailles()` |
| **`api.memoire`** | **Retenir quelque chose d'une partie à l'autre** (niveau atteint, record personnel, options) | voir ci-dessous |
| `api.dejaVu` | **Montrer une seule fois** un tutoriel, un conseil, une nouveauté (#579, 0.85.0) | `vu(cle)`, `marquer(...cles)`, `effacer()` ; voir [ci-dessous](#écrans-déjà-vus-apidejavu-0850-579) |
| `api.rfid` | **Réagir à un badge** passé devant le lecteur (#619, 0.91.0) : valider, désigner un joueur, ouvrir une étape. Pas une connexion ; le numéro du badge n'est jamais donné au jeu | `surBadge(({ badge, source, premier }) => …)` → `arreter()` ; `disponible()` ; téléphone : `ouvrirNfc()` sur un geste ; toujours prévoir un bouton ; voir [ci-dessous](#réagir-à-un-badge-apirfidsurbadge-0910-619) |
| `api.theme` | Thème Navinum (facultatif) | `appliquer()`, `variables()` (dont `joueur1` à `joueur6` : couleurs des joueurs d'une partie, #332) |
| `api.erreurs` | Messages d'erreur prêts à afficher | `decrire(err)` → `{ titre, message, action }` |
| `api.incidents` | **Erreurs remontées au serveur** (#546, 0.76.0) : les erreurs de la librairie (API, temps réel) partent **sans rien faire** ; une erreur propre au jeu se signale | `signaler(err, { module, code })`, `ignorer(code)` ; page quittée, partie finie relancée et débit dépassé ne remontent pas (0.99.0, #628) ; voir ci-dessous |
| **`NavinumAPI.avatar`** | **Avatar dessiné du joueur** (#404), sans image ni ressource en ligne | voir ci-dessous |
| `api.presence` | **« En ce moment »** du portail (#400, 0.59.0) : le jeu compte parmi les « joueurs en ce moment » **sans rien faire** (dès `api.configuration.charger()`, jusqu'à la fermeture de la page ; la déconnexion le recompte sans identité), à l'**étape** de son lancement. Page cachée plus de 2 minutes : il ne compte plus, puis recompte dès qu'elle redevient visible ; la partie en cours n'est pas touchée (#703, 0.113.0). `nombres.etapes` ne compte jamais le visiteur lui-même. Un jeu qui affiche lui-même les nombres (`api.presence.suivre(lieu, callback)`) les reçoit aussi au retour sur l'onglet puis chaque minute (#537) | rien à appeler ; `new NavinumAPI({ presence: false })` pour ne pas compter (page de test, écran d'attente) |

### Entrée en partie à plusieurs : écrans communs (`api.multijoueur.entree`, 0.58.0, #426)

Tous les jeux multijoueurs utilisent les **mêmes écrans** pour entrer en partie, fournis par la librairie et habillés par
le thème (composant `nv-entree`, variables `--nv-*`) : pas de salle d'attente propre au jeu, pas de liste de groupes,
pas de champ qui affiche le lien.

1. **Créer ou rejoindre** : « Créer une partie », « Rejoindre une partie » et, si le jeu le déclare, « Jouer seul » ; « Autres jeux »
   ramène au portail (0.100.0, pas sur une borne). Un écran de votre jeu ouvert par « Jouer seul » (choix du niveau) ne revient
   **jamais** à la salle d'attente : `entree.versPortail()`, texte `entree.sortie()` (null sur une borne : `partie.quitter()`).
2. **Salle d'attente du créateur** : code à 4 caractères (sans 0, O, 1 ni I), « Partager » (applications du téléphone,
   Web Share API ; sans elle, « Envoyer par e-mail », sauf sur une borne ou un écran du musée) et « Copier le lien », joueurs arrivés, places libres, « Lancer la
   partie » actif à partir du minimum de joueurs. **Seul le créateur partage.** « QR code » (0.101.0, #649) ouvre par-dessus la salle
   le lien à scanner par quelqu'un à côté, avec le code et le nombre de joueurs arrivés. Il mène à l'adresse du jeu **sur Navinum**,
   même depuis le bac à sable. Pas de bouton sur une borne (`modeBorne`) : un téléphone n'entre pas dans sa partie.
3. **Saisie du code** : 4 cases ; minuscules, espaces et tirets tolérés.
4. **Salle d'attente d'un invité** : joueurs, code, « Quitter la partie ». Ouvrir le lien partagé (`?nvgroupe=<code>`)
   y mène directement, sans saisie.
   **Même joueur sur deux appareils** (0.122.0, #838) : la partie n'a qu'un joueur ; après 10 s, les deux salles d'attente affichent
   « Tu es déjà dans cette partie sur un autre appareil… », sans rien bloquer, jusqu'au départ de l'un d'eux. Rien à faire dans le
   jeu ; avec un rendu propre : `etat.autreAppareil` (booléen) ou `entree.modele().autreAppareil` (message ou null). Pour essayer à
   deux appareils, prendre deux comptes, ou un compte et un invité.
5. **Inviter des joueurs présents** (0.68.0, #426 partie 3) : depuis sa salle, le créateur **connecté avec un compte** (jamais sur un écran enregistré du musée, #5)
   ouvre la liste des joueurs présents **sur ce jeu** qui ont coché « Me montrer aux autres visiteurs » (présence du
   portail). Jusqu'à 20 joueurs : liste à cocher (« Déjà dans ta partie », « Invité · attend sa réponse », « Joue une
   autre partie » ne se cochent pas) ; au-delà : recherche par le début du pseudo, avec suggestions, et joueurs
   sélectionnés retirables. Pas plus d'invités que de places libres.
6. **Invitation reçue** : l'invité (compte qui se montre, sur ce jeu) voit ses invitations sur l'écran 1 (« Invitations
   reçues », « Voir ») ; une invitation qui arrive pendant ce choix s'ouvre d'elle-même : qui invite, joueurs déjà là,
   étape où se joue la partie (#591), temps restant, « Accepter » (il entre dans la salle), « Refuser », « Ne plus me montrer disponible ».

7. **Partie ouverte** (0.87.0, #499) : dans sa salle, le créateur connecté avec un compte ouvre sa partie aux visiteurs qui
   se montrent (interrupteur, éteint au départ) ; un compte qui ne se montre pas peut le faire là (« Me montrer aux
   autres »). Un joueur arrivé ainsi porte « Par les parties ouvertes » et le créateur peut le retirer. Le lien du
   portail (`?nvouverte=<id>`) mène directement à la salle, ou à l'écran 1 avec la raison du refus.
   Sur le portail, la partie est montrée à l'accueil, sur la page de son exposition et dans la présentation du jeu, avec
   « Rejoindre » ; un compte caché ou un invité n'en voit que le nombre (#500).

Règles des invitations (serveur) : une invitation vaut **10 minutes** et **réserve une place** (personne d'autre ne la
prend par le code) ; refusée ou expirée, la place se libère ; les invitations sans réponse sont **annulées au
lancement** (la salle du créateur le rappelle sous « Lancer la partie »). Rien à faire dans le jeu : les écrans
communs suivent les invitations dès `entree.afficher(element)`, avec l'identifiant de l'interactif lu dans le
manifeste (option `interactif` sinon). Un invité qui ouvre un autre jeu ne voit pas l'invitation : elle l'attend sur
ce jeu jusqu'à son expiration.

Une colonne en portrait, deux en paysage (téléphone couché). Les écrans se masquent
quand la partie commence : le jeu affiche alors les siens (`partie.onChange`, `NavinumAPI.equipe.ecranDe`).

```js
await api.configuration.charger();                // manifeste : nom du jeu, x-navinum.joueurs
await api.auth.exigerJoueur();                    // le nom du joueur est son pseudo
const partie = api.multijoueur.partie({ interactif: manifest.id });
const entree = api.multijoueur.entree(partie, {
    lancer: (p) => p.demarrer('niveau-1', { epreuve: '/niveaux/0/elements' }),  // « Lancer la partie » (créateur)
    seulChoisi: () => jouerSeul(),                // « Jouer seul » (si x-navinum.joueurs.seul)
});
entree.afficher(document.querySelector('#entree'));   // un élément vide de la page
await entree.demarrer();   // retour après un rechargement (partie.reprendre()), lien ?nvouverte= ou ?nvgroupe=
partie.onChange((etat) => montrer(NavinumAPI.equipe.ecranDe(etat)));   // salon : les écrans communs
```

**Reprise et sortie** (#276, #532) : `partie.reprendre()` ne ramène que la partie **du joueur connecté**, tant que le
délai de retour n'est pas écoulé depuis son départ ou sa dernière activité ; `api.auth.deconnecter()` / `oublier()`
l'effacent, et le serveur clôt (supprime) une partie où plus personne n'est là depuis ce délai (tâche
`app:parties:abandons`, chaque minute). « Là » = abonné au canal temps réel de la partie, ce que fait la librairie tant
que la page garde la partie ouverte : ne fermez pas ce canal pendant le jeu, sinon la partie est close au bout de
`retour.delai` (120 s par défaut ; 15 min au moins dans la salle d'attente). Un téléphone en veille n'est plus « là » :
réglez un `retour.delai` à la mesure de votre jeu. Prévoyez un bouton **« Quitter la
partie » pendant le jeu** (`partie.quitter()`, retour à l'écran de choix) et pas seulement à l'écran de fin : sinon le
joueur ne peut plus créer ni inviter tant que la partie se reprend.

**Partie fermée pendant une veille** (#609, librairie 0.95.0) : le joueur qui revient trop tard passe à l'étape **`hors`, en
pleine partie**, avec `etat.fermee: true`. Les écrans communs affichent « Ta partie s'est arrêtée pendant ton absence » ; votre
jeu doit seulement **revenir à son accueil dès l'étape `hors`**, quelle que soit l'étape d'avant : arrêter sa boucle, ses
minuteries et ses attentes, fermer ses panneaux. Un jeu qui n'écoute que `lobby`, `en_cours` et `terminee` laisse un écran
mort. À essayer : lancer seul, supprimer la partie, revenir dans la page (`tests/parties/specs/fermeture.spec.js`).
```js
partie.onChange((etat) => {
    if (etat.etape === 'hors') { arreterLeJeu(); afficherAccueil(); }   // quitté, retiré par l'hôte, ou partie fermée
});
```

**« Reprendre » ou « Nouvelle partie »** (#540, librairie 0.76.0) : `partie.reprendre()` ne revient **en silence** que
si la page a été quittée depuis peu (rechargement, retour arrière : délai d'inactivité `x-navinum.retour.inactivite`,
15 s par défaut, depuis le départ ou la dernière activité notée). Au-delà, il renvoie null et garde la partie : les
écrans communs affichent l'écran **`reprise`** (« Une partie t'attend » : « Reprendre » / « Nouvelle partie ») au lieu
du choix. « Reprendre » y revient (`partie.reprendre({ forcer: true })`) ; « Nouvelle partie » la quitte proprement
(`partie.abandonnerReprise()`) et montre le choix. Rien à écrire dans le jeu : le schéma ci-dessus suffit (afficher
l'entrée quand `reprendre()` rend null). Un jeu qui reprend sans passer par l'entrée (mission solo, par exemple) règle
`"retour": { "delai": 900, "inactivite": 900 }` pour rester silencieux pendant tout le délai ; `inactivite: 0` : jamais
en silence. **Jeu à un joueur** (#809, 0.119.0) : ajouter `"seul": 169200` (secondes, 47 h au plus). La partie lancée par un seul joueur
survit à une longue veille du téléphone ; `partie.repriseEnAttente()?.seul` le dit, et le jeu y revient tout seul par
`partie.reprendre({ forcer: true })`, à l'élément où il en était. Sans cela, une pause de 20 minutes fait tout recommencer. Le bouton « Nouvelle partie » de la présentation du jeu sur le portail (étape en cours) ouvre le jeu avec `?nvnouvelle=1` :
`reprendre()` quitte alors la partie gardée et rend null ; `api.multijoueur.nouvellePartieDemandee()` le dit au jeu
(pour sa propre mémoire, s'il en a une).

**Place gardée plus longtemps à plusieurs** (#842, librairie 0.123.0) : ajouter `"equipe": 7200` à `retour` (secondes, 4 h au plus). Un joueur
qui a fermé la page d'une partie en cours peut y revenir pendant ce temps, **tant qu'un coéquipier est là** (page ouverte, ou téléphone à
l'écran éteint). Rien à écrire dans le jeu s'il affiche l'entrée commune quand `reprendre()` rend null : « Une partie t'attend » le ramène.
- Ne change pas : la fermeture d'une partie vide (`delai`), l'attente d'un joueur parti dans une épreuve, les écrans du musée. Une partie **sans
  aucune activité pendant 15 minutes** se ferme aussi : un jeu où l'on peut rester longtemps sans répondre écrit de temps en temps dans l'état partagé.
- Depuis un autre appareil, le même compte revient avec le code : montrez `etat.code` pendant la partie, en disant que la place est gardée (un
  nouveau joueur, lui, est refusé : `PARTIE_EN_COURS`).
- Partie fermée entre-temps : `reprendre()` rend null, `etat.fermee` est vrai et l'entrée commune le dit.
- **« Nouvelle partie »** (tous les jeux) : si un coéquipier joue encore, l'entrée commune prévient avant de quitter. Avec vos propres écrans :
  `partie.abandonnerReprise({ prevenir: true })` rend son nom sans rien quitter, ou null une fois la partie quittée ;
  `partie.repriseEnAttente()?.coequipier` après `?nvnouvelle=1`.

**Quitter une partie en cours pour une autre** (#786, librairie 0.117.0) : `creer()` et `rejoindreParCode()` quittent d'abord la partie en cours, même si
l'entrée échoue ensuite. Pour proposer « Jouer à plusieurs » à un joueur au milieu d'une mission jouée seul sans la lui faire perdre, le jeu la met en
réserve, puis affiche l'entrée commune, qui montre le choix comme sans partie :

```js
partie.mettreEnReserve();
const entree = api.multijoueur.entree(partie, {
    seulChoisi: () => {
        partie.mettreEnReserve(false);
        if (partie.etat().etape === 'en_cours') reprendreLaMission();   // rien n'a été quitté
        else commencer();                                              // entré ailleurs, puis ressorti
    },
});
entree.afficher(element);
```

La partie n'est quittée qu'une fois le joueur entré dans une autre ; page rechargée avant cela, `partie.reprendre()` y revient. `etat.enReserve` le dit.
Exemple : WorldTrip (`src/groupe.js`, `afficherEntree()`).

**Réglages changés pendant une partie** (#821, librairie 0.121.0) : une partie garde jusqu'à sa fin les réglages de son départ. Le serveur juge
les réponses avec eux ; une page rechargée les reçoit de `api.configuration.charger()` ; ce que l'organisateur enregistre entre-temps n'arrive à
`ctx.onConfigChange()` qu'à la fin de la partie. Pour le jeu :

- appelez `api.configuration.charger()` à chaque ouverture de la page, sans garder la configuration dans `api.memoire` ;
- écoutez `ctx.onConfigChange()` et prenez la configuration reçue pour la partie suivante : sinon la page garde l'ancienne jusqu'à son
  rechargement, alors que le serveur juge la partie suivante avec la nouvelle ;
- un jeu en solo sans `api.multijoueur.partie()` n'est pas une partie pour Navinum : à lui d'attendre la fin de la sienne.

**Le même jeu dans plusieurs étapes** (#591, librairie 0.86.0) : une partie se joue avec la configuration de **son** étape,
celle de l'hôte. Un joueur qui arrive d'une autre étape (code, lien, invitation, retour) est conduit par la
librairie dans l'étape de la partie : la page change **une fois**, puis l'entrée se termine seule. Pour le jeu :

- appelez `entree.demarrer()` (ou `partie.reprendre()`) au démarrage, après `api.launch()` : c'est là que l'entrée se termine ;
- ne gardez rien d'important en mémoire de la page avant l'entrée en partie : elle peut être remplacée ;
- lisez toujours la configuration du lancement (`ctx.config`), jamais une copie transmise par un autre joueur ;
- après ce changement de page, le joueur entre avec son pseudo (`api.auth.joueur()`), pas avec un autre nom donné à
  `rejoindre()` ou `rejoindreParCode()` ;
- un signal de position doit dire de quel lieu il parle, et le jeu ne dessine pas un joueur d'un autre lieu.

Entrée refusée après ce changement de page (partie commencée ou complète entre-temps, réseau) : les écrans communs montrent le message
et, si le joueur avait une partie en cours (mise en réserve, plus haut) encore reprenable, « Revenir à ta partie » (librairie 0.118.0, #790), qui
le ramène dans l'étape de celle-ci, à sa place. Votre jeu n'a rien à écrire, à condition d'afficher les écrans communs dans ce cas. Avec vos
propres écrans : `partie.partieGardee()` (null si rien à proposer), puis `partie.reprendre({ forcer: true })` au clic, jamais tout seul.

Sans les écrans communs, affichez `partie.refusEntree()` quand `reprendre()` rend null, et le message de
`ETAPE_INACCESSIBLE` (l'étape de la partie n'est pas accessible depuis cet appareil).

**Places** (manifeste, à la racine du `configSchema`) : `"x-navinum": { "joueurs": { "min": 2, "max": 6, "seul": true } }`.
`max` : places de la partie, que le champ `joueursMax` de la configuration de l'étape peut réduire (jamais augmenter) ;
`min` : joueurs nécessaires pour lancer (1 par défaut ; le serveur refuse sinon : `JOUEURS_INSUFFISANTS`) ; `seul` : le
jeu se joue aussi seul (troisième choix de l'écran 1, et une partie d'un seul joueur se lance sous le minimum). L'état de
la partie les donne : `joueursMax`, `joueursMin`, `seul`.

**Intégration dans un jeu (retours de la migration des jeux, #426 partie 2)** :

- Les écrans occupent **toute la page** : placez l'élément hors du conteneur du jeu (ni titre du jeu, ni marges, ni
  largeur `nv-conteneur` autour), sinon « Lancer la partie » ou « Jouer seul » sortent de l'écran d'un téléphone
  couché (640 × 360). Ce que le jeu ajoute (règles, présentation, message) va **sous** les écrans et ne s'affiche
  qu'avec le premier choix : `entree.onChange((m) => { regles.hidden = m.ecran !== 'choix'; })`.
- Créez l'`entree` **une fois** pour la partie de la page et affichez-la à nouveau (`entree.afficher(element)`, en
  retirant l'affichage précédent) quand le jeu revient à l'accueil ; une page rechargée dans la salle d'attente
  (`partie.reprendre()`) doit l'afficher aussi.
- Un **choix propre au jeu avant le départ** (scène, thème) : `lancer` rend une promesse, résolue par le panneau du
  jeu affiché à la place de la salle d'attente (« Lancer la partie » → `partie.demarrer(...)`, « Retour » → rien) ;
  les erreurs du départ s'affichent alors dans la salle. Une option lue à la création (niveau de départ) :
  `get creer() { return { options: { niveau: niveauAReprendre() } }; }`.
- **« Jouer seul »** : `seulChoisi: async () => { await entree.creer(); if (partie.etat().etape === 'lobby') await
  entree.lancer(); }` (erreurs affichées par les écrans communs) ; le serveur ajoute le bot éventuel (`x-navinum.bot`).
- **Mode borne** : demandez le nom (`api.auth.connecter({ pseudo, memoriser: false })`) **avant** les écrans communs, sauf si
  `api.auth.joueurDeBorne()` rend un joueur.

**Exemple le plus court** : le modèle (`interactifs/modele/src/ecrans/accueil.js`, #433), donc tout jeu créé par
`bin/nouvel-interactif`. Il montre les écrans en pleine page (classe `en-page--entree` de `src/styles.css`), la
présentation dessous, « Jouer seul », le retour après un rechargement et l'entrée par le lien (`src/main.js`), le nom
demandé sur une borne, et déclare `"joueurs": { "min": 1, "max": 8, "seul": true }` (à régler pour le nouveau jeu,
voir son README).

Autres options d'`entree()` : `nom` (sinon le pseudo du joueur), `jeu` (sinon le `libelle` du manifeste), `seul` (forcer
l'affichage de « Jouer seul »), `creer` (options de `partie.creer`), `adresse`, `interactif` (sinon l'`id` du
manifeste). Pour un rendu propre au jeu, `entree.modele()` et `entree.onChange(modele => …)` donnent l'écran
(`ailleurs`, `reprise`, `choix`, `rejoindre`, `salle`, `inviter`, `invitation`) et ses données, et les actions sont des
méthodes (`jouerIci`, `reprendre`, `nouvellePartie`, `creer`, `choisirRejoindre`, `saisir`, `rejoindre`, `partager`, `copier`, `lancer`,
`quitter`, `jouerSeul`, `retour` ;
invitations : `ouvrirInviter`, `basculer`, `chercher`, `choisir`, `retirerChoix`, `envoyerInvitations`,
`fermerInviter`, `voirInvitation`, `accepterInvitation`, `refuserInvitation`, `plusDisponible`, `fermerInvitation`).
Sans les écrans communs : QR code du lien par `partie.qrInvitation()` (`{ lien, image }`, 0.101.0) ; `partie.inviter(cles)` (clés de `api.presence.visibles({ interactif })`),
`api.multijoueur.invitations.suivre({ interactif }, callback)`, `partie.accepterInvitation(id, nom)`,
`api.multijoueur.invitations.refuser(id)` ; l'état de la partie donne `invitations` (`{ pseudo, expire }`) et des
`places` qui les déduisent.

### Groupe en ligne : l'hôte crée, les invités entrent par code (`api.multijoueur`, 0.40.0, #105)

Pas de recherche de joueurs inconnus (public mineur) : l'**hôte** crée un groupe **privé** et partage son code court
ou un lien ; les invités entrent par ce code. Un groupe privé n'est jamais listé.

```js
const partie = api.multijoueur.partie({ interactif: manifest.id });
const code = api.multijoueur.codeInvitation();            // ouvert par un lien d'invitation ? sinon null
if (code) await partie.rejoindreParCode(code, pseudo);     // invité (ou code saisi : espaces, tirets tolérés)
else await partie.creer(pseudo);                           // hôte : privé, nom généré (« Les Castors curieux »)

const e = partie.etat();
afficher(e.nomGroupe, e.code, partie.lienInvitation(), e.places); // lien sans le jeton ?nv= de l'hôte
if (e.leader) {
    await partie.regler({ nomGroupe: 'Les Archivistes', options: { duree: 10 } }); // publié au groupe
    await partie.exclure('Tom');                           // Tom ne revient plus
    await partie.demarrer();
}
partie.onChange((etat) => { if (etat.exclu) afficherMessage('L’hôte t’a retiré du groupe.'); });
```

États nouveaux : `nomGroupe` (à afficher ; `groupe` reste l'identifiant à transmettre, `#<code>` pour un groupe
privé), `code`, `prive`, `places` (places restantes), `options` (réglées par l'hôte, `{}` sinon), `difficulte` (niveau
de la partie, #572), `exclu` (vrai quand l'hôte vous a retiré, étape `hors`), `fermee` (la partie s'est arrêtée sans vous, étape `hors`, #609). Erreurs : `SESSION_INTROUVABLE` (code inconnu), `EXCLU`, `TROP_DE_TENTATIVES`,
`NON_LEADER`, `PARTIE_DEMARREE`. `rejoindre(nomDuGroupe, pseudo)` reste le chemin des groupes **publics** nommés
(borne, classe au musée) ; il ne passe plus par un catalogue des groupes : `api.rfidGroupes` et
`api.multijoueur.groupes` sont retirés (0.77.0, #476), il n'y a ni liste ni annonce des groupes. Le QR code du lien est à la charge du jeu (aucun générateur dans la librairie).

**Parties ouvertes (socle, 0.71.0, #498).** Exception à « jamais listé » : l'hôte qui a un compte et se montre aux autres
visiteurs peut **ouvrir** sa partie ; elle est alors listée sur le portail et rejointe sans code par d'autres comptes
qui se montrent. Ce que voit déjà un interactif : `session.ouverte` (`{ id, depuis }` ou null), `ouverte: true` sur
les joueurs arrivés par la liste, `session.etape` et `session.exposition` (lieu du lancement),
`session.rendezVous` (`{ titre, heure }`, heure en secondes, #501 : partie ouverte par le musée à une heure annoncée ;
le premier arrivé en est l'hôte, avec les mêmes droits que s'il l'avait créée), le code d'erreur `PROFIL_CACHE` (compte
qui ne se montre pas), `parties` (nombre de parties ouvertes) et `partiesParEtape` (0.88.0) dans les nombres de
`api.presence`.

Dans la liste (`api.multijoueur.ouvertes`), la partie d'un rendez-vous porte `rendezVous` (`{ titre, heure }`, date ISO 8601,
0.88.0). Tant que `joueurs` vaut 0, elle n'a pas de créateur : un écran propre au jeu montre alors ce titre, comme le panneau
« Rejouer avec d'autres ».

Côté librairie (0.87.0, #499), **un jeu qui utilise les écrans communs n'a rien à écrire** pour ouvrir et rejoindre :

- la salle du créateur a l'interrupteur « Partie ouverte », éteint au départ ;
- le lien du portail (`?nvouverte=<id>`) est traité par `entree.demarrer()` / `partie.reprendre()`. Appelez-la une fois le
  joueur connecté. Un jeu qui n'exige la connexion que pour certains liens (`codeInvitation()`) doit aussi tester
  `api.multijoueur.idPartieOuverte()` ;
- un joueur peut arriver à tout moment dans le lobby, sans être attendu : ne supposez pas que tous se connaissent. Le
  créateur peut le retirer (chez lui : `etape: 'hors'`, `exclu: true`).

Ce que le jeu ajoute : le **panneau « Rejouer avec d'autres »** dans l'écran de fin d'une partie **jouée seul** :

```js
const panneau = api.multijoueur.rejouerAvecDautres({
    partie, element: document.querySelector('#suite'),   // un élément vide de l'écran de fin
    seul: () => recommencer(),                           // « Rejouer seul »
    rejointe: () => montrerSalle(),                      // cacher l'écran de fin : les écrans communs prennent la suite
});
panneau.detruire();                                      // en quittant l'écran de fin
```

Quand l'afficher : `NavinumAPI.equipe.joueeSeul(partie.etat())` (0.87.0 ; les bots ne comptent pas), **lu une
seule fois, quand la partie finit** (ensuite, un coéquipier qui s'en va laisserait l'autre « seul », et le panneau remplacerait ses
boutons sous ses yeux), hors borne si votre jeu y déconnecte le joueur à la fin. Il remplace vos boutons de fin (« Rejouer », « Retour »). À prévoir dans le jeu :

- **réussite** : l'étape passe à `hors` puis `lobby` ; votre `partie.onChange()` ferme ce qui reste de la partie finie
  (scène, minuteurs, manches et réponses gardées en mémoire), comme si le joueur arrivait. Essayez **deux parties de suite
  sans recharger la page** : c'est là que se voient les restes ;
- **refus** (partie complète, réseau…) : l'étape reste `terminee`, votre écran de fin aussi, le panneau dit pourquoi ;
- un jeu qui tient lui-même sa fin, sans épreuve du serveur, appelle `partie.terminer()` ou `partie.quitter()` : le panneau
  ne s'affiche qu'aux étapes `terminee` et `hors`.

- **ce que l'équipe refait** : si votre jeu retient ce que le joueur a déjà réussi (missions, niveaux), il doit pouvoir le
  refaire avec les autres, sinon il n'a plus rien à jouer (WorldTrip, `suiviDesOffres()`).

Le panneau a aussi « Rejoindre avec un code » (0.88.0) : la saisie se fait dans le panneau, votre jeu n'a rien à prévoir de plus
que `rejointe`. Ne coupez pas le clavier pendant qu'il est affiché (raccourcis du jeu). Code refusé (0.117.1, #790), ici comme sur les écrans
d'entrée : il reste affiché avec l'erreur, le premier caractère tapé ou un code collé en commence un nouveau.

Exemples : `interactifs/quiz/src/App.jsx` (React), `interactifs/rangement/src/ecrans/fin.js`, `interactifs/worldtrip/src/ecrans/fin.js`
(panneau modal, partie à plusieurs après un voyage seul). Le panneau se masque de lui-même dès que le joueur est en salle d'attente. Il couvre tous les cas (compte qui se montre
ou non, invité, borne, aucune partie) : n'écrivez pas ces textes dans le jeu. Détail et API sans les écrans :
README de la librairie, « Parties ouvertes ».

### Positions des joueurs, signaux, réactions (`partie.signaler`, 0.41.0, #255)

Pour un jeu en temps réel (personnages qui se déplacent, curseurs des autres joueurs), un « Viens ici », un repère posé
ou une réaction : des messages **courts et éphémères** au groupe. Rien n'est gardé : un joueur qui arrive ou se
reconnecte ne reçoit pas les anciens (ce qui doit durer passe par l'état de la partie ou l'épreuve).

```js
// Envoyer quand la direction ou la vitesse change (pas à chaque image) ; la librairie tient le rythme
partie.signaler('position', { x: Math.round(perso.x), y: Math.round(perso.y), dir: perso.direction });
partie.signaler('viens-ici', { x: 12, y: 40 });

partie.onSignal(({ joueur, type, donnees, moi, a }) => {
    if (moi) return;                                   // nos propres signaux reviennent aussi
    if (type === 'position') fantomes.get(joueur)?.allerVers(donnees.x, donnees.y);   // interpoler (≈ 250 ms)
});
```

- **Rythme** : un signal par joueur toutes les 250 ms (4 par seconde) par défaut ; pour un autre rythme, à la racine du
  `configSchema` du manifeste : `"x-navinum": { "signaux": { "intervalle": 500 } }` (ms ; le serveur impose un minimum,
  100 ms par défaut). Un signal trop tôt attend son tour ; un nouveau signal **du même type remplace** celui qui
  attend : appeler `signaler('position', …)` souvent ne coûte rien.
- `type` : minuscules, chiffres, `.`, `_`, `-` (32 caractères) ; `donnees` : 512 octets de JSON au plus (sinon
  `VALIDATION`, levée tout de suite). Coordonnées arrondies : moins d'octets, autant de précision à l'écran.
- **Un seul envoi à la fois** (0.95.0, #609) : sur un réseau lent, les positions partent au rythme des réponses du serveur
  (moins de 4 par seconde), toujours avec la dernière donnée connue ; celles d'avant sont oubliées. Interpoler chez les
  autres sans supposer un rythme fixe. Un signal unique (« Viens ici ») perdu repart pendant 5 s au plus.
- Jamais bloquant ; `signaler()` rend `false` hors d'un groupe. Refus du serveur (`TROP_DE_REQUETES`) journalisé.
- Chiffres mesurés (8 joueurs à 4 signaux par seconde) : `docs/projet/interactifs.md`, « Signaux éphémères ».
- **Présence** (`etat.presents`, 0.41.1) : liste des joueurs connectés, lue à l'entrée et **relue à chaque
  reconnexion**, puis tenue à jour en direct (arrivée, départ, page fermée). Un joueur qui vient d'arriver ne connaît
  pas encore les positions des autres : renvoyer la sienne quand `presents` gagne un nom, et toutes les quelques
  secondes à l'arrêt (battement), pour qu'un joueur reconnecté retrouve tout le monde (`partie.positions()` le fait,
  voir « Briques d'équipe » ci-dessous). Un joueur qui ferme ou recharge
  sa page est marqué `parti` (`etat.joueurs`) tout de suite et **disparaît aussitôt de `presents`** (0.53.0, #357),
  même si la présence temps réel le garde encore quelques secondes : `presents` suffit pour choisir un arbitre ou
  compter les votants. Il y revient quand il revient dans la partie (`parti` faux) **et** dans la présence.
- **Exemple** : « Les Archives oubliées », phase 2 (`interactifs/archives-oubliees/src/reseau/` : interpolation,
  envoi des positions, signaux prédéfinis, chronomètre commun ; tout est testé sans navigateur).
- **Un chemin n'est pas une position** (Dévoilement, #335) : quand l'autre appareil doit refaire le même trajet case par
  case (un tracé qui capture), le remplacement « seul le dernier part » ferait perdre des virages. Envoyer soi-même, au
  plus une fois par intervalle **et seulement si `partie.signalEnCours(type)` est faux** (0.95.0, #609 : sinon les coins
  attendent et partent ensemble au tour suivant, en restant sous 512 octets), **tous les coins** depuis le dernier envoi et la position actuelle, numérotés (ignorer
  un numéro déjà vu) ; chez les autres, faire suivre ce chemin par le moteur du jeu (`interactifs/devoilement/src/logique/reseau.js`,
  testé avec deux moteurs qui jouent la même manche).
- **Ne pas déduire un saut de la distance parcourue en une image** : sur un appareil lent (ou un onglet ralenti), le
  personnage avance de plusieurs cases en une image. Un téléport (vie perdue, retour au départ) se signale explicitement.
- **Signaux manqués** (arrivée en cours de jeu, coupure) : un numéro qui saute → aller d'un coup au premier point
  reçu, sans inventer le trajet entre les deux.
- **Numéroter à partir du temps écoulé**, pas de 1 : une page rechargée repart sinon à 1 et tous ses signaux sont
  ignorés comme « anciens » (Dévoilement : `numeroDeDepart`, dixièmes de seconde depuis le départ de la manche).
- **Chaque appareil juge son propre personnage** (Dévoilement, #335, `src/logique/reseau.js`) : ce qu'un autre
  appareil voit de lui (un contact, une collision) devient une **demande** que son appareil vérifie, avec de quoi
  reconnaître la situation (ex. le début du tracé touché : une demande en retard ne vaut plus pour le tracé suivant).
  Un résultat qui dépend de ce que chacun voit un peu différemment (la zone gagnée dépend de la place des ennemis) :
  annoncer **ce qui a décidé** (les positions vues), pas seulement le résultat. Les totaux de chacun voyagent dans ses
  signaux et font foi en fin de manche ; le plus récent (numéro le plus grand) l'emporte, quel que soit l'ordre
  d'arrivée. Une page rechargée n'annonce pas ses totaux (remis à zéro) avant d'avoir retrouvé l'état.
- **Départ d'un joueur** : `parti` (page quittée proprement) **ou** absent de `presents` depuis quelques secondes : un
  téléphone éteint ou une page tuée n'envoie aucun avis de départ.
- **Reprise en cours de manche** : ce que les signaux ne gardent pas (la grille) se demande aux autres ; l'un d'eux
  (le premier présent, le même partout) l'écrit dans l'état partagé, avec l'heure, pour qu'un instantané plus ancien
  qu'une demande ne soit pas repris. **Mesurer le pire cas, pas le cas courant** (#394) : l'état partagé accepte
  16 384 octets ; des plages tiennent en 2,5 Ko sur de grandes zones mais dépassent 60 Ko sur une grille en damier.
  Coder chaque case sur le moins de bits possible (3 bits pour 7 valeurs) en base64, garder la plus courte des deux
  écritures, et tester la taille au pire cas (Dévoilement : `tests/instantane.test.js`). Si l'état peut quand même
  dépasser, ne pas reprendre en silence avec un état faux : le dire au joueur et le faire attendre un point de
  reprise sûr (Dévoilement : la manche suivante).

### Briques d'équipe : positions, arbitre, vote, écran (`partie.positions`, `partie.arbitre`, `NavinumAPI.equipe`, 0.54.0, #369)

Ce que chaque jeu à plusieurs recodait est dans la librairie : ne pas le réécrire dans le jeu. Les données et les
réglages restent ceux du jeu.

```js
const { ecranDe, presentsDe, ouvrirVote, voter, cloreVote } = NavinumAPI.equipe;

// Écran à montrer : 'accueil' (hors d'un groupe), 'salon', 'jeu', 'fin'
partie.onChange((etat) => montrer(ecranDe(etat)));

// Positions : à chaque image ; ne part que ce qui change, battement à l'arrêt, renvoi quand un joueur arrive
const positions = partie.positions({ type: 'pos', battement: 3000 });
positions.onPosition(({ joueur, donnees }) => autres.get(joueur)?.allerVers(lire(donnees)));   // données à vérifier
positions.envoyer(encoder(perso));                    // le jeu choisit la précision (arrondi, direction discrète)
positions.envoyer(encoder(bot), { bot: bot.id });     // bot animé par cette page

// Arbitre : un seul appareil fait les tâches communes (départ, fin du temps, clôture d'un vote)
const jeSuisArbitre = () => partie.arbitre() === partie.etat().moi;

// Vote d'équipe (« Recommencer ? ») dans l'état partagé
await partie.etatPartage.modifier((etat) => {
    const vote = ouvrirVote(etat.vote, { joueur: moi, maintenant: api.horloge.maintenant() });
    if (!vote) throw new Abandon();                  // null : déjà un vote ouvert, rien à écrire
    return { ...etat, vote };
});
```

- **Arbitre** : premier joueur humain présent dans l'ordre de la partie (jamais un bot ni un joueur parti), le même
  sur tous les appareils. Le relire à chaque `onChange` : quand l'hôte ferme sa page, le suivant prend la main. Hors
  ligne (joueur et bot sur l'appareil) : `NavinumAPI.equipe.arbitre(joueurs, [], moi)`.
- **Ce que fait l'arbitre, et ce qu'il ne doit jamais supposer** (#441, librairie 0.66.0) : il fait les tâches
  communes (départ, fin du temps, annonce de la manche suivante, clôture d'un vote), une à la fois. Il ne doit jamais
  supposer qu'il est toujours l'arbitre, ni que la tâche n'a pas déjà été faite :
  - en ligne, **toujours `partie.arbitre()`**, jamais le calcul pur `NavinumAPI.equipe.arbitre()` : une page cachée
    pendant la partie (téléphone en veille, autre application) quitte la présence et cède l'arbitrage tout de suite ;
    revenue, elle ne le reprend qu'après avoir relu l'état de la session et l'état partagé. Seule la partie le sait ;
  - le relire **au moment d'agir** (à chaque image ou à chaque `onChange`), pas une fois pour toutes ;
  - écrire chaque tâche par **`etatPartage.modifier(fn)`**, et dans `fn` vérifier sur l'état relu qu'elle n'est pas
    déjà faite (`if (p.fins?.[n]) return p;`) : deux appareils peuvent se croire arbitres un instant (présence en
    cours de mise à jour) ; la version de l'état partagé et ce test évitent toute double annonce ;
  - une tâche faite par un autre arbitre est **reçue comme un état**, pas comme un événement (voir « Attente
    garantie ») : l'arbitre qui revient la voit dans l'état relu.
  Exemples : Dévoilement (`estHote()`, `ecrireFinDeManche()` dans `src/logique/reseau.js`), Malle à ranger
  (`estArbitre()` dans `src/reseau/equipe.js`).
- **Vote** : `ouvrirVote`, `voter` (sur le vote vu, reconnu par son heure `a` ; un non le refuse tout de suite),
  `cloreVote` (par l'arbitre : `accepte` quand tous les présents ont dit oui, les bots passés dans `bots` disent
  toujours oui ; `annule` après 20 s, réglable par `duree`). Chaque fonction rend null quand l'action ne tient plus :
  le jeu abandonne alors l'écriture. Toujours dans `etatPartage.modifier()`, qui les applique à l'état relu.
- **Équipe hors ligne** (le joueur et son bot sans Navinum) : elle reste dans le jeu. Elle imite l'interface que le
  jeu s'est donnée (état partagé local, pas de signaux) ; les fonctions pures ci-dessus s'y utilisent telles quelles.
- **Dans la logique pure du jeu** (`src/logique/`, testée par `node --test`, sans navigateur) : le modèle passe par
  `src/logique/briques.js`, qui lit `NavinumAPI.equipe` **à l'appel** (la librairie est servie par Navinum, jamais
  embarquée dans le build) ; `tests/navinum.js`, chargé avant les tests (`node --import ./tests/navinum.js --test`,
  dans le script `test` de `package.json`), pose ce global depuis les sources de la librairie. Un jeu créé par
  `bin/nouvel-interactif` l'a déjà : il ajoute dans `briques.js` les briques dont il se sert. Ses tests gardent ses
  règles ; les briques elles-mêmes sont testées avec la librairie.
- **Exemples** : le modèle (`ecranDe()`, la fin venant de l'épreuve) ; la malle à ranger (`interactifs/rangement` :
  arbitre et vote d'équipe dans `logique/briques.js`, positions des dockers par `partie.positions()` dans
  `reseau/equipe.js`) ; les Archives oubliées (`ecranDe()`, positions par `partie.positions()` : le jeu ne fait plus
  qu'encoder la position, `reseau/positions.js`) ; WorldTrip (#406), en 3D : position en centimètres, angle, allure
  et destination, interpolées avec l'angle par le plus court chemin (`src/logique/equipe.js`, `src/groupe.js`).

### Un bot joue avec le joueur seul (`partie.bots()`, 0.50.0, #332)

Aucun jeu ne se joue seul : quand une partie démarre avec **un seul joueur présent**, le serveur ajoute un bot, si le
jeu en déclare un dans son manifeste. Le socle ne fait que l'ajouter et contrôler qui agit en son nom ; **le cerveau
du bot (comment il joue) est dans le jeu**, et c'est l'appareil du joueur qui l'anime (mode `navigateur`).

```json
"configSchema": {
    "type": "object",
    "properties": {
        "niveauBot": { "type": "string", "title": "Niveau du bot", "enum": ["facile", "moyen", "difficile"], "default": "facile" }
    },
    "x-navinum": { "bot": { "mode": "navigateur", "noms": ["Pinceau", "Vernis", "Fusain"],
                            "niveaux": ["facile", "moyen", "difficile"], "defaut": "facile", "champ": "niveauBot" } }
}
```

```js
partie.onChange(etat => {
    if (etat.etape !== 'en_cours') return;
    for (const bot of partie.bots()) cerveau.demarrer(bot);    // { id, nom, niveau, score } : bots à animer ici
});
// Dans la boucle du jeu, quand le bot agit :
partie.signaler('position', { x, y }, { bot: bot.id });       // les autres pages le voient bouger
partie.marquerPoint({ bot: bot.id });                         // partie sans épreuve : point au nom du bot
partie.onSignal(({ pilote, moi }) => { if (moi || pilote) return; /* … */ });
```

- **Point perdu par le réseau** (0.99.0, #628) : `marquerPoint()`, pour le joueur ou un bot, renvoie les points manquants dès que le
  serveur refuse le suivant. Le serveur reste juge : s'il refuse encore, `etat.score` **redescend** à son score. Afficher
  `etat.score`, ne pas tenir un compte à part.

- **Quand** : au départ seulement. Deux joueurs dans le lobby au départ : pas de bot. Un joueur parti avant le départ
  ne compte pas.
- **Niveau** : réglé par placement dans l'admin, par le champ `champ` (`niveauBot` par défaut) ; l'`enum` de ce
  champ doit être pris dans `niveaux` (vérifié à l'import). Sans réglage : `defaut` (le premier niveau sinon).
- **Libellé** : tiré parmi `noms`, jamais celui d'un joueur.
- **Jeu sans groupe** (joueur seul, sans `partie`) : la déclaration est dans le manifeste rendu par
  `api.configuration.charger()` (`manifest.configSchema['x-navinum'].bot`) et le niveau dans `config[champ]` ; le jeu
  tire lui-même le libellé et anime le bot (voir « Animer le bot » ci-dessous).
- **Affichage** : le bot est dans `etat.joueurs`, après les joueurs (`bot: true`, `id`, `niveau`, `pilote`) ; montrez-le
  autrement qu'à sa couleur (forme ou marque « robot »). Les coins Navinum le font seuls dans leurs notifications :
  « Pinceau (robot) joue avec toi » au départ, « Pinceau (robot) marque un point », « Pinceau (robot) gagne la partie ».
- **Couleurs des joueurs** : `--nv-joueur-1` à `--nv-joueur-6` du thème (`api.theme.variables()` : `joueur1` à
  `joueur6`), dans l'ordre des joueurs, bot compris ; distinctes entre elles et de la progression, de la récompense,
  de l'erreur, de l'accent et du texte, dans les variantes nuit et sable. Prévoyez une couleur de secours par joueur
  (jeu ouvert hors de Navinum). Un jeu qui propose ses propres palettes les prend dans le thème pour sa palette par
  défaut et garde les siennes pour les autres (ex. Dévoilement : `couleursJoueurs(palette, variables)` dans
  `src/affichage/palette.js`, avec un test qui lit `public/theme/navinum.css`).
- **Jamais crédité** : pas d'XP, de médaille, de mémoire, ni compté dans `joueurs` des événements de fin de partie.
  Envoyez les événements de gamification pour le joueur seulement (comme avant).
- **Mode `serveur`** (le serveur fait jouer le bot, pour les jeux aux réponses secrètes : quiz, épreuves) : prévu, pas
  encore disponible ; un manifeste qui le demande est refusé à l'import.

#### Animer le bot : le cerveau est dans le jeu

Le socle ajoute le bot et contrôle qui agit en son nom ; **comment il joue** est l'affaire du jeu. Recette tirée de
Dévoilement (#334 : `interactifs/devoilement/src/logique/bot.js`, `outils/simulation.js`, `outils/tournoi.js`) :

- **Un joueur de plus, pas un tricheur** : le cerveau est un module de **logique pure** (sans DOM), appelé à chaque pas
  de la boucle comme on lit les commandes du joueur. Dévoilement : `decider(bot, etat, rang, dt)` rend la direction
  « tenue » par le bot, puis le moteur avance tous les mineurs avec les mêmes règles et la même vitesse. Le bot ne lit
  que ce qu'un joueur voit à l'écran (jamais un état caché, ni le hasard du moteur) ; il a **son propre hasard à
  graine** (`hasard(graine)`), pour qu'une graine rejoue toujours la même partie (tests reproductibles).
- **Niveaux = un seul cerveau, des réglages** : un objet par niveau (`NIVEAUX_BOT` : temps de réaction, prudence,
  ambition, erreurs voulues, attaque des autres…), choisi par `config[champ]` (réglage de l'admin par placement), à
  défaut `defaut` de la déclaration. Lisez-le au début de chaque manche : un changement fait dans l'admin pendant la
  partie vaut alors à la manche suivante. Un niveau facile **fait des erreurs voulues** (s'arrêter, ne pas voir un
  danger) : c'est ce qui le rend battable par un enfant.
- **Pas fixe** : la boucle découpe une image longue (appareil lent, onglet ralenti) en pas de **1/60 s** au plus, et
  appelle le cerveau à chaque pas. Sans cela, le moteur fait sauter des cases au mineur et le bot sort de son chemin.
  ```js
  const n = Math.max(1, Math.ceil(dt / (1 / 60) - 0.05));   // une image de 60 Hz reste un pas
  for (let k = 0; k < n; k += 1) {
      const directions = etat.joueurs.map((j) => (j.rang === MOI ? commandes.direction() : cerveaux[j.rang] ? decider(cerveaux[j.rang], etat, j.rang, dt / n) : null));
      for (const e of pas(etat, dt / n, directions)) traiter(e);
  }
  ```
- **Sans à-coup** : un calcul lourd (Dévoilement simule la capture de dizaines de zones pour choisir la meilleure,
  0,3 ms chacune) est un **générateur** qui rend la main après chaque morceau ; le cerveau l'avance d'un budget fixe
  par seconde de jeu (`CALCULS_PAR_SECONDE`, quelques millisecondes par image), de préférence pendant que le bot
  attend. Vérifiez au navigateur avec le processeur ralenti (Chrome : Performance, CPU 4×) : aucune image de plus de
  50 ms.
- **Un résultat attendu, prêt avant sa fenêtre** (WorldTrip, photo souvenir, #848) : calculez-le pendant l'animation qui précède, par morceaux de quelques
  millisecondes. Sur un appareil lent, une pause dure une image entière : agrandissez alors les morceaux (un dixième du temps), sinon le calcul ne finit pas à
  temps. Le bouton qui ferme la fenêtre n'arrive qu'avec le résultat, ou après un délai court (4 s) : un joueur pressé ne le manque pas, et rien ne bloque. En
  attendant, mettez le focus sur le titre, pas sur la croix.
- **Régler sur des chiffres** : jouez des centaines de parties **sans écran** dans Node (le moteur et le cerveau sont
  purs), réparties sur les cœurs (`worker_threads`), et affichez les statistiques par niveau : réussite, durée, vies
  perdues, temps immobile, et **face à face** entre niveaux (`npm run tournoi -- --duels`). Les tests (`npm test`) en
  jouent quelques-unes, en parallèle, avec des seuils : le difficile bat le facile, jamais plus vite qu'un joueur,
  jamais immobile hors erreur voulue, budget de calcul par image respecté.
- **Face aux autres** : le bot compte les autres joueurs comme un danger (Dévoilement : ils peuvent toucher son tracé)
  et, selon le niveau, les attaque (moyen : s'il passe à côté ; difficile : il va les chercher). Un niveau qui
  n'attaque pas évite de le faire, même par une capture.
- **Avec un groupe** : animez seulement les bots de `partie.bots()` (ceux que cette page pilote) ; envoyez leurs
  positions et leurs points par `signaler(…, { bot })` et `marquerPoint({ bot })` ; les autres pages les affichent
  comme un joueur distant.
- **Gamification** : n'envoyez jamais d'événement au nom du bot ; le classement peut le compter (« 2e sur 2 »).
- **Bot sans les réponses** (jeu dont le serveur garde la solution ; « La malle à ranger », #347 :
  `interactifs/rangement/src/logique/bot.js`) : le bot ne fait jamais l'action qui déclenche le verdict (là : pousser
  une caisse dans une zone), il la laisse au joueur ; vérifiez-le une seconde fois à l'écriture de l'action, sur l'état
  relu. « Sans risque » se juge alors pour **toutes** les réponses encore possibles, pas pour une seule : une poussée
  qui rend une affectation impossible est écartée. Bornez ces calculs (échéance) et, dans le doute, n'agissez pas. Un
  test fait jouer le bot sur chaque niveau du jeu (et ses variantes, ex. miroir) et vérifie qu'il n'a rien fait juger.

- **Au départ, attendre la réponse du serveur** (Dévoilement, #335) : `demarrer()` montre tout de suite la partie
  « en cours » chez l'hôte, **avant** la réponse du serveur qui ajoute le bot. Seul dans le groupe, attendre l'état qui
  contient le bot (`etat.joueurs`, `bot: true`) avant de créer les joueurs du jeu (quelques secondes au plus).

### Messages vocaux : bouton « parler » (`api.voix`, 0.48.0, #265)

Pour un jeu d'équipe à distance : le joueur **maintient** un bouton, sa voix part au groupe, qui l'entend à la fin de
l'enregistrement (20 s au plus par défaut). Le module fait tout sauf l'affichage : micro, enregistrement, envoi,
lecture à la suite, clavier.

```js
const voix = api.voix.pour(partie, { touche: 'v' });
const debrancher = voix.brancher(boutonParler);              // souris, doigt, Espace / Entrée, touche « v »
voix.onEtat(({ disponible, micro, restant, parle, lectureBloquee }) => {
    boutonParler.hidden = !disponible && !micro;
    indicateur.textContent = parle ? `${parle} parle…` : '';  // qui parle (obligatoire : accessibilité)
    boutonEcouter.hidden = !lectureBloquee;                   // son clic appelle voix.ecouter()
});
voix.onErreur((info) => afficherMessage(info.message));
```

- **Micro coupé par défaut**, demandé au premier appui, rendu dès l'arrêt ; refus : `MICRO_INDISPONIBLE`.
- Style du bouton par `[data-nv-voix="pret|micro|envoi|indisponible"]` et `aria-pressed` ; donner au bouton un texte
  (« Maintenir pour parler »), `touch-action: none` (sinon un début de défilement sur écran tactile coupe
  l'enregistrement), et afficher le temps restant (`restant`, ms). Une seule instance `api.voix.pour(partie)` par partie.
- Messages des autres lus **à la suite**, jamais pendant son propre enregistrement. Le navigateur peut refuser la
  lecture avant le premier geste du joueur : prévoir le bouton « Écouter » (`lectureBloquee`).
- Disponible seulement pendant une partie **d'au moins deux joueurs** (`raison` : `navigateur`, `desactive`,
  `hors-partie`, `seul`). Le serveur limite à un message toutes les 3 s (`TROP_DE_REQUETES`).
- Manifeste : `"x-navinum": { "vocal": false }` à la racine du `configSchema` si le jeu n'en veut pas, ou
  `{ "vocal": { "duree": 15 } }`. Le musée peut les couper (`vocal: false`, mode borne) : le bouton disparaît.
- Le micro demande une page sécurisée (HTTPS, ou `localhost` en développement). La CSP du sous-domaine permet déjà la
  lecture des messages (`media-src blob:`).
- Prévoir un bouton pour couper le son des messages reçus : `voix.couperSon(true | false)` (état `sonCoupe`).
- `voix.fermer()` en quittant l'écran de jeu. Détail : README de la librairie, « Messages vocaux ».
- **Exemple** : « Les Archives oubliées » (#293) : `brancherVoix()` dans `src/jeu/voix.js`, affichage dans
  `src/reseau/voix.js` (testé) ; sa touche V se branche à côté des signaux, pour être ignorée quand un panneau est ouvert.

### Étapes qui s'ouvrent et état commun de l'équipe (`requiert`, `partie.etatPartage`, 0.42.0, #256)

**Dépendances** : dans `x-navinum.epreuve` du secret, `"requiert": true` ; chaque élément liste dans son champ
`requiert` les identifiants (champ `id`, ou `identifiant` choisi) ou rangs des éléments à régler avant lui. Le serveur
refuse de vérifier un élément fermé (`VERROUILLE`) ; `etat.epreuve.verrouilles` dit ce qui est encore fermé pour ce
joueur, `verifier()` rend `debloques`. Pour annoncer un déblocage (porte qui s'ouvre), comparer `avant.epreuve.verrouilles`
et `etat.epreuve.verrouilles` dans `onChange`. Un prérequis réglé sans être trouvé (essais épuisés) compte comme réglé.

**État partagé** : ce qui n'est ni secret ni décisif (objets ramassés, levier abaissé, salle de chacun, plateau) va dans
un JSON commun au groupe, 16 Ko au plus.

```js
partie.onEtatPartage(({ etat, moi }) => afficherObjets(etat?.objets ?? {}));   // écritures + relecture à la reconnexion
await partie.etatPartage.modifier(etat => ({ ...etat, objets: { ...etat?.objets, [objet]: monNom } }));
```

- Toujours passer par `modifier(fn)` (ou `ecrire(etat, version)` avec la version lue) : deux joueurs qui écrivent en
  même temps ne s'écrasent pas (`CONFLIT`, relecture, nouvel essai).
- Ne compte ni pour le score ni pour la victoire : ce qui décide passe par l'épreuve (vérifiée par le serveur).
- Effacé avec la partie ; vide quand le groupe rejoue. Hors d'un groupe : `CONFLIT`.
- Écrit seulement au salon et pendant la partie : dès que l'épreuve se termine (dernier élément trouvé ou passé),
  l'écriture est refusée (409 `PARTIE_TERMINEE`). Un jeu qui écrit l'effet d'un verdict **après** `verifier()` (caisse
  fixée, porte ouverte) ne peut donc pas écrire celui du dernier : il déduit l'affichage final de `etat.epreuve`
  (`resolus`, `passes`, `fin`) et du dernier état partagé, de la même façon sur chaque appareil (ex. la malle à
  ranger, `finParLeServeur()` dans `interactifs/rangement/src/logique/epreuve.js`).

### Ne jamais attendre une annonce sans relecture (`partie.attendre`, 0.64.0, #428)

Règle : un écran « En attente de l'hôte… » ou « En attente du départ… » ne doit **jamais** dépendre d'une seule
publication du hub, ni d'une boucle locale qui regarde un état qui ne bouge plus. Un téléphone en veille, un flux muet
ou une coupure réseau font manquer l'annonce, et le joueur reste bloqué (partie de test du 11/12 : la manche 3 n'a pas
démarré pour un joueur). Toute attente passe par `partie.attendre()` :

```javascript
// Salon → jeu (passage à en_cours)
await partie.attendre((etat) => etat.etape === 'en_cours', { nom: 'depart' });

// Annonce de l'hôte (ou de l'arbitre) dans l'état partagé
const annonce = await partie.attendre((etat, partage) => partage?.manches?.[numero], { nom: `manche-${numero}`, delaiMax: 60000 });
if (annonce === null) return;   // abandon : délai dépassé, partie quittée, ou signal du jeu
```

- La condition reçoit l'état de la partie et le contenu de l'état partagé ; elle est vérifiée à chaque changement, et
  la librairie **relit** l'état de la session et l'état partagé après 2 s, 4 s, puis toutes les 8 s tant qu'elle
  n'est pas remplie. L'annonce manquée est donc rattrapée en quelques secondes, même si le flux est muet.
- La promesse rend la valeur de la condition (ex. les données de la manche), ou `null` si l'attente est abandonnée
  (`delaiMax`, `signal` d'un `AbortController` quand le jeu change d'écran, partie quittée) : prévoir ce cas.
- `nom` est un repère du journal (`attente.debut`, `attente.satisfaite`, `attente.abandonnee`) : la chronologie
  (`app:temps-reel:chronologie`) montre combien de temps chaque joueur a attendu et combien de relectures il a fallu.
  Jamais de nom de joueur ni de texte saisi dedans.
- Remplacer une boucle `setInterval` qui regarde `partie.etatPartage.actuel()` par `attendre()` : l'ancienne boucle
  ne relit rien et attend pour toujours si l'annonce est perdue.
- **Salle d'attente** : les écrans communs (`api.multijoueur.entree`, 0.65.0) attendent déjà le départ ainsi ; un jeu
  qui les utilise n'a rien à ajouter pour le passage au jeu. Un salon propre au jeu (comme celui du modèle) le fait
  lui-même : `src/logique/attente.js` du modèle (`attendreAnnonce()`, une attente par nom, abandon par
  `AbortController`).
- **Exemples dans les jeux** (#428, partie 3/3) : Dévoilement attend le départ de chaque manche et la fin annoncée
  par l'hôte (`manche-<n>`, `fin-<n>`) ; la Malle à ranger attend l'état de départ de l'arbitre et, pendant la pause,
  l'ouverture avancée de l'entrepôt suivant (`delaiMax` = fin de la pause). Une attente se teste avec une partie
  simulée dont `attendre()` relit un « serveur » : l'annonce y est écrite sans être publiée, la relecture la rattrape.

### Repères du journal temps réel (`api.tempsReel.journal.noter`, 0.57.0, #425)

Pendant une partie, la librairie note seule ce qui se passe côté joueur (connexions au hub, reconnexions avec ou sans
`Last-Event-ID`, événements reçus, relectures de l'état et leur cause, page cachée ou revenue, flux relancé) et
l'envoie au serveur.

**Retour de veille** (0.63.0, #428) : quand la page redevient visible, est restaurée ou retrouve le réseau, la librairie
relit seule l'état de la session et l'état partagé, puis relance le flux s'il reste muet. Ce qui a été publié pendant
la veille arrive donc par `onChange` / `onEtatPartage` comme une publication ordinaire : le jeu n'a rien à faire, à
condition de **réagir à l'état reçu** (ex. `etat.etape === 'en_cours'`, clé de l'état partagé) et pas seulement à un
événement passé. Le jeu
ajoute ses **repères** aux moments qui comptent pour comprendre un incident (« la manche 3 n'a pas démarré chez un
joueur ») :

```javascript
api.tempsReel.journal.noter('manche.annoncee', { manche: 2, suivante: 3 });   // hôte
api.tempsReel.journal.noter('manche.depart', { manche: 3, retard: 120 });     // chaque appareil
```

- Nom `^[a-z][a-z0-9._-]{0,47}$` (sinon ignoré) ; détails : petit objet (512 octets au plus en JSON), **sans nom de
  joueur, ni e-mail, ni texte saisi** (le serveur ajoute le pseudo du joueur dans la partie).
- Rien n'est gardé hors d'une partie de `api.multijoueur` ; `noter()` ne lève jamais et rend `true` si l'événement
  part au prochain envoi.
- Lecture côté serveur : `bin/console app:temps-reel:chronologie <code de la partie>` (`docs/projet/environnements.md`).
  Exemple : Dévoilement (`src/partie/reseau.js`, repères `manche.*`).

#### Repères du journal (#440) : quoi noter, quoi ne jamais noter, comment lire

**Déjà notés par la librairie, rien à faire** : `partie.entree` (salon rejoint ou retour en pleine partie, avec le
statut), `partie.etape` à chaque changement d'étape (0.67.0 : `{ etape, avant }`, plus `retard` en ms par rapport au
`debut` du serveur au départ, `duree` à la fin), `partie.sortie`, les attentes de `partie.attendre()` (`attente.*`),
les relectures (`etat.relu`, `etat-partage.relu` ; 0.76.0, #507 : `perimee: true` quand la réponse arrive après un
état plus récent reçu par le flux, et qu'elle est donc ignorée), la page cachée ou revenue, les connexions au hub.

**L'état ne revient jamais en arrière** (0.95.1, #624) : sur un réseau lent, la réponse à `verifier()` peut arriver après
l'action suivante d'un autre joueur, et même après la fin de la partie. `partie.etat()` garde alors le plus récent, qui contient
aussi votre action. Pour le verdict, lire ce que rend `verifier()` ; pour les scores et les éléments trouvés, lire l'état.

**À noter par le jeu**, nommé `domaine.evenement` (ex. `manche.depart`, `question.debut`, `enigme.verdict`) :

- le début et la fin de chaque manche ou question (numéro, délai mesuré par l'horloge commune) ;
- l'annonce envoyée par l'hôte ou l'arbitre (`arbitre.tache`, `manche.annoncee`) et sa réception par chaque appareil
  (`*.annonce-recue`, avec le délai avant son départ : négatif si elle arrive en retard) ;
- le verdict du serveur sur une action du joueur (juste ou non, code d'erreur) ;
- la reprise après un rechargement, si le jeu fait quelque chose de particulier à ce moment.

**À ne jamais noter** : nom ou pseudo (d'un joueur ou d'un coéquipier : le serveur ajoute celui de l'appareil), e-mail,
texte saisi (réponse, message), texte du contenu (question, titre d'énigme), position précise d'un clic. Seulement des
numéros, des rangs, des identifiants de contenu (salle, mission), des délais et des verdicts.

**Comment** : un petit module `reperes.js` par jeu (modèle : `interactifs/modele/src/logique/reperes.js`), qui reçoit
`api` en paramètre et ne fait rien sans journal (bac à sable, tests) ; chaque repère clé a son test avec un journal
simulé (`tests/reperes.test.js`). Ne notez pas à chaque image ni à chaque battement : le tampon garde 200 événements.

**Lire la chronologie** : `bin/console app:temps-reel:chronologie <code>` mêle, dans l'ordre de l'horloge commune, les
publications du serveur, les logs du hub et les lignes `navigateur.<événement>` de chaque appareil (avec le pseudo et
l'identifiant de connexion). Pour un incident (« la manche 3 n'a pas démarré chez Tom ») : cherchez l'annonce de
l'arbitre, puis sa réception chez chacun ; un `*.annonce-recue` absent ou tardif avec un `etat-partage.relu` juste
avant désigne un flux muet rattrapé par la relecture ; un `partie.etape` avec un gros `retard` désigne une page
rechargée ou sortie de veille en pleine partie.

### Incidents remontés au serveur (`api.incidents`, 0.76.0, #546)

Une erreur chez un joueur (écriture de l'état partagé refusée, hub injoignable, appel en échec) n'allait que dans la
console de son navigateur, jamais lue sur un téléphone. La librairie l'envoie désormais **d'elle-même** au serveur
(journal `incidents`, lu par l'équipe Navinum) : **le jeu n'a rien à faire** pour les erreurs de la librairie.

Le jeu signale **ses propres erreurs**, celles que la librairie ne voit pas (ressource qui ne charge pas, état
incohérent rattrapé, exception d'un moteur de jeu) :

```javascript
try {
    await scene.charger('vieux-port');
} catch (e) {
    api.incidents.signaler(e, { module: 'scene', code: 'SCENE_INDISPONIBLE' });
    afficherVersionSimple();
}
api.incidents.ignorer('PARTIE_EN_COURS'); // refus attendu par ce jeu (il le gère), pas une panne
```

- `module` : `^[a-z][a-z0-9._-]{0,31}$` (défaut `interactif`) ; `code` : `^[A-Z][A-Z0-9_]{1,47}$`, un code du
  catalogue (`api.erreurs`) ou le vôtre ; défaut : celui du catalogue pour une erreur de la librairie, sinon `INCONNU`.
- **Message sans donnée personnelle** : jamais de pseudo, d'e-mail, de texte saisi ni de contenu ; la librairie coupe à
  200 caractères et masque e-mails et jetons, mais c'est au jeu de ne rien y mettre.
- Groupé et borné par la librairie (un incident répété = une ligne avec son nombre) : signaler dans une boucle ou à
  chaque image ne coûte rien de plus, mais ne remplace pas une correction.
- `signaler()` ne lève jamais et rend `true` si l'incident part au prochain envoi ; rien ne part sans joueur
  identifié, ni avec `new NavinumAPI({ incidents: false })` (bac à sable, page de test).
- Pendant une partie, l'incident est aussi un repère `incident` du journal temps réel : la chronologie le montre à sa
  place (`app:temps-reel:chronologie`).

### Revenir dans la partie après un rechargement (`partie.reprendre()`, 0.46.0, #276)

Sur téléphone, une page rechargée ou tuée par le système est fréquente. Le joueur ne perd plus sa place dans une
partie **en cours** : il reste dans la partie, avec son rang (donc son avatar, s'il dépend du rang), son libellé et son
score, pendant le délai de retour. Le **créateur seul dans sa salle d'attente** qui recharge la retrouve aussi, avec
le même code (#480) ; dans un lobby où d'autres joueurs restent, il y revient comme un nouvel arrivant (l'hôte passe au
suivant). Les écrans communs (`entree.demarrer()`, librairie 0.76.0) appellent `partie.reprendre()` eux-mêmes ; sans
eux, au démarrage du jeu, une fois le joueur connecté :

```js
await api.auth.exigerJoueur();
if (!(await partie.reprendre())) afficherAccueil();   // sinon onChange reçoit la partie (lobby → en_cours)
```

- **Délai** : 120 s par défaut ; pour un autre, à la racine du `configSchema` :
  `"x-navinum": { "retour": { "delai": 300 } }` (secondes, 900 au plus, 0 : pas de retour).
  Les jeux livrés prennent 300 (WorldTrip : 900) ; 5 min est un bon départ (#629). Plus long, un joueur retrouve sa partie
  après une vraie coupure ; mais dans une épreuve `partage: false`, ceux qui ont fini attendent aussi longtemps le résultat
  quand le dernier joueur attendu a fermé sa page.
- `reprendre()` rend null sans erreur s'il n'y a rien à reprendre (aucune partie, délai passé, partie finie, autre
  interactif) : afficher l'accueil. Une erreur réseau est levée comme ailleurs.
- Les autres joueurs voient `joueurs[].parti` (vrai tant qu'il n'est pas revenu) : estomper son personnage plutôt que
  le retirer. Le retour se voit dans `presents` et `parti`.
- Une page restaurée par le bouton « retour » du navigateur revient seule. L'état partagé est relu à la reconnexion ;
  ce que le jeu garde côté serveur (épreuve, informations du joueur) arrive avec l'état de la partie.
- `partie.quitter()` (bouton « Quitter ») reste **définitif** : pas de retour.
  L'état passe à `hors` tout de suite. La promesse, elle, attend l'envoi du départ, jusqu'à 1 s de plus sur un réseau lent
  (dernier lot du journal, 0.99.1, #637) : change d'écran d'après l'état, sans attendre la promesse.
- **Un seul onglet par jeu et par joueur** (0.76.0, #506) : tant qu'une page est dans une partie, le même joueur qui
  ouvre le même jeu dans un autre onglet du navigateur n'y entre pas : `reprendre()`, `creer()`, `rejoindre()`,
  `rejoindreParCode()` et `accepterInvitation()` y lèvent `JEU_OUVERT_AILLEURS` (« Ce jeu est déjà ouvert dans un
  autre onglet… »), sans aucun appel au serveur ; **`reprendre()` y rend null** (0.76.0, #540) et l'état passe à
  **`ailleurs: true`** (`partie.ouverteAilleurs()`). **Rien à faire dans le jeu** : montrez votre accueil comme quand il
  n'y a rien à reprendre ; les écrans communs (`api.multijoueur.entree`) y affichent l'écran **`ailleurs`** (« Le jeu
  est ouvert dans un autre onglet ») avec **« Jouer dans cet onglet »** (`partie.jouerIci()`). Ce bouton prend la main :
  cette page revient dans la partie, à la place du joueur, et l'autre onglet se retire (sans quitter la partie) puis
  **recharge sa page**, qui affiche à son tour l'écran `ailleurs`. Un jeu qui préfère gérer ce retrait lui-même passe
  `retrait: 'etat'` à `api.multijoueur.partie()` et réagit à l'étape `hors` avec `etat.ailleurs`. Un jeu sans écrans
  communs affiche `erreurs.decrire(e).message` pour `JEU_OUVERT_AILLEURS`. L'onglet libéré (partie quittée, page
  fermée), le joueur entre normalement. Verrou du navigateur (Web Locks) : sans lui (navigateur ancien, cadre isolé,
  `verrous: null` dans la configuration), rien n'est vérifié.
- **Départ optimiste de l'hôte** : `partie.demarrer()` passe la page de l'hôte `en_cours` **avant** la réponse du
  serveur ; `etat().epreuve` (et ses `lots`) n'arrive qu'avec elle. Un jeu qui prépare son départ d'après l'épreuve
  attend qu'elle soit là (rien à faire tant qu'elle est null) au lieu d'annoncer une erreur de configuration (Malle,
  `lotsDuDepart()` de `src/logique/epreuve.js`, #506).
- **Mode borne** (`memoriser: false`) : pas de retour, rien n'est gardé sur l'appareil ; le joueur suivant repart de
  l'accueil.
- **Exemple** : « Les Archives oubliées » (`interactifs/archives-oubliees/src/main.js`, `demarrer()`, et
  `src/jeu/partie.js`).

### Enchaîner des épreuves dans une même partie (`partie.epreuveSuivante`, 0.70.0, #467)

Un jeu qui enchaîne plusieurs épreuves (missions d'un voyage, manches d'un quiz…) garde ses joueurs ensemble d'une
épreuve à l'autre : pas de nouvelle salle d'attente, positions, présence et état partagé conservés. À la racine du
`configSchema` : `"x-navinum": { "partie": { "enchainement": true } }` (sans elle, la fin de l'épreuve termine la
partie, comme avant).

```js
partie.onEpreuve((etat) => ouvrirMission(etat.variante, etat.epreuve.rang));          // chez tous, à chaque épreuve
partie.onChange((etat, avant) => {
    if (etat.epreuve?.fin && !avant.epreuve?.fin) afficherBilan(etat.epreuve);        // épreuve finie, partie en cours
    if (etat.etape === 'terminee') afficherFinDuVoyage(etat.epreuves);               // fin de la partie
});
// Leader, au bouton « Mission suivante » : 1. score de l'épreuve finie, 2. épreuve suivante
await api.gamification.evenement('mission.terminee', { groupe: etat.groupe, epreuveRang: etat.epreuve.rang });
await partie.epreuveSuivante('/destinations/0/missions/1/etapes', { variante: 'filet-de-marco' });
// Leader, au bouton « Terminer le voyage »
await partie.terminer();
```

- Fin d'une épreuve : `etat.epreuve.fin` est posé (résultat, gagnant, scores figés), **l'étape reste `en_cours`** ;
  `verifier`, `indice`, `passer` rendent `PARTIE_TERMINEE` jusqu'à l'épreuve suivante. Signaux, état partagé,
  messages vocaux et retour après rechargement continuent.
- **Ordre à respecter (gamification)** : chaque épreuve compte à part ; le serveur juge l'événement `scoreSession` sur
  l'épreuve **en cours ou juste terminée**. Envoyez donc l'événement de fin d'épreuve **avant** `epreuveSuivante()` :
  après, le score de l'épreuve finie est remis à zéro. Le payload contrôlé porte `epreuveRang` et la `duree` de
  l'épreuve seule.
- **Nommez l'épreuve dans l'événement** (0.76.0, #481) : `epreuveRang: etat.epreuve.rang`, relevé quand l'épreuve
  finit. L'envoi d'un coéquipier hors ligne qui n'arrive qu'après le lancement de l'épreuve suivante est alors jugé
  sur la bonne épreuve, telle qu'à sa fin, pendant **10 min** après cette fin ; plus tard, rien n'est compté. Sans
  `epreuveRang`, l'épreuve en cours (le résultat en retard se rapporterait à la suivante).
- **Envoyer deux fois ne compte qu'une fois** (0.84.0, #563, #577 : avec ou sans enchaînement) : le même
  événement `scoreSession` du même joueur pour la même épreuve (nouvel essai du réseau, double appui) rend les gains du
  premier envoi, sans nouveaux XP ; `bilan()` et `onGains()` ne les reprennent pas. Un envoi fait **avant** la fin de
  l'épreuve et qui rapporte est définitif, au score du moment : attendez `etat.epreuve.fin`.
  Partie **sans épreuve** (#587) : un événement `scoreSession` qui a rapporté compte une fois par partie et par joueur ;
  l'envoyer à la fin de la partie, pas à chaque manche.
- `epreuveSuivante()` : leader seulement (`NON_LEADER`), épreuve précédente finie (`EPREUVE_EN_COURS`), pointeur
  valide (`VALIDATION`). Trouvés, essais, erreurs, indices, tirage et informations réparties repartent de zéro ; la
  part de chacun est relue toute seule (`onPart`).
- `etat.epreuves` : épreuves déjà jouées (`{ rang, cle, resultat, gagnant, fin, scores }`, `scores` par libellé de
  joueur) pour un bilan de fin de partie.
- `partie.terminer()` (leader) termine la partie pour tous ; sinon elle s'arrête après 15 min sans activité.
  **Activité = une écriture** (réponse, épreuve, état partagé…) : les signaux et les positions n'en sont pas. Une partie
  où l'on peut longtemps se contenter d'explorer fait écrire l'état partagé par l'arbitre de temps en temps (WorldTrip,
  #406 : `vie` toutes les 5 min, `avecVie()` de `src/logique/equipe.js`).
- Reprise (`partie.reprendre()`) : l'épreuve en cours et son rang reviennent avec l'état, `onEpreuve` est appelé.

### Indices progressifs en texte (`partie.indice(element)`, 0.45.0, #259)

Pour aider sans donner la réponse : chaque élément porte une liste `indices` (du plus vague au plus précis), déclarée
**secrète** (`"x-navinum": { "secret": true }` sur le champ ; une liste publique est ignorée). `partie.indice(rang)`
rend le suivant : `{ texte, rang, reste, index }` ; `CONFLIT` quand il n'en reste plus.

```js
const { texte, rang, reste } = await partie.indice(etape);
bulle.afficher(`Indice ${rang} : ${texte}`);
boutonIndice.disabled = reste === 0;
```

- Chaque indice compte dans `indices` du joueur (le manifeste peut en faire un coût en XP).
- Indices d'équipe : `"epreuve": { "indices": { "equipe": true } }` (épreuve partagée) ; les indices déjà révélés sont
  dans `etat.epreuve.indices[rang]` (`[{ texte, joueur, a, reste }]`, rempli depuis 0.46.1) : les afficher à tous depuis
  `onChange`. `reste` (Sprint 18) : indices encore disponibles après celui-ci ; à 0, masquer le bouton « Indice » chez
  tous les joueurs, sans attendre leur clic.
- L'indice de zone (`partie.indice()` sans élément, comparateur `zone`) ne change pas.

### Questions tirées par lots et éléments passés (`tirage`, `partie.passer`, 0.52.0, #345)

Un jeu qui pose à chaque partie des questions tirées au hasard, groupées par manche, laisse le serveur tirer : dans
`x-navinum.epreuve` du secret, `"tirage": { "lots": "/parManche", "propositions": true, "distinct": true }` et
`"passer": true` (`/parManche` : liste d'entiers de la configuration, ex. `[3, 4, 5]`).

```js
const { lots } = partie.etat().epreuve;                  // [{ elements: [4, 11, 2], propositions: ['inde', …] }, …]
const manche = lots[numero];
afficherEtiquettes(manche.propositions);                 // bonnes réponses du lot, mélangées : aucun indice d'ordre
const { juste, revele } = await partie.verifier(choix, { element: manche.elements[0] });
// Fin du temps de la manche (un seul appareil, ex. le joueur présent de plus petit rang) :
const { revele: fiches } = await partie.passer(manche.elements.filter(i => !trouve(i)));
```

- Seuls les éléments tirés sont joués (`total` = somme des lots) ; viser un autre rang : `VALIDATION`.
- `distinct: true` : jamais deux éléments de même bonne réponse dans un lot (ou de même valeur d'un champ :
  `"distinct": "categorie"`). Configuration sans répartition possible : le démarrage est refusé (`VALIDATION`), à
  contrôler dans le formulaire du jeu (assez d'éléments pour la somme des lots).
- Un élément passé est réglé sans point (`etat.epreuve.passes`) et n'est jamais « trouvé » : en mode coopératif, le
  groupe ne gagne pas s'il en a passé. L'épreuve se termine quand tout est trouvé ou passé.
- Les propositions sont les bonnes réponses (comparateur `egalite`) : ne pas y mettre de réponse que le joueur ne doit
  pas voir. `mode` et `duree` de l'épreuve sont des **pointeurs** (défauts `/mode`, `/duree`) : la valeur
  `cooperatif` va dans la configuration, pas dans `x-navinum.epreuve`.

### Temps limité par élément (`partie.commencerElement`, 0.84.0, #566)

Un minuteur par question tenu par la page repart de zéro quand le joueur la recharge. Appeler `commencerElement(rang)` à
chaque élément montré, y compris après `partie.reprendre()` : le serveur garde l'heure du premier appel (par joueur et par
élément) et rend le temps déjà passé.

```js
const { ecoule } = await partie.commencerElement(rang);   // 0 la première fois ; ex. 10000 après un rechargement
chrono.demarrer(Math.max(0, duree - ecoule));             // à 0 : partie.verifier(null, { element: rang })
```

- **`etat.reprise`** (0.84.0) dit que le joueur est revenu dans une partie déjà lancée, quel que soit le chemin : retour
  silencieux de `partie.reprendre()`, bouton « Reprendre » des écrans communs (absence de plus de
  `x-navinum.retour.inactivite` secondes), code retapé. Ne pas se fier au seul résultat de `reprendre()` : il est null
  quand le joueur passe par le bouton.
- À la reprise, attendre la réponse **avant d'afficher** l'élément : sinon le minuteur montre un instant le temps entier.
- Ne pas bloquer le jeu si l'appel échoue (réseau) : garder la durée entière.
- Pour un chrono commun à tout le groupe, utiliser la durée de l'épreuve (`etat.epreuve.echeance`). Exemple : le quiz
  (`interactifs/quiz/src/App.jsx`).

**La même durée pour le jeu et le serveur (`limite`, 0.84.0, #586).** Déclarer la durée dans `x-navinum.epreuve` du secret
(épreuve `partage: false` ; ignorée dans une épreuve partagée), en secondes ou par un pointeur vers la configuration :

```json
"epreuve": { "partage": false, "essais": 1, "limite": { "duree": "/tempsParQuestion", "tolerance": "/toleranceReponse" } }
```

```js
const { limite } = partie.etat().epreuve;                 // secondes, fixées au démarrage ; null : pas de limite
const { ecoule } = await partie.commencerElement(rang);
fin = Date.now() + 1000 * limite - ecoule;                // le minuteur se lit sur l'horloge, il ne se compte pas
try {
    montrer(await partie.verifier(choix, { element: rang }));
} catch (err) {
    const { code, details } = NavinumAPI.erreurs.decrire(err);
    if (code === 'TEMPS_ECOULE') montrerTempsEcoule(details.revele);   // même écran que verifier(null, …)
}
```

- **Tolérance** : temps laissé en plus à une réponse partie à temps pour traverser un réseau lent. 3 s par défaut (la
  librairie retente un envoi perdu au bout de 2 s), 30 s au plus. Ne pas l'afficher : le jeu s'arrête à `limite`.
- **Réponse arrivée après** : erreur `TEMPS_ECOULE`. L'élément est réglé sans point, comme avec
  `verifier(null, { element })` : rien à renvoyer, passer à la suite. `details.revele` donne ce que le verdict révèle.
- **Régler le minuteur sur `etat.epreuve.limite`**, pas sur la configuration : elle a pu changer depuis le départ.
- **Lire l'horloge** (`fin - Date.now()`) au lieu d'enlever 1 chaque seconde : un téléphone en veille arrête les minuteurs,
  pas le temps de la question.
- **`element` est obligatoire** (`VALIDATION` sinon, comme dans toute épreuve à essais propres, #590), et doit avoir commencé
  (`ELEMENT_NON_COMMENCE`). La librairie rattrape seule un appel à `commencerElement` perdu : elle le refait puis renvoie la réponse.
- **Réseau coupé** au moment de répondre : `verifier()` échoue en `RESEAU` après trois tentatives. Garder l'élément à
  l'écran et renvoyer la même réponse jusqu'au retour du réseau (le quiz le fait) : un second envoi n'est jamais recompté.
- Un joueur absent entre deux éléments n'est pas pénalisé : le temps court à partir de `commencerElement`.
- Sans `limite`, rien ne change : la durée reste l'affaire du jeu et le serveur accepte la réponse à tout moment.

### Un élément qui se joue (`activite`, `partie.reussirActivite`, 0.125.0, #850)

Pour mêler un jeu d'adresse aux questions d'une épreuve : l'élément n'a pas de réponse, le joueur le réussit en jouant.

```json
"epreuve": { "activite": { "champ": "type", "valeur": "atelier", "dureeMin": 15 } }
```

```js
partie.commencerElement(rang).catch(() => {});                 // à CHAQUE essai : l'heure repart de zéro
const { revele } = await partie.reussirActivite(rang);          // réussi ; un essai perdu ne s'envoie pas
const passe = await partie.passer([rang]);                      // toujours permis, sans l'option `passer` : sans point
```

- **`dureeMin`** : la plus courte réussite possible, en secondes, un peu en dessous de la réalité (la mesurer en simulant des parties). Une
  réussite plus rapide est refusée (`TROP_TOT`) ; la librairie attend le temps qui manque et la renvoie : montrer « Vérification… ».
- **Ce que le serveur contrôle** : les éléments d'avant sont réglés (`VERROUILLE`), un essai a commencé, il a duré assez longtemps. Il ne voit pas
  la partie : donner une récompense **fixe**, jamais un score ni un classement.
- **Essais illimités** : `essais` et `limite` ne s'appliquent pas à une activité ; un essai perdu ne la règle jamais.
- **Jamais bloquant** : proposer de passer après quelques essais, et aussi quand le jeu ne se charge pas.
- **Réseau coupé à la fin** : garder la réussite et proposer « Renvoyer », sans faire rejouer.
- **À plusieurs** (épreuve partagée) : une réussite ou un passage vaut pour tous. Ne pas fermer la partie de l'autre sous ses doigts : le prévenir.
- **Gamification** (`scoreSession`) : `activitesReussies` et `activitesPassees`. Une activité réussie compte aussi dans `score` et `total`.
- Un champ `solution` obligatoire dans le schéma peut recevoir n'importe quelle valeur : elle est ignorée pour une activité.

Exemple : l'étape `mini-jeu` de WorldTrip (`src/partie.js`, `src/ecrans/mini-jeu.js`), qui importe un cœur de `interactifs/mini-jeux`.

### Éléments à actionner ensemble (`conjoint`, `partie.onAttente`, 0.44.0, #258)

Deux leviers à abaisser en même temps, « appuyez ensemble » : dans `x-navinum.epreuve` du secret,
`"conjoint": { "joueurs": 2, "fenetre": 3000, "champ": "ensemble" }` (sans `champ`, tous les éléments sont conjoints ;
avec, seuls ceux dont le champ vaut `true` ou un nombre de joueurs). Rien de nouveau à appeler : chaque joueur envoie
sa réponse avec `verifier()`.

```js
const { juste, attente } = await partie.verifier('TIRER', { element: 1 });
if (juste && attente && attente.prets < attente.requis) afficher('Il faut quelqu’un sur l’autre levier !');
partie.onAttente(({ index, joueur, prets, requis, expire, moi }) => {          // toute l'équipe, à chaque activation
    if (prets < requis) levier(index).clignoter(api.horloge.restant(expire));
});
```

- L'élément est trouvé à la dernière activation (état publié comme pour toute réponse juste) ; avant, `revele` reste
  null : ne rien montrer du secret.
- Un même joueur ne compte qu'une fois dans la fenêtre (`attente.compte === false`). Seul (mode entraînement) ou
  groupe trop petit (joueurs présents : un joueur parti qui peut revenir ne compte pas, #276) : le même joueur compte de nouveau après `delai` ms (défaut : la moitié de la fenêtre, 1 s au
  plus) ; le dire au joueur (« actionne le second levier »).
- Afficher le temps restant avec `api.horloge.restant(expire)` (heure du serveur), jamais `Date.now()`.

### Informations réparties entre les joueurs (`partie.part`, `partager`, 0.43.0, #257)

Pour qu'il faille coopérer (chacun détient des indices, une moitié d'image, sa propre question) : déclarer la liste
`"x-navinum": { "secret": true, "repartition": { "absence": 30 } }`. Le serveur répartit au démarrage et n'envoie à
chaque joueur que sa part.

```js
partie.onPart(part => panneauIndices.afficher(part));                 // [{ element, valeur }]
boutonPartager.onclick = () => partie.partager(indice.element);       // devient public : etat.partages
```

- Ne jamais mettre ces éléments dans une liste publique : la répartition n'existe que sur un secret.
- La part change en cours de partie (un joueur part, ou disparaît `absence` secondes) : afficher ce que donne
  `onPart`, pas une copie gardée au démarrage. Un joueur qui revient garde sa part.
- `etat.partages` : ce que l'équipe a partagé (`{ element, joueur, valeur, a }`), pour un panneau « Indices de l'équipe ».
- L'hôte qui lance la partie reçoit aussi sa part, lue après la réponse du serveur (0.46.1 ; avant, elle arrivait vide).
- `element` est le pointeur de l'élément dans la configuration (`/enigmes/2/indicesRepartis/0`) : le jeu y retrouve
  l'énigme concernée.
- **Indice de coopération** (0.47.0, #283) : `etat.joueurs[].cooperation`, compté par le serveur (+1 par indice
  partagé qui a servi à résoudre un élément, +1 par élément conjoint résolu à plusieurs). À montrer au bilan ou à
  récompenser (variable `cooperation` des règles `scoreSession`, #263) ; ne jamais compter soi-même des clics ou des
  signaux.

**Exemple complet** (dépendances, validation à deux, indices progressifs et répartis, débriefing, un affichage par
type d'énigme piloté par la configuration) : « Les Archives oubliées », phase 3 (`interactifs/archives-oubliees/src/enigmes/`,
README du jeu, scénario PHP `tests/Functional/PartieArchivesEnigmesTest.php`). Une solution qui n'est pas un simple
texte (ordre, associations, case d'une image) est **mise en forme par le jeu** (`2,4,3,1`, `F2`) et comparée par le
comparateur `egalite` : rien de propre au jeu côté serveur.

### Joueur obligatoire, même ouvert sans le portail (`api.auth.exigerJoueur()`, 0.39.0, #173)

Un interactif peut être ouvert **directement** (QR code ou favori vers son adresse, sans `?nv=`). `exigerJoueur()`
envoie alors vers la connexion du portail, qui ramène au jeu avec un lancement : rien à faire dans le jeu. Après toute connexion, le
`?nv=` est neuf (0.108.0, #681), à la même étape, avec les autres paramètres de l'adresse : ne rien ranger sous l'ancien. Si le
joueur ne peut toujours pas être remis, `exigerJoueur()` **rejette** (`NON_IDENTIFIE`) au lieu de boucler : afficher
le message et un lien vers le portail.

```javascript
try {
    joueur = await api.auth.exigerJoueur();
} catch (erreur) {
    const { titre, message } = NavinumAPI.erreurs.decrire(erreur);
    afficherErreur(titre, message);   // ex. « Ouvrez-le depuis le portail Navinum »
    return;
}
```

### Un jeu qui s'ouvre sans joueur (0.104.0, #677)

Le plus simple reste `exigerJoueur()` : le portail demande le pseudo, puis ramène au jeu. Un jeu où l'on peut d'abord regarder ou se
promener peut attendre la première action à garder, et demander le pseudo **sur place**. Il doit alors tout prévoir :

```javascript
let joueur = await api.auth.reprendre();                    // null : on entre quand même
const attente = api.memoire.attente();                      // ce qui a été fait avant, dans cet onglet
let etat = joueur ? await api.memoire.lire() : null;
if (attente) etat = etat ? reunir(etat, attente) : attente; // au jeu de décider ce qui l'emporte
if (joueur && attente) { await api.memoire.ecrire(etat); api.memoire.oublierAttente(); }

const sauver = () => (joueur ? api.memoire.ecrire(etat) : api.memoire.mettreEnAttente(etat));

// Première action à garder : panneau « Choisis un pseudo » du jeu
joueur = await api.auth.connecter({ pseudo });              // « Jouer » : invité gardé sur cet appareil, puis faire l'action
api.auth.allerSeConnecter({ rubrique: 'compte' });          // « J'ai déjà un compte » : portail, puis retour ici

// Panneau du profil (0.105.0) : le même panneau du jeu, et l'état gardé avant de partir se connecter
api.bandeau.afficher({ entete: true, avantConnexion: sauver });
api.bandeau.proposerPseudo(() => ouvrirMonPanneauPseudo()); // quand le jeu est prêt ; null pour le retirer
```

- **Sans joueur**, une partie (`partie.creer()`) est refusée (`NON_IDENTIFIE`) et `ecrire()` n'enregistre rien : demander le pseudo
  avant, jamais un message sans bouton utile.
- **Panneau refermé** : le jeu continue, et l'action suivante redemande. **Connexion annulée** : `reprendre()` rend `null`, et
  `attente()` rend ce qui avait été gardé.
- **Invité qui se connecte à son compte** (0.109.0, #688) : sa mémoire du jeu le suit. Compte sans mémoire pour ce jeu : `lire()` la lui
  donne, rien à coder. Compte qui en a déjà une : `attente()` rend celle de l'invité, et le même code que ci-dessus les réunit ; un jeu
  qui ne l'appelle pas garde celle du compte. Une partie en cours reste à l'invité : la mémoire peut en parler, `reprendre()` ne la rend
  pas. Ses points et ses médailles ne sont pas ajoutés au compte.
- **`lire()` en erreur** (réseau) : ne pas écrire ensuite, ce serait remplacer une progression que le jeu n'a pas lue.
- **Écran du musée et mode borne** : `mettreEnAttente()` et `attente()` ne gardent rien. Ne pas y proposer ce panneau : voir
  `api.auth.joueurDeBorne()`.
- **Téléphone** : proposer un pseudo et donner le focus au bouton, pas au champ (le clavier ne s'ouvre que si l'on touche le champ) ;
  panneau en haut de l'écran, pour rester visible clavier ouvert.
- **Exemple** : WorldTrip (`src/joueur.js`, `src/ecrans/pseudo.js`).

### Session expirée (0.106.0, #671)

Une session dure 30 minutes sans activité. Un joueur qui revient sur un jeu resté ouvert retrouve la sienne **sans rien voir** : la
librairie la reprend au premier appel et le rejoue. N'écrivez ni minuterie, ni nouvel essai, ni rechargement pour cela.

Quand elle ne peut plus être reprise (appareil révoqué, « Déconnecter partout »), la librairie affiche « Ta session a expiré », avec « Me
reconnecter » et « Continuer la visite ». L'appel en cours est rejeté avec `NON_IDENTIFIE` et il n'y a **plus de joueur**. Le jeu doit alors :

1. **garder ce qui peut l'être** dans `perdue` (`api.memoire.mettreEnAttente(etat)`), comme pour un visiteur sans joueur ;
2. **ne pas ajouter son propre message** par-dessus ce panneau ;
3. dans `continuer`, **quitter la partie en cours**, puis redemander un joueur à la prochaine action qui en a besoin. Ne quittez pas la
   partie dans `perdue` : le joueur qui se reconnecte la retrouve.

```javascript
api.auth.surSessionPerdue({
    perdue: () => { joueur = null; api.memoire.mettreEnAttente(etat); },
    continuer: async () => { await partie.quitter(); reprendreLaPromenade(); },
});
```

Rien de tout cela sur un écran du musée ni en mode borne : la session y est tenue par l'écran.

### Genre du joueur (`api.auth.genre()`, 0.103.0, #669)

Un visiteur peut indiquer son genre dans son profil ; un jeu s'en sert par exemple pour la tenue d'un avatar.

```javascript
const genre = await api.auth.genre();   // 'femme', 'homme' ou null
```

- **`null` est le cas courant** : champ facultatif, et toujours `null` pour un invité, un joueur venu par un badge, sans joueur ou si
  le réseau manque (la méthode ne rejette pas). Prévoyez un rendu neutre ou un choix dans le jeu.
- **Ne le demandez jamais pour jouer**, et ne le déduisez pas du pseudo ni de l'avatar.
- **Donnée privée** : ne l'affichez pas, ne l'envoyez pas dans l'état partagé ni dans un signal.
- Le joueur peut le changer pendant le jeu (« Mon profil ») : lisez-le au moment de vous en servir.

### Écran du musée (`api.poste`, 0.98.0, #5)

Le musée enregistre ses écrans dans l'admin. Un visiteur y passe son badge, et le jeu s'ouvre avec **son joueur déjà en place**. Dans votre
jeu, trois choses à faire :

```javascript
const { config } = await api.configuration.charger();
const joueurDuPoste = await api.auth.joueurDeBorne();          // null ailleurs, ou si personne n'est en place
if (config.modeBorne && !joueurDuPoste) return demanderLeNom(); // borne : connecter({ pseudo, memoriser: false })
const joueur = joueurDuPoste ?? await api.auth.exigerJoueur();

// Écran de fin : ce joueur n'est pas déconnecté
if (joueurDuPoste) montrer(bouton('Rejouer', rejouer), bouton('Terminer', () => api.poste.terminer()));
else if (config.modeBorne) montrer(bouton('Joueur suivant', joueurSuivant)); // après api.auth.deconnecter()
```

- **Le reste est fait par la librairie**, par-dessus le jeu : « Terminer » dans le bandeau, « Toujours là ? » après 45 s sans action (réglage
  du musée), « Laisser la place ? » quand un autre badge passe (10 s, le jeu continue dessous), joueur parti sur un autre écran. La page est
  ensuite quittée : ne gardez rien pour après.
- **S'arrêter proprement** : `api.poste.surFermeture(({ motif }) => …)`, pour enregistrer une progression ou envoyer un dernier événement ;
  2 s au plus. `autre_ecran` : la session est déjà fermée, les appels au nom du joueur sont refusés.
- **Séquence qui se joue seule** (film, récit, trajet, compte à rebours, chargement long) : appelez `api.poste.signalerActivite()` dès
  qu'elle commence, puis toutes les 10 s, sinon « Toujours là ? » s'affiche par-dessus : le musée peut le régler à 20 s. Toucher,
  souris, clavier, manette et badge comptent déjà.
  - **Arrêtez avec la séquence**, en pause aussi : un écran abandonné doit se libérer.
  - **Jamais pour une attente** (question, choix, tour d'un autre joueur) : personne n'est peut-être devant l'écran.
  - Exemple : `rappelerActivite()` dans `src/logique/activite.js` de WorldTrip, de La malle à ranger et de Dévoilement (#638).
- **Un jeu qui écoute les badges** (`surBadge`) les reçoit tous : aucun ne change le joueur. Arrêtez l'écoute dès qu'elle ne sert plus.
- Ne rechargez pas la page entre deux parties : le joueur n'est gardé qu'en mémoire.
- Tout est sans effet ailleurs : pas de condition à écrire sur `api.poste.actif`.

### Réagir à un badge (`api.rfid.surBadge`, 0.91.0, #619)

Sur une borne avec un lecteur USB, ou un téléphone Android, passer un badge déclenche un événement dont le jeu fait ce qu'il
veut : valider une réponse, désigner un joueur, ouvrir une étape, lancer une animation. **Ce n'est pas une connexion** : le joueur
ne change pas.

```javascript
const arreter = api.rfid.surBadge(({ badge, source, premier }) => {
    if (premier) ajouterEquipier(badge); else designer(badge);
});
arreter();   // à la fin de la partie
```

- `badge` : identifiant opaque, le même à chaque passage du même badge **tant que la page est ouverte**. Ce n'est pas le numéro du
  badge, et il change à la page suivante : ne pas l'enregistrer.
- `source` : `usb`, `nfc` ou `simule`. `premier` : premier passage de ce badge remis à un jeu depuis l'ouverture de la page.
- **Toujours une autre action** (un bouton) : `api.rfid.disponible()` répond « oui » sur tout appareil à souris, car un lecteur USB
  ressemble à un clavier. Le jeu doit pouvoir continuer sans badge.
- **Pas de focus dans un champ** pendant l'attente : le lecteur y écrirait le numéro, et rien ne serait déclenché.
- **Un lecteur USB tape le numéro au clavier** : les chiffres et les lettres A à F passent aussi par les raccourcis du jeu. Ne pas
  s'en servir comme commandes sur un écran qui attend un badge. La touche Entrée du lecteur, elle, est retenue.
- **Badge laissé sur le lecteur** : un seul événement. Il compte de nouveau après 2 s sans être lu (`{ antiRebond: 500 }` pour
  changer).
- **Téléphone Android** : montrer un bouton si `api.rfid.sources().includes('nfc')`, et appeler `api.rfid.ouvrirNfc()` dans le clic.
  Refus ou NFC éteint : erreur `LECTEUR_INDISPONIBLE`, à afficher sans bloquer. La lecture se ferme avec la dernière écoute :
  garder une seule écoute du début à la fin de la partie.
- **Aucun gain sur la seule foi d'un badge** : le serveur ne sait pas s'il est vraiment passé.
- Le jeu ne reçoit rien pendant qu'un visiteur active son badge.

**Sans matériel** : Interactifs › « Aperçu » dans l'admin. Dès que le jeu écoute, « Simuler un badge », en bas à gauche, propose
« Badge A », « Badge B » et « Nouveau badge ». L'adresse de cet aperçu (`?nv=…`) marche aussi avec `npm run dev`. Pour essayer le
jeu sans lecteur : `new NavinumAPI({ lecteurBadge: false })`. Un visiteur ne voit jamais ces boutons ; ils sont cachés par un
`<dialog>` ouvert avec `showModal()`.

**Exemple** : la dernière énigme du modèle (`interactifs/modele/src/jeu/reponse.js` et `src/ecrans/jeu.js`).

### En-tête commun, score et commandes du jeu (`api.bandeau`, 0.114.0, #704)

Le visiteur garde le **même en-tête** de l'exposition au jeu : accueil, retour, nom de l'étape, XP, profil. Tout ce qui concerne la partie est
**dans le jeu**, dessous.

```javascript
api.bandeau.afficher({ entete: true });
api.bandeau.ecran({ enPartie: false, retour: null });                 // écran de choix : un appui ramène à la page du jeu
api.bandeau.ecran({ enPartie: true, retour: () => choixDuNiveau() }); // en jeu : appui maintenu, retour au choix du niveau
```

- **Rien à dire** pour un jeu en parties (`api.multijoueur`) : l'en-tête sait si la partie est en cours, et le retour des écrans d'entrée est
  fait. `ecran()` sert à un jeu qui a un écran avant le jeu (niveau, scène) ou qui se joue sans partie. Exemple : WorldTrip 0.109.0. Une
  fonction `retour` qui rend `false` laisse l'en-tête ouvrir la page du jeu.
- **Nom** : celui de l'étape (Admin › Programmation), coupé par « … » s'il est long. Ne répétez pas un autre titre juste dessous.
- **Accueil et retour** : pendant une partie, appui maintenu 1,5 s ; ailleurs, un appui.
  Au retour (`api.bandeau.retour()`, `api.bandeau.retourPortail()` ou Précédent), le portail montre lui-même les XP et médailles de la
  partie sur la scène du jeu (#602) : rien à faire dans le jeu, sinon envoyer ses événements **avant** de quitter la page.
- **XP et avatar** du joueur (« Se connecter » sans joueur). L'avatar ouvre le panneau du profil : pseudo, XP, médailles et niveau, les 5 dernières
  notifications (gains, arrivées et départs, points des autres, fin de partie), lien « Mon profil », « Ce n'est pas
  moi », « Crédits ». Une **pastille dorée** signale du nouveau ; rien ne s'affiche en bulle par-dessus le jeu (les notifications
  sont annoncées aux lecteurs d'écran). Échap ou un toucher ailleurs referme le panneau.
- **Sans joueur ou invité** (0.105.0, #677) : le panneau propose toujours une issue, « Créer un compte » et « Se connecter »,
  pour un invité aussi (0.109.0, #688). **Rien à coder**, mais le jeu quitte la page : la progression doit être enregistrée au fil du
  jeu, ou par `api.bandeau.afficher({ avantConnexion })` (à défaut `avantPortail`, 2 s au plus). Au retour, le jeu repart comme après un
  rechargement : `reprendre()` ou `exigerJoueur()` rend le compte. Créé par l'invité, il a le **même identifiant**, les mêmes XP et la même mémoire
  que lui ; s'il existait déjà, c'est un autre joueur (voir « Un jeu qui s'ouvre sans joueur »). Rien de cela en mode borne ni sur un écran du musée.
- **Profil dans une popin** (0.76.0, #542) : « Mon profil » ouvre la page du profil de Navinum (`/profil/jeu`, sans
  « Mes données ») dans une popin au-dessus du jeu, fermée par son bouton (en haut à droite) ou Échap. **Le jeu reste
  chargé et continue dessous** : un jeu en temps réel n'a rien à faire ; un jeu solo qui veut se mettre en pause le
  fait comme d'habitude (il ne reçoit pas d'événement). Pseudo et avatar modifiés sont redessinés dans les coins
  (`api.auth.onChange` est appelé avec le joueur à jour : un jeu qui affiche le pseudo peut l'écouter). La CSP des
  interactifs hébergés autorise le site Navinum en `frame-src` ; un interactif servi ailleurs doit faire de même.
- **Crédits** (0.88.0, #614) : « Crédits » ouvre la page des crédits du portail, à la section de votre jeu, dans un nouvel
  onglet ; **le jeu continue dans le sien**. Rien à coder : remplissez `credits` dans le manifeste (voir « Le manifeste »). Masqué
  sur une borne partagée (`modeBorne`) : un jeu fait pour la borne garde ses mentions à l'écran (cartel, carte). Un jeu sans
  coins (`bandeau: false`) pose lui-même un lien vers `api.bandeau.urlCredits()`.
- **Gains animés**, sans rien à coder : dès qu'un événement rapporte de l'XP ou une médaille
  (`api.gamification.evenement`), un « +N XP » s'envole de l'avatar et chaque nouvelle médaille est célébrée 3,6 s
  sous l'avatar (une à la fois). Avec `prefers-reduced-motion`, rien ne bouge.

**Ce que fait le jeu** :

- **Commencer sous l'en-tête** : `padding-top: var(--nv-entete-place)` sur la page du jeu (60 px, 52 px sur un téléphone couché, encoche
  comprise), et `100dvh - var(--nv-entete-place)` dans les calculs de hauteur. Rien à réserver sur les côtés. Un écran d'entrée commun
  placé dans une page qui a déjà cette marge : `--nv-entree-haut: 0px`. Exemple complet (score arcade, progression sous le plateau, joystick, places réservées, portrait et
  paysage) : Dévoilement 1.14.0 ; jeux qui déplacent un personnage (joystick placé par le jeu) : Archives oubliées
  0.14.0, WorldTrip 0.7.0, La malle à ranger 0.9.0 ; jeu riche en texte (cartel, réponses et zone de retour à hauteur fixe) : Quiz 1.6.0 ;
  outils rangés dans une bande à gauche en paysage : 7 différences 1.15.0. Aucune marge n'est réservée sur `body`.
- **Jeu construit avant 0.114.0** : sans `entete: true`, il garde ses deux coins flottants (`--nv-coins-taille`, `--nv-coins-marge`) et sa
  mise en page. Pour passer à l'en-tête : l'option, puis remplacer les réserves des coins par `--nv-entete-place`.
- **Afficher son score façon arcade**, dans le jeu et sans bloc : chiffres à largeur fixe (`012480`), vies en cœurs.
  La largeur ne bouge pas quand le score monte.

  ```javascript
  const hud = api.arcade.creer(document.querySelector('.hud'), { vies: 3 });
  hud.score(partie.score);     // défile s'il augmente
  hud.vies(2);
  // rendu par un framework : NavinumAPI.arcade.formaterScore(score) dans .nv-arcade__chiffres (voir le modèle)
  ```

  `api.bandeau.score(n)` retient encore la valeur, mais ne l'affiche plus.
- **Mettre ses commandes générales dans son écran** (pause, son, règles) : des boutons du jeu, avec `aria-label` et
  `aria-pressed` pour une bascule. `api.bandeau.actions()` n'existe plus. Exemples : Dévoilement (pause et son),
  modèle (« Règles »).
- **Déplacer un personnage avec les commandes communes** (`api.commandes`), plutôt que des flèches à l'écran :
  clavier (flèches, ZQSD, WASD, Entrée pour l'action) et joystick translucide à droite, sous le pouce, affiché
  seulement sur un écran tactile.

  ```javascript
  const commandes = api.commandes.ecouter({ actif: () => !jeu.pause, onAction: () => examiner() });
  function image() { const d = commandes.direction(); avancer(d.x * d.intensite, d.y * d.intensite); }
  // jeu sur une grille : un pas par changement de direction
  commandes.onChange((d) => { const sens = NavinumAPI.commandes.directionCardinale(d); if (sens) pas(sens); });
  commandes.arreter();          // fin de partie
  ```

  Jeu sur une grille où l'on avance tant qu'une direction est tenue : `commandes.directionCardinale()` à chaque image
  (0.61.0) ; au clavier, la dernière touche enfoncée l'emporte (tourner sans lâcher la précédente). Pendant un cartel
  ou une pause, masquer le joystick : `commandes.joystick.hidden = true`. Exemple : Dévoilement
  (`src/affichage/commandes.js`).
  **Courir ou accélérer** : l'intensité vaut toujours 1 au clavier et la librairie arrête le bouton du joystick à
  0,6 du rayon (intensité ≈ 0,69). Un seuil d'intensité pour courir ne vaut donc que pour le doigt (suivre
  `pointerdown` sur l'élément du joystick) et doit rester sous 0,69 ; au clavier, une touche dédiée (Maj). Exemple :
  WorldTrip, `allureDemandee()` (#515).
  Un jeu qui dessine son propre joystick passe l'élément (`joystick: element`, avec `.nv-joystick__bouton`) ;
  `joystick: false` garde le clavier seul. Une saisie garde ses touches, Entrée sur un bouton active le bouton.
  Le jeu peut ainsi **placer le joystick dans sa mise en page** (classes `nv-joystick` gardées, `position` changée) :
  dans sa salle pour ne pas couvrir une colonne d'actions (Archives oubliées 0.14.0), dans une zone réservée de la
  grille pour ne jamais couvrir le plateau (La malle à ranger 0.9.0), hors de la zone qui tourne la caméra
  (WorldTrip 0.7.0). Un jeu qui garde Entrée pour ses propres raccourcis passe `touchesAction: []`. Le bouton
  d'action du jeu (« Examiner », « Parler ») passe alors **à gauche** sur un écran tactile (`@media (pointer: coarse)`).
  Pas répété tant qu'une direction est tenue (jeu sur une grille, 5 pas par seconde) : suivre `onChange`, faire un pas
  quand `directionCardinale()` change, puis répéter avec un minuteur (La malle à ranger, `src/affichage/commandes.js`).
- **Réserver les places** : chaque bloc a une hauteur fixe ; un texte long est coupé (3 lignes au plus,
  `-webkit-line-clamp`) ; une réponse ou un message s'affiche dans une zone déjà en place. Aucun saut de mise en page.
- **Orientation** : ne bloquer ni le portrait ni le paysage. Un jeu peut verrouiller l'orientation **en plein écran**
  (`api.pleinEcran.verrouillerOrientation('landscape')`), mais seul Android le permet : chaque jeu reste bon dans les
  deux sens, iPhone compris (pas de plein écran sur iPhone : on gagne la place autrement).

### Pause : tout s'arrête, rien ne reste lisible (#253)

Un jeu qui déclare une pause s'engage à ce qu'elle **arrête tout** et ne **donne aucun avantage** :

- **Tous les chronos s'arrêtent**, puis reprennent là où ils étaient : la boucle de jeu, ses animations et les minuteurs
  (un compte à rebours de quiz compris). Un temps mesuré à l'heure réelle (`performance.now()`) doit donc pouvoir être
  figé. Dévoilement le fait avec un petit module pur testé (`src/logique/chrono.js` : `pause()`, `reprendre()`,
  `restant()`).
- **Voile opaque commun du thème**, `nv-voile-pause` : il couvre toute la page, sous l'en-tête commun qui reste
  utilisable. Il est opaque pour qu'on ne puisse pas mettre en pause et lire la question en
  attendant. Il porte un grand bouton ▶ (`nv-voile-pause__reprendre`, 56 px au moins), qui prend le focus. Le reste de
  l'écran devient `inert` : Tab n'atteint rien derrière le voile.
- **Reprendre** : le bouton ▶, la touche **Échap**, ou le bouton Pause du jeu (tenu à jour : ▶ ou ⏸).
  Une page qui passe en arrière-plan (`visibilitychange`) se met en pause d'elle-même.

```javascript
const voile = el('div', { class: 'nv-voile-pause', hidden: true },
    el('button', { type: 'button', class: 'nv-voile-pause__reprendre', 'aria-label': 'Reprendre la partie',
        onclick: () => basculerPause(false) }, '▶'),
    el('p', { class: 'nv-voile-pause__titre' }, 'Pause'));      // texte et autres boutons facultatifs
app.append(voile);                                               // enfant direct de la page (position fixe)

function basculerPause(valeur) {
    jeu.pause = valeur;                                          // la boucle ne fait plus avancer le jeu
    chronoQuiz?.[valeur ? 'pause' : 'reprendre']();              // minuteurs figés
    voile.hidden = !valeur;
    for (const enfant of app.children) if (enfant !== voile) enfant.inert = valeur;
    boutonPause.setAttribute('aria-pressed', String(valeur));    // bouton Pause du jeu
    if (valeur) voile.querySelector('button').focus();
}
```

**Un jeu en direct à plusieurs ne déclare pas de pause** (pas de bouton Pause) : un
joueur ne peut pas arrêter le chronomètre officiel de l'équipe, que le serveur fait avancer pour tous. C'est le cas des
Archives oubliées, du quiz multijoueur et du modèle `interactifs/modele`. Aucun réglage n'est nécessaire : ni les
coins ni le thème n'affichent de pause d'eux-mêmes.

### Retour au portail (`api.bandeau`, 0.34.0)

Le coin gauche a une icône maison : **maintenue 1,5 s**, elle ramène le joueur au portail (page de l'exposition du
lancement, sinon accueil). Pas de boîte « oui / non » : l'appui maintenu est la confirmation ; un appui bref affiche
« Maintiens pour revenir à l'accueil ».

- **À faire dans le jeu** : rien, sauf s'il doit enregistrer quelque chose avant le départ :
  `api.bandeau.afficher({ avantPortail: () => api.memoire.ecrire(etat) })` (attendu 2 s au plus, jamais bloquant).
- **États** : bouton affiché par défaut, désactivé pendant le départ ; `portail: false` le masque (borne dédiée).
- **Bouton de votre écran de fin** : texte `api.bandeau.libelleRetour()` (« Autres jeux », ou « Retour à l'accueil » sans exposition,
  0.100.0), action `api.bandeau.retourPortail()`. Jamais « musée », « visite » ou « parcours » : le jeu se joue aussi en ligne.
- **Comportements** : relâcher avant 1,5 s annule ; au clavier, maintenir Entrée ou Espace.

### Avatar dessiné du joueur (`NavinumAPI.avatar`, 0.55.0, #404)

Le joueur se compose un avatar dans son profil du portail (visage, peau, cheveux, yeux, bouche, accessoire, tenue,
fond). Le jeu reçoit seulement ses **réglages** (`joueur.avatarReglages`, un petit JSON versionné) et le dessine en
SVG avec la librairie : jamais d'image téléchargée, aucune ressource en ligne.

```javascript
const joueur = await api.auth.exigerJoueur();
vignette.innerHTML = NavinumAPI.avatar.dessiner(joueur.avatarReglages, { nom: joueur.pseudo, taille: 48 });
carte.prepend(NavinumAPI.avatar.element(joueur.avatarReglages, { nom: joueur.pseudo, taille: 40 }));
// React : const { Avatar } = NavinumAPI.creerHooksReact(React);
//         <Avatar reglages={joueur.avatarReglages} nom={joueur.pseudo} taille={40} />
// Teindre un personnage (3D…) : couleurs #rrggbb
const { peau, cheveux, tenue } = NavinumAPI.avatar.couleurs(joueur.avatarReglages);
```

- **États** : `joueur.avatarReglages` vaut `null` tant que le joueur n'a rien personnalisé ; `dessiner(null)` rend
  l'avatar par défaut (le jeu peut aussi garder son propre visuel dans ce cas).
- **Comportements** :
  - le SVG remplit son conteneur sans `taille` ; il est nommé « Avatar de <pseudo> » avec `nom`, décoratif sinon
    (`aria-hidden`) ; le pseudo est échappé, et toute valeur hors catalogue est remplacée avant le dessin ;
  - `reglagesDepuis(proposition)` rend toujours des réglages valides (couleur libre → la plus proche de la palette) ;
    `reglagesValides()` applique la règle du serveur ; `auHasard()`, `libelle()`, `CATALOGUE.modeles` ;
  - d'après une photo (#405, 0.56.0, utilisé par le portail) : `CADRAGE`, `mesurerCouleurs(pixels, largeur, hauteur)`
    (couleurs mesurées sur l'appareil, `null` si pas sûres) et `reglagesDepuisPhoto(actuels, { couleurs, proposition })` ;
  - les couleurs de l'avatar sont celles du joueur : elles ne suivent pas le thème `--nv-*`.
- **Limite actuelle** : seul le joueur connecté porte ses réglages ; les listes de joueurs d'une partie
  multijoueur ne portent pas encore ceux des autres.
- **RGPD** : les réglages sont dans l'export des données du joueur et effacés avec son compte.

### Niveaux de difficulté (`api.difficultes`, 0.84.0, #572)

Le joueur choisit son niveau avant de jouer ; à plusieurs, l'hôte choisit pour tout le groupe. Navinum ne connaît que
l'`id` des niveaux : ce qu'ils changent (contenu, indices, temps) est l'affaire du jeu.

1. **Déclarer** les niveaux dans le manifeste, `x-navinum.difficultes` (format, bornes et champs réservés : « Le
   manifeste », plus bas). Le musée règle ensuite, pour chaque placement, les niveaux proposés et celui par défaut :
   ne pas ajouter ces réglages au `configSchema`.
2. **Demander** le niveau, seulement s'il y a un choix à faire.
3. **À plusieurs**, afficher le choix à l'hôte seul, puis figer le niveau avant de jouer.
4. **Envoyer** le niveau avec les événements hors `scoreSession`.

```js
const { config, manifest } = await api.configuration.charger();  // d'abord : lit le manifeste et les réglages
const { niveaux, defaut, choix } = api.difficultes.proposes();   // niveaux : [{ id, nom, description, duree, details, image? }]

// Seul
const niveau = choix ? await ecranNiveaux(niveaux, defaut) : defaut;
await api.gamification.evenement('salle.exploree', { salle: 'atelier', difficulte: niveau });

// À plusieurs : le niveau est celui de la partie, lu dans l'état par tous les joueurs
const partie = api.multijoueur.partie({ interactif: manifest.id });
let entre = false;
partie.onChange((etat) => {
    if (!etat.difficulte || entre) return;                       // jeu sans niveaux, ou déjà entré
    if (etat.difficulte.figee) { entre = true; entrer(etat.difficulte.id); return; } // aussi : rejoint, ou page rechargée
    if (etat.leader && choix) montrerChoix(niveaux, etat.difficulte.id);
    else montrerAttente(niveaux.find((n) => n.id === etat.difficulte.id));           // « L'hôte choisit : Balade »
});
const surNiveau = (id) => partie.regler({ difficulte: id });     // hôte : chaque joueur voit le niveau changer
const surEntrer = () => partie.figerDifficulte();                // hôte : le niveau ne change plus
```

- **`choix` faux** : rien à demander. Un seul niveau proposé : à plusieurs, l'hôte appelle `figerDifficulte()` sans
  écran de choix. Aucun niveau déclaré : `defaut` et `etat.difficulte` sont null, ne pas figer (`DIFFICULTE_INVALIDE`).
- **Quand régler** : dans la salle d'attente ou après le départ, tant que `etat.difficulte.figee` est faux. Après le
  départ, `difficulte` et `figer` s'envoient **sans** `nomGroupe` ni `options` (`PARTIE_DEMARREE` sinon).
- **Figer** : `figerDifficulte()`, ou de lui-même au lancement de la première épreuve (`demarrer(v, { epreuve })`,
  `epreuveSuivante()`). Un jeu qui fait choisir dans la salle d'attente et joue une épreuve n'a rien à faire ; une
  partie **sans épreuve** doit figer elle-même.
- **Rejoindre, recharger la page** : `etat.difficulte` est dans l'état rendu par l'entrée et par `reprendre()` ; figé,
  le joueur prend ce niveau sans écran de choix. Si l'hôte part avant d'avoir figé, `etat.leader` passe au joueur
  suivant, qui choisit à son tour.
- **Erreurs** : `DIFFICULTE_INVALIDE` (niveau non proposé par ce placement, ou jeu sans niveaux), `DIFFICULTE_FIGEE`
  (trop tard : relire `etat.difficulte`), `NON_LEADER`, `PARTIE_TERMINEE`.
- **Événements** : un événement de `scoreSession` porte le niveau de la partie, contrôlé par le serveur : rien à
  envoyer. Pour les autres, mettre `difficulte` dans le payload (et `groupe` à plusieurs) ; absent ou non proposé, le
  niveau par défaut compte.
- **Médailles par niveau** : règle `"si": "termine and difficulte == 'balade'"`, et une `condition` qui nomme le niveau
  (« Au niveau Balade, … »), affichée au joueur. Détail : « Récompenses par niveau », plus bas. Ajouter un `si` à une règle
  déjà livrée ne change rien sur un site installé : l'import la signale, à reporter à la main dans l'admin.
- **Dernier niveau joué** gardé dans `api.memoire` : vérifier `api.difficultes.valide(id)` avant de le proposer, le
  musée a pu le retirer.
- **Réglages incohérents** (défaut non proposé, niveau retiré du manifeste) : mêmes règles que le serveur, le jeu
  reçoit toujours un `defaut` utilisable ; un avertissement s'affiche dans la console. Les niveaux sont ceux de la
  configuration **chargée** : un réglage changé dans l'admin pendant le jeu compte au prochain chargement de la page.
- **Contenu par niveau** : marquer chaque élément (`niveaux: ['balade']`, absent : tous) là où il est déclaré, et filtrer en un
  seul endroit, par une fonction pure et testée. Dans le `configSchema`, une liste à `uniqueItems` et `enum` devient des
  cases à cocher ; un test vérifie que l'`enum` reprend les `id` des niveaux. L'admin masque un champ facultatif absent d'un
  élément enregistré : écrire la liste vide dans les valeurs par défaut et les jeux de données. Pièges : garder le **rang** d'un élément dans la
  configuration (pointeur d'une épreuve), et relire la mémoire du joueur avec le contenu de **tous** les niveaux. Exemple :
  WorldTrip (#573), `src/logique/niveaux.js`.
- **Niveaux qui se suivent** (WorldTrip, #697, `src/logique/fin-niveau.js`) : pour n'ouvrir un niveau qu'une fois le précédent fini, le jeu
  s'en charge ; `api.difficultes` ne connaît que les niveaux proposés par le musée. Règle pure et testée, d'après l'ordre du manifeste, sans
  nom de niveau. Points à prévoir : niveau précédent que le musée ne propose pas (ouvert, sinon le joueur est bloqué), niveau gardé en
  mémoire mais refermé, joueurs qui arrivent ou partent avant le départ (chacun écrit ce qu'il a fini dans `etatPartage`), équipe qui finit
  le niveau avec un joueur absent puis revenu (#702 : noter aussi dans `etatPartage` les missions faites **par l'équipe**, qui ouvrent la suite
  à tous sans rien ajouter à la mémoire de chacun). Montrer la carte
  fermée avec sa raison, reliée au groupe par `aria-describedby` (un bouton inactif ne prend pas le focus), et garder un moyen de passer
  outre pour les essais (`?niveau=`). Ce verrou guide la visite, il ne protège rien : le serveur accepte tout niveau proposé.
- **Écran de choix** : retours de WorldTrip (#574, `src/logique/choix-niveau.js`, `src/ecrans/niveaux.js`).
  - Charger le décor **pendant** le choix, et ne poser qu'ensuite ce qui dépend du niveau : le joueur n'attend pas deux fois.
  - Hôte : afficher la carte cochée sans attendre le serveur, envoyer les choix un par un, et joindre `difficulte` à `figer: true` (le
    dernier choix a pu ne pas partir). `DIFFICULTE_FIGEE` : un autre onglet a figé, montrer le niveau de la partie avant d'entrer.
  - Coéquipier : attendre `etat.difficulte.figee`, et prévoir qu'il **devienne l'hôte** (`etat.leader`) si celui-ci part.
  - Un niveau qui ne change rien au contenu de ce placement n'a pas à être proposé au joueur.
- **Partie solo pour une épreuve** : le niveau choisi par le joueur n'est pas connu du serveur, la partie créée est au niveau par
  défaut. Appeler `regler({ difficulte })` entre `creer()` et `demarrer()`, sinon l'événement de fin est jugé au mauvais niveau.
- **Pendant le jeu** : rappeler le niveau (menu), ne compter que son contenu, et dire pourquoi une zone est barrée, sans promettre un
  niveau que le musée ne propose pas (`proposes()`).
- **Mode autonome** (sans `?nv=`) : tous les niveaux du manifeste, sauf réglage de l'interactif dans l'admin (le
  serveur l'applique aussi).

### Textes mis en forme (`api.texte`, 0.85.0, #578)

Pour un texte que le musée doit pouvoir mettre en forme (accueil, aide, consigne) : gras, italique, listes, images de la
médiathèque. Un simple `"type": "string"` suffit pour un titre ou une phrase.

1. **Déclarer** le champ dans le manifeste :

   ```json
   "accueil": { "type": "string", "title": "Mot d'accueil", "format": "navinum-texte", "maxLength": 800,
     "default": "<p>Bonjour, je suis <strong>{personnage}</strong>.</p>",
     "x-navinum": { "variables": { "personnage": "Nom du personnage" } } }
   ```

2. **Afficher** le texte, avec la valeur des mots variables :

   ```javascript
   const { config } = await api.configuration.charger();
   api.texte.afficher(bulle, config.accueil, { variables: { personnage: habitant.nom } });
   // React : dans un effet, sur une ref ; jamais dangerouslySetInnerHTML
   useEffect(() => { api.texte.afficher(ref.current, config.accueil, { variables }); }, [config, variables]);
   ```

- **Balises gardées** : `p`, `br`, `strong`, `em`, `ul`, `ol`, `li`, sans aucun attribut (ni lien, ni titre, ni style, ni
  classe : la mise en page est celle du jeu), et `<img data-media="<identifiant>" alt="…">`. Le reste est retiré, par le
  serveur à l'enregistrement (admin, import du manifeste, jeu de données) puis par la librairie à l'affichage.
- **`maxLength`, `minLength` et `pattern`** portent sur le texte sans ses balises. Avec elles : 20 000 octets au plus,
  une fois nettoyé aussi (`&` devient `&amp;`) ; au-delà, refusé avec un message, jamais coupé.
- **Mots variables** : `x-navinum.variables`, `{ "nom": "libellé pour le musée" }`, 20 au plus (nom : une lettre, puis
  lettres, chiffres ou `_`). La valeur est toujours affichée en texte brut, même si elle contient des balises. Si le
  champ en déclare, un autre mot entre accolades (texte ou texte alternatif) est refusé à l'enregistrement (faute de
  frappe). Un mot auquel le jeu ne donne pas de valeur reste écrit `{nom}`.
- **Images** : seulement de la médiathèque, jamais une adresse. Texte alternatif obligatoire (250 caractères) ; image
  inconnue refusée. Leurs identifiants changent d'une installation à l'autre : pas d'image dans le `default` du
  manifeste, prévoir un champ `navinum-media` à côté pour une image livrée avec le jeu. Donner une taille aux images dans
  le CSS du jeu (`.bulle img { max-width: 100%; }`).
- **Où le déclarer** : aux mêmes endroits que les options `x-navinum` d'un champ, voir
  [Où déclarer les options d'un champ](#où-déclarer-les-options-dun-champ-589). Ailleurs (`oneOf`, `if`…), il
  échapperait au nettoyage : l'import est refusé.
- **Champ existant qui devient `navinum-texte`** : à l'import de la nouvelle version, les textes déjà enregistrés sont
  nettoyés. Les retours à la ligne écrits dans l'ancienne zone de texte ne s'affichent plus : reprendre ces textes en
  paragraphes dans l'admin.
- **Mode autonome sans Navinum** (valeurs du manifeste) : le texte s'affiche, sans ses images.
- **Dans l'admin** (#580) : un éditeur avec une barre (gras, italique, listes, image de la médiathèque avec son texte de
  remplacement, annuler, rétablir), le compteur de `maxLength`, et un bouton par mot variable, avec son libellé. Rien à
  faire dans le jeu : déclarer le format suffit. Un texte modifié est enregistré en paragraphes (`<p>`) : écrire aussi le
  `default` avec des `<p>`, et prévoir dans le CSS du jeu les marges de `p`, `ul` et `ol`.

### Mémoire du joueur (`api.memoire`, #176)

Un petit état gardé par Navinum, **propre au joueur connecté et à l'interactif**. C'est le seul moyen de retenir
quelque chose d'une partie à l'autre : `localStorage` est interdit, et en mode borne rien ne reste sur l'appareil.
L'état suit le joueur d'un appareil à l'autre.

```javascript
await api.configuration.charger();        // fixe l'interactif (lancement, ou manifeste en mode autonome)
await api.auth.exigerJoueur();            // peut rejeter NON_IDENTIFIE (voir « Joueur obligatoire, même ouvert sans le portail »)
const memoire = (await api.memoire.lire()) ?? { niveau: 1, record: 0 };
// … partie perdue au niveau 4 avec 18 600 points
await api.memoire.ecrire({ niveau: 4, record: Math.max(memoire.record, 18600) });
await api.memoire.effacer();              // « Recommencer de zéro »
```

- **États** : `lire()` rend l'état, ou `null` s'il n'y en a pas encore (premier passage) ou sans joueur connecté.
- **Comportements** :
  - `ecrire()` **remplace** l'état en entier : relire, modifier, réécrire ;
  - un objet JSON de **32 Ko au plus** (32 768 octets depuis la 0.112.0, #700 ; 4 Ko avant), sinon erreur `VALIDATION`, l'état d'avant
    étant gardé. Mesuré sur le JSON de PHP : une lettre accentuée compte 6 octets, « / » en compte 2 ;
  - sans joueur, `ecrire()` n'enregistre rien et rend `null` ; `mettreEnAttente(etat)` garde l'état dans l'onglet (0.104.0, voir
    « Un jeu qui s'ouvre sans joueur ») ;
  - un joueur ne voit jamais la mémoire d'un autre.
- **Ce que le jeu y met** : ce qu'il veut (Navinum n'en lit pas le contenu). Gardez-le petit : niveau, record, une
  ou deux options. Les 32 Ko servent aux jeux à plusieurs contenus : la mémoire est relue et réécrite d'un bloc, ce n'est pas un
  stockage de contenu. Ni score de partie en cours (il ne survit pas à la page), ni donnée personnelle.
- **Un interactif, plusieurs contenus** (villes, tableaux… choisis par la configuration) : la mémoire est la **même** pour toutes les
  étapes qui ouvrent votre jeu. Rangez-y chaque contenu à part, sous un identifiant stable (jamais un rang), réécrivez tels
  quels ceux qui ne sont pas ouverts, et testez l'aller-retour avec la taille de tous les contenus finis. Exemple : WorldTrip (#694,
  `src/logique/carnet.js`).
- **Recommencer** : `effacer()` vide **toute** la mémoire du jeu, réglages et écrans déjà vus compris. Pour un seul contenu, réécrire l'état
  sans lui. Confirmer dans un panneau du jeu (jamais `confirm()`), « Annuler » en premier ; `lire()` avant de quitter une partie en cours (réseau
  coupé : rien n'est perdu) ; ne changer l'écran qu'une fois `ecrire()` réussi, et retenir les autres écritures entre-temps. Les XP et
  médailles déjà gagnés restent à Navinum. Exemple : WorldTrip (#696, `src/joueur.js`, `remplacerVoyage()`).
- **Page cachée ou quittée** (0.110.0, #687) : `api.memoire.ecrire(etat, { keepalive: true })` sur `visibilitychange` (page cachée) et `pagehide` ; sans
  cette option, le navigateur peut couper la requête. Écrire seulement si l'état a changé, et aussi de temps en temps pendant le jeu.
  Le navigateur accepte 64 Ko au plus pour tous ces envois réunis (mémoire, incidents, journal) : une mémoire pleine en prend la moitié.
- **Reprendre où l'on était** : ne garder qu'une position sûre (pas à bord, pas dans une séquence), avec le contenu et le niveau où elle vaut ; la
  revérifier à la lecture (le décor a pu changer) ; laisser repartir du début ; rien demander au retour d'une connexion. En partant se connecter,
  l'état écrit porte une marque que l'écriture de `pagehide` ne doit pas effacer. Exemple : WorldTrip (#687, `src/logique/position.js`).
- **Ordre** : les appels passent l'un après l'autre ; l'état envoyé est celui du moment de l'appel à `ecrire()`.
- **Clé réservée** : `_dejaVu` (écrans déjà vus, section suivante). `lire()` ne la rend pas, `ecrire()` la garde,
  `effacer()` l'efface aussi.
- **RGPD** : la mémoire est dans l'export des données du joueur et effacée avec son compte.
- **Exemple** : « Dévoilement » (#177) l'utilise pour reprendre au tableau du niveau perdu et afficher le record
  personnel.

### Écrans déjà vus (`api.dejaVu`, 0.85.0, #579)

Pour montrer un écran ou un conseil **une seule fois** à chaque joueur : tutoriel, bulle d'aide, nouveauté.

```javascript
await api.configuration.charger();
await api.auth.exigerJoueur();
if (!(await api.dejaVu.vu('aide:commandes'))) {
    await montrerCommandes();                       // passé ou lu jusqu'au bout
    api.dejaVu.marquer('aide:commandes');           // inutile d'attendre
}
await api.dejaVu.effacer();                         // « Revoir le tutoriel » : tout est à revoir
```

- **Clés** : des textes courts choisis par le jeu. Une clé par chose à montrer (`mission:<identifiant>`) ;
  changer la clé (`aide:commandes:2`) pour montrer de nouveau un écran refait.
- **États** : `vu()` rend `true` ou `false`. `marquer()` et `effacer()` rendent `true` si c'est enregistré chez
  Navinum, `false` si ce ne l'est que dans la page.
- **Jamais bloquant** : rien ne rejette. Réseau en erreur ou réponse au-delà de 2 s : `vu()` rend `false`, l'écran se
  montre, et les suivants n'attendent plus. Une clé marquée est vue aussitôt dans la page ; si l'envoi a échoué, elle
  part avec l'écriture suivante.
- **Joueur invité** : retenu tant que dure sa session. **Sans joueur** : le temps de la page ; un joueur
  qui se connecte ensuite dans cette page les garde (0.104.0).
- **Rien d'écrasé** : gardé dans la mémoire du joueur, à part de l'état du jeu ; plusieurs `marquer()` et
  `api.memoire.ecrire()` rapprochés ne se perdent pas.
- **Limites** : 1 Ko de clés (une trentaine), pris sur les 32 Ko de la mémoire ; au-delà, les plus anciennes sont
  oubliées, et l'état du jeu passe avant : un jeu qui remplit sa mémoire en laisse 1 Ko (31 000 octets au plus pour son
  état), sinon ses écrans se montrent de nouveau à chaque visite. Le même joueur sur deux appareils à la fois : la
  dernière écriture l'emporte, comme pour `api.memoire`.

### Boutons « en cours » (`api.boutons`, 0.111.0, #689)

**Règle pour tout jeu : un appui se voit en moins de 100 ms**, même sur un téléphone lent. Écrire « Chargement… » ne suffit pas : si le
travail commence aussitôt, le navigateur n'a pas le temps d'afficher le message. `occuper()` marque le bouton, attend qu'une image soit
affichée, puis fait le travail.

```javascript
bouton.onclick = () => api.boutons.occuper(bouton, () => preparerLaPartie(), { texte: 'On y va…' });
```

- Un second appui est ignoré ; une erreur rend le bouton et est relancée (à afficher par le jeu).
- `texte` : court, montré à la place du libellé et annoncé une fois aux lecteurs d'écran. Sans lui, un rond seul.
- `garder: true` : le bouton reste en cours après une réussite, quand la page s'en va ; il est rendu au retour arrière du navigateur.
- Jeu qui redessine ses boutons (React, `interactifs/modele` : `enCours()` de `src/ecrans/commun.js`) : poser `aria-busy="true"`, et au besoin
  `data-attente="…"`, suffit pour l'aspect. Avant un travail lourd : `await api.boutons.image()`.
- Les écrans communs d'entrée en partie le font déjà, « Jouer seul » compris.
- **Travail long** : le découper (rendre la main entre deux morceaux) et préparer avant l'appui ce qui n'en dépend pas. Exemple :
  WorldTrip, `src/scene/monde.js` (`souffler()`, `dessinerParLots()`, `chauffer()`).

### Éditeur du jeu dans l'admin (`api.editeur`, 0.69.0, #411)

Quand le formulaire généré par l'admin ne suffit pas (placer des zones en cliquant sur une image, poser des
personnages sur un plan, ordonner une longue liste), le jeu livre **son propre éditeur** : une page de son build,
ouverte par l'admin dans l'onglet **« Éditeur du jeu »** de la configuration (de l'interactif comme d'une étape ; la
page des réglages d'une étape, #824, l'ouvre par le bouton « Éditeur du jeu », dans une fenêtre). Le socle ne connaît aucun jeu : seule la déclaration du manifeste ouvre l'onglet.

- **Déclaration**, à la racine du `configSchema` : `"x-navinum": { "editeur": { "page": "editeur/index.html" } }`.
  Chemin d'une page `.html` du dossier du jeu, sans `..`, ni `/` au début, ni adresse : sinon l'import refuse le
  manifeste. Page absente du build, ou interactif externe : l'onglet le dit, sans rien ouvrir.
- **Build** : une seconde entrée Vite, à côté du jeu (`interactifs/modele/vite.config.js`) :
  `rollupOptions: { input: { jeu: 'index.html', editeur: 'editeur/index.html' } }`. La page charge, comme le jeu,
  `/theme/navinum.css`, `/config.js` et `/build/navinum-api.js`. Les règles des interactifs s'y appliquent
  (`bin/check-interactifs.sh` : ni `fetch`, ni stockage direct) ; elle compte dans le poids du jeu.
- **Isolation** : la page tourne dans un `iframe` sur le **sous-domaine des interactifs** (autre origine que l'admin,
  aucun cookie de session), `sandbox="allow-scripts allow-same-origin"` (ni formulaire envoyé, ni fenêtre ouverte, ni
  navigation de l'admin). Elle ne parle qu'à l'admin, par `postMessage`, **jamais au serveur** ; l'admin lui passe son
  origine dans l'adresse (`?admin=`) et chaque côté vérifie l'origine et la fenêtre de l'autre.
- **Ce que fait la page**, par `api.editeur` (`const api = new NavinumAPI()`, sans lancement ni joueur) :

  ```javascript
  if (!api.editeur.disponible()) return;                        // ouverte hors de l'admin
  const { config, schema, medias, erreurs } = await api.editeur.lire();
  api.editeur.valide((liste) => afficherErreurs(liste));        // erreurs du serveur, puis de chaque proposition
  const { erreurs: aCorriger } = await api.editeur.proposer({ ...config, zones });
  const image = await api.editeur.choisirMedia({ actuel: config.image }); // { valeur, adresse } ou null
  ```

  - `lire()` : la configuration **en cours dans l'admin** (modifications non enregistrées comprises), le schéma
    complet (réglages communs compris), `medias` (valeur → adresse absolue de chaque image proposée, pour l'afficher)
    et les erreurs du serveur au dernier enregistrement.
  - `proposer(config)` : la **configuration complète** (une clé absente reprend sa valeur par défaut, une clé inconnue
    du schéma est signalée, puis refusée à l'enregistrement, sauf si le schéma la laisse libre) ; l'admin la reporte dans ses onglets et rend les erreurs du schéma. **Rien
    n'est enregistré** : l'utilisateur relit les onglets puis « Enregistrer », et le **serveur valide toujours** le
    tout, comme pour le formulaire. L'éditeur ne contourne rien.
  - `choisirMedia()` : la médiathèque de l'admin (images livrées avec le jeu, puis celles de la médiathèque) dans une
    boîte de dialogue ; `valeur` va dans la configuration, `adresse` sert à l'afficher. `{ valeur: '' }` : aucune
    image ; `null` : fermée sans choix.
  - **Secrets** (`x-navinum.secret`) : l'éditeur les reçoit masqués `•••`. Un masque laissé tel quel garde la valeur
    enregistrée, au même chemin (rang dans une liste) : après avoir déplacé un élément, faites retaper son secret.
    Un éditeur qui doit **montrer** un secret (les zones des 7 différences, #412) le déclare :
    `"editeur": { "page": "editeur/index.html", "secrets": true }` ; il les reçoit alors en clair. Ils restent dans le
    navigateur de l'administrateur (admin → page de l'éditeur → admin → serveur), jamais chez un joueur. À réserver
    à ce besoin : sans la déclaration, rien ne change.
  - Erreur `EDITEUR_HORS_ADMIN` : page ouverte hors de l'admin, ou admin qui ne répond pas (10 s).
- **Exemple** : le modèle (`interactifs/modele/editeur/index.html`, `src/editeur/main.js`, opérations pures dans
  `src/logique/editeur.js`) : la liste des énigmes, à ordonner, compléter et reporter dans l'admin.
- **Exemple complet : les 7 différences (1.7.0, #412)**, `interactifs/sept-differences/src/editeur/` : scènes (images
  choisies dans la médiathèque, dimensions de référence lues sur l'image d'origine), zones posées, déplacées et
  redimensionnées à la souris, au doigt ou au clavier, contrôle de la scène, aperçu jouable (« Jouer cette scène », le
  composant `Scene` du jeu, vérifié dans la page, sans partie ni score). Logique pure dans `src/logique/editeur.js`.
  **Retours d'expérience** pour les éditeurs suivants :
  - réutilisez les composants et la logique du jeu (ici `Scene.jsx` et `viseur.js`) : l'aperçu ressemble au jeu sans
    rien dupliquer ; une seconde entrée Vite partage le code de React avec le jeu (un seul fichier commun) ;
  - l'iframe est `sandbox` **sans** `allow-modals` : `window.confirm` et `alert` ne s'ouvrent pas (ils rendent
    `false`) ; confirmez en deux temps (« Retirer » puis « Confirmer le retrait ») ;
  - glisser au doigt : `touch-action: none` sur la surface et `setPointerCapture`, sinon la page défile ;
  - une image de la configuration est un chemin relatif **au dossier du jeu** : depuis `editeur/index.html`,
    résolvez-la par `medias` (rendu par `lire()`) ou par rapport à `../` ;
  - grilles de cartes : `minmax(min(18rem, 100%), 1fr)` pour rester dans un écran étroit.
- **Mise en page** : la page s'affiche dans l'admin, sur ordinateur surtout (iframe de 75 % de la hauteur de
  l'écran) ; gardez-la utilisable au clavier (focus visible, annonces `aria-live` après chaque action).

### Aperçu du jeu à côté du formulaire de l'admin (`api.apercu`, 0.86.0, #580)

Une page du build que l'admin montre **à côté du formulaire généré**, avec les changements non enregistrés : le musée voit ce
qu'il règle, rendu par le jeu lui-même. À la différence de l'éditeur dédié, le formulaire reste : l'aperçu le suit, et peut y
reporter un réglage plus facile à faire sur l'image (des repères, un cadrage).

- **Déclaration**, à la racine du `configSchema` : `"x-navinum": { "apercu": { "page": "apercu.html", "onglets": ["textes"] } }`.
  `page` : mêmes règles que l'éditeur dédié. `onglets` (facultatif) : onglets du jeu qui montrent l'aperçu, ouvert d'avance dans
  le premier (sur un écran d'au moins 1 200 px), sur demande dans les autres ; absent : tous ceux du jeu. Déclaration fautive :
  import refusé. Page absente du build : l'onglet le dit. Dans la page des réglages d'une étape (#824), l'aperçu ne s'ouvre
  que sur demande, dans les pages des mêmes `onglets`, et suit la page réglée ; `champ` y est le réglage en cours de saisie.
- **Placez la page à côté de `index.html`** (`apercu.html`, seconde entrée Vite) : les images livrées gardent le même chemin.
- **Ce que fait la page** (`const api = new NavinumAPI()`, sans lancement ni joueur) :

  ```javascript
  await api.apercu.suivre(({ config, medias, champ, format, erreurs }) => dessiner(...)); // tout de suite, puis à chaque changement
  await api.apercu.changer('ecrans.2.reperes', [{ x: 10, y: 87 }]);                         // reporté dans le formulaire
  await api.apercu.aide('Cliquez sur l’image pour poser un repère.');                       // affiché par l'admin, sous l'aperçu
  ```

  - `config` : comme `ctx.config`, donc **sans les secrets**, images en adresse absolue. Elle peut être incomplète ou invalide
    pendant la saisie : relisez-la avec les mêmes fonctions sûres que le jeu, et **dites pourquoi** un écran ne se montre pas.
  - `champ` : champ en cours de saisie (`ecrans.2.titre`) : montrez l'écran qui le contient. `format` : `portrait`, `paysage`
    ou `ordinateur` ; l'`iframe` a déjà ces dimensions (375 × 812, 812 × 375, 1280 × 720), réduites à l'affichage. Vos règles
    CSS de taille s'appliquent ; `pointer: coarse` non : déduisez l'appareil de `format`.
  - `medias` : à donner à `api.texte.rendre(texte, { medias })` pour les images des textes mis en forme.
  - `changer()` : un champ des onglets de l'aperçu, jamais un secret ; le nouvel état revient par `suivre()`.
- **Règles** : ni partie, ni score, ni mémoire du joueur (`api.memoire`, `api.dejaVu`…) : un test de votre jeu peut le
  vérifier (`interactifs/worldtrip/tests/apercu.test.js`).
- **Exemple** : le tutoriel de WorldTrip (`apercu.html`, `src/apercu/`, logique pure dans `src/logique/apercu.js`), repères
  posés en cliquant. **Retours d'expérience** :
  - **ne prenez jamais le focus** (`focus()`, `autofocus`, mais aussi `dialog.showModal()` et `dialog.show()`) : le musée est
    en train d'écrire, sa frappe partirait dans l'aperçu. Un `<dialog>` se montre par son attribut `open` ; rendez le focus
    après un nouveau dessin seulement si la page l'avait (`document.hasFocus()`) ;
  - ne redessinez que si ce qui est affiché change, et pas pendant un glissement ;
  - ne suivez `champ` que lorsqu'il change : sinon l'aperçu quitte l'écran où le musée vient de passer ;
  - Playwright ne tient pas compte de l'échelle de l'`iframe` : calculez les coordonnées d'un clic dans vos essais.

### Ressources lourdes hors du build (`api.ressources`, 0.71.0, #485)

Un modèle 3D détaillé, un relief ou un long enregistrement dépasse les plafonds du build (10 Mo) et alourdirait pour
toujours l'historique du dépôt public. Il vit **hors Git** et Navinum le sert depuis un hôte réglable
(`RESSOURCES_URL`, voir `docs/projet/environnements.md`) ; le jeu ne connaît jamais cet hôte.

1. Rangez les fichiers dans `interactifs/<nom>/ressources/` (dossier ignoré par Git), par chemin logique :
   `ressources/modeles/vieux-port.glb`. Noms : lettres, chiffres, `/ . _ -`. Le fichier se régénère depuis des sources
   versionnées (script Blender, extrait de données) décrites dans le README du jeu.
2. Publiez : `bin/publier-ressources interactifs/<nom>` (en local : copie vers `public/ressources/<id>/`, servi par
   Navinum). Le script calcule le SHA-256 de chaque fichier, le publie sous `vieux-port-1a2b3c4d.glb` (empreinte :
   fichier immuable, cache d'un an, jamais de version périmée) et écrit la déclaration dans `public/navinum.json` du
   jeu et dans celui du build :

   ```json
   "configSchema": { "x-navinum": { "ressources": {
     "modeles/vieux-port.glb": { "fichier": "vieux-port-1a2b3c4d.glb", "taille": 5242880, "sha256": "…" }
   } } }
   ```

   Commitez les deux manifestes (pas les fichiers) et montez la `version`. Exception : un petit fichier que les tests
   lisent (terrains de WorldTrip, 1,3 Mo en tout, #794) est **aussi** dans Git, rouvert dans `.gitignore` ; un test
   vérifie qu'il est celui du manifeste. Sinon la CI ignore ces tests en silence. `--sec` affiche sans rien écrire ;
   `--cible <dossier>` copie ailleurs (serveur local d'un musée) ; `--cible r2` envoie au stockage objet
   (`docs/projet/environnements.md`).

   **Il faut tous les fichiers du manifeste dans `ressources/`** (#568) : s'il en manque un (dossier neuf, autre poste,
   fichier renommé), le script refuse, liste les fichiers absents et ne copie ni n'écrit rien, car un manifeste
   incomplet casse le jeu en production. Pour les récupérer, recopiez les fichiers publiés sous leur chemin logique,
   sans l'empreinte du nom (le script indique la copie locale de `public/ressources/<id>/` quand elle existe, sinon le
   nom à télécharger sous `<RESSOURCES_URL>/<id>/`) :
   `cp public/ressources/<id>/vieux-port-1a2b3c4d.glb interactifs/<nom>/ressources/modeles/vieux-port.glb` ; ou
   régénérez-les depuis leurs sources. Pour retirer volontairement une ressource : `--retirer-absents` (vérifiez
   d'abord la liste avec `--sec --retirer-absents`).
3. Dans le jeu, demandez l'adresse et laissez le moteur charger :

   ```javascript
   await api.configuration.charger();
   const adresse = api.ressources.url('modeles/vieux-port.glb');   // INTROUVABLE si le chemin n'est pas déclaré
   await BABYLON.SceneLoader.AppendAsync('', adresse, scene);
   ```

   Lancé par Navinum, l'adresse vient du contexte de lancement ; en mode autonome, du manifeste et de
   `window.APP_CONFIG.RESSOURCES_URL` (`/config.js`). La CSP du sous-domaine autorise `RESSOURCES_URL` en `connect-src`,
   `img-src` et `media-src`.
4. Vérifiez : `bin/console app:interactif:import public/interactifs/<id>/navinum.json --strict` échoue si une
   ressource est absente, de mauvaise taille ou refusée par CORS (sans `--strict` : avertissement). La page Santé de
   l'admin fait le même contrôle. La CI vérifie la forme de la déclaration, pas la présence des fichiers ; les
   plafonds de poids du build ne changent pas.

Les modèles, reliefs et JSON sont publiés avec leurs versions compressées (`.br`, `.zst`, #622) : rien à faire dans le jeu,
le navigateur reçoit la plus petite qu'il accepte. Un fichier compressé arrive toujours sans taille connue
(`lengthComputable` faux) : une barre de chargement avance alors d'un pas par fichier.

Un fichier modifié prend un nouveau nom ; l'ancien reste publié : revenir à l'ancien manifeste suffit à revenir en
arrière.

Retour d'expérience (WorldTrip, Marseille, #487) :

- **Fichier binaire qui n'est pas un modèle** (relief, obstacles) : chargez-le aussi par le moteur, jamais par
  `fetch` (interdit) : `await Tools.LoadFileAsync(api.ressources.url('terrains/q1.bin'), true)` (Babylon.js) rend un
  `ArrayBuffer`, lu ensuite par une fonction testée sans moteur (`lireTerrain()` de `interactifs/worldtrip`).
- **Alléger un modèle sans wasm** (la CSP interdit le décodeur Draco et meshopt) : `KHR_mesh_quantization`
  (positions en 16 bits, normales et couleurs en 8 bits ; environ deux fois moins lourd) et importez l'extension du
  chargeur (`@babylonjs/loaders/glTF/2.0/Extensions/KHR_mesh_quantization`). Exemple réutilisable :
  `interactifs/worldtrip/outils/blender/quantifier.py`. Gardez la même échelle sur les trois axes : glTF multiplie les normales par
  l'inverse de l'échelle, et un maillage étroit serait mal éclairé (#683). Les `.glb` sont en plus compressés au transfert (gzip, zstd).
- **Une seconde ville par la même chaîne** (Bordeaux, #551) : ce qui change d'une ville à l'autre est une donnée
  (`outils/ign/villes.py`, `quartiers.json`, `1880.json`), jamais une condition dans les scripts. Filet de sécurité :
  la première ville, reconstruite après chaque changement, doit redonner **les mêmes octets** (graine fixe, export
  déterministe). Un fleuve à quais hauts, un pont praticable et une ville trop grande pour être montrée entière ont
  demandé trois ajouts, décrits dans `interactifs/worldtrip/outils/README.md`. Une scène inachevée porte
  `"enPreparation": true` dans son plan : elle s'ouvre par `?scene=<id>` et n'est pas proposée dans l'admin.
- **Un sujet grave dans un jeu gai** (La Rochelle, #724 : la traite) : prévoyez un ton par contenu (`ton: sobre`), lu par tout ce qui réagit seul
  (compagnon, gestes, fin), et relisez la mission jouée en entier : une phrase générique y arrive souvent par un chemin oublié.
- **Une rivière qui n'existe plus** (Nantes, #659) : les données d'aujourd'hui ne l'ont pas, une carte ancienne la montre avec des
  dizaines de mètres de décalage. Calez-la sur des angles de façades encore debout, annoncez l'écart mesuré, et gardez une île comme une
  règle du fichier de retouches. Méthode : `interactifs/worldtrip/outils/README.md`.
- **Deux plans d'eau à des hauteurs différentes** (La Rochelle, #717 : port à marée basse, bassin plein) : un miroir (`MirrorTexture`) ne vaut que
  pour une hauteur, et chacun redessine la scène. Gardez-en un seul, posé sur l'eau proche de la caméra ; l'autre reflète seulement le ciel. Côté
  marche, donnez au relief la même valeur sous toutes les eaux : aucune règle de plus dans le jeu.
- **Une ville au bord de la mer** (#717) : quand la vue porte à 1 800 m, dessinez l'eau et les terres au-delà de la brume, et vérifiez par un test
  qu'aucune direction ne tombe dans le vide.
- **Vérifier qu'on ne marche pas sur l'eau** (WorldTrip, Paris, #750) : regarder la carte ne suffit pas. Un test qui avance de mètre en mètre depuis chaque
  départ, partout où le personnage peut aller, a trouvé deux trous invisibles dans un mur de quai. Il tient en vingt lignes (`tests/paris.test.js`).
- **Une ville entourée de collines** (WorldTrip, Lyon, #859) : un aplat autour de la scène suffit en plaine, pas ici. Un relief large (un point tous les 50 m, 30 Ko de données), sans
  texture ni obstacle et coupé en secteurs, donne l'horizon pour quelques milliers de triangles.
- **Une ville serrée : ne dessinez pas les murs mitoyens** (WorldTrip, Lyon, #860) : deux maisons collées cachent leur mur commun. Seul le haut du mur, au-dessus d'un voisin plus bas, se
  dessine, en pignon uni. Tolérance de 15 cm : plus large, des fentes s'ouvrent entre les maisons.
- **Une façade, une texture** (WorldTrip, Paris, #751) : boutiques, étages et comble dans une seule image, étirée à la hauteur de l'immeuble. Un quadrilatère
  par mur et par bande suffit, et chaque morceau de ville coûte un appel de rendu de moins qu'avec une matière par étage.
- **Un détail dont dépend une question se vérifie depuis la place du joueur** (WorldTrip, Paris, #752) : les 28 rois de Notre-Dame sont comptés par un test, puis
  regardés à l'écran du téléphone depuis l'endroit où la question est posée. Les voir dans Blender ne prouve rien.
- **Une façade large ne tient pas dans un téléphone debout** (WorldTrip, Lyon, #861) : un palais de 75 m demande plus de 150 m de recul. Calculez-le dans un test (largeur, champ de la caméra)
  avant de choisir d'où la question se pose, puis comptez à l'écran.
- **Un décor lointain se règle depuis la place du joueur** (WorldTrip, Lyon, #862) : une statue de 6 m à 740 m tient dans une dizaine de pixels, et une église ou les maisons du quai
  peuvent la cacher. Calculez la ligne de vue dans un test, et donnez aux pièces fines au moins la taille d'un pixel (70 cm ici).
- **Une vitre à 5 cm du mur clignote** (WorldTrip, Lyon, #863) : à 50 m, un téléphone ne sépare plus deux surfaces si proches et mélange la vitre et la pierre. Écartez-les d'au moins
  10 cm (vitre à 24 cm), et faites les croisillons de 18 cm au moins. Le rendu de Blender ne montre pas ce défaut : regardez dans le jeu, au cran le plus bas.
- **Des milliers de petites lumières sans une lampe** (WorldTrip, Lyon, #865) : une matière qui ignore le soleil et un halo transparent suffisent. Ne mettez pas les objets dans les modèles :
  écrivez leurs places dans un fichier, et posez des copies des plus proches. Choisissez-les **devant la caméra** : triées par distance seule, la moitié sont dans le dos du joueur.
- **Un monument haut se regarde de loin** (Paris, #753) : à 14 m d'une tour de 47 m, l'en-tête et le bloc « À faire » cachent son horloge. Placez le point de vue à deux
  fois la hauteur du détail à voir, au moins, et vérifiez-le sur téléphone, debout et couché, bloc déplié.
- **Un décor qui entoure la scène se coupe en secteurs** (même ville, #754) : en un seul objet, il touche toujours le champ de la caméra et se dessine en entier, même
  dans le dos du joueur. Seize secteurs ont rendu 17 000 triangles à la pire vue.
- **Deux surfaces presque collées se mélangent de loin** (même ville, #755) : une vitre à 2 cm de son cadre est nette à 10 m et en lambeaux à 50 m. Laissez 10 cm entre deux
  plans parallèles, et regardez chaque façade de près **et** de loin.
- **Un véhicule qui passe sous un pont : pensez à la caméra** (même ville, #756) : elle suit à 13 m derrière et 5 m plus haut. Si le pont est un bloc plein pour elle, elle saute sur le
  joueur à chaque arche. Décrivez l'ouverture, puis calculez la caméra tout le long du trajet, sans navigateur : une gêne se voit en une seconde.
- **Calculer les trajets avant de modeler** (même ville) : longueur, durée et retours sur ses pas se mesurent dès que le terrain existe
  (`outils/ign/trajets.mjs`), quand déplacer un personnage ne coûte encore rien.
- **Un monument beau de près sans image de plus** (La Rochelle, #719) : modelez ce qui porte une ombre (baies creusées, corbeaux, cordon), laissez les
  joints à une petite texture répétée, et cachez la répétition par une patine dans la couleur des sommets. 8 300 triangles et 0,65 Mo pour une tour de 37 m.
- **Un passage sous un bâtiment** (La Rochelle, #720) : des obstacles pour les piles ne suffisent pas. Si le joueur relève la caméra, elle entre dans la
  voûte. Donnez-lui un obstacle suspendu, plus haut qu'une tête, et essayez douze directions et plusieurs inclinaisons au milieu du passage.
  Sous une galerie (#721), dessinez aussi le dos des murs : la caméra monte plus haut que les chapiteaux.
- **Reconstituer un état ancien** (Bordeaux en 1880, #552) : gardez les données d'aujourd'hui intactes et écrivez chaque
  écart dans un fichier de règles, avec sa raison et sa source ; ce qui n'est pas trouvé porte `provisoire`, et un test
  l'exige. Un relevé d'altitude mêle l'eau et la terre au bord d'un fleuve : vérifiez que le haut du quai est régulier et
  qu'aucun point à terre n'est au niveau de l'eau (on verrait l'eau par le trou).
- **Occlusion cuite et faces recto verso** (#584) : l'envers d'une face doublée, enfermé, devient très sombre et se dispute l'affichage avec
  l'endroit (taches). Un volume fermé n'a besoin que de faces tournées vers le dehors ; un toit débordant, d'un dessous un peu plus bas.
- **Texture calculée à répéter (Babylon.js, #584)** : une `RawTexture` est **bornée** par défaut (`CLAMP_ADDRESSMODE`), alors qu'une `Texture`
  chargée d'un fichier se répète. Hors du premier motif, elle étire ses pixels du bord : surface lisse et traits droits, sans aucune
  erreur. Réglez toujours `wrapU` et `wrapV`. Le montage d'une scène se teste dans Node avec `NullEngine` (modèle :
  `interactifs/worldtrip/tests/eau-scene.test.js`).
- **Petit objet détaillé sans ressource à télécharger** (ferry-boat, #729) : calculez ses formes dans un module sans moteur 3D, qui rend positions,
  normales et couleurs par sommet. Tout tient en un ou deux maillages, donc un ou deux appels de dessin, et Node vérifie l'encombrement, les places
  libres et le sens des faces. Une seule carte de bois calculée, un joint au bord de chaque planche, suffit pour la coque, le pont et les bancs.
- **Animal ou roue sans squelette** (chevaux de WorldTrip, #730) : un corps et deux morceaux par jambe, posés à chaque image. Partez du **pied** : posé, il recule
  d'autant que le véhicule avance, puis deux os rejoignent la hanche. Il ne glisse jamais, à n'importe quelle vitesse, et la pose se teste dans Node.
  Des instances et `addLODLevel()` donnent une version simple au loin ; en Babylon.js, l'instance choisit la sienne selon sa distance.
- **Monuments faits à la main** (#490, #553, #554) : un script Python par monument, sans dépendance à Blender pour les formes ; un
  atelier factice suffit alors à tester sans Blender faces, hauteurs, nombre de colonnes et budget de triangles
  (`interactifs/worldtrip/tests/bordeaux.test.js`). Fenêtres, balcons et balustrades en texture, saillies seulement en
  volume. Une texture multiplie la couleur des sommets et l'assombrit : gardez son fond presque blanc, sinon la pierre
  texturée jure avec les pièces unies voisines. Un monument étendu est rangé case par case (`reparti`), sinon il
  s'affiche et disparaît d'un bloc.
- **Peupler une grande ville** (#558) : répartissez les figurants partout, comme des fonctions du temps, et n'affichez que les
  plus proches de la caméra, avec un plafond par cran de qualité. Une copie d'un maillage aux couleurs portées par les sommets
  (`createInstance`) coûte un appel de dessin par forme, pas par véhicule. Un personnage qui ne bouge pas (voyageur assis,
  cocher) n'a besoin ni de squelette ni d'animation : posez ses os une fois, lisez les sommets (`getPositionData(true)`), puis
  fusionnez. Vérifiez les tours complets sur les vrais terrains dans un test : obstacles, rails, arrêts, départ du joueur.
  Exemples : `interactifs/worldtrip/src/scene/figurants.js`, `circulation.js` et `postes.js`.
- **Figez les matières qui ne changent plus** (#666, `material.freeze()`) : sinon Babylon.js les revérifie toutes à chaque image, jusqu'à 4 ms de
  processeur avec une foule. Dégelez-les le temps d'une image à chaque changement de réglage (ombres, lumière). Pour trouver ce
  genre de coût, un profil de Chrome (`Profiler` du protocole DevTools) vaut mieux que masquer les objets un par un.
- **Une brume trop présente** (#593) : allongez d'abord la distance d'affichage, c'est souvent moins cher qu'on ne croit si le lointain est
  en version allégée ; mesurez avant de renoncer. Faites commencer la brume à la moitié de cette distance. Bornez à part ce qui redessine
  la scène (miroir de l'eau, occlusion à l'écran) : ces effets n'ont pas besoin de voir aussi loin, et ce gain peut payer toute
  la vue. Comparez l'ancienne et la nouvelle version en alternance, sans rien d'autre en marche sur la machine.
- **Un clocher plus loin que la portée de vue** (#554) : ne repoussez pas la brume pour lui, toute la ville serait dessinée.
  Exportez sa version allégée dans un petit modèle à part et rapprochez-la de la caméra par une homothétie de centre la
  caméra (`silhouette()` de `interactifs/worldtrip/src/logique/lointain.js`), à la distance même où elle remplace le vrai
  monument : la brume du moteur la voile alors comme lui, à toute heure du jour. Une tranche de profondeur (`gl.depthRange`)
  la remet derrière les maisons qu'elle a dépassées en se rapprochant ; pas `zOffsetUnits`, dont l'unité change avec la
  carte graphique.
- **Un véhicule qui suit un trajet** (#492, #555) : calculez sa position à partir de l'heure de départ (`positionBateau()`
  de `interactifs/worldtrip/src/logique/ferry.js`), jamais image par image ; tous les joueurs voient alors la même chose
  avec trois nombres dans l'état partagé (départ, fin, arrêt visé), et raccourcir le trajet ne le fait pas sauter. Posez-le
  sur le relief par ses deux essieux (altitude et pente), et vérifiez par un test que son gabarit ne touche rien sur les
  vrais terrains, dans les deux sens. À l'arrêt, c'est un obstacle ; en route, non.
  Dessinez aussi son tracé et ses arrêts sur la carte, à partir des mêmes données (#556).
- **Des lieux où poser le joueur** (#492, #556) : vérifiez chaque point d'arrivée par un test sur les vrais terrains, eau
  comprise, et pas seulement sur l'image de la carte : un lieu « au bord du quai » tombe facilement dans le fleuve.
- **Noms historiques** (#556) : à côté de chaque nom, gardez sa source, ou l'absence de source ; un test refuse un nom changé
  sans source et une voie oubliée. La liste à faire valider se lit alors dans les données.
- **Découpez une grande scène** en morceaux chargés à la demande (un modèle et un terrain par quartier) plutôt qu'un
  seul fichier : premier chargement plus court, et un morceau modifié ne change que son fichier publié. Montrez en
  détail le morceau du joueur et ses voisins, les autres en version allégée ; chargez une version en arrière-plan,
  compilez ses matières (`material.forceCompilationAsync(mesh)`) avant de la montrer et gardez l'ancienne à l'écran
  jusque-là : la bascule ne fige pas l'image. Compilez-les quelques-unes par image. Les morceaux éloignés peuvent passer en détail eux aussi, un
  par un, une fois le joueur entré ; c'est la première chose à retirer si l'image ralentit (#683). Sur téléphone, découpez les
  deux versions sur la même grille et choisissez carreau par carreau, les plus proches d'abord, jusqu'à un budget de triangles et d'appels de dessin
  valable dans toutes les directions : rien ne change quand la caméra tourne (#715, `src/logique/dalles.js`). Ne chargez rien de plus si
  `navigator.deviceMemory` est faible, si `navigator.connection.saveData` est vrai ou si la connexion est lente (exemple : `src/logique/quartiers.js` et `src/scene/monde.js` de
  `interactifs/worldtrip`, #488).
- **Des milliers d'obstacles** (#488) : rangez-les dans une grille (cases de quelques mètres) et ne testez, à chaque
  pas, que ceux des cases voisines ; bornez aussi la recherche de chemin à une fenêtre autour du départ et de la
  cible (exemple : `src/logique/grille.js` et `chemin()` de `interactifs/worldtrip`). Testez que la grille donne le
  même résultat que le parcours de toute la liste.
- **Un calcul long ne se fait pas dans une image** (#731) : une recherche de chemin à travers une ville figeait WorldTrip plusieurs secondes sur un processeur de
  téléphone. Écrivez-la en fonction génératrice, avancez-la quelques millisecondes par image (`chercherChemin()` et `poursuivre()` de `src/logique/trajet.js`), et
  n'essayez pas de nouveau à chaque image ce qui vient d'échouer. Pour trouver la cause d'un à-coup, ralentissez le processeur 4 fois et enregistrez le profil
  des images de plus de 50 ms : la moyenne d'images par seconde ne le montre pas.
- **Un seul chemin pour tout ce qui guide** (WorldTrip, #792) : une flèche et un personnage qui montrent la route se contredisent si chacun garde le sien, dès que le
  joueur s'en écarte. Celui qui n'avance plus sur son chemin doit lire celui de la flèche, pas une copie prise au départ. Testez avec un joueur qui part par le
  travers ou à l'opposé : `tests/lou-fleche.test.js` de `interactifs/worldtrip`.
- **Tester le guidage avec un joueur imparfait** (WorldTrip, #828) : un test qui suit la flèche au degré près ne voit pas un chevron qui trompe. Faites partir le joueur d'un peu
  partout, laissez-le aller droit sur ce qu'il voit, avec un léger écart, un temps de réaction et la caméra de côté, à toutes les allures (`tests/aide-imparfait.js`).
- **Deux indications ne se contredisent jamais à l'écran** (WorldTrip, #828) : une annonce en avance (le virage d'après) attend que la boussole ne montre plus l'autre côté. Et une phrase
  juste quand elle est dite devient fausse en 2 s de course : une bulle qui dit un côté s'efface dès qu'il change (`src/logique/bulle-cote.js`).
- **Cacher l'interface pendant une séquence** (WorldTrip, #828) : `visibility: hidden` (ni doigt, ni focus), sauf les zones `aria-live`, puis un fondu d'opacité seule. Le toucher qui
  passe la séquence ne doit pas appuyer sur le bouton qui réapparaît dessous : `pointer-events: none` le temps que le doigt se lève.
- **Proposer un raccourci : comparer de vrais chemins** (WorldTrip, #830) : à vol d'oiseau, un ferry-boat qui évite le tour d'un port ne semble rien gagner. Décidez vite à vol d'oiseau, puis avec le
  chemin du guide ; mesurez en fond, un peu à chaque image, et dites « environ » tant que ce n'est pas fini. Dans les tests, posez aussi les personnages : ils sont des obstacles, et
  un chemin qui doit s'en approcher trop près n'existe pas.
- **Ce qu'un personnage ne peut pas savoir** (WorldTrip, #828) : une date d'après son époque va dans un « Le savais-tu ? » sous son dialogue (champ facultatif `saviez`), pas dans sa bouche.
- **Hauteurs des obstacles sur un relief** (#523) : décidez si elles se comptent depuis le sol ou en altitude, et
  tenez-vous-y partout. Un étal haut de 2,3 m « depuis le sol », comparé tel quel à l'altitude de la caméra, reste sous
  terre dès que le sol monte : la caméra le traverse. Dans WorldTrip, les obstacles posés (bas à 0) sont relevés du sol
  une fois pour la caméra (`obstaclesPourCamera()`, `src/logique/camera.js`) ; testez-le sur un sol en hauteur.
- **Caméra à la 3e personne près des obstacles** (WorldTrip 0.70.1 et 0.70.2, `src/logique/camera.js`) : l'obstacle qui arrête le
  personnage n'est pas toujours celui qui doit arrêter la caméra.
  - Un **petit objet** (poteau, pile, étal) ne la rapproche pas ; elle passe au-dessus si elle devait finir dedans.
  - Un **toit en pente** (tente) a sa vraie forme, pas un bloc droit : sinon, un mur invisible à son bord.
  - Un **mur** la fait d'abord monter un peu, le regard relevé vers les lieux, puis se rapprocher en ~0,2 s, jamais en une image.
  - **Une caméra qui tourne seule change le sens des commandes** (« droite » dépend d'où elle regarde) : gardez le cap de la touche
    tenue, sinon le personnage court en rond (`src/logique/drone.js`). Et si le joueur la tourne, elle lui obéit.
  - **Un mouvement de caméra d'ambiance** (tour d'arrivée, #670) s'ajoute au réglage du joueur au lieu de le remplacer : un geste le passe
    à tout moment, sans saut ni direction fausse. Il attend que la scène soit visible et disparaît en mouvements réduits.
  - **Montrer le décor, pas le sol** (WorldTrip 0.110.0, #713) : une caméra qui vise le personnage de haut coupe les toits. Relevez son regard sans la
    déplacer : le personnage descend dans l'image. Testez les deux bords : haut de l'image à 15° au moins au-dessus de l'horizon, pieds visibles,
    debout et couché. Un compagnon qui suit *derrière* le joueur sort alors de l'écran : faites-le marcher à côté,
    et s'écarter quand la caméra tourne et que le joueur le cache.
  - **Rue étroite** (WorldTrip 0.142.0, #810, `src/logique/cadre.js`) : monter au-dessus du joueur fait des allers-retours à chaque porte. Restez bas et
    laissez les murs rapprocher la caméra ; mesurez la largeur de la rue autour du joueur, pas le long du regard, sinon le réglage change en tournant.
  - **Lever les yeux** : quand la caméra est au plus bas, continuez le geste en relevant le regard seul. Et dézoomer ne change pas l'angle choisi.
  - **À tester en jeu** : buter contre chaque sorte d'objet, le longer, tourner la caméra autour. Une course en ligne droite ne montre
    presque rien ; rejouer la caméra hors du jeu, avec des virages, sur les vrais obstacles désigne vite les fautifs.
- **Dire « à gauche » ou « à droite »** (WorldTrip, #675) : le côté se compte depuis la **caméra**, pas depuis le personnage, et se teste avec
  la fonction qui traduit le joystick. Attendez une réponse stable avant de l'afficher, et gardez-la un moment (0,7 s) : elle clignoterait.
- **Guider par le chemin qu'on marche, pas à vol d'oiseau** (WorldTrip, #779) : flèche, mètres, annonces de virage et phrases du compagnon lisent **le même**
  chemin, sinon ils se contredisent devant un bassin. Cherchez-le en plusieurs images (4 ms chacune), refaites-le seulement quand le joueur le quitte ou que
  la scène change, et gardez l'ancien en attendant. Un grand tableau rempli d'un coup (`fill()`) fige une image à lui seul : partez de zéros. Un test
  marche tous les trajets de tous les niveaux et vérifie qu'on n'entend jamais « on s'éloigne » en suivant la flèche.
- **Les XP sont déjà dans l'en-tête commun** (WorldTrip, #780) : le total et chaque gain y sont montrés et lus. Un compteur d'XP dans le jeu fait double emploi.
- **Un bouton d'action court, le nom sur l'objet** (WorldTrip, #780) : sous le pouce, un rond avec un symbole et un verbe ; le nom au-dessus de ce qu'on
  touche, et le nom complet dans `aria-label`, qui commence par le verbe affiché.
- **Donner un fond à ses `<dialog>`** (WorldTrip, #710) : sans `background`, le navigateur met le sien, noir ou blanc, hors du thème. Une seule
  fonction ouvre toutes les fenêtres, une seule règle CSS les habille, et un test le vérifie. Volet collé en bas avec un champ de saisie : le
  clavier du téléphone le couvre, le remonter avec `visualViewport`.
- **Enchaîner dans la même fenêtre** (WorldTrip, #712) : remplacez le contenu du `<dialog>` au lieu de le fermer et de le rouvrir. Mettez le
  focus au titre, annoncez le nouveau contenu, et ignorez les touchers pendant une demi-seconde : un double toucher répondrait à la question
  suivante. Un script de test doit attendre ce délai.
- **Un menu qui ne coupe pas le jeu** (WorldTrip, #709) : une bulle près de son bouton, pas un `<dialog>` modal. Elle se ferme en touchant
  ailleurs, avec Échap ou en rappuyant. Gardez l'ordre de la liste tant qu'elle est ouverte (rien ne bouge sous le doigt), retirez ce qui n'existe
  plus, et ne donnez le focus à ses choix que si elle est ouverte au clavier.
- **Accélérer une animation commune** (WorldTrip, #676) : écrivez une seule fois dans l'état partagé quand elle commence et quand elle finit, à
  `api.horloge` ; chacun calcule le reste. Une coupure de réseau ne laisse alors personne en route.
- **Couper les sons** : un bouton visible, pas seulement un réglage du menu. Rendez le son muet (`muted`) au lieu de ne pas le jouer : il se
  coupe et se remet en cours de lecture. Donnez une autre icône au bouton des messages vocaux.
- **Un décor tiré au sort par un script doit connaître les trajets du jeu** (#516) : le ferry-boat de WorldTrip
  traversait un voilier posé au hasard. Faites lire au script le plan de la scène (routes, points d'intérêt), laissez
  la place vide sans changer les tirages suivants, et écrivez les emprises posées dans un petit fichier versionné que
  les tests confrontent aux trajets : le test tourne en CI, sans les ressources lourdes (exemple :
  `outils/ign/bateaux.json` et `tests/ferry.test.js` de `interactifs/worldtrip`).

## Le manifeste (`public/navinum.json`)

- `id` (UUID, le même dans tous les environnements), `libelle`, `version`, `editeur`, `description`, `pointEntree`.
  **Montez la `version`** quand vous ajoutez des règles de gamification : au réimport, seules les règles d'une nouvelle
  version sont ajoutées à un interactif déjà installé (celles réglées dans l'admin ne sont jamais modifiées).
  **Un jeu n'a qu'un numéro de version** : Navinum ne lit que celui du manifeste, et `package.json` et
  `package-lock.json` portent le même (#569). Montez-les ensemble : la version dans `public/navinum.json`, puis
  `npm version <version> --no-git-tag-version` dans le dossier du jeu (met à jour les deux autres fichiers), puis
  `npm run build`. `bin/verifier-pr.sh` refuse un écart.
- `events` : les événements que le jeu envoie (`type`, `description` du payload).
- `configSchema` : JSON Schema des réglages, éditables dans l'admin (par interactif et par placement dans un parcours).
  Les valeurs par défaut sont publiques.
- **`title` obligatoire pour chaque champ** (#225) : c'est le nom que le musée voit dans le formulaire de l'admin et
  dans les messages d'erreur (« « Rayon de la zone » (Scène 1 › Différence 3) : un nombre entier attendu. »). Donnez
  aussi un `title` aux éléments d'une liste (`items`, ex. « Scène ») pour les numéroter, et une `description` dès
  que le champ n'est pas évident (unité, exemple). Un champ sans `title` est signalé à l'import (commande et admin,
  sans bloquer) ; un test refuse un manifeste livré qui en a (`ManifesteTitresTest`).
- **Ce que Navinum valide** (`App\Service\ConfigSchema`, à l'enregistrement dans l'admin, aux jeux de données et aux
  règles de gamification) : **tout JSON Schema draft-07** (#19 ; draft-04 à 07 selon `$schema`) : `type`,
  `properties`, `required`, `items`, `enum`, `const`, bornes, longueurs, `pattern`, `oneOf`/`anyOf`/`allOf`/`not`,
  `additionalProperties`, `uniqueItems`, `multipleOf`, `$ref` vers `#/definitions/…`, plus les images de la médiathèque
  (`"format": "navinum-media"`). Erreurs en français, champ nommé par son `title`. **Refusé à l'import** : une `$ref`
  externe, introuvable ou en boucle, une version de JSON Schema autre que 4 à 7, une option `x-navinum` de champ, un
  texte mis en forme ou une image là où ils ne seraient pas lus
  ([Où déclarer les options d'un champ](#où-déclarer-les-options-dun-champ-589)).
  **Champ non déclaré** (#567) : refusé dans l'admin et les jeux de données, même sans `additionalProperties: false` ;
  pour accepter des clés libres dans un objet, déclarer `additionalProperties` (`true` ou un schéma). Un champ que vous
  retirez du manifeste disparaît de la configuration du musée à son prochain enregistrement (l'admin prévient) ;
  d'ici là, le jeu peut encore le recevoir.
  Les textes mis en forme (`"format": "navinum-texte"`, #578) sont en plus **nettoyés**, voir
  [Textes mis en forme](#textes-mis-en-forme-apitexte-0850-578).
  **Non vérifiés** : les autres `format` (`textarea`, `color`… sont des indications pour le formulaire) et les mots-clés inconnus
  (ignorés, comme `x-navinum` pour la validation). Le jeu reçoit donc une configuration conforme à son schéma ; il
  relit quand même prudemment ce que le schéma laisse libre.
- **Pas d'image de la médiathèque dans un `oneOf` (#387, #594)** : un champ `navinum-media` se déclare aux mêmes endroits
  que les options `x-navinum` ([Où déclarer les options d'un champ](#où-déclarer-les-options-dun-champ-589)), `$ref` et
  `additionalProperties` compris. Ailleurs (`oneOf`, `anyOf`, `if`…), l'import est refusé : l'image ne serait ni
  vérifiée, ni changée en adresse absolue pour le jeu, ni protégée à la suppression. Gardez ces champs hors des `oneOf`.
  Exemple : WorldTrip, dont les emplacements de toutes les scènes forment une seule liste (`enum` de valeurs
  `scène/emplacement`, libellés « Le marché · derrière l'étal aux poissons ») plutôt qu'un `oneOf` par scène ; le jeu ignore un emplacement d'une autre scène.
- **Formulaire de l'admin** (json-editor 2.15) : une liste `enum` s'affiche avec les libellés de
  `"options": { "enum_titles": [ … ] }` (la configuration garde les valeurs) ; un `oneOf` devient un menu qui choisit
  la forme par son `title`. Côté serveur, une erreur dans un `oneOf` donne un seul message général (« doit
  correspondre à une seule des formes permises »), sans le champ fautif.
- **Onglets du formulaire de l'admin (`x-navinum.ui.onglets`, #410)** : le formulaire de configuration (d'un
  interactif comme d'une étape) est découpé en onglets : **Général** (réglages communs, voir ci-dessous), puis les
  onglets du jeu, puis **Configuration complète** (le JSON entier). Chaque onglet a deux vues : le formulaire, et le
  JSON de ses seuls champs (« Vérifier », « Appliquer » ; une clé d'un autre onglet est refusée). Le jeu déclare ses
  onglets à la racine du `configSchema` :

  ```json
  "x-navinum": { "ui": { "onglets": [
    { "id": "partie", "titre": "Partie", "champs": ["mode", "duree", "nbEnigmes"] },
    { "id": "contenu", "titre": "Énigmes", "champs": ["enigmes"] }
  ] } }
  ```

  Règles : un onglet regroupe des **champs de premier niveau entiers** (pas `enigmes.0.solution`) ; **chaque champ du
  jeu est dans un seul onglet**, et dans un onglet (un champ oublié est une erreur) ; des champs liés par une règle de
  la racine du schéma (`if`/`then`/`else`, `oneOf`, `anyOf`, `allOf`, `not`, `dependencies`, `dependentRequired`,
  `dependentSchemas`) vont dans le **même onglet** ; `id` en minuscules, chiffres et tirets, différent de `general`,
  `editeur` et `complet` (réservés) ; un réglage commun n'est jamais listé (il est dans Général). **Sans
  déclaration, un seul onglet « Jeu »** avec tous les champs du jeu. L'import (`app:interactif:import`, admin)
  **refuse** une déclaration fautive, et un test garde-fou vérifie les manifestes livrés
  (`tests/Unit/Service/OngletsConfigurationTest.php`). Les autres indications de la racine sont ignorées. Les
  clés restent au même niveau de la configuration : les onglets ne changent rien à ce que le jeu reçoit. Une épreuve
  peut lire un champ d'un autre onglet (`nombre: "/nbQuestions"`) : le serveur valide le tout, et l'erreur sur ce
  champ nomme l'onglet de la liste qui le lit. Exemples : le modèle, le quiz, WorldTrip.
- **Indications d'affichage d'un champ (`x-navinum.ui` sur un champ, #465)** : elles ne changent que le formulaire
  de l'admin, ni la validation ni ce que reçoit le jeu ; une valeur mal formée est ignorée.

  ```json
  "questions": { "type": "array", "title": "Questions",
    "x-navinum": { "ui": { "replie": "texte", "ordre": 1, "aide": "Une question par élément, dans l’ordre du jeu." } },
    "items": { "type": "object", "title": "Question", "properties": { "texte": { "type": "string" } } } }
  ```

  - `replie` (sur une liste) : éléments repliés, chacun résumé par « Question 3 · <valeur de `texte`> » ; `true` :
    le numéro seul. Le nom du champ résumé : lettres, chiffres, `_`. Utile dès qu'une liste dépasse quelques éléments.
  - `ordre` (entier) : place du champ parmi ses voisins (les plus petits d'abord).
  - `aide` (texte) : affichée sous le champ à la place de `description` (qui reste la doc du schéma).

  La nouvelle page « Réglages d'un jeu » (#822) lit aussi, toutes facultatives (sans elles, la page marche) :

  - `avance` (`true`) : réglage rarement utile, replié sous « Autres réglages ». Un champ `id` avec un `pattern` et un champ facultatif
    encore vide le sont déjà.
  - `resume` (`true`) : valeur montrée sous le nom de son élément, dans la liste (jamais celle d'un secret). Un élément est nommé par
    `replie`, sinon par `x-navinum.titre` de la liste, sinon par son premier texte.
  - `designe` (nom d'une liste voisine) : le champ garde le **rang** d'un élément de cette liste (la bonne réponse) ; l'admin choisit
    l'élément par son texte. `depart` : rang du premier, `0` (par défaut) ou `1`. Liste de textes, ou de petits objets : la réponse se
    coche à côté de chacun (#823) ; plusieurs si le champ est lui-même une liste de rangs. Le rang suit l'élément déplacé ; élément
    supprimé : le champ redevient absent, à choisir (mets-le dans `required`).
  - `images` (sur un `enum`) : l'image de chaque choix, un chemin du dossier du jeu avec `{valeur}`. L'admin choisit en vignettes.

  Sans indication (#823) : un `enum` de plus de 14 valeurs s'ouvre avec une recherche, et `options.enum_titles` écrit « Groupe · nom »
  range les choix par groupe ; un élément ajouté part des `default` du schéma, sinon de valeurs vides, et son `id` est proposé.

  ```json
  "correcte": { "type": "integer", "enum": [0, 1, 2, 3], "x-navinum": { "ui": { "designe": "reponses" } } },
  "visage":   { "type": "string", "enum": ["marin", "peintre"], "x-navinum": { "ui": { "images": "portraits/{valeur}.webp" } } }
  ```

  Une de ces quatre indications mal écrite est signalée à l'import (avertissement), jamais bloquante. Exemples : le quiz, 7 différences.

  L'admin a aussi une **recherche** (titre, nom, aide d'un champ, texte des éléments ; jamais un secret) qui ouvre le
  bon onglet, un **export et un import JSON** de la configuration complète, et une **vignette** pour chaque image
  (`format: navinum-media`, choisie dans la médiathèque ou parmi les images livrées) : rien à déclarer pour cela.

- **Éditeur du jeu (`x-navinum.editeur`, #411)** : `{ "page": "editeur/index.html" }`, page livrée dans le build et
  ouverte par l'admin dans l'onglet « Éditeur du jeu » (voir « Éditeur du jeu dans l'admin »). `editeur` est réservé
  comme identifiant d'onglet.
- **Aperçu du jeu (`x-navinum.apercu`, #580)** : `{ "page": "apercu.html", "onglets": ["textes"] }`, page du build montrée à côté
  du formulaire (voir « Aperçu du jeu à côté du formulaire de l'admin »).
- **Réglages communs et noms réservés (onglet Général, #410)** : Navinum fournit lui-même, avec un titre et une aide
  écrits une fois, les réglages que lit le socle ; **un jeu n'a plus à les déclarer** (sauf `modeBorne`, voir ci-dessous). S'il les déclare encore, sa
  déclaration l'emporte (bornes, titre) et le champ reste dans Général. Ces noms sont réservés : ne les employez pas
  pour autre chose.
  - `joueursMax` (si `x-navinum.joueurs` est déclaré) : joueurs au plus dans une partie, entre `min` et `max` de la
    déclaration ; ne peut que réduire les places (voir « Places d'une partie »).
  - le champ du bot, nommé par `x-navinum.bot.champ` (`niveauBot` par défaut, si `x-navinum.bot` est déclaré) : niveau
    du bot, parmi `niveaux`, défaut `defaut`.
  - les deux champs des niveaux de difficulté, nommés par `x-navinum.difficultes.champs` (`niveauxProposes` et
    `niveauParDefaut` par défaut, #570), si `x-navinum.difficultes` est déclaré : `id` des niveaux proposés (liste) et
    niveau par défaut. Un jeu qui les déclare lui-même leur garde ce sens, avec un `enum` pris dans les `id` des
    niveaux (`items.enum` pour la liste) : tout autre emploi est refusé à l'import.
  - `vocal` (si `x-navinum.vocal` est déclaré) : `false` coupe les messages vocaux pour cette étape.
  - `modeBorne` (**tous les jeux**) : appareil partagé. **L'exposition décide** (#313) : toujours vrai si elle est sur place,
    toujours faux si elle est en ligne (sauf sur un écran du musée dont l'exposition est sur place, #5) ; il ne se règle que pour l'interactif ouvert seul, hors d'une exposition. **Déclarez-le**
    (`{ "type": "boolean", "default": false }`) si votre jeu sait tourner sur une borne : sans cette déclaration, l'admin
    avertit le musée qui place le jeu dans une exposition sur place. Le joueur saisit son pseudo sur place, sauf s'il est déjà
    en place sur l'écran du musée (`api.auth.joueurDeBorne()`) ; celui qui a donné son nom dans le jeu est déconnecté à la
    fin de chaque partie, rien n'est conservé sur l'appareil, et un nouveau joueur reprend le même lancement sans
    hériter des gains du précédent ; les messages vocaux sont coupés. Le jeu le lit dans `config.modeBorne` s'il doit
    adapter son écran de fin (« Joueur suivant »). `ctx.exposition.mode` (`en_ligne` ou `sur_place`, librairie 0.93.0) dit
    le mode de visite lui-même ; `ctx.poste` (`{ id, nom, … }` ou `null`, librairie 0.94.0, #128) dit de quel écran enregistré du musée le
    jeu est ouvert. Pour l'appareil partagé, lisez `config.modeBorne`. Sur un tel écran, voir
    [Écran du musée](#écran-du-musée-apiposte-0980-5).
  - `bandeau` (**tous les jeux**, défaut `true`) : le jeu affiche le bandeau Navinum (`api.bandeau.afficher()`) sauf
    si `config.bandeau === false` (affichage plein écran). Le socle ne l'affiche pas à sa place : un jeu qui ne lit
    pas `bandeau` doit le faire pour que le réglage serve.
- **`titre` libéré (#464)** : le titre d'une étape n'est plus dans la configuration (champ dédié de l'étape). Un jeu
  peut donc avoir son propre champ `titre`, réglage du jeu comme un autre (cas de la malle à ranger).
- **Champs secrets** : `"x-navinum": { "secret": true, "verification": { "type": "egalite" | "zone", "tolerance": … },
  "revele": [champs] }` ; jamais envoyés au navigateur, comparés par le serveur. Pas de `default` sur un secret.
  Où : [Où déclarer les options d'un champ](#où-déclarer-les-options-dun-champ-589).
  - **Exemple avec ses secrets (#392)** : le manifeste est public, ses valeurs par défaut aussi. Une liste par défaut
    qui contiendrait des éléments secrets (solutions d'une mission d'exemple) les publierait : la mettre dans un **jeu
    de données** (`data/jeux/<jeu>/jeu.yaml`, configuration du placement), pas dans `default`. Exemple : la mission de
    Rosa de WorldTrip.
  - **Ce qui reste public trahit parfois le secret** : si seul le bon choix n'a pas de réaction (texte montré après
    une réponse fausse), il se repère dans la configuration envoyée au navigateur. Demander une réaction pour tous les
    choix ou pour aucun (WorldTrip, quiz et dialogue).
  - **Rangs de l'épreuve = rangs de la configuration** : le serveur numérote les éléments dans la configuration. Un jeu
    qui revérifie et ignore un élément invalide ne doit pas décaler les suivants : il ignore le groupe entier (WorldTrip
    ignore une mission dont une étape est invalide) et garde le rang de la configuration dans le pointeur
    (`/destinations/<rang>/missions/<rang>/etapes`).
  - **Une partie solo par activité** : une mission courte jouée seul (`partie.creer()`, groupe privé, puis
    `demarrer(id, { epreuve })`) profite de tout le moteur (verdicts, indices, `revele`, score, `reprendre()`) sans
    serveur propre au jeu ; l'étape en cours se lit dans le score si les éléments se jouent dans l'ordre.
  - **Fin d'une partie solo et gamification (#392)** : envoyer l'événement de fin (règle `scoreSession`, payload
    `{ groupe, joueur }`) **avant** `partie.quitter()` : le serveur relit le résultat du joueur dans la partie, un
    joueur parti n'y est plus (score 0, rien de gagné). Ne marquer la réussite dans `api.memoire` qu'après
    l'événement : une page fermée entre les deux retrouve la partie finie au rechargement (`reprendre()`) et envoie
    l'événement à ce moment-là, une seule fois (WorldTrip, `retrouverMission()`).
  - **Réponses de natures différentes dans une même épreuve** : une liste `enum` pour la solution (« Choix 1 »…
    « Choix 4 », puis les emplacements d'objets « Objet : Le marché · près de la fontaine ») donne un menu dans l'admin
    au lieu d'un texte à recopier, et le jeu envoie exactement ces valeurs (`verifier('marche/pres-fontaine')`).
    Une réaction publique par objet donné obéit à la même règle que les choix : à tous ou à aucun.
- **Libellés des médailles** : une médaille est identifiée par son libellé, partagé par tous les interactifs. Une
  médaille de même libellé déjà déclarée par un autre jeu n'est ni recréée ni rattachée (`medaillesPartagees` à
  l'import) : la règle attribuerait la médaille de l'autre jeu (sa description, et « unique » : déjà gagnée là-bas, plus
  jamais ici). Vérifier les libellés existants (`grep -h '"libelle"' public/interactifs/*/navinum.json`) ; WorldTrip
  a ainsi « Mission sans indice », « Sans un indice » étant aux Archives oubliées. Exception voulue : une médaille
  **commune aux jeux** se déclare à l'identique dans chacun, avec `"partagee": true` (#502, « En équipe »).
- **Épreuve** (`x-navinum.epreuve` du secret) : `partage` (un élément trouvé l'est pour tout le groupe, défaut) ou non
  (chacun joue chaque élément), `essais` (par élément visé), `nombre` (pointeur ou entier), `mode` et `duree`
  (pointeurs, défauts `/mode` et `/duree`), `tirage` et `passer` (#345), `limite` (temps par élément, #586, voir plus haut). Le moteur est **le même pour tous les jeux** : aucun nom de jeu dans le
  socle (règle de `CLAUDE.md`).
- **Chacun joue de son côté : fin de partie et gains** (0.95.0, #609, `partage: false`). Un joueur peut finir avant les autres ; à ce
  moment, ni le gagnant ni le bonus d'équipe ne sont connus.
  - Envoyez le résultat par **`api.gamification.resultat(partie, type, donnees, { surAttente })`**, dès la dernière réponse
    réglée. Elle attend la fin et rend les vrais gains. Avec `evenement()`, le jeu reçoit `enAttente: true` et ne peut pas les
    afficher.
  - Le serveur compte les gains à la fin de l'épreuve, **même si le joueur est parti**. Dites-le lui (« Tes XP arrivent à la fin
    de la partie, même si tu quittes cet écran »), mais **seulement depuis `surAttente`** : un joueur non identifié, ou un jeu
    ouvert sans Navinum, ne gagne pas d'XP et cette fonction n'est pas appelée (#629, `gainsEnAttente` du modèle).
  - Tant que `etat.epreuve.fin` est `null`, n'annoncez ni gagnant ni égalité (`resteAJouer()` du modèle).
  - Quand le dernier joueur attendu s'en va, l'épreuve finit pour les autres ; s'il a fermé sa page, après le délai de retour. Un
    joueur qui a fini et quitte la partie reste dans `etat.joueurs`, avec `parti: true` (épreuves enchaînées : il n'est plus dans la suivante).
- **Indiquer l'élément de chaque réponse** (#590) : `partie.verifier(reponse, { element: rang })`. C'est **obligatoire** quand
  chaque joueur a ses propres essais ou son propre temps par élément (`partage: false` avec `essais` ou `limite`), avec ou
  sans temps limité. Sans `element` (ou si ce n'est pas un nombre entier, que la librairie n'envoie pas) : erreur
  `VALIDATION`, et la réponse ne compte ni erreur ni essai. `element` est le **rang dans la liste de la configuration** :
  si le jeu filtre ou mélange ses éléments, garder ce rang avec chacun (`rang` dans `interactifs/quiz/src/logique/config.js`).
  Une épreuve partagée, ou à essais illimités, accepte une réponse sans élément : elle vaut pour n'importe lequel (un clic
  dans une image, par exemple).
- **Rythme des signaux** (`partie.signaler`, #255) : à la racine du `configSchema`,
  `"x-navinum": { "signaux": { "intervalle": 250 } }` (ms entre deux signaux d'un joueur ; 250 par défaut, le serveur
  impose un minimum).
- **Places d'une partie** (`api.multijoueur.entree`, #426) : à la racine du `configSchema`,
  `"x-navinum": { "joueurs": { "min": 2, "max": 6, "seul": true } }` (tout facultatif ; `joueursMax` de la
  configuration de l'étape réduit `max` ; voir « Entrée en partie à plusieurs »).
- **Retour après un rechargement** (`partie.reprendre()`, #276) : à la racine du `configSchema`,
  `"x-navinum": { "retour": { "delai": 120 } }` (secondes pendant lesquelles un joueur parti garde sa place dans une
  partie en cours ; 120 par défaut, 900 au plus, 0 : pas de retour). `"inactivite": 15` (#540, secondes) : au-delà,
  le retour n'est plus silencieux, l'entrée propose « Reprendre » / « Nouvelle partie » (15 par défaut, 0 : toujours).
  `"seul": 169200` (#809, secondes, 47 h au plus) : délai d'une partie lancée par un seul joueur.
- **Messages vocaux** (`api.voix`, #265) : à la racine du `configSchema`, `"x-navinum": { "vocal": false }` (aucun
  message) ou `{ "vocal": { "duree": 15 } }` (s ; 20 par défaut, 30 au plus).
- **Bot du joueur seul** (`partie.bots()`, #332) : à la racine du `configSchema`, `"x-navinum": { "bot": { "mode":
  "navigateur", "noms": […], "niveaux": […], "defaut": "facile", "champ": "niveauBot" } }` ; voir « Un bot joue avec
  le joueur seul ». Déclaration invalide, ou `mode: "serveur"` (pas encore disponible) : import refusé.
- **Niveaux de difficulté** (#570) : à la racine du `configSchema`, les niveaux que le joueur peut choisir.

  ```json
  "x-navinum": { "difficultes": {
    "niveaux": [
      { "id": "balade", "nom": "Balade", "description": "Deux salles, des indices en plus.", "duree": "environ 20 min",
        "details": ["Salles : l'atelier, la réserve", "3 indices par étape"] },
      { "id": "enquete", "nom": "Enquête", "description": "Tout le musée.", "duree": "environ 1 h" }
    ],
    "defaut": "balade",
    "champs": { "proposes": "niveauxProposes", "defaut": "niveauParDefaut" }
  } }
  ```

  - `niveaux` : de 2 à 6, dans l'ordre d'affichage (du plus léger au plus difficile, conseillé). `id` (minuscules sans
    accent, chiffres et tirets, 30 caractères au plus, unique) et `nom` (40) obligatoires ; `description` (200),
    `duree` (texte libre, 30) et `details` (8 lignes au plus, 160 chacune) facultatifs. L'`id` ne change plus une fois
    publié : les réglages des placements s'y rapportent ; les textes, eux, se corrigent librement.
  - `optionnel: true` (#760) : niveau proposé seulement aux étapes qui le cochent, quand un seul des contenus du jeu l'a
    (ex. une ville à trois niveaux). À employer aussi pour **ajouter un niveau à un jeu déjà en ligne** : les étapes existantes
    ne changent pas. Jamais le niveau par défaut. Écrire ses textes sans nommer le contenu : ils servent à tous.
  - `defaut` : l'`id` du niveau par défaut (le premier si absent).
  - `champs` (facultatif) : noms des deux champs de configuration réservés (voir « Réglages communs et noms réservés »),
    à changer seulement si le jeu emploie déjà l'un d'eux. `difficultes` n'est pas réservé (champ de la malle à ranger).
  - Le musée règle ces deux champs dans l'onglet Général (cases à cocher et liste, libellés : les `nom`), fournis par
    Navinum : ne pas les déclarer dans `properties`. Un défaut hors des niveaux proposés est refusé à l'enregistrement.
    `description`, `duree` et `details` s'affichent sur la fiche de l'interactif : les écrire pour le musée.
  - Dans la configuration d'un placement, `niveauxProposes` ne garde que les niveaux connus (aucun : tous sont proposés, sauf les optionnels)
    et un `niveauParDefaut` qui n'est pas proposé laisse la place au premier niveau proposé.
  - Déclaration invalide : import refusé, avec l'endroit de l'erreur (`x-navinum.difficultes.niveaux[1].id : …`).
  - **À plusieurs** (#571), l'état de la partie rendu par le serveur porte `difficulte: { id, figee }` : au départ, le
    niveau par défaut du placement de l'hôte. **L'hôte seul** le change, dans la salle d'attente ou après le départ,
    tant que `figee` est faux. Le niveau est figé quand l'hôte le demande (`figer: true`, par exemple sur « Entrer »)
    ou, sans rien faire, au lancement de la première épreuve ; une partie sans épreuve vérifiée par le serveur doit le
    figer elle-même avant de jouer. Un joueur qui rejoint ou qui recharge la page prend le niveau figé, sans choix.
    Nouvelle partie dans le même groupe : retour au niveau par défaut.
    Erreurs : `DIFFICULTE_INVALIDE` (niveau non proposé par ce placement, ou jeu sans niveaux), `DIFFICULTE_FIGEE`
    (trop tard), `NON_LEADER`, `PARTIE_TERMINEE`.
    Dans le jeu : `partie.regler()`, `partie.figerDifficulte()` et `etat.difficulte`, voir
    [Niveaux de difficulté](#niveaux-de-difficulté-apidifficultes-0840-572).
  - Préférer ce niveau à `options.difficulte` : une option libre n'est ni contrôlée par le serveur, ni transmise à la
    gamification.
  - **Récompenses par niveau** (#571) : les règles lisent `difficulte` (l'`id`), ex.
    `"si": "termine and difficulte == 'balade'"`. Événement de `scoreSession` : c'est le niveau de la partie, rien à
    envoyer. Autre événement : envoyer `difficulte` dans le payload (et `groupe` à plusieurs : le niveau de la partie
    l'emporte alors) ; absent ou non proposé par ce placement, le niveau par défaut compte. Une médaille réservée à un
    niveau le dit dans sa `condition` (« Au niveau Balade, … »), affichée au joueur et dans l'admin.
- **Fin de partie** (#855) : à la racine du `configSchema`, les événements qui finissent la partie du joueur, quand leur nom ne le dit pas
  déjà (`….completed`, `….ended`, `partie.terminee`) :

  ```json
  "x-navinum": { "finDePartie": ["enigmes.terminees"] }
  ```

  Sans fin reçue, le portail montre le jeu « En cours » et propose « Reprendre » pendant 7 jours. Ne pas y mettre la fin d'une mission ou d'un
  niveau après lequel la partie continue. Déclaration invalide : import refusé.
- **Découvertes** (#587) : à la racine du `configSchema`, les événements qui disent « le joueur a découvert tel élément »
  (un objet examiné, une salle explorée). Chacun rapporte ses points **une fois par partie**, par joueur et par élément ;
  rejouer les rapporte à nouveau.

  ```json
  "x-navinum": { "decouvertes": {
    "objet.examine":  { "champ": "objet", "parmi": "/objets/*/id" },
    "salle.exploree": { "champ": "salle", "parmi": "/salles/*/id" }
  } }
  ```

  - Clé : type exact de l'événement (pas de `*`). `champ` : champ du payload qui porte l'identifiant de l'élément.
    `parmi` : où sont ces identifiants dans la configuration (`*` : chaque élément d'une liste), jamais un champ secret.
    Déclaration invalide : import refusé, avec l'endroit de l'erreur.
  - Les points restent une règle fixe : `{ "evenement": "objet.examine", "points": "2" }`.
  - **Dans le jeu**, envoyer l'identifiant, et le groupe quand il y a une partie :

    ```js
    const { groupe } = partie.etat();   // null hors partie
    await api.gamification.evenement('objet.examine', { objet: 'globe', ...(groupe ? { groupe } : {}) });
    ```

    Sans `groupe` (jeu sans partie, ou oublié), la découverte compte une fois **par lancement** : rejouer dans la même
    page ne la rapporte plus. Un jeu qui veut la rapporter à chaque partie joue donc dans une partie
    (`api.multijoueur`), même seul.
  - Envoi répété, page rechargée, nouvel essai du réseau : sans effet, gains vides (`xp: []`) et `totalXp` à jour. Un
    identifiant absent de la configuration ne rapporte rien : si une découverte ne donne pas ses points, regarder
    `decouverte` (`nouvelle`, `deja`, `inconnue`, `seul`) dans la réponse de `POST …/events` (onglet Réseau du navigateur).
  - **Bonus du premier qui trouve** (#770) : ajouter `"premier": true` à la déclaration. L'élément ne rapporte alors qu'au premier joueur de la partie,
    une fois ; `deja` pour les suivants, `seul` sans partie à plusieurs. Le serveur décide de l'ordre : afficher le bonus d'après `gamification.xp`
    de la réponse, jamais d'avance.
  - **Une fois par jour** (#854) : ajouter `"parJour": true`, pour un jeu court que l'on relance souvent. L'élément rapporte une fois par jour (heure de
    Paris, côté serveur) et par joueur, même après un nouveau lancement ; ensuite `deja`, sans erreur : la partie reste au journal. Ne pas annoncer de
    points d'avance, ni sur l'écran de fin : seulement ceux de `gamification.xp`. Ne se combine pas avec `premier`.
  - Une fin de partie n'est pas une découverte : elle va dans `scoreSession`. Exemple complet : manifeste des Archives
    oubliées.
- `gamification.regles` : `xp`, `medailles` (conditions sur le payload), `scoreSession` (événements dont le serveur
  reprend score, total, erreurs, victoire… de la partie : un navigateur ne peut pas tricher).
  **Règle (#477) : tout ce qui récompense (XP, médaille, classement) se fonde sur des valeurs contrôlées par le
  serveur.** Les règles ne lisent que ces valeurs : un événement absent de `scoreSession` est gardé au journal (et son
  `score` dans l'historique du joueur) mais ses données ne rapportent rien ; seule une règle sans calcul ni condition
  sur les données s'applique (ex. `"points": "10"` pour `salle.exploree`, à déclarer comme découverte, ci-dessus). Dans un événement de `scoreSession`, un
  champ déclaré que le serveur ne reprend pas de la partie (ex. `bonus`) est absent des règles. Seule exception :
  `difficulte`, bornée aux niveaux du placement (voir « Récompenses par niveau »). Un jeu qui veut
  récompenser un résultat le fait juger par le serveur : `scoreSession` et, pour un total ou une victoire, une épreuve. Avec une épreuve, les
  règles disposent aussi de `trouvesEquipe`, `indices`, `indicesEquipe`, `duree`, `restant` (secondes restantes à la
  fin), `cooperation` (#263), `lotsTrouves` et `lotsSansErreur` (tirage par lots d'une épreuve partagée : manches tout
  trouvées, et sans erreur, #348), `activitesReussies` et `activitesPassees` (#850), et des seuils `medailles.*` de la configuration. Exemples complets : manifestes des
  Archives oubliées (événement `mission.terminee`) et de la malle à ranger (`rangement.termine`).
  Un événement de `scoreSession` ne rapporte que s'il nomme une partie commencée où joue le joueur (#587) ; dans un jeu
  à épreuve, une partie lancée sans épreuve (entraînement) a un `score` de 0.
- `gamification.medailles` : **la seule déclaration des médailles du jeu** (libellé, description, condition, unique,
  image relative au dossier du jeu). L'import les crée ; ensuite l'admin fait foi (#169).
  Sa `condition` est lue par le visiteur, sur son profil du portail (#603), avec le nom du jeu, tant que la médaille reste à
  gagner ; ensuite, c'est sa `description`. Écrire les deux pour lui, à l'impératif et en le tutoyant (« Réponds juste à… »),
  sans détail de réglage (« seuil réglable ») ni de fabrication (« vérifié par le serveur »). Même règle pour la `description` du
  manifeste : c'est la présentation du jeu, avant « Jouer ». Un seuil chiffré est celui livré : le texte ne suit pas une
  configuration changée. Dire « robot » au joueur, jamais « bot » (#618, garde-fou : `tests/Unit/TextesVisiteurTest.php`).
  `"partagee": true` (#502) : médaille commune à plusieurs jeux, rattachée à aucun.
  Une médaille n'est proposée sur le profil que si une règle peut la donner (#641) : événement de `scoreSession`, ou condition
  absente ou qui ne lit que `evenement` et `difficulte` (jeu à niveaux), ou médaille d'`attribuables`. Médaille absente du
  profil : c'est sans doute que sa condition lit une valeur que le serveur ne contrôle pas (#477).
- **Jeu à plusieurs : le bonus et la médaille « En équipe »** (#502). Le modèle les déclare déjà, à garder dans un jeu à
  plusieurs, avec l'événement de fin du jeu (listé dans `scoreSession`) :
  `{ "evenement": "enigmes.terminees", "points": "20", "typologie": "En équipe", "si": "termine and joueurs > 1" }`, et la même
  condition pour la médaille. `termine` n'existe que pour une épreuve. Envoyer l'événement **après** la fin de l'épreuve : le premier
  envoi qui rapporte est définitif, un envoi trop tôt perdrait le bonus. Un jeu qui affiche les gains peut nommer le bonus
  par sa typologie (`gains.xp[].typologie`, exemple : le quiz).
- `credits` (#447) : **les œuvres livrées avec le jeu** (photos, dessins, modèles 3D, sons, données), montrées aux visiteurs
  sur la page « Crédits » du portail (`/credits`). Obligatoire dès qu'une licence demande de citer l'auteur (CC BY,
  CC BY-SA, Licence Ouverte…) :
  `"credits": [{ "titre": "Le Colisée", "auteur": "…", "source": "https://…", "licence": "CC BY-SA 4.0", "modifications": "Photo recadrée." }]`.
  - `titre` et `licence` obligatoires ; `auteur` aussi avec une licence CC BY. Champ inconnu ou manquant : import refusé.
  - Le lien vers le texte de la licence est ajouté tout seul pour les noms exacts « CC BY-SA 4.0 » (et la famille CC BY),
    « CC0 » et « Licence Ouverte Etalab 2.0 » ; pour une autre, donner `licenceUrl`.
  - Le manifeste est la seule source : chaque import remplace la liste. **Le titre est public** : ne pas y écrire une réponse.
  - Le jeu garde ses propres mentions (cartel, carte). Le lien « Crédits » des coins Navinum mène à
    `/credits#interactif-<id>` (#614).
  - Données ouvertes (Licence Ouverte) : citer la source **et la date de leur dernière mise à jour**, dans `titre`. La noter au
    téléchargement (édition annoncée par le service), elle ne se retrouve pas toujours après.
  - N'inventez jamais un auteur ni une licence : sans information sûre, n'utilisez pas l'image.
- `logo` : **l'image du jeu dans le portail** (présentation d'une étape sans image à elle, #650, si le jeu n'a pas d'images 1 à 3).
  Un fichier livré dans `public/` du jeu, avec ses crédits, importé dans la médiathèque :
  `"logo": { "fichier": "logo.jpg", "texteAlternatif": "…", "auteur": "…", "source": "https://…", "licence": "CC0" }`.
  L'import ne le fait que si l'interactif n'a pas encore de logo : ensuite l'admin fait foi (Admin › Listes › Interactifs).
  Image carrée (affichée en rond), 800 px suffisent ; une image libre de droits, toujours créditée. Une adresse
  (`"logo": "https://…"`) reste reprise telle quelle. `bin/nouvel-interactif` retire le logo du modèle : à remplacer.
- **Fiche du portail** (`x-navinum.fiche`, #705, facultatif) : à la racine du `configSchema`, ce que le visiteur lit avant de jouer, une affiche
  puis un chemin en pointillés. Le modèle en donne un exemple.

  ```json
  "x-navinum": { "fiche": {
    "sousTitre": "vers 1880",
    "duree": "De 15 à 45 min",
    "texte": "Deux ou trois phrases.",
    "image": { "fichier": "fiche/affiche.webp", "texteAlternatif": "Le port au lever du jour" },
    "etapes": [{ "titre": "Le port", "texte": "Ce qu'on y fait.", "image": { "fichier": "fiche/port.webp", "texteAlternatif": "…" } }],
    "arrivee": { "titre": "Ton carnet complet", "texte": "Ce que l'on gagne.", "image": { "fichier": "fiche/medaille.webp" } },
    "niveaux": { "facile": { "texte": "Autour du port.", "image": { "fichier": "fiche/port.webp", "texteAlternatif": "…" } } },
    "champ": "lieux.nom",
    "versions": { "bordeaux": { "texte": "…", "etapes": [] } }
  } }
  ```

  - Tout est facultatif, mais une étape et l'arrivée ont un `titre` (60 caractères) et un `texte` (240). `sousTitre` et `duree` : 40 ;
    `texte` : 500, un retour à la ligne est gardé. 4 étapes au plus. **Texte simple** : une balise HTML est refusée.
    `duree` est une indication : le musée peut donner ses propres minutes, le visiteur lit alors « Environ 15 min » (#819).
  - **Plusieurs contenus** : `champ` désigne le champ de la configuration qui dit lequel est joué (`theme`, ou `lieux.nom` à travers une liste ; jamais un champ `secret`, la fiche est publique) ;
    `versions` donne une fiche par valeur. Ce qu'une version ne dit pas vient de la fiche commune ; ses `etapes` remplacent toute la liste.
    Une étape de parcours qui réunit plusieurs contenus montre la fiche commune.
  - **Niveaux de difficulté** (#706, si le jeu en déclare) : `niveaux` donne une phrase (200 caractères) et une image par niveau, pour le
    contenu joué, et s'il le faut son `nom` (40) et sa `duree` (30, #760) ; `api.difficultes.declaration()` et `proposes()` les rendent dans
    `description`, `image`, `nom` et `duree`. Sur une étape ou
    l'arrivée, `niveau` la retire si le musée ne propose pas ce niveau, et `apres` y affiche « S'ouvre quand le niveau N est fini »
    (N : rang de ce niveau dans la déclaration). Un identifiant inconnu : import refusé.
  - **Retirer « S'ouvre quand… »** : garder `niveauxFinis: { "bordeaux": ["facile"] }` dans `api.memoire` (clé : la valeur du `champ`, `""`
    sans `champ`). C'est la seule clé de la mémoire que Navinum lit ; facultative.
  - Images : fichiers de `public/` du jeu, en chemin relatif, 600 Ko au plus (visez 200 Ko, WebP). Affiche : au moins 1 200 px de large, sujet au
    centre, elle est coupée debout comme couchée. Un jeu externe (`url`) ne peut pas en livrer.
  - Elle est lue avant la partie : pas de réponse dedans. Le musée peut remplacer chaque champ ; un nouvel import met à jour vos textes, jamais
    les siens. Sans fiche : `synopsis`, `description` et image du jeu.
  - Fiche mal formée ou fichier absent : import refusé, avec le champ en cause (`x-navinum.fiche.etapes[0].titre : …`).
- **Scène du portail** (`x-navinum.scene`, #597, facultatif) : à la racine du `configSchema`, ce que le portail dessine
  pour les étapes de ce jeu. C'est une donnée : ni HTML, ni script, ni position.

  ```json
  "x-navinum": { "scene": {
    "sol": { "image": "scene/sol.webp", "cadrage": { "x": 10, "y": 0, "largeur": 80, "hauteur": 60 } },
    "forme": "plat",
    "couleur": "#5cc2b5",
    "objets": [{ "image": "scene/objet.webp", "taille": 1.2, "animation": "flotte" }]
  } }
  ```

  - `objets` : 0 à 5 ; sans objet, `sol` est obligatoire (#604). Une image d'objet est **détourée** (fond transparent), PNG ou WebP.
    Le premier de la liste est devant ; un objet qui `traverse` la scène est dessiné tourné vers la droite.
    Valeurs permises et défauts : `portail.md`, « Scènes du portail animé ».
  - Images : fichiers livrés dans `public/` du jeu, donc dans son build, en chemin relatif. Elles restent dans le
    dossier du jeu, sans passer par la médiathèque. Un jeu externe (`url`) ne peut donc pas livrer de scène.
  - **Ordre de choix** : la scène réglée par le musée sur l'étape, sinon celle-ci, sinon le `logo` posé au sol.
  - Scène mal formée, fichier absent ou d'un autre type : import refusé, `--dry-run` compris, avec le champ en cause
    (`x-navinum.scene.objets[0].animation : …`).
  - Le jeu n'a rien à faire de cette clé : seul le portail la lit.
  - À livrer quand le jeu n'a qu'un thème. Un jeu que le musée remplit (quiz, 7 différences, WorldTrip) n'en a pas : chaque
    étape reçoit la sienne. Exemples : `interactifs/devoilement`, `rangement` et `archives-oubliees` (#605). Objets de 600 px
    et 150 Ko au plus, 1 à 3 pour une étape ; composition et pièges : `data/jeux/README.md`, « Objets détourés des scènes ».

### Où déclarer les options d'un champ (#589)

Les options `x-navinum` d'un **champ** (`secret`, `verification`, `revele`, `epreuve`, `repartition`, `titre`,
`variables`, `ui`) et les formats `navinum-texte` et `navinum-media` (#594) sont lus de la même façon à ces
endroits du `configSchema` :

| Forme | Exemple |
|---|---|
| Champ d'un objet | `"properties": { "solution": { … } }` |
| Élément d'une liste | `"items": { … }`, ou un schéma par rang : `"items": [ { … }, { … } ]` |
| Objet aux clés libres | `"additionalProperties": { … }` |
| Définition partagée | `"$ref": "#/definitions/fiche"` à l'un de ces endroits (`definitions` ou `$defs`), même récursive |

```json
"properties": { "fiches": { "type": "array", "items": { "$ref": "#/definitions/fiche" } } },
"definitions": { "fiche": { "type": "object", "properties": {
  "nom": { "type": "string", "title": "Nom" },
  "solution": { "type": "string", "title": "Solution", "x-navinum": { "secret": true } } } } }
```

- **À côté d'une `$ref`** : `title`, `description` et `x-navinum` complètent ceux de la définition (la même définition
  peut être secrète à un endroit et publique à un autre ; un secret de la définition le reste partout). Tout autre
  mot-clé y est ignoré ; un `format` `navinum-texte` ou `navinum-media` écrit là est refusé. `ui.replie`
  se déclare dans la définition de la liste.
- **Partout ailleurs, l'import est refusé** : `oneOf`, `anyOf`, `allOf`, `not`, `if`/`then`/`else`, `contains`,
  `patternProperties`, `dependencies`, `additionalItems`…, une définition appelée depuis une de ces règles, ou un mot-clé
  inconnu (faute de frappe, définitions rangées ailleurs que dans `definitions` et `$defs`). Le message donne le chemin :
  « cible.oneOf.code : « x-navinum » n'est pas lu à cet endroit… ». Ces règles restent permises sans option `x-navinum` :
  sortir le champ de la règle, qui peut continuer à le citer sans son option. Même refus, même message pour un champ
  image (« « navinum-media » n'est pas lu à cet endroit… »).
- Les options de la **racine** (`joueurs`, `bot`, `difficultes`, `decouvertes`…) se déclarent seulement à la racine.

## Un moteur partagé par plusieurs jeux (ex. jeux de carte, #192)

Quand plusieurs jeux partagent le même code (moteur de carte, règles communes), ce code vit dans **son propre dossier
`interactifs/<moteur>/`**, comme un **paquet local** : pas de build, des tests, et un `package.json` qui l'exporte.
Chaque jeu le déclare en dépendance `file:` ; `npm ci` crée un lien vers le dossier et Vite l'intègre au build du jeu.

```json
// interactifs/carte-moteur/package.json
{
  "name": "@navinum/carte-moteur",
  "private": true,
  "version": "0.1.0",
  "type": "module",
  "exports": { ".": "./src/index.js" },
  "scripts": { "test": "node --test tests/*.test.js" }
}
```

```bash
bin/nouvel-interactif carte-villes "Pile sur la carte : villes" --moteur carte-moteur
# → dépendance "@navinum/carte-moteur": "file:../carte-moteur" et server.fs.allow ['..'] (npm run dev) dans le jeu
```

```javascript
import { creerCarte } from '@navinum/carte-moteur';   // dans le jeu, comme n'importe quel paquet
```

- **Créer le moteur** : son dossier, son `package.json` (ci-dessus), puis `npm install` dans le dossier pour créer son
  `package-lock.json`, **à commiter** (la CI lance `npm ci` partout). Après `bin/nouvel-interactif … --moteur`, lancer
  `npm install` dans le jeu : il ajoute le moteur à son `package-lock.json`, à commiter aussi.
- **Le moteur** respecte les mêmes règles qu'un jeu : aucun accès direct à Navinum (il reçoit `api` du jeu s'il en a
  besoin), aucune couleur en dur, logique testée. `bin/check-interactifs.sh` le vérifie aussi.
- **La CI** lance, dans chaque dossier de `interactifs/`, `npm ci`, les tests, et le build **s'il y en a un** : un
  moteur n'a que ses tests. Elle reconstruit tous les jeux à chaque fois, donc un changement du moteur qui modifie un
  jeu sans que son build soit commité est refusé.
- **Changer le moteur** : relancer `npm test` dans le moteur, puis `npm run build` dans **chaque** jeu qui l'utilise, et
  commiter les builds avec le moteur (une seule PR).
- **Version** : le moteur a sa version (CHANGELOG court dans son README) ; chaque jeu garde la sienne (manifeste
  et `package.json`).

**Exemple livré : `interactifs/mini-jeux`** (#746), cœurs de jeux d'une minute montés dans n'importe quel élément de la page
(`monter(element, jeu, options)`), avec cadence fixe, entrées, sons, pause et cartes communs. À reprendre pour un petit jeu d'arcade en
canvas 2D : ses règles se testent sans écran. Le moteur ne parle pas à Navinum ; la page commune (`interactifs/mini-jeux/src/page`, #851)
montre l'essentiel d'un jeu solo sans partie : joueur, écran du musée, borne, en-tête, XP. Pour marcher et sauter, des boutons à l'écran déjà faits
(`src/commun/commandes.js`, #644) : deux pouces à la fois, moitié d'écran sensible, place gardée sous la scène au téléphone debout. Pour
toucher des cases (#867) : `appuis: true`, chaque appui du doigt ou du clavier arrive dans l'ordre (`src/cartons-perces`). Le même cœur s'ouvre dans une mission de WorldTrip
(#850) : chargé par `import()` seulement quand l'étape arrive, dans un `<dialog>` plein écran.

## Règles à respecter (vérifiées par la CI)

- **On tutoie le joueur** (#610) : écrans, annonces aux lecteurs d'écran, erreurs, textes par défaut du manifeste, descriptions
  des médailles et jeux de données (« Ton nom », « (toi) », « Le savais-tu ? »). Même à plusieurs, le jeu parle à celui qui tient
  l'appareil : « Partage tes indices avec ton équipe ». Éviter les accords qui supposent un genre (« la manche s'arrête pour
  toi » plutôt que « tu es éliminé »). Restent au vouvoiement : ce que l'organisateur lit dans l'admin (`title` et `description`
  du schéma, éditeur, aperçu) et ce que le joueur dit à un personnage (`choix`). Vérifié par `tests/Unit/TutoiementTest.php`,
  qui lit les sources de tous les jeux.
- **Aucun accès direct** au réseau ni au stockage du navigateur : pas de `fetch` (ni `window.fetch`,
  `window['fetch']`), `XMLHttpRequest`, `EventSource`, `WebSocket`, `navigator.sendBeacon`,
  `localStorage`/`sessionStorage`, `indexedDB`, `document.cookie`, `importScripts`. `bin/check-interactifs.sh` les
  cherche dans les sources (`interactifs/<nom>/`, extensions `.js .jsx .mjs .cjs .ts .tsx .html`) et dans le build
  (`public/interactifs/<id>/`), commentaires exclus. Un besoin manquant → l'ajouter à `@navinum/api`, avec tests.
  C'est une recherche textuelle : un alias (`const f = fetch;`), un nom construit (`window['fe' + 'tch']`), `eval`,
  `new Worker` ou un `import('https://…')` lui échappent mais restent **interdits** (relecture de la PR). Un commentaire
  de fin de ligne qui contient un guillemet ou une apostrophe n'est pas reconnu : le mettre sur sa propre ligne.
- **Moteur de jeu tiers (Phaser, PixiJS, Babylon.js)** : son code contient ces appels (chargeur d'images et de sons,
  détection de l'appareil), il doit donc être isolé dans **un seul fichier du build, nommé
  `vendor-<moteur>-<hash>.js`**, que le garde-fou ignore ; le code du jeu reste vérifié (sources et reste du build).
  Moteurs reconnus : `phaser`, `pixi`, `babylon` (liste `MOTEURS` du script ; en ajouter un = l'ajouter au script,
  avec un test dans `tests/Unit/Kit/CheckInteractifsTest.php`). `bin/verifier-pr.sh` ne signale pas non plus les
  adresses que le moteur citait déjà (documentation, licences) quand son fichier change de nom ; une adresse nouvelle,
  elle, reste un échec à justifier. Dans `vite.config.js` :

  ```javascript
  build: {
      // …
      rollupOptions: {
          output: {
              // assets/vendor-phaser-<hash>.js ; pour PixiJS : '/node_modules/pixi.js/' et '/node_modules/@pixi/'
              // → 'vendor-pixi' ; pour Babylon.js : '/node_modules/@babylonjs/' → 'vendor-babylon'
              manualChunks(id) {
                  if (id.includes('/node_modules/phaser/')) return 'vendor-phaser';
              },
          },
      },
  },
  ```

  Le chargeur du moteur ne charge que **les fichiers du jeu** (`public/` du jeu, chemins relatifs) **ou les médias
  fournis par la configuration** : jamais une URL de l'API de Navinum ni d'un autre site, ni une sauvegarde par le
  stockage du moteur (la mémoire du joueur passe par `api.memoire`). Vérifié le 01/12 avec Phaser 4.2.1 et
  PixiJS 8.23 : sans `manualChunks`, le moteur part dans `index-<hash>.js` et la CI échoue. Le reste (CSP,
  accessibilité, poids) : section [Moteurs de jeu](#moteurs-de-jeu-phaser-pixijs-babylonjs) ci-dessous.
- **Poids** (`bin/check-poids-interactifs.sh`, CI) : moteur ≤ 2 000 000 octets (Babylon.js, moteur 3D :
  3 500 000), JavaScript hors moteur ≤ 1 000 000, build entier ≤ 10 000 000 (détails dans la section Moteurs de jeu).
- **Build commité** : `npm run build` écrit dans `public/interactifs/<id>/` ; la CI reconstruit et compare.
- **Cache des fichiers** (#451) : les fichiers à empreinte du dossier `assets/` du build (`<nom>-<8 caractères>.<ext>`,
  produits par Vite) sont gardés **un an** par le navigateur, sans revalidation : leur nom change quand leur contenu
  change. Tout le reste (`index.html`, `navinum.json`, fichiers du dossier `public/` du jeu, recopiés à la racine du
  build) est revalidé à chaque chargement, un déploiement est donc vu tout de suite. Ne jamais placer à la main dans
  `assets/` un fichier non haché dont le nom finit par un tiret et 8 lettres ou chiffres (`photo-portrait.png`) : il
  resterait en cache un an. Une image importée dans le code (`import url from './carte.png'`) est hachée par Vite ;
  une image appelée par son chemin va dans `public/`.
- **Tests de la logique** : un script `test` dans le `package.json` du jeu (ex. `node --test tests/*.test.js`) est lancé
  par la CI avant le build. Garder la logique de jeu dans des modules sans DOM pour la tester (exemple :
  `interactifs/devoilement/src/logique/`).
- `modulePreload: { polyfill: false }` dans `vite.config.js` (le polyfill de Vite utilise `fetch`).
- La librairie, le thème et `/config.js` ne sont **jamais embarqués** : servis par Navinum.
- Aucune ressource en ligne (polices, CDN : les bornes peuvent être hors ligne) ; `prefers-reduced-motion` respecté.
- **Thème facultatif** : sans thème demandé, le jeu a le style qu'il veut. Pour suivre l'identité du musée (marque
  blanche, comme le modèle), uniquement les classes `nv-*` et variables `--nv-*`, jamais de couleur en dur.
- **Ce qui n'est pas l'affaire du jeu** : expositions, parcours et interactifs sont saisis dans l'admin (la librairie
  ne les donne qu'en lecture) ; le joueur arrive par `exigerJoueur()` ou `connecter({ pseudo })`, quel que soit son
  mode de connexion au portail (compte, Google…), que le jeu n'a pas à connaître.
- Textes venant des joueurs ou de la configuration : jamais insérés comme HTML (`textContent`).
- Les interactifs hébergés sont servis sur leur **sous-domaine** (#118), isolés de l'admin.
- **Socle générique** : un nouveau jeu ajoute son nom (et ses variantes) à `NOMS_DE_JEUX` dans
  `tests/Unit/Partie/SocleGeneriqueTest.php`. Ce test parcourt tout le moteur (`src/`, `templates/`, `config/`,
  contrôleurs du portail, librairie) et refuse tout nom de jeu, commentaires compris : un besoin du jeu devient une
  option générique de sa configuration.

## Jeu en canvas : partir de Dévoilement

Pour un jeu dessiné dans un `<canvas>` (2D sans moteur, ou avec un moteur ci-dessous), **Dévoilement est la
référence** (#208, #472) : partir du modèle (`bin/nouvel-interactif`), puis reprendre l'organisation et
l'accessibilité de `interactifs/devoilement/`. Fichiers à regarder (chemins relatifs à ce dossier) :

| Fichier | Ce qu'il montre |
|---|---|
| `src/logique/` (`moteur.js`, `grille.js`, `score.js`, `niveaux.js`, `chrono.js`…) | Toute la règle du jeu, sans DOM ni canvas : `pas(etat, dt, directions)` avance la manche et rend des **événements** (capture, vie perdue, fin de manche) que l'affichage traduit ; à graine, donc rejouable en test |
| `tests/*.test.js` (`logique.test.js`, `chrono.test.js`, `palette.test.js`…) | Les tests de cette logique (`node --test`, lancés par la CI avant le build) |
| `src/affichage/plateau.js` | Le dessin seul : canvas 2D, netteté (`devicePixelRatio`), `dimensionner()` au redimensionnement, animations coupées quand les mouvements sont réduits |
| `src/affichage/palette.js` | Couleurs du canvas en un seul endroit, dérivées par défaut du thème lu par `api.theme.variables()` (le dessin ne voit pas les `--nv-*` du CSS) ; l'interface HTML garde les variables `--nv-*` |
| `src/affichage/commandes.js`, `src/affichage/sons.js` | Commandes communes (`api.commandes` : flèches, ZQSD, joystick tactile, Échap = pause) ; sons synthétisés, coupés par défaut |
| `src/affichage/dom.js` | Construction du DOM sans HTML venu d'un texte (`textContent`) |
| `src/contexte.js` | État commun aux modules, dont `reduit` : `prefers-reduced-motion` lu en JS |
| `src/main.js` | Le câblage : boucle `requestAnimationFrame` ; canvas `role="img"` avec un `aria-label` qui décrit la scène ; zone d'annonce `role="status"` (équivaut à `aria-live="polite"`) remplie par `annoncer()` à chaque événement ; pause et son en `<button>` (`aria-label`, `aria-pressed`) ; joueurs, scores et quiz en HTML |
| `src/styles.css` | `prefers-reduced-motion` côté CSS (`@media (prefers-reduced-motion: reduce)`) |
| `src/ecrans/salle.js`, `src/partie/reseau.js`, `src/logique/reseau.js` | À plusieurs : entrée par les écrans communs, déroulement en réseau, logique réseau pure et testée |

Règles détaillées : [Accessibilité du canvas](#accessibilité-du-canvas-règle) et
[Smartphones](#smartphones--portrait-et-paysage-règles-retours-de-recette-du-3011).

## Moteurs de jeu (Phaser, PixiJS, Babylon.js)

Pour un jeu d'action, de plateau animé ou en vue isométrique, un moteur de jeu dessine dans un `<canvas>` (WebGL).
**Phaser** (scènes, chargeur, sons, physique arcade, cartes de tuiles) convient à un jeu complet ; **PixiJS** n'est
qu'un moteur de rendu, plus léger, pour animer une scène dont le jeu gère lui-même la logique. **Babylon.js** sert à
la **3D** (scène explorée à la 3e personne, modèles glTF) : voir [Babylon.js pour la 3D](#babylonjs-pour-la-3d-372).
Le jeu reste un interactif comme les autres : il part du modèle (`bin/nouvel-interactif`), ne parle à Navinum que par
`@navinum/api` et garde sa logique dans des modules sans DOM ni moteur, testés par `node --test`.

Essais du 01/12 (#232) et du 10/12 (#372), avec Vite 6.4.6, servis sur le sous-domaine des interactifs avec sa vraie
CSP :

| Moteur | Fichier `vendor-…` | Compressé (gzip) | Sur le sous-domaine |
|---|---|---|---|
| Phaser 4.2.1 | 1 684 942 octets | 377 Ko | tourne tel quel (WebGL, Web Audio) |
| Phaser 3.90.0 | 1 481 792 octets | 335 Ko | tourne tel quel (WebGL, Web Audio) |
| PixiJS 8.23.0 | 629 000 octets | 183 Ko | avec les deux réglages ci-dessous |
| Babylon.js 9.39.0 | 3 022 768 octets | 700 Ko | tel quel, avec les règles de [la 3D](#babylonjs-pour-la-3d-372) |

### Installation

```bash
bin/nouvel-interactif chasse "La chasse"
cd interactifs/chasse && npm install --save-exact phaser@3.90.0   # version exacte, la même dans tous les jeux
```

Version des jeux Phaser de Navinum : **3.90.0** (premier jeu : « Les Archives oubliées », #260, spécifié en
Phaser 3). Passer à Phaser 4 se fera pour tous les jeux à la fois.

- **Isoler le moteur** par `manualChunks` dans `vite.config.js` (voir « Règles à respecter » : un seul fichier
  `assets/vendor-<moteur>-<hash>.js`). Son nom ne dépend que du moteur : modifier le jeu ne le change pas, git ne le
  stocke qu'une fois par version. **Version exacte** (`--save-exact`), et la même pour tous les jeux d'un moteur : on
  monte de version rarement, pour tous les jeux dans une seule PR.
- **Chemins relatifs** : le chargeur lit les fichiers du `public/` du jeu (`this.load.image('tuile', 'tuiles/sol.png')`),
  jamais une adresse en `/…` (le jeu est servi sous `/interactifs/<id>/`).
- **Médias de la configuration** (médiathèque) : leur URL absolue vient de `api.configuration.charger()` et se charge
  comme un fichier du jeu (`this.load.image('oeuvre', config.image)`). `/medias/*` répond au sous-domaine des
  interactifs avec un en-tête CORS (#232) : sans lui, le chargeur (XHR ou `fetch`) puis WebGL refusaient l'image. Avec
  `npm run dev`, le jeu est sur une autre origine (Vite) : les médias de la médiathèque n'y passent pas, les tester dans
  le build (bac à sable).
- **Image par défaut livrée avec le jeu** (#183) : un champ `navinum-media` peut avoir pour valeur par défaut un fichier
  du dossier du jeu, en chemin relatif : `{ "type": "string", "format": "navinum-media", "default": "images/x.jpg" }`.
  Le fichier doit exister dans `public/` du jeu, donc dans le build : sinon, l'import du manifeste échoue. Pas de `..`,
  pas d'adresse, pas de chemin absolu. Le jeu reçoit une adresse absolue, `<INTERACTIFS_URL>/interactifs/<id>/images/x.jpg`,
  à charger telle quelle, comme une image de la médiathèque. Champ appelé par `$ref` : écrivez le
  `default` à côté de la `$ref`, ou dans celui d'un parent (liste, objet). Dans la définition, il est vérifié et proposé
  dans l'admin, mais il n'entre pas dans la configuration par défaut du jeu.
  Inutile de prévoir un second champ pour l'image livrée.
- **Images d'un thème** (#631) : ne livrez avec le jeu que ses images par défaut. Celles d'un musée ou d'un thème vont dans la
  médiathèque, ou dans un jeu de données (`@image:cle` dans la `config` de l'étape, `data/jeux/README.md`) : le jeu ne grossit
  pas et n'est pas à reconstruire. Condition : déclarer le champ `"format": "navinum-media"` ; dans un simple champ texte, la
  référence est refusée au chargement.
- **Lire les pixels d'une image de la médiathèque** (`getImageData`, texture WebGL) : elle vient d'une autre origine que le jeu ;
  mettre `image.crossOrigin = 'anonymous'` avant `image.src`, sinon le canvas est verrouillé. La dessiner ou l'afficher (`<img>`,
  `drawImage`) ne demande rien.
- **Tester le build sur le sous-domaine**, pas seulement `npm run dev` : le serveur de Vite n'applique pas la CSP.
  Console ouverte : aucune erreur `Content Security Policy`.

### Politique de sécurité (CSP) du sous-domaine

Le sous-domaine (`Caddyfile`) n'autorise que les scripts du jeu (`script-src 'self' 'unsafe-inline'`) et les médias de
Navinum ; **aucun de ces moteurs n'a demandé de l'ouvrir** (essais ci-dessus, Babylon.js compris). Restent fermés, et
verrouillés par `tests/Functional/DurcissementSiteTest.php` :

- **`eval` et `new Function`** (`'unsafe-eval'`) : Phaser et Babylon.js n'en ont pas besoin. PixiJS 8 en a besoin
  pour ses shaders, sauf avec son module de remplacement, à importer **avant** tout le reste :

  ```javascript
  import 'pixi.js/unsafe-eval';   // sinon : « Current environment does not allow unsafe-eval »
  import { Application, Assets } from 'pixi.js';
  ```

- **Les workers** (pas de `worker-src`, donc `script-src`, sans `blob:`) : le chargeur d'images de PixiJS 8 décode dans
  un worker créé depuis un `blob:` ; sans lui, `Assets.load` ne répond jamais. Le désactiver :

  ```javascript
  await Assets.init({ preferences: { preferWorkers: false } });
  ```

- **WebAssembly** (`'wasm-unsafe-eval'`) : bloqué (`WebAssembly.instantiate` refusé). Ni Phaser, ni PixiJS, ni
  Babylon.js n'en ont besoin, tant qu'un jeu 3D n'utilise ni modèles compressés (Draco, meshopt, KTX2) ni le moteur
  physique Havok, qui passent par WebAssembly et des workers. La physique arcade de Phaser (ou Matter, intégrée) et les
  collisions de Babylon.js sont en JavaScript. Un moteur physique en WebAssembly (Havok, Rapier, Box2D compilé)
  demanderait d'ouvrir la CSP : ticket, jeu d'essai et PR relue (étiquette `sensible`).
- Ce qui passe déjà : WebGL, Web Audio, images et sons chargés par XHR puis lus en `blob:` (`img-src`, `media-src`),
  JSON (cartes de tuiles), polices du jeu (`font-src 'self'`).
- **Iframes** (`frame-src 'self'` et le site principal, #542) : seulement pour la popin du profil de la librairie
  (`/profil/jeu`, seule page du site principal qui se laisse encadrer). Un jeu n'encadre pas d'autre site.

Un besoin qui casse la CSP ne se contourne pas dans le jeu : le signaler (ticket), avec le message exact de la console.

### Babylon.js pour la 3D (#372)

Essai du 10/12 avec Babylon.js 9.39.0 et Vite 6.4.6, servi sur le sous-domaine avec sa vraie CSP : moteur, caméra,
collisions, chargement de deux `.glb` (dont un quantifié), rendu WebGL 2 plafonné à 30 i/s. Aucune erreur dans la
console. Le fichier `vendor-babylon` pèse 3 022 768 octets (700 Ko une fois compressé).

**Ajouter Babylon.js à un jeu créé par `bin/nouvel-interactif`** :

```bash
bin/nouvel-interactif balade "La balade"
cd interactifs/balade && npm ci
npm install --save-exact @babylonjs/core@9.39.0 @babylonjs/loaders@9.39.0   # même version pour les deux paquets
```

Dans `vite.config.js`, à côté de `modulePreload` (un seul fichier `assets/vendor-babylon-<hash>.js`) :

```javascript
rollupOptions: {
    output: {
        manualChunks(id) {
            if (id.includes('/node_modules/@babylonjs/')) return 'vendor-babylon';
        },
    },
},
chunkSizeWarningLimit: 3500,   // Ko : Babylon.js dépasse l'avertissement de Vite (500 Ko), le plafond est dans la CI
```

Les chargements à la demande de Babylon.js (shaders, extensions glTF) restent dans ce même fichier : vérifier après le
build qu'il n'y a qu'un `vendor-babylon-*.js` et pas d'autre gros fichier dans `assets/`.

- **Imports ciblés**, jamais `@babylonjs/core` entier (il embarquerait tout le moteur, même ce que le jeu n'utilise pas) :

  ```javascript
  import { Engine } from '@babylonjs/core/Engines/engine';
  import { Scene } from '@babylonjs/core/scene';
  import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera';
  import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
  import { Vector3 } from '@babylonjs/core/Maths/math.vector';
  import { CreateGround } from '@babylonjs/core/Meshes/Builders/groundBuilder';
  import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
  import '@babylonjs/core/Collisions/collisionCoordinator';   // sans lui, moveWithCollisions lève une exception
  import '@babylonjs/loaders/glTF/2.0/glTFLoader';             // chargeur .glb, voir ci-dessous
  ```

- **Chargeur glTF** : `@babylonjs/loaders/glTF/2.0/glTFLoader` **seulement** (1,64 Mo sans chargeur, 2,98 Mo avec ;
  `@babylonjs/loaders/glTF/2.0` entier fait 4,06 Mo et dépasse le plafond). Il n'enregistre aucune extension glTF :
  ajouter une à une celles dont les modèles ont besoin, par exemple
  `import '@babylonjs/loaders/glTF/2.0/Extensions/KHR_mesh_quantization'`. Un modèle qui exige une extension absente
  est refusé au chargement (« Require extension … is not available ») : le voir en développement, pas en production.
  Les modèles sont des fichiers du jeu (`public/modeles/…`, chemins relatifs : `LoadAssetContainerAsync('modeles/x.glb',
  scene)`).
- **Modèles `.glb` sans compression Draco, meshopt ni KTX2** : leurs décodeurs utilisent WebAssembly et des workers,
  que la CSP des interactifs interdit (et doit continuer d'interdire). À l'export (Blender : « Compression » décochée),
  `KHR_mesh_quantization` est autorisé (sommets en entiers, sans décodeur). Le serveur compresse les `.glb` et
  `.gltf` (`model/gltf-binary`, `model/gltf+json` ajoutés aux types compressés du `Caddyfile`, #385) : le marché de
  WorldTrip (#373) passe de 261 Ko à 34 Ko transférés (zstd ; 26 Ko en brotli, 43 Ko en gzip). La limite de poids
  du kit reste comptée sur les fichiers tels que commités.
- **Pas de moteur physique en WebAssembly** (Havok) : collisions intégrées. `mesh.checkCollisions = true` sur les murs
  et le sol, `scene.collisionsEnabled = true`, `joueur.ellipsoid` à la taille du personnage, puis
  `joueur.moveWithCollisions(deplacement)` à chaque image. Ce calcul part de la position de l'image précédente : hors de
  la boucle de rendu (plusieurs pas dans la même image, tests), appeler `joueur.computeWorldMatrix(true)` avant chaque
  pas, sinon le personnage traverse les murs. Garder la logique (vitesse, proximité, règles) dans `src/logique/`, sans
  Babylon.js, testée par `node --test`.
- **Rendu suspendu quand l'onglet est caché** et **images par seconde plafonnées sur téléphone** (30) :

  ```javascript
  let derniere = 0;
  const imageMin = 1000 / 30 - 1;   // 30 i/s au plus
  const rendre = () => {
      const maintenant = performance.now();
      if (maintenant - derniere < imageMin) return;
      derniere = maintenant;
      scene.render();
  };
  engine.runRenderLoop(rendre);
  document.addEventListener('visibilitychange', () => {
      if (document.hidden) engine.stopRenderLoop();
      else engine.runRenderLoop(rendre);
  });
  window.addEventListener('resize', () => engine.resize());
  ```

  Sur téléphone, réduire aussi la résolution de rendu (`engine.setHardwareScalingLevel(1.5)`) et la distance
  d'affichage ; pas d'ombres calculées (ombres peintes sous les objets).
- **Accessibilité** : mêmes règles que pour un canvas 2D (section suivante). **Tout le texte est en HTML par-dessus le
  canvas** (titres, étiquettes des points d'intérêt, dialogues, menus), jamais dessiné dans la scène ni par
  `@babylonjs/gui`. Le canvas a `role="img"` et un `aria-label` qui décrit la scène ; `touch-action: none` sur lui pour
  que le glisser du doigt tourne la caméra au lieu de faire défiler la page. `prefers-reduced-motion` : caméra sans
  inertie (`camera.inertia = 0`), ni balancement ni flottement.
- **Charger le moteur à la demande** (`import('./scene/monde.js')` après l'affichage de l'écran de chargement) :
  la page s'affiche aussitôt, et les 3 Mo du moteur arrivent pendant que le joueur lit l'accueil. Piège de Vite :
  l'aide aux `import()` (`vite/preload-helper`) peut tomber dans `vendor-babylon`, et la page principale importe alors
  le moteur d'emblée (`<link rel="modulepreload">` vers `vendor-babylon` dans `index.html`). La mettre à part dans
  `manualChunks` : `if (id.includes('vite/preload-helper')) return 'chargement';`, puis vérifier `index.html` après le
  build.
- **Repère droit** (`scene.useRightHandedSystem = true`) : les coordonnées de glTF, de Blender (à l'export, +Y en
  haut) et du jeu sont alors les mêmes, sans retournement par le chargeur.
- **Commandes écoutées par le jeu** (clavier, `pointer*`, `wheel` sur la zone de jeu) plutôt que par les caméras de
  Babylon.js : `scene.detachControl()` coupe alors l'écoute de Babylon.js (sinon, au doigt, il écrit « Max number of
  touches exceeded » dans la console). Exemple : WorldTrip (`interactifs/worldtrip`, #373 ; déplacement par
  `api.commandes` depuis #427 : joystick fixe en bas à droite, hors de la scène), glisser sur la scène pour la caméra,
  pincer pour le zoom.
- **Étiquettes et repères en HTML** au-dessus d'un point de la scène : à chaque image, après `scene.render()`,
  `Vector3.Project(point, Matrix.IdentityReadOnly, scene.getTransformMatrix(), camera.viewport.toGlobal(canvas.clientWidth,
  canvas.clientHeight))` donne sa position en pixels CSS (`z` entre 0 et 1 : devant la caméra). Réutiliser les mêmes
  éléments d'une image à l'autre (`transform`), ne changer leur texte que s'il change.
- **Un second personnage animé** (PNJ) à partir du même `.glb` : ``conteneur.instantiateModelsToScene((nom) =>
  `pnj-${nom}`, true)`` copie maillages, squelette et animations (`true` : matières copiées, donc teintables à part).
  **Un objet à faire disparaître** (ramassé) : un nœud nommé par objet dans le `.glb` (ne pas le joindre au décor),
  puis `noeud.setEnabled(false)`. Exemple : WorldTrip, partie 2 (`objets.glb`, Rosa). **Un même modèle à plusieurs
  endroits** (objets posés par la configuration) : un nœud par forme, construit autour de l'origine, caché ; une copie
  par placement, `noeud.clone(nom, noeud.parent)` (la géométrie et la matière sont partagées), placée puis figée
  (`freezeWorldMatrix()`) ; garder `noeud.parent` (la racine glTF). Exemple : WorldTrip, lot 2 (#387). **Des PNJ
  d'apparences différentes** : avec les matières copiées, teindre chaque copie par le nom de sa matière
  (`albedoColor`). Exemple : WorldTrip, `APPARENCES` de `src/logique/voyage.js`.
- **Personnage qui marche seul le long d'un chemin** (étapes d'un A*) : s'il ne se rapproche plus de l'étape en cours
  pendant un moment, il est coincé et l'on abandonne ; mais ce suivi doit repartir **à chaque étape atteinte**, sinon
  tout chemin de plusieurs étapes est abandonné peu après la première. Tester le suivi avec la règle du jeu, d'un
  point à n'importe quel autre. Exemple : WorldTrip, `suivreTrajet()` de `src/logique/trajet.js` (#387).
- **Mesurer** le premier affichage et les images par seconde sur un téléphone moyen, en plus de l'ordinateur.
  `Emulation.setCPUThrottlingRate` de Chrome ralentit le processeur ; Chrome sans écran (`--headless`) rend par défaut
  en logiciel (swiftshader), bien plus lent qu'un vrai processeur graphique : ses images par seconde ne disent rien.
  Exemple complet : WorldTrip (`interactifs/worldtrip/README.md`, mesures du lot 1). Pour mesurer sur le vrai
  processeur graphique sans fenêtre (un Chrome affiché ne produit aucune image quand l'écran est verrouillé) :
  `google-chrome --headless=new --use-angle=gl-egl --enable-gpu --ignore-gpu-blocklist`, puis vérifier le nom du
  processeur graphique (`WEBGL_debug_renderer_info`) ; `--disable-gpu-vsync --disable-frame-rate-limit` lève le plafond
  de 60 i/s pour voir la marge (#519).
- **Humains réalistes** (WorldTrip, #519, chaîne réutilisable) : **MakeHuman / MPFB** (extension libre de Blender)
  génère par script des humains squelettés depuis des réglages versionnés (`outils/blender/humains.py` et
  `humains.json`) ; seules les ressources CC0 du pack « makehuman_system_assets » (les personnages exportés sont CC0,
  MPFB lui-même reste un outil GPL hors du dépôt). Allégez vêtements et cheveux à un budget de triangles (Decimate),
  gardez des **matières neutres** (pas d'occlusion cuite : la lumière du jeu éclaire le personnage) et, pour teindre
  sans perdre le grain, une texture divisée par sa couleur moyenne multipliée par la couleur de la matière (facteur
  glTF que le jeu change). Animations : captures **CMU** libres reciblées par `outils/blender/mocap.py` (ASF/AMC lus
  sans greffon, cycle bouclé, sans avancer) ; jouez-les à la vitesse du personnage (foulée / durée, `cadence()` de
  `src/logique/personnages.js`) pour que les pieds ne glissent pas. Le modèle (1 Mo) est une ressource hors du build.
  Tous les réglages : « WorldTrip : décliner une ville, réglages des personnages » ci-dessous.
- **Mesurer un rendu 3D, avant et après chaque changement (#520)** : WorldTrip a un outil réutilisable par tout jeu
  Babylon.js. `src/scene/perf.js` (affiché avec `?perf=1`, **chargé par `import()` seulement avec ce paramètre** :
  les instruments de Babylon.js restent hors du jeu normal) montre les images par seconde moyennes et le **1 % le plus
  lent** (99e centile de la durée d'une image, sur 10 s), le temps d'une image côté processeur et côté carte graphique
  (`EngineInstrumentation.captureGPUFrameTime`, qui demande les imports
  `@babylonjs/core/Engines/AbstractEngine/abstractEngine.timeQuery` et `@babylonjs/core/Engines/Extensions/engine.query`),
  les appels de dessin (`SceneInstrumentation.drawCallsCounter`), les triangles (`scene.getActiveIndices() / 3`) et la
  mémoire des textures (estimation, `memoireTextures()`). Statistiques testées sans moteur :
  `src/logique/mesure.js`. Le **parcours de mesure** (`outils/mesure/parcours.mjs`) pilote un Chrome par le protocole
  DevTools (sans dépendance), passe une première fois par chaque lieu pour charger tout le décor (sinon les mesures
  dépendent de ce qui a fini de se charger), puis mesure chaque lieu 8 s et en fait deux captures.
  **Vrai processeur graphique, pas le rendu logiciel** : Chrome sans tête rend sur la carte intégrée Intel avec
  `--headless=new --ignore-gpu-blocklist --enable-gpu --use-angle=vulkan --enable-features=Vulkan` ; vérifier le champ
  `rendu` du résultat (`WEBGL_debug_renderer_info` : « ANGLE (Intel, Vulkan … ADL GT2 …) », jamais « SwiftShader »).
  Téléphone approché : la même carte, fenêtre 812 × 375, densité 3, `mobile` et `pointer: coarse` (plafond de 30 i/s
  du jeu). Chrome sans tête suit un écran à 60 Hz : sur ordinateur, 60 i/s est le plafond, la marge se lit dans le
  temps de la carte graphique.
  Si Chrome répond « WebGL not supported » (« GL_OUT_OF_MEMORY », avec Vulkan, Chrome 159, #551), passez par OpenGL :
  `--use-angle=gl` (option `--angle gl` de l'outil), sur la même carte graphique ; ne comparez que des mesures faites
  avec le même moteur. Une autre grande scène : `--scene <id>` (étapes dans `PARCOURS`). Ne modifiez pas `src/` pendant
  une mesure : Vite recharge la page.
- **Budgets par cran de qualité** : appels de dessin, triangles et mémoire des textures au plus tel seuil pour les
  crans des téléphones (`BUDGETS` de `src/logique/qualite.js` dans WorldTrip), fixés d'après les mesures avec de la
  marge, signalés par l'outil de mesure et vérifiés par un test sur les mesures de référence enregistrées
  (`outils/mesure/reference.json`). Comptez la mémoire par texture de la carte graphique (`getInternalTexture()`) et
  non par objet texture : chaque copie d'un modèle (`instantiateModelsToScene`, matières clonées) crée ses objets, qui
  partagent la même texture (WorldTrip comptait deux fois trop au Sprint 17). Remesurez après l'arrivée des
  personnages : leurs textures sont les mêmes dans tous les crans.

#### Rendu plus réaliste d'une grande scène : réglages de WorldTrip (#520)

Réglages retenus pour Marseille vers 1880, à reprendre pour décliner WorldTrip sur une autre ville (tous dans des
constantes nommées, aucune valeur cachée dans Blender : les `.blend` ne sont jamais enregistrés).

| Réglage | Valeur | Où |
|---|---|---|
| Occlusion ambiante cuite (couleurs des sommets) | distance 7 m, 64 rayons par sommet, plancher 0,42 | `AO_*` de `outils/blender/ville.py` |
| Moteur de la cuisson | Cycles sur le processeur, graine fixe, sans débruitage ; cible `VERTEX_COLORS` | `cuire_occlusion()` |
| Ce qui est cuit | décor fusionné (sol, quais, bâtiments, monuments) ; ni l'eau, ni les pièces répétées (maillages partagés), ni les personnages | idem |
| Ciel | image équirectangulaire 512 × 256 calculée au chargement, horizon = couleur de la brume, zénith tiré du bleu de la scène (saturation × 2,4, luminosité × 0,8) et atteint dès 30° de hauteur, disque du soleil net dessiné par le shader (#616) | `src/logique/ciel.js` |
| Carte d'environnement | cube 6 × 32 × 32 calculé au chargement, sol sous l'horizon | idem, `src/scene/ciel.js` |
| Lumières | ambiance `midi` : soleil 2,1 (direction `(-0,4, -1, 0,5)`), hémisphérique 0,5, environnement 1,15 (#616) | `ambiances` du plan de la scène |
| Ambiances (#520, partie 3) | `apres-midi` (défaut jusqu'à #680 : soleil à l'ouest-sud-ouest, à 27° de hauteur, chaud, 3 ; horizon éclairci de moitié (`clarte` 0,5) ; saturation +26, #616), `midi`, `matin` (ciel gris à lui, `ciel.couleur` ; soleil bas à l'est, 1,25 ; brume à 0,7 ; ombres douces 0,55 ; saturation +6), `matin-rasant` (#680, défaut des trois villes de 1880 : soleil bas de 20 à 28°, 3,4, direction propre à chaque ville ; hémisphérique 0,65 et environnement 1,3 pour les façades à l'ombre ; ombres nettes 0,12) | `ambiances` de `src/scenes/marseille/plan.json`, lues par `src/logique/ambiance.js` |
| Textures du décor (#520, partie 3) | motifs dessinés à 128 px rendus à 256 (`FIN` = 2), taches 7 % sur 32 px, grain fin 3,5 % ; pierre et tuiles : 2 m par motif (`MOTIF`) | `texture()` de `outils/blender/ville.py`, `outils/blender/monuments/formes.py` |
| Eau riche (haute) | miroir à 0,5 de la résolution, niveau 0,8, Fresnel des matières PBR ; miroir flou 16 px, eau copie de la matière du modèle en rugosité 0,12 ; vagues : carte 128 px pour 6 m, répétée dans les deux sens (#584), relief 0,5, 0,12 et 0,05 m/s ; reflet borné à 400 m de la caméra (#593) ; écume : bande de 0,9 m, répétée le long du quai | `src/logique/eau.js`, `src/scene/eau.js`, `ECUME` de `ville.py` |
| Ombres portées (haute / moyenne) | carte de 2048 / 1024 px, 44 / 32 m de côté autour du joueur, PCF moyen / bas, `setDarkness(0,35)` (0 = ombre noire, 1 = aucune), biais 0,0015, biais normal 0,02, soleil reculé de 80 m | `CRANS` de `src/logique/qualite.js`, `OMBRE` de `src/scene/rendu.js` |
| Correction tonale (haute et moyenne) | ACES ; exposition, contraste, saturation de l'ambiance (`midi` : 1,4, 1,1, +20 ; `apres-midi` : 1,5, 1,12, +26) | `tons` des ambiances |
| Anticrénelage | MSAA × 4 en haute, FXAA en moyenne | `CRANS` |
| Occlusion à l'écran (haute) | SSAO2, demi-résolution, rayon 1,2 m, force 0,7, 8 échantillons, 300 premiers mètres seulement (#593 : taches au-delà) | `SSAO` de `src/scene/rendu.js` |
| Halo du soleil sur l'eau (haute, sans mouvements réduits) | lueur : seuil 0,95 (#616 : à 0,82, un ciel clair s'y prenait autour du soleil, avec un bord net), poids 0,22, noyau 48, échelle 0,5 | `HALO` de `src/scene/rendu.js` |

- **Occlusion cuite, pas d'ombres du soleil cuites** : l'occlusion ne dépend pas de la direction du soleil, elle reste
  juste pour toutes les ambiances de lumière ; les ombres du soleil sont calculées par le jeu (cran haute et moyenne).
  Elle est **multipliée dans la couleur des sommets déjà présente** (`Col`) : aucun sommet, aucune texture, aucun
  shader de plus, donc aucun coût au rendu, dans tous les crans. Sa finesse suit celle du maillage : un mur d'un seul
  tenant du sol au toit s'assombrit en dégradé vers son pied ; un sol maillé tous les 10 m ne montre pas l'ombre fine
  au pied des murs (il faudrait l'affiner, au prix de triangles).
- **Coût de génération** : la cuisson fait passer `blender -b -P outils/blender/marseille.py` de 22 s à 80 s ; les
  modèles détaillés grossissent d'environ 18 %.
- **Personnages** : jamais de lumière cuite ; ils sont éclairés par le soleil, le ciel et la carte d'environnement
  (matières PBR).
- **Ombres et post-traitement avec Babylon.js (#520, partie 2)** : seulement dans les crans qui les supportent
  (WorldTrip : haute et moyenne), et **coupés en premier** par la baisse automatique. Pièges rencontrés :
  - **Matières figées** (`material.freeze()`) : elles ne se recompilent plus, ni pour recevoir une ombre ni quand le
    post-traitement prend la correction gamma (`imageProcessingConfiguration.applyByPostProcess`). À chaque
    changement : `unfreeze()`, une image, puis `freeze()` (`degeler()` de `src/scene/rendu.js`).
  - **Shader maison** (ici le ciel, `ShaderMaterial`) : il n'est pas touché par la correction d'image des matières ;
    avec le post-traitement, ses couleurs doivent passer en linéaire (`pow(c, 2.2)`), sinon il est délavé.
  - **Une seule carte d'ombre qui suit le joueur** (`DirectionalLight.shadowFrustumSize`, `autoUpdateExtends =
    false`, position recalée par pas d'un texel) : moins chère qu'une cascade complète, sans scintillement.
  - **Ombres d'instances** (`createInstance`, passants) : coûteuses en appels de dessin dans la carte d'ombre ;
    WorldTrip ne les fait pas porter.
  - Un disque d'ombre peint sous un personnage (crans légers) doit disparaître quand les vraies ombres sont là.
  - **Ombre peinte = mélange, jamais une couleur de sol** (#714) : un disque opaque « un peu plus foncé que le sol » devient une tache
    claire sur le premier sol plus sombre. Noir, sans lumière (`unlit`), opacité fondue dans les sommets ; une instance (`thinInstance`)
    par personnage dans un seul maillage : un appel de dessin pour tous.
  - **Sol lissé et sol dessiné** : une case de relief est dessinée en deux triangles ; l'interpolation bilinéaire s'en écarte jusqu'à 30 cm
    en pente. Tout ce qui se voit se pose sur les triangles, les pieds comme les ombres (`hauteurAffichee()` de WorldTrip).
    Ne devinez pas la diagonale : à égalité, l'outil 3D choisit au gré de ses arrondis (jusqu'à 2 m d'écart, #814). Relevez-la dans le modèle livré
    (`outils/relief.mjs` de WorldTrip), ou écrivez vous-même les triangles à la construction.
  - Poids : ombres, `DefaultRenderingPipeline` et `SSAO2RenderingPipeline` ajoutent environ 0,3 Mo au moteur.
- **Matières, eau et ambiances (#520, partie 3)** :
  - **Chaîne de textures** : dessinées par script (fonctions `dessin(x, y)` de Blender, domaine public), teintées par
    la couleur des sommets (une texture claire sert à toutes les façades), partagées entre les lots (une texture
    `pierre` pour les quais et les monuments). Coordonnées de texture en mètres / taille du motif, calculées à la
    construction. Les mipmaps font les niveaux de détail ; le modèle allégé n'a pas de texture. Pas de KTX2 tant que
    les textures tiennent en quelques Mo : le transcodeur Basis pèse plus que le gain.
  - **Ambiances dans la configuration** de la scène, jamais en dur. Une lumière basse se règle ville par ville, selon l'orientation des façades (#680, « Recette d'une ville : la lumière » du README de WorldTrip). **Le ciel est un décor, pas l'interface** (#616) :
    prenez sa couleur dans la scène, le thème seulement en repli ; une couleur de texte du thème donne un ciel gris. L'occlusion cuite ne dépendant pas du soleil, une ambiance n'oblige pas à régénérer les
    modèles.
  - **Miroir d'eau** (`MirrorTexture`) : plan `Plane(0, -1, 0, hauteur de l'eau)`, liste des maillages par
    `renderListPredicate` (gros maillages seulement : pas d'instances), réservé au cran le plus haut. Le plan d'eau
    d'un modèle Blender n'a pas de coordonnées de texture : on les calcule au chargement depuis les positions.

### WorldTrip : décliner une ville, réglages des personnages (#519)

> **Avant de commencer une ville, lire [« Recette d'une ville : par où commencer »](../../interactifs/worldtrip/README.md#recette-dune-ville--par-où-commencer)** (README du jeu) : la liste
> des recettes à suivre (lumière, vue au loin, passants, ligne « À faire », fin de niveau, fiche), les tests de trajets et l'essai « Suivre un lead » (#781).

Les personnages de WorldTrip (joueur, coéquipiers, PNJ, passants, compagnon Lou) sortent d'une seule chaîne réglée par
fichier : pour une autre ville ou une autre époque, on change les réglages, pas le code. Références : README du jeu
(`interactifs/worldtrip/README.md`, sections « Personnages réalistes »), réglages
`interactifs/worldtrip/outils/blender/humains.json`, résultat `src/personnages.json` (écrit par le script, lu par le
jeu et les tests), licences `LICENCE-GRAPHISMES.md`. La lumière, les ombres et les matières du décor sont réglées par
#520 (« Rendu plus réaliste d'une grande scène » ci-dessus : ambiances, matières, eau) ; la caméra par #517 et #518 :
aucun réglage de caméra propre aux personnages.

**Outils** (une fois par machine, rien dans le dépôt) : Blender 5.2 (5.2.6 utilisé), extension **MPFB 2.0.18**
(`blender --online-mode --command extension install mpfb --enable`), pack **« makehuman_system_assets »** (CC0, 267 Mo)
décompressé dans `~/.config/blender/5.2/extensions/.user/blender_org/mpfb/data/`. Captures de mouvement : fichiers
ASF/AMC de la base CMU, versionnés dans `outils/mocap/cmu/`. N'utilisez que des ressources dont le fichier porte « This
asset was explicitly released as CC0 » (vérifiez-le fichier par fichier, notez-les dans `LICENCE-GRAPHISMES.md`) ;
jamais Mixamo.

**Générer** (depuis `interactifs/worldtrip`) : `blender -b --factory-startup -P outils/blender/humains.py [-- clé…]`
(5 humains en moins d'une minute ; un seul Blender lourd à la fois sur la machine), puis depuis la racine
`bin/publier-ressources interactifs/worldtrip` (copie hors Git, met à jour les deux manifestes), `npm test`,
`npm run build`, version du manifeste montée.

**Costumes vus de près** (photo souvenir, #653) : `outils/blender/costumes1880.py` et `costumes1880.json` partent d'un
personnage de `humains.json` et ajoutent les `formes` de visage de l'avatar (cibles MakeHuman → formes glTF), une coiffe
tournée d'après un `profil`, des pièces taillées dans le corps et une pose. Pour une autre époque : un autre fichier de réglages.

**Un personnage qui manipule des objets** (photographe de WorldTrip, #654) : `outils/blender/photographe.py` calcule les bras
d'après l'objet à saisir (`calculer_pose()` : une main hors de portée arrête le script) et exporte deux modèles dont les
animations ont **les mêmes noms**, à jouer ensemble : le corps d'un côté, les pièces de l'autre. Un tissu : simulé une fois dans
Blender, puis quelques formes (`morph targets`) entre lesquelles le jeu passe. Pièges de l'export glTF de Blender 5.2 : les
pistes constantes sont retirées (garder `export_optimize_animation_keep_anim_object`), et le poids des formes animées par pistes
sort figé (le script l'écrit lui-même dans le fichier) ; deux quaternions de signes opposés font vriller une main.

**Prendre une photo de la scène** (WorldTrip, #653, `src/scene/photo.js`) : pas besoin d'un second moteur ni de
`preserveDrawingBuffer`. Dans une même tâche du navigateur : `engine.setSize()` à la taille voulue, caméra déplacée,
`scene.render()`, `drawImage(canvas)` vers un canvas 2D, puis `engine.resize()` et la vue du joueur rendue de nouveau ; le joueur ne
voit rien. Pièges : attendre que **toutes** les matières ajoutées soient prêtes (`mesh.isReady(true)`, ombres comprises), sinon une
pièce manque sur l'image ; remettre à zéro la mesure de fluidité, sinon la qualité baisse après la photo. Le téléchargement
est un lien `download` vers un `Blob` : ni appel réseau, ni stockage. **Genre du profil** (`api.auth.genre()`) : il ne sert que
sur l'appareil du joueur ; aux autres, n'envoyer que ce qu'il faut dessiner (ici la tenue).

**Une courte séquence filmée dans la scène** (photographe de WorldTrip, #655) : les plans sont des données (`src/logique/sequence.js` :
geste, cadres paysage et portrait, texte, sons) et une fonction pure donne l'état à l'instant `t` ; la boucle de rendu ne fait que
l'afficher, l'animation est posée à l'instant voulu (`goToFrame()`), jamais laissée courir. « Passer » (bouton et Échap) dès la
première image. Le temps vient des images rendues, plafonné : un onglet caché met en pause. Pièges : un mur peut couper le cadre
(tester chaque plan à chaque lieu possible), compiler les matières avant la première image, et **un son de moins de 4 Ko est mis en
`data:` par Vite, ce que la CSP refuse** : `assetsInlineLimit` dans `vite.config.js` le garde en fichier.

**La même séquence chez toute une équipe** (WorldTrip, #656, `src/logique/photo-equipe.js`) : écrire l'heure de départ dans
`partie.etatPartage`, un peu en avance, et lire le temps à `api.horloge.maintenant()` ; un signal, lui, est perdu pour qui arrive
en retard. Toujours borner l'attente, ne plus attendre un joueur parti, et prévoir un départ sans réseau. **Mouvements réduits** :
une image fixe par plan avec les mêmes textes, plutôt que rien. **Écran partagé** (`modeBorne` ou `api.poste.actif`) : ni
téléchargement ni image laissée à l'écran ; l'effacer aussi sur `pagehide`, sinon « Précédent » peut la rendre. Une séquence
de plus de 20 s qui se joue seule appelle `api.poste.signalerActivite()`, sinon « Toujours là ? » la coupe.

**Proposer le niveau suivant sans quitter le jeu** (WorldTrip, #684, `src/logique/fin-niveau.js`) : prendre l'ordre dans
`api.difficultes.declaration()` et ne garder que les niveaux de `api.difficultes.proposes()`, jamais un nom dans le code. Seul, régler
le niveau de la partie suivante avant son départ (`partie.regler({ difficulte })`). À plusieurs, le niveau d'une partie est **figé** à
sa première épreuve (`DIFFICULTE_FIGEE`) : le jeu garde alors le niveau joué dans `partie.etatPartage`, et le serveur continue de juger
`difficulte` au niveau de départ. Une règle de gamification qui dépend du niveau demande donc une nouvelle partie.
Un compteur qui repart à zéro au niveau suivant passe pour une perte : montrer aussi celui du niveau fini, et ne pas refermer ce que le
joueur avait ouvert (WorldTrip, #695). À plusieurs, décider d'après l'état partagé, jamais d'après la mémoire de chacun : sinon deux
joueurs voient deux décors différents.

**Tout message important se voit et s'entend** (WorldTrip, #685, `src/logique/avis.js`) : `api.accessibilite.annoncer()` n'écrit que
pour les lecteurs d'écran. Un joueur qui voit l'écran n'en sait rien : prévoir à côté un équivalent visible (carte de quelques secondes,
sans focus, qui attend la fin d'un panneau). La carte ne porte pas d'`aria-live`, sinon le message est lu deux fois. Dire aussi à tout
moment ce qu'il reste à faire, sans passer par un personnage d'aide. Une étiquette posée sur la scène évite les boutons des bords,
mesurés à l'écran, et pas seulement les bords de l'écran.

**Dire à tout moment quoi faire** (WorldTrip, #690, `src/logique/objectif.js`) : calculer un seul objectif courant, dans une fonction sans
DOM, et le donner à tout ce qui guide (ligne à l'écran, repère, carte, personnage d'aide) : ils ne se contredisent plus. La phrase commence
par un verbe et tient en deux lignes à 360 px : tester chaque étape des vraies données, et mesurer les phrases les plus longues au
navigateur. Un texte qui guide est public : jamais plus précis que la consigne. Une aide proposée d'elle-même s'espace après chaque refus.
Une phrase écrite dans la configuration (« Cherchons d'abord ce billet ») n'est dite que si l'objectif courant le demande encore, et une bulle
disparaît quand son objectif change (#708) ; tester « déjà fait » sur chaque étape des vraies données.

**Un guide à plusieurs** (WorldTrip, #691) : un personnage d'aide se calcule chez chaque joueur, sans rien envoyer. Seul ce qui fait avancer
l'équipe va dans l'état partagé (`partie.etatPartage`), rattaché à l'épreuve et à l'étape en cours pour qu'une vieille information ne compte
plus, et relu sans confiance. Il ne parle pas pendant un message vocal : `api.voix` donne `parle` et `micro` dans `onEtat()`.

**Une recherche d'équipe** (WorldTrip, #767) : dire dès le départ que chacun peut partir de son côté et que ce que l'un trouve compte pour tous, sinon tout le monde cherche au même endroit. Un indice qui coûte des points dit d'abord **où aller**.
Ce que l'un trouve entre dans le carnet de tous, avec son nom (#770) : le garder dans l'état partagé pour toute la partie, pas seulement pour l'étape, et
le recopier à chaque lecture (un joueur absent le reçoit en revenant). Ne pas garder le nom d'un coéquipier dans la mémoire d'un autre joueur.
Ce qu'un joueur a trouvé seul ne compte pas dans la partie (#840) : garder à part, dans `api.memoire`, ce qu'il trouve dans la partie, avec son identifiant (`partie.etat().groupe`), et n'avoir
qu'une fonction qui dit quel carnet compte. Essayer à deux avec un joueur qui a déjà joué seul : deux joueurs neufs ne montrent pas ce défaut.

**Signaler ce que le guide ferait manquer** (WorldTrip, #811) : quand l'objectif emmène loin d'un objet utile et tout proche, le personnage d'aide le fait remarquer une
fois, avant de parler de l'objectif, sans jamais dire les deux à la suite. Sa bulle, comme un bloc déplié du HUD, ne couvre pas ce qu'elle montre.

**D'une épreuve d'équipe à la suivante** (WorldTrip, #769) : une ligne qui change ne se voit pas. Dire à chacun que c'est gagné, ce qui vient et qui décide.
Garder ces annonces dans une file, montrée une fois l'écran libre ; au retour d'une veille, l'état peut déjà porter l'épreuve suivante : comparer les
rangs pour ne pas manquer la fin de la précédente. Tester avec `Page.setWebLifecycleState` (Chrome), page gelée pendant que l'autre joueur avance.

**Un humain = une entrée de `personnages`** dans `humains.json` :

| Clé | Rôle | Valeurs actuelles |
|---|---|---|
| `fichier` | `ressources/modeles/<fichier>` | `personnage.glb`, `homme.glb`, `femme.glb`, `femme1880.glb`, `ancien.glb`, `compagnon.glb` |
| `phenotype` | corps MakeHuman (0 à 1) : `gender`, `age`, `muscle`, `weight`, `proportions`, `height`, `cupsize`, `firmness`, `race` | joueur : genre 0,62, âge 0,42 (adolescent, 1,59 m) ; homme 1,0 / 0,55 (1,79 m) ; femme 0,0 / 0,5 (1,59 m) ; ancien 1,0 / 0,9 (1,67 m) ; Lou 0,8 / 0,15 (1,22 m) |
| `corps` | maillage simplifié (`proxy`), peau (`.mhmat`), couleur de base | `male1591` (hommes, Lou), `female1605` (femmes) ; peaux `young_caucasian_male`, `middleage_…`, `old_…`, `young_caucasian_female` |
| `yeux`, `sourcils`, `cheveux` | `.mhclo`, budget `triangles`, `couleur` | yeux `low-poly` ; sourcils 200 triangles ; cheveux 1 000 à 1 400 |
| `costume` | `.mhclo`, `triangles` (2 600), `pieces` : `vetement`, `pantalon`, chacune `repere` (couleur ou liste de couleurs de la texture qui la désigne), `couleur`, `detail` (garder le grain) | t-shirt et jean `male_casualsuit06` (joueur), `male_casualsuit03`, `male_casualsuit05`, `female_elegantsuit01` |
| `chaussures`, `chapeau` | `.mhclo`, `triangles` (500, 900), `couleur` ; `gonfler` (m) : le chapeau s'écarte pour que les cheveux ne le percent pas | `shoes01` à `06`, `fedora01` (gonfler 0,012 joueur, 0,018 Lou) |
| `accessoires` | `true` : foulard (coquille du crâne à 18 mm), casquette (14 mm, visière), tablier (12 mm sur le costume), hauteurs relatives à la taille | PNJ et joueur |
| `robe` | robe de 1880 (#728, `outils/blender/robe.py`) : `ourlet` (part de la taille), `evase`, `tournure` (m), `pas` (longueur des pas), une couleur par pièce (`jupe`, `chemisette`, `tablier`, `chale`, `foulard`, `bonnet`, `chapeau`, `cheveux` pour le chignon) ; à la place d'`accessoires` | `femme1880` |
| `sac`, `ombre` | sac à dos (couleur, `taille` en m), nom de la matière de l'ombre peinte | joueur, Lou |
| `lunettes` | monture et verres teintés dessinés devant les yeux : `couleur`, `verres`, `rayon` (0,021 m), `avance` (0,012 m) | joueur (avatar) |
| `coiffures` | coupes supplémentaires (`cheveux_<coupe>` : `.mhclo`, `triangles`), cachées sauf celle de l'avatar | joueur : `short01`, `short04`, `bob01`, `bob02`, `long01`, `afro01`, `ponytail01` |
| `gestes` | ajoute `saut`, `non`, `oui`, `signe`, `danse` (posés par le script) | Lou |
| `loin` | part des triangles de la version de loin | 0,25 (PNJ), 0,2 (joueur) |
| `textures` | côté maximal des textures (px) | 512 (PNJ, Lou) ; 1 024 par défaut (joueur) |

**Budgets et textures** (contrôlés par `tests/personnages.test.js`) : au plus 9 500 triangles vus par humain (une seule
coupe, accessoires compris), version de loin au plus 2 500 (PNJ) et au plus le quart ; 53 os (squelette
« game_engine » de MPFB, 64 au plus). Allègement par Decimate, poids des os gardés. Textures « détail » : la texture
MakeHuman divisée par sa couleur moyenne (moyenne à 80 % de gris), multipliée par la couleur de la matière que le jeu
change (apparences, avatar) ; cheveux en niveaux de gris adoucis (0,8 ± 60 %, une texture teinte ne colore plus les
cheveux) ; transparence tout ou rien et couleurs sur 16 niveaux (PNG bien plus léger, rendu identique). Peau 1 024 px
(512 PNJ) et costume 1 024 px en JPEG qualité 85, cheveux 512 px PNG, sourcils 256 px PNG, yeux 256 px, cartes de
normales 512 (costume) et 256 (chaussures). Ni Draco, ni meshopt, ni KTX2 (la CSP interdit le wasm). Poids obtenus :
joueur 2,3 Mo (huit coupes), PNJ 0,8 à 0,9 Mo, Lou 0,7 Mo.

**Matières neutres** : ni métal, ni émission, ni occlusion cuite ; rugosité peau 0,6, cheveux 0,55, sourcils 0,7,
yeux 0,3, chaussures 0,6, vêtements 0,85, chapeau, foulard, casquette et tablier 0,9, lunettes 0,4, verres 0,15.
Cheveux et sourcils en transparence coupée (`alphaMode: MASK`). Une matière par pièce, mêmes noms pour tous les humains
(`peau`, `cheveux`, `cheveux_<coupe>`, `sourcils`, `yeux`, `vetement`, `pantalon`, `chaussures`, `chapeau`,
`casquette`, `foulard`, `tablier`, `lunettes`, `verres`, `sac`, `ombre-personnage`) : le jeu les teint et les cache par
leur nom (pas de tiret dans un nom de pièce : le jeu lit la fin du nom des copies).

**Animations** (30 images par seconde, `IPS` du script) : `marche` = CMU 07_12 (marche rapide), `course` = CMU 16_46
(course légère, buste peu penché), reciblées par `outils/blender/mocap.py` (`CORRESPONDANCE` des os dans `humains.py`,
mains qui suivent l'avant-bras) ; cycle entre deux passages de la cuisse gauche le plus en avant, boucle refermée, sans
avancer, pieds au sol. `repos` (2 s) et `interaction` (1 s) posées ; gestes de Lou : saut 0,8 s, non 1 s, oui 0,7 s,
signe 1,2 s, danse 2 s (les durées de `GESTES` de `src/logique/compagnon.js`). Vitesses du jeu : marche 2,2 m/s,
course 4,6 m/s (`deplacement.js`), Lou × 1,2 et × 1,1. Vitesse de lecture = vitesse / (foulée / durée), bornée de
0,3 à 2,5 (`cadence()`) : joueur 1,60 m en 0,87 s et 2,54 m en 0,67 s ; homme 1,84 et 2,93 m ; Lou 1,19 et 1,90 m.

**Niveaux de détail** (`src/logique/personnages.js`) : version de loin au-delà de 30 m en cran « haute », 22 m
« moyenne », 14 m « basse », 10 m « minimale », marge de 10 % (hystérésis) ; passants de loin en une matière unie
(couleurs par sommet). Ne chargez que les modèles utiles (`modelesNecessaires()`) et gardez les modèles des PNJ hors
de la scène (`estEnScene()`).

**Apparences d'une ville** : `APPARENCES` (`src/logique/voyage.js`) donne à chaque costume d'époque son modèle
(`modele`), ses couleurs par pièce et ses `accessoires` ; les passants prennent les `SILHOUETTES` de `vie.js`. Pour
une autre ville : de nouvelles apparences (et au besoin un nouvel humain dans `humains.json`, avec un costume du pack),
les mêmes captures et les mêmes budgets.

**Un vêtement long** (#728) : attaché au bassin, il laisse passer les jambes ; attaché aux jambes, il devient un pantalon. Lui donner ses propres os,
et calculer leur mouvement à la fabrication, image par image, d'après la place des jambes : rien à calculer dans le jeu. Mesurer ce qui traverse
encore, et raccourcir les pas. Penser à la pose assise.

**Avatar du joueur** (`src/logique/avatar3d.js`) : couleurs de peau, de cheveux et de tenue du catalogue de l'avatar
(`api.avatar.couleurs()`), coupe → coiffure (rasés `short01`, courts `short02`, hérissés `short04`, frange `bob01`,
mi-longs `bob02`, longs `long01`, bouclés `afro01`, chignon `ponytail01`), accessoire → lunettes (avec verres teintés
pour les lunettes de soleil), chapeau, foulard ou casquette ; yeux, bouche et forme du visage ne sont pas repris (trop
petits à la distance de la caméra). À plusieurs, le t-shirt garde la couleur du rang du joueur.

**Mesurer** : sur un processeur graphique intégré (Intel UHD), jamais SwiftShader (voir « Mesurer » plus haut),
1920 × 1080 en cran « haute » (objectif ≥ 50 i/s, 1 % le plus lent ≤ 33 ms) et téléphone approché (812 × 375,
densité 3, cran « basse » : 30 i/s tenus, 1 % le plus lent ≤ 50 ms), avant et après, sur un parcours fixe. Chiffres de
référence : README du jeu.

#### WorldTrip : lieux nommés sur la carte, rejoindre un coéquipier (#529)

Ce que la carte nomme vient **du plan de la scène**, rien n'est écrit dans le code du jeu pour une ville :

- `lieux` (voyage rapide, déjà présents) : nommés sur la carte agrandie, découverts en plein, à découvrir en pointillé
  (leur nom est de toute façon dans la liste « Voyage rapide ») ;
- `ferry.embarcaderes[].passeur` : un rond turquoise nommé du nom du bateau ;
- `reperes` (facultatif) : `[{ "id", "nom", "x", "z" }]`, un losange nommé où le voyage rapide ne mène pas (marché,
  église…). Un repère sans identifiant, sans nom ou sans position est ignoré.

Les noms ont une taille constante à l'écran (12 px) ; un nom qui en chevaucherait un autre est sauté et revient quand
on rapproche (`nomsLisibles()`, `src/logique/carte.js`) : déclarez d'abord, dans `lieux`, ceux qui comptent le plus.
À plusieurs, chaque coéquipier de la destination a une pastille à sa couleur de rang (`--nv-joueur-<n>`) avec son
initiale, ramenée au bord de la mini-carte s'il est plus loin ; la carte agrandie propose « Aller près de <joueur> »
(point marchable atteint en marchant depuis lui, jamais dans l'eau, un mur ou un quartier fermé ; fondu de 200 ms,
aucun avec les mouvements réduits ; pas pendant la traversée du ferry ni quand il est à bord ; 5 s entre deux).

### Accessibilité du canvas (règle)

Un canvas est une image muette pour un lecteur d'écran et ne reçoit pas le clavier par défaut. Modèle à suivre :
Dévoilement (`interactifs/devoilement/src/main.js`).

- **Le canvas est une image décrite** : `role="img"` et un `aria-label` qui dit ce qu'on voit, mis à jour quand la
  scène change. Avec Phaser, créer le canvas soi-même et le passer au jeu (`new Phaser.Game({ canvas, type:
  Phaser.WEBGL, … })`), ou poser les attributs sur `game.canvas` après le démarrage.
- **Annonces** : un élément `aria-live="polite"` hors du canvas reçoit, en texte, ce qui se passe (objet trouvé, tour du
  joueur, fin de partie). Jamais une information donnée seulement par le dessin, la couleur ou le son. Piège : pendant
  qu'un `<dialog>` est ouvert par `showModal()`, tout le reste de la page est inerte, **zone d'annonce comprise** :
  `api.accessibilite.annoncer()` (#454) écrit alors dans une zone du panneau ouvert ; une annonce écrite à la main dans
  `#annonce` serait perdue. Un texte durable du panneau (réponse d'un personnage) peut aussi aller en
  `aria-describedby` du bouton qui prend le focus. Autre piège : l'événement `close` d'un `<dialog>` arrive après
  `close()` ; pour savoir si un panneau est ouvert, lire `dialog.open`.
- **Commandes en `<button>` HTML hors du canvas** (flèches, actions, pause, son), avec un libellé (`aria-label`) et
  `aria-pressed` pour les bascules ; zones de toucher de 44 px au moins (voir Smartphones). Les menus, règles, scores et
  écrans de fin sont aussi en HTML, pas dessinés.
- **Un équivalent clavier pour chaque geste** : clic ou toucher sur une case → la sélectionner aux flèches et valider
  par Entrée ; glisser → touches ; survol → focus. Les touches sont rappelées à l'écran (masquées sur petit écran).
  Désigner un point libre d'une image (sans cases) : viseur déplacé aux flèches, position annoncée en texte, comme les
  7 différences (`interactifs/sept-differences/src/logique/viseur.js`, #233).
- **Phaser capture le clavier de toute la page** : une touche déclarée par `addKey`, `addKeys` ou `createCursorKeys`
  appelle `preventDefault` partout, et Espace ou Entrée n'activent plus les `<button>`. Déclarer les touches sans
  capture (`this.input.keyboard.addKeys('UP,DOWN,LEFT,RIGHT', false)`), ou `this.input.keyboard.disableGlobalCapture()`.
- **`prefers-reduced-motion`** : le lire au démarrage (`matchMedia('(prefers-reduced-motion: reduce)')`) et couper
  tremblements de caméra, particules, défilements automatiques, clignotements ; raccourcir les interpolations (tweens).
- **Son** : coupé par un bouton visible ; jamais d'information donnée seulement par le son. Le navigateur ne démarre
  l'audio qu'après un geste du joueur (Phaser le gère).

### Poids et performances

- **Limites vérifiées par la CI** (`bin/check-poids-interactifs.sh`, octets non compressés, tels que commités) :
  - fichier du moteur (`vendor-<moteur>-*.js`) : **2 000 000** (Phaser 4.2.1 en pèse 1 684 942) ; pour le moteur 3D
    Babylon.js, **3 500 000** (fonction `plafond_moteur` du script, #372 : 3 022 768 avec le chargeur glTF) ;
  - tout le reste du JavaScript du build : **1 000 000** (500 000 jusqu'au 27/12 ; le quiz, avec React, en pèse 158 545, WorldTrip près de 500 000) ;
  - le dossier entier du build (images, sons, polices compris) : **10 000 000** (WorldTrip : 4,3 Mo, Dévoilement : 3,1 Mo, mesurés le 22/12).

  Pourquoi : le build est commité dans le dossier de chaque jeu, le moteur est donc recopié par jeu (sans cache commun
  entre jeux) ; une borne ou un téléphone télécharge tout au premier lancement. Le serveur compresse (zstd, brotli,
  gzip) le JavaScript, le CSS, le HTML, le SVG, les polices et les modèles 3D glTF : Phaser arrive en moins de 400 Ko.
  Les images (PNG, JPEG, WebP) et les sons, déjà compressés, passent tels quels. Les photos d'œuvres et vidéos viennent de la médiathèque, par la
  configuration, pas du build. Relever une limite = la changer dans le script, avec la raison, dans une PR relue.
- **Images** : planches de sprites (atlas) plutôt que des centaines de fichiers ; WebP ou PNG optimisé ; tuiles à la
  taille d'affichage. **Sons** : OGG ou MP3 courts, pas de WAV.
- **Graphismes d'un jeu : 3 Mo au plus** (décision du porteur, #264) pour toutes ses images (décors, tuiles,
  personnages, illustrations), optimisées par un outil noté dans le README du jeu (pngquant, oxipng, WebP, ou
  quantification en palette avec Pillow comme les Archives oubliées) ; poids avant et après optimisation donné dans
  chaque PR qui en ajoute. Décors rendus en 3D (Blender) : la scène est décrite par un **script** versionné qui la
  reconstruit et la rend ; les `.blend` et rendus bruts restent hors du dépôt (dossier `blender/` ignoré par git).
  Exemple : `interactifs/archives-oubliees/outils/blender/`.
- **Rendu** : `type: Phaser.WEBGL` (repli `Phaser.AUTO` si une borne n'a pas WebGL) ; `fps: { limit: 30 }` suffit à un
  jeu de plateau et ménage les téléphones ; mettre en pause ce qui ne bouge pas.
- **Mesurer tôt** sur un téléphone d'entrée de gamme et sur la borne, pas seulement sur un ordinateur.
- **Premier écran sur téléphone** (#450) : `bin/mesurer-chargement [<id>…] [--profil 4g|4g-lente] [--lancement]
  [--detail]` sert `public/` en local (brotli, sans cache), ouvre chaque jeu dans Chrome sans tête aux débit, latence
  et processeur d'un téléphone (profils de Lighthouse) et donne le temps jusqu'au premier titre ou bouton dessiné par
  le jeu, les octets transférés à cet instant et une fois le réseau calme ; `--detail` liste chaque fichier reçu.
  L'API est simulée (404 partout, joueur invité ; `--lancement` : `?nv=` avec une configuration vide). Prérequis :
  Chrome et `npm ci` dans `tests/parties`. Tableau des jeux actuels : `docs/projet/interactifs.md`, « Poids et
  premier écran sur téléphone ». Ce qui garde le premier écran léger : **moteur chargé après l'accueil** (`import()`
  du module de jeu, moteur isolé par `manualChunks`, et pour Vite l'aide `vite/preload-helper` hors du moteur, comme
  dans `interactifs/worldtrip/vite.config.js`), images d'un niveau chargées à ce niveau, ressources lourdes à la
  demande (« Ressources lourdes »). La librairie demande déjà le manifeste et le lancement ensemble (0.76.0).
- **Images montrées pendant un gros chargement** (WorldTrip, #622) : une image demandée à son affichage passe après les
  modèles 3D et arrive plusieurs secondes plus tard sur un téléphone. Demandez-la d'avance avec
  `fetchpriority="high"`, une à la fois ; réservez sa place (`aspect-ratio`) pour que le texte ne bouge pas ; cachez ce
  qui se pose dessus (repères) jusqu'à `load` ; prévoyez l'échec. Exemple : `interactifs/worldtrip/src/affichage/images.js`.
- **Exemple complet** : « Les Archives oubliées » (`interactifs/archives-oubliees`, #260) : salle isométrique (carte
  Tiled), logique du monde séparée et testée (`src/monde/` : projection, collisions, profondeur), Phaser chargé à
  la demande (`import()` à l'entrée dans la salle), aucune entrée Phaser (clavier et joystick écoutés dans la page),
  canvas créé par la page (`role="img"`), panneau d'examen en `<dialog>`, `?fps` pour afficher les images par seconde.
  Mesuré le 01/12 : 60 images/s sur ordinateur et en émulation de téléphone (processeur ÷ 6), 0,4 à 1 ms de calcul
  par image ; moteur 1 481 669 octets (340 Ko gzip), JavaScript du jeu 18 Ko.

### Durée de la CI

La CI reconstruit chaque jeu à chaque PR. Mesuré le 01/12 : le job « Librairie JS et quiz » dure 21 s, dont 4,5 s pour
les quatre interactifs actuels. Un jeu à moteur ajoute environ 12 s de `npm ci` sans cache (plus de 100 Mo de
dépendances) et 2 à 3 s de build : huit jeux Phaser ≈ 2 min sans cache. Parade en place : le cache npm de la CI couvre
les `package-lock.json` de tous les interactifs (`npm ci` tombe à 1 s par jeu), soit moins de 30 s pour huit jeux. Si
cela ne suffit plus : ne reconstruire que les jeux dont le dossier a changé (moteurs partagés compris).

Les tests d'un jeu s'allongent de plusieurs minutes ? Ne les ignorez pas en CI : répartissez-les en tâches parallèles,
comme WorldTrip (#794 : `node --test --test-shard=1/4 …`, job `worldtrip` de `ci.yml`).

## Jeu multijoueur : sa partie automatique à 2 joueurs (#456)

**Tout nouveau jeu multijoueur a son plan et son script de partie à 2**, lancés avant sa recette (et après chaque
ticket qui touche son multijoueur) : `tests/parties/plans/<jeu>.md` (le scénario : entrée par code et par lien, départ
commun, une action de chaque joueur vue par l'autre, veille et rechargement, fin identique), puis
`tests/parties/specs/<jeu>.spec.js`, à partir des helpers génériques de `tests/parties/lib/navinum.js`. Lancement :
`bin/parties-test <jeu>` (voir `tests/parties/README.md`). Pour que le script trouve ses repères, gardez des libellés
et des rôles accessibles stables (boutons nommés, compteurs lisibles) : ce sont eux que lit le script, comme un
lecteur d'écran.
Jeu dessiné dans un canvas (Phaser, Babylon) : ce qui se passe dans le canvas (position d'un autre joueur, objet
déplacé) se lit dans le temps réel reçu par l'autre page (`tempsReel`, `deplacementVu` des helpers) ; donnez un type
stable à vos signaux (`pos`, `position`). Ce qui ne se voit ni dans la page ni dans le temps réel (une caisse
rangée, une énigme résolue au bout d'un trajet) n'est pas encore couvert : c'est la limite actuelle de l'outil.

## Accessibilité : liste de contrôle de la recette (#454)

À passer pour chaque jeu, au clavier seul puis avec un lecteur d'écran (Orca sous Linux, NVDA sous Windows, VoiceOver
sur iPhone), en plus de la recette smartphone ci-dessous. Le canvas a ses règles propres :
[Accessibilité du canvas](#accessibilité-du-canvas-règle).

- **Tout se joue au clavier** : Tab atteint chaque bouton de chaque écran (accueil, partie, cartel, quiz, pause, fin),
  dans l'ordre de lecture ; aucun élément caché (`hidden`, largeur nulle) ne prend le focus ; chaque geste a sa touche.
- **Focus visible** partout : le thème le donne (`.nv :focus-visible`, `--nv-focus`) ; un `outline: none` sans
  `box-shadow: var(--nv-focus)` à la place est interdit (sauf sur un titre qui reçoit le focus pour être lu).
- **Chaque bouton a un nom** : son texte, ou un `aria-label` pour une icône seule ; `aria-pressed` pour une bascule
  (pause, son) ; les emoji décoratifs en `aria-hidden="true"`.
- **Annonces** par `api.accessibilite.annoncer()` : début et changement de manche ou de tour, score gagné, bonne ou
  mauvaise réponse, joueur parti ou revenu, fin de partie et résultat. Quand un écran remplace le précédent et que le
  focus va à un bouton, le résultat est annoncé (le lecteur ne lit que le bouton). Pas d'annonce à chaque seconde d'un
  compte à rebours (`role="timer"` avec `aria-live="off"`), seulement aux seuils.
- **Panneaux** : un `<dialog>` ouvert par `showModal()` (focus piégé et rendu par le navigateur, Échap le ferme) ; un
  panneau en `div` (`role="dialog"`, `aria-modal="true"`) passe par `api.accessibilite.pieger(panneau)` et appelle
  `liberer()` à la fermeture. À l'ouverture, le focus va dans le panneau ; à la fermeture, il revient où il était.
- **Pas d'information seulement par la couleur, le dessin ou le son** : couleur des joueurs doublée d'un nom ou d'une
  forme, son coupé par un bouton visible.
- **`prefers-reduced-motion`** : tremblements, particules, défilements automatiques et clignotements coupés,
  transitions raccourcies.
- À noter dans le commentaire de fin du ticket : ce qui a été vérifié au clavier et au lecteur d'écran, et ce qui ne
  l'a pas été.

## Smartphones : portrait et paysage (règles, retours de recette du 30/11)

Un jeu Navinum se joue autant sur téléphone que sur borne ou ordinateur. **Le paysage d'abord** : c'est là que la
hauteur manque le plus.

- **Media queries obligatoires**, testées au moins à ces tailles :
  - **812 × 375** et **640 × 360** (téléphone en paysage) ;
  - **375 × 812** (portrait) ;
  - tablette ;
  - ordinateur et borne.

  Repères utiles :
  - `@media (orientation: landscape) and (max-height: 500px)` (téléphone en paysage) ;
  - `@media (max-width: 480px)` (téléphone en portrait).
- **Les commandes sont toujours visibles, sans faire défiler la page**. Ce sont la base du jeu : joystick commun,
  boutons de réponse, « Valider ». En paysage, elles se placent sur le côté, ou en surimpression au bord du plateau.
  Retour de recette : dans Dévoilement, les flèches sortaient de l'écran (#198).
  Une colonne d'actions qui peut dépasser (message vocal reçu, libellés sur deux lignes) garde « Quitter » **hors** de sa
  partie qui défile (Archives oubliées, #622).
- **La page ne défile jamais pendant une partie** :
  - hauteur en `100dvh` (et non `100vh`, faussé par la barre d'adresse des téléphones) ;
  - écran de jeu en `position: fixed`, comme l'en-tête commun, et `window.scrollTo(0, 0)` à l'entrée : Safari (iPhone) peut garder le défilement de
    l'écran d'avant, et le haut du jeu passe alors sous l'en-tête (WorldTrip, #765) ;
  - le plateau se dimensionne sur la place restante.
- **Masquer les blocs secondaires sur petit écran**, pour ne garder que l'essentiel : règles détaillées, rappel des
  commandes clavier, record, libellés longs. Pas de texte réduit à l'illisible : on enlève plutôt qu'on rapetisse.
- **Zones de toucher d'au moins 44 px** (56 px et plus pour les commandes de jeu). Prévoir les
  `env(safe-area-inset-*)` des écrans à encoche. Un petit bouton qui doit le rester à l'écran (pastille d'une carte)
  agrandit sa zone de toucher par un pseudo-élément (`::after { content: ""; position: absolute; inset: -6px; }`).
- **640 × 360, le plus petit paysage** (#455) : c'est là que tout se serre. Vérifier que le HUD finit avant les
  boutons qui le suivent, qu'un nom n'est pas coupé (« (toi) », « robot » peuvent n'être lus que par un lecteur
  d'écran), qu'une liste en deux colonnes ne déborde pas (`repeat(2, minmax(0, 1fr))`, pas `1fr 1fr`) et qu'une
  ligne de boutons à côté du joystick passe sur deux lignes en portrait plutôt que de se chevaucher. L'écran commun
  « Jouer à plusieurs » (`nv-entree`) y retire le détail des trois choix pour qu'ils tiennent sans défiler.
  Un texte à lire ne se contente pas de la hauteur qui reste : il prend un moment la place d'éléments secondaires, en
  gardant son bouton de fermeture fixe et sans déplacer les boutons encore à l'écran (malle à ranger 0.16.1, #630).
- **Tous les écrans** sont concernés, pas seulement le plateau :
  - accueil ;
  - cartel et quiz, dont les boutons doivent rester atteignables en paysage ;
  - écran de fin ;
  - pause.
- **En-tête commun** (#704, remplace les deux coins de #427) :
  - une barre en haut, en portrait comme en paysage : le jeu commence dessous, avec `--nv-entete-place` (encoche comprise) ;
  - **un jeu ne déplace pas l'en-tête** et ne le recouvre pas pendant la partie ; un panneau ou une popin modale peut passer devant ;
  - **plein écran** : dans l'en-tête, debout comme couché (dans le menu du profil debout sur un écran du musée, où « Terminer » prend sa place) ; masqué là où l'appareil ne le permet pas (iPhone) ;
  - vérifier avec un nom d'étape très long, avec et sans compte.
- **Vérification** : le navigateur de l'app de bureau (`resize_window`, mobile 375 × 812, ou une taille personnalisée
  812 × 375) et un vrai téléphone, au doigt.
- **Exemples à reprendre** (#199) :
  - **modèle** (`interactifs/modele/src/styles.css`) : les deux media queries commentées ; en paysage, « Valider » à
    côté du champ, pour rester visible au-dessus du clavier du téléphone ;
  - **7 différences** (1.6.0, #427 : score arcade, ligne d'annonce réservée, outils dans une bande à gauche en
    paysage) : deux images qui se partagent la place restante, côte à côte en paysage et l'une sous l'autre
    en portrait, grâce aux *container queries*
    (`container-type: size` puis `width: min(100cqw, 100cqh * ratio)`). Le zoom agrandit l'image dans son cadre, qui
    défile seul. Le choix de la scène au lancement garde ses boutons en bas de l'écran. En fin de partie, le résultat se pose sur les images, qu'on peut revoir (1.14.0) ;
  - **quiz** (1.6.0, #427) : **places réservées**, l'exemple pour un jeu riche en texte. Chaque bloc a une hauteur
    fixe (lignes coupées, `line-clamp`), la réponse s'écrit dans une zone déjà en place, l'anecdote prend la case de
    l'image : rien ne bouge quand la réponse arrive. Score arcade rendu par React avec les classes `nv-arcade`. En
    paysage, cartel à gauche et réponses en 2 × 2 à droite ; les longueurs de texte sont bornées dans le schéma
    (`maxLength`) pour tenir sur téléphone.
  - **Archives oubliées** (#321) : la salle et les actions d'équipe (indices, signaux, voix) sont deux zones d'une
    grille, jamais l'une par-dessus l'autre : colonne opaque à droite en paysage,
    barre en bas en portrait, boutons de 56 px ; seuls le HUD (en haut de la salle, une ligne en paysage), le joystick
    commun (en bas à droite de la salle) et « Examiner » (en bas à gauche au toucher) restent en surimpression. En portrait sur téléphone, un écran « Tourne ton téléphone » qu'on peut
    ignorer (« Jouer quand même ») ; en plein écran, l'orientation est verrouillée en paysage par
    `api.pleinEcran.verrouillerOrientation('landscape')` là où l'appareil le permet (Android).
  - **La malle à ranger** (#346) : plateau en DOM (grille de cases, pions placés par variables CSS), qui tient dans
    la place restante grâce à deux *container queries* : le plateau (`container-type: size`) donne au cadre
    `width: min(100cqw, 100cqh * 8 / 11)`, et le cadre (`container-type: inline-size`) règle ses tailles de texte en
    `cqw`. Portrait : une colonne, joystick commun dans sa zone à droite des messages et des outils ; paysage :
    outils à gauche, plateau au centre, joystick à droite (colonne `auto`). Score de l'équipe façon
    arcade dans l'en-tête, un seul compteur déplacé entre le jeu et la pause (#427, 0.9.0). Les noms trop longs pour une case (pays des zones) passent dans une légende.
- **Orientation** : un jeu qui se joue mieux en paysage le **propose** en portrait sans l'imposer, et peut verrouiller
  le paysage en plein écran (`api.pleinEcran.onChange(actif => actif && api.pleinEcran.verrouillerOrientation())`) ;
  jamais `screen.orientation` en direct (règle des interactifs : tout passe par la librairie).
- **Tout bloc posé sur la scène doit pouvoir se fermer ou se replier** : une croix d'au moins 44 px, visible même quand le contenu défile,
  et un petit bouton pour le rouvrir. Exception : une demande qui attend une action du joueur. À plusieurs, replier ne vaut que pour ce
  joueur, et une information nouvelle d'un coéquipier rouvre le bloc une fois (WorldTrip, #592 : l'indice de l'équipe
  couvrait la scène pendant toute l'étape).
- **Styles en ligne** (`style={{ … }}`) : à éviter pour la mise en page, car une media query ne peut pas les
  remplacer. Utiliser des classes.
- **Survol (`:hover`) seulement dans `@media (hover: hover)`** : au toucher, le bouton touché garde `:hover` jusqu'au
  toucher suivant. Si le même bouton sert encore à l'écran suivant (même `key` React), son cadre de survol y reste
  affiché (bug du quiz, 1.4.1 : la bordure de la réponse choisie restait sur la réponse au même emplacement à la
  question suivante). Donner aussi une `key` neuve aux boutons qui changent de sens d'un écran à l'autre.

## Retours d'expérience des 7 différences

- **Le serveur décide** : positions secrètes, scores, chrono (échéance absolue, `api.horloge`), fin et gagnant. Le
  navigateur affiche et envoie des réponses ; il ne compte rien lui-même.
- **Générique d'abord** : un besoin propre au jeu devient une option de configuration (épreuve, niveaux de scènes,
  médailles du manifeste), jamais une branche « si c'est tel jeu » dans le socle.
- **Images** : générées par IA (Cloudflare Workers AI) pour les scènes d'origine ; pour des différences fines et
  exactes, la retouche programmée (`interactifs/sept-differences/outils/retouches.py`) fait mieux que l'IA. Un tableau du
  domaine public fait aussi une bonne scène (#409) : y choisir des objets bien séparés, posés sur un fond uni.
- **Niveaux** : plutôt que de remplacer du contenu, ajouter des variantes (scènes facile / difficile) choisies dans le
  lobby.
- **Zones cliquables sur mobile** : un détail de 10 px avec 12 px de tolérance fait environ 20 px à l'écran ; prévoir
  un zoom.
- **Deux eaux à des hauteurs différentes** (WorldTrip, Strasbourg, #885) : dessinez la marche (seuil, portes, chute et son écume), sinon l'œil voit une erreur de niveau. Le joueur ne marche sur
  aucune des deux : le calcul du relief n'a pas à les connaître. Vérifiez par un test qu'aucun mur de quai ne barre la chute.
- **Une ville entière dans un petit fichier** (WorldTrip, #886) : ne dessinez le détail des façades que du côté où l'on peut marcher. Les cours et les arrières, que
  personne ne voit, restent des murs nus, et le décor lointain des volumes simples : les modèles ont perdu plus d'un tiers de leur poids.
- **Tester tôt dans le bac à sable** (« Aperçu ») puis dans un parcours lancé depuis le portail (`?nv=`), dans une
  exposition sur place (mode borne) et dans une exposition en ligne, à deux joueurs. Pour voir le mode borne dans « Aperçu »,
  activez-le dans la configuration de l'interactif.
