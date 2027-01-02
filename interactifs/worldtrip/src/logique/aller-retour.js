/*
 * Voyage aller et retour d'une grande scène (#866), sans DOM ni moteur 3D (testé par `npm test`) : un véhicule dont un seul arrêt est sur
 * la carte (un funiculaire, un ballon…). On monte, l'écran s'assombrit, on entend le véhicule, le compagnon parle, et l'on est de
 * retour au même endroit. Rien n'est construit ni dessiné : ni voiture, ni trajet. Le plan décrit
 * `vehicule` : { nom, passeur, apparence, histoire, bout, duree (s, aller et retour), apres, son, arrets, desserte, lou } :
 * - `bout` : où l'on va, avec son article (« la Croix-Rousse ») ; c'est lui, sans `trace`, qui fait de ce véhicule un aller-retour ;
 * - `arrets` : un seul desservi au niveau joué, { id, nom, passeur { x, z, angle }, arrivee { x, z, angle } } comme sur une ligne (ligne.js) ;
 * - `apres`, facultatif : id de la mission qui l'ouvre (verrouDuVehicule()) ; une mission absente du niveau ne ferme rien ;
 * - `son`, facultatif : SONS_DE_TRAJET ;
 * - `lou`, facultatif : ce que dit le compagnon dans le noir ; une phrase { texte, retour: true } n'est dite qu'une fois revenu.
 *
 * lireAllerRetour() rend la même forme que lireFerry() : embarquement, état partagé de l'équipe et bulles sont communs (ferry.js).
 */

/** Durée (s) si le plan ne la donne pas, et bornes de celle du plan. */
export const DUREE_ALLER_RETOUR = 14;
export const DUREE_ALLER_RETOUR_MIN = 6;
export const DUREE_ALLER_RETOUR_MAX = 40;
/** Sons (src/affichage/sons.js) qu'un plan peut demander. */
export const SONS_DE_TRAJET = Object.freeze(['cable']);
/** Part du voyage où le compagnon parle : au milieu de l'aller. */
export const PART_PAROLE = 0.25;

export const MOTS_ALLER_RETOUR = Object.freeze({
    monter: 'Monter', passer: 'Passer le trajet', trajet: 'le trajet',
    vehicule: 'La voiture', complet: 'est complète', retour: 'attends son retour', attend: 'attend au départ',
});

const point = (p) => p && Number.isFinite(p.x) && Number.isFinite(p.z);
const texte = (t) => typeof t === 'string' && t.trim() !== '';
const lieu = (p) => ({ x: p.x, z: p.z, angle: Number.isFinite(p.angle) ? p.angle : 0 });

/** Aller-retour du plan, relu pour le `niveau` (facultatif), ou null (une ligne, pas de `bout`, plan abîmé, ou pas un seul arrêt desservi). */
export function lireAllerRetour(plan, { niveau = null } = {}) {
    const v = plan?.vehicule;
    if (!v || v.trace || !texte(v.bout) || !Array.isArray(v.arrets)) return null;
    const desservis = niveau !== null && v.desserte && Object.hasOwn(v.desserte, niveau) && Array.isArray(v.desserte[niveau])
        ? v.desserte[niveau] : null;
    const arrets = v.arrets.filter((a) => texte(a?.id) && texte(a.nom) && point(a.passeur) && point(a.arrivee) && (!desservis || desservis.includes(a.id)));
    if (arrets.length !== 1) return null;
    const [a] = arrets;
    const lou = (Array.isArray(v.lou) ? v.lou : []).map((l) => (texte(l) ? { texte: l } : l)).filter((l) => texte(l?.texte));
    return {
        forme: null,
        allerRetour: true,
        mots: MOTS_ALLER_RETOUR,
        nom: texte(v.nom) ? v.nom : 'Le funiculaire',
        passeur: texte(v.passeur) ? v.passeur : 'Le conducteur',
        apparence: texte(v.apparence) ? v.apparence : null,
        histoire: texte(v.histoire) ? v.histoire : '',
        bout: v.bout,
        duree: Number.isFinite(v.duree) ? Math.min(DUREE_ALLER_RETOUR_MAX, Math.max(DUREE_ALLER_RETOUR_MIN, v.duree)) : DUREE_ALLER_RETOUR,
        apres: texte(v.apres) ? v.apres : null,
        son: SONS_DE_TRAJET.includes(v.son) ? v.son : null,
        lou: lou.filter((l) => l.retour !== true).map((l) => ({ texte: l.texte, metres: 0 })),
        louRetour: lou.filter((l) => l.retour === true).map((l) => l.texte),
        embarcaderes: [{ id: a.id, nom: a.nom, jusqua: '', passeur: lieu(a.passeur), bateau: { x: a.passeur.x, z: a.passeur.z }, arrivee: lieu(a.arrivee) }],
    };
}

/** Le voyage, sous la forme de traversee() (ferry.js) : on revient d'où l'on part ; `noir` : l'écran s'assombrit en route. */
export function voyageAllerRetour(vehicule) {
    const [arret] = vehicule.embarcaderes;
    return { depart: arret, arrivee: arret, de: arret.bateau, a: arret.bateau, longueur: 0, duree: vehicule.duree, angle: arret.arrivee.angle, noir: true };
}

/** Mission qui ouvre le véhicule et qui reste à réussir, { id, titre }, ou null (ouvert). `missions` : celles du niveau. */
export function verrouDuVehicule(vehicule, { missions = [], reussies = [] } = {}) {
    const m = vehicule?.apres ? missions.find(({ id }) => id === vehicule.apres) : null;
    return m && !reussies.includes(m.id) ? { id: m.id, titre: m.titre } : null;
}

/** Où en est un trajet dans le noir, `secondes` après son départ (null : pas à bord) : { noir, parole (le compagnon peut parler) }. */
export function dansLeNoir(tr, secondes) {
    const noir = Boolean(tr?.noir) && secondes !== null && secondes >= 0;
    return { noir, parole: noir && secondes >= tr.duree * PART_PAROLE };
}
