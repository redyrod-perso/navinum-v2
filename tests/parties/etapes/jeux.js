/**
 * Jouer chaque jeu sur sa vraie étape (#449), sans rien supposer de sa configuration (thèmes, scènes, durée) : lancer,
 * jouer comme un visiteur pendant un temps donné, quitter. La fin de partie n'est pas exigée. Ce qui est propre à un jeu
 * reste ici ; `spec` (entrée, mesures, captures) est commun.
 *
 * - `lancer(joueurs, { noter, capturer })` : du salon à la partie en cours chez tous ; `noter(nom, valeur, options)` ajoute
 *   une mesure au rapport, `capturer(moment, [joueur])` photographie un écran de passage et contrôle ses boutons ;
 * - `tour(joueur)` : une action du joueur (une seconde environ) ;
 * - `finie(page)` : repère d'une partie terminée (une nouvelle est lancée s'il reste du temps) ;
 * - `quitter` : nom du bouton de sortie du jeu.
 */
import { expect } from '@playwright/test';
import { lireTutoriel } from '../lib/worldtrip.js';

const auHasard = (liste) => liste[Math.floor(Math.random() * liste.length)];
const bouton = (page, name) => page.getByRole('button', { name });
/** Touche `localisateur` s'il est là ; jamais bloquant (l'écran a pu changer entre-temps). */
async function toucher(localisateur) {
    if (await localisateur.first().isVisible().catch(() => false)) await localisateur.first().click({ timeout: 2_000 }).catch(() => {});
}
/** Tient une touche du clavier un moment. */
async function tenir(page, touche, ms) {
    await page.keyboard.down(touche);
    await page.waitForTimeout(ms);
    await page.keyboard.up(touche);
}
const FLECHES = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
const vuPar = (joueurs, repere, timeout = 30_000) => Promise.all(joueurs.map((j) => expect(repere(j.page)).toBeVisible({ timeout })));

/** « Lancer la partie », puis l'écran de choix du jeu (thème, scène) s'il y en a un : le premier choix est coché. */
async function lancerAvecChoix(hote, choix, enJeu) {
    await bouton(hote.page, 'Lancer la partie').click();
    await expect(choix(hote.page).or(enJeu(hote.page)).first()).toBeVisible({ timeout: 15_000 });
    if (await choix(hote.page).isVisible()) await bouton(hote.page, 'Lancer la partie').click();
}

const question = (page) => page.getByText(/^\d+\/\d+$/).first();
const image = (page) => page.locator('.sd-cadre').first();
const autourDeMoi = (page) => bouton(page, 'Autour de moi');

const voyage = {
    async lancer(joueurs, { noter, capturer }) {
        await bouton(joueurs[0].page, 'Lancer la partie').click();
        // Chacun lit le tutoriel pendant que sa scène charge
        const lus = await Promise.all(joueurs.map((j) => lireTutoriel(j.page, { surEcran: (n) => capturer(`tutoriel-${n}`, [j]) })));
        await noter('écrans du tutoriel lus par chaque joueur (0 : déjà vu)', lus.join(' / '), { unite: '' });
        // Le créateur choisit le niveau et entre ; les autres ensuite (#574)
        for (const { page } of joueurs) {
            await expect(bouton(page, 'Entrer')).toBeEnabled({ timeout: 90_000 });
            await bouton(page, 'Entrer').click();
            await expect(autourDeMoi(page)).toBeVisible({ timeout: 60_000 });
            await page.locator('canvas').first().click({ timeout: 5_000 }).catch(() => {}); // le clavier va à la scène
        }
    },
    async tour({ page }) {
        const compris = bouton(page, 'Compris'); // bulle de conseil, une fois chacune
        if (await compris.isVisible().catch(() => false)) {
            await toucher(compris);
            await page.locator('canvas').first().click({ timeout: 2_000 }).catch(() => {});
        }
        await tenir(page, auHasard(['ArrowUp', 'ArrowUp', 'ArrowUp', 'ArrowLeft', 'ArrowRight']), 900);
    },
    finie: null,
    async quitter({ page }) {
        await bouton(page, 'Menu').click({ timeout: 5_000 });
        await bouton(page, 'Quitter le groupe').click({ timeout: 5_000 });
    },
};

export const ACTIONS = {
    quiz: {
        async lancer(joueurs) {
            await lancerAvecChoix(joueurs[0], (page) => page.getByRole('heading', { name: 'Choisissez un thème' }), question);
            await vuPar(joueurs, question);
        },
        async tour({ page }) {
            await toucher(page.locator('button.etiquette:not([disabled])'));
            await page.waitForTimeout(1_000);
        },
        finie: (page) => bouton(page, 'Rejouer'),
        quitter: ({ page }) => bouton(page, 'Quitter').click({ timeout: 3_000 }),
    },
    devoilement: {
        async lancer(joueurs) {
            await bouton(joueurs[0].page, 'Lancer la partie').click();
            await vuPar(joueurs, (page) => page.getByText(/^Manche \d+\/\d+$/).first());
        },
        async tour({ page }) {
            await toucher(bouton(page, /^(Voir le cartel|Manche suivante|Voir le résultat|Reprendre la partie|Commencer maintenant)/));
            await tenir(page, auHasard(FLECHES), 700);
        },
        finie: (page) => bouton(page, 'Nouvelle partie'),
        quitter: null,
    },
    'sept-differences': {
        async lancer(joueurs) {
            await lancerAvecChoix(joueurs[0], (page) => page.getByRole('heading', { name: 'Choisissez la scène' }), image);
            await vuPar(joueurs, image);
        },
        async tour({ page }) {
            const boite = await image(page).boundingBox().catch(() => null);
            if (boite) await image(page).click({ timeout: 2_000, position: { x: boite.width * Math.random(), y: boite.height * Math.random() } }).catch(() => {});
            await page.waitForTimeout(1_500);
        },
        finie: (page) => bouton(page, 'Rejouer'),
        quitter: ({ page }) => bouton(page, 'Quitter la partie').click({ timeout: 3_000 }),
    },
    malle: {
        async lancer(joueurs) {
            await bouton(joueurs[0].page, 'Lancer la partie').click();
            await vuPar(joueurs, (page) => bouton(page, 'Commencer').or(page.getByRole('timer', { name: 'Temps restant' })).first());
        },
        async tour({ page }) {
            await toucher(bouton(page, /^(Commencer|Entrepôt suivant)/));
            await tenir(page, auHasard(FLECHES), 400);
            await page.waitForTimeout(400);
        },
        finie: (page) => page.getByRole('heading', { name: /Score de l'équipe/ }),
        quitter: ({ page }) => bouton(page, 'Quitter la partie').click({ timeout: 3_000 }),
    },
    archives: {
        paysage: true, // sinon, écran « Tournez votre téléphone »
        async lancer(joueurs) {
            await bouton(joueurs[0].page, 'Lancer la partie').click();
            await vuPar(joueurs, (page) => page.getByText(/Énigmes : \d+ \/ \d+/));
        },
        async tour({ page }) {
            await toucher(bouton(page, /^(C.est parti|Passer|Fermer)/)); // briefing, tutoriel, fiche ouverte en passant
            await tenir(page, auHasard(FLECHES), 900);
        },
        finie: null,
        quitter: ({ page }) => bouton(page, 'Quitter la partie').click({ timeout: 3_000 }),
    },
    marseille: voyage,
    bordeaux: voyage,
};
