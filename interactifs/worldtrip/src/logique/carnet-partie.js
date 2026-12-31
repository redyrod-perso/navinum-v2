/*
 * Objets par partie (#840), sans DOM ni moteur 3D (testé par `npm test`) : à plusieurs, les objets repartent de zéro, comme les missions. Seuls
 * comptent ceux de la partie, ramassés ou reçus d'un coéquipier, et les lieux où l'on est allé pendant la partie (étape « Va voir… »). Le carnet
 * personnel reçoit aussi tout ce que la partie apporte et ne perd rien : on le retrouve en rejouant seul. Les pages de monuments, la carte et
 * le voyage rapide restent les siens, à plusieurs aussi : ce sont des connaissances acquises.
 *
 * Carnet de la partie : { groupe (identifiant de la partie), objets, decouverts, recus?, dejaRecus? }, mêmes clés que le carnet (carnet.js), gardé
 * dans la mémoire du joueur : une page rechargée ou une absence le retrouve. Il ne vaut que pour sa partie ; la suivante le remplace.
 * `dejaRecus` : objets que le carnet personnel avait reçus dans une partie d'avant ; refusés dans celle-ci, ils y restent.
 *
 * `etat` : { carnet, carnetPartie } ; `groupe` : la partie en cours, ou null (seul : le carnet personnel, comme toujours).
 */
import { decouvrir, ramasser, recevoir } from './carnet.js';

/** Carnet gardé, s'il est de cette partie ; sinon un neuf. */
const deLaPartie = (garde, groupe) => (garde?.groupe === groupe ? garde : { groupe, objets: [], decouverts: [] });

/** Le carnet qui compte ici, le seul à lire pour les objets, les étapes et le guidage : le personnel, ou celui de la partie en équipe. */
export function carnetQuiCompte({ carnet, carnetPartie }, groupe) {
    if (groupe === null) return carnet;
    const { recus: siens, ...reste } = carnet;
    const { objets, decouverts, recus } = deLaPartie(carnetPartie, groupe);
    return { ...reste, objets, decouverts, ...(recus ? { recus } : {}) };
}

/** Objet ramassé : dans le carnet personnel, et dans celui de la partie. Rend { carnet, carnetPartie }. */
export function ramasserIci({ carnet, carnetPartie = null }, groupe, destination, emplacement, voyage) {
    return {
        carnet: ramasser(carnet, destination, emplacement, voyage),
        carnetPartie: groupe === null ? carnetPartie : ramasser(deLaPartie(carnetPartie, groupe), destination, emplacement, voyage),
    };
}

/** Objets de l'équipe reçus (`cles`) ou refusés (`retires`), voir recevoir(). Rend { carnet, carnetPartie }, les mêmes si rien ne change. */
export function recevoirIci({ carnet, carnetPartie }, groupe, { cles, retires = [] }, voyage) {
    const avant = deLaPartie(carnetPartie, groupe);
    const apres = recevoir(avant, { cles, retires }, voyage);
    const siens = avant.dejaRecus ?? [];
    const dejaRecus = [...siens, ...(apres.recus ?? []).filter((c) => !avant.recus?.includes(c) && !siens.includes(c) && carnet.recus?.includes(c))];
    return {
        carnet: recevoir(carnet, { cles, retires: retires.filter((c) => !dejaRecus.includes(c)) }, voyage),
        // Rien reçu encore : pas de carnet neuf à enregistrer
        carnetPartie: apres === avant ? carnetPartie : { ...apres, ...(dejaRecus.length ? { dejaRecus } : {}) },
    };
}

/** Lieux `ids` où le joueur passe pendant la partie, déjà connus de lui ou non. Rend { carnetPartie }. */
export const voirEnPartie = ({ carnetPartie }, groupe, destination, ids, voyage) => ({
    carnetPartie: decouvrir(deLaPartie(carnetPartie, groupe), destination, ids, voyage),
});
