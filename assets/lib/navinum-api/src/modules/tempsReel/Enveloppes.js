import { subscribe } from '../../core/Realtime.js';

/**
 * Abonnement à un topic Mercure qui ne retient qu'un type d'enveloppe Navinum (#95, #217).
 *
 * Navinum publie des enveloppes `{ id, type, version, date, donnees }`. Ce module filtre celles du `type` demandé et
 * passe au `callback` le champ `donnees[champ]` (s'il est un objet). Les autres messages sont ignorés. Reconnexion et
 * reprise : `core/Realtime`.
 *
 * @param {string} hub - Adresse du hub Mercure
 * @param {string} topic - Topic suivi
 * @param {Object} filtre
 * @param {string} filtre.type - Type d'enveloppe retenu (ex. `config`, `groupe.cree`)
 * @param {string} filtre.champ - Champ de `donnees` transmis au callback (ex. `config`, `groupe`)
 * @param {function(Object, Object): void} callback - Reçoit `donnees[champ]`, puis `donnees` en entier
 * @param {Object} [options={}]
 * @param {string|null} [options.jeton] - Jeton d'abonnement (canal privé)
 * @param {function(...*): void} [options.log] - Journal (mode debug)
 * @param {Function} [options.fetch] - fetch de remplacement (tests)
 * @returns {function(): void} Fonction de désabonnement
 *
 * @example
 * const stop = suivreEnveloppes(hub, topic, { type: 'config', champ: 'config' }, c => appliquer(c));
 */
export function suivreEnveloppes(hub, topic, { type, champ }, callback, options = {}) {
    return subscribe(hub, topic, (data) => {
        const valeur = data && data.type === type && data.donnees ? data.donnees[champ] : undefined;
        if (valeur && typeof valeur === 'object') {
            callback(valeur, data.donnees);
        }
    }, { jeton: options.jeton || null, log: options.log, fetch: options.fetch });
}
