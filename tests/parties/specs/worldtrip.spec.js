// WorldTrip : parties automatiques à 2 joueurs (#456), plan dans plans/worldtrip.md.
import { test, expect } from '../lib/test.js';
import { INTERACTIFS_URL, NAVINUM_URL } from '../lib/adresses.js';
import { creerJoueur, lancerEtape, creerPartie, rejoindreParCode, rejoindreParLien, chargements, ecart, tempsReel, deplacementVu, imagesRegulieres, panneauRejouer, rejouerADeux, rienDeCoupe, capture, fermer } from '../lib/navinum.js';
import { mesurer } from '../lib/rapport.js';
import { lireTutoriel, tutoriel } from '../lib/worldtrip.js';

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
const enScene = (page) => page.getByRole('button', { name: /^(Demander à|Lieux proches)/ });

/** Le joueur a déjà réussi les deux missions du premier niveau de Marseille (#697) : sa mémoire le dit, avant d'ouvrir le jeu. */
async function premiersPasFinis(joueur) {
    const reussies = ['passeur-de-1880-decouverte', 'courses-decouverte'].map((id) => ({ id, i: 0, e: [] }));
    const etat = { version: 7, options: {}, villes: { marseille: { destination: 0, carnet: { lieux: ['0/marseille'], objets: [], decouverts: [0] }, missions: { reussies, enCours: null }, niveau: 'decouverte' } } };
    const reponse = await joueur.context.request.put(`${NAVINUM_URL}/api/visiteur/moi/memoire/${WORLDTRIP}`, { headers: { Authorization: `Bearer ${joueur.token}` }, data: { etat } });
    expect(reponse.ok(), `mémoire de ${joueur.pseudo}`).toBeTruthy();
}

/** Carte d'un niveau de difficulté sur l'écran de chargement (#574). */
const carteNiveau = (page, nom) => page.getByRole('radio', { name: new RegExp(nom) });

/** Nouveaux joueurs : chacun lit le tutoriel jusqu'au bout, pendant que la destination charge (#531). */
const lireTutoriels = (...joueurs) => Promise.all(joueurs.map(async (j) => {
    expect(await lireTutoriel(j.page), `écrans du tutoriel lus par ${j.pseudo}`).toBeGreaterThan(1);
}));

/** Étape ouverte sans le tutoriel (`?tutoriel=non`), pour les parties qui contrôlent autre chose. */
const sansTutoriel = (etape) => ({ ...etape, query: [etape.query, 'tutoriel=non'].filter(Boolean).join('&') });

