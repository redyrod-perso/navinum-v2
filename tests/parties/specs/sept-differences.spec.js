// 7 différences : parties automatiques à 2 joueurs (#456), plan dans plans/sept-differences.md.
import { test, expect } from '../lib/test.js';
import { capture, panneauRejouer, rejouerADeux, rienDeCoupe, creerJoueur, lancerEtape, creerPartie, rejoindreParCode, ecart, ecranEntree, veille, ralentir, resume, fermer } from '../lib/navinum.js';
import { mesurer } from '../lib/rapport.js';

/** Étape du jeu de données `parties-test` : scène « cabinet », mode course, 90 s. */
const ETAPE = '7 différences (parties de test)';

/**
 * Différences de la scène « cabinet » (centre, en pixels de l'image 1024 × 768), recopiées du jeu de données
 * `parties-test` : le serveur ne les donne jamais au navigateur (épreuve vérifiée).
 */
const SCENE = { largeur: 1024, hauteur: 768 };
const DIFFERENCES = [[274, 144], [539, 204], [279, 437], [579, 415], [754, 421], [329, 634], [487, 617]];

const SEUILS = { chargement: 3_000, chargementLent: 8_000, entree: 1_500, depart: 500, propagation: 1_000 };

test.describe.configure({ timeout: 240_000 });

/** Compteur « Trouvées » du HUD, une fois qu'il vaut `n`. */
const trouvees = (n) => (page) => page.locator('.sd-arcade > *').filter({ hasText: 'Trouvées' }).locator('.nv-arcade__chiffres').filter({ hasText: new RegExp(`^0*${n}(\\D|$)`) });

/** Le joueur touche la différence `i` sur l'image d'origine. */
async function toucher(joueur, i) {
    const cadre = joueur.page.locator('.sd-cadre').first();
    await cadre.scrollIntoViewIfNeeded();
    const boite = await cadre.boundingBox();
    const [x, y] = DIFFERENCES[i];
    await cadre.click({ position: { x: (x / SCENE.largeur) * boite.width, y: (y / SCENE.hauteur) * boite.height } });
}

async function ensemble(browser, testInfo, { lent = false } = {}) {
    const a = await creerJoueur(browser, 'Alice');
    const b = await creerJoueur(browser, 'Bruno');
    if (lent) await ralentir(b);
    await mesurer(testInfo, 'chargement A', await lancerEtape(a, ETAPE), { seuil: SEUILS.chargement });
    await mesurer(testInfo, `chargement B${lent ? ' (ralenti)' : ''}`, await lancerEtape(b, ETAPE), { seuil: lent ? SEUILS.chargementLent : SEUILS.chargement });
    const code = await creerPartie(a);
    await mesurer(testInfo, 'entrée de B vue par A', await rejoindreParCode(b, code, a), { seuil: SEUILS.entree });
    // Une seule scène dans l'étape : pas d'écran de choix, la partie part tout de suite
    await a.page.getByRole('button', { name: 'Lancer la partie' }).click();
    await mesurer(testInfo, 'écart de départ', await ecart([a, b], (page) => page.locator('.sd-cadre').first()), { seuil: SEUILS.depart });
    return { a, b };
}

/**
 * Les deux joueurs trouvent les 7 différences à tour de rôle (A les paires, B les impaires) ; à chaque fois, délai
 * jusqu'à ce que les deux compteurs l'affichent. `pendant(i)` : action avant la différence i (veille…).
 */
async function trouverTout(a, b, pendant = async () => {}) {
    const delais = [];
    for (let i = 0; i < DIFFERENCES.length; i++) {
        await pendant(i);
        await toucher(i % 2 === 0 ? a : b, i);
        delais.push(await ecart([a, b], trouvees(i + 1), { timeout: 10_000 }));
    }
    return delais;
}

/** Même classement des deux côtés à la fin, sans erreur dans la console. */
async function finIdentique(a, b) {
    const lire = async (j) => {
        await expect(j.page.getByRole('button', { name: 'Rejouer', exact: true })).toBeVisible({ timeout: 30_000 });
        return (await j.page.locator('.sd-classement tbody tr').allInnerTexts()).map((l) => l.replace(/\s*\((toi)\)/i, '').replace(/\s+/g, ' ').trim());
    };
    // Un téléphone lent reçoit le dernier état un peu après l'autre
    await expect(async () => {
        const [ca, cb] = await Promise.all([lire(a), lire(b)]);
        expect(ca.length).toBe(2);
        expect(ca).toEqual(cb);
    }).toPass({ timeout: 10_000 });
    expect(a.erreurs, 'erreurs console de A').toEqual([]);
    expect(b.erreurs, 'erreurs console de B').toEqual([]);
}

test('course à 2 : chaque différence trouvée est vue par l\'autre, même classement', async ({ browser }, testInfo) => {
    const { a, b } = await ensemble(browser, testInfo);
    const { mediane, max } = resume(await trouverTout(a, b));
    await mesurer(testInfo, 'différence vue par les deux (médiane)', mediane, { seuil: SEUILS.propagation });
    await mesurer(testInfo, 'différence vue par les deux (max)', max);
    await finIdentique(a, b);
    await fermer(a, b);
});

