/**
 * Entrée en partie à plusieurs (#426) : écrans communs à tous les jeux multijoueurs, pour créer une partie, la
 * rejoindre avec son code à 4 caractères ou par le lien partagé, attendre les autres et lancer.
 *
 * - logique sans affichage : {@link Entree} (et les fonctions de ce module, utilisables seules) ;
 * - rendu DOM : {@link VueEntree}, thème `nv-entree` (`/theme/navinum.css`).
 *
 * Écrans (`Entree#modele().ecran`) :
 * - `ailleurs` (#540) : le jeu est déjà ouvert pour ce joueur dans un autre onglet de ce navigateur (entrée refusée,
 *   `JEU_OUVERT_AILLEURS`, ou un autre onglet a pris la main) : « Jouer dans cet onglet » ({@link Partie#jouerIci})
 *   y prend la main, l'autre onglet affiche à son tour cet écran ;
 * - `reprise` (#540) : une partie gardée sur l'appareil n'a pas été reprise en silence (page quittée depuis plus que le
 *   délai d'inactivité, {@link Partie#repriseEnAttente}) : « Reprendre » y revient, « Nouvelle partie » la quitte
 *   proprement et mène au choix. Un coéquipier y joue encore (#842) : l'écran le dit d'abord (`coequipier`, son nom), avec les
 *   deux mêmes choix ;
 * - `choix` : « Créer une partie », « Rejoindre une partie » et, si le jeu le déclare (`x-navinum.joueurs.seul`),
 *   « Jouer seul » ; après une entrée refusée dans une autre étape (#790), « Revenir à ta partie » ramène, à côté du message,
 *   dans la partie gardée d'où venait le joueur ({@link Partie#partieGardee}) ;
 * - `rejoindre` : saisie du code (4 cases) ; refusé, il reste affiché et le premier caractère tapé en commence un nouveau (#790) ;
 * - `salle` du créateur (`createur: true`) : code, « Partager » (Web Share API, masqué si l'appareil ne l'a pas),
 *   « Copier le lien », joueurs arrivés, places, « Lancer la partie » actif à partir du minimum de joueurs ;
 *   « QR code » (#649) : à la demande, le lien d'invitation à scanner, par-dessus la salle ; pas sur une borne, dont la
 *   partie ne se rejoint pas depuis un téléphone ;
 *   Interrupteur « Partie ouverte » (#499), éteint par défaut : les visiteurs qui se montrent aux autres voient la partie
 *   dans le portail et la rejoignent sans code ; le créateur peut retirer un joueur arrivé ainsi. Réservé à un compte qui
 *   se montre : sinon « Me montrer aux autres » à la place, et rien pour un invité ou sur une borne partagée ;
 * - `salle` d'un invité : joueurs, code (sans partage : seul le créateur partage), « Quitter la partie » ;
 *   Dans les deux salles, `autreAppareil` : message si le même joueur est aussi dans la partie sur un autre appareil (#838),
 *   sinon null ; annoncé aux lecteurs d'écran, sans rien bloquer ;
 * - `inviter` (créateur connecté avec un compte) : joueurs présents sur cet interactif qui se montrent aux autres, à
 *   cocher (`mode: 'liste'`, {@link SEUIL_RECHERCHE} joueurs au plus) ou à chercher par leur pseudo, avec suggestions
 *   (`mode: 'recherche'`, au-delà) ; « Inviter » envoie les invitations nominatives ({@link Partie#inviter}) ;
 * - `invitation` : invitation reçue (fenêtre par-dessus le choix) : qui invite, dans quelle étape (#591), joueurs, temps restant, « Accepter »,
 *   « Refuser », « Ne plus me montrer disponible ». Les invitations reçues sont aussi listées sur l'écran `choix`.
 * - `null` : la partie est commencée ou finie, le jeu affiche ses propres écrans.
 * Ouvrir le lien partagé (`?nvgroupe=<code>`), ou une partie ouverte depuis le portail (`?nvouverte=<id>`, #499), fait
 * entrer directement dans la partie ({@link Entree#demarrer}).
 *
 * Dans la salle d'attente, le départ est attendu avec relecture ({@link Partie#attendre}, nom `depart`, #428) : un
 * téléphone dont le flux temps réel est muet ne reste pas dans la salle quand la partie a été lancée.
 * @module multijoueur/Entree
 */
import { annoncer } from '../accessibilite/Accessibilite.js';
import { image } from '../boutons/Boutons.js';
import { erreurs } from '../erreurs/Erreurs.js';
import { ALPHABET_CODE, CODE_INCONNU, LONGUEUR_CODE, REPRISE_PERDUE, modeleCode, nettoyerCode } from './Code.js';
import { VueEntree } from './VueEntree.js';

export { ALPHABET_CODE, LONGUEUR_CODE, nettoyerCode };

/** Message du catalogue pour `JEU_OUVERT_AILLEURS` : déjà dit par l'écran `ailleurs` (#540). */
const MESSAGE_AILLEURS = erreurs.decrire(erreurs.creer('JEU_OUVERT_AILLEURS')).message;
/** Partie fermée faute de joueurs (#609, `etat.fermee`) : le joueur revient à l'accueil et sait pourquoi. */
const MESSAGE_FERMEE = 'Ta partie s\'est arrêtée pendant ton absence. Tu peux en commencer une autre.';
/** Même joueur sur deux appareils dans la salle d'attente (#838) : information, rien n'est bloqué. */
const MESSAGE_AUTRE_APPAREIL = 'Tu es déjà dans cette partie sur un autre appareil. Pour jouer à deux, connecte-toi avec un autre compte ou en invité.';

/**
 * L'appareil propose-t-il ses applications de partage (Web Share API) ? Sinon, « Partager » est masqué et
 * « Copier le lien » reste seul.
 * @param {Navigator} [nav] - Par défaut, celui de la page
 * @returns {boolean}
 */
export function partageDisponible(nav = typeof navigator !== 'undefined' ? navigator : undefined) {
    return Boolean(nav && typeof nav.share === 'function');
}

/**
 * Copie le lien dans le presse-papiers.
 * @param {string} lien
 * @param {Navigator} [nav]
 * @returns {Promise<boolean>} false si l'appareil refuse ou ne sait pas copier
 */
export async function copierLien(lien, nav = typeof navigator !== 'undefined' ? navigator : undefined) {
    if (!lien || !nav || !nav.clipboard || typeof nav.clipboard.writeText !== 'function') return false;
    try {
        await nav.clipboard.writeText(lien);
        return true;
    } catch (e) {
        return false;
    }
}

