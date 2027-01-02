/*
 * Mini-jeux d'une étape de mission (#850) : ceux que WorldTrip sait ouvrir. Leur cœur (règles, dessin) est dans interactifs/mini-jeux,
 * partagé sans copie avec leur interactif ; il est chargé seulement quand l'étape arrive (src/ecrans/mini-jeu.js). Sans DOM (testé).
 */

/** Essais perdus avant de proposer « Passer et continuer ». */
export const PASSER_APRES = 2;

/** `champ` : où sont les réglages du jeu dans l'étape ; `reglages` : ceux repris du manifeste de son interactif (outils/schema.js). */
export const MINI_JEUX = {
    'lever-de-rideau': {
        libelle: 'Lever de rideau : rattraper les costumes qui tombent',
        champ: 'leverDeRideau',
        manifeste: 'lever-de-rideau',
        reglages: ['duree', 'vitesse', 'objetsParArtiste', 'reussite', 'frequencePieges'],
    },
    'rayon-de-soleil': {
        libelle: 'Rayon de soleil : allumer des vitraux avec un miroir',
        champ: 'rayonDeSoleil',
        manifeste: 'rayon-de-soleil',
        reglages: ['rayons', 'vitesse', 'part', 'forme'],
    },
    'tour-du-sonneur': {
        libelle: 'La tour du sonneur : grimper sonner la cloche avant la nuit',
        champ: 'tourDuSonneur',
        manifeste: 'tour-du-sonneur',
        reglages: ['duree'],
    },
    'cartons-perces': {
        libelle: 'Cartons percés : percer les cartons d’un métier à tisser',
        champ: 'cartonsPerces',
        manifeste: 'cartons-perces',
        reglages: ['rythme', 'part'],
    },
    // Sans « combien » : avec moins de trois mécanismes, la partie serait plus courte que la durée minimale du serveur (`dureeMin`)
    rouages: {
        libelle: 'Rouages : poser les roues à dents d’un mécanisme',
        champ: 'rouages',
        manifeste: 'rouages',
        reglages: ['arrivee'],
    },
};

/** Mini-jeu d'une étape de la configuration → { jeu, reglages (bornés par le mini-jeu lui-même), apres (ce que dit le personnage une fois réussi, absent si vide) }, ou null s'il est inconnu. */
export function lireMiniJeu(valeur) {
    const v = valeur && typeof valeur === 'object' ? valeur : {};
    if (typeof v.jeu !== 'string' || !Object.hasOwn(MINI_JEUX, v.jeu)) return null;
    const { champ, reglages } = MINI_JEUX[v.jeu];
    const donnes = v[champ] && typeof v[champ] === 'object' ? v[champ] : {};
    const apres = typeof v.apres === 'string' ? v.apres.trim().slice(0, 300) : '';
    return { jeu: v.jeu, ...(apres ? { apres } : {}), reglages: Object.fromEntries(reglages.filter((r) => Object.hasOwn(donnes, r)).map((r) => [r, donnes[r]])) };
}

/** Essais perdus à cette étape, d'après ceux gardés en mémoire (`essais` : 1, 2…), après un de plus : le numéro à garder. */
export const essaiPerdu = (essais) => Math.min(PASSER_APRES, essais.length + 1);
