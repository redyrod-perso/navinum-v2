/**
 * Helpers des parties automatiques (#456) : joueurs invités dans des navigateurs séparés, entrée en partie par le code
 * ou par le lien, veille simulée, réseau et processeur ralentis, mesures. Génériques : rien de propre à un jeu ici
 * (les écrans d'entrée en partie sont ceux du module commun de la librairie, #426).
 */
import { expect } from '@playwright/test';
import { NAVINUM_URL, INTERACTIFS_URL } from './adresses.js';

/** Navigateurs des joueurs encore ouverts : fermés après chaque partie, même en échec ({@link fermerTout}). */
const ouverts = new Set();

/** Paramètre du lien d'invitation (librairie, `PARAM_INVITATION`). */
const PARAM_INVITATION = 'nvgroupe';

/**
 * Un joueur : son propre contexte de navigateur (aucun état partagé avec les autres), un invité créé par l'API, remis
 * au jeu comme le ferait le portail (joueur conservé par la librairie sur le domaine des interactifs).
 *
 * @param {import('@playwright/test').Browser} browser
 * @param {string} pseudo
 * @param {{ largeur?: number, hauteur?: number, compte?: boolean, portail?: boolean }} [options] - Téléphone en portrait
 *        par défaut ; `compte` : l'invité crée un compte et se montre aux autres visiteurs (parties ouvertes, #499) ;
 *        `portail` : connecté sur le portail seulement, inconnu du jeu tant qu'il n'est pas passé par la connexion (#503)
 */
export async function creerJoueur(browser, pseudo, { largeur = 390, hauteur = 844, compte = false, portail = false } = {}) {
    const context = await browser.newContext({ viewport: { width: largeur, height: hauteur }, hasTouch: true, locale: 'fr-FR' });
    ouverts.add(context);
    context.on('close', () => ouverts.delete(context));
    const reponse = await context.request.post(`${NAVINUM_URL}/api/visiteur/invite`, { data: { pseudo } });
    expect(reponse.ok(), `invité ${pseudo} : ${reponse.status()}`).toBeTruthy();
    const invite = await reponse.json();
    if (compte) Object.assign(invite, await devenirCompte(context, pseudo, invite.token));
    const conserve = { ...invite.visiteur, pseudo, token: invite.token, expiresAt: invite.expiresAt, appareil: invite.appareil };
    const hote = new URL(portail ? NAVINUM_URL : INTERACTIFS_URL).hostname;
    await context.addInitScript(({ hote, joueur }) => {
        if (location.hostname === hote && !localStorage.getItem('navinum.visiteur')) {
            localStorage.setItem('navinum.visiteur', JSON.stringify(joueur));
        }
    }, { hote, joueur: conserve });
    const page = await context.newPage();
    const joueur = { pseudo, context, page, token: invite.token, session: conserve, erreurs: [], horsLigne: false };
    page.on('console', (m) => {
        // Erreurs pendant une coupure réseau voulue : attendues, pas comptées
        if (m.type() === 'error' && !joueur.horsLigne) joueur.erreurs.push(m.text());
    });
    page.on('pageerror', (e) => joueur.erreurs.push(String(e)));
    return joueur;
}

