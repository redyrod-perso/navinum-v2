/*
 * Véhicule conseillé (#811, #830), sans DOM ni moteur 3D (testé par `npm test`) : le ferry-boat ou la ligne de la ville est proposé quand il
 * épargne une longue marche vers l'objectif d'une mission : dès `gainSeul` m, ou dès `gain` m si la mission a le réglage `proposerVehicule`.
 * Sans aucun chemin à pied (une autre rive, #759), il est proposé pour tout objectif, monument compris : marcher n'est pas un choix.
 * Proposé, jamais imposé : la ligne « À faire », la flèche, ses mètres et Lou mènent alors au passeur de l'arrêt ; le joueur qui s'en éloigne a
 * choisi de marcher, et tout le mène de nouveau à son but, jusqu'à l'objectif suivant.
 *
 * Lou le dit en deux bulles courtes : le véhicule, sa direction et le côté de l'arrêt ; puis où descendre et les mètres de marche en moins,
 * mesurés pendant la première sur le vrai chemin (mesureDuGain()), sinon à vol d'oiseau et « environ ».
 */
import { destinationDe, pointsDuFerry, traverseePermise } from './ferry.js';
import { GUIDAGE } from './guidage.js';
import { LIGNE_MAX, dansLaPhrase } from './objectif.js';
import { distance, texteDistance } from './proximite.js';
import { chercherChemin, poursuivre } from './trajet.js';

export const CONSEIL = {
    /** L'arrêt est à moins de tant de mètres du joueur ; plus loin, il faut un gain d'au moins `gainSeul` m et de `loin` fois cette marche. */
    approche: 120,
    loin: 2,
    /** Mètres de marche épargnés, au moins : mission réglée avec `proposerVehicule`, ou sans ce réglage. */
    gain: 200,
    gainSeul: 500,
    /** Une marche en ville est plus longue que le vol d'oiseau : de tant de fois, quand on la compare à un vrai chemin. */
    rues: 1.25,
    /** Mètres dont on s'éloigne de l'arrêt, depuis le plus près qu'on en a été, avant d'être tenu pour un marcheur. */
    ecart: 35,
    /** Temps (ms) où Lou attend le vrai chemin, quand lui seul peut dire si le véhicule vaut la peine. */
    patience: 5000,
};

const MEME = (a, b) => Boolean(a && b) && a.x === b.x && a.z === b.z;

/**
 * Meilleur trajet depuis `position` jusqu'à `cible`, celui qui laisse le moins de marche : { depuis, vers (embarcadères), gain, pied (m jusqu'à
 * l'arrêt, à vol d'oiseau), de (position), metres, sans? (vrai : le but ne s'atteint pas à pied) }, ou null si aucun n'épargne `gain` m. `metres` : marche jusqu'au but par le vrai chemin, si
 * on la connaît (un port à contourner).
 */
export function trajetConseille({ position, cible, vehicule, quartiers = [], fermes = [], metres = null, gain: seuil = CONSEIL.gain }) {
    let meilleur = null;
    const direct = distance(position, cible);
    for (const depuis of vehicule.embarcaderes) {
        const pied = distance(position, depuis.passeur);
        for (const vers of vehicule.embarcaderes) {
            if (vers === depuis) continue;
            const marche = pied + distance(vers.arrivee, cible);
            const gain = Math.max(direct - marche, metres === null ? -Infinity : metres - CONSEIL.rues * marche);
            if (gain < seuil || gain <= (meilleur?.gain ?? 0)) continue;
            if (pied > CONSEIL.approche && gain < Math.max(CONSEIL.gainSeul, CONSEIL.loin * pied)) continue;
            if (traverseePermise(vehicule, depuis.id, { quartiers, fermes, vers: vers.id }).permis) meilleur = { depuis, vers, gain, pied };
        }
    }
    return meilleur && { ...meilleur, de: { x: position.x, z: position.z }, metres };
}

/**
 * Suivi du conseil : `pas({ objectif (objectifCourant()), position, vehicule, quartiers, fermes, libre, guide, maintenant })`, à chaque image, rend le
 * trajet conseillé (le même objet tant qu'il ne change pas) ou null. `libre` faux (à bord, mené par un lead) : rien, sans l'oublier. `guide` : ce
 * que rend suiviChemin() (guidage.js), vers le but ou vers l'arrêt. `attend` : le vrai chemin, en cours de calcul, dira s'il vaut la peine.
 */