test('A trouve pendant que B dort ; B réveillé la voit, puis continue', async ({ browser }, testInfo) => {
    const { a, b } = await ensemble(browser, testInfo);
    let sommeil = null;
    const delais = await trouverTout(a, b, async (i) => {
        if (i === 2) sommeil = veille(b, 5_000); // B s'endort juste avant que A trouve la 3e différence
        if (i === 3) await sommeil;
    });
    await mesurer(testInfo, 'différence trouvée pendant la veille, vue par B au réveil', delais[2], { seuil: 8_000 });
    await mesurer(testInfo, 'différence de B réveillé vue par les deux', delais[3], { seuil: SEUILS.propagation });
    await finIdentique(a, b);
    await fermer(a, b);
});

// Échouait par intermittence : une réponse du serveur, revenue après un état plus récent, effaçait chez B la dernière
// différence trouvée par A (#507 : relecture de l'état ; #624 : réponse au toucher de B)
test('téléphone d\'entrée de gamme (B) : 4G simulée, processeur ×4', async ({ browser }, testInfo) => {
    const { a, b } = await ensemble(browser, testInfo, { lent: true });
    const { mediane, max } = resume(await trouverTout(a, b));
    await mesurer(testInfo, 'différence vue par les deux (médiane)', mediane, { seuil: SEUILS.propagation });
    await mesurer(testInfo, 'différence vue par les deux (max)', max);
    await finIdentique(a, b);
    await fermer(a, b);
});

/**
 * Réseau lent, sans hasard (#624) : la réponse au toucher de B est retenue jusqu'à ce qu'il ait appris par le temps réel
 * la différence trouvée ensuite par A. Avant le correctif, cette réponse périmée effaçait la dernière différence chez B.
 */
test('#624 : la réponse au toucher de B arrive après la différence suivante de A ; B ne perd rien', async ({ browser }, testInfo) => {
    const { a, b } = await ensemble(browser, testInfo);
    for (let i = 0; i < 5; i++) {
        await toucher(i % 2 === 0 ? a : b, i);
        await ecart([a, b], trouvees(i + 1));
    }
    let laisserPartir;
    const retenue = new Promise((r) => { laisserPartir = r; });
    await b.page.route('**/api/session/*/verifier*', async (route) => {
        const reponse = await route.fetch(); // le serveur a répondu : il manque encore la différence de A
        await retenue;
        await route.fulfill({ response: reponse });
    });
    await toucher(b, 5);
    await ecart([a, b], trouvees(6));
    await toucher(a, 6);
    await ecart([a, b], trouvees(7));
    const arrivee = b.page.waitForResponse(/\/api\/session\/[^/]+\/verifier/);
    laisserPartir();
    await arrivee;
    await expect(b.page.locator('.sd-annonce')).toHaveText(/^Trouvé/); // le verdict de son toucher est lu : réponse traitée
    await expect(trouvees(7)(b.page), 'le compteur de B ne recule pas').toBeVisible();
    await finIdentique(a, b);
    await fermer(a, b);
});

test('#532 : à 2, B quitte en pleine partie (« Quitter la partie ») ; il revient à l\'entrée, sans reprise', async ({ browser }, testInfo) => {
    const { a, b } = await ensemble(browser, testInfo);
    const quitter = b.page.getByRole('button', { name: 'Quitter la partie' });
    await expect(quitter).toBeVisible();
    if (process.env.RECETTE_DIR) {
        for (const [l, h] of [[375, 812], [812, 375], [640, 360], [1280, 800]]) {
            await b.page.setViewportSize({ width: l, height: h });
            await b.page.waitForTimeout(400);
            await b.page.screenshot({ path: `${process.env.RECETTE_DIR}/7diff-jeu-${l}x${h}.png` });
        }
    }
    await quitter.click();
    await expect(ecranEntree(b.page)).toBeVisible({ timeout: 10_000 });
    await b.page.reload();
    await expect(ecranEntree(b.page)).toBeVisible({ timeout: 30_000 });
    await expect(a.page.locator('.sd-cadre').first()).toBeVisible();
    expect([...a.erreurs, ...b.erreurs]).toEqual([]);
    await fermer(a, b);
});

/** Les 7 différences trouvées par un joueur seul, jusqu'à l'écran de fin. */
async function finirSeul(joueur) {
    await expect(joueur.page.locator('.sd-cadre').first()).toBeVisible({ timeout: 20_000 });
    for (let i = 0; i < DIFFERENCES.length; i++) {
        await toucher(joueur, i);
        await expect(trouvees(i + 1)(joueur.page).first()).toBeVisible();
    }
    await expect(panneauRejouer(joueur.page)).toBeVisible({ timeout: 20_000 });
}

test('#503 : après une partie seul, « Rejouer seul » puis une partie à deux', async ({ browser }) => {
    const a = await creerJoueur(browser, 'Alice', { largeur: 375, hauteur: 812 });
    const b = await creerJoueur(browser, 'Bruno');
    await Promise.all([lancerEtape(a, ETAPE), lancerEtape(b, ETAPE)]);
    await a.page.getByRole('button', { name: /Jouer seul/ }).click();
    await finirSeul(a);
    await rienDeCoupe(a.page);
    await a.page.waitForTimeout(1_000); // score final qui défile, gains
    await capture(a.page, 'differences-fin');
    await a.page.getByRole('button', { name: 'Rejouer seul' }).click();
    await finirSeul(a);
    await rejouerADeux(a, b);
    await ecart([a, b], (page) => page.locator('.sd-cadre').first());
    await trouverTout(a, b);
    await finIdentique(a, b);
    await expect(panneauRejouer(a.page), 'à deux : classement, sans panneau').toHaveCount(0);
    await fermer(a, b);
});
