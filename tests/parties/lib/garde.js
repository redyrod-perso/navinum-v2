/**
 * Garde-fou de l'essai de charge (#449) : décide d'arrêter la charge. Seuils (partie 2/2 de l'essai) : la page d'accueil
 * ne répond plus en 10 s deux fois de suite, ou plus de 5 % de réponses 5xx (ou sans réponse) sur une minute. Les 429 ne
 * comptent pas (limite par adresse, voir `nature()`).
 */
import { nature } from './mesures.js';

export const SEUILS = { delaiSonde: 10_000, echecsSonde: 2, partErreurs: 0.05, fenetre: 60_000, minimum: 40, intervalle: 5_000 };

export class Garde {
    constructor(seuils = {}) {
        this.seuils = { ...SEUILS, ...seuils };
        this.reponses = [];
        this.echecs = 0;
        /** Raison de l'arrêt, ou null tant que tout va bien. */
        this.arret = null;
        this.ecouteurs = [];
        /** Temps de réponse de la sonde (ms), null pour un échec. */
        this.sondes = [];
    }

    surArret(fn) {
        this.ecouteurs.push(fn);
    }

    arreter(raison) {
        if (this.arret) return;
        this.arret = raison;
        for (const fn of this.ecouteurs) fn(raison);
    }

    /** Réponse d'un joueur (`statut` null : aucune réponse). */
    reponse(statut, t = Date.now()) {
        const mauvaise = ['serveur', 'sans-reponse'].includes(nature(statut));
        this.reponses.push({ t, mauvaise });
        while (this.reponses.length && this.reponses[0].t < t - this.seuils.fenetre) this.reponses.shift();
        const mauvaises = this.reponses.filter((r) => r.mauvaise).length;
        // Sous `minimum` réponses, une ou deux erreurs isolées feraient déjà plus de 5 %
        if (mauvaise && this.reponses.length >= this.seuils.minimum && mauvaises / this.reponses.length > this.seuils.partErreurs) {
            this.arreter(`${mauvaises} réponses en erreur sur ${this.reponses.length} en ${this.seuils.fenetre / 1000} s`);
        }
    }

    /** Sonde de la page d'accueil : durée (ms), ou null si elle n'a pas répondu correctement dans le délai. */
    sonde(duree) {
        this.sondes.push(duree);
        this.echecs = duree === null ? this.echecs + 1 : 0;
        if (this.echecs >= this.seuils.echecsSonde) this.arreter(`le serveur n'a pas répondu ${this.echecs} fois de suite en ${this.seuils.delaiSonde / 1000} s`);
    }

    /** Sonde `url` régulièrement ; rend l'arrêt. `appeler` : le vrai `fetch` (pas celui, mesuré, des joueurs). */
    surveiller(url, appeler = globalThis.fetch) {
        let fini = false;
        let minuteur = null;
        const tour = async () => {
            const debut = performance.now();
            const duree = await appeler(url, { signal: AbortSignal.timeout(this.seuils.delaiSonde), cache: 'no-store' })
                .then(async (r) => { await r.arrayBuffer(); return r.status < 500 ? performance.now() - debut : null; }, () => null);
            if (fini) return;
            this.sonde(duree);
            minuteur = setTimeout(tour, this.seuils.intervalle);
        };
        tour();
        return () => { fini = true; clearTimeout(minuteur); };
    }
}
