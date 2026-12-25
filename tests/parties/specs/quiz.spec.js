// Quiz : parties automatiques à 2 joueurs (#456), plan dans plans/quiz.md.
import { test, expect } from '../lib/test.js';
import { capture, panneauRejouer, rejouerADeux, creerJoueur, ouvrir, lancerEtape, chargements, creerPartie, rejoindreParCode, rejoindreParLien, ecart, veille, ralentir, tasJs, rienDeCoupe, resume, fermer } from '../lib/navinum.js';
import { mesurer } from '../lib/rapport.js';
import { NAVINUM_URL } from '../lib/adresses.js';

/** Quiz multijoueur (manifeste public/interactifs/01a1ff1a-…/navinum.json), jeu de données `test-minimal`. */
const QUIZ = '01a1ff1a-e2c7-7a84-a105-14bce90f8e06';

/** Seuils proposés (ms) : au-delà, la mesure est signalée dans le rapport. */
const SEUILS = { chargement: 3_000, chargementLent: 8_000, entree: 1_500, depart: 1_000, question: 1_000 };

/** Numéro de question du compteur arcade (« 01/10 »). */
const compteur = (n, total) => (page) => page.locator('.quiz-arcade .nv-arcade__score').filter({ hasText: 'Question' }).getByText(`${String(n).padStart(String(total).length, '0')}/${total}`, { exact: true });

/** L'hôte lance la partie : thème « Histoire ». Rend le nombre de questions. */
async function lancer(hote) {
    await hote.page.getByRole('button', { name: /Lancer la partie/ }).click();
    await hote.page.getByRole('button', { name: 'Histoire' }).click();
    await hote.page.getByRole('button', { name: /Lancer la partie/ }).click();
    await expect(hote.page.getByText(/^\d+\/\d+$/).first()).toBeVisible();
    const texte = await hote.page.getByText(/^0?1\/\d+$/).first().innerText();
    return Number(texte.split('/')[1]);
}

/** Secondes restantes du minuteur de la question. */
const secondes = async (joueur) => parseInt(await joueur.page.getByRole('timer').getAttribute('aria-label'), 10);

/** Répond à la question affichée (première réponse encore possible). */
async function repondre(joueur) {
    const reponse = joueur.page.locator('button.etiquette:not([disabled])').first();
    if (await reponse.count()) await reponse.click({ timeout: 3_000 }).catch(() => {});
}

/** Classement de l'écran de fin : [nom, points], « Toi » remplacé par le pseudo du joueur. */
async function classement(joueur) {
    await expect(joueur.page.getByRole('button', { name: 'Rejouer', exact: true })).toBeVisible({ timeout: 30_000 });
    const lignes = await joueur.page.locator('.podium__place, .classement-suite li, .quiz-fin__score').evaluateAll((els) => els.map((e) => e.innerText.replace(/\s+/g, ' ').trim()));
    return lignes.map((l) => l.replace(/\bToi\b/, joueur.pseudo)).sort();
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
    const { a, b } = await aDeux(browser, testInfo);
    const total = await lancer(a);
    await jouer([a, b], total, async (q) => {
        if (q === 3) {
            // Le temps passé avant le rechargement reste compté (#566)
            await b.page.waitForTimeout(4_000);
            const restantes = await secondes(b);
            const debut = Date.now();
            await b.page.reload();
            await expect(compteur(3, total)(b.page)).toBeVisible({ timeout: 20_000 });
            expect(await secondes(b), 'secondes restantes après le rechargement').toBeLessThanOrEqual(restantes);
            await mesurer(testInfo, 'retour dans la partie après rechargement', Date.now() - debut, { seuil: SEUILS.chargement });
        }
    });
    await finIdentique(a, b);
    await fermer(a, b);
});

