import { VueBandeau } from './VueBandeau.js';

/**
 * Notification affichée dans le bandeau.
 * @typedef {Object} NotificationBandeau
 * @property {string} texte - Message (court)
 * @property {('info'|'succes'|'recompense'|'alerte')} [type='info']
 * @property {string} [icone] - Caractère ou emoji affiché devant le texte
 * @property {number} [duree] - Durée d'affichage en ms (3 500 par défaut)
 */

/**
 * Médaille célébrée par le bandeau (animation « Nouvelle médaille »).
 * @typedef {Object} MedailleCelebree
 * @property {string} libelle
 * @property {string|null} description
 * @property {string|null} image - Adresse absolue de l'illustration, ou null (icône par défaut)
 */

/**
 * Bouton d'action d'un jeu dans le bandeau (#212).
 * @typedef {Object} ActionBandeau
 * @property {string} id - Identifiant (unique dans le jeu)
 * @property {string} libelle - Libellé lu par les lecteurs d'écran et affiché au survol
 * @property {string} [icone] - Caractère affiché (ex. '⏸', '🔇') ; à défaut, l'initiale du libellé
 * @property {boolean} [actif] - Pour une bascule (son, pause) : état actuel (`aria-pressed`)
 * @property {boolean} [desactive] - Bouton grisé
 * @property {function(): void} onClick - Appelé au toucher
 */

/** Durée d'une célébration de médaille, en ms. */
export const DUREE_CELEBRATION = 3600;

/** Durée d'appui pour revenir au portail (confirmation par appui maintenu), en ms. */
export const DUREE_MAINTIEN_PORTAIL = 1500;

/**
 * État affiché par le bandeau.
 * @typedef {Object} EtatBandeau
 * @property {string|null} pseudo - Joueur connecté
 * @property {number|null} score - Score de la partie en cours (null hors partie)
 * @property {number} medailles - Médailles obtenues (toutes parties)
 * @property {number|null} totalXp - XP total du joueur
 * @property {Array<{typologie: string, points: number}>} xp - XP par typologie, du plus grand au plus petit
 * @property {boolean} replie - Bandeau replié en languette à gauche
 * @property {NotificationBandeau|null} notification - Notification affichée en ce moment
 * @property {Array<('score'|'xp'|'medailles')>} animer - Valeurs qui viennent de changer (à animer)
 * @property {{score: number, xp: number}} gains - Ce qui vient d'être gagné à ce rendu (« +N » qui s'envole), 0 sinon
 * @property {MedailleCelebree|null} celebration - Nouvelle médaille célébrée en ce moment
 * @property {boolean} deconnexion - « Ce n'est pas moi » en cours
 * @property {boolean} portail - Bouton « retour au portail » affiché
 * @property {boolean} depart - Retour au portail en cours
 * @property {boolean} pleinEcranPossible - Bouton plein écran affiché (l'appareil le permet)
 * @property {boolean} pleinEcranActif - La page est en plein écran
 * @property {Array<ActionBandeau>} actions - Boutons d'action du jeu (son, pause…)
 * @property {boolean} menuOuvert - Menu du joueur ouvert (« Ce n'est pas moi »)
 */

const DUREE_NOTIFICATION = 3500;
/** Notifications en attente au plus (les plus anciennes sont abandonnées au-delà). */
const FILE_MAX = 5;

