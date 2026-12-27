import { VueCoins } from './VueCoins.js';

/**
 * Notification des coins : annoncée aux lecteurs d'écran, signalée par la pastille dorée de l'avatar et gardée dans
 * le panneau du profil.
 * @typedef {Object} NotificationBandeau
 * @property {string} texte - Message (court)
 * @property {('info'|'succes'|'recompense'|'alerte')} [type='info']
 * @property {string} [icone] - Caractère ou emoji affiché devant le texte
 * @property {boolean} [discret] - Annoncée seulement, ni gardée ni signalée (indice, aide)
 * @property {number} [id] - Numéro donné par les coins (rendu)
 */

/**
 * Médaille célébrée par les coins (animation « Nouvelle médaille »).
 * @typedef {Object} MedailleCelebree
 * @property {string} libelle
 * @property {string|null} description
 * @property {string|null} image - Adresse absolue de l'illustration, ou null (icône par défaut)
 */

/** Durée d'une célébration de médaille, en ms. */
export const DUREE_CELEBRATION = 3600;

/** Durée d'appui pour revenir au portail (confirmation par appui maintenu), en ms. */
export const DUREE_MAINTIEN_PORTAIL = 1500;

/**
 * État affiché par les coins.
 * @typedef {Object} EtatBandeau
 * @property {string|null} pseudo - Joueur connecté
 * @property {Object|null} avatar - Réglages de son avatar dessiné (#404), null : son initiale
 * @property {number|null} score - Score de la partie en cours (null hors partie) : connu, mais affiché par le jeu
 *           (composant `nv-arcade`), plus par Navinum
 * @property {number} medailles - Médailles obtenues (toutes parties)
 * @property {number|null} totalXp - XP total du joueur
 * @property {number|null} niveau - Niveau du joueur
 * @property {Array<{typologie: string, points: number}>} xp - XP par typologie, du plus grand au plus petit
 * @property {Array<NotificationBandeau>} notifications - Dernières notifications, la plus récente
 *           d'abord ({@link NOTIFICATIONS_MAX} au plus), montrées dans le panneau du profil
 * @property {NotificationBandeau|null} annonce - Notification à annoncer aux lecteurs d'écran à ce rendu
 * @property {boolean} nouveau - Pastille dorée sur l'avatar : du nouveau depuis la dernière ouverture du panneau
 * @property {Array<('xp'|'medailles')>} animer - Valeurs qui viennent de changer (à animer)
 * @property {{xp: number}} gains - XP qui vient d'être gagné à ce rendu (« +N » qui s'envole), 0 sinon
 * @property {MedailleCelebree|null} celebration - Nouvelle médaille célébrée en ce moment
 * @property {boolean} deconnexion - « Ce n'est pas moi » en cours
 * @property {boolean} portail - Bouton « retour au portail » affiché
 * @property {boolean} depart - Retour au portail en cours
 * @property {boolean} pleinEcranPossible - Bouton plein écran affiché (l'appareil le permet)
 * @property {boolean} pleinEcranActif - La page est en plein écran
 * @property {boolean} panneauOuvert - Panneau du profil ouvert
 * @property {string|null} urlProfil - Page du profil sur le portail ; null : lien masqué (écran du musée)
 * @property {boolean} terminer - Bouton « Terminer » affiché : un joueur est en place sur un écran du musée (#5)
 * @property {boolean} pasMoi - « Ce n'est pas moi » proposé (pas sur un écran du musée, où « Terminer » le remplace)
 * @property {boolean} choisirPseudo - « Choisir un pseudo » proposé : pas de joueur, et le jeu sait en demander un (#677)
 * @property {boolean} seConnecter - « Se connecter » proposé : pas de joueur, ou un invité (#688) ; appareil personnel
 * @property {boolean} creerCompte - « Créer un compte » proposé : pas de joueur, ou un invité ; appareil personnel
 * @property {boolean} profilOuvert - Popin du profil ouverte au-dessus du jeu (#542)
 * @property {string} urlProfilJeu - Page du profil chargée dans la popin (`/profil/jeu`)
 * @property {boolean} entete - En-tête commun (#704) au lieu des deux coins
 * @property {string} nom - Nom montré dans l'en-tête : celui de l'étape
 * @property {boolean} confirmer - Accueil et retour demandent un appui maintenu : une partie est en cours
 * @property {string|null} urlCredits - Crédits du jeu sur le portail (#614) ; null : lien masqué (borne partagée)
 */

/** Champs du joueur remis à la popin du profil (ceux que la librairie conserve d'un joueur, rien d'autre). */
const CHAMPS_JOUEUR_PROFIL = ['id', 'pseudo', 'token', 'expiresAt', 'appareil', 'anonyme', 'mode', 'avatar', 'avatarReglages'];

/** Notifications gardées pour le panneau du profil. */
export const NOTIFICATIONS_MAX = 5;

