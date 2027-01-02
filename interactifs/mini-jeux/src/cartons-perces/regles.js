/*
 * Règles de « Cartons percés », sans écran ni horloge : un carton de cinq cases par ligne, percé au bon endroit avant que le métier
 * batte « bis, tan, claque ». À « claque », la navette passe et la ligne est tissée, telle que le joueur l'a percée.
 */
import { CASES } from './reglages.js';

export { CASES };
export const TEMPS = ['bis', 'tan', 'claque'];
/** Secondes laissées à une ligne, de la première à la dernière ; passage de la navette ; étoffe montrée avant la carte de fin. */
const LIGNE = { premiere: 5.7, derniere: 3.9 };
export const PASSAGE = 0.5;
export const FINAL = 2.8;
/** L'image fine remplace l'étoffe, de haut en bas : ce temps s'ajoute à FINAL (voir `revelation`). */
export const REVELATION = 1.6;

/** Cinq cases d'un carton → les dix fils de la ligne, en miroir. */
export const enMiroir = (cases) => [...cases, ...[...cases].reverse()];

/**
 * @param {{ reglages: object, douce?: boolean, revelation?: number, annoncer?: (type: string, details: object) => void }} options `douce` : le métier attend la navette ;
 *   `revelation` : secondes de plus à la réussite, pour montrer l'image fine
 */
export function creerPartie({ reglages, douce = false, revelation = 0, annoncer = () => {} }) {
    const modele = reglages.motif.map((ligne) => [...ligne].map((c) => c === '1'));
    const total = modele.length;
    const partie = {
        modele,
        total,
        /** Lignes tissées, telles que percées. */
        tissees: [],
        percees: Array(CASES).fill(false),
        /** Case choisie au clavier, montrée une fois le clavier employé. */
        curseur: 0,
        clavier: false,
        /** `attente` : rien ne bat avant le premier geste ; `carton` : on perce ; `passage` : la navette passe ; `final`. */
        phase: 'attente',
        temps: 0,
        battue: 0,
        justes: 0,
        final: null,
        douce,
        allure: 1,
        get ligne() { return partie.tissees.length; },
        /** Secondes laissées à la ligne en cours. */
        duree: () => (LIGNE.premiere + (LIGNE.derniere - LIGNE.premiere) * (partie.ligne / Math.max(1, total - 1))) / reglages.rythme,
        /** Part de cases justes dans ce qui est tissé (1 au départ). */
        part: () => (partie.ligne ? partie.justes / (partie.ligne * CASES) : 1),
        adoucir(valeur) { partie.douce = valeur; partie.temps = 0; partie.battue = 0; },
        percer, lancer, choisir, avancer,
    };

    const peutPercer = () => partie.phase === 'attente' || partie.phase === 'carton';

    function commencer() {
        if (partie.phase !== 'attente') return;
        partie.phase = 'carton';
        partie.temps = 0;
    }

    function percer(rang) {
        if (!peutPercer() || !(rang >= 0 && rang < CASES)) return;
        commencer();
        partie.percees[rang] = !partie.percees[rang];
        annoncer('percer', { rang, perce: partie.percees[rang], juste: partie.percees[rang] === modele[partie.ligne][rang] });
    }

    function choisir(cote) {
        if (!peutPercer()) return;
        // La première flèche montre seulement où l'on est
        if (partie.clavier) partie.curseur = (partie.curseur + cote + CASES) % CASES;
        partie.clavier = true;
    }

    /** La navette passe : au dernier temps, ou quand le joueur la lance. */
    function lancer() {
        if (!peutPercer()) return;
        const voulue = modele[partie.ligne];
        const fautes = voulue.filter((v, i) => v !== partie.percees[i]).length;
        partie.justes += CASES - fautes;
        partie.tissees.push([...partie.percees]);
        partie.phase = 'passage';
        partie.temps = 0;
        partie.battue = TEMPS.length;
        annoncer('tisser', { ligne: partie.ligne - 1, fautes });
    }

    function carton() {
        if (partie.douce) return;
        const tiers = Math.floor((partie.temps / partie.duree()) * TEMPS.length + 1e-9);
        if (tiers >= TEMPS.length) lancer();
        else if (tiers > partie.battue) {
            partie.battue = tiers;
            annoncer('battre', { temps: TEMPS[tiers - 1] });
        }
    }

    function suivante() {
        if (partie.temps < PASSAGE) return;
        partie.temps = 0;
        partie.battue = 0;
        partie.percees = Array(CASES).fill(false);
        if (partie.ligne < total) { partie.phase = 'carton'; return; }
        partie.phase = 'final';
        // Comparé en nombres entiers : 48 cases sur 60 font bien 80 %
        partie.final = { gagne: partie.justes * 100 >= reglages.part * total * CASES, part: partie.part(), parfait: partie.justes === total * CASES, dit: false };
        annoncer('final', partie.final);
    }

    function avancer(dt) {
        if (partie.phase === 'attente') return;
        partie.temps += dt;
        if (partie.phase === 'carton') carton();
        else if (partie.phase === 'passage') suivante();
        else if (partie.temps >= FINAL + (partie.final.gagne ? revelation : 0) && !partie.final.dit) {
            partie.final.dit = true;
            annoncer('fini', partie.final);
        }
    }

    return partie;
}
