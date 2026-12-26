/*
 * Phrases du compagnon (#484) : 3 à 5 par situation, tirées au hasard sans répéter la dernière dite dans la même
 * situation. Remplacements : `{nom}` (nom du compagnon, configuration), `{lieu}` (titre de la destination), `{pnj}`
 * (nom du point d'intérêt montré : personnage, objet, sortie). Génériques : aucune ne dépend d'une solution ni d'un
 * jeu de données. Sans DOM (testé par `npm test`).
 */

export const REPLIQUES = {
    /** Entrée dans une destination : il la présente. */
    arrivee: [
        '{lieu} ! Regarde autour de toi.',
        '{lieu}… J’avais hâte de voir ça !',
        'Nous y voilà : {lieu}. On explore ?',
        'Ouvre l’œil : {lieu} cache sûrement des trésors.',
    ],
    /** Un objet vient d'entrer dans le carnet. */
    objet: [
        'Bien vu !',
        'Une trouvaille de plus pour le carnet !',
        'Joli ! Celui-là a une histoire, c’est sûr.',
        'Bravo, tu as l’œil.',
    ],
    /** « Où aller ? » : il part vers le lieu de l'étape en cours. */
    guideEtape: [
        'Ta mission continue par là : suis-moi jusqu’à {pnj} !',
        'Pour ta mission, c’est par ici. Je te montre {pnj}.',
        'Suis-moi, {pnj} t’attend pour la suite.',
    ],
    /** « Où aller ? » : vers l'endroit où chercher l'objet demandé (sans le nommer : il ne connaît pas la réponse). */
    guideRecherche: [
        'Cherchons par ici, suis-moi !',
        'Je crois qu’il faut chercher par là. Viens !',
        'Suis-moi, on va chercher de ce côté.',
    ],
    /** « Où aller ? » : l'objet demandé reste à trouver, et rien ne dit où. */
    rechercheSansLieu: [
        'L’objet qu’on nous demande reste à trouver. Ouvrons l’œil !',
        'Il faut encore trouver le bon objet. Je ne sais pas où il est…',
        'On n’a pas encore le bon objet. Explorons !',
    ],
    /** Il est arrivé à l'endroit où chercher. */
    arriveRecherche: [
        'C’est par ici. Regarde bien autour de toi !',
        'Nous y sommes. Cherchons dans ce coin !',
        'Voilà, c’est dans ce coin qu’il faut chercher.',
    ],
    /** « Où aller ? » : vers un personnage qui a une mission à confier. */
    guideOffre: [
        '{pnj} a quelque chose à te demander. Viens !',
        'Allons voir {pnj}, je crois qu’on a besoin de toi.',
        'Suis-moi : {pnj} cherche de l’aide.',
    ],
    /** « Où aller ? » : vers un objet ou un point d'intérêt encore à découvrir. */
    guideDecouverte: [
        'Viens voir par là : {pnj}.',
        'Suis-moi, je te montre {pnj}.',
        'Par ici ! Il y a {pnj} à découvrir.',
    ],
    /** Il attend le joueur resté loin. */
    attente: [
        'Par ici !',
        'Je t’attends !',
        'Hé, c’est de ce côté !',
    ],
    /** Il est arrivé devant la cible. */
    arrive: [
        'C’est ici : {pnj} !',
        'Nous y sommes : {pnj}.',
        'Voilà {pnj} !',
    ],
    /** Plus rien à montrer dans la destination. */
    toutVu: [
        'On a tout vu ici !',
    ],
    /** Il ne trouve pas de chemin jusqu'à la cible. */
    pasDeChemin: [
        'Hmm, je ne trouve pas le chemin. Essaie « Autour de moi ».',
        'Je ne vois pas comment y aller d’ici… Essaie « Autour de moi ».',
        'Je suis perdu ! Essaie « Autour de moi ».',
    ],
    /** Joueur immobile 45 s hors d'un panneau. */
    immobile: [
        'Je te montre le chemin ? Appuie sur mon bouton.',
        'On reste là ? Je peux te montrer où aller.',
        'Tu cherches où aller ? Demande-moi !',
    ],
    /** Étape d'une mission réussie (il saute de joie). */
    etapeJuste: [
        'Bravo !',
        'Bien joué !',
        'Excellent, on avance !',
        'Je savais que tu trouverais !',
    ],
    /** Réponse fausse : il encourage, après la réaction du personnage. */
    erreur: [
        'Pas grave, essaie encore !',
        'Presque ! Réfléchis bien.',
        'On ne lâche rien !',
        'Courage, tu vas trouver.',
    ],
    /** Deuxième réponse fausse à la même étape. */
    proposeIndice: [
        'Tu veux un indice ?',
        'Je peux te donner un indice, si tu veux.',
        'Un petit indice t’aiderait ?',
    ],
    /** Mission réussie (il danse). */
    missionReussie: [
        'Mission réussie ! Quelle équipe !',
        'On a réussi ! Je savais qu’on y arriverait.',
        'Hourra ! On a aidé {pnj} !',
    ],
    /** Plus d'indice pour l'étape en cours. */
    plusIndice: [
        'Je n’ai plus d’indice pour cette étape. Tu vas y arriver !',
        'Plus d’indice, désolé… Relis bien la question.',
        'Je t’ai tout dit ! À toi de jouer.',
    ],
    /** « Rien, merci ». */
    rien: [
        'D’accord, je reste près de toi.',
        'Pas de souci, je te suis.',
        'Je suis là si tu as besoin.',
    ],
};

/** Remplace `{nom}`, `{lieu}` et `{pnj}` dans `phrase` (une valeur absente laisse un texte neutre). */
export function remplacer(phrase, valeurs = {}) {
    return phrase.replace(/\{(nom|lieu|pnj)\}/g, (_, cle) => valeurs[cle] ?? (cle === 'lieu' ? 'destination' : 'ça'));
}

/**
 * Tireur de phrases : `dire(situation, valeurs)` rend une phrase de REPLIQUES[situation] (remplacements faits), jamais
 * la même que la dernière de cette situation (s'il y en a plusieurs) ; null pour une situation inconnue. `hasard()`
 * (0 ≤ x < 1) : Math.random par défaut, remplacé dans les tests.
 */
export function tireur(hasard = Math.random, repliques = REPLIQUES) {
    const dernieres = new Map();
    return {
        dire(situation, valeurs = {}) {
            const liste = repliques[situation];
            if (!liste?.length) return null;
            const avant = dernieres.get(situation);
            const possibles = liste.length > 1 ? liste.map((_, i) => i).filter((i) => i !== avant) : [0];
            const choix = possibles[Math.min(possibles.length - 1, Math.floor(hasard() * possibles.length))];
            dernieres.set(situation, choix);
            return remplacer(liste[choix], valeurs);
        },
    };
}
