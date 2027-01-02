/**
 * Page « Programmation » de l'admin (#776) : assets/admin/musee.js (arbre, saisies, panneau) et assets/admin/aller.js (recherche
 * rapide), modules de l'admin sans dépendance. Le serveur est remplacé par une fonction ; ses règles : ArbreDuMuseeTest.
 */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { JSDOM } = require('jsdom');

const module_ = (nom) => import(pathToFileURL(path.join(__dirname, '..', '..', '..', 'admin', nom)).href);
const tour = () => new Promise((r) => { setTimeout(r, 5); });

const etape = (id, titre) => ({ id, titre, titre_saisi: titre, slug: id, etat: `etat-${id}`, interactif: { id: 'quiz', libelle: 'Quiz' } });
const parcours = (id, etapes = [], plus = {}) => ({ id, libelle: `Parcours ${id}`, slug: id, partage: false, etat: `etat-${id}`, place: `place-${id}`, etapes, ...plus });
const exposition = (id, liste, plus = {}) => ({
    id, libelle: `Expo ${id}`, slug: `expo-${id}`, logo: null, synopsis: null, mode: 'en_ligne', sans_borne: [], en_preparation: false, debut: null, fin: null, terminee: false,
    dans_le_portail: liste.some((p) => p.etapes.length), pleine: liste.length >= 5, parcours_max: 5, hors_carte: [], etat: `etat-${id}`, place: `place-${id}`, parcours: liste, ...plus,
});
const ARBRE = () => ({
    place: 'place', sans_exposition: [parcours('libre')],
    expositions: [exposition('e1', [parcours('p1', [etape('s1', 'Le quiz'), etape('s2', 'La suite')]), parcours('p2')]), exposition('e2', []), exposition('e3', ['a', 'b', 'c', 'd', 'e'].map((x) => parcours(x)))],
});

