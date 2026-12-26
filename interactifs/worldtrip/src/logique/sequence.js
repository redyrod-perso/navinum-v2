/*
 * Séquence du photographe (#655), sans DOM ni moteur 3D (testé par `npm test`) : cinq plans d'environ 21 s avant la photo
 * souvenir. Chaque plan joue un geste de src/photographe1880.json ; ici, ses cadres, ses textes et ses sons. L'affichage est
 * dans src/scene/photographe.js et src/ecrans/sequence.js.
 *
 * Repère des cadres : celui de la chambre en bois (m), au sol sous son plateau, l'objectif vers +z.
 */
import { reculLibre } from './camera.js';

/**
 * `large` et `portrait` : { oeil, cible, champ (vertical, radians) } ; `sons` : [instant dans le plan (s), nom] ; `fixe` : instant (s)
 * montré avec les mouvements réduits (#656).
 */
export const PLANS = Object.freeze([
    {
        geste: 'voile',
        fixe: 2.9,
        texte: 'Le photographe se glisse sous le voile noir et le serre sous son menton.',
        large: { oeil: [-2.5, 1.55, -2.1], cible: [0, 1.12, -0.25], champ: 0.55 },
        portrait: { oeil: [-2.0, 1.5, -2.35], cible: [0, 1.0, -0.35], champ: 0.9 },
        sons: [],
        deuxCotes: true, // aussi lisible de sa droite que de sa gauche
    },
    {
        geste: 'mise_au_point',
        fixe: 2.2,
        texte: 'Il règle la netteté à la loupe : sur le verre, tu es à l’envers !',
        large: { oeil: [-0.3, 1.44, -0.6], cible: [-0.045, 1.3, -0.14], champ: 0.6 },
        portrait: { oeil: [-0.2, 1.46, -0.62], cible: [-0.04, 1.31, -0.16], champ: 1.1 },
        sons: [],
    },
    {
        geste: 'bouchon',
        fixe: 1.3,
        texte: 'Il remet le bouchon : la plaque ne doit pas voir le jour.',
        large: { oeil: [-0.75, 1.52, 1.2], cible: [0.12, 1.36, 0.22], champ: 0.5 },
        portrait: { oeil: [-0.5, 1.52, 1.6], cible: [0.25, 1.42, 0.2], champ: 1.05 },
        sons: [[1.35, 'bouchon']],
    },
    {
        geste: 'chassis',
        fixe: 3.1,
        texte: 'Il glisse le châssis qui porte la plaque, puis tire la tirette.',
        large: { oeil: [-1.15, 1.62, -0.95], cible: [0, 1.5, -0.3], champ: 0.62 },
        portrait: { oeil: [-1.15, 1.62, -1.1], cible: [0, 1.45, -0.34], champ: 1.0 },
        sons: [[2.75, 'tirette']],
        deuxCotes: true,
    },
    {
        geste: 'pose',
        fixe: 2.2,
        texte: 'Il ôte le bouchon : la plaque voit la lumière pendant trois secondes.',
        large: { oeil: [-1.25, 1.42, 2.8], cible: [0.35, 1.27, 0.19], champ: 0.42 },
        portrait: { oeil: [-0.6, 1.45, 3.05], cible: [0.46, 1.25, 0.25], champ: 1.0 },
        // La tirette se referme hors champ, une fois le bouchon remis
        sons: [[0.65, 'bouchon'], [4.2, 'bouchon'], [4.5, 'tirette']],
        /** Objectif ouvert (s) : qui bouge entre les deux est flou. */
        ouvert: [0.8, 4.1],
    },
]);

export const CONSIGNE = 'Ne bougeons plus !';
export const COMPTE = Object.freeze(['Un…', 'Deux…', 'Trois…']);

/** Début (s) de chaque plan, et durée totale, d'après les durées de `gestes` (src/photographe1880.json). */
export function durees(gestes) {
    const debuts = [];
    let total = 0;
    for (const { geste } of PLANS) {
        debuts.push(total);
        total += gestes[geste].duree;
    }
    return { debuts, total };
}

/**
 * Séquence à `t` s : { t, rang, plan, instant (s dans le plan), part (0 à 1), consigne, ouvert, compte ('' hors de la pose), fini }.
 * Après la fin : la dernière image du dernier plan.
 */
export function sequenceA(t, gestes) {
    const { debuts, total } = durees(gestes);
    const ici = Math.max(0, Math.min(t, total));
    let rang = PLANS.length - 1;
    while (rang > 0 && ici < debuts[rang]) rang -= 1;
    const plan = PLANS[rang];
    const { duree } = gestes[plan.geste];
    const instant = Math.min(duree, ici - debuts[rang]);
    const [debut, fin] = plan.ouvert ?? [Infinity, -Infinity];
    const ouvert = instant >= debut && instant < fin;
    const compte = ouvert ? COMPTE[Math.min(COMPTE.length - 1, Math.floor((COMPTE.length * (instant - debut)) / (fin - debut)))] : '';
    return { t, rang, plan, instant, part: instant / duree, consigne: Boolean(plan.ouvert) && instant < fin, ouvert, compte, fini: t >= total };
}