/**
 * Coins Navinum (#427, autrefois bandeau #150) : deux coins flottants qui laissent toute la place au jeu.
 *
 * - **À gauche** : le retour au portail (appui maintenu 1,5 s, un anneau se remplit) et le plein écran (masqué si
 *   l'appareil ne le permet pas, comme sur iPhone).
 * - **À droite** : l'avatar du joueur. Il ouvre le panneau du profil : pseudo, XP et niveau, médailles, dernières
 *   notifications (gains, autres joueurs du groupe : arrivée, départ, point marqué, élément trouvé, fin de partie ; un
 *   bot y porte la marque « robot »), lien vers le profil, « Ce n'est pas moi » et « Crédits ». Une **pastille dorée**
 *   signale du nouveau depuis la dernière ouverture.
 * - **Profil** (#542) : le lien « Mon profil » ouvre une **popin** au-dessus du jeu (bouton Fermer, Échap), qui affiche
 *   la page `/profil/jeu` de Navinum ; le jeu reste chargé dessous. Cette page demande le joueur au jeu par
 *   `postMessage` (`navinum:profil-pret`), les coins lui répondent (`navinum:profil-joueur`) et reportent sur le
 *   joueur un profil enregistré (`navinum:profil-modifie`) : pseudo et avatar redessinés, sans appel réseau.
 * - **Sans joueur ou invité** (#677) : « Choisir un pseudo » si le jeu le propose ({@link Bandeau#proposerPseudo}), « Se connecter » et
 *   « Créer un compte » ; pour un invité, « Créer un compte » d'abord (il garde sa progression) et « Se connecter » (#688). L'écran est
 *   celui du portail, qui ramène au jeu. Jamais sur une borne ni un écran du musée.
 * - **Crédits** (#614) : le lien « Crédits » ouvre la page des crédits du portail, à la section de ce jeu, dans un
 *   nouvel onglet (la partie continue dans le sien). Pas de lien sur une borne partagée (`modeBorne`), où personne ne
 *   pourrait refermer cet onglet.
 * - **Écran du musée** (#5, `api.poste.actif`) : « Terminer », toujours visible près du retour au portail, ferme la session du joueur et
 *   ramène à l'accueil de l'écran. Ni « Mon profil » ni « Ce n'est pas moi » : l'écran est public.
 *
 * **En-tête commun** (#704, `afficher({ entete: true })`) : à la place des deux coins, une barre en haut de la page, la même que sur
 * le portail : accueil, retour, nom de l'étape, XP et profil. Le jeu commence dessous (`--nv-entete-place` du thème) et dit où
 * il en est par {@link Bandeau#ecran}. Sans cette option (jeu construit avant), les deux coins ne changent pas.
 *
 * Chaque nouvelle médaille est célébrée brièvement sous l'avatar, et un « +N XP » s'envole de l'avatar (animations
 * réduites si le visiteur le demande). Les notifications sont annoncées aux lecteurs d'écran (`aria-live`).
 *
 * Le **score** et les **actions** du jeu (pause, son, règles) sont dans le jeu lui-même : composant `nv-arcade`
 * ({@link module:arcade/Arcade}) et boutons du jeu. {@link Bandeau#score} garde seulement la valeur.
 *
 * Toute la logique est ici ; le rendu est délégué à {@link VueCoins} (DOM, sans framework, thème `nv-coins`).
 * Sources : `api.auth` (joueur), `api.portail.progression()` (XP, niveau, médailles), `api.gamification.onGains()`
 * (gains en direct), les parties `api.multijoueur` (suivies automatiquement dès leur création).
 *
 * @class
 * @example
 * api.bandeau.afficher({ entete: true });       // une fois la configuration chargée (sauf `bandeau: false`)
 * api.bandeau.notifier({ texte: 'Bonus débloqué', type: 'recompense', icone: '★' });
 * api.bandeau.afficher({ avantPortail: () => api.memoire.ecrire(etat) }); // avant le retour au portail
 * api.bandeau.proposerPseudo(() => ouvrirMonPanneauPseudo()); // jeu qui s'ouvre sans joueur
 * api.bandeau.masquer();                        // borne, écran sans coins…
 */
