/* Rendez-vous programmés (#501), en mots : lequel annoncer, quand, dans combien de temps. Calcul seulement. */

/** Heure du musée, celle où l'admin règle les rendez-vous (`App\Schedule::FUSEAU`), où que soit réglé l'appareil. */
const FUSEAU = 'Europe/Paris';
const MINUTE = 60000;
const HEURE = 60 * MINUTE;
/** Retard au plus de la partie d'un rendez-vous sur son heure d'ouverture : tâche planifiée, puis lecture par la page. */
const RETARD = 90000;
const JOURS = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

const format = new Intl.DateTimeFormat('en-GB', { timeZone: FUSEAU, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' });

/** @returns {{date: Date, heures: number, minutes: number}} `date` : le jour, au musée (à minuit, en temps universel) */
function auMusee(instant) {
    const v = Object.fromEntries(format.formatToParts(instant).map(({ type, value }) => [type, Number(value)]));
    return { date: new Date(Date.UTC(v.year, v.month - 1, v.day)), heures: v.hour, minutes: v.minute };
}

/** Heure montrée par l'horloge posée sur la scène. */
export function aiguilles(heure) {
    const { heures, minutes } = auMusee(Date.parse(heure));
    return { heures, minutes };
}

/** « À 15 h », « Demain à 15 h 30 », « Samedi à 15 h », « Le 12 janvier à 15 h ». */
export function quand(heure, maintenant) {
    const { date, heures, minutes } = auMusee(Date.parse(heure));
    const a = `à ${heures}\u00a0h${minutes ? `\u00a0${String(minutes).padStart(2, '0')}` : ''}`;
    const jours = Math.round((date - auMusee(maintenant).date) / (24 * HEURE));
    if (jours <= 0) return `À${a.slice(1)}`;
    if (jours === 1) return `Demain ${a}`;
    if (jours < 7) return `${JOURS[date.getUTCDay()]} ${a}`;
    return `Le ${date.getUTCDate() === 1 ? '1er' : date.getUTCDate()} ${MOIS[date.getUTCMonth()]} ${a}`;
}

/** « À 15 h, tous en équipe » */
export const annonce = ({ titre, heure }, maintenant) => `${quand(heure, maintenant)}, ${titre}`;

/**
 * « dans 3 h 05 », puis « dans 12 min 34 s » la dernière heure. Vide plus d'un jour avant, et une fois l'heure passée.
 * @param {boolean} secondes - faux (mouvement réduit) : à la minute, rien ne change plus souvent
 */
export function compteARebours(heure, maintenant, secondes = true) {
    const reste = Date.parse(heure) - maintenant;
    if (!(reste > 0) || reste >= 24 * HEURE) return '';
    if (secondes && reste < HEURE) {
        const total = Math.ceil(reste / 1000);
        if (total === 3600) return 'dans\u00a01\u00a0h';
        const [min, s] = [Math.floor(total / 60), total % 60];
        return min ? `dans\u00a0${min}\u00a0min\u00a0${String(s).padStart(2, '0')}\u00a0s` : `dans\u00a0${s}\u00a0s`;
    }
    const total = Math.ceil(reste / MINUTE);
    if (total === 1) return 'dans moins d\'une minute';
    const [h, min] = [Math.floor(total / 60), total % 60];
    if (!h) return `dans\u00a0${min}\u00a0min`;
    return `dans\u00a0${h}\u00a0h${min ? `\u00a0${String(min).padStart(2, '0')}` : ''}`;
}

/**
 * Prochain rendez-vous à annoncer. Une fois sa partie ouverte, il n'est plus annoncé si elle n'attend personne : complète,
 * déjà lancée, ou jamais ouverte.
 * @template {{etape: string, heure: string, ouverture: string}} T
 * @param {T[]} liste - du plus proche au plus lointain
 * @param {?Object<string, number>} parEtape - parties à rejoindre par étape ; null : pas encore lu
 * @returns {T|undefined}
 */
export const prochain = (liste, parEtape, maintenant) => liste.find(({ etape, heure, ouverture }) => Date.parse(heure) > maintenant
    && (!parEtape || maintenant < Date.parse(ouverture) + RETARD || parEtape[etape] > 0));
