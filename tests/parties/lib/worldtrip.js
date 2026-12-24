/**
 * WorldTrip : le tutoriel (#531) s'ouvre par-dessus l'écran de chargement, la première fois qu'un joueur vient (retenu avec
 * sa mémoire : un invité réutilisé ne le revoit pas). Partagé par les scripts complets et l'essai de charge.
 */
import { expect } from '@playwright/test';

/** Fenêtre du tutoriel. */
export const tutoriel = (page) => page.locator('dialog.wt-panneau--tutoriel');

/**
 * Lit le tutoriel comme un joueur, « Suivant » jusqu'à « Terminer » ; rend le nombre d'écrans lus (0 : déjà vu). À appeler
 * une fois la partie lancée. `attente` : la page demande d'abord à Navinum ce que ce joueur a déjà vu (2 s au plus).
 * `parEcran` : temps de lecture d'un écran (ms) ; `surEcran(n)` : appelé à chaque écran affiché.
 */
export async function lireTutoriel(page, { attente = 5_000, parEcran = 1_000, surEcran = null } = {}) {
    await expect(page.locator('.wt-chargement')).toBeVisible({ timeout: 30_000 });
    const fenetre = tutoriel(page);
    if (!await fenetre.waitFor({ timeout: attente }).then(() => true, () => false)) return 0;
    for (let n = 1; ; n++) {
        const terminer = fenetre.getByRole('button', { name: 'Terminer' });
        const dernier = await terminer.isVisible();
        await surEcran?.(n);
        await page.waitForTimeout(parEcran);
        await (dernier ? terminer : fenetre.getByRole('button', { name: 'Suivant' })).click();
        if (!dernier) continue;
        await expect(fenetre).toBeHidden();
        return n;
    }
}