/**
 * Partage le lien par les applications du téléphone (Web Share API), sinon le copie.
 * @param {{lien: string, titre?: string, texte?: string}} contenu
 * @param {Navigator} [nav]
 * @returns {Promise<'partage'|'annule'|'copie'|'echec'>} `annule` : le joueur a fermé la liste des applications
 */
export async function partagerLien({ lien, titre, texte }, nav = typeof navigator !== 'undefined' ? navigator : undefined) {
    if (partageDisponible(nav)) {
        try {
            await nav.share({ title: titre, text: texte, url: lien });
            return 'partage';
        } catch (e) {
            if (e && e.name === 'AbortError') return 'annule';
        }
    }
    return (await copierLien(lien, nav)) ? 'copie' : 'echec';
}

/**
 * Adresse `mailto:` d'un message déjà écrit, pour un appareil sans applications de partage (la plupart des ordinateurs) :
 * le joueur choisit lui-même le destinataire dans sa messagerie, rien ne passe par Navinum.
 * @param {{lien: string, titre?: string, texte?: string}} contenu
 * @returns {string}
 */
export function lienCourriel({ lien, titre = '', texte = '' }) {
    return `mailto:?subject=${encodeURIComponent(titre)}&body=${encodeURIComponent(`${texte}\r\n\r\n${lien}`)}`;
}

/**
 * La partie peut-elle être lancée ? À partir de `joueursMin` joueurs (humains), ou seul si le jeu le permet ; comme
 * le serveur, qui refuse sinon (`JOUEURS_INSUFFISANTS`).
 * @param {{joueurs: Array<{bot?: boolean}>, joueursMin?: number, seul?: boolean}} etat - `partie.etat()`
 * @returns {boolean}
 */
export function lancable(etat) {
    const n = (etat.joueurs || []).filter(j => !j.bot).length;
    const min = Number.isInteger(etat.joueursMin) ? etat.joueursMin : 1;
    return n >= min || (n === 1 && etat.seul === true);
}

/** Le joueur n'est dans aucune partie, ou la sienne est mise de côté pendant qu'il choisit ({@link Partie#mettreEnReserve}). @private */
const auChoix = (etat) => etat.etape === 'hors' || etat.enReserve === true;

const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? 's' : ''}`;

/** Au-delà de ce nombre de joueurs disponibles, l'écran « Inviter » passe à la recherche par pseudo (porteur, 12/12). */
export const SEUIL_RECHERCHE = 20;

/** Délai avant la recherche, le temps de finir de taper (ms). */
export const DELAI_RECHERCHE = 300;

/** Suggestions affichées au plus. */
export const SUGGESTIONS_MAX = 5;

const sansAccent = (t) => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/**
 * Découpe un pseudo autour de la recherche (début d'un mot, sans casse ni accent), pour la surligner.
 * @param {string} pseudo
 * @param {string} recherche
 * @returns {{avant: string, milieu: string, apres: string}}
 * @example
 * surligner('Léa Martin', 'mar');   // { avant: 'Léa ', milieu: 'Mar', apres: 'tin' }
 */
export function surligner(pseudo, recherche) {
    const p = sansAccent(pseudo);
    const r = sansAccent(recherche || '').trim();
    let i = -1;
    if (r) {
        const debut = new RegExp(`(^|[\\s\\-_.])${r.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).exec(p);
        if (debut) i = debut.index + debut[1].length;
    }
    // Pas trouvé, ou pseudo dont la forme sans accent n'a pas la même longueur (caractères composés) : rien à surligner
    if (i < 0 || pseudo.length !== p.length) return { avant: pseudo, milieu: '', apres: '' };
    return { avant: pseudo.slice(0, i), milieu: pseudo.slice(i, i + r.length), apres: pseudo.slice(i + r.length) };
}

/**
 * Depuis quand la partie gardée attend (#540) : « il y a 2 min », « il y a 1 h », « il y a quelques secondes ».
 * @param {number} ms
 * @returns {string}
 */
export function depuisQuand(ms) {
    const s = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
    if (s < 60) return 'il y a quelques secondes';
    if (s < 3600) return `il y a ${Math.floor(s / 60)} min`;
    return `il y a ${Math.floor(s / 3600)} h`;
}

/**
 * Temps restant d'une invitation, en toutes lettres.
 * @param {number} ms
 * @returns {string}
 * @example
 * tempsRestant(105000);   // '1 min 45'
 */
export function tempsRestant(ms) {
    const s = Math.max(0, Math.ceil(ms / 1000));
    if (s < 60) return `${s} s`;
    const m = Math.floor(s / 60);
    const reste = s % 60;
    return reste ? `${m} min ${String(reste).padStart(2, '0')}` : `${m} min`;
}

/**
 * Logique des écrans d'entrée en partie (sans affichage) : état local (écran choisi, code saisi, message), actions
 * et modèle de vue ({@link Entree#modele}) que {@link VueEntree} affiche.
 *
 * @example
 * const partie = api.multijoueur.partie();
 * const entree = api.multijoueur.entree(partie, { lancer: (p) => p.demarrer('niveau-1') });
 * entree.afficher(document.querySelector('#entree'));   // écrans communs, masqués pendant la partie
 * await entree.demarrer();                               // retour après un rechargement, ou lien partagé
 */
