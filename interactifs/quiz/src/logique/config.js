/*
 * Configuration du quiz (#234) : la configuration reçue (manifeste ⊕ interactif ⊕ parcours) nettoyée, sans React.
 * Les bonnes réponses n'y sont jamais (#149, champ secret `correcte`) : le serveur vérifie.
 */

/** Entier borné, ou `defaut` si la valeur n'est pas un nombre. */
export function entierBorne(valeur, defaut, min, max) {
    const n = parseInt(valeur, 10);
    if (Number.isNaN(n)) return defaut;
    return Math.min(max, Math.max(min, n));
}

/**
 * Nettoie la configuration : entiers bornés, thèmes et questions valides uniquement (une question a exactement quatre
 * réponses). `rang` : position dans la configuration, qui désigne le thème et la question au serveur.
 */
export function normaliserConfig(brute) {
    const raw = brute && typeof brute === 'object' ? brute : {};
    const themes = (Array.isArray(raw.themes) ? raw.themes : [])
        .map((theme, rang) => ({ theme, rang }))
        .filter(({ theme }) => theme && theme.id && Array.isArray(theme.questions))
        .map(({ theme, rang }) => ({
            id: String(theme.id),
            rang,
            libelle: theme.libelle || String(theme.id),
            questions: theme.questions
                .map((q, rangQuestion) => ({ ...q, rang: rangQuestion }))
                .filter((q) => q && q.question && Array.isArray(q.reponses) && q.reponses.length === 4),
        }))
        .filter((theme) => theme.questions.length > 0);

    return {
        tempsParQuestion: entierBorne(raw.tempsParQuestion, 20, 0, 300),
        nbQuestions: entierBorne(raw.nbQuestions, 10, 1, 100),
        joueursMax: entierBorne(raw.joueursMax, 8, 1, 50),
        modeBorne: raw.modeBorne === true,
        bandeau: raw.bandeau !== false,
        themes,
    };
}

/** Les thèmes à proposer : identifiant et libellé. */
export const themesProposes = (config) => (config?.themes ?? []).map((t) => ({ id: t.id, libelle: t.libelle }));

/** Libellé d'un thème (son identifiant à défaut). */
export function libelleTheme(themes, id) {
    const theme = (themes ?? []).find((t) => t.id === id);
    return theme ? theme.libelle : (id || '');
}

/**
 * Les questions d'une partie : les `nbQuestions` premières du thème, dans l'ordre, identiques pour tous les joueurs.
 * `id` : rang de la question dans la configuration (vérifiée par le serveur, #149). `null` si le thème n'existe pas.
 */
export function questionsDuTheme(config, themeId) {
    const theme = config?.themes?.find((t) => t.id === themeId);
    if (!theme) return null;
    return theme.questions.slice(0, config.nbQuestions).map((q) => ({ id: q.rang, question: q.question, answers: q.reponses, cartel: cartelDe(q) }));
}

/** Texte nettoyé (chaîne non vide), ou null. */
const texte = (valeur) => (typeof valeur === 'string' && valeur.trim() ? valeur.trim() : null);

/**
 * Cartel d'une question (#234, design « Cartel de musée ») : œuvre, légende (artiste, date, technique), lieu (salle) et
 * image, tous facultatifs. `null` si la question n'en a aucun (seul l'énoncé est affiché).
 */
export function cartelDe(question) {
    const cartel = {
        oeuvre: texte(question?.oeuvre),
        legende: texte(question?.legende),
        lieu: texte(question?.lieu),
        image: texte(question?.image),
    };
    return Object.values(cartel).some(Boolean) ? cartel : null;
}

/** Surtitre du cartel : lieu (salle) et libellé du thème, séparés par « · ». */
export const surtitreCartel = (cartel, libelleDuTheme) => [cartel?.lieu, texte(libelleDuTheme)].filter(Boolean).join(' · ');

/** Épreuve de la partie pour le serveur : le pointeur vers les questions du thème (vide si thème inconnu). */
export function epreuveDuTheme(config, themeId) {
    const theme = config?.themes?.find((t) => t.id === themeId);
    return theme ? { epreuve: `/themes/${theme.rang}/questions` } : {};
}
