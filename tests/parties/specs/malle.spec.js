// La malle à ranger : parties automatiques à 2 joueurs (#456), plan dans plans/malle.md.
import { test, expect } from '@playwright/test';
import { creerJoueur, lancerEtape, creerPartie, rejoindreParCode, ecart, tempsReel, deplacementVu, fermer } from '../lib/navinum.js';
import { mesurer } from '../lib/rapport.js';

/** Étape du jeu de données `parties-test` : un entrepôt facile de 3 caisses, 30 s. */
const ETAPE = 'Malle à ranger (parties de test)';
/** Signal de position des dockers (`src/jeu/positions.js`). */
const POSITION = 'pos';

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
    await mesurer(testInfo, 'déplacement de A vu par B', await deplacementVu(a, b.suivi, { type: POSITION }), { seuil: SEUILS.propagation });
    await mesurer(testInfo, 'déplacement de B vu par A', await deplacementVu(b, a.suivi, { type: POSITION, touche: 'ArrowLeft' }), { seuil: SEUILS.propagation });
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
    await mesurer(testInfo, 'déplacement de B après le départ de A', await deplacementVu(b, b.suivi, { type: POSITION }), { seuil: SEUILS.propagation });
    // Seul l'arbitre règle la fin d'un entrepôt au temps : si B n'a pas pris la main, la partie reste bloquée
    await expect(scoreFinal(b.page)).toBeVisible({ timeout: 60_000 });
    await mesurer(testInfo, 'fin de l\'entrepôt après le départ de l\'arbitre', Date.now() - parti, { unite: 'ms' });
    expect(b.erreurs, 'erreurs console de B').toEqual([]);
    await fermer(b);
});

test('le même joueur dans deux onglets : ni blocage, ni partie cassée', async ({ browser }, testInfo) => {
    // Le départ échoue (faux message de configuration, B bloqué en salle d'attente) : échec attendu jusqu'à #506
    test.fail(true, '#506 : même joueur dans deux onglets');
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
    // La partie des deux autres pages continue jusqu'à la fin
    await expect(scoreFinal(a.page)).toBeVisible({ timeout: 60_000 });
    await expect(scoreFinal(b.page)).toBeVisible({ timeout: 10_000 });
    expect([...a.erreurs, ...onglet.erreurs, ...b.erreurs]).toEqual([]);
    await fermer(a, b);
});
