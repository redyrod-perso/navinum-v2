/**
 * Gains renvoyés par Navinum pour un événement ou une médaille demandée.
 * @typedef {Object} Gains
 * @property {Array<{typologie: string, points: number}>} xp - XP gagnés par cet événement
 * @property {Array<{libelle: string, description: (string|null), image: (string|null)}>} medailles - Nouvelles médailles
 * @property {number} totalXp - Total d'XP du joueur
 * @property {boolean} [enAttente] - Vrai : le joueur a fini avant les autres, ses gains seront comptés par le serveur à la
 *           fin de l'épreuve, même s'il n'est plus là (0.95.0, {@link Gamification#resultat})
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
        this.envois = new Set(); // événements partis, sans réponse encore (#5)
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
     * envoi qui rapporte est définitif. Pour le résultat d'une partie, préférer {@link Gamification#resultat}, qui attend la
     * fin quand le joueur a fini avant les autres.
     *
     * Niveaux de difficulté (`x-navinum.difficultes`) : la variable `difficulte` des règles est le niveau de la partie
     * pour un événement de `scoreSession` ; pour un autre, celui de `payload.difficulte` s'il est proposé par le
     * placement, sinon le niveau par défaut (avec `payload.groupe`, le niveau de la partie du joueur l'emporte).
     *
     * Découvertes (`x-navinum.decouvertes`) : une découverte (élément vu, zone parcourue) rapporte ses points une fois
     * par partie et par élément ; envoyer `payload.groupe` pendant une partie (sans lui : une fois par lancement).
     * Déclarée avec `parJour`, elle compte une fois par jour (heure de Paris), même après un nouveau lancement. Un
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
            const envoi = ctx.track(type, payload);
            this.envois.add(envoi);
            const res = await envoi.finally(() => this.envois.delete(envoi));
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
            const enregistres = this.enregistrer(gains);
            return enregistres && res.enAttente === true ? { ...enregistres, enAttente: true } : enregistres;
        } catch (error) {
            this.api.config.log(`Événement ${type} non envoyé`, error);
            return null;
        }
    }

    /**
     * Événements déjà partis, une fois tous arrivés au serveur ou refusés. Jamais en erreur.
     * @returns {Promise<void>}
     * @interne Réservé à {@link PosteDeJeu}.
     */
    async envoisFinis() {
        await Promise.allSettled([...this.envois]);
    }

    /**
     * Envoie le résultat d'une partie (événement de `scoreSession`) et rend ses gains définitifs (0.95.0, #609).
     *
     * À utiliser quand chacun joue de son côté (`partage: false`) : un joueur peut finir avant les autres. À ce moment, la
     * victoire et la fin de la partie ne sont pas connues. Le serveur garde alors son résultat et le juge à la fin de
     * l'épreuve, **même si le joueur a quitté l'écran ou fermé la page**. Tant qu'il est là, cette méthode attend la fin et
     * rend les vrais gains. Dans les autres cas, elle les rend tout de suite, comme {@link Gamification#evenement}.
     *
     * À appeler une fois par partie, dès que le joueur a fini sa part. Le groupe (et `epreuveRang` pour des épreuves
     * enchaînées) est ajouté aux données. Jamais bloquant.
     *
     * @param {Partie} partie - Partie du joueur (`api.multijoueur.partie()`)
     * @param {string} type - Type d'événement, listé dans `scoreSession` des règles
     * @param {Object|function(EtatPartie): Object} [donnees={}] - Données de l'événement, ou fonction qui les donne au moment
     *        de l'envoi
     * @param {Object} [options]
     * @param {function(Gains): void} [options.surAttente] - Appelée une fois si le résultat attend la fin : le moment de dire
     *        au joueur que ses gains arrivent
     * @returns {Promise<Gains|null>} Les gains définitifs ; `enAttente: true` si le joueur est sorti de la partie avant la fin
     *          (le serveur les comptera) ; null (mode autonome, joueur non identifié, erreur)
     *
     * @example
     * partie.onChange(async (etat, avant) => {
     *     if (etat.etape !== 'terminee' || avant.etape === 'terminee') return;
     *     const gains = await api.gamification.resultat(partie, 'jeu.termine', {}, {
     *         surAttente: () => afficher('Les autres finissent leur partie : tes XP arrivent juste après.'),
     *     });
     *     if (gains && !gains.enAttente) afficherGains(gains);
     * });
     */
    async resultat(partie, type, donnees = {}, options = {}) {
        const { groupe, epreuve, enchainement } = partie.etat();
        const envoyer = () => this.evenement(type, {
            ...(typeof donnees === 'function' ? donnees(partie.etat()) : donnees),
            groupe,
            ...(enchainement && epreuve ? { epreuveRang: epreuve.rang } : {}),
        });
        const gains = await envoyer();
        if (!gains || !gains.enAttente) return gains;
        if (typeof options.surAttente === 'function') {
            try { options.surAttente(gains); } catch (e) { /* l'affichage ne bloque pas le résultat */ }
        }
        return await this.epreuveJugee(partie, groupe, epreuve ? epreuve.rang : 1) ? envoyer() : gains;
    }

    /**
     * Attend la fin de l'épreuve `rang` du groupe : vrai quand elle est finie, faux si le joueur est sorti de la partie avant.
     * @private
     */
    epreuveJugee(partie, groupe, rang) {
        return new Promise((resolve) => {
            let arret = null;
            let decide = false;
            const voir = (etat) => {
                if (decide) return;
                const sorti = etat.groupe !== groupe || etat.etape === 'hors' || etat.etape === 'lobby';
                if (!sorti && !(etat.epreuve && (etat.epreuve.rang !== rang || etat.epreuve.fin !== null))) return;
                decide = true;
                if (arret) arret();
                resolve(!sorti);
            };
            arret = partie.onChange(voir);
            voir(partie.etat()); // déjà finie entre l'envoi et la réponse
        });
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
