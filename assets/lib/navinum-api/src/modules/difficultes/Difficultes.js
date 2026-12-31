/** Champs de la configuration qui règlent les niveaux, si la déclaration ne les nomme pas (comme le serveur). */
const CHAMPS_DEFAUT = Object.freeze({ proposes: 'niveauxProposes', defaut: 'niveauParDefaut' });

/**
 * Niveau de difficulté déclaré par l'interactif.
 * @typedef {Object} NiveauDifficulte
 * @property {string} id - Identifiant (celui de `etat.difficulte.id` et des règles de gamification)
 * @property {string} nom - Nom à afficher
 * @property {string} description - Phrase de présentation (vide si absente)
 * @property {string} duree - Durée annoncée, texte libre (vide si absente)
 * @property {string[]} details - Contenu en clair, une ligne par élément (`[]` si absent)
 * @property {boolean} optionnel - Proposé seulement là où la configuration le nomme (#760)
 * @property {{adresse: string, texteAlternatif: string}|null} image - Image de ce niveau à l'étape lancée (#706)
 */

/**
 * Déclaration `x-navinum.difficultes` du manifeste, complétée.
 * @typedef {Object} DeclarationDifficultes
 * @property {NiveauDifficulte[]} niveaux - Niveaux, dans l'ordre d'affichage
 * @property {string} defaut - Niveau par défaut du manifeste (le premier si absent)
 * @property {{proposes: string, defaut: string}} champs - Champs de la configuration réglés par le musée
 */

/**
 * Niveaux que le joueur peut choisir ici.
 * @typedef {Object} NiveauxProposes
 * @property {NiveauDifficulte[]} niveaux - Niveaux proposés, dans l'ordre d'affichage (`[]` si le jeu n'en déclare pas)
 * @property {string|null} defaut - `id` du niveau choisi d'avance (null sans niveaux)
 * @property {boolean} choix - Le joueur a un choix à faire (au moins deux niveaux proposés)
 */

/**
 * Niveaux de difficulté au choix du joueur (#572). L'interactif les déclare dans son manifeste (`x-navinum.difficultes`
 * à la racine du `configSchema`) ; le musée règle, pour chaque placement, ceux qu'il propose et celui choisi d'avance.
 * Ce que change un niveau est l'affaire du jeu.
 *
 * À appeler après `api.configuration.charger()`, qui lit le manifeste et la configuration (lancement, ou interactif en
 * mode autonome). À plusieurs, le niveau est celui de la partie : `etat.difficulte`, réglé par l'hôte
 * ({@link Partie#regler}, {@link Partie#figerDifficulte}).
 *
 * @example
 * await api.configuration.charger();
 * const { niveaux, defaut, choix } = api.difficultes.proposes();
 * const niveau = choix ? await demanderNiveau(niveaux, defaut) : defaut;
 */
export class Difficultes {
    /** @param {NavinumAPI} api */
    constructor(api) {
        this.api = api;
        /** Avertissements déjà écrits dans la console (`proposes()` peut être appelé à chaque affichage). @private */
        this.avertis = new Set();
    }

    /**
     * Déclaration du manifeste, complétée (textes absents : vides ; `defaut` et `champs` par défaut). Lancé par Navinum depuis une
     * étape, `description` et `image` sont celles de cette étape (#706) : la phrase du musée, sinon celle de la fiche livrée par le
     * jeu pour ce contenu (`x-navinum.fiche.niveaux`), sinon la `description` déclarée. De même `nom` et `duree`, si la fiche livrée par
     * le jeu en donne pour ce contenu (#760).
     *
     * @returns {DeclarationDifficultes|null} null si le jeu ne déclare pas de niveaux, si sa déclaration est invalide
     *          (refusée aussi à l'import) ou avant `api.configuration.charger()`
     */
    declaration() {
        const schema = this.api.configuration?.manifest?.configSchema;
        const brute = schema?.['x-navinum']?.difficultes;
        if (brute === undefined || brute === null) return null;
        const declaration = Difficultes.normaliser(brute);
        if (!declaration) this.avertir('Déclaration x-navinum.difficultes invalide : niveaux de difficulté ignorés.');
        const ici = this.api.contexte?.niveaux ?? {};
        for (const niveau of declaration?.niveaux ?? []) {
            const { texte, image, nom, duree } = (Object.hasOwn(ici, niveau.id) && ici[niveau.id]) || {};
            if (texte) niveau.description = texte;
            if (nom) niveau.nom = nom;
            if (duree) niveau.duree = duree;
            if (image?.adresse) niveau.image = image;
        }
        return declaration;
    }