export class Entree {
    /**
     * @param {NavinumAPI} api
     * @param {Partie} partie - `api.multijoueur.partie()`
     * @param {Object} [options={}]
     * @param {string|function(): string} [options.nom] - Nom du joueur (par défaut, le pseudo du joueur connecté)
     * @param {string} [options.jeu] - Nom du jeu affiché (par défaut, le `libelle` du manifeste)
     * @param {boolean} [options.seul] - Proposer « Jouer seul » (par défaut, `x-navinum.joueurs.seul` du manifeste)
     * @param {Object} [options.creer] - Options de {@link Partie#creer} (ex. `{ options: { niveau: 2 } }`)
     * @param {function(Partie): Promise<*>} [options.lancer] - Appelé par « Lancer la partie » (défaut :
     *        `partie.demarrer()`) : le jeu y choisit sa variante ou son épreuve
     * @param {function(): void} [options.seulChoisi] - Appelé par « Jouer seul » : le jeu crée sa partie et la lance, ou
     *        joue sans partie
     * @param {string} [options.adresse] - Adresse de la page (lien partagé ; par défaut, celle de la page)
     * @param {string} [options.interactif] - Identifiant de l'interactif (joueurs à inviter, invitations reçues ; par
     *        défaut, l'`id` du manifeste)
     */
    constructor(api, partie, options = {}) {
        this.api = api;
        this.partie = partie;
        this.options = options;
        /** Écran choisi hors d'une partie : `choix` ou `rejoindre`. @private */
        this.ecranLocal = 'choix';
        this.code = '';
        /** Message d'erreur affiché (texte du catalogue d'erreurs). @private */
        this.erreur = null;
        /** Message de partage (« Lien copié… »). @private */
        this.message = '';
        this.copie = false;
        this.occupe = false;
        /** « Jouer seul » touché, le jeu prépare la partie (#689). @private */
        this.departSeul = false;
        this.ecouteurs = [];
        /** Attente garantie du départ en cours (salle d'attente, #428) : son `AbortController`. @private */
        this.attenteDepart = null;
        /** Invitations nominatives reçues (#426), suivies tant que les écrans sont affichés. @private */
        this.recues = [];
        this.recuesLues = false;
        /** Invitations déjà acceptées ou refusées ici (le serveur ne les annonce pas à l'invité). @private */
        this.ignorees = new Set();
        /** Invitation reçue affichée (écran `invitation`), ou null. @private */
        this.ouverte = null;
        /** Partie ouverte (#499) : accès du joueur (`ouvert`, `cache`, `invite`), null tant qu'il n'est pas lu. @private */
        this.acces = null;
        this.accesDemande = false;
        /** Interrupteur « Partie ouverte » touché, le temps de l'appel. @private */
        this.ouvertureDemandee = null;
        /** Partie ouverte refusée parce que le joueur ne se montre pas : proposée après « Me montrer aux autres ». @private */
        this.ouverteRefusee = null;
        /** Écran « Inviter des joueurs » ouvert : joueurs disponibles, recherche, sélection ; null sinon. @private */
        this.choixInviter = null;
        /** QR code du lien d'invitation (#649) : `{ code, image, ouvert }`, gardé une fois lu ; null sinon. @private */
        this.qr = null;
        // Écrans créés après la fermeture de la partie (#609, jeu rechargé en pleine partie) : le message aussi
        if (partie.etat().fermee) this.erreur = MESSAGE_FERMEE;
        this.arret = partie.onChange((etat, avant) => {
            if (etat.etape !== avant.etape) this.erreur = null;
            if (etat.etape !== 'lobby') Object.assign(this, { choixInviter: null, qr: null });
            if (etat.etape === 'hors' && avant.etape !== 'hors') Object.assign(this, { ecranLocal: 'choix', code: '', copie: false, message: '' });
            if (etat.etape === 'hors' && etat.exclu && !avant.exclu) this.erreur = 'Le créateur t\'a retiré de cette partie.';
            if (etat.fermee && !avant.fermee) this.erreur = MESSAGE_FERMEE;
            if (etat.etape !== 'hors') this.ouverteRefusee = null;
            if (etat.etape === 'lobby' && etat.autreAppareil && !avant.autreAppareil) annoncer(MESSAGE_AUTRE_APPAREIL);
            this.lireAcces(etat);
            this.attendreDepart(etat);
            this.notifier();
        });
        this.lireAcces(partie.etat());
        this.attendreDepart(partie.etat());
    }

    /**
     * Partie ouverte (#499) : le créateur peut-il l'ouvrir ? Lu une fois dans son profil, à son entrée dans la salle.
     * Profil illisible : l'interrupteur n'est pas proposé.
     * @private
     */
    lireAcces(etat) {
        if (etat.etape !== 'lobby' || !etat.leader || this.accesDemande || !this.estCompte() || !this.api.multijoueur.ouvertes) return;
        this.accesDemande = true;
        this.api.multijoueur.ouvertes.acces().then((acces) => {
            this.acces = acces;
            this.notifier();
        }, (e) => {
            this.accesDemande = false; // relu au prochain changement de la partie
            this.api.config.log('Profil illisible : « Partie ouverte » non proposé', e);
        });
    }

    /**
     * Salle d'attente : attente garantie du départ (#428). Le flux temps réel peut manquer la publication du départ
     * (téléphone en veille, flux muet) : {@link Partie#attendre} relit l'état à intervalle croissant jusqu'à ce que la
     * partie quitte la salle (commencée, ou joueur sorti). Une seule attente à la fois ; abandonnée par
     * {@link Entree#detruire}, ou par la librairie quand le joueur quitte la partie.
     * @private
     */
    attendreDepart(etat) {
        if (etat.etape !== 'lobby' || this.attenteDepart || typeof this.partie.attendre !== 'function') return;
        const controle = new AbortController();
        this.attenteDepart = controle;
        this.partie.attendre(e => e.etape !== 'lobby', { nom: 'depart', signal: controle.signal })
            .catch(() => null)
            .then(() => { if (this.attenteDepart === controle) this.attenteDepart = null; });
    }

    /** Nom du jeu affiché. @returns {string} */
    jeu() {
        const manifeste = this.api.configuration && this.api.configuration.manifest;
        return this.options.jeu || (manifeste && manifeste.libelle) || '';
    }

    /** « Jouer seul » proposé ? @returns {boolean} */
    seulPropose() {
        if (typeof this.options.seul === 'boolean') return this.options.seul;
        const manifeste = this.api.configuration && this.api.configuration.manifest;
        const joueurs = manifeste && manifeste.configSchema && manifeste.configSchema['x-navinum'] && manifeste.configSchema['x-navinum'].joueurs;
        return Boolean(joueurs && joueurs.seul === true && typeof this.options.seulChoisi === 'function');
    }

    /** Interactif de la page (option `interactif`, sinon l'identifiant du manifeste). @private */
    interactif() {
        const manifeste = this.api.configuration && this.api.configuration.manifest;
        return this.options.interactif || (manifeste && manifeste.id) || null;
    }

    /**
     * Le joueur connecté a-t-il un compte (seul un compte voit les joueurs présents et peut être invité) ? Jamais sur un
     * écran du musée (#5) : la session n'y sert qu'à jouer.
     * @private
     */
    estCompte() {
        if (this.api.poste && this.api.poste.actif) return false;
        const joueur = this.api.auth && this.api.auth.joueur ? this.api.auth.joueur() : null;
        return Boolean(joueur && joueur.token && joueur.anonyme === false);
    }

    /** Nom du joueur. @private */
    nom() {
        const n = typeof this.options.nom === 'function' ? this.options.nom() : this.options.nom;
        if (n) return n;
        const joueur = this.api.auth && this.api.auth.joueur ? this.api.auth.joueur() : null;
        return (joueur && joueur.pseudo) || '';
    }

