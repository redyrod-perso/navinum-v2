/**
 * Gains renvoyés par Navinum pour un événement ou une médaille demandée.
 * @typedef {Object} Gains
 * @property {Array<{typologie: string, points: number}>} xp - XP gagnés par cet événement
 * @property {Array<{libelle: string, description: (string|null), image: (string|null)}>} medailles - Nouvelles médailles
 * @property {number} totalXp - Total d'XP du joueur
 */

/**
 * Module de gamification, sans affichage : envoie les événements de la partie à Navinum, rend les XP et
 * médailles gagnés selon les règles de l'interactif (définies dans l'admin ou le manifeste) et les cumule.
 *
 * Fonctionne uniquement quand l'interactif est lancé par Navinum (`await api.launch()`) avec un joueur
 * identifié (`api.auth.connecter()`) ; sinon les appels sont sans effet et rendent `null` (mode autonome).
 * **Jamais bloquant** : une erreur est journalisée (`api.onError`) et le jeu continue.
 *
 * @class
 * @example
 * await api.launch();
 * await api.auth.connecter({ pseudo: 'Léa' });
 * api.gamification.onGains(gains => afficherBadge(gains));          // à chaque gain
 * await api.gamification.evenement('jeu.termine', { score: 8, total: 10 });
 * await api.gamification.demanderMedaille('Explorateur');           // si « attribuable » par l'interactif
 * api.gamification.bilan();   // { xp: 80, medailles: [...], totalXp: 240 } depuis l'ouverture de la page
 */
export class Gamification {
    /**
     * @param {NavinumAPI} api - Instance de la librairie
     */
    constructor(api) {
        this.api = api;
        this.ecouteurs = [];
        this.cumul = { xp: 0, medailles: [], totalXp: null };
        this.resultats = new Set(); // résultats d'épreuve déjà cumulés (#563)
    }

    /**
     * Envoie un événement de la partie (type déclaré dans le manifeste, ex. `jeu.termine`).
     *
     * Épreuves enchaînées (`x-navinum.partie.enchainement`) : `payload.epreuveRang` (entier, `etat.epreuve.rang` relevé à
     * la fin de l'épreuve) nomme l'épreuve jugée. Un envoi arrivé après le lancement de l'épreuve suivante est jugé sur
     * celle qu'il nomme, telle qu'à sa fin, dans les 10 min qui suivent cette fin (au-delà : rien n'est compté).
     *
     * Toute partie avec une épreuve : le même résultat envoyé deux fois (nouvel essai du réseau, double appui) n'est
     * compté qu'une fois par le serveur, qui rend la même réponse : les gains sont rendus à chaque appel, mais cumulés
     * (`bilan()`) et annoncés (`onGains()`) une seule fois. Envoyer l'événement une fois l'épreuve finie : le premier
     * envoi qui rapporte est définitif.
     *
     * Niveaux de difficulté (`x-navinum.difficultes`) : la variable `difficulte` des règles est le niveau de la partie
     * pour un événement de `scoreSession` ; pour un autre, celui de `payload.difficulte` s'il est proposé par le
     * placement, sinon le niveau par défaut (avec `payload.groupe`, le niveau de la partie du joueur l'emporte).
     *
     * Découvertes (`x-navinum.decouvertes`) : une découverte (objet examiné, salle explorée) rapporte ses points une fois
     * par partie et par élément ; envoyer `payload.groupe` pendant une partie (sans lui : une fois par lancement). Un
     * envoi répété rend des gains vides, avec `totalXp` à jour.
     *
     * @param {string} type - Type d'événement
     * @param {Object} [payload={}] - Données de l'événement (variables des règles : `score`, `total`…, `groupe`,
     *   `epreuveRang`, `difficulte`)
     * @returns {Promise<Gains|null>} Les gains, ou null (mode autonome, joueur non identifié, erreur)
     */
    async evenement(type, payload = {}) {
        const ctx = this.api.contexte;
        if (!ctx) {
            return null;
        }
        try {
            const res = await ctx.track(type, payload);
            if (res && res.rattache === false) {
                // Lancement rattaché à un autre joueur : personne n'est crédité (voir api.auth, joueur.motif)
                this.api.config.log(`Événement ${type} : gains non comptés (lancement rattaché à un autre joueur)`);
                return null;
            }
            const gains = res && res.gamification ? res.gamification : null;
            // Résultat d'épreuve déjà reçu par cette page (#563) : mêmes gains, ni recomptés ni réannoncés
            if (res && res.resultat) {
                if (this.resultats.has(res.resultat)) {
                    return gains;
                }
                this.resultats.add(res.resultat);
            }
            return this.enregistrer(gains);
        } catch (error) {
            this.api.config.log(`Événement ${type} non envoyé`, error);
            return null;
        }
    }

