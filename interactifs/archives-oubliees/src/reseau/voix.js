/*
 * Messages vocaux de l'équipe (#293, module api.voix de la librairie, #265) : ce qu'affiche le jeu, sans DOM ni réseau
 * (testé par npm test). Le micro, l'envoi et la lecture sont faits par la librairie ; le jeu ne fait que l'affichage.
 */

/** Touche à maintenir pour parler : libre (déplacements ZQSD / WASD / flèches, Entrée, signaux 1 à 4, I, Échap). */
export const TOUCHE_PARLER = 'v';

/**
 * Bouton « Parler » d'après l'état de `api.voix` : visible seulement en équipe (jamais en entraînement seul), quand
 * la voix est permise (musée, mode borne, au moins deux joueurs) ou que l'enregistrement est en cours.
 * @returns {{ visible: boolean, texte: string, titre: string }}
 */
export function boutonParler(etatVoix, { multi = false, entrainement = false } = {}) {
    const titre = `Maintenir pour parler à l’équipe (touche ${TOUCHE_PARLER.toUpperCase()})`;
    if (!multi || entrainement || !etatVoix || (!etatVoix.disponible && !etatVoix.micro)) {
        return { visible: false, texte: 'Parler', titre };
    }
    if (etatVoix.enregistre) {
        const secondes = Math.max(0, Math.ceil((etatVoix.restant ?? 0) / 1000));
        return { visible: true, texte: `Relâcher pour envoyer · ${secondes} s`, titre };
    }
    if (etatVoix.micro) return { visible: true, texte: 'Micro…', titre };
    if (etatVoix.envoi) return { visible: true, texte: 'Envoi…', titre };
    return { visible: true, texte: 'Parler', titre };
}

/** Libellé d’un coéquipier au-dessus de son personnage : « 🔊 » pendant qu’on entend son message. */
export function libelleJoueur(nom, { present = true, parle = false } = {}) {
    if (parle) return `🔊 ${nom}`;
    return present ? nom : `${nom} (déconnecté)`;
}

/** Libellé du joueur de cette page. */
export function libelleMoi(nom, { enregistre = false } = {}) {
    return enregistre ? `🎙 ${nom}` : nom;
}

/** Phrase du journal (annoncée aux lecteurs d'écran) quand un message d'un coéquipier commence. */
export function phraseParole(joueur) {
    return `${joueur} parle (message vocal).`;
}

/** Phrase du journal quand un message arrive alors que le son est coupé. */
export function phraseMessageMuet(joueur) {
    return `${joueur} a envoyé un message vocal (son coupé).`;
}

/** Durée lisible d'un message : « 4 s ». */
export function dureeLisible(ms) {
    return Number.isFinite(ms) && ms > 0 ? `${Math.max(1, Math.round(ms / 1000))} s` : '';
}

/**
 * Dernier message reçu d'un coéquipier, à signaler au besoin : on garde le dernier (pas les siens). `signale` passe à
 * true quand le joueur l'a signalé.
 */
export function dernierMessage(precedent, message) {
    if (!message || message.moi || typeof message.joueur !== 'string' || typeof message.url !== 'string') return precedent;
    return { joueur: message.joueur, url: message.url, duree: message.duree, signale: false };
}

/** Message à afficher après une erreur de la voix (décrite par `erreurs.decrire`). */
export function messageErreurVoix(info) {
    if (info?.code === 'MICRO_INDISPONIBLE') {
        return 'Micro inaccessible : autorisez le micro dans le navigateur pour parler à l’équipe. Le jeu continue sans.';
    }
    if (info?.code === 'TROP_DE_REQUETES') return 'Message vocal non envoyé : attendez quelques secondes entre deux messages.';
    if (info?.code === 'PARTIE_TERMINEE') return 'Message vocal non envoyé : la partie est terminée.';
    return `Message vocal non envoyé : ${info?.message ?? 'erreur inattendue'}`;
}

/**
 * Qui parle a-t-il changé ? Rend le nom du joueur dont le message commence (à annoncer), ou null.
 */
export function debutParole(avant, apres) {
    return apres && apres !== avant ? apres : null;
}
