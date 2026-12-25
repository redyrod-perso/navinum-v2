// Partie fermée par le serveur pendant une veille (#609), dans chaque jeu : au réveil, un message clair et l'accueil,
// jamais un écran mort. Plan dans plans/fermeture.md.
import { test, expect } from '../lib/test.js';
import { creerJoueur, lancerEtape, creerPartie, rejoindreParCode, ecranEntree, veille, suivreSession, appelSession, rienDeCoupe, capture, fermer } from '../lib/navinum.js';
import { mesurer } from '../lib/rapport.js';

/** Vraie fermeture par la tâche planifiée du worker (délai de retour + 1 à 2 minutes par jeu) : à la demande. */
const ABANDON = process.env.NAVINUM_ABANDON === '1';

test.describe.configure({ timeout: ABANDON ? 1_260_000 : 150_000 });
// WebGL sans carte graphique, pour WorldTrip (comme specs/worldtrip.spec.js)
test.use({
    launchOptions: {
        ...(process.env.NAVINUM_CHROME ? { executablePath: process.env.NAVINUM_CHROME } : {}),
        args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
    },
});

const PORTRAIT = { largeur: 375, hauteur: 812 };
const PAYSAGE = { largeur: 812, hauteur: 375 };
const MESSAGE = /Ta partie s.est arrêtée pendant ton absence/;

const clic = (page, nom) => page.getByRole('button', { name: nom }).first().click();

/** WorldTrip : « Entrer » dans la destination une fois chargée. */
async function entrerDansLaScene(page) {
    const bouton = page.getByRole('button', { name: 'Entrer' });
    await expect(bouton).toBeEnabled({ timeout: 60_000 });
    await bouton.click();
}

/** WorldTrip : posé près de Rosa (`?debug`), le voyageur accepte sa mission. */
async function accepterMission(page) {
    await page.waitForFunction(() => window.worldtrip?.jeu?.monde, null, { timeout: 15_000 });
    await page.evaluate(() => {
        const { jeu } = window.worldtrip;
        const p = jeu.voyage[jeu.destination].points.find((q) => q.id === 'etal-poissons');
        return jeu.monde.teleporterPres({ x: p.x, z: p.z, angle: p.angle ?? 0 });
    });
    await page.locator('.wt-action').click();
    await page.getByRole('dialog').getByRole('button', { name: 'Accepter' }).click();
    await expect.poll(() => page.evaluate(() => window.worldtrip.jeu.missions.enCours?.id)).toBeTruthy();
}

/**
 * Un jeu : son étape, `depart(page)` (de la partie lancée au jeu, pour l'hôte), `enJeu(page)` (repère du jeu en cours).
 * `dort` : durée de la veille (ms), plus longue que le minuteur du jeu : au réveil, le jeu agit de lui-même (réponse au
 * temps écoulé, fin de manche) alors que la partie n'existe plus. `apresSeul`, `apresADeux` : ce que voit le joueur au réveil
 * quand le jeu continue sans la partie (sinon, le message commun et l'accueil).
 */
