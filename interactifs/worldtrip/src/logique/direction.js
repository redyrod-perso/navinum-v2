/*
 * Chevrons au bord de l'écran (#779), sans DOM ni moteur 3D (testé par `npm test`) : de quel côté tourner, 2 secondes avant un vrai virage
 * du chemin (guidage.js), ou pour se retourner quand le joueur part dans le mauvais sens. En course seulement, et toujours d'accord avec la
 * boussole (#828). Affichage : src/ecrans/direction.js.
 */
import { VITESSE_COURSE, VITESSE_MARCHE, ecartAngle } from './deplacement.js';
import { angleVers, distance } from './proximite.js';

export const CHEVRONS = {
    /** Temps (s) avant le virage, à la vitesse du moment. */
    avant: 2,
    /** Il a tourné : sa direction est à moins de cet angle (radians) de celle qui suit le virage. */
    tourne: (25 * Math.PI) / 180,
    /** Montrés au moins ce temps (ms) : un éclair ne se lirait pas. */
    min: 700,
    /** Virage passé sans tourner : à plus de `depasse` m derrière lui. */
    depasse: 5,
    /** Mauvais sens : au-delà de `dos` (radians) pendant `stable` ms ; revenu à moins de `face`, c'est fini. */
    dos: (110 * Math.PI) / 180,
    face: Math.PI / 3,
    stable: 400,
    /** Rien si près du but (m) : on le voit. */
    fin: 8,
    /** Vitesse (m/s) à partir de laquelle il court (celle d'allure(), deplacement.js), et temps (ms) moins vite après lequel ils partent : un mur frôlé. */
    course: (VITESSE_MARCHE + VITESSE_COURSE) / 2,
    ralenti: 300,
    /** La boussole montre un côté à partir de cet angle (radians) : les chevrons n'en montrent jamais un autre. */
    accord: (10 * Math.PI) / 180,
    /** Pour commencer, plus sûr : à la limite, ils clignoteraient. */
    accordNet: (3 * Math.PI) / 180,
    /** Un virage à annoncer l'est depuis ce temps (ms) : pas d'éclair. */
    sur: 100,
};
/** Droit devant ou dans le dos de la caméra (sinus de l'écart) : l'écran ne dit pas le côté, celui où se tourne le personnage le dit. */
const AMBIGU = 0.35;

/** Côté de l'écran où aller vers `vers` (direction), vu de la caméra (`lacet`) ; `angle` : direction de la marche. */
export function coteDeLEcran(lacet, angle, vers) {
    const vu = ecartAngle(lacet, vers);
    const ecart = Math.abs(Math.sin(vu)) < AMBIGU ? ecartAngle(angle, vers) : vu;
    return ecart > 0 ? 'gauche' : 'droite'; // la droite de l'écran est à −90° de la vue (deplacement.js directionMonde())
}

/** La boussole (`fleche` : direction qu'elle montre) est-elle nettement de l'autre côté de l'écran que `cote` ? */
function contraire(lacet, fleche, cote, angle = CHEVRONS.accord) {
    const ecart = Math.sin(ecartAngle(lacet, fleche));
    return Math.abs(ecart) >= Math.sin(angle) && (ecart > 0 ? 'gauche' : 'droite') !== cote;
}

/**
 * Suivi des chevrons : `pas({ maintenant, libre (ni panneau ni trajet), position, vitesse (m/s), angle (de la marche), lacet, guide
 * (suiviChemin()) })`, à chaque image, rend { cote: 'gauche' | 'droite', type: 'virage' | 'demi-tour' }, ou null. Un seul à la fois.
 */
