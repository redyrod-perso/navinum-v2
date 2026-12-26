/*
 * Photo souvenir à plusieurs (#656), sans DOM ni moteur 3D (testé par `npm test`) : la séquence du photographe commence au même
 * moment chez tous, et celui qui bouge est flou sur la photo de chacun. Tout est dans l'état partagé de la partie (et non dans
 * des signaux) : un joueur en retard ou reconnecté y retrouve l'heure du départ et les noms de ceux qui ont bougé.
 *
 *     photo: { rang (épreuve de la mission), depuis (ms, premier prêt), prets: [noms], depart: ms, bouges: [noms] }
 */
import { RienAEcrire } from './equipe.js';

/** Entre l'écriture du départ et la première image (ms) : le temps que tous le reçoivent. */
export const AVANCE_DEPART = 1200;
/** Attente la plus longue (ms) des coéquipiers, depuis le premier prêt ; au-delà, on part sans eux. */
export const ATTENTE_EQUIPE = 15 * 1000;
/** Rien n'est arrivé (réseau coupé) : chacun joue la séquence de son côté après ce délai (ms). */
export const ATTENTE_DEPART = ATTENTE_EQUIPE + 5 * 1000;

const NOMS_MAX = 8;
const noms = (liste) => [...new Set((Array.isArray(liste) ? liste : []).filter((n) => typeof n === 'string' && n.length > 0 && n.length <= 60))].slice(0, NOMS_MAX);
const heure = (v) => (Number.isFinite(v) ? v : null);

/** Photo de la mission de rang `rang`, relue sans confiance : { depuis, prets, depart, bouges }. Celle d'une autre mission ne compte pas. */
export function lirePhotoCommune(brut, rang) {
    const p = brut?.photo && typeof brut.photo === 'object' && brut.photo.rang === rang ? brut.photo : {};
    return { depuis: heure(p.depuis), prets: noms(p.prets), depart: heure(p.depart), bouges: noms(p.bouges) };
}

/** Photo à compléter ; une mission plus récente a déjà la sienne : `RienAEcrire`. */
function aCompleter(brut, rang) {
    if (Number.isFinite(brut?.photo?.rang) && brut.photo.rang > rang) throw new RienAEcrire();
    return lirePhotoCommune(brut, rang);
}

const ecrire = (brut, rang, photo) => ({ ...(brut ?? {}), photo: { rang, ...photo } });

/** Joueurs présents que le photographe attend encore. */
export const attendus = (photo, presents) => presents.filter((nom) => !photo.prets.includes(nom));

/** Peut-on commencer ? Tous les présents sont prêts, ou le premier attend depuis trop longtemps. */
export const peutPartir = (photo, presents, maintenant) => photo.prets.length > 0
    && (attendus(photo, presents).length === 0 || maintenant - (photo.depuis ?? maintenant) >= ATTENTE_EQUIPE);

/** `moi` est prêt (ou n'aura pas de séquence : personne ne doit l'attendre) ; le dernier donne l'heure du départ. */
export function pretPourLaPhoto(brut, { rang, moi, presents, maintenant }) {
    const p = aCompleter(brut, rang);
    if (p.prets.includes(moi)) throw new RienAEcrire();
    const photo = { ...p, depuis: p.depuis ?? maintenant, prets: [...p.prets, moi] };
    return ecrire(brut, rang, { ...photo, depart: p.depart ?? (peutPartir(photo, presents, maintenant) ? maintenant + AVANCE_DEPART : null) });
}

/** Un joueur attendu est parti, ou tarde trop : l'heure du départ. Déjà donnée, ou pas encore permis : `RienAEcrire`. */
export function departDeLaPhoto(brut, { rang, presents, maintenant }) {
    const p = aCompleter(brut, rang);
    if (p.depart !== null || !peutPartir(p, presents, maintenant)) throw new RienAEcrire();
    return ecrire(brut, rang, { ...p, depart: maintenant + AVANCE_DEPART });
}

/** `moi` a bougé pendant la pose : flou sur la photo de tous. */
export function bougerSurLaPhoto(brut, { rang, moi }) {
    const p = aCompleter(brut, rang);
    if (p.bouges.includes(moi)) throw new RienAEcrire();
    return ecrire(brut, rang, { ...p, bouges: [...p.bouges, moi] });
}

/** À qui d'écrire le départ : le premier prêt encore présent ; il ne le fait pas (réseau coupé), un autre 3 s plus tard. */
export function ecritLeDepart(photo, { moi, presents, maintenant }) {
    if (photo.depart !== null || !peutPartir(photo, presents, maintenant)) return false;
    return photo.prets.find((nom) => presents.includes(nom)) === moi || maintenant - (photo.depuis ?? maintenant) >= ATTENTE_EQUIPE + 3000;
}

/**
 * Temps de la séquence commune (s), à lire à chaque image : négatif avant le départ, le même chez tous ensuite. `lire()` →
 * lirePhotoCommune(), ou null hors groupe ; `commune()` : horloge de la partie (ms) ; `ici()` : celle de l'appareil (ms). Sans
 * départ après ATTENTE_DEPART, départ aberrant ou groupe quitté : la séquence continue de son côté.
 */
export function creerTemps({ lire, commune, ici }) {
    const debut = ici();
    let origine = null;
    let t = -1;
    return () => {
        if (origine === null) {
            const p = lire();
            const lu = p && p.depart !== null ? (commune() - p.depart) / 1000 : null;
            if (lu !== null && lu > -5) return (t = lu);
            if (p && lu === null && ici() - debut < ATTENTE_DEPART) return t;
            origine = ici() - Math.max(0, t) * 1000;
        }
        return (t = (ici() - origine) / 1000);
    };
}