    /**
     * Suit les changements du modèle de vue.
     * @param {function(Object): void} callback - Reçoit {@link Entree#modele}
     * @returns {function(): void} Désabonnement
     */
    onChange(callback) {
        this.ecouteurs.push(callback);
        return () => { this.ecouteurs = this.ecouteurs.filter(c => c !== callback); };
    }

    /** @private */
    notifier() {
        const modele = this.modele();
        this.ecouteurs.forEach(c => c(modele));
    }

    /**
     * Modèle de l'écran à afficher, tiré de l'état de la partie et de ce que le joueur a choisi ou saisi.
     * @returns {Object} `{ ecran: 'ailleurs'|'reprise'|'choix'|'rejoindre'|'salle'|'inviter'|'invitation'|null, ... }` (voir le module)
     */
    modele() {
        const etat = this.partie.etat();
        const base = { jeu: this.jeu(), erreur: this.erreur, occupe: this.occupe || this.departSeul };
        if (auChoix(etat)) {
            // Un seul onglet actif par joueur et par partie (#540) : le message de l'écran remplace l'erreur
            if (etat.ailleurs) return { ...base, ecran: 'ailleurs', erreur: this.erreur === MESSAGE_AILLEURS ? null : this.erreur };
            const reprise = this.ecranLocal === 'choix' ? this.partie.repriseEnAttente?.() : null;
            if (reprise) return { ...base, ecran: 'reprise', code: reprise.code, depuis: depuisQuand(reprise.depuis), coequipier: reprise.coequipier ?? null };
            if (this.ecranLocal === 'rejoindre') {
                return { ...base, ecran: 'rejoindre', ...modeleCode(this.code, Boolean(this.occupe)) };
            }
            const choix = { ...base, ecran: 'choix', seul: this.seulPropose(), sortie: this.sortie(), message: this.message, montrer: Boolean(this.ouverteRefusee), revenir: Boolean(this.partie.partieGardee?.()), invitations: this.invitationsRecues().map(i => this.vueInvitation(i)) };
            const ouverte = this.ouverte && this.invitationsRecues().find(i => i.id === this.ouverte);
            return ouverte ? { ...choix, ecran: 'invitation', invitation: this.vueInvitation(ouverte) } : choix;
        }
        if (etat.etape !== 'lobby') return { ...base, ecran: null };
        if (etat.leader && this.choixInviter) return this.modeleInviter(etat, base);

        const humains = etat.joueurs.filter(j => !j.bot);
        const presence = etat.presents.length > 0;
        const joueurs = humains.map((j, rang) => ({
            nom: j.moi ? `${j.nom} (toi)` : j.nom,
            pseudo: j.nom,
            retirable: etat.leader && !j.moi && j.ouverte === true, // arrivé sans invitation ni code (#499)
            initiale: (j.nom || '?').charAt(0).toUpperCase(),
            rang,
            moi: j.moi,
            etat: j.leader ? 'Crée la partie' : (presence && !j.moi && !etat.presents.includes(j.nom) ? 'Connexion…' : (j.ouverte ? 'Par les parties ouvertes' : 'Dans la partie')),
        }));
        // Invités qui n'ont pas encore répondu (#426) : leur place est réservée
        const invitations = (etat.invitations || []).filter(i => i.expire > Date.now());
        invitations.forEach((i, n) => joueurs.push({ nom: i.pseudo, initiale: (i.pseudo || '?').charAt(0).toUpperCase(), rang: humains.length + n, moi: false, invite: true, etat: 'Invité · attend sa réponse' }));
        const hote = humains.find(j => j.leader);
        const salle = {
            ...base, ecran: 'salle', createur: etat.leader, code: etat.code, joueurs,
            compte: Number.isInteger(etat.joueursMax) ? `${humains.length} / ${etat.joueursMax}` : String(humains.length),
            placesLibres: Number.isInteger(etat.places) ? etat.places : null,
            hote: hote ? hote.nom : '',
            autreAppareil: etat.autreAppareil ? MESSAGE_AUTRE_APPAREIL : null, // information seulement (#838)
        };
        if (!etat.leader) return salle;
        const ok = lancable(etat);
        const manque = Math.max(0, (etat.joueursMin || 1) - humains.length);
        const annulees = invitations.length === 0 ? ''
            : (invitations.length === 1 ? ` · l'invitation de ${invitations[0].pseudo} sera annulée` : ` · ${invitations.length} invitations seront annulées`);
        const seuls = humains.length === 1 ? 'Tu joueras seul' : `${pluriel(humains.length, 'joueur')} dans la partie`;
        return {
            ...salle, ouverte: this.modeleOuverte(etat), partage: partageDisponible(), courriel: this.courriel(), copie: this.copie, message: this.message,
            qrPropose: this.qrPropose(), qr: this.qr && this.qr.ouvert ? { image: this.qr.image } : null,
            peutLancer: ok && !this.occupe,
            aideLancer: ok ? `${seuls}${annulees}.${etat.ouverte ? ' Au lancement, la partie quitte la liste du portail.' : ''}` : `Encore ${pluriel(manque, 'joueur')} pour lancer.`,
            // Inviter des joueurs présents (#426) : réservé à un compte (la présence ne montre les joueurs qu'aux comptes)
            inviter: this.estCompte() && (salle.placesLibres === null || salle.placesLibres > 0),
        };
    }

    /**
     * Interrupteur « Partie ouverte » de la salle du créateur (#499) : `{ active, texte, etat }`, `{ cache: true, texte }`
     * pour un compte qui ne se montre pas, null pour un invité, sur une borne, ou tant que le profil n'est pas lu.
     * @private
     */
    modeleOuverte(etat) {
        if (this.acces === 'cache') return { cache: true, texte: 'Pour ouvrir ta partie aux autres visiteurs, montre-toi : les visiteurs connectés verront ton pseudo et ton avatar.' };
        if (this.acces !== 'ouvert') return null;
        const active = this.ouvertureDemandee ?? etat.ouverte;
        const libres = etat.places === null ? '' : ` · ${etat.places > 1 ? `${etat.places} places libres` : `${etat.places} place libre`}`;
        return {
            active,
            texte: 'Les visiteurs qui se montrent la voient dans le portail et peuvent la rejoindre.',
            etat: !etat.ouverte || !active ? '' : (etat.places === 0 ? 'Complète : elle n\'est plus affichée' : `Affichée dans le portail${libres}`),
        };
    }