test('#566 : « Reprendre » après une absence, même question et temps restant', async ({ browser }) => {
    const a = await creerJoueur(browser, 'Alice');
    await ouvrir(a, QUIZ);
    await a.page.getByRole('button', { name: /Jouer seul/ }).click();
    await a.page.getByRole('button', { name: 'Histoire' }).click();
    await a.page.getByRole('button', { name: /Lancer la partie/ }).click();
    await expect(a.page.getByText(/^0?1\/\d+$/)).toBeVisible();
    const adresse = a.page.url();
    await repondre(a);
    await expect(a.page.getByText(/^0?2\/\d+$/)).toBeVisible({ timeout: 10_000 });
    await a.page.waitForTimeout(300); // début de la question 2 noté par le serveur
    // Absence plus longue que le retour silencieux (15 s) : les écrans communs proposent « Reprendre »
    await a.page.goto('about:blank');
    await a.page.waitForTimeout(16_000);
    await a.page.goto(adresse);
    await a.page.getByRole('button', { name: /^Reprendre/ }).click({ timeout: 20_000 });
    await expect(a.page.getByText(/^0?2\/\d+$/)).toBeVisible({ timeout: 10_000 });
    expect(await secondes(a), 'secondes restantes sur 20').toBeLessThanOrEqual(4);
    expect(a.erreurs, 'erreurs console').toEqual([]);
    await fermer(a);
});

/** Partie seul, thème « Histoire », en portrait. */
async function seul(browser) {
    const a = await creerJoueur(browser, 'Alice', { largeur: 375, hauteur: 812 });
    await ouvrir(a, QUIZ);
    await a.page.getByRole('button', { name: /Jouer seul/ }).click();
    await a.page.getByRole('button', { name: 'Histoire' }).click();
    await a.page.getByRole('button', { name: /Lancer la partie/ }).click();
    await expect(a.page.getByText(/^0?1\/\d+$/)).toBeVisible();
    return a;
}

/** Première réponse (juste à la question 1 du thème « Histoire »). */
const premiere = (joueur) => joueur.page.locator('button.etiquette').first();
const verdict = (joueur) => joueur.page.locator('.quiz-verdict');

test('#586 : réponse à temps, temps écoulé, réponse arrivée trop tard : même écran', async ({ browser }, testInfo) => {
    const a = await seul(browser);
    const image = async (nom) => a.page.screenshot({ path: testInfo.outputPath(`${nom}.png`) });
    await premiere(a).click();
    await expect(verdict(a)).toHaveText('Bonne réponse ! + 1 pt');
    await image('1-a-temps');

    // Question 2 : personne ne répond
    await expect(a.page.getByText(/^0?2\/\d+$/)).toBeVisible({ timeout: 10_000 });
    await expect(verdict(a)).toHaveText('Temps écoulé', { timeout: 25_000 });
    await expect(a.page.locator('.etiquette--correct')).toHaveCount(1);
    await image('2-temps-ecoule');

    // Question 3 : réponse touchée à la dernière seconde, retenue 5 s par le réseau
    await expect(a.page.getByText(/^0?3\/\d+$/)).toBeVisible({ timeout: 10_000 });
    await a.page.route('**/verifier*', async (route) => { await new Promise((r) => setTimeout(r, 5_000)); await route.continue(); });
    await expect.poll(() => secondes(a), { timeout: 25_000, intervals: [100] }).toBeLessThanOrEqual(1);
    await premiere(a).click();
    await expect(verdict(a)).toHaveText('Temps écoulé', { timeout: 15_000 });
    await expect(a.page.locator('.etiquette--correct')).toHaveCount(1);
    await expect(a.page.locator('.erreur-bandeau')).toHaveCount(0);
    expect(await secondes(a), 'barre de temps vide').toBe(0);
    await image('3-arrivee-trop-tard');
    await a.page.unroute('**/verifier*');

    // La partie continue
    await expect(a.page.getByText(/^0?4\/\d+$/)).toBeVisible({ timeout: 10_000 });
    await fermer(a);
});

