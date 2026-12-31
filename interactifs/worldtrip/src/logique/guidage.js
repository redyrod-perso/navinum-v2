/*
 * Le guide (#779), sans DOM ni moteur 3D (testé par `npm test`) : le vrai chemin jusqu'à l'objectif, celui qu'on marche, et non la ligne
 * droite à travers l'eau et les murs. Une seule source pour la boussole et ses mètres (majObjectif()), les chevrons (direction.js) et
 * ce que Lou dit de la distance (suiviParoles()). Le chemin vient de trajet.js, cherché un peu à chaque image.
 */
import { ecartAngle } from './deplacement.js';
import { PORTEE, angleVers, distance } from './proximite.js';
import { chercherChemin, ligneLibre, poursuivre } from './trajet.js';

export const GUIDAGE = {
    /** Temps de calcul par image (ms) : une image de téléphone en dure 33, et Lou cherche parfois le sien en même temps. */
    calcul: 4,
    /** Le chemin s'arrête à cette distance (m) du but, comme celui de Lou. */
    portee: PORTEE - 1,
    /** Étape passée à moins de `atteint` m, ou dès que la suivante est en vue (regardé toutes les `controle` ms). */
    atteint: 1.5,
    controle: 250,
    /** Il a quitté le chemin : à plus de `ecart` m de lui sans voir l'étape, ou `recul` m de plus à marcher ; `entre` ms entre deux calculs. */
    ecart: 3,
    recul: 10,
    entre: 1000,
    /** Déplacement (m) en une image qui n'est pas de la marche : voyage rapide, descente d'un véhicule. */
    saut: 5,
    /** Sans chemin : un autre essai après `reessai` ms et `loin` m. */
    reessai: 10000,
    loin: 20,
    /** Un but nouveau dont le chemin se fait attendre (ms) : on le montre à vol d'oiseau jusque-là. */
    patience: 1500,
};
/** Un virage : ces directions, prises sur `sur` m avant et après, s'écartent d'au moins `angle` (radians). Une courbe douce n'en est pas un. */
export const VIRAGE = { angle: (35 * Math.PI) / 180, sur: 12 };
/** Place gardée devant une étape en vue : le joueur frôle les murs, la marge du calcul ne tiendrait pas. */
const MARGE_VUE = -0.05;

/** Point à `metres` m du sommet `i` de `points`, en avançant (`sens` 1) ou en reculant (−1) le long de la ligne ; son bout si elle finit avant. */
function pointA(points, i, sens, metres) {
    let reste = metres;
    let a = points[i];
    for (let k = i + sens; k >= 0 && k < points.length; k += sens) {
        const d = distance(a, points[k]);
        if (d >= reste) return { x: a.x + ((points[k].x - a.x) * reste) / d, z: a.z + ((points[k].z - a.z) * reste) / d };
        reste -= d;
        a = points[k];
    }
    return a;
}

/**
 * Vrais virages de la ligne `points` : [{ etape (le sommet), vers (direction après lui), angle (de combien tourner : positif, à gauche) }].
 * Des sommets proches qui tournent du même côté n'en font qu'un.
 */
export function virages(points) {
    const liste = [];
    let dernier = null;
    for (let i = 1; i < points.length - 1; i++) {
        const vers = angleVers(points[i], pointA(points, i, 1, VIRAGE.sur));
        const angle = ecartAngle(angleVers(pointA(points, i, -1, VIRAGE.sur), points[i]), vers);
        if (Math.abs(angle) < VIRAGE.angle) continue;
        if (dernier && dernier.i === i - 1 && Math.sign(dernier.v.angle) === Math.sign(angle) && distance(points[i - 1], points[i]) < VIRAGE.sur) {
            dernier.v.vers = vers;
            dernier.i = i;
            continue;
        }
        dernier = { i, v: { etape: points[i], vers, angle } };
        liste.push(dernier.v);
    }
    return liste;
}

/**
 * Suivi du chemin : `pas({ position, cible (ou null), obstacles, limites, version, maintenant, calcul })`, à chaque image. `version` : ce qui
 * change quand la scène change (objet ramassé, quartier ouvert) ; le chemin est alors refait. Rend null sans but, sinon :
 * - `but` : { x, z }, où il mène ; `etat` : 'attente' (premier calcul en cours), 'chemin', ou 'sans' (aucun chemin) ;
 * - `prochain` : le point à viser, sur le chemin ; `metres` : ce qui reste à marcher ;
 * - `etapes` : ce qui reste du chemin ; `virages` : ceux qui restent ; `passe` : le dernier passé, ou null ;
 * - `toutDroit()` : le but se rejoint-il en ligne droite d'ici (calculé à la demande) ? ;
 * - `depart` : change quand on repart d'ailleurs ou vers un autre but ; `cherche` : un calcul est en cours.
 */
