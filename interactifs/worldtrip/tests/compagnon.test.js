// Compagnon de voyage (#484) : suivre, réapparaître, « Où aller ? », cadence des paroles, bulle, présence.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    AIDE, A_COTE, CADENCE, CADENCE_GUIDE, COMPAGNON_PAR_DEFAUT, DUREE_REGARD, ERREURS_AVANT_INDICE, GESTES, IMMOBILE, SUIVI, arreterGuide, cadenceParoles, choisirCible, compagnonPresent, dureeBulle,
    faireGeste, guider, lireCompagnon, nouveauCompagnon, pasCompagnon, placerBulle, pointDeReapparition, reactionAuVerdict,
    EN_VUE, coteDuBut, direCote, ecarterBulle, montrerDirection, suiviAide, veilleImmobile,
} from '../src/logique/compagnon.js';
import { obstaclesAuSol, pasPersonnage, touche } from '../src/logique/deplacement.js';
import { PORTEE, distance } from '../src/logique/proximite.js';
import { ligneLibre } from '../src/logique/trajet.js';

const plan = JSON.parse(readFileSync(new URL('../src/scenes/marche/plan.json', import.meta.url)));
const obstacles = obstaclesAuSol(plan.obstacles);
const { limites } = plan;
const contexte = { obstacles, limites };
const IMAGE = 1 / 30;

/** Fait tourner le compagnon `n` images, le joueur restant `joueur` (ou bougé par `bouger(joueur, k)`) ; rend les événements. */
function simuler(c, joueur, n, { bouger = null, debut = 0, visible } = {}) {
    const evenements = [];
    for (let k = 0; k < n; k++) {
        if (bouger) bouger(joueur, k);
        const maintenant = debut + k * IMAGE * 1000;
        evenements.push(...pasCompagnon(c, joueur, { ...contexte, dt: IMAGE, maintenant, visible }));
    }
    return evenements;
}

test('configuration : actif et « Lou » par défaut, valeurs invalides signalées et remplacées', () => {
    assert.deepEqual(lireCompagnon(undefined), COMPAGNON_PAR_DEFAUT);
    assert.deepEqual(lireCompagnon({ actif: false, nom: ' Zia ' }), { actif: false, nom: 'Zia' });
    const signales = [];
    assert.deepEqual(lireCompagnon({ actif: 'non', nom: 'x'.repeat(21) }, (m) => signales.push(m)), COMPAGNON_PAR_DEFAUT);
    assert.equal(signales.length, 2);
    assert.deepEqual(lireCompagnon([], () => {}), COMPAGNON_PAR_DEFAUT);
});

test('présent quand il est actif, seul comme à plusieurs (#691)', () => {
    assert.equal(compagnonPresent({ actif: true }), true);
    assert.equal(compagnonPresent({ actif: false }), false);
    assert.equal(compagnonPresent(null), false);
});

test('il apparaît à côté du joueur, ou derrière lui, sur un endroit libre, de préférence hors du champ de la caméra', () => {
    const joueur = { ...plan.depart, allure: 'repos' };
    const c = nouveauCompagnon(joueur, contexte);
    const d = distance(c, joueur);
    assert.ok(d >= Math.hypot(A_COTE.cote, A_COTE.devant) - 1e-6 && d <= SUIVI.loin + 1e-6, `à ${d} m`);
    assert.ok(!obstacles.some((o) => touche(c.x, c.z, 0.25, o)));
    // Derrière : à l'opposé de sa direction (angle 0 = vers +z)
    const p = pointDeReapparition({ x: 0, z: 8, angle: 0 }, contexte);
    assert.ok(p.z < 8, 'derrière le joueur qui regarde vers +z');
    // Le point juste derrière est « visible » : il en prend un autre
    const cache = pointDeReapparition({ x: 0, z: 8, angle: 0 }, { ...contexte, visible: (q) => q.z < 7 && Math.abs(q.x) < 0.5 });
    assert.ok(!(cache.z < 7 && Math.abs(cache.x) < 0.5));
    assert.ok(ligneLibre({ x: 0, z: 8 }, cache, obstacles, limites));
});