test('#586 : réseau coupé au moment de répondre, la réponse part à son retour et compte', async ({ browser }) => {
    const a = await seul(browser);
    await a.page.waitForTimeout(500);
    await a.page.context().setOffline(true);
    await premiere(a).click();
    await expect(a.page.locator('.erreur-bandeau')).toBeVisible({ timeout: 10_000 }); // après les tentatives de la librairie
    await a.page.context().setOffline(false);
    await expect(verdict(a)).toHaveText('Bonne réponse ! + 1 pt', { timeout: 10_000 });
    await expect(a.page.locator('.erreur-bandeau')).toHaveCount(0);
    await expect(a.page.getByText(/^0?2\/\d+$/)).toBeVisible({ timeout: 10_000 });
    await fermer(a);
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
            await a.page.getByRole('button', { name: 'Rejouer', exact: true }).click();
            // A parti, B garde ses boutons : pas de panneau « Rejouer avec d'autres » à leur place (#503)
            await expect(b.page.locator('.podium__place'), 'B sait que A est parti').toHaveCount(0);
            await expect(panneauRejouer(b.page)).toHaveCount(0);
            await b.page.getByRole('button', { name: 'Rejouer', exact: true }).click();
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

/** Deux étapes du même quiz (jeu de données `parties-test`) : un thème chacune. */
const [ETAPE_A, ETAPE_B] = ['Quiz A (parties de test)', 'Quiz B (parties de test)'];

test('partie d\'une autre étape (#591) : B joue avec les questions de la partie, par le code puis par le lien', async ({ browser }) => {
    const a = await creerJoueur(browser, 'Alice');
    const b = await creerJoueur(browser, 'Bruno', { largeur: 375, hauteur: 812 });
    const c = await creerJoueur(browser, 'Chloé');
    await lancerEtape(a, ETAPE_A);
    await lancerEtape(b, ETAPE_B);
    const pages = chargements(b);
    const code = await creerPartie(a);
    await rejoindreParCode(b, code, a);
    await rejoindreParLien(c, QUIZ, code, a); // sans lancement : page ouverte par le lien seul
    expect(pages.adresses, 'page de B conduite une seule fois').toHaveLength(1);
    expect(b.page.url(), 'demande d\'entrée retirée de l\'adresse').not.toContain('nventree');
    await a.page.getByRole('button', { name: /Lancer la partie/ }).click(); // un seul thème : pas de choix
    for (const j of [a, b, c]) await expect(j.page.getByText(/question du thème A/).first(), `question chez ${j.pseudo}`).toBeVisible({ timeout: 20_000 });
    // Retour : B rouvre l'autre étape, sa partie l'y attend ; il y est conduit, sans deuxième place
    await lancerEtape(b, ETAPE_B, { pret: (page) => page.getByText(/question du thème A/).first() });
    await expect(b.page.getByText(/question du thème B/)).toHaveCount(0);
    expect(pages.adresses.length, 'ouverture, puis une seule conduite').toBe(3);
    for (const j of [a, b, c]) expect(j.erreurs.filter((e) => !/409/.test(e)), `console de ${j.pseudo}`).toEqual([]);
    await fermer(a, b, c);
});

/** « Quiz A » (2 questions, un seul thème) joué seul jusqu'à l'écran de fin. */
async function finirSeul(joueur) {
    for (const n of [1, 2]) {
        await expect(compteur(n, 2)(joueur.page)).toBeVisible({ timeout: 20_000 });
        await repondre(joueur);
    }
    await expect(panneauRejouer(joueur.page)).toBeVisible({ timeout: 20_000 });
}

test('#503 : après une partie seul, « Rejouer seul » puis une partie à deux ; rien ne reste de la précédente', async ({ browser }) => {
    const a = await creerJoueur(browser, 'Alice', { largeur: 375, hauteur: 812 });
    const b = await creerJoueur(browser, 'Bruno');
    await Promise.all([lancerEtape(a, ETAPE_A), lancerEtape(b, ETAPE_A)]);
    await a.page.getByRole('button', { name: /Jouer seul/ }).click();
    await finirSeul(a);
    await rienDeCoupe(a.page);
    await capture(a.page, 'quiz-fin-invite', { entiere: true });
    await a.page.getByRole('button', { name: 'Rejouer seul' }).click();
    await finirSeul(a);
    await rejouerADeux(a, b);
    await jouer([a, b], 2);
    // Tout juste des deux côtés : le premier qui finit termine la partie, l'autre réponse, au même instant, est refusée (409)
    await Promise.all([classement(a), classement(b)]); // ce refus est arrivé : il s'écarte ensuite
    for (const j of [a, b]) j.erreurs = j.erreurs.filter((e) => !/409/.test(e));
    await finIdentique(a, b);
    await expect(a.page.locator('.podium__place'), 'à deux : podium, sans panneau').toHaveCount(2);
    await expect(panneauRejouer(a.page)).toHaveCount(0);
    await fermer(a, b);
});

test('#503 : parties ouvertes à la fin d\'une partie seul ; entrée refusée, le résultat reste ; puis « Rejoindre »', async ({ browser }) => {
    const malo = await creerJoueur(browser, 'Malo', { compte: true });
    const nour = await creerJoueur(browser, 'Nour', { compte: true, largeur: 375, hauteur: 812 });
    await Promise.all([lancerEtape(malo, ETAPE_A), lancerEtape(nour, ETAPE_A)]);
    await creerPartie(malo);
    await malo.page.getByRole('switch', { name: 'Partie ouverte' }).click();
    await nour.page.getByRole('button', { name: /Jouer seul/ }).click();
    await finirSeul(nour);
    const rejoindre = nour.page.getByRole('button', { name: 'Rejoindre la partie de Malo' }).first();
    await expect(rejoindre).toBeVisible();
    await rienDeCoupe(nour.page);
    await capture(nour.page, 'quiz-fin-compte', { entiere: true });
    // Partie complète entre-temps : message dans le panneau, l'écran de fin ne bouge pas
    await nour.page.route('**/api/session/ouverte/**', (route) => route.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ error: 'Cette partie est complète.', code: 'GROUPE_COMPLET' }) }));
    await rejoindre.click();
    await expect(panneauRejouer(nour.page).getByRole('alert')).not.toBeEmpty();
    await expect(nour.page.locator('.quiz-fin__score')).toBeVisible();
    await capture(nour.page, 'quiz-fin-refus', { entiere: true });
    await nour.page.unroute('**/api/session/ouverte/**');
    await rejoindre.click();
    await expect(nour.page.getByText(/Tu es dans la partie/i)).toBeVisible();
    await expect(malo.page.getByText('Nour', { exact: true }).first()).toBeVisible();
    await capture(nour.page, 'quiz-salle-rejointe');
    await fermer(malo, nour);
});

