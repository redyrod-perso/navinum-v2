// Dévoilement : parties automatiques à 2 joueurs (#456), plan dans plans/devoilement.md.
import { test, expect } from '../lib/test.js';
import { capture, panneauRejouer, rejouerADeux, rienDeCoupe, creerJoueur, lancerEtape, creerPartie, rejoindreParCode, ecart, veille, ralentir, imagesParSeconde, fermer } from '../lib/navinum.js';
import { mesurer } from '../lib/rapport.js';
// Points de départ des mineurs, calculés par le moteur du jeu lui-même (logique pure, sans DOM) : lu, jamais modifié
import { departs, LARGEUR, HAUTEUR } from '../../../interactifs/devoilement/src/logique/moteur.js';

/** Étape du jeu de données `parties-test` : deux manches de 20 s, un rôdeur. */
const ETAPE = 'Dévoilement (parties de test)';
const MANCHES = 2;

const SEUILS = { chargement: 3_000, chargementLent: 8_000, entree: 1_500, depart: 500, propagation: 1_000, fps: 30 };

test.describe.configure({ timeout: 300_000 });

const manche = (n) => (page) => page.getByText(`Manche ${n}/${MANCHES}`, { exact: true });
const carte = (page, pseudo) => page.locator('li.dv-carte', { hasText: pseudo }).locator('strong.dv-chiffre');

/** Joueurs dans la même partie : le premier crée, les autres entrent par le code. */
async function ensemble(browser, testInfo, pseudos = ['Alice', 'Bruno'], { lent = [] } = {}) {
    const joueurs = [];
    for (const pseudo of pseudos) {
        const j = await creerJoueur(browser, pseudo);
        if (lent.includes(pseudo)) await ralentir(j);
        await mesurer(testInfo, `chargement ${pseudo}${lent.includes(pseudo) ? ' (ralenti)' : ''}`, await lancerEtape(j, ETAPE), { seuil: lent.includes(pseudo) ? SEUILS.chargementLent : SEUILS.chargement });
        joueurs.push(j);
    }
    const [hote, ...autres] = joueurs;
    const code = await creerPartie(hote);
    for (const j of autres) await mesurer(testInfo, `entrée de ${j.pseudo} vue par l'hôte`, await rejoindreParCode(j, code, hote), { seuil: SEUILS.entree });
    return joueurs;
}

/**
 * Touches d'une capture pour le mineur de rang `rang` parmi `n` : entrer dans le voile depuis son bord, le longer
 * (en s'éloignant du coin le plus proche), revenir au bord.
 */
function trajet(rang, n) {
    const { x, y } = departs(n)[rang];
    const [L, H] = [LARGEUR - 1, HAUTEUR - 1];
    if (y === 0 || y === H) return [y === 0 ? 'ArrowDown' : 'ArrowUp', x > L / 2 ? 'ArrowLeft' : 'ArrowRight', y === 0 ? 'ArrowUp' : 'ArrowDown'];
    return [x === 0 ? 'ArrowRight' : 'ArrowLeft', y > H / 2 ? 'ArrowUp' : 'ArrowDown', x === 0 ? 'ArrowLeft' : 'ArrowRight'];
}

/**
 * Capture d'une zone au clavier par `joueurs[rang]` ; rend le délai (ms) entre son propre pourcentage et celui que
 * voient les autres.
 */
async function capturer(joueurs, rang) {
    const joueur = joueurs[rang];
    const [entrer, longer, sortir] = trajet(rang, joueurs.length);
    for (const [touche, ms] of [[entrer, 700], [longer, 700], [sortir, 1500]]) {
        await joueur.page.keyboard.down(touche);
        await joueur.page.waitForTimeout(ms);
        await joueur.page.keyboard.up(touche);
    }
    return ecart(joueurs, (page) => carte(page, joueur.pseudo).filter({ hasNotText: /^0 %$/ }), { timeout: 10_000 });
}

/** Fin de la manche (au temps) puis cartel ; « Manche suivante » ou « Voir le résultat » pour chacun. */
async function finDeManche(joueurs, derniere) {
    await Promise.all(joueurs.map(async (j) => {
        await j.page.getByRole('button', { name: 'Voir le cartel' }).click({ timeout: 60_000 });
        await j.page.getByRole('button', { name: derniere ? 'Voir le résultat' : 'Manche suivante' }).click();
    }));
}

/** Classement final, « (vous) » remplacé par rien : identique chez tous, sans erreur dans la console. */
async function finIdentique(joueurs) {
    const classements = await Promise.all(joueurs.map(async (j) => {
        await expect(j.page.getByRole('button', { name: 'Nouvelle partie' })).toBeVisible({ timeout: 30_000 });
        return (await j.page.locator('.dv-rangs li').allInnerTexts()).map((l) => l.replace(/\s*\(vous\)/, '').replace(/\s+/g, ' ').trim());
    }));
    for (const c of classements.slice(1)) expect(c).toEqual(classements[0]);
    for (const j of joueurs) expect(j.erreurs, `erreurs console de ${j.pseudo}`).toEqual([]);
}

