# Changelog

Toutes les modifications notables de ce projet seront documentées dans ce fichier.

Le format est basé sur [Keep a Changelog](https://keepachangelog.com/fr/1.0.0/),
et ce projet adhère au [Semantic Versioning](https://semver.org/lang/fr/).

---

## [0.126.1] - 2027-01-02

### Fixed
- **Étape ouverte alors qu'une partie est gardée dans une autre** : `partie.reprendre()` au démarrage emmenait la page dans l'étape de cette partie (une
  ville choisie, une autre qui s'ouvre). La page reste à l'étape ouverte ; la partie reste gardée, et les écrans communs proposent « Revenir à ta partie »
  (`partie.partieGardee()`). Pareil pour `partie.jouerIci()`. Seul `reprendre({ forcer: true })`, au clic du joueur, change de page.

### Added
- Option `conduire` de `partie.reprendre()` : `false` avec `forcer`, pour un jeu qui force le retour de lui-même.

## [0.126.0] - 2027-01-02

### Added
- **Exposition en carte** (#874), dans `api.portail.catalogue()` : `affichage` (`chemin` ou `carte`) et `fondCarte` de chaque exposition ; `latitude`,
  `longitude`, `phrase` et `repere` de chaque parcours, null si vides.
- `bientot` d'une exposition en carte (#877) : prochain lieu annoncé, sans identifiant ni adresse, `{ nom, latitude, longitude, phrase, repere }` ou null.

## [0.125.0] - 2026-12-31

### Added
- **Activités dans une épreuve** (#850, `x-navinum.epreuve.activite`) : éléments que le joueur réussit en jouant dans son navigateur, sans
  réponse à trouver (un jeu d'adresse au milieu d'un quiz). `partie.reussirActivite(rang)` dit la réussite ; le serveur contrôle son tour, son
  début (`partie.commencerElement(rang)`, à chaque essai) et sa durée. `etat.epreuve.activites` : leurs rangs.
- `partie.passer([rang])` est toujours permis pour une activité, même sans l'option `passer`.
- Erreur `TROP_TOT` (409, `attendre` en ms) : activité réussie trop vite ; `reussirActivite()` attend et renvoie d'elle-même.
- **Découverte comptée une fois par jour** (#854, `"parJour": true` dans `x-navinum.decouvertes`) : documentation de `api.gamification.evenement()`. Au-delà,
  gains vides (`xp: []`), sans erreur. Aucun changement de code.

## [0.124.0] - 2026-12-31

### Added
- **Niveau optionnel** (#760) : un niveau déclaré avec `optionnel: true` n'est proposé que si le réglage `niveauxProposes` de l'étape le nomme.
  `api.difficultes.proposes()` ne le rend donc pas sans réglage, ni pour une étape réglée avant son ajout. Il ne peut pas être le niveau par défaut.
- **Nom et durée d'un niveau propres au contenu joué** (#760) : `nom` et `duree` de `x-navinum.fiche.niveaux`, rendus par
  `api.difficultes.declaration()` et `proposes()` à la place de ceux de la déclaration.

## [0.123.0] - 2026-12-31

### Added
- **Place gardée plus longtemps à plusieurs** (#842) : avec `x-navinum.retour.equipe` dans le manifeste (secondes, 4 h au plus), un joueur parti
  peut revenir pendant ce délai tant qu'un coéquipier est là. Au-delà du délai de retour, `partie.reprendre()` vérifie d'abord, sans y entrer,
  que la partie existe encore. Sans cette déclaration, la place n'est pas gardée plus longtemps.
- **« Nouvelle partie » prévient** : si un coéquipier joue encore dans la partie gardée, l'écran `reprise` le dit avant de la quitter (dans le jeu
  et avec `?nvnouvelle=1`), avec « Reprendre » ou « Nouvelle partie ». Vaut pour tous les jeux qui utilisent les écrans communs.
- `partie.abandonnerReprise({ prevenir: true })` rend le nom de ce coéquipier au lieu de quitter la partie (null : quittée) ;
  `partie.repriseEnAttente().coequipier` et `entree.modele().coequipier` le donnent.

### Fixed
- Partie gardée par l'équipe, fermée pendant que la page l'était aussi : l'état porte `fermee: true` et l'écran du choix dit « Ta partie s'est
  arrêtée pendant ton absence » (rien ne l'expliquait).

## [0.122.0] - 2026-12-31

### Added
- **Même joueur sur deux appareils** (#838) : dans la salle d'attente des écrans communs, les deux appareils affichent « Tu es déjà dans
  cette partie sur un autre appareil. Pour jouer à deux, connecte-toi avec un autre compte ou en invité. » (annoncé aux lecteurs d'écran).
  Information seulement : rien n'est bloqué, et le message s'en va quand l'autre appareil part. Rien à changer dans un jeu.
- `etat.autreAppareil` (booléen) et `entree.modele().autreAppareil` (message ou null), après 10 s de doublon dans la présence
  (`Partie.DELAI_AUTRE_APPAREIL`) ; l'ancienne connexion de la page elle-même, gardée par le hub après une coupure, ne compte pas.

## [0.121.0] - 2026-12-31

### Changed
- **Une partie garde ses réglages du début à la fin** (#821) : enregistrés dans l'admin pendant une partie, les nouveaux n'arrivent à
  `ctx.onConfigChange()` qu'à sa fin. Dans la salle d'attente et hors partie, rien ne change.

### Added
- `api.configuration.charger()` et `api.launch()` rendent, sur une page rechargée en pleine partie, les réglages de cette partie (`ctx.reglages` :
  leur clé, null sinon). Partie finie, quittée ou plus reprenable : ceux du moment sont relus et remis par `ctx.onConfigChange()`.
- `api.launches.get(jeton, { reglages })` et `api.interactifs.configuration(id, { reglages })` : appels HTTP correspondants.

## [0.120.0] - 2026-12-30

### Added
- **Jeux d'un parcours l'un après l'autre** (#818) : le catalogue donne `successif` pour chaque parcours et `apres` pour chaque étape (jeux à
  finir avant, `[{ id, titre }]`, vide dans un parcours libre) ; `progression().etapes[id].fini` dit ce que le joueur a fini. Le serveur le
  contrôle : `lancer()` et `lancerInteractif()` peuvent être refusés avec `VERROUILLE` (`error.body.avant`), et un lien d'un autre joueur vers
  un jeu pas encore ouvert n'est pas rattaché (`joueur.motif` : `VERROUILLE`). Rien à changer dans un jeu.

## [0.119.0] - 2026-12-30

### Added
- **Partie lancée par un seul joueur, gardée des heures** (#809) : avec `x-navinum.retour.seul` dans le manifeste (secondes, 47 h au plus), le
  serveur la garde pendant une longue veille du téléphone, et `partie.repriseEnAttente().seul` le dit : un jeu à un joueur y revient avec
  `partie.reprendre({ forcer: true })`, à l'élément où il en était. Sans cette déclaration, et à plusieurs, rien ne change.

### Fixed
- Le délai de retour changé par le serveur au lancement est noté tout de suite sur l'appareil.

## [0.118.0] - 2026-12-29

### Added
- **« Revenir à ta partie »** (#790) : parti d'une partie en réserve vers celle d'une autre étape, le joueur dont l'entrée est refusée une fois la
  page changée (partie commencée, complète, réseau…) trouve ce bouton à côté du message, sur l'écran du choix. Il ramène dans la partie gardée,
  dans son étape. Rien si elle n'est plus reprenable (délai de retour passé, finie).
- `partie.partieGardee()` : la même chose pour un jeu qui a ses propres écrans ; y revenir : `partie.reprendre({ forcer: true })`.

### Fixed
- Après une entrée refusée, un second appel à `partie.reprendre()` (le jeu, puis `entree.demarrer()`) renvoyait la page dans l'étape de la partie
  gardée sans que le joueur ait lu le refus ; deux étapes qui se renvoyaient la page pouvaient le faire sans fin. Il rend maintenant null.
- Partie gardée qui n'existe plus une fois la page revenue dans son étape : `partie.refusEntree()` le dit (rien ne l'expliquait).

## [0.117.1] - 2026-12-29

### Fixed
- **Code refusé : un autre se saisit tout de suite** (#790), sur les écrans d'entrée et dans « Rejouer avec d'autres ». Les quatre cases étaient
  pleines, chaque caractère tapé en trop s'ajoutait sans se voir dans le champ invisible, et il fallait l'effacer autant de fois. Le code refusé reste
  affiché avec l'erreur ; le premier caractère tapé en commence un nouveau, « effacer » retire le dernier.
- Le champ ne garde que ce que montrent les cases, et son curseur reste à la fin, même si le joueur touche la gauche des cases.
- Un code collé en entier remplace celui qui est là. Après un refus, le focus revient au champ (`aria-invalid`) et la première case est montrée.
- « Rejoindre une partie » rouvre une saisie vide.

## [0.117.0] - 2026-12-29

### Added
- `partie.mettreEnReserve(oui = true)` et `etat.enReserve` (#786) : la partie en cours est mise de côté pendant que le joueur en choisit une autre
  sur les écrans communs, qui montrent le choix comme sans partie. Elle continue sur le serveur, page rechargée comprise, et n'est quittée qu'une
  fois le joueur entré dans une autre : création refusée, code faux ou groupe complet ne la font pas perdre.
- `entree.versPortail()` ne quitte pas une partie en réserve.

## [0.116.2] - 2026-12-29

### Changed
- Bundle construit avec webpack 5.114.4 ; tests sous jsdom 31. Aucun changement de code.

## [0.116.1] - 2026-12-27

### Changed
- Thème : le bouton plein écran de l'en-tête commun reste dans la barre quand la page est debout ; il ne passe dans le panneau du profil qu'avec
  « Terminer » (écran du musée). Aucun changement de code.

## [0.116.0] - 2026-12-27

### Added
- `api.difficultes.proposes()` et `declaration()` : `description` et `image` de chaque niveau sont celles de l'étape lancée (#706) : la phrase du
  musée, sinon celle que le jeu livre pour ce contenu (`x-navinum.fiche.niveaux`), sinon la `description` déclarée. `image` vaut null sans fiche.
- `niveaux` (`{ id: { texte, image } }`) dans le contexte de lancement.
- `niveauxFinis`, clé facultative de `api.memoire`, la seule que Navinum lit : `{ contenu: [id des niveaux finis] }`. Le portail retire alors
  « S'ouvre quand le niveau 1 est fini » du chemin de la fiche. `api.portail.progression()` : `niveauxFinis`.

## [0.115.0] - 2026-12-27

### Added
- `api.portail.catalogue()` : chaque étape porte sa `fiche` (#705, type `FichePortail`) : sous-titre, durée, texte et image de l'affiche, étapes du
  chemin et arrivée, déjà choisis entre les réglages du musée et le manifeste du jeu (`x-navinum.fiche`). Rien d'autre ne change.

## [0.114.0] - 2026-12-27

### Added
- **En-tête commun** (#704) : `api.bandeau.afficher({ entete: true })` remplace les deux coins par une barre en haut de l'écran, la même que
  sur le portail et dans le même ordre : accueil, retour, nom de l'étape, XP, profil (« Se connecter » sans joueur). Le jeu commence
  dessous : `--nv-entete-place` (encoche comprise). **Sans l'option, rien ne change** : un jeu déjà construit garde ses deux coins.
- `api.bandeau.ecran({ nom, enPartie, retour })` : ce que montre le jeu en ce moment. En partie, accueil et retour demandent un appui
  maintenu ; `retour` ramène à l'écran d'avant dans le jeu, sinon à sa page sur le portail.
- `api.bandeau.urlFiche()` et `api.bandeau.retour()`.
- `etape` (`{ id, titre, adresse }`) dans le contexte de lancement.

### Changed
- Avec l'en-tête, les écrans d'entrée d'une partie (`api.multijoueur.entree`) n'ont plus leur propre bouton « Retour » : celui de l'en-tête
  revient d'un écran. Thème : `--nv-entree-haut: 0px` quand le jeu a déjà laissé la place de l'en-tête au-dessus d'eux.

## [0.113.0] - 2026-12-27

### Added
- **Joueurs par étape** (#703) : `etapes: { id: n }` dans les nombres de `api.presence`, et `etapes` pour chaque joueur de
  `api.presence.visibles()`. Un même interactif placé dans plusieurs étapes n'est plus compté partout. Ces nombres ne comptent **jamais le
  visiteur lui-même** : « 1 joueur » veut dire quelqu'un d'autre. `interactifs`, `expositions` et `musee` ne changent pas.
- `api.configuration.charger()` donne le lancement à la présence : le serveur en tire l'étape. Sans lancement, ou avec une librairie plus
  ancienne, la page compte pour l'interactif seulement.

### Changed
- Un interactif **caché depuis plus de 2 minutes** (`Presence.RETRAIT_CACHE`), ou gelé par le navigateur, ne compte plus parmi les joueurs du
  moment ; il compte de nouveau dès qu'il redevient visible. Sa partie et la présence dans la partie ne changent pas. Un écran visible sans
  action compte toujours.

## [0.112.0] - 2026-12-27

### Changed
- **Mémoire du joueur : 32 Ko au plus** (32 768 octets de JSON) au lieu de 4 (#700), pour les jeux à plusieurs contenus. Elle reste un petit
  état, pas un stockage de contenu. Au-delà : `VALIDATION`, l'état d'avant est gardé. Les clés de `api.dejaVu` restent à 1 Ko, pris sur ces 32 Ko.

## [0.111.1] - 2026-12-27

### Fixed
- `partie.etatPartage.modifier()` (#698) : à six joueurs ou plus qui écrivent au même instant, une écriture pouvait se perdre après cinq
  essais. Douze essais, avec une courte attente au hasard entre deux.

## [0.111.0] - 2026-12-27

### Added
- **Boutons « en cours »** (#689) : `api.boutons.occuper(bouton, action, { texte, garder })` marque le bouton touché, ignore un second appui,
  attend qu'une image soit affichée, fait le travail, puis rend le bouton (aussi sur une erreur et au retour arrière du navigateur). Et
  `marquer()`, `liberer()`, `estOccupe()`, `image()`. Aussi `NavinumAPI.boutons` et `@navinum/api/boutons`.
- Thème : `.nv-bouton[aria-busy="true"]` et `.nv-entree__choix[aria-busy="true"]` montrent un rond qui tourne ; texte d'attente facultatif
  (`data-attente`), sans changer la taille du bouton. Signe fixe en mouvements réduits.

### Changed
- Entrée en partie : seul le bouton touché se montre en cours, « Créer une partie », « Nouvelle partie » et « Jouer seul » compris.
  `seulChoisi` est appelé une fois une image affichée ; `Entree.jouerSeul()` rend une promesse.

## [0.110.0] - 2026-12-27

### Added
- `api.memoire.ecrire(etat, { keepalive: true })` (#687) : l'écriture aboutit même si la page est cachée ou quittée (`visibilitychange`,
  `pagehide`).

## [0.109.0] - 2026-12-26

### Added
- **Invité qui a déjà un compte** (#688) : le panneau du profil lui propose aussi « Se connecter ». Sa mémoire du jeu le suit dans son
  compte : donnée d'office par `api.memoire.lire()` si le compte n'en a pas, sinon rendue par `api.memoire.attente()` pour les réunir.
- `api.auth.connecter({ mode: 'oauth', invite })` et `urlConnexion(retour, { invite: 'compte' })`, internes au portail.

### Changed
- `api.auth.allerSeConnecter()` transmet l'invité du jeu au portail et rend alors une promesse. Sans joueur, rien ne change.
- Panneau du profil d'un invité : « Créer un compte » est le bouton principal.

## [0.108.0] - 2026-12-26

### Changed
- **Retour au jeu après une connexion** (#681) : un seul chemin, toujours par un lancement neuf (nouveau `?nv=`), à la même étape et dans
  la même exposition ; paramètres et ancre de l'adresse gardés. Rien à changer dans les jeux.
- `api.auth.allerCreerCompte()` passe lui aussi par un lancement neuf.
- Interne au portail : `api.portail.relancerInteractif()`, et `api.auth.inviteDuLancement(lancement)`.

## [0.107.0] - 2026-12-26

### Changed
- Version commune des travaux menés en parallèle (0.101.0 à 0.106.0) : QR code d'invitation, image des étapes, genre facultatif, jeu
  sans joueur, session expirée. Rien de plus à changer dans les jeux (#678).

## [0.106.0] - 2026-12-26

### Added
- **Session expirée pendant un jeu** (#671) : reprise en silence sur le même appareil, pour le même joueur, puis l'appel est rejoué une
  seule fois. Avant l'appel si l'expiration est connue, sur un refus `NON_IDENTIFIE` sinon, et au retour sur l'onglet ou à la sortie de
  veille. Rien à coder. Jamais sur un écran du musée, en mode borne, après une déconnexion ou « Ce n'est pas moi », ni pour les appels de
  fond d'une page laissée seule (5 minutes sans geste).
- Reprise refusée (appareil révoqué, compte déconnecté partout) : la librairie affiche « Ta session a expiré », avec « Me reconnecter »
  (retour au jeu ensuite) et « Continuer la visite ». `api.auth.surSessionPerdue({ perdue, continuer })` prévient le jeu.

### Changed
- Le refus d'un appel sans joueur dit « Identifie-toi pour jouer. » et ne parle plus de groupe à quelqu'un qui joue seul.
- Temps réel d'une partie et invitations : un abonnement refusé pendant que personne n'est devant la page reprend au premier geste, au
  lieu de s'arrêter.

### Fixed
- Session perdue en pleine partie : la partie gardée sur l'appareil reste celle de son joueur, qui la retrouve en se reconnectant.

## [0.105.0] - 2026-12-26

### Added
- Panneau du profil : un visiteur **sans joueur** y trouve « Se connecter » et « Créer un compte », un **invité** « Créer un compte ».
  L'écran du portail s'ouvre puis ramène au jeu. Rien à coder ; jamais en mode borne ni sur un écran du musée (#677).
- `api.bandeau.proposerPseudo(fonction)` : « Choisir un pseudo » dans ce panneau, pour un jeu qui s'ouvre sans joueur.
- `api.bandeau.afficher({ avantConnexion })` : garder la progression avant de partir se connecter (par défaut `avantPortail`).
- `api.auth.allerCreerCompte()` : un invité devient un compte sur le portail en gardant XP, médailles et mémoire du jeu.

### Changed
- `api.auth.reprendre()` et `exigerJoueur()`, au retour de la connexion du portail : le joueur qui s'y est connecté passe avant celui
  de l'appareil. S'il a renoncé, le joueur de l'appareil est revérifié auprès du serveur.
- Un invité devenu un compte ailleurs est reconnu comme tel au lancement suivant (`joueur.anonyme`, `joueur.mode`).

### Fixed
- « Créer un compte » dans la popin du profil créait un compte vide : c'est maintenant l'invité du jeu qui le devient.

## [0.104.0] - 2026-12-26

### Added
- `api.memoire.mettreEnAttente(etat)`, `attente()` et `oublierAttente()` : ce qu'un visiteur a fait **sans joueur**, gardé dans l'onglet
  jusqu'à ce qu'il choisisse un pseudo ou se connecte. Jamais en mode borne ni sur un écran du musée ; effacé par la déconnexion et « Ce
  n'est pas moi » (#677).
- `api.auth.allerSeConnecter({ retour, rubrique })` : connexion du portail avec retour au jeu, pour un jeu qui s'ouvre sans joueur. On
  peut y renoncer et redemander aussitôt, contrairement à `exigerJoueur()`.

### Changed
- `api.dejaVu` : les clés marquées sans joueur passent au joueur qui se connecte ensuite dans la même page (pas sur un écran du musée).

## [0.103.0] - 2026-12-26

### Added
- `api.auth.genre()` : genre que le joueur a indiqué dans son profil (`'femme'`, `'homme'`), ou `null` (non renseigné, sans joueur,
  invité, joueur venu par un badge, profil illisible). Facultatif et privé : prévoir un rendu pour `null`, ne pas l'envoyer aux autres
  joueurs (#669).
- `api.auth.profil()` et `api.auth.modifierProfil()` : champ `genre` (chaîne vide pour l'effacer), comptes seulement.

## [0.102.0] - 2026-12-26

### Added
- `api.portail.catalogue()` : chaque étape porte son `image` (#650), `{ adresse, texteAlternatif, origine }`, ou null. `origine` :
  `etape` (image propre à l'étape) ou `interactif` (celle du jeu). `interactif.image` ne change pas.

## [0.101.0] - 2026-12-25

### Added
- Salle d'attente du créateur : bouton « QR code » (#649). Quelqu'un à côté scanne le lien d'invitation et entre dans la partie ; le
  QR code s'ouvre à la demande, par-dessus la salle, avec le code et le nombre de joueurs arrivés. Pas de bouton sur une borne
  (`modeBorne`) : sa partie ne se rejoint pas depuis un téléphone. Rien à changer dans les jeux.
- `partie.qrInvitation()` et `api.sessions.invitationQr()` : le même QR code (`{ lien, image }`) pour un écran propre au jeu.

## [0.100.0] - 2026-12-25

### Added
- **Lancement qui ne vaut plus** (`LIEN_INVALIDE`, `LIEN_EXPIRE`, jeton mal recopié) : `api.launch()` affiche « Ce jeu doit être
  relancé » avec un bouton « Retour à l'accueil » (page de l'exposition d'où il a été lancé dans cet onglet, sinon l'accueil). Avant,
  la plupart des jeux montraient une erreur sans aucune sortie. L'erreur est toujours levée ; rien à changer dans les jeux.
- Salle d'attente : « Envoyer par e-mail » (message et lien déjà écrits) quand l'appareil n'a pas « Partager », sauf sur une borne ou
  un écran du musée.
- Écran d'entrée en partie : bouton « Autres jeux » (pas sur une borne ni un écran du musée). `entree.sortie()` en donne le texte et
  `entree.versPortail()` quitte la partie puis y ramène, pour un écran du jeu ouvert par « Jouer seul ».
- `api.bandeau.libelleRetour()` : texte du bouton de retour en fin de partie, le même dans tous les jeux.

### Changed
- Libellés valables en ligne comme sur place : le panneau « Rejouer avec d'autres » dit « Autres jeux » (« Retour à l'accueil » sans
  exposition) au lieu de « Retour au musée » ; le bouton maison dit « Retour à l'accueil » au lieu de « Retour au portail ».

### Fixed
- Thème : la zone d'annonce des lecteurs d'écran n'allonge plus d'un pixel un jeu qui occupe tout l'écran.

## [0.99.1] - 2026-12-25

### Fixed
- **Erreur 404 en console en quittant une partie à plusieurs** (#637) : le dernier lot du journal temps réel partait en même temps
  que le départ du joueur, qui peut supprimer la partie. `partie.quitter()` envoie maintenant le lot d'abord et attend sa réponse
  1 s au plus ; au-delà, l'envoi est abandonné. L'état passe toujours à `hors` tout de suite.
- Page fermée ou quittée : plus aucun lot du journal ne part après le départ du joueur (#637).
- Partie fermée par le serveur : le journal s'arrête au premier refus, et le reste n'est plus envoyé à la sortie (#637).

### Added
- `api.sessions.leave()` : option `keepalive`. `api.sessions.journal()` et les appels de `api.client` : option `signal` (`AbortSignal`), pour
  abandonner une requête (#637).

## [0.99.0] - 2026-12-25

### Added
- Option `attendus` des appels de `api.client` et de `api.sessions` (#628) : codes d'erreur normaux pour cet appel, levés comme les
  autres mais jamais remontés comme incidents.

### Changed
- **`partie.marquerPoint()`** (#628) : après un envoi perdu, le serveur refusait tous les points suivants. La librairie relit
  maintenant son score et lui renvoie les points manquants, un par un. S'il les refuse encore, `etat.score` redescend au sien.
  **À vérifier dans un jeu qui tient son propre compte** : afficher `etat.score`.
- **Incidents** (#628) : ne remontent plus une requête ou une connexion coupée par le départ de la page, `SESSION_INTROUVABLE` quand
  on relance, reprend ou quitte une partie finie, ni `TROP_DE_REQUETES`. `api.onError` est inchangé.

### Fixed
- **Temps réel arrêté pour de bon** (#628) : une coupure pendant le renouvellement du jeton se retente au rythme des
  reconnexions, au lieu d'arrêter l'écoute jusqu'au rechargement de la page. Même correction pour `api.presence.suivre()` et les
  invitations. Un vrai refus arrête toujours l'écoute.
- Une page suspendue pendant ce renouvellement n'ouvre plus deux connexions à son retour (#628).

## [0.98.0] - 2026-12-25

### Added
- **Jeu ouvert sur un écran du musée** (#5), dès `api.launch()` et sans code dans le jeu : badge passé en pleine partie (« Laisser la
  place ? », 10 s), badge non reconnu ou réseau coupé (message bref), « Toujours là ? », session reprise sur un autre écran. À la fin, la
  page est couverte, la partie à plusieurs quittée, la session fermée, puis `/poste` remplace la page.
- `api.auth.joueurDeBorne()` : le joueur en place sur l'écran, ou null. **À appeler au démarrage d'un jeu en mode borne**, avant de
  demander un nom ; ce joueur n'est pas à déconnecter en fin de partie.
- `api.poste.terminer()`, pour le bouton « Terminer » d'un écran de fin, et `api.poste.surFermeture(rappel)`, prévenu avant la fermeture.
- Bandeau : « Terminer » sur un écran du musée, tant qu'un joueur est en place. « Mon profil », « Ce n'est pas moi » et « Crédits » n'y sont
  pas proposés. Sur une page étroite, « Terminer » prend la place du plein écran.
- Thème : `nv-avis`, `nv-fin-session`, `nv-presence__choix`, `nv-coin--terminer`.

### Changed
- `api.poste.signalerActivite()` a maintenant un effet dans un jeu ouvert sur un écran du musée.
- Avant de fermer la session du joueur, la librairie attend la réponse des événements déjà envoyés (`api.gamification`), 2 s au plus en
  tout. Rien à changer dans un jeu.
- Sur un écran du musée, un jeu efface à son ouverture le joueur et la partie qu'un ancien réglage de l'appareil y avait gardés.
- Sur un écran du musée, les parties à plusieurs ne proposent plus ce qui demande un compte (invitations reçues, « Inviter des joueurs
  présents », parties ouvertes), comme sur une borne partagée.

## [0.97.0] - 2026-12-25

### Added
- **Écran enregistré du musée** (#5) : module `api.poste`. `actif` dit si la page est sur un tel écran (dans un jeu : `ctx.poste`). Pour
  les pages de Navinum (`new NavinumAPI({ poste })`, dit par le serveur) : session tenue par le serveur, badges, canal de l'écran,
  « Toujours là ? » (`nv-presence` du thème) et fin de session. `signalerActivite()`, pour une séquence qui se joue seule : sans
  effet dans un jeu pour l'instant, l'inactivité n'y est pas encore suivie.
- Mode `rfid` d'`api.auth`, sur un écran du musée seulement ; ailleurs, `MODE_INDISPONIBLE` comme avant.

### Changed
- **Sur un écran du musée, rien du joueur n'est gardé dans le navigateur**, dans un jeu non plus, même si l'exposition est en ligne :
  `api.auth.reprendre()` rend le joueur gardé en mémoire, ou remis par le lancement. Une page rechargée n'a donc plus de joueur, et une
  partie n'est pas proposée à la reprise, comme en mode borne. Rien à changer dans un jeu.

## [0.96.0] - 2026-12-25

### Added
- **Connexion par badge, partie serveur** (#5) : codes d'erreur `BADGE_INCONNU`, `BADGE_A_REPASSER` et `POSTE_REQUIS`. Les deux premiers
  sont des réponses normales, jamais envoyées comme incidents.
- `ctx.poste` porte aussi `delaiPresence`, `delaiFermeture`, `lecteurBadge` et `mercure` (canal du poste), pour la librairie.

### Changed
- `api.rfid.activer()` : seuls les badges enregistrés par le musée sont acceptés, sinon `BADGE_INCONNU`.
- **Sur un écran enregistré du musée**, le serveur tient la session : une connexion n'y rend plus de secret d'appareil, elle ferme
  celle du joueur précédent, et le joueur remis au jeu a un jeton limité au jeu (`NON_AUTORISE` pour ce qui touche à son compte).
  Un écran dont l'exposition est sur place est toujours en `config.modeBorne`, même pour un jeu d'une exposition en ligne. Rien à
  changer dans un jeu.

## [0.95.1] - 2026-12-25

### Fixed
- **Réseau lent : ce qu'un autre joueur vient de faire ne disparaît plus** (#624). La réponse à une action (`verifier()`,
  `demarrer()`, `passer()`…) pouvait arriver après un état plus récent reçu par le temps réel. La partie revenait alors en arrière,
  jusqu'à l'action suivante, ou pour de bon à la fin : scores différents d'un écran à l'autre. Le serveur numérote maintenant
  chaque état (`session.revision`) et la librairie ignore un état plus ancien que celui qu'elle a déjà, d'où qu'il vienne :
  réponse, publication ou relecture. Rien à changer dans un jeu : `verifier()` rend toujours le verdict de son action.

## [0.95.0] - 2026-12-25

### Added
- **`etat.fermee`** (#609) : quand plus personne n'est dans une partie depuis le délai de retour (téléphone en veille…), le
  serveur la ferme. Le joueur qui revient passe maintenant à l'étape `hors` avec `fermee: true`, au lieu de rester devant un jeu
  où chaque action échoue. C'est constaté à la relecture de l'état, ou à son action suivante ; une partie déjà finie reste à
  l'écran de fin. Rien n'est gardé à reprendre. Les écrans communs affichent « Ta partie s'est arrêtée pendant ton absence ».
  **À vérifier dans un jeu qui dessine ses propres écrans** : l'étape `hors` peut arriver en pleine partie, il revient alors
  à son accueil.
- **`partie.signalEnCours(type, { bot })`** (#609) : vrai tant qu'un signal de ce type n'est pas arrivé au serveur. Pour un jeu dont
  les signaux se complètent (chemin, annonces) : il garde ses données tant que c'est vrai et les envoie ensemble ensuite.
- **`api.gamification.resultat(partie, type, donnees, { surAttente })`** (#609) : envoie le résultat d'une partie et rend ses gains
  définitifs. Si le joueur a fini avant les autres (épreuve `partage: false`), elle attend la fin de l'épreuve, où la victoire et
  le bonus d'équipe sont connus. Le serveur compte ces gains même si le joueur est parti. **À faire dans un jeu où chacun
  joue de son côté** : remplacer l'appel à `evenement()` de fin de partie.
- `api.client` : options `tentatives` (essais d'un appel si le réseau manque) et `delai` (temps laissé au serveur, ms).

### Changed
- **`partie.signaler()` et `partie.positions()` : un seul envoi à la fois par joueur** (#609). Quand le serveur ou le réseau
  ralentit, la dernière donnée remplace celle qui attend au lieu de s'y ajouter. Un envoi sans réponse est abandonné après 5 s.
  Après un refus (`TROP_DE_REQUETES`) ou une coupure : une seconde de pause.
- Un jeu voit donc, sur un réseau lent, moins de positions par seconde, mais jamais en retard. **À vérifier dans un jeu qui envoie
  autre chose que des positions** : un signal qui attend était déjà remplacé par le suivant du même type ; cela arrive maintenant
  aussi quand le serveur tarde. Voir `signalEnCours()`.

- `api.gamification.evenement()` rend `enAttente: true`, sans gain, pour le résultat d'un joueur qui a fini avant les autres dans
  une épreuve `partage: false` (#609). Avant, ses gains du moment étaient définitifs, sans la victoire ni le bonus d'équipe.
- Un joueur qui a fini sa part et quitte la partie reste dans `etat.joueurs`, `parti: true`, jusqu'à la fin de l'épreuve (#609) ;
  épreuves enchaînées : il n'est plus dans la suivante.
- Épreuve `partage: false` : elle finit quand le dernier joueur attendu s'en va, au lieu de rester en cours (#609). Une page
  fermée compte comme un départ après le délai de retour.

### Fixed
- Après une coupure, les anciennes positions n'étaient pas oubliées : elles repartaient en plus des nouvelles (#609).

## [0.94.0] - 2026-12-25

### Added
- **Poste du musée** (#128) : `ctx.poste`, `{ id, nom }` quand le jeu est ouvert depuis un écran enregistré dans l'admin, sinon `null`.
  Le serveur le reconnaît seul : rien dans l'adresse ni dans les appels du jeu. Sur un poste, la librairie signale toutes les
  5 minutes que l'écran est toujours là. Rien à faire dans un jeu.

## [0.93.0] - 2026-12-25

### Added
- **Mode de visite au lancement** (#313) : `ctx.exposition.mode`, `en_ligne` ou `sur_place`.

### Changed
- **`config.modeBorne` suit l'exposition d'où le jeu est lancé** (#313) : toujours vrai si elle est sur place, toujours faux si elle
  est en ligne. Il ne se règle plus étape par étape. Sans exposition (« Aperçu » de l'interactif, jeu ouvert seul), c'est le réglage de
  l'interactif. Rien à changer dans un jeu qui lit déjà `config.modeBorne` ; le **déclarer** dans son `configSchema` dit qu'il
  sait tourner sur une borne, et évite un avertissement dans l'admin.
- `api.voix` : indisponible (`desactive`) sur une borne, même dans une partie ouverte depuis une exposition en ligne.

## [0.92.0] - 2026-12-25

### Added
- `api.portail.catalogue()` : chaque exposition porte son `mode`, `en_ligne` ou `sur_place` (#313). Rien à changer dans un interactif.

## [0.91.0] - 2026-12-25

### Added
- **Un jeu réagit au passage d'un badge** (#619) : `api.rfid.surBadge(({ badge, source, premier }) => …, { antiRebond })`.
  `badge` est un identifiant opaque, tiré au hasard à chaque page ; le numéro du badge n'est jamais donné au jeu. Ce n'est pas une
  connexion. Un badge laissé sur le lecteur ne compte qu'une fois. Pendant l'activation d'un badge, le jeu ne reçoit rien.
- `api.rfid.ouvrirNfc()` : lecture par le téléphone (Web NFC), sur un geste du joueur. `api.rfid.sources()` est ouvert aux jeux.
- **Badges simulés** (« Badge A », « Badge B », « Nouveau badge ») dans « Aperçu » de l'admin, tant que le jeu écoute les badges.
  Contexte de lancement : `ctx.apercu`, dit par le serveur, toujours faux chez un visiteur.

### Changed
- `api.rfid.disponible()` répond aussi « oui » dans « Aperçu » de l'admin, où les badges se simulent.

## [0.90.0] - 2026-12-24

### Added
- **Module `rfid`** (#5) : lecture des badges par un lecteur USB en émulation clavier, et par Web NFC sur Android en complément.
  `api.rfid.disponible()` dit si l'appareil peut lire un badge. Réservé au portail : `activer()`, `annuler()`, `etat()`,
  `retirer()`. Le numéro lu ne sort jamais du module, et n'est pas écrit dans la console en mode debug. Rien à changer dans un
  interactif.
- Option `lecteurBadge` de `new NavinumAPI()` : dit que l'appareil a (ou n'a pas) un lecteur USB, que le navigateur ne sait pas
  reconnaître.
- Codes d'erreur `BADGE_NON_LU` et `LECTEUR_INDISPONIBLE`.

## [0.89.0] - 2026-12-24

### Added
- Codes d'erreur des badges de visiteurs (#5) : `BADGE_DEJA_ENREGISTRE`, `BADGE_DEJA_UTILISE`, `BADGE_DESACTIVE`,
  `BADGE_RESERVE`. Réponses normales du serveur, jamais envoyées comme incidents. Rien à changer dans un interactif.

## [0.88.1] - 2026-12-24

### Changed
- **« robot » au lieu de « bot »** dans ce que lit le joueur (#618) : notifications des coins Navinum (« Pinceau (robot) joue
  avec toi », points, victoire) et message d'erreur d'un robot animé par un autre appareil. Noms techniques inchangés
  (`partie.bots()`, `joueur.bot`, `x-navinum.bot`).

## [0.88.0] - 2026-12-24

Une seule version pour les tickets du lot (#500, #501, #503 partie 2/2, #610, #611, #614).

### Added
- **Rendez-vous programmés** (#501) : chaque partie de `api.multijoueur.ouvertes.lister()` et `suivre()` porte
  `rendezVous` (`{ titre, heure }`, ou null) quand le musée l'a ouverte à une heure annoncée. Tant que personne n'y est
  entré (`joueurs` : 0), le panneau « Rejouer avec d'autres » montre le titre du rendez-vous à la place de « Partie de… ».
  Rien à changer dans un interactif.
- **Parties ouvertes** (#500) : chaque partie de `api.multijoueur.ouvertes.lister()` et `suivre()` porte aussi `etape`,
  `exposition`, `lien` (adresse de l'étape sur le portail, avec `?nvouverte=`) et `hote.avatarReglages` (avatar dessiné) ;
  `parEtape` donne le nombre de parties par étape, même pour un compte caché ou un invité, et `api.presence` le donne dans
  `partiesParEtape`. Le portail s'en sert pour montrer les parties sur ses scènes. Rien à changer dans un interactif.
- **« Rejoindre avec un code »** dans le panneau « Rejouer avec d'autres » (#503), pour tous les joueurs (invité et borne
  compris) : la saisie du code remplace la liste, sans quitter l'écran de fin. Rien à écrire dans le jeu. Rendu propre au
  jeu : `modele().saisie`, `demanderCode()`, `saisirCode(texte)`, `rejoindreParCode()`, `fermerCode()`.
- `api.portail.lancer(etapeId, { exposition })` (#611) : identifiant de l'exposition affichée, gardée avec le lancement. Au
  retour, le visiteur retrouve cette exposition même si le parcours est dans plusieurs. Sans l'option, le serveur prend la
  première exposition ouverte du parcours. Rien ne change pour les jeux (`?nv=`, contexte de lancement).
- **« Crédits »** dans le panneau du profil des coins Navinum (#614), pour tous les jeux : ouvre la page des crédits du portail, à
  la section du jeu, dans un nouvel onglet (la partie continue). Masqué sur une borne partagée (`modeBorne`). Rien à écrire dans
  le jeu. `api.bandeau.urlCredits()` donne l'adresse à un jeu qui n'affiche pas les coins.

### Changed
- **La librairie tutoie le joueur** (#610) : catalogue d'erreurs, connexion et compte, bandeau (« joue avec toi », « Tu as gagné ! »,
  « Maintiens pour revenir au portail »), présence, invitations, parties. Codes d'erreur et API inchangés. Un jeu qui compare le
  **texte** d'un message (et non son code) est à revoir.
- **Depuis une partie finie**, `partie.rejoindreParCode()` ne quitte l'ancienne partie qu'une fois entré dans la nouvelle,
  comme `creer()` et `rejoindreOuverte()`. Code refusé (inconnu, partie complète, réseau…) : l'étape reste `terminee`, le
  jeu garde son écran de fin.

### Fixed
- **Lien d'invitation (`?nvgroupe=`) ou de partie ouverte (`?nvouverte=`) ouvert sans être connecté** : la demande se perdait au
  retour de la connexion du portail, le joueur arrivait sur l'accueil du jeu. `portail.lancerInteractif(id, { depuis })` garde les
  paramètres de l'adresse de départ (#503).

## [0.87.0] - 2026-12-24

Une seule version pour les tickets du lot (portail animé #596, #499, #503).

### Added
- **Parties ouvertes** (#499, socle #498) : interrupteur « Partie ouverte » dans la salle d'attente du créateur (écrans
  communs), éteint au départ. Un compte qui ne se montre pas aux autres y trouve l'explication et « Me montrer aux
  autres » ; un invité et une borne partagée ne le voient pas. Le créateur peut retirer un joueur arrivé par la liste.
- **Arrivée par `?nvouverte=<id>`** : `partie.reprendre()` (donc `entree.demarrer()`) fait entrer le joueur connecté
  dans la partie ouverte. Compte qui ne se montre pas : « Me montrer aux autres et rejoindre ». Un jeu qui appelle déjà
  l'une de ces méthodes au démarrage n'a rien à écrire.
- **Panneau « Rejouer avec d'autres »** : `api.multijoueur.rejouerAvecDautres({ partie, element, seul, rejointe })`, à
  poser dans l'écran de fin d'une partie jouée seul (composant de thème `nv-rejouer`).
- `api.multijoueur.ouvertes` : `lister(filtre)`, `suivre(filtre, callback)`, `acces()`, `seMontrer()` ;
  `api.multijoueur.idPartieOuverte()`.
- `partie.creer(nom, { ouverte: true })`, `partie.regler({ ouverte })`, `partie.rejoindreOuverte(id, nom)` ; état
  `ouverte` (vrai ou faux) et `joueurs[].ouverte`.
- `api.presence.onParties(callback)` : une partie ouverte vient d'apparaître ou de disparaître.
- Ressources : `session.rejoindreOuverte()`, `portail.partiesOuvertes()`.
- `NavinumAPI.equipe.joueeSeul(partie.etat())` (#503) : la partie qui finit a-t-elle été jouée seul (avec ou sans bot) ?
  Le jeu montre alors « Rejouer avec d'autres » dans son écran de fin.
- `api.portail.catalogue()` :
  - `scene` pour chaque exposition et chaque étape (#597), type `ScenePortail` : ce que le portail dessine (sol, forme,
    couleur, objets et leur animation), déjà choisie par le serveur, adresses absolues ;
  - `ordre`, `question` et `reponse` de chaque exposition (#598), null si vides. `question` et `reponse` sont du texte
    simple, toujours remplies ensemble ;
  - `joueurs` `{ min, max, seul }` de chaque étape (#602), la règle des parties ; null si ni l'interactif ni la
    configuration de l'étape ne disent combien de joueurs.
- `api.portail.progression({ lancement })` (#602) : avec le jeton `?nv=` d'une partie, la réponse porte aussi `gains`
  `{ xp, medailles: [{ libelle, description, image }] }`, ce que cette partie a rapporté au joueur connecté. Le portail le
  montre au retour d'un jeu. Sans option, rien ne change.
- `api.portail.medailles()` (#603) : médailles du joueur connecté, obtenues puis à gagner dans les expositions ouvertes
  (`{ libelle, description, image, condition, interactif, exposition, obtenue, obtenueLe }`) ; null sans joueur.

### Changed
- **Depuis une partie finie**, `partie.creer()` (groupe privé) et `partie.rejoindreOuverte()` ne quittent l'ancienne
  partie qu'une fois entrés dans la nouvelle (#503). Entrée refusée (partie complète, réseau…) : l'étape reste
  `terminee`, le jeu garde son écran de fin et le panneau « Rejouer avec d'autres » dit pourquoi. Entrée réussie : `hors`
  puis `lobby`, sans attente entre les deux.
- `partie.refusEntree()` donne aussi `ouverte` (identifiant de la partie ouverte refusée, absent sinon).
- `partie.lienInvitation()` retire `nvouverte` de l'adresse.
- `PROFIL_CACHE` n'est pas noté comme incident : c'est un choix du joueur.
- « Partie d'Inès » : élision devant une voyelle dans les écrans communs.
- `api.portail.catalogue()` : expositions triées par `ordre`, puis date de début, puis nom ; sans ordre, une exposition
  vient après celles qui en ont un (#598).
- Documentation : « Nouvelle partie » (`?nvnouvelle=1`) est sur la présentation du jeu, qui remplace la bulle du portail (#602).

## [0.86.0] - 2026-12-24

Une seule version pour les tickets du lot (#580, #590, #591).

### Fixed
- **Une partie se joue avec la configuration de son étape** (#591), quel que soit le chemin d'entrée : code, lien ou QR,
  nom, invitation, retour. Un joueur dont la page vient d'une autre étape, ou d'aucune, est conduit dans
  l'étape de la partie (un seul changement de page), puis y entre de lui-même. Même étape : rien ne change. Le jeu n'a
  rien à écrire s'il appelle `partie.reprendre()` ou `entree.demarrer()` au démarrage.
- « Nouvelle partie » (`abandonnerReprise()`) quitte bien l'ancienne partie depuis une page qui vient de s'ouvrir.
- `partie.lienInvitation()` retire aussi de l'adresse les paramètres propres à la page (`nventree`, `nvnouvelle`).

### Added
- **Module `apercu`** (#580, `api.apercu`, `NavinumAPI.Apercu`, `@navinum/api/apercu`) : page du jeu montrée par l'admin à côté
  du formulaire de configuration (`x-navinum.apercu` du schéma). `suivre(rappel)` : la configuration non enregistrée, comme le
  jeu la recevrait, à chaque modification, avec le champ en cours et le format simulé ; `changer(champ, valeur)` : un réglage
  fait dans l'aperçu, reporté dans le formulaire ; `aide(texte)` : une phrase affichée par l'admin sous l'aperçu.
- Codes d'erreur `AUTRE_ETAPE` (traité par la librairie) et `ETAPE_INACCESSIBLE` (l'étape de la partie n'est pas
  accessible depuis cet appareil : le joueur n'entre pas).
- `partie.refusEntree()` : refus d'une entrée terminée après un changement de page, donné une fois ; les écrans communs
  l'affichent.
- `etape` dans les invitations reçues : le nom de l'étape où se joue la partie, affiché par les écrans communs.

### Changed
- **`partie.verifier()` : `element` obligatoire quand chaque joueur a ses propres essais** (#590, `partage: false` avec
  `essais`), avec ou sans temps limité (il l'était déjà avec `limite`). Sans lui : `VALIDATION`, et la réponse ne compte ni
  erreur ni essai. Les autres épreuves ne changent pas.
- `create`, `join` et `accepter` envoient toujours l'interactif de la page (option `interactif`, sinon le manifeste).
- `api.editeur` et `api.apercu` partagent le même dialogue avec l'admin (`DialogueAdmin`). Rien ne change pour un éditeur.

## [0.85.0] - 2026-12-23

Première moitié du tutoriel (#531) : une seule version pour les tickets du lot.

### Added
- **Module `texte`** (#578, `api.texte`, `@navinum/api/texte`) : affiche un texte mis en forme de la configuration
  (champ `"format": "navinum-texte"`). `afficher(element, texte, { variables })` et `rendre(texte, options)` →
  `DocumentFragment`. Liste blanche `p`, `br`, `strong`, `em`, `ul`, `ol`, `li` et images de la médiathèque (avec texte
  alternatif) ; texte lu dans un document inerte, puis éléments permis recréés, jamais `innerHTML`. Mots variables
  `{nom}` remplacés par du texte brut.
- `ctx.medias` (lancement) et `api.configuration.medias` : adresses des images citées par ces textes, identifiant →
  adresse, à jour avant chaque appel de `ctx.onConfigChange()`. `api.texte` les lit de lui-même.
- **Module `dejaVu`** (#579, `api.dejaVu`, `@navinum/api/deja-vu`) : montrer un écran ou un conseil une seule fois à
  chaque joueur. `vu(cle)`, `marquer(...cles)`, `effacer()`. Gardé dans la mémoire du joueur, à part de l'état du jeu
  (clé réservée `_dejaVu`, 1 Ko au plus) ; invité : tant que dure sa session ; sans joueur : le temps de la page.
  Jamais bloquant : aucune méthode ne rejette, et `vu()` rend `false` si Navinum ne répond pas en 2 s.

### Changed
- `api.memoire` : les appels passent l'un après l'autre, dans l'ordre. `lire()` ne rend pas la clé réservée ;
  `ecrire()` garde les écrans déjà vus (une lecture de plus par page si le jeu n'a pas appelé `lire()` avant) et envoie
  l'état tel qu'il est au moment de l'appel ; `effacer()` oublie aussi les écrans déjà vus.

## [0.84.0] - 2026-12-23

Suite du Sprint 22 : une seule version pour les tickets du lot (fusionnés dans la branche `sprint`).

### Added
- **Temps limité par élément, la même règle pour le jeu et le serveur** (#586, `x-navinum.epreuve.limite`
  `{ duree, tolerance }`, secondes ou pointeurs) : `etat.epreuve.limite` (secondes, null sans limite), fixé au démarrage
  de l'épreuve, à donner au minuteur du jeu. Le serveur compte depuis `partie.commencerElement(rang)` et laisse une
  tolérance aux réseaux lents (3 s par défaut). Sans déclaration, rien ne change.
- Codes d'erreur `TEMPS_ECOULE` (réponse trop tardive : l'élément est réglé sans point, comme avec
  `verifier(null, { element })` ; ce que le verdict révèle est dans `erreurs.decrire(err).details.revele`) et
  `ELEMENT_NON_COMMENCE` au catalogue.
- **Début d'un élément d'une épreuve** (#566) : `partie.commencerElement(rang)` → `{ element, debut, ecoule }`, à appeler
  quand le jeu montre l'élément. Le serveur garde l'heure du premier appel, par joueur et par élément : après un
  rechargement (`partie.reprendre()`), un temps limité par élément reprend où il en était. Ressource :
  `api.sessions.commencer()` (`POST /api/session/{id}/commencer`).
- `etat.reprise` (#566) : le joueur est revenu dans une partie déjà lancée, en silence (`partie.reprendre()`), par
  « Reprendre » des écrans communs ou en retapant le code. Le jeu reprend alors où le joueur en était.
- **Module `difficultes`** (#572, `api.difficultes`, `@navinum/api/difficultes`) : niveaux de difficulté au choix du
  joueur, déclarés dans le manifeste (`x-navinum.difficultes`). `declaration()` (déclaration complétée, ou null),
  `proposes()` → `{ niveaux, defaut, choix }` (filtrés par la configuration chargée, avec les règles du serveur ; un
  défaut non proposé laisse la place au premier niveau proposé, avec un avertissement dans la console), `valide(id)`.
- **Niveau d'une partie** (#572) : `etat.difficulte` (`{ id, figee }`, null si le jeu ne déclare pas de niveaux) ;
  `partie.regler({ difficulte, figer })` par l'hôte, dans le lobby **ou après le départ** tant que le niveau n'est pas
  figé ; raccourci `partie.figerDifficulte()`. Erreurs : `DIFFICULTE_INVALIDE`, `DIFFICULTE_FIGEE`, `PARTIE_TERMINEE`.
- `api.configuration.config` : configuration effective rendue par le dernier `charger()`.
- **Niveau de difficulté d'une partie** (#571) : codes d'erreur `DIFFICULTE_INVALIDE` (niveau non proposé par le
  placement, ou jeu sans niveaux) et `DIFFICULTE_FIGEE` (niveau déjà fixé pour la partie) au catalogue
  (`api.erreurs`). Côté serveur, l'état publié de la partie porte `difficulte: { id, figee }` quand le jeu déclare
  `x-navinum.difficultes`, et `api.sessions.reglages()` accepte `{ difficulte?, figer? }`, aussi après le départ tant
  que le niveau n'est pas figé.
- **Récompenses par niveau** (#571) : les règles de gamification lisent `difficulte`. Niveau de la partie pour un
  événement de `scoreSession` ; sinon `payload.difficulte` de `api.gamification.evenement()`, borné par le serveur aux
  niveaux proposés par le placement. Aucun changement de code dans la librairie.
- **Découvertes** (#587) : un événement déclaré dans `x-navinum.decouvertes` (objet examiné, salle explorée) rapporte ses
  points une fois par partie et par élément, à condition d'envoyer `groupe` ; sans partie, une fois par lancement. Côté
  serveur seulement, aucun changement de code dans la librairie.

### Changed
- `partie.verifier()` : si le serveur ne connaît pas le début de l'élément (appel perdu ou encore en route), la librairie
  le commence puis renvoie la réponse, une fois.
- **Résultat sans partie** (#587) : un événement de `scoreSession` ne rapporte que pour une partie commencée où joue le
  joueur, et une fois par partie même sans épreuve. Dans un jeu à épreuve, une partie sans épreuve a un `score` de 0.
- **Résultat d'épreuve compté une fois dans toutes les parties** (#577) : ce que #563 fait pour les épreuves
  enchaînées vaut aussi pour une épreuve unique (même identifiant `resultat`, mêmes gains rendus). Un envoi fait avant
  la fin de l'épreuve est définitif dès qu'il rapporte. Côté serveur seulement, aucun changement d'appel.

### Fixed
- Partie en cours sans épreuve : `etat.leader` suit le serveur quand l'hôte s'en va (le joueur qui prend le relais
  recevait `NON_LEADER` de la librairie).
- **Résultat d'épreuve envoyé deux fois** (#563, étendu à toutes les parties par #577) : le serveur ne compte qu'une
  fois le même résultat (même joueur, même partie, même épreuve terminée, même événement de `scoreSession`) et rend au
  second envoi la réponse du premier, avec le même identifiant `resultat`. `api.gamification.evenement()` rend ces gains
  à chaque appel, mais ne les cumule (`bilan()`) et ne les annonce (`onGains()`) qu'une fois.

## [0.77.0] - 2026-12-22

### Removed
- **Catalogue historique des groupes** (#476) : `api.rfidGroupes` (`RfidGroupeAPI` : `list`, `create`, `onCreated`) et
  `api.multijoueur.groupes` (`Groupes` : `lister`, `trouver`, `trouverOuCreer`, `onCree`) sont retirés, avec le topic
  public `rfid-groupes`. Côté serveur, `/api/rfid_groupes` est réservé à l'admin. Aucun interactif ne s'en servait
  depuis les écrans communs d'entrée en partie (#426).

### Changed
- `partie.rejoindre(groupe, nom)` et `partie.creer(nom, { prive: false, nomGroupe })` n'appellent plus
  `/api/rfid_groupes` : l'entrée par nom d'un groupe public passe seulement par l'API des parties (comportement
  inchangé pour le jeu).

## [0.76.0] - 2026-12-22

Sprint 22 : une seule version pour les tickets du sprint (fusionnés dans la branche `sprint`).

### Added
- **Popin du profil dans les jeux** (#542) : le lien « Mon profil » des coins (`api.bandeau`) ouvre la page
  `/profil/jeu` de Navinum dans une popin au-dessus du jeu (`dialog.nv-popin-profil`, bouton Fermer, Échap), au lieu
  de quitter le jeu. Le jeu reste chargé dessous. La page reçoit le joueur du jeu par `postMessage`
  (`navinum:profil-pret` → `navinum:profil-joueur`, pour l'origine du site Navinum seulement) et renvoie le profil
  enregistré (`navinum:profil-modifie`) : pseudo et avatar des coins redessinés. `api.bandeau.profil(ouvert)` l'ouvre
  ou la ferme par code ; état `profilOuvert` et `urlProfilJeu` dans `api.bandeau.etat()`.
- **`api.auth.appliquerProfil(profil)`** (interne) : reporte sur le joueur un profil déjà enregistré ailleurs, sans
  appel réseau ; les écouteurs `onChange` sont prévenus.
- Thème : composant `nv-popin-profil`.
- **Un seul onglet actif par joueur et par partie** (#540, partie 2/2, sur le verrou de #506) : une entrée refusée
  (`JEU_OUVERT_AILLEURS`) met l'état de la partie à **`ailleurs: true`** (`partie.ouverteAilleurs()`), et les écrans
  communs affichent le nouvel écran **`ailleurs`** (« Le jeu est ouvert dans un autre onglet »), même dans un jeu qui
  avale l'erreur de `reprendre()`. **`partie.jouerIci()`** (« Jouer dans cet onglet », `entree.jouerIci()`) prend la
  main : le verrou est pris à l'autre onglet (Web Locks `steal`), qui **se retire** de la partie sans la quitter côté
  serveur ni effacer la reprise (étape `hors`, `ailleurs: true`, journal `partie.ailleurs`) ; cette page revient dans
  la partie à la place du joueur.
- **Un seul onglet par jeu et par joueur** (#506) : la page qui entre dans une partie (`reprendre`, `creer`,
  `rejoindre`, `rejoindreParCode`, `accepterInvitation`) prend un verrou du navigateur (Web Locks) propre au jeu et au
  visiteur, gardé jusqu'à la sortie ou la fermeture de la page. Le même joueur dans un autre onglet reçoit le nouveau
  code d'erreur **`JEU_OUVERT_AILLEURS`** (« Ce jeu est déjà ouvert dans un autre onglet… »), sans appel au serveur.
  Option de configuration `verrous` (`navigator.locks` par défaut ; `null` : aucune vérification).
- **« Reprendre » ou « Nouvelle partie », délai d'inactivité** (#540, partie 1/2) : `partie.reprendre()` ne revient
  plus **en silence** dans la partie gardée quand la page a été quittée depuis plus que le délai d'inactivité
  (`x-navinum.retour.inactivite`, 15 s par défaut, option `inactivite` ; 0 : jamais en silence) : il rend null et garde
  la partie. `partie.repriseEnAttente()` la décrit, `reprendre({ forcer: true })` y revient,
  `partie.abandonnerReprise()` la quitte proprement sans y entrer côté page. Les écrans communs
  (`api.multijoueur.entree`) affichent alors l'écran **`reprise`** (actions `entree.reprendre()` et
  `entree.nouvellePartie()`), puis le choix. `?nvnouvelle=1` dans l'adresse (« Nouvelle partie » du portail) :
  `reprendre()` quitte la partie gardée ; `api.multijoueur.nouvellePartieDemandee()` le lit, une fois, et le retire de
  l'adresse. Outil `Entree.outils.depuisQuand(ms)`.
- **Résultat d'épreuve envoyé en retard** (#481) : dans une partie qui enchaîne ses épreuves, un événement de
  `scoreSession` peut nommer son épreuve (`payload.epreuveRang`, `etat.epreuve.rang` relevé à sa fin). Le serveur le
  juge sur elle, telle qu'à sa fin, même si le leader a déjà lancé l'épreuve suivante (envoi d'un joueur hors ligne),
  dans les 10 min qui suivent cette fin ; au-delà, ou pour une épreuve jamais jouée, rien n'est compté. Sans
  `epreuveRang`, rien ne change (épreuve en cours ou juste terminée). Documentation seule côté librairie (JSDoc de
  `gamification.evenement()`, README).
- **Module `accessibilite`** (#454) : `NavinumAPI.accessibilite` (aussi `api.accessibilite`, entrée
  `@navinum/api/accessibilite`), ce que chaque jeu recopiait. `annoncer(texte)` écrit dans la zone `aria-live` de la page
  (`#annonce`, créée si elle manque), vidée puis remplie pour qu'un même texte soit relu, la dernière annonce
  l'emportant ; **sous un `<dialog>` ouvert par `showModal()`** (page inerte, zone comprise), l'annonce va dans une zone
  du panneau, au lieu d'être perdue. `pieger(panneau, { focus, echap })` garde le focus dans un panneau qui n'est pas
  un `<dialog>` modal (Tab tourne dedans, Échap facultatif) et rend `liberer()`, qui rend le focus à l'élément d'avant.
  `focusables(panneau)`.
- **Remontée des incidents** (#546, module `incidents`, `api.incidents`) : les erreurs de la librairie chez un joueur
  (appels à l'API après les nouvelles tentatives, connexions au hub temps réel échouées ou refusées) partent d'elles-
  mêmes à `POST /api/incidents`, avec le jeton visiteur du joueur. Groupées (un incident identique = une entrée avec
  son nombre, sa première et sa dernière date) et bornées (30 différents en attente, 20 par lot, premier envoi après
  5 s puis toutes les 30 s au plus, `keepalive` au départ de la page, 40 envois par page, pause de 5 min sur un 429) ;
  jamais de boucle (envoi hors nouvelles tentatives et hors `api.onError`). Contexte : interactif et version du
  manifeste, version de la librairie, appareil approximatif ; message court sans e-mail ni jeton. Pendant une partie,
  repère `incident` dans le journal temps réel. `api.incidents.signaler(erreur, { module, code })` pour une erreur
  propre au jeu, `api.incidents.ignorer(code…)` pour un refus attendu. Option `new NavinumAPI({ incidents: false })`.
- **`NavinumAPI.VERSION`** : version de la librairie, posée au build depuis `package.json`.
- `api.client.addErrorListener(fn)` : l'écouteur reçoit aussi la requête en cause, `fn(erreur, { method, endpoint })`.

### Changed
- `reprendre()` refusé par le verrou d'onglet rend **null** au lieu de lever `JEU_OUVERT_AILLEURS` (#506) : tous les
  jeux montrent leur accueil, où les écrans communs affichent l'écran `ailleurs`.
- Un jeu qui reprend sa partie sans passer par les écrans communs garde le retour silencieux en réglant
  `retour.inactivite` égal à `retour.delai` (WorldTrip : 900).
- **Premier écran plus tôt avec un lancement `?nv=`** (#450) : `api.configuration.charger()` demande le manifeste
  (`navinum.json`) et la résolution du lancement **en même temps** (ils ne dépendent pas l'un de l'autre), au lieu de
  l'un après l'autre : un aller-retour de moins avant le premier écran de chaque interactif (environ 0,15 s en 4G,
  0,6 s en 4G lente). Résultat inchangé, y compris en cas d'erreur : un lancement refusé rejette toujours la promesse
  (après la lecture du manifeste), un manifeste introuvable donne toujours la configuration du lancement seule.

### Fixed
- **Nombre de joueurs « en ce moment » pas à jour au retour sur une page** (#537) : `api.presence.suivre(lieu, callback)`
  relit les nombres quand la page redevient visible (`visibilitychange`, ou retour arrière depuis le cache du
  navigateur : une seule lecture si les deux arrivent ensemble), puis **toutes les minutes** tant qu'elle est visible
  (`Presence.RELECTURE`). Onglet caché : aucune lecture. Sans `callback` (un interactif qui compte seulement), rien ne
  change : aucune relecture.
- **« Nouvelle partie » depuis un second onglet** (#540) : `reprendre()` vérifie l'onglet avant le délai d'inactivité,
  et `abandonnerReprise()` lève `JEU_OUVERT_AILLEURS` au lieu de quitter la partie jouée dans l'autre onglet (un second
  onglet ouvert plus de 15 s après la dernière activité notée proposait « Une partie t'attend » ; avec `?nvnouvelle=1`,
  `reprendre()` rend null et `ailleurs: true`).
- **Même joueur dans deux onglets : plus aucun appel ne partait** (#506) : chaque onglet ouvrait trois flux temps
  réel ; en HTTP/1.1, deux onglets prenaient les six connexions permises vers le serveur et le démarrage de la partie
  restait en attente (partie lancée chez l'hôte seul, les autres en salle d'attente). Le second onglet n'entre plus
  dans la partie et n'ouvre pas ses flux.
- **Salle d'attente retrouvée après un rechargement** (#480) : le créateur seul dans son lobby qui recharge la page
  y revient, avec le même code, au lieu de `SESSION_INTROUVABLE` (le serveur garde sa place pendant le délai de
  retour). `entree.demarrer()` appelle désormais `partie.reprendre()` avant d'entrer par le lien partagé : tous les
  jeux qui utilisent les écrans communs en profitent ; un appel explicite à `reprendre()` avant reste sans effet.
- **Relecture périmée sur réseau lent** (#507) : la relecture de l'état de la session (à l'ouverture du flux, au
  retour de la page, pendant une attente) dont la réponse arrive après un `partie.etat` plus récent reçu par le flux
  est ignorée, au lieu de remettre l'état d'avant (7 différences : une différence trouvée par l'autre joueur
  disparaissait chez un joueur en 4G jusqu'à la publication suivante). Journal : `etat.relu` avec `perimee: true`.

## [0.74.0] - 2026-12-20

### Added
- **Indices d'équipe : `reste`** (Sprint 18, suite de #530) : chaque indice de `etat.epreuve.indices[rang]` porte
  `reste`, le nombre d'indices encore disponibles après lui (null si le serveur ne le donne pas). À 0, l'interactif
  sait chez tous les joueurs qu'il n'y a plus d'indice pour l'étape, sans attendre un clic qui répondrait `CONFLIT`.

## [0.73.1] - 2026-12-20

### Fixed
- **Partie quittée reprise au lieu du menu** (#532) : la partie gardée pour y revenir (`partie.reprendre()`, #276) est
  désormais **liée au visiteur** (celle d'un autre joueur connecté sur l'appareil est ignorée et effacée), **expire
  d'après la dernière activité** notée toutes les 30 s au plus tant que la page vit (plus seulement d'après `pagehide`,
  qui manque souvent sur téléphone) et est **effacée par `api.auth.deconnecter()` et `oublier()`**. Une reprise gardée
  avant cette version (sans visiteur ni date) est effacée au premier appel. Côté serveur, une partie dont plus aucun
  joueur n'est là depuis plus que le délai de retour est close (tâche planifiée) : `reprendre()` rend alors null.

## [0.73.0] - 2026-12-18

### Added
- **Code d'erreur `CONNEXION_INTERROMPUE`** (#478) : une connexion OAuth refusée au retour (commencée dans un autre
  navigateur, déjà terminée ou expirée) ramène le visiteur sur la page d'où il l'avait commencée ;
  `api.auth.retourConnexion()` lève alors `CONNEXION_INTERROMPUE` (titre « Connexion interrompue », réessayable).
  Page de départ inconnue ou hors des sites de Navinum : page de connexion du portail.

## [0.72.1] - 2026-12-18

### Changed
- **Connexion OAuth** (#478) : l'adresse rendue par `demarrerOAuth()` mène d'abord à une étape de Navinum qui lie la
  connexion au navigateur, puis au fournisseur. La connexion se termine dans le navigateur qui l'a commencée.
  Rien à changer pour les pages qui utilisent `api.auth.connecter({ mode: 'oauth' })`.

## [0.72.0] - 2026-12-18

### Added
- **Parties ouvertes, socle** (#498) : code d'erreur `PROFIL_CACHE` (parties ouvertes réservées aux comptes qui se
  montrent aux autres visiteurs) ; nombre de parties ouvertes `parties` dans les nombres de la présence
  (`api.presence.nombres()`, `api.presence.suivre()`). L'interrupteur et l'entrée par `?nvouverte=` arrivent avec #499.

## [0.71.0] - 2026-12-17

### Added
- **Ressources lourdes des interactifs, hors Git** (#485) : `api.ressources` (classe `NavinumAPI.Ressources`).
  - `url(chemin)` rend l'adresse complète d'une ressource déclarée dans le manifeste (`x-navinum.ressources`, écrit
    par `bin/publier-ressources`) ; chemin inconnu : erreur `INTROUVABLE`. `liste()` rend toutes les adresses.
  - Lancé par Navinum : adresses du contexte de lancement (`ctx.ressources`, nouveau champ de la réponse de
    lancement) ; mode autonome : `<window.APP_CONFIG.RESSOURCES_URL>/<id>/<fichier>`, sinon `/ressources` de la page.
  - `Ressources.depuisManifeste(manifeste, base)` : adresses tirées d'un manifeste (fichiers avec dossier ignorés).

## [0.70.0] - 2026-12-16

### Added
- **Épreuves enchaînées dans une même partie** (#467) : déclarées par `"x-navinum": { "partie": { "enchainement": true } }`
  à la racine du `configSchema`. La fin d'une épreuve ne termine plus la partie (`etat.epreuve.fin` posé, étape
  `en_cours`) ; joueurs, présence, signaux et état partagé restent.
  - `partie.epreuveSuivante(cle, { variante })` (leader), `partie.onEpreuve(callback)` (chaque nouvelle épreuve),
    `etat.enchainement`, `etat.epreuves` (historique : `rang`, `cle`, `resultat`, `gagnant`, `fin`, `scores`),
    `etat.epreuve.rang` et `etat.epreuve.debut`.
  - `partie.terminer()` devient asynchrone : dans une partie aux épreuves enchaînées, le leader termine la partie pour
    tout le groupe (`POST /api/session/{id}/terminer`) ; sinon, comportement inchangé (le joueur a fini sa part).
  - Ressources : `sessions.epreuve()`, `sessions.terminer()`. Erreurs `EPREUVE_EN_COURS`, `ENCHAINEMENT_NON_DECLARE`.

## [0.69.0] - 2026-12-16

### Added
- **Éditeur dédié d'un interactif** (#411) : `api.editeur` (classe `NavinumAPI.Editeur`, point d'entrée
  `@navinum/api/editeur`) pour la page d'éditeur que le jeu livre et déclare (`x-navinum.editeur.page`), ouverte par
  l'admin dans l'onglet « Éditeur du jeu » de la configuration.
  - `disponible()`, `lire()` (configuration en cours, secrets masqués, schéma complet, adresses des images, erreurs du
    serveur), `proposer(config)` (reportée dans les onglets, rend les erreurs), `choisirMedia({ actuel })`
    (médiathèque de l'admin), `valide(rappel)` (erreurs affichées par l'admin), `arreter()`.
  - Dialogue par `postMessage` seulement : origine de l'admin lue dans l'adresse (`?admin=`), messages acceptés de la
    fenêtre parente et de cette origine seulement, envoyés vers elle seulement (jamais `*`).
  - Erreur `EDITEUR_HORS_ADMIN`.

## [0.68.0] - 2026-12-14

### Added
- **Invitations nominatives** (#426, partie 3/3) : depuis sa salle d'attente, le créateur connecté avec un compte invite
  des joueurs présents sur ce jeu qui se montrent aux autres (présence du portail, #400).
  - Écrans communs : « Inviter des joueurs » (liste à cocher jusqu'à 20 joueurs, au-delà recherche par le début du
    pseudo avec suggestions), invitation reçue (qui invite, joueurs déjà là, temps restant, « Accepter »,
    « Refuser », « Ne plus me montrer disponible »). Rien à faire dans le jeu : `entree.afficher()` les suit, avec
    l'identifiant du manifeste (option `interactif` sinon).
  - `partie.inviter(cles)` (clés de `api.presence.visibles({ interactif })`), `partie.accepterInvitation(id, nom)`,
    `api.multijoueur.invitations` (`lister`, `suivre`, `refuser`), classe `NavinumAPI.Invitations`. L'état de la
    partie donne `invitations` (`{ pseudo, expire }`) ; les places libres les déduisent.
  - Règles du serveur : une invitation vaut 10 minutes et réserve une place ; refusée ou expirée, la place se libère ;
    les invitations sans réponse sont annulées au lancement (`invitation.annulee` sur le canal privé de l'invité).
  - Erreurs `INVITATION_INTROUVABLE`, `JOUEUR_INDISPONIBLE`. `api.presence.visibles` accepte `interactif` et chaque
    joueur porte une `cle` propre au demandeur (jamais l'identifiant du visiteur).

### Fixed
- Thème : les écrans d'entrée (`nv-entree`) laissent libres les coins Navinum (#427) : en haut en portrait et sur
  ordinateur, sur les côtés sur téléphone couché. Le bouton retour (saisie du code, salle d'un invité, inviter) était
  caché sous le coin du portail. En 640 × 360, « Inviter des joueurs présents » tient sur une ligne.

## [0.67.0] - 2026-12-14

### Added
- **Repère générique du journal temps réel** (#440) : `api.multijoueur.partie()` note `partie.etape` à chaque
  changement d'étape (`{ etape, avant }`) : au départ (`en_cours`), `retard` = écart en ms entre l'heure commune et le
  `debut` fixé par le serveur (grand après un rechargement en pleine partie) ; à la fin (`terminee`), `duree` de la
  partie. Rien à faire dans les jeux, qui n'ont plus qu'à noter leurs propres moments clés (manches, questions,
  annonces).

## [0.66.0] - 2026-12-14

### Fixed
- **Arbitre en veille** (#441) : une page cachée pendant la partie (téléphone en veille, autre application ou onglet,
  page gelée `freeze`) ferme aussitôt son flux temps réel : le hub la sort de la présence et `partie.arbitre()` désigne
  le joueur suivant sur les autres appareils, sans attendre que le hub constate la coupure (jusqu'à plusieurs minutes
  pour un téléphone en veille). La page elle-même ne se compte plus comme arbitre. Revenue, elle rouvre le flux (avec
  `Last-Event-ID`), relit l'état de la session et l'état partagé, et ne redevient arbitre qu'ensuite : elle ne refait
  pas une tâche déjà faite par son remplaçant. Journal : `presence.retrait`, `presence.reprise`,
  `connexion.suspendue`. Délai avant le retrait : `Partie.RETRAIT_CACHEE` (0 ms par défaut). Les jeux doivent passer
  par `partie.arbitre()` (le calcul pur `NavinumAPI.equipe.arbitre()` ignore le retrait).

### Added
- `api.tempsReel.suivre()` : la fonction d'arrêt porte `suspendre()` (connexion fermée sans reconnexion, jusqu'au
  prochain `relancer()`).

## [0.65.0] - 2026-12-14

### Fixed
- **Salle d'attente des écrans communs** (#428, partie 3/3) : `api.multijoueur.entree()` attend le départ de la partie
  par l'attente garantie (`partie.attendre()`, nom `depart`) tant que le joueur est dans la salle d'attente. Un
  téléphone dont le flux temps réel était muet (sans veille ni erreur) restait dans la salle alors que la partie avait
  été lancée ; la relecture (2 s, 4 s, puis 8 s) le fait passer au jeu. Abandonnée par `entree.detruire()` ou en
  quittant la partie. Rien à changer dans les jeux.

## [0.64.0] - 2026-12-14

### Added
- **Attente garantie** `partie.attendre(condition, { delaiMax, signal, nom })` (#428, partie 2/3) : un jeu qui attend
  une information (départ de la partie, annonce de l'hôte dans l'état partagé) ne dépend plus d'une seule
  publication. La condition est vérifiée à chaque changement ; tant qu'elle n'est pas remplie, la librairie relit
  l'état de la session et l'état partagé après 2 s, 4 s, puis toutes les 8 s (`Partie.INTERVALLES_ATTENTE`). La
  promesse rend la valeur de la condition, ou `null` si le jeu abandonne (`delaiMax`, `signal`, partie quittée).
  Journal : `attente.debut`, `attente.satisfaite` / `attente.abandonnee` (`nom`, `duree`, `relectures`, `cause`),
  relectures en `etat.relu` de cause `attente`.

## [0.63.0] - 2026-12-14

### Fixed
- **Retour de la page dans une partie** (#428, partie 1/3) : un téléphone qui sortait de veille gardait souvent un flux
  temps réel à moitié mort et manquait les annonces publiées pendant la veille (départ de la partie, manche suivante) :
  le joueur restait « en attente ». `api.multijoueur` relit maintenant l'état de la session et l'état partagé dès que
  la page redevient visible (`visibilitychange`), est restaurée (`pageshow`) ou retrouve le réseau (`online`) ; si le
  flux n'a rien reçu 4 s après le retour, il est relancé avec `Last-Event-ID`. Journal : `etat.relu` et
  `etat-partage.relu` portent la `cause` (`connexion`, `retour`, `restauree`, `en-ligne`), `connexion.relancee` et
  `connexion.coupee` (`relance: true`) notent la relance.

### Added
- `api.tempsReel.suivre()` : la fonction d'arrêt porte `relancer()` (reconnexion immédiate avec `Last-Event-ID`) et
  `derniereReception()` (heure des dernières données reçues du hub).

## [0.61.0] - 2026-12-12

### Added
- `Commandes#directionCardinale()` (#427, partie 2/4) : direction réduite aux quatre directions, pour un jeu sur une
  grille. Au clavier, la dernière touche enfoncée l'emporte (on tourne sans lâcher la précédente) ; au joystick, la
  composante la plus forte. Repris par Dévoilement à la place de ses flèches à l'écran.
- Thème : `.nv-joystick[hidden]` masque le joystick (cartel, pause) sans arrêter les commandes ; sur téléphone en
  paysage, le coin gauche des coins Navinum passe en colonne (maquette validée), pour ne prendre qu'une bande étroite
  à gauche.

## [0.60.0] - 2026-12-12

### Changed
- **Coins Navinum à la place du bandeau** (#427, partie 1/4) : `api.bandeau` affiche deux coins flottants, en
  surimpression, qui ne réservent plus de place au jeu (fin de `body.nv-avec-bandeau`, de `--nv-bandeau-hauteur` et
  de la colonne en paysage).
  - À gauche : retour au portail (appui maintenu, anneau) et plein écran.
  - À droite : l'avatar du joueur (dessiné #404, sinon l'initiale). Il ouvre le **panneau du profil** : XP, médailles
    et niveau, 5 dernières notifications, lien vers `/profil`, « Ce n'est pas moi ». Pastille dorée quand il y a du
    nouveau.
  - Les notifications ne s'affichent plus en bulle : annoncées aux lecteurs d'écran, gardées dans le panneau
    (`etat().notifications`, la plus récente d'abord) ; `notifier({ discret: true })` les annonce seulement.
  - La célébration d'une médaille et le « +N XP » partent de l'avatar.
  - Rendu : `VueCoins` (composants du thème `nv-coins`, `nv-coin`, `nv-profil`) remplace `VueBandeau`.

### Removed
- `api.bandeau.actions()`, `majAction()`, `replier()`, `deplier()`, `basculer()`, `menuJoueur()` : pause, son et
  règles sont des boutons du jeu ; le panneau du profil s'ouvre par `api.bandeau.panneau()`.
- Affichage du score par Navinum : `api.bandeau.score(n)` garde seulement la valeur ; le jeu l'affiche avec
  `api.arcade`.

### Added
- Module `api.commandes` (`Commandes`, `NavinumAPI.commandes`) : clavier (flèches, ZQSD, WASD, Entrée) et joystick
  virtuel commun, repris des Archives oubliées. `ecouter({ joystick, parent, actif, onAction, touchesAction })` rend
  `direction()`, `onChange(callback)`, `arreter()` ; fonctions pures `directionClavier`, `directionJoystick`,
  `borneJoystick`, `directionCardinale`, `estToucheDeplacement`. Composant `nv-joystick` du thème (à droite, tactile
  seulement).
- Module `api.arcade` (`CompteurArcade`, `NavinumAPI.arcade`) : score façon arcade dans le jeu,
  `creer(parent, { libelle, chiffres, vies })` → `score(n)`, `vies(restantes)`, `detruire()` ; `formaterScore()`,
  `vies()`. Composant `nv-arcade` du thème.
- `api.bandeau.urlProfil()`.

## [0.59.0] - 2026-12-12

### Added
- Présence du portail, « En ce moment » (#400, partie 2) : module `api.presence` (`Presence`).
  - `suivre({ exposition, interactif }, callback)` : la page compte parmi les présents (jeton d'abonnement remis par
    `POST /api/portail/presence/abonnement`, canal Mercure `/navinum/presence`) et reçoit les nombres tout de suite,
    puis à chaque `presence.nombres` publié et à chaque reconnexion ; rend la fonction d'arrêt. À la déconnexion (ou
    au changement de joueur), l'abonnement qui portait l'identité est refermé et rouvert sans elle. Une page quittée
    ne compte plus (`pagehide`, même gardée en mémoire pour le retour arrière) ; elle compte de nouveau au retour
    (`pageshow`).
  - `nombres()` (public, jamais d'exception : `disponible: false`) et `visibles({ exposition, recherche })` (comptes
    connectés seulement, `NON_IDENTIFIE` sinon).
  - Les interactifs sont comptés sans rien faire : `api.configuration.charger()` suit le canal avec l'identifiant de
    l'interactif et l'exposition du lancement. Option `new NavinumAPI({ presence: false })` pour ne pas compter.
- Ressource `PortailAPI` : `presenceAbonnement()`, `presence()`, `presenceVisibles()`.
- `api.auth.modifierProfil({ montrerAuxAutres })` documenté (compte seulement).

## [0.58.0] - 2026-12-12

### Added
- Entrée en partie à plusieurs, commune à tous les jeux (#426, partie 1) : `api.multijoueur.entree(partie, options)`
  (`Entree`) et `entree.afficher(element)` (`VueEntree`, composant `nv-entree` du thème). Écrans « Créer ou
  rejoindre » (avec « Jouer seul » si le jeu le déclare), salle d'attente du créateur (code, « Partager » par la Web
  Share API, masqué si l'appareil ne l'a pas, « Copier le lien », joueurs, « Lancer la partie » à partir du minimum),
  saisie du code en 4 cases, salle d'attente d'un invité ; `entree.demarrer()` fait entrer directement par le lien
  partagé (`?nvgroupe=`). Seul le créateur partage. Une colonne en portrait, deux en paysage. Fonctions sans instance :
  `NavinumAPI.Entree.outils` (`nettoyerCode`, `partagerLien`, `copierLien`, `partageDisponible`, `lancable`).
- État de la partie : `joueursMin` et `seul` (places déclarées par l'interactif, `x-navinum.joueurs`).
- Code d'erreur `JOUEURS_INSUFFISANTS` (409 au lancement sous le minimum de joueurs ; action `ATTENDRE`).

### Changed
- Codes de partie à **4 caractères** (au lieu de 6), toujours sans 0, O, 1 ni I.

## [0.57.0] - 2026-12-12

### Added
- Journal temps réel du navigateur (#425, partie 2) : `api.tempsReel.journal` note pendant une partie les connexions
  au hub (`connexion.ouverte` avec ou sans reprise, `depuis` = Last-Event-ID, tentative, durée de la coupure ;
  `connexion.coupee`, `connexion.erreur`), le jeton renouvelé ou refusé, la présence lue, les événements reçus
  (`evenement.recu`, sauf les signaux), les relectures de l'état et de l'état partagé (version), l'entrée et la sortie
  de la partie, la page cachée, visible, quittée ou restaurée, le réseau perdu ou retrouvé. Envoi groupé
  (`POST /api/session/{id}/journal`, 50 événements par lot, au plus toutes les 10 s, tout de suite en `keepalive`
  quand la page est cachée ou quittée), tampon borné (200), sans donnée personnelle.
- Repères d'un jeu : `api.tempsReel.journal.noter('manche.depart', { manche: 3 })`.
- Identifiant de connexion (`journal.connexion`, tiré au hasard par page) : en-tête `X-Navinum-Connexion` sur chaque
  appel à l'API et topic marqueur `/navinum/connexions/<id>` dans les abonnements au hub ; la chronologie du serveur
  (`app:temps-reel:chronologie`) relie ainsi navigateur, publications et abonnés du hub.
- `api.sessions.journal(groupe, { evenements }, { visiteurToken, keepalive })`.
- Option `new NavinumAPI({ journalTempsReel: false })` : rien n'est noté ni envoyé, ni en-tête ni topic marqueur.

## [0.56.1] - 2026-12-12

### Fixed
- Temps réel (#425) : avec la présence, la première connexion à un canal partait **sans `Last-Event-ID`**. Le hub de
  FrankenPHP 1.14 ne donne plus l'identifiant du dernier événement dans le corps de la liste des abonnements
  (`lastEventID`), seulement dans l'en-tête `Link` (`last-event-id="…"`) ; la librairie le lit désormais là (le corps
  reste lu pour un hub plus ancien). Un événement publié entre la lecture de la présence et la connexion n'est plus
  manqué.

## [0.56.0] - 2026-12-11

### Added
- Avatar d'après une photo (#405) :
  - serveur (partie 1) : `GET|POST /api/portail/avatar/analyse`, réglages d'avatar proposés à partir d'une photo
    (`{ proposition }`, valeurs du créateur seulement) ;
  - `api.portail.analysePortrait()` → `{ disponible, autorise }` (ne lève pas) et
    `api.portail.analyserPortrait(image, { consentement: true })` → proposition (sans consentement : `VALIDATION`,
    rien n'est envoyé) ;
  - `NavinumAPI.avatar.CADRAGE` (ovale de cadrage et zones de mesure), `mesurerCouleurs(pixels, largeur, hauteur)`
    (peau et cheveux mesurés sur l'appareil, `null` si la mesure n'est pas sûre) et
    `reglagesDepuisPhoto(actuels, { couleurs, proposition })` (couleurs mesurées d'abord, formes du serveur, le
    reste inchangé).

## [0.55.0] - 2026-12-11

### Added
- Avatar dessiné du joueur (#404, partie 1) : `NavinumAPI.avatar` (aussi `api.avatar` et `@navinum/api/avatar`),
  fonctions pures sans ressource en ligne :
  - `dessiner(reglages, { nom, taille })` (alias `dessinerAvatar`) : SVG assemblé à partir de calques embarqués,
    nom accessible « Avatar de … » (ou décoratif sans nom) ; `element()` pour un interactif sans framework ;
  - `reglagesValides()` (la règle du serveur), `reglagesDepuis(proposition)` (réglages toujours valides, couleurs
    ramenées à la plus proche de la palette, pour #405), `couleurProche()`, `auHasard(alea)`, `libelle()`,
    `couleurs()` (#rrggbb, pour teindre un personnage) ;
  - `CATALOGUE` (`catalogue.json`, partagé avec le serveur : formes, couleurs, noms, défaut, 6 modèles), `REGLAGES`,
    `valeurs()`.
- Le joueur porte `avatarReglages` (connexion, reprise, contexte de lancement) ; `api.auth.modifierProfil()` accepte
  `avatarReglages` et met à jour le joueur de l'appareil.
- React : composant `Avatar` dans `creerHooksReact(React)`.

### Fixed
- Avatar : les identifiants sont cherchés parmi les clés propres du catalogue (`Object.hasOwn`) ; `constructor`,
  `__proto__` ou `toString` ne passent plus pour des valeurs connues (`reglagesDepuis()` les ramène au défaut,
  `dessiner()` ne lève plus d'erreur).

## [0.54.0] - 2026-12-10

### Added
- Briques d'équipe (#369), que chaque jeu à plusieurs recodait :
  - `partie.positions({ type, battement })` (`Positions`) : envoi des positions (ou de toute donnée d'un joueur et de
    ses bots) seulement quand elles changent, battement à l'arrêt (5 s par défaut), renvoi dès qu'un joueur arrive,
    `onPosition()` sans ses propres envois, `oublier()`, `arreter()` ;
  - `partie.arbitre()` : le joueur dont l'appareil fait les tâches communes, premier humain présent dans l'ordre de
    la partie, le même partout ;
  - `NavinumAPI.equipe` (aussi `api.multijoueur.equipe`), fonctions pures utilisables hors ligne : `ecranDe(etat)`
    (accueil, salon, jeu, fin), `presentsDe()`, `arbitre()`, et le vote d'équipe pour l'état partagé
    (`ouvrirVote`, `voter`, `issueVote`, `cloreVote`, `voteOuvert` : unanimité des présents, délai de 20 s).

## [0.53.0] - 2026-12-08

### Added
- `api.portail.catalogue()` : l'interactif de chaque étape porte aussi `synopsis`, `description` et `images` (liste
  d'adresses absolues), pour présenter l'étape au visiteur (#317). Réponse du serveur seulement, librairie inchangée.

### Changed
- `etat().presents` (module multijoueur) ne compte plus un joueur marqué `parti` (page fermée ou rechargée), même si
  la présence temps réel le garde encore quelques secondes (#357) : arbitre et votants se choisissent sur `presents`
  seul. Il y revient quand la session ne le dit plus parti **et** que la présence le montre. La surveillance des
  absences (relecture de la part, #257) suit toujours la présence brute : rien ne change pour la redistribution.

## [0.52.0] - 2026-12-07

### Added
- Épreuve tirée par lots (#345, `x-navinum.epreuve.tirage`) : le serveur tire au démarrage les éléments joués, au
  hasard, sans remise et par lots ; `etat().epreuve.lots` (`[{ elements, propositions }]`), avec les bonnes réponses
  de chaque lot mélangées à part (`tirage.propositions`) et jamais deux fois la même dans un lot (`tirage.distinct`).
  Viser un élément non tiré : `VALIDATION`.
- `partie.passer(rangs)` (#345, `x-navinum.epreuve.passer`) : règle des éléments sans point ; `etat().epreuve.passer`
  et `etat().epreuve.passes`. Ressource : `api.sessions.passer()`.

## [0.51.0] - 2026-12-06

### Added
- Thème : couleurs des joueurs d'une partie `--nv-joueur-1` à `--nv-joueur-6` (variantes nuit et sable),
  exposées par `api.theme.variables()` en `joueur1` à `joueur6` (#332).

### Changed
- Bandeau : un bot porte la marque « bot » dans les notifications (« Pinceau (bot) joue avec vous » au départ,
  « Pinceau (bot) marque un point », « Pinceau (bot) gagne la partie ») (#332).

## [0.50.0] - 2026-12-05

### Added
- Bot d'un joueur seul (#332), déclaré par l'interactif (`x-navinum.bot`, mode `navigateur`) et ajouté par le serveur
  au départ d'une partie d'un seul joueur :
  - `partie.bots()` : bots à animer par cette page (`[{ id, nom, niveau, score }]`) ;
  - `partie.marquerPoint({ bot })` et `partie.signaler(type, donnees, { bot })` : au nom du bot (`NON_AUTORISE` pour
    un bot que cette page n'anime pas) ; les signaux du bot ont leur propre rythme ;
  - `etat.joueurs` : le bot suit les joueurs (`bot: true`, `id`, `niveau`, `pilote`) ; les joueurs humains ont
    `bot: false` ; `etat.places` ne compte que les humains ;
  - signal reçu : `bot` (identifiant du bot, ou null) et `pilote` (bot animé par cette page).
- `api.sessions.updateScore` et `api.sessions.signal` acceptent `bot` dans leurs données.

## [0.49.0] - 2026-12-05

### Added
- `api.pleinEcran.verrouillerOrientation(orientation = 'landscape')` et `deverrouillerOrientation()` (#321) :
  verrouillent l'orientation de l'écran pendant le plein écran (`screen.orientation.lock`), pour un jeu qui se joue
  mieux en paysage. Rend `false` sans erreur hors plein écran ou là où l'appareil ne le permet pas (iPhone,
  ordinateur) ; le verrou tombe à la sortie du plein écran.

## [0.48.1] - 2026-12-04

### Changed
- Logique sortie des ressources vers des modules (#217), sans changement de l'API publique :
  - `modules/lancement` (`Lancement`) : contexte de `api.launch()` / `api.launches.resolve()` (fonctions liées au
    jeton, `identify()` qui met à jour `ctx.visiteur`), abonnement à la configuration (`LaunchAPI.subscribeConfig`,
    `ctx.onConfigChange`) et catalogue des médailles (`ctx.medailles()` rend toujours une liste) ;
  - `modules/collections` (`Collections.toutesLesPages`) : pages d'une collection API Platform
    (`api.rfidGroupes.list`) ;
  - `modules/tempsReel/Enveloppes.js` (`suivreEnveloppes`) : filtrage des enveloppes Mercure par type
    (`api.rfidGroupes.onCreated`, configuration à chaud) ;
  - `modules/configuration/Schema.js` (`defautsDuSchema`, `Configuration.defauts`) : défauts d'un `configSchema`
    (`InteractifAPI.defaultsFromSchema` y délègue). Nouvelle méthode `api.interactifs.lireManifeste(url)` (appel
    seul) ; `chargerManifeste` est gardée.
- `NavinumAPI.Lancement`, `NavinumAPI.Collections`, `NavinumAPI.Configuration` exposés (tests, usages avancés).

---

## [0.48.0] - 2026-12-03

### Added
- Messages vocaux (#265), module `api.voix` : `api.voix.pour(partie, options)` → bouton « parler » (`brancher(bouton)` :
  maintenu à la souris, au doigt, à Espace / Entrée ou à une touche dédiée), micro demandé seulement à l'appui et
  rendu dès l'arrêt, enregistrement `MediaRecorder` (Opus, MP4/AAC sur Safari) arrêté et envoyé à la durée maximale,
  messages reçus lus à la suite (`onMessageVocal`, file d'attente), indication de qui parle et état du bouton
  (`onEtat`), `couperSon()` (son des messages reçus coupé par le joueur), `signaler()`, `onErreur()`. Disponible seulement pendant une partie d'au moins deux joueurs dont le jeu
  et le musée permettent les messages (`session.vocal`).
- Code d'erreur `MICRO_INDISPONIBLE` (accès au micro refusé ou navigateur sans enregistreur).
- `api.sessions.envoyerVocal()`, `lireVocal()`, `signalerVocal()` ; `partie.reglagesVocal()` et `partie.onVocal()`
  (bas niveau, pour `api.voix`).
- Client HTTP : corps `FormData` (multipart, `Content-Type` laissé au navigateur) et option `reponse: 'blob'`.

---

## [0.47.0] - 2026-12-02

### Added
- Indice de coopération (#283), module `api.multijoueur` : `etat.joueurs[].cooperation`, compté par le serveur à
  partir d'actions vérifiables (élément réparti partagé qui a servi à résoudre un élément, élément conjoint résolu
  avec un autre joueur) ; 0 seul ou sans épreuve.

---

## [0.46.1] - 2026-12-02

### Fixed
- Indices d'équipe (#259, `x-navinum.epreuve.indices.equipe`) : `etat.epreuve.indices` (rang → `[{ texte, joueur, a }]`),
  documenté depuis 0.45.0, n'était pas rempli ; il l'est désormais à chaque état reçu (`{}` sans indice révélé). Constaté
  en branchant le panneau « Indices de l'équipe » des Archives oubliées (#262).
- Informations réparties (#257) : l'hôte qui lance la partie (`partie.demarrer()`) lisait sa part au démarrage local,
  avant que le serveur ait réparti les éléments : il recevait une part vide et ne la relisait pas. La part est désormais
  lue après la réponse du serveur (les autres joueurs n'étaient pas touchés). Constaté en essayant les Archives
  oubliées (#262), où l'entraînement en solo n'avait aucun indice.

---

## [0.46.0] - 2026-12-02

### Added
- Retour dans une partie après un rechargement ou une fermeture de la page (#276), module `api.multijoueur` :
  - `partie.reprendre()` : au démarrage, une fois le joueur connecté, revient dans la dernière partie de ce joueur sur
    cet appareil (rang, libellé et score gardés par le serveur) ; null s'il n'y a rien à reprendre (aucune partie
    gardée, mode borne, autre interactif, délai de retour passé, partie finie) ;
  - la page fermée ou rechargée envoie un départ « pour revenir » (`leave` avec `revenir: true`) : le joueur d'une
    partie en cours y garde sa place pendant le délai de retour (`x-navinum.retour.delai`, 120 s par défaut) ;
  - une page restaurée par le navigateur (retour arrière) revient seule dans la partie ;
  - `joueurs[].parti` : joueur parti en gardant sa place (il peut revenir) ;
  - la partie retrouvée passe tout de suite à `en_cours`, l'état partagé est relu comme à toute connexion.
- Ressource `api.sessions` : `join()` / `rejoindreParCode()` acceptent `reprendre: true`, `leave()` /
  `quitterEnPartant()` acceptent `revenir: true`.

### Changed
- Élément conjoint (#258) : un joueur parti qui peut encore revenir ne compte pas dans la taille du groupe ; le joueur
  resté seul peut actionner les deux leviers (règle du petit groupe).
- `partie.quitter()` reste un départ définitif et efface la partie gardée sur l'appareil. La partie n'est jamais gardée
  en mode borne (`memoriser: false`).

---

## [0.45.0] - 2026-12-02

### Added
- Indices progressifs en texte (#259) : `partie.indice(element)` rend l'indice suivant d'un élément qui porte une
  liste secrète `indices` (`{ texte, rang, reste, index }`, `CONFLIT` quand il n'en reste plus) ; indices d'équipe
  (`x-navinum.epreuve.indices.equipe`) révélés dans `etat.epreuve.indices`. L'indice de zone est inchangé.
- Ressource `api.sessions.indice()` : corps `{ element? }`.

---

## [0.44.0] - 2026-12-02

### Added
- Éléments d'épreuve à activer par plusieurs joueurs (#258, `x-navinum.epreuve.conjoint`), module `api.multijoueur` :
  - `partie.verifier()` rend `attente` (`{ index, joueur, prets, requis, joueurs, compte, expire }`) pour un élément
    conjoint : juste mais pas encore trouvé tant que `prets < requis` ;
  - `partie.onAttente(callback)` : chaque activation d'un joueur du groupe (publication `epreuve.attente`), `moi`
    pour la nôtre.

---

## [0.43.0] - 2026-12-02

### Added
- Informations réparties entre les joueurs (#257, `x-navinum.repartition`), module `api.multijoueur` :
  - `partie.part()` : les éléments du joueur (`[{ element, valeur }]`), envoyés à lui seul par le serveur ;
  - `partie.onPart(callback)` : part complète au démarrage et à chaque changement (redistribution après un départ ou
    une absence : publication `partie.part` sans contenu, ou disparition d'un joueur de la présence) ;
  - `partie.partager(element)` : l'élément devient public, `etat.partages` (`[{ element, joueur, valeur, a }]`).
- Ressource `api.sessions` : `part()` (`GET /api/session/{id}/part`), `partager()` (`POST …/partager`).

---

## [0.42.0] - 2026-12-02

### Added
- Dépendances entre les éléments d'une épreuve (#256, `x-navinum.epreuve.requiert`), module `api.multijoueur` :
  `etat.epreuve.requiert` (rang → rangs requis), `etat.epreuve.verrouilles` (éléments encore fermés pour le joueur,
  aussi par joueur : `joueurs[].verrouilles`) ; `partie.verifier()` rend `debloques` (éléments que la réponse ouvre).
- État partagé de la partie (#256), module `api.multijoueur` :
  - `partie.etatPartage.lire()`, `.ecrire(etat, version)` (version lue obligatoire, `CONFLIT` si un autre joueur a
    écrit entre-temps), `.modifier(fn)` (lit, applique, écrit, recommence sur `CONFLIT`), `.actuel()` ;
  - `partie.onEtatPartage(callback)` : `{ etat, version, joueur, moi }` à chaque écriture (publication
    `partie.etat-partage`) et à chaque relecture (connexion, reconnexion) ; 16 Ko au plus.
- Ressource `api.sessions` : `lireEtat()` (`GET /api/session/{id}/etat`), `ecrireEtat()` (`PUT`).
- Code d'erreur `VERROUILLE` (409, élément d'épreuve encore verrouillé).

---

## [0.41.1] - 2026-12-02

### Fixed
- Présence en direct (`api.tempsReel.suivre(…, { presence: true })`, donc `etat.presents` d'une partie) : les arrivées
  et départs publiés par le hub de FrankenPHP (`"type": "subscription"`, en minuscules) étaient ignorés ; seule la liste
  lue à la connexion comptait. Les deux écritures sont désormais acceptées (#261).
- Présence après une reconnexion (coupure réseau, hub redémarré) : la liste des connectés est **relue** et remplace
  l'ancienne. Avant, les identifiants d'abonnés d'avant la coupure restaient : un joueur parti ensuite restait
  « présent » (#261).

---

## [0.41.0] - 2026-12-01

### Added
- Signaux éphémères entre les joueurs d'un groupe (#255), module `api.multijoueur` :
  - `partie.signaler(type, donnees)` : message court au groupe (position, signal prédéfini, réaction), jamais gardé ;
    les envois trop rapprochés sont regroupés (seul le dernier de chaque type part), au rythme du groupe
    (`session.signaux.intervalle`, réglé par `x-navinum.signaux.intervalle` de l'interactif, 250 ms par défaut) ;
  - `partie.onSignal(callback)` : `{ joueur, type, donnees, moi, a }` reçus sur le canal de la partie (`partie.signal`).
- Ressource `api.sessions` : `signal()` (`POST /api/session/{id}/signal`).
- Code d'erreur `TROP_DE_REQUETES` (429, action `ATTENDRE`).

---

## [0.40.0] - 2026-12-01

### Added
- Création de groupe améliorée (#105), module `api.multijoueur` :
  - `partie.creer(nom, { prive, nomGroupe, options })` : l'hôte crée un groupe, **privé par défaut** (rejoint par son
    code seulement, jamais annoncé dans la liste publique), au nom généré s'il n'est pas choisi ;
  - `partie.rejoindreParCode(code, nom)` et `api.multijoueur.codeInvitation()` (code lu dans le lien `?nvgroupe=`) ;
  - `partie.lienInvitation()` : adresse de la page avec le code, sans le jeton de lancement ;
  - `partie.regler({ nomGroupe, options })` et `partie.exclure(joueur)` : hôte seulement, dans le lobby ;
  - état : `nomGroupe`, `code`, `prive`, `places` (places restantes), `options`, `exclu`.
- Ressource `api.sessions` : `rejoindreParCode()`, `reglages()`, `exclure()` (`POST /api/session/code/{code}/join`,
  `/{id}/reglages`, `/{id}/exclure`).
- Code d'erreur `EXCLU` (403, action `CHOISIR_AUTRE_GROUPE`).

### Changed
- `etat.groupe` est l'**identifiant** du groupe (son nom pour un groupe public, `#<code>` pour un groupe privé) : à
  l'écran, afficher `etat.nomGroupe`. Rien ne change pour les groupes publics.

---

## [0.39.0] - 2026-12-01

### Added
- `api.portail.lancerInteractif(id)` (interne, portail) : lancement sans étape d'un interactif hébergé ouvert
  directement, pour lui remettre le joueur connecté (`POST /api/portail/interactifs/{id}/lancer`, #173).

### Fixed
- `api.auth.exigerJoueur()` ne boucle plus vers la connexion du portail quand un interactif est ouvert sans `?nv=`
  (#173). La connexion crée désormais un lancement pour lui remettre le joueur ; si la remise échoue quand même, le
  second retour sans joueur **rejette** avec `NON_IDENTIFIE` (un seul aller-retour par 5 minutes).

---

## [0.38.0] - 2026-12-01

### Removed
- Méthodes qui appelaient des **routes inexistantes** côté serveur (404), jamais utilisées par un interactif (#216) :
  `api.parcours`, `api.rfid` et `api.logVisites` en entier, `api.expositions.getActive()`,
  `api.interactifs.logInteraction()`, `api.visiteurs.getByRfid()` et `register()`. Un besoin réel passera par un
  module documenté et testé.
- Alias obsolètes : `api.visiteurs.identifier()`, `courant()`, `oublier()` (depuis 0.9.0 : `api.auth.connecter()`,
  `joueur()`, `oublier()`) et `api.rfidGroupes.findByNom()`, `findOrCreate()` (depuis 0.10.0 :
  `api.multijoueur.groupes.trouver()`, `trouverOuCreer()`).

---

## [0.37.0] - 2026-11-30

### Added
- Bandeau : **actions du jeu** (#212). `api.bandeau.actions([{ id, icone, libelle, actif?, desactive?, onClick }])`
  place les boutons propres au jeu (son, pause…) dans le bandeau, en ligne en portrait et en colonne en paysage.
  `majAction(id, changements)` met à jour une bascule ; `actions([])` les retire.
- Bandeau : **menu du joueur**. Toucher l'icône (initiale) ou le pseudo ouvre un menu avec le pseudo et « Ce n'est pas
  moi ». Il se ferme par Échap ou par un toucher ailleurs (`aria-expanded`).

### Changed
- « Ce n'est pas moi » quitte la barre du bandeau pour le menu du joueur. L'action est la même (`pasMoi()`,
  `apresPasMoi`).

---

## [0.36.0] - 2026-11-30

### Added
- `api.pleinEcran` (#197) : `possible()`, `actif()`, `basculer()`, `onChange()`. Mettre la page en plein écran, ou en
  sortir. Masqué là où l'appareil ne le permet pas (iPhone). Aussi `NavinumAPI.PleinEcran`.
- Bandeau : **bouton plein écran**, suivi même quand on sort par Échap ou par le système ; option `pleinEcran: false`.

### Changed
- Bandeau sur téléphone (#197), dans le thème :
  - **en paysage**, une colonne sur le bord droit (initiale du joueur, retour au portail, plein écran, score, XP,
    médailles), rétractable vers la droite, et la page lui réserve la place à droite ;
  - **en portrait**, une seule ligne compacte (initiale à la place du pseudo, libellés masqués) ;
  - notifications et célébrations repositionnées, encoches respectées (`safe-area`).

---

## [0.35.0] - 2026-11-30

### Added
- `api.configuration.charger()` rend aussi `interactif: { id, libelle }` (#182) : le libellé saisi dans l'admin, en
  lancement **comme en mode autonome** (avant, seul le lancement le donnait), à défaut celui du manifeste.

---

## [0.34.0] - 2026-11-30

### Added
- Bandeau : bouton **« retour au portail »** (icône maison, #189), confirmé par un **appui maintenu 1,5 s** (un anneau se
  remplit ; relâcher annule ; au clavier, maintenir Entrée ou Espace) au lieu d'une boîte « oui / non ». Un appui bref
  rappelle « Maintenez pour revenir au portail ». Destination : la page de l'exposition du lancement, sinon l'accueil
  du portail (`api.bandeau.urlPortail()`).
- `api.bandeau.afficher({ avantPortail, portail })` : `avantPortail()` est appelé (attendu 2 s au plus, jamais
  bloquant) avant le départ, pour enregistrer la mémoire du joueur ; `portail: false` masque le bouton.
- `api.bandeau.retourPortail()` : le même départ, appelable par code.

---

## [0.33.0] - 2026-11-30

### Added
- Bandeau : **gains animés communs à tous les jeux**. Score et XP défilent jusqu'à leur nouvelle valeur avec un « +N »
  qui s'envole (`.nv-gain`) ; chaque nouvelle médaille est **célébrée** sous le bandeau (`.nv-celebration` :
  illustration ou 🏅, libellé, description ; une à la fois, 3,6 s). Animations réduites avec `prefers-reduced-motion`.
- `api.bandeau.score(n)` : score de la partie d'un jeu solo dans le bandeau (`null` le retire).
- État du bandeau : `gains` (`{score, xp}` gagnés à ce rendu) et `celebration` (médaille célébrée).

### Changed
- La notification d'une médaille dit « Nouvelle médaille : … » (elle double la célébration pour les lecteurs
  d'écran).

---

## [0.32.0] - 2026-11-29

### Added
- `api.memoire` (#176) : mémoire du joueur pour l'interactif, petit état JSON (4 Ko au plus) gardé par Navinum
  (`lire()`, `ecrire(etat)` qui remplace l'état, `effacer()`), propre au joueur connecté et à l'interactif (celui
  du lancement, sinon du manifeste lu par `api.configuration.charger()`). Sans joueur : `null`, rien d'enregistré.
  API : `GET|PUT|DELETE /api/visiteur/moi/memoire/{interactif}` (Bearer).
- `api.configuration.manifest` : manifeste lu par le dernier `charger()`.

---

## [0.31.0] - 2026-11-29

### Added
- Documentation de référence générée depuis le JSDoc (`npm run doc`, JSDoc 4) dans `public/docs/librairie/`, servie
  par Navinum à `/docs/librairie/index.html`, aux couleurs du thème et sans ressource en ligne ; vérifiée par la CI
  (#101). Elle ne montre que ce qu'un interactif utilise : les méthodes du portail et des modes de connexion
  (balise `@interne`) et les modules internes en sont exclus.

### Removed
- `create`, `update`, `patch` et `delete` génériques des ressources (`api.expositions`, `api.parcours`,
  `api.interactifs`, `api.visiteurs`, `api.rfid`, `api.logVisites`) : ces données sont saisies dans l'admin, jamais
  par un interactif, et le serveur refusait déjà ces appels (`ROLE_ADMIN`). Les écritures permises restent des
  méthodes dédiées (`sessions.create`, `rfidGroupes.create`, `logVisites.track`…).

### Changed
- README recentré sur le développeur d'interactif : authentification présentée comme une boîte noire
  (`exigerJoueur()` / `connecter({ pseudo })`), thème Navinum facultatif ; comptes en ligne, OAuth, ajout d'un mode
  et portail déplacés dans `docs/projet/visiteurs.md`.

---

## [0.30.0] - 2026-11-29

### Added
- Bandeau : bouton **« Ce n'est pas moi »** (affiché quand un joueur est connecté). Il quitte les parties suivies,
  déconnecte le joueur (session révoquée) puis recharge l'interactif ; `afficher({ apresPasMoi })` remplace le
  rechargement, `api.bandeau.pasMoi()` le déclenche par code. Utile sur une borne ou une tablette partagée.
- `api.auth.urlConnexion(retour, { changer: true })` et `api.auth.changerJoueur()` : le portail déconnecte aussi son
  propre joueur (`/connexion?changer=1`) ; `exigerJoueur()` le demande une fois après « Ce n'est pas moi ».

---

## [0.29.1] - 2026-11-29

### Fixed
- `api.portail.progression()` (et donc le bandeau) ne fait plus de requête avec un jeton conservé déjà expiré : elle
  rend `null` en attendant la reprise de la session (`api.auth.onChange`), au lieu d'un 401 dans la console au premier
  chargement d'un interactif.

---

## [0.29.0] - 2026-11-29

Bandeau Navinum en haut des interactifs (#150).

### Added
- Module `api.bandeau` (`@navinum/api/bandeau`) : pseudo, score de la partie, XP (total et par typologie), médailles,
  mis à jour en direct ; notifications en file (gains, autres joueurs du groupe : arrivée, départ, point, trouvaille,
  fin de partie) ; repli vers la gauche ; `afficher()`, `masquer()`, `notifier()`, `replier()`, `deplier()`,
  `basculer()`, `suivrePartie()`. Logique dans `Bandeau`, rendu DOM sans framework dans `VueBandeau`.
- Les parties créées par `api.multijoueur.partie()` sont suivies automatiquement par le bandeau.
- `api.portail.progression()` renvoie `xpParTypologie`.

---

## [0.28.0] - 2026-11-29

Épreuves : une seule mécanique, commune à tous les jeux, vérifiée par le serveur (#149, suite de #98 et #100). Le quiz
vérifie désormais ses réponses côté serveur.

### Added
- `x-navinum.epreuve` dans le `configSchema` (`partage`, `essais`, `nombre`, `mode`, `duree`) : le comportement se règle
  dans la déclaration du secret, jamais par le nom du jeu. Un secret peut aussi être un champ de chaque élément d'une
  liste non secrète.
- `partie.verifier(reponse, { element })` : réponse qui vise un élément ; `revele` donné une fois l'élément réglé.
- `api.multijoueur.partie({ interactif })` accepte une fonction (relue à l'entrée dans le groupe).

### Changed (rupture)
- `partie.demarrer(variante, { epreuve })` remplace `{ cle }` ; `etat.epreuve` (avec `partage`, `essais`, `resolus`)
  remplace `etat.jeu` (`trouvailles`) ; `etat.variante` remplace `etat.theme` (variante libre et facultative).
- `api.sessions.start()` : `{ variante, epreuve }` ; `api.sessions.verifier()` : `{ reponse, element }`.
- Fin et gagnant d'une partie avec épreuve décidés par le serveur ; `objectif` ne sert plus qu'aux parties sans épreuve.

---

## [0.27.0] - 2026-11-29

Parties distinguées par interactif (#146).

### Changed
- Une partie est retrouvée par **interactif + nom du groupe** : un groupe « Classe 4B » du quiz et un groupe
  « Classe 4B » des 7 différences sont deux parties. `api.multijoueur.partie()` retient `session.interactif` à
  l'entrée et le repasse à chaque appel ; rien ne change pour les interactifs (en mode autonome, passer
  `{ interactif: id }` comme les 7 différences).
- `api.sessions.*` : option `{ interactif }` (paramètre d'URL `?interactif=`) pour les appels qui suivent `create` /
  `join`.

---

## [0.26.0] - 2026-11-29

Joueurs des parties multijoueur identifiés par leur jeton visiteur (#58).

### Changed
- `api.multijoueur.partie()` : le joueur est le visiteur connecté (`api.auth`) ; son jeton visiteur est joint à chaque
  appel de session (relu à chaque appel, donc toujours le jeton prolongé). Le nom n'est plus qu'un libellé.
  `rejoindre()` sans visiteur connecté lève `NON_IDENTIFIE`.
- `api.sessions.*` : dernier argument `{ visiteurToken }` (chaîne, ou fonction relue au moment de l'appel pour
  `quitterEnPartant`), joint en `Authorization: Bearer`. `playerName` n'est plus envoyé pour `start`, `updateScore`,
  `verifier`, `indice`, `abonnement` (le serveur l'ignore) ; il reste le libellé du joueur pour `create` et `join`.
- Le serveur réserve l'état d'une partie (`get`, `fin`, `abonnement`) à ses joueurs.

### Added
- Code d'erreur `NOM_DEJA_PRIS` : un autre joueur du groupe porte déjà ce nom.

---

## [0.25.0] - 2026-11-28

Jeux « à trouvailles » vérifiés par le serveur (#100, avec #98 simplifié) : premier usage, les 7 différences.

### Added
- `api.multijoueur.partie({ interactif })` : en mode autonome, désigne l'interactif dont le serveur lit la configuration
  secrète (lancé par Navinum, le jeton de lancement suffit).
- `partie.demarrer(theme, { cle })` : démarre une recherche du secret `cle` (pointeur JSON, ex. `/scenes/0/differences`).
- `partie.verifier(reponse)` → `{ juste, deja, index, revele }`, `partie.indice()` → `{ x, y, r, index }` ; à l'échéance,
  la librairie demande elle-même la fin au serveur (`/fin`).
- `etat().jeu` (`total`, `mode`, `echeance`, `trouvailles`, `fin`, `resultat`) ; `erreurs` et `indices` par joueur.
- `api.sessions.verifier()`, `indice()`, `fin()` (HTTP).
- Code d'erreur `PARTIE_TERMINEE`.

### Changed
- `api.sessions.start()` renvoie aussi l'état de la partie (`session`).

---

## [0.24.0] - 2026-11-28

Temps réel robuste (#95) : enveloppe unique, canaux privés, reprise après coupure, présence, horloge commune.

### Added
- `api.tempsReel.suivre(abonnement, { onEvenement, onOpen, presence, onPresence, renouveler, onError })` : suit un
  canal privé avec le jeton remis par l'API, présence comprise (une seule connexion).
- `api.horloge` : `synchroniser()` (`GET /api/horloge`), `maintenant()`, `restant(echeance)`, `ecoule(instant)`.
- `api.sessions.abonnement(groupe, { playerName })` : `POST /api/session/{id}/abonnement` (renouvellement du jeton).
- `Partie` : `etat.presents` (joueurs connectés) ; `etat.debut` = début absolu donné par le serveur.
- Point d'entrée `@navinum/api/temps-reel`.

### Changed
- `core/Realtime.js` : lecteur SSE sur `fetch` (plus d'`EventSource`) ; jeton dans `Authorization`,
  `Last-Event-ID` renvoyé à la reconnexion (1 s doublée jusqu'à 30 s, `retry:` respecté), renouvellement du jeton.
- Messages au format enveloppe `{ id, type, version, date, donnees }` : `partie.etat`, `config`, `groupe.cree`.
- Topic d'une partie : `/navinum/parties/{hachage}` (privé). `ctx.mercure` porte `jeton` et `expire`.

### Removed
- `api.sessions.subscribe()` : remplacé par `api.tempsReel.suivre()` (le module `Partie` s'en charge).

---

## [0.23.0] - 2026-11-28

Configuration de l'interactif réglée dans l'admin (#97).

### Added
- `api.configuration.charger({ manifeste?, jeton? })` : configuration effective, lancé (`ctx.config`) ou autonome
  (configuration de l'interactif lue dans Navinum, à défaut valeurs du manifeste) ; rend aussi `ctx`, `defaults`,
  `source`.
- `api.interactifs.configuration(id)` : `GET /api/interactifs/{id}/configuration`.

---

## [0.22.0] - 2026-11-28

Interactifs servis sur leur sous-domaine (#118).

### Added
- `ctx.recupererJoueur()` / `api.launches.recupererJoueur(jeton)` : joueur rattaché au lancement remis à
  l'interactif (`POST /api/launch/{jeton}/joueur`), une seule fois, dans les 15 minutes, jamais en mode borne.
- `api.auth.reprendre()` (donc `exigerJoueur()`) l'utilise quand l'appareil n'a pas de joueur : un interactif servi
  sur le sous-domaine des interactifs retrouve le joueur du portail.

### Changed
- `baseURL` par défaut : `window.APP_CONFIG.API_URL` (donné par `/config.js` sur le sous-domaine des interactifs),
  sinon l'origine de la page.

---

## [0.21.1] - 2026-11-28

Interactifs hébergés dans `public/interactifs/<id>/` (#116).

### Changed
- Documentation : `api.interactifs.chargerManifeste()` reçoit l'adresse du manifeste **relative à la page**
  (`new URL('navinum.json', document.baseURI).href`), plus `/quiz/navinum.json` : un interactif ne connaît pas son
  dossier. Aucun changement de code.

---

## [0.21.0] - 2026-11-28

RGPD (#92).

### Added
- `api.auth.exporterDonnees()` : toutes les données du joueur (profil, compte, XP, médailles, parties).
- `api.auth.supprimerCompte()` : suppression définitive (anonymisation côté serveur), joueur oublié sur l'appareil.
- `api.visiteurs.exporter()`, `supprimer()`.

### Fixed
- Le client HTTP envoie maintenant le corps des requêtes DELETE (confirmation de suppression).

---

## [0.20.0] - 2026-11-28

Inscription courte et « Mon profil » (#91).

### Added
- `api.auth.profil()` et `api.auth.modifierProfil(donnees)` (pseudo, avatar, prénom, nom, date de naissance, code
  postal, ville, newsletter ; pseudo et avatar mis à jour sur l'appareil) ; `api.visiteurs.profil()`,
  `modifierProfil()`.

### Changed
- `api.auth.creerCompte({ …, conditions: true })` : l'acceptation des conditions d'utilisation est **obligatoire**
  (`conditionsAcceptees` envoyé au serveur) ; la newsletter se règle plutôt dans « Mon profil ».

---

## [0.19.0] - 2026-11-28

### Added
- `api.auth.motDePasseOublie(email, { retour })` : chemin où revenir après la reconnexion, transmis dans le lien de
  l'e-mail (#90).

---

## [0.18.0] - 2026-11-28

Connexion par le portail (#89).

### Added
- `api.auth.reprendre()` : reprend le joueur conservé sur l'appareil quel que soit son mode (invité, compte, OAuth),
  par sa session ou son secret d'appareil, et rattache la partie lancée ; null sans joueur (appareil révoqué : oublié).
- `api.auth.exigerJoueur({ retour })` : joueur obligatoire ; sans joueur, envoie vers l'écran de connexion du portail
  (`/connexion?retour=…`), qui ramène ensuite à l'interactif. À ne pas utiliser sur une borne.
- `api.auth.urlConnexion(retour)`.

---

## [0.17.0] - 2026-11-28

Portail visiteur (#88, partie API).

### Added
- **Module `api.portail`** (`@navinum/api/portail`) : `catalogue()` (expositions → parcours → étapes),
  `lancer(etapeId)` (adresse de l'interactif avec `?nv=`, partie rattachée au joueur connecté), `progression()`
  (XP, niveau, médailles, étapes jouées, partie à reprendre ; null sans joueur).
- `api.portails` : appels HTTP correspondants.

---

## [0.16.0] - 2026-11-28

Thème graphique Navinum « Exploration » (#82).

### Added
- **Module `api.theme`** (`@navinum/api/theme`) : `appliquer({ variante })` charge `/theme/navinum.css` du serveur
  Navinum (une seule fois, jamais bloquant) et active le thème ; `variante('nuit' | 'sable')` ; `variables()` rend
  les couleurs et réglages actuels pour un canvas ou une animation.

---

## [0.15.0] - 2026-11-26

E-mails des comptes visiteurs (#71).

### Added
- `api.auth.motDePasseOublie(email)` : lien de réinitialisation envoyé par Navinum (réponse identique que le compte
  existe ou non).
- `api.auth.reinitialiserMotDePasse(jeton, motDePasse)` : pour un interactif qui gère lui-même la page du lien.
- `api.auth.renvoyerVerification()` : renvoie le lien de vérification de l'adresse du compte connecté.
- `api.visiteurs.motDePasseOublie()`, `reinitialiserMotDePasse()`, `verifierEmail()`, `renvoyerVerification()` ;
  code d'erreur `LIEN_COMPTE_INVALIDE`.

---

## [0.14.0] - 2026-11-24

### Added
- `api.gamification.medailles()` / `ctx.medailles()` / `api.launches.medailles()` : catalogue des médailles de
  l'interactif lancé (`GET /api/launch/{jeton}/medailles`), avec `obtenue` et `obtenueLe` pour le joueur connecté.

---

## [0.13.0] - 2026-11-24

Connexion OAuth multi-fournisseurs (#4, partie 2).

### Added
- **Mode `oauth`** : `api.auth.connecter({ mode: 'oauth', fournisseur: 'google' | 'microsoft' | 'facebook' })`
  (page quittée vers le fournisseur) et **`api.auth.retourConnexion()`** au chargement de la page (échange du code à
  usage unique, rattachement de la partie). Un joueur connecté lie le fournisseur à son compte.
- `api.auth.fournisseursOAuth()` : fournisseurs activés sur le serveur.
- `api.visiteurs.fournisseursOAuth()`, `demarrerOAuth()`, `echangeOAuth()` ; code d'erreur `CONNEXION_ANNULEE`.
- Exemple d'identification : boutons « Continuer avec … » et gestion du retour.

---

## [0.12.0] - 2026-11-24

Comptes en ligne (#4, partie 1).

### Added
- **Mode `compte`** : `api.auth.connecter({ mode: 'compte', email, motDePasse })` ; sans mot de passe, reprise de la
  session du compte conservée sur l'appareil.
- `api.auth.creerCompte({ email, motDePasse, pseudo?, newsletter? })` : un invité connecté devient un compte et garde
  ses XP, médailles et historique.
- `api.visiteurs.inscription()`, `connexion()` ; codes d'erreur `EMAIL_DEJA_UTILISE`, `IDENTIFIANTS_INVALIDES`,
  `TROP_DE_TENTATIVES` (statut 429).
- Exemple d'identification : formulaire de compte (création depuis un invité, connexion).

---

## [0.11.0] - 2026-11-24

Module d'authentification finalisé (#3).

### Added
- **Contrat des modes de connexion** : `api.auth.ajouterMode(nom, { connecter, entretenir?, deconnecter? })`. La
  prolongation (`entretenir()`) et la déconnexion passent par le mode du joueur (avant : toujours le mode invité),
  prêt pour le compte en ligne, OAuth (#4) et le badge RFID (#5). Une simple fonction reste acceptée.
- **Exemple d'intégration** sans React : `public/exemples/identification/index.html`.

### Fixed
- `NavinumAPI.erreurs.decrire()` remplaçait le message précis d'une erreur levée par la librairie elle-même
  (ex. « Le pseudo doit faire entre 2 et 40 caractères ») par le message générique du catalogue.

---

## [0.10.0] - 2026-11-24

Modules réutilisables, partie 2 (#53).

### Added
- **Module multijoueur** `api.multijoueur` : `partie({ objectif })` → `rejoindre()`, `demarrer()`, `marquerPoint()`,
  `terminer()`, `quitter()`, `etat()`, `onChange()` ; `api.multijoueur.groupes` (`lister()`, `trouver()`,
  `trouverOuCreer()`, `onCree()`). Logique extraite du quiz
  (lobby, leader, démarrage synchronisé, scores en direct, premier à l'objectif gagnant, départ à la fermeture).
- **Couche React facultative** : `NavinumAPI.creerHooksReact(React)` → `usePartie`, `useJoueur`, `useGains`.
- Points d'entrée `@navinum/api/multijoueur` et `@navinum/api/react`.

### Changed
- `resources/RfidGroupeAPI.js` ne fait plus que les appels HTTP (`list`, `create`, `onCreated`) ; la recherche par
  nom et la création à la demande passent dans le module multijoueur (`api.multijoueur.groupes`).

### Deprecated
- `api.rfidGroupes.findByNom()` et `findOrCreate()` : utiliser `api.multijoueur.groupes.trouver()` et
  `trouverOuCreer()`.

### Fixed
- Un lien de lancement réutilisé par un autre joueur, alors que le précédent était encore actif, créditait le
  joueur précédent. Les événements et médailles demandées portent désormais le jeton du joueur connecté
  (`Authorization`) ; le serveur ne crédite que le joueur rattaché (sinon `rattache: false`, personne n'est crédité,
  `api.gamification.evenement()` rend `null`). `api.auth.connecter()` indique `rattache: false` et
  `motif: 'DEJA_RATTACHE'` pour que l'interactif prévienne le joueur.
- `rfidGroupes.list()` ne rendait que les 30 premiers groupes (pagination API Platform) : un groupe récent
  n'apparaissait pas dans les listes, et `findByNom()` / `findOrCreate()` pouvaient le manquer. Toutes les pages
  sont désormais lues.

---

## [0.9.0] - 2026-11-24

Modules réutilisables, partie 1 (#53).

### Added
- **Module gamification** `api.gamification` : `evenement(type, payload)` (gains ou null, jamais bloquant),
  `demanderMedaille()`, `onGains()`, `bilan()`.
- Points d'entrée par module pour les bundlers (`package.json` › `exports`) : `@navinum/api/erreurs`,
  `@navinum/api/auth`, `@navinum/api/gamification`.

### Changed
- Un dossier par module (`src/modules/erreurs`, `auth`, `gamification`). La logique de session (reprise sur
  l'appareil, prolongation, stockage) quitte `resources/VisiteurAPI.js` pour `modules/auth` (`ModeInvite`,
  `Stockage`) : les ressources ne font plus que les appels HTTP.

### Deprecated
- `api.visiteurs.identifier()`, `courant()`, `oublier()` : utiliser `api.auth.connecter()`, `joueur()`, `oublier()`.

---

## [0.8.0] - 2026-11-23

Sessions visiteur à durée limitée (#6).

### Added
- Jeton visiteur `nvv2` : **30 min d'inactivité**, **12 h au plus**, révocable. `api.auth` le prolonge à chaque
  événement de la partie (`ctx.track()` → `api.auth.entretenir()`).
- Reprise sur le même appareil : après expiration, `connecter()` / `visiteurs.identifier()` avec le même pseudo
  retrouve le même profil grâce au secret d'appareil conservé (`nva1.…`).
- `api.auth.connecter({ memoriser: false })` (borne partagée), `api.auth.oublier()` (« Ce n'est pas moi »).
- `api.visiteurs.reprendre()`, `renouveler()`, `deconnexion()`.

### Changed
- `api.auth.deconnecter()` est asynchrone et **révoque la session côté serveur** (avant : oubli local seulement,
  désormais `api.auth.oublier()`).
- Les anciens jetons `nvv1` ne sont plus acceptés comme jetons d'accès ; la librairie les échange une fois contre un
  appareil (les visiteurs existants gardent leur profil).

---

## [0.7.0] - 2026-11-23

### Added
- `ctx.demanderMedaille(libelle)` / `api.launches.demanderMedaille(token, libelle)` : médaille demandée par
  l'interactif (`POST /api/launch/{jeton}/medailles`), limitée aux médailles `attribuables` de ses règles (#8).
- `sessions.create()` / `join()` acceptent `launchToken` : le serveur impose `joueursMax` du lancement (#17).
- Codes d'erreur `SCORE_REFUSE`, `MEDAILLE_NON_ATTRIBUABLE`, `MEDAILLE_INCONNUE`.

---

## [0.6.0] - 2026-11-22

Deux modules transverses pour tous les interactifs : erreurs et authentification.

### Added
- **Module d'erreurs** `NavinumAPI.erreurs` (aussi `api.erreurs`) : `decrire(err)` → `{ code, titre, message,
  reessayable, action, status, details, erreur }`, codes stables indépendants des statuts HTTP (`RESEAU`,
  `LIEN_EXPIRE`, `PARTIE_EN_COURS`, `GROUPE_COMPLET`…), `est(err, ...codes)`, `creer(code, message)`. Aucun affichage.
- `api.onError(callback)` : appelé pour chaque erreur d'API (après les nouvelles tentatives), avec l'erreur décrite.
- **Module d'authentification** `api.auth` : `connecter({ mode, pseudo })` (mode `invite` ; `compte`, `oauth`, `rfid`
  à venir), `joueur()`, `deconnecter()`, `onChange()`, `modes()`, `ajouterMode()`. Rattache automatiquement la partie
  lancée par `api.launch()` au joueur.
- `api.sessions.quitterEnPartant(sessionId, { playerName })` : quitte le groupe à la fermeture de la page
  (requête `keepalive`).
- Les erreurs portent `code` (code métier du serveur) et `body` (corps de la réponse).

### Fixed
- Les noms de groupe contenant `?`, `#` ou `%` cassaient les URL de session : ils sont désormais encodés.
- Le minuteur de timeout n'était pas libéré quand `fetch` échouait (process Node maintenu 30 s, minuteurs inutiles
  dans le navigateur).
- `error.status` vaut le statut HTTP réel (ex. 422 et non 400 pour une `ValidationError` d'API Platform).

---

## [0.5.1] - 2026-11-23

### Fixed
- Les erreurs renvoyées par le serveur perdaient leur message : seule une propriété `message` était lue, alors que
  Navinum renvoie `{ error }` et API Platform `{ detail }`. Le message réel est désormais transmis
  (ex. « Une partie est en cours dans ce groupe… » au lieu de « Données invalides »).
- 422 (validation API Platform) traité comme `ValidationError` ; pour les autres codes (409, 403…), le code HTTP est
  disponible dans `error.status`.

---

## [0.5.0] - 2026-11-22

La librairie devient le **seul point d'accès** des interactifs à Navinum : API, temps réel, identification.

### Added
- `api.rfidGroupes` : `list(params)`, `findByNom(nom)`, `create(nom)`, `findOrCreate(nom)` (JSON-LD géré par la
  librairie) et `onCreated(callback)` (Mercure, topic `rfid-groupes`).
- `api.sessions.subscribe(sessionId, callback, { onError })` : suivi temps réel d'une session (Mercure, topic
  `/navinum/sessions/{id}`), avec relecture de l'état à chaque (re)connexion. Remplace le polling.
- `api.visiteurs.identifier(pseudo)` : réutilise le visiteur conservé sur l'appareil (même pseudo, jeton valide) ou
  crée un invité ; `api.visiteurs.courant()` et `api.visiteurs.oublier()`. Premier élément du module d'authentification.
- `api.interactifs.chargerManifeste(url)` → `{ manifest, defaults }` et `InteractifAPI.defaultsFromSchema(schema)`.
- Options `mercureHub` (hub Mercure, défaut `/.well-known/mercure`) et `storage` (défaut `localStorage`, `null` pour
  ne rien conserver).
- Module interne `core/Realtime` : abonnement Mercure unique pour toute la librairie (`ctx.onConfigChange()` s'appuie
  dessus).
- Tests de la librairie (`npm test`, runner natif de Node) exécutés sur le bundle construit, lancés par la CI.

### Fixed
- Les réponses `application/ld+json` (API Platform) et `application/problem+json` n'étaient pas décodées en objet
  (renvoyées en texte brut).

---

## [0.4.0] - 2026-11-22

### Added
- `api.visiteurs.inviter(pseudo)` : crée un visiteur invité (`POST /api/visiteur/invite`) et renvoie
  `{ visiteur: { id, pseudo, anonyme }, token }` (jeton visiteur `nvv1.…`).
- `api.visiteurs.moi(token)` : profil du visiteur pour un jeton (`GET /api/visiteur/moi`), 401 si invalide.
- `api.launches.identify(token, visiteurToken)` et `ctx.identify(visiteurToken)` : rattache le visiteur au
  lancement (`POST /api/launch/{token}/visiteur`) ; ses événements sont ensuite enregistrés à son nom.

### Changed
- Les opérations CRUD `api.visiteurs` (`/api/visiteurs`) sont réservées à l'admin côté serveur (401 sinon).

### Deprecated
- `api.visiteurs.register()` et `api.visiteurs.getByRfid()` : endpoints inexistants, remplacés à terme par le
  module d'authentification (en ligne / RFID).

---

## [0.3.0] - 2026-11-21

### Added
- `ctx.mercure` dans le contexte de `api.launch()` : `{ hub, topics: { config } }` ou `null` (aperçu hors parcours).
- `ctx.onConfigChange(callback)` : écoute Mercure (`EventSource` sur `hub?topic=<topics.config>`) et appelle
  `callback(config)` à chaque enregistrement de la configuration dans l'admin. Retourne une fonction de
  désabonnement ; no-op (fonction vide) si `ctx.mercure` est null ou si `EventSource` est indisponible.
- `LaunchAPI.subscribeConfig(mercure, callback, options)` : variante bas niveau.

---

## [0.2.0] - 2026-11-21

### Added
- `api.launch(token?)` : récupère le contexte de lancement d'un interactif via le jeton `?nv=`
  (`GET /api/launch/{token}`). Retourne `{ token, interactif, parcours, exposition, config, visiteur, expiresAt, track(type, payload) }`,
  ou `null` si aucun jeton n'est présent dans l'URL (mode autonome).
- `ctx.track(type, payload)` : envoi d'un événement d'interactif (`POST /api/launch/{token}/events`).
- `LaunchAPI` (`api.launches`) : `get(token)`, `sendEvent(token, type, payload)`, `resolve(token)`,
  `LaunchAPI.getTokenFromUrl(search)`.
- `NavinumAPI.getLaunchToken(search?)` et `NavinumAPI.LAUNCH_TOKEN_PARAM` (`'nv'`).
- `GoneError` (HTTP 410), levée notamment pour un jeton de lancement expiré.

### Changed
- `ApiClient.handleError()` traduit désormais le statut 410 en `GoneError` (auparavant `NavinumAPIError` générique).

---

## [0.1.0] - 2025-01-17

### Added
- 🎉 Version initiale de la librairie Navinum API
- Core components :
  - `ApiClient` - Client HTTP avec fetch, retry automatique, intercepteurs
  - `Config` - Gestion de la configuration (baseURL, timeout, debug, retry)
  - `Errors` - Hiérarchie d'erreurs (NetworkError, ValidationError, UnauthorizedError, NotFoundError, ServerError)
- Resources API :
  - `SessionAPI` - Gestion des sessions multi-joueurs (create, join, leave, start, updateScore, reset, clearAll, get)
  - `ExpositionAPI` - CRUD expositions + getActive(), search()
  - `ParcoursAPI` - CRUD parcours + getByExposition()
  - `InteractifAPI` - CRUD interactifs + getByParcours(), logInteraction()
  - `VisiteurAPI` - CRUD visiteurs + register(), getByRfid()
  - `RfidAPI` - Scan et association de tags RFID
  - `LogVisiteAPI` - Tracking des visites + track(), getByVisiteur(), getStats()
- Pattern Resource avec BaseResource pour CRUD standard
- Build Webpack (dev et prod) avec Babel pour compatibilité navigateurs
- Mode debug avec logs console
- Retry automatique en cas d'erreur réseau (configurable)
- Timeout des requêtes configurable
- Intercepteurs de requête et réponse
- Export UMD pour utilisation navigateur
- Documentation README complète avec exemples
- Guide de contribution (CONTRIBUTING.md)

### Features principales
- ✅ Support tous les interactifs Navinum (quiz, jeux, parcours)
- ✅ Gestion d'erreurs typée et détaillée
- ✅ Configuration flexible
- ✅ Exemples réels complets (quiz multi-joueur, parcours RFID, dashboard)
- ✅ JSDoc complète sur toutes les méthodes
- ✅ Compatible IE11+ (après transpilation Babel)

### Tested
- ✅ Intégration et tests dans l'application Quiz
- ✅ Connexion au lobby (multi-joueurs)
- ✅ Démarrage de session
- ✅ Mise à jour des scores en temps réel
- ✅ Polling pour synchronisation
- ✅ Gestion des déconnexions

---

## [Unreleased]

### À venir (Roadmap)
- Publication sur npm
- Obfuscation du code en production
- Support TypeScript (.d.ts)
- Tests unitaires (Jest)
- Support WebSockets pour temps réel
- Cache intelligent des requêtes
- Support offline avec IndexedDB

---

## Format des versions

- **MAJOR** : Changements incompatibles avec les versions précédentes (breaking changes)
- **MINOR** : Ajout de fonctionnalités rétro-compatibles
- **PATCH** : Corrections de bugs rétro-compatibles

### Exemples de versioning

- `0.1.0` → `0.1.1` : Correction de bug
- `0.1.0` → `0.2.0` : Nouvelle fonctionnalité (ex: nouvelle ressource API)
- `0.1.0` → `1.0.0` : Breaking change (ex: modification de signature de méthode)

---

## Template pour nouvelles versions

```markdown
## [X.Y.Z] - YYYY-MM-DD

### Added
- Nouvelle fonctionnalité A
- Nouvelle méthode `api.resource.method()`

### Changed
- Modification du comportement de X
- Amélioration de la performance de Y

### Deprecated
- Méthode `api.old.method()` deprecated, utiliser `api.new.method()` à la place

### Removed
- Suppression de la méthode obsolète Z

### Fixed
- Correction du bug #123 où...
- Fix de l'erreur dans X quand...

### Security
- Correction de la vulnérabilité XYZ
```

---

**Note importante :** À chaque modification de la librairie ou des API Symfony, ce CHANGELOG DOIT être mis à jour. Voir [CONTRIBUTING.md](./CONTRIBUTING.md) pour plus de détails.