/** La page, avec un serveur simulé : `repondre(adresse, donnees, arbre)` renvoie la réponse. */
async function page(repondre = (adresse, donnees, arbre) => ({ ok: true, arbre }), arbre = ARBRE(), hash = '', options = {}) {
    const { window } = new JSDOM(`<!DOCTYPE html><body><div data-musee><div data-page><span data-compte></span><button data-replier></button><button data-nouvelle></button><div data-arbre></div></div>
        <div data-voile></div><aside data-panneau tabindex="-1" hidden></aside><div data-message></div></div></body>`, { url: `https://exemple.test/admin${hash}` });
    window.scrollBy = () => {}; // absent de jsdom
    Object.assign(globalThis, { window, document: window.document });
    const racine = document.querySelector('[data-musee]');
    const M = '/x/00000000-0000-0000-0000-00000000000a';
    racine.dataset.musee = JSON.stringify({ jeton: 'J', catalogue: [{ id: 'quiz', libelle: 'Quiz' }, { id: 'neuf', libelle: 'Neuf' }], adresses: {
        arbre: '/arbre', exposition: `${M}/edit`, expositionScene: `${M}/scene`, parcours: M, parcoursFiche: `${M}/edit`, planche: `${M}/qr`,
        reglages: `${M}/00000000-0000-0000-0000-00000000000b/config`, scene: M, qr: `${M}/qr`, portail: '/expositions/00000000-0000-0000-0000-00000000000a',
    } });
    const envois = [];
    const { monterMusee } = await module_('musee.js');
    await monterMusee(racine, { ...options, envoyer: async (adresse, donnees) => {
        if (!donnees) return adresse.includes('/bilan') ? options.bilan(adresse) : { ok: true, arbre };
        envois.push([adresse, donnees]);
        return repondre(adresse, donnees, structuredClone(arbre));
    } });
    const $ = (s) => document.querySelector(s);
    const cle = (c) => [...document.querySelectorAll('[data-cle]')].find((e) => e.dataset.cle === c);
    const touche = (e, key) => e.dispatchEvent(new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    const champ = (nom) => [...document.querySelectorAll('.adm-champ')].find((c) => c.querySelector('label').textContent === nom).querySelector('input, select, textarea');
    const saisir = async (e, valeur) => { e.focus(); e.value = valeur; e.dispatchEvent(new window.Event('change', { bubbles: true })); await tour(); };
    return { window, envois, $, cle, touche, champ, saisir };
}

test('dates et comptes en clair', async () => {
    const { quand, compter } = await module_('musee.js');
    assert.equal(quand({ debut: '2026-03-01', fin: '2026-04-30' }), 'Du 01/03/2026 au 30/04/2026');
    assert.equal(quand({ debut: null, fin: '2026-04-30' }), 'Jusqu’au 30/04/2026');
    assert.equal(quand({ debut: null, fin: '2020-04-30', terminee: true }), 'Terminée le 30/04/2020');
    assert.equal(quand({ debut: null, fin: null }), 'Sans dates');
    assert.equal(compter(1, 'jeu', 'jeux'), '1 jeu');
    assert.equal(compter(2, 'jeu', 'jeux'), '2 jeux');
});

test('arbre : comptes, exposition pleine, sans jeu, parcours dans aucune exposition ; textes jamais lus comme du HTML', async () => {
    const arbre = ARBRE();
    arbre.expositions[0].libelle = '<img src=x onerror=alert(1)>';
    const { $ } = await page(undefined, arbre);
    assert.equal($('[data-compte]').textContent, '3 expositions, 8 parcours, 2 jeux placés.');
    assert.equal($('[data-arbre] img'), null);
    assert.match($('[data-chemin="e3"] .adm-pied').textContent, /5 parcours sur 5/);
    assert.match($('[data-chemin="e2"] .adm-infos').textContent, /Pas encore dans le portail/);
    assert.ok($('[data-chemin="-/libre"]'));
    const { $: $2 } = await page(undefined, { ...ARBRE(), sans_exposition: [] });
    assert.doesNotMatch($2('[data-arbre]').textContent, /Dans aucune exposition/);
});

test('musée vide : message, puis création sur place', async () => {
    const { $, cle, touche, envois } = await page((a, d, arbre) => ({ ok: true, element: { id: 'n' }, arbre: { ...arbre, expositions: [exposition('n', [], { libelle: d.nom })] } }), { place: 'P', parcours_max: 5, expositions: [], sans_exposition: [] });
    assert.match($('.adm-vide').textContent, /Ton musée est vide/);
    assert.equal($('[data-nouvelle]').hidden, true);
    $('.adm-vide button').click();
    document.activeElement.value = 'Ports';
    touche(document.activeElement, 'Enter');
    await tour();
    assert.deepEqual(envois, [['/arbre/exposition', { nom: 'Ports', place: 'P', _token: 'J' }]]);
    assert.equal(document.activeElement, cle('nom:n'), 'le focus va sur la nouvelle exposition');
});

test('renommer : Entrée valide, Échap annule, un refus remet l’ancien nom avec son message', async () => {
    let refuse = false;
    const { $, cle, touche, envois } = await page((a, d, arbre) => {
        if (refuse) return { ok: false, error: 'Nom déjà pris.' };
        arbre.expositions[0].parcours[0].libelle = d.nom;
        return { ok: true, element: { id: 'p1' }, arbre };
    });
    touche(cle('nom:e1/p1'), 'F2');
    document.activeElement.value = 'Non';
    touche(document.activeElement, 'Escape');
    assert.equal(envois.length, 0);
    assert.equal(document.activeElement, cle('nom:e1/p1'));

    cle('crayon:e1/p1').click();
    document.activeElement.value = 'Oui';
    touche(document.activeElement, 'Enter');
    await tour();
    assert.deepEqual(envois[0], ['/arbre/parcours/p1/renommer', { nom: 'Oui', etat: 'etat-p1', _token: 'J' }]);
    assert.equal(cle('nom:e1/p1').textContent, 'Oui');

    refuse = true;
    cle('crayon:e1/p1').click();
    document.activeElement.value = 'Pris';
    touche(document.activeElement, 'Enter');
    await tour();
    assert.equal(cle('nom:e1/p1').textContent, 'Oui');
    assert.equal($('[data-chemin="e1/p1"] .adm-erreur').textContent, 'Nom déjà pris.');
});

test('création refusée : la saisie reste, avec son message', async () => {
    const { $, cle, touche } = await page(() => ({ ok: false, error: 'Nom déjà pris.' }));
    cle('plus:e2').click();
    document.activeElement.value = 'Pris';
    touche(document.activeElement, 'Enter');
    await tour();
    const champ = $('[data-chemin="e2"] .adm-edition input');
    assert.equal(champ.value, 'Pris');
    assert.equal(champ.readOnly, false);
    assert.equal(document.activeElement, champ);
    assert.equal($('.adm-edition .adm-erreur').textContent, 'Nom déjà pris.');
});

test('panneau : enregistre à la saisie, remet l’ancienne valeur après un refus, Échap ferme', async () => {
    let refuse = false;
    const { $, cle, touche, champ, saisir, envois } = await page((a, d, arbre) => {
        if (refuse) return { ok: false, error: 'Mode inconnu.' };
        Object.assign(arbre.expositions[0], { synopsis: d.valeur, sans_borne: ['Quiz'] });
        return { ok: true, element: { id: 'e1' }, arbre };
    });
    cle('nom:e1').click();
    assert.equal($('[data-panneau]').hidden, false);
    assert.equal(window.location.hash, '#e1');
    await saisir(champ('Présentation'), 'Une phrase');
    assert.deepEqual(envois[0], ['/arbre/exposition/e1/modifier', { champ: 'synopsis', valeur: 'Une phrase', etat: 'etat-e1', _token: 'J' }]);
    assert.equal(champ('Présentation').value, 'Une phrase');
    assert.match($('.adm-suite').textContent, /Pas prévu pour : « Quiz »/);

    refuse = true;
    await saisir(champ('Où joue-t-on ?'), 'sur_place');
    assert.equal(champ('Où joue-t-on ?').value, 'en_ligne');
    assert.equal(champ('Où joue-t-on ?').parentElement.querySelector('.adm-erreur').textContent, 'Mode inconnu.');
    touche(document.activeElement, 'Escape');
    assert.equal($('[data-panneau]').hidden, true);
    assert.equal(window.location.hash, '');
    assert.equal(document.activeElement, cle('nom:e1'));
});

test('actions l’une après l’autre, chacune avec l’état laissé par la précédente', async () => {
    const etats = [];
    let version = 0;
    const { cle, champ, window, envois } = await page(async (a, d, arbre) => {
        etats.push(d.etat);
        await tour();
        arbre.expositions[0].etat = `v${++version}`;
        return { ok: true, element: { id: 'e1' }, arbre };
    });
    cle('nom:e1').click();
    for (const [nom, valeur] of [['Nom', 'A'], ['Présentation', 'B']]) {
        champ(nom).focus();
        champ(nom).value = valeur;
        champ(nom).dispatchEvent(new window.Event('change', { bubbles: true }));
    }
    await new Promise((r) => { setTimeout(r, 60); });
    assert.equal(envois.length, 2);
    assert.deepEqual(etats, ['etat-e1', 'v1']);
});

test('ajouter un jeu : catalogue, puis fiche du jeu posé avec ses liens', async () => {
    const { $, cle, envois } = await page((a, d, arbre) => {
        arbre.expositions[0].parcours[1].etapes.push(etape('s9', 'Neuf'));
        return { ok: true, element: { id: 's9' }, arbre };
    });
    cle('plus:e1/p2').click();
    const boutons = [...document.querySelectorAll('.adm-catalogue button')];
    assert.deepEqual(boutons.map((b) => b.textContent), ['Quizplacé 2 fois', 'Neufjamais placé']);
    boutons[1].click();
    boutons[1].click();
    await tour();
    assert.deepEqual(envois, [['/arbre/parcours/p2/etape', { interactif: 'neuf', place: 'place-p2', _token: 'J' }]], 'un double clic ne pose qu’un jeu');
    assert.equal($('.adm-panneau-tete h2, [data-panneau] h2').textContent, 'Neuf');
    const liens = [...document.querySelectorAll('.adm-suite a')].map((a) => [a.textContent, a.getAttribute('href')]);
    assert.deepEqual(liens[0], ['Régler le jeu', '/x/p2/s9/config']);
    assert.deepEqual(liens.at(-1), ['Voir dans le portail', '/expositions/expo-e1/p2/s9']);
});

test('conflit : l’arbre du serveur remplace celui de la page ; élément disparu : panneau fermé', async () => {
    const { $, cle, champ, saisir } = await page((a, d, arbre) => ({ ok: false, error: 'L’arbre a changé.', arbre: { ...arbre, expositions: arbre.expositions.slice(1) } }));
    cle('nom:e1').click();
    await saisir(champ('Nom'), 'X');
    assert.equal($('[data-chemin="e1"]'), null);
    assert.equal($('[data-panneau]').hidden, true);
});

test('lien suivi pendant un enregistrement : la page attend la réponse', async () => {
    let repondre;
    const { cle, champ, saisir } = await page((a, d, arbre) => new Promise((r) => { repondre = () => r({ ok: false, error: 'Refusé.', arbre }); }));
    cle('nom:e1').click();
    await saisir(champ('Nom'), 'X');
    const suivre = () => { const e = new window.MouseEvent('click', { bubbles: true, cancelable: true }); document.querySelector('.adm-suite a:not([target])').dispatchEvent(e); return e.defaultPrevented; };
    assert.equal(suivre(), true);
    repondre();
    await tour();
    assert.equal(champ('Nom').parentElement.querySelector('.adm-erreur').textContent, 'Refusé.');
    document.addEventListener('click', (e) => { assert.equal(e.defaultPrevented, false); e.preventDefault(); }, { once: true });
    suivre();
});

test('arbre relu sans le cache du navigateur (retour arrière)', async () => {
    await page();
    const { monterMusee } = await module_('musee.js');
    const demandes = [];
    globalThis.fetch = async (adresse, options) => {
        demandes.push([adresse, options.method, options.cache]);
        return { ok: true, redirected: false, headers: new Map([['content-type', 'application/json']]), json: async () => ({ arbre: ARBRE() }) };
    };
    await monterMusee(document.querySelector('[data-musee]'));
    assert.deepEqual(demandes, [['/arbre', 'GET', 'no-store']]);
});

test('adresse : ouvre l’élément désigné, ignore une adresse inconnue', async () => {
    const { $ } = await page(undefined, ARBRE(), '#e1/p1/s2');
    assert.equal($('[data-panneau]').hidden, false);
    assert.ok($('[data-chemin="e1/p1/s2"]').classList.contains('adm-choisi'));
    const { $: $2 } = await page(undefined, ARBRE(), '#e1/zz');
    assert.equal($2('[data-panneau]').hidden, true);
});

// --- Déplacer, supprimer, annuler (#777) ---

const attendre = (ms) => new Promise((r) => { setTimeout(r, ms); });
const bouton = (texte) => [...document.querySelectorAll('.adm-panneau button, [data-panneau] button, [data-message] button')].find((b) => b.textContent === texte);
const clair = (e) => e.textContent.replaceAll('\u00a0', ' ');
const dit = () => clair(document.querySelector('[data-message]'));
const BILAN = { jeux: [], rendez_vous: [], ecrans: [], ecrans_masques: 0, etat: 'etat-bilan' };

/** Un vrai petit serveur pour les déplacements : range comme ArbreDuMusee, l'élément déplacé non compté. */
function serveur(arbre = ARBRE()) {
    const parcoursDe = (id) => [...arbre.expositions.flatMap((e) => e.parcours), ...arbre.sans_exposition].find((p) => p.id === id);
    const passer = (de, vers, id, position) => { const [x] = de.splice(de.findIndex((y) => y.id === id), 1); vers.splice(position, 0, x); };
    return (adresse, d) => {
        const [, , type, id, action] = adresse.split('/');
        if ('deplacer' === action) {
            const expo = (x) => x ? arbre.expositions.find((e) => e.id === x).parcours : arbre.sans_exposition;
            if ('exposition' === type) passer(arbre.expositions, arbre.expositions, id, d.position);
            if ('parcours' === type) passer(expo(d.depuis), expo(d.vers), id, d.position);
            if ('etape' === type) passer([...arbre.expositions.flatMap((e) => e.parcours), ...arbre.sans_exposition].find((p) => p.etapes.some((s) => s.id === id)).etapes, parcoursDe(d.vers).etapes, id, d.position);
        }
        return { ok: true, element: { id }, arbre: structuredClone(arbre) };
    };
}
const chemins = (sel) => [...document.querySelectorAll(sel)].map((e) => e.dataset.chemin);

test('déplacer au clavier : place annoncée, le clavier suit, les bouts sont dits, « Annuler » remet à la place d’avant', async () => {
    const { cle, touche, envois } = await page(serveur());
    cle('poignee:e2').focus();
    touche(cle('poignee:e2'), 'ArrowUp');
    await tour();
    assert.deepEqual(envois[0], ['/arbre/exposition/e2/deplacer', { position: 0, etat: 'etat-e2', place: 'place', _token: 'J' }]);
    assert.deepEqual(chemins('.adm-expo[data-chemin]'), ['e2', 'e1', 'e3']);
    assert.match(dit(), /« Expo e2 » : place 1 sur 3/);
    assert.equal(document.activeElement, cle('poignee:e2'));
    touche(cle('poignee:e2'), 'ArrowUp');
    await tour();
    assert.equal(envois.length, 1, 'rien à envoyer');
    assert.equal(dit(), 'Déjà en premier.');

    touche(cle('poignee:e1/p1/s1'), 'ArrowRight');
    await tour();
    assert.deepEqual(envois[1], ['/arbre/etape/s1/deplacer', { position: 1, etat: 'etat-s1', place_depart: 'place-p1', place_arrivee: 'place-p1', vers: 'p1', _token: 'J' }]);
    assert.deepEqual(chemins('[data-chemin="e1/p1"] .adm-jeu'), ['e1/p1/s2', 'e1/p1/s1']);
    bouton('Annuler').click();
    await tour();
    assert.deepEqual(chemins('[data-chemin="e1/p1"] .adm-jeu'), ['e1/p1/s1', 'e1/p1/s2']);
    assert.equal(bouton('Annuler'), undefined, 'une annulation ne s’annule pas');
});

test('deux flèches de suite : la seconde part de la place laissée par la première', async () => {
    const { cle, touche, envois } = await page(serveur());
    touche(cle('poignee:e1'), 'ArrowDown');
    touche(cle('poignee:e1'), 'ArrowDown');
    await tour();
    assert.deepEqual(envois.map(([, d]) => d.position), [1, 2]);
    assert.deepEqual(chemins('.adm-expo[data-chemin]'), ['e2', 'e3', 'e1']);
});

test('panneau : monter, descendre, changer d’exposition ; le panneau suit, puis tout s’annule', async () => {
    const { $, cle, envois, window, champ } = await page(serveur());
    cle('nom:e1/p2').click();
    assert.equal(bouton('Descendre').getAttribute('aria-disabled'), 'true');
    bouton('Monter').click();
    await tour();
    assert.deepEqual(chemins('[data-chemin="e1"] .adm-rangee'), ['e1/p2', 'e1/p1']);
    const lieu = champ('Dans l’exposition');
    assert.deepEqual([...lieu.options].map((o) => [o.textContent, o.disabled]), [['Expo e1', false], ['Expo e2', false], ['Expo e3 (pleine)', true]]);
    lieu.value = 'e2';
    lieu.dispatchEvent(new window.Event('change', { bubbles: true }));
    await tour();
    assert.deepEqual(envois[1], ['/arbre/parcours/p2/deplacer', { position: 0, etat: 'etat-p2', place_depart: 'place-e1', place_arrivee: 'place-e2', depuis: 'e1', vers: 'e2', _token: 'J' }]);
    assert.equal(window.location.hash, '#e2/p2');
    assert.equal($('[data-panneau]').hidden, false);
    assert.equal(champ('Dans l’exposition').value, 'e2');
    bouton('Annuler').click();
    await tour();
    assert.deepEqual(chemins('[data-chemin="e1"] .adm-rangee'), ['e1/p2', 'e1/p1']);
    assert.equal(window.location.hash, '#e1/p2');

    cle('nom:e1/p1/s1').click();
    assert.ok(bouton('Avancer') && bouton('Reculer'));
    const parcours_ = champ('Dans le parcours');
    parcours_.value = 'e3/a';
    parcours_.dispatchEvent(new window.Event('change', { bubbles: true }));
    await tour();
    assert.ok($('[data-chemin="e3/a/s1"]'));
    assert.match(dit(), /place 1 sur 1, dans « Parcours a »/);
});

test('liste changée aux flèches : un seul envoi, quand on la quitte', async () => {
    const { cle, envois, window, touche, champ } = await page(serveur());
    cle('nom:-/libre').click();
    const lieu = champ('Dans l’exposition');
    assert.equal(lieu.options[0].textContent, 'Aucune');
    lieu.focus();
    for (const v of ['e1', 'e2']) { touche(lieu, 'ArrowDown'); lieu.value = v; lieu.dispatchEvent(new window.Event('change', { bubbles: true })); }
    await tour();
    assert.equal(envois.length, 0);
    lieu.dispatchEvent(new window.Event('blur'));
    await tour();
    assert.deepEqual(envois.map(([, d]) => [d.depuis, d.vers]), [['', 'e2']]);
    bouton('Annuler').click();
    await tour();
    assert.deepEqual([envois[1][1].depuis, envois[1][1].vers], ['e2', ''], 'revenu dans aucune exposition');
});

test('déplacement refusé ou en conflit : l’arbre du serveur, et la raison', async () => {
    const { cle, touche } = await page((a, d, arbre) => ({ ok: false, error: 'L’arbre a changé.', arbre: { ...arbre, expositions: arbre.expositions.toReversed() } }));
    touche(cle('poignee:e1'), 'ArrowDown');
    await tour();
    assert.deepEqual(chemins('.adm-expo[data-chemin]'), ['e3', 'e2', 'e1']);
    assert.equal(dit(), 'L’arbre a changé.');
});

test('glisser : place d’après le voisin, exposition pleine refusée avec une phrase, rien sans exposition', async () => {
    const poses = [];
    const Sortable = { create: (element, reglages) => { poses.push({ element, ...reglages }); return { destroy() {} }; } };
    const { $, cle, envois } = await page(serveur(), ARBRE(), '', { Sortable });
    const de = (dans) => poses.findLast((p) => p.element.dataset.dans === dans);
    const sur = (dans) => ({ el: de(dans).element, options: de(dans) });
    const p1 = $('[data-chemin="e1/p1"]');
    assert.equal(de('e2').group.put(sur('e2'), sur('e1'), p1), true);
    assert.equal(de('e3').group.put(sur('e3'), sur('e1'), p1), false, 'pleine');
    assert.equal(de('-').group.put(sur('-'), sur('e1'), p1), false);
    assert.equal(de('e2').group.put(sur('e2'), sur('e1/p1'), $('[data-chemin="e1/p1/s1"]')), false, 'un jeu ne va pas à la place d’un parcours');

    // Déposé sur l'exposition pleine : rien ne part
    de('e1').onStart({ item: p1 });
    assert.ok($('[data-chemin="e3"]').classList.contains('adm-refusee'));
    document.elementFromPoint = () => $('[data-chemin="e3"] h2');
    de('e1').onEnd({ item: p1, to: de('e1').element, originalEvent: { clientX: 1, clientY: 1 } });
    await tour();
    assert.equal(envois.length, 0);
    assert.match(dit(), /« Expo e3 » est pleine : 5 parcours au maximum/);
    assert.equal($('.adm-refusee'), null);

    // Déposé devant p1
    const p2 = $('[data-chemin="e1/p2"]');
    document.elementFromPoint = () => null;
    de('e1').onStart({ item: p2 });
    de('e1').element.prepend(p2);
    de('e1').onEnd({ item: p2, to: de('e1').element, originalEvent: {} });
    await tour();
    assert.equal(envois[0][1].position, 0);
    assert.deepEqual(chemins('[data-chemin="e1"] .adm-rangee'), ['e1/p2', 'e1/p1']);
    assert.ok(cle('poignee:e1/p2'));
});

test('annuler un nouveau nom : l’ancien revient, vide pour un jeu qui avait celui du catalogue', async () => {
    const arbre = ARBRE();
    arbre.expositions[0].parcours[0].etapes[0].titre_saisi = null;
    const { cle, touche, envois, window } = await page(undefined, arbre);
    for (const [quoi, ancien] of [['e1/p1', 'Parcours p1'], ['e1/p1/s1', '']]) {
        cle(`crayon:${quoi}`).click();
        document.activeElement.value = 'Neuf';
        touche(document.activeElement, 'Enter');
        await tour();
        document.body.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true }));
        await tour();
        assert.equal(envois.at(-1)[1].nom, ancien);
        assert.equal(dit(), 'Ancien nom remis');
    }
    assert.equal(envois.length, 4);
});

