// Quiz : parties automatiques à 2 joueurs (#456), plan dans plans/quiz.md.
import { test, expect } from '@playwright/test';
import { creerJoueur, ouvrir, creerPartie, rejoindreParCode, rejoindreParLien, ecart, veille, ralentir, tasJs, rienDeCoupe, resume, fermer } from '../lib/navinum.js';
import { mesurer } from '../lib/rapport.js';

/** Quiz multijoueur (manifeste public/interactifs/01a1ff1a-…/navinum.json), jeu de données `test-minimal`. */
const QUIZ = '01a1ff1a-e2c7-7a84-a105-14bce90f8e06';

/** Seuils proposés (ms) : au-delà, la mesure est signalée dans le rapport. */
const SEUILS = { chargement: 3_000, chargementLent: 8_000, entree: 1_500, depart: 1_000, question: 1_000 };

/** Numéro de question du compteur arcade (« 01/10 »). */
const compteur = (n, total) => (page) => page.getByText(`${String(n).padStart(String(total).length, '0')}/${total}`, { exact: true });

/** L'hôte lance la partie : thème « Histoire ». Rend le nombre de questions. */
async function lancer(hote) {
    await hote.page.getByRole('button', { name: /Lancer la partie/ }).click();
    await hote.page.getByRole('button', { name: 'Histoire' }).click();
    await hote.page.getByRole('button', { name: /Lancer la partie/ }).click();
    await expect(hote.page.getByText(/^\d+\/\d+$/).first()).toBeVisible();
    const texte = await hote.page.getByText(/^0?1\/\d+$/).first().innerText();
    return Number(texte.split('/')[1]);
}

/** Répond à la question affichée (première réponse encore possible). */
async function repondre(joueur) {
    const reponse = joueur.page.locator('button.etiquette:not([disabled])').first();
    if (await reponse.count()) await reponse.click({ timeout: 3_000 }).catch(() => {});
}

/** Classement de l'écran de fin : [nom, points], « Vous » remplacé par le pseudo du joueur. */
async function classement(joueur) {
    await expect(joueur.page.getByRole('button', { name: 'Rejouer' })).toBeVisible({ timeout: 30_000 });
    const lignes = await joueur.page.locator('.podium__place, .classement-suite li, .quiz-fin__score').evaluateAll((els) => els.map((e) => e.innerText.replace(/\s+/g, ' ').trim()));
    return lignes.map((l) => l.replace(/\bVous\b/, joueur.pseudo)).sort();
}

/**
 * Joue la partie jusqu'au bout : à chaque question, l'écart d'affichage entre les joueurs, puis chacun répond.
 * `pendant(q)` : action à la question q (veille, rechargement, rotation…). Rend les écarts (ms).
 */
async function jouer(joueurs, total, pendant = async () => {}) {
    const ecarts = [];
    for (let q = 1; q <= total; q++) {
        ecarts.push(await ecart(joueurs, compteur(q, total), { timeout: 20_000 }));
        await pendant(q);
        await Promise.all(joueurs.map(repondre));
    }
    return ecarts;
}

/** Deux joueurs dans la même partie : A crée, B entre par le code. */
async function aDeux(browser, testInfo, ecrans = {}) {
    const a = await creerJoueur(browser, 'Alice', ecrans.a);
    const b = await creerJoueur(browser, 'Bruno', ecrans.b);
    await mesurer(testInfo, 'chargement A', await ouvrir(a, QUIZ), { seuil: SEUILS.chargement });
    await mesurer(testInfo, 'chargement B', await ouvrir(b, QUIZ), { seuil: SEUILS.chargement });
    const code = await creerPartie(a);
    await mesurer(testInfo, 'entrée de B vue par A', await rejoindreParCode(b, code, a), { seuil: SEUILS.entree });
    return { a, b, code };
}

/** Fin identique des deux côtés, sans erreur dans la console. */
async function finIdentique(a, b) {
    const [ca, cb] = await Promise.all([classement(a), classement(b)]);
    expect(ca).toEqual(cb);
    expect(a.erreurs, 'erreurs console de A').toEqual([]);
    expect(b.erreurs, 'erreurs console de B').toEqual([]);
}

test('à 2 par le code : départ simultané, réponses, même classement', async ({ browser }, testInfo) => {
    const { a, b } = await aDeux(browser, testInfo);
    const total = await lancer(a);
    const ecarts = await jouer([a, b], total);
    await mesurer(testInfo, 'écart de départ', ecarts[0], { seuil: SEUILS.depart });
    const { mediane, max } = resume(ecarts.slice(1));
    await mesurer(testInfo, 'écart par question (médiane)', mediane, { seuil: SEUILS.question });
    await mesurer(testInfo, 'écart par question (max)', max);
    await finIdentique(a, b);
    await fermer(a, b);
});

