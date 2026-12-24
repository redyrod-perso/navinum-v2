/*
 * Images des scènes du chemin animé (#599) : chargées une fois chacune, seulement quand le moteur les demande. Une image
 * absente ou trop lente ne bloque jamais une scène.
 */

/** Attente maximale d'une image, en ms ; arrivée plus tard, elle est ajoutée à la scène déjà ouverte. */
export const ATTENTE_MAX = 8000;

export class Images {
    #entrees = new Map();
    #auChangement;

    /** @param {() => void} auChangement - appelé quand une image arrive, échoue ou n'est plus attendue */
    constructor(auChangement) {
        this.#auChangement = auChangement;
    }

    /** Charge les images pas encore demandées. */
    demander(adresses) {
        for (const adresse of adresses) if (!this.#entrees.has(adresse)) this.#charger(adresse);
    }

    #charger(adresse) {
        const entree = { image: null, finie: false, minuterie: null };
        this.#entrees.set(adresse, entree);
        const finir = (image = null) => {
            clearTimeout(entree.minuterie);
            entree.image = image?.naturalWidth && image.naturalHeight ? image : null;
            entree.finie = true;
            this.#auChangement?.();
        };
        entree.minuterie = setTimeout(() => finir(), ATTENTE_MAX);
        const image = new Image();
        // Décodée avant d'être dessinée : sinon la première image du dessin qui l'utilise saccade
        image.onload = () => image.decode().catch(() => {}).then(() => finir(image));
        image.onerror = () => finir();
        image.src = adresse;
    }

    /** L'image, ou null si elle n'est pas (encore) là. */
    lire(adresse) {
        return this.#entrees.get(adresse)?.image ?? null;
    }

    /** Part des images arrivées ou abandonnées, de 0 à 1. */
    avancement(adresses) {
        if (!adresses.length) return 1;
        return adresses.filter((adresse) => this.#entrees.get(adresse)?.finie).length / adresses.length;
    }

    /** N'attend plus rien. */
    arreter() {
        this.#auChangement = null;
        for (const { minuterie } of this.#entrees.values()) clearTimeout(minuterie);
        this.#entrees.clear();
    }
}