/** Écran de chargement de la destination : « Entrer » quand elle est prête, ou « Continuer » au retour. */
async function entrer(joueur) {
    const debut = Date.now();
    const bouton = joueur.page.getByRole('button', { name: /^(Entrer|Continuer)$/ });
    await expect(bouton).toBeEnabled({ timeout: 30_000 });
    await bouton.click();
    await expect(enScene(joueur.page)).toBeVisible({ timeout: 15_000 });
    // Le clavier va à la scène : un clic là où rien ne la couvre (« À faire » déplié peut descendre jusqu'au milieu de l'écran, #811)
    const canvas = joueur.page.locator('canvas').first();
    const position = await canvas.evaluate((c) => {
        const { left, top, width, height } = c.getBoundingClientRect();
        for (const y of [0.5, 0.6, 0.7, 0.8, 0.4, 0.3]) {
            for (const x of [0.5, 0.6, 0.4, 0.7, 0.3]) {
                if (document.elementFromPoint(left + x * width, top + y * height) === c) return { x: x * width, y: y * height };
            }
        }
        return null;
    });
    expect(position, 'un point de la scène à découvert').not.toBeNull();
    await canvas.click({ position });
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

/**
 * A et B dans la même partie, scène 3D prête chez les deux. `etape` : options de lancerEtape() (autre parcours,
 * `?debug`…) ; `mesures` faux : les mesures de chargement ne vont pas au rapport (déjà prises par la première partie) ;
 * `niveau` (#574) : celui que l'hôte choisit sur l'écran de chargement, sinon celui coché d'avance ; `lire` : chacun lit le
 * tutoriel, comme un nouveau joueur (sinon l'étape est ouverte sans lui).
 */
async function ensemble(browser, testInfo, { etape = {}, mesures = true, niveau = null, lire = false } = {}) {
    const noter = (nom, valeur, options) => (mesures ? mesurer(testInfo, nom, valeur, options) : null);
    const joueurs = [];
    for (const pseudo of ['Alice', 'Bruno']) {
        const j = await creerJoueur(browser, pseudo);
        j.suivi = await tempsReel(j);
        await noter(`chargement ${pseudo}`, await lancerEtape(j, ETAPE, lire ? etape : sansTutoriel(etape)), { seuil: SEUILS.chargement });
        joueurs.push(j);
    }
    const [a, b] = joueurs;
    const code = await creerPartie(a);
    await noter('entrée de B vue par A', await rejoindreParCode(b, code, a), { seuil: SEUILS.entree });
    await a.page.getByRole('button', { name: 'Lancer la partie' }).click();
    await noter('écart de départ (destination)', await ecart([a, b], (page) => page.getByRole('button', { name: 'Entrer' }), { timeout: 30_000 }), { seuil: SEUILS.depart });
    if (lire) await lireTutoriels(a, b);
    if (niveau) await carteNiveau(a.page, niveau).check();
    for (const j of [a, b]) await noter(`scène 3D de ${j.pseudo} prête`, await entrer(j), { seuil: SEUILS.scene });
    await imagesRegulieres([a, b]);
    return { a, b };
}

test('à 2 : départ commun, chaque voyageur vu par l\'autre', async ({ browser }, testInfo) => {
    const { a, b } = await ensemble(browser, testInfo, { lire: true });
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
    const { a, b } = await ensemble(browser, testInfo, { lire: true });
    const debut = Date.now();
    await b.page.reload();
    // B revient dans le voyage du groupe, pas sur l'écran d'entrée en partie
    await expect(b.page.getByRole('button', { name: /Créer une partie/ })).toBeHidden({ timeout: 10_000 });
    await entrer(b);
    await expect(tutoriel(b.page), 'tutoriel déjà lu : il ne revient pas').toHaveCount(0);
    await mesurer(testInfo, 'retour de B dans la scène après rechargement', Date.now() - debut, { seuil: SEUILS.scene });
    await imagesRegulieres([a, b]);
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

test('#574 : l\'hôte choisit le niveau, son coéquipier voit le choix en direct et n\'entre qu\'une fois le niveau figé', async ({ browser }) => {
    const [a, b] = [await creerJoueur(browser, 'Alice'), await creerJoueur(browser, 'Bruno')];
    for (const j of [a, b]) await premiersPasFinis(j); // le second niveau est ouvert (#697)
    for (const j of [a, b]) await lancerEtape(j, ETAPE, sansTutoriel(MARSEILLE));
    await rejoindreParCode(b, await creerPartie(a), a);
    await a.page.getByRole('button', { name: 'Lancer la partie' }).click();
    // Décor chargé chez les deux : l'hôte peut entrer, pas son coéquipier
    await expect(a.page.getByRole('button', { name: 'Entrer' })).toBeEnabled({ timeout: 30_000 });
    await expect(b.page.getByText('En attente du choix de l’hôte')).toBeVisible({ timeout: 30_000 });
    await expect(carteNiveau(b.page, 'Premiers pas')).toBeChecked();
    await expect(carteNiveau(b.page, 'Toute la ville')).toBeDisabled();
    await carteNiveau(a.page, 'Toute la ville').check();
    await expect(carteNiveau(b.page, 'Toute la ville')).toBeChecked({ timeout: 3_000 });
    await expect(b.page.getByRole('button', { name: 'Entrer' })).toBeDisabled();
    await entrer(a);
    await expect(b.page.getByText('Niveau choisi par l’hôte : 2 · Toute la ville')).toBeVisible({ timeout: 5_000 });
    await entrer(b);
    for (const j of [a, b]) expect(await j.page.evaluate(() => window.worldtrip.jeu.niveau), j.pseudo).toBe('explorateur');
    // Rappelé dans le menu, sans rien pour en changer
    await b.page.getByRole('button', { name: 'Menu' }).click();
    const menu = b.page.getByRole('dialog');
    await expect(menu.locator('.wt-menu__ligne', { hasText: 'Niveau' }).first()).toHaveText(/2 · Toute la ville/);
    await expect(menu.getByRole('radio', { name: /Premiers pas|Toute la ville/ })).toHaveCount(0);
    await menu.getByRole('button', { name: 'Fermer', exact: true }).click();
    // Page rechargée : le niveau de la partie, sans choix
    await b.page.reload();
    await expect(b.page.getByText('Niveau choisi par l’hôte : 2 · Toute la ville')).toBeVisible({ timeout: 30_000 });
    // 409 : les deux annoncent leur niveau fini au même instant (#697), la seconde écriture est refaite
    expect([...a.erreurs, ...b.erreurs].filter((e) => !/409/.test(e))).toEqual([]);
    await fermer(a, b);
});

test('#697 : le second niveau s\'ouvre quand plus de la moitié des joueurs présents ont fini le premier', async ({ browser }) => {
    const [a, b] = [await creerJoueur(browser, 'Alice'), await creerJoueur(browser, 'Bruno')];
    await premiersPasFinis(a);
    for (const j of [a, b]) await lancerEtape(j, ETAPE, sansTutoriel(MARSEILLE));
    await rejoindreParCode(b, await creerPartie(a), a);
    await a.page.getByRole('button', { name: 'Lancer la partie' }).click();
    for (const j of [a, b]) await expect(j.page.getByText('1 joueur sur 2 a fini Premiers pas : il en faut 2'), j.pseudo).toBeVisible({ timeout: 30_000 });
    await expect(carteNiveau(a.page, 'Premiers pas')).toBeChecked();
    await expect(carteNiveau(a.page, 'Toute la ville')).toBeDisabled();
    // Bruno part avant le départ : le compte est refait, Alice peut choisir
    await b.page.goto('about:blank');
    await expect(carteNiveau(a.page, 'Toute la ville')).toBeEnabled({ timeout: 15_000 });
    await carteNiveau(a.page, 'Toute la ville').check();
    await entrer(a);
    expect(await a.page.evaluate(() => window.worldtrip.jeu.niveau)).toBe('explorateur');
    await fermer(a, b);
});

/* ------------------------------------------------------------------------------------------------------------
 * Ferry-boat à deux (#547, suite de #535) : grande scène de Marseille, B en affichage téléphone (390 × 844, toucher
 * émulé, `pointer: coarse`). Les deux voyageurs sont posés au quai du passeur par `?debug` (window.worldtrip, le
 * quai est à 260 m du départ) ; tout le reste passe par l'interface : la bulle de Lou, passeur, bulle.
 * ---------------------------------------------------------------------------------------------------------- */

/** Étape WorldTrip du parcours de Marseille, avec `?debug` (état du jeu dans window.worldtrip). */
const MARSEILLE = { parcours: 'Marseille vers 1880', query: 'debug' };
/** Arrivée de l'embarcadère « hotel-de-ville » (src/scenes/marseille/plan.json), à moins de 10 m du passeur. */
const QUAI = { x: -236, z: -100, angle: Math.PI };
/** Le quai d'en face (place aux Huiles) est au sud du bassin : z > 100. */
const EN_FACE_Z = 100;

/** Bulle du ferry-boat (invitation, à bord, traversée) et son bouton. */
const bulle = (page) => page.locator('.wt-traversee');
const boutonBulle = (page) => page.locator('.wt-traversee__passer');

/** Pose le voyageur au quai du passeur (téléportation de recette, `?debug`), puis rend la main à la scène. */
async function auQuai(joueur) {
    await joueur.page.waitForFunction(() => window.worldtrip?.jeu?.monde, null, { timeout: 15_000 });
    await joueur.page.evaluate((quai) => window.worldtrip.jeu.monde.teleporter(quai), QUAI);
    await expect.poll(() => position(joueur).then((p) => Math.hypot(p.x - QUAI.x, p.z - QUAI.z)), { message: `${joueur.pseudo} au quai` }).toBeLessThan(6);
}

const position = (joueur) => joueur.page.evaluate(() => ({ x: window.worldtrip.personnage.x, z: window.worldtrip.personnage.z }));

/** A va au passeur par la bulle de Lou et ouvre son panneau (bouton d'action « Monter à bord »). */
async function ouvrirPasseur(joueur) {
    const { page } = joueur;
    await page.getByRole('button', { name: /^(Demander à|Lieux proches)/ }).tap();
    await page.locator('.wt-lou').getByRole('button', { name: /Le passeur du ferry-boat/ }).tap();
    const action = page.locator('.wt-action');
    await expect(action).toHaveText(/^Monter à bord/, { timeout: 20_000 }); // il y a marché seul
    await action.tap();
    const panneau = page.getByRole('dialog');
    await expect(panneau.getByRole('button', { name: 'Monter à bord' })).toBeVisible();
    return panneau;
}

/** Affichage téléphone de B : le jeu doit se croire sur un appareil tactile (joystick, qualité basse). */
async function verifierTelephone(joueur) {
    expect(joueur.page.viewportSize()).toEqual({ width: 390, height: 844 });
    expect(await joueur.page.evaluate(() => matchMedia('(pointer: coarse)').matches), 'pointer: coarse chez B').toBe(true);
}

/**
 * Le reste de la traversée à deux : A fait partir le bateau, les deux sont à bord, puis « Passer » du
 * lanceur accélère (#676) et fait descendre tout le bateau en face.
 */
async function traverserEnsemble(a, b, testInfo) {
    await expect(bulle(b.page)).toContainText('Départ dans');
    await expect(bulle(a.page)).toContainText('2 à bord');
    await expect(boutonBulle(a.page)).toHaveText('Partir');
    await boutonBulle(a.page).tap();
    await expect(bulle(a.page)).toContainText('Vers ');
    await expect(bulle(b.page)).toContainText('Vers ');
    await expect(boutonBulle(b.page), 'seul le lanceur passe la traversée').toBeHidden();
    await expect(boutonBulle(a.page)).toHaveText('Passer');
    const debut = Date.now();
    await boutonBulle(a.page).tap();
    for (const j of [a, b]) {
        await expect.poll(() => position(j).then((p) => p.z), { message: `${j.pseudo} descendu en face`, timeout: 15_000 }).toBeGreaterThan(EN_FACE_Z);
        await expect(bulle(j.page)).toBeHidden();
    }
    await mesurer(testInfo, 'tout le bateau descendu en face (« Passer »)', Date.now() - debut, { seuil: SEUILS.propagation * 5 + 2_500 });
}

test('ferry-boat à deux : A lance le bateau, B (téléphone) monte par la bulle, « Passer » fait descendre tout le bateau', async ({ browser }, testInfo) => {
    const { a, b } = await ensemble(browser, testInfo, { etape: MARSEILLE, mesures: false });
    await verifierTelephone(b);
    for (const j of [a, b]) await auQuai(j);
    const panneau = await ouvrirPasseur(a);
    const debut = Date.now();
    await panneau.getByRole('button', { name: 'Monter à bord' }).tap();
    // B, à côté du passeur, voit l'invitation et monte au toucher
    await expect(bulle(b.page)).toContainText('Alice part en ferry-boat vers');
    await mesurer(testInfo, 'invitation au ferry vue par B', Date.now() - debut, { seuil: SEUILS.propagation * 2 });
    await expect(boutonBulle(b.page)).toHaveText('Monter à bord');
    await boutonBulle(b.page).tap();
    await traverserEnsemble(a, b, testInfo);
    expect(a.erreurs, 'erreurs console de A').toEqual([]);
    expect(b.erreurs, 'erreurs console de B').toEqual([]);
    await fermer(a, b);
});

test('ferry-boat à deux, #535 : B a le carnet ouvert quand l\'invitation arrive ; il le ferme, puis monte', async ({ browser }, testInfo) => {
    const { a, b } = await ensemble(browser, testInfo, { etape: MARSEILLE, mesures: false });
    await verifierTelephone(b);
    for (const j of [a, b]) await auQuai(j);
    const panneau = await ouvrirPasseur(a);
    await b.page.locator('.wt-hud__bouton[title="Carnet"]').tap(); // pas la carte d'avis « Dans ton carnet » (#685)
    const carnet = b.page.getByRole('dialog');
    await expect(carnet).toBeVisible();
    await panneau.getByRole('button', { name: 'Monter à bord' }).tap();
    // Le bateau attend à quai (A est à bord) ; sous le carnet (page inerte), pas d'invitation chez B
    await expect(bulle(a.page)).toBeVisible();
    await b.page.waitForTimeout(1_000);
    await expect(bulle(b.page), 'pas d\'invitation sous un panneau ouvert').toBeHidden();
    await carnet.locator('.wt-panneau__croix').tap();
    await expect(carnet).toBeHidden();
    // Fermé : l'invitation revient, et le bouton répond au toucher
    await expect(bulle(b.page)).toContainText('Alice part en ferry-boat vers');
    await boutonBulle(b.page).tap();
    await traverserEnsemble(a, b, testInfo);
    expect(a.erreurs, 'erreurs console de A').toEqual([]);
    expect(b.erreurs, 'erreurs console de B').toEqual([]);
    await fermer(a, b);
});

/* ------------------------------------------------------------------------------------------------------------
 * Ligne à plusieurs arrêts, à deux (#555, #662) : tramway à chevaux de Bordeaux et automotrice de Nantes, scènes ouvertes
 * par `?scene=`. Une seule voiture pour l'équipe, jusqu'à l'arrêt choisi par le lanceur.
 * ---------------------------------------------------------------------------------------------------------- */

/**
 * Par scène (src/scenes/<scène>/plan.json) : à côté du conducteur d'un arrêt (`arret`), où l'on va (`vers`), où l'on y
 * descend, et combien d'autres arrêts sont proposés.
 */
const LIGNES = [
    { scene: 'bordeaux', conducteur: 'Le cocher', arret: { x: 5, z: 12, angle: 0.8 }, vers: 'Saint-Michel', descente: { x: 367, z: 642 }, autres: 3 },
    { scene: 'nantes', conducteur: 'Le conducteur', arret: { x: 2.5, z: -3, angle: 0.68 }, vers: 'Bouffay', descente: { x: 353.8, z: -158.7 }, autres: 4 },
];

for (const LIGNE of LIGNES) {
    test(`tramway à deux (${LIGNE.scene}) : A choisit l'arrêt, B (téléphone) monte par le panneau du cocher, tous descendent à l'arrêt de A`, async ({ browser }, testInfo) => {
        const { a, b } = await ensemble(browser, testInfo, { etape: { query: `debug&scene=${LIGNE.scene}` }, mesures: false, niveau: 'Toute la ville' }); // tous les arrêts
        await verifierTelephone(b);
        const capture = async (j, nom) => {
            if (process.env.RECETTE_DIR) await j.page.screenshot({ path: `${process.env.RECETTE_DIR}/worldtrip-tramway-${LIGNE.scene}-${nom}.png` });
        };
        const panneaux = [];
        for (const j of [a, b]) {
            await j.page.waitForFunction(() => window.worldtrip?.jeu?.monde, null, { timeout: 15_000 });
            await j.page.evaluate((arret) => window.worldtrip.jeu.monde.teleporter(arret), LIGNE.arret);
            const action = j.page.locator('.wt-action');
            await expect(action).toHaveAccessibleName(new RegExp(`^Monter · ${LIGNE.conducteur}`), { timeout: 20_000 });
            await action.tap();
            const panneau = j.page.getByRole('dialog');
            await expect(panneau.getByRole('radio')).toHaveCount(LIGNE.autres);
            panneaux.push(panneau);
        }
        await panneaux[0].getByRole('radio', { name: new RegExp(LIGNE.vers) }).check();
        await panneaux[0].getByRole('button', { name: 'Monter', exact: true }).tap();
        // Le panneau ouvert de B suit la voiture de A : l'arrêt est celui de A, il n'y a plus rien à choisir
        await expect(panneaux[1]).toContainText('La voiture de Alice attend à l’arrêt');
        await expect(panneaux[1]).toContainText(`vers ${LIGNE.vers}`);
        await expect(panneaux[1].getByRole('radio').first()).toBeHidden();
        await panneaux[1].getByRole('button', { name: 'Monter', exact: true }).tap();
        await expect(bulle(b.page)).toContainText('Départ dans');
        await expect(bulle(a.page)).toContainText('2 à bord');
        await boutonBulle(a.page).tap(); // « Partir »
        await expect(bulle(b.page)).toContainText(`Vers ${LIGNE.vers}`);
        await expect(boutonBulle(b.page), 'seul le lanceur passe le trajet').toBeHidden();
        await expect(bulle(a.page)).toContainText(`Vers ${LIGNE.vers}`);
        await expect(a.page.getByRole('button', { name: /^Descendre à/ }), 'à plusieurs, pas de descente en route').toBeHidden();
        // Chacun à bord de la même voiture (positions lues à quelques dixièmes de seconde d'écart), qui a quitté l'arrêt
        await a.page.waitForTimeout(4_000);
        const [pa, pb] = await Promise.all([position(a), position(b)]);
        expect(Math.hypot(pa.x - pb.x, pa.z - pb.z), 'même voiture').toBeLessThan(10);
        expect(Math.hypot(pa.x - LIGNE.arret.x, pa.z - LIGNE.arret.z), 'la voiture avance').toBeGreaterThan(5);
        for (const j of [a, b]) await capture(j, `route-${j.pseudo}`);
        await boutonBulle(a.page).tap(); // « Passer »
        for (const j of [a, b]) {
            await expect.poll(() => position(j).then((p) => Math.hypot(p.x - LIGNE.descente.x, p.z - LIGNE.descente.z)), { message: `${j.pseudo} descendu à ${LIGNE.vers}`, timeout: 15_000 }).toBeLessThan(8);
            await expect(bulle(j.page)).toBeHidden();
            await capture(j, `arrivee-${j.pseudo}`);
        }
        expect(a.erreurs, 'erreurs console de A').toEqual([]);
        expect(b.erreurs, 'erreurs console de B').toEqual([]);
        await fermer(a, b);
    });
}

/** Interactif WorldTrip (manifeste public/interactifs/321b5d33-…/navinum.json). */
const WORLDTRIP = '321b5d33-b5da-446b-9b93-089f113df25a';

for (const [chemin, entrer591] of [
    ['par le code, depuis une autre ville', async (b, code, a) => {
        await lancerEtape(b, ETAPE, { parcours: 'Marseille vers 1880' });
        const pages = chargements(b);
        await rejoindreParCode(b, code, a);
        expect(pages.adresses, 'page conduite une seule fois').toHaveLength(1);
    }],
    ['par le lien, sans lancement', (b, code, a) => rejoindreParLien(b, WORLDTRIP, code, a)],
]) {
    test(`partie d'une autre étape (#591), ${chemin} : même ville pour les deux`, async ({ browser }) => {
        const a = await creerJoueur(browser, 'Alice');
        const b = await creerJoueur(browser, 'Bruno', { largeur: 375, hauteur: 812 });
        await lancerEtape(a, ETAPE, { parcours: 'Bordeaux vers 1880' });
        const code = await creerPartie(a);
        await entrer591(b, code, a);
        await a.page.getByRole('button', { name: 'Lancer la partie' }).click();
        await lireTutoriels(a, b);
        for (const j of [a, b]) {
            await expect(j.page.getByText(/Bordeaux vers 1880/).first(), `ville de ${j.pseudo}`).toBeVisible({ timeout: 30_000 });
            await expect(j.page.getByText(/Marseille vers 1880/)).toHaveCount(0);
            await entrer(j);
        }
        await vusDansLaScene(a, b);
        for (const j of [a, b]) expect(j.erreurs.filter((e) => !/409/.test(e)), `console de ${j.pseudo}`).toEqual([]);
        await fermer(a, b);
    });
}

/* ------------------------------------------------------------------------------------------------------------
 * Rejouer avec d'autres (#503) : le marché, un voyage d'une seule mission. Les voyageurs sont posés près de chaque point par
 * `?debug` ; tout le reste passe par l'interface.
 * ---------------------------------------------------------------------------------------------------------- */

const MARCHE = { parcours: 'Le marché méditerranéen', query: 'debug&tutoriel=non' };

/** Pose le voyageur près du point `id` et touche le bouton d'action ; rend le panneau ouvert. */
async function allerVoir({ page }, id) {
    await page.waitForFunction(() => window.worldtrip?.jeu?.monde, null, { timeout: 15_000 });
    const pose = await page.evaluate((point) => {
        const { jeu } = window.worldtrip;
        const p = jeu.voyage[jeu.destination].points.find((q) => q.id === point);
        return jeu.monde.teleporterPres({ x: p.x, z: p.z, angle: p.angle ?? 0 });
    }, id);
    expect(pose, `place libre près de ${id}`).toBe(true);
    const action = page.locator('.wt-action');
    await expect(action).toBeVisible();
    await action.click();
    return page.getByRole('dialog');
}

/** Rosa confie sa mission à `joueur`, qui l'accepte ; `equipe` : tous ceux qui voient la mission commencer. */
async function accepter(joueur, equipe = [joueur]) {
    await (await allerVoir(joueur, 'etal-poissons')).getByRole('button', { name: /^(Accepter|Lancer)/ }).click();
    for (const j of equipe) await expect.poll(() => j.page.evaluate(() => window.worldtrip.jeu.missions.enCours?.id), { message: `mission en cours chez ${j.pseudo}` }).toBe('etal-de-rosa');
}

/** Contenu qui vient de changer dans un volet (#712) : les touchers y comptent après une demi-seconde. */
const lire = (page) => page.waitForTimeout(600);

/** Les trois étapes de la mission de Rosa, jusqu'à « Mission réussie », en deux conversations (#712) ; `amphore` : à ramasser d'abord. */
async function finirMission(joueur, { amphore = true } = {}) {
    if (amphore) await (await allerVoir(joueur, 'pres-fontaine')).getByRole('button', { name: 'Mettre dans le carnet' }).click();
    const { page } = joueur;
    const conversation = async (point, touches) => {
        const panneau = await allerVoir(joueur, point);
        for (const nom of touches) {
            await expect(panneau.getByRole('button', { name: nom })).toBeVisible();
            await lire(page);
            await panneau.getByRole('button', { name: nom }).click();
        }
    };
    // La fiche des citrons suit la question ; la croix les laisse sur l'étal
    await conversation('devant-citrons', [/Il n'y gèle presque jamais/, 'Voir l’objet', 'Fermer']);
    await conversation('etal-poissons', [/Sur de la glace pilée/, 'Continuer', /amphore/, 'Terminer la mission']);
    await expect(joueur.page.getByRole('heading', { name: 'Mission réussie' })).toBeVisible();
    await lire(page);
}

const continuerLeVoyage = (j) => j.page.getByRole('button', { name: 'Continuer le voyage' }).click();
const voyageTermine = (page) => page.getByRole('dialog', { name: 'Voyage terminé' });
const xpGagnes = (page) => page.locator('.wt-reussite__xp');

test('#503 : voyage fini seul, puis deux parties de suite dans la même page ; la mission se refait à deux', async ({ browser }) => {
    const a = await creerJoueur(browser, 'Alice', { largeur: 375, hauteur: 812 });
    const b = await creerJoueur(browser, 'Bruno', { largeur: 375, hauteur: 812 });
    await Promise.all([lancerEtape(a, ETAPE, MARCHE), lancerEtape(b, ETAPE, MARCHE)]);
    await a.page.getByRole('button', { name: /Jouer seul/ }).click();
    await entrer(a);
    await accepter(a);
    await finirMission(a);
    await expect(voyageTermine(a.page), 'après la réussite, pas par-dessus').toHaveCount(0);
    await continuerLeVoyage(a);
    await expect(voyageTermine(a.page)).toContainText('la mission est réussie');
    await expect(panneauRejouer(a.page)).toBeVisible();
    await rienDeCoupe(a.page);
    await capture(a.page, 'worldtrip-fin');
    // La visite continue ; le menu ramène au panneau
    await a.page.getByRole('button', { name: 'Continuer la visite' }).click();
    await a.page.getByRole('button', { name: 'Menu' }).click();
    await a.page.getByRole('button', { name: 'Rejouer avec d’autres' }).click();
    // Code inconnu : la saisie reste, avec le message
    await a.page.getByRole('button', { name: 'Rejoindre avec un code' }).click();
    await a.page.getByRole('textbox', { name: 'Code de la partie' }).fill('ZZZZ');
    await a.page.getByRole('button', { name: /^Rejoindre$/ }).click();
    await expect(voyageTermine(a.page)).toContainText('Aucune partie en attente avec ce code');
    await rienDeCoupe(a.page);
    await capture(a.page, 'worldtrip-fin-code');
    await a.page.getByRole('button', { name: 'Retour', exact: true }).click();

    // Première partie : créée par A, la mission déjà réussie seul se refait et rapporte aux deux
    await rejouerADeux(a, b);
    for (const j of [a, b]) await entrer(j);
    await vusDansLaScene(a, b);
    await accepter(a, [a, b]);
    await finirMission(a, { amphore: false });
    for (const j of [a, b]) await expect(xpGagnes(j.page), `XP de ${j.pseudo}`).toBeVisible();
    await capture(a.page, 'worldtrip-mission-refaite');
    for (const j of [a, b]) await continuerLeVoyage(j);
    await expect(voyageTermine(a.page), 'à deux : pas de panneau').toHaveCount(0);
    expect(await a.page.evaluate(() => window.worldtrip.jeu.marques.offres.size), 'mission faite par l’équipe').toBe(0);

    // Seconde partie, sans recharger : créée par B, A y entre avec le code depuis le panneau
    for (const j of [a, b]) {
        await j.page.getByRole('button', { name: 'Menu' }).click();
        await j.page.getByRole('button', { name: 'Quitter le groupe' }).click();
        await j.page.getByRole('dialog', { name: 'Voyage à plusieurs' }).getByRole('button', { name: 'Fermer' }).click();
        await j.page.getByRole('button', { name: 'Menu' }).click();
        await j.page.getByRole('button', { name: 'Rejouer avec d’autres' }).click();
    }
    const code = await creerPartie(b);
    await a.page.getByRole('button', { name: 'Rejoindre avec un code' }).click();
    await a.page.getByRole('textbox', { name: 'Code de la partie' }).fill(code);
    await a.page.getByRole('button', { name: /^Rejoindre$/ }).click();
    await expect(a.page.getByText(/Tu es dans la partie/i)).toBeVisible();
    await b.page.getByRole('button', { name: 'Lancer la partie' }).click();
    for (const j of [b, a]) await entrer(j);
    await vusDansLaScene(a, b);
    await accepter(b, [a, b]);
    await finirMission(a, { amphore: false });
    for (const j of [a, b]) await expect(xpGagnes(j.page), `XP de ${j.pseudo}, seconde partie`).toBeVisible();
    for (const j of [a, b]) expect(j.erreurs.filter((e) => !/404/.test(e)), `console de ${j.pseudo}`).toEqual([]); // 404 : le code inconnu
    await fermer(a, b);
});

test('#503 : lien d\'une partie ouverte sans être connu du jeu : connexion par le portail, puis entrée dans la partie', async ({ browser }) => {
    const malo = await creerJoueur(browser, 'Malo', { compte: true });
    const nour = await creerJoueur(browser, 'Nour', { compte: true, portail: true, largeur: 375, hauteur: 812 });
    await lancerEtape(malo, ETAPE, MARCHE);
    await creerPartie(malo);
    await malo.page.getByRole('switch', { name: 'Partie ouverte' }).click();
    await expect(malo.page.getByText(/Affichée dans le portail/)).toBeVisible();
    const reponse = await nour.context.request.get(`${NAVINUM_URL}/api/portail/parties-ouvertes`, { headers: { Authorization: `Bearer ${nour.token}` } });
    const { id } = (await reponse.json()).parties.find((p) => p.hote.pseudo === 'Malo');
    const pages = chargements(nour);
    await nour.page.goto(`${INTERACTIFS_URL}/interactifs/${WORLDTRIP}/?nvouverte=${id}`);
    await expect(nour.page.getByText(/Tu es dans la partie/i)).toBeVisible({ timeout: 30_000 });
    expect(pages.adresses.some((u) => u.startsWith(NAVINUM_URL)), 'passage par la connexion du portail').toBe(true);
    expect(nour.page.url(), 'demande retirée de l\'adresse').not.toContain('nvouverte');
    await expect(malo.page.getByText('Nour', { exact: true }).first()).toBeVisible();
    await capture(nour.page, 'worldtrip-ouverte');
    await fermer(malo, nour);
});

test('#677 : visiteur sans compte, un pseudo à la première mission ; tout est retrouvé au rechargement', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 375, height: 812 }, hasTouch: true, locale: 'fr-FR' });
    const page = await context.newPage();
    const catalogue = await (await context.request.get(`${NAVINUM_URL}/api/portail/catalogue`)).json();
    const etape = catalogue.expositions.flatMap((e) => e.parcours).find((p) => p.libelle === 'Bordeaux vers 1880').etapes[0];
    const { url } = await (await context.request.post(`${NAVINUM_URL}/api/portail/etapes/${etape.id}/lancer`)).json();
    await page.goto(`${url}${url.includes('?') ? '&' : '?'}debug&tutoriel=non&niveau=decouverte`);
    await entrer({ page });
    // Devant Jules, sans marcher jusqu'à lui
    await page.evaluate(() => {
        const { jeu } = window.worldtrip;
        jeu.monde.teleporterPres(jeu.voyage[0].points.find((p) => p.donnees?.nom === 'Jules'));
    });
    const accepter = async () => {
        await page.getByRole('button', { name: /^Parler/ }).click();
        await page.getByRole('button', { name: 'Accepter' }).click();
    };
    const panneau = page.getByRole('dialog', { name: 'Choisis un pseudo' });
    await accepter();
    await panneau.getByRole('button', { name: 'Fermer' }).click();
    await expect(enScene(page)).toBeVisible(); // la promenade continue
    await accepter(); // et il revient
    await panneau.getByLabel('Ton pseudo').fill('Léa');
    await lire(page);
    await panneau.getByRole('button', { name: 'Jouer' }).click();
    const enCours = () => page.evaluate(() => [window.worldtrip?.jeu.joueur?.pseudo, window.worldtrip?.jeu.missions.enCours?.id]);
    await expect.poll(enCours).toEqual(['Léa', 'premier-tramway-decouverte']);
    await page.reload();
    await entrer({ page });
    expect(await enCours()).toEqual(['Léa', 'premier-tramway-decouverte']);
    await context.close();
});

test('#790 : mission en cours à Bordeaux, code faux puis partie de Marseille lancée entre-temps ; il lit le refus et revient à sa mission', async ({ browser }) => {
    const a = await creerJoueur(browser, 'Alice');
    const b = await creerJoueur(browser, 'Bruno', { largeur: 375, hauteur: 812 });
    const { page } = b;
    await Promise.all([
        lancerEtape(a, ETAPE, { parcours: 'Marseille vers 1880', query: 'tutoriel=non' }),
        lancerEtape(b, ETAPE, { parcours: 'Bordeaux vers 1880', query: 'debug&tutoriel=non&niveau=decouverte' }),
    ]);
    const code = await creerPartie(a);
    await page.getByRole('button', { name: /Jouer seul/ }).click();
    await entrer(b);
    await page.evaluate(() => {
        const { jeu } = window.worldtrip;
        jeu.monde.teleporterPres(jeu.voyage[0].points.find((p) => p.donnees?.nom === 'Jules'));
    });
    await page.getByRole('button', { name: /^Parler/ }).click();
    await page.getByRole('button', { name: 'Accepter' }).click();
    const enCours = () => page.evaluate(() => window.worldtrip?.jeu.missions.enCours?.id);
    await expect.poll(enCours).toBe('premier-tramway-decouverte');
    await page.reload();
    await page.getByRole('button', { name: 'Nouvelle partie' }).click();
    await page.getByRole('button', { name: /^Jouer à plusieurs/ }).click();

    // Code faux : le suivant se tape tout de suite, « effacer » retire le dernier caractère, un code collé remplace le tout
    await page.getByRole('button', { name: /Rejoindre une partie/ }).click();
    const champ = page.getByRole('textbox');
    const cases = page.locator('.nv-entree__case');
    const montre = (texte) => expect.poll(async () => (await cases.allInnerTexts()).join('')).toBe(texte);
    const rejoindre = page.getByRole('button', { name: /^Rejoindre$/ });
    const refuser = async () => {
        await rejoindre.click();
        await expect(page.getByText(/Aucune partie en attente/)).toBeVisible();
        await expect(champ, 'prêt à saisir').toBeFocused();
    };
    await page.keyboard.type('zzzzkk');
    await montre('ZZZZ');
    await refuser();
    await capture(page, 'worldtrip-code-refuse');
    await page.keyboard.type('y');
    await montre('Y');
    await page.keyboard.type('yyy');
    await refuser();
    await champ.click({ position: { x: 4, y: 10 } });
    await page.keyboard.press('Backspace');
    await montre('YYY');
    await page.keyboard.type('y');
    await refuser();
    await page.keyboard.insertText(` ${code.toLowerCase().replace(/^(..)/, '$1-')} `); // collé, avec un tiret et des espaces
    await montre(code);

    // Alice lance pendant que la page de Bruno change de ville
    let entrees = 0;
    await page.route(/\/api\/session\/code\/[^/]+\/join/, async (route) => {
        entrees += 1;
        if (entrees === 2) {
            await a.page.getByRole('button', { name: 'Lancer la partie' }).click();
            await expect(a.page.locator('.wt-chargement')).toBeVisible();
        }
        await route.continue();
    });
    const pages = chargements(b);
    await rejoindre.click();
    const revenir = page.getByRole('button', { name: 'Revenir à ta partie' });
    await expect(revenir).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('.nv-entree__erreur')).not.toBeEmpty();
    await page.waitForTimeout(1_500); // la page ne repart pas d'elle-même
    expect(pages.adresses).toHaveLength(1);
    for (const vu of [revenir, page.locator('.nv-entree__erreur')]) await rienDeCoupe(page, vu);
    await capture(page, 'worldtrip-revenir');

    await revenir.click();
    await lireTutoriel(page); // l'adresse reçue pour l'étape n'a pas les paramètres d'essai (`debug`, `tutoriel=non`)
    await expect(page.getByRole('heading', { name: 'Bordeaux vers 1880' }).first()).toBeVisible();
    await page.getByRole('button', { name: 'Continuer' }).click({ timeout: 30_000 });
    await expect(enScene(page)).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('Le premier tramway').first(), 'la mission continue').toBeVisible();
    await capture(page, 'worldtrip-revenu');
    expect(pages.adresses, 'une page à l’aller, une au retour').toHaveLength(2);
    await fermer(a, b);
});

