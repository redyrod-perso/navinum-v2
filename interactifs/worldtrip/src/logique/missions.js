/*
 * Missions (#392) : confiées par les PNJ d'une destination, faites d'étapes jugées par l'épreuve du serveur. Sans DOM
 * ni moteur 3D (testé par `npm test`).
 *
 * - Une mission = une partie solo : épreuve `/destinations/<d>/missions/<m>/etapes` (`cleEpreuve()`), dont chaque étape
 *   est un élément ; sa `solution` (le numéro du bon choix), ses `indices` et son `explication` sont des champs secrets
 *   de la configuration : ils n'arrivent jamais dans le navigateur (le serveur les retire), sauf l'explication,
 *   révélée par le serveur (`revele`) une fois l'étape réussie, et les indices, un par un, à la demande.
 * - Les étapes se jouent dans l'ordre : le jeu vise toujours l'étape en cours (`verifier(…, { element })`). Le serveur
 *   ne connaît pas l'ordre (pas de `requiert`) : l'étape en cours est le nombre d'étapes réussies, le score de la partie.
 * - Le rang d'une étape est celui de la configuration : une étape invalide ne peut donc pas être sautée sans décaler
 *   les suivantes, c'est la mission entière qui est ignorée (et signalée en mode debug).
 */

/** Bornes (schéma de la configuration, revérifiées ici). */
export const BORNES_MISSIONS = { parDestination: 3, etapes: 5, choixMin: 2, choixMax: 4 };

/** Types d'étapes de la partie 1 (la collecte arrive en partie 2). */
export const TYPES_ETAPES = {
    quiz: { libelle: 'Quiz : une question et ses choix', pour: ['pnj', 'objet'] },
    dialogue: { libelle: 'Dialogue : une réplique et les réponses du joueur', pour: ['pnj'] },
};

/** Identifiant d'une mission : court, stable (il garde la progression du joueur). */
export const ID_MISSION = /^[a-z0-9-]{1,30}$/;

const texte = (valeur, max) => (typeof valeur === 'string' ? valeur.trim().slice(0, max) : '');
const objet = (valeur) => (valeur && typeof valeur === 'object' && !Array.isArray(valeur) ? valeur : {});
const liste = (valeur) => (Array.isArray(valeur) ? valeur : []);

/** Pointeur JSON de l'épreuve d'une mission (rangs de la configuration, pas ceux du voyage revérifié). */
export const cleEpreuve = (mission) => `/destinations/${mission.destination}/missions/${mission.index}/etapes`;

/** Étape de la configuration → étape sûre, ou un message (texte) si elle est invalide. */
function lireEtape(e0, n, { pointDe, pnjMission }) {
    const e = objet(e0);
    if (!Object.hasOwn(TYPES_ETAPES, e.type)) return `étape ${n} : type « ${e.type} » inconnu`;
    const consigne = texte(e.consigne, 120);
    const question = texte(e.texte, 400);
    if (!consigne || !question) return `étape ${n} : consigne ou texte vide`;
    const point = e.emplacement === undefined || e.emplacement === '' ? pnjMission : pointDe(e.emplacement);
    if (!point) return `étape ${n} : emplacement « ${e.emplacement} » sans personnage ni objet dans cette destination`;
    if (!TYPES_ETAPES[e.type].pour.includes(point.type)) return `étape ${n} : un ${e.type} se joue avec un personnage`;
    const choix = liste(e.choix).map((c) => objet(c)).map((c) => ({ texte: texte(c.texte, 120), reaction: texte(c.reaction, 300) }));
    if (choix.length < BORNES_MISSIONS.choixMin || choix.length > BORNES_MISSIONS.choixMax) {
        return `étape ${n} : ${BORNES_MISSIONS.choixMin} à ${BORNES_MISSIONS.choixMax} choix attendus`;
    }
    // Le joueur répond par le numéro du choix : un choix vide ne peut pas être retiré sans changer les numéros
    if (choix.some((c) => !c.texte)) return `étape ${n} : un choix sans texte`;
    return { type: e.type, consigne, texte: question, point: point.id, choix };
}

/**
 * Missions d'une destination (`d.missions` de la configuration) → [{ id, destination, index, pnj, titre,
 * introduction, conclusion, etapes }]. `destination` et `index` : rangs dans la configuration (pointeur de l'épreuve).
 * `points` : les points d'intérêt déjà posés de la destination ; `emplacementDe(valeur)` : l'emplacement de la scène
 * désigné par une valeur de la configuration ; `ids` : identifiants déjà pris dans le voyage (complété ici). Une
 * mission invalide est ignorée : `signaler(message)`.
 */
