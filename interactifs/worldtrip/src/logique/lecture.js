/*
 * Où en sont les coéquipiers sur l'écran de chargement (#581), à plusieurs : « Tom lit l’écran 2 sur 4 », « Déjà sur place :
 * Léa ». Personne n'attend personne : c'est une information. Sans DOM (testé par `npm test`).
 *
 * Un signal éphémère de la partie (`partie.signaler`), répété tant que l'écran de chargement est là : un coéquipier qui
 * arrive ou recharge sa page le reçoit aussi. Une position reçue dit que son joueur est entré.
 */

/** Type du signal. */
export const TYPE_LECTURE = 'lecture';
/** Répétition du signal (ms). */
export const REPETER_LECTURE = 4000;
/** Écrans qu'un tutoriel peut avoir, large : les données viennent d'un autre navigateur. */
const ECRANS_MAX = 20;
/** Au-delà de ce nombre de lecteurs, leurs noms seulement : la ligne doit tenir sous le tutoriel d'un téléphone. */
const DETAIL_MAX = 2;

/** Données du signal : destination, écran lu (1 à `total` ; 0 : fini) et leur nombre (0 : rien à lire). */
export const encoderLecture = ({ destination, ecran = 0, total = 0 }) => ({ d: destination, e: ecran, t: total });

/** Signal reçu (jamais de confiance) → { destination, ecran, total, entre: false }, ou null. */
export function lireLecture(donnees) {
    const { d, e, t } = donnees && typeof donnees === 'object' ? donnees : {};
    if (![d, e, t].every((v) => Number.isInteger(v) && v >= 0) || t > ECRANS_MAX || e > t) return null;
    return { destination: d, ecran: e, total: t, entre: false };
}

/**
 * Ligne à montrer, ou ''. `membres` : liste de l'équipe (membresDeLEquipe()) ; `lectures` : nom → dernier état reçu
 * ({ destination, ecran, total, entre }) ; seuls comptent les coéquipiers présents, dans la même `destination`.
 */
export function texteLecture(membres, lectures, destination) {
    const autres = membres.filter((m) => !m.moi && m.statut !== 'parti')
        .map((m) => ({ nom: m.nom, ...lectures.get(m.nom) })).filter((l) => l.destination === destination);
    const noms = (l) => l.map((a) => a.nom).join(', ');
    const lisent = autres.filter((a) => !a.entre && a.ecran > 0);
    const finis = autres.filter((a) => !a.entre && a.ecran === 0 && a.total > 0);
    const entres = autres.filter((a) => a.entre);
    return [
        ...(lisent.length > DETAIL_MAX ? [`Lisent le tutoriel : ${noms(lisent)}`] : lisent.map((a) => `${a.nom} lit l’écran ${a.ecran} sur ${a.total}`)),
        finis.length ? `Tutoriel fini : ${noms(finis)}` : '',
        entres.length ? `Déjà sur place : ${noms(entres)}` : '',
    ].filter(Boolean).join(' · ');
}