export function suiviDirection() {
    let montre = null; // { type, cote, etape, vers, a (ms) }
    let dos = null; // depuis quand il va dans le mauvais sens (ms)
    let lent = null; // depuis quand il ne court plus (ms)
    let candidat = null; // virage bientôt annoncé : { etape, a (ms) }
    const faits = new WeakSet(); // virages déjà montrés

    /** Le virage à annoncer maintenant : le prochain du chemin, ou celui qu'on vient de passer sans avoir tourné. */
    function aVenir({ position, vitesse, angle, guide }) {
        const { etapes, virages: [prochain], passe } = guide;
        const portee = vitesse * CHEVRONS.avant;
        const reste = (vers) => Math.abs(ecartAngle(angle, vers)) >= CHEVRONS.tourne;
        if (passe && !faits.has(passe.etape) && distance(position, passe.etape) <= portee) {
            const vers = angleVers(position, guide.prochain);
            if (reste(vers)) return { ...passe, vers };
        }
        if (!prochain || faits.has(prochain.etape)) return null;
        let long = 0;
        let ici = position;
        for (const e of etapes) {
            long += distance(ici, e);
            if (long > portee) return null;
            if (e === prochain.etape) break;
            ici = e;
        }
        return reste(prochain.vers) ? prochain : null;
    }

    function fini({ position, angle, guide }) {
        if (montre.type === 'demi-tour') return Math.abs(ecartAngle(angle, angleVers(position, guide.prochain))) <= CHEVRONS.face;
        const vers = guide.etapes.includes(montre.etape) ? montre.vers : angleVers(position, guide.prochain);
        if (Math.abs(ecartAngle(angle, vers)) < CHEVRONS.tourne) return true;
        const connu = guide.etapes.includes(montre.etape) || guide.passe?.etape === montre.etape;
        return !connu || (guide.etapes[0] !== montre.etape && distance(position, montre.etape) > CHEVRONS.depasse);
    }

    /** Il va droit vers un but qu'il peut rejoindre ainsi : pas de demi-tour, même si une étape du chemin est derrière lui. */
    const versLeBut = ({ position, angle, guide }) => Math.abs(ecartAngle(angle, angleVers(position, guide.but))) < CHEVRONS.face && guide.toutDroit?.();

    return {
        pas(image) {
            const { maintenant, libre, position, vitesse, angle, lacet, guide } = image;
            const court = vitesse >= CHEVRONS.course;
            lent = court ? null : lent ?? maintenant;
            if (!libre || guide?.etat !== 'chemin' || guide.metres < CHEVRONS.fin || (!court && (!montre || maintenant - lent >= CHEVRONS.ralenti))) {
                montre = null;
                dos = null;
                return null;
            }
            const aller = angleVers(position, guide.prochain);
            if (montre && court && maintenant - montre.a >= CHEVRONS.min && fini(image)) {
                if (montre.etape) faits.add(montre.etape);
                montre = null;
            }
            const ecart = Math.abs(ecartAngle(angle, aller));
            dos = court && ecart >= CHEVRONS.dos ? dos ?? maintenant : null;
            // Il se retourne, ou la caméra tourne : du côté qui reste
            if (montre?.type === 'demi-tour' && (ecart < (5 * Math.PI) / 6 || contraire(lacet, aller, montre.cote))) montre.cote = coteDeLEcran(lacet, angle, aller);
            // La boussole d'abord, et le but qu'il voit (#828) : ce virage a fait son temps
            if (montre?.type === 'virage' && (contraire(lacet, aller, montre.cote) || guide.toutDroit?.())) {
                faits.add(montre.etape);
                montre = null;
            }
            const virage = montre || !court ? null : aVenir(image);
            const cote = virage && coteDeLEcran(lacet, angle, virage.vers);
            const bon = virage && !contraire(lacet, aller, cote, CHEVRONS.accordNet) && !guide.toutDroit?.();
            candidat = !bon ? null : candidat?.etape === virage.etape ? candidat : { etape: virage.etape, a: maintenant };
            if (candidat && maintenant - candidat.a >= CHEVRONS.sur) montre = { type: 'virage', a: maintenant, etape: virage.etape, vers: virage.vers, cote };
            else if (!montre && dos !== null && maintenant - dos >= CHEVRONS.stable && !versLeBut(image)) montre = { type: 'demi-tour', a: maintenant, cote: coteDeLEcran(lacet, angle, aller) };
            return montre && { cote: montre.cote, type: montre.type };
        },
    };
}

/**
 * Hauteur (px) des chevrons au bord `cote` de l'écran : un peu au-dessus du milieu, sinon la place libre la plus proche. `obstacles` :
 * rectangles { gauche, haut, droite, bas } à ne pas recouvrir.
 */
export function placerChevrons({ cote, taille, ecran, obstacles, marge = 8 }) {
    const gauche = cote === 'gauche' ? marge : ecran.largeur - marge - taille.largeur;
    const genes = obstacles.filter((o) => o.gauche < gauche + taille.largeur + marge && o.droite > gauche - marge);
    const libre = (y) => genes.every((o) => y + taille.hauteur + marge <= o.haut || y >= o.bas + marge);
    const voulu = Math.round(ecran.hauteur * 0.45 - taille.hauteur / 2);
    for (let d = 0; d <= ecran.hauteur; d += 4) {
        for (const y of [voulu + d, voulu - d]) if (y >= marge && y + taille.hauteur + marge <= ecran.hauteur && libre(y)) return { x: gauche, y };
    }
    return { x: gauche, y: voulu };
}