export class Bandeau {
    /**
     * @param {NavinumAPI} api
     * @param {Object} [options]
     * @param {function(Object): {rendre: function(EtatBandeau): void, detruire: function(): void}} [options.vue] -
     *        Fabrique du rendu (tests, rendu personnalisé) ; par défaut {@link VueCoins}
     * @param {function(string): void} [options.naviguer] - Ouverture d'une adresse (tests)
     * @param {Window} [options.fenetre] - Fenêtre qui reçoit les messages de la popin du profil (tests)
     */
    constructor(api, options = {}) {
        this.api = api;
        this.fabriqueVue = options.vue || (opts => new VueCoins(opts));
        this.vue = null;
        this.arrets = [];
        this.parties = new Map();
        this.numero = 0;
        this.courant = {
            pseudo: null, avatar: null, score: null, medailles: 0, totalXp: null, niveau: null, xp: [],
            notifications: [], annonce: null, nouveau: false, animer: [], gains: { xp: 0 }, celebration: null, deconnexion: false,
            portail: true, depart: false, pleinEcranPossible: false, pleinEcranActif: false, panneauOuvert: false, urlProfil: '',
            profilOuvert: false, urlProfilJeu: '', urlCredits: null, terminer: false, pasMoi: true,
            choisirPseudo: false, seConnecter: false, creerCompte: false, entete: false,
        };
        /** Ce que le jeu dit de son écran (#704). @private */
        this.ecranDuJeu = { nom: null, enPartie: null, retour: null };
        /** Retour propre à un écran d'entrée en partie (saisie du code, salle…), posé par sa vue. @private */
        this.retourEntree = null;
        this.fenetre = options.fenetre || null;
        this.celebrations = [];
        this.minuteurCelebration = null;
        this.apresPasMoi = null;
        this.avantPortail = null;
        this.avantConnexion = null;
        this.demanderPseudo = null;
        this.versCompte = false;
        this.naviguer = options.naviguer || (url => { if (globalThis.location) globalThis.location.assign(url); });
    }

    /** Les coins sont-ils affichés ? @returns {boolean} */
    actif() {
        return this.vue !== null;
    }

    /** État affiché (copie). @returns {EtatBandeau} */
    etat() {
        return {
            ...this.courant,
            xp: this.courant.xp.map(x => ({ ...x })),
            notifications: this.courant.notifications.map(n => ({ ...n })),
            animer: [...this.courant.animer],
            gains: { ...this.courant.gains },
            nom: this.nom(),
            urlLogo: `${this.base()}/theme/logo.svg`,
            confirmer: this.confirmer(),
        };
    }

    /**
     * Affiche les coins (idempotent) : charge le thème si besoin, lit le joueur et sa progression, puis suit les gains
     * et les parties. Jamais bloquant : sans joueur ni réseau, les coins s'affichent avec ce qu'ils savent.
     *
     * @param {Object} [options]
     * @param {Document} [options.document] - Document (tests, iframe)
     * @param {function(): void} [options.apresPasMoi] - Après « Ce n'est pas moi » (joueur déconnecté) : par défaut
     *        l'interactif est rechargé, ce qui le fait repartir de zéro (pseudo à saisir en borne, connexion sinon)
     * @param {boolean} [options.entete=false] - En-tête commun (#704) au lieu des deux coins : le jeu lui laisse `--nv-entete-place`
     *        en haut de la page
     * @param {boolean} [options.portail=true] - Bouton « retour au portail » (maintenir 1,5 s pour confirmer)
     * @param {boolean} [options.pleinEcran=true] - Bouton plein écran (masqué si l'appareil ne le permet pas)
     * @param {function(): (void|Promise<void>)} [options.avantPortail] - Appelé avant le retour au portail (enregistrer
     *        la mémoire du joueur…) ; attendu 2 s au plus
     * @param {function(): (void|Promise<void>)} [options.avantConnexion] - Appelé avant de partir se connecter ou créer un compte
     *        (#677) ; attendu 2 s au plus. Par défaut `avantPortail`
     * @returns {Bandeau}
     */
    afficher(options = {}) {
        if (this.vue) return this;
        this.apresPasMoi = typeof options.apresPasMoi === 'function' ? options.apresPasMoi : null;
        this.avantPortail = typeof options.avantPortail === 'function' ? options.avantPortail : null;
        this.avantConnexion = typeof options.avantConnexion === 'function' ? options.avantConnexion : this.avantPortail;
        this.courant.portail = options.portail !== false;
        this.courant.entete = options.entete === true;
        const surPoste = this.api.poste?.actif === true;
        this.courant.pasMoi = !surPoste;
        this.courant.urlProfil = surPoste ? null : this.urlProfil();
        this.courant.urlProfilJeu = this.urlProfilJeu();
        this.courant.urlCredits = surPoste || this.api.contexte?.config?.modeBorne === true ? null : this.urlCredits();
        const pleinEcran = this.api.pleinEcran;
        this.courant.pleinEcranPossible = options.pleinEcran !== false && Boolean(pleinEcran && pleinEcran.possible());
        this.courant.pleinEcranActif = Boolean(pleinEcran && pleinEcran.actif());
        const doc = options.document || globalThis.document;
        // Thème (styles `nv-coins`) : chargé s'il ne l'est pas encore, sans l'activer ni changer de variante
        this.api.theme?.completer(doc);
        this.vue = this.fabriqueVue({
            document: doc,
            entete: this.courant.entete,
            accueil: () => this.partir(`${this.base()}/`),
            retour: () => this.retour(),
            pasMoi: () => this.pasMoi(),
            terminer: () => this.api.poste.terminer(),
            portail: () => this.retourPortail(),
            pleinEcran: () => this.basculerPleinEcran(),
            panneau: (ouvert) => this.panneau(ouvert),
            profil: (ouvert) => this.profil(ouvert),
            compte: (action) => this.compte(action),
            indicePortail: () => this.notifier({ texte: 'Maintiens pour revenir à l’accueil', icone: '⌂', discret: true }),
            dureeMaintien: DUREE_MAINTIEN_PORTAIL,
        });

        this.majJoueur(this.api.auth.joueur());
        this.arrets.push(this.api.auth.onChange(joueur => this.majJoueur(joueur)));
        this.arrets.push(this.api.gamification.onGains(gains => this.recevoirGains(gains)));
        if (pleinEcran) this.arrets.push(pleinEcran.onChange(actif => this.changer({ pleinEcranActif: actif })));
        const fenetre = this.fenetre || (doc && doc.defaultView) || null;
        if (fenetre && typeof fenetre.addEventListener === 'function') {
            const recevoir = (event) => this.recevoirMessage(event);
            fenetre.addEventListener('message', recevoir);
            this.arrets.push(() => fenetre.removeEventListener('message', recevoir));
            // Page retrouvée telle quelle par Précédent : les boutons de départ servent de nouveau
            const revenir = (event) => { if (event.persisted) this.changer({ depart: false }); };
            fenetre.addEventListener('pageshow', revenir);
            this.arrets.push(() => fenetre.removeEventListener('pageshow', revenir));
        }
        this.parties.forEach((_, partie) => this.brancherPartie(partie));
        this.rendre();
        return this;
    }

