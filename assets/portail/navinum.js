import { noterOuvert, noterPartie, partieAttendue, partieDeRetour } from './retour.js';

/*
 * Profil ouvert depuis un jeu (#542, /profil/jeu, `data-origine-jeu` sur <body>) : le joueur est celui de
 * l'interactif, qui l'envoie par postMessage (voir joueurDuJeu), et non celui conservé sur le portail. Il est gardé
 * en mémoire seulement : rien n'est écrit dans le stockage du portail.
 */
const ORIGINE_JEU = document.body?.dataset.origineJeu || '';
const memoireDuJeu = new Map();
const stockageDuJeu = {
    getItem: (cle) => memoireDuJeu.get(cle) ?? null,
    setItem: (cle, valeur) => { memoireDuJeu.set(cle, String(valeur)); },
    removeItem: (cle) => { memoireDuJeu.delete(cle); },
};

/**
 * Page ouverte sur un écran du musée (#5, `data-poste` sur <body>, posé par le serveur) : la session du joueur est tenue par le
 * serveur, rien de lui n'est écrit dans le navigateur.
 */
export const SUR_POSTE = document.body?.dataset.poste !== undefined;

/** Aperçu dans l'admin (#819, `data-apercu` sur <body>) : ni joueur, ni partie, ni rendez-vous. */
export const EN_APERCU = document.body?.dataset.apercu !== undefined;

// Instance partagée de la librairie @navinum/api pour les contrôleurs du portail (chargée par /build/navinum-api.js).
export const api = ORIGINE_JEU || EN_APERCU ? new window.NavinumAPI({ storage: stockageDuJeu }) : new window.NavinumAPI({ poste: SUR_POSTE });
// Qui joue ? Attendu avant les contrôleurs, qui lisent le joueur en arrivant ; sans réponse, l'écran est montré libre
if (SUR_POSTE) await api.poste.demarrer();

/**
 * Réglages du portail (#504, `App\Portail\Reglages`), écrits par le serveur dans `data-reglages` de <body> : `mode`
 * (`sur_place` ou `en_ligne`), celui de l'exposition sur sa page (#313), sinon celui du portail, et `presence`, les phrases
 * du musée par mode puis par lieu (voir presence.js).
 */
export const reglages = JSON.parse(document.body?.dataset.reglages || '{}');

/** Phrases de présence d'un mode : celui de la page, ou celui d'une exposition dont parle une page commune (#313). */
export const textesPresence = (mode = reglages.mode) => reglages.presence?.[mode];

/** Le jeu qui encadre la page sait-il demander un pseudo sur place (#677) ? Connu après {@link joueurDuJeu}. */
export let jeuDemandePseudo = false;

/** Champs du joueur acceptés du jeu (ceux que la librairie conserve d'un joueur, sans rien d'autre). */
const CHAMPS_JOUEUR = ['id', 'pseudo', 'token', 'expiresAt', 'appareil', 'anonyme', 'mode', 'avatar', 'avatarReglages'];

/**
 * Page ouverte depuis un jeu (#542) : demande son joueur à l'interactif qui l'encadre (`navinum:profil-pret`) et
 * attend sa réponse (`navinum:profil-joueur`, `{ joueur }`), venue de la fenêtre parente et de l'origine des
 * interactifs seulement. Rend le joueur (gardé en mémoire), ou null sans réponse valable dans le délai.
 * @param {number} [delai] - ms
 * @returns {Promise<Object|null>}
 */
export function joueurDuJeu(delai = 5000) {
    if (!ORIGINE_JEU || window.parent === window) return Promise.resolve(null);
    return new Promise((resoudre) => {
        const fin = (joueur) => {
            window.removeEventListener('message', recevoir);
            clearTimeout(minuteur);
            resoudre(joueur);
        };
        const recevoir = (event) => {
            if (event.source !== window.parent || event.origin !== ORIGINE_JEU) return;
            if (event.data?.type !== 'navinum:profil-joueur') return;
            const recu = event.data.joueur;
            jeuDemandePseudo = event.data.pseudo === true;
            if (!recu || typeof recu.token !== 'string' || !recu.token || typeof recu.pseudo !== 'string') return fin(null);
            const joueur = Object.fromEntries(CHAMPS_JOUEUR.filter((c) => recu[c] !== undefined).map((c) => [c, recu[c]]));
            stockageDuJeu.setItem('navinum.visiteur', JSON.stringify(joueur));
            fin(joueur);
        };
        const minuteur = setTimeout(() => fin(null), delai);
        window.addEventListener('message', recevoir);
        window.parent.postMessage({ type: 'navinum:profil-pret' }, ORIGINE_JEU);
    });
}

/** Prévient le jeu que le profil a changé (`navinum:profil-modifie`), pour qu'il redessine pseudo et avatar. */
export function profilModifiePourLeJeu(profil) {
    if (!ORIGINE_JEU || window.parent === window) return;
    const { pseudo, avatar, avatarReglages } = profil || {};
    window.parent.postMessage({ type: 'navinum:profil-modifie', profil: { pseudo, avatar, avatarReglages } }, ORIGINE_JEU);
}

/**
 * Demande au jeu qui encadre la page de quitter le profil pour « pseudo » (son panneau), « connexion » ou « creer » (#677) : l'écran
 * de connexion s'ouvre à la place du jeu, qui a d'abord gardé la progression, jamais dans la popin. Faux hors d'un jeu.
 */
