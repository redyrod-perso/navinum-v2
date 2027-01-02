/*
 * Objectif courant (#690) et monuments à découvrir (#685), sans DOM ni moteur 3D (testé par `npm test`) : ce qu'il reste à faire quand aucune mission n'est en
 * cours, le monument le plus proche à montrer, et les textes de l'objectif et du carnet. Vaut pour toute ville : tout vient du plan.
 */
import { decouvertsDe } from './carnet.js';
import { RAYON_DECOUVERTE } from './carte.js';
import { marquesDeMission, personnageDeLEtape } from './missions.js';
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

/** Nom devant lequel « de » et « que » s'élident. */
const ELISION = /^[aeiouyhàâéèêëîïôœùû]/i;

/** « Le mot » + de qui : « de Mathurin », « d’Adèle », « du passeur », « de l’officier de santé ». */
export function deQui(nom) {
    if (/^Le /.test(nom)) return `du ${nom.slice(3)}`;
    if (/^Les /.test(nom)) return `des ${nom.slice(4)}`;
    return ELISION.test(nom) ? `d’${nom}` : `de ${dansLaPhrase(nom)}`;
}

/** « Cherche ce » + qui le demande : « que Mathurin », « qu’Armand », « que le passeur », « que l’officier de santé ». */
const queQui = (nom) => (ELISION.test(nom) ? `qu’${nom}` : `que ${dansLaPhrase(nom)}`);

/** Endroit à montrer, en point d'intérêt jamais à portée d'action. */
const endroit = (id, type, { x, z }, nom) => ({ id, type, x, z, hauteur: HAUTEUR_ENDROIT, donnees: { nom } });

/** La première phrase qui tient dans la ligne, sinon la dernière. */
const quiTient = (...phrases) => phrases.find((p) => p && p.length <= LIGNE_MAX) ?? phrases.at(-1);

