/*
 * Règles de « Rouages », sans écran ni horloge (testées). Des axes, des roues de trois tailles, un moteur, un but. Deux roues s'engrènent si la
 * distance entre leurs axes est la somme de leurs rayons ; le mouvement part du moteur, de proche en proche, et chaque contact change le sens.
 * Une boucle qui demande deux sens à la même roue bloque tout. On ne perd jamais : un départ raté est un essai, et l'on reprend.
 */
/** Écart accepté entre la distance de deux axes et la somme des rayons. */
const JEU = 0.05;
/** Secondes entre le départ d'une roue et celui de la suivante. */
export const PAS_DE_ROUE = 0.7;
/** Secondes : arrivée réussie (la dernière dure plus longtemps), et temps pour voir ce qui n'a pas marché. */
export const ARRIVEE = 2.4;
export const FINAL = 4;
export const RATE = 1.5;

const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const seTouchent = (a, b) => Math.abs(distance(a, b) - a.rayon - b.rayon) <= JEU;
const seGenent = (a, b) => distance(a, b) < a.rayon + b.rayon - JEU;

/** Roues du plateau pour une pose (`pose[axe]` : rayon, ou 0) : le moteur, le but, puis celles posées, avec leur axe. */
const surLePlateau = ({ moteur, but, axes }, pose) => [moteur, but, ...axes.map((a, axe) => ({ x: a.x, y: a.y, rayon: pose[axe], axe })).filter((r) => r.rayon)];

/** Cette roue tient-elle sur cet axe, avec celles déjà posées ? */
export function tient(mecanisme, pose, axe, rayon) {
    const autres = pose.map((r, i) => (i === axe ? 0 : r));
    const roue = { ...mecanisme.axes[axe], rayon };
    return !surLePlateau(mecanisme, autres).some((r) => seGenent(r, roue));
}

/**
 * Où va le mouvement : `roues`, dans l'ordre où elles partent (`axe` : rang, 'moteur' ou 'but' ; `sens` : 1, celui d'une montre ; `rang` : contacts
 * depuis le moteur ; `depuis` : la roue qui l'entraîne), `bloque`, et `sens` du but (0 : il ne tourne pas).
 */
export function propager(mecanisme, pose) {
    const toutes = surLePlateau(mecanisme, pose).map((r, i) => ({ ...r, axe: ['moteur', 'but'][i] ?? r.axe }));
    const roues = [{ ...toutes[0], sens: 1, rang: 0, depuis: null }];
    let bloque = false;
    for (let i = 0; i < roues.length; i++) {
        for (const autre of toutes) {
            if (autre.axe === roues[i].axe || !seTouchent(autre, roues[i])) continue;
            const deja = roues.find((r) => r.axe === autre.axe);
            if (!deja) roues.push({ ...autre, sens: -roues[i].sens, rang: roues[i].rang + 1, depuis: roues[i].axe });
            else if (deja.sens === roues[i].sens) bloque = true;
        }
    }
    const but = roues.find((r) => r.axe === 'but');
    return { roues, bloque, sens: bloque || !but ? 0 : but.sens };
}

/** Ce que donne un départ : 'juste', 'envers', 'bloque' ou 'arret' (le mouvement n'arrive pas au but). */
export function juger(mecanisme, pose) {
    const { bloque, sens } = propager(mecanisme, pose);
    if (bloque) return 'bloque';
    return sens === 0 ? 'arret' : sens === mecanisme.but.sens ? 'juste' : 'envers';
}

/** Toutes les poses possibles, deux roues de même taille étant la même ; `retenir(pose, issue)` est appelée pour chacune. */
export function essayerTout(mecanisme, retenir) {
    const pose = mecanisme.axes.map(() => 0);
    const reste = [...mecanisme.roues];
    (function poser(axe) {
        if (axe === pose.length) { retenir([...pose], juger(mecanisme, pose)); return; }
        poser(axe + 1);
        for (const rayon of new Set(reste)) {
            if (!tient(mecanisme, pose, axe, rayon)) continue;
            const [pris] = reste.splice(reste.indexOf(rayon), 1);
            pose[axe] = pris;
            poser(axe + 1);
            pose[axe] = 0;
            reste.push(pris);
        }
    })(0);
}

/** Toutes les poses justes. */
export function resoudre(mecanisme) {
    const justes = [];
    essayerTout(mecanisme, (pose, issue) => { if (issue === 'juste') justes.push(pose); });
    return justes;
}

