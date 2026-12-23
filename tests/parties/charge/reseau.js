/**
 * Réseau des joueurs simulés (#449) : le `fetch` de Node, mesuré, et coupé joueur par joueur. La librairie n'est pas
 * modifiée : chaque appel à l'API porte l'identifiant de connexion du joueur (en-tête `X-Navinum-Connexion`), et chaque
 * flux du hub le topic marqueur de cette connexion (#425).
 */
const EN_TETE = 'X-Navinum-Connexion';
const MARQUEUR = '/navinum/connexions/';

export class Reseau {
    /** @param {(methode: string, chemin: string, statut: number|null, duree: number) => void} noter */
    constructor(noter) {
        this.noter = noter;
        /** Connexion → `{ coupee, flux, ouvertures, reprises }`. */
        this.lignes = new Map();
        this.vrai = globalThis.fetch;
        globalThis.fetch = (url, init) => this.appeler(url, init);
    }

    ligne(connexion) {
        if (!this.lignes.has(connexion)) this.lignes.set(connexion, { coupee: false, flux: null, ouvertures: 0, reprises: 0 });
        return this.lignes.get(connexion);
    }

    async appeler(url, init = {}) {
        const u = new URL(url);
        const enTetes = init.headers ?? {};
        const flux = enTetes.Accept === 'text/event-stream';
        const connexion = flux
            ? u.searchParams.getAll('topic').find((t) => t.startsWith(MARQUEUR))?.slice(MARQUEUR.length)
            : enTetes[EN_TETE];
        const ligne = connexion ? this.ligne(connexion) : null;
        if (ligne?.coupee) throw new TypeError('fetch failed (coupure simulée)');
        let signal = init.signal;
        if (flux && ligne) {
            ligne.flux = new AbortController();
            signal = signal ? AbortSignal.any([signal, ligne.flux.signal]) : ligne.flux.signal;
        }
        const debut = performance.now();
        try {
            const reponse = await this.vrai(url, { ...init, signal });
            this.noter(init.method ?? 'GET', u.pathname, reponse.status, performance.now() - debut);
            if (flux && ligne && reponse.ok) {
                ligne.ouvertures += 1;
                if (enTetes['Last-Event-ID']) ligne.reprises += 1;
            }
            return reponse;
        } catch (e) {
            // Coupure voulue, ou flux fermé par la librairie (départ du joueur) : pas une panne. Un appel à l'API annulé
            // l'est par le délai de la librairie (30 s) : le serveur n'a pas répondu.
            if (!ligne?.coupee && !(flux && init.signal?.aborted)) this.noter(init.method ?? 'GET', u.pathname, null, performance.now() - debut);
            throw e;
        }
    }

    /** Coupe la connexion d'un joueur : son flux tombe, ses appels échouent, comme un téléphone sans réseau. */
    couper(connexion) {
        const ligne = this.ligne(connexion);
        ligne.coupee = true;
        ligne.flux?.abort();
    }

    retablir(connexion) {
        this.ligne(connexion).coupee = false;
    }
}