/**
 * Bandeau Navinum (#150) : bande fixe en haut de l'interactif avec le pseudo du joueur, le score de la partie, l'XP
 * (total et par typologie) et les médailles, mis à jour en direct, et une file de notifications brèves (gains, autres
 * joueurs du groupe : arrivée, départ, point marqué, élément trouvé, fin de partie ; un bot y porte la marque « bot »,
 * annoncé au départ par « Pinceau (bot) joue avec vous »). Rétractable vers la gauche.
 *
 * Animations communes à tous les jeux : score et XP qui défilent jusqu'à leur nouvelle valeur avec un « +N » qui
 * s'envole, et **célébration de chaque nouvelle médaille** (une à la fois). Le score d'un jeu solo s'affiche avec
 * {@link Bandeau#score}. Animations réduites si le visiteur le demande (`prefers-reduced-motion`).
 *
 * Toute la logique est ici ; le rendu est délégué à {@link VueBandeau} (DOM, sans framework, thème `nv-*`), ce qui
 * le rend utilisable avec React comme en HTML pur. Sources : `api.auth` (joueur), `api.portail.progression()` (XP,
 * médailles), `api.gamification.onGains()` (gains en direct), les parties `api.multijoueur` (suivies
 * automatiquement dès leur création, via le canal privé temps réel de la partie).
 *
 * @class
 * @example
 * api.bandeau.afficher();                       // une fois la configuration chargée (sauf `bandeau: false`)
 * api.bandeau.notifier({ texte: 'Bonus débloqué', type: 'recompense', icone: '★' });
 * api.bandeau.score(1250);                      // jeu solo : score de la partie, animé s'il augmente
 * api.bandeau.afficher({ avantPortail: () => api.memoire.ecrire(etat) }); // avant le retour au portail
 * api.bandeau.masquer();                        // interactif plein écran, borne…
 */
export class Bandeau {
    /**
     * @param {NavinumAPI} api
     * @param {Object} [options]
     * @param {function(Object): {rendre: function(EtatBandeau): void, detruire: function(): void}} [options.vue] -
     *        Fabrique du rendu (tests, rendu personnalisé) ; par défaut {@link VueBandeau}
     */
    constructor(api, options = {}) {
        this.api = api;
        this.fabriqueVue = options.vue || (opts => new VueBandeau(opts));
        this.vue = null;
        this.arrets = [];
        this.parties = new Map();
        this.file = [];
        this.minuteur = null;
        this.courant = { actions: [], menuOuvert: false, portail: true, depart: false, pleinEcranPossible: false, pleinEcranActif: false, pseudo: null, score: null, medailles: 0, totalXp: null, xp: [], replie: false, notification: null, animer: [], gains: { score: 0, xp: 0 }, celebration: null, deconnexion: false };
        this.celebrations = [];
        this.minuteurCelebration = null;
        this.apresPasMoi = null;
        this.avantPortail = null;
        this.naviguer = options.naviguer || (url => { if (globalThis.location) globalThis.location.assign(url); });
    }

    /** Le bandeau est-il affiché ? @returns {boolean} */
    actif() {
        return this.vue !== null;
    }

    /** État affiché (copie). @returns {EtatBandeau} */
    etat() {
        return { ...this.courant, actions: this.courant.actions.map(({ onClick, ...a }) => ({ ...a })), xp: this.courant.xp.map(x => ({ ...x })), animer: [...this.courant.animer], gains: { ...this.courant.gains } };
    }