/**
 * Une partie : tous les mécanismes, l'un après l'autre. `phase` : 'pose' (on joue), 'marche' (les roues partent), 'rate', 'arrivee', 'fini'.
 * `annoncer(type, détails)` : prise, pose, reprise, refus, roue, rate, arrivee, suivant, fini.
 */
export function creerPartie({ reglages, douce = false, annoncer = () => {} }) {
    const { mecanismes } = reglages;
    const partie = {
        rang: 0, total: mecanismes.length, phase: 'pose', temps: 0, douce,
        /** Roue posée sur chaque axe (rang dans `roues` du mécanisme), ou null. */
        poses: [], prise: null, marche: null, issue: null, refus: null, essais: 0,
        get mecanisme() { return mecanismes[partie.rang]; },
        get rayons() { return partie.poses.map((r) => (r === null ? 0 : partie.mecanisme.roues[r])); },
        get dernier() { return partie.rang === partie.total - 1; },
        pas: () => PAS_DE_ROUE * (partie.douce ? 2 : 1),
        /** Roues parties, moteur compris ; les roues d'un même rang partent ensemble. */
        parties: () => (partie.marche ? partie.marche.roues.filter((r) => partie.phase !== 'marche' || partie.temps >= r.rang * partie.pas()) : []),
        libre: (roue) => !partie.poses.includes(roue),
        adoucir(valeur) { partie.douce = valeur; },
        /** Prend une roue en bas ; la même encore : la repose. */
        prendre(roue) {
            if (partie.phase !== 'pose' || !partie.libre(roue) || !(roue in partie.mecanisme.roues)) return;
            partie.prise = partie.prise === roue ? null : roue;
            annoncer('prise', { roue: partie.prise });
        },
        /** La roue de cet axe revient en bas. Rend son rang, ou null. */
        reprendre(axe) {
            const roue = partie.poses[axe] ?? null;
            if (partie.phase !== 'pose' || roue === null) return null;
            partie.poses[axe] = null;
            annoncer('reprise', { axe, roue });
            return roue;
        },
        /** Pose la roue prise sur cet axe. Celle qui y est revient en bas. Trop grande : refusée, et elle reste prise. Rend vrai si elle est posée. */
        poser(axe) {
            if (partie.phase !== 'pose' || partie.prise === null || !(axe in partie.poses)) return false;
            partie.reprendre(axe);
            const rayon = partie.mecanisme.roues[partie.prise];
            if (!tient(partie.mecanisme, partie.rayons, axe, rayon)) {
                partie.refus = { axe, rayon, reste: 0.5 };
                annoncer('refus', { axe });
                return false;
            }
            partie.poses[axe] = partie.prise;
            partie.prise = null;
            annoncer('pose', { axe, rayon });
            return true;
        },
        lancer() {
            if (partie.phase !== 'pose') return;
            partie.prise = null;
            partie.marche = propager(partie.mecanisme, partie.rayons);
            partie.issue = juger(partie.mecanisme, partie.rayons);
            changer('marche');
            annoncer('roue', { rang: 0 });
        },
        avancer(dt) {
            if (partie.refus && (partie.refus.reste -= dt) <= 0) partie.refus = null;
            if (partie.phase === 'pose' || partie.phase === 'fini') return;
            const avant = partie.temps;
            partie.temps += dt;
            if (partie.phase === 'marche') {
                const fin = Math.max(...partie.marche.roues.map((r) => r.rang));
                const [de, a] = [avant, partie.temps].map((t) => Math.floor(t / partie.pas() + 1e-9));
                if (a > de && a <= fin) annoncer('roue', { rang: a });
                if (a <= fin) return;
                if (partie.issue === 'juste') {
                    changer('arrivee');
                    annoncer('arrivee', { dernier: partie.dernier });
                } else {
                    partie.essais += 1;
                    changer('rate');
                    annoncer('rate', { issue: partie.issue });
                }
            } else if (partie.phase === 'rate') {
                if (partie.temps >= RATE) { partie.marche = null; partie.issue = null; changer('pose'); }
            } else if (partie.temps >= (partie.dernier ? FINAL : ARRIVEE)) {
                if (partie.dernier) { changer('fini'); annoncer('fini', { essais: partie.essais }); return; }
                partie.rang += 1;
                preparer();
                annoncer('suivant', { rang: partie.rang });
            }
        },
    };
    function changer(phase) { partie.phase = phase; partie.temps = 0; }
    function preparer() {
        partie.poses = partie.mecanisme.axes.map(() => null);
        Object.assign(partie, { prise: null, marche: null, issue: null, refus: null });
        changer('pose');
    }
    preparer();
    return partie;
}