export function demanderCompteAuJeu(action) {
    if (!ORIGINE_JEU || window.parent === window) return false;
    window.parent.postMessage({ type: 'navinum:profil-compte', action }, ORIGINE_JEU);
    return true;
}

/** Étapes connues de la page (titre, exposition…), écrites par le serveur dans #portail-etapes. */
export function etapesDeLaPage() {
    try {
        return JSON.parse(document.getElementById('portail-etapes')?.textContent || '{}');
    } catch {
        return {};
    }
}

/** Progression du joueur, chargée une seule fois par page et partagée entre contrôleurs. */
let progression;
export function progressionDuJoueur() {
    if (!progression) {
        // Session du joueur reprise si besoin (jeton expiré → secret d'appareil), puis sa progression
        const lancement = partieDeRetour()?.lancement || undefined; // retour d'une partie (#602) : avec ses gains
        progression = api.auth.reprendre()
            .then((joueur) => (joueur ? api.portail.progression({ lancement }) : null))
            .catch(() => null);
    }
    return progression;
}

/**
 * Lance un jeu avec le joueur de l'appareil, et note la partie : au retour, la page de son exposition montre ses gains (#602).
 * @param {string} etape - identifiant de l'étape
 * @param {{exposition?: string, nouvelle?: boolean, ouverte?: ?string}} [options] - `exposition` : celle que voit le visiteur,
 *   où le jeu le ramènera (#611, un parcours peut être dans plusieurs) ; `nouvelle` : le jeu quitte la partie gardée au lieu de la
 *   reprendre (#540) ; `ouverte` : partie ouverte où le jeu fait entrer le joueur (#499), `?nvouverte=` de l'adresse
 */
export async function ouvrirJeu(etape, { exposition, nouvelle = false, ouverte = null } = {}) {
    const adresse = new URL(await api.portail.lancer(etape, { exposition }), window.location.href);
    noterOuvert(api.presence.constructor.repere(adresse.searchParams.get('nv')));
    // Écran du musée : le jeu seulement, sans le jeton de la partie d'un joueur
    noterPartie(etape, SUR_POSTE ? null : adresse.searchParams.get('nv'));
    if (nouvelle) adresse.searchParams.set('nvnouvelle', '1');
    if (ouverte) {
        adresse.searchParams.set('nvouverte', ouverte);
        // Demande transmise une seule fois : au retour du jeu, la page propose de nouveau « Reprendre » ou « Jouer »
        const ici = new URL(window.location.href);
        ici.searchParams.delete('nvouverte');
        window.history.replaceState(window.history.state, '', ici);
    }
    window.location.assign(adresse);
}

// Page ressortie du cache du navigateur au retour d'un jeu : relue, sinon elle montrerait la progression d'avant la partie
window.addEventListener('pageshow', ({ persisted }) => {
    // Écran du musée : le joueur a pu changer entre-temps
    if (persisted && (SUR_POSTE || partieAttendue())) window.location.reload();
});

/**
 * Présence « En ce moment » (#400), partagée entre contrôleurs : nombres (tous) et visiteurs qui se montrent (comptes
 * connectés), tenus par portail--presence. Chaque mise à jour est annoncée par l'événement `portail:presence` sur window.
 */
let presence = { nombres: null, visibles: null };
export function etatPresence() {
    return presence;
}
export function publierPresence(maj) {
    presence = { ...presence, ...maj };
    window.dispatchEvent(new CustomEvent('portail:presence', { detail: presence }));
}

/** Le joueur est connecté à son compte (seuls les comptes voient qui se montre, #400) ; un badge n'ouvre pas le compte (#5). */
export function estUnCompte(joueur = api.auth.joueur()) {
    return Boolean(joueur && joueur.token && joueur.anonyme === false && joueur.portee !== 'jeu');
}

/**
 * Pastille d'un visiteur : avatar dessiné (#404), sinon avatar de la galerie, sinon l'initiale du pseudo. Décorative
 * (le pseudo est écrit à côté).
 */
export function pastille(joueur, classe = 'portail-pastille') {
    const el = document.createElement('span');
    el.className = classe;
    el.setAttribute('aria-hidden', 'true');
    if (joueur.avatarReglages) {
        el.innerHTML = window.NavinumAPI.avatar.dessinerAvatar(joueur.avatarReglages);
    } else if (joueur.avatar) {
        const image = document.createElement('img');
        image.src = `/theme/avatars/${joueur.avatar}.svg`;
        image.alt = '';
        el.append(image);
    } else {
        el.textContent = (joueur.pseudo || '?').charAt(0).toUpperCase();
    }
    return el;
}

/** La même pour la partie d'un rendez-vous où personne n'est arrivé (#501) : une horloge. */
export function pastilleHorloge() {
    const el = document.createElement('span');
    el.className = 'portail-pastille portail-pastille--horloge';
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML = '<svg viewBox="0 0 24 24" width="26" height="26"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>';
    return el;
}

/** Contrôleur qui dessine la page d'une exposition : en chemin (#601) ou en carte (#876) ; null s'il n'est pas encore là. */
export const pageDExposition = (application, element) => ['portail--exposition', 'portail--carte'].map((nom) => application.getControllerForElementAndIdentifier(element, nom)).find(Boolean) ?? null;
