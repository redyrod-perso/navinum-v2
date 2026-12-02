/*
 * Signaux prédéfinis entre joueurs (pas de texte libre : public mineur). Chacun porte un point de la salle : la
 * position de celui qui l'envoie (« Viens ici », « J'ai trouvé », « Aide-moi ») ou le point choisi (repère). Sans DOM
 * ni Phaser : testé par `npm test`.
 */

/** Catalogue : type du signal (envoyé par `partie.signaler`) → libellé affiché et annoncé. */
export const SIGNAUX = Object.freeze({
    'viens-ici': Object.freeze({ libelle: 'Viens ici', icone: '➜' }),
    trouve: Object.freeze({ libelle: 'J’ai trouvé', icone: '★' }),
    aide: Object.freeze({ libelle: 'Aide-moi', icone: '?' }),
    repere: Object.freeze({ libelle: 'Repère', icone: '✚' }),
});

/** Durée d'affichage d'un signal (ms) et délai minimal entre deux signaux du même type envoyés par ce joueur. */
export const DUREE_SIGNAL = 5000;
export const ATTENTE_SIGNAL = 1500;

/**
 * Données d'un signal : { x, y } en centièmes de tuile, l'objet à portée s'il y en a un (« J'ai trouvé ») et la salle
 * où il est posé (`s`, #263).
 */
export function encoderSignal({ x, y }, objet = null, salle = null) {
    return {
        x: Math.round(x * 100), y: Math.round(y * 100),
        ...(objet ? { objet: String(objet).slice(0, 40) } : {}),
        ...(salle ? { s: String(salle).slice(0, 40) } : {}),
    };
}

/**
 * Lit un signal reçu (venu d'un autre navigateur : jamais de confiance). Rend { type, libelle, icone, x, y, objet,
 * salle } ou null pour un type inconnu ou des données invalides. Les coordonnées sont bornées à la salle de la page :
 * un signal posé dans une autre salle (`salle` différente) ne se dessine pas, il s'annonce.
 */
export function lireSignal(type, donnees, largeur, hauteur) {
    const def = Object.hasOwn(SIGNAUX, type) ? SIGNAUX[type] : null;
    if (!def || !donnees || typeof donnees !== 'object') return null;
    const x = Number(donnees.x) / 100;
    const y = Number(donnees.y) / 100;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    return {
        type,
        libelle: def.libelle,
        icone: def.icone,
        x: Math.min(largeur, Math.max(0, x)),
        y: Math.min(hauteur, Math.max(0, y)),
        objet: typeof donnees.objet === 'string' ? donnees.objet.slice(0, 40) : null,
        salle: typeof donnees.s === 'string' && donnees.s ? donnees.s.slice(0, 40) : null,
    };
}

/**
 * File des signaux affichés : un seul par joueur et par type (le nouveau remplace l'ancien), chacun pendant `duree`,
 * `max` au plus (les plus anciens partent d'abord).
 */
export function creerFileSignaux({ duree = DUREE_SIGNAL, max = 12 } = {}) {
    let signaux = [];
    return {
        /** Ajoute le signal de `joueur` à l'heure `t` ; rend { cle, remplace } (clé du signal remplacé ou retiré, sinon null). */
        ajouter(joueur, signal, t) {
            const cle = `${joueur}|${signal.type}`;
            const avant = signaux.find((s) => s.cle === cle);
            signaux = signaux.filter((s) => s.cle !== cle);
            signaux.push({ ...signal, joueur, cle, fin: t + duree });
            const retires = [];
            while (signaux.length > max) retires.push(signaux.shift().cle);
            return { cle, remplace: avant ? avant.cle : null, retires };
        },
        /** Retire les signaux échus à l'heure `t` ; rend leurs clés. */
        expirer(t) {
            const finis = signaux.filter((s) => s.fin <= t).map((s) => s.cle);
            signaux = signaux.filter((s) => s.fin > t);
            return finis;
        },
        /** Retire les signaux d'un joueur parti ; rend leurs clés. */
        retirerJoueur(joueur) {
            const siens = signaux.filter((s) => s.joueur === joueur).map((s) => s.cle);
            signaux = signaux.filter((s) => s.joueur !== joueur);
            return siens;
        },
        /** Signaux affichés, du plus ancien au plus récent. */
        actifs() {
            return signaux.map((s) => ({ ...s }));
        },
    };
}

/** Anti-répétition côté envoi : un même signal au plus toutes les `attente` ms. */
export function creerLimiteur(attente = ATTENTE_SIGNAL) {
    const derniers = new Map();
    return {
        /** Le signal `type` peut-il partir à l'heure `t` ? (Si oui, l'heure est retenue.) */
        autoriser(type, t) {
            const avant = derniers.get(type);
            if (avant !== undefined && t - avant < attente) return false;
            derniers.set(type, t);
            return true;
        },
    };
}
