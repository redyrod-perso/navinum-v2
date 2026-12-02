/*
 * Réponses aux énigmes (#262) : ce que le joueur a saisi (texte, choix, ordre, associations, case d'une image),
 * mis en forme pour le serveur, qui la compare à la solution secrète (comparateur `egalite` : majuscules et espaces
 * autour ignorés). Le format attendu pour chaque type est celui décrit dans le champ « Solution » du manifeste.
 * Fonctions pures, testées par `npm test`.
 */

/** Lettre de la colonne `i` (0 → A). */
export function lettreColonne(i) {
    return String.fromCharCode(65 + i);
}

/** Nom d'une case de la grille : lettre de colonne puis numéro de ligne (0, 1 → « A2 »). */
export function nomCase(colonne, ligne) {
    return `${lettreColonne(colonne)}${ligne + 1}`;
}

/** Case visée par un point de l'image donné en fraction (0 à 1) de sa largeur et de sa hauteur. */
export function caseDe(fx, fy, colonnes, lignes) {
    const borne = (v, n) => Math.min(n - 1, Math.max(0, Math.floor(v * n)));
    return { colonne: borne(fx, colonnes), ligne: borne(fy, lignes) };
}

/** Ordre de départ d'une énigme « ordre » : les éléments tels que la configuration les donne. */
export function ordreInitial(n) {
    return Array.from({ length: n }, (_, i) => i);
}

/** Déplace l'élément en position `i` de `delta` places (−1 : monter) ; rend un nouvel ordre. */
export function deplacer(ordre, i, delta) {
    const j = i + delta;
    if (i < 0 || i >= ordre.length || j < 0 || j >= ordre.length) return [...ordre];
    const suivant = [...ordre];
    [suivant[i], suivant[j]] = [suivant[j], suivant[i]];
    return suivant;
}

const permutation = (liste, n) => Array.isArray(liste) && liste.length === n
    && new Set(liste).size === n && liste.every((v) => Number.isInteger(v) && v >= 0 && v < n);

/**
 * Réponse à envoyer au serveur, ou l'erreur à montrer au joueur (rien n'est envoyé) :
 * - code : le texte saisi ;
 * - choix : `saisie` = rang du choix → son texte ;
 * - ordre : `saisie` = rangs des éléments dans l'ordre choisi → « 3,1,2 » (numéros à partir de 1) ;
 * - association : `saisie[i]` = rang de l'élément de droite relié au i-ième de gauche → « 2,1,3 » ;
 * - zone : `saisie` = `{ colonne, ligne }` → « F2 ».
 * @returns {{reponse: string}|{erreur: string}}
 */
export function encoderReponse(enigme, saisie) {
    switch (enigme.type) {
        case 'code': {
            const t = typeof saisie === 'string' ? saisie.trim() : '';
            return t ? { reponse: t.slice(0, 120) } : { erreur: 'Saisissez une réponse.' };
        }
        case 'choix':
            return Number.isInteger(saisie) && enigme.choix[saisie] !== undefined
                ? { reponse: enigme.choix[saisie] }
                : { erreur: 'Choisissez une réponse.' };
        case 'ordre':
            return permutation(saisie, enigme.choix.length)
                ? { reponse: saisie.map((i) => i + 1).join(',') }
                : { erreur: 'Classez tous les éléments.' };
        case 'association': {
            const n = enigme.choix.length;
            const complet = Array.isArray(saisie) && saisie.length === n
                && saisie.every((v) => Number.isInteger(v) && v >= 0 && v < enigme.associes.length);
            if (!complet) return { erreur: 'Reliez chaque élément.' };
            if (new Set(saisie).size !== n) return { erreur: 'Chaque élément de droite ne sert qu’une fois.' };
            return { reponse: saisie.map((i) => i + 1).join(',') };
        }
        case 'zone':
            return saisie && Number.isInteger(saisie.colonne) && Number.isInteger(saisie.ligne)
                && saisie.colonne >= 0 && saisie.colonne < enigme.colonnes && saisie.ligne >= 0 && saisie.ligne < enigme.lignes
                ? { reponse: nomCase(saisie.colonne, saisie.ligne) }
                : { erreur: 'Touchez une case de l’image.' };
        default:
            return { erreur: 'Type d’énigme inconnu.' };
    }
}

/**
 * Message au joueur après la vérification du serveur (`partie.verifier`). `seul` : entraînement (pas de coéquipier :
 * une énigme « à deux » se valide en deux temps).
 */
export function messageVerification(resultat, { seul = false } = {}) {
    if (!resultat.juste) return { ton: 'erreur', texte: 'Ce n’est pas la bonne réponse. Cherchez encore !' };
    const a = resultat.attente;
    if (a && a.prets < a.requis) {
        return {
            ton: 'attente',
            texte: seul
                ? 'Bonne réponse ! C’est un mécanisme à deux mains : validez une seconde fois dans quelques secondes.'
                : `Bonne réponse ! Il faut qu’un coéquipier valide aussi (${a.prets} sur ${a.requis}), vite !`,
        };
    }
    return { ton: 'succes', texte: 'Énigme résolue !' };
}