    /** Retire les coins de la page et arrête tous les suivis. */
    masquer() {
        this.arrets.splice(0).forEach(arret => { try { arret(); } catch (e) { /* déjà arrêté */ } });
        this.parties.forEach((arret, partie) => { if (arret) arret(); this.parties.set(partie, null); });
        if (this.minuteurCelebration) clearTimeout(this.minuteurCelebration);
        this.minuteurCelebration = null;
        this.celebrations = [];
        this.courant.celebration = null;
        this.courant.panneauOuvert = false;
        this.courant.profilOuvert = false;
        if (this.vue) this.vue.detruire();
        this.vue = null;
    }

    /**
     * « Ce n'est pas moi » (appareil partagé : borne, tablette de classe) : quitte les parties suivies, déconnecte le
     * joueur (session révoquée, oublié sur l'appareil), puis rend la main à l'interactif (`apresPasMoi`, par défaut un
     * rechargement de la page). Jamais bloquant : une partie ou un réseau qui ne répond pas n'empêche pas la
     * déconnexion.
     *
     * @returns {Promise<void>}
     */
    async pasMoi() {
        if (this.courant.deconnexion) return;
        this.changer({ deconnexion: true, panneauOuvert: false });
        await this.quitterParties();
        try {
            await this.api.auth.deconnecter();
        } catch (error) {
            this.api.config.log('Bandeau : déconnexion impossible', error);
        }
        this.changer({ deconnexion: false });
        // Au rechargement, le portail devra aussi oublier ce joueur (il a sa propre session sur son site)
        if (typeof this.api.auth.changerJoueur === 'function') this.api.auth.changerJoueur();
        if (this.apresPasMoi) {
            this.apresPasMoi();
        } else if (globalThis.location && typeof globalThis.location.reload === 'function') {
            globalThis.location.reload();
        }
    }

    /**
     * Quitte les parties en cours de la page, avant un changement de joueur. Jamais bloquant.
     * @returns {Promise<void>}
     * @interne
     */
    async quitterParties() {
        const parties = [...this.parties.keys()].filter(p => p.etat().etape !== 'hors');
        await Promise.all(parties.map(p => Promise.resolve().then(() => p.quitter()).catch(() => {})));
    }

    /**
     * Adresse du portail où revenir : la page de l'exposition du lancement (`?nv=`), sinon l'accueil du portail.
     * @returns {string}
     */
    urlPortail() {
        const exposition = this.api.contexte && this.api.contexte.exposition;
        return exposition && /^[0-9a-f-]{36}$/i.test(String(exposition.id))
            ? `${this.base()}/expositions/${exposition.id}`
            : `${this.base()}/`;
    }

    /**
     * Texte du bouton qui ouvre {@link Bandeau#urlPortail} à la fin d'une partie (0.100.0) : « Autres jeux » si c'est la page d'une
     * exposition, sinon « Retour à l'accueil ». Le même dans tous les jeux, en ligne comme sur place.
     * @returns {string}
     *
     * @example
     * bouton.textContent = api.bandeau.libelleRetour();
     * bouton.onclick = () => api.bandeau.retourPortail();
     */
    libelleRetour() {
        return this.urlPortail() === `${this.base()}/` ? 'Retour à l’accueil' : 'Autres jeux';
    }

    /** Page du profil du joueur sur le portail (lien du panneau). @returns {string} */
    urlProfil() {
        return `${this.base()}/profil`;
    }

    /** Page du profil affichée dans la popin des coins (#542) : sans en-tête du portail ni « Mes données ». @returns {string} */
    urlProfilJeu() {
        return `${this.base()}/profil/jeu`;
    }

