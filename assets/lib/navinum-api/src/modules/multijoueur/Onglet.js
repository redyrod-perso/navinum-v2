/**
 * Un seul onglet par jeu et par joueur (#506) : la page qui entre dans une partie prend un verrou du navigateur (Web
 * Locks, `navigator.locks`) au nom du jeu et du visiteur, et le garde tant qu'elle est dans la partie ; il se libère
 * seul quand la page se ferme. Le même joueur qui ouvre le jeu dans un second onglet n'entre pas dans la partie
 * (`JEU_OUVERT_AILLEURS`) : il ne joue pas en double, et n'ouvre pas une deuxième série de connexions temps réel (en
 * HTTP/1.1, deux onglets suffisaient à occuper les six connexions que le navigateur permet vers le serveur : plus
 * aucun appel ne partait, la partie ne démarrait pour personne).
 *
 * Sans Web Locks (navigateur ancien, page hors contexte sécurisé, cadre isolé), ou avec `verrous: null` dans la
 * configuration de la librairie, rien n'est vérifié : la page entre comme avant.
 *
 * @module multijoueur/Onglet
 */

/** Préfixe des verrous des parties. */
export const PREFIXE_VERROU = 'navinum:partie:';

/**
 * Nom du verrou d'un joueur dans un jeu.
 * @param {string|null} interactif - Identifiant de l'interactif
 * @param {string|null} visiteur - Identifiant du visiteur
 * @returns {string}
 */
export function nomDuVerrou(interactif, visiteur) {
    return `${PREFIXE_VERROU}${interactif || 'jeu'}:${visiteur || 'anonyme'}`;
}

/**
 * Prend le verrou `nom` s'il est libre, sans attendre ; avec `prendreLaMain` (#540), le prend même s'il est tenu par
 * une autre page (Web Locks `steal`) : celle-ci en est prévenue par son `perdu`.
 * @param {string} nom
 * @param {{request: Function}|null} verrous - `navigator.locks` (ou équivalent)
 * @param {Object} [options]
 * @param {boolean} [options.prendreLaMain=false] - Prendre le verrou à l'autre page (« Jouer dans cet onglet »)
 * @param {function(): void} [options.perdu] - Appelé si une autre page prend la main sur ce verrou alors qu'il est tenu
 * @returns {Promise<?Function>} Fonction qui libère le verrou (idempotente), ou null s'il est déjà pris
 *          par une autre page. Sans Web Locks, une fonction sans effet (rien n'est vérifié).
 */
export async function prendreOnglet(nom, verrous, options = {}) {
    const sansEffet = () => {};
    if (!verrous || typeof verrous.request !== 'function') return sansEffet;
    let liberer = sansEffet;
    let libere = false;
    const tenu = new Promise((resolve) => { liberer = () => { libere = true; resolve(); }; });
    try {
        const obtenu = await new Promise((resolve, reject) => {
            const reglage = options.prendreLaMain ? { steal: true } : { ifAvailable: true };
            let accorde = false;
            const demande = verrous.request(nom, reglage, (verrou) => {
                accorde = Boolean(verrou);
                resolve(accorde);
                return verrou ? tenu : null;
            });
            if (demande && typeof demande.catch === 'function') {
                demande.catch((e) => {
                    // Verrou pris par une autre page (`steal`) pendant qu'on le tenait : elle joue désormais (#540)
                    if (accorde && !libere && typeof options.perdu === 'function') {
                        libere = true;
                        options.perdu();
                    }
                    reject(e);
                });
            }
        });
        return obtenu ? liberer : null;
    } catch (e) {
        // Web Locks refusés (cadre isolé, SecurityError) : pas de vérification
        return sansEffet;
    }
}
