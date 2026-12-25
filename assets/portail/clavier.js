/* Clavier à l'écran d'un écran du musée (#5), pour choisir un pseudo. Calcul seulement : portail--pseudo le dessine. */

/** Longueur d'un pseudo sur un écran du musée : mêmes bornes que `App\Service\PassagesDeBadge`. */
export const MIN = 2;
export const MAX = 20;

/** Rangées de touches, par page. */
export const PAGES = {
    lettres: ['azertyuiop', 'qsdfghjklm', 'wxcvbn'],
    autres: ['1234567890', 'éèêëàâäçîï', "ôöùûüÿœæ-'"],
};

const longueur = (texte) => [...texte].length;

/** La prochaine lettre est-elle une majuscule ? Au début du pseudo et de chaque mot. */
export const majuscule = (pseudo) => /(^|[\s-])$/.test(pseudo);

/** Le pseudo, une touche plus tard ; plein, ou espace en trop : inchangé. */
export function ajouter(pseudo, caractere) {
    if (longueur(pseudo) >= MAX || (caractere === ' ' && /(^|\s)$/.test(pseudo))) return pseudo;
    return pseudo + (majuscule(pseudo) ? caractere.toLocaleUpperCase('fr') : caractere);
}

/** Sans son dernier caractère. */
export const effacer = (pseudo) => [...pseudo].slice(0, -1).join('');

/** Assez long pour être envoyé ? */
export const valide = (pseudo) => longueur(pseudo.trim()) >= MIN;