export function lireMissions(valeur, { destination, points, emplacementDe, ids = new Set(), signaler = () => {} }) {
    const missions = [];
    const toutes = liste(valeur);
    if (toutes.length > BORNES_MISSIONS.parDestination) signaler(`au plus ${BORNES_MISSIONS.parDestination} missions, les suivantes sont ignorées`);
    const pointDe = (v) => points.find((p) => p.type !== 'sortie' && p.id === emplacementDe(v)) ?? null;
    toutes.slice(0, BORNES_MISSIONS.parDestination).forEach((m0, index) => {
        const m = objet(m0);
        const ici = (message) => signaler(`mission ${index + 1} : ${message}`);
        if (typeof m.id !== 'string' || !ID_MISSION.test(m.id)) return ici(`identifiant « ${m.id} » invalide`);
        if (ids.has(m.id)) return ici(`identifiant « ${m.id} » déjà pris`);
        const pnj = pointDe(m.pnj);
        if (!pnj || pnj.type !== 'pnj') return ici(`aucun personnage sur l'emplacement « ${m.pnj} »`);
        const etapes0 = liste(m.etapes);
        if (!etapes0.length || etapes0.length > BORNES_MISSIONS.etapes) return ici(`1 à ${BORNES_MISSIONS.etapes} étapes attendues`);
        const etapes = etapes0.map((e, k) => lireEtape(e, k + 1, { pointDe, pnjMission: pnj }));
        const erreur = etapes.find((e) => typeof e === 'string');
        if (erreur) return ici(erreur);
        ids.add(m.id);
        missions.push({
            id: m.id,
            destination,
            index,
            pnj: pnj.id,
            titre: texte(m.titre, 60) || 'Mission',
            introduction: texte(m.introduction, 600),
            conclusion: texte(m.conclusion, 600),
            etapes,
        });
        return null;
    });
    return missions;
}

/** Toutes les missions du voyage, dans l'ordre. */
export const missionsDuVoyage = (voyage) => voyage.flatMap((d) => d.missions ?? []);

/** Mission d'une partie retrouvée (reprise) : même épreuve et même identifiant (variante), sinon null. */
export function missionDeLaPartie(voyage, etat) {
    const cle = etat?.epreuve?.cle;
    return missionsDuVoyage(voyage).find((m) => cleEpreuve(m) === cle && m.id === etat.variante) ?? null;
}

/** Étape en cours (rang) d'après l'état de la partie : le nombre d'étapes réussies (score du joueur), borné. */
export function etapeDeLaPartie(mission, etat) {
    const score = Number.isInteger(etat?.score) ? etat.score : 0;
    return Math.max(0, Math.min(score, mission.etapes.length));
}

/**
 * Point où se joue l'étape `rang` : celui de la configuration, sauf un objet déjà mis dans le carnet (il a quitté la
 * scène) : l'étape se joue alors avec le PNJ de la mission.
 */
export function lieuDeLEtape(mission, rang, ramasses = []) {
    const { point } = mission.etapes[rang];
    return ramasses.includes(point) ? mission.pnj : point;
}

/**
 * Ce que propose un point d'intérêt : `{ etape: rang, mission }` s'il accueille l'étape en cours, `{ offre: mission }`
 * pour un PNJ qui a une mission à confier (ni réussie, ni en cours), sinon null.
 * `suivi` : { reussies: [{ id }], enCours: { id, etape } | null } ; `ramasses` : objets de la destination dans le carnet.
 */
export function missionAuPoint(destination, point, suivi, ramasses = []) {
    const missions = destination.missions ?? [];
    const enCours = suivi.enCours ? missions.find((m) => m.id === suivi.enCours.id) : null;
    if (enCours && suivi.enCours.etape < enCours.etapes.length && lieuDeLEtape(enCours, suivi.enCours.etape, ramasses) === point.id) {
        return { etape: suivi.enCours.etape, mission: enCours };
    }
    if (point.type !== 'pnj') return null;
    const reussies = new Set(suivi.reussies.map((r) => r.id));
    const offre = missions.find((m) => m.pnj === point.id && !reussies.has(m.id) && m.id !== suivi.enCours?.id);
    return offre ? { offre } : null;
}

/** Bandeau du HUD : { titre, etape (1…n), total, consigne, faites } de la mission en cours, ou null. */
export function bandeauDeMission(mission, rang) {
    if (!mission) return null;
    const r = Math.min(rang, mission.etapes.length - 1);
    return { titre: mission.titre, etape: r + 1, total: mission.etapes.length, consigne: mission.etapes[r].consigne, faites: rang };
}

/* ---------------------------------------------------------------------------------------------------------------
 * Mémoire (`api.memoire`, 4 Ko au plus, mesurés par Navinum sur le JSON de PHP) : { reussies: [{ id, i, e }],
 * enCours: { id, etape, essais, indices, e, n } | null }. `reussies` dans l'ordre où le joueur les a finies ; `i` : indices
 * demandés ; `e` : explications découvertes (textes révélés par le serveur, à relire). `enCours` : la mission dont la
 * partie est en cours (reprise par `partie.reprendre()`), avec les choix déjà essayés et les indices déjà révélés de
 * l'étape en cours (le serveur compte les indices, il ne les redonne pas), et `n` les indices demandés pour la mission.
 * ------------------------------------------------------------------------------------------------------------- */