export function suiviChemin() {
    let but = null; // { cle, x, z }
    let vu = null; // position et scène de l'image d'avant
    let chemin = null; // { etapes, reste, virages, passe, ancre, meilleur, fait }
    let recherche = null; // { suite, depuis }
    let sans = null; // { x, z, a } : aucun chemin d'ici
    let refaire = false;
    let controle = -Infinity;
    let depuis = 0;
    let depart = 0;

    const repartir = (maintenant) => {
        chemin = null;
        recherche = null;
        sans = null;
        refaire = false;
        depuis = maintenant;
        depart += 1;
    };
    const restant = (position) => {
        const [premiere] = chemin.etapes;
        return premiere ? distance(position, premiere) + chemin.reste.get(premiere) : distance(position, but);
    };
    const passer = () => {
        const [etape] = chemin.etapes.splice(0, 1);
        chemin.passe = chemin.virages.find((v) => v.etape === etape) ?? chemin.passe;
        chemin.virages = chemin.virages.filter((v) => v.etape !== etape);
    };

    function chercher(position, contexte, maintenant) {
        recherche = { depuis: { x: position.x, z: position.z }, suite: chercherChemin(position, but, { ...contexte, portee: GUIDAGE.portee }) };
        refaire = false;
        if (chemin) chemin.fait = maintenant;
    }
    function avancer(calcul, maintenant) {
        const fini = poursuivre(recherche.suite, calcul);
        if (!fini) return;
        const { depuis: de } = recherche;
        recherche = null;
        if (!fini.etapes) {
            chemin = null;
            sans = { ...de, a: maintenant };
            return;
        }
        sans = null;
        const { etapes } = fini;
        const reste = new Map();
        let total = 0;
        for (let i = etapes.length - 1; i >= 0; i--) {
            total += distance(etapes[i], etapes[i + 1] ?? but);
            reste.set(etapes[i], total);
        }
        chemin = { etapes: [...etapes], reste, virages: virages([de, ...etapes]), passe: null, ancre: de, meilleur: Infinity, fait: maintenant };
        controle = -Infinity;
    }
    /** Étapes passées, et le joueur est-il encore sur le chemin ? */
    function suivre(position, { obstacles, limites }, maintenant) {
        const { etapes } = chemin;
        while (etapes.length && distance(position, etapes[0]) < GUIDAGE.atteint) passer();
        if (maintenant - controle >= GUIDAGE.controle) {
            controle = maintenant;
            while (etapes.length > 1 && ligneLibre(position, etapes[1], obstacles, limites, MARGE_VUE)) passer();
            if (etapes.length && ligneLibre(position, etapes[0], obstacles, limites, MARGE_VUE)) chemin.ancre = { x: position.x, z: position.z };
            else if (etapes.length && ecartALaLigne(position, chemin.ancre, etapes[0]) > GUIDAGE.ecart) refaire = true;
        }
        const metres = restant(position);
        chemin.meilleur = Math.min(chemin.meilleur, metres);
        if (metres > chemin.meilleur + GUIDAGE.recul) refaire = true;
    }

    return {
        pas({ position, cible, obstacles, limites, version = obstacles, maintenant, calcul = GUIDAGE.calcul }) {
            if (!cible) {
                but = null;
                vu = null;
                return null;
            }
            const cle = `${cible.id}|${cible.x}|${cible.z}`;
            if (but?.cle !== cle || !vu || distance(vu, position) > GUIDAGE.saut) {
                but = { cle, x: cible.x, z: cible.z };
                repartir(maintenant);
            } else if (vu.version !== version) refaire = true;
            vu = { x: position.x, z: position.z, version };
            const contexte = { obstacles, limites };
            if (chemin) suivre(position, contexte, maintenant);
            if (!recherche) {
                const ailleurs = sans && maintenant - sans.a >= GUIDAGE.reessai && distance(sans, position) >= GUIDAGE.loin;
                if (chemin ? refaire && maintenant - chemin.fait >= GUIDAGE.entre : !sans || refaire || ailleurs) chercher(position, contexte, maintenant);
            }
            if (recherche) avancer(calcul, maintenant);
            const etat = chemin ? 'chemin' : sans ? 'sans' : 'attente';
            return {
                but,
                etat,
                prochain: chemin?.etapes[0] ?? but,
                metres: chemin ? restant(position) : distance(position, but),
                etapes: chemin?.etapes ?? [],
                virages: chemin?.virages ?? [],
                passe: chemin?.passe ?? null,
                toutDroit: () => jusquAuBut(position, but, obstacles, limites),
                depart,
                cherche: Boolean(recherche),
                patiente: etat === 'attente' && maintenant - depuis < GUIDAGE.patience,
            };
        },
    };
}

