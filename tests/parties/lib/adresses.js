/**
 * Adresses du Navinum d'essai (#456). Par défaut le serveur d'essai local (docs/projet/environnements.md) ;
 * `NAVINUM_URL` et `NAVINUM_INTERACTIFS_URL` pour un autre. Toute adresse qui n'est ni locale ni de test est refusée :
 * ces parties créent des invités et des parties, jamais sur un vrai musée.
 */
export const NAVINUM_URL = (process.env.NAVINUM_URL || 'http://localhost:8012').replace(/\/+$/, '');
export const INTERACTIFS_URL = (process.env.NAVINUM_INTERACTIFS_URL || NAVINUM_URL.replace('//localhost', '//interactif.localhost')).replace(/\/+$/, '');

/** Hôtes acceptés : localhost, 127.0.0.1, *.localhost, *.test. */
export function adresseLocale(url) {
    const { hostname } = new URL(url);
    return hostname === 'localhost' || hostname === '127.0.0.1' || hostname.endsWith('.localhost') || hostname.endsWith('.test');
}

export function verifierAdresses() {
    for (const url of [NAVINUM_URL, INTERACTIFS_URL]) {
        if (!adresseLocale(url)) {
            throw new Error(`Adresse refusée : ${url}. Les parties de test ne tournent que sur un Navinum local ou de test.`);
        }
    }
}
