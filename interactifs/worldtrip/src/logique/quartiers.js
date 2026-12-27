/*
 * Quartiers d'une grande scène (#488), sans DOM ni moteur 3D (testé par `npm test`).
 *
 * Chaque quartier du plan (src/scenes/<id>/plan.json, `quartiers`) a son `polygone` (coordonnées du jeu, celui de
 * outils/ign/quartiers.json), un modèle détaillé et un modèle allégé. Ce module décide :
 * - lesquels montrer en détail : celui du joueur et ceux à moins de DISTANCE_DETAIL m (les « voisins ») ; un quartier
 *   déjà en détail le reste jusqu'à DISTANCE_DETAIL + MARGE_DETAIL m (pas de va-et-vient au bord) ;
 * - lesquels montrer en détail bien qu'éloignés (#683, crans qui le permettent) : ceux que la brume ne voile pas encore. Leur
 *   détail arrive en arrière-plan, un à la fois, du plus proche au plus lointain, l'allégé restant à l'écran d'ici là ;
 * - lesquels sont fermés : `ouvreApres` = nombre de missions de la destination à réussir avant d'y entrer (absent :
 *   ouvert dès le départ). Une destination qui a moins de missions que ce nombre n'en ferme aucun (le joueur ne
 *   resterait pas bloqué), et le quartier du point de départ est toujours ouvert. Seulement au
 *   premier niveau : ensuite, toute la ville est ouverte dès l'arrivée (#697, quartiersIci() de src/main.js) ;
 * - où barrer l'entrée d'un quartier fermé : à chaque passage libre de son bord (rue, quai), côté ouvert.
 * Un quartier fermé reste visible ; il devient un obstacle pour le personnage (pas pour la caméra).
 */
import { libre, RAYON } from './deplacement.js';
import { dansPolygone, distanceBord } from './terrain.js';

/** Distance (m) sous laquelle un quartier voisin est montré en détail (et son modèle détaillé chargé). */
export const DISTANCE_DETAIL = 150;
/** Au-delà de DISTANCE_DETAIL, marge (m) avant de revenir au modèle allégé. */
export const MARGE_DETAIL = 50;
/** Le détail des quartiers éloignés n'est demandé qu'après ce temps de jeu (ms) : l'entrée dans la ville passe d'abord. */
export const DELAI_LOINTAIN = 3000;
/**
 * Un petit objet du décor (tonneau, réverbère, barque) ne se dessine plus quand son rayon fait moins que cette part de sa distance
 * (#683) : quelques pixels à l'écran, mais un appel de dessin chacun. `loin` : dans un quartier éloigné, montré en détail pour ses
 * façades ; son modèle allégé n'avait pas ces objets.
 */
export const PART_VISIBLE = { proche: 0.0035, loin: 0.012 };
/** Distance (m) au bord d'un quartier fermé sous laquelle sa bulle s'affiche. */
export const DISTANCE_BULLE = 6;
/** Pas (m) de l'échantillonnage du bord d'un quartier fermé pour trouver ses passages. */
export const PAS_BORD = 1;
/** Passage plus étroit que ceci (m) : ignoré (un interstice entre deux bâtiments n'est pas une rue). */
export const PASSAGE_MIN = 1.5;

/** Quartiers du plan, avec leur boîte englobante ; [] pour une petite scène. */
export function lireQuartiers(plan) {
    return (plan.quartiers ?? []).map((q) => {
        const polygone = q.polygone ?? [];
        const xs = polygone.map((p) => p[0]);
        const zs = polygone.map((p) => p[1]);
        return {
            ...q,
            polygone,
            min: [Math.min(...xs), -1000, Math.min(...zs)],
            max: [Math.max(...xs), 1000, Math.max(...zs)],
        };
    });
}

/** Identifiant du quartier qui contient { x, z } ; hors de tous, le premier (comme outils/ign/quartiers.json). */
export function quartierDe(quartiers, { x, z }) {
    return (quartiers.find((q) => dansPolygone(x, z, q.polygone)) ?? quartiers[0])?.id ?? null;
}

