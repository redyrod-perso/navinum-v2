/*
 * Images demandées avant d'être montrées (#622) : celles du tutoriel et le fond de la mini-carte. Sans cela, le
 * navigateur ne les demande qu'à leur affichage, et les fait passer après les modèles 3D. Une image n'est chargée
 * qu'une fois ; son élément `<img>` est gardé, et se pose tel quel dans la page (à un seul endroit à la fois).
 */
import { el } from './dom.js';

/** Proportions de la place réservée à une image dont on ne sait encore rien (celles des captures livrées avec le jeu). */
export const RATIO_PAR_DEFAUT = 4 / 3;

const images = new Map();

/**
 * Demande l'image `adresse`, ou rend celle déjà demandée : { noeud, etat, largeur, hauteur, fin } ; `etat` : « attente »,
 * « prete » ou « erreur » ; `largeur` et `hauteur` (px) : 0 tant qu'elles sont inconnues ; `fin` : promesse, vraie si
 * l'image est là, fausse si elle a échoué (jamais rejetée). Une image en erreur est redemandée.
 */
export function chargerImage(adresse) {
    const connue = images.get(adresse);
    if (connue && connue.etat !== 'erreur') return connue;
    const image = { noeud: null, etat: 'attente', largeur: 0, hauteur: 0, fin: null };
    image.fin = new Promise((finir) => {
        const terminer = (etat) => {
            image.etat = etat;
            finir(etat === 'prete');
        };
        // Décodée aussi : un grand plan ne s'affiche sinon qu'un moment après son arrivée
        const arrivee = () => {
            image.largeur = image.noeud.naturalWidth || 0;
            image.hauteur = image.noeud.naturalHeight || 0;
            Promise.resolve(image.noeud.decode?.()).catch(() => {}).then(() => terminer('prete'));
        };
        // `src` en dernier : la priorité doit être connue quand la demande part
        image.noeud = el('img', { alt: '', fetchpriority: 'high', onload: arrivee, onerror: () => terminer('erreur'), src: adresse });
    });
    images.set(adresse, image);
    return image;
}

/** Image déjà demandée (chargerImage()), sans la demander ; undefined sinon. */
export const imageConnue = (adresse) => images.get(adresse);

/**
 * Charge les images une par une, dans l'ordre : une seule à la fois prend de la place aux modèles 3D. `encore()` : faux
 * pour s'arrêter avant la suivante.
 */
export async function prechargerDansLOrdre(adresses, encore = () => true) {
    for (const adresse of adresses.filter(Boolean)) {
        if (!encore()) return;
        await chargerImage(adresse).fin;
    }
}

/**
 * Place d'une image dans un cadre de proportions `ratio` : { largeur (% du cadre), ratio } de l'image entière, sans la
 * déformer ni la couper. Dimensions inconnues : tout le cadre.
 */
export function placeDansLeCadre(ratio, { largeur, hauteur }) {
    const sien = largeur > 0 && hauteur > 0 ? largeur / hauteur : ratio;
    return { largeur: Math.min(1, sien / ratio) * 100, ratio: sien };
}