const JEUX = [
    {
        nom: 'Quiz', etape: 'Quiz A (parties de test)', ecran: PORTRAIT, dort: 23_000,
        enJeu: (page) => page.locator('button.etiquette').first(),
    },
    { nom: 'Dévoilement', etape: 'Dévoilement (parties de test)', ecran: PORTRAIT, dort: 23_000, enJeu: (page) => page.getByText(/^Manche 1\//) },
    { nom: '7 différences', etape: '7 différences (parties de test)', ecran: PORTRAIT, enJeu: (page) => page.locator('.sd-cadre').first() },
    { nom: 'Malle', etape: 'Malle à ranger (parties de test)', ecran: PORTRAIT, dort: 33_000, enJeu: (page) => page.getByRole('timer', { name: 'Temps restant' }) },
    { nom: 'Archives', etape: 'Les Archives oubliées', ecran: PAYSAGE, enJeu: (page) => page.getByText(/Énigmes : 0 \/ \d+/) },
    {
        nom: 'WorldTrip', etape: 'WorldTrip', ecran: PORTRAIT, options: { parcours: 'Le marché méditerranéen', query: 'debug&tutoriel=non' },
        enJeu: (page) => page.locator('.wt-action, .wt-bandeau, canvas').first(),
        depart: entrerDansLaScene,
        seul: accepterMission,
        apresSeul: async (page) => {
            await expect(page.getByRole('dialog')).toContainText(/Mission arrêtée/);
            await expect(page.getByRole('dialog')).toContainText(/s.est arrêtée pendant ton absence/);
        },
        apresADeux: (page) => expect(page.getByRole('dialog')).toContainText(/La partie à plusieurs s.est arrêtée pendant ton absence/),
    },
];

/** Erreurs de la page, sauf les refus attendus du serveur (404 : la partie n'existe plus). */
const erreurs = (j) => j.erreurs.filter((e) => !/status of 404/.test(e));

/** Au réveil : le message commun, l'accueil qui marche (une partie se crée), et rien à reprendre au rechargement. */
async function accueilAvecMessage(joueur, nom) {
    await expect(joueur.page.getByText(MESSAGE)).toBeVisible({ timeout: 20_000 });
    await expect(ecranEntree(joueur.page)).toBeVisible();
    // Rien d'autre : l'erreur brute d'une action du jeu, arrivée juste après, ne s'affiche pas en plus du message
    await joueur.page.waitForTimeout(1_500);
    await expect(joueur.page.getByRole('alert').filter({ hasNotText: MESSAGE }).filter({ hasText: /\S/ })).toHaveCount(0);
    await rienDeCoupe(joueur.page);
    await capture(joueur.page, nom);
}

async function accueilQuiMarche(joueur) {
    await joueur.page.reload();
    await expect(ecranEntree(joueur.page)).toBeVisible({ timeout: 30_000 });
    await expect(joueur.page.getByRole('button', { name: /^Reprendre/ })).toHaveCount(0);
    await creerPartie(joueur);
}

const cle = (nom) => nom.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '');

test('salle d\'attente fermée pendant la veille de l\'hôte : message et accueil', async ({ browser }) => {
    test.skip(ABANDON, 'fermée après 15 minutes : couvert par les tests PHP');
    const a = await creerJoueur(browser, 'Alice', PORTRAIT);
    const suivi = suivreSession(a);
    await lancerEtape(a, JEUX[0].etape);
    await creerPartie(a);
    await expect.poll(() => suivi.adresse).toBeTruthy();
    await veille(a, 2_000, { geler: true, pendant: () => appelSession(a, suivi, '/leave') });
    await accueilAvecMessage(a, 'fermeture-salle');
    await creerPartie(a);
    expect(erreurs(a)).toEqual([]);
    await fermer(a);
});

for (const jeu of JEUX) {
    test(`${jeu.nom}, seul : partie fermée pendant la veille`, async ({ browser }) => {
        test.skip(ABANDON, 'NAVINUM_ABANDON=1 : seulement les fermetures par le worker');
        const a = await creerJoueur(browser, 'Alice', jeu.ecran);
        const suivi = suivreSession(a);
        await lancerEtape(a, jeu.etape, jeu.options);
        await clic(a.page, /Jouer seul/);
        await jeu.depart?.(a.page);
        await jeu.seul?.(a.page);
        await expect(jeu.enJeu(a.page)).toBeVisible({ timeout: 30_000 });
        await expect.poll(() => suivi.adresse).toBeTruthy();
        await veille(a, jeu.dort ?? 2_000, {
            geler: true,
            pendant: async () => {
                expect((await appelSession(a, suivi, '/leave')).status, 'départ de l\'unique joueur').toBe(200);
                expect((await appelSession(a, suivi)).status, 'partie fermée').toBe(404);
            },
        });
        if (jeu.apresSeul) {
            await jeu.apresSeul(a.page);
            await rienDeCoupe(a.page);
            await capture(a.page, `fermeture-seul-${cle(jeu.nom)}`);
        } else {
            await accueilAvecMessage(a, `fermeture-seul-${cle(jeu.nom)}`);
            await accueilQuiMarche(a);
        }
        expect(erreurs(a), 'erreurs console').toEqual([]);
        await fermer(a);
    });

    test(`${jeu.nom}, à deux : les deux dorment, le worker ferme la partie, chacun revient`, async ({ browser }, testInfo) => {
        test.skip(!ABANDON, 'plusieurs minutes, avec un worker : NAVINUM_ABANDON=1');
        const [a, b] = [await creerJoueur(browser, 'Alice', jeu.ecran), await creerJoueur(browser, 'Bruno', jeu.ecran)];
        const suivi = suivreSession(a);
        for (const j of [a, b]) await lancerEtape(j, jeu.etape, jeu.options);
        await rejoindreParCode(b, await creerPartie(a), a);
        await clic(a.page, 'Lancer la partie');
        for (const j of [a, b]) {
            await jeu.depart?.(j.page);
            await expect(jeu.enJeu(j.page)).toBeVisible({ timeout: 30_000 });
        }
        const debut = Date.now();
        // La lecture de la session ne compte pas comme une activité : elle dit seulement quand la partie a disparu
        const fermee = () => expect.poll(async () => (await appelSession(a, suivi)).status, { timeout: 1_140_000, intervals: [5_000] }).toBe(404);
        await Promise.all([a, b].map((j) => veille(j, 1_000, { geler: true, pendant: fermee })));
        await mesurer(testInfo, 'partie fermée après la mise en veille', Math.round((Date.now() - debut) / 1000), { unite: 's' });
        for (const j of [a, b]) {
            if (jeu.apresADeux) {
                await jeu.apresADeux(j.page);
                await capture(j.page, `abandon-${cle(jeu.nom)}-${j.pseudo}`);
            } else await accueilAvecMessage(j, `abandon-${cle(jeu.nom)}-${j.pseudo}`);
        }
        if (!jeu.apresADeux) await rejoindreParCode(b, await creerPartie(a), a);
        for (const j of [a, b]) expect(erreurs(j), `erreurs console de ${j.pseudo}`).toEqual([]);
        await fermer(a, b);
    });
}