test('à 2 par le code : départs communs, capture vue par l\'autre, même classement', async ({ browser }, testInfo) => {
    const [a, b] = await ensemble(browser, testInfo);
    await a.page.getByRole('button', { name: 'Lancer la partie' }).click();
    await mesurer(testInfo, 'écart de départ, manche 1', await ecart([a, b], manche(1)), { seuil: SEUILS.depart });
    await a.page.waitForTimeout(4_000); // décompte
    await mesurer(testInfo, 'images par seconde (A)', await imagesParSeconde(a.page), { unite: 'i/s' });
    await mesurer(testInfo, 'capture de A vue par B', await capturer([a, b], 0), { seuil: SEUILS.propagation });
    await mesurer(testInfo, 'capture de B vue par A', await capturer([a, b], 1), { seuil: SEUILS.propagation });
    await finDeManche([a, b], false);
    await mesurer(testInfo, 'écart de départ, manche 2', await ecart([a, b], manche(2), { timeout: 90_000 }), { seuil: SEUILS.depart });
    await finDeManche([a, b], true);
    await finIdentique([a, b]);
    await fermer(a, b);
});

test('veille de B à la fin de la manche 1, réveil pendant la pause (#428) : il part quand même à la manche 2', async ({ browser }, testInfo) => {
    const [a, b] = await ensemble(browser, testInfo);
    await a.page.getByRole('button', { name: 'Lancer la partie' }).click();
    await expect(manche(1)(b.page)).toBeVisible();
    // B s'endort avant la fin de la manche (décompte + 20 s) et dort pendant l'annonce de la manche 2 par l'hôte
    await a.page.waitForTimeout(16_000);
    await veille(b, 20_000, { geler: true });
    // Au réveil, le jeu s'est mis en pause (page cachée) : B reprend, comme sur un téléphone
    const reprendre = b.page.getByRole('button', { name: 'Reprendre la partie' });
    if (await reprendre.isVisible()) await reprendre.click();
    await finDeManche([a, b], false);
    await mesurer(testInfo, 'écart de départ, manche 2 (B réveillé)', await ecart([a, b], manche(2), { timeout: 90_000 }), { seuil: SEUILS.depart });
    await b.page.waitForTimeout(4_000);
    await mesurer(testInfo, 'capture de B (réveillé) vue par A', await capturer([a, b], 1), { seuil: SEUILS.propagation });
    await finDeManche([a, b], true);
    await finIdentique([a, b]);
    await fermer(a, b);
});

test('à 3 joueurs : départs communs et même classement', async ({ browser }, testInfo) => {
    const joueurs = await ensemble(browser, testInfo, ['Alice', 'Bruno', 'Chloé']);
    const [a, b, c] = joueurs;
    await a.page.getByRole('button', { name: 'Lancer la partie' }).click();
    await mesurer(testInfo, 'écart de départ, manche 1', await ecart(joueurs, manche(1)), { seuil: SEUILS.depart });
    await a.page.waitForTimeout(4_000);
    await mesurer(testInfo, 'capture de C vue par A et B', await capturer(joueurs, 2), { seuil: SEUILS.propagation });
    await finDeManche(joueurs, false);
    await mesurer(testInfo, 'écart de départ, manche 2', await ecart(joueurs, manche(2), { timeout: 90_000 }), { seuil: SEUILS.depart });
    await finDeManche(joueurs, true);
    await finIdentique(joueurs);
    await fermer(...joueurs);
});

test('téléphone d\'entrée de gamme (B) : 4G simulée, processeur ×4', async ({ browser }, testInfo) => {
    const [a, b] = await ensemble(browser, testInfo, ['Alice', 'Bruno'], { lent: ['Bruno'] });
    await a.page.getByRole('button', { name: 'Lancer la partie' }).click();
    await mesurer(testInfo, 'écart de départ, manche 1', await ecart([a, b], manche(1)), { seuil: SEUILS.depart });
    await b.page.waitForTimeout(4_000);
    await mesurer(testInfo, 'images par seconde (B ralenti)', await imagesParSeconde(b.page), { unite: 'i/s', seuil: null });
    await mesurer(testInfo, 'capture de B (ralenti) vue par A', await capturer([a, b], 1), { seuil: SEUILS.propagation });
    await finDeManche([a, b], false);
    await mesurer(testInfo, 'écart de départ, manche 2', await ecart([a, b], manche(2), { timeout: 90_000 }), { seuil: SEUILS.depart });
    await finDeManche([a, b], true);
    await finIdentique([a, b]);
    await fermer(a, b);
});

const commencer = (page) => page.getByRole('button', { name: 'Commencer maintenant' });