test('annuler une création : supprimée d’après son bilan ; gardée si quelqu’un s’en sert déjà', async () => {
    let jeux = [];
    const { cle, touche, envois } = await page((a, d, arbre) => {
        if (a.endsWith('/supprimer')) return { ok: true, arbre };
        arbre.expositions[1].parcours.push(parcours('neuf'));
        return { ok: true, element: { id: 'neuf' }, arbre };
    }, ARBRE(), '', { bilan: () => ({ ok: true, bilan: { ...BILAN, jeux, expositions: [] } }) });
    const creer = async () => {
        cle('plus:e2').click();
        document.activeElement.value = 'Neuf';
        touche(document.activeElement, 'Enter');
        await tour();
        bouton('Annuler').click();
        await tour();
    };
    await creer();
    assert.deepEqual(envois[1], ['/arbre/parcours/neuf/supprimer', { etat: 'etat-bilan', exposition: 'e2', portee: '', confirme: '', _token: 'J' }]);
    assert.equal(cle('nom:e2/neuf'), undefined);
    jeux = [{ id: 'x', titre: 'X' }];
    await creer();
    assert.equal(envois.length, 3, 'pas de suppression');
    assert.ok(cle('nom:e2/neuf'));
    assert.match(dit(), /quelqu’un d’autre/);
});