/* ------------------------------------------------------------------------------------------------------------
 * Objets par partie (#840), à Bordeaux, sur téléphone : Alice a déjà trouvé seule le billet de la mission et un fagot, et vu les Quinconces ;
 * Bruno découvre la ville.
 * ---------------------------------------------------------------------------------------------------------- */

const BORDEAUX = { parcours: 'Bordeaux vers 1880', query: 'debug&tutoriel=non' };
const [BILLET, FAGOT, PLAN] = ['arret-de-la-bourse', 'quai-du-merrain', 'devant-la-douane'];

/** Ce que le jeu sait des objets : dans la scène, au compteur, carnet personnel, objets écrits pour l'équipe. */
const objetsDe = ({ page }) => page.evaluate(async () => {
    const { jeu } = window.worldtrip;
    const court = (cles) => (cles ?? []).map((c) => c.split('/').at(-1)).sort();
    return {
        compteur: document.querySelector('.wt-score__compteur--objets').textContent.trim(),
        carnet: court(jeu.carnet.objets), recus: court(jeu.carnet.recus),
        partie: court(jeu.carnetPartie?.objets), partieRecus: court(jeu.carnetPartie?.recus),
        vus: court(jeu.carnetPartie?.decouverts),
    };
});

test('#840 : à deux, les objets et les monuments trouvés seul sont à retrouver ; rechargement, puis retour au jeu seul', async ({ browser }) => {
    const a = await creerJoueur(browser, 'Alice', { largeur: 375, hauteur: 812 });
    const b = await creerJoueur(browser, 'Bruno', { largeur: 375, hauteur: 812 });
    const etat = {
        version: 7, options: {}, villes: { bordeaux: {
            destination: 0, missions: { reussies: [], enCours: null }, niveau: 'decouverte',
            carnet: { lieux: ['0/bordeaux'], objets: [BILLET, FAGOT].map((o) => `0/bordeaux/${o}`), decouverts: [2 ** 30 - 1] },
        } },
    };
    const ecrite = await a.context.request.put(`${NAVINUM_URL}/api/visiteur/moi/memoire/${WORLDTRIP}`, { headers: { Authorization: `Bearer ${a.token}` }, data: { etat } });
    expect(ecrite.ok()).toBeTruthy();
    // Mouvements réduits : pas de tour de drone à l'arrivée, qui cache les commandes (long en rendu logiciel)
    for (const j of [a, b]) await j.page.emulateMedia({ reducedMotion: 'reduce' });
    await Promise.all([a, b].map((j) => lancerEtape(j, ETAPE, BORDEAUX)));
    await rejoindreParCode(b, await creerPartie(a), a);
    await a.page.getByRole('button', { name: 'Lancer la partie' }).click();
    for (const j of [a, b]) await entrer(j);
    await vusDansLaScene(a, b);

    await a.page.waitForTimeout(3_000); // première image de la scène, pour la capture

    // Départ : rien au compteur, rien pour l'équipe ; le carnet personnel est entier
    const depart = await objetsDe(a);
    expect(depart).toMatchObject({ carnet: [BILLET, FAGOT], partie: [], partieRecus: [] });
    expect(depart.compteur).toMatch(/^0/);
    expect((await objetsDe(b)).recus).toEqual([]);
    await capture(a.page, '1-depart-alice');

    // La mission demande le billet, qu'Alice avait déjà trouvé seule
    await (await allerVoir(a, 'quinconces')).getByRole('button', { name: /^(Accepter|Lancer)/ }).click();
    for (const j of [a, b]) await expect.poll(() => j.page.evaluate(() => window.worldtrip.jeu.marques.recherche?.lieu?.id), { message: `billet à chercher chez ${j.pseudo}` }).toBe(BILLET);
    await lire(a.page);
    await capture(a.page, '2-billet-a-chercher');

    // En se promenant, puis pour la mission : l'un reste à Alice, l'autre va à l'équipe
    await (await allerVoir(a, PLAN)).getByRole('button', { name: 'Mettre dans le carnet' }).click();
    const fiche = await allerVoir(a, BILLET);
    await expect(fiche.getByRole('button', { name: 'Mettre dans le carnet' })).toBeVisible();
    await expect(fiche.getByText(/déjà dans ton carnet/)).toHaveCount(0);
    await lire(a.page);
    await capture(a.page, '3-fiche-du-billet');
    await fiche.getByRole('button', { name: 'Mettre dans le carnet' }).click();
    await expect.poll(async () => (await objetsDe(b)).partieRecus, { message: 'billet reçu par Bruno' }).toEqual([BILLET]);
    expect(await objetsDe(b)).toMatchObject({ carnet: [], recus: [BILLET] });
    expect((await objetsDe(a)).partie).toEqual([BILLET, PLAN]);
    await expect(a.page.getByText(/tu l’as trouvé avant les autres/).first()).toBeAttached();
    await capture(a.page, '4-billet-ramasse');
    const fermee = await allerVoir(b, BILLET);
    await expect(fermee.getByText('C’est déjà dans ton carnet : Alice l’a trouvé.')).toBeVisible();
    await lire(b.page);
    await capture(b.page, '5-fiche-chez-bruno');
    await fermee.getByRole('button', { name: 'Fermer' }).click();

    // Page rechargée : la partie est retrouvée, l'objet de la promenade aussi ; le fagot reste à trouver
    await a.page.reload();
    await entrer(a);
    expect(await objetsDe(a)).toMatchObject({ partie: [BILLET, PLAN], carnet: [BILLET, PLAN, FAGOT] });
    expect((await objetsDe(a)).compteur).toMatch(/^2/);
    await a.page.locator('.wt-score__compteur--objets').click();
    await expect(a.page.getByText('Trouvé par toi')).toBeVisible();
    await lire(a.page);
    await capture(a.page, '6-carnet-apres-rechargement');
    await a.page.getByRole('dialog').getByRole('button', { name: 'Fermer' }).click();

    // Billet rapporté : les colonnes, qu'Alice connaît déjà, sont à voir pendant la partie
    const jules = await allerVoir(a, 'quinconces');
    await jules.getByRole('button', { name: /billet de tramway/ }).click();
    await expect.poll(() => a.page.evaluate(() => window.worldtrip.jeu.missions.enCours?.etape), { message: 'billet accepté' }).toBe(1);
    await lire(a.page);
    await jules.getByRole('button', { name: 'Fermer' }).click();
    const aVoir = (j) => j.page.evaluate(() => window.worldtrip.jeu.marques.voir?.id ?? null);
    for (const j of [a, b]) expect(await aVoir(j), `à voir pour ${j.pseudo}`).toBe('quinconces');
    expect((await objetsDe(a)).vus).not.toContain('quinconces');
    await capture(a.page, '7-colonnes-a-voir');
    await a.page.evaluate(() => {
        const { jeu } = window.worldtrip;
        const { x, z } = jeu.carte.lieux.find((l) => l.id === 'quinconces');
        jeu.monde.teleporterPres({ x, z, angle: 0 });
    });
    for (const j of [a, b]) await expect.poll(() => aVoir(j), { message: `colonnes vues, pour ${j.pseudo}` }).toBeNull();

    // Le fagot, trouvé seule, est dans la scène de la partie
    await (await allerVoir(a, FAGOT)).getByRole('button', { name: 'Fermer' }).click();

    // Seule de nouveau : tout son carnet, et le fagot a quitté la scène
    await a.page.getByRole('button', { name: 'Menu' }).click();
    await a.page.getByRole('button', { name: 'Quitter le groupe' }).click();
    await a.page.getByRole('dialog', { name: 'Voyage à plusieurs' }).getByRole('button', { name: 'Fermer' }).click();
    expect((await objetsDe(a)).compteur).toMatch(/^3/);
    await expect(a.page.locator('.wt-action')).toBeHidden();
    await capture(a.page, '8-retour-au-jeu-seul');
    for (const j of [a, b]) expect(j.erreurs, `console de ${j.pseudo}`).toEqual([]);
    await fermer(a, b);
});