test('suivre : il rejoint le joueur qui s’éloigne, s’arrête entre 1,5 et 3 m, ne le bloque jamais', () => {
    const joueur = { x: 0, z: 8, angle: Math.PI, allure: 'repos' };
    const c = nouveauCompagnon(joueur, contexte);
    // Le joueur marche 3 s vers l'est (le long du quai)
    simuler(c, joueur, 90, { bouger: (j) => { j.x += 2.2 * IMAGE; j.allure = 'marche'; } });
    assert.ok(distance(c, joueur) <= SUIVI.loin + 1.5, `resté à ${distance(c, joueur)} m`);
    joueur.allure = 'repos';
    simuler(c, joueur, 90, { debut: 3000 });
    const d = distance(c, joueur);
    assert.ok(d >= SUIVI.pres - 0.3 && d <= SUIVI.loin, `arrêté à ${d} m`);
    assert.equal(c.allure, 'repos');
    // Le joueur passe à travers le compagnon : ses obstacles ne le contiennent pas
    const pas = pasPersonnage(joueur, { x: 0, y: -1, intensite: 1 }, { lacet: Math.atan2(c.x - joueur.x, c.z - joueur.z), course: false, dt: 1, obstacles, limites });
    assert.ok(pas.vitesse > 2, 'le joueur avance, même vers le compagnon');
});

test('suivre : il court quand le joueur court, et contourne la fontaine', () => {
    // Joueur au nord de la fontaine (cercle de 2,1 m en 0, -2), compagnon au sud : la ligne droite est coupée
    const joueur = { x: 0, z: -6, angle: 0, allure: 'course' };
    const c = { ...nouveauCompagnon({ x: 0, z: 3, angle: 0 }, contexte), x: 0, z: 2.5 };
    assert.ok(!ligneLibre(c, joueur, obstacles, limites));
    let course = false;
    for (let k = 0; k < 150; k++) {
        pasCompagnon(c, joueur, { ...contexte, dt: IMAGE, maintenant: k * IMAGE * 1000 });
        if (c.allure === 'course') course = true;
        assert.ok(Math.hypot(c.x, c.z + 2) >= 2.1, 'jamais dans la fontaine');
    }
    assert.ok(course, 'il a couru');
    assert.ok(distance(c, joueur) <= SUIVI.loin, `à ${distance(c, joueur)} m`);
});

test('à plus de 15 m, ou coincé 3 s, il réapparaît derrière le joueur', () => {
    const joueur = { x: 0, z: 8, angle: Math.PI, allure: 'repos' };
    const c = nouveauCompagnon(joueur, contexte);
    joueur.x = 12; // téléporté à 12 m, puis encore
    joueur.z = -12;
    const ev = simuler(c, joueur, 1);
    assert.deepEqual(ev, ['reapparu']);
    assert.ok(distance(c, joueur) <= SUIVI.loin + 1e-6);
    // Coincé : enfermé dans un enclos (aucun chemin vers le joueur), il ne bouge plus ; au bout de 3 s, il réapparaît
    const enclos = {
        obstacles: [
            { min: [-1.2, 0, -1.2], max: [1.2, 1, -0.8] }, { min: [-1.2, 0, 0.8], max: [1.2, 1, 1.2] },
            { min: [-1.2, 0, -1.2], max: [-0.8, 1, 1.2] }, { min: [0.8, 0, -1.2], max: [1.2, 1, 1.2] },
        ],
        limites: { minX: -10, maxX: 10, minZ: -10, maxZ: 10 },
    };
    const j2 = { x: 6, z: 0, angle: 0, allure: 'repos' };
    const c2 = { ...nouveauCompagnon(j2, enclos), x: 0, z: 0 };
    const evenements = [];
    for (let k = 0; k < 120 && !evenements.length; k++) {
        evenements.push(...pasCompagnon(c2, j2, { ...enclos, dt: IMAGE, maintenant: k * IMAGE * 1000 }));
    }
    assert.ok(distance(c2, j2) <= SUIVI.loin + 1e-6, 'réapparu près du joueur');
    assert.ok(evenements.includes('reapparu'), 'réapparu après 3 s coincé');
});