    /**
     * Page des crédits du portail (#614), à la section de ce jeu quand il est connu : auteurs, sources et licences des
     * œuvres montrées. Déjà dans le panneau du profil ; utile à un jeu qui n'affiche pas les coins.
     * @returns {string}
     */
    urlCredits() {
        const id = this.api.contexte?.interactif?.id ?? this.api.configuration?.manifest?.id;
        return `${this.base()}/credits${/^[0-9a-f-]{36}$/i.test(String(id)) ? `#interactif-${String(id).toLowerCase()}` : ''}`;
    }

    /**
     * Origine du site Navinum (celle de la page du profil), seule acceptée pour les messages de la popin.
     * @returns {string|null}
     * @private
     */
    origineNavinum() {
        try {
            return new URL(this.urlProfilJeu(), globalThis.location ? globalThis.location.href : undefined).origin;
        } catch (e) {
            return null;
        }
    }

    /** @private */
    base() {
        return String(this.api.config.baseURL || '').replace(/\/+$/, '');
    }

    /**
     * Retour au portail, une fois confirmé (bouton maintenu {@link DUREE_MAINTIEN_PORTAIL} ms) : prévient le jeu
     * (`avantPortail`, attendu 2 s au plus, jamais bloquant), puis ouvre {@link Bandeau#urlPortail}.
     * @returns {Promise<void>}
     */
    retourPortail() {
        return this.partir(this.urlPortail());
    }

    /** Quitte le jeu pour `url`, une fois le jeu prévenu. @private */
    async partir(url) {
        if (this.courant.depart) return;
        this.changer({ depart: true });
        await this.prevenirJeu(this.avantPortail);
        this.naviguer(url);
    }

    /**
     * Ce que montre le jeu, pour l'en-tête commun (#704). Chaque champ absent garde sa valeur ; `null` rend celle par défaut.
     *
     * @param {Object} ecran
     * @param {string|null} [ecran.nom] - Nom affiché (par défaut, celui de l'étape, sinon de l'interactif)
     * @param {boolean|null} [ecran.enPartie] - Vrai : accueil et retour demandent un appui maintenu. Par défaut, d'après les parties
     *        `api.multijoueur` de la page ; sans aucune partie, vrai par prudence
     * @param {(function(): (void|false))|null} [ecran.retour] - Retour à l'écran précédent du jeu (choix du niveau…) ; par défaut, ou
     *        si elle rend `false`, la page du jeu sur le portail
     *
     * @example
     * api.bandeau.ecran({ enPartie: false, retour: null });               // choix du niveau
     * api.bandeau.ecran({ enPartie: true, retour: () => choixDuNiveau() }); // en jeu
     */
    ecran(ecran = {}) {
        const { nom, enPartie, retour } = { ...this.ecranDuJeu, ...ecran };
        this.ecranDuJeu = {
            nom: typeof nom === 'string' && nom.trim() ? nom.trim() : null,
            enPartie: typeof enPartie === 'boolean' ? enPartie : null,
            retour: typeof retour === 'function' ? retour : null,
        };
        this.changer({});
    }

    /** Nom montré dans l'en-tête. @private */
    nom() {
        return this.ecranDuJeu.nom || this.api.contexte?.etape?.titre || this.api.contexte?.interactif?.libelle
            || this.api.configuration?.manifest?.libelle || '';
    }

    /** Accueil et retour à confirmer ? Toujours avec les deux coins. @private */
    confirmer() {
        if (!this.courant.entete) return true;
        if (this.ecranDuJeu.enPartie !== null) return this.ecranDuJeu.enPartie;
        const parties = [...this.parties.keys()];
        return parties.length === 0 || parties.some(p => p.etat().etape === 'en_cours');
    }

    /**
     * Page du jeu sur le portail (#704), d'où il a été lancé ; à défaut {@link Bandeau#urlPortail}.
     * @returns {string}
     */
    urlFiche() {
        const adresse = String(this.api.contexte?.etape?.adresse ?? '');
        return /^(\/[\w-]+){4}$/.test(adresse) ? `${this.base()}${adresse}` : this.urlPortail();
    }

    /**
     * Bouton « retour » de l'en-tête (#704) : écran d'avant dans le jeu ({@link Bandeau#ecran}), sinon la page du jeu sur le portail.
     * @returns {void|Promise<void>}
     */
    retour() {
        const local = this.retourEntree || this.ecranDuJeu.retour;
        if (local && local() !== false) return undefined;
        return this.partir(this.urlFiche());
    }

    /** Prévient le jeu avant de quitter la page : attendu 2 s au plus, jamais bloquant. @private */
    async prevenirJeu(fonction) {
        if (!fonction) return;
        try {
            await Promise.race([Promise.resolve().then(() => fonction()), new Promise(r => setTimeout(r, 2000))]);
        } catch (error) {
            this.api.config.log('Coins : le jeu a échoué avant le départ', error);
        }
    }

