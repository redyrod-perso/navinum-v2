import { erreurs } from '../erreurs/Erreurs.js';
import { ModeInvite } from '../auth/ModeInvite.js';

/**
 * Scène d'une exposition ou d'une étape (#597) : ce que le portail dessine, déjà choisi par le serveur.
 * @typedef {Object} ScenePortail
 * @property {'scene'|'interactif'|'image'|'neutre'} origine - Composée dans Navinum, livrée par l'interactif, image seule
 *   posée au sol, ou rien de tout cela (`sol` null et `objets` vide)
 * @property {?{image: string, cadrage: ?{x: number, y: number, largeur: number, hauteur: number}}} sol - Image posée au
 *   sol (adresse absolue) ; cadrage en pourcentage de l'image, null : image entière
 * @property {'plat'|'globe'} forme
 * @property {?string} couleur - `#rrggbb`, null : couleur du thème
 * @property {Array<{image: string, taille: number, animation: 'aucune'|'flotte'|'balance'|'tourne'|'brille'|'traverse'}>} objets
 *   5 au plus ; taille de 0,25 à 2
 */

/**
 * Image d'une fiche, adresse absolue.
 * @typedef {{adresse: string, texteAlternatif: string}} ImageDeFiche
 */

/**
 * Fiche d'un jeu (#705) : son affiche, puis les étapes d'un chemin, déjà choisies par le serveur entre les réglages du musée et
 * le jeu. Texte simple.
 * @typedef {Object} FichePortail
 * @property {?string} sousTitre
 * @property {?string} duree - En mots (« De 15 à 45 min »)
 * @property {?string} texte - null : montrer `interactif.synopsis` et `interactif.description`
 * @property {?ImageDeFiche} image - null : montrer celle du jeu
 * @property {Array<{titre: string, texte: ?string, image: ?ImageDeFiche, verrou: ({cle: string, texte: string}|undefined)}>} etapes - 4 au
 *   plus. `verrou` (#706) : étape qui s'ouvre après un niveau de difficulté ; à montrer tant que `progression().niveauxFinis` n'a pas sa `cle`
 * @property {?{titre: string, texte: ?string, image: ?ImageDeFiche}} arrivee
 */

/**
 * @typedef {Object} Progression
 * @property {number} totalXp
 * @property {Array<{typologie: string, points: number}>} xpParTypologie - XP par typologie, du plus grand au plus petit (#150)
 * @property {{numero: number, xpNiveau: number, xpSuivant: ?number, pourcentage: number}} niveau
 * @property {number} medailles - Nombre de médailles obtenues
 * @property {number} etapesJouees - Nombre d'étapes jouées (terminées ou en cours)
 * @property {Object<string, {etat: 'termine'|'en_cours', meilleurScore: ?number, parties: number, fini: boolean, derniereFois: string}>} etapes
 *   État par identifiant d'étape ; `fini` : le jeu, ou un de ses niveaux ou missions, a été fini au moins une fois (0.120.0, #818)
 * @property {?{etape: string, depuis: string, score: ?number}} reprendre - Partie en cours la plus récente (7 jours)
 * @property {string[]} niveauxFinis - `verrou.cle` des étapes de fiche ouvertes pour ce joueur (#706)
 * @property {{xp: number, medailles: Array<{libelle: string, description: ?string, image: ?string}>}} [gains] - Ce que la
 *   partie demandée (`lancement`) a rapporté à ce joueur ; absent sans elle
 */

/**
 * Médaille d'un joueur, obtenue ou à gagner (#603).
 * @typedef {Object} MedailleDuJoueur
 * @property {string} libelle
 * @property {?string} description
 * @property {?string} image - Adresse absolue
 * @property {?string} condition - Façon de la gagner, en clair
 * @property {?string} interactif - Nom de l'interactif qui la donne ; null : aucun en particulier
 * @property {?string} exposition - Nom de son exposition ; null : aucune en particulier
 * @property {boolean} obtenue
 * @property {?string} obtenueLe - Date ISO 8601 de la dernière fois ; null si elle reste à gagner
 */

/**
 * Module portail (#88) : ce dont a besoin une page d'accueil de musée — catalogue, lancement des étapes avec le
 * joueur connecté, progression. Sans HTML ni design.
 *
 * @class
 */
export class Portail {
    /**
     * @param {NavinumAPI} api
     */
    constructor(api) {
        this.api = api;
    }