test('« Où aller ? » : l’objectif courant (#690), sinon le plus proche à découvrir', () => {
    const points = [
        { id: 'rosa', type: 'pnj', x: 10, z: 0 },
        { id: 'marin', type: 'pnj', x: 2, z: 0 },
        { id: 'amphore', type: 'objet', x: 1, z: 0 },
        { id: 'jarre', type: 'objet', x: 5, z: 0 },
        { id: 'sortie', type: 'sortie', x: 20, z: 0 },
    ];
    const position = { x: 0, z: 0 };
    assert.equal(choisirCible({ position, points, objectif: { type: 'etape', cible: points.find((p) => p.id === 'rosa') } }).point.id, 'rosa');
    assert.equal(choisirCible({ position, points, objectif: { type: 'niveau', cible: null } }).raison, 'decouverte', 'objectif sans endroit');
    const r = choisirCible({ position, points, vus: new Set(['marin']) });
    assert.deepEqual([r.point.id, r.raison], ['amphore', 'decouverte']);
    // Les objets restent à trouver même vus ; les PNJ et la sortie vus ne sont plus montrés
    assert.equal(choisirCible({ position, points, vus: new Set(['marin', 'amphore']) }).point.id, 'amphore');
    assert.equal(choisirCible({ position, points: points.filter((p) => p.type !== 'objet'), vus: new Set(['rosa', 'marin']) }).point.id, 'sortie');
    assert.equal(choisirCible({ position, points: points.filter((p) => p.type !== 'objet'), vus: new Set(['rosa', 'marin', 'sortie']) }), null);
});

test('« Où aller ? » : il marche devant jusqu’à la cible, attend le joueur resté loin, fait signe, finit quand le joueur arrive', () => {
    const cible = { id: 'rosa', x: -9, z: -0.5 }; // derrière l'étal aux poissons
    const joueur = { x: 6, z: 6, angle: Math.PI, allure: 'repos' };
    const c = nouveauCompagnon(joueur, contexte);
    assert.equal(guider(c, cible, { ...contexte, maintenant: 0 }), true);
    // Le joueur ne bouge pas : le compagnon part, puis l'attend à 6 m, et le dit une fois sa première phrase passée
    let ev = [];
    for (let k = 0; k < 300 && !ev.includes('attend'); k++) ev = simuler(c, joueur, 1, { debut: k * IMAGE * 1000 });
    assert.ok(ev.includes('attend'), 'il attend le joueur');
    const dAttente = distance(c, joueur);
    assert.ok(dAttente > SUIVI.attente && dAttente < SUIVI.attente + 1, `attend à ${dAttente} m`);
    // Le joueur le suit (il marche vers lui) : le compagnon reprend, arrive devant la cible
    ev = simuler(c, joueur, 600, {
        debut: 11000,
        bouger: (j) => {
            if (distance(j, c) > 2.5) { const d = distance(j, c); j.x += ((c.x - j.x) / d) * 2.2 * IMAGE; j.z += ((c.z - j.z) / d) * 2.2 * IMAGE; }
        },
    });
    assert.ok(ev.includes('arrive'), 'arrivé devant la cible');
    assert.ok(distance(c, cible) <= PORTEE);
    // Le joueur fait les derniers pas : le guide est fini, il le suit de nouveau
    joueur.x = cible.x + 1;
    joueur.z = cible.z + 2.2;
    ev = simuler(c, joueur, 1, { debut: 30000 });
    assert.deepEqual(ev, ['fin']);
    assert.equal(c.mode, 'suivre');
});

test('« Où aller ? » : cible inaccessible refusée ; « Ne me guide plus » arrête le guide', () => {
    const joueur = { x: 0, z: 8, angle: 0, allure: 'repos' };
    const c = nouveauCompagnon(joueur, contexte);
    // Au milieu de la fontaine, jamais à portée d'un endroit libre… si la portée est petite : on teste hors des limites
    const loin = { x: 500, z: 500 };
    assert.equal(guider(c, loin, { ...contexte, maintenant: 0, calcul: Infinity }), false);
    assert.equal(c.mode, 'suivre');
    assert.equal(guider(c, { x: -9, z: -0.5 }, { ...contexte, maintenant: 0 }), true);
    arreterGuide(c);
    assert.equal(c.mode, 'suivre');
    assert.equal(c.guide, null);
});