    /**
     * Le jeu sait demander un pseudo sur place (#677) : sans joueur, le panneau du profil propose alors « Choisir un pseudo », qui
     * appelle `fonction`. À poser quand le jeu est prêt à le faire, à retirer (`null`) sinon.
     * @param {?function(): void} fonction
     *
     * @example
     * api.bandeau.proposerPseudo(() => ouvrirMonPanneauPseudo());
     */
    proposerPseudo(fonction) {
        this.demanderPseudo = typeof fonction === 'function' ? fonction : null;
        this.changer(this.actionsCompte(this.api.auth.joueur()));
    }

    /**
     * Actions proposées à un visiteur sans compte. Aucune sur un appareil partagé (borne, écran du musée).
     * @private
     */
    actionsCompte(joueur) {
        const personnel = !this.api.memoire?.partage();
        const sansCompte = personnel && (!joueur || joueur.anonyme === true);
        return {
            choisirPseudo: personnel && !joueur && this.demanderPseudo !== null,
            seConnecter: sansCompte,
            creerCompte: sansCompte,
        };
    }

    /**
     * Action choisie dans le panneau ou la popin du profil (#677) : `pseudo` (panneau du jeu), `connexion` ou `creer` (écran du portail,
     * puis retour ici). Le jeu est prévenu avant de partir (`avantConnexion`). Un échec (réseau) est dit dans le panneau.
     * @param {'pseudo'|'connexion'|'creer'} action
     * @returns {Promise<void>}
     * @interne
     */
    async compte(action) {
        if (this.versCompte || this.api.memoire?.partage()) return;
        if (action === 'pseudo') {
            if (!this.demanderPseudo) return;
            this.changer({ panneauOuvert: false, profilOuvert: false });
            this.demanderPseudo();
            return;
        }
        if (action !== 'connexion' && action !== 'creer') return;
        this.versCompte = true;
        try {
            await this.prevenirJeu(this.avantConnexion);
            if (action === 'creer') await this.api.auth.allerCreerCompte();
            else await this.api.auth.allerSeConnecter({ rubrique: 'compte' });
        } catch (error) {
            this.notifier({ texte: this.api.erreurs.decrire(error).message, type: 'alerte', icone: '!' });
            this.changer({ profilOuvert: false, panneauOuvert: true, nouveau: false });
        } finally {
            this.versCompte = false;
        }
    }

    /**
     * Met la page en plein écran, ou en sort (coin gauche, #197).
     * @returns {Promise<void>}
     */
    async basculerPleinEcran() {
        if (!this.api.pleinEcran || !this.courant.pleinEcranPossible) return;
        const actif = await this.api.pleinEcran.basculer();
        this.changer({ pleinEcranActif: actif });
    }

    /**
     * Ouvre ou ferme le panneau du profil (avatar du coin droit). L'ouvrir éteint la pastille dorée.
     * @param {boolean} [ouvert] - sans argument : bascule
     */
    panneau(ouvert) {
        const valeur = typeof ouvert === 'boolean' ? ouvert : !this.courant.panneauOuvert;
        if (valeur === this.courant.panneauOuvert) return;
        this.changer(valeur ? { panneauOuvert: true, nouveau: false } : { panneauOuvert: false });
    }

    /**
     * Ouvre ou ferme la popin du profil (#542), au-dessus du jeu qui reste chargé dessous. L'ouvrir ferme le panneau ;
     * sans joueur, elle ne s'ouvre pas.
     * @param {boolean} [ouvert] - sans argument : bascule
     */
    profil(ouvert) {
        const valeur = typeof ouvert === 'boolean' ? ouvert : !this.courant.profilOuvert;
        if (valeur === this.courant.profilOuvert || (valeur && (!this.courant.pseudo || !this.courant.urlProfil))) return;
        this.changer(valeur ? { profilOuvert: true, panneauOuvert: false } : { profilOuvert: false });
    }

    /**
     * Message reçu par la page du jeu : seuls ceux de la page du profil chargée dans la popin (même fenêtre, origine
     * du site Navinum), popin ouverte, sont traités. `navinum:profil-pret` → le joueur courant lui est envoyé
     * (`navinum:profil-joueur`, pour cette origine seulement) ; `navinum:profil-modifie` → le profil enregistré est
     * reporté sur le joueur ({@link Auth#appliquerProfil}) ; `navinum:profil-compte` (`{ action }`) → {@link Bandeau#compte}.
     * @param {MessageEvent} event
     * @private
     */
    recevoirMessage(event) {
        if (!this.vue || !this.courant.profilOuvert || !event || !event.data) return;
        const cadre = typeof this.vue.fenetreProfil === 'function' ? this.vue.fenetreProfil() : null;
        const origine = this.origineNavinum();
        if (!cadre || event.source !== cadre || !origine || event.origin !== origine) return;
        if (event.data.type === 'navinum:profil-pret') {
            const joueur = this.api.auth.joueur();
            const envoye = joueur
                ? Object.fromEntries(CHAMPS_JOUEUR_PROFIL.filter(c => joueur[c] !== undefined).map(c => [c, joueur[c]]))
                : null;
            cadre.postMessage({ type: 'navinum:profil-joueur', joueur: envoye, pseudo: this.courant.choisirPseudo }, origine);
        } else if (event.data.type === 'navinum:profil-modifie') {
            this.api.auth.appliquerProfil(event.data.profil);
        } else if (event.data.type === 'navinum:profil-compte') {
            this.compte(event.data.action);
        }
    }

