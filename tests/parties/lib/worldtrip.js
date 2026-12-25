/**
 * WorldTrip : le tutoriel (#531) s'ouvre par-dessus l'écran de chargement, la première fois qu'un joueur vient (retenu avec
 * sa mémoire : il ne le revoit pas après un rechargement). Sans le fermer, « Entrer » reste recouvert.
 */
import { expect } from '@playwright/test';

/** Fenêtre du tutoriel. */
export const tutoriel = (page) => page.locator('dialog.wt-panneau--tutoriel');

/**
 * Lit le tutoriel comme un joueur, « Suivant » jusqu'à « Terminer » ; rend le nombre d'écrans lus (0 : déjà vu). À appeler
 * une fois la partie lancée. `attente` : la page demande d'abord à Navinum ce que ce joueur a déjà vu (2 s au plus).
 * `parEcran` : temps de lecture d'un écran (ms).
 */
export async function lireTutoriel(page, { attente = 5_000, parEcran = 200 } = {}) {
    await expect(page.locator('.wt-chargement')).toBeVisible({ timeout: 30_000 });
    const fenetre = tutoriel(page);
    if (!await fenetre.waitFor({ timeout: attente }).then(() => true, () => false)) return 0;
    for (let n = 1; ; n++) {
        const terminer = fenetre.getByRole('button', { name: 'Terminer', exact: true });
        const dernier = await terminer.isVisible();
        await page.waitForTimeout(parEcran);
        await (dernier ? terminer : fenetre.getByRole('button', { name: 'Suivant', exact: true })).click();
        if (!dernier) continue;
        await expect(fenetre).toBeHidden();
        return n;
    }
}
