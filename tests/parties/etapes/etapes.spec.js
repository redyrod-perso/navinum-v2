// Parties sur les vraies étapes du portail (#449) : `bin/parties-test --etapes` (l'une après l'autre) ou `--ensemble`
// (toutes en même temps). Plan : plans/charge.md.
import path from 'node:path';
import { test as base, expect } from '@playwright/test';
import { adresses } from '../lib/adresses.js';
import { appareilsDe } from '../lib/appareils.js';
import { PREFIXE } from '../lib/invites.js';
import { JEUX, trouverEtape } from '../lib/jeux.js';
import { manques, serie, texteSerie } from '../lib/mesures.js';
import { fermerNavigateurs, ouvrirAppareil } from '../lib/navigateurs.js';
import { creerJoueurReutilise, creerPartie, ecranEntree, fermerTout, imagesParSeconde, ouvrirEtape, ralentir, rejoindreParCode } from '../lib/navinum.js';
import { mesurer, noterAppareil } from '../lib/rapport.js';
import { ACTIONS } from './jeux.js';
import { boutonsHorsEcran, decalageHorloge, erreursDuJeu, signalerEnJeu, suivreApi, suivreFlux } from './suivi.js';

const { navinum } = adresses();
const DUREE = Number(process.env.NAVINUM_DUREE || 60) * 1000;
const demandes = (process.env.NAVINUM_JEUX || Object.keys(JEUX).join(',')).split(',');

const SEUILS = { chargement: 5_000, scene: 30_000, entree: 2_000, reception: 1_000, api: 1_000 };

const test = base.extend({
    menage: [async ({}, use) => {
        await use();
        await fermerTout();
        await fermerNavigateurs();
    }, { auto: true }],
});
test.describe.configure({ mode: 'parallel', timeout: DUREE + 300_000 });

/** Quitte par le bouton du jeu, puis ferme la page comme un onglet qu'on quitte (départ envoyé au serveur). */
async function partir(joueur, actions) {
    await actions.quitter?.(joueur).catch(() => {});
    await joueur.page.waitForTimeout(500);
    await joueur.page.goto('about:blank').catch(() => {});
}