test('#499 : lien d\'une partie ouverte sur le portail ; la présentation du jeu propose de la rejoindre, le jeu y entre', async ({ browser }) => {
    const malo = await creerJoueur(browser, 'Malo', { compte: true });
    const nour = await creerJoueur(browser, 'Nour', { compte: true, largeur: 375, hauteur: 812 });
    await lancerEtape(malo, ETAPE_A);
    await creerPartie(malo);
    await malo.page.getByRole('switch', { name: 'Partie ouverte' }).click();
    await expect(malo.page.getByText(/Affichée dans le portail/)).toBeVisible();
    const reponse = await nour.context.request.get(`${NAVINUM_URL}/api/portail/parties-ouvertes`, { headers: { Authorization: `Bearer ${nour.token}` } });
    const { lien } = (await reponse.json()).parties.find((p) => p.hote.pseudo === 'Malo'); // la plus récente d'abord
    // Nour est aussi le joueur du portail
    await nour.context.addInitScript(({ hote, joueur }) => {
        if (location.hostname === hote) localStorage.setItem('navinum.visiteur', JSON.stringify(joueur));
    }, { hote: new URL(NAVINUM_URL).hostname, joueur: nour.session });
    await nour.page.goto(lien);
    // Nom exact : la liste des parties ouvertes (#500) a aussi « Rejoindre la partie de Malo »
    const rejoindre = nour.page.getByRole('button', { name: 'Rejoindre la partie', exact: true });
    await expect(rejoindre).toBeVisible();
    await expect(nour.page.getByRole('button', { name: 'Nouvelle partie' })).toBeHidden();
    await capture(nour.page, 'portail-partie-ouverte');
    await rejoindre.click();
    await expect(nour.page.getByText(/Tu es dans la partie/i)).toBeVisible({ timeout: 20_000 });
    expect(nour.page.url(), 'demande retirée de l\'adresse').not.toContain('nvouverte');
    await expect(malo.page.getByText('Nour', { exact: true }).first()).toBeVisible();
    // Précédent : le bouton principal n'entre plus dans la partie déjà rejointe ; toujours ouverte, elle reste dans la liste
    await nour.page.goBack();
    await expect(nour.page.getByRole('button', { name: /^(Jouer|Reprendre)$/ }).first()).toBeVisible();
    await expect(rejoindre).toHaveCount(0);
    await expect(nour.page.getByRole('button', { name: 'Rejoindre la partie de Malo', exact: true }).first()).toBeVisible();
    expect(nour.page.url(), 'adresse du portail').not.toContain('nvouverte');
    await fermer(malo, nour);
});

