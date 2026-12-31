/*
 * Phrases du compagnon (#484) : 3 à 5 par situation, tirées au hasard sans répéter la dernière dite dans la même
 * situation. Remplacements : `{nom}` (nom du compagnon, configuration), `{lieu}` (titre de la destination), `{pnj}`
 * (nom du point d'intérêt montré : personnage, objet, sortie), `{quoi}` (l'objet à trouver) et `{cote}` (« à gauche »,
 * « devant nous »… : après « c’est »), `{a}` (« à Rosa », « au passeur ») et `{avoir}` (« tu as », « on a »). Génériques : aucune ne dépend d'une solution ni d'un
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
    /**
     * L'objectif courant (#690), dit de lui-même à l'arrivée, après chaque étape et entre deux missions ; une situation par type
     * d'objectif (src/logique/objectif.js). Le personnage qui a une mission à confier :
     */
    objectifOffre: [
        'Allons voir {pnj}, c’est {cote} !',
        '{pnj} cherche de l’aide. On y va ? C’est {cote}.',
        'Je crois qu’on a besoin de nous : {pnj}, c’est {cote}.',
    ],
    /**
     * Le véhicule de la ville épargne une longue marche (#811, #830), en deux bulles. `{loin}` : « Les Salorges, c’est loin ! » ; `{quoi}` : « le tramway,
     * direction Sainte-Anne » ou « le ferry-boat jusqu’à la place aux Huiles » ; `{arret}` : « C’est », ou « L’arrêt est à 285 m, ».
     */
    objectifVehicule: [
        '{loin} Prenons {quoi}. {arret} {cote}.',
        '{loin} Si on prenait {quoi} ? {arret} {cote}.',
        '{loin} Et si on montait dans {quoi} ? {arret} {cote}.',
    ],
    /** Puis où descendre (« au bout de la ligne, au 2e arrêt ») et la marche en moins (« 1 100 m », « environ 1 100 m »). */
    objectifDescente: ['On descend {descente} : {gain} de marche en moins !'],
    /** Deux arrêts seulement : rien à choisir. */
    objectifGain: ['On marchera {gain} de moins !'],
    /** L'objet d'une mission pas encore acceptée, tout près, avant de proposer le véhicule (#811). */
    objectifSignale: ['Oh, quelque chose est tombé par terre, c’est {cote} ! On va voir ?'],
    /** L'objet à trouver, quand on sait où. */
    objectifRecherche: [
        'Il nous faut {quoi}. Cherchons par là, c’est {cote} !',
        'Trouvons {quoi} : je crois que c’est {cote}.',
        'À nous de trouver {quoi} ! C’est {cote}.',
    ],
    /** L'objet à trouver, sans savoir où. */
    objectifRechercheSansLieu: [
        'Il nous faut {quoi}. Ouvrons l’œil !',
        'À nous de trouver {quoi} ! Regarde aussi dans ton carnet.',
        'Cherchons bien : il nous faut {quoi}.',
    ],
    /** À plusieurs, une fois par mission (#767) : se partager la recherche. Textes validés par le porteur, de 2 à 8 joueurs. Il reste des monuments : */
    partageMonuments: [
        'On se partage le travail ? Qui cherche {quoi} ? Qui va voir les monuments ?',
    ],
    /** Plus de monument à voir. */
    partageObjet: [
        'Partez chacun de votre côté : le premier qui trouve {quoi} aide toute l’équipe !',
    ],
    /** L'objet est peut-être le bon : le montrer au personnage. */
    objectifRapport: [
        'Allons montrer notre trouvaille : {pnj}, c’est {cote}.',
        'Retournons voir {pnj}, c’est {cote} !',
        'On a de quoi aider, je crois ! {pnj}, c’est {cote}.',
    ],
    /** Un lieu à voir, ou un objet à examiner. */
    objectifVoir: [
        'Allons voir {pnj}, c’est {cote}.',
        'Et si on regardait {pnj} de plus près ? C’est {cote}.',
        'Viens, on va voir {pnj} ! C’est {cote}.',
    ],
    /** Le personnage qui attend la réponse. */
    objectifEtape: [
        '{pnj} attend notre réponse, c’est {cote}.',
        'Allons répondre : {pnj}, c’est {cote}.',
        'La suite de la mission, c’est {cote} : {pnj} nous attend.',
    ],
    /** Un monument pas encore dans le carnet. */
    objectifMonument: [
        'Il manque {pnj} dans notre carnet. C’est {cote} !',
        'On va voir {pnj} ? C’est {cote}.',
        'Encore une page à trouver : {pnj}, c’est {cote}.',
    ],
    /** Niveau terminé, le suivant est à portée (« À faire » a le bouton). */
    objectifNiveau: [
        'On a tout fait ici ! On passe au niveau {pnj} ?',
        'Quel voyage ! Le niveau {pnj} nous attend.',
        'On tente le niveau {pnj} ? Touche « À faire ».',
    ],
    /** Destination terminée, la suivante attend. */
    objectifSortie: [
        'En route pour la suite du voyage, c’est {cote} !',
        'On a fini ici. Le départ, c’est {cote}.',
        'La suite du voyage nous attend : c’est {cote}.',
    ],
    /** Ce qui est déjà fait (#708), dit juste avant la suite : l'objet demandé est trouvé. */
    faitObjet: [
        '{avoir} trouvé {quoi} !',
        'C’est bon, {avoir} trouvé {quoi} !',
        'Bien joué, {avoir} trouvé {quoi} !',
    ],
    /** Le lieu à voir est vu, ou l'objet à examiner est déjà dans le carnet. */
    faitLieu: [
        '{avoir} vu {quoi} !',
        'C’est bon, {avoir} vu {quoi} !',
        'Bien joué, {avoir} vu {quoi} !',
    ],
    /** La suite, dans le panneau de l'étape : répondre au personnage. */
    suiteEtape: [
        'On peut répondre {a}.',
        'Il ne reste qu’à répondre {a}.',
        'À nous de répondre {a} !',
    ],
    /** L'objet trouvé est à donner. */
    suiteRapport: [
        'Montrons {a} ce qu’on a trouvé.',
        'Il ne reste qu’à montrer notre trouvaille {a}.',
        'On peut donner notre trouvaille {a}.',
    ],
    /** Un objet du carnet est peut-être le bon. */
    suiteCarnet: [
        'Regardons dans le carnet : un objet peut aider {pnj}.',
        'On a peut-être ce qu’il faut pour {pnj}. Quel objet choisir ?',
        'Un objet du carnet pourrait aider {pnj}. Lequel ?',
    ],
    /** Un lieu reste à voir avant de répondre. */
    suiteVoir: [
        'Allons voir {pnj}, maintenant.',
        'Il reste à voir {pnj}.',
        'La suite : aller voir {pnj}.',
    ],
    /** Mission proposée, dont une partie est déjà faite. */
    suiteMission: [
        'Cette mission est déjà bien commencée.',
        'C’est déjà ça de fait pour cette mission.',
        'On a pris de l’avance sur cette mission.',
    ],
    /**
     * Selon le vrai chemin (#779, src/logique/guidage.js), une seule fois par but. Textes validés par le porteur. La distance à marcher augmente :
     */
    detour: [
        'On s’éloigne. Appuie sur mon bouton, je te montre le chemin.',
    ],
    /** Bon chemin, qui éloigne d'abord du but (un bassin à contourner). */
    contourner: [
        'Il faut faire le tour : c’est le bon chemin !',
    ],
    /** Moins de 60 m à marcher. */
    approche: [
        'On approche !',
    ],
    /** Moins de 25 m. */
    presque: [
        'On y est presque !',
        'C’est tout près, regarde autour de toi.',
    ],
    /** Devant le personnage ou l'objet. */
    devant: [
        'C’est ici !',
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
        'L’objet qu’on nous demande reste à trouver. Regardons les lieux proches !',
        'Regarde dans ton carnet : tu l’as peut-être déjà ! Sinon, choisis un lieu proche.',
        'On n’a pas encore le bon objet. Quel lieu proche veux-tu voir ?',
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
    /** Il montre le chemin, mais le joueur regarde ailleurs : il l'attend à côté de lui. */
    tourne: [
        'C’est {cote} !',
        'Le chemin est {cote} !',
        'On va par là, {cote} !',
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
        'Hmm, je ne trouve pas le chemin. Avec mon bouton, choisis un lieu proche.',
        'Je ne vois pas comment y aller d’ici… Mon bouton montre les lieux proches.',
        'Le chemin est bloqué ! Mon bouton montre les lieux proches.',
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
    /** Mission au ton sobre (#724, `ton` de la configuration) : `<situation>Sobre` remplace `<situation>`, ni cri de joie ni plaisanterie. */
    etapeJusteSobre: [
        'C’est bien ça.',
        'Oui, c’est la bonne réponse.',
        'C’est juste. Continuons.',
    ],
    erreurSobre: [
        'Ce n’est pas ça. Prends ton temps.',
        'Relis bien la question.',
        'Essaie encore, sans te presser.',
    ],
    missionReussieSobre: [
        'Merci d’avoir écouté {pnj}.',
        'C’est important de le savoir.',
        'Je m’en souviendrai.',
    ],
    objetSobre: [
        'Lis bien sa page.',
        'Gardons-le dans le carnet.',
        'Prenons le temps de le lire.',
    ],
    suiteMissionSobre: [
        'Cette mission est déjà commencée.',
        'Une partie de la mission est déjà faite.',
        'La mission peut continuer d’ici.',
    ],
    faitObjetSobre: [
        '{avoir} trouvé {quoi}.',
        'C’est fait : {avoir} trouvé {quoi}.',
        'Voilà, {avoir} trouvé {quoi}.',
    ],
    faitLieuSobre: [
        '{avoir} vu {quoi}.',
        'C’est fait : {avoir} vu {quoi}.',
        'Voilà, {avoir} vu {quoi}.',
    ],
    partageMonumentsSobre: [
        'Vous pouvez vous partager les recherches. Ce que l’un trouve compte pour tous.',
    ],
    partageObjetSobre: [
        'Vous pouvez vous partager les recherches. Ce que l’un trouve compte pour tous.',
    ],
    /** Plus d'indice pour l'étape en cours. */
    plusIndice: [
        'Je n’ai plus d’indice pour cette étape. Tu vas y arriver !',
        'Plus d’indice, désolé… Relis bien la question.',
        'Je t’ai tout dit ! À toi de jouer.',
    ],
    /** « Ne me guide plus » (#709) : elle ne montre plus le chemin. */
    rien: [
        'D’accord, je reste près de toi.',
        'Pas de souci, je te suis.',
        'Je suis là si tu as besoin.',
    ],
};

const NEUTRE = { lieu: 'destination', quoi: 'ce qu’on nous demande', a: 'au personnage', avoir: 'on a', cote: 'par là' };

/** Remplace les `{…}` de `phrase` (une valeur absente laisse un texte neutre) ; la première lettre reste une majuscule. */
export function remplacer(phrase, valeurs = {}) {
    const texte = phrase.replace(/\{(nom|lieu|pnj|quoi|cote|avoir|a|loin|arret|descente|gain)\}/g, (_, cle) => valeurs[cle] ?? NEUTRE[cle] ?? 'ça');
    const dite = texte.trimStart(); // une valeur vide en tête
    return dite.charAt(0).toUpperCase() + dite.slice(1);
}

/**
 * Tireur de phrases : `dire(situation, valeurs)` rend une phrase de REPLIQUES[situation] (remplacements faits), jamais
 * la même que la dernière de cette situation (s'il y en a plusieurs) ; null pour une situation inconnue. `hasard()`
 * (0 ≤ x < 1) : Math.random par défaut, remplacé dans les tests. `sobre` : la version sobre de la situation, s'il y en a une.
 */
export function tireur(hasard = Math.random, repliques = REPLIQUES) {
    const dernieres = new Map();
    return {
        dire(situation0, valeurs = {}, { sobre = false } = {}) {
            const situation = sobre && repliques[`${situation0}Sobre`] ? `${situation0}Sobre` : situation0;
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
