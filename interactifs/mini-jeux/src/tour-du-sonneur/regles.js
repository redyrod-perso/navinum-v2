/*
 * Règles de « La tour du sonneur », sans écran ni horloge : `avancer(dt, entrees)` fait un pas et prévient par `annoncer(type, détails)`.
 * Une chute ramène plus bas, jamais au début ; seule la nuit fait perdre.
 */
import { ecart, modulo, construireTour } from './parcours.js';

const VITESSE = 66;
const ELAN = { sol: 900, air: 560 };
const SAUT = 205;
const PESANTEUR = 540;
const CHUTE_MAX = 300;
/** Encore un saut juste après le bord, et un appui un peu trop tôt compte quand même (secondes). */
const RATTRAPAGE = 0.12;
const AVANCE = 0.15;
const TAILLE = 17;
/** Passage d'une porte : moment où le joueur est de l'autre côté, puis où il ressort. */
export const PASSAGE = { milieu: 0.35, fin: 1.05 };
const TOMBEE = 2.6;
/** Dernières secondes de jour, comptées à voix haute. */
const ALERTE = 10;
/** Durée de l'image de fin avant la carte. */
export const FINAL = { gagne: 2.8, perdu: 1.4 };
/** « Vitesse douce » : temps ralenti, journée plus longue, planches plus larges et plus solides, gouttes plus rares, aucun pigeon. */
const NORMALE = { allure: 1, jour: 1, marge: 0, tient: 0.75, gouttes: 1, pigeons: true };
const DOUCE = { allure: 0.75, jour: 1.8, marge: 7, tient: 1.3, gouttes: 1.6, pigeons: false };

