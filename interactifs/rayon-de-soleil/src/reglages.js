/* Réglages de l'admin → réglages du mini-jeu : seul le chemin de l'image change (image livrée avec le jeu, ou médiathèque). */
export const reglagesDuJeu = (config, base) => ({ ...config, image: config.image ? new URL(config.image, base).href : '' });
