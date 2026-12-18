// Les Archives oubliées : parties automatiques à 2 joueurs (#456), plan dans plans/archives.md.
import { test, expect } from '@playwright/test';
import { creerJoueur, lancerEtape, creerPartie, rejoindreParCode, ecart, tempsReel, deplacementVu, ralentir, fermer } from '../lib/navinum.js';
import { mesurer } from '../lib/rapport.js';

/** Étape du jeu de données `archives-oubliees`. */
const ETAPE = 'Les Archives oubliées';
/** Signal de position des archivistes. */
const POSITION = 'position';
/** Le jeu se joue en paysage (sinon, écran « Tournez votre téléphone »). */
const PAYSAGE = { largeur: 844, hauteur: 390 };

const SEUILS = { chargement: 3_000, chargementLent: 8_000, entree: 1_500, depart: 1_000, propagation: 1_000 };

test.describe.configure({ timeout: 180_000 });

const progression = (page) => page.getByText(/Énigmes : 0 \/ \d+/);
const chrono = (page) => page.getByText(/^\d{1,2}:\d{2}$/).first();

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
    // Briefing de la mission puis tutoriel (première visite) : chacun les ferme, puis donne la main à la salle
    for (const j of [a, b]) {
        const fenetre = j.page.getByRole('button', { name: /^(C.est parti|Passer)/ });
        await expect(fenetre.first()).toBeVisible({ timeout: 10_000 });
        for (let n = 0; n < 4 && (await fenetre.count()) > 0; n++) {
            await fenetre.first().click();
            await j.page.waitForTimeout(500);
        }
        await j.page.locator('canvas').first().click();
    }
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
