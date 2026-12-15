// Lien avec l'équipe (#347) : équipe locale (hors ligne) et équipe en ligne (sur la partie de la librairie).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { abandonnerAttentes, attendreAnnonce, BATTEMENT, equipeEnLigne, equipeLocale, estArbitre, SIGNAL_POSITION } from '../src/reseau/equipe.js';
import { Abandon, annonceAttendue } from '../src/logique/equipe.js';

test('équipe locale : le joueur et son bot ; modifier() applique et prévient les écouteurs ; un abandon ne change rien', async () => {
    const equipe = equipeLocale({ moi: 'vous', bot: 'Nellie' });
    assert.equal(equipe.enLigne, false);
    assert.deepEqual(equipe.joueurs().map(j => [j.nom, j.bot]), [['vous', false], ['Nellie', true]]);
    assert.deepEqual(equipe.presents(), ['vous']);
    assert.deepEqual(equipe.bots(), [{ id: 'bot-1', nom: 'Nellie', niveau: 'moyen' }], 'niveau moyen par défaut');
    assert.equal(equipeLocale({ moi: 'vous', bot: 'Nellie', niveau: 'difficile' }).bots()[0].niveau, 'difficile');
    const recus = [];
    const arret = equipe.onEtat((e) => recus.push(e));
    assert.deepEqual(await equipe.modifier((e) => ({ n: (e?.n ?? 0) + 1 })), { n: 1 });
    await equipe.modifier((e) => ({ n: e.n + 1 }));
    await assert.rejects(equipe.modifier(() => { throw new Abandon('vu'); }), Abandon);
    await Promise.resolve();
    assert.deepEqual(equipe.actuel(), { n: 2 });
    assert.deepEqual(recus, [{ n: 1 }, { n: 2 }]);
    arret();
    await equipe.modifier((e) => ({ n: e.n + 1 }));
    await Promise.resolve();
    assert.equal(recus.length, 2, 'désabonné');
});

test('équipe en ligne : état partagé par modifier(), positions par la brique de la librairie (signal pos, au nom d\'un bot)', async () => {
    const envoyes = [];
    let ecouteurPosition = null;
    let ecouteurEtat = null;
    let options = null;
    let arretees = 0;
    const partie = {
        etat: () => ({ moi: 'Ada', joueurs: [{ nom: 'Ada' }, { nom: 'Bao', parti: true }], presents: ['Ada', 'Bao'] }),
        bots: () => [],
        etatPartage: { modifier: async (fn) => ({ etat: fn({ n: 1 }), version: 2 }), actuel: () => ({ etat: { n: 1 }, version: 1 }) },
        onEtatPartage: (cb) => { ecouteurEtat = cb; return () => { ecouteurEtat = null; }; },
        // Brique positions (#369) : déduplication, battement et renvoi sont testés avec la librairie
        positions: (o) => {
            options = o;
            return {
                envoyer: (donnees, opts) => envoyes.push([donnees, opts]),
                onPosition: (cb) => { ecouteurPosition = cb; return () => {}; },
                oublier: () => {},
                arreter: () => { arretees += 1; },
            };
        },
    };
    const equipe = equipeEnLigne(partie);
    assert.deepEqual(options, { type: SIGNAL_POSITION, battement: BATTEMENT });
    assert.equal(BATTEMENT, 3000, 'battement de la malle : 3 s');
    assert.equal(equipe.moi(), 'Ada');
    assert.deepEqual(equipe.actuel(), { n: 1 });
    assert.deepEqual(await equipe.modifier((e) => ({ n: e.n + 1 })), { n: 2 });
    const etats = [];
    const arret = equipe.onEtat((e) => etats.push(e));
    ecouteurEtat({ etat: { n: 3 }, version: 3, joueur: 'Bao', moi: false });
    assert.deepEqual(etats, [{ n: 3 }]);
    arret();
    assert.equal(ecouteurEtat, null);
    equipe.signaler({ x: 1, y: 2, e: 0 });
    equipe.signaler({ x: 3, y: 4, e: 0 }, 'bot-1');
    assert.deepEqual(envoyes, [[{ x: 1, y: 2, e: 0 }, {}], [{ x: 3, y: 4, e: 0 }, { bot: 'bot-1' }]]);
    const positions = [];
    equipe.onPosition((nom, d) => positions.push([nom, d.x]));
    ecouteurPosition({ type: 'pos', joueur: 'Bao', donnees: { x: 5, y: 1, e: 0 }, moi: false, pilote: false });
    ecouteurPosition({ type: 'pos', joueur: 'Bao', donnees: 0, moi: false, pilote: false });
    assert.deepEqual(positions, [['Bao', 5]], 'données vides ignorées');
    equipe.arreter();
    assert.equal(arretees, 1, 'débrancher l\'équipe arrête la brique');
});

// --- Attente garantie des annonces (#428) ------------------------------------------------------------------------

/**
 * Partie de la librairie simulée : `attendre()` vérifie la condition sur l'état partagé du serveur à chaque relecture
 * (toutes les 5 ms ici), comme la librairie ; une publication manquée par le flux est rattrapée à la relecture suivante.
 */
