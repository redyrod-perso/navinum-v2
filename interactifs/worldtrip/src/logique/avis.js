/*
 * Avis à l'écran (#685), sans DOM (testé par `npm test`) : de courtes cartes (monument découvert, médaille, objet…) montrées une à la
 * fois, dans l'ordre, sans bloquer le jeu. Affichage : src/ecrans/avis.js. L'annonce aux lecteurs d'écran est faite à part, une fois.
 */

/** Temps d'affichage d'un avis (ms), attentes non comptées. */
export const DUREE_AVIS = 6000;
/** Temps qui reste au moins à un avis caché par un panneau, quand il revient. */
const RETOUR_MIN = 2500;
/** Un avis qui ne vaut que sur le moment (« Pas de place… ») n'attend pas plus longtemps (ms). */
export const ATTENTE_BREVE = 4000;
/** Temps compté au plus entre deux images : onglet caché, le jeu ne dessine plus. */
const IMAGE_MAX = 1000;

/** Suivi des avis : { titre, detail?, ouvrir?, bref?, joueur? }. `bref` : abandonné s'il n'a pas pu se montrer à temps ; `joueur` : ce qu'a fait ce coéquipier. */
export function suiviAvis({ duree = DUREE_AVIS } = {}) {
    let file = [];
    let image = null;
    return {
        ajouter(avis, maintenant) {
            file.push({ avis, reste: duree, depuis: maintenant, montre: false });
        },
        /** L'avis montré est touché, ou n'a plus lieu d'être. */
        retirer(avis) {
            file = file.filter((a) => a.avis !== avis);
        },
        /** Autre ville : plus rien à dire de celle d'avant. Rend ce qui attendait. */
        vider() {
            return file.splice(0).map((a) => a.avis);
        },
        /** Le prochain à montrer, ou celui qui l'est ; null : aucun. */
        get premier() { return file[0]?.avis ?? null; },
        /** Un avis est montré, ou attend son tour. */
        get attend() { return file.length > 0; },
        /** À chaque image ; `libre` : ni panneau, ni bulle. Rend l'avis à montrer, ou null. */
        pas({ libre, maintenant }) {
            const ecoule = image === null ? 0 : Math.min(IMAGE_MAX, maintenant - image);
            image = maintenant;
            file = file.filter((a) => a.montre || !a.avis.bref || maintenant - a.depuis <= ATTENTE_BREVE);
            const [premier] = file;
            if (!premier) return null;
            if (!libre) {
                if (premier.montre) premier.reste = Math.max(premier.reste, RETOUR_MIN);
                return null;
            }
            if (premier.montre) premier.reste -= ecoule;
            premier.montre = true;
            if (premier.reste > 0) return premier.avis;
            file.shift();
            return null; // une image sans rien : la carte suivante refait son entrée
        },
    };
}

/** Avis d'une page de monument : « 3 sur 4 » compte les monuments du voyage, comme le HUD et le carnet. */
export const avisDuMonument = (monument, { faites, total }) => ({
    titre: `Monument découvert : ${monument.nom}`, detail: `Page ajoutée à ton carnet · ${faites} sur ${total}`,
});
