/*
 * Objectif courant (#690) et monuments à découvrir (#685), sans DOM ni moteur 3D (testé par `npm test`) : ce qu'il reste à faire quand aucune mission n'est en
 * cours, le monument le plus proche à montrer, et les textes de l'objectif et du carnet. Vaut pour toute ville : tout vient du plan.
 */
import { decouvertsDe } from './carnet.js';
import { RAYON_DECOUVERTE } from './carte.js';
import { monumentsDuCarnet } from './monuments.js';
import { distance, texteDistance } from './proximite.js';
import { quartierDe } from './quartiers.js';

/** Un autre monument ne prend la place de celui qu'on montre que s'il est nettement plus proche (part de la distance). */
const NETTEMENT = 0.8;

/** Monuments de `destination` (au niveau joué) dont la page n'est pas dans le carnet. */
export const monumentsRestants = (destination, carnet) => monumentsDuCarnet([destination], carnet).pages.filter((p) => !p.decouvert).map((p) => p.monument);

/**
 * Objectif : { reste, monument (le plus proche, ou null s'ils sont tous dans des quartiers fermés) } ; null s'il ne reste rien.
 * `quartiers` : lireQuartiers() ; `fermes` : [{ id }] ; `actuel` : identifiant du monument montré jusqu'ici.
 */
export function choisirMonument(restants, position, { quartiers = [], fermes = [], actuel = null } = {}) {
    if (!restants.length) return null;
    const ferme = (m) => fermes.length > 0 && fermes.some((f) => f.id === quartierDe(quartiers, m));
    const ouverts = restants.filter((m) => !ferme(m)).map((m) => ({ m, d: distance(position, m) })).sort((a, b) => a.d - b.d);
    const garde = ouverts.find((o) => o.m.id === actuel);
    const choisi = garde && ouverts[0].d > garde.d * NETTEMENT ? garde : ouverts[0];
    return { reste: restants.length, monument: choisi?.m ?? null };
}