test('entrée par le lien partagé', async ({ browser }, testInfo) => {
    const a = await creerJoueur(browser, 'Alice');
    const b = await creerJoueur(browser, 'Bruno');
    await ouvrir(a, QUIZ);
    const code = await creerPartie(a);
    await mesurer(testInfo, 'entrée par le lien', await rejoindreParLien(b, QUIZ, code, a), { seuil: SEUILS.chargement });
    const total = await lancer(a);
    await jouer([a, b], total);
    await finIdentique(a, b);
    await fermer(a, b);
});

test('veille de B en pleine partie, puis reprise', async ({ browser }, testInfo) => {
    const { a, b } = await aDeux(browser, testInfo);
    const total = await lancer(a);
    const ecarts = await jouer([a, b], total, async (q) => {
        if (q === 3) await veille(b, 5_000);
    });
    await mesurer(testInfo, 'écart à la reprise (question 4)', ecarts[3] ?? null, { seuil: SEUILS.question });
    await finIdentique(a, b);
    await fermer(a, b);
});

test('rechargement de B en pleine partie, puis reprise', async ({ browser }, testInfo) => {
    // Le quiz ne reprend pas encore la partie après un rechargement : échec attendu jusqu'à #505 (retirer alors cette ligne)
    test.fail(true, '#505 : reprise du quiz après un rechargement');
    const { a, b } = await aDeux(browser, testInfo);
    const total = await lancer(a);
    await jouer([a, b], total, async (q) => {
        if (q === 3) {
            const debut = Date.now();
            await b.page.reload();
            await expect(compteur(3, total)(b.page).or(compteur(4, total)(b.page))).toBeVisible({ timeout: 20_000 });
            await mesurer(testInfo, 'retour dans la partie après rechargement', Date.now() - debut, { seuil: SEUILS.chargement });
        }
    });
    await finIdentique(a, b);
    await fermer(a, b);
});

test('« Rejouer » trois fois sans recharger : mémoire et vitesse stables', async ({ browser }, testInfo) => {
    const { a, b } = await aDeux(browser, testInfo);
    const tas = [];
    for (let manche = 1; manche <= 3; manche++) {
        const debut = Date.now();
        const total = await lancer(a);
        await jouer([a, b], total);
        await finIdentique(a, b);
        await mesurer(testInfo, `durée de la partie ${manche}`, Date.now() - debut);
        tas.push(await tasJs(a));
        if (manche < 3) {
            await a.page.getByRole('button', { name: 'Rejouer' }).click();
            await b.page.getByRole('button', { name: 'Rejouer' }).click();
            // Rejouer ramène à l'entrée en partie : même scénario, nouvelle partie
            const code = await creerPartie(a);
            await rejoindreParCode(b, code, a);
        }
    }
    await mesurer(testInfo, 'tas JS de A, parties 1 → 3', `${tas.join(' → ')}`, { unite: 'Mo' });
    await mesurer(testInfo, 'hausse du tas JS', Math.round(((tas[2] - tas[0]) / tas[0]) * 100), { unite: '%', seuil: 25 });
    await fermer(a, b);
});

test('tailles d\'écran : 375×812 et 640×360, rotation en pleine partie', async ({ browser }, testInfo) => {
    const { a, b } = await aDeux(browser, testInfo, { a: { largeur: 375, hauteur: 812 }, b: { largeur: 640, hauteur: 360 } });
    const total = await lancer(a);
    await jouer([a, b], total, async (q) => {
        const reponses = (j) => j.page.locator('button.etiquette').last();
        if (q === 1) {
            await rienDeCoupe(a.page, reponses(a));
            await rienDeCoupe(b.page, reponses(b));
        }
        if (q === 3) {
            await a.page.setViewportSize({ width: 812, height: 375 }); // A tourne son téléphone
            await a.page.waitForTimeout(500);
            await rienDeCoupe(a.page, reponses(a));
        }
    });
    await finIdentique(a, b);
    await fermer(a, b);
});

test('téléphone d\'entrée de gamme (B) : 4G simulée, processeur ×4', async ({ browser }, testInfo) => {
    const a = await creerJoueur(browser, 'Alice');
    const b = await creerJoueur(browser, 'Bruno');
    await ralentir(b);
    await ouvrir(a, QUIZ);
    await mesurer(testInfo, 'chargement de B ralenti', await ouvrir(b, QUIZ), { seuil: SEUILS.chargementLent });
    const code = await creerPartie(a);
    await mesurer(testInfo, 'entrée de B vue par A', await rejoindreParCode(b, code, a), { seuil: SEUILS.entree });
    const total = await lancer(a);
    const ecarts = await jouer([a, b], total);
    await mesurer(testInfo, 'écart de départ', ecarts[0], { seuil: SEUILS.depart });
    const { mediane, max } = resume(ecarts.slice(1));
    await mesurer(testInfo, 'écart par question (médiane)', mediane, { seuil: SEUILS.question });
    await mesurer(testInfo, 'écart par question (max)', max);
    await finIdentique(a, b);
    await fermer(a, b);
});
