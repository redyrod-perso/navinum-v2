/**
 * Helpers des parties automatiques (#456) : joueurs invités dans des navigateurs séparés, entrée en partie par le code
 * ou par le lien, veille simulée, réseau et processeur ralentis, mesures. Génériques : rien de propre à un jeu ici
 * (les écrans d'entrée en partie sont ceux du module commun de la librairie, #426).
 */
import { expect } from '@playwright/test';
import { NAVINUM_URL, INTERACTIFS_URL } from './adresses.js';

/** Paramètre du lien d'invitation (librairie, `PARAM_INVITATION`). */
const PARAM_INVITATION = 'nvgroupe';

/**
 * Un joueur : son propre contexte de navigateur (aucun état partagé avec les autres), un invité créé par l'API, remis
 * au jeu comme le ferait le portail (joueur conservé par la librairie sur le domaine des interactifs).
 *
 * @param {import('@playwright/test').Browser} browser
 * @param {string} pseudo
 * @param {{ largeur?: number, hauteur?: number }} [ecran] - Téléphone en portrait par défaut
 */
export async function creerJoueur(browser, pseudo, { largeur = 390, hauteur = 844 } = {}) {
    const context = await browser.newContext({ viewport: { width: largeur, height: hauteur }, hasTouch: true, locale: 'fr-FR' });
    const reponse = await context.request.post(`${NAVINUM_URL}/api/visiteur/invite`, { data: { pseudo } });
    expect(reponse.ok(), `invité ${pseudo} : ${reponse.status()}`).toBeTruthy();
    const invite = await reponse.json();
    const conserve = { ...invite.visiteur, pseudo, token: invite.token, expiresAt: invite.expiresAt, appareil: invite.appareil };
    const hoteInteractifs = new URL(INTERACTIFS_URL).hostname;
    await context.addInitScript(({ hote, joueur }) => {
        if (location.hostname === hote && !localStorage.getItem('navinum.visiteur')) {
            localStorage.setItem('navinum.visiteur', JSON.stringify(joueur));
        }
    }, { hote: hoteInteractifs, joueur: conserve });
    const page = await context.newPage();
    const joueur = { pseudo, context, page, erreurs: [], horsLigne: false };
    page.on('console', (m) => {
        // Erreurs pendant une coupure réseau voulue : attendues, pas comptées
        if (m.type() === 'error' && !joueur.horsLigne) joueur.erreurs.push(m.text());
    });
    page.on('pageerror', (e) => joueur.erreurs.push(String(e)));
    return joueur;
}

/** Ouvre l'interactif ; rend le temps (ms) jusqu'au premier écran utile (`pret`, un localisateur de la page). */
export async function ouvrir(joueur, interactif, { query = '', pret } = {}) {
    const debut = Date.now();
    await joueur.page.goto(`${INTERACTIFS_URL}/interactifs/${interactif}/${query}`);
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
 */
export async function veille(joueur, duree = 5_000) {
    joueur.horsLigne = true;
    await joueur.page.evaluate(() => {
        Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
        document.dispatchEvent(new Event('visibilitychange'));
    });
    await joueur.context.setOffline(true);
    await joueur.page.waitForTimeout(duree);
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

/** Téléphone d'entrée de gamme : 4G simulée et processeur ralenti ×4 (protocole DevTools, Chrome seulement). */
export async function ralentir(joueur) {
    const cdp = await joueur.context.newCDPSession(joueur.page);
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: (4 * 1024 * 1024) / 8, uploadThroughput: (3 * 1024 * 1024) / 8 });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    return cdp;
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

/** Ferme les navigateurs des joueurs. */
export async function fermer(...joueurs) {
    await Promise.all(joueurs.map((j) => j.context.close().catch(() => {})));
}