/** Répond à la question affichée : dans « Quiz A », la première réponse est la bonne. */
const choisir = (joueur, rang) => joueur.page.locator('button.etiquette:not([disabled])').nth(rang).click();

test('#609 : A finit la première ; ses gains arrivent à la fin de B, même si elle quitte l\'écran ou ferme la page avant', async ({ browser }) => {
    const a = await creerJoueur(browser, 'Alice', { largeur: 375, hauteur: 812 });
    const b = await creerJoueur(browser, 'Bruno', { largeur: 375, hauteur: 812 });
    await Promise.all([lancerEtape(a, ETAPE_A), lancerEtape(b, ETAPE_A)]);
    const attente = a.page.getByText('Les autres jouent encore');
    const commencer = async () => {
        await rejoindreParCode(b, await creerPartie(a), a);
        await a.page.getByRole('button', { name: /Lancer la partie/ }).click();
        // A : une bonne réponse sur deux (un sans-faute terminerait la partie pour tous)
        for (const [n, reponse] of [[1, 0], [2, 1]]) {
            await expect(compteur(n, 2)(a.page)).toBeVisible({ timeout: 20_000 });
            await choisir(a, reponse);
        }
        await expect(attente).toBeVisible({ timeout: 20_000 });
    };
    const finirB = async () => {
        for (const n of [1, 2]) {
            await expect(compteur(n, 2)(b.page)).toBeVisible({ timeout: 30_000 });
            await choisir(b, 1);
        }
        // B n'a que le bonus d'équipe : une seule ligne de gains, sans détail
        await expect(b.page.locator('.quiz-gains').getByText(/\+ 20 XP/)).toBeVisible({ timeout: 20_000 });
    };
    /** XP d'un joueur, lus sur le serveur (son écran de fin peut ne plus être là). */
    const xp = async (joueur) => {
        const reponse = await b.context.request.get(`${NAVINUM_URL}/api/visiteur/moi/progression`, { headers: { Authorization: `Bearer ${joueur.token}` } });
        return (await reponse.json()).totalXp;
    };

    await commencer();
    await rienDeCoupe(a.page);
    await capture(a.page, 'quiz-fini-avant-les-autres', { entiere: true });
    await finirB();
    await expect(a.page.locator('.quiz-gains').getByText(/\+ 50 XP .*En équipe 20.* total 50 XP/), 'victoire et bonus d\'équipe').toBeVisible();
    await expect(attente).toHaveCount(0);
    await rienDeCoupe(a.page);
    await capture(a.page, 'quiz-gains-du-premier', { entiere: true });
    await finIdentique(a, b);
    expect(await xp(a), 'première partie : comptée une fois').toBe(50);

    // Partie suivante : A quitte l'écran de fin pendant que B joue encore ; elle reste au classement de B
    for (const j of [a, b]) await j.page.getByRole('button', { name: 'Rejouer', exact: true }).click();
    await commencer();
    await a.page.getByRole('button', { name: 'Rejouer', exact: true }).click();
    await finirB();
    await expect(b.page.locator('.podium__place--1')).toContainText('Alice');
    await capture(b.page, 'quiz-classement-du-dernier', { entiere: true });
    expect(await xp(a), 'A a quitté l\'écran : ses gains sont là').toBe(100);
    expect(await xp(b)).toBe(40);

    // Dernière partie : A ferme la page dès qu'elle a fini
    await b.page.getByRole('button', { name: 'Rejouer', exact: true }).click();
    await commencer();
    await a.page.close();
    await finirB();
    expect(await xp(a), 'A a fermé la page : ses gains sont là').toBe(150);
    expect(await xp(b)).toBe(60);
    await fermer(a, b);
});
