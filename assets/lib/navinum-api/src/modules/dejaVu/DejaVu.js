/** Clé réservée de la mémoire du joueur où sont gardées les clés vues ; `api.memoire` ne la montre jamais au jeu. */
const CLE_RESERVEE = '_dejaVu';
/** Taille maximale de la mémoire du joueur, en octets de JSON (`App\Service\MemoireJoueurs::TAILLE_MAX`). */
const TAILLE_MEMOIRE = 32768;
/** Place maximale des clés vues dans cette mémoire : au-delà, les plus anciennes sont oubliées. */
const TAILLE_VUS = 1024;
/** Attente maximale de la première lecture par `vu()` (ms) : ensuite, l'écran se montre. */
const ATTENTE_LECTURE = 2000;

/** Octets de JSON comptés par le serveur : `json_encode` de PHP écrit `é` en `\u00e9` et `/` en `\/`. */
function octets(valeur) {
    return JSON.stringify(valeur).replace(/[^\x00-\x7f]/g, '\\u0000').replace(/\//g, '\\/').length; // eslint-disable-line no-control-regex
}

/**
 * « Déjà vu » (#579) : montrer un écran ou un conseil **une seule fois** à chaque joueur (tutoriel, bulle d'aide,
 * nouveauté…). Le jeu choisit ses clés ; Navinum les retient pour le joueur et l'interactif.
 *
 * - Gardé dans la mémoire du joueur ({@link Memoire}), **à part** de l'état du jeu : ni `marquer()` ni `effacer()` ne
 *   touchent à ce que le jeu y a mis, et `api.memoire.ecrire()` garde les clés vues.
 * - Joueur invité : retenu tant que dure sa session. Sans joueur ou sans Navinum : le temps de la page. Un joueur qui se
 *   connecte ensuite dans la même page les garde (#677), sauf sur un écran du musée.
 * - **Jamais bloquant** : aucune de ces méthodes ne rejette. Réseau en erreur ou trop lent (2 s) : `vu()` rend `false`,
 *   l'écran se montre. Une clé marquée est vue aussitôt dans la page, puis renvoyée à l'écriture suivante si besoin.
 * - 1 Ko de clés au plus, pris sur les 32 Ko de la mémoire du joueur : au-delà, les plus anciennes sont oubliées. Si le
 *   jeu remplit sa mémoire, son état passe avant les clés vues.
 *
 * @example
 * if (!(await api.dejaVu.vu('aide:commandes'))) {
 *     await montrerCommandes();
 *     api.dejaVu.marquer('aide:commandes');
 * }
 * // « Revoir l'aide » dans le menu
 * await api.dejaVu.effacer();
 */
export class DejaVu {
    /** @param {NavinumAPI} api */
    constructor(api) {
        this.api = api;
        /**
         * Ce que la page sait, par joueur et interactif.
         * @private
         */
        this.pages = new Map();
        /**
         * Numéro de la dernière remise à zéro.
         * @private
         */
        this.remises = 0;
    }

    /**
     * Le joueur a-t-il déjà vu cette clé ? À appeler après `api.configuration.charger()` et la connexion du joueur.
     *
     * @param {string} cle - Clé choisie par le jeu, courte (ex. `aide:commandes`)
     * @returns {Promise<boolean>} `false` aussi quand Navinum ne répond pas : l'écran se montre
     */
    async vu(cle) {
        const cible = this.api.memoire.cible();
        const page = this.page(cible);
        if (cible && !page.vus.has(cle) && !this.connu(cible)) {
            // Une seule lecture attendue par page, même si elle échoue : les écrans suivants n'attendent plus
            page.lecture ??= this.lirePourPage();
            await page.lecture;
        }
        return page.vus.has(cle);
    }

    /**
     * Retient une ou plusieurs clés comme vues.
     *
     * @param {...string} cles
     * @returns {Promise<boolean>} `true` si Navinum les a gardées ; `false` si elles ne le sont que dans cette page
     *          (sans joueur, réseau en erreur, mémoire pleine). Inutile de l'attendre pour continuer.
     */
    async marquer(...cles) {
        const valides = cles.filter((cle) => typeof cle === 'string' && cle !== '');
        if (valides.length < cles.length) console.warn('[navinum] dejaVu.marquer() : une clé est un texte non vide.');
        const cible = this.api.memoire.cible();
        const page = this.page(cible);
        for (const cle of valides) {
            page.vus.add(cle);
            if (page.remise || !page.gardees?.includes(cle)) page.attente.add(cle);
        }
        await this.enregistrer(cible);
        return valides.length > 0 && valides.every((cle) => !page.attente.has(cle)) && Boolean(cible);
    }

    /**
     * Oublie toutes les clés vues (« Revoir le tutoriel ») ; l'état du jeu dans `api.memoire` n'est pas touché.
     *
     * @returns {Promise<boolean>} `true` si c'est fait chez Navinum ; `false` si ce ne l'est que dans cette page
     */
    async effacer() {
        const cible = this.api.memoire.cible();
        const page = this.vider(cible);
        await this.enregistrer(cible);
        return Boolean(cible) && !page.remise;
    }

    /**
     * Écrit ce qui attend ; une erreur ne remonte pas (déjà signalée par `api.incidents`).
     * @private
     */
    async enregistrer(cible) {
        if (!cible) return;
        try { await this.api.memoire.enregistrerVus(cible); } catch (e) { /* repris à l'écriture suivante */ }
    }

    /**
     * Première lecture, bornée dans le temps ; une réponse tardive sert aux écrans suivants.
     * @private
     */
    async lirePourPage() {
        let minuteur;
        await Promise.race([
            this.api.memoire.lire().catch(() => null),
            new Promise((resolve) => { minuteur = setTimeout(resolve, ATTENTE_LECTURE); }),
        ]);
        clearTimeout(minuteur);
    }

    // --- Utilisé par la mémoire du joueur, qui seule lit et écrit chez Navinum ------------------------------------

    /**
     * @private
     * @returns {{vus: Set<string>, attente: Set<string>, gardees: ?string[], remise: number, lecture: ?Promise<void>}}
     *          `vus` : connues de la page ; `attente` : pas encore écrites ; `gardees` : chez Navinum (null : pas encore
     *          lu) ; `remise` : numéro d'une remise à zéro pas encore écrite (0 : aucune)
     */
    page(cible) {
        const nom = cible ? JSON.stringify([cible.joueur, cible.interactif]) : '';
        if (!this.pages.has(nom)) {
            // Vues sans joueur dans cette page (#677) : elles passent au joueur qui arrive, écrites avec la suite
            const avant = cible && !this.api.poste?.actif ? this.pages.get('')?.vus ?? [] : [];
            this.pages.set(nom, { vus: new Set(avant), attente: new Set(avant), gardees: null, remise: 0, lecture: null });
            if (cible) this.pages.delete('');
        }
        return this.pages.get(nom);
    }

    /**
     * Sait-on ce que Navinum garde (ou faut-il de toute façon l'effacer) ?
     * @private
     */
    connu(cible) {
        const page = this.page(cible);
        return page.gardees !== null || page.remise > 0;
    }

    /**
     * Reste-t-il quelque chose à écrire ?
     * @private
     */
    enAttente(cible) {
        const page = this.page(cible);
        return page.remise > 0 || page.attente.size > 0;
    }

    /**
     * Oublie tout dans la page, et demande de l'oublier chez Navinum.
     * @private
     */
    vider(cible) {
        const page = this.page(cible);
        page.vus.clear();
        page.attente.clear();
        page.remise = cible ? ++this.remises : 0;
        return page;
    }

    /**
     * Retient les clés vues d'un état reçu de Navinum et rend l'état du jeu seul.
     * @private
     * @param {Object|null} etat
     * @returns {Object|null}
     */
    separer(cible, etat) {
        const reserve = Boolean(etat) && Object.hasOwn(etat, CLE_RESERVEE);
        const { [CLE_RESERVEE]: liste, ...reste } = reserve ? etat : {};
        const page = this.page(cible);
        page.gardees = Array.isArray(liste) ? liste.filter((cle) => typeof cle === 'string') : [];
        if (!page.remise) page.gardees.forEach((cle) => page.vus.add(cle));
        return reserve ? reste : etat;
    }

    /**
     * Ajoute les clés vues à l'état du jeu avant l'écriture, dans la place qui reste.
     * @private
     * @param {Object} etat - État du jeu, sans clé réservée
     * @returns {{etat: Object, cles: string[], change: boolean, valider: function(): void}} `change` : différent de ce
     *          que Navinum garde ; `valider()` : à appeler une fois l'état écrit
     */
    joindre(cible, etat) {
        const page = this.page(cible);
        const { [CLE_RESERVEE]: ignore, ...jeu } = etat; // la clé réservée n'appartient pas au jeu
        const { remise } = page;
        const gardees = page.gardees ?? [];
        const cles = [...new Set([...(remise ? [] : gardees), ...page.attente])];
        while (cles.length && (octets(cles) > TAILLE_VUS || octets({ ...jeu, [CLE_RESERVEE]: cles }) > TAILLE_MEMOIRE)) cles.shift();
        return {
            etat: cles.length ? { ...jeu, [CLE_RESERVEE]: cles } : jeu,
            cles,
            change: JSON.stringify(cles) !== JSON.stringify(gardees),
            valider: () => {
                page.gardees = cles;
                if (page.remise !== remise) return; // remis à zéro pendant l'écriture : tout reste à écrire
                page.remise = 0;
                cles.forEach((cle) => page.attente.delete(cle));
            },
        };
    }
}

export default DejaVu;