    /**
     * Affiche le bandeau (idempotent) : charge le thème si besoin, lit le joueur et sa progression, puis suit les gains
     * et les parties. Jamais bloquant : sans joueur ni réseau, le bandeau s'affiche avec ce qu'il sait.
     *
     * @param {Object} [options]
     * @param {Document} [options.document] - Document (tests, iframe)
     * @param {boolean} [options.replie=false] - Commencer replié
     * @param {function(): void} [options.apresPasMoi] - Après « Ce n'est pas moi » (joueur déconnecté) : par défaut
     *        l'interactif est rechargé, ce qui le fait repartir de zéro (pseudo à saisir en borne, connexion sinon)
     * @param {boolean} [options.portail=true] - Bouton « retour au portail » (maintenir 1,5 s pour confirmer)
     * @param {boolean} [options.pleinEcran=true] - Bouton plein écran (masqué si l'appareil ne le permet pas)
     * @param {function(): (void|Promise<void>)} [options.avantPortail] - Appelé avant le retour au portail (enregistrer
     *        la mémoire du joueur…) ; attendu 2 s au plus
     * @returns {Bandeau}
     */
    afficher(options = {}) {
        if (this.vue) return this;
        this.apresPasMoi = typeof options.apresPasMoi === 'function' ? options.apresPasMoi : null;
        this.avantPortail = typeof options.avantPortail === 'function' ? options.avantPortail : null;
        this.courant.portail = options.portail !== false;
        const pleinEcran = this.api.pleinEcran;
        this.courant.pleinEcranPossible = options.pleinEcran !== false && Boolean(pleinEcran && pleinEcran.possible());
        this.courant.pleinEcranActif = Boolean(pleinEcran && pleinEcran.actif());
        const doc = options.document || globalThis.document;
        // Thème (styles `nv-bandeau`) : chargé s'il ne l'est pas encore, sans l'activer ni changer de variante
        if (this.api.theme && doc && doc.querySelector && !doc.querySelector('link[data-navinum-theme], link[href$="theme/navinum.css"]')) {
            const sable = doc.documentElement && doc.documentElement.getAttribute('data-nv-theme') === 'sable';
            this.api.theme.appliquer({ activer: false, document: doc, variante: sable ? 'sable' : 'nuit' });
        }
        this.courant.replie = Boolean(options.replie);
        this.vue = this.fabriqueVue({
            document: doc,
            basculer: () => this.basculer(),
            pasMoi: () => this.pasMoi(),
            portail: () => this.retourPortail(),
            pleinEcran: () => this.basculerPleinEcran(),
            action: (id) => this.declencherAction(id),
            menu: (ouvert) => this.menuJoueur(ouvert),
            indicePortail: () => this.notifier({ texte: 'Maintenez pour revenir au portail', icone: '⌂', duree: 2500 }),
            dureeMaintien: DUREE_MAINTIEN_PORTAIL,
        });

        this.majJoueur(this.api.auth.joueur());
        this.arrets.push(this.api.auth.onChange(joueur => this.majJoueur(joueur)));
        this.arrets.push(this.api.gamification.onGains(gains => this.recevoirGains(gains)));
        if (pleinEcran) this.arrets.push(pleinEcran.onChange(actif => this.changer({ pleinEcranActif: actif })));
        this.parties.forEach((_, partie) => this.brancherPartie(partie));
        this.rendre();
        return this;
    }

