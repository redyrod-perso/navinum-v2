// Les Archives oubliées : parties automatiques à 2 joueurs (#456), plan dans plans/archives.md.
import { test, expect } from '../lib/test.js';
import { capture, panneauRejouer, rejouerADeux, creerJoueur, lancerEtape, creerPartie, rejoindreParCode, ecart, ecranEntree, tempsReel, deplacementVu, ralentir, fermer } from '../lib/navinum.js';
import { mesurer } from '../lib/rapport.js';

/** Étape du jeu de données `archives-oubliees`. */
const ETAPE = 'Les Archives oubliées';
/** Étape du jeu de données `parties-test` : une seule énigme, résolue par le script (`?debug`). */
const ETAPE_COURTE = 'Archives (parties de test)';
/** Signal de position des archivistes. */
const POSITION = 'position';
/** Le jeu se joue en paysage (sinon, écran « Tournez votre téléphone »). */
const PAYSAGE = { largeur: 844, hauteur: 390 };

const SEUILS = { chargement: 3_000, chargementLent: 8_000, entree: 1_500, depart: 1_000, propagation: 1_000 };

test.describe.configure({ timeout: 180_000 });

const progression = (page) => page.getByText(/Énigmes : 0 \/ \d+/);
const chrono = (page) => page.getByText(/^\d{1,2}:\d{2}$/).first();

/** Briefing de la mission puis tutoriel (première visite) : fermés, puis la main à la salle. */
async function entrerDansLaSalle(j) {
    const fenetre = j.page.getByRole('button', { name: /^(C.est parti|Passer)/ });
    await expect(fenetre.first()).toBeVisible({ timeout: 10_000 });
    for (let n = 0; n < 4 && (await fenetre.count()) > 0; n++) {
        await fenetre.first().click();
        await j.page.waitForTimeout(500);
    }
    await j.page.locator('canvas').first().click();
}

async function ensemble(browser, testInfo, { lent = false } = {}) {
    const joueurs = [];
    for (const pseudo of ['Alice', 'Bruno']) {
        const j = await creerJoueur(browser, pseudo, PAYSAGE);
        j.suivi = await tempsReel(j);
        const ralenti = lent && pseudo === 'Bruno';
        if (ralenti) await ralentir(j);
        await mesurer(testInfo, `chargement ${pseudo}${ralenti ? ' (ralenti)' : ''}`, await lancerEtape(j, ETAPE), { seuil: ralenti ? SEUILS.chargementLent : SEUILS.chargement });
        joueurs.push(j);
    }
    const [a, b] = joueurs;
    const code = await creerPartie(a);
    await mesurer(testInfo, 'entrée de B vue par A', await rejoindreParCode(b, code, a), { seuil: SEUILS.entree });
    await a.page.getByRole('button', { name: 'Lancer la partie' }).click();
    await mesurer(testInfo, 'écart de départ', await ecart([a, b], progression, { timeout: 30_000 }), { seuil: SEUILS.depart });
    for (const j of [a, b]) await entrerDansLaSalle(j);
    return { a, b };
}

/** Chronomètre commun : même temps restant chez les deux (à la seconde près). */
async function memeChrono(a, b) {
    const secondes = async (j) => {
        const [m, s] = (await chrono(j.page).innerText()).split(':').map(Number);
        return m * 60 + s;
    };
    const [ta, tb] = await Promise.all([secondes(a), secondes(b)]);
    return Math.abs(ta - tb);
}

test('à 2 : départ commun, chronomètre commun, chaque archiviste vu par l\'autre', async ({ browser }, testInfo) => {
    const { a, b } = await ensemble(browser, testInfo);
    const ecartChrono = await memeChrono(a, b);
    await mesurer(testInfo, 'écart des chronomètres', ecartChrono, { unite: 's', seuil: 1 });
    expect(ecartChrono).toBeLessThanOrEqual(2);
    await mesurer(testInfo, 'déplacement de A vu par B', await deplacementVu(a, b.suivi, { type: POSITION }), { seuil: SEUILS.propagation });
    await mesurer(testInfo, 'déplacement de B vu par A', await deplacementVu(b, a.suivi, { type: POSITION, touche: 'ArrowLeft' }), { seuil: SEUILS.propagation });
    expect(a.erreurs, 'erreurs console de A').toEqual([]);
    expect(b.erreurs, 'erreurs console de B').toEqual([]);
    await fermer(a, b);
});

