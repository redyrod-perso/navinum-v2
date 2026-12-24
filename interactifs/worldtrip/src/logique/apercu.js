/*
 * Aperçu du tutoriel dans l'admin (#580) : quel écran montrer pour le champ en cours de saisie, et repères posés sur
 * l'image. Sans DOM (testé par `npm test`) ; affichage : src/apercu/main.js.
 */
import { BORNES_TUTORIEL, ecransDuTutoriel, lireTutoriel } from './tutoriel.js';
import { lireVoyage } from './voyage.js';

/** Au départ : l'écran « Ta mission » de la première destination. */
export const CIBLE = { destination: 0, ecran: null, voix: false, bulles: false };

/**
 * Ce que montre l'aperçu pour le champ de l'admin `champ` (« tutoriel.ecrans.2.titre ») : { destination, ecran, voix,
 * bulles }. `ecran` : son rang dans `tutoriel.ecrans`, null pour « Ta mission » de la `destination`. Un champ qui n'est pas
 * dans un écran garde la cible `actuelle` ; `bulles` : il règle les bulles, que l'aperçu ne montre pas.
 */
export function cibleDuChamp(champ, actuelle = CIBLE) {
    const [racine, nom, rang, propriete] = String(champ ?? '').split('.');
    const ici = { ...actuelle, voix: false, bulles: racine === 'tutoriel' && nom === 'bulles' };
    if (racine === 'tutoriel' && nom === 'ecrans' && /^\d+$/.test(rang)) return { ...ici, ecran: Number(rang), voix: propriete === 'texteVoix' };
    if (racine === 'destinations' && /^\d+$/.test(nom)) return { ...ici, destination: Number(nom), ecran: null };
    return ici;
}

/**
 * Écrans à montrer pour `cible` : { ecrans: { clavier, toucher }, appareil, rang, destination, personnage, missions }, à
 * donner à ouvrirTutoriel(), ou { absent } : pourquoi le jeu ne montre pas cet écran. `config` : celle de l'admin, non
 * enregistrée ; `format` : « ordinateur » (clavier) ou téléphone (toucher). Un écran réservé à l'autre appareil, ou aux
 * parties à plusieurs, se montre quand même : c'est celui qu'on règle.
 */
export function ecransDeLApercu(config, cible, format, catalogue, parDefaut) {
    const defauts = [];
    const tutoriel = lireTutoriel(config.tutoriel, (m) => defauts.push(m));
    if (!tutoriel.actif) return { absent: '« Montrer le tutoriel » est décoché : le jeu ne montre aucun écran.' };
    const voyage = lireVoyage(config, catalogue, { parDefaut });
    const destination = voyage.find((d) => d.index === cible.destination) ?? voyage[0];
    const regle = cible.ecran === null ? null : tutoriel.ecrans.find((e) => e.index === cible.ecran);
    if (regle === undefined) {
        const debut = `tutoriel, écran ${cible.ecran + 1} : `;
        const defaut = defauts.find((m) => m.startsWith(debut))?.slice(debut.length);
        return { absent: defaut ? `Le jeu ne montre pas l’écran ${cible.ecran + 1} : ${defaut}.` : `Il n’y a pas d’écran ${cible.ecran + 1}.` };
    }
    const { accueilTutoriel: accueil } = destination;
    if (!regle && !accueil) return { absent: `« ${destination.titre} » n’a pas d’écran d’accueil : son texte est vide.` };
    const habituel = format === 'ordinateur' ? 'clavier' : 'toucher';
    const appareil = regle && regle.appareil !== 'tous' ? regle.appareil : habituel;
    const aPlusieurs = cible.voix || Boolean(regle?.aPlusieurs);
    const pour = (pourAppareil) => ecransDuTutoriel(tutoriel, { accueil, appareil: pourAppareil, aPlusieurs, voix: config.vocal !== false });
    const ecrans = { clavier: pour('clavier'), toucher: pour('toucher') };
    return {
        ecrans,
        appareil,
        rang: Math.max(0, ecrans[appareil].findIndex((e) => e.index === regle?.index)),
        destination: destination.titre,
        personnage: accueil?.personnage?.nom,
        missions: destination.missions.length,
    };
}

/** Position dans l'image, en % entiers, d'un point de la page ; `cadre` : { left, top, width, height } de l'image. */
export function positionDansLImage({ x, y }, cadre) {
    const pourCent = (v, debut, taille) => Math.min(100, Math.max(0, Math.round(((v - debut) / (taille || 1)) * 100)));
    return { x: pourCent(x, cadre.left, cadre.width), y: pourCent(y, cadre.top, cadre.height) };
}

/** Repères avec un de plus en `position`, en fin de liste ; la même liste s'il y en a déjà le maximum. */
export const ajouterRepere = (reperes, position) => (reperes.length < BORNES_TUTORIEL.reperes ? [...reperes, position] : reperes);
export const placerRepere = (reperes, n, position) => reperes.map((r, i) => (i === n ? position : r));
export const retirerRepere = (reperes, n) => reperes.filter((_, i) => i !== n);

const PAS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

/** Repère déplacé par une flèche du clavier (1 %, 5 % avec Maj), ou null pour une autre touche. */
export function deplacerAuClavier({ x, y }, { key, shiftKey = false }) {
    if (!Object.hasOwn(PAS, key)) return null;
    const borner = (v) => Math.min(100, Math.max(0, Math.round(v)));
    const [dx, dy] = PAS[key].map((d) => d * (shiftKey ? 5 : 1));
    return { x: borner(x + dx), y: borner(y + dy) };
}

/** Phrase d'aide affichée par l'admin sous l'aperçu ; `choisi` : rang du repère choisi, ou null. */
export function aideDesReperes(ecran, choisi) {
    if (ecran.modele !== 'zoom') return '';
    if (!ecran.image) return 'Choisissez une image pour y poser des repères.';
    const { length } = ecran.reperes;
    const r = choisi === null ? null : ecran.reperes[choisi];
    if (r) return `Repère ${choisi + 1} : ${r.x} % depuis la gauche, ${r.y} % depuis le haut. Faites-le glisser, ou utilisez les flèches ; Suppr le retire.`;
    if (length >= BORNES_TUTORIEL.reperes) return `${length} repères, le maximum : faites-en glisser un pour le déplacer.`;
    return `Cliquez sur l’image pour poser le repère ${length + 1}${length ? ', ou faites glisser un repère pour le déplacer' : ''}.`;
}
