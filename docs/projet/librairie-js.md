# Librairie @navinum/api

> Commandes, documentation obligatoire, ressources, erreurs, modification de la librairie. Index et règles communes : `CLAUDE.md`. À tenir à jour avec le code.

### JavaScript API Library

```bash
# Dans assets/lib/navinum-api/

# Installation des dépendances
npm install

# Build
npm run build          # Build dev + prod
npm run build:dev      # Build développement avec source maps
npm run build:prod     # Build production minifié
npm run watch          # Watch mode pour développement

# Documentation
npm run doc            # Documentation de référence générée depuis le JSDoc (public/docs/librairie, commitée)
npm run doc:reminder   # Afficher le rappel de documentation

# Tests (runner natif de Node, sur le bundle construit)
npm run build:dev && npm test

# Copier le build dans public
cp dist/navinum-api.js ../../../public/build/
```

## Documentation de référence générée (#101)

`npm run doc` génère avec **JSDoc** (modèle par défaut, page d'accueil = `README.md`) la référence de toutes les
classes et méthodes dans `public/docs/librairie/`, servie par Navinum à `/docs/librairie/index.html`.

- **Commitée et vérifiée par la CI** (comme le bundle) : après toute modification des commentaires de `src/` ou du
  `README.md`, relancer `npm run doc` et commiter `public/docs/librairie`.
- Habillage Navinum : `doc/layout.tmpl` (page en français, thème `/theme/navinum.css`) et `doc/navinum-doc.css`
  (variables `--nv-*` seulement) ; `doc/apres.cjs` retire les polices du modèle (aucune ressource en ligne).
- Les écritures de types à la TypeScript (`{a?: T}`, `import('…').Classe`, `function(A|B)`) sont acceptées :
  `doc/types-typescript.cjs` les traduit pour JSDoc. Une autre syntaxe non comprise fait échouer `npm run doc`
  avec un message `ERROR: Unable to parse a tag's type expression` : corriger le commentaire.
- Pas de date dans les pages : la génération est reproductible.
- **Deux publics** : la référence ne montre que ce qu'un développeur d'interactif utilise. Le reste (portail, modes de
  connexion, gestion du compte) est exclu (`source.exclude` de `jsdoc.json`) ou marqué `@interne` (plugin
  `doc/interne.cjs`) ; documentation interne : `docs/projet/visiteurs.md`.
- **Ressources en lecture seule** : `BaseResource` ne donne que `getAll` / `getById` ; une écriture permise à un
  interactif est une méthode dédiée (`sessions.create`, `launches.sendEvent`…).

## Documentation Guidelines

### ⚠️ RÈGLE IMPORTANTE

**À CHAQUE modification de la librairie navinum-api OU des API Symfony, la documentation DOIT être mise à jour.**

### Checklist de documentation

Avant chaque commit touchant la librairie ou les APIs:

- [ ] **JSDoc** à jour dans le code source (voir `assets/lib/navinum-api/.jsdoc-template.js`)
- [ ] **README.md** mis à jour si API publique modifiée
- [ ] **CHANGELOG.md** mis à jour avec version et changements
- [ ] Exemples testés et fonctionnels
- [ ] Build réussi (`npm run build`)

### Fichiers de documentation

| Fichier | Rôle | Quand modifier |
|---------|------|----------------|
| `assets/lib/navinum-api/README.md` | Documentation utilisateur | Modification API publique |
| `assets/lib/navinum-api/CHANGELOG.md` | Historique versions | Chaque commit significatif |
| `assets/lib/navinum-api/CONTRIBUTING.md` | Guide contribution | Changement de process |
| `assets/lib/navinum-api/.jsdoc-template.js` | Templates JSDoc | Rarement |
| `CLAUDE.md` + `docs/projet/*.md` | Règles et documentation du projet | Changement de règle ou de fonctionnalité |

**Voir:** `assets/lib/navinum-api/CONTRIBUTING.md` pour le guide complet

## Navinum API Client (@navinum/api)

### Architecture

La librairie JavaScript centralise tous les appels aux APIs Symfony pour les interactifs.

**Pattern utilisé:** Resource Pattern avec héritage
- Chaque ressource (Session, Exposition, etc.) = 1 classe
- BaseResource fournit CRUD standard (getAll, getById, create, update, delete)
- Classes spécifiques ajoutent méthodes métier

### Ressources disponibles

```javascript
const api = new NavinumAPI({ debug: true });

// Sessions (quiz multi-joueur)
api.sessions.create()
api.sessions.join()
api.sessions.start()
api.sessions.updateScore()
api.sessions.get()

// Expositions
api.expositions.getAll()
api.expositions.getById()
api.expositions.search()

// Mémoire du joueur pour l'interactif (#176) : petit état JSON gardé par Navinum
api.memoire.lire()
api.memoire.ecrire(etat)                          // { keepalive: true } : page cachée ou quittée (#687)
api.memoire.effacer()
// Visiteur sans joueur (#677) : gardé dans l'onglet (sessionStorage), jamais en mode borne ni sur un écran du musée
api.memoire.mettreEnAttente(etat) / attente() / oublierAttente()
// Invité qui se connecte à un compte (#688) : attente() rend alors sa mémoire au compte ; lire() la donne à un compte qui n'en a pas
api.auth.allerSeConnecter({ retour, rubrique })   // 'compte' ou 'creer' ; annulable, contrairement à exigerJoueur() ; invité : une promesse
api.auth.allerCreerCompte({ retour })             // l'invité du jeu devient un compte sur le portail, puis retour (0.105.0)
api.bandeau.proposerPseudo(fonction)              // « Choisir un pseudo » dans le panneau du profil, sans joueur (0.105.0)

// Écrans et conseils montrés une seule fois (#579), gardés dans cette mémoire sous la clé réservée _dejaVu
api.dejaVu.vu(cle)                   // false aussi si Navinum ne répond pas : l'écran se montre
api.dejaVu.marquer(...cles) / effacer()
// Seule api.memoire lit et écrit chez Navinum, un appel après l'autre : ne pas appeler api.visiteurs.ecrireMemoire()

// Niveaux de difficulté au choix (#572, x-navinum.difficultes), après api.configuration.charger()
api.difficultes.proposes()           // { niveaux, defaut, choix } : mêmes règles que App\Partie\Difficultes (à changer ensemble)
api.difficultes.declaration() / valide(id)   // nom, durée, description et image du contenu joué si la fiche du portail en donne (#706, #760) ; niveau `optionnel` : seulement s'il est coché

// Textes mis en forme de la configuration (#578, format navinum-texte) : jamais innerHTML
api.texte.afficher(element, texte, { variables })   // même liste blanche que App\Service\TexteMisEnForme (à changer ensemble)
api.texte.rendre(texte, options)                    // DocumentFragment
// tests : tests/Fixtures/textes-mis-en-forme.json, entrées hostiles communes au PHP et au JS (vrai analyseur : jsdom, devDependency)

// Ressources lourdes hors build (#485) : adresse d'un fichier déclaré dans x-navinum.ressources du manifeste
api.ressources.url('modeles/vieux-port.glb')
api.ressources.liste()

// Interactifs
api.interactifs.getAll()
api.interactifs.getByParcours()

// Messages vocaux d'une partie (#265) : bouton « parler », lecture à la suite
api.voix.pour(partie, { touche }) // → brancher(bouton), onEtat, onMessageVocal, onErreur, ecouter(), signaler(), fermer()

// Badges (#5, #619) : lecteur USB en émulation clavier, Web NFC en complément
api.rfid.surBadge(({ badge, source, premier }) => …, { antiRebond })  // un jeu réagit à un badge ; identifiant opaque, pas une connexion
api.rfid.ouvrirNfc() / sources()     // Web NFC : sur un geste du joueur
api.rfid.disponible()                // toujours « oui » avec une souris : un lecteur USB ressemble à un clavier ; option lecteurBadge
api.rfid.activer({ delai, confirmer, surEtape }) / annuler() / etat() / retirer()  // portail seulement (@interne)
// Un seul lecteur par page : modules/rfid/Lecteur.js (écoutes, écoute réservée pendant une activation). S'y brancher, ne pas
// relire le matériel ailleurs. Passages.js : numéro → identifiant opaque, anti-rebond. Simulateur.js : badges simulés, seulement si
// ctx.apercu (lancement par « Aperçu » de l'admin, LaunchToken::isApercu()). Le numéro ne sort pas du module ; forme unique : mêmes règles que App\Service\Badges (à changer ensemble)
// Appel avec des données à ne jamais écrire dans la console, même en mode debug : option `discret: true` du client

// Écran du musée (#5) : session tenue par le serveur, rien dans le navigateur (config.storage à null)
api.auth.joueurDeBorne()                             // jeux : joueur en place sur l'écran, ou null
api.poste.actif / terminer() / surFermeture(rappel) / signalerActivite()  // jeux
api.poste.demarrer() / sur(evenement, rappel) / choisirPseudo()           // portail seulement (@interne)
// Poste.js : portail (option `poste`), session, badges (Rfid.surPassage), canal ; PosteDeJeu.js : le même dans un jeu, démarré par
// api.launch() si ctx.poste, avec les routes du lancement (badge, fin). Inactivite.js : temps sans action
// VuePresence.js : « Toujours là ? » ; VuePlace.js : « Laisser la place ? » ; VueMessages.js : message bref, page couverte à la fin
// Réponse attendue tout de suite : options `delai` (ms) et `tentatives` du client, à la place des réglages communs

// Temps réel (#95) : canaux privés, reprise (Last-Event-ID), présence, horloge commune
api.tempsReel.suivre(abonnement, { onEvenement, presence, onPresence, onOpen, renouveler })
api.horloge.synchroniser() / maintenant() / restant(echeance) / ecoule(instant)
api.sessions.abonnement(groupe, {}, { visiteurToken }) // renouvelle le jeton d'abonnement de la partie (#58 : jeton visiteur à chaque appel de session)

// Lancement et manifeste
api.launch()                         // ctx.track(), ctx.identify(), ctx.onConfigChange()
                                     // jeton inconnu ou expiré : « Ce jeu doit être relancé », retour au portail (0.100.0)
api.interactifs.chargerManifeste()   // { manifest, defaults }

// Modules réutilisables (sans HTML ni design ; points d'entrée @navinum/api/erreurs|auth|gamification)
api.gamification.evenement(type, payload)  // gains { xp, medailles, totalXp } ou null, jamais bloquant
api.gamification.resultat(partie, type)    // fin d'une partie : gains définitifs, attend les autres joueurs (#609)
api.gamification.onGains(cb) / demanderMedaille() / bilan()
api.multijoueur.partie({ objectif })      // rejoindre(), demarrer(), marquerPoint(), terminer(), quitter(), onChange()
                                          // reprendre() : retour après un rechargement (#276, x-navinum.retour.delai ; lancée seul : .seul, #809), etat.reprise
partie.commencerElement(rang)             // { element, debut, ecoule } : temps limité par élément, repris après rechargement (#566) ;
                                          // etat.epreuve.limite (s) : la même durée pour le jeu et le serveur (#586)
partie.reussirActivite(rang)              // élément qui se joue (#850, x-navinum.epreuve.activite) : { juste, revele } ; attend si TROP_TOT
api.multijoueur.partie({ interactif })    // épreuve : demarrer(variante, { epreuve }), verifier(reponse, { element }), indice()
                                          // épreuves enchaînées (#467) : epreuveSuivante(cle), onEpreuve(), terminer() du leader
partie.regler({ difficulte, figer }) / figerDifficulte() // niveau de la partie (#572) : etat.difficulte { id, figee } ou null
api.bandeau.afficher({ entete: true }) / ecran({ nom, enPartie, retour }) / notifier({ texte, type, icone }) / panneau() / masquer()
                                          // en-tête commun (#704) ; sans `entete`, les deux coins de #427. Rendu DOM isolé (VueCoins)
api.commandes.ecouter({ actif, onAction }) → direction() / onChange() / arreter()   // clavier et joystick communs (#427)
api.arcade.creer(parent, { vies }) → score(n) / vies(r) ; NavinumAPI.arcade.formaterScore(n) // score arcade (#427)
api.accessibilite.annoncer(texte) / pieger(panneau, { echap }) → liberer()  // lecteurs d'écran (#454), même sous un <dialog> modal
api.boutons.occuper(bouton, action, { texte, garder }) // « en cours » dès l'appui, une image affichée avant le travail (#689)
api.boutons.marquer(bouton, { texte }) / liberer(bouton) / estOccupe(bouton) / image()
partie.positions() / partie.arbitre()     // briques d'équipe (#369) ; NavinumAPI.equipe : ecranDe, arbitre, vote (fonctions pures)
// Règle : resources/ = appels HTTP seulement ; toute logique (session, entrée en partie…) dans modules/
// (#217 : contexte de lancement → modules/lancement, pages API Platform → modules/collections,
//  enveloppes Mercure → modules/tempsReel/Enveloppes.js, défauts d'un configSchema → modules/configuration/Schema.js ;
//  une ressource peut déléguer à un module pour garder son API publique)
NavinumAPI.creerHooksReact(React)         // usePartie, useJoueur, useGains (hooks facultatifs)
api.auth.connecter({ pseudo })       // joueur + jeton visiteur, partie lancée rattachée automatiquement
api.auth.ajouterMode(nom, { connecter, entretenir?, deconnecter? })  // contrat des modes (compte, OAuth, RFID)
// Exemple d'intégration sans React : public/exemples/identification/index.html
api.auth.joueur() / deconnecter()
api.auth.surSessionPerdue({ perdue, continuer })   // session expirée qui ne peut plus être reprise (0.106.0, #671) ; sinon reprise en silence
api.auth.genre()                     // 'femme', 'homme' ou null (#669) : privé, jamais aux autres joueurs ; ne rejette pas
NavinumAPI.erreurs.decrire(err)      // { code, titre, message, reessayable, action, … } — aucun affichage
api.onError(info => …)               // toutes les erreurs d'API (journal)
api.incidents.signaler(err, { module, code })  // incidents remontés au serveur (#546) : ceux de la librairie partent seuls
                                     // (resources/IncidentAPI.js = appel HTTP ; modules/incidents = regroupement, bornes)
api.sessions.quitterEnPartant()      // quitte le groupe à la fermeture de la page
```

### Ajouter une nouvelle ressource API

1. **Créer le fichier** `src/resources/NouvelleAPI.js`:
```javascript
import { BaseResource } from './BaseResource.js';

export class NouvelleAPI extends BaseResource {
    constructor(client) {
        super(client, 'resource_name', { basePath: '/api/nouvelle' });
    }

    // Méthodes spécifiques
    async methodSpeciale(params) {
        return this.client.get(`${this.basePath}/speciale`, { params });
    }
}
```

2. **Importer dans** `src/index.js`:
```javascript
import { NouvelleAPI } from './resources/NouvelleAPI.js';

export class NavinumAPI {
    constructor(options = {}) {
        // ...
        this.nouvelle = new NouvelleAPI(this.client);
    }
}
```

3. **Mettre à jour la documentation:**
   - ✅ Ajouter section dans README.md avec exemples
   - ✅ Ajouter entrée dans CHANGELOG.md
   - ✅ JSDoc complète sur toutes les méthodes

4. **Build et test:**
```bash
npm run build
# Tester dans un interactif
```

### Gestion des erreurs

La librairie fournit des erreurs typées:

```javascript
try {
    const session = await api.sessions.join('global', { playerName: 'Bob' }, { visiteurToken: api.auth.joueur()?.token });
} catch (error) {
    if (error instanceof NavinumAPI.NetworkError) {
        // Problème de connexion
        alert('Vérifie ta connexion');
    } else if (error instanceof NavinumAPI.NotFoundError) {
        // Ressource inexistante
        console.log('Session non trouvée, création...');
        await api.sessions.create({ ... });
    } else if (error instanceof NavinumAPI.ValidationError) {
        // Données invalides
        console.error('Données invalides:', error.details);
    }
}
```

Types d'erreurs: `NetworkError`, `ValidationError`, `UnauthorizedError`, `NotFoundError`, `GoneError`, `ServerError`

**Recommandé dans les interactifs : le module d'erreurs** (`NavinumAPI.erreurs.decrire(err)`), qui rend un **code
stable** (`RESEAU`, `LIEN_EXPIRE`, `PARTIE_EN_COURS`, `GROUPE_COMPLET`…), un titre et un message en français et
l'action conseillée. Côté Symfony, toute réponse d'erreur d'API destinée aux interactifs porte `{ "error": "…",
"code": "…" }` avec un code du catalogue (`assets/lib/navinum-api/src/modules/Erreurs.js`).

**Remontée des incidents (#546)** : `api.incidents` (module `modules/incidents/Incidents.js`, ressource
`resources/IncidentAPI.js`) écoute `api.client.addErrorListener` (qui reçoit aussi `{ method, endpoint, attendus }`) et
`onError` des connexions de `api.tempsReel`, groupe et borne les incidents, et les envoie à `POST /api/incidents`
(contrôleur `App\Controller\Api\IncidentsController`, forme validée par `App\Incidents\LotIncidents`, canal Monolog
`incidents`). L'envoi passe par `executeRequest` (ni nouvelles tentatives ni `notifyError`) : jamais de boucle.
Version de la librairie : `__NAVINUM_API_VERSION__`, posée par le `DefinePlugin` de `webpack.config.js` depuis
`package.json` (`NavinumAPI.VERSION`). Tests : `tests/incidents.test.cjs`.
**Refus normal pour un appel** (#628) : l'option `attendus: ['CODE']` d'un appel de `api.client` (ou d'`OptionsSession`) garde
l'erreur mais ne la remonte pas ; à préférer à `CODES_IGNORES`, qui fait taire le code partout. `RESEAU` n'est
retenu que si la page est encore là 3 s plus tard (`Incidents.noterCoupure()`) : Firefox coupe les requêtes dès le clic sur un
lien, avant `pagehide` (mesuré) ; Chrome les garde en attente avec la page.

### Modification de l'API Client

1. Modifier le code dans `assets/lib/navinum-api/src/`
2. **Mettre à jour JSDoc** (utiliser `.jsdoc-template.js`)
3. **Mettre à jour README.md** avec exemples
4. **Mettre à jour CHANGELOG.md**
5. Tester l'exemple
6. Build: `npm run build`
7. Copier dans public: `cp dist/navinum-api.js ../../../public/build/`
8. Tester dans un interactif
9. Commit avec doc à jour

### Contrôles de la documentation

Pas de hook git à installer (l'ancien rappel `.git-hooks/` a été retiré, #444) : les contrôles sont automatiques.

- **CI** (« Librairie et interactifs construits ») : tests sur le bundle construit, `public/build/navinum-api.js` identique au build
  des sources, `public/docs/librairie` identique à `npm run doc`.
- **`bin/verifier-pr.sh`** (avant chaque relecture) : version de la librairie montée et entrée correspondante dans le
  `CHANGELOG.md` dès que `src/` ou `package.json` change, avertissement si un module change sans
  `docs/projet/kit-developpeur.md`, logique ajoutée dans `resources/` signalée.

### Documentation pas à jour

1. Consulter `assets/lib/navinum-api/CONTRIBUTING.md`
2. Utiliser les templates dans `.jsdoc-template.js`
3. Lancer `npm run doc:reminder` pour la checklist