export function suiviVehicule() {
    let suivi = { cle: null };
    const suivre = {
        attend: false,
        pas({ objectif, position, vehicule, quartiers, fermes, libre = true, guide = null, maintenant = 0 }) {
            suivre.attend = false;
            if (!objectif.cible || !vehicule || !libre) return null;
            // La clé d'un monument ne dit pas lequel : le plus proche change en marchant
            const cle = objectif.mission ? objectif.cle : `${objectif.cle}|${objectif.cible.monument ?? ''}`;
            if (suivi.cle !== cle) suivi = { cle, trajet: null, marche: false, depuis: maintenant };
            const sans = guide?.etat === 'sans' && MEME(guide.but, objectif.cible);
            if (!sans && (suivi.marche || (!suivi.trajet && !objectif.mission))) return null;
            const chemin = guide?.etat === 'chemin' ? guide : null;
            if (!suivi.trajet) {
                const { cible } = objectif;
                const commun = { position, cible, vehicule, quartiers, fermes };
                const metres = MEME(chemin?.but, cible) ? chemin.metres : null;
                suivi.trajet = trajetConseille({ ...commun, metres, gain: sans ? 1 : objectif.mission.proposerVehicule ? CONSEIL.gain : CONSEIL.gainSeul });
                if (sans && suivi.trajet) {
                    suivi.trajet.sans = true;
                    suivi.marche = false;
                }
                suivi.pres = { vol: Infinity, chemin: Infinity };
                if (!suivi.trajet) {
                    suivre.attend = metres === null && !sans && maintenant - suivi.depuis < CONSEIL.patience && trajetConseille({ ...commun, gain: 1 }) !== null;
                    return null;
                }
            }
            // Par le vrai chemin dès qu'on le connaît : les rues qui mènent à un arrêt lointain s'en écartent parfois d'abord
            const { passeur } = suivi.trajet.depuis;
            const pied = { vol: distance(position, passeur), chemin: MEME(chemin?.but, passeur) ? chemin.metres : null };
            const par = pied.chemin === null ? 'vol' : 'chemin';
            suivi.pres.vol = Math.min(suivi.pres.vol, pied.vol);
            suivi.pres[par] = Math.min(suivi.pres[par], pied[par]);
            if (pied[par] > suivi.pres[par] + CONSEIL.ecart) Object.assign(suivi, { trajet: null, marche: true });
            return suivi.trajet;
        },
    };
    return suivre;
}

/**
 * Sens d'un trajet sur la ligne desservie au niveau joué : { direction (nom du terminus), nombre (d'arrêts jusqu'à la descente), auBout (on descend
 * au terminus) } ; null pour un ferry-boat ou une ligne à deux arrêts : il n'y a rien à choisir.
 */
export function sensDuTrajet(vehicule, { depuis, vers }) {
    const arrets = vehicule.embarcaderes;
    if (!vehicule.trace || arrets.length < 3) return null;
    const [de, a] = [depuis, vers].map((x) => arrets.findIndex((e) => e.id === x.id));
    const terminus = a > de ? arrets.at(-1) : arrets[0];
    return { direction: terminus.nom, nombre: Math.abs(a - de), auBout: arrets[a] === terminus };
}

/** « le tramway », dans une phrase : son nom court s'il en a un. */
const nomDit = (vehicule) => dansLaPhrase(vehicule.court ?? vehicule.nom);

/** Où descendre : « au bout de la ligne, au 2e arrêt », « au prochain arrêt, Quai de la Fosse » ; null : rien à choisir. */
function ouDescendre(vehicule, trajet) {
    const sens = sensDuTrajet(vehicule, trajet);
    if (!sens) return null;
    const rang = sens.nombre === 1 ? 'au prochain arrêt' : `au ${sens.nombre}e\u00a0arrêt`;
    return sens.auBout ? `au bout de la ligne, ${rang}` : `${rang}, ${trajet.vers.nom}`;
}

/** Longueur (caractères) d'un nom de lieu ou de personnage dans une bulle ; au-delà, une tournure sans lui. */
const NOM_MAX = 30;

/** L'objectif est loin, dit en une phrase : son lieu sur la carte, sinon le personnage. */
function cEstLoin({ lieu, cible }) {
    if (lieu && lieu.length <= NOM_MAX) return `${lieu}, c’est loin !`;
    const { nom } = cible.donnees ?? {};
    return cible.type === 'pnj' && nom.length <= NOM_MAX ? `${nom} est loin d’ici !` : 'C’est loin à pied !';
}

/** Début de la phrase qui dit de quel côté est l'arrêt, à `metres` m ; plus loin que `CONSEIL.approche`, à combien il est. */
export const valeursDeLArret = (metres) => ({ arret: metres > CONSEIL.approche ? `L’arrêt est à ${texteDistance(metres).replace(' ', '\u00a0')},` : 'C’est' });