/* ------------------------------------------------------------------------------------------------------------
 * Revenir en partie (#842), sur téléphone : Bruno ferme sa page pendant qu'Alice joue encore.
 * ---------------------------------------------------------------------------------------------------------- */

/** Ferme la page du joueur et rouvre le jeu dans le même navigateur ; `il` : ms écoulées depuis son départ, vues de l'appareil. */
async function rouvrir(joueur, { query = '', il = 0 } = {}) {
    const adresse = new URL(joueur.page.url());
    for (const [cle, valeur] of new URLSearchParams(query)) adresse.searchParams.set(cle, valeur);
    await joueur.page.close({ runBeforeUnload: true });
    await expect.poll(() => joueur.context.pages().length).toBe(0);
    joueur.page = await joueur.context.newPage();
    await joueur.page.emulateMedia({ reducedMotion: 'reduce' });
    joueur.page.on('pageerror', (e) => joueur.erreurs.push(String(e)));
    if (il) {
        await joueur.page.addInitScript((ms) => {
            const gardee = JSON.parse(localStorage.getItem('navinum.partie') ?? 'null');
            if (!gardee || sessionStorage.getItem('vieillie')) return;
            sessionStorage.setItem('vieillie', '1');
            localStorage.setItem('navinum.partie', JSON.stringify({ ...gardee, vu: Date.now() - ms, parti: Date.now() - ms }));
        }, il);
    }
    await joueur.page.goto(adresse.toString());
}

