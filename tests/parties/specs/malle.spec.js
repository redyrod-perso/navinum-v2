// La malle à ranger : parties automatiques à 2 joueurs (#456), plan dans plans/malle.md.
import { test, expect } from '../lib/test.js';
import { capture, panneauRejouer, rejouerADeux, rienDeCoupe, creerJoueur, lancerEtape, creerPartie, rejoindreParCode, ecart, ecranEntree, tempsReel, deplacementVu, fermer } from '../lib/navinum.js';
import { mesurer } from '../lib/rapport.js';

/** Étape du jeu de données `parties-test` : un entrepôt facile de 3 caisses, 30 s. */
const ETAPE = 'Malle à ranger (parties de test)';
/** Signal de position des dockers (`src/jeu/positions.js`). */
const POSITION = 'pos';
/** Les places de départ sont tirées au sort : un docker contre le bord droit part à gauche. */
const VERS_LA_DROITE = { touche: 'ArrowRight', secours: 'ArrowLeft' };

const SEUILS = { chargement: 3_000, entree: 1_500, depart: 500, propagation: 1_000 };

test.describe.configure({ timeout: 180_000 });

const minuteur = (page) => page.getByRole('timer', { name: 'Temps restant' });
const scoreFinal = (page) => page.getByRole('heading', { name: /Score de l'équipe/ });

/** A crée, B entre par le code ; chacun écoute le temps réel qu'il reçoit. */
async function ensemble(browser, testInfo) {
    const joueurs = [];
    for (const pseudo of ['Alice', 'Bruno']) {
        const j = await creerJoueur(browser, pseudo);
        j.suivi = await tempsReel(j);
        await mesurer(testInfo, `chargement ${pseudo}`, await lancerEtape(j, ETAPE), { seuil: SEUILS.chargement });
        joueurs.push(j);
    }
    const [a, b] = joueurs;
    const code = await creerPartie(a);
    await mesurer(testInfo, 'entrée de B vue par A', await rejoindreParCode(b, code, a), { seuil: SEUILS.entree });
    return { a, b };
}

/** L'hôte lance ; l'entrepôt s'ouvre pour les deux (écart mesuré). */
async function ouvrirEntrepot(a, b, testInfo) {
    await a.page.getByRole('button', { name: 'Lancer la partie' }).click();
    await mesurer(testInfo, 'écart d\'ouverture de l\'entrepôt', await ecart([a, b], minuteur, { timeout: 20_000 }), { seuil: SEUILS.depart });
}

test('à 2 : ouverture commune, chaque docker vu par l\'autre, même fin', async ({ browser }, testInfo) => {
    const { a, b } = await ensemble(browser, testInfo);
    await ouvrirEntrepot(a, b, testInfo);
    await mesurer(testInfo, 'déplacement de A vu par B', await deplacementVu(a, b.suivi, { type: POSITION, ...VERS_LA_DROITE }), { seuil: SEUILS.propagation });
    await mesurer(testInfo, 'déplacement de B vu par A', await deplacementVu(b, a.suivi, { type: POSITION, touche: 'ArrowLeft', secours: 'ArrowRight' }), { seuil: SEUILS.propagation });
    // Fin au temps (30 s) : même score d'équipe chez les deux
    await expect(scoreFinal(a.page)).toBeVisible({ timeout: 60_000 });
    await expect(scoreFinal(b.page)).toBeVisible({ timeout: 10_000 });
    expect(await scoreFinal(b.page).innerText()).toBe(await scoreFinal(a.page).innerText());
    expect(a.erreurs, 'erreurs console de A').toEqual([]);
    expect(b.erreurs, 'erreurs console de B').toEqual([]);
    await fermer(a, b);
});

test('l\'arbitre (A) ferme sa page : B prend la main, l\'entrepôt se termine quand même (#441)', async ({ browser }, testInfo) => {
    const { a, b } = await ensemble(browser, testInfo);
    await ouvrirEntrepot(a, b, testInfo);
    // A, hôte et arbitre (joueur présent de plus petit rang), ferme son onglet en pleine partie
    await a.context.close();
    const parti = Date.now();
    await mesurer(testInfo, 'déplacement de B après le départ de A', await deplacementVu(b, b.suivi, { type: POSITION, ...VERS_LA_DROITE }), { seuil: SEUILS.propagation });
    // Seul l'arbitre règle la fin d'un entrepôt au temps : si B n'a pas pris la main, la partie reste bloquée
    await expect(scoreFinal(b.page)).toBeVisible({ timeout: 60_000 });
    await mesurer(testInfo, 'fin de l\'entrepôt après le départ de l\'arbitre', Date.now() - parti, { unite: 'ms' });
    expect(b.erreurs, 'erreurs console de B').toEqual([]);
    await fermer(b);
});

test('le même joueur dans deux onglets : ni blocage, ni partie cassée', async ({ browser }, testInfo) => {
    // #506 : un seul onglet par jeu et par joueur ; le second dit clairement que le jeu est ouvert ailleurs
    const { a, b } = await ensemble(browser, testInfo);
    // A ouvre le jeu une seconde fois, dans un autre onglet du même navigateur (même joueur)
    const onglet = { ...a, page: await a.context.newPage(), erreurs: [] };
    onglet.page.on('pageerror', (e) => onglet.erreurs.push(String(e)));
    await lancerEtape(onglet, ETAPE, { pret: (page) => page.locator('main, [role="status"]').first() });
    await ouvrirEntrepot(a, b, testInfo);
    // Le second onglet ne reste pas sur « Préparation de l'entrepôt… » : il joue, ou dit clairement ce qui se passe
    await onglet.page.waitForTimeout(10_000);
    const texte = (await onglet.page.locator('body').innerText()).replace(/\s+/g, ' ');
    await mesurer(testInfo, 'second onglet', texte.slice(0, 120), { unite: '' });
    expect(texte, 'second onglet bloqué en préparation').not.toMatch(/Préparation de l.entrepôt/);
    // #540 : écran commun « ailleurs », avec « Jouer dans cet onglet »
    expect(texte, 'second onglet : message clair').toMatch(/ouvert dans un autre onglet/);
    await expect(onglet.page.getByRole('button', { name: /Jouer dans cet onglet/ })).toBeVisible();
    // La partie des deux autres pages continue jusqu'à la fin
    await expect(scoreFinal(a.page)).toBeVisible({ timeout: 60_000 });
    await expect(scoreFinal(b.page)).toBeVisible({ timeout: 10_000 });
    expect([...a.erreurs, ...onglet.erreurs, ...b.erreurs]).toEqual([]);
    await fermer(a, b);
});

test('#540 : « Jouer dans cet onglet » prend la main, le premier onglet se retire sans quitter la partie', async ({ browser }, testInfo) => {
    const { a, b } = await ensemble(browser, testInfo);
    await ouvrirEntrepot(a, b, testInfo);
    // A rouvre le jeu dans un second onglet, en pleine partie : écran « ailleurs »
    const onglet = { ...a, page: await a.context.newPage(), erreurs: [] };
    onglet.page.on('pageerror', (e) => onglet.erreurs.push(String(e)));
    await lancerEtape(onglet, ETAPE, { pret: (page) => page.getByRole('button', { name: /Jouer dans cet onglet/ }) });
    await onglet.page.getByRole('button', { name: /Jouer dans cet onglet/ }).click();
    // Le second onglet reprend la partie à la place de A ; le premier, rechargé, le dit à son tour
    await expect(minuteur(onglet.page)).toBeVisible({ timeout: 20_000 });
    await expect(a.page.getByRole('button', { name: /Jouer dans cet onglet/ })).toBeVisible({ timeout: 20_000 });
    // La partie continue pour B et pour A dans le second onglet, jusqu'à la fin
    await expect(scoreFinal(onglet.page)).toBeVisible({ timeout: 60_000 });
    await expect(scoreFinal(b.page)).toBeVisible({ timeout: 10_000 });
    expect([...onglet.erreurs, ...b.erreurs]).toEqual([]);
    await fermer(a, b);
});

/** Captures de la recette (#532) aux formats exigés, hors dépôt (`RECETTE_DIR`, ex. /tmp/recette-532). */
async function captures(page, nom) {
    const dossier = process.env.RECETTE_DIR;
    if (!dossier) return;
    const avant = page.viewportSize();
    for (const [l, h] of [[375, 812], [812, 375], [640, 360], [1280, 800]]) {
        await page.setViewportSize({ width: l, height: h });
        await page.waitForTimeout(400);
        await page.screenshot({ path: `${dossier}/${nom}-${l}x${h}.png` });
    }
    await page.setViewportSize(avant);
}

test('#532 : « Quitter la partie » pendant le jeu ramène au menu, sans reprise au rechargement', async ({ browser }) => {
    const a = await creerJoueur(browser, 'Alice');
    await lancerEtape(a, ETAPE);
    await a.page.getByRole('button', { name: /Jouer seul/ }).click();
    await expect(minuteur(a.page)).toBeVisible({ timeout: 20_000 });
    const quitter = a.page.getByRole('button', { name: 'Quitter la partie' });
    await expect(quitter).toBeVisible();
    await captures(a.page, 'malle-jeu');
    await quitter.click();
    await expect(ecranEntree(a.page)).toBeVisible({ timeout: 10_000 });
    // Rechargement : le menu, pas la partie quittée
    await a.page.reload();
    await expect(ecranEntree(a.page)).toBeVisible({ timeout: 30_000 });
    await expect(minuteur(a.page)).toHaveCount(0);
    expect(a.erreurs, 'erreurs console').toEqual([]);
    await fermer(a);
});

test('#532 : à 2, B quitte en pleine partie ; il revient au menu, A continue', async ({ browser }, testInfo) => {
    const { a, b } = await ensemble(browser, testInfo);
    await ouvrirEntrepot(a, b, testInfo);
    await b.page.getByRole('button', { name: 'Quitter la partie' }).click();
    await expect(ecranEntree(b.page)).toBeVisible({ timeout: 10_000 });
    await expect(minuteur(a.page)).toBeVisible();
    await expect(scoreFinal(a.page)).toBeVisible({ timeout: 60_000 });
    expect([...a.erreurs, ...b.erreurs]).toEqual([]);
    await fermer(a, b);
});

/** Partie seul avec le bot, jusqu'à la fin au temps (30 s) et au panneau « Rejouer avec d'autres ». */
async function finirSeul(joueur) {
    await joueur.page.getByRole('button', { name: /Jouer seul/ }).click();
    await expect(scoreFinal(joueur.page)).toBeVisible({ timeout: 60_000 });
    await expect(panneauRejouer(joueur.page)).toBeVisible();
}

test('#503 : après une partie seul avec le bot, « Rejouer seul »', async ({ browser }) => {
    const a = await creerJoueur(browser, 'Alice', { largeur: 375, hauteur: 812 });
    await lancerEtape(a, ETAPE);
    await finirSeul(a);
    await rienDeCoupe(a.page);
    await expect(a.page.locator('.en-inventaire')).toContainText('toutes parties confondues');
    await expect(a.page.locator('.en-inventaire'), 'aucune marchandise encore rangée').not.toContainText('null');
    await capture(a.page, 'malle-fin', { entiere: true });
    await a.page.getByRole('button', { name: 'Rejouer seul' }).click();
    await expect(minuteur(a.page)).toBeVisible({ timeout: 20_000 });
    await expect(panneauRejouer(a.page)).toHaveCount(0);
    expect(a.erreurs).toEqual([]);
    await fermer(a);
});

test('#503 : après une partie seul avec le bot, une partie à deux', async ({ browser }, testInfo) => {
    const a = await creerJoueur(browser, 'Alice');
    const b = await creerJoueur(browser, 'Bruno');
    await Promise.all([lancerEtape(a, ETAPE), lancerEtape(b, ETAPE)]);
    await finirSeul(a);
    await rejouerADeux(a, b);
    await mesurer(testInfo, 'écart d\'ouverture de l\'entrepôt', await ecart([a, b], minuteur, { timeout: 20_000 }), { seuil: SEUILS.depart });
    await expect(scoreFinal(a.page)).toBeVisible({ timeout: 60_000 });
    await expect(a.page.getByRole('button', { name: 'Quitter l\'équipe' }), 'à deux : pas de panneau').toBeVisible();
    await expect(panneauRejouer(a.page)).toHaveCount(0);
    expect([...a.erreurs, ...b.erreurs]).toEqual([]);
    await fermer(a, b);
});