for (const [rang, jeu] of demandes.entries()) {
    test(jeu, async ({}, testInfo) => {
        const actions = ACTIONS[jeu];
        const etape = trouverEtape(await (await fetch(`${navinum}/api/portail/catalogue`)).json(), jeu);
        expect(etape, `étape de « ${jeu} » dans le catalogue`).toBeTruthy();
        const decalage = await decalageHorloge();
        const appareils = appareilsDe(rang, { choix: process.env.NAVINUM_APPAREILS, tour: Number(process.env.NAVINUM_TOUR || 1), paysage: actions.paysage });

        const joueurs = await Promise.all(appareils.map(async (appareil, i) => {
            const context = await ouvrirAppareil(appareil, { scene3d: JEUX[jeu].scene3d });
            const joueur = await creerJoueurReutilise(context, `${PREFIXE} ${jeu} ${'ABCDEFGH'[i]}`);
            if (appareil.lent) await ralentir(joueur);
            return Object.assign(joueur, { appareil, api: suivreApi(joueur), flux: await suivreFlux(joueur) });
        }));
        for (const j of joueurs) await mesurer(testInfo, j.pseudo.at(-1), j.appareil.libelle, { unite: '' });

        const horsEcran = new Map();
        const capturer = async (moment, qui = joueurs) => {
            for (const j of qui) {
                for (const nom of await boutonsHorsEcran(j.page).catch(() => [])) horsEcran.set(`${nom} (${j.appareil.nom}, ${moment})`, j);
                // Une scène 3D en rendu logiciel peut mettre longtemps à se laisser photographier : jamais bloquant
                await j.page.screenshot({ path: path.join('resultats', 'captures', process.env.NAVINUM_LANCEMENT, `${jeu}-${moment}-${j.appareil.nom}.png`), timeout: 10_000 }).catch(() => {});
            }
        };

        const fin = { partie: 0 };
        let parties = 0;
        const fenetres = [];
        do {
            for (const j of joueurs) {
                const ms = await ouvrirEtape(j, etape, { pret: (page) => ecranEntree(page) });
                j.chargement ??= ms;
                if (!parties) await mesurer(testInfo, `chargement ${j.pseudo.at(-1)}`, ms, { seuil: j.appareil.lent ? 2 * SEUILS.chargement : SEUILS.chargement });
            }
            if (!parties) await capturer('entree');
            const [hote, ...autres] = joueurs;
            const code = await creerPartie(hote);
            for (const j of autres) {
                const ms = await rejoindreParCode(j, code, hote);
                if (!parties) await mesurer(testInfo, `entrée de ${j.pseudo.at(-1)} vue par A`, ms, { seuil: SEUILS.entree });
            }
            const lancement = Date.now();
            await actions.lancer(joueurs, {
                noter: async (...mesure) => { if (!parties) await mesurer(testInfo, ...mesure); },
                capturer: async (...vue) => { if (!parties) await capturer(...vue); },
            });
            if (!parties) await mesurer(testInfo, 'tous en jeu après « Lancer »', Date.now() - lancement, { seuil: SEUILS.scene });
            if (!parties) signalerEnJeu();
            fin.partie ||= Date.now() + DUREE;
            const debut = Date.now();
            const finie = async (j) => Boolean(actions.finie) && actions.finie(j.page).first().isVisible().catch(() => false);
            const capture = parties ? null : joueurs[0].page.waitForTimeout(Math.min(3_000, DUREE / 2)).then(async () => {
                await Promise.all(joueurs.map(async (j) => { j.images = await imagesParSeconde(j.page).catch(() => null); }));
                await capturer('jeu');
            });
            await Promise.all(joueurs.map(async (j) => {
                while (Date.now() < fin.partie && !(await finie(j))) await actions.tour(j);
            }));
            await capture;
            fenetres.push([debut, Date.now()]);
            parties += 1;
            for (const j of joueurs) await partir(j, actions);
        } while (Date.now() < fin.partie - 15_000);

        // Réception : de la publication (heure du serveur) à l'arrivée dans chaque navigateur, pendant le jeu
        const enJeu = (ev) => fenetres.some(([d, f]) => ev.t >= d && ev.t <= f);
        for (const j of joueurs) {
            const s = serie(j.flux.evenements.filter(enJeu).map((ev) => ev.t - (Date.parse(ev.date) - decalage)));
            j.reception = s.p95;
            await mesurer(testInfo, `réception chez ${j.pseudo.at(-1)}, 95e centile`, s.p95, { seuil: SEUILS.reception });
            await mesurer(testInfo, `réception chez ${j.pseudo.at(-1)} (médiane / 95e centile / max)`, texteSerie(s), { unite: '' });
        }
        const [a, b] = joueurs;
        const perdus = fenetres.map(([d, f]) => manques(a.flux.evenements, b.flux.evenements, d, f)).reduce((s, m) => ({ a: s.a + m.a, b: s.b + m.b }), { a: 0, b: 0 });
        await mesurer(testInfo, 'événements reçus par un joueur et pas par l\'autre', perdus.a + perdus.b, { unite: '', seuil: 0 });
        const toutes = joueurs.flatMap((j) => j.api.toutes);
        const natures = joueurs.map((j) => j.api.natures()).reduce((s, n) => Object.fromEntries(Object.keys(s).map((c) => [c, s[c] + n[c]])));
        const s = serie(toutes.map((r) => r.duree));
        await mesurer(testInfo, 'API, 95e centile', s.p95, { seuil: SEUILS.api });
        await mesurer(testInfo, 'API (médiane / 95e centile / max)', texteSerie(s), { unite: '' });
        await mesurer(testInfo, 'réponses 5xx ou absentes', natures.serveur + natures['sans-reponse'], { unite: '', seuil: 0 });
        await mesurer(testInfo, 'autres réponses', `${natures.limite} limites de débit (429), ${natures.conflit} conflits (409), ${natures.refus} autres 4xx`, { unite: '' });
        await mesurer(testInfo, 'parties jouées', parties, { unite: '' });
        await mesurer(testInfo, 'boutons hors de l\'écran', horsEcran.size, { unite: horsEcran.size ? `: ${[...horsEcran.keys()].join(', ')}` : '', seuil: 0 });
        for (const j of joueurs) {
            const boutons = [...horsEcran].filter(([, qui]) => qui === j).map(([nom]) => nom);
            await noterAppareil(testInfo, { appareil: j.appareil.libelle, jeu, chargement: j.chargement, images: j.images ?? null, reception: j.reception, erreurs: erreursDuJeu(j).length, boutons });
        }
        for (const j of joueurs) expect.soft(erreursDuJeu(j), `erreurs du jeu chez ${j.pseudo}, ${j.appareil.libelle}`).toEqual([]);
    });
}