/** « La porte Cailhau » dans une phrase : « la porte Cailhau ». Un nom sans article ne change pas. */
export const dansLaPhrase = (nom) => nom.replace(/^(La |Le |Les |L['’]|Un |Une |Des )/, (article) => article.toLowerCase());

/** Où aller pour ce monument, dans une phrase ; vu de loin (#573), l'endroit d'où on le voit. */
const but = (m) => `${dansLaPhrase(m.nom)}${m.depuis ? `, à voir depuis ${m.depuis}` : ''}`;

/** Ce qu'il reste à découvrir, en une phrase (ligne « À faire » dépliée) ; '' : rien. */
export function texteObjectif(objectif) {
    if (!objectif) return '';
    const { reste, monument } = objectif;
    const debut = `Il te reste ${reste} monument${reste > 1 ? 's' : ''} à découvrir`;
    if (!monument) return `${debut}, dans un quartier qu’une mission ouvrira.`;
    return reste > 1 ? `${debut}. Le plus proche : ${but(monument)}` : `${debut} : ${but(monument)}`;
}

/** Nom du repère : le monument, ou l'endroit d'où le voir. */
export const nomDuRepere = (m) => (m.depuis ? m.lieuNom : m.nom);

/** Page à découvrir : quoi faire. */
export const REGLE = `Approche-toi à moins de ${RAYON_DECOUVERTE} m pour ajouter cette page à ton carnet.`;

/** Page à découvrir : où aller. `titre` : la ville, si le voyage en a plusieurs ; `position` : du joueur, ou null s'il est ailleurs. */
export function ouAllerPour(m, { titre = '', position = null } = {}) {
    return `Où aller : ${m.lieuNom}${titre ? `, ${titre}` : ''}${position ? `, à ${texteDistance(distance(position, m))} de toi` : ''}.`;
}

/** Nom du lieu où la page de `monument` a été obtenue, d'après les lieux découverts : le sien, ou celui d'un autre niveau. */
export function lieuObtenu(destination, carnet, monument) {
    const decouverts = decouvertsDe(carnet, destination);
    const id = [monument.lieu, ...(monument.aussi ?? [])].find((l) => decouverts.includes(l));
    return (destination.scene.lieux ?? []).find((l) => l.id === id)?.nom ?? monument.lieuNom;
}

/* ------------------------------------------------------------------------------------------------------------
 * Objectif courant (#690) : la seule source de la ligne « À faire », du repère principal, du but sur les cartes, de ce que Lou dit
 * et de « Où aller ? ». Il conseille un ordre, il n'impose rien : parler à un autre personnage le change.
 * ---------------------------------------------------------------------------------------------------------- */

/** Longueur (caractères) d'une ligne « À faire » : deux lignes de texte sur un téléphone de 360 px. Au-delà, une phrase plus courte. */
export const LIGNE_MAX = 50;
/** Un lieu de la carte à moins de cette distance (m) de la cible dit où elle est. */
export const PRES_DU_LIEU = 150;
/** Hauteur (m) du repère d'un endroit (ni personnage ni objet). */
export const HAUTEUR_ENDROIT = 3.2;

/** « Rapporte le billet » + à qui : « à Jules », « au passeur », « à l'officier de santé ». */
export function aQui(nom) {
    if (/^Le /.test(nom)) return `au ${nom.slice(3)}`;
    if (/^Les /.test(nom)) return `aux ${nom.slice(4)}`;
    return `à ${dansLaPhrase(nom)}`;
}

/** Endroit à montrer, en point d'intérêt jamais à portée d'action. */
const endroit = (id, type, { x, z }, nom) => ({ id, type, x, z, hauteur: HAUTEUR_ENDROIT, donnees: { nom } });

/** La première phrase qui tient dans la ligne, sinon la dernière. */
const quiTient = (...phrases) => phrases.find((p) => p && p.length <= LIGNE_MAX) ?? phrases.at(-1);

/** Étape en cours : trouver l'objet, voir un lieu, le rapporter, examiner ou répondre. */
function objectifDeLEtape(destination, mission, rang, marques) {
    const etape = mission.etapes[rang];
    const pointDe = (id) => destination.points.find((p) => p.id === id);
    const chez = pointDe(etape.point)?.type === 'pnj' ? pointDe(etape.point) : pointDe(mission.pnj);
    const commun = { cle: `${mission.id}|${rang}`, repere: 'cible' };
    if (marques.recherche) {
        const { lieu } = marques.recherche;
        return {
            ...commun, type: 'recherche', cle: `${commun.cle}|recherche`, quoi: etape.aChercher ?? null,
            action: etape.aChercher ? `Trouve ${etape.aChercher}` : `Cherche ce que ${dansLaPhrase(chez.donnees.nom)} demande`,
            cible: lieu ? endroit('recherche', 'recherche', lieu, 'cherche par ici') : null,
        };
    }
    if (marques.voir) {
        const { nom } = marques.voir;
        return { ...commun, type: 'voir', cle: `${commun.cle}|voir`, action: `Va voir ${dansLaPhrase(nom)}`, cible: endroit('voir', 'voir', marques.voir, nom) };
    }
    const cible = pointDe(marques.cible) ?? chez;
    const { nom } = cible.donnees;
    if (cible.type !== 'pnj') return { ...commun, type: 'voir', action: quiTient(etape.consigne, `Examine ${dansLaPhrase(nom)}`), cible };
    if (etape.type === 'collecte') {
        // Endroit connu : l'objet ramassé là est sûrement le bon. Sinon, le jeu ne sait pas : au personnage de le dire
        const action = etape.ouChercher && etape.aChercher ? quiTient(`Rapporte ${etape.aChercher} ${aQui(nom)}`, `Retourne voir ${dansLaPhrase(nom)}`)
            : quiTient(etape.consigne, `Montre tes objets ${aQui(nom)}`);
        return { ...commun, type: 'rapport', action, cible };
    }
    const reponds = `Réponds ${aQui(nom)}`;
    return { ...commun, type: 'etape', action: etape.ouChercher || etape.aVoir ? reponds : quiTient(etape.consigne, reponds), cible };
}

/** Prochaine mission conseillée : la première de la configuration dont le personnage n'est pas dans un quartier fermé. */
export function missionConseillee(destination, offres, { quartiers = [], fermes = [], reussies = [] } = {}) {
    const libres = (destination.missions ?? []).filter((m) => offres.has(m.pnj) && !reussies.includes(m.id));
    const ouvert = (m) => {
        const p = destination.points.find((x) => x.id === m.pnj);
        return !fermes.length || !fermes.some((f) => f.id === quartierDe(quartiers, p));
    };
    return libres.find(ouvert) ?? libres[0] ?? null;
}

/**
 * Objectif courant, dans l'ordre : l'étape en cours, la prochaine mission conseillée, les monuments restants (#685), le niveau
 * suivant (#684), le départ vers la destination suivante ; sinon une phrase qui le dit : la ligne n'est jamais vide.
 * - `suivi` : missions réussies et en cours (de l'équipe à plusieurs, suiviDesOffres()) ; `marques` : marquesDeMission() ;
 * - `monument` : choisirMonument(), ou null ; `suivant` : { nom, verrou } du niveau à proposer, ou null, `leader` : ce joueur peut le lancer ;
 * - `lieux` : lieux de la carte (ils disent où est la cible) ; `objets` : objets restant à trouver.
 * Rend { type, cle (change quand il faut faire autre chose : jamais pour un pas de plus), action, texte (l'action, et où si la ligne le
 * permet), cible (point d'intérêt, ou null), repere ('cible' | 'offre' | 'monument'), quoi? (objet cherché), mission?, rang? }.
 */
export function objectifCourant({
    destination, suivi, marques, monument = null, suivant = null, leader = true, lieux = [], objets = 0, quartiers = [], fermes = [],
}) {
    const rendre = (o) => ({ ...o, texte: ligneDe(o, lieux) });
    const enCours = suivi.enCours ? (destination.missions ?? []).find((m) => m.id === suivi.enCours.id) : null;
    if (enCours && suivi.enCours.etape < enCours.etapes.length) {
        const rang = suivi.enCours.etape;
        return rendre({ ...objectifDeLEtape(destination, enCours, rang, marques), mission: enCours, rang });
    }
    const mission = missionConseillee(destination, marques.offres, { quartiers, fermes, reussies: suivi.reussies.map((r) => r.id) });
    if (mission) {
        const cible = destination.points.find((p) => p.id === mission.pnj);
        return rendre({ type: 'offre', cle: `offre|${mission.id}`, repere: 'offre', action: `Va voir ${dansLaPhrase(cible.donnees.nom)}`, cible, mission });
    }
    if (monument) {
        const m = monument.monument;
        return rendre({
            type: 'monument', cle: `monument|${monument.reste}`, repere: 'monument',
            action: m ? quiTient(`Découvre ${but(m)}`, `Découvre ${dansLaPhrase(m.nom)}`, `Découvre un monument · ${m.lieuNom}`) : 'Il reste des monuments dans un quartier fermé',
            cible: m ? { ...endroit('monument', 'monument', m, nomDuRepere(m)), monument: m.id } : null,
        });
    }
    if (suivant?.verrou) { // à plusieurs (#697) : pas assez de joueurs ont fini ce niveau
        return rendre({ type: 'ferme', cle: `ferme|${suivant.nom}`, repere: null, action: 'Niveau terminé, le suivant est encore fermé', cible: null, note: `${suivant.verrou}.` });
    }
    if (suivant) {
        const action = leader ? `Passe au niveau ${suivant.nom}` : `Niveau terminé : le leader peut lancer le niveau ${suivant.nom}`;
        return rendre({ type: 'niveau', cle: `niveau|${suivant.nom}`, repere: null, action, cible: null, quoi: suivant.nom });
    }
    const sortie = destination.points.find((p) => p.type === 'sortie');
    if (sortie) return rendre({ type: 'sortie', cle: 'sortie', repere: 'monument', action: `Continue le voyage · ${sortie.libelle}`, cible: sortie });
    const action = objets ? `Il te reste ${objets} objet${objets > 1 ? 's' : ''} à trouver` : 'Tout est fait ici : promène-toi !';
    return rendre({ type: 'libre', cle: `libre|${objets}`, repere: null, action, cible: null });
}

/** L'action, et le nom du lieu de la carte où elle se passe, s'il y en a un, s'il n'y est pas déjà dit et si la ligne le permet. */
function ligneDe({ action, cible, type }, lieux) {
    if (!cible || type === 'monument' || type === 'sortie') return action;
    const [proche] = lieux.map((l) => ({ nom: l.nom, d: distance(l, cible) })).filter((l) => l.d <= PRES_DU_LIEU).sort((a, b) => a.d - b.d);
    const ligne = proche ? `${action} · ${proche.nom}` : action;
    return proche && !action.toLowerCase().includes(proche.nom.toLowerCase()) && ligne.length <= LIGNE_MAX ? ligne : action;
}

/**
 * Ce que montre la ligne « À faire » dépliée : { titre, note, liste: [{ texte, etat: 'faite' | 'en-cours' | 'suivante' }] }. Mission en
 * cours : ses étapes ; sinon les missions de la ville, dans l'ordre conseillé, s'il en reste.
 */
export function detailDeLObjectif(objectif, destination, suivi, monument = null) {
    if (objectif.rang !== undefined) {
        const { titre, etapes } = objectif.mission;
        return {
            titre: `${titre} · étape ${objectif.rang + 1} sur ${etapes.length}`,
            note: '',
            liste: etapes.map((e, i) => ({ texte: e.consigne, etat: i < objectif.rang ? 'faite' : i === objectif.rang ? 'en-cours' : 'suivante' })),
        };
    }
    const reussies = suivi.reussies.map((r) => r.id);
    const etat = (m) => (reussies.includes(m.id) ? 'faite' : m.id === objectif.mission?.id ? 'en-cours' : 'suivante');
    const nomDuPnj = (m) => destination.points.find((p) => p.id === m.pnj)?.donnees.nom ?? '';
    return {
        titre: objectif.type === 'offre' ? 'Prochaine mission' : objectif.action,
        note: { offre: 'Tu peux aussi parler à un autre personnage.', monument: texteObjectif(monument), ferme: objectif.note }[objectif.type] ?? '',
        liste: objectif.type === 'offre' ? destination.missions.map((m) => ({ texte: `${m.titre}, avec ${dansLaPhrase(nomDuPnj(m))}`, etat: etat(m) })) : [],
    };
}

/** Situation de src/logique/repliques.js pour annoncer cet objectif, et ses valeurs (sans `cote`) ; null : rien à dire. */
export function paroleDeLObjectif({ type, cible, quoi }) {
    const situation = {
        recherche: cible ? 'objectifRecherche' : 'objectifRechercheSansLieu', rapport: 'objectifRapport', voir: 'objectifVoir', etape: 'objectifEtape',
        offre: 'objectifOffre', monument: cible ? 'objectifMonument' : null, niveau: 'objectifNiveau', sortie: 'objectifSortie',
    }[type];
    if (!situation) return null;
    const pnj = type === 'niveau' ? quoi : cible?.donnees && dansLaPhrase(cible.donnees.nom);
    return { situation, valeurs: { ...(pnj ? { pnj } : {}), ...(type === 'recherche' && quoi ? { quoi } : {}) } };
}

/**
 * Avancée d'un coéquipier (#691, { type: 'etape' | 'objet' | 'lieu', joueur }) à dire avant l'objectif `objectif` qui en vient : { situation
 * (src/logique/repliques.js), valeurs } ; situation null : rien à en dire.
 */
export function paroleDeLaNouvelle({ type, joueur }, { mission, rang }) {
    if (type === 'etape') return { situation: 'nouvelleEtape', valeurs: { joueur } };
    const etape = mission?.etapes[rang];
    if (type === 'lieu' && etape?.aVoir) return { situation: 'nouvelleLieu', valeurs: { joueur, quoi: dansLaPhrase(etape.aVoir.nom) } };
    if (type === 'objet' && etape?.ouChercher) return { situation: 'nouvelleObjet', valeurs: { joueur, quoi: etape.aChercher ?? 'l’objet demandé' } };
    return { situation: null };
}