    /**
     * Expositions, parcours et étapes à afficher, déjà dans l'ordre du portail (`ordre`, puis date de début, puis nom).
     * Chaque exposition et chaque étape porte sa `scene` ({@link ScenePortail}). Une exposition porte aussi son `mode`,
     * `en_ligne` ou `sur_place` (#313), `ordre` (null : aucun), `question` et `reponse` (#598) : une petite surprise à montrer avant elle, texte simple, les deux
     * remplies ou les deux null ; `affichage`, `chemin` ou `carte`, et `fondCarte` (#874), `bientot` (prochain lieu annoncé, `{ nom, latitude, longitude, phrase, repere }`, ou null). Un parcours porte sa place sur la carte, `latitude` et `longitude`,
     * sa `phrase` et son `repere`, null si vides. Une étape porte `joueurs` `{ min, max, seul }` (#602) : joueurs d'une partie, `seul` si l'on
     * peut y jouer seul ; null si ni l'interactif ni la configuration de l'étape ne le disent. Son `image` (#650) est celle à
     * montrer : `{ adresse, texteAlternatif, origine }`, `origine` valant `etape` (la sienne) ou `interactif` (celle du jeu) ;
     * null sans image. Sa `fiche` ({@link FichePortail}, #705) : textes et images de son affiche et de son chemin.
     * @returns {Promise<Array<Object>>} les expositions
     *
     * @example
     * const expositions = await api.portail.catalogue();
     */
    async catalogue() {
        return (await this.api.portails.catalogue()).expositions || [];
    }

    /**
     * Lance une étape : la partie est rattachée au joueur connecté (s'il y en a un), puis renvoie l'adresse de
     * l'interactif à ouvrir.
     *
     * @param {string} etapeId
     * @param {Object} [options]
     * @param {string} [options.exposition] - Identifiant de l'exposition affichée (#611) : le retour au portail y ramène. Un
     *   parcours peut être dans plusieurs expositions. Sans elle, ou si elle est terminée ou ne contient pas cette étape,
     *   le serveur prend la première exposition ouverte du parcours
     * @returns {Promise<string>} adresse de l'interactif (avec `?nv=`)
     *
     * @example
     * location.href = await api.portail.lancer(etape.id, { exposition: exposition.id });
     */
    async lancer(etapeId, { exposition } = {}) {
        const joueur = this.api.auth.joueur();
        const token = joueur && joueur.token ? joueur.token : undefined;
        try {
            return (await this.api.portails.lancer(etapeId, token, exposition)).url;
        } catch (error) {
            // Jeton expiré : lancer sans joueur plutôt que bloquer (l'interactif proposera la connexion)
            if (token && erreurs.est(error, 'NON_IDENTIFIE')) {
                return (await this.api.portails.lancer(etapeId, undefined, exposition)).url;
            }
            throw error;
        }
    }

    /**
     * Retour vers un interactif hébergé (#173, #681) : un lancement neuf lui remet le joueur connecté. Rend null sans joueur, ou si
     * l'interactif n'est pas hébergé par Navinum.
     * @param {string} interactifId - Identifiant de l'interactif
     * @param {Object} [options]
     * @param {string} [options.depuis] - Adresse où le joueur avait ouvert l'interactif : ses paramètres et son ancre sont gardés
     *   (invitation `?nvgroupe=`, partie ouverte `?nvouverte=`, 0.88.0), sauf `?nv=`, remplacé
     * @param {string} [options.lancement] - Jeton du lancement d'où vient le joueur, dont l'étape et l'exposition sont reprises ;
     *   par défaut, le `?nv=` de `depuis` (0.108.0)
     * @returns {Promise<{url: string, etape: ?string}|null>} l'adresse avec son `?nv=`, et l'étape reprise (null : aucune)
     * @interne Réservé au portail (retour de la connexion vers un interactif).
     */
    async relancerInteractif(interactifId, { depuis, lancement } = {}) {
        const joueur = this.api.auth.joueur();
        if (!joueur || !joueur.token) return null;
        try {
            const origine = depuis ? new URL(depuis, globalThis.window?.location?.href) : null;
            const { url, etape = null } = await this.api.portails.lancerInteractif(interactifId, joueur.token, lancement ?? origine?.searchParams.get('nv') ?? undefined);
            if (!origine) return { url, etape };
            const adresse = new URL(url);
            for (const [cle, valeur] of origine.searchParams) if (!adresse.searchParams.has(cle)) adresse.searchParams.set(cle, valeur);
            adresse.hash = origine.hash;
            return { url: adresse.href, etape };
        } catch (error) {
            if (erreurs.est(error, 'NON_IDENTIFIE') || erreurs.est(error, 'INTROUVABLE')) return null;
            throw error;
        }
    }

    /**
     * Comme {@link Portail#relancerInteractif}, l'adresse seule.
     * @param {string} interactifId - Identifiant de l'interactif
     * @param {Object} [options]
     * @returns {Promise<string|null>}
     * @interne Réservé au portail et au fonctionnement de Navinum.
     */
    async lancerInteractif(interactifId, options) {
        return (await this.relancerInteractif(interactifId, options))?.url ?? null;
    }

