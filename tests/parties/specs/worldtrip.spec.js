// WorldTrip : parties automatiques à 2 joueurs (#456), plan dans plans/worldtrip.md.
import { test, expect } from '../lib/test.js';
import { creerJoueur, lancerEtape, creerPartie, rejoindreParCode, ecart, tempsReel, deplacementVu, fermer } from '../lib/navinum.js';
import { mesurer } from '../lib/rapport.js';

/** Première étape « WorldTrip » du jeu de données `worldtrip` (le marché). */
const ETAPE = 'WorldTrip';
/** Signal de position des voyageurs (`TYPE_POSITION`, src/logique/equipe.js). */
const POSITION = 'pos';

const SEUILS = { chargement: 3_000, entree: 1_500, scene: 15_000, depart: 1_000, propagation: 1_000 };

test.describe.configure({ timeout: 180_000 });
// WebGL sans carte graphique (rendu logiciel SwiftShader), pour ce jeu seulement : ailleurs, ces options ralentissent
// trop une page déjà ralentie (processeur ×4) et faussent les autres parties
test.use({
    launchOptions: {
        ...(process.env.NAVINUM_CHROME ? { executablePath: process.env.NAVINUM_CHROME } : {}),
        args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
    },
});

/** Scène 3D chargée et jouable : commandes de l'équipe affichées. */
const enScene = (page) => page.getByRole('button', { name: 'Autour de moi' });

/** Écran de chargement de la destination : « Entrer » quand elle est prête. */
async function entrer(joueur) {
    const debut = Date.now();
    const bouton = joueur.page.getByRole('button', { name: 'Entrer' });
    await expect(bouton).toBeEnabled({ timeout: 30_000 });
    await bouton.click();
    await expect(enScene(joueur.page)).toBeVisible({ timeout: 15_000 });
    await joueur.page.locator('canvas').first().click(); // le clavier va à la scène
    return Date.now() - debut;
}

/**
 * #533 : chacun voit l'autre dans sa scène (nom posé au-dessus de son personnage : position reçue, lue et placée par le
 * jeu), pas seulement dans le temps réel reçu.
 */
async function vusDansLaScene(a, b) {
    await expect(a.page.locator('.wt-nom', { hasText: b.pseudo }), `${b.pseudo} vu dans la scène de ${a.pseudo}`).toHaveCount(1, { timeout: 5_000 });
    await expect(b.page.locator('.wt-nom', { hasText: a.pseudo }), `${a.pseudo} vu dans la scène de ${b.pseudo}`).toHaveCount(1, { timeout: 5_000 });
}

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
    await a.page.getByRole('button', { name: 'Lancer la partie' }).click();
    await mesurer(testInfo, 'écart de départ (destination)', await ecart([a, b], (page) => page.getByRole('button', { name: 'Entrer' }), { timeout: 30_000 }), { seuil: SEUILS.depart });
    for (const j of [a, b]) await mesurer(testInfo, `scène 3D de ${j.pseudo} prête`, await entrer(j), { seuil: SEUILS.scene });
    return { a, b };
}

test('à 2 : départ commun, chaque voyageur vu par l\'autre', async ({ browser }, testInfo) => {
    const { a, b } = await ensemble(browser, testInfo);
    // Chacun voit l'autre dans la liste de l'équipe
    await expect(a.page.getByText('Bruno', { exact: true }).first()).toBeVisible();
    await expect(b.page.getByText('Alice', { exact: true }).first()).toBeVisible();
    await mesurer(testInfo, 'déplacement de A vu par B', await deplacementVu(a, b.suivi, { type: POSITION, touche: 'ArrowUp' }), { seuil: SEUILS.propagation });
    await mesurer(testInfo, 'déplacement de B vu par A', await deplacementVu(b, a.suivi, { type: POSITION, touche: 'ArrowUp' }), { seuil: SEUILS.propagation });
    await vusDansLaScene(a, b);
    expect(a.erreurs, 'erreurs console de A').toEqual([]);
    expect(b.erreurs, 'erreurs console de B').toEqual([]);
    await fermer(a, b);
});

test('rechargement de B en plein voyage : il revient dans le groupe, positions rétablies', async ({ browser }, testInfo) => {
    const { a, b } = await ensemble(browser, testInfo);
    const debut = Date.now();
    await b.page.reload();
    // B revient dans le voyage du groupe, pas sur l'écran d'entrée en partie
    await expect(b.page.getByRole('button', { name: /Créer une partie/ })).toBeHidden({ timeout: 10_000 });
    await entrer(b);
    await mesurer(testInfo, 'retour de B dans la scène après rechargement', Date.now() - debut, { seuil: SEUILS.scene });
    await mesurer(testInfo, 'déplacement de B (revenu) vu par A', await deplacementVu(b, a.suivi, { type: POSITION, touche: 'ArrowUp' }), { seuil: SEUILS.propagation });
    await mesurer(testInfo, 'déplacement de A vu par B (revenu)', await deplacementVu(a, b.suivi, { type: POSITION, touche: 'ArrowUp' }), { seuil: SEUILS.propagation });
    await vusDansLaScene(a, b);
    expect(a.erreurs, 'erreurs console de A').toEqual([]);
    expect(b.erreurs, 'erreurs console de B').toEqual([]);
    await fermer(a, b);
});

test('#532 : B quitte le groupe par le menu ; il continue seul, et ne revient pas dans le groupe au rechargement', async ({ browser }, testInfo) => {
    const { a, b } = await ensemble(browser, testInfo);
    await b.page.getByRole('button', { name: 'Menu' }).click();
    const quitter = b.page.getByRole('button', { name: 'Quitter le groupe' });
    await expect(quitter).toBeVisible();
    if (process.env.RECETTE_DIR) {
        for (const [l, h] of [[375, 812], [812, 375], [640, 360], [1280, 800]]) {
            await b.page.setViewportSize({ width: l, height: h });
            await b.page.waitForTimeout(600);
            await b.page.screenshot({ path: `${process.env.RECETTE_DIR}/worldtrip-menu-${l}x${h}.png` });
        }
    }
    await quitter.click();
    await expect(enScene(b.page)).toBeVisible(); // le voyage continue, seul
    await b.page.reload();
    await expect(b.page.getByRole('button', { name: /Créer une partie/ })).toBeVisible({ timeout: 30_000 });
    expect([...a.erreurs, ...b.erreurs]).toEqual([]);
    await fermer(a, b);
});
