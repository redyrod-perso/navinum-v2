/**
 * Adresses du Navinum d'essai (#456). Par défaut le serveur d'essai local (docs/projet/environnements.md) ;
 * `NAVINUM_URL` et `NAVINUM_INTERACTIFS_URL` pour un autre. Toute adresse qui n'est ni locale ni de test est refusée :
 * ces parties créent des invités et des parties.
 *
 * Serveur réel (#449, essai de charge décidé par le porteur) : seulement avec l'option `--serveur-reel` de
 * bin/parties-test **et** l'adresse exacte dans `NAVINUM_SERVEUR_REEL` ; l'une sans l'autre ne suffit pas. L'adresse
 * n'est jamais écrite dans le dépôt.
 */
import { pathToFileURL } from 'node:url';

const sansBarre = (url) => url.replace(/\/+$/, '');

/** Hôtes acceptés : localhost, 127.0.0.1, *.localhost, *.test. */
export function adresseLocale(url) {
    const { hostname } = new URL(url);
    return hostname === 'localhost' || hostname === '127.0.0.1' || hostname.endsWith('.localhost') || hostname.endsWith('.test');
}

/** Adresse réduite à son origine ; refusée si elle porte autre chose (chemin, identifiants, paramètres). */
function origine(nom, url) {
    let u;
    try {
        u = new URL(url);
    } catch {
        throw new Error(`${nom} n'est pas une adresse : ${url}`);
    }
    if (sansBarre(url) !== u.origin) throw new Error(`${nom} doit être une adresse exacte, sans chemin ni identifiants : ${url}`);
    return u.origin;
}

/**
 * Adresses à utiliser, ou une erreur si elles ne sont pas permises.
 * @param {Object<string, string|undefined>} env
 * @returns {{navinum: string, interactifs: string, reel: boolean}} `reel` : règles du serveur réel (invités réutilisés,
 *          vraies étapes du portail, aucun jeu de données chargé)
 */
export function controlerAdresses(env) {
    const reel = env.NAVINUM_OPTION_SERVEUR_REEL === '1';
    if (!reel) {
        const navinum = sansBarre(env.NAVINUM_URL || 'http://localhost:8012');
        const interactifs = sansBarre(env.NAVINUM_INTERACTIFS_URL || navinum.replace('//localhost', '//interactif.localhost'));
        for (const url of [navinum, interactifs]) {
            if (!adresseLocale(url)) {
                throw new Error(`Adresse refusée : ${url}. Les parties de test ne tournent que sur un Navinum local ou de test.`);
            }
        }
        return { navinum, interactifs, reel };
    }
    if (!env.NAVINUM_SERVEUR_REEL) throw new Error('--serveur-reel : donner l\'adresse exacte dans NAVINUM_SERVEUR_REEL.');
    const navinum = origine('NAVINUM_SERVEUR_REEL', env.NAVINUM_SERVEUR_REEL);
    if (env.NAVINUM_URL && sansBarre(env.NAVINUM_URL) !== navinum) throw new Error('--serveur-reel : NAVINUM_URL ne correspond pas à NAVINUM_SERVEUR_REEL.');
    if (!env.NAVINUM_INTERACTIFS_URL) throw new Error('--serveur-reel : donner l\'adresse des interactifs dans NAVINUM_INTERACTIFS_URL.');
    const interactifs = origine('NAVINUM_INTERACTIFS_URL', env.NAVINUM_INTERACTIFS_URL);
    for (const url of [navinum, interactifs]) {
        // Jetons des invités : jamais en clair sur le réseau
        if (!adresseLocale(url) && !url.startsWith('https://')) throw new Error(`--serveur-reel : https obligatoire (${url}).`);
    }
    return { navinum, interactifs, reel };
}

let connues = null;
/** Adresses de ce lancement (contrôlées une fois, à la première lecture). */
export function adresses() {
    connues ??= controlerAdresses(process.env);
    return connues;
}

// `node lib/adresses.js` : contrôle seul (bin/parties-test), adresses sur la sortie, code 2 si refusées
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    try {
        const { navinum, interactifs } = adresses();
        console.log(`${navinum} ${interactifs}`);
    } catch (e) {
        console.error(e.message);
        process.exit(2);
    }
}