    /**
     * Demande une médaille pour le joueur (seulement les médailles « attribuables » par l'interactif).
     * Contrairement à {@link Gamification#evenement}, un refus est levé (erreur décrite par le module
     * d'erreurs : `MEDAILLE_NON_ATTRIBUABLE`, `NON_IDENTIFIE`…).
     *
     * @param {string} libelle - Libellé exact de la médaille
     * @returns {Promise<{medaille: Object, nouvelle: boolean, totalXp: number}|null>} null en mode autonome
     */
    async demanderMedaille(libelle) {
        const ctx = this.api.contexte;
        if (!ctx) {
            return null;
        }
        const res = await ctx.demanderMedaille(libelle);
        this.enregistrer({ xp: [], medailles: res.nouvelle ? [res.medaille] : [], totalXp: res.totalXp });
        return res;
    }

    /**
     * Médailles de l'interactif (catalogue défini dans l'admin ou le manifeste), avec pour chacune `obtenue` par le
     * joueur connecté : de quoi afficher « à gagner » et « déjà gagnées ».
     *
     * @returns {Promise<Array<{libelle: string, description: (string|null), image: (string|null), condition: (string|null),
     *          unique: boolean, attribuable: boolean, obtenue: (boolean|null), obtenueLe: (string|null)}>|null>}
     *          null en mode autonome (sans lancement Navinum)
     *
     * @example
     * const medailles = await api.gamification.medailles();
     * const aGagner = (medailles || []).filter(m => !m.obtenue);
     */
    async medailles() {
        const ctx = this.api.contexte;
        return ctx ? ctx.medailles() : null;
    }

    /**
     * Appelle `callback(gains)` à chaque gain (XP ou nouvelle médaille).
     * @param {function(Gains): void} callback
     * @returns {function(): void} Fonction de désabonnement
     */
    onGains(callback) {
        this.ecouteurs.push(callback);
        return () => { this.ecouteurs = this.ecouteurs.filter(c => c !== callback); };
    }

    /**
     * Gains cumulés depuis l'ouverture de la page.
     * @returns {{xp: number, medailles: Array<Object>, totalXp: (number|null)}}
     */
    bilan() {
        return { xp: this.cumul.xp, medailles: [...this.cumul.medailles], totalXp: this.cumul.totalXp };
    }

    /**
     * @param {Gains|null} gains
     * @returns {Gains|null}
     * @private
     */
    enregistrer(gains) {
        if (!gains) {
            return null;
        }
        const xp = (gains.xp || []).reduce((total, gain) => total + (gain.points || 0), 0);
        this.cumul.xp += xp;
        this.cumul.medailles.push(...(gains.medailles || []));
        if (typeof gains.totalXp === 'number') {
            this.cumul.totalXp = gains.totalXp;
        }
        if (xp > 0 || (gains.medailles || []).length > 0) {
            for (const ecouteur of this.ecouteurs) {
                try { ecouteur(gains); } catch (e) { /* un écouteur ne bloque pas le jeu */ }
            }
        }
        return gains;
    }
}

export default Gamification;