/** Rien entre `p` et le but (à GUIDAGE.portee m : il peut être un mur lui-même) ? */
function jusquAuBut(p, but, obstacles, limites) {
    const d = distance(p, but);
    if (d <= GUIDAGE.portee) return true;
    const t = (d - GUIDAGE.portee) / d;
    return ligneLibre(p, { x: p.x + (but.x - p.x) * t, z: p.z + (but.z - p.z) * t }, obstacles, limites, MARGE_VUE);
}

/** Distance (m) de `p` au segment de `a` à `b`. */
function ecartALaLigne(p, a, b) {
    const [dx, dz] = [b.x - a.x, b.z - a.z];
    const l2 = dx * dx + dz * dz;
    const t = l2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / l2)) : 0;
    return Math.hypot(p.x - a.x - dx * t, p.z - a.z - dz * t);
}

/** Ce que Lou dit de la distance à marcher (m) ; `tour` : reculé de `loin` m à vol d'oiseau alors qu'il a avancé de `avance` m sur le chemin. */
export const PAROLES = { approche: 60, presque: 25, recul: 30, tour: { loin: 15, avance: 10 } };

/**
 * Situation de src/logique/repliques.js à dire selon le vrai chemin, une seule fois par but : `pas({ position, objectif, guide (suiviChemin()),
 * occupe })` à chaque image, puis `dite(situation)` quand elle l'a été (sa cadence peut la faire attendre). Rend 'detour' (la distance à
 * marcher augmente), 'contourner' (bon chemin, qui éloigne d'abord), 'approche', 'presque', 'devant', ou null.
 */
export function suiviParoles() {
    let suivi = null;
    return {
        pas({ position, objectif, guide, occupe = false }) {
            const cible = objectif?.cible;
            if (!cible || !guide) return null;
            const cle = `${objectif.cle}|${cible.id}`;
            if (suivi?.cle !== cle) suivi = { cle, dites: new Set(), depart: null, plusLoin: 0 };
            const vol = distance(position, cible);
            const neuve = (situation) => !suivi.dites.has(situation) && situation;
            if (vol <= PORTEE) return !occupe && suivi.plusLoin >= 2 * PORTEE && ['pnj', 'objet', 'sortie'].includes(cible.type) ? neuve('devant') || null : null;
            suivi.plusLoin = Math.max(suivi.plusLoin, vol);
            if (guide.etat !== 'chemin' || guide.cherche) return null;
            const { metres } = guide;
            // Parti d'ailleurs, ou un panneau vient d'être ouvert : on compte à partir d'ici
            if (suivi.depart !== guide.depart || occupe) Object.assign(suivi, { depart: guide.depart, meilleur: metres, vol, metresAuPlusPres: metres, long: suivi.depart === guide.depart ? suivi.long : metres });
            suivi.meilleur = Math.min(suivi.meilleur, metres);
            suivi.long = Math.max(suivi.long, metres);
            if (vol < suivi.vol) Object.assign(suivi, { vol, metresAuPlusPres: metres });
            if (occupe) return null;
            if (metres < PAROLES.presque) return (suivi.long >= PAROLES.presque && neuve('presque')) || null;
            if (metres < PAROLES.approche) return (suivi.long >= PAROLES.approche && neuve('approche')) || null;
            if (metres > suivi.meilleur + PAROLES.recul) return neuve('detour') || null;
            const contourne = vol >= suivi.vol + PAROLES.tour.loin && metres <= suivi.metresAuPlusPres - PAROLES.tour.avance;
            return (contourne && neuve('contourner')) || null;
        },
        dite(situation) {
            suivi?.dites.add(situation);
            // « On s'éloigne » dit, on compte de là
            if (situation === 'detour' && suivi) suivi.depart = null;
        },
    };
}