test('gestes : joués immobile, pas de saut ni de danse avec les mouvements réduits', () => {
    const joueur = { x: 0, z: 8, angle: 0, allure: 'repos' };
    const c = nouveauCompagnon(joueur, contexte);
    faireGeste(c, 'saut', 0);
    simuler(c, joueur, 1);
    assert.equal(c.allure, 'saut');
    simuler(c, joueur, 1, { debut: GESTES.saut + 10 });
    assert.equal(c.allure, 'repos');
    faireGeste(c, 'danse', 0, { reduit: true });
    assert.equal(c.geste.nom, 'oui');
    faireGeste(c, 'saut', 0, { reduit: true });
    assert.equal(c.geste.nom, 'oui');
    faireGeste(c, 'non', 0, { reduit: true });
    assert.equal(c.geste.nom, 'non');
});

test('paroles : une spontanée toutes les 20 s au plus, coupée par le réglage ; une réponse passe toujours', () => {
    const cadence = cadenceParoles();
    assert.equal(cadence.peutDire(0, { spontanee: true }), true);
    cadence.dite(0, { spontanee: true });
    assert.equal(cadence.peutDire(CADENCE - 1, { spontanee: true }), false);
    assert.equal(cadence.peutDire(1000, { spontanee: false }), true);
    assert.equal(cadence.peutDire(CADENCE, { spontanee: true }), true);
    assert.equal(cadence.peutDire(CADENCE, { spontanee: true, parleSeul: false }), false);
    assert.equal(cadence.peutDire(CADENCE, { spontanee: false, parleSeul: false }), true);
    // Une réponse repousse la parole spontanée suivante
    cadence.dite(CADENCE * 2);
    assert.equal(cadence.peutDire(CADENCE * 2 + 100, { spontanee: true }), false);
    assert.equal(dureeBulle('abcd'), 4200);
});

test('bulle : au-dessus de la tête à l’écran, collée au bord avec une flèche hors champ', () => {
    const ecran = { largeur: 800, hauteur: 400, marge: 20 };
    assert.deepEqual(placerBulle({ x: 300, y: 150 }, ecran), { x: 300, y: 150, bord: null, angle: null });
    const droite = placerBulle({ x: 1600, y: 200 }, ecran);
    assert.equal(droite.bord, 'droite');
    assert.ok(Math.abs(droite.x - 780) < 1e-9);
    assert.ok(Math.abs(droite.angle) < 1e-9);
    const haut = placerBulle({ x: 400, y: -500 }, ecran);
    assert.equal(haut.bord, 'haut');
    assert.ok(Math.abs(haut.y - 20) < 1e-9);
    // Derrière la caméra : en bas de l'écran, du côté opposé à la projection
    const derriere = placerBulle({ x: 100, y: 100, derriere: true }, ecran);
    assert.equal(derriere.bord, 'bas');
    assert.ok(derriere.x > 400);
});

test('verdicts : saut si juste, hochement sinon, indice proposé à la 2e erreur de l’étape s’il en reste peut-être', () => {
    assert.deepEqual(reactionAuVerdict({ juste: true, erreurs: 3 }), { geste: 'saut', situation: 'etapeJuste' });
    assert.deepEqual(reactionAuVerdict({ juste: true, sobre: true }), { geste: 'oui', situation: 'etapeJuste' }, 'sujet grave : il ne saute pas (#724)');
    assert.deepEqual(reactionAuVerdict({ juste: false, erreurs: 1 }), { geste: 'non', situation: 'erreur' });
    assert.equal(ERREURS_AVANT_INDICE, 2);
    assert.equal(reactionAuVerdict({ juste: false, erreurs: 2 }).situation, 'proposeIndice');
    assert.equal(reactionAuVerdict({ juste: false, erreurs: 2, resteIndices: 1 }).situation, 'proposeIndice');
    // Plus d'indice (le serveur l'a dit) : il encourage seulement ; une seule proposition par étape
    assert.equal(reactionAuVerdict({ juste: false, erreurs: 2, resteIndices: 0 }).situation, 'erreur');
    assert.equal(reactionAuVerdict({ juste: false, erreurs: 3 }).situation, 'erreur');
    // Mouvements réduits : le saut devient un signe de tête (faireGeste)
    const c = nouveauCompagnon({ x: 0, z: 0, angle: 0 }, contexte);
    faireGeste(c, reactionAuVerdict({ juste: true }).geste, 0, { reduit: true });
    assert.equal(c.geste.nom, 'oui');
});