    /**
     * Retient le score de la partie d'un jeu **solo** (les parties `api.multijoueur` sont suivies d'elles-mêmes).
     * Il n'est plus affiché par Navinum (#427) : le jeu l'affiche lui-même, façon arcade (`api.arcade.creer()`).
     * `null` hors partie.
     *
     * @param {number|null} valeur
     */
    score(valeur) {
        this.changer({ score: typeof valeur === 'number' && Number.isFinite(valeur) ? valeur : null });
    }

    /**
     * Ajoute une notification : annoncée aux lecteurs d'écran, gardée dans le panneau du profil (les
     * {@link NOTIFICATIONS_MAX} dernières) et signalée par la pastille dorée de l'avatar (sauf panneau ouvert, ou
     * `discret`). Canal générique : pour l'interactif comme pour Navinum. Ne masque jamais le jeu.
     *
     * @param {NotificationBandeau} notification - `discret` : annoncée seulement (indice, aide)
     */
    notifier(notification) {
        if (!notification || !notification.texte) return;
        const { discret, duree, ...reste } = notification; // `duree` : sans objet depuis #427 (plus de bulle)
        const n = { type: 'info', ...reste, texte: String(notification.texte), id: ++this.numero };
        if (discret) {
            this.changer({ annonce: n });
            return;
        }
        const notifications = [n, ...this.courant.notifications].slice(0, NOTIFICATIONS_MAX);
        this.changer({ notifications, annonce: n, nouveau: this.courant.panneauOuvert ? this.courant.nouveau : true });
    }

    /**
     * Suit une partie multijoueur : score affiché et notifications des autres joueurs. Appelé automatiquement pour
     * chaque partie créée par `api.multijoueur.partie()`.
     *
     * @param {Partie} partie
     * @returns {function(): void} Fonction d'arrêt
     */
    suivrePartie(partie) {
        if (!this.parties.has(partie)) this.parties.set(partie, null);
        if (this.vue) {
            this.brancherPartie(partie);
            this.changer({}); // l'appui maintenu dépend des parties (#704)
        }
        return () => {
            const arret = this.parties.get(partie);
            if (arret) arret();
            this.parties.delete(partie);
        };
    }

    /** @private */
    brancherPartie(partie) {
        if (this.parties.get(partie)) return;
        this.parties.set(partie, partie.onChange((etat, avant) => this.recevoirPartie(etat, avant)));
        const e = partie.etat();
        if (e.etape !== 'hors') this.changer({ score: e.score });
    }

    /** @private */
    majJoueur(joueur) {
        this.changer({
            pseudo: joueur ? joueur.pseudo || null : null,
            avatar: joueur ? joueur.avatarReglages || null : null,
            terminer: Boolean(joueur) && this.api.poste?.actif === true,
            ...this.actionsCompte(joueur),
            ...(joueur ? {} : { profilOuvert: false }), // plus de joueur : plus de profil à montrer
        });
        if (!joueur || !this.api.portail) return;
        Promise.resolve(this.api.portail.progression())
            .then(p => {
                if (!p || !this.vue) return;
                this.changer({
                    totalXp: p.totalXp ?? null,
                    niveau: p.niveau && Number.isFinite(p.niveau.numero) ? p.niveau.numero : null,
                    medailles: p.medailles || 0,
                    xp: Array.isArray(p.xpParTypologie) ? p.xpParTypologie : [],
                });
            })
            .catch(error => this.api.config.log('Coins : progression indisponible', error));
    }

    /** @private */
    recevoirGains(gains) {
        const xp = this.courant.xp.map(x => ({ ...x }));
        let gagne = 0;
        for (const g of gains.xp || []) {
            if (!g || !g.points) continue;
            gagne += g.points;
            const ligne = xp.find(x => x.typologie === g.typologie);
            if (ligne) ligne.points += g.points; else xp.push({ typologie: g.typologie, points: g.points });
        }
        xp.sort((a, b) => b.points - a.points || a.typologie.localeCompare(b.typologie));
        const medailles = gains.medailles || [];
        const animer = [...(gagne ? ['xp'] : []), ...(medailles.length ? ['medailles'] : [])];
        this.changer({
            xp,
            totalXp: typeof gains.totalXp === 'number' ? gains.totalXp : (this.courant.totalXp || 0) + gagne,
            medailles: this.courant.medailles + medailles.length,
        }, animer, { xp: gagne });
        if (gagne) this.notifier({ texte: `+${gagne} XP`, type: 'recompense', icone: '★' });
        medailles.forEach(m => this.celebrer(m));
    }