test('supprimer : la corbeille ouvre le bilan ; caché aussitôt, envoyé à la fin du délai, sauf « Annuler »', async () => {
    const bilans = [];
    const bilan = (a) => { bilans.push(a); return { ok: true, bilan: { ...BILAN, type: 'exposition', parcours_supprimes: [{ id: 'p1', libelle: 'Parcours p1' }],
        parcours_gardes: [{ id: 'p2', libelle: 'Parcours p2', expositions: [{ id: 'e2', libelle: 'Expo e2' }], expositions_masquees: 1 }],
        jeux: [{ id: 's1', titre: 'Le quiz' }], ecrans: [{ id: 'o', nom: 'Hall', effet: 'supprime' }] } }; };
    const { $, cle, envois } = await page((a, d, arbre) => ({ ok: true, arbre: { ...arbre, expositions: arbre.expositions.slice(1) } }), ARBRE(), '', { bilan, delai: 60 });
    const ouvrir = async () => { cle('corbeille:e1').click(); await tour(); };
    await ouvrir();
    assert.deepEqual(bilans, ['/arbre/exposition/e1/bilan']);
    for (const phrase of [/1 parcours supprimé : « Parcours p1 »/, /1 jeu retiré.*« Le quiz »/, /« Parcours p2 » est gardé : il est aussi dans « Expo e2 » et 1 exposition d’un autre organisateur/, /1 écran du musée supprimé : « Hall »/]) assert.match(clair($('.adm-bilan')), phrase);
    assert.equal(envois.length, 0);
    bouton('Supprimer l’exposition').click();
    await tour();
    assert.equal($('[data-chemin="e1"]'), null);
    assert.equal($('[data-panneau]').hidden, true);
    assert.equal(document.activeElement, cle('nom:e2'));
    bouton('Annuler').click();
    await attendre(90);
    assert.equal(envois.length, 0, 'rien n’est parti');
    assert.equal(document.activeElement, cle('nom:e1'));

    await ouvrir();
    bouton('Supprimer l’exposition').click();
    await attendre(90);
    assert.deepEqual(envois, [['/arbre/exposition/e1/supprimer', { etat: 'etat-bilan', _token: 'J' }]]);
    assert.equal(dit(), '');
    assert.equal($('[data-chemin="e1"]'), null);
});

