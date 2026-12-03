/**
 * Valeurs par défaut décrites par un JSON Schema de configuration (`configSchema` du manifeste, #217) : le `default`
 * d'un nœud l'emporte ; sinon un objet est construit à partir des `properties` qui en ont un.
 *
 * @param {Object|null|undefined} schema - JSON Schema
 * @returns {Object} Valeurs par défaut (objet vide si le schéma n'en décrit pas, ou n'est pas un objet)
 *
 * @example
 * defautsDuSchema({ type: 'object', properties: { duree: { type: 'integer', default: 20 } } }); // { duree: 20 }
 */
export function defautsDuSchema(schema) {
    const parcourir = (noeud) => {
        if (!noeud || typeof noeud !== 'object') return undefined;
        if (Object.prototype.hasOwnProperty.call(noeud, 'default')) return noeud.default;
        if (noeud.type === 'object' || noeud.properties) {
            const valeurs = {};
            for (const [cle, sous] of Object.entries(noeud.properties || {})) {
                const valeur = parcourir(sous);
                if (valeur !== undefined) valeurs[cle] = valeur;
            }
            return valeurs;
        }
        return undefined;
    };
    const resultat = parcourir(schema);
    return resultat && typeof resultat === 'object' && !Array.isArray(resultat) ? resultat : {};
}

export default defautsDuSchema;