export function creerPartie({ reglages, douce = false, annoncer = () => {} }) {
    const tour = construireTour(reglages.etages);
    let mode = douce ? DOUCE : NORMALE;
    let alerte = 0;
    const joueur = {
        u: 55, alt: 0, vu: 0, vy: 0, sol: tour.plateformes[0], sens: 1, marche: 0, etourdi: 0, protege: 0,
        /** En train de passer une porte : { temps, vers }. */
        porte: null, rattrapage: 0, avance: 0,
    };

    const partie = {
        tour, joueur,
        temps: 0,
        total: reglages.etages.length * reglages.duree * mode.jour,
        reste: 0,
        etage: 0,
        final: null,
        get allure() { return mode.allure; },
        /** Une planche est plus large en vitesse douce : le dessin et les règles lisent les mêmes bords. */
        bords: (p) => (p.plein ? [p.u0, p.u1] : [p.u0 - mode.marge, p.u1 + mode.marge]),
        pigeons: () => (mode.pigeons ? tour.pigeons : []),
        adoucir(valeur) {
            const nouveau = valeur ? DOUCE : NORMALE;
            const rapport = nouveau.jour / mode.jour;
            partie.total *= rapport;
            partie.reste *= rapport;
            mode = nouveau;
        },
        avancer,
    };
    partie.reste = partie.total;

    function dessus(p, u) {
        if (p.plein) return true;
        const [u0, u1] = partie.bords(p);
        return Math.abs(ecart(u, (u0 + u1) / 2)) <= (u1 - u0) / 2 + 3;
    }

    function etourdir(sens) {
        if (joueur.protege > 0 || joueur.porte) return false;
        Object.assign(joueur, { vy: 120, vu: sens * 55, sol: null, etourdi: 0.4, protege: 1.4 });
        annoncer('touche', { u: joueur.u, alt: joueur.alt + 10 });
        return true;
    }

    function avancerPlanches(dt) {
        for (const p of tour.plateformes) {
            if (p.tombee > 0) {
                p.tombee = Math.max(0, p.tombee - dt);
            } else if (p.tremble > 0) {
                p.tremble += dt;
                if (p.tremble <= mode.tient) continue;
                Object.assign(p, { tremble: 0, tombee: TOMBEE });
                if (joueur.sol === p) joueur.sol = null;
                annoncer('cede', { u: (p.u0 + p.u1) / 2, alt: p.alt });
            }
        }
    }

    function passerPorte(dt) {
        const { porte } = joueur;
        porte.temps += dt;
        if (porte.temps > PASSAGE.milieu) joueur.u = porte.vers;
        if (porte.temps > PASSAGE.fin) Object.assign(joueur, { porte: null, protege: 0.6 });
    }

    function sauter() {
        joueur.avance = 0;
        const p = joueur.sol;
        if (p && p.porte !== null && Math.abs(ecart(joueur.u, p.porte)) < 9) {
            const autre = tour.portes.find((q) => q.rangee === p.rangee && q !== p);
            Object.assign(joueur, { porte: { temps: 0, vers: autre.porte }, vu: 0 });
            annoncer('porte', {});
            return;
        }
        Object.assign(joueur, { vy: SAUT, sol: null, rattrapage: 0 });
        annoncer('saut', {});
    }

    function avancerJoueur(dt, { gauche, droite, saut }) {
        joueur.protege -= dt;
        joueur.etourdi -= dt;
        joueur.rattrapage = joueur.sol ? RATTRAPAGE : joueur.rattrapage - dt;
        joueur.avance = saut ? AVANCE : joueur.avance - dt;
        if (joueur.etourdi <= 0) {
            const sens = (droite ? 1 : 0) - (gauche ? 1 : 0);
            const pas = (joueur.sol ? ELAN.sol : ELAN.air) * dt;
            joueur.vu += Math.max(-pas, Math.min(pas, sens * VITESSE - joueur.vu));
            if (sens) joueur.sens = sens;
            joueur.marche = sens && joueur.sol ? joueur.marche + dt : 0;
            if (joueur.avance > 0 && joueur.rattrapage > 0) sauter();
            if (joueur.porte) return;
        }
        joueur.u = modulo(joueur.u + joueur.vu * dt);
        const { sol } = joueur;
        if (sol && !dessus(sol, joueur.u)) Object.assign(joueur, { sol: null, vy: 0 });
        else if (sol?.cede && !sol.tremble) {
            sol.tremble = 0.001;
            annoncer('tremble', {});
        }
        if (!joueur.sol) tomber(dt);
    }

    function tomber(dt) {
        const avant = joueur.alt;
        joueur.vy = Math.max(-CHUTE_MAX, joueur.vy - PESANTEUR * dt);
        joueur.alt += joueur.vy * dt;
        if (joueur.vy > 0) return;
        const p = tour.plateformes.find((q) => !q.tombee && avant >= q.alt - 0.01 && joueur.alt <= q.alt && dessus(q, joueur.u));
        if (!p) return;
        if (joueur.vy < -150) annoncer('atterrit', {});
        Object.assign(joueur, { alt: p.alt, vy: 0, sol: p });
        if (p.plein && p.etage > partie.etage) {
            partie.etage = p.etage;
            annoncer('etage', { etage: p.etage, sommet: p.matiere === 'haut' });
        }
    }

    function avancerPigeons(dt) {
        for (const p of partie.pigeons()) {
            p.u += p.vitesse * p.sens * dt;
            if (p.u > p.b) p.sens = -1;
            if (p.u < p.a) p.sens = 1;
            const e = ecart(joueur.u, p.u);
            if (Math.abs(e) < 8 && joueur.alt < p.alt + 18 && joueur.alt + TAILLE > p.alt + 9) etourdir(e < 0 ? -1 : 1);
        }
    }

    function avancerGouttes(dt) {
        for (const g of tour.gouttes) {
            g.attente -= dt;
            if (g.alt === null) {
                if (g.attente <= 0) Object.assign(g, { alt: g.haut, attente: g.periode * mode.gouttes });
                continue;
            }
            g.alt -= 115 * dt;
            const e = ecart(joueur.u, g.u);
            if (Math.abs(e) < 6 && g.alt < joueur.alt + TAILLE && g.alt > joueur.alt && etourdir(e < 0 ? -1 : 1)) g.alt = null;
            else if (g.alt < g.bas + 2) {
                g.alt = null;
                annoncer('goutte', { u: g.u, alt: g.bas, etage: g.etage });
            }
        }
    }

    function finir(gagne) {
        partie.final = { gagne, temps: 0, fini: false };
        joueur.vu = 0;
        annoncer(gagne ? 'cloche' : 'nuit', {});
    }

    function avancer(dt, entrees) {
        partie.temps += dt;
        const { final } = partie;
        if (final) {
            final.temps += dt;
            if (final.fini || final.temps <= (final.gagne ? FINAL.gagne : FINAL.perdu)) return;
            final.fini = true;
            annoncer('fini', { gagne: final.gagne, reste: Math.ceil(partie.reste), presque: joueur.alt >= tour.bases.at(-1) && tour.bases.length > 1 });
            return;
        }
        partie.reste = Math.max(0, partie.reste - dt);
        if (!partie.reste) { finir(false); return; }
        if (partie.reste < ALERTE && Math.ceil(partie.reste) !== alerte) {
            alerte = Math.ceil(partie.reste);
            annoncer('alerte', { reste: alerte });
        }
        avancerPlanches(dt);
        if (joueur.porte) passerPorte(dt);
        else avancerJoueur(dt, entrees);
        avancerPigeons(dt);
        avancerGouttes(dt);
        if (joueur.sol?.matiere === 'haut' && Math.abs(ecart(joueur.u, tour.cloche)) < 12) finir(true);
    }

    return partie;
}