/** Distance (m) de { x, z } au quartier : 0 dedans. */
export function distanceQuartier(quartier, { x, z }) {
    return dansPolygone(x, z, quartier.polygone) ? 0 : distanceBord(x, z, quartier.polygone);
}

/**
 * Identifiants des quartiers à montrer en détail depuis `position` : celui du joueur, ceux à moins de
 * `portee` m (DISTANCE_DETAIL), et ceux de `actuels` (déjà en détail) encore à moins de `portee` + MARGE_DETAIL m.
 */
export function quartiersEnDetail(quartiers, position, actuels = new Set(), portee = DISTANCE_DETAIL) {
    const ici = quartierDe(quartiers, position);
    return new Set(quartiers.filter((q) => {
        if (q.id === ici) return true;
        const d = distanceQuartier(q, position);
        return d < portee || (actuels.has(q.id) && d < portee + MARGE_DETAIL);
    }).map((q) => q.id));
}

/**
 * Quartiers fermés : [{ id, nom, mission }] où `mission` est celle qui l'ouvre ({ id, titre } de la destination), pour
 * la bulle « S'ouvre après la mission … ». `missions` : celles de la destination, dans l'ordre (src/logique/missions.js) ;
 * `reussies` : identifiants des missions réussies ; `depart` : point de départ (son quartier reste ouvert).
 */
export function quartiersFermes(quartiers, { missions = [], reussies = [], depart = null } = {}) {
    const faites = missions.filter((m) => reussies.includes(m.id)).length;
    const duDepart = depart ? quartierDe(quartiers, depart) : null;
    return quartiers
        .filter((q) => Number.isInteger(q.ouvreApres) && q.ouvreApres > 0 && q.ouvreApres <= missions.length)
        .filter((q) => q.id !== duDepart && faites < q.ouvreApres)
        .map((q) => {
            const m = missions[q.ouvreApres - 1];
            return { id: q.id, nom: q.nom, mission: { id: m.id, titre: m.titre } };
        });
}

/**
 * Un quartier ouvert ne se referme pas tant qu'on reste dans la ville (#695) : à plusieurs, les missions de l'équipe peuvent
 * manquer un instant (mission suivante lancée, départ du groupe), et le joueur s'y trouve peut-être. `avant` : fermés jusqu'ici.
 */
export const sansRefermer = (fermes, avant) => fermes.filter((f) => avant.some((a) => a.id === f.id));

/** Obstacles des quartiers fermés (pour le personnage, pas pour la caméra) : tout le polygone, marqué `ferme`. */
export function obstaclesFermes(quartiers, fermes) {
    const ids = new Set(fermes.map((f) => f.id ?? f));
    return quartiers.filter((q) => ids.has(q.id)).map((q) => ({
        nom: `quartier-${q.id}`, ferme: q.id, polygone: q.polygone, min: q.min, max: q.max,
    }));
}

/** Quartier fermé dont { x, z } est à moins de DISTANCE_BULLE m (le plus proche), ou null. */
export function quartierFermeProche(quartiers, fermes, position) {
    let proche = null;
    for (const f of fermes) {
        const q = quartiers.find((x) => x.id === f.id);
        if (!q) continue;
        const d = distanceQuartier(q, position);
        if (d < DISTANCE_BULLE && (!proche || d < proche.distance)) proche = { ...f, distance: d };
    }
    return proche;
}

/** Texte de la bulle d'un quartier fermé par une mission, ou absent du niveau joué (quartiersHorsNiveau() de niveaux.js). */
export function texteFerme(ferme) {
    if (ferme.mission) return `${ferme.nom} : s’ouvre après la mission « ${ferme.mission.titre} ».`;
    return ferme.niveau ? `Au niveau ${ferme.niveau}, le voyage continue par ici.` : 'Le voyage s’arrête ici.';
}

