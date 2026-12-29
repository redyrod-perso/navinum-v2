/** Texte comparable (recherches de l'admin) : minuscules, sans accents ni espaces superflus. */
export const normaliser = (texte) => String(texte).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
