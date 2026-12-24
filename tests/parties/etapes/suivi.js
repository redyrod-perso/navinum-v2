/**
 * Ce que vit un joueur dans son navigateur (#449) : réponses de l'API, événements du hub, boutons
 * hors de l'écran. Rien ici n'est propre à un jeu.
 */
import fs from 'node:fs';
import { adresses } from '../lib/adresses.js';
import { Reponses } from '../lib/mesures.js';

const { navinum } = adresses();

/** Erreurs de navigation, pas du serveur : requête abandonnée par la page (départ, flux fermé). */
const ABANDON = /ABORTED/;

/** Une ligne au lanceur (`etapes/lancer.js`) : statut d'une réponse, ou `jeu`. */
const prevenir = (ligne) => process.env.NAVINUM_SUIVI && fs.appendFileSync(process.env.NAVINUM_SUIVI, `${ligne}\n`);

/** Partie chargée et en cours : le lanceur sépare la charge du PC pendant les chargements et pendant le jeu. */
export const signalerEnJeu = () => prevenir('jeu');

/** Réponses de l'API reçues par la page (hors flux du hub), aussi comptées par le garde-fou du lanceur. */
export function suivreApi(joueur) {
    const reponses = new Reponses();
    const noter = (requete, statut, duree) => {
        const url = new URL(requete.url());
        if (url.origin !== navinum || !url.pathname.startsWith('/api/')) return;
        reponses.noter(requete.method(), url.pathname, statut, duree);
        prevenir(statut ?? 'aucune');
    };
    joueur.page.on('requestfinished', async (requete) => {
        const reponse = await requete.response().catch(() => null);
        if (reponse) noter(requete, reponse.status(), Math.max(0, requete.timing().responseEnd));
    });
    joueur.page.on('requestfailed', (requete) => {
        if (!joueur.horsLigne && !ABANDON.test(requete.failure()?.errorText ?? '')) noter(requete, null, 0);
    });
    return reponses;
}

/**
 * Événements du hub reçus par la page : `{ id, type, date, t }` (`date` : publication, heure du serveur ; `t` : réception,
 * heure de ce PC). Le flux est dédoublé dans la page (heure de réception sans passer par le
 * protocole DevTools, contrairement à `tempsReel()`) : le jeu lit le sien normalement. À appeler avant d'ouvrir le jeu.
 */
export async function suivreFlux(joueur) {
    const flux = { evenements: [], ouvertures: 0 };
    await joueur.context.exposeFunction('__essaiEvenement', (ev) => { if (ev) flux.evenements.push(ev); else flux.ouvertures += 1; });
    await joueur.context.addInitScript(() => {
        const vrai = window.fetch.bind(window);
        const lire = async (corps) => {
            const lecteur = corps.pipeThrough(new TextDecoderStream()).getReader();
            for (let tampon = ''; ;) {
                const { value, done } = await lecteur.read();
                if (done) return;
                const blocs = (tampon + value).split('\n\n');
                tampon = blocs.pop();
                for (const bloc of blocs) {
                    const donnees = bloc.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5)).join('\n');
                    try {
                        const { id, type, date } = JSON.parse(donnees);
                        if (date) window.__essaiEvenement({ id, type, date, t: Date.now() });
                    } catch { /* maintien de la connexion */ }
                }
            }
        };
        window.fetch = async (...args) => {
            const reponse = await vrai(...args);
            if (!reponse.ok || !reponse.body || !reponse.headers.get('content-type')?.includes('event-stream')) return reponse;
            const [jeu, essai] = reponse.body.tee();
            window.__essaiEvenement(null);
            lire(essai).catch(() => {}); // flux coupé
            return new Response(jeu, { status: reponse.status, headers: reponse.headers });
        };
    });
    return flux;
}

/** Décalage (ms) entre l'horloge du serveur et celle de ce PC : la mesure à l'aller-retour le plus court, comme la librairie. */
export async function decalageHorloge() {
    let meilleure = null;
    for (let n = 0; n < 4; n++) {
        const depart = Date.now();
        const { maintenant } = await (await fetch(`${navinum}/api/horloge`)).json();
        const arrivee = Date.now();
        if (!meilleure || arrivee - depart < meilleure.duree) meilleure = { duree: arrivee - depart, decalage: maintenant - (depart + arrivee) / 2 };
    }
    return meilleure.decalage;
}

/**
 * Boutons visibles qu'on ne peut pas atteindre : hors de l'écran, sans défilement (page ou zone) qui y mène. Fenêtre modale
 * ouverte : ses boutons seulement, le reste de la page est inerte.
 * @returns {Promise<string[]>} noms des boutons
 */
export function boutonsHorsEcran(page) {
    return page.evaluate(() => {
        const defile = (el, axe) => {
            const { overflowX, overflowY } = getComputedStyle(el);
            return axe === 'x' ? /auto|scroll/.test(overflowX) && el.scrollWidth > el.clientWidth : /auto|scroll/.test(overflowY) && el.scrollHeight > el.clientHeight;
        };
        const atteignable = (el, axe) => {
            for (let p = el; p && p !== document.documentElement; p = p.parentElement) {
                if (p !== el && defile(p, axe)) return true;
                if (getComputedStyle(p).position === 'fixed') return false;
            }
            const racine = document.scrollingElement;
            if (axe === 'x') return racine.scrollWidth > innerWidth + 1;
            return racine.scrollHeight > innerHeight + 1 && getComputedStyle(document.body).overflowY !== 'hidden' && getComputedStyle(document.documentElement).overflowY !== 'hidden';
        };
        const devant = [...document.querySelectorAll('dialog:modal')].at(-1) ?? document;
        return [...devant.querySelectorAll('button, [role="button"], a.nv-bouton')].filter((b) => {
            const r = b.getBoundingClientRect();
            if (r.width < 2 || r.height < 2 || b.disabled || b.closest('[inert], [aria-hidden="true"]') || !b.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
            const x = r.left < -2 || r.right > innerWidth + 2;
            const y = r.top < -2 || r.bottom > innerHeight + 2;
            return (x && !atteignable(b, 'x')) || (y && !atteignable(b, 'y'));
        }).map((b) => (b.getAttribute('aria-label') || b.textContent || '?').trim().slice(0, 40));
    });
}

/** Erreurs de la console sans celles déjà comptées ailleurs (réponses 4xx et 5xx de l'API, dont les 429). */
export const erreursDuJeu = (joueur) => joueur.erreurs.filter((e) => !/Failed to load resource|status of \d{3}|net::ERR_/i.test(e));

