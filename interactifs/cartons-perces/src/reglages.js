/* Réglages de l'admin → réglages du mini-jeu : seul le chemin des images change (image livrée avec le jeu, ou médiathèque). */
const adresse = (image, base) => (image ? new URL(image, base).href : '');
export const reglagesDuJeu = (config, base) => ({
    ...config, imageFin: adresse(config.imageFin, base), imageFinClin: adresse(config.imageFinClin, base),
});
