import { erreurs } from '../erreurs/Erreurs.js';

/** Formats essayés pour l'enregistrement, du plus compact au plus répandu (Safari : MP4/AAC). */
export const FORMATS_VOIX = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/webm', 'audio/mp4'];
/** Débit demandé à l'enregistreur (bit/s) : voix claire, ~80 Ko pour 20 s, loin de la limite du serveur. */
export const DEBIT_VOIX = 32000;
/** En dessous (ms), l'appui est pris pour une fausse manœuvre : rien n'est envoyé. */
export const DUREE_MIN_VOIX = 400;
/** Messages reçus gardés au plus dans la file de lecture (les plus anciens sont abandonnés). */
export const FILE_MAX_VOIX = 20;

/**
 * Message vocal reçu.
 * @typedef {Object} MessageVocal
 * @property {string} joueur - Qui parle (libellé dans le groupe)
 * @property {string} url - Adresse du message (lue avec le jeton du joueur)
 * @property {(number|null)} duree - Durée déclarée (ms)
 * @property {boolean} moi - C'est mon propre message
 * @property {(number|null)} a - Heure du serveur à la publication (ms)
 */

/**
 * État du bouton « parler » et de la lecture.
 * @typedef {Object} EtatVoix
 * @property {boolean} disponible - Le joueur peut parler maintenant (navigateur capable, messages permis par le jeu et le
 *           musée, partie en cours, au moins deux joueurs)
 * @property {(string|null)} raison - Pourquoi ce n'est pas disponible : `navigateur`, `desactive`, `hors-partie`, `seul`
 * @property {boolean} micro - Le micro est ouvert (demande d'accès ou enregistrement en cours)
 * @property {boolean} enregistre - Enregistrement en cours
 * @property {boolean} envoi - Envoi en cours
 * @property {(number|null)} restant - Enregistrement : temps restant avant l'arrêt automatique (ms)
 * @property {number} duree - Durée maximale d'un message (s)
 * @property {(string|null)} parle - Joueur dont le message est en train d'être lu (indication de qui parle)
 * @property {number} attente - Messages reçus qui attendent leur tour
 * @property {boolean} lectureBloquee - Le navigateur refuse la lecture automatique : appeler `ecouter()` depuis un geste
 *           du joueur (clic, touche)
 * @property {boolean} sonCoupe - Le joueur a coupé le son des messages reçus (`couperSon(true)`)
 */

/**
 * Module messages vocaux (#265) : `api.voix`. Bouton « parler » d'un jeu en équipe : le joueur maintient le bouton, sa
 * voix est enregistrée (durée maximale du jeu, 20 s par défaut) puis envoyée à son groupe, qui l'entend dès la fin
 * de l'enregistrement. Ce n'est pas une conversation en continu.
 *
 * - **Micro coupé par défaut** : l'accès n'est demandé qu'à l'appui, et le micro est rendu dès l'arrêt.
 * - Enregistrement compact (`MediaRecorder`, Opus ; MP4/AAC sur Safari), arrêt automatique à la durée maximale.
 * - Messages reçus lus **à la suite** (file d'attente) ; jamais pendant son propre enregistrement ; ses propres messages
 *   ne sont pas rejoués (`ecouterMesMessages: true` pour le faire).
 * - Clavier : maintenir Espace ou Entrée sur le bouton, ou une touche dédiée (`touche`).
 * - Messages permis ou non par le jeu (`x-navinum.vocal`) et par le musée (`vocal: false`, mode borne) : `disponible`
 *   et `raison` dans {@link EtatVoix}. Le serveur recontrôle tout à chaque envoi.
 *
 * @class
 * @example
 * const voix = api.voix.pour(partie, { touche: 'v' });
 * const detacher = voix.brancher(document.querySelector('#parler'));
 * voix.onEtat((e) => {
 *     boutonParler.hidden = !e.disponible;
 *     bandeau.textContent = e.parle ? `${e.parle} parle…` : '';
 * });
 * voix.onErreur((info) => afficherMessage(info.message));
 */
export class Voix {
    /** @param {NavinumAPI} api */
    constructor(api) {
        this.api = api;
    }