test('téléphone d\'entrée de gamme (B) : 4G simulée, processeur ×4', async ({ browser }, testInfo) => {
    const { a, b } = await ensemble(browser, testInfo, { lent: true });
    await mesurer(testInfo, 'déplacement de A vu par B (ralenti)', await deplacementVu(a, b.suivi, { type: POSITION }), { seuil: SEUILS.propagation });
    await mesurer(testInfo, 'déplacement de B (ralenti) vu par A', await deplacementVu(b, a.suivi, { type: POSITION, touche: 'ArrowLeft' }), { seuil: SEUILS.propagation });
    expect(a.erreurs, 'erreurs console de A').toEqual([]);
    expect(b.erreurs, 'erreurs console de B').toEqual([]);
    await fermer(a, b);
});

test('#532 : à 2, B quitte la salle en pleine partie (« Quitter la partie ») ; il revient à l\'accueil, sans reprise', async ({ browser }, testInfo) => {
    const { a, b } = await ensemble(browser, testInfo);
    const quitter = b.page.getByRole('button', { name: 'Quitter la partie' });
    await expect(quitter).toBeVisible();
    if (process.env.RECETTE_DIR) {
        for (const [l, h] of [[375, 812], [812, 375], [640, 360], [1280, 800]]) {
            await b.page.setViewportSize({ width: l, height: h });
            await b.page.waitForTimeout(600);
            await b.page.screenshot({ path: `${process.env.RECETTE_DIR}/archives-jeu-${l}x${h}.png` });
        }
        await b.page.setViewportSize({ width: PAYSAGE.largeur, height: PAYSAGE.hauteur });
    }
    await quitter.click();
    await expect(ecranEntree(b.page)).toBeVisible({ timeout: 10_000 });
    await b.page.reload();
    await expect(ecranEntree(b.page)).toBeVisible({ timeout: 30_000 });
    await expect(chrono(a.page)).toBeVisible();
    expect([...a.erreurs, ...b.erreurs]).toEqual([]);
    await fermer(a, b);
});

/** Mission courte jouée seul : la salle s'ouvre, l'énigme est résolue, la mission est gagnée. */
async function finirSeul(joueur) {
    await expect(progression(joueur.page)).toBeVisible({ timeout: 30_000 });
    await entrerDansLaSalle(joueur);
    await joueur.page.evaluate(() => window.archivesPartie.verifier('1455', { element: 0 }));
    await expect(panneauRejouer(joueur.page)).toBeVisible({ timeout: 20_000 });
}

test('#503 : après une mission seul, « Rejouer seul » puis une mission à deux ; la salle précédente est fermée', async ({ browser }) => {
    const a = await creerJoueur(browser, 'Alice', PAYSAGE);
    const b = await creerJoueur(browser, 'Bruno', PAYSAGE);
    await Promise.all([a, b].map((j) => lancerEtape(j, ETAPE_COURTE, { query: 'debug' })));
    await a.page.getByRole('button', { name: /Jouer seul/ }).click();
    await finirSeul(a);
    await a.page.waitForTimeout(500); // apparition du bilan
    await capture(a.page, 'archives-fin');
    await a.page.getByRole('button', { name: 'Rejouer seul' }).click();
    await finirSeul(a);
    await rejouerADeux(a, b); // la salle d'attente s'affiche : la partie ne se lance pas seule
    await ecart([a, b], progression, { timeout: 30_000 });
    await expect(a.page.locator('canvas')).toHaveCount(1);
    expect([...a.erreurs, ...b.erreurs]).toEqual([]);
    await fermer(a, b);
});
