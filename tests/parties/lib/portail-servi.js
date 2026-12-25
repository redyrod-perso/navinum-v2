/**
 * Contrôle au démarrage des parties automatiques (#626) : le portail répond, et les fichiers de sa page d'accueil (feuilles
 * de style, scripts, modules de l'importmap) sont servis. Sans débogage, Symfony ne les sert qu'une fois compilés : la page
 * s'affiche quand même, sans style et sans script, et les parties échouent plus loin, sur un bouton qui ne réagit pas.
 */
import { NAVINUM_URL } from './adresses.js';

/** Fichiers demandés en même temps (en débogage, chacun passe par PHP). */
const ENSEMBLE = 8;

/** Fichiers du serveur dont la page a besoin : `<link rel="stylesheet">`, `<script src>`, importmap. */
export function fichiersDeLaPage(html, adresse = NAVINUM_URL) {
    const trouves = new Set();
    const attribut = (balise, nom) => balise.match(new RegExp(`\\s${nom}="([^"]*)"`))?.[1];
    for (const [balise] of html.matchAll(/<link\s[^>]*>/g)) {
        if (attribut(balise, 'rel') === 'stylesheet') trouves.add(attribut(balise, 'href'));
    }
    for (const [balise] of html.matchAll(/<script\s[^>]*>/g)) trouves.add(attribut(balise, 'src'));
    const importmap = html.match(/<script type="importmap"[^>]*>([\s\S]*?)<\/script>/)?.[1];
    if (importmap) for (const fichier of Object.values(JSON.parse(importmap).imports)) trouves.add(fichier);
    trouves.delete(undefined);
    // Ni les modules écrits dans la page (`data:`), ni ce qu'un autre serveur fournirait
    return [...trouves].map((f) => new URL(f, `${adresse}/`)).filter((u) => u.origin === new URL(adresse).origin).map(String);
}

/** Raison pour laquelle un fichier n'est pas utilisable, sinon `null`. */
async function defaut(url) {
    try {
        const reponse = await fetch(url);
        await reponse.arrayBuffer();
        if (!reponse.ok) return `${reponse.status}`;
        return reponse.headers.get('content-type')?.startsWith('text/html') ? 'page HTML à la place du fichier' : null;
    } catch (e) {
        return e.cause?.code ?? e.message;
    }
}

/** Lève une erreur claire si le portail ou un de ses fichiers n'est pas servi. */
export async function verifierPortail(adresse = NAVINUM_URL) {
    const page = await fetch(`${adresse}/`).catch((e) => {
        throw new Error(`Le Navinum d'essai ne répond pas : ${adresse} (${e.cause?.code ?? e.message}).`);
    });
    if (!page.ok) throw new Error(`Le portail du Navinum d'essai répond ${page.status} : ${adresse}/.`);
    const fichiers = fichiersDeLaPage(await page.text(), adresse);
    if (fichiers.length === 0) throw new Error(`Aucun fichier de style ni de script dans la page du portail : ${adresse}/ est-il bien un Navinum ?`);
    const absents = [];
    for (let i = 0; i < fichiers.length; i += ENSEMBLE) {
        const lot = fichiers.slice(i, i + ENSEMBLE);
        const defauts = await Promise.all(lot.map(defaut));
        lot.forEach((url, n) => { if (defauts[n]) absents.push(`${url} (${defauts[n]})`); });
    }
    if (absents.length === 0) return fichiers.length;
    throw new Error([
        `Fichiers du portail non servis par ${adresse} : ${absents.length} sur ${fichiers.length}. Les parties échoueraient sans raison visible.`,
        ...absents.slice(0, 5).map((a) => `  - ${a}`),
        ...(absents.length > 5 ? ['  - …'] : []),
        'Lancer dans le conteneur du serveur d\'essai : bin/console importmap:install, puis bin/console asset-map:compile.',
    ].join('\n'));
}

/** `globalSetup` de Playwright : une fois, avant la première partie. */
export default async function demarrage() {
    await verifierPortail();
}
