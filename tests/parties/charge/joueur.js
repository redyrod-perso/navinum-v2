/**
 * Joueur simulé (#449) : un vrai client de la librairie `@navinum/api` (bundle publié), sans écran. Il se connecte comme
 * invité, lance l'étape comme le portail, entre par le code, envoie ses positions à la cadence permise par le serveur
 * et écrit l'état partagé. Il note ce qu'il a publié et ce qu'il a reçu, avec l'heure (tous les joueurs simulés partagent
 * l'horloge de ce processus : un délai se lit sans rien synchroniser).
 */
import { NavinumAPI, stockage } from '../lib/invites.js';

const SIGNAL = 'pos';
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

export class Joueur {
    /**
     * @param {Object} essai - `{ navinum, reseau, lancements, codes, joueurs }` : adresse, réseau mesuré, étaleurs, joueurs par pseudo
     * @param {string} pseudo
     */
    constructor(essai, pseudo) {
        this.essai = essai;
        this.pseudo = pseudo;
        essai.joueurs.set(pseudo, this);
        this.api = new NavinumAPI({ baseURL: essai.navinum, storage: stockage(essai.navinum, pseudo), verrous: null });
        this.connexion = this.api.tempsReel.journal.connexion;
        /** Publications acceptées par le serveur : `{ cle, t }` (`cle` : `pos:<pseudo>:<n>` ou `etat:<version>`). */
        this.publies = [];
        /** Publications reçues par le flux : clé → heure de la première réception. */
        this.recus = new Map();
        /** Délais entre l'envoi et la réception (ms), par nature. */
        this.delais = { pos: [], etat: [], depart: [] };
        this.doublons = 0;
        /** Coupures subies : `{ debut, fin }` (heures), `fin` une fois le flux rouvert. */
        this.coupures = [];
        this.echecs = [];
        this.minuteurs = [];
        this.numero = 0;
        this.ecouter();
    }

    /** Relève chaque événement brut du hub, avant la librairie (qui écarte ce qu'elle connaît déjà). */
    ecouter() {
        const suivre = this.api.tempsReel.suivre.bind(this.api.tempsReel);
        this.api.tempsReel.suivre = (abonnement, options = {}) => {
            this.flux = suivre(abonnement, {
                ...options,
                onOpen: () => {
                    this.ouvertLe = Date.now();
                    options.onOpen?.();
                },
                onEvenement: (ev) => {
                    this.recevoir(ev);
                    options.onEvenement?.(ev);
                },
            });
            return this.flux;
        };
        const signal = this.api.sessions.signal.bind(this.api.sessions);
        this.api.sessions.signal = async (groupe, data, options) => {
            const reponse = await signal(groupe, data, options);
            this.publies.push({ cle: `pos:${this.pseudo}:${data.donnees.n}`, t: data.donnees.e });
            return reponse;
        };
    }

    recevoir(ev) {
        const t = Date.now();
        const d = ev.donnees;
        let cle = null;
        let envoi = null;
        let genre = null;
        if (ev.type === 'partie.signal' && d.type === SIGNAL) {
            [genre, cle, envoi] = ['pos', `pos:${d.joueur}:${d.donnees?.n}`, d.donnees?.e];
        } else if (ev.type === 'partie.etat-partage') {
            [genre, cle, envoi] = ['etat', `etat:${d.version}`, d.etat?.charge?.e];
        }
        if (!cle) return;
        if (this.recus.has(cle)) {
            this.doublons += 1;
            return;
        }
        this.recus.set(cle, t);
        // Pendant la coupure de l'émetteur ou du receveur : le délai est celui de la coupure, pas du serveur (la librairie
        // retente un envoi échoué, le hub rejoue ce qui a été manqué)
        const pendant = (j) => j?.coupures.some((c) => envoi >= c.debut - 500 && envoi <= (c.fin ?? Infinity));
        const emetteur = genre === 'pos' ? this.essai.joueurs.get(d.joueur) : this.essai.joueurs.get(d.etat?.charge?.par);
        if (Number.isFinite(envoi) && !pendant(this) && !pendant(emetteur)) this.delais[genre].push(t - envoi);
    }

    /** Refait une action refusée par une limite de débit (429, comptée à part) ; toute autre erreur remonte. */
    async avecPatience(action, attente = 15_000) {
        for (let essai = 1; ; essai++) {
            try {
                return await action();
            } catch (e) {
                if (e.status !== 429 || essai >= 4) throw e;
                await pause(attente);
            }
        }
    }

    /** Connexion de l'invité et lancement de l'étape, comme le bouton « Jouer » du portail. */
    async arriver(etape) {
        const { token } = await this.avecPatience(() => this.api.auth.connecter({ pseudo: this.pseudo }));
        await this.essai.lancements.passer();
        const { url } = await this.avecPatience(() => this.api.portails.lancer(etape.id, token));
        await this.api.launch(new URL(url).searchParams.get('nv'));
        this.partie = this.api.multijoueur.partie();
        this.partie.onEtatPartage(() => {}); // comme un jeu qui s'en sert : relu à chaque reconnexion
        this.partie.onChange((etat, avant) => {
            if (avant.etape === 'lobby' && etat.etape === 'en_cours') this.partiLe = Date.now();
        });
    }

    async creer() {
        return (await this.avecPatience(() => this.partie.creer(this.pseudo))).code;
    }

