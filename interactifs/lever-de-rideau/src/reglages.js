/* Réglages de l'admin → réglages du mini-jeu : seul le chemin des images change (image livrée avec le jeu, ou médiathèque). */
export function reglagesDuJeu(config, base) {
    const adresse = (image) => (image ? new URL(image, base).href : '');
    const avecImage = (e) => ({ ...e, image: adresse(e?.image) });
    return {
        ...config,
        ...(Array.isArray(config.artistes) ? { artistes: config.artistes.map(avecImage) } : {}),
        ...(Array.isArray(config.pieges) ? { pieges: config.pieges.map(avecImage) } : {}),
        decor: avecImage(config.decor),
    };
}