    /**
     * Progression du joueur connecté, ou null sans joueur (ou si son jeton a expiré : la session doit d'abord être
     * reprise, voir `api.auth`).
     * @param {Object} [options]
     * @param {string} [options.lancement] - Jeton de lancement (`?nv=`) d'une partie dont on revient (#602) : la réponse porte
     *   aussi ses `gains`, ce qu'elle a rapporté à ce joueur
     * @returns {Promise<Progression|null>}
     *
     * @example
     * const p = await api.portail.progression();
     * jauge.style.width = p ? p.niveau.pourcentage + '%' : '0';
     */
    async progression({ lancement } = {}) {
        const joueur = this.api.auth.joueur();
        // Jeton expiré (joueur conservé sur l'appareil, session pas encore reprise) : pas de requête vouée au 401 ;
        // la reprise de la session notifie `api.auth.onChange`, et l'appelant relit alors la progression
        if (!joueur || !joueur.token || ModeInvite.expire(joueur)) return null;
        try {
            return await this.api.portails.progression(joueur.token, lancement);
        } catch (error) {
            if (erreurs.est(error, 'NON_IDENTIFIE')) return null;
            throw error;
        }
    }

    /**
     * Médailles du joueur connecté (#603) : celles qu'il a, la plus récente d'abord, puis celles qu'il peut encore gagner dans
     * les expositions ouvertes. Pour les médailles du seul interactif en cours, voir `api.gamification.medailles()`.
     * @returns {Promise<Array<MedailleDuJoueur>|null>} null sans joueur connecté
     *
     * @example
     * const aGagner = (await api.portail.medailles() ?? []).filter((m) => !m.obtenue);
     */
    async medailles() {
        const joueur = this.api.auth.joueur();
        if (!joueur || !joueur.token || ModeInvite.expire(joueur)) return null; // comme progression()
        try {
            return (await this.api.portails.medailles(joueur.token)).medailles || [];
        } catch (error) {
            if (erreurs.est(error, 'NON_IDENTIFIE')) return null;
            throw error;
        }
    }

    /**
     * Le portail peut-il proposer de composer l'avatar d'après une photo (#405) ? `disponible` : le service d'analyse
     * est configuré sur ce Navinum ; `autorise` : le joueur connecté peut envoyer une photo (false : moins de 15 ans
     * d'après sa date de naissance ; null : pas de joueur, ou âge inconnu du serveur à demander). Sans service ou sans
     * autorisation, reste le mode « couleurs seulement » ({@link module:avatar/Avatar.mesurerCouleurs}), sans envoi.
     * Ne lève pas : en cas d'échec, `{ disponible: false, autorise: null }`.
     * @returns {Promise<{disponible: boolean, autorise: ?boolean}>}
     *
     * @example
     * const { disponible, autorise } = await api.portail.analysePortrait();
     */
    async analysePortrait() {
        const joueur = this.api.auth.joueur();
        const token = joueur && joueur.token && !ModeInvite.expire(joueur) ? joueur.token : undefined;
        try {
            const etat = await this.api.portails.analysePortrait(token);
            return { disponible: etat.disponible === true, autorise: typeof etat.autorise === 'boolean' ? etat.autorise : null };
        } catch {
            return { disponible: false, autorise: null };
        }
    }

    /**
     * Envoie un portrait cadré pour composer l'avatar (#405) et rend les réglages proposés par le serveur (formes, et
     * couleurs en secours), à fusionner avec les couleurs mesurées par {@link module:avatar/Avatar.reglagesDepuisPhoto}.
     * La photo n'est ni gardée ni journalisée par Navinum. À n'appeler qu'après le consentement du joueur.
     * @param {string} image - JPEG ou WebP en base64 ou en adresse `data:` (512 px suffisent, 700 Ko au plus)
     * @param {{consentement: boolean}} options - `consentement: true` obligatoire (sinon `VALIDATION`, sans envoi)
     * @returns {Promise<Object>} proposition, ex. `{ coupe: 'boucles', accessoire: 'lunettes', peau: 'brune' }`
     * @throws {NavinumAPIError} `NON_IDENTIFIE`, `VALIDATION`, `NON_AUTORISE` (moins de 15 ans),
     *         `TROP_DE_TENTATIVES` (5 par jour), `SERVEUR` (service désactivé ou en échec)
     *
     * @example
     * const proposition = await api.portail.analyserPortrait(canvas.toDataURL('image/jpeg', 0.85), { consentement: true });
     */
    async analyserPortrait(image, { consentement } = {}) {
        if (consentement !== true) throw erreurs.creer('VALIDATION', 'Accepte l\'utilisation de ta photo pour composer ton avatar.');
        const joueur = await this.api.auth.reprendre();
        if (!joueur) throw erreurs.creer('NON_IDENTIFIE', 'Connecte-toi pour composer ton avatar.');
        const reponse = await this.api.portails.analyserPortrait(joueur.token, { image, consentement: true });
        return reponse && typeof reponse.proposition === 'object' && reponse.proposition ? reponse.proposition : {};
    }
}

export default Portail;