test('parcours partagé : retiré d’ici seulement, ou supprimé partout si c’est permis', async () => {
    const arbre = () => { const a = ARBRE(); a.expositions[1].parcours.push(parcours('p1', [etape('s1', 'Le quiz')], { partage: true })); return a; };
    let partout_permis = true;
    const bilan = () => ({ ok: true, bilan: { ...BILAN, type: 'parcours', partage: true, partout_permis, expositions: [{ id: 'e2', libelle: 'Expo e2' }], expositions_masquees: 0 } });
    for (const [texte, portee, confirme, reste] of [['Retirer de cette exposition seulement', 'exposition', '', true], ['Supprimer partout', 'partout', '1', false]]) {
        const { $, cle, envois, window } = await page(undefined, arbre(), '', { bilan });
        cle('corbeille:e1/p1').click();
        await tour();
        assert.match(clair($('.adm-bilan')), /aussi dans « Expo e2 »/);
        bouton(texte).click();
        await tour();
        assert.equal($('[data-chemin="e1/p1"]'), null);
        assert.equal(Boolean($('[data-chemin="e2/p1"]')), reste);
        window.dispatchEvent(new window.Event('pagehide'));
        assert.deepEqual(envois, [['/arbre/parcours/p1/supprimer', { etat: 'etat-bilan', exposition: 'e1', portee, confirme, _token: 'J' }]], 'page quittée : envoyé aussitôt');
    }
    partout_permis = false;
    const { cle } = await page(undefined, arbre(), '', { bilan });
    cle('corbeille:e1/p1').click();
    await tour();
    assert.equal(bouton('Supprimer partout'), undefined);
});