/** Mouvements réduits (#656) : une image par plan, ni geste ni avancée de la caméra ; textes, sons et pose ne changent pas. */
export const imageFixe = (etat) => ({ ...etat, instant: etat.plan.fixe, part: 0 });

/** Texte d'un plan et consigne de la pose : ceux de la configuration (`textes`, lirePhoto()), sinon ceux du jeu. */
export const texteDuPlan = (plan, textes = {}) => textes[plan.geste] || plan.texte;
export const texteConsigne = (textes = {}) => textes.consigne || CONSIGNE;

/** Sons à jouer entre deux images, de `avant` (exclu) à `t` (compris) ; une image très en retard n'en joue qu'un de chaque. */
export function sonsEntre(avant, t, gestes) {
    const { debuts } = durees(gestes);
    const noms = PLANS.flatMap(({ sons }, i) => sons.filter(([a]) => debuts[i] + a > avant && debuts[i] + a <= t).map(([, nom]) => nom));
    return [...new Set(noms)];
}

/** Avancée de la caméra pendant un plan (part de la distance). */
const TRAVELLING = 0.06;
/** Champ le plus large (radians) quand un mur rapproche la caméra. */
const CHAMP_MAX = 1.5;

/** Point [x, y, z] du repère de la chambre { x, y, z, angle } → { x, y, z } du monde. */
export function versLeMonde(chambre, [x, y, z]) {
    const [c, s] = [Math.cos(chambre.angle), Math.sin(chambre.angle)];
    return { x: chambre.x + c * x + s * z, y: chambre.y + y, z: chambre.z - s * x + c * z };
}

/** Part de la distance voulue au-dessous de laquelle le plan est pris de l'autre côté, s'il y a plus de place. */
const ETROIT = 0.9;

/**
 * Prise de vue d'un plan : { oeil, cible, champ } dans le monde. `rapport` : largeur / hauteur de l'écran. Un mur entre la caméra
 * et le geste : prise de l'autre côté (`deuxCotes`), sinon la caméra se rapproche et le champ s'élargit d'autant (le geste garde sa
 * taille). `vue` : obstacles de la caméra, indexés.
 */
export function prendreLePlan({ plan, part }, chambre, rapport, vue) {
    const cadre = rapport < 1 ? plan.portrait : plan.large;
    const cible = versLeMonde(chambre, cadre.cible);
    const depuis = (cote) => {
        const oeil = versLeMonde(chambre, [cadre.oeil[0] * cote, cadre.oeil[1], cadre.oeil[2]]);
        const v = { x: oeil.x - cible.x, y: oeil.y - cible.y, z: oeil.z - cible.z };
        const loin = Math.hypot(v.x, v.y, v.z);
        const direction = { x: v.x / loin, y: v.y / loin, z: v.z / loin };
        return { loin, direction, libre: Math.min(loin, reculLibre(cible, direction, loin, vue)) };
    };
    let prise = depuis(1);
    if (plan.deuxCotes && prise.libre < ETROIT * prise.loin) {
        const autre = depuis(-1);
        if (autre.libre > prise.libre) prise = autre;
    }
    const { loin, direction, libre } = prise;
    const voulue = loin * (1 - TRAVELLING * part);
    const d = Math.min(voulue, libre);
    return {
        oeil: { x: cible.x + direction.x * d, y: cible.y + direction.y * d, z: cible.z + direction.z * d },
        cible,
        champ: d < voulue ? Math.min(CHAMP_MAX, 2 * Math.atan((Math.tan(cadre.champ / 2) * voulue) / d)) : cadre.champ,
    };
}

/** Touches qui ne sont pas un mouvement du joueur : « Passer » et le parcours au clavier. */
const TOUCHES_NEUTRES = new Set(['Tab', 'Escape', 'Shift', 'Control', 'Alt', 'Meta']);
/** Glissé (px) d'un doigt déjà posé, au-delà duquel il bouge. */
const TREMBLEMENT = 4;

/** Cet événement (clavier ou pointeur) fait-il bouger le joueur pendant la pose ? `surBouton` : il vise « Passer ». */
export function estUnMouvement({ type, key, buttons = 0, movementX = 0, movementY = 0 }, surBouton = false) {
    if (type === 'keydown') return !TOUCHES_NEUTRES.has(key) && !(surBouton && (key === 'Enter' || key === ' '));
    if (surBouton) return false;
    if (type === 'pointermove') return buttons > 0 && Math.abs(movementX) + Math.abs(movementY) > TREMBLEMENT;
    return type === 'pointerdown';
}
