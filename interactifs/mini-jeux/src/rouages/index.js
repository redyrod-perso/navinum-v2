/*
 * « Rouages » : poser les roues à dents qui manquent, pour que le mouvement aille d'un moteur à ce qui doit s'animer, dans le bon sens.
 * Un mini-jeu décrit ses textes et rend une partie ; le cadre (`../commun/cadre.js`) s'occupe du reste.
 */
import { axeProche, mesurerAtelier, sousLeDoigt } from './atelier.js';
import { CHANTS, creerDessin } from './dessin.js';
import { normaliser } from './reglages.js';
import { creerPartie } from './regles.js';

/** Déplacement (pixels du jeu) à partir duquel un doigt posé fait glisser la roue. */
const GLISSE = 5;

/** Un appui au clavier → ce qu'il veut dire, ou null : Tab et flèches, Entrée, Espace. */
const TOUCHES = { ArrowLeft: { cote: -1 }, ArrowUp: { cote: -1 }, ArrowRight: { cote: 1 }, ArrowDown: { cote: 1 }, Enter: { valider: true }, ' ': { demarrer: true } };

export const rouages = {
    id: 'rouages',
    appuis: true,
    /** Le doigt peut aussi faire glisser : voir `glisser` dans commun/entrees.js. */
    glisser: true,
    /** La partie lit elle-même ses touches : `touche()`, plus bas. */
    clavier: true,
    /** On ne perd jamais : un départ raté compte comme un essai, « Passer » vient en pleine partie (commun/cadre.js). */
    sansEchec: true,
    normaliser,
    textes: (reglages) => ({
        titre: reglages.titre,
        consigne: reglages.consigne,
        geste: 'Touche une roue, puis un axe. Touche-la encore : elle revient. Puis « En marche ». Au clavier : flèches, Entrée pour poser, Espace pour démarrer.',
        anecdote: reglages.anecdote,
        scene: 'Un mécanisme à roues dentées : à gauche la roue du moteur, à droite la roue d’arrivée, entre les deux des axes vides, et des roues de trois tailles à poser.',
    }),
    creer({ ctx, taille, reglages, douce, reduit, sons, eclats, dire, finir, rater }) {
        const cloc = (f, retard = 0) => sons.note(f, { duree: 0.06, onde: 'square', volume: 0.04, retard });
        const arriver = (dernier) => {
            const { x, y } = dessin.sujet();
            eclats.jeter(x, y, dernier ? 40 : 14, [reglages.petite, reglages.moyenne, reglages.grande, '#fbf7ee'], { vitesse: dernier ? 110 : 70, chute: 60, vie: 0.9 });
            const notes = reglages.arrivee === 'cloche' ? [[659, 0.9]] : [[587, 0.1], [784, 0.12], [740, 0.1], [988, 0.4]];
            for (const debut of dernier ? CHANTS : []) {
                let t = debut;
                for (const [f, duree] of notes) { sons.note(f, { duree, onde: reglages.arrivee === 'cloche' ? 'sine' : 'sawtooth', volume: 0.07, retard: t }); t += duree; }
            }
            if (!dernier) sons.suite([392, 494, 587], { pas: 0.1, onde: 'triangle', volume: 0.08 });
        };
        const reactions = {
            prise: ({ roue }) => cloc(roue === null ? 330 : 440),
            pose: () => { cloc(523); cloc(659, 0.06); },
            reprise: () => cloc(330),
            refus() { sons.note(140, { duree: 0.25, onde: 'sawtooth', volume: 0.06 }); sons.bruit({ duree: 0.08, volume: 0.08, frequence: 500 }); },
            roue: ({ rang }) => { cloc(262 * 2 ** (rang / 6)); sons.bruit({ duree: 0.05, volume: 0.05, frequence: 1800 }); },
            rate({ issue }) {
                sons.suite([262, 208], { pas: 0.16, onde: 'triangle', volume: 0.08 });
                dire({ envers: reglages.envers, bloque: 'Ces roues se bloquent l’une l’autre.', arret: 'Le mouvement s’arrête ici.' }[issue], 3200);
                rater();
            },
            arrivee: ({ dernier }) => arriver(dernier),
            suivant: mesurer,
            fini: () => finir({ gagne: true, titre: reglages.bravo, texte: reglages.fin }),
        };
        const partie = creerPartie({ reglages, douce, annoncer: (type, details) => reactions[type](details) });
        const dessin = creerDessin({ ctx, partie, reglages, eclats, reduit });
        /** Axe choisi avant la roue ; place du clavier, dans `places()` ; doigt posé : { roue, axe, x0, y0, x, y, bouge, deja }. */
        const geste = { vise: null, curseur: null, doigt: null };
        let plan;
        let derniere = taille;
        function mesurer() {
            plan = mesurerAtelier(derniere, partie.mecanisme);
            dessin.changerPlan(plan);
            Object.assign(geste, { vise: null, curseur: null, doigt: null });
        }
        mesurer();

        /** Ce que le clavier parcourt : les roues encore en bas, puis les axes. */
        const places = () => [...partie.mecanisme.roues.map((_, roue) => ({ roue })).filter(({ roue }) => partie.libre(roue)), ...partie.poses.map((_, axe) => ({ axe }))];
        const estIci = (a, b) => a?.roue === b?.roue && a?.axe === b?.axe;
        const premiere = (test) => places().find(test) ?? null;
        /** Rend faux si l'on sort de la liste. */
        function parcourir(cote) {
            const liste = places();
            const ici = liste.findIndex((p) => estIci(p, geste.curseur));
            const suivante = geste.curseur ? ici + cote : cote > 0 ? 0 : liste.length - 1;
            geste.curseur = liste[suivante] ?? null;
            return geste.curseur !== null;
        }
        function valider() {
            const { curseur } = geste;
            if (!curseur) parcourir(1);
            else if (curseur.roue !== undefined) {
                partie.prendre(curseur.roue);
                if (partie.prise !== null) geste.curseur = premiere((p) => p.axe !== undefined && partie.poses[p.axe] === null) ?? premiere((p) => p.axe !== undefined);
            } else if (partie.prise !== null) { if (partie.poser(curseur.axe)) geste.curseur = premiere((p) => p.roue !== undefined) ?? curseur; } else partie.reprendre(curseur.axe);
        }

        function toucher({ x, y }) {
            geste.curseur = null;
            geste.doigt = null;
            const cible = sousLeDoigt(plan, x, y);
            if (partie.phase !== 'pose' || !cible) return;
            if (cible.marche) partie.lancer();
            else if (cible.roue !== undefined) {
                if (!partie.libre(cible.roue)) return;
                const deja = partie.prise === cible.roue;
                if (!deja) partie.prendre(cible.roue);
                geste.doigt = { roue: cible.roue, x0: x, y0: y, x, y, bouge: false, deja };
            } else if (partie.prise !== null) { partie.poser(cible.axe); geste.vise = null; } else if (partie.poses[cible.axe] !== null) {
                geste.doigt = { roue: partie.poses[cible.axe], axe: cible.axe, x0: x, y0: y, x, y, bouge: false };
            } else geste.vise = geste.vise === cible.axe ? null : cible.axe;
        }
        function bouger({ x, y }) {
            const d = geste.doigt;
            if (!d) return;
            Object.assign(d, { x, y });
            if (d.bouge || Math.hypot(x - d.x0, y - d.y0) < GLISSE) return;
            d.bouge = true;
            geste.vise = null;
            if (d.axe !== undefined) { partie.reprendre(d.axe); partie.prendre(d.roue); }
        }
        /** Doigt levé (`ou` : null s'il a quitté l'écran). */
        function lacher(ou) {
            const d = geste.doigt;
            geste.doigt = null;
            if (!d) return;
            if (d.bouge) {
                const axe = ou && axeProche(plan, ou.x, ou.y);
                if (ou && axe !== null) partie.poser(axe);
                if (partie.prise === d.roue) partie.prendre(d.roue); // à côté, ou refusée : elle retourne en bas
            } else if (d.axe !== undefined) partie.reprendre(d.axe);
            else if (d.deja) partie.prendre(d.roue);
            else if (geste.vise !== null) { if (!partie.poser(geste.vise)) partie.prendre(d.roue); geste.vise = null; }
        }
        function jouer(appui) {
            if (appui.demarrer) partie.lancer();
            else if (appui.valider) valider();
            else if (appui.bouge) bouger(appui.bouge);
            else if ('lache' in appui) lacher(appui.lache);
            else if (!appui.cote) toucher(appui);
            else if (!parcourir(appui.cote) && !appui.tab) parcourir(appui.cote); // les flèches font le tour
        }

        return {
            partie,
            geste,
            get plan() { return plan; },
            /** Une touche → un appui, ou null si elle est pour la page : Tab sort du plateau par ses deux bouts, vers « Son » et « Pause ». */
            touche({ key, shiftKey }) {
                if (key !== 'Tab') return Object.hasOwn(TOUCHES, key) ? TOUCHES[key] : null;
                const cote = shiftKey ? -1 : 1;
                const bout = cote > 0 ? places().at(-1) : places()[0];
                if (geste.curseur && estIci(bout, geste.curseur)) { geste.curseur = null; return null; }
                return { cote, tab: true };
            },
            allure: () => 1,
            adoucir: (valeur) => partie.adoucir(valeur),
            relacher: () => lacher(null),
            avancer(dt, { appuis }) { appuis.forEach(jouer); partie.avancer(dt); },
            dessiner: () => dessin.dessiner({ vise: geste.vise, curseur: geste.curseur, tiree: geste.doigt?.bouge ? geste.doigt : null }),
            redimensionner(nouvelle) { derniere = nouvelle; mesurer(); },
            info: () => ({ texte: [`${partie.rang + 1} sur ${partie.total}`, reglages.noms[partie.rang]].filter(Boolean).join(' · '), part: (partie.rang + (['arrivee', 'fini'].includes(partie.phase) ? 1 : 0)) / partie.total }),
        };
    },
};
export { normaliser, DEFAUTS } from './reglages.js';