    /** Interrupteur « Partie ouverte » (créateur, #499). @param {boolean} ouverte @returns {Promise<void>} */
    async ouvrir(ouverte) {
        if (this.occupe) return this.notifier(); // l'interrupteur touché revient à l'état connu
        this.ouvertureDemandee = ouverte;
        await this.agir(async () => {
            try {
                await this.partie.regler({ ouverte });
            } catch (e) {
                if (erreurs.est(e, 'PROFIL_CACHE')) this.acces = 'cache'; // case décochée depuis, dans le profil
                throw e;
            } finally {
                this.ouvertureDemandee = null;
            }
        });
        return undefined;
    }

    /** « Me montrer aux autres » (#499) : enregistré dans le profil ; l'interrupteur apparaît, éteint. @returns {Promise<void>} */
    seMontrer() {
        return this.agir(async () => {
            await this.api.multijoueur.ouvertes.seMontrer();
            this.acces = 'ouvert';
        });
    }

    /**
     * « Me montrer aux autres et rejoindre » (écran `choix`, #499) : après une arrivée par `?nvouverte=` refusée parce que
     * le compte ne se montrait pas.
     * @returns {Promise<void>}
     */
    seMontrerEtRejoindre() {
        const id = this.ouverteRefusee;
        if (!id) return Promise.resolve();
        return this.agir(async () => {
            await this.api.multijoueur.ouvertes.seMontrer();
            this.acces = 'ouvert';
            this.ouverteRefusee = null;
            await this.partie.rejoindreOuverte(id, this.nom());
        });
    }

    /** Retire un joueur arrivé par les parties ouvertes (créateur, #499) : il ne peut pas revenir. @param {string} pseudo @returns {Promise<void>} */
    retirerJoueur(pseudo) {
        return this.agir(() => this.partie.exclure(pseudo));
    }

    /** Invitations reçues encore valables, sans celles déjà traitées ici. @private */
    invitationsRecues() {
        const maintenant = Date.now();
        return this.recues.filter(i => i.expire > maintenant && !this.ignorees.has(i.id));
    }

    /** Invitation reçue, mise en forme pour l'affichage. @private */
    vueInvitation(i) {
        const n = i.joueurs.length;
        const jeu = !i.interactif || i.interactif === this.interactif() ? this.jeu() : '';
        return {
            id: i.id,
            de: i.de || 'Un joueur',
            initiale: (i.de || '?').charAt(0).toUpperCase(),
            jeu,
            etape: i.etape && i.etape !== jeu ? i.etape : '', // étape de la partie (#591), ex. « Bordeaux vers 1880 »
            detail: `${pluriel(n, 'joueur')}${i.joueursMax ? ` sur ${i.joueursMax}` : ''} · pas encore lancée`,
            initiales: i.joueurs.slice(0, 6).map(j => (j || '?').charAt(0).toUpperCase()),
            restant: `L'invitation expire dans ${tempsRestant(i.expire - Date.now())}`,
            expireDans: tempsRestant(i.expire - Date.now()),
        };
    }

    /** Modèle de l'écran « Inviter des joueurs » (écrans 4 et 5 de la maquette). @private */
    modeleInviter(etat, base) {
        const c = this.choixInviter;
        const dedans = new Set(etat.joueurs.filter(j => !j.bot).map(j => sansAccent(j.nom)));
        const invites = new Set((etat.invitations || []).filter(i => i.expire > Date.now()).map(i => sansAccent(i.pseudo)));
        const places = Number.isInteger(etat.places) ? etat.places : Infinity;
        const n = c.choisis.size;
        const plein = n >= places;
        const etatDe = (j) => {
            if (dedans.has(sansAccent(j.pseudo))) return { fixe: true, etat: 'Déjà dans ta partie' };
            if (invites.has(sansAccent(j.pseudo))) return { fixe: true, etat: 'Invité · attend sa réponse' };
            if (j.enPartie) return { fixe: false, occupe: true, etat: 'Joue une autre partie' };
            return { fixe: false, etat: 'Disponible' };
        };
        const mode = c.total > SEUIL_RECHERCHE ? 'recherche' : 'liste';
        const libres = places === Infinity ? '' : ` · ${places > 1 ? `${places} places libres` : `${places} place libre`}${plein ? ' (complet)' : ''}`;
        const commun = {
            ...base, ecran: 'inviter', mode, chargement: c.chargement, total: c.total, n,
            compte: `${n > 1 ? `${n} sélectionnés` : `${n} sélectionné`}${libres}`,
            placesTexte: places === Infinity ? '' : (places > 1 ? `${places} places libres` : `${places} place libre`),
            libelle: n === 0 ? 'Choisis des joueurs' : (n === 1 ? 'Inviter 1 joueur' : `Inviter ${n} joueurs`),
            peutInviter: n > 0 && !this.occupe,
        };
        if (mode === 'liste') {
            return {
                ...commun,
                intro: c.chargement ? 'Recherche des joueurs présents…'
                    : (c.total === 0 ? 'Aucun joueur présent ne se montre disponible pour le moment. Les joueurs choisissent de se montrer dans leur profil.'
                        : `${c.total > 1 ? `${c.total} joueurs présents ont choisi` : '1 joueur présent a choisi'} de se montrer disponible${c.total > 1 ? 's' : ''}. Chacun recevra ton invitation et pourra l'accepter ou la refuser.`),
                joueurs: c.joueurs.map((j, rang) => {
                    const e = etatDe(j);
                    const coche = e.fixe || c.choisis.has(j.cle);
                    return { cle: j.cle, pseudo: j.pseudo, initiale: (j.pseudo || '?').charAt(0).toUpperCase(), rang, etat: e.etat, coche, inactif: e.fixe || (!coche && (e.occupe || plein)) };
                }),
            };
        }
        return {
            ...commun,
            intro: `${c.total} joueurs disponibles : cherche-les par leur pseudo.`,
            texte: c.texte,
            suggestions: c.suggestions.slice(0, SUGGESTIONS_MAX).map((j, rang) => {
                const e = etatDe(j);
                const choisi = c.choisis.has(j.cle);
                return {
                    cle: j.cle, pseudo: j.pseudo, initiale: (j.pseudo || '?').charAt(0).toUpperCase(), rang, ...surligner(j.pseudo, c.texte),
                    note: e.fixe || e.occupe ? e.etat : (choisi ? 'Sélectionné' : ''), inactif: e.fixe || e.occupe || choisi || plein,
                };
            }),
            aucune: Boolean(c.texte.trim()) && !c.recherche && c.suggestions.length === 0,
            choisis: [...c.choisis.values()].map((j, rang) => ({ cle: j.cle, pseudo: j.pseudo, initiale: (j.pseudo || '?').charAt(0).toUpperCase(), rang })),
        };
    }