test('joueur immobile 45 s hors d’un panneau : une seule fois, la veille repart quand il bouge ou qu’un panneau s’ouvre', () => {
    const veille = veilleImmobile();
    const ici = { x: 0, z: 0 };
    assert.equal(veille.pas(ici, 0), false);
    assert.equal(veille.pas({ x: 0.2, z: 0 }, IMMOBILE - 1), false); // 20 cm : il n'a pas bougé
    assert.equal(veille.pas(ici, IMMOBILE), true);
    assert.equal(veille.pas(ici, IMMOBILE * 3), false, 'une seule fois');
    // Il bouge : la veille repart de zéro
    assert.equal(veille.pas({ x: 2, z: 0 }, IMMOBILE * 3), false);
    assert.equal(veille.pas({ x: 2, z: 0 }, IMMOBILE * 4 - 1), false);
    assert.equal(veille.pas({ x: 2, z: 0 }, IMMOBILE * 4), true);
    // Un panneau ouvert : jamais, et le temps passé dedans ne compte pas
    const lecture = veilleImmobile();
    lecture.pas(ici, 0);
    assert.equal(lecture.pas(ici, IMMOBILE, { occupe: true }), false);
    assert.equal(lecture.pas(ici, IMMOBILE + 1000), false);
    assert.equal(lecture.pas(ici, IMMOBILE * 2), true);
});

test('suivre Lou sur 100 m (#673) : en marchant, en courant, en s’arrêtant, jamais deux paroles d’attente à moins de 45 s', () => {
    const libre = { obstacles: [], limites: { minX: -10, maxX: 10, minZ: -10, maxZ: 130 } };
    const allures = {
        marche: () => 2.2,
        course: () => 4.6,
        // Oscille autour des 6 m de l'attente : marche lente, arrêts
        hesite: (s) => (s % 5 < 2 ? 0 : 1.6),
    };
    for (const [nom, vitesse] of Object.entries(allures)) {
        const joueur = { x: 0, z: 0, angle: 0, allure: nom === 'course' ? 'course' : 'marche' };
        const cible = { id: 'loin', x: 0, z: 100 };
        const c = nouveauCompagnon(joueur, libre);
        assert.ok(guider(c, cible, { ...libre, maintenant: 0 }));
        const attentes = [];
        let arrets = 0;
        let attendait = false;
        let fini = false;
        for (let k = 0; k < 200 / IMAGE && !fini; k++) {
            const s = k * IMAGE;
            joueur.z += vitesse(s) * IMAGE;
            const ev = pasCompagnon(c, joueur, { ...libre, dt: IMAGE, maintenant: s * 1000 });
            if (ev.includes('attend')) attentes.push(s * 1000);
            if (c.guide?.attend && !attendait) arrets += 1;
            attendait = Boolean(c.guide?.attend);
            fini = ev.includes('fin');
            assert.ok(!ev.includes('reapparu'), `${nom} : elle ne disparaît pas`);
        }
        assert.ok(fini, `${nom} : arrivé`);
        attentes.forEach((t, i) => i && assert.ok(t - attentes[i - 1] >= CADENCE_GUIDE, `${nom} : ${Math.round(t - attentes[i - 1])} ms entre deux paroles`));
        if (nom === 'hesite') assert.ok(arrets >= 3, `elle s'est arrêtée ${arrets} fois : le test oscille bien`);
    }
});

test('elle attend au-delà de 6 m et ne repart qu’à 4 m (#673)', () => {
    const libre = { obstacles: [], limites: { minX: -10, maxX: 10, minZ: -10, maxZ: 130 } };
    const joueur = { x: 0, z: 0, angle: 0, allure: 'repos' };
    const c = nouveauCompagnon(joueur, libre);
    guider(c, { x: 0, z: 100 }, { ...libre, maintenant: 0 });
    let k = 0;
    const pas = () => pasCompagnon(c, joueur, { ...libre, dt: IMAGE, maintenant: k++ * IMAGE * 1000 });
    while (k < 300 && !c.guide.attend) pas();
    joueur.x = c.x;
    joueur.z = c.z - 5;
    pas();
    assert.equal(c.guide.attend, true, 'à 5 m, elle attend encore');
    joueur.z = c.z - 3.9;
    pas();
    assert.equal(c.guide.attend, false);
});

