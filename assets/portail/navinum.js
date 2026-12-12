// Instance partagée de la librairie @navinum/api pour les contrôleurs du portail (chargée par /build/navinum-api.js).
export const api = new window.NavinumAPI();

/** Étapes connues de la page (titre, exposition…), écrites par le serveur dans #portail-etapes. */
export function etapesDeLaPage() {
    try {
        return JSON.parse(document.getElementById('portail-etapes')?.textContent || '{}');
    } catch {
        return {};
    }
}

/**
 * Progression du joueur, chargée une seule fois par page et partagée entre contrôleurs : les contrôleurs qui se
 * connectent après le chargement la reçoivent aussi (événement `portail:progression` sur window).
 */
let progression;
export function progressionDuJoueur() {
    if (!progression) {
        // Session du joueur reprise si besoin (jeton expiré → secret d'appareil), puis sa progression
        progression = api.auth.reprendre()
            .then((joueur) => (joueur ? api.portail.progression() : null))
            .catch(() => null);
        progression.then((p) => window.dispatchEvent(new CustomEvent('portail:progression', { detail: p })));
    }
    return progression;
}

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

/** Le joueur de l'appareil a un compte (seuls les comptes voient qui se montre, #400). */
export function estUnCompte(joueur = api.auth.joueur()) {
    return Boolean(joueur && joueur.token && joueur.anonyme === false);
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
