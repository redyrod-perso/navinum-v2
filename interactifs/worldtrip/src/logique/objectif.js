/*
 * Monuments à découvrir (#685), sans DOM ni moteur 3D (testé par `npm test`) : ce qu'il reste à faire quand aucune mission n'est en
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
export const dansLaPhrase = (nom) => nom.replace(/^(La |Le |Les |L['’])/, (article) => article.toLowerCase());

/** Où aller pour ce monument, dans une phrase ; vu de loin (#573), l'endroit d'où on le voit. */
const but = (m) => `${dansLaPhrase(m.nom)}${m.depuis ? `, à voir depuis ${m.depuis}` : ''}`;

/** Ligne d'objectif ; '' : cachée. */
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