    /**
     * Suit les invitations nominatives reçues (#426) : la liste de l'écran `choix` ; une invitation qui arrive pendant
     * le choix s'ouvre (écran `invitation`). Appelé par {@link Entree#afficher}.
     */
    suivreInvitations() {
        if (this.arretInvitations || !this.api.multijoueur || !this.api.multijoueur.invitations) return;
        this.arretInvitations = this.api.multijoueur.invitations.suivre({ interactif: this.interactif() || undefined }, (liste) => {
            const nouvelles = this.recuesLues ? liste.filter(i => !this.recues.some(r => r.id === i.id) && !this.ignorees.has(i.id)) : [];
            this.recues = liste;
            this.recuesLues = true;
            if (!this.ouverte && nouvelles.length && auChoix(this.partie.etat())) this.ouverte = nouvelles[0].id;
            this.cadencer();
            this.notifier();
        });
    }

    /** Décompte de l'invitation ouverte, chaque seconde ; arrêté quand elle se ferme. @private */
    cadencer() {
        const ouverte = Boolean(this.ouverte && this.invitationsRecues().some(i => i.id === this.ouverte));
        if (!ouverte) this.ouverte = null;
        if (ouverte && !this.horloge) {
            this.horloge = setInterval(() => {
                this.cadencer();
                this.notifier();
            }, 1000);
        }
        if (!ouverte && this.horloge) {
            clearInterval(this.horloge);
            this.horloge = null;
        }
    }

    /** « Voir » une invitation reçue. @param {string} id */
    voirInvitation(id) {
        this.ouverte = id;
        this.erreur = null;
        this.cadencer();
        this.notifier();
    }

    /** Ferme l'invitation sans y répondre (elle reste dans la liste jusqu'à son expiration). */
    fermerInvitation() {
        this.ouverte = null;
        this.cadencer();
        this.notifier();
    }

    /** @private */
    traitee(id) {
        this.ignorees.add(id);
        if (this.ouverte === id) this.ouverte = null;
        this.cadencer();
    }

    /** « Accepter » : le joueur entre dans la partie. @param {string} id @returns {Promise<void>} */
    accepterInvitation(id) {
        return this.agir(async () => {
            try {
                await this.partie.accepterInvitation(id, this.nom());
                this.traitee(id);
            } catch (e) {
                if (erreurs.decrire(e).code === 'INVITATION_INTROUVABLE') this.traitee(id);
                throw e;
            }
        });
    }

    /** « Refuser » : la place est libérée. @param {string} id @returns {Promise<void>} */
    refuserInvitation(id) {
        return this.agir(async () => {
            this.traitee(id);
            await this.api.multijoueur.invitations.refuser(id).catch((e) => {
                if (erreurs.decrire(e).code !== 'INVITATION_INTROUVABLE') throw e;
            });
        });
    }

    /**
     * « Ne plus me montrer disponible » : refuse l'invitation et décoche « Me montrer aux autres visiteurs » du profil.
     * @param {string} id
     * @returns {Promise<void>}
     */
    plusDisponible(id) {
        return this.agir(async () => {
            this.traitee(id);
            await this.api.multijoueur.invitations.refuser(id).catch(() => {});
            const joueur = this.api.auth.joueur();
            await this.api.visiteurs.modifierProfil(joueur.token, { montrerAuxAutres: false });
            this.message = 'Tu n\'apparais plus dans la liste des joueurs disponibles.';
        });
    }

    /** « Inviter des joueurs présents » (créateur) : écran des joueurs disponibles. @returns {Promise<void>} */
    async ouvrirInviter() {
        const choix = { chargement: true, total: 0, joueurs: [], texte: '', suggestions: [], recherche: false, choisis: new Map() };
        this.choixInviter = choix;
        this.erreur = null;
        this.message = '';
        this.notifier();
        try {
            const r = await this.api.presence.visibles({ interactif: this.interactif() || undefined });
            if (this.choixInviter !== choix) return;
            Object.assign(choix, { total: r.total, joueurs: r.joueurs.filter(j => j && j.cle) });
        } catch (e) {
            this.erreur = erreurs.decrire(e).message;
        } finally {
            choix.chargement = false;
            this.notifier();
        }
    }

    /** Retour de l'écran « Inviter » à la salle. */
    fermerInviter() {
        clearTimeout(this.minuteurRecherche);
        this.choixInviter = null;
        this.erreur = null;
        this.notifier();
    }

    /** Coche ou décoche un joueur (liste). @param {string} cle */
    basculer(cle) {
        const c = this.choixInviter;
        if (!c) return;
        if (c.choisis.has(cle)) c.choisis.delete(cle);
        else {
            const j = c.joueurs.find(x => x.cle === cle);
            if (j) c.choisis.set(cle, { cle, pseudo: j.pseudo });
        }
        this.notifier();
    }

    /** Pseudo tapé (recherche) : suggestions après {@link DELAI_RECHERCHE} ms. @param {string} texte */
    chercher(texte) {
        const c = this.choixInviter;
        if (!c || texte === c.texte) return;
        c.texte = texte;
        clearTimeout(this.minuteurRecherche);
        if (!texte.trim()) {
            Object.assign(c, { suggestions: [], recherche: false });
            this.notifier();
            return;
        }
        c.recherche = true;
        this.notifier();
        this.minuteurRecherche = setTimeout(async () => {
            try {
                const r = await this.api.presence.visibles({ interactif: this.interactif() || undefined, recherche: texte.trim() });
                if (this.choixInviter !== c || c.texte !== texte) return;
                c.suggestions = r.joueurs.filter(j => j && j.cle);
                this.erreur = null;
            } catch (e) {
                this.erreur = erreurs.decrire(e).message;
            }
            c.recherche = false;
            this.notifier();
        }, DELAI_RECHERCHE);
    }

    /** Choisit une suggestion (recherche). @param {string} cle */
    choisir(cle) {
        const c = this.choixInviter;
        const j = c && c.suggestions.find(x => x.cle === cle);
        if (!j) return;
        c.choisis.set(cle, { cle, pseudo: j.pseudo });
        Object.assign(c, { texte: '', suggestions: [], recherche: false });
        this.notifier();
    }