/** Taille du JSON comme la mesure Navinum (`json_encode` de PHP : `/` échappé, tout caractère non ASCII en \uXXXX). */
export function tailleJson(valeur) {
    let n = 0;
    for (const c of JSON.stringify(valeur)) {
        const code = c.codePointAt(0);
        n += code > 0xffff ? 12 : code > 127 ? 6 : c === '/' ? 2 : 1;
    }
    return n;
}

const textes = (valeur, max, nombre) => liste(valeur).filter((t) => typeof t === 'string' && t).map((t) => t.slice(0, max)).slice(0, nombre);
const entierBorne = (valeur, min, max) => (Number.isInteger(valeur) && valeur >= min && valeur <= max ? valeur : min);

/** Suivi des missions lu dans la mémoire (ou absent) : seules les missions encore dans la configuration restent. */
export function lireSuivi(valeur, voyage) {
    const v = objet(valeur);
    const connues = new Map(missionsDuVoyage(voyage).map((m) => [m.id, m]));
    const vues = new Set();
    const reussies = liste(v.reussies).map(objet).filter((r) => {
        if (!connues.has(r.id) || vues.has(r.id)) return false;
        vues.add(r.id);
        return true;
    }).map((r) => ({ id: r.id, i: entierBorne(r.i, 0, 99), e: textes(r.e, 600, BORNES_MISSIONS.etapes) }));
    const c = objet(v.enCours);
    const mission = connues.get(c.id);
    const enCours = mission && !vues.has(c.id) ? {
        id: c.id,
        etape: entierBorne(c.etape, 0, mission.etapes.length - 1),
        essais: liste(c.essais).filter((n) => Number.isInteger(n) && n >= 1 && n <= BORNES_MISSIONS.choixMax),
        indices: textes(c.indices, 300, 10),
        e: textes(c.e, 600, BORNES_MISSIONS.etapes),
        n: entierBorne(c.n, 0, 99),
    } : null;
    return { reussies, enCours };
}

/** Suivi → objet à écrire. */
export function suiviAEcrire({ reussies, enCours }) {
    return {
        reussies: reussies.map((r) => ({ id: r.id, i: r.i, e: [...r.e] })),
        enCours: enCours ? { id: enCours.id, etape: enCours.etape, essais: [...enCours.essais], indices: [...enCours.indices], e: [...enCours.e], n: enCours.n } : null,
    };
}

/**
 * Garde l'état sous `max` octets : les explications des missions réussies les plus anciennes sont retirées d'abord
 * (la réussite reste) ; en dernier recours, celles de la mission en cours. Rend un nouvel état.
 */
export function borner(etat, max) {
    if (tailleJson(etat) <= max) return etat;
    const copie = JSON.parse(JSON.stringify(etat));
    const { missions } = copie;
    for (const r of missions?.reussies ?? []) {
        if (!r.e.length) continue;
        r.e = [];
        if (tailleJson(copie) <= max) return copie;
    }
    if (missions?.enCours) {
        missions.enCours.e = [];
        missions.enCours.indices = [];
    }
    return copie;
}

/** Une étape réussie : explication gardée, étape suivante (essais et indices remis à zéro). Rend un nouveau suivi. */
export function etapeReussie(suivi, explication) {
    const c = suivi.enCours;
    return { ...suivi, enCours: { ...c, etape: c.etape + 1, essais: [], indices: [], e: [...c.e, explication].filter(Boolean) } };
}

/** Un indice révélé pour l'étape en cours : gardé (à réafficher après un rechargement) et compté. */
export function indiceRevele(suivi, texteIndice) {
    const c = suivi.enCours;
    return { ...suivi, enCours: { ...c, indices: [...c.indices, texteIndice], n: c.n + 1 } };
}

/** Un choix faux essayé à l'étape en cours (grisé, même après un rechargement). */
export function choixEssaye(suivi, numero) {
    const c = suivi.enCours;
    return c.essais.includes(numero) ? suivi : { ...suivi, enCours: { ...c, essais: [...c.essais, numero] } };
}

/** Nouvelle mission en cours (acceptée), à sa première étape. */
export const missionAcceptee = (suivi, mission) => ({ ...suivi, enCours: { id: mission.id, etape: 0, essais: [], indices: [], e: [], n: 0 } });

/** Mission finie : elle passe dans les réussies (indices comptés), plus de mission en cours. */
export function missionReussie(suivi) {
    const c = suivi.enCours;
    return { reussies: [...suivi.reussies.filter((r) => r.id !== c.id), { id: c.id, i: c.n, e: [...c.e] }], enCours: null };
}