test('une nouvelle action envoie d’abord la suppression en attente ; un refus la fait revenir', async () => {
    const { $, cle, touche, envois, window } = await page((a, d, arbre) => a.endsWith('/supprimer') ? { ok: false, error: 'L’arbre a changé.', arbre } : { ok: true, element: { id: 'e2' }, arbre }, ARBRE(), '', { bilan: () => ({ ok: true, bilan: { ...BILAN, type: 'etape', parcours: { libelle: 'P', expositions: [], expositions_masquees: 0 } } }) });
    cle('nom:e1/p1/s1').click();
    bouton('Supprimer…').click();
    await tour();
    bouton('Retirer le jeu').click();
    await tour();
    assert.equal($('[data-chemin="e1/p1/s1"]'), null);
    cle('crayon:e2').click();
    const champ = document.activeElement;
    champ.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true }));
    assert.equal($('[data-chemin="e1/p1/s1"]'), null, 'Ctrl+Z dans un champ : celui du navigateur');
    champ.value = 'Neuf';
    touche(champ, 'Enter');
    await tour();
    assert.deepEqual(envois.map(([a]) => a), ['/arbre/etape/s1/supprimer', '/arbre/exposition/e2/renommer']);
    assert.ok($('[data-chemin="e1/p1/s1"]'));
});