    /** Retire un joueur de la sélection. @param {string} cle */
    retirerChoix(cle) {
        if (!this.choixInviter) return;
        this.choixInviter.choisis.delete(cle);
        this.notifier();
    }

    /** « Inviter N joueurs » : envoie les invitations, retour à la salle. @returns {Promise<void>} */
    envoyerInvitations() {
        const c = this.choixInviter;
        if (!c || c.choisis.size === 0) return Promise.resolve();
        return this.agir(async () => {
            const r = await this.partie.inviter([...c.choisis.keys()]);
            this.choixInviter = null;
            const envoyees = r.invites > 1 ? `${r.invites} invitations envoyées` : 'Invitation envoyée';
            this.message = r.indisponibles ? `${envoyees} ; ${pluriel(r.indisponibles, 'joueur')} n'${r.indisponibles > 1 ? 'étaient' : 'était'} plus disponible${r.indisponibles > 1 ? 's' : ''}.` : `${envoyees}.`;
        });
    }

    /** Action en cours : bouton occupé, erreur du catalogue affichée en cas d'échec. @private */
    async agir(action) {
        if (this.occupe) return undefined;
        this.occupe = true;
        this.erreur = null;
        this.notifier();
        try {
            return await action();
        } catch (e) {
            this.erreur = erreurs.decrire(e).message;
            return undefined;
        } finally {
            this.occupe = false;
            this.notifier();
        }
    }

    /** « Créer une partie » : le joueur en est le créateur, il reçoit un code. @returns {Promise<void>} */
    creer() {
        return this.agir(() => this.partie.creer(this.nom(), this.options.creer || {}));
    }

    /**
     * « Reprendre » (écran `reprise`, #540) et « Revenir à ta partie » (écran `choix`, #790) : revient dans la partie gardée, même après le délai d'inactivité. Partie
     * finie entre-temps ou délai de retour passé : retour au choix, avec un message.
     * @returns {Promise<void>}
     */
    reprendre() {
        return this.agir(async () => {
            const etat = await this.partie.reprendre({ forcer: true });
            const refus = etat ? null : this.partie.refusEntree();
            if (refus) throw refus.erreur; // partie d'une étape inaccessible (#591)
            if (!etat) throw erreurs.creer('SESSION_INTROUVABLE', REPRISE_PERDUE);
        });
    }

    /**
     * « Jouer dans cet onglet » (écran `ailleurs`, #540) : prend la main sur la partie jouée dans l'autre onglet, qui se
     * retire ({@link Partie#jouerIci}). Sans partie à reprendre : écran du choix.
     * @returns {Promise<void>}
     */
    jouerIci() {
        return this.agir(() => this.partie.jouerIci());
    }

    /**
     * « Nouvelle partie » (écran `reprise`, #540) : quitte proprement la partie gardée ({@link Partie#abandonnerReprise})
     * et mène au choix « Jouer à plusieurs ». Si un coéquipier y joue encore (#842), le premier appel ne fait que prévenir
     * (`modele().coequipier`) ; le second la quitte.
     * @returns {Promise<void>}
     */
    nouvellePartie() {
        const prevenu = Boolean(this.partie.repriseEnAttente?.()?.coequipier);
        return this.agir(async () => { await this.partie.abandonnerReprise({ prevenir: !prevenu }); });
    }

    /** « Rejoindre une partie » : écran de saisie du code, vide. */
    choisirRejoindre() {
        this.code = '';
        this.ecranLocal = 'rejoindre';
        this.erreur = null;
        this.notifier();
    }

    /** « Jouer seul » (si le jeu le propose) : le bouton se montre en cours avant que le jeu travaille. @returns {Promise<void>} */
    async jouerSeul() {
        if (typeof this.options.seulChoisi !== 'function' || this.occupe || this.departSeul) return;
        this.departSeul = true;
        this.notifier();
        try {
            await image();
            await this.options.seulChoisi();
        } finally {
            this.departSeul = false;
            this.notifier();
        }
    }

    /** Retour de la saisie du code au choix. */
    retour() {
        this.ecranLocal = 'choix';
        this.erreur = null;
        this.notifier();
    }

    /**
     * Code saisi (remis en forme par {@link nettoyerCode}).
     * @param {string} saisi
     */
    saisir(saisi) {
        const code = nettoyerCode(saisi);
        if (code === this.code) return;
        this.code = code;
        this.erreur = null;
        this.notifier();
    }

    /** « Rejoindre » : entre dans la partie du code saisi. @returns {Promise<void>} */
    rejoindre() {
        if (this.code.length !== LONGUEUR_CODE) return Promise.resolve();
        return this.agir(async () => {
            try {
                await this.partie.rejoindreParCode(this.code, this.nom());
            } catch (e) {
                if (erreurs.decrire(e).code === 'SESSION_INTROUVABLE') throw erreurs.creer('SESSION_INTROUVABLE', CODE_INCONNU);
                throw e;
            }
        });
    }

    /**
     * Au démarrage, une fois le joueur connecté : retour dans la partie gardée sur l'appareil après un rechargement
     * ({@link Partie#reprendre}, #480 : salle d'attente du créateur comprise, avec le même code), sinon entrée directe
     * par le lien partagé (`?nvgroupe=<code>`). Ni l'un ni l'autre : rien. Code inconnu : écran de saisie, avec le code
     * et l'erreur. Partie ouverte (`?nvouverte=<id>`, #499) : entrée directe aussi, avant toute partie gardée ; refus dit
     * sur l'écran du choix, avec « Me montrer aux autres et rejoindre » si c'en est la raison.
     * @returns {Promise<boolean>} vrai si le joueur est entré dans une partie
     */
    async demarrer() {
        if (this.partie.etat().etape !== 'hors') return false;
        if (typeof this.partie.reprendre === 'function') {
            try {
                await this.partie.reprendre();
            } catch (e) {
                this.api.config.log('Retour dans la partie impossible', e); // réseau : l'accueil reste proposé
            }
            if (this.partie.etat().etape !== 'hors') return true;
        }
        // Page conduite dans l'étape de la partie (#591), mais l'entrée a été refusée entre-temps : dit sur l'écran du choix
        const refus = typeof this.partie.refusEntree === 'function' ? this.partie.refusEntree() : null;
        if (refus) {
            this.erreur = refus.message;
            if (refus.ouverte && refus.code === 'PROFIL_CACHE') this.refuserOuverte(refus.ouverte);
            this.notifier();
        }
        const code = nettoyerCode(this.api.multijoueur.codeInvitation(this.options.adresse) || '');
        if (!code) return false;
        this.code = code;
        this.ecranLocal = 'rejoindre';
        await this.rejoindre();
        return this.partie.etat().etape !== 'hors';
    }