    /**
     * Messages vocaux d'une partie. Une seule instance par partie (chaque instance lit les messages reçus).
     * @param {Partie} partie - Partie du module multijoueur (`api.multijoueur.partie()`)
     * @param {Object} [options={}]
     * @param {string} [options.touche] - Touche dédiée à maintenir pour parler, n'importe où dans la page (ex. `'v'`),
     *        ignorée quand le joueur écrit dans un champ
     * @param {boolean} [options.lecture=true] - Lire les messages reçus (false : le jeu les lit lui-même depuis
     *        `onMessageVocal`)
     * @param {boolean} [options.ecouterMesMessages=false] - Rejouer aussi ses propres messages
     * @param {Object} [options.media] - Remplace les objets du navigateur (tests) : `getUserMedia`, `MediaRecorder`,
     *        `Audio`, `URL`
     * @returns {MessagesVocaux}
     */
    pour(partie, options = {}) {
        return new MessagesVocaux(this.api, partie, options);
    }
}

/**
 * Messages vocaux d'une partie : enregistrement, envoi, lecture à la suite. Créé par `api.voix.pour(partie)`.
 * @class
 */
export class MessagesVocaux {
    constructor(api, partie, options = {}) {
        if (!partie || typeof partie.reglagesVocal !== 'function') {
            throw erreurs.creer('VALIDATION', 'Partie du module multijoueur attendue (api.multijoueur.partie()).');
        }
        this.api = api;
        this.partie = partie;
        this.options = options;
        const media = options.media || {};
        const nav = typeof navigator !== 'undefined' ? navigator : null;
        this.getUserMedia = media.getUserMedia
            || (nav && nav.mediaDevices && typeof nav.mediaDevices.getUserMedia === 'function' ? (c) => nav.mediaDevices.getUserMedia(c) : null);
        this.Recorder = media.MediaRecorder || (typeof MediaRecorder !== 'undefined' ? MediaRecorder : null);
        this.Audio = media.Audio || (typeof Audio !== 'undefined' ? Audio : null);
        this.URL = media.URL || (typeof URL !== 'undefined' ? URL : null);

        this.ecouteursMessages = [];
        this.ecouteursEtat = [];
        this.ecouteursErreur = [];
        /** Enregistrement en cours : { arret, flux, enregistreur, morceaux, debut, minuteur, fin } @private */
        this.prise = null;
        this.envoiEnCours = false;
        this.file = [];
        this.lecture = null;
        this.lectureBloquee = false;
        this.sonCoupe = false;
        this.minuteurRestant = null;
        this.ferme = false;

        this.arrets = [
            partie.onVocal((message) => this.recevoir(message)),
            partie.onChange((etat, avant) => {
                if (etat.etape !== 'en_cours' || etat.groupe !== avant.groupe) {
                    // Fin de partie ou sortie : enregistrement abandonné, messages effacés par le serveur
                    this.annuler();
                    this.viderFile();
                }
                this.notifier();
            }),
        ];
    }

    /**
     * État du bouton et de la lecture (copie).
     * @returns {EtatVoix}
     */
    etat() {
        return { ...this.calculerEtat() };
    }

    /**
     * Le joueur peut-il parler maintenant ?
     * @returns {boolean}
     */
    disponible() {
        return this.calculerEtat().disponible;
    }

    /**
     * Suit l'état (appelé tout de suite, puis à chaque changement) : afficher le bouton, l'enregistrement, qui parle.
     * @param {function(EtatVoix): void} callback
     * @returns {function(): void} Fonction de désabonnement
     */
    onEtat(callback) {
        this.ecouteursEtat.push(callback);
        try { callback(this.etat()); } catch (e) { /* un écouteur ne bloque pas le module */ }
        return () => { this.ecouteursEtat = this.ecouteursEtat.filter(c => c !== callback); };
    }

    /**
     * Reçoit chaque message vocal publié au groupe, avant sa lecture (y compris les siens, `moi: true`).
     * @param {function(MessageVocal): void} callback
     * @returns {function(): void} Fonction de désabonnement
     */
    onMessageVocal(callback) {
        this.ecouteursMessages.push(callback);
        return () => { this.ecouteursMessages = this.ecouteursMessages.filter(c => c !== callback); };
    }