    async rejoindre(code) {
        await this.essai.codes.passer();
        await this.avecPatience(() => this.partie.rejoindreParCode(code, this.pseudo));
    }

    /** Positions à la cadence du serveur, comme un joueur qui marche sans s'arrêter. */
    marcher() {
        const pas = this.partie.intervalleSignaux + 5; // juste au-dessus : chaque envoi part tout de suite
        this.minuteurs.push(setInterval(() => {
            if (this.partie.etat().etape !== 'en_cours') return;
            const n = ++this.numero;
            this.partie.signaler(SIGNAL, { x: (n * 37) % 5000, z: (n * 53) % 5000, a: n % 6283, n, e: Date.now() });
        }, pas));
    }

    /** Écrit l'état partagé : lecture, modification, écriture, reprise en cas de conflit (librairie). */
    async ecrire() {
        let e = 0;
        const { version } = await this.partie.etatPartage.modifier((etat) => {
            e = Date.now();
            return { ...etat, charge: { par: this.pseudo, e } };
        });
        this.publies.push({ cle: `etat:${version}`, t: e });
        return version;
    }

    /** Écrit l'état partagé toutes les `rythme` ms environ (décalé d'un joueur à l'autre). */
    ecrireSouvent(rythme) {
        const suite = () => {
            this.minuteurs.push(setTimeout(async () => {
                if (!this.coupee) await this.ecrire().catch((e) => this.echecs.push(`état partagé : ${e.code || e.message}`));
                if (this.minuteurs.length) suite();
            }, rythme * (0.7 + Math.random() * 0.6)));
        };
        suite();
    }

    get coupee() {
        return this.essai.reseau.ligne(this.connexion).coupee;
    }

    /** Présent sur le flux à cet instant (hors coupure) ? */
    ecoutait(t) {
        return this.ouvertDepuis !== undefined && t >= this.ouvertDepuis && !this.coupures.some((c) => t >= c.debut - 500 && t <= (c.fin ?? Infinity));
    }

    /**
     * Coupure de `duree` ms (réseau perdu : flux et appels), puis reprise. `pendant` : ce que font les autres.
     * Rend le temps de reprise (ms), du retour du réseau au flux rouvert.
     */
    async couper(duree, pendant = null) {
        const coupure = { debut: Date.now(), fin: null };
        this.coupures.push(coupure);
        this.essai.reseau.couper(this.connexion);
        await Promise.all([pause(duree), pendant?.()]);
        this.essai.reseau.retablir(this.connexion);
        const retour = Date.now();
        // Dans un navigateur, l'événement `online` fait relire l'état et relancer le flux : même appel ici (pas de page)
        this.flux.relancer();
        while (!(this.ouvertLe >= retour) && Date.now() - retour < 40_000) await pause(20);
        coupure.fin = Date.now();
        return coupure.fin - retour;
    }

    async partir() {
        this.minuteurs.splice(0).forEach((m) => { clearInterval(m); clearTimeout(m); });
        if (this.partie) await this.partie.quitter();
    }
}

/** Partie de joueurs simulés : le premier crée, les autres entrent par le code, le premier lance. */
export class Groupe {
    constructor(joueurs, { calme = false } = {}) {
        this.joueurs = joueurs;
        this.calme = calme;
    }

    async commencer(etape) {
        const [hote, ...autres] = this.joueurs;
        await Promise.all(this.joueurs.map((j) => j.arriver(etape)));
        const code = await hote.creer();
        await Promise.all(autres.map((j) => j.rejoindre(code)));
        // Flux de chacun ouvert avant le départ, comme des joueurs dans la salle d'attente
        for (let n = 0; n < 500 && this.joueurs.some((j) => !j.ouvertLe); n++) await pause(20);
        const debut = Date.now();
        await hote.partie.demarrer('charge');
        for (let n = 0; n < 500 && autres.some((j) => !j.partiLe); n++) await pause(20);
        for (const j of autres) j.delais.depart.push(j.partiLe ? j.partiLe - debut : 10_000);
        for (const j of this.joueurs) j.ouvertDepuis = Date.now();
    }

    jouer() {
        for (const j of this.joueurs) {
            if (!this.calme) j.marcher();
            j.ecrireSouvent(this.calme ? 5_000 : 10_000);
        }
    }

    /**
     * Bilan des publications acceptées entre `debut` et `fin` : chacune doit arriver chez chaque joueur de la partie.
     * `perdus` : jamais reçues par un joueur connecté ; `coupure` : publiées pendant qu'il était coupé, `retrouves` :
     * parmi elles, celles que le hub lui a rejouées.
     */
    bilan(debut, fin) {
        const b = { attendus: 0, perdus: 0, coupure: 0, retrouves: 0 };
        for (const { cle, t } of this.joueurs.flatMap((j) => j.publies)) {
            if (t < debut || t > fin) continue;
            for (const j of this.joueurs) {
                const recu = j.recus.has(cle);
                if (j.ecoutait(t)) {
                    b.attendus += 1;
                    if (!recu) b.perdus += 1;
                } else if (j.coupures.some((c) => t >= c.debut && t <= (c.fin ?? Infinity))) {
                    b.coupure += 1;
                    if (recu) b.retrouves += 1;
                }
            }
        }
        return b;
    }
}
