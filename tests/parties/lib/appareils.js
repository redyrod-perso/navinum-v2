/**
 * Appareils des joueurs (#449) : ordinateurs et téléphones de modèles différents, mélangés dans une même partie. Taille,
 * densité, toucher et agent viennent du catalogue de Playwright. Ce sont des modèles simulés : WebKit sous Linux n'est
 * pas Safari sur un iPhone ; fluidité, veille et son se vérifient sur de vrais téléphones.
 */
export const APPAREILS = {
    ordinateur: { libelle: 'Ordinateur 1920 × 1080', moteur: 'chrome', ecran: { width: 1920, height: 1080 } },
    portable: { libelle: 'Ordinateur portable 1366 × 768', moteur: 'firefox', ecran: { width: 1366, height: 768 } },
    'iphone-se': { libelle: 'iPhone SE', moteur: 'webkit', modele: 'iPhone SE (3rd gen)' },
    iphone: { libelle: 'iPhone 17', moteur: 'webkit', modele: 'iPhone 17' },
    'iphone-max': { libelle: 'iPhone 17 Pro Max', moteur: 'webkit', modele: 'iPhone 17 Pro Max' },
    pixel: { libelle: 'Pixel 10', moteur: 'chrome', modele: 'Pixel 10' },
    galaxy: { libelle: 'Galaxy S24', moteur: 'chrome', modele: 'Galaxy S24' },
    // Processeur ×4 et 4G simulée (`ralentir()`)
    'android-lent': { libelle: 'Android d\'entrée de gamme', moteur: 'chrome', modele: 'Galaxy A55', lent: true },
};

/** Suffixe d'un téléphone tenu à l'horizontale : `pixel-paysage`. */
const PAYSAGE = '-paysage';

/** Profil d'un nom (`iphone-se`, `galaxy-paysage`) ; erreur si inconnu. `paysage` : jeu qui se joue à l'horizontale. */
export function appareil(nom, { paysage = false } = {}) {
    const base = nom.endsWith(PAYSAGE) ? nom.slice(0, -PAYSAGE.length) : nom;
    const profil = APPAREILS[base];
    if (!profil || (base !== nom && !profil.modele)) {
        throw new Error(`Appareil inconnu : ${nom} (${Object.keys(APPAREILS).join(', ')} ; téléphone à l'horizontale : pixel${PAYSAGE}…)`);
    }
    const couche = Boolean(profil.modele) && (paysage || base !== nom);
    return { ...profil, nom, telephone: Boolean(profil.modele), modele: couche ? `${profil.modele} landscape` : profil.modele, libelle: couche ? `${profil.libelle}, paysage` : profil.libelle };
}

/**
 * Répartition par défaut : la partie de rang `i` prend la paire `i + tour`. Deux tours de suite font passer chaque jeu
 * sur ordinateur, sur iPhone et sur Android.
 */
export const PAIRES = [['ordinateur', 'iphone'], ['pixel', 'iphone-se'], ['portable', 'galaxy'], ['iphone-max', 'android-lent']];

/** Appareils des joueurs d'une partie : ceux demandés (`choix`, noms séparés par des virgules), sinon la répartition. */
export function appareilsDe(rang, { choix = '', tour = 1, paysage = false } = {}) {
    const noms = choix ? choix.split(',').map((n) => n.trim()).filter(Boolean) : PAIRES[(rang + tour - 1) % PAIRES.length];
    if (noms.length < 2) throw new Error('Il faut au moins deux appareils (un par joueur).');
    return noms.map((n) => appareil(n, { paysage }));
}
