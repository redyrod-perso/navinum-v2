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
 * - Réponse envoyée au serveur : le numéro du choix (quiz, dialogue), ou l'emplacement « scène/emplacement » de l'objet
 *   donné (collecte, partie 2) ; `solution` en accepte un ou plusieurs.
 * - Mini-jeu (#850) : rien à répondre, le joueur réussit en jouant, ou passe. Une étape passée est réglée sans point : elle
 *   avance la mission comme une étape réussie (`epreuve.passes`).
 */

import { essaiPerdu, lireMiniJeu } from './mini-jeux.js';

/** Bornes (schéma de la configuration, revérifiées ici) ; 8 missions par destination, tous niveaux de difficulté compris (#573). */
export const BORNES_MISSIONS = { parDestination: 8, etapes: 5, choixMin: 2, choixMax: 4, enChemin: 4 };

/** Types d'étapes : `pour` = où elle se joue (un personnage, un objet). */
export const TYPES_ETAPES = {
    quiz: { libelle: 'Quiz : une question et ses choix', pour: ['pnj', 'objet'] },
    dialogue: { libelle: 'Dialogue : une réplique et les réponses du joueur', pour: ['pnj'] },
    collecte: { libelle: 'Collecte : rapporter un objet à un personnage', pour: ['pnj'] },
    'mini-jeu': { libelle: 'Mini-jeu : réussir un petit jeu d’adresse', pour: ['pnj'] },
};

/**
 * Rayon (m) de l'endroit où chercher (`ouChercher` d'une collecte, #673) : un objet ramassé dedans vaut d'être montré au
 * personnage. Le jeu ne sait pas lequel est le bon (secret du serveur).
 */
export const RAYON_RECHERCHE = 15;

/** Réaction d'un personnage à un objet qui n'est pas le bon, quand la configuration n'en donne pas. */
export const REACTION_COLLECTE = 'Merci, mais ce n’est pas ce que je cherche. Garde-le !';

/** Identifiant d'une mission : court, stable (il garde la progression du joueur). */
export const ID_MISSION = /^[a-z0-9-]{1,30}$/;

const texte = (valeur, max) => (typeof valeur === 'string' ? valeur.trim().slice(0, max) : '');
const objet = (valeur) => (valeur && typeof valeur === 'object' && !Array.isArray(valeur) ? valeur : {});
const liste = (valeur) => (Array.isArray(valeur) ? valeur : []);

/** Pointeur JSON de l'épreuve d'une mission (rangs de la configuration, pas ceux du voyage revérifié). */
export const cleEpreuve = (mission) => `/destinations/${mission.destination}/missions/${mission.index}/etapes`;

/**
 * Collecte : réaction par défaut et réactions par objet (`reactions: [{ objet, reaction }]`, clés : identifiants des
 * points), seulement pour les objets de la destination. `ouChercher` (#673) : l'endroit où chercher l'objet, un emplacement
 * de la scène → { id, x, z }, ou null (absent, ou inconnu de la scène : signalé).
 */
function lireCollecte(e, n, { pointDe, objets, lieuDe, signaler }) {
    if (!objets.length) return `étape ${n} : une collecte demande au moins un objet dans la destination`;
    const reactions = {};
    for (const r of liste(e.reactions).map(objet)) {
        const p = pointDe(r.objet);
        const t = texte(r.reaction, 300);
        if (p?.type === 'objet' && t) reactions[p.id] = t;
    }
    const lieu = e.ouChercher ? lieuDe(e.ouChercher) : null;
    if (e.ouChercher && !lieu) signaler(`étape ${n} : endroit où chercher « ${e.ouChercher} » inconnu de cette destination`);
    return { choix: [], reaction: texte(e.reaction, 300), reactions, ouChercher: lieu && { id: lieu.id, x: lieu.x, z: lieu.z } };
}

/**
 * Ce qu'il faut faire avant de répondre à un quiz ou à un dialogue (#690), facultatif : `ouChercher`, un objet à ramasser d'abord
 * (« Lis le billet, puis réponds »), ou `aVoir`, un lieu de la carte à découvrir d'abord (« Va voir les colonnes, puis réponds »).
 * Ce qui ne peut pas se faire dans cette scène à ce niveau est ignoré et signalé : l'objectif ne resterait pas bloqué dessus.
 */
function lireAvant(e, n, { objets, lieuDe, aVoirDe, signaler }) {
    const lieu = e.ouChercher ? lieuDe(e.ouChercher) : null;
    const objetLa = lieu && objets.some((p) => Math.hypot(p.x - lieu.x, p.z - lieu.z) <= RAYON_RECHERCHE);
    if (e.ouChercher && !objetLa) signaler(`étape ${n} : aucun objet où chercher « ${e.ouChercher} »`);
    const aVoir = e.aVoir ? aVoirDe(e.aVoir) : null;
    if (e.aVoir && !aVoir) signaler(`étape ${n} : lieu à voir « ${e.aVoir} » inconnu de cette destination à ce niveau`);
    // Lieu à traverser en allant répondre (#868), jamais obligatoire ; absent à ce niveau : le joueur va droit au personnage
    const passerPar = e.passerPar ? aVoirDe(e.passerPar) : null;
    if (e.passerPar && !passerPar) signaler(`étape ${n} : lieu où passer « ${e.passerPar} » inconnu de cette destination à ce niveau`);
    return { ...(objetLa ? { ouChercher: { id: lieu.id, x: lieu.x, z: lieu.z } } : {}), ...(aVoir ? { aVoir } : {}), ...(passerPar ? { passerPar: passerPar.id } : {}) };
}

/** Étape de la configuration → étape sûre, ou un message (texte) si elle est invalide. */
function lireEtape(e0, n, { pointDe, pnjMission, objets, lieuDe, aVoirDe, signaler }) {
    const e = objet(e0);
    if (!Object.hasOwn(TYPES_ETAPES, e.type)) return `étape ${n} : type « ${e.type} » inconnu`;
    const consigne = texte(e.consigne, 120);
    const question = texte(e.texte, 400);
    if (!consigne || !question) return `étape ${n} : consigne ou texte vide`;
    const point = e.emplacement === undefined || e.emplacement === '' ? pnjMission : pointDe(e.emplacement);
    if (!point) return `étape ${n} : emplacement « ${e.emplacement} » sans personnage ni objet dans cette destination`;
    if (!TYPES_ETAPES[e.type].pour.includes(point.type)) return `étape ${n} : une étape « ${e.type} » se joue avec un personnage`;
    // Réplique du compagnon (#484), publique et facultative
    const replique = texte(e.replique, 200);
    // Nom court de l'objet à trouver, pour la ligne « À faire » (#690), public et facultatif
    const aChercher = texte(e.aChercher, 40);
    const commun = { type: e.type, consigne, texte: question, point: point.id, ...(replique ? { replique } : {}), ...(aChercher ? { aChercher } : {}) };
    if (e.type === 'collecte') {
        const collecte = lireCollecte(e, n, { pointDe, objets, lieuDe, signaler });
        return typeof collecte === 'string' ? collecte : { ...commun, ...collecte };
    }
    if (e.type === 'mini-jeu') {
        const miniJeu = lireMiniJeu(e.miniJeu);
        if (!miniJeu) return `étape ${n} : mini-jeu « ${objet(e.miniJeu).jeu} » inconnu`;
        return { ...commun, choix: [], miniJeu, ...lireAvant(e, n, { objets, lieuDe, aVoirDe, signaler }) };
    }
    const choix = liste(e.choix).map((c) => objet(c)).map((c) => ({ texte: texte(c.texte, 120), reaction: texte(c.reaction, 300) }));
    if (choix.length < BORNES_MISSIONS.choixMin || choix.length > BORNES_MISSIONS.choixMax) {
        return `étape ${n} : ${BORNES_MISSIONS.choixMin} à ${BORNES_MISSIONS.choixMax} choix attendus`;
    }
    // Le joueur répond par le numéro du choix : un choix vide ne peut pas être retiré sans changer les numéros
    if (choix.some((c) => !c.texte)) return `étape ${n} : un choix sans texte`;
    return { ...commun, choix, ...lireAvant(e, n, { objets, lieuDe, aVoirDe, signaler }) };
}

/**
 * Missions d'une destination (`d.missions` de la configuration) → [{ id, destination, index, pnj, titre,
 * introduction, conclusion, conclusionSiPasse? (dite à la place si une étape a été passée), sobre? (ton de la mission, #724), proposerVehicule? et signalerObjet? (#811), enChemin? (lieux dont la page est à découvrir en allant voir ce personnage, #759), etapes }]. `destination` et `index` : rangs dans la configuration (pointeur de l'épreuve).
 * `points` : les points d'intérêt déjà posés de la destination ; `emplacementDe(valeur)` : l'emplacement de la scène
 * désigné par une valeur de la configuration ; `emplacements` : ceux de la scène ([{ id, x, z }], où chercher) ; `lieux` : lieux de la carte à ce niveau ([{ id, x, z, nom }], à voir) ; `ids` : identifiants déjà pris dans le voyage (complété ici) ;
 * `garder(m)` : la mission est-elle du niveau joué (#573) ? Une mission d'un autre niveau est passée sans changer
 * l'`index` des suivantes, et son identifiant reste pris (il garde la progression du joueur à tous les niveaux). Une
 * mission invalide est ignorée : `signaler(message)`.
 */
export function lireMissions(valeur, { destination, points, emplacementDe, emplacements = [], lieux = [], ids = new Set(), garder = () => true, signaler = () => {} }) {
    const missions = [];
    const toutes = liste(valeur);
    if (toutes.length > BORNES_MISSIONS.parDestination) signaler(`au plus ${BORNES_MISSIONS.parDestination} missions, les suivantes sont ignorées`);
    const pointDe = (v) => points.find((p) => p.type !== 'sortie' && p.id === emplacementDe(v)) ?? null;
    const lieuDe = (v) => emplacements.find((e) => e.id === emplacementDe(v)) ?? null;
    const aVoirDe = (v) => lieux.find((l) => l.id === emplacementDe(v)) ?? null;
    toutes.slice(0, BORNES_MISSIONS.parDestination).forEach((m0, index) => {
        const m = objet(m0);
        const ici = (message) => signaler(`mission ${index + 1} : ${message}`);
        if (typeof m.id !== 'string' || !ID_MISSION.test(m.id)) return ici(`identifiant « ${m.id} » invalide`);
        if (ids.has(m.id)) return ici(`identifiant « ${m.id} » déjà pris`);
        if (!garder(m0)) {
            ids.add(m.id);
            return null;
        }
        const pnj = pointDe(m.pnj);
        if (!pnj || pnj.type !== 'pnj') return ici(`aucun personnage sur l'emplacement « ${m.pnj} »`);
        const etapes0 = liste(m.etapes);
        if (!etapes0.length || etapes0.length > BORNES_MISSIONS.etapes) return ici(`1 à ${BORNES_MISSIONS.etapes} étapes attendues`);
        const objets = points.filter((p) => p.type === 'objet');
        const etapes = etapes0.map((e, k) => lireEtape(e, k + 1, { pointDe, pnjMission: pnj, objets, lieuDe, aVoirDe, signaler: ici }));
        const erreur = etapes.find((e) => typeof e === 'string');
        if (erreur) return ici(erreur);
        // Qui parle à chaque étape (#760) : le dernier personnage chez qui la mission s'est jouée ; écrit seulement si ce n'est pas celui qui l'a confiée
        let chez = pnj.id;
        for (const e of etapes) {
            if (points.some((p) => p.id === e.point && p.type === 'pnj')) chez = e.point;
            if (chez !== pnj.id) e.chez = chez;
        }
        // Un lieu absent à ce niveau, ou inconnu, est passé : le joueur va droit au personnage
        const enChemin = liste(m.enChemin).slice(0, BORNES_MISSIONS.enChemin).flatMap((v) => {
            const lieu = aVoirDe(v);
            if (!lieu) ici(`lieu en chemin « ${v} » inconnu de cette destination à ce niveau`);
            return lieu ? [lieu.id] : [];
        });
        ids.add(m.id);
        missions.push({
            id: m.id,
            destination,
            index,
            pnj: pnj.id,
            titre: texte(m.titre, 60) || 'Mission',
            introduction: texte(m.introduction, 600),
            conclusion: texte(m.conclusion, 600),
            ...(texte(m.conclusionSiPasse, 600) ? { conclusionSiPasse: texte(m.conclusionSiPasse, 600) } : {}),
            ...(m.ton === 'sobre' ? { sobre: true } : {}),
            ...(m.proposerVehicule === true ? { proposerVehicule: true } : {}),
            ...(m.signalerObjet === true ? { signalerObjet: true } : {}),
            ...(enChemin.length ? { enChemin } : {}),
            etapes,
        });
        return null;
    });
    return missions;
}

/** Ce que dit le personnage à la fin de la mission ; `passee` : une étape (un mini-jeu) a été passée, par le joueur ou son équipe. */
export const motDeLaFin = (mission, passee) => (passee && mission.conclusionSiPasse) || mission.conclusion;

/** Toutes les missions du voyage, dans l'ordre. */
export const missionsDuVoyage = (voyage) => voyage.flatMap((d) => d.missions ?? []);

/** Mission d'une partie retrouvée (reprise) : même épreuve et même identifiant (variante), sinon null. */
export function missionDeLaPartie(voyage, etat) {
    const cle = etat?.epreuve?.cle;
    return missionsDuVoyage(voyage).find((m) => cleEpreuve(m) === cle && m.id === etat.variante) ?? null;
}

/** Étape en cours (rang) d'après l'état de la partie : le nombre d'étapes réussies (score du joueur) ou passées (#850), borné. */
export function etapeDeLaPartie(mission, etat) {
    const score = Number.isInteger(etat?.score) ? etat.score : 0;
    const passees = Array.isArray(etat?.epreuve?.passes) ? etat.epreuve.passes.length : 0;
    return Math.max(0, Math.min(score + passees, mission.etapes.length));
}

/**
 * Personnage (son point) de l'étape `rang` : celui avec qui elle se joue, sinon le dernier rencontré dans la mission (#760). Le joueur
 * n'est jamais renvoyé à celui qui a confié la mission ; à la dernière étape, c'est lui qui conclut.
 */
export const personnageDeLEtape = (mission, rang) => mission.etapes[rang]?.chez ?? mission.pnj;

/**
 * Point où se joue l'étape `rang` : celui de la configuration, sauf un objet déjà mis dans le carnet (il a quitté la
 * scène) : l'étape se joue alors avec le personnage de l'étape.
 */
export function lieuDeLEtape(mission, rang, ramasses = []) {
    const { point } = mission.etapes[rang];
    return ramasses.includes(point) ? personnageDeLEtape(mission, rang) : point;
}

/**
 * Collecte en cours (#673), ou objet à ramasser avant de répondre (#690, `ouChercher` d'un quiz ou d'un dialogue) : faut-il encore chercher l'objet, et où ? Rend null (rien à chercher : autre étape, ou un objet
 * du carnet à montrer au personnage), ou { lieu } : l'endroit où chercher, null si la configuration ne le dit pas. Le jeu ne
 * connaît pas le bon objet : il compte les objets du carnet pas encore refusés par le serveur (`essais`, « scène/emplacement »)
 * et, si l'endroit est connu, ramassés à moins de RAYON_RECHERCHE m de lui ; endroit inconnu : seulement ceux ramassés depuis le début de
 * l'étape (`avant` : ceux que le joueur avait déjà), sinon n'importe quel objet du carnet enverrait au personnage les mains vides.
 */
export function rechercheDeLEtape(destination, etape, { ramasses = [], essais = [], avant = [] } = {}) {
    if (etape.type !== 'collecte' && !etape.ouChercher) return null;
    const comptes = etape.ouChercher ? ramasses : ramasses.filter((id) => !avant.includes(id));
    return objetsAMontrer(destination, etape, { ramasses: comptes, essais }).length ? null : { lieu: etape.ouChercher ?? null };
}

/**
 * Objets déjà au carnet au début de l'étape en cours : `connus` = { cle, ids } de l'appel d'avant, ou null. L'étape a changé (ou la page
 * vient de s'ouvrir) : ceux d'aujourd'hui.
 */
export function objetsAvantLEtape(connus, suivi, ramasses) {
    const cle = suivi.enCours ? `${suivi.enCours.id}|${suivi.enCours.etape}` : '';
    return connus?.cle === cle ? connus : { cle, ids: [...ramasses] };
}

/** Consigne d'une collecte quand l'objet demandé est peut-être déjà dans le carnet (#783). */
export const CONSIGNE_CARNET = 'Regarde dans ton carnet : tu l’as peut-être déjà.';

/**
 * Consigne de l'étape en cours (#783) : la sienne, ou CONSIGNE_CARNET si le carnet a déjà un objet peut-être demandé, que le joueur n'a pas
 * ramassé pour cette étape : il l'avait avant qu'elle commence (`avant`, objetsAvantLEtape()), ou un coéquipier l'a trouvé (`equipe`, identifiants ;
 * `ramasses` : les siens). `essais` : objets déjà refusés, « scène/emplacement ». Elle ne dit pas lequel est le bon : le jeu ne le sait pas.
 */
export function consigneDeLEtape(destination, etape, { avant = [], equipe = [], ramasses = [], essais = [] } = {}) {
    if (etape.type !== 'collecte') return etape.consigne;
    const deja = [...avant, ...equipe.filter((id) => !ramasses.includes(id))];
    return objetsAMontrer(destination, etape, { ramasses: deja, essais }).length ? CONSIGNE_CARNET : etape.consigne;
}

/** Objets du carnet (identifiants) peut-être demandés par cette étape : voir rechercheDeLEtape(). */
function objetsAMontrer(destination, etape, { ramasses, essais }) {
    const lieu = etape.ouChercher ?? null;
    return destination.points.filter((p) => p.type === 'objet' && ramasses.includes(p.id)
        && !essais.includes(`${destination.scene.id}/${p.id}`)
        && (!lieu || Math.hypot(p.x - lieu.x, p.z - lieu.z) <= RAYON_RECHERCHE)).map((p) => p.id);
}

/**
 * Ce que ce joueur peut dire à son équipe de l'étape en cours (#691, src/logique/trouvailles.js) : { objets (ramassés à l'endroit
 * demandé), lieu (le lieu à voir est découvert) }. Endroit inconnu : rien, le jeu ne sait pas si l'objet est le bon.
 */
export function trouvaillesDuJoueur(destination, suivi, ramasses = [], decouverts = []) {
    const etape = suivi.enCours && (destination.missions ?? []).find((m) => m.id === suivi.enCours.id)?.etapes[suivi.enCours.etape];
    if (!etape) return { objets: [], lieu: false };
    return {
        objets: etape.ouChercher ? objetsAMontrer(destination, etape, { ramasses, essais: suivi.enCours.essais }) : [],
        lieu: Boolean(etape.aVoir) && decouverts.includes(etape.aVoir.id),
    };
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

/**
 * Réponses proposées à l'étape `rang` : [{ valeur, texte, reaction, objet }]. `valeur` est ce qu'on envoie au serveur :
 * le numéro du choix (quiz, dialogue), ou « scène/emplacement » de l'objet (collecte) ; `objet` : données du point (dessin
 * et nom, collecte seulement). Collecte : les objets de la destination déjà dans le carnet (`ramasses`), dans l'ordre de
 * la destination, chacun avec sa réaction (ou celle par défaut).
 */
export function reponsesDeLEtape(etape, destination, ramasses = []) {
    if (etape.type !== 'collecte') {
        return etape.choix.map((c, i) => ({ valeur: i + 1, texte: c.texte, reaction: c.reaction, objet: null }));
    }
    return destination.points.filter((p) => p.type === 'objet' && ramasses.includes(p.id)).map((p) => ({
        valeur: `${destination.scene.id}/${p.id}`,
        texte: p.donnees.nom,
        reaction: etape.reactions[p.id] || etape.reaction || REACTION_COLLECTE,
        objet: p.donnees,
    }));
}

/**
 * Texte de la bonne réponse d'une étape, d'après sa solution révélée par le serveur (`revele.solution`, épreuve
 * partagée : montrée à toute l'équipe) : le texte du choix (quiz, dialogue) ou le nom de l'objet donné (collecte) ; ''
 * si rien ne correspond.
 */
export function texteDeLaReponse(etape, solutions, destination) {
    for (const v of solutions) {
        if (etape.type !== 'collecte') {
            const choix = etape.choix[Number(v) - 1];
            if (choix) return choix.texte;
            continue;
        }
        const [scene, id] = String(v).split('/');
        const point = scene === destination.scene.id ? destination.points.find((p) => p.type === 'objet' && p.id === id) : null;
        if (point) return point.donnees.nom;
    }
    return '';
}

/**
 * Repères de mission de la destination : `offres` (identifiants des PNJ qui ont une mission à confier, seulement sans
 * mission en cours : on n'en accepte qu'une à la fois), `cible` (le point de l'étape en cours, ou null), `recherche`
 * (rechercheDeLEtape(), #673 : l'objet demandé reste à trouver) et `voir` (#690 : le lieu à découvrir avant de répondre, tant
 * qu'il n'est pas dans `decouverts`). Avec `recherche` ou `voir`, `cible` est null : le repère n'est pas encore sur le personnage.
 * `avant` : objets déjà au carnet au début de l'étape (objetsAvantLEtape()).
 * `equipe` (#691) : ce que les coéquipiers ont trouvé, vu, ou se sont vu refuser (lireTrouvailles()) vaut aussi pour ce joueur.
 */
export function marquesDeMission(destination, suivi, ramasses = [], decouverts = [], equipe = null, avant = []) {
    const missions = destination.missions ?? [];
    const enCours = suivi.enCours ? missions.find((m) => m.id === suivi.enCours.id) : null;
    if (enCours) {
        const rang = suivi.enCours.etape;
        if (rang >= enCours.etapes.length) return { offres: new Set(), cible: null, recherche: null, voir: null };
        const recherche = rechercheDeLEtape(destination, enCours.etapes[rang], {
            ramasses: [...ramasses, ...(equipe?.objets ?? []).map((o) => o.id)],
            essais: [...suivi.enCours.essais, ...(equipe?.refuses ?? []).map((id) => `${destination.scene.id}/${id}`)],
            avant,
        });
        const { aVoir } = enCours.etapes[rang];
        const voir = !recherche && aVoir && !equipe?.lieu && !decouverts.includes(aVoir.id) ? aVoir : null;
        return { offres: new Set(), cible: recherche || voir ? null : lieuDeLEtape(enCours, rang, ramasses), recherche, voir };
    }
    const reussies = new Set(suivi.reussies.map((r) => r.id));
    return { offres: new Set(missions.filter((m) => !reussies.has(m.id)).map((m) => m.pnj)), cible: null, recherche: null, voir: null };
}

/**
 * Onglet « Missions » du carnet : par destination, ses missions et leur état → { faites, total, destinations: [{ titre,
 * missions: [{ id, titre, etat: 'reussie' | 'en-cours' | 'a-decouvrir', xp, indices, explications, etape, total,
 * consigne }], niveaux }] }. Une mission réussie dont la mémoire a retiré les explications (borner()) n'en a simplement plus.
 *
 * `niveaux` (#695), si `choix` = { declares, proposes, voyages, actuel } est donné et que les missions changent d'un niveau à
 * l'autre ici, sinon [] : [{ id, nom, joue, faites, total, reussies }], dans l'ordre du manifeste, pour chaque niveau proposé
 * (ou joué, ou déjà commencé) qui a des missions dans la destination. `reussies` : missions réussies à relire, vide au niveau joué.
 * `consigne` : celle de l'étape en cours (consigneDeLEtape()) ; null : celle de la configuration.
 */
export function missionsDuCarnet(voyage, suivi, choix = null, consigne = null) {
    const reussies = new Map(suivi.reussies.map((r) => [r.id, r]));
    let faites = 0;
    let total = 0;
    const reussie = (m) => {
        const r = reussies.get(m.id);
        return { id: m.id, titre: m.titre, total: m.etapes.length, etat: 'reussie', xp: r.x ?? null, indices: r.i, explications: r.e };
    };
    const destinations = voyage.map((d, rang) => ({
        titre: d.titre,
        niveaux: niveauxDuCarnet(choix, rang, reussies, reussie),
        missions: (d.missions ?? []).map((m) => {
            total += 1;
            if (reussies.has(m.id)) {
                faites += 1;
                return reussie(m);
            }
            const base = { id: m.id, titre: m.titre, total: m.etapes.length };
            if (suivi.enCours?.id === m.id) {
                const rang = Math.min(suivi.enCours.etape, m.etapes.length - 1);
                return { ...base, etat: 'en-cours', etape: rang + 1, consigne: consigne ?? m.etapes[rang].consigne };
            }
            return { ...base, etat: 'a-decouvrir' };
        }),
    })).filter((d) => d.missions.length || d.niveaux.length);
    return { faites, total, destinations };
}

/** Lignes « 1 · Premiers pas 2/2 » de la destination `rang` : voir missionsDuCarnet(). */
function niveauxDuCarnet(choix, rang, reussies, reussie) {
    if (!choix) return [];
    const { declares, proposes, voyages, actuel } = choix;
    const ici = declares.map((n) => ({ ...n, missions: voyages.get(n.id)?.[rang]?.missions ?? [] }));
    if (new Set(ici.map((n) => n.missions.map((m) => m.id).join())).size < 2) return [];
    const jouees = ici.find((n) => n.id === actuel)?.missions.map((m) => m.id) ?? [];
    return ici.map(({ id, nom, missions }) => {
        const faites = missions.filter((m) => reussies.has(m.id));
        // Une mission commune aux deux niveaux est déjà dans le détail du niveau joué
        const autres = id === actuel ? [] : faites.filter((m) => !jouees.includes(m.id)).map(reussie);
        return { id, nom, joue: id === actuel, faites: faites.length, total: missions.length, reussies: autres };
    }).filter((n) => n.total && (n.joue || n.reussies.length || proposes.niveaux.some((p) => p.id === n.id)));
}

/** Titre de la liste d'une mission proposée (#780) : « Ta mission en 4 étapes ». */
export const titreDesEtapes = (n) => `Ta mission en ${n} étape${n > 1 ? 's' : ''}`;

/** XP du voyage (bilan de fin, #513) : la somme des XP comptés des missions réussies, et le bonus des objets trouvés en premier (#770). */
export function xpDuVoyage(suivi) {
    return (suivi?.reussies ?? []).reduce((n, r) => n + (Number.isInteger(r.x) ? r.x : 0), suivi?.bonus ?? 0);
}

/**
 * Progression du voyage (barre du bas du HUD, #513) : un segment par mission du voyage, dans l'ordre des destinations →
 * { segments: [{ etat: 'reussie' | 'en-cours' | 'a-faire', fraction (0 à 1 : étapes réussies de la mission en cours) }],
 * faites, total, pourcent }. `pourcent` compte les missions réussies et les étapes réussies de la mission en cours.
 * Voyage sans mission : total 0 (barre cachée).
 */
export function progressionDuVoyage(voyage, suivi) {
    const reussies = new Set((suivi?.reussies ?? []).map((r) => r.id));
    const enCours = suivi?.enCours ?? null;
    const segments = voyage.flatMap((d) => d.missions ?? []).map((m) => {
        if (reussies.has(m.id)) return { etat: 'reussie', fraction: 1 };
        if (enCours?.id === m.id) return { etat: 'en-cours', fraction: Math.min(Math.max(enCours.etape, 0), m.etapes.length) / m.etapes.length };
        return { etat: 'a-faire', fraction: 0 };
    });
    const faites = segments.filter((s) => s.etat === 'reussie').length;
    const somme = segments.reduce((n, s) => n + s.fraction, 0);
    return { segments, faites, total: segments.length, pourcent: segments.length ? Math.floor((100 * somme) / segments.length) : 0 };
}

/**
 * Voyage terminé (#503) : à la dernière destination, toutes ses missions sont réussies. Celles d'une destination déjà
 * quittée ne comptent pas (on n'y revient pas). Une dernière destination sans mission n'a pas de fin.
 */
export function voyageFini(voyage, rang, suivi) {
    const missions = voyage[rang]?.missions ?? [];
    const reussies = new Set(suivi.reussies.map((r) => r.id));
    return rang === voyage.length - 1 && missions.length > 0 && !suivi.enCours && missions.every((m) => reussies.has(m.id));
}

/**
 * Suivi d'après lequel les personnages confient leurs missions (missionAuPoint(), marquesDeMission()). Seul : le mien. À
 * plusieurs (#503, `equipe` : identifiants des missions déjà faites par l'équipe dans cette partie) : toutes les autres sont à
 * faire ensemble, même celles que j'ai déjà réussies seul.
 */
export const suiviDesOffres = (suivi, equipe = null) => (equipe ? { ...suivi, reussies: equipe.map((id) => ({ id })) } : suivi);

/** XP gagnés d'après les gains rendus par Navinum (`api.gamification.evenement`), ou null (rien de compté). */
export function xpDesGains(gains) {
    if (!gains || !Array.isArray(gains.xp)) return null;
    return Math.round(gains.xp.reduce((n, g) => n + (Number.isFinite(g?.points) ? g.points : 0), 0));
}

/* ---------------------------------------------------------------------------------------------------------------
 * Mémoire d'une ville (`api.memoire`, 32 Ko au plus pour toutes, mesurés par Navinum sur le JSON de PHP) : { reussies: [{ id, i, e, x }],
 * enCours: { id, etape, essais, indices, e, n } | null }. `reussies` dans l'ordre où le joueur les a finies ; `i` : indices
 * demandés ; `e` : explications découvertes (textes révélés par le serveur, à relire) ; `x` : XP gagnés (rendus par
 * Navinum, absent s'ils n'ont pas été comptés). `enCours` : la mission dont la
 * partie est en cours (reprise par `partie.reprendre()`), avec les choix déjà essayés et les indices déjà révélés de
 * l'étape en cours (le serveur compte les indices, il ne les redonne pas), et `n` les indices demandés pour la mission.
 * Un choix essayé est un numéro (quiz, dialogue) ou « scène/emplacement » (objet donné, collecte).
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
const OBJET_DONNE = /^[a-z0-9-]{1,30}\/[a-z0-9-]{1,40}$/;
const essaiValide = (n) => (Number.isInteger(n) && n >= 1 && n <= BORNES_MISSIONS.choixMax) || (typeof n === 'string' && OBJET_DONNE.test(n));

/** Suivi des missions d'une ville lu dans la mémoire (ou absent) : seules les missions encore dans la configuration restent. */
export function lireSuivi(valeur, voyage) {
    const v = objet(valeur);
    const connues = new Map(missionsDuVoyage(voyage).map((m) => [m.id, m]));
    const vues = new Set();
    const reussies = liste(v.reussies).map(objet).filter((r) => {
        if (!connues.has(r.id) || vues.has(r.id)) return false;
        vues.add(r.id);
        return true;
    }).map((r) => ({
        id: r.id,
        i: entierBorne(r.i, 0, 99),
        e: textes(r.e, 600, BORNES_MISSIONS.etapes),
        ...(Number.isInteger(r.x) && r.x >= 0 && r.x <= 100000 ? { x: r.x } : {}),
    }));
    const c = objet(v.enCours);
    const mission = connues.get(c.id);
    const enCours = mission && !vues.has(c.id) ? {
        id: c.id,
        etape: entierBorne(c.etape, 0, mission.etapes.length - 1),
        essais: liste(c.essais).filter(essaiValide).slice(0, 10),
        indices: textes(c.indices, 300, 10),
        e: textes(c.e, 600, BORNES_MISSIONS.etapes),
        n: entierBorne(c.n, 0, 99),
    } : null;
    return { reussies, enCours, ...avecBonus(v.bonus) };
}

/** XP gagnés en plus des missions (#770 : premier à trouver un objet) ; absent du suivi quand il n'y en a pas. */
const avecBonus = (n) => (Number.isInteger(n) && n > 0 && n <= 100000 ? { bonus: n } : {});
export const bonusGagne = (suivi, xp) => ({ ...suivi, ...avecBonus((suivi.bonus ?? 0) + xp) });

/**
 * Suivis d'un joueur et de la visite qu'il rejoint (carnet.js, reunir()), lus ou tels que dans la mémoire : aucune réussite ne se perd
 * (#698) ; faite des deux côtés, celle du joueur. La mission en cours de la visite ne suit pas : sa partie n'est pas à ce joueur.
 */
export function reunirSuivis(joueur, visite) {
    const [a, b] = [objet(joueur), objet(visite)];
    const siennes = liste(a.reussies);
    const connues = new Set([...siennes, a.enCours].map((m) => objet(m).id));
    // Souvent le même voyage des deux côtés (invité revenu de sa connexion) : le plus grand, jamais la somme
    const bonus = Math.max(...[a.bonus, b.bonus].map((v) => (Number.isInteger(v) ? v : 0)));
    return { reussies: [...siennes, ...liste(b.reussies).filter((r) => !connues.has(objet(r).id))], enCours: a.enCours ?? null, ...avecBonus(bonus) };
}

/** Suivi → objet à écrire. */
export function suiviAEcrire({ reussies, enCours, bonus }) {
    return {
        reussies: reussies.map((r) => ({ id: r.id, i: r.i, e: [...r.e], ...(r.x !== undefined ? { x: r.x } : {}) })),
        enCours: enCours ? { id: enCours.id, etape: enCours.etape, essais: [...enCours.essais], indices: [...enCours.indices], e: [...enCours.e], n: enCours.n } : null,
        ...avecBonus(bonus),
    };
}

/**
 * Garde la mémoire sous `max` octets : après le carnet de partie des autres villes, les explications des missions réussies les plus anciennes sont retirées (la
 * réussite reste, toujours), dans les `villes` non ouvertes avant la ville ouverte, la dernière ; en dernier recours, celles
 * de la mission en cours, dans le même ordre. Rend un nouvel état.
 */
export function borner(etat, max) {
    if (tailleJson(etat) <= max) return etat;
    const copie = JSON.parse(JSON.stringify(etat));
    const suivis = Object.values(objet(copie.villes)).map((v) => objet(objet(v).missions));
    const etapes = [
        // D'abord le carnet de partie (#840) des villes non ouvertes : il ne sert plus qu'à qui y retrouverait sa partie
        ...Object.values(objet(copie.villes)).slice(0, -1).filter((v) => objet(v).partie).map((v) => () => { delete v.partie; }),
        ...suivis.flatMap((s) => liste(s.reussies)).filter((r) => objet(r).e?.length).map((r) => () => { r.e = []; }),
        ...suivis.filter((s) => s.enCours).map((s) => () => { Object.assign(s.enCours, { e: [], indices: [] }); }),
        // En dernier, la position (#687) des villes non ouvertes : on y repartirait du départ
        ...Object.values(objet(copie.villes)).slice(0, -1).filter((v) => objet(v).position).map((v) => () => { delete v.position; }),
    ];
    for (const alleger of etapes) {
        alleger();
        if (tailleJson(copie) <= max) break;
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

/** Un choix faux essayé (numéro, ou objet donné) à l'étape en cours (grisé, même après un rechargement). */
export function choixEssaye(suivi, valeur) {
    const c = suivi.enCours;
    return c.essais.includes(valeur) ? suivi : { ...suivi, enCours: { ...c, essais: [...c.essais, valeur] } };
}

/** Essai perdu au mini-jeu de l'étape `etape` de la mission `id` (#850) : gardé, sauf si un coéquipier a réglé l'étape entre-temps (il griserait un choix de la suivante). */
export function miniJeuPerdu(suivi, { id, etape }) {
    const c = suivi.enCours;
    return c?.id === id && c.etape === etape ? choixEssaye(suivi, essaiPerdu(c.essais)) : suivi;
}

/** Nouvelle mission en cours (acceptée), à sa première étape. */
export const missionAcceptee = (suivi, mission) => ({ ...suivi, enCours: { id: mission.id, etape: 0, essais: [], indices: [], e: [], n: 0 } });

/** Mission finie : elle passe dans les réussies (indices comptés), plus de mission en cours. */
export function missionReussie(suivi) {
    const c = suivi.enCours;
    return { reussies: [...suivi.reussies.filter((r) => r.id !== c.id), { id: c.id, i: c.n, e: [...c.e] }], enCours: null };
}

/** Mission déjà réussie, refaite avec l'équipe (#503) : le carnet garde la première réussite, plus de mission en cours. */
export const missionRefaite = (suivi) => ({ ...suivi, enCours: null });

/** XP gagnés par une mission réussie (rendus par Navinum) : gardés pour le carnet. Sans XP comptés (null) : inchangé. */
export function xpDeMission(suivi, id, xp) {
    if (!Number.isInteger(xp)) return suivi;
    return { ...suivi, reussies: suivi.reussies.map((r) => (r.id === id ? { ...r, x: xp } : r)) };
}
