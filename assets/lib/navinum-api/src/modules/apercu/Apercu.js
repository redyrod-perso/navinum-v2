import { DialogueAdmin } from '../editeur/DialogueAdmin.js';

/** Marque des messages échangés entre l'aperçu et l'admin (les autres messages sont ignorés). */
export const PROTOCOLE = 'navinum-apercu';

const FORMATS = ['portrait', 'paysage', 'ordinateur'];

/**
 * Aperçu d'un interactif dans l'admin (#580) : page livrée par le jeu (`x-navinum.apercu.page` du manifeste), ouverte par
 * l'admin dans un `iframe` à côté du formulaire de configuration. Elle montre, avec le vrai rendu du jeu, ce que
 * l'administrateur est en train de régler, avant tout enregistrement.
 *
 * - `suivre()` : la configuration telle que le jeu la recevrait (sans les secrets, images en adresse absolue), à chaque
 *   modification, avec le champ en cours de saisie et le format choisi (téléphone debout, couché, ordinateur) ;
 * - `changer()` : une valeur réglée dans l'aperçu (un repère posé en cliquant sur une image) reportée dans le formulaire.
 * - `aide()` : une phrase affichée par l'admin sous l'aperçu.
 *
 * Même isolation que l'éditeur dédié (voir {@link Editeur}) : autre origine que l'admin, `postMessage` seulement, origine
 * et fenêtre vérifiées des deux côtés. Rien n'est enregistré : le serveur valide tout à « Enregistrer ». La page n'a ni
 * lancement (`?nv=`) ni joueur : elle ne démarre pas de partie, n'envoie pas de score, n'écrit pas dans la mémoire.
 *
 * ⚠️ La page est redessinée pendant que l'administrateur écrit dans le formulaire : elle ne doit jamais prendre le focus
 * d'elle-même (`focus()`, `dialog.showModal()`, `autofocus`), sinon la saisie s'interrompt.
 *
 * @example
 * await api.apercu.suivre(({ config, medias, champ, format }) => dessiner(config, { medias, champ, format }));
 * const { erreurs } = await api.apercu.changer('ecrans.2.reperes', [{ x: 10, y: 87 }]);
 */
export class Apercu extends DialogueAdmin {
    /**
     * @param {Object} [options]
     * @param {Window} [options.fenetre] - Fenêtre de la page (tests) ; par défaut `window`
     * @param {number} [options.delai] - Délai d'attente d'une réponse de l'admin, en ms (défaut 10 000)
     */
    constructor(options = {}) {
        super({ ...options, protocole: PROTOCOLE, horsAdmin: 'Cet aperçu s’ouvre depuis la configuration de l’interactif, dans l’admin de Navinum.' });
    }

    /**
     * Suit ce que règle l'administrateur : `rappel` reçoit l'état tout de suite, puis à chaque changement.
     *
     * @param {function({config: Object, medias: Object<string, string>, champ: string|null, format: string, erreurs: string[]}): void} rappel
     *   - `config` : la configuration non enregistrée, comme le jeu la recevrait (`ctx.config`) : secrets retirés, images
     *     en adresse absolue ; elle peut être incomplète ou invalide pendant la saisie ;
     *   - `medias` : images des textes mis en forme, identifiant → adresse, à donner à `api.texte.rendre(…, { medias })` ;
     *   - `champ` : champ en cours de saisie, segments séparés par des points (`ecrans.2.titre`), null avant la première ;
     *   - `format` : `portrait`, `paysage` (téléphone) ou `ordinateur` ; l'`iframe` en a déjà les dimensions ;
     *   - `erreurs` : réglages à corriger dans l'onglet ouvert (l'admin les affiche déjà).
     * @returns {Promise<function(): void>} Fonction qui cesse de suivre
     * @throws {NavinumAPIError} `EDITEUR_HORS_ADMIN` si la page n'est pas ouverte par l'admin, ou si l'admin ne répond pas
     */
    async suivre(rappel) {
        this.rappels.add(rappel);
        const retirer = () => this.rappels.delete(rappel);
        try {
            const etat = await this.demander('lire');
            if (this.rappels.has(rappel)) rappel(Apercu.etat(etat));
        } catch (e) {
            retirer();
            throw e;
        }
        return retirer;
    }

    /**
     * Reporte dans le formulaire une valeur réglée dans l'aperçu. Rien n'est enregistré ; le nouvel état revient par
     * `suivre()`.
     *
     * @param {string} champ - Champ à changer, segments séparés par des points (`ecrans.2.reperes`), dans un onglet qui
     *   montre l'aperçu ; un champ qui est ou contient un secret est refusé
     * @param {*} valeur - Nouvelle valeur du champ, telle qu'elle s'écrit dans la configuration
     * @returns {Promise<{erreurs: string[]}>} Réglages à corriger dans l'onglet de ce champ
     * @throws {NavinumAPIError} `VALIDATION` si le champ est refusé ; `EDITEUR_HORS_ADMIN`
     */
    changer(champ, valeur) {
        return this.demander('changer', { champ: String(champ), valeur: JSON.parse(JSON.stringify(valeur ?? null)) });
    }

    /**
     * Affiche une phrase d'aide dans l'admin, sous l'aperçu (« Cliquez sur l'image pour poser un repère »), lue aussi par
     * les lecteurs d'écran. L'écran simulé étant réduit, un texte écrit dans la page serait trop petit, et mêlé au jeu.
     *
     * @param {string} texte - Texte brut, 300 caractères au plus ; vide : plus d'aide
     * @returns {Promise<void>}
     * @throws {NavinumAPIError} `EDITEUR_HORS_ADMIN`
     */
    async aide(texte) {
        await this.demander('aide', { texte: String(texte ?? '').slice(0, 300) });
    }

    /** @private */
    recevoir(message) {
        if ('etat' === message.type) this.prevenir(Apercu.etat(message.etat));
    }

    /**
     * État reçu de l'admin, chaque élément présent.
     * @private
     */
    static etat(recu) {
        const { config, medias, champ, format, erreurs } = recu || {};
        return {
            config: config || {},
            medias: medias || {},
            champ: 'string' === typeof champ && champ ? champ : null,
            format: FORMATS.includes(format) ? format : 'ordinateur',
            erreurs: Array.isArray(erreurs) ? erreurs.map(String) : [],
        };
    }
}

export default Apercu;