test('« Où aller ? » avec un objet à trouver (#673) : l’endroit où chercher d’abord, ou rien de précis', () => {
    const points = [{ id: 'rosa', type: 'pnj', x: 1, z: 0 }];
    const lieu = { id: 'quai', x: 9, z: 9 };
    const cible = (lieuConnu) => choisirCible({ position: { x: 0, z: 0 }, points, objectif: { type: 'recherche', cible: lieuConnu } });
    assert.deepEqual(cible(lieu), { point: lieu, raison: 'recherche' });
    assert.deepEqual(cible(null), { point: null, raison: 'recherche' });
});

test('aide proposée (#690) : une fois par minute au plus, de moins en moins après un refus ou sans réponse, puis comme avant', () => {
    /** Instants (s) où elle est proposée pendant `duree` s, si l'occasion se présente tout le temps ; `reponse(suivi, t)` après chacune. */
    const propositions = (duree, reponse = () => {}) => {
        const suivi = suiviAide();
        const dites = [];
        for (let t = 0; t <= duree; t++) if (suivi.peut(t * 1000)) { suivi.proposee(t * 1000); dites.push(t); reponse(suivi, t * 1000); }
        return dites;
    };
    assert.deepEqual(propositions(200, (s) => s.acceptee()), [0, 60, 120, 180]);
    assert.deepEqual(propositions(1000, (s, t) => s.refusee(t)), [0, 120, 360, 840]);
    assert.deepEqual(propositions(1000), [0, 120, 360, 840], 'sans réponse : comme un refus');
    const suivi = suiviAide();
    suivi.refusee(0);
    suivi.acceptee();
    assert.ok(suivi.peut(AIDE.entre));
});

test('bulle de Lou (#690) : jamais sous un bouton, toujours dans l’écran, déplacée le moins possible', () => {
    const ecran = { largeur: 375, hauteur: 812 };
    const boutons = Array.from({ length: 6 }, (_, i) => ({ gauche: 323, haut: 60 + i * 48, droite: 367, bas: 104 + i * 48 }));
    const genes = [...boutons, { gauche: 323, haut: 420, droite: 367, bas: 512 }, { gauche: 8, haut: 60, droite: 315, bas: 112 }];
    const touche = (b) => genes.some((o) => b.gauche < o.droite && b.droite > o.gauche && b.haut < o.bas && b.bas > o.haut);
    for (let x = 4; x <= 375 - 204; x += 11) {
        for (let y = 4; y <= 812 - 64; y += 13) {
            const b = { gauche: x, haut: y, droite: x + 200, bas: y + 60 };
            const { dx, dy } = ecarterBulle(b, genes, ecran);
            const p = { gauche: x + dx, haut: y + dy, droite: b.droite + dx, bas: b.bas + dy };
            assert.ok(!touche(p) && p.gauche >= 0 && p.haut >= 0 && p.droite <= 375 && p.bas <= 812, JSON.stringify([b, p]));
            if (!touche(b)) assert.deepEqual([dx, dy], [0, 0]);
        }
    }
    assert.deepEqual(ecarterBulle({ gauche: 130, haut: 300, droite: 330, bas: 360 }, genes, ecran), { dx: -13, dy: 0 });
});