/**
 * Passages vers le quartier fermé `id` : là où son bord est franchissable depuis un endroit ouvert. On longe chaque
 * côté du polygone (dans les `limites` de la scène) par pas de PAS_BORD m ; un point compte s'il est libre (ni
 * bâtiment ni mer : `obstacles`, sans les quartiers fermés) et que le point à 1 m à l'extérieur l'est aussi, hors de
 * tout quartier fermé. Les points voisins forment un passage : { x, z, angle, largeur } (milieu, angle du côté, de 0
 * à π, largeur en m), où poser la barrière.
 */
export function passagesVers(quartiers, id, fermes, { obstacles, limites }) {
    const q = quartiers.find((x) => x.id === id);
    if (!q) return [];
    const autresFermes = quartiers.filter((x) => x.id !== id && fermes.some((f) => (f.id ?? f) === x.id));
    const dedans = (x, z) => x >= limites.minX && x <= limites.maxX && z >= limites.minZ && z <= limites.maxZ;
    const passages = [];
    const n = q.polygone.length;
    // Sens du polygone (aire signée) : la normale extérieure d'un côté en dépend
    let aire = 0;
    for (let i = 0; i < n; i++) {
        const [ax, az] = q.polygone[i];
        const [bx, bz] = q.polygone[(i + 1) % n];
        aire += ax * bz - bx * az;
    }
    const sens = aire > 0 ? 1 : -1;
    for (let i = 0; i < n; i++) {
        const [ax, az] = q.polygone[i];
        const [bx, bz] = q.polygone[(i + 1) % n];
        const longueur = Math.hypot(bx - ax, bz - az);
        if (!longueur) continue;
        const ux = (bx - ax) / longueur;
        const uz = (bz - az) / longueur;
        // Normale extérieure : à droite du côté pour un polygone de sens positif (repère x, z)
        const nx = sens * uz;
        const nz = -sens * ux;
        let suite = [];
        const clore = () => {
            if (suite.length && (suite.length - 1) * PAS_BORD + PAS_BORD >= PASSAGE_MIN) {
                const milieu = suite[Math.floor(suite.length / 2)];
                let angle = Math.atan2(ux, uz);
                if (angle < 0) angle += Math.PI;
                passages.push({ x: milieu.x, z: milieu.z, angle, largeur: suite.length * PAS_BORD });
            }
            suite = [];
        };
        for (let t = PAS_BORD / 2; t < longueur; t += PAS_BORD) {
            const x = ax + ux * t;
            const z = az + uz * t;
            const ox = x + nx;
            const oz = z + nz;
            const ok = dedans(x, z) && dedans(ox, oz)
                && libre(x, z, RAYON, obstacles) && libre(ox, oz, RAYON, obstacles)
                && !autresFermes.some((f) => dansPolygone(ox, oz, f.polygone));
            if (ok) suite.push({ x, z });
            else clore();
        }
        clore();
    }
    return passages;
}

/**
 * Version de chaque quartier à montrer, et celles à charger. `voulus` : quartiers à montrer en détail
 * (quartiersEnDetail) ; `prets[id]` : { detail, allege } (modèles chargés) ; `montres[id]` : version montrée
 * ('detail', 'allege' ou null) ; `ici` : quartier du joueur. Une version pas encore chargée est demandée, et l'ancienne
 * reste à l'écran jusqu'à ce qu'elle arrive (bascule sans trou). Rend { montrer: { id: version | null }, charger:
 * [[id, version]], attente } : `attente` = quartier du joueur tant que son modèle détaillé n'est pas là (écran de
 * chargement du quartier, premier passage), sinon null.
 */
