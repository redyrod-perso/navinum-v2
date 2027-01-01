// Règles de « La tour du sonneur », jouées sans écran : montée, chute, portes, planches, pigeons, gouttes, nuit, vitesse douce, caméra, réglages.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PAS } from '../src/commun/boucle.js';
import { creerSuite } from '../src/commun/dessin.js';
import { creerCamera } from '../src/tour-du-sonneur/camera.js';
import { COTE, DECORS, RANGEE, TOUR, construireTour, ecart, modulo } from '../src/tour-du-sonneur/parcours.js';
import { DEFAUTS, normaliser } from '../src/tour-du-sonneur/reglages.js';
import { FINAL, creerPartie } from '../src/tour-du-sonneur/regles.js';

const RIEN = { gauche: false, droite: false, saut: false };
const DROITE = { ...RIEN, droite: true };
const etage = (decor, reste = {}) => ({ decor, nom: decor, pigeons: 0, gouttes: 0, planches: true, ...reste });

/** Monte de planche en planche vers la suivante, comme un joueur qui regarde où il va ; `retard` : plus longue hésitation avant de repartir (pas). */
function creerRobot(partie, retard = 0, graine = 5) {
    const alea = creerSuite(graine);
    const { plateformes, cloche } = partie.tour;
    let i = 0;
    let attente = 0;
    return () => {
        const { joueur } = partie;
        if (joueur.porte || partie.final) return RIEN;
        if (joueur.sol && plateformes[i] !== joueur.sol) { i = plateformes.indexOf(joueur.sol); attente = Math.trunc(alea() * retard); }
        const p = plateformes[i];
        const suivante = plateformes[i + 1];
        const vers = (u, marge) => { const e = ecart(u, joueur.u); return Math.abs(e) < marge ? 0 : Math.sign(e); };
        let sens = 0;
        let saut = false;
        if (!suivante) sens = vers(cloche, 6);
        else if (p.porte !== null && suivante.rangee === p.rangee) {
            sens = vers(p.porte, 4);
            saut = !sens && Math.abs(joueur.vu) < 20;
        } else if (suivante.plein) saut = true;
        else {
            const [u0, u1] = partie.bords(suivante);
            const e = ecart((u0 + u1) / 2, joueur.u);
            const cote = Math.sign(e);
            const vide = Math.abs(e) - (u1 - u0) / 2;
            sens = vide > -8 ? cote : 0;
            saut = vide < 22; // on passe à travers une planche par-dessous
        }
        if (joueur.sol && attente > 0 && !p.cede) { attente -= 1; return RIEN; }
        return { gauche: sens < 0, droite: sens > 0, saut: saut && Boolean(joueur.sol) };
    };
}

function creer(reglages = {}, douce = false) {
    const annonces = [];
    const partie = creerPartie({ reglages: normaliser(reglages), douce, annoncer: (type, d) => annonces.push([type, d]) });
    return { partie, annonces, nombre: (type) => annonces.filter(([t]) => t === type).length, fin: () => annonces.find(([t]) => t === 'fini')?.[1] };
}

function jouer(reglages, { douce, retard, graine, joueur, max = 1500 } = {}) {
    const p = creer(reglages, douce);
    const entrees = joueur ?? creerRobot(p.partie, retard, graine);
    let pas = 0;
    while (!p.fin() && pas < max / PAS) { p.partie.avancer(PAS, entrees()); pas += 1; }
    return { ...p, secondes: pas * PAS };
}
const pendant = (partie, secondes, entrees = RIEN) => { for (let t = 0; t < secondes; t += PAS) partie.avancer(PAS, entrees); };
/** Pose le joueur sur une planche, à l'arrêt. */
const poser = (partie, p, u = (p.u0 + p.u1) / 2) => Object.assign(partie.joueur, { u: modulo(u), alt: p.alt, sol: p, vu: 0, vy: 0 });

test('la tour livrée se grimpe, même en hésitant et sans éviter les pigeons', () => {
    for (const retard of [0, 20, 45, 90]) {
        let perdues = 0;
        for (let graine = 97; graine <= 97 * 30; graine += 97) {
            const { fin, partie, nombre } = jouer({}, { retard, graine });
            assert.equal(nombre('fini'), 1);
            if (!fin().gagne) { perdues += 1; continue; }
            assert.ok(nombre('porte') >= 2);
            assert.equal(partie.joueur.sol.matiere, 'haut');
        }
        // Aucun endroit où l'on est renversé à chaque passage : la planche d'arrivée garde un coin hors du trajet du pigeon
        assert.ok(perdues <= 2, `${perdues} parties perdues sur 30, hésitation ${retard}`);
    }
});

