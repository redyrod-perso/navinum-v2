/* Réglages de « La tour du sonneur » : valeurs par défaut (celles de la maquette validée) et mise en forme de ceux reçus. */
import { nombre, texte } from '../commun/valeurs.js';
import { DECORS } from './parcours.js';

export const ETAGES_MAX = 4;

export const DEFAUTS = {
    titre: 'La tour du sonneur',
    consigne: 'Le sonneur t’attend tout en haut de la tour Pey-Berland. Grimpe avant la nuit pour sonner la cloche !',
    anecdote: 'Ce clocher est séparé de sa cathédrale, pour ne pas la faire vibrer quand les cloches sonnent. Après la Révolution, on y a même fabriqué des plombs de chasse !',
    bravo: 'La cloche sonne !',
    reussite: 'Tout Bordeaux t’entend.',
    duree: 48,
    etages: [
        { decor: 'chantier', nom: 'Le chantier, vers 1440', annonce: '', pigeons: 2, gouttes: 0, planches: true },
        { decor: 'fabrique', nom: 'La fabrique de plombs', annonce: 'Un autre siècle : la fabrique de plombs. Attention aux gouttes !', pigeons: 0, gouttes: 3, planches: true },
    ],
};

function normaliserEtage(recu, i) {
    const e = recu && typeof recu === 'object' ? recu : {};
    const decor = DECORS.includes(e.decor) ? e.decor : DECORS[0];
    return {
        decor,
        nom: texte(e.nom, `Étage ${i + 1}`),
        annonce: texte(e.annonce, ''),
        pigeons: Math.round(nombre(e.pigeons, 0, 0, 3)),
        gouttes: Math.round(nombre(e.gouttes, 0, 0, 3)),
        planches: e.planches !== false,
    };
}

export function normaliser(recus = {}) {
    const r = recus && typeof recus === 'object' ? recus : {};
    const etages = Array.isArray(r.etages) && r.etages.length ? r.etages : DEFAUTS.etages;
    return {
        ...Object.fromEntries(['titre', 'consigne', 'anecdote', 'bravo', 'reussite'].map((cle) => [cle, texte(r[cle], DEFAUTS[cle])])),
        /** Secondes de jour par étage : une tour plus haute laisse plus de temps. */
        duree: nombre(r.duree, DEFAUTS.duree, 30, 120),
        etages: etages.slice(0, ETAGES_MAX).map(normaliserEtage),
    };
}