function partieQuiRelit() {
    const serveur = { partage: null, attentes: [] };
    const partie = {
        etat: () => ({ moi: 'Ada', joueurs: [], presents: [] }),
        bots: () => [],
        etatPartage: { actuel: () => (serveur.connu ? { etat: serveur.connu } : null) },
        onEtatPartage: () => () => {},
        positions: () => ({ envoyer: () => {}, onPosition: () => () => {}, oublier: () => {}, arreter: () => {} }),
        attendre(condition, options) {
            serveur.attentes.push(options);
            return new Promise((fin) => {
                const minuteur = setInterval(() => {
                    if (options.signal?.aborted) { clearInterval(minuteur); fin(null); return; }
                    const valeur = condition({ etape: 'en_cours' }, serveur.partage);
                    if (valeur) { clearInterval(minuteur); serveur.connu = serveur.partage; fin(valeur); }
                }, 5);
            });
        },
    };
    return { serveur, equipe: equipeEnLigne(partie) };
}
const patienter = (ms) => new Promise((r) => setTimeout(r, ms));

test('attente garantie (#428) : état de départ manqué, puis entrepôt ouvert plus tôt par un coéquipier, rattrapés par la relecture', async () => {
    const { serveur, equipe } = partieQuiRelit();
    const attentes = new Map();
    const recus = [];
    // Partie lancée, l'état de départ de l'arbitre n'est pas arrivé (flux muet)
    assert.equal(attendreAnnonce(equipe, attentes, annonceAttendue(null, 0), (v) => recus.push(v)), true);
    assert.equal(attendreAnnonce(equipe, attentes, annonceAttendue(null, 0), (v) => recus.push(v)), false, 'une attente par annonce');
    await patienter(20);
    assert.deepEqual(recus, []);
    serveur.partage = { entrepot: 0, debut: 1000, fin: false };
    await patienter(20);
    assert.deepEqual(recus, [serveur.partage], 'état de départ relu');
    assert.deepEqual(serveur.attentes[0].nom, 'etat-depart');
    assert.equal(equipe.actuel(), serveur.partage, 'la plus récente connue de l’équipe');

    // Pause avant l'entrepôt 1 (ouverture à 31 000) : un coéquipier clique « Entrepôt suivant » à 12 000
    const pause = { entrepot: 1, debut: 31_000, fin: false };
    const annonce = annonceAttendue(pause, 10_000);
    assert.equal(annonce.delaiMax, 21_000, 'jusqu’à l’ouverture prévue, au plus');
    serveur.partage = pause;
    attendreAnnonce(equipe, attentes, annonce, (v) => recus.push(v));
    await patienter(20);
    assert.equal(recus.length, 1, 'rien de neuf pendant la pause');
    serveur.partage = { ...pause, debut: 12_000 };
    await patienter(20);
    assert.deepEqual(recus.at(-1), { entrepot: 1, debut: 12_000, fin: false }, 'ouverture avancée relue');
    assert.equal(serveur.attentes[1].delaiMax, 21_000);
    assert.equal(attentes.size, 0);
});

test('attente garantie (#428) : rien à attendre en jeu, à la fin ou hors ligne ; abandon quand l’équipe est débranchée', async () => {
    assert.equal(annonceAttendue({ entrepot: 0, debut: 1000, fin: false }, 5000), null, 'en jeu');
    assert.equal(annonceAttendue({ entrepot: 2, debut: 1000, fin: true }, 0), null, 'partie finie');
    assert.equal(attendreAnnonce(equipeLocale({ moi: 'vous', bot: 'Nellie' }), new Map(), annonceAttendue(null, 0), () => {}), false, 'hors ligne');
    const { serveur, equipe } = partieQuiRelit();
    const attentes = new Map();
    const recus = [];
    attendreAnnonce(equipe, attentes, annonceAttendue(null, 0), (v) => recus.push(v));
    abandonnerAttentes(attentes);
    assert.equal(attentes.size, 0);
    serveur.partage = { entrepot: 0, debut: 0, fin: false };
    await patienter(20);
    assert.deepEqual(recus, [], 'abandonnée : rien n’est appliqué');
    assert.ok(serveur.attentes[0].signal.aborted);
});

// --- Arbitre en veille (#441) ------------------------------------------------------------------------------------

test('arbitre en veille (#441) : l\'arbitre vient de la librairie ; celui qui se met en veille passe la main au suivant, et ne la reprend qu\'après relecture', () => {
    // Deux pages de la même partie : la librairie retire Ada (veille) puis la lui rend après relecture
    const joueurs = [{ nom: 'Ada' }, { nom: 'Bao' }];
    const vue = (moi) => ({
        etat: () => ({ moi, joueurs, presents: ['Ada', 'Bao'] }),
        arbitre: () => vue.arbitre,
        bots: () => [],
        etatPartage: { actuel: () => null },
        onEtatPartage: () => () => {},
        positions: () => ({ envoyer() {}, onPosition: () => () => {}, oublier() {}, arreter() {} }),
    });
    vue.arbitre = 'Ada';
    const ada = equipeEnLigne(vue('Ada'));
    const bao = equipeEnLigne(vue('Bao'));
    assert.deepEqual([estArbitre(ada), estArbitre(bao)], [true, false]);
    vue.arbitre = 'Bao';   // Ada en veille (ou revenue, état pas encore relu) : présence inchangée vue d'Ada
    assert.deepEqual([estArbitre(ada), estArbitre(bao)], [false, true], 'Bao prend la main, Ada ne fait plus rien');
    vue.arbitre = 'Ada';
    assert.deepEqual([estArbitre(ada), estArbitre(bao)], [true, false]);
    assert.equal(estArbitre(null), false, 'sans équipe');
    assert.equal(estArbitre(equipeLocale({ moi: 'vous', bot: 'Robot' })), true, 'hors ligne : toujours arbitre');
});