test('toutes les tours réglables se grimpent : de un à quatre étages, tous les obstacles, vitesse douce ou non', () => {
    const suites = DECORS.flatMap((a) => [[a], ...DECORS.flatMap((b) => [[a, b], [a, b, a], [a, b, b, a]])]);
    for (const suite of suites) {
        for (const reste of [{}, { pigeons: 3, gouttes: 3 }, { planches: false }]) {
            for (const douce of [false, true]) {
                const { fin } = jouer({ etages: suite.map((d) => etage(d, reste)), duree: 90 }, { douce, retard: 10 });
                assert.equal(fin()?.gagne, true, `${suite} ${JSON.stringify(reste)} douce ${douce}`);
            }
        }
    }
});

test('parcours : rangées dans l’ordre, portes par deux et au milieu d’un mur, cloche au milieu d’un mur', () => {
    for (const decor of DECORS) {
        const { plateformes, portes, cloche, hauteur } = construireTour([etage(decor), etage(decor)]);
        plateformes.forEach((p, i) => assert.ok(i === 0 || [0, 1].includes(p.rangee - plateformes[i - 1].rangee)));
        assert.equal(portes.length, 4);
        for (const p of portes) {
            assert.equal(portes.filter((q) => q.rangee === p.rangee).length, 2);
            assert.equal(p.porte % COTE, COTE / 2);
        }
        assert.equal(cloche % COTE, COTE / 2);
        assert.equal(hauteur, plateformes.at(-1).rangee * RANGEE);
    }
});

test('sans bouger, la nuit tombe : perdu, une seule fois ; les dernières secondes sont annoncées', () => {
    const { fin, secondes, nombre } = jouer({}, { joueur: () => RIEN });
    assert.deepEqual([fin().gagne, fin().presque], [false, false]);
    assert.ok(Math.abs(secondes - 96 - FINAL.perdu) < 0.1, `${secondes} s`);
    assert.deepEqual([nombre('fini'), nombre('nuit'), nombre('alerte')], [1, 1, 10]);
});

test('une chute ramène plus bas, jamais plus bas que le palier d’où l’on vient', () => {
    const { partie } = creer({ etages: [etage('chantier'), etage('fabrique')] });
    const palier = partie.tour.plateformes.find((p) => p.matiere === 'palier');
    const planche = partie.tour.plateformes.find((p) => p.rangee === 11);
    poser(partie, planche);
    pendant(partie, 1.5, DROITE);
    assert.equal(partie.joueur.sol, palier);
    assert.equal(partie.final, null);
});

test('saut : un par appui, encore possible juste après le bord, et retenu s’il est demandé un peu tôt', () => {
    const { partie, nombre } = creer();
    partie.avancer(PAS, { ...RIEN, saut: true });
    assert.equal(nombre('saut'), 1);
    pendant(partie, 0.3);
    partie.avancer(PAS, { ...RIEN, saut: true });
    pendant(partie, 1);
    assert.equal(nombre('saut'), 1, 'pas de double saut');
    assert.equal(partie.joueur.alt, 0);

    const planche = partie.tour.plateformes[1];
    poser(partie, planche, planche.u1 + 2);
    while (partie.joueur.sol) partie.avancer(PAS, DROITE);
    pendant(partie, 0.05, DROITE);
    partie.avancer(PAS, { ...DROITE, saut: true });
    assert.equal(nombre('saut'), 2, 'rattrapé au bord');

    while (partie.joueur.vy > -150 || partie.joueur.alt > 12) partie.avancer(PAS, RIEN);
    partie.avancer(PAS, { ...RIEN, saut: true });
    pendant(partie, 0.12);
    assert.equal(nombre('saut'), 3, 'demandé juste avant de toucher le sol');
});

test('porte : elle traverse la tour dans les deux sens ; à côté, on saute', () => {
    const { partie, nombre } = creer();
    const [a, b] = partie.tour.portes;
    for (const [depuis, vers] of [[a, b], [b, a]]) {
        poser(partie, depuis, depuis.porte);
        partie.avancer(PAS, { ...RIEN, saut: true });
        pendant(partie, 1.2);
        assert.deepEqual([partie.joueur.u, partie.joueur.sol, partie.joueur.alt], [vers.porte, vers, vers.alt]);
    }
    assert.deepEqual([nombre('porte'), nombre('saut')], [2, 0]);
    poser(partie, a, a.porte + 12);
    partie.avancer(PAS, { ...RIEN, saut: true });
    assert.deepEqual([nombre('porte'), nombre('saut')], [2, 1]);
});