    /**
     * Niveaux proposés ici, filtrés par la configuration chargée, avec les mêmes règles que le serveur : aucun niveau
     * connu dans le réglage, tous sont proposés, sauf les optionnels (#760) ; niveau par défaut non proposé, le premier proposé le remplace
     * (avertissement dans la console).
     *
     * @returns {NiveauxProposes} `{ niveaux: [], defaut: null, choix: false }` si le jeu ne déclare pas de niveaux
     */
    proposes() {
        const declaration = this.declaration();
        if (!declaration) return { niveaux: [], defaut: null, choix: false };
        const config = this.api.configuration.config || {};
        const regles = config[declaration.champs.proposes];
        const gardes = Array.isArray(regles) ? declaration.niveaux.filter(n => regles.includes(n.id)) : [];
        const niveaux = gardes.length ? gardes : declaration.niveaux.filter(n => !n.optionnel);
        const voulu = config[declaration.champs.defaut] ?? declaration.defaut;
        let defaut = voulu;
        if (!niveaux.some(n => n.id === voulu)) {
            defaut = niveaux[0].id;
            this.avertir(`Niveau par défaut « ${voulu} » non proposé : « ${defaut} » le remplace.`);
        }
        return { niveaux, defaut, choix: niveaux.length > 1 };
    }

    /**
     * Ce niveau est-il proposé ici ?
     *
     * @param {*} id - Identifiant d'un niveau (ex. lu dans `api.memoire`)
     * @returns {boolean}
     */
    valide(id) {
        return this.proposes().niveaux.some(n => n.id === id);
    }

    /** Avertissement pour le développeur du jeu, une seule fois par message. @private */
    avertir(message) {
        if (this.avertis.has(message)) return;
        this.avertis.add(message);
        console.warn('[Navinum API]', message);
    }

    /**
     * Déclaration complétée, ou null si elle est inutilisable. Le contrôle complet (bornes, champs réservés) est celui
     * de l'import.
     * @param {*} brute
     * @returns {DeclarationDifficultes|null}
     * @private
     */
    static normaliser(brute) {
        const texte = (v) => (typeof v === 'string' ? v.trim() : '');
        const liste = Array.isArray(brute?.niveaux) ? brute.niveaux : [];
        const ids = liste.map(n => n?.id);
        if (liste.length < 2 || new Set(ids).size !== ids.length || liste.some(n => !texte(n?.id) || !texte(n?.nom))) return null;
        const defaut = brute.defaut ?? ids[0];
        if (!ids.includes(defaut) || liste.some(n => n.id === defaut && n.optionnel === true)) return null;
        return {
            niveaux: liste.map(n => ({
                id: n.id,
                nom: texte(n.nom),
                description: texte(n.description),
                duree: texte(n.duree),
                details: Array.isArray(n.details) ? n.details.map(texte).filter(Boolean) : [],
                optionnel: n.optionnel === true,
                image: null,
            })),
            defaut,
            champs: {
                proposes: texte(brute.champs?.proposes) || CHAMPS_DEFAUT.proposes,
                defaut: texte(brute.champs?.defaut) || CHAMPS_DEFAUT.defaut,
            },
        };
    }
}

export default Difficultes;
