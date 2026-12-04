/**
 * Collections paginées d'API Platform (format JSON-LD / Hydra), lues en entier (#217).
 *
 * Les ressources de la librairie ne font que les appels HTTP ; la boucle sur les pages est ici.
 *
 * @class
 * @example
 * const tout = await Collections.toutesLesPages((adresse, options) => client.get(adresse, options), '/api/rfid_groupes',
 *     { params: { nom: 'Classe' }, headers: { Accept: 'application/ld+json' } });
 */
export class Collections {
    /**
     * Lit la première page puis suit les liens `next` (`view.next` ou `hydra:view` / `hydra:next`), jusqu'à `max` pages.
     *
     * @param {function(string, Object): Promise<Object>} lire - Appel HTTP GET (adresse, options) → page JSON-LD
     * @param {string} adresse - Adresse de la collection
     * @param {Object} [options={}] - Options de la première requête (`params`, `headers`) ; les pages suivantes
     *        gardent les `headers` (leur adresse porte déjà les paramètres)
     * @param {number} [max=Collections.PAGES_MAX] - Nombre de pages lues au plus (garde-fou contre une boucle)
     * @returns {Promise<Array<Object>>} Les membres de toutes les pages, dans l'ordre
     */
    static async toutesLesPages(lire, adresse, options = {}, max = Collections.PAGES_MAX) {
        const membres = [];
        let page = await lire(adresse, options);
        for (let numero = 1; ; numero++) {
            const liste = page && (page.member || page['hydra:member']);
            if (Array.isArray(liste)) membres.push(...liste);
            const vue = page && (page.view || page['hydra:view']);
            const suivante = vue && (vue.next || vue['hydra:next']);
            if (!suivante || numero >= max) break;
            page = await lire(suivante, { headers: options.headers });
        }
        return membres;
    }
}

/** Nombre de pages lues au plus par défaut. */
Collections.PAGES_MAX = 50;

export default Collections;