test('« Commencer maintenant » (#541) : l\'hôte avance la manche 2, les deux partent ensemble ; B ne voit pas le bouton', async ({ browser }, testInfo) => {
    const [a, b] = await ensemble(browser, testInfo);
    await a.page.getByRole('button', { name: 'Lancer la partie' }).click();
    await expect(manche(1)(a.page)).toBeVisible();
    await finDeManche([a, b], false);
    await expect(commencer(a.page)).toBeVisible();
    await expect(b.page.getByText(/^Départ dans \d+ s$/)).toBeVisible();
    await expect(commencer(b.page)).toBeHidden();
    await a.page.screenshot({ path: testInfo.outputPath('attente-hote-portrait.png') });
    const clic = Date.now();
    await commencer(a.page).click();
    // Sans le bouton, la manche 2 part 50 s après la fin de la manche 1 : ici, dans les secondes qui suivent le clic
    await mesurer(testInfo, 'écart de départ, manche 2 avancée', await ecart([a, b], manche(2), { timeout: 10_000 }), { seuil: SEUILS.depart });
    await mesurer(testInfo, 'manche 2 chargée après le clic', Date.now() - clic, { seuil: 6_000 });
    await a.page.waitForTimeout(4_000); // décompte du plateau, gardé à plusieurs
    await mesurer(testInfo, 'capture de B vue par A (manche avancée)', await capturer([a, b], 1), { seuil: SEUILS.propagation });
    await finDeManche([a, b], true);
    await finIdentique([a, b]);
    await fermer(a, b);
});

test('seul (#541) : « Commencer maintenant » lance la manche 2 aussitôt', async ({ browser }, testInfo) => {
    const a = await creerJoueur(browser, 'Alice');
    await mesurer(testInfo, 'chargement Alice', await lancerEtape(a, ETAPE), { seuil: SEUILS.chargement });
    await a.page.getByRole('button', { name: 'Jouer seul' }).click();
    await expect(manche(1)(a.page)).toBeVisible({ timeout: 10_000 });
    await finDeManche([a], false);
    await a.page.screenshot({ path: testInfo.outputPath('attente-seul-portrait.png') });
    const clic = Date.now();
    await commencer(a.page).click();
    await expect(manche(2)(a.page)).toBeVisible({ timeout: 5_000 });
    await mesurer(testInfo, 'manche 2 chargée après le clic (seul)', Date.now() - clic, { seuil: 3_000 });
    await expect(a.page.getByText(/^Départ dans/)).toHaveCount(0);
    await finDeManche([a], true);
    await expect(panneauRejouer(a.page), 'jouée seul : « Rejouer avec d\'autres » (#503)').toBeVisible({ timeout: 30_000 });
    expect(a.erreurs, 'erreurs console').toEqual([]);
    await fermer(a);
});

test('#503 : partie seul finie, puis à deux dans la même page : la manche 1 va au bout et la manche 2 est annoncée', async ({ browser }) => {
    const a = await creerJoueur(browser, 'Alice', { largeur: 375, hauteur: 812 });
    const b = await creerJoueur(browser, 'Bruno');
    await Promise.all([lancerEtape(a, ETAPE), lancerEtape(b, ETAPE)]);
    await a.page.getByRole('button', { name: /Jouer seul/ }).click();
    await finDeManche([a], false);
    await a.page.getByRole('button', { name: 'Commencer maintenant' }).click();
    await finDeManche([a], true);
    await expect(panneauRejouer(a.page)).toBeVisible();
    await rienDeCoupe(a.page);
    await capture(a.page, 'devoilement-fin', { entiere: true });
    // Les fins de manche de la première partie ne doivent rien finir dans la seconde
    await rejouerADeux(a, b);
    await ecart([a, b], manche(1));
    const depart = Date.now();
    await a.page.getByRole('button', { name: 'Voir le cartel' }).waitFor({ timeout: 60_000 });
    expect(Date.now() - depart, 'durée de la manche 1 (20 s)').toBeGreaterThan(18_000);
    await finDeManche([a, b], false);
    await a.page.getByRole('button', { name: 'Commencer maintenant' }).click();
    await ecart([a, b], manche(2), { timeout: 30_000 });
    expect([...a.erreurs, ...b.erreurs]).toEqual([]);
    await fermer(a, b);
});

test('#503 : partie seul abandonnée, « Rejouer seul » relance une partie', async ({ browser }) => {
    const a = await creerJoueur(browser, 'Alice', { largeur: 375, hauteur: 812 });
    await lancerEtape(a, ETAPE);
    await a.page.getByRole('button', { name: /Jouer seul/ }).click();
    await expect(manche(1)(a.page)).toBeVisible({ timeout: 20_000 });
    await a.page.waitForTimeout(4_000); // décompte
    await a.page.getByRole('button', { name: /^Pause/ }).click();
    await a.page.getByRole('button', { name: 'Abandonner' }).click();
    await expect(panneauRejouer(a.page)).toBeVisible();
    await a.page.getByRole('button', { name: 'Rejouer seul' }).click();
    await expect(manche(1)(a.page)).toBeVisible({ timeout: 20_000 });
    await expect(panneauRejouer(a.page)).toHaveCount(0);
    expect(a.erreurs).toEqual([]);
    await fermer(a);
});