test('planche qui cède : elle tremble, tombe avec le joueur, puis revient ; réglage « planches » coupé, elle tient', () => {
    const { partie, nombre } = creer();
    const planche = partie.tour.plateformes.find((p) => p.cede);
    poser(partie, planche);
    pendant(partie, 0.5);
    assert.equal(partie.joueur.sol, planche);
    pendant(partie, 0.4);
    assert.deepEqual([nombre('tremble'), nombre('cede')], [1, 1]);
    assert.notEqual(partie.joueur.sol, planche);
    pendant(partie, 2.7);
    assert.equal(planche.tombee, 0);
    assert.equal(creer({ etages: [etage('chantier', { planches: false })] }).partie.tour.plateformes.some((p) => p.cede), false);
});

test('pigeon et goutte : ils font reculer, sans rien enlever d’autre, puis laissent souffler', () => {
    const { partie, nombre } = creer();
    const [pigeon] = partie.pigeons();
    const planche = partie.tour.plateformes.find((p) => p.alt === pigeon.alt);
    poser(partie, planche, pigeon.u);
    partie.avancer(PAS, RIEN);
    assert.equal(nombre('touche'), 1);
    pigeon.u = partie.joueur.u;
    pendant(partie, 0.3);
    assert.equal(nombre('touche'), 1, 'protégé juste après');

    const autre = creer({ etages: [etage('fabrique', { gouttes: 1 })] });
    const [goutte] = autre.partie.tour.gouttes;
    autre.partie.joueur.u = goutte.u;
    pendant(autre.partie, 4);
    assert.equal(autre.nombre('touche'), 1);
    assert.equal(autre.partie.final, null);
});

test('vitesse douce : journée plus longue, planches plus larges, aucun pigeon ; changée en route, la part de jour reste la même', () => {
    const { partie } = creer();
    pendant(partie, 30);
    const part = partie.reste / partie.total;
    const planche = partie.tour.plateformes[1];
    const [u0] = partie.bords(planche);
    partie.adoucir(true);
    partie.adoucir(true);
    assert.ok(Math.abs(partie.reste / partie.total - part) < 1e-9);
    assert.ok(partie.total > 170 && partie.allure < 1 && partie.bords(planche)[0] < u0);
    assert.equal(partie.pigeons().length, 0);
    partie.adoucir(false);
    assert.ok(Math.abs(partie.total - 96) < 1e-9);
    assert.deepEqual([partie.allure, partie.pigeons().length], [1, 2]);
});

test('caméra : un quart de tour par angle, et la face du joueur est toujours devant à l’arrêt', () => {
    for (const reduit of [false, true]) {
        const { partie } = creer();
        const camera = creerCamera(reduit);
        const suivre = (secondes, entrees) => { for (let t = 0; t < secondes; t += PAS) { partie.avancer(PAS, entrees); camera.suivre(PAS, partie.joueur); } };
        suivre(TOUR / 66 + 0.5, DROITE);
        assert.equal(Math.round(camera.theta / 90) >= 4, true, `${camera.theta}`);
        suivre(1.5, { ...RIEN, gauche: true });
        for (const [de, vers] of [[0, 1], [1, 0]]) {
            const portes = partie.tour.portes;
            poser(partie, portes[de], portes[de].porte);
            suivre(1.5, RIEN);
            partie.joueur.avance = 0;
            suivre(PAS / 2, { ...RIEN, saut: true });
            suivre(2.5, RIEN);
            assert.equal(partie.joueur.u, portes[vers].porte);
            assert.equal(camera.face, Math.floor(portes[vers].porte / COTE));
        }
        const face = ((Math.round(camera.theta / 90) % 4) + 4) % 4;
        assert.equal(face, camera.face);
        assert.ok(Math.abs(camera.theta / 90 - Math.round(camera.theta / 90)) < 0.01);
        assert.ok(Math.abs(camera.alt - partie.joueur.alt) < 1);
    }
});

test('réglages : valeurs absentes, fausses ou hors bornes remplacées', () => {
    assert.deepEqual(normaliser(), DEFAUTS);
    for (const faux of [null, 'x', { etages: [] }, { etages: 'x', duree: null, bravo: ' ' }]) assert.deepEqual(normaliser(faux), DEFAUTS);
    const { duree, etages } = normaliser({ duree: 5, etages: [null, { decor: 'fusee', pigeons: 12, gouttes: -1, planches: 'non' }, {}, {}, {}, {}] });
    assert.equal(duree, 30);
    assert.equal(etages.length, 4);
    assert.deepEqual(etages[1], { decor: 'chantier', nom: 'Étage 2', annonce: '', pigeons: 3, gouttes: 0, planches: true });
});
