/*
 * Monuments à découvrir (#685) : découverte montrée à l'écran, file d'avis, objectif sans mission en cours, pages nouvelles du carnet,
 * étiquettes hors des boutons. Toutes les villes et tous les niveaux du catalogue sont parcourus.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { ATTENTE_BREVE, DUREE_AVIS, avisDuMonument, suiviAvis } from '../src/logique/avis.js';
import { decouvrir, lireMemoire, marquerLus, marquerNouveaux, memoireAEcrire, reunir } from '../src/logique/carnet.js';
import { lieuxDecouverts, lireLieux } from '../src/logique/carte.js';
import { lieuxDuMonument, monumentsDuCarnet, pagesNouvelles } from '../src/logique/monuments.js';
import { planDuNiveau } from '../src/logique/niveaux.js';
import { choisirMonument, dansLaPhrase, deQui, lieuObtenu, monumentsRestants, nomDuRepere, texteObjectif } from '../src/logique/objectif.js';
import { decalageEtiquette, placeLibre, texteRepere } from '../src/logique/vue.js';

const lire = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
const NIVEAUX = JSON.parse(lire('../public/navinum.json')).configSchema['x-navinum'].difficultes.niveaux.filter((n) => !n.optionnel).map((n) => n.id);
const villes = readdirSync(new URL('../src/scenes/', import.meta.url), { withFileTypes: true }).filter((d) => d.isDirectory())
    .map((d) => JSON.parse(lire(`../src/scenes/${d.name}/plan.json`))).filter((p) => p.monuments?.length);
const destination = (scene, niveau) => ({ rang: 0, titre: scene.id, scene, plan: planDuNiveau(scene, niveau), points: [], missions: [] });
const vide = { lieux: [], objets: [], decouverts: [] };

test('toute ville, tout niveau : suivre l’objectif mène à chaque monument, un par un, jusqu’au dernier', () => {
    assert.ok(villes.length >= 3);
    for (const scene of villes) {
        for (const niveau of NIVEAUX) {
            const d = destination(scene, niveau);
            const { total } = monumentsDuCarnet([d], vide);
            let carnet = vide;
            let position = scene.depart;
            for (let reste = total; reste > 0; reste -= 1) {
                const objectif = choisirMonument(monumentsRestants(d, carnet), position);
                assert.ok(objectif.reste <= reste && objectif.monument, `${scene.id}, ${niveau}`);
                assert.match(texteObjectif(objectif), /^Il te reste \d+ monuments? à découvrir/);
                position = objectif.monument;
                const nouveaux = lieuxDecouverts(lireLieux(d.plan), position);
                carnet = decouvrir(carnet, d, nouveaux, [d]);
                assert.ok(pagesNouvelles(carnet, d, nouveaux).pages.some((m) => m.id === objectif.monument.id), `${scene.id} : ${objectif.monument.id}`);
                if (!monumentsRestants(d, carnet).length) break;
            }
            assert.equal(choisirMonument(monumentsRestants(d, carnet), position), null, `${scene.id}, ${niveau} : rien ne reste`);
        }
    }
});

test('objectif : le plus proche, stable, jamais dans un quartier fermé ; phrases', () => {
    const m = (id, x, nom, plus = {}) => ({ id, x, z: 0, nom, lieuNom: `Lieu ${id}`, ...plus });
    const cailhau = m('a', 100, 'La porte Cailhau');
    const fort = m('b', -90, 'Le fort', { depuis: 'le quai' });
    const ici = { x: 0, z: 0 };
    assert.equal(choisirMonument([cailhau, fort], ici).monument.id, 'b');
    assert.equal(choisirMonument([cailhau, fort], ici, { actuel: 'a' }).monument.id, 'a', 'à peine plus loin : on ne change pas');
    assert.equal(choisirMonument([cailhau, fort], { x: -30, z: 0 }, { actuel: 'a' }).monument.id, 'b');
    const carre = (id, x) => ({ id, polygone: [[x - 20, -20], [x + 20, -20], [x + 20, 20], [x - 20, 20]] });
    const quartiers = [carre('centre', 0), carre('est', 100), carre('ouest', -90)];
    assert.equal(choisirMonument([cailhau, fort], ici, { quartiers, fermes: [{ id: 'ouest' }], actuel: 'b' }).monument.id, 'a');
    const tousFermes = choisirMonument([cailhau, fort], ici, { quartiers, fermes: [{ id: 'ouest' }, { id: 'est' }] });
    assert.deepEqual(tousFermes, { reste: 2, monument: null });
    assert.equal(texteObjectif(tousFermes), 'Il te reste 2 monuments à découvrir, dans un quartier qu’une mission ouvrira.');
    assert.equal(texteObjectif({ reste: 1, monument: cailhau }), 'Il te reste 1 monument à découvrir : la porte Cailhau');
    assert.equal(texteObjectif({ reste: 2, monument: fort }), 'Il te reste 2 monuments à découvrir. Le plus proche : le fort, à voir depuis le quai');
    assert.equal(texteObjectif(null), '');
    assert.deepEqual([nomDuRepere(cailhau), nomDuRepere(fort)], ['La porte Cailhau', 'Lieu b']);
    assert.deepEqual(["L'hôtel", 'Les halles', 'Un baril', 'Notre-Dame', 'Lavoir', 'Lena'].map(dansLaPhrase), ["l'hôtel", 'les halles', 'un baril', 'Notre-Dame', 'Lavoir', 'Lena']);
});

test('de qui : « de Mathurin », « d’Adèle », « du passeur »', () => {
    assert.deepEqual(['Mathurin', 'Adèle', 'Émile', 'Le passeur', "L'officier", 'Les marins'].map(deQui), ['de Mathurin', 'd’Adèle', 'd’Émile', 'du passeur', "de l'officier", 'des marins']);
});

test('avis : un à la fois, dans l’ordre ; il attend la fin d’un panneau sans perdre son temps d’affichage', () => {
    const suivi = suiviAvis();
    let t = 0;
    const image = (libre = true, ms = 100) => { t += ms; return suivi.pas({ libre, maintenant: t })?.titre ?? null; };
    const total = { faites: 3, total: 4 };
    suivi.ajouter(avisDuMonument({ nom: 'La porte Cailhau' }, total), t);
    suivi.ajouter({ titre: 'second' }, t);
    assert.deepEqual(avisDuMonument({ nom: 'La porte Cailhau' }, total), { titre: 'Monument découvert : La porte Cailhau', detail: 'Page ajoutée à ton carnet · 3 sur 4' });
    for (let i = 0; i < 100; i += 1) assert.equal(image(false), null, 'panneau ouvert');
    const vus = [];
    for (let i = 0; i < DUREE_AVIS / 100 + 5; i += 1) vus.push(image());
    assert.equal(vus.filter((v) => v?.startsWith('Monument')).length, DUREE_AVIS / 100);
    assert.equal(vus.at(-1), 'second');
    assert.equal(image(false), null);
    assert.equal(image(true), 'second', 'il revient');
    suivi.ajouter({ titre: 'bref', bref: true }, t);
    image(true, ATTENTE_BREVE + 1);
    for (let i = 0; i < 80; i += 1) assert.notEqual(image(), 'bref', 'périmé');
    assert.equal(suivi.attend, false);
});

test('page nouvelle : gardée en mémoire jusqu’à son ouverture, réunie à celle du joueur', () => {
    const [scene] = villes;
    const d = destination(scene, NIVEAUX.at(-1));
    const { monument } = monumentsDuCarnet([d], vide).pages[0];
    const lieux = lieuxDuMonument(monument).filter((l) => lireLieux(d.plan).some((x) => x.id === l));
    const carnet = marquerNouveaux(decouvrir(vide, d, lieux, [d]), d, lieux);
    const relire = (c) => lireMemoire(memoireAEcrire({ carnet: c, destination: 0, options: {}, voyage: [d] }), [d]).carnet;
    const nouvelles = (c) => monumentsDuCarnet([d], c).pages.filter((p) => p.nouveau).map((p) => p.monument.id);
    assert.deepEqual(nouvelles(relire(carnet)), [monument.id]);
    assert.equal(lieuObtenu(d, carnet, monument), monument.lieuNom);
    const lu = marquerLus(carnet, 0, lieuxDuMonument(monument));
    assert.deepEqual(nouvelles(relire(lu)), []);
    assert.equal(marquerLus(lu, 0, lieuxDuMonument(monument)), lu, 'rien à écrire');
    const etat = (c) => lireMemoire(memoireAEcrire({ carnet: c, destination: 0, options: {}, voyage: [d] }), [d]);
    assert.deepEqual(nouvelles(reunir(etat(vide), etat(carnet), [d]).carnet), [monument.id]);
    assert.deepEqual(monumentsDuCarnet([d], vide).pages.filter((p) => p.nouveau), []);
});

test('repère d’un monument : son nom tout près, jamais sous les boutons de droite', () => {
    const p = { libelle: 'La porte Cailhau', distance: 235, mission: 'monument', principal: true, ecran: null };
    assert.equal(texteRepere(p), '', 'loin : la distance est dans la ligne « À faire » (#709)');
    assert.equal(texteRepere({ ...p, distance: 8 }), 'La porte Cailhau');
    // Portrait, 375 px : colonne de boutons de 323 à 367 px
    const colonne = { gauche: 323, haut: 60, droite: 367, bas: 300 };
    const bord = (x, haut) => {
        const place = placeLibre([colonne], { haut, bas: haut + 24, largeur: 210, ecran: 375 });
        return x + decalageEtiquette(x, 210, 375, place) + 105;
    };
    for (const x of [200, 300, 350, 375]) assert.ok(bord(x, 200) <= 323, `repère à ${x} px`);
    assert.equal(bord(300, 400), 371, 'sous les boutons : toute la largeur');
    assert.deepEqual(placeLibre([{ gauche: 8, haut: 0, droite: 120, bas: 100 }], { haut: 50, bas: 70, largeur: 100, ecran: 375 }), { gauche: 120, droite: 375 });
    assert.deepEqual(placeLibre([colonne], { haut: 200, bas: 220, largeur: 330, ecran: 375 }), { gauche: 0, droite: 375 }, 'trop large : tant pis');
});

test('branchements : une découverte se montre et s’annonce une seule fois ; les messages sans équivalent à l’écran passent par avertir()', () => {
    const main = lire('../src/main.js');
    const decouverte = main.slice(main.indexOf('function decouvrirAutour('), main.indexOf('function majObjectif('));
    assert.match(decouverte, /montrerAvis\(\{\s*\.\.\.avisDuMonument\(/);
    assert.equal(decouverte.match(/annoncer\(texte\)/g).length, 2, 'decouvrirAutour() et avertir()');
    for (const texte of ['Pas de place près de', 'Impossible d’aller', 'Indice non reçu (', 'Conseils coupés', 'Pas de réseau :']) {
        assert.ok(main.includes(`avertir(\`${texte}`) || main.includes(`avertir('${texte}`), texte);
    }
    assert.match(main, /montrerAvis\(\{ titre: `Médaille gagnée/);
    assert.match(main, /montrerAvis\(\{ titre: `Objet \$\{deja/);
});