export function planAffichage(quartiers, voulus, prets, montres, ici) {
    const montrer = {};
    const charger = [];
    for (const { id } of quartiers) {
        const voulue = voulus.has(id) ? 'detail' : 'allege';
        const autre = voulue === 'detail' ? 'allege' : 'detail';
        if (prets[id]?.[voulue]) {
            montrer[id] = voulue;
            continue;
        }
        charger.push([id, voulue]);
        if (montres[id] && prets[id]?.[montres[id]]) montrer[id] = montres[id];
        else montrer[id] = prets[id]?.[autre] ? autre : null;
    }
    const attente = ici && !prets[ici]?.detail ? ici : null;
    return { montrer, charger, attente };
}

/**
 * Quartiers éloignés (#683) : corrige le plan d'affichage `p` (planAffichage(), qui les a mis en allégé) pour ceux de `loin`
 * (à montrer en détail sans que le joueur en soit proche). Détail prêt : montré, et son allégé n'est plus demandé. Sinon l'allégé
 * reste, et `p.fond` nomme le quartier dont charger le détail : un seul, le plus proche de `position`, et seulement quand rien
 * d'autre ne se charge (`occupe`) ni n'est demandé ; null sinon. `prets[id].echec` : { detail, allege } vrais si leur chargement vient
 * d'échouer (nouvel essai plus tard) : ce quartier laisse passer les suivants.
 */
export function ajouterLointain(p, quartiers, loin, prets, position, occupe = false) {
    const montrer = { ...p.montrer };
    const pret = (id) => loin.has(id) && prets[id]?.detail;
    for (const { id } of quartiers) if (pret(id)) montrer[id] = 'detail';
    const charger = p.charger.filter(([id, version]) => version === 'detail' || !pret(id));
    const demande = charger.some(([id, version]) => !prets[id]?.echec?.[version]);
    const manquants = occupe || demande ? [] : quartiers.filter((q) => loin.has(q.id) && !prets[q.id]?.detail && !prets[q.id]?.echec?.detail);
    const fond = manquants.map((q) => ({ id: q.id, d: distanceQuartier(q, position) })).sort((a, b) => a.d - b.d)[0]?.id ?? null;
    return { ...p, montrer, charger, fond };
}

/**
 * Téléphone (#715) : au plus `max` quartiers en détail à la fois, ceux du joueur (`voulus`) compris et toujours gardés ; puis les plus
 * proches de `loin`. Un quartier déjà retenu (`avant`) garde sa place tant qu'un autre n'est pas nettement plus près : sans cela, deux
 * quartiers à égale distance se chargeraient et se libéreraient tour à tour. Rend l'ensemble des quartiers retenus.
 */
export function limiterLointain(quartiers, loin, voulus, position, max = Infinity, avant = new Set()) {
    if (loin.size <= max) return loin;
    const autres = quartiers.filter((q) => loin.has(q.id) && !voulus.has(q.id))
        .map((q) => ({ id: q.id, d: distanceQuartier(q, position) - (avant.has(q.id) ? MARGE_DETAIL : 0) }))
        .sort((a, b) => a.d - b.d)
        .slice(0, Math.max(0, max - voulus.size));
    return new Set([...voulus, ...autres.map((q) => q.id)]);
}

/** Un maillage de rayon `rayon` à `distance` m de la caméra est-il trop petit pour être dessiné ? `part` : une valeur de PART_VISIBLE. */
export const tropPetit = (rayon, distance, part = PART_VISIBLE.proche) => rayon < part * distance;

/** Octets → « 2,4 Mo » (une décimale, virgule). */
export const texteMo = (octets) => `${(octets / 1e6).toFixed(1).replace('.', ',')} Mo`;

/**
 * Texte de l'écran de chargement d'un quartier : « Le Panier : 2,4 Mo sur 4,6 Mo », ou « 2,4 Mo reçus » si le serveur
 * ne donne pas la taille (fichier compressé à la volée, src/logique/chargement.js).
 */
export function texteChargementQuartier(nom, recus, total) {
    return total > 0 ? `${nom} : ${texteMo(Math.min(recus, total))} sur ${texteMo(total)}` : `${nom} : ${texteMo(recus)} reçus`;
}
