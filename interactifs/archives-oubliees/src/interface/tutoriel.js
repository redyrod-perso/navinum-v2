/*
 * Tutoriel rapide (#323) : quelques étapes courtes, une idée chacune, qu'on peut passer à tout moment.
 *
 * Logique pure (testée) : textes du manifeste (`tutoriel`, avec valeurs par défaut), étapes retenues selon la partie
 * (pas de signaux ni de voix seul, pas de portes avec une seule salle…), navigation, et la marque « déjà vu » gardée
 * dans la mémoire du joueur (`api.memoire`). L'affichage est dans src/ecrans/tutoriel.js.
 */

/** Ordre des étapes et élément montré par chacune (clé de `etat.vues`, la première visible l'emporte). */
const ETAPES = [
    { id: 'deplacer', cibles: ['joystick', 'touches'] },
    { id: 'examiner', cibles: ['examiner'] },
    { id: 'enigme', cibles: [] },
    { id: 'indice', cibles: ['boutonIndices'] },
    { id: 'signaux', cibles: ['signaux'] },
    { id: 'portes', cibles: ['examiner'] },
    { id: 'voix', cibles: ['boutonParler'] },
];

/** Textes par défaut (les mêmes que les `default` du manifeste). */
export const TUTORIEL_DEFAUT = {
    proposer: true,
    proposition: 'Première visite ? Un tutoriel d’une minute vous montre les commandes.',
    avertissement: 'La partie continue pour vos coéquipiers et le chronomètre tourne pendant le tutoriel.',
    etapes: {
        deplacer: { titre: 'Se déplacer', texte: 'Le joystick en bas à gauche, ou les flèches (ZQSD) du clavier, déplacent votre personnage.' },
        examiner: { titre: 'Examiner un objet', texte: 'Approchez-vous d’un objet marqué d’une loupe : le bouton « Examiner » s’allume. Touchez-le, ou appuyez sur Entrée.' },
        enigme: { titre: 'Répondre à une énigme', texte: 'Certains objets cachent une énigme : écrivez votre réponse dans le panneau de l’objet et validez.' },
        indice: { titre: 'Les indices', texte: 'Bloqué ? « Indices » montre ceux que vous détenez, à partager avec l’équipe, et permet d’en demander un.' },
        signaux: { titre: 'Signaux à l’équipe', texte: '« Viens ici », « J’ai trouvé », « Aide-moi » et « Repère » préviennent vos coéquipiers d’un geste (touches 1 à 4).' },
        portes: { titre: 'Les portes', texte: 'Les portes s’ouvrent au fil des énigmes résolues. Devant une porte ouverte, le bouton devient « Entrer » : touchez-le pour changer de salle.' },
        voix: { titre: 'Parler', texte: 'Maintenez « Parler » (ou la touche V) pour envoyer un court message vocal à l’équipe.' },
    },
};

const texte = (v, max) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);

/** Textes du tutoriel d'après la configuration (`config.tutoriel`), complétés par les valeurs par défaut. */
export function lireTutoriel(config) {
    const t = config?.tutoriel && typeof config.tutoriel === 'object' ? config.tutoriel : {};
    const etapes = {};
    for (const { id } of ETAPES) {
        const e = t.etapes?.[id] && typeof t.etapes[id] === 'object' ? t.etapes[id] : {};
        const d = TUTORIEL_DEFAUT.etapes[id];
        etapes[id] = { titre: texte(e.titre, 60) ?? d.titre, texte: texte(e.texte, 300) ?? d.texte };
    }
    return {
        proposer: t.proposer !== false,
        proposition: texte(t.proposition, 300) ?? TUTORIEL_DEFAUT.proposition,
        avertissement: texte(t.avertissement, 300) ?? TUTORIEL_DEFAUT.avertissement,
        etapes,
    };
}

/**
 * Étapes à montrer pour cette partie : `equipe` (coéquipiers : signaux), `voix` (messages vocaux possibles),
 * `enigmes` (la mission en a), `portes` (plusieurs salles). Rend `[{ id, titre, texte, cibles }]`.
 */
export function etapesTutoriel(tutoriel, { equipe = false, voix = false, enigmes = false, portes = false } = {}) {
    const garder = { enigme: enigmes, indice: enigmes, signaux: equipe, portes, voix: equipe && voix };
    return ETAPES.filter(({ id }) => garder[id] ?? true).map(({ id, cibles }) => ({ id, ...tutoriel.etapes[id], cibles }));
}

/** Navigation dans les étapes : `index`, `etape`, `suivant()`, `precedent()` ; `fini` après la dernière. */
export function parcours(etapes) {
    let index = 0;
    let fini = etapes.length === 0;
    return {
        get index() { return index; },
        get total() { return etapes.length; },
        get etape() { return fini ? null : etapes[index]; },
        get fini() { return fini; },
        get premiere() { return index === 0; },
        get derniere() { return index === etapes.length - 1; },
        suivant() {
            if (fini) return null;
            if (index >= etapes.length - 1) fini = true;
            else index += 1;
            return this.etape;
        },
        precedent() {
            if (!fini && index > 0) index -= 1;
            return this.etape;
        },
        passer() {
            fini = true;
        },
    };
}

/** Le tutoriel a-t-il déjà été proposé à ce joueur ? (mémoire du joueur, `null` si rien encore) */
export const tutorielVu = (memoire) => Boolean(memoire && typeof memoire === 'object' && memoire.tutoriel);

/** Mémoire du joueur avec la marque « tutoriel proposé », sans toucher au reste. */
export const avecTutorielVu = (memoire) => ({ ...(memoire && typeof memoire === 'object' && !Array.isArray(memoire) ? memoire : {}), tutoriel: true });