    /**
     * Célèbre une nouvelle médaille (une à la fois, {@link DUREE_CELEBRATION} ms chacune).
     * @param {{libelle: string, description?: string|null, image?: string|null}} medaille
     * @private
     */
    celebrer(medaille) {
        if (!medaille || !medaille.libelle) return;
        this.celebrations.push({
            libelle: String(medaille.libelle),
            description: medaille.description ? String(medaille.description) : null,
            image: this.adresseImage(medaille.image),
        });
        // Les lecteurs d'écran l'entendent aussi par la file de notifications
        this.notifier({ texte: `Nouvelle médaille : ${medaille.libelle}`, type: 'recompense', icone: '🏅' });
        if (!this.courant.celebration) this.celebrationSuivante();
    }

    /** @private */
    celebrationSuivante() {
        const celebration = this.celebrations.shift() || null;
        this.minuteurCelebration = null;
        this.changer({ celebration });
        if (celebration) this.minuteurCelebration = setTimeout(() => this.celebrationSuivante(), DUREE_CELEBRATION);
    }

    /**
     * Illustration d'une médaille en adresse absolue (elle vient de Navinum, l'interactif peut être sur un autre
     * domaine) ; seulement http(s), sinon null.
     * @private
     */
    adresseImage(image) {
        if (!image || typeof image !== 'string') return null;
        try {
            const base = this.api.config && this.api.config.baseURL ? this.api.config.baseURL : (globalThis.location ? globalThis.location.href : undefined);
            const url = new URL(image, base);
            return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
        } catch (e) {
            return null;
        }
    }

    /**
     * Partie suivie : score du joueur, et notifications de ce que font les autres (un bot, #332 : « Nom (robot) »).
     * @private
     */
    recevoirPartie(etat, avant) {
        if (etat.etape === 'hors') {
            this.changer({ score: null });
            return;
        }
        this.changer({ score: etat.score });
        if (avant.etape === 'hors') return;

        const autres = (liste) => new Map(liste.filter(j => !j.moi).map(j => [j.nom, j]));
        const maintenant = autres(etat.joueurs);
        const precedents = autres(avant.joueurs);
        // Un bot (#332) porte toujours la marque « robot » : on ne le prend pas pour un visiteur
        const nom = (j, libelle) => (j && j.bot ? `${libelle} (robot)` : libelle);
        maintenant.forEach((j, libelle) => {
            if (j.bot && !(precedents.get(libelle) || {}).bot) this.notifier({ texte: `${nom(j, libelle)} joue avec toi`, icone: '🤖' });
        });
        if (etat.etape === 'lobby') {
            maintenant.forEach((j, nom) => { if (!precedents.has(nom)) this.notifier({ texte: `${nom} a rejoint le groupe`, icone: '👋' }); });
            precedents.forEach((j, nom) => { if (!maintenant.has(nom)) this.notifier({ texte: `${nom} a quitté le groupe`, icone: '🚪' }); });
        }
        if (etat.etape === 'en_cours' || (etat.etape === 'terminee' && avant.etape === 'en_cours')) {
            if (etat.epreuve && etat.epreuve.partage) {
                // Épreuve partagée : chaque élément trouvé par un autre joueur (avec son libellé s'il est révélé)
                const deja = new Set((avant.epreuve ? avant.epreuve.resolus : []).map(t => t.index));
                etat.epreuve.resolus
                    .filter(t => !deja.has(t.index) && t.joueur !== etat.moi)
                    .forEach(t => this.notifier({ texte: `${t.joueur} a trouvé${t.revele && t.revele.libelle ? ` : ${t.revele.libelle}` : ' un élément'}`, icone: '🔍' }));
            } else {
                maintenant.forEach((j, libelle) => {
                    const p = precedents.get(libelle);
                    if (p && j.score > p.score) this.notifier({ texte: `${nom(j, libelle)} marque un point`, icone: '✚' });
                });
            }
        }
        if (etat.etape === 'terminee' && avant.etape !== 'terminee') {
            const texte = etat.victoire ? 'Tu as gagné !' : (etat.gagnant ? `${nom(maintenant.get(etat.gagnant), etat.gagnant)} gagne la partie` : 'Partie terminée');
            this.notifier({ texte, type: etat.victoire ? 'succes' : 'info', icone: etat.victoire ? '🏆' : '🏁' });
        }
    }

    /** @private */
    changer(valeurs, animer = [], gains = { xp: 0 }) {
        this.courant = { ...this.courant, annonce: null, ...valeurs, animer, gains };
        this.rendre();
    }

    /** @private */
    rendre() {
        if (!this.vue) return;
        try {
            this.vue.rendre(this.etat());
        } catch (error) {
            this.api.config.log('Coins : rendu impossible', error);
        }
    }
}

export default Bandeau;