test('bilan périmé : relu avant de confirmer', async () => {
    let lus = 0;
    const { cle, touche, envois } = await page((a, d, arbre) => ({ ok: true, element: { id: 'e1' }, arbre }), ARBRE(), '', { bilan: () => { lus += 1; return { ok: true, bilan: { ...BILAN, type: 'exposition', parcours_supprimes: [], parcours_gardes: [] } }; } });
    cle('corbeille:e2').click();
    await tour();
    cle('crayon:e1').click();
    document.activeElement.value = 'Neuf';
    touche(document.activeElement, 'Enter');
    await tour();
    assert.equal(lus, 2);
    bouton('Supprimer l’exposition').click();
    await tour();
    assert.equal(envois.length, 1, 'le renommage seulement : la suppression attend');
});

test('recherche rapide : tous les mots, sans accents, les titres les plus proches d’abord', async () => {
    const { chercher } = await module_('aller.js');
    const lieu = (genre, titre, detail = '', mots = '') => ({ genre, titre, detail, adresse: '/', mots });
    const lieux = [lieu('Page', 'Médiathèque', '', 'images'), lieu('Jeu', 'La faune', 'Les secrets du musée'), lieu('Exposition', 'Les secrets du musée'), lieu('Catalogue', 'Quiz')];
    const titres = (terme) => chercher(lieux, terme).map((l) => l.titre);
    assert.deepEqual(titres('secrets'), ['Les secrets du musée', 'La faune']);
    assert.deepEqual(titres('MEDIA'), ['Médiathèque']);
    assert.deepEqual(titres('faune secrets'), ['La faune']);
    assert.deepEqual(titres('image'), ['Médiathèque']);
    assert.deepEqual(titres(''), ['Médiathèque', 'Les secrets du musée']);
    assert.deepEqual(titres('zzz'), []);
});

test('exposition cachée : dite aussi quand elle est repliée (#818)', async () => {
    const arbre = { ...ARBRE(), expositions: [exposition('e1', [parcours('p1', [etape('s1', 'Le quiz')])], { en_preparation: true })] };
    const { $ } = await page(undefined, arbre);
    const infos = () => $('.adm-expo .adm-infos').textContent;
    assert.equal(infos(), 'En préparation : cachée aux visiteurs');
    $('[data-replier]').click();
    await tour();
    assert.equal($('.adm-expo-tete [aria-expanded]').getAttribute('aria-expanded'), 'false');
    assert.equal(infos(), 'En préparation : cachée aux visiteurs');
});