    /** Retire le bandeau de la page et arrête tous les suivis. */
    masquer() {
        this.arrets.splice(0).forEach(arret => { try { arret(); } catch (e) { /* déjà arrêté */ } });
        this.parties.forEach((arret, partie) => { if (arret) arret(); this.parties.set(partie, null); });
        if (this.minuteur) clearTimeout(this.minuteur);
        if (this.minuteurCelebration) clearTimeout(this.minuteurCelebration);
        this.minuteur = null;
        this.minuteurCelebration = null;
        this.file = [];
        this.celebrations = [];
        this.courant.notification = null;
        this.courant.celebration = null;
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
        this.changer({ deconnexion: true, menuOuvert: false });
        const parties = [...this.parties.keys()].filter(p => p.etat().etape !== 'hors');
        await Promise.all(parties.map(p => Promise.resolve().then(() => p.quitter()).catch(() => {})));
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
     * Adresse du portail où revenir : la page de l'exposition du lancement (`?nv=`), sinon l'accueil du portail.
     * @returns {string}
     */
    urlPortail() {
        const base = String(this.api.config.baseURL || '').replace(/\/+$/, '');
        const exposition = this.api.contexte && this.api.contexte.exposition;
        return exposition && /^[0-9a-f-]{36}$/i.test(String(exposition.id))
            ? `${base}/expositions/${exposition.id}`
            : `${base}/`;
    }

    /**
     * Retour au portail, une fois confirmé (bouton maintenu {@link DUREE_MAINTIEN_PORTAIL} ms) : prévient le jeu
     * (`avantPortail`, attendu 2 s au plus, jamais bloquant), puis ouvre {@link Bandeau#urlPortail}.
     * @returns {Promise<void>}
     */
    async retourPortail() {
        if (this.courant.depart) return;
        this.changer({ depart: true });
        if (this.avantPortail) {
            try {
                await Promise.race([Promise.resolve().then(() => this.avantPortail()), new Promise(r => setTimeout(r, 2000))]);
            } catch (error) {
                this.api.config.log('Bandeau : avantPortail en erreur', error);
            }
        }
        this.naviguer(this.urlPortail());
    }

    /**
     * Met la page en plein écran, ou en sort (bouton du bandeau, #197).
     * @returns {Promise<void>}
     */
    async basculerPleinEcran() {
        if (!this.api.pleinEcran || !this.courant.pleinEcranPossible) return;
        const actif = await this.api.pleinEcran.basculer();
        this.changer({ pleinEcranActif: actif });
    }

    /**
     * Place les boutons d'action du jeu dans le bandeau (#212) : son, pause… Remplace la liste précédente ; `[]` les
     * retire (fin de partie, retour à l'accueil). Commun à tous les jeux : le bandeau les affiche, le jeu garde la main
     * sur ce qu'ils font.
     *
     * @param {Array<ActionBandeau>} liste
     * @example
     * api.bandeau.actions([
     *     { id: 'pause', icone: '⏸', libelle: 'Pause', onClick: () => basculerPause() },
     *     { id: 'son', icone: '🔇', libelle: 'Son', actif: false, onClick: () => basculerSon() },
     * ]);
     */
    actions(liste) {
        const actions = (Array.isArray(liste) ? liste : [])
            .filter(a => a && a.id && a.libelle)
            .map(a => ({ id: String(a.id), libelle: String(a.libelle), icone: a.icone ? String(a.icone) : '', actif: typeof a.actif === 'boolean' ? a.actif : undefined, desactive: Boolean(a.desactive), onClick: typeof a.onClick === 'function' ? a.onClick : null }));
        this.changer({ actions });
    }

    /**
     * Met à jour une action déjà placée (état d'une bascule, icône, libellé…), sans toucher aux autres.
     * @param {string} id
     * @param {Partial<ActionBandeau>} changements
     * @example
     * api.bandeau.majAction('son', { actif: true, icone: '🔊' });
     */
    majAction(id, changements = {}) {
        const actions = this.courant.actions.map(a => (a.id === id ? { ...a, ...changements, id: a.id } : a));
        this.changer({ actions });
    }

    /** @private */
    declencherAction(id) {
        const action = this.courant.actions.find(a => a.id === id);
        if (!action || action.desactive || !action.onClick) return;
        try {
            action.onClick();
        } catch (error) {
            this.api.config.log(`Bandeau : action « ${id} » en erreur`, error);
        }
    }

    /**
     * Ouvre ou ferme le menu du joueur (icône du joueur : « Ce n'est pas moi »).
     * @param {boolean} [ouvert] - sans argument : bascule
     */
    menuJoueur(ouvert) {
        const valeur = typeof ouvert === 'boolean' ? ouvert : !this.courant.menuOuvert;
        if (valeur !== this.courant.menuOuvert) this.changer({ menuOuvert: valeur });
    }

    /** Replie le bandeau en languette (à gauche, ou à droite en paysage sur téléphone). */
    replier() { this.changer({ replie: true }); }

    /** Déplie le bandeau. */
    deplier() { this.changer({ replie: false }); }

    /** Replie ou déplie. */
    basculer() { this.changer({ replie: !this.courant.replie }); }

    /**
     * Affiche le score de la partie d'un jeu **solo** (les parties `api.multijoueur` sont suivies d'elles-mêmes) :
     * s'il augmente, il défile jusqu'à sa nouvelle valeur avec un « +N » qui s'envole. `null` le retire.
     *
     * @param {number|null} valeur
     * @example
     * api.bandeau.score(etat.score);
     */
    score(valeur) {
        const nouveau = typeof valeur === 'number' && Number.isFinite(valeur) ? valeur : null;
        const avant = this.courant.score;
        const ecart = nouveau !== null && avant !== null ? nouveau - avant : 0;
        this.changer({ score: nouveau }, ecart > 0 ? ['score'] : [], { score: ecart > 0 ? ecart : 0, xp: 0 });
    }

    /**
     * Ajoute une notification à la file (affichées l'une après l'autre, sans masquer le jeu). Canal générique : pour
     * l'interactif comme pour Navinum.
     *
     * @param {NotificationBandeau} notification
     */
    notifier(notification) {
        if (!notification || !notification.texte) return;
        this.file.push({ type: 'info', duree: DUREE_NOTIFICATION, ...notification });
        if (this.file.length > FILE_MAX) this.file.splice(0, this.file.length - FILE_MAX);
        if (!this.minuteur) this.suivante();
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
        if (this.vue) this.brancherPartie(partie);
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
        this.changer({ pseudo: joueur ? joueur.pseudo || null : null });
        if (!joueur || !this.api.portail) return;
        Promise.resolve(this.api.portail.progression())
            .then(p => {
                if (!p || !this.vue) return;
                this.changer({ totalXp: p.totalXp ?? null, medailles: p.medailles || 0, xp: Array.isArray(p.xpParTypologie) ? p.xpParTypologie : [] });
            })
            .catch(error => this.api.config.log('Bandeau : progression indisponible', error));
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
        }, animer, { score: 0, xp: gagne });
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
     * Partie suivie : score du joueur, et notifications de ce que font les autres (un bot, #332 : « Nom (bot) »).
     * @private
     */
    recevoirPartie(etat, avant) {
        if (etat.etape === 'hors') {
            this.changer({ score: null });
            return;
        }
        const ecart = avant.etape !== 'hors' ? etat.score - (avant.score || 0) : 0;
        this.changer({ score: etat.score }, ecart > 0 ? ['score'] : [], { score: ecart > 0 ? ecart : 0, xp: 0 });
        if (avant.etape === 'hors') return;

        const autres = (liste) => new Map(liste.filter(j => !j.moi).map(j => [j.nom, j]));
        const maintenant = autres(etat.joueurs);
        const precedents = autres(avant.joueurs);
        // Un bot (#332) porte toujours la marque « bot » : on ne le prend pas pour un visiteur
        const nom = (j, libelle) => (j && j.bot ? `${libelle} (bot)` : libelle);
        maintenant.forEach((j, libelle) => {
            if (j.bot && !(precedents.get(libelle) || {}).bot) this.notifier({ texte: `${nom(j, libelle)} joue avec vous`, icone: '🤖' });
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
            const texte = etat.victoire ? 'Vous avez gagné !' : (etat.gagnant ? `${nom(maintenant.get(etat.gagnant), etat.gagnant)} gagne la partie` : 'Partie terminée');
            this.notifier({ texte, type: etat.victoire ? 'succes' : 'info', icone: etat.victoire ? '🏆' : '🏁' });
        }
    }

    /** @private */
    suivante() {
        const notification = this.file.shift() || null;
        this.minuteur = null;
        this.changer({ notification });
        if (notification) {
            this.minuteur = setTimeout(() => this.suivante(), notification.duree);
        }
    }

    /** @private */
    changer(valeurs, animer = [], gains = { score: 0, xp: 0 }) {
        this.courant = { ...this.courant, ...valeurs, animer, gains };
        this.rendre();
    }

    /** @private */
    rendre() {
        if (!this.vue) return;
        try {
            this.vue.rendre(this.etat());
        } catch (error) {
            this.api.config.log('Bandeau : rendu impossible', error);
        }
    }
}

export default Bandeau;