/** Étape en cours : trouver l'objet, voir un lieu, le rapporter, examiner ou répondre. */
function objectifDeLEtape(destination, mission, rang, marques) {
    const etape = mission.etapes[rang];
    const pointDe = (id) => destination.points.find((p) => p.id === id);
    const chez = pointDe(personnageDeLEtape(mission, rang));
    const commun = { cle: `${mission.id}|${rang}`, repere: 'cible' };
    if (marques.recherche) {
        const { lieu } = marques.recherche;
        return {
            ...commun, type: 'recherche', cle: `${commun.cle}|recherche`, quoi: etape.aChercher ?? null,
            action: etape.aChercher ? `Trouve ${etape.aChercher}` : `Cherche ce ${queQui(chez.donnees.nom)} demande`,
            cible: lieu ? endroit('recherche', 'recherche', lieu, 'cherche par ici') : null,
        };
    }
    if (marques.voir) {
        const { nom } = marques.voir;
        return { ...commun, type: 'voir', cle: `${commun.cle}|voir`, action: `Va voir ${dansLaPhrase(nom)}`, cible: endroit('voir', 'voir', marques.voir, nom) };
    }
    const cible = pointDe(marques.cible) ?? chez;
    const { nom } = cible.donnees;
    // Objet à examiner déjà mis dans le carnet (#708) : il a quitté la scène, il ne reste qu'à répondre au personnage
    const examine = pointDe(etape.point)?.type === 'objet' && etape.point !== cible.id ? pointDe(etape.point).donnees.nom : null;
    if (examine) return { ...commun, type: 'etape', action: `Réponds ${aQui(nom)}`, cible, examine };
    if (cible.type !== 'pnj') return { ...commun, type: 'voir', action: quiTient(etape.consigne, `Examine ${dansLaPhrase(nom)}`), cible };
    if (etape.type === 'collecte') {
        // Endroit connu : l'objet ramassé là est sûrement le bon. Sinon, le jeu ne sait pas : au personnage de le dire
        const action = etape.ouChercher && etape.aChercher ? quiTient(`Rapporte ${etape.aChercher} ${aQui(nom)}`, `Retourne voir ${dansLaPhrase(nom)}`)
            : etape.ouChercher ? quiTient(etape.consigne, `Retourne voir ${dansLaPhrase(nom)}`) : `Montre tes objets ${aQui(nom)}`;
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

/** Objectif « découvre ce monument », sans sa clé. */
const decouvrir = (m) => ({
    type: 'monument', repere: 'monument',
    action: quiTient(`Découvre ${but(m)}`, `Découvre ${dansLaPhrase(m.nom)}`, `Découvre un monument · ${m.lieuNom}`),
    cible: { ...endroit('monument', 'monument', m, nomDuRepere(m)), monument: m.id },
});

/** Premier monument `enChemin` de la mission (dans l'ordre de la configuration) dont la page reste à découvrir, hors quartier fermé ; ou null. */
function monumentEnChemin({ enChemin = [] }, restants, { quartiers, fermes }) {
    const ouverts = restants.filter((m) => !fermes.some((f) => f.id === quartierDe(quartiers, m)));
    return enChemin.map((lieu) => ouverts.find((m) => m.lieu === lieu)).find(Boolean) ?? null;
}

/**
 * Objectif courant, dans l'ordre : l'étape en cours, la prochaine mission conseillée, les monuments restants (#685), le niveau
 * suivant (#684), le départ vers la destination suivante ; sinon une phrase qui le dit : la ligne n'est jamais vide.
 * - `suivi` : missions réussies et en cours (de l'équipe à plusieurs, suiviDesOffres()) ; `marques` : marquesDeMission() ;
 * - `monument` : choisirMonument(), ou null ; `suivant` : { nom, verrou } du niveau à proposer, ou null, `leader` : ce joueur peut le lancer ;
 * - `restants` : monumentsRestants() ; ceux que la mission conseillée veut voir découverts en chemin (`enChemin`, #759) passent avant son personnage, celui où passe une étape (`passerPar`, #868), avant celui de l'étape ;
 * - `lieux` : lieux de la carte (ils disent où est la cible) ; `objets` : objets restant à trouver.
 * Rend { type, cle (change quand il faut faire autre chose : jamais pour un pas de plus), action, texte (l'action, et où si la ligne le
 * permet), lieu? (nom du lieu de la carte où elle se passe), cible (point d'intérêt, ou null), repere ('cible' | 'offre' | 'monument'), quoi? (objet cherché), mission?, rang?, pour? (mission dont ce monument est sur le chemin), examine? (nom de
 * l'objet à examiner, déjà dans le carnet) }.
 */
export function objectifCourant({
    destination, suivi, marques, monument = null, restants = [], suivant = null, leader = true, lieux = [], objets = 0, quartiers = [], fermes = [],
}) {
    const rendre = (o) => ({ ...o, ...ligneDe(o, lieux) });
    const enCours = suivi.enCours ? (destination.missions ?? []).find((m) => m.id === suivi.enCours.id) : null;
    if (enCours && suivi.enCours.etape < enCours.etapes.length) {
        const rang = suivi.enCours.etape;
        const etape = objectifDeLEtape(destination, enCours, rang, marques);
        // Un monument sur le chemin du personnage (`passerPar`, #868) : lui d'abord, tant que sa page n'est pas au carnet
        const { passerPar } = enCours.etapes[rang];
        const passage = etape.type === 'etape' && passerPar ? monumentEnChemin({ enChemin: [passerPar] }, restants, { quartiers, fermes }) : null;
        return rendre({ ...(passage ? { ...decouvrir(passage), cle: `${etape.cle}|par` } : etape), mission: enCours, rang });
    }
    const mission = missionConseillee(destination, marques.offres, { quartiers, fermes, reussies: suivi.reussies.map((r) => r.id) });
    if (mission) {
        const cible = destination.points.find((p) => p.id === mission.pnj);
        const enChemin = monumentEnChemin(mission, restants, { quartiers, fermes });
        if (enChemin) return rendre({ ...decouvrir(enChemin), cle: `chemin|${mission.id}|${enChemin.id}`, pour: { mission, pnj: cible.donnees } });
        return rendre({ type: 'offre', cle: `offre|${mission.id}`, repere: 'offre', action: `Va voir ${dansLaPhrase(cible.donnees.nom)}`, cible, mission });
    }
    if (monument) {
        const m = monument.monument;
        const cle = `monument|${monument.reste}`;
        return rendre(m ? { ...decouvrir(m), cle } : { type: 'monument', cle, repere: 'monument', action: 'Il reste des monuments dans un quartier fermé', cible: null });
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
    const action = objets ? `Il te reste ${objets} objet${objets > 1 ? 's' : ''} à trouver` : 'Tout est fait ici\u00a0: promène-toi\u00a0!';
    return rendre({ type: 'libre', cle: `libre|${objets}`, repere: null, action, cible: null });
}

/** { texte : l'action, et le nom du lieu de la carte où elle se passe, s'il n'y est pas déjà dit et si la ligne le permet ; lieu : ce nom, s'il y en a un }. */
function ligneDe({ action, cible, type }, lieux) {
    if (!cible || type === 'monument' || type === 'sortie') return { texte: action };
    const [proche] = lieux.map((l) => ({ nom: l.nom, d: distance(l, cible) })).filter((l) => l.d <= PRES_DU_LIEU).sort((a, b) => a.d - b.d);
    const ligne = proche ? `${action} · ${proche.nom}` : action;
    const court = proche && !action.toLowerCase().includes(proche.nom.toLowerCase()) && ligne.length <= LIGNE_MAX;
    return { texte: court ? ligne : action, ...(proche ? { lieu: proche.nom } : {}) };
}

/** Véhicule conseillé (#811) : marcher reste possible. */
export const NOTE_VEHICULE = 'Tu peux aussi y aller à pied.';
/** Où descendre (#830), s'il y a plusieurs arrêts, puis cette note. */
const noteDuVehicule = ({ descente, sansChemin }) => `${descente ? `Descends ${descente}. ` : ''}${sansChemin ? '' : NOTE_VEHICULE}`.trim();

/**
 * Ce que montre la ligne « À faire » dépliée : { titre, note, liste: [{ texte, etat: 'faite' | 'en-cours' | 'suivante' }] }. Mission en
 * cours : ses étapes ; sinon les missions de la ville, dans l'ordre conseillé, s'il en reste. `consigne` : celle de l'étape en cours
 * (consigneDeLEtape()) ; null : celle de la configuration.
 */
export function detailDeLObjectif(objectif, destination, suivi, monument = null, consigne = null) {
    if (objectif.rang !== undefined) {
        const { titre, etapes } = objectif.mission;
        return {
            titre: `${titre} · étape ${objectif.rang + 1} sur ${etapes.length}`,
            note: objectif.vehicule ? noteDuVehicule(objectif.vehicule) : '',
            liste: etapes.map((e, i) => ({ texte: (i === objectif.rang && consigne) || e.consigne, etat: i < objectif.rang ? 'faite' : i === objectif.rang ? 'en-cours' : 'suivante' })),
        };
    }
    const reussies = suivi.reussies.map((r) => r.id);
    const etat = (m) => (reussies.includes(m.id) ? 'faite' : m.id === (objectif.mission ?? objectif.pour?.mission)?.id ? 'en-cours' : 'suivante');
    const nomDuPnj = (m) => destination.points.find((p) => p.id === m.pnj)?.donnees.nom ?? '';
    return {
        titre: objectif.type === 'offre' ? 'Prochaine mission' : objectif.action, // un monument en chemin : lui d'abord, puis les missions
        note: objectif.vehicule ? noteDuVehicule(objectif.vehicule) : { offre: 'Tu peux aussi parler à un autre personnage.', monument: objectif.pour ? `En chemin vers ${dansLaPhrase(objectif.pour.pnj.nom)}, pour ta prochaine mission.` : texteObjectif(monument), ferme: objectif.note }[objectif.type] ?? '',
        liste: objectif.type === 'offre' || objectif.pour ? destination.missions.map((m) => ({ texte: `${m.titre}${/[?!…]$/.test(m.titre) ? ' Avec' : ', avec'} ${dansLaPhrase(nomDuPnj(m))}`, etat: etat(m) })) : [],
    };
}

/** Situation de src/logique/repliques.js pour annoncer cet objectif, et ses valeurs (sans `cote`) ; null : rien à dire. */
export function paroleDeLObjectif({ type, cible, quoi, vehicule }) {
    if (vehicule) return { situation: 'objectifVehicule', valeurs: vehicule };
    const situation = {
        recherche: cible ? 'objectifRecherche' : 'objectifRechercheSansLieu', rapport: 'objectifRapport', voir: 'objectifVoir', etape: 'objectifEtape',
        offre: 'objectifOffre', monument: cible ? 'objectifMonument' : null, niveau: 'objectifNiveau', sortie: 'objectifSortie',
    }[type];
    if (!situation) return null;
    const pnj = type === 'niveau' ? quoi : cible?.donnees && dansLaPhrase(cible.donnees.nom);
    return { situation, valeurs: { ...(pnj ? { pnj } : {}), ...(type === 'recherche' && quoi ? { quoi } : {}) } };
}

/**
 * À plusieurs (#767), le compagnon propose de se répartir la recherche, une fois par mission : la première fois qu'il y a un objet à trouver.
 * Rend { situation, valeurs } de src/logique/repliques.js, ou null. `presents` : joueurs présents ; `monuments` : il en reste à voir dans un
 * quartier ouvert ; `propose` : identifiant de la mission où il l'a déjà proposé, ou null.
 */
export function paroleDuPartage({ type, mission, quoi }, { presents = 1, monuments = false, propose = null } = {}) {
    if (type !== 'recherche' || presents < 2 || mission.id === propose) return null;
    return { situation: monuments ? 'partageMonuments' : 'partageObjet', valeurs: quoi ? { quoi } : {} };
}

/**
 * Avancée d'un coéquipier (#691, { type: 'etape' | 'objet' | 'lieu' }) pour l'étape de `objectif` : { quoi } (l'objet trouvé, le lieu vu ; '' pour
 * une étape réussie), ou null : rien à en dire.
 */
export function apportDeLaNouvelle({ type }, { mission, rang }) {
    if (type === 'etape') return { quoi: '' };
    const etape = mission?.etapes[rang];
    if (type === 'lieu' && etape?.aVoir) return { quoi: dansLaPhrase(etape.aVoir.nom) };
    if (type === 'objet' && etape?.ouChercher) return { quoi: etape.aChercher ?? 'l’objet demandé' };
    return null;
}

/* ------------------------------------------------------------------------------------------------------------
 * Le compagnon sait ce qui est fait (#708) : tout se déduit de l'objectif courant, il ne peut pas contredire la ligne « À faire ».
 * ---------------------------------------------------------------------------------------------------------- */

/** L'étape de cet objectif attend encore qu'on trouve un objet ou qu'on voie un lieu. */
const resteAFaire = ({ type, cible }) => type === 'recherche' || (type === 'voir' && cible.type === 'voir');

/** Ce qui est déjà fait pour l'étape de cet objectif : { type: 'objet' | 'lieu', quoi }, ou null (rien, ou le jeu ne peut pas le savoir). */
export function faitDeLObjectif(objectif) {
    const etape = objectif.mission?.etapes[objectif.rang];
    if (!etape || objectif.type === 'recherche') return null;
    if (etape.aVoir && !resteAFaire(objectif)) return { type: 'lieu', quoi: dansLaPhrase(etape.aVoir.nom) };
    if (etape.ouChercher) return { type: 'objet', quoi: etape.aChercher ?? 'l’objet demandé' };
    return objectif.examine ? { type: 'lieu', quoi: dansLaPhrase(objectif.examine) } : null;
}

/** Phrase qui dit ce qui est fait, avant la suite : { situation (src/logique/repliques.js), valeurs }, situation null : rien. `equipe` : à plusieurs. */
export function paroleDuFait(objectif, { equipe = false } = {}) {
    const fait = faitDeLObjectif(objectif);
    if (!fait) return { situation: null };
    return { situation: fait.type === 'objet' ? 'faitObjet' : 'faitLieu', valeurs: { quoi: fait.quoi, avoir: equipe ? 'on a' : 'tu as' } };
}

/**
 * Ce que le compagnon dit quand le panneau de l'étape en cours s'ouvre : { texte } (la `replique` de la configuration, ou '') tant que ce
 * qu'elle suppose reste à faire, ou si l'étape ne demande rien avant de répondre ; sinon { situation, valeurs, avant } : ce qui est fait, puis la suite.
 */
export function paroleDeLEtape(objectif) {
    const etape = objectif.mission?.etapes[objectif.rang];
    if (!etape) return { texte: '' };
    const avant = paroleDuFait(objectif);
    const nom = objectif.cible?.donnees.nom;
    if (resteAFaire(objectif)) return avant.situation ? { situation: 'suiteVoir', valeurs: { pnj: dansLaPhrase(nom) }, avant } : { texte: etape.replique ?? '' };
    // Endroit inconnu : le jeu ne sait pas si l'objet du carnet est le bon
    if (etape.type === 'collecte' && !avant.situation) return { situation: 'suiteCarnet', valeurs: { pnj: dansLaPhrase(nom) }, avant };
    if (!avant.situation) return { texte: etape.replique ?? '' };
    return { situation: etape.type === 'collecte' ? 'suiteRapport' : 'suiteEtape', valeurs: { a: aQui(nom) }, avant };
}

/**
 * Mission proposée : ce que le joueur a déjà fait pour chacune de ses étapes, dans l'ordre (faitDeLObjectif(), ou null). `ramasses`,
 * `decouverts` : objets et lieux de la destination dans son carnet.
 */
export function dejaFaitPour(destination, mission, { ramasses = [], decouverts = [] } = {}) {
    return mission.etapes.map((_, etape) => {
        const suivi = { reussies: [], enCours: { id: mission.id, etape, essais: [] } };
        const objectif = objectifCourant({ destination, suivi, marques: marquesDeMission(destination, suivi, ramasses, decouverts) });
        return resteAFaire(objectif) ? null : faitDeLObjectif(objectif);
    });
}

/** Une bulle de cette situation parle de l'objectif courant : elle disparaît avec lui. */
export const parleDeLObjectif = (situation) => /^(objectif|guide|partage)[A-Z]|^(detour|contourner|approche|presque|devant|immobile|attente|rechercheSansLieu|arriveRecherche)$/.test(situation);

/** Ce dont parle une bulle d'objectif : la clé de l'objectif et le monument montré (la clé seule ne change pas de l'un à l'autre). */
export const sujetDeLObjectif = (objectif) => (objectif ? `${objectif.cle}|${objectif.cible?.monument ?? ''}` : null);

/**
 * Le compagnon menait au monument de l'objectif, et la flèche en montre un autre (#792). `guide` : le point où il mène, `sur` : la clé de
 * l'objectif à son départ. Une clé qui change est un autre objectif (monument découvert, mission) : là, le guide s'arrête (annoncerObjectif()).
 */
export const autreMonument = (guide, sur, objectif) => Boolean(guide?.monument) && sur === objectif.cle && objectif.cible?.monument !== guide.monument;