test('elle montre la direction de l’objectif (#690) : tournée vers lui, un signe, puis de nouveau vers le joueur ; sauf en guidant', () => {
    const joueur = { x: 6, z: 6, angle: Math.PI, allure: 'repos' };
    const c = nouveauCompagnon(joueur, contexte);
    const vers = (p) => Math.abs(Math.atan2(Math.sin(c.angle - Math.atan2(p.x - c.x, p.z - c.z)), Math.cos(c.angle - Math.atan2(p.x - c.x, p.z - c.z))));
    const cible = { x: c.x + (c.x - joueur.x) * 10, z: c.z + (c.z - joueur.z) * 10 }; // à l'opposé du joueur
    simuler(c, joueur, 30);
    montrerDirection(c, cible, 1000);
    assert.equal(c.geste.nom, 'signe');
    simuler(c, joueur, 45, { debut: 1000 });
    assert.ok(vers(cible) < 0.1, `vers la cible : ${vers(cible)}`);
    simuler(c, joueur, 120, { debut: 1000 + DUREE_REGARD });
    assert.ok(vers(joueur) < 0.2, 'vers le joueur');
    const moi = { x: 0, z: 0 };
    assert.deepEqual([[0, 50], [50, 0], [-50, 0], [0, -50], [0, 5]].map(([x, z]) => direCote(moi, 0, { x, z })), ['devant nous', 'à gauche', 'à droite', 'derrière nous', 'juste ici']);
    // Le côté est celui du chemin, « juste ici » se dit du but (#779)
    assert.equal(direCote(moi, 0, { x: 5, z: 0 }, { x: -40, z: 0 }), 'à gauche');
    assert.equal(direCote(moi, 0, { x: 5, z: 0 }, { x: -5, z: 0 }), 'juste ici');
});

/** Caméra à 6 m derrière le joueur, tournée vers `lacet` ; `demi` : demi-champ (radians), étroit sur un téléphone debout. */
const camera = (joueur, lacet, demi) => (p) => {
    const [dx, dz] = [p.x - joueur.x + Math.sin(lacet) * 6, p.z - joueur.z + Math.cos(lacet) * 6];
    const devant = dx * Math.sin(lacet) + dz * Math.cos(lacet);
    return devant > 0 && Math.abs(Math.atan2(dx * Math.cos(lacet) - dz * Math.sin(lacet), devant)) <= demi;
};
const TELEPHONES = { debout: 0.23, couche: 0.75 };
const VIDE = { obstacles: [], limites: { minX: -100, maxX: 100, minZ: -100, maxZ: 100 } };

test('elle montre le chemin sans sortir de l’écran : cible derrière la caméra, elle reste à côté et dit de quel côté, puis passe devant', () => {
    for (const [nom, demi] of Object.entries(TELEPHONES)) {
        const joueur = { x: 0, z: 0, angle: 0, allure: 'repos', vitesse: 0 };
        const c = nouveauCompagnon(joueur, { ...VIDE, lacet: 0 });
        assert.ok(guider(c, { id: 'derriere', x: 0, z: -40 }, { ...VIDE, maintenant: 0 }));
        let lacet = 0;
        let [vues, images] = [0, 0];
        const evenements = [];
        const pas = (k) => {
            const visible = camera(joueur, lacet, demi);
            evenements.push(...pasCompagnon(c, joueur, { ...VIDE, dt: IMAGE, maintenant: k * IMAGE * 1000, visible, lacet }));
            images += 1;
            if (visible(c)) vues += 1;
        };
        let k = 0;
        for (; k < 20 / IMAGE; k++) pas(k);
        assert.equal(vues, images, `${nom} : à l’écran tant que le joueur regarde de l’autre côté`);
        assert.deepEqual(evenements, ['tourne'], `${nom} : elle le dit une fois, sans « Je t’attends »`);
        // Il se tourne et marche : elle passe devant et y reste
        lacet = Math.PI;
        Object.assign(joueur, { angle: Math.PI, allure: 'marche', vitesse: 2.2 });
        [vues, images] = [0, 0];
        for (const fin = k + 8 / IMAGE; k < fin; k++) { joueur.z -= 2.2 * IMAGE; pas(k); }
        assert.ok(joueur.z - c.z > 1.5, `${nom} : devant lui, à ${(joueur.z - c.z).toFixed(1)} m`);
        assert.ok(vues / images > 0.9, `${nom} : à l’écran ${Math.round((100 * vues) / images)} % du temps`);
    }
});