/** L'invité crée un compte (adresse de test, jamais réelle) et coche « Me montrer aux autres » ; rend sa session. */
async function devenirCompte(context, pseudo, token) {
    const inscription = await context.request.post(`${NAVINUM_URL}/api/visiteur/inscription`, {
        headers: { Authorization: `Bearer ${token}` },
        data: { email: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}@parties.test`, motDePasse: `Partie-${Math.random().toString(36).slice(2)}-9`, pseudo, conditionsAcceptees: true },
    });
    expect(inscription.status(), `compte ${pseudo}`).toBe(201);
    const session = await inscription.json();
    const profil = await context.request.patch(`${NAVINUM_URL}/api/visiteur/moi/profil`, { headers: { Authorization: `Bearer ${session.token}` }, data: { montrerAuxAutres: true } });
    expect(profil.ok(), `profil de ${pseudo} : ${profil.status()}`).toBeTruthy();
    return session;
}

/** Ouvre l'interactif ; rend le temps (ms) jusqu'au premier écran utile (`pret`, un localisateur de la page). */
export async function ouvrir(joueur, interactif, { query = '', pret } = {}) {
    const debut = Date.now();
    await joueur.page.goto(`${INTERACTIFS_URL}/interactifs/${interactif}/${query}`);
    await expect(pret ? pret(joueur.page) : ecranEntree(joueur.page)).toBeVisible({ timeout: 30_000 });
    return Date.now() - debut;
}

/**
 * Lance une étape du portail pour ce joueur, comme le bouton « Jouer » du portail (configuration de l'étape, jeton
 * `?nv=`) ; rend le temps (ms) jusqu'au premier écran utile. `titre` : titre de l'étape dans le catalogue (jeu de
 * données `parties-test` pour les configurations courtes) ; `parcours` : libellé du parcours, quand plusieurs
 * parcours ont une étape de ce titre ; `query` : paramètres ajoutés à l'adresse du jeu (ex. `debug`).
 */
export async function lancerEtape(joueur, titre, { pret, parcours = null, query = '' } = {}) {
    const catalogue = await (await joueur.context.request.get(`${NAVINUM_URL}/api/portail/catalogue`)).json();
    const etape = catalogue.expositions.flatMap((e) => e.parcours).filter((p) => parcours === null || p.libelle === parcours)
        .flatMap((p) => p.etapes).find((e) => e.titre === titre);
    expect(etape, `étape « ${titre} »${parcours ? ` du parcours « ${parcours} »` : ''} (jeu de données chargé ?)`).toBeTruthy();
    const reponse = await joueur.context.request.post(`${NAVINUM_URL}/api/portail/etapes/${etape.id}/lancer`, { headers: { Authorization: `Bearer ${joueur.token}` } });
    expect(reponse.status(), `lancement de « ${titre} »`).toBe(201);
    const { url } = await reponse.json();
    const adresse = new URL(url);
    for (const [cle, valeur] of new URLSearchParams(query)) adresse.searchParams.append(cle, valeur);
    const debut = Date.now();
    await joueur.page.goto(adresse.toString());
    await expect(pret ? pret(joueur.page) : ecranEntree(joueur.page)).toBeVisible({ timeout: 30_000 });
    return Date.now() - debut;
}

/** Écran de choix du module commun d'entrée en partie (« Créer une partie »). */
export const ecranEntree = (page) => page.getByRole('button', { name: /Créer une partie/ });

/** A crée la partie : rend son code (4 caractères). */
export async function creerPartie(joueur) {
    await ecranEntree(joueur.page).click();
    await expect(joueur.page.getByText(/code de la partie/i)).toBeVisible();
    const texte = await joueur.page.locator('body').innerText();
    const code = (texte.match(/code de la partie\s+([A-Z0-9]{4})/i) || [])[1];
    expect(code, 'code de la partie affiché').toMatch(/^[A-Z0-9]{4}$/);
    return code;
}

/** Panneau commun « Rejouer avec d'autres » (#499), à la fin d'une partie jouée seul (#503). */
export const panneauRejouer = (page) => page.locator('.nv-rejouer').filter({ has: page.getByRole('heading', { name: 'Rejouer avec d\'autres' }) });

/**
 * De l'écran de fin d'une partie jouée seul à une partie à deux (#503) : « Créer une partie » du panneau mène à la salle
 * d'attente, `autre` y entre par le code, `seul` lance. `autre` est déjà sur l'écran d'entrée du jeu.
 */
export async function rejouerADeux(seul, autre) {
    await expect(panneauRejouer(seul.page)).toBeVisible({ timeout: 60_000 });
    const code = await creerPartie(seul);
    await expect(panneauRejouer(seul.page)).toHaveCount(0);
    await rejoindreParCode(autre, code, seul);
    await seul.page.getByRole('button', { name: 'Lancer la partie' }).click();
}

/** Capture de recette, hors dépôt (`RECETTE_DIR`, ex. /tmp/recette) : page entière si demandé. */
export async function capture(page, nom, { entiere = false } = {}) {
    if (process.env.RECETTE_DIR) await page.screenshot({ path: `${process.env.RECETTE_DIR}/${nom}.png`, fullPage: entiere });
}

/** B rejoint par le code saisi ; rend le délai (ms) jusqu'à ce que l'hôte le voie dans la salle d'attente. */
export async function rejoindreParCode(joueur, code, hote) {
    await joueur.page.getByRole('button', { name: /Rejoindre une partie/ }).click();
    await joueur.page.getByRole('textbox').first().fill(code);
    const debut = Date.now();
    await joueur.page.getByRole('button', { name: /^Rejoindre$/ }).click();
    await expect(joueur.page.getByText(/Tu es dans la partie/i)).toBeVisible();
    if (hote) await expect(hote.page.getByText(joueur.pseudo, { exact: true }).first()).toBeVisible();
    return Date.now() - debut;
}

/** B ouvre le lien partagé (`?nvgroupe=<code>`) : il entre directement dans la partie. */
export async function rejoindreParLien(joueur, interactif, code, hote) {
    const debut = Date.now();
    await joueur.page.goto(`${INTERACTIFS_URL}/interactifs/${interactif}/?${PARAM_INVITATION}=${code}`);
    await expect(joueur.page.getByText(/Tu es dans la partie/i)).toBeVisible({ timeout: 30_000 });
    if (hote) await expect(hote.page.getByText(joueur.pseudo, { exact: true }).first()).toBeVisible();
    return Date.now() - debut;
}

/**
 * Attend le même repère sur plusieurs pages à la fois : rend l'écart (ms) entre la première et la dernière à le voir
 * (départ simultané, propagation d'une action).
 */
export async function ecart(joueurs, repere, { timeout = 15_000 } = {}) {
    const vus = await Promise.all(joueurs.map(async (j) => {
        await expect(repere(j.page)).toBeVisible({ timeout });
        return Date.now();
    }));
    return Math.max(...vus) - Math.min(...vus);
}

/**
 * Mise en veille simulée : page cachée (`visibilitychange`) et réseau coupé pendant `duree` ms, puis réveil.
 * `geler` : la page est aussi gelée (minuteurs et scripts arrêtés, comme un téléphone qui met l'onglet en sommeil ;
 * protocole DevTools, `Page.setWebLifecycleState`). `pendant` : ce qui se passe ailleurs pendant la veille (#609),
 * attendu avant le réveil.
 */
export async function veille(joueur, duree = 5_000, { geler = false, pendant = null } = {}) {
    joueur.horsLigne = true;
    await joueur.page.evaluate(() => {
        Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
        document.dispatchEvent(new Event('visibilitychange'));
    });
    await joueur.context.setOffline(true);
    const cdp = geler ? await joueur.context.newCDPSession(joueur.page) : null;
    if (cdp) await cdp.send('Page.setWebLifecycleState', { state: 'frozen' });
    await new Promise((r) => setTimeout(r, duree));
    if (pendant) await pendant();
    if (cdp) {
        await cdp.send('Page.setWebLifecycleState', { state: 'active' });
        await cdp.detach();
    }
    await joueur.context.setOffline(false);
    await joueur.page.evaluate(() => {
        Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
        document.dispatchEvent(new Event('visibilitychange'));
        window.dispatchEvent(new Event('online'));
    });
    // Le temps que la reconnexion se fasse : les erreurs réseau de la coupure ne comptent pas
    await joueur.page.waitForTimeout(1_500);
    joueur.horsLigne = false;
}

/**
 * Session (API) où joue la page, lue dans les réponses de ses entrées en partie : `{ adresse }`. À appeler avant d'ouvrir
 * le jeu.
 */
export function suivreSession(joueur) {
    const suivi = { adresse: null };
    joueur.page.on('response', async (r) => {
        if (!/\/api\/session\/(.+\/)?(create|join)(\?|$)/.test(r.url()) || !r.ok()) return;
        const { sessionId } = await r.json().catch(() => ({}));
        if (sessionId) suivi.adresse = `${NAVINUM_URL}/api/session/${encodeURIComponent(sessionId)}`;
    });
    return suivi;
}

/**
 * Appel de sa session par le joueur, hors de sa page (elle dort peut-être) ; rend la réponse. `chemin` : `''` pour la
 * lire, `/leave` pour en partir…
 */
export function appelSession(joueur, suivi, chemin = '', { methode = chemin ? 'POST' : 'GET' } = {}) {
    const interactif = joueur.page.url().match(/\/interactifs\/([^/]+)/)[1];
    return fetch(`${suivi.adresse}${chemin}?interactif=${interactif}`, {
        method: methode,
        headers: { Authorization: `Bearer ${joueur.token}`, 'Content-Type': 'application/json' },
        ...(methode === 'POST' ? { body: JSON.stringify({ interactif }) } : {}),
    });
}

/** Téléphone d'entrée de gamme : 4G simulée et processeur ralenti ×4 (protocole DevTools, Chrome seulement). */
export async function ralentir(joueur) {
    const cdp = await joueur.context.newCDPSession(joueur.page);
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: (4 * 1024 * 1024) / 8, uploadThroughput: (3 * 1024 * 1024) / 8 });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    return cdp;
}

/**
 * Écoute du temps réel reçu par la page (flux du hub, lu par le protocole DevTools sans rien changer à la page) : pour
 * les jeux dessinés dans un canvas, où une position ou une action de l'autre joueur ne se lit pas dans la page.
 * Rend `{ evenements }` : chaque événement reçu (`{ t, type, donnees }`, `t` : heure de réception en ms), à partir
 * de maintenant ; à appeler avant d'ouvrir le jeu.
 */
export async function tempsReel(joueur) {
    const cdp = await joueur.context.newCDPSession(joueur.page);
    const suivi = { evenements: [] };
    const flux = new Set();
    const reste = new Map();
    const lire = (id, morceau) => {
        const texte = (reste.get(id) ?? '') + morceau;
        const blocs = texte.split('\n\n');
        reste.set(id, blocs.pop());
        for (const bloc of blocs) {
            const donnees = bloc.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trimStart()).join('\n');
            if (!donnees) continue;
            try {
                const ev = JSON.parse(donnees);
                suivi.evenements.push({ t: Date.now(), type: ev.type ?? null, donnees: ev.donnees ?? ev });
            } catch { /* message non JSON (commentaire, battement) : ignoré */ }
        }
    };
    cdp.on('Network.responseReceived', async ({ requestId, response }) => {
        if (!response.mimeType?.includes('event-stream')) return;
        flux.add(requestId);
        const { bufferedData } = await cdp.send('Network.streamResourceContent', { requestId }).catch(() => ({}));
        if (bufferedData) lire(requestId, Buffer.from(bufferedData, 'base64').toString('utf8'));
    });
    cdp.on('Network.dataReceived', ({ requestId, data }) => {
        if (flux.has(requestId) && data) lire(requestId, Buffer.from(data, 'base64').toString('utf8'));
    });
    await cdp.send('Network.enable');
    return suivi;
}

/**
 * Attend un événement temps réel reçu après `depuis` (ms) qui satisfait `filtre(ev)` ; rend son heure de réception.
 */
export async function attendreEvenement(suivi, filtre, { depuis = 0, timeout = 10_000 } = {}) {
    let trouve = null;
    await expect.poll(() => {
        trouve = suivi.evenements.find((ev) => ev.t >= depuis && filtre(ev)) ?? null;
        return trouve !== null;
    }, { timeout, intervals: [50] }).toBe(true);
    return trouve.t;
}

/**
 * Déplacement vu par un autre joueur (jeux en canvas) : `emetteur` tient la touche `touche` pendant `duree` ms ; rend
 * le délai (ms) entre l'appui et la première position **nouvelle** de l'émetteur reçue par `suivi` (le temps réel
 * d'un autre joueur, {@link tempsReel}). `type` : type du signal de position du jeu (`pos`, `position`…). `secours` :
 * touche à essayer ensuite, quand le plateau est tiré au sort et que le joueur peut partir contre un bord ; elle ne sert
 * que si rien n'est arrivé 2 s après la première, délai alors mesuré depuis cette seconde touche.
 */
export async function deplacementVu(emetteur, suivi, { type, touche = 'ArrowRight', duree = 800, secours = null } = {}) {
    const deLui = (ev) => ev.type === 'partie.signal' && ev.donnees?.joueur === emetteur.pseudo && ev.donnees?.type === type;
    const avant = JSON.stringify(suivi.evenements.filter(deLui).at(-1)?.donnees?.donnees ?? null);
    const debut = Date.now();
    await emetteur.page.keyboard.down(touche);
    await emetteur.page.waitForTimeout(duree);
    await emetteur.page.keyboard.up(touche);
    const nouvelle = (ev) => deLui(ev) && JSON.stringify(ev.donnees.donnees) !== avant;
    if (!secours) return await attendreEvenement(suivi, nouvelle, { depuis: debut }) - debut;
    try {
        return await attendreEvenement(suivi, nouvelle, { depuis: debut, timeout: 2_000 }) - debut;
    } catch {
        return deplacementVu(emetteur, suivi, { type, touche: secours, duree });
    }
}

/**
 * Chargements de page du joueur à partir de maintenant : `{ adresses }`, l'adresse de chaque page chargée (une page
 * conduite ailleurs l'est une fois, jamais en boucle).
 */
export function chargements(joueur) {
    const suivi = { adresses: [] };
    joueur.page.on('domcontentloaded', () => suivi.adresses.push(joueur.page.url()));
    return suivi;
}

/** Images par seconde mesurées pendant `duree` ms (requestAnimationFrame). */
export async function imagesParSeconde(page, duree = 2_000) {
    return page.evaluate((d) => new Promise((resolve) => {
        let n = 0;
        const debut = performance.now();
        const tour = () => {
            n += 1;
            if (performance.now() - debut < d) requestAnimationFrame(tour);
            else resolve(Math.round((n * 1000) / (performance.now() - debut)));
        };
        requestAnimationFrame(tour);
    }), duree);
}

/**
 * Attend une animation régulière sur chaque page : aucune image ne tarde plus de `trou` ms pendant une seconde. Une scène 3D
 * qui démarre chez un joueur peut figer celle de l'autre (même navigateur, même carte graphique) : une touche tenue
 * moins longtemps que ce trou serait lâchée avant que le jeu ne la voie (#625).
 */
export async function imagesRegulieres(joueurs, { trou = 400, timeout = 20_000 } = {}) {
    await expect.poll(async () => Math.max(...await Promise.all(joueurs.map(({ page }) => page.evaluate(() => new Promise((resolve) => {
        const debut = performance.now();
        let [avant, pire] = [debut, 0];
        const tour = () => {
            const ici = performance.now();
            pire = Math.max(pire, ici - avant);
            avant = ici;
            if (ici - debut < 1_000) requestAnimationFrame(tour);
            else resolve(Math.round(pire));
        };
        requestAnimationFrame(tour);
    }))))), { message: 'plus long trou entre deux images (ms)', timeout, intervals: [100] }).toBeLessThan(trou);
}

/** Tas JavaScript utilisé (Mo), après un ramasse-miettes forcé (protocole DevTools). */
export async function tasJs(joueur) {
    const cdp = await joueur.context.newCDPSession(joueur.page);
    await cdp.send('HeapProfiler.collectGarbage');
    const { usedSize } = await cdp.send('Runtime.getHeapUsage');
    await cdp.detach();
    return Math.round((usedSize / 1024 / 1024) * 10) / 10;
}

/** Rien ne déborde en largeur, et le localisateur donné est entièrement dans l'écran. */
export async function rienDeCoupe(page, essentiel) {
    const deborde = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(deborde, 'débordement horizontal (px)').toBeLessThanOrEqual(1);
    if (essentiel) await expect(essentiel).toBeInViewport({ ratio: 1 });
}

/** Médiane et maximum d'une série de mesures. */
export function resume(valeurs) {
    const v = [...valeurs].sort((a, b) => a - b);
    if (v.length === 0) return { mediane: null, max: null };
    return { mediane: v[Math.floor((v.length - 1) / 2)], max: v[v.length - 1] };
}

/** Ferme les navigateurs de tous les joueurs encore ouverts (après chaque partie, `lib/test.js`). */
export async function fermerTout() {
    await Promise.all([...ouverts].map((c) => c.close().catch(() => {})));
    ouverts.clear();
}

/** Ferme les navigateurs des joueurs. */
export async function fermer(...joueurs) {
    await Promise.all(joueurs.map((j) => j.context.close().catch(() => {})));
}