    /** Arrivée dans une partie ouverte sans se montrer aux autres (#499) : dit pourquoi, et quoi faire. @private */
    refuserOuverte(id) {
        if (this.estCompte()) this.ouverteRefusee = id;
        this.erreur = this.estCompte()
            ? 'Pour rejoindre une partie ouverte, montre-toi aux autres : les visiteurs connectés verront ton pseudo et ton avatar.'
            : 'Les parties ouvertes sont réservées aux visiteurs qui ont un compte et se montrent aux autres. Demande son code au créateur de la partie.';
    }

    /** Lien à partager (sans le jeton de lancement). @returns {string|null} */
    lien() {
        return this.partie.lienInvitation(this.options.adresse);
    }

    /** « Partager » : applications du téléphone, sinon copie du lien. @returns {Promise<void>} */
    async partager() {
        this.afficherPartage(await partagerLien(this.invitation()));
    }

    /** Message d'invitation. @private */
    invitation() {
        const jeu = this.jeu();
        return { lien: this.lien(), titre: jeu, texte: `Rejoins ma partie${jeu ? ` de ${jeu}` : ''} (code ${this.partie.etat().code})` };
    }

    /** « Envoyer par e-mail » : à la place de « Partager » s'il manque, jamais sur une borne ni un écran du musée. @private */
    courriel() {
        return partageDisponible() || this.appareilPartage() || !this.lien() ? null : lienCourriel(this.invitation());
    }

    /** « Copier le lien ». @returns {Promise<void>} */
    async copier() {
        this.afficherPartage((await copierLien(this.lien())) ? 'copie' : 'echec');
    }

    /** Borne (exposition sur place) : un téléphone n'entre pas dans sa partie, le QR code mènerait à un refus. @private */
    qrPropose() {
        return !(this.api.contexte && this.api.contexte.config && this.api.contexte.config.modeBorne === true);
    }

    /** « QR code » (créateur, #649) : montre le lien d'invitation à scanner. @returns {Promise<void>} */
    async ouvrirQr() {
        const { code } = this.partie.etat();
        if (!this.qr || this.qr.code !== code) {
            const lu = await this.agir(async () => {
                try {
                    return await this.partie.qrInvitation();
                } catch (e) {
                    this.api.config.log('QR code illisible', e);
                    throw erreurs.creer('INCONNU', `QR code indisponible : donne le code ${code} à voix haute.`);
                }
            });
            // Partie quittée ou lancée pendant l'appel : rien à montrer
            const etat = this.partie.etat();
            if (!lu || etat.etape !== 'lobby' || etat.code !== code) return;
            this.qr = { code, image: lu.image };
        }
        this.qr.ouvert = true;
        this.notifier();
    }

    /** Ferme le QR code. */
    fermerQr() {
        if (this.qr) this.qr.ouvert = false;
        this.notifier();
    }

    /** @private */
    afficherPartage(resultat) {
        const code = this.partie.etat().code;
        this.copie = resultat === 'copie';
        this.message = {
            partage: 'Lien envoyé.',
            annule: '',
            copie: 'Lien copié : colle-le dans un message.',
            echec: `Copie impossible : donne le code ${code} à voix haute.`,
        }[resultat];
        this.notifier();
    }

    /** « Lancer la partie » (créateur, à partir du minimum de joueurs). @returns {Promise<void>} */
    lancer() {
        if (!lancable(this.partie.etat())) return Promise.resolve();
        return this.agir(() => (this.options.lancer ? this.options.lancer(this.partie) : this.partie.demarrer()));
    }

    /** « Quitter la partie » : retour au choix. @returns {Promise<void>} */
    quitter() {
        return this.agir(() => this.partie.quitter());
    }

    /** Borne ou écran du musée : ni lien personnel, ni retour au portail. @private */
    appareilPartage() {
        return this.api.auth.memoriser === false || this.api.poste.actif;
    }

    /**
     * Texte du bouton qui ramène au portail depuis l'entrée (0.100.0) : « Autres jeux », ou « Retour à l'accueil » sans exposition ;
     * null sur une borne ou un écran du musée (pas de bouton).
     * @returns {string|null}
     */
    sortie() {
        return this.appareilPartage() ? null : this.api.bandeau.libelleRetour();
    }

    /**
     * Quitte la partie éventuelle, sauf si elle est en réserve : elle se reprendra (attendu 2 s au plus : jamais bloquant sur un réseau lent), puis retour au portail. À appeler aussi
     * depuis un écran du jeu ouvert par « Jouer seul » (choix du niveau…) : la salle d'attente n'y a pas de sens.
     * @returns {Promise<void>}
     *
     * @example
     * const texte = entree.sortie();
     * bouton.textContent = texte ?? 'Retour';
     * bouton.onclick = () => (texte ? entree.versPortail() : partie.quitter());
     */
    async versPortail() {
        if (!auChoix(this.partie.etat())) {
            await Promise.race([Promise.resolve().then(() => this.partie.quitter()).catch(() => {}), new Promise(r => setTimeout(r, 2000))]);
        }
        return this.api.bandeau.retourPortail();
    }

    /**
     * Affiche les écrans dans `element` ({@link VueEntree}) ; ils se masquent pendant la partie.
     * @param {HTMLElement} element
     * @returns {function(): void} Retire l'affichage
     */
    afficher(element) {
        this.departSeul = false; // retour à l'accueil : le jeu a fini, même si sa promesse n'a pas abouti
        this.suivreInvitations();
        const vue = new VueEntree(element, this);
        return () => vue.detruire();
    }

    /** Cesse de suivre la partie. */
    detruire() {
        if (this.arret) this.arret();
        if (this.attenteDepart) this.attenteDepart.abort();
        this.attenteDepart = null;
        if (this.arretInvitations) this.arretInvitations();
        this.arretInvitations = null;
        clearInterval(this.horloge);
        clearTimeout(this.minuteurRecherche);
        this.horloge = null;
        this.ecouteurs = [];
    }
}

/**
 * Fonctions du module, sans instance (`NavinumAPI.Entree.outils`) : remise en forme du code, partage et copie du lien,
 * partie lançable.
 */
Entree.outils = Object.freeze({ nettoyerCode, partagerLien, lienCourriel, partageDisponible, copierLien, lancable, surligner, tempsRestant, depuisQuand, ALPHABET_CODE, LONGUEUR_CODE, SEUIL_RECHERCHE });

export default Entree;