test('revenue sur son chemin après un écart, elle montre la suite du chemin, pas le point de retour (#837)', () => {
    const joueur = { x: 0, z: 0, angle: 0, allure: 'repos', vitesse: 0 };
    const c = nouveauCompagnon(joueur, { ...VIDE, lacet: 0 });
    guider(c, { id: 'derriere', x: 0, z: -40 }, { ...VIDE, maintenant: 0 });
    c.trajet.etapes = [{ x: 0, z: 5, retour: true }, { x: 0, z: -40 }];
    c.guide.chemin = c.trajet;
    pasCompagnon(c, joueur, { ...VIDE, dt: IMAGE, maintenant: 0, visible: camera(joueur, 0, TELEPHONES.couche), lacet: 0 });
    assert.ok(c.regard?.z < 0, `elle regarde vers ${JSON.stringify(c.regard)}`);
});

test('au coin d’une rue, elle attend à l’écran au lieu de disparaître derrière', () => {
    const joueur = { x: 0, z: 0, angle: 0, allure: 'repos', vitesse: 0 };
    const c = nouveauCompagnon(joueur, { ...VIDE, lacet: 0 });
    guider(c, { id: 'coin', x: 40, z: 4 }, { ...VIDE, maintenant: 0 });
    c.trajet.etapes = [{ x: 0, z: 4 }, { x: 40, z: 4 }];
    const visible = camera(joueur, 0, TELEPHONES.debout);
    let cachee = 0;
    for (let k = 0; k < 20 / IMAGE; k++) {
        pasCompagnon(c, joueur, { ...VIDE, dt: IMAGE, maintenant: k * IMAGE * 1000, visible, lacet: 0 });
        if (!visible(c)) cachee += 1;
    }
    assert.equal(cachee, 0);
    assert.ok(c.z > 2, 'elle est allée jusqu’au coin');
});

test('derrière le joueur dans une rue étroite, elle règle son pas sur le sien : ni course ni arrêt à répétition', () => {
    // Couloir de 1,2 m : pas de place à côté de lui
    const rue = { obstacles: [], limites: { minX: -0.6, maxX: 0.6, minZ: -5, maxZ: 200 } };
    for (const [allureJoueur, vitesse] of [['marche', 2.2], ['course', 4.6]]) {
        const joueur = { x: 0, z: 0, angle: 0, allure: allureJoueur, vitesse };
        const c = { ...nouveauCompagnon({ ...joueur }, { ...VIDE }), x: 0, z: -2 };
        const allures = [];
        for (let k = 0; k < 20 / IMAGE; k++) {
            joueur.z += vitesse * IMAGE;
            pasCompagnon(c, joueur, { ...rue, dt: IMAGE, maintenant: k * IMAGE * 1000, lacet: 0 });
            if (allures.at(-1) !== c.allure) allures.push(c.allure);
        }
        assert.ok(allures.length <= 3, `${allureJoueur} : ${allures.length} changements d’allure en 20 s`);
        assert.equal(c.allure, allureJoueur);
        assert.ok(distance(c, joueur) < SUIVI.loin + 0.5);
    }
});

test('but en vue devant le joueur (#783) : « devant nous », même si son chemin commence par un pas en arrière', () => {
    // Mesuré à La Rochelle, le long d'un mur : but à 8 m devant, premier point du chemin à 134°
    const but = { x: 0, z: 12 };
    const prochain = { x: -0.72, z: -0.69 };
    const cote = (plus = {}) => coteDuBut({ position: { x: 0, z: 0 }, lacet: 0, prochain, but, cache: () => false, ...plus });
    assert.equal(direCote({ x: 0, z: 0 }, 0, prochain, but), 'à droite', 'le chemin seul se trompe');
    assert.deepEqual(cote(), { cote: 'devant nous', vers: but }, 'Lou regarde aussi le but');
    // Sinon, le vrai chemin (#779) : but caché, trop loin, ou pas devant la caméra
    assert.deepEqual(cote({ cache: (b) => b === but }), { cote: 'à droite', vers: prochain });
    assert.equal(cote({ but: { x: 0, z: EN_VUE + 1 } }).vers, prochain);
    assert.equal(cote({ but: { x: 12, z: 0 } }).vers, prochain);
    assert.equal(cote({ but: { x: 0, z: 1 } }).cote, 'juste ici');
    const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
    assert.match(main, /coteVers\(guidage\?\.prochain \?\? o\.cible, o\.cible\)/, 'la parole de l’objectif');
    assert.match(main, /coteVers\(regard, point\)/, 'celle du guide');
});
