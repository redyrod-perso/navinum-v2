/*
 * Les énigmes de la mission (#262), d'après la configuration de l'interactif et l'état de l'épreuve tenu par le
 * serveur. Fonctions pures, sans DOM : testées par `npm test`.
 *
 * Une énigme = des données (`enigmes` de la configuration) : le jeu ne connaît que des TYPES génériques d'affichage
 * (code, choix, ordre, association, zone). Ce qui est secret (solution, indices, explication, anecdote) n'arrive
 * jamais dans le navigateur : le serveur vérifie les réponses (`partie.verifier`) et révèle l'explication et
 * l'anecdote une fois l'énigme résolue (`etat.epreuve.resolus[].revele`).
 */

export const TYPES = Object.freeze(['code', 'choix', 'ordre', 'association', 'zone']);
export const GRILLE_DEFAUT = Object.freeze({ colonnes: 8, lignes: 5 });

const texte = (v, max = 1200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const textes = (v, max = 300) => (Array.isArray(v) ? v.map((t) => texte(t, max)).filter(Boolean) : []);
const entier = (v, min, max, defaut) => (Number.isInteger(v) ? Math.min(max, Math.max(min, v)) : defaut);

/**
 * Énigmes jouables de la configuration, dans l'ordre. `rang` = position dans la liste de la configuration : c'est le
 * rang de l'élément de l'épreuve côté serveur (`verifier(…, { element: rang })`), gardé même si une entrée
 * illisible est écartée. Une énigme sans type connu, sans titre ou sans ce que son type affiche est écartée.
 */
export function lireEnigmes(config) {
    const liste = Array.isArray(config?.enigmes) ? config.enigmes : [];
    const enigmes = [];
    liste.forEach((e, rang) => {
        if (!e || typeof e !== 'object') return;
        const enigme = {
            rang,
            id: texte(e.id, 40) || `enigme-${rang + 1}`,
            objet: texte(e.objet, 40),
            type: TYPES.includes(e.type) ? e.type : null,
            titre: texte(e.titre, 80),
            enonce: texte(e.enonce),
            choix: textes(e.choix, 160),
            associes: textes(e.associes, 160),
            image: texte(e.image, 200),
            texteImage: texte(e.texteImage, 300),
            colonnes: entier(e.colonnes, 2, 12, GRILLE_DEFAUT.colonnes),
            lignes: entier(e.lignes, 2, 10, GRILLE_DEFAUT.lignes),
            requiert: textes(e.requiert, 40),
            ensemble: e.ensemble === true,
        };
        if (enigme.type && enigme.titre && affichable(enigme)) enigmes.push(enigme);
    });
    return enigmes;
}

/** L'énigme a-t-elle ce que son type doit afficher ? */
function affichable(e) {
    switch (e.type) {
        case 'choix': return e.choix.length >= 2;
        case 'ordre': return e.choix.length >= 2;
        case 'association': return e.choix.length >= 2 && e.associes.length >= 2;
        case 'zone': return Boolean(e.image);
        default: return true;
    }
}

/** Énigmes cachées dans un objet de la salle. */
export function enigmesDe(enigmes, objet) {
    return enigmes.filter((e) => e.objet === objet);
}

/** Entrée de `epreuve.resolus` pour cette énigme (trouvée par l'équipe), ou null. */
export function resolution(enigme, epreuve) {
    return (epreuve?.resolus || []).find((r) => r.index === enigme.rang) ?? null;
}

/**
 * Statut d'une énigme pour ce joueur : `resolue`, `verrouillee` (une énigme qu'elle requiert n'est pas résolue :
 * le serveur refuse de la vérifier), `ouverte`, ou `hors` (pas d'épreuve : rien n'est vérifiable, entraînement hors
 * ligne).
 */
export function statut(enigme, epreuve) {
    if (!epreuve) return 'hors';
    if (resolution(enigme, epreuve)) return 'resolue';
    if ((epreuve.verrouilles || []).includes(enigme.rang)) return 'verrouillee';
    return 'ouverte';
}

/** Titres des énigmes requises encore à résoudre (pour « Résolvez d'abord … »). */
export function requisManquants(enigme, enigmes, epreuve) {
    return enigme.requiert
        .map((id) => enigmes.find((e) => e.id === id))
        .filter((e) => e && !resolution(e, epreuve))
        .map((e) => e.titre);
}

/** Énigmes résolues sur le total. */
export function progression(enigmes, epreuve) {
    return { resolues: enigmes.filter((e) => resolution(e, epreuve)).length, total: enigmes.length };
}

/** Débriefing d'une énigme résolue : qui l'a résolue, explication et anecdote révélées par le serveur ; sinon null. */
export function debriefing(enigme, epreuve) {
    const r = resolution(enigme, epreuve);
    if (!r) return null;
    return { joueur: r.joueur ?? null, explication: texte(r.revele?.explication), anecdote: texte(r.revele?.anecdote, 600) };
}

/**
 * Ce qui a changé entre deux états de l'épreuve : énigmes résolues (par qui) et énigmes qui viennent de s'ouvrir
 * pour ce joueur. Sert aux annonces (« Bob a résolu … », « Nouvelle énigme : … »).
 */
export function nouveautes(avant, apres, enigmes) {
    const resolues = enigmes
        .filter((e) => resolution(e, apres) && !resolution(e, avant))
        .map((e) => ({ enigme: e, joueur: resolution(e, apres).joueur ?? null }));
    const fermees = new Set(avant?.verrouilles || []);
    const ouvertes = avant
        ? enigmes.filter((e) => fermees.has(e.rang) && statut(e, apres) === 'ouverte')
        : [];
    return { resolues, ouvertes };
}

/** Libellé court d'un statut (liste des énigmes d'un objet). */
export function libelleStatut(s) {
    return { resolue: 'résolue', verrouillee: 'fermée', ouverte: 'à résoudre', hors: 'en équipe seulement' }[s] ?? '';
}

// --- Mission (#263) : titre, briefing, alertes de fin, bilan -----------------------------------------------------------

/** Mission par défaut : « La bibliothèque interdite », alertes à 15, 10 et 5 minutes de la fin. */
export const MISSION_DEFAUT = Object.freeze({
    titre: 'La bibliothèque interdite',
    briefing: '',
    alertes: Object.freeze([
        { restant: 900, texte: 'Plus que 15 minutes : les lumières des Archives commencent à faiblir.' },
        { restant: 600, texte: 'Plus que 10 minutes : la ventilation s’arrête, les portes vont se refermer.' },
        { restant: 300, texte: 'Plus que 5 minutes : l’alarme retentit, dépêchez-vous !' },
    ]),
});

/**
 * Titre, briefing et alertes de la mission (configuration `mission`), alertes triées de la plus lointaine à la plus
 * proche de la fin. Une alerte sans texte ou hors durée (secondes restantes ≤ 0) est écartée ; sans liste, celles par
 * défaut.
 */
export function lireMission(config) {
    const m = config?.mission && typeof config.mission === 'object' ? config.mission : {};
    const alertes = Array.isArray(m.alertes)
        ? m.alertes.filter((a) => Number.isInteger(a?.restant) && a.restant > 0 && texte(a.texte, 300))
            .map((a) => ({ restant: a.restant, texte: texte(a.texte, 300) }))
        : MISSION_DEFAUT.alertes.map((a) => ({ ...a }));
    return {
        titre: texte(m.titre, 80) || MISSION_DEFAUT.titre,
        briefing: texte(m.briefing, 1500),
        alertes: alertes.sort((a, b) => b.restant - a.restant),
    };
}

/**
 * Alerte à donner en passant de `avant` à `apres` secondes restantes (la plus proche de la fin si plusieurs), ou null.
 * Premier tic (`avant` infini : entrée ou retour en cours de partie) : aucune alerte rattrapée.
 */
export function alerteEntre(alertes, avant, apres) {
    if (!Number.isFinite(avant)) return null;
    const franchies = alertes.filter((a) => avant > a.restant && apres <= a.restant);
    return franchies.length ? franchies[franchies.length - 1] : null;
}

/**
 * Bilan de fin de partie d'après l'état publié : énigmes résolues, indices demandés et réponses fausses de toute
 * l'équipe, durée jouée (ms, du début à la fin de l'épreuve), et pour chaque joueur les énigmes qu'il a résolues.
 */
export function bilan(etat, enigmes) {
    const ep = etat?.epreuve ?? null;
    const joueurs = etat?.joueurs ?? [];
    const { resolues, total } = progression(enigmes, ep);
    const somme = (champ) => joueurs.reduce((n, j) => n + (Number.isInteger(j[champ]) ? j[champ] : 0), 0);
    const fin = Number.isFinite(ep?.fin) ? ep.fin : null;
    return {
        resolues,
        total,
        indices: somme('indices'),
        erreurs: somme('erreurs'),
        duree: fin !== null && Number.isFinite(etat?.debut) ? Math.max(0, fin - etat.debut) : null,
        parJoueur: joueurs.map((j) => ({
            nom: j.nom,
            moi: Boolean(j.moi),
            resolues: enigmes.filter((e) => resolution(e, ep)?.joueur === j.nom).map((e) => e.titre),
        })),
    };
}

/** Durée (ms) → « 12 min 05 s ». */
export function formaterDuree(ms) {
    const s = Math.max(0, Math.round(ms / 1000));
    return `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s`;
}

/**
 * Issue de la mission pour l'écran de fin (#370) : gagnée ou non, titre et phrase de résumé. `e` : état de la partie
 * (`epreuve`, `gagnant`, `moi`) ; `seul` : entraînement (un seul joueur dans la partie). Mode coopératif : le
 * résultat du serveur ; sinon, toutes les énigmes résolues. Course à plusieurs : qui la gagne.
 * @returns {{ gagne: boolean, titre: string, resume: string }}
 */
export function issueMission(e, enigmes, { seul }) {
    const ep = e.epreuve;
    const { resolues, total } = progression(enigmes, ep);
    const gagne = ep?.mode === 'cooperatif' ? ep.resultat === 'gagne' : resolues === total;
    const titre = gagne ? 'Mission accomplie !' : 'Temps écoulé';
    const resume = ep?.mode === 'course' && !seul
        ? (e.gagnant ? `${e.gagnant === e.moi ? 'Vous gagnez' : `${e.gagnant} gagne`} la course aux énigmes.` : 'Égalité : pas de gagnant.')
        : `${seul ? 'Entraînement' : 'Équipe'} : ${resolues} énigme${resolues > 1 ? 's' : ''} résolue${resolues > 1 ? 's' : ''} sur ${total}.`;
    return { gagne, titre, resume };
}