test('#842 : page fermée puis rouverte, le menu dit comment revenir ; « Nouvelle partie » prévient qu\'un coéquipier joue encore', async ({ browser }) => {
    const a = await creerJoueur(browser, 'Alice', { largeur: 375, hauteur: 812 });
    const b = await creerJoueur(browser, 'Bruno', { largeur: 375, hauteur: 812 });
    for (const j of [a, b]) {
        await j.page.emulateMedia({ reducedMotion: 'reduce' });
        await lancerEtape(j, ETAPE, sansTutoriel({}));
    }
    const code = await creerPartie(a);
    await rejoindreParCode(b, code, a);
    await a.page.getByRole('button', { name: 'Lancer la partie' }).click();
    for (const j of [a, b]) await entrer(j);

    // Le menu donne le code et la façon de revenir
    await b.page.getByRole('button', { name: 'Menu' }).click();
    const phrase = b.page.getByText(`Partie ${code}. Tu dois t’arrêter ? Rouvre le jeu sur le même appareil : ta place est gardée 2 heures tant qu’un coéquipier joue.`);
    await expect(phrase).toBeInViewport();
    await capture(b.page, '1-menu');

    // Page fermée, rouverte aussitôt : retour en silence
    await rouvrir(b);
    await entrer(b);
    await expect(b.page.getByText('Alice', { exact: true }).first()).toBeVisible();
    await capture(b.page, '2-rouverte-aussitot');

    // Une heure après : « Une partie t'attend », et « Reprendre » ramène dans l'équipe
    await rouvrir(b, { il: 3600_000 });
    await expect(b.page.getByRole('heading', { name: 'Une partie t\'attend' })).toBeVisible({ timeout: 30_000 });
    await capture(b.page, '3-une-heure-apres');
    await b.page.getByRole('button', { name: /^Reprendre/ }).click();
    await entrer(b);

    // « Nouvelle partie » du portail : prévenu, rien n'est quitté tant qu'il n'a pas choisi
    await rouvrir(b, { query: 'nvnouvelle=1' });
    const prevenu = () => b.page.getByText('Alice joue encore dans ta partie. Si tu en commences une autre, tu quittes l\'équipe.');
    await expect(prevenu()).toBeVisible({ timeout: 30_000 });
    await capture(b.page, '4-nouvelle-partie-prevenu');
    await b.page.getByRole('button', { name: /^Reprendre/ }).click();
    await entrer(b);
    await expect(b.page.getByText('Alice', { exact: true }).first()).toBeVisible();

    // Et depuis « Une partie t'attend » : prévenu d'abord, puis il quitte l'équipe
    await rouvrir(b, { il: 3600_000 });
    const nouvelle = b.page.getByRole('button', { name: /^Nouvelle partie/ });
    await nouvelle.click();
    await expect(prevenu()).toBeVisible();
    await nouvelle.click();
    await expect(b.page.getByRole('button', { name: /Créer une partie/ })).toBeVisible();
    await capture(b.page, '5-equipe-quittee');
    expect([...a.erreurs, ...b.erreurs]).toEqual([]);
    await fermer(a, b);
});
