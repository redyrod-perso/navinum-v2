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
