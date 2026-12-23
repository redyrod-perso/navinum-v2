/** Mesures communes aux parties automatiques et aux joueurs simulés (#449) : séries, réponses HTTP, événements reçus. */

/** Nombre, médiane, 95e centile et maximum d'une série (ms arrondies) ; null sans valeur. */
export function serie(valeurs) {
    const v = [...valeurs].sort((a, b) => a - b);
    const rang = (p) => (v.length ? Math.round(v[Math.max(0, Math.ceil(p * v.length) - 1)]) : null);
    return { n: v.length, mediane: rang(0.5), p95: rang(0.95), max: rang(1) };
}

/** Écriture courte d'une série pour un rapport : « 42 / 110 / 380 ms (n = 57) ». */
export const texteSerie = (s) => (s.n ? `${s.mediane} / ${s.p95} / ${s.max} ms (n = ${s.n})` : '—');

/** Chemin d'API sans ses valeurs (identifiants, codes, jetons) : les appels d'une même route se comptent ensemble. */
export function route(chemin) {
    return chemin.replace(/\?.*$/, '')
        .replace(/(\/subscriptions\/).+/, '$1…')
        .replace(/(\/code\/)[^/]+/, '$1…')
        .replace(/(\/api\/session\/)(?!code\/|create$|ouverte\/)[^/]+/, '$1…')
        .replace(/\/(?:[0-9a-f]{8}-[0-9a-f-]{27}|[0-9a-f]{16,}|\d+)(?=\/|$)/gi, '/…');
}

/**
 * Nature d'une réponse. Un 429 (limite de débit, tous les joueurs sortent de la même adresse) et un conflit d'écriture de
 * l'état partagé (409, la librairie relit et recommence) ne sont pas des pannes du serveur : comptés à part.
 * @param {number|null} statut - null : aucune réponse (réseau, délai dépassé)
 */
export function nature(statut) {
    if (statut === null) return 'sans-reponse';
    if (statut >= 500) return 'serveur';
    if (statut === 429) return 'limite';
    if (statut === 409) return 'conflit';
    return statut >= 400 ? 'refus' : 'ok';
}

/** Réponses HTTP d'un lancement : durée et nature, par route. */
export class Reponses {
    constructor() {
        this.vider();
    }

    vider() {
        this.toutes = [];
        this.depuis = Date.now();
    }

    noter(methode, chemin, statut, duree) {
        const r = { t: Date.now(), route: `${methode} ${route(chemin)}`, statut, nature: nature(statut), duree };
        this.toutes.push(r);
        return r;
    }

    /** Nombre de réponses de chaque nature. */
    natures() {
        const n = { ok: 0, conflit: 0, limite: 0, refus: 0, serveur: 0, 'sans-reponse': 0 };
        for (const r of this.toutes) n[r.nature] += 1;
        return n;
    }

    parRoute() {
        const routes = new Map();
        for (const r of this.toutes) routes.set(r.route, [...(routes.get(r.route) ?? []), r]);
        return [...routes].map(([nom, liste]) => ({ route: nom, ...serie(liste.map((r) => r.duree)), statuts: compter(liste.map((r) => r.statut ?? 'aucune')) }))
            .sort((a, b) => b.n - a.n);
    }

    resume() {
        const secondes = Math.max(1, (Date.now() - this.depuis) / 1000);
        return { ...serie(this.toutes.map((r) => r.duree)), parSeconde: Math.round((this.toutes.length / secondes) * 10) / 10, natures: this.natures() };
    }
}

/** Nombre d'occurrences de chaque valeur : `{ 200: 41, 409: 2 }`. */
export function compter(valeurs) {
    const n = {};
    for (const v of valeurs) n[v] = (n[v] ?? 0) + 1;
    return n;
}

/**
 * Événements d'une partie reçus par un joueur et pas par l'autre (deux listes `{ id, t }`), entre `debut` et `fin` : les
 * bords de la fenêtre sont laissés de côté, un événement peut encore être en route chez l'un des deux.
 */
export function manques(a, b, debut, fin, marge = 1_500) {
    const ids = (liste, m = 0) => new Set(liste.filter((e) => e.id && e.t >= debut + m && e.t <= fin - m).map((e) => e.id));
    const absents = (de, chez) => [...ids(de, marge)].filter((id) => !chez.has(id)).length;
    return { a: absents(b, ids(a)), b: absents(a, ids(b)) };
}

/** Espace des actions limitées par adresse IP (entrées par code, lancements) : au plus `parMinute`. */
export class Etaleur {
    constructor(parMinute, { maintenant = Date.now, attendre = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
        this.ecart = 60_000 / parMinute;
        this.prochain = 0;
        this.maintenant = maintenant;
        this.attendre = attendre;
    }

    async passer() {
        const t = this.maintenant();
        const mien = Math.max(t, this.prochain);
        this.prochain = mien + this.ecart;
        if (mien > t) await this.attendre(mien - t);
    }
}