    /**
     * Erreurs des actions lancées par le bouton ou la touche (micro refusé, envoi refusé…), décrites par
     * `api.erreurs.decrire()` : `{ code, titre, message, reessayable, action }`. Les appels directs (`commencer`,
     * `arreter`) lèvent leurs erreurs au lieu de les passer ici.
     * @param {function(Object): void} callback
     * @returns {function(): void} Fonction de désabonnement
     */
    onErreur(callback) {
        this.ecouteursErreur.push(callback);
        return () => { this.ecouteursErreur = this.ecouteursErreur.filter(c => c !== callback); };
    }

    /**
     * Commence l'enregistrement (à l'appui du bouton) : demande l'accès au micro, puis enregistre jusqu'à `arreter()`
     * ou la durée maximale (arrêt et envoi automatiques).
     * @returns {Promise<boolean>} true quand l'enregistrement a commencé ; false s'il a été arrêté pendant la demande
     *          d'accès au micro, ou s'il était déjà en cours
     * @throws {NavinumAPIError} `NON_AUTORISE` (indisponible : voir `etat().raison`), `MICRO_INDISPONIBLE` (accès au
     *         micro refusé ou impossible)
     */
    async commencer() {
        if (this.prise || this.ferme) return false;
        const etat = this.calculerEtat();
        if (!etat.disponible) {
            throw erreurs.creer(etat.raison === 'navigateur' ? 'MICRO_INDISPONIBLE' : 'NON_AUTORISE', MessagesVocaux.messageRaison(etat.raison));
        }
        const prise = { arret: false, flux: null, enregistreur: null, morceaux: [], debut: null, minuteur: null, fin: null };
        this.prise = prise;
        this.arreterLecture(true); // le message en cours de lecture reprendra après l'enregistrement
        this.notifier();
        let flux;
        try {
            flux = await this.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
        } catch (error) {
            this.terminerPrise(prise);
            throw erreurs.creer('MICRO_INDISPONIBLE', null, { cause: error && error.name });
        }
        prise.flux = flux;
        if (prise.arret || this.prise !== prise) {
            // Bouton relâché avant que le micro ne soit accordé : rien n'est enregistré
            this.terminerPrise(prise);
            return false;
        }
        try {
            const type = FORMATS_VOIX.find(f => typeof this.Recorder.isTypeSupported !== 'function' || this.Recorder.isTypeSupported(f));
            prise.enregistreur = new this.Recorder(flux, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: DEBIT_VOIX });
        } catch (error) {
            this.terminerPrise(prise);
            throw erreurs.creer('MICRO_INDISPONIBLE', 'Ce navigateur ne sait pas enregistrer la voix.', { cause: error && error.name });
        }
        prise.enregistreur.ondataavailable = (e) => { if (e.data && e.data.size > 0) prise.morceaux.push(e.data); };
        prise.fin = new Promise((resolve) => { prise.enregistreur.onstop = () => resolve(); });
        prise.enregistreur.start();
        prise.debut = Date.now();
        const max = this.calculerEtat().duree * 1000;
        prise.minuteur = setTimeout(() => this.arreterEtSignaler(), max);
        this.minuteurRestant = setInterval(() => this.notifier(), 250);
        this.notifier();
        return true;
    }

    /**
     * Arrête l'enregistrement (au relâchement du bouton) et l'envoie au groupe. Un appui trop court (moins de 0,4 s)
     * n'envoie rien.
     * @returns {Promise<({url: string, duree: number}|null)>} Le message envoyé, ou null (rien n'était enregistré)
     * @throws {NavinumAPIError} Erreurs de l'envoi : `TROP_DE_REQUETES`, `PARTIE_TERMINEE`, `NON_AUTORISE`, `VALIDATION`…
     */
    async arreter() {
        const prise = this.prise;
        if (!prise || prise.arret) return null; // déjà arrêté (relâchement après l'arrêt automatique…)
        prise.arret = true;
        if (!prise.enregistreur) {
            // Encore en demande d'accès au micro : `commencer()` libère le micro dès qu'il arrive
            this.notifier();
            return null;
        }
        // Arrêt automatique : toute la durée maximale (un minuteur peut se déclencher une milliseconde avant l'horloge)
        const max = this.calculerEtat().duree * 1000;
        const duree = prise.automatique ? max : Math.min(Date.now() - prise.debut, max);
        if (prise.enregistreur.state !== 'inactive') prise.enregistreur.stop();
        await prise.fin;
        this.terminerPrise(prise);
        if (prise.annule || duree < DUREE_MIN_VOIX || prise.morceaux.length === 0) return null;
        const fichier = new Blob(prise.morceaux, { type: (prise.enregistreur.mimeType || prise.morceaux[0].type || 'audio/webm').split(';')[0] });
        const groupe = this.partie.etat().groupe;
        this.envoiEnCours = true;
        this.notifier();
        try {
            return await this.api.sessions.envoyerVocal(groupe, { fichier, duree }, this.partie.joueur());
        } finally {
            this.envoiEnCours = false;
            this.notifier();
        }
    }

    /** Abandonne l'enregistrement en cours sans rien envoyer (micro rendu). */
    annuler() {
        const prise = this.prise;
        if (!prise) return;
        prise.arret = true;
        prise.annule = true;
        if (prise.enregistreur && prise.enregistreur.state !== 'inactive') {
            prise.enregistreur.ondataavailable = null;
            prise.enregistreur.stop();
        }
        this.terminerPrise(prise);
    }

    /**
     * Branche un bouton « parler » : maintenir le bouton (souris, doigt), ou Espace / Entrée quand il a le focus, ou la
     * touche dédiée (`options.touche`). Le bouton reçoit `aria-pressed` et `data-nv-voix` (`pret`, `micro`, `envoi`,
     * `indisponible`) pour son style ; les erreurs vont à `onErreur`. Donner au bouton `touch-action: none` (CSS) : sinon,
     * sur écran tactile, un début de défilement interrompt l'enregistrement.
     * @param {HTMLElement} bouton
     * @returns {function(): void} Fonction qui débranche le bouton
     */
    brancher(bouton) {
        const parler = () => { this.commencer().catch((e) => this.signalerErreur(e)); };
        const relacher = () => { if (this.prise) this.arreter().catch((e) => this.signalerErreur(e)); };
        const touchesBouton = [' ', 'Enter'];
        const touche = typeof this.options.touche === 'string' && this.options.touche ? this.options.touche.toLowerCase() : null;
        const ecouteurs = [];
        const ecouter = (cible, type, fn) => { cible.addEventListener(type, fn); ecouteurs.push(() => cible.removeEventListener(type, fn)); };

        ecouter(bouton, 'pointerdown', (e) => {
            if (e.button !== undefined && e.button !== 0) return;
            e.preventDefault();
            if (typeof bouton.setPointerCapture === 'function' && e.pointerId !== undefined) {
                try { bouton.setPointerCapture(e.pointerId); } catch (err) { /* pointeur déjà relâché */ }
            }
            parler();
        });
        for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) ecouter(bouton, type, relacher);
        ecouter(bouton, 'contextmenu', (e) => e.preventDefault()); // appui long sur écran tactile
        ecouter(bouton, 'keydown', (e) => {
            if (!touchesBouton.includes(e.key)) return;
            e.preventDefault(); // ni défilement ni clic
            if (!e.repeat) parler();
        });
        ecouter(bouton, 'keyup', (e) => { if (touchesBouton.includes(e.key)) { e.preventDefault(); relacher(); } });
        ecouter(bouton, 'blur', relacher);
        const doc = bouton.ownerDocument;
        if (touche && doc) {
            ecouter(doc, 'keydown', (e) => {
                if (!e.key || e.key.toLowerCase() !== touche || MessagesVocaux.saisie(e.target)) return;
                e.preventDefault();
                if (!e.repeat) parler();
            });
            ecouter(doc, 'keyup', (e) => { if (e.key && e.key.toLowerCase() === touche) relacher(); });
        }
        const vue = doc && doc.defaultView;
        if (vue) ecouter(vue, 'blur', relacher); // touche relâchée hors de la page

        const marquer = (etat) => {
            bouton.setAttribute('aria-pressed', etat.micro ? 'true' : 'false');
            bouton.setAttribute('data-nv-voix', !etat.disponible && !etat.micro ? 'indisponible' : (etat.micro ? 'micro' : (etat.envoi ? 'envoi' : 'pret')));
        };
        const arretEtat = this.onEtat(marquer);
        return () => {
            arretEtat();
            ecouteurs.splice(0).forEach(arret => arret());
            relacher();
        };
    }

    /**
     * Reprend la lecture des messages reçus quand le navigateur l'a bloquée (`lectureBloquee`) : à appeler depuis un
     * geste du joueur (clic sur « Écouter »).
     */
    ecouter() {
        this.lectureBloquee = false;
        this.notifier();
        this.lireSuivant();
    }

    /**
     * Coupe (ou rétablit) le son des messages reçus : le message en cours s'arrête, ceux qui attendaient sont abandonnés,
     * les suivants ne sont plus lus. Ils restent annoncés par `onMessageVocal` (qui parle, signaler). Le joueur peut
     * toujours parler.
     * @param {boolean} [oui=true]
     */
    couperSon(oui = true) {
        this.sonCoupe = Boolean(oui);
        if (this.sonCoupe) this.viderFile();
        this.notifier();
    }

    /**
     * Signale un message reçu (contenu déplacé) : journalisé pour l'organisateur ; le message reste lisible.
     * @param {MessageVocal|string} message - Message reçu, ou son adresse
     * @returns {Promise<{status: string}>}
     * @throws {NavinumAPIError} `INTROUVABLE` (message déjà effacé), `NON_AUTORISE`
     */
    async signaler(message) {
        const url = typeof message === 'string' ? message : message && message.url;
        return this.api.sessions.signalerVocal(url, this.partie.joueur());
    }

    /** Arrête tout : enregistrement abandonné, lecture coupée, écouteurs retirés. */
    fermer() {
        this.annuler();
        this.viderFile();
        this.ferme = true;
        this.arrets.splice(0).forEach(arret => { try { arret(); } catch (e) { /* déjà arrêté */ } });
        this.ecouteursEtat = [];
        this.ecouteursMessages = [];
        this.ecouteursErreur = [];
    }

    // --- Interne ----------------------------------------------------------------------------------

    /** @private */
    calculerEtat() {
        const reglages = this.partie.reglagesVocal();
        const partie = this.partie.etat();
        let raison = null;
        if (!this.getUserMedia || !this.Recorder) raison = 'navigateur';
        else if (!reglages.actif || this.api.contexte?.config?.modeBorne === true) raison = 'desactive'; // borne : jamais de micro, même si la partie vient d'une exposition en ligne (#313)
        else if (partie.etape !== 'en_cours') raison = 'hors-partie';
        else if (partie.joueurs.length < 2) raison = 'seul';
        const prise = this.prise;
        const enregistre = Boolean(prise && prise.enregistreur && !prise.arret);
        return {
            disponible: raison === null && !this.ferme,
            raison,
            micro: Boolean(prise),
            enregistre,
            envoi: this.envoiEnCours,
            restant: enregistre ? Math.max(0, reglages.duree * 1000 - (Date.now() - prise.debut)) : null,
            duree: reglages.duree,
            parle: this.lecture ? this.lecture.message.joueur : null,
            attente: this.file.length,
            lectureBloquee: this.lectureBloquee,
            sonCoupe: this.sonCoupe,
        };
    }

    /** @private */
    notifier() {
        const etat = this.calculerEtat();
        for (const ecouteur of this.ecouteursEtat) {
            try { ecouteur({ ...etat }); } catch (e) { /* un écouteur ne bloque pas le module */ }
        }
    }

    /** Fin d'un enregistrement : minuteurs arrêtés, micro rendu. @private */
    terminerPrise(prise) {
        clearTimeout(prise.minuteur);
        if (this.prise === prise) {
            clearInterval(this.minuteurRestant);
            this.minuteurRestant = null;
            this.prise = null;
        }
        if (prise.flux && typeof prise.flux.getTracks === 'function') {
            prise.flux.getTracks().forEach(piste => { try { piste.stop(); } catch (e) { /* déjà arrêtée */ } });
        }
        this.notifier();
        this.lireSuivant(); // les messages reçus pendant l'enregistrement
    }

    /** Arrêt automatique (durée maximale atteinte) : envoi, erreurs vers `onErreur`. @private */
    arreterEtSignaler() {
        if (this.prise) this.prise.automatique = true;
        this.arreter().catch((e) => this.signalerErreur(e));
    }

    /** @private */
    signalerErreur(error) {
        const info = erreurs.decrire(error);
        this.api.config.log('Message vocal', error);
        for (const ecouteur of this.ecouteursErreur) {
            try { ecouteur(info); } catch (e) { /* un écouteur ne bloque pas le module */ }
        }
    }

    /** Message publié au groupe : annoncé, puis mis dans la file de lecture. @private */
    recevoir(message) {
        if (this.ferme) return;
        for (const ecouteur of this.ecouteursMessages) {
            try { ecouteur({ ...message }); } catch (e) { /* un écouteur ne bloque pas le module */ }
        }
        if (this.options.lecture === false || this.sonCoupe || (message.moi && !this.options.ecouterMesMessages)) return;
        this.file.push(message);
        if (this.file.length > FILE_MAX_VOIX) this.file.shift();
        this.notifier();
        this.lireSuivant();
    }

    /** Lit le prochain message de la file, sauf pendant un enregistrement, une lecture ou un blocage. @private */
    lireSuivant() {
        if (this.lecture || this.prise || this.lectureBloquee || this.file.length === 0 || this.ferme) return;
        if (!this.Audio || !this.URL || typeof this.URL.createObjectURL !== 'function') {
            this.file = []; // navigateur sans lecture audio : le jeu a reçu onMessageVocal
            this.notifier();
            return;
        }
        const message = this.file.shift();
        const lecture = { message, audio: null, adresse: null };
        this.lecture = lecture;
        this.notifier();
        const finir = () => {
            if (this.lecture !== lecture) return;
            if (lecture.adresse) this.URL.revokeObjectURL(lecture.adresse);
            this.lecture = null;
            this.notifier();
            this.lireSuivant();
        };
        lecture.finir = finir;
        this.api.sessions.lireVocal(message.url, this.partie.joueur())
            .then((fichier) => {
                if (this.lecture !== lecture) return;
                lecture.adresse = this.URL.createObjectURL(fichier);
                lecture.audio = new this.Audio(lecture.adresse);
                lecture.audio.addEventListener('ended', finir);
                lecture.audio.addEventListener('error', finir);
                return Promise.resolve(lecture.audio.play()).catch((error) => {
                    if (this.lecture !== lecture) return;
                    if (error && error.name === 'NotAllowedError') {
                        // Lecture automatique refusée (aucun geste du joueur encore) : le message reprend sa place
                        this.file.unshift(message);
                        this.lectureBloquee = true;
                    }
                    finir();
                });
            })
            .catch((error) => {
                this.api.config.log('Message vocal illisible', error); // effacé (fin de partie) ou réseau : on passe
                finir();
            });
    }

    /** Coupe la lecture en cours ; avec `remettre`, le message reprendra du début à son tour. @private */
    arreterLecture(remettre = false) {
        const lecture = this.lecture;
        if (!lecture) return;
        if (remettre) this.file.unshift(lecture.message);
        if (lecture.audio) {
            try { lecture.audio.pause(); } catch (e) { /* déjà arrêté */ }
        }
        if (lecture.adresse) this.URL.revokeObjectURL(lecture.adresse);
        this.lecture = null;
    }

    /** @private */
    viderFile() {
        this.arreterLecture();
        this.file = [];
        this.lectureBloquee = false;
    }

    /** Le joueur écrit-il dans un champ ? (la touche dédiée y garde son usage) @private */
    static saisie(cible) {
        if (!cible || typeof cible !== 'object') return false;
        const nom = (cible.tagName || '').toUpperCase();
        return nom === 'INPUT' || nom === 'TEXTAREA' || nom === 'SELECT' || cible.isContentEditable === true;
    }

    /** @private */
    static messageRaison(raison) {
        return {
            navigateur: 'Ce navigateur ne sait pas enregistrer la voix.',
            desactive: 'Les messages vocaux sont désactivés pour ce jeu.',
            'hors-partie': 'Les messages vocaux ne sont possibles que pendant la partie.',
            seul: 'Les messages vocaux demandent au moins deux joueurs.',
        }[raison] || 'Messages vocaux indisponibles.';
    }
}

export default Voix;