/** L'objectif, passant par le véhicule : même type et même étape, autre cible, autre ligne ; `but` : sa vraie cible. `trajet` null : l'objectif tel quel. */
export function avecVehicule(objectif, trajet, vehicule) {
    if (!trajet) return objectif;
    const { depuis, vers } = trajet;
    const sens = sensDuTrajet(vehicule, trajet);
    const quoi = `${nomDit(vehicule)}${sens ? `, direction ${sens.direction}` : ` ${vers.jusqua}`}`;
    const action = `Prends ${quoi}`;
    const texte = action.length <= LIGNE_MAX ? action : `Prends ${nomDit(vehicule)}`;
    return {
        ...objectif,
        cle: `${objectif.cle}|vehicule|${depuis.id}`,
        action: texte,
        texte,
        repere: 'cible',
        but: objectif.cible,
        vehicule: { ...(trajet.sans ? { sansChemin: true } : {}), loin: cEstLoin(objectif), quoi, ...valeursDeLArret(trajet.pied), descente: ouDescendre(vehicule, trajet), gain: trajet.gain },
        cible: { ...pointsDuFerry(vehicule).find((p) => p.embarcadere === depuis.id), donnees: { nom: vehicule.passeur } },
    };
}

/** « 1 100 m » : arrondis vers le bas, aux 100 m, ou aux 50 m sous 500 m. */
export function metresDits(metres) {
    const pas = metres >= 500 ? 100 : 50;
    const rond = Math.max(pas, Math.floor(metres / pas) * pas);
    return `${String(rond).replace(/(\d)(?=\d{3}$)/, '$1\u00a0')}\u00a0m`;
}

/** Seconde bulle : où descendre, et la marche en moins ; `metres` : mesurés (mesureDuGain()), ou null : ceux du conseil, « environ ». */
export function paroleDeLaDescente({ vehicule: { descente, gain } }, metres = null) {
    const valeurs = { gain: metres === null ? `environ ${metresDits(gain)}` : metresDits(metres) };
    return descente ? { situation: 'objectifDescente', valeurs: { ...valeurs, descente } } : { situation: 'objectifGain', valeurs };
}

/**
 * Marche épargnée par `trajet` jusqu'à `cible`, sur les vrais chemins, cherchés comme celui du guide, un peu à chaque image : `pas({ obstacles, limites })` ; `metres` :
 * null tant que tout n'est pas mesuré, ou si un chemin manque (`trajet.sans` : celui qui va au but à pied).
 */
export function mesureDuGain(trajet, cible) {
    // Vers le but, le guide l'a peut-être déjà mesurée
    const marches = [[trajet.de, trajet.depuis.passeur, -1], [trajet.vers.arrivee, cible, -1], ...(trajet.metres === null ? [[trajet.de, cible, 1]] : [])];
    let total = trajet.metres ?? 0;
    let recherche = null;
    const mesure = {
        metres: null,
        pas({ obstacles, limites, calcul = GUIDAGE.calcul }) {
            if (!marches.length) return;
            const [de, a, signe] = marches[0];
            recherche ??= chercherChemin(de, a, { obstacles, limites, portee: GUIDAGE.portee });
            const fini = poursuivre(recherche, calcul);
            if (!fini) return;
            recherche = null;
            marches.shift();
            if (!fini.etapes) {
                if (signe === 1) trajet.sans = true;
                marches.length = 0;
                return;
            }
            const points = [de, ...fini.etapes, a];
            for (let i = 1; i < points.length; i++) total += signe * distance(points[i - 1], points[i]);
            if (!marches.length && total > 0) mesure.metres = total;
        },
    };
    return mesure;
}

/**
 * Au passeur de l'arrêt `depuis` : l'arrêt où descendre pour `objectif` (sans le véhicule), même si rien n'a été proposé : { id, texte (« Pour
 * <lieu> ») }, ou null si aucun ne rapproche d'au moins `CONSEIL.gain` m.
 */
export function arretConseille({ depuis, objectif, vehicule, quartiers = [], fermes = [] }) {
    const { cible, lieu } = objectif;
    if (!cible) return null;
    const ici = vehicule.embarcaderes.find((e) => e.id === depuis);
    const reste = (e) => distance(e.arrivee, cible);
    const [mieux] = vehicule.embarcaderes
        .filter((e) => destinationDe(vehicule, depuis, e.id) && traverseePermise(vehicule, depuis, { quartiers, fermes, vers: e.id }).permis)
        .sort((a, b) => reste(a) - reste(b));
    if (!mieux || distance(ici.passeur, cible) - reste(mieux) < CONSEIL.gain) return null;
    return { id: mieux.id, texte: `Pour ${lieu ?? (cible.type === 'pnj' ? cible.donnees.nom : 'ton objectif')}` };
}
