/*
 * Règles de « Rayon de soleil », sans écran ni horloge : un miroir renvoie le rayon, chaque vitre touchée s'allume et le reste (on ne casse
 * rien). Le rayon traverse les vitres allumées, rebondit sur les sombres. Un prisme le partage en trois ; à la part voulue, tout s'allume.
 *
 * Distances en pixels du jeu, temps en secondes. Ce qui se voit ou s'entend sans changer la partie est annoncé par
 * `annoncer(type, details)` : lancer, miroir, vitre, fenetre, prisme, echappe, nuage, illumine, fini.
 */
import { borner } from '../commun/valeurs.js';

/** Une vitre, et une fenêtre de trois vitres de large (px). */
export const VITRE = { largeur: 16, hauteur: 14, colonnes: 3 };
export const FENETRE = VITRE.largeur * VITRE.colonnes;
/** Pierre entre deux fenêtres (px). */
export const PIERRE = 7;
/** Durée de l'illumination, et du nuage qui passe (partie perdue). */
export const FINAL = { gagne: 3.1, allumage: 2.4, perdu: 1.3 };
const VITESSE_DOUCE = 0.75;
/** Parts de vitres allumées où tombe un prisme. */
const PRISMES = [0.18, 0.5];
/** Du haut des fenêtres au miroir (px), sur l'écran où le jeu a été réglé (188 × 380). */
const HAUTEUR_REPERE = 257;
/** Le doigt déplace un peu plus le miroir que lui-même. */
const DOIGT = 1.35;

/** Le point (x, y), en largeurs de fenêtre depuis son coin haut gauche, est-il dans l'ouverture ? */
const DEDANS = {
    ogive: (x, y) => y >= 0.87 || (Math.hypot(x - 1, y - 0.87) <= 1 && Math.hypot(x, y - 0.87) <= 1),
    'plein-cintre': (x, y) => y >= 0.5 || Math.hypot(x - 0.5, y - 0.5) <= 0.5,
    rectangle: () => true,
};
/** La même question en pixels du jeu. */
export const dansFenetre = (forme, x, y) => DEDANS[forme](x / FENETRE, y / FENETRE);

/** Place des fenêtres, du sol et du miroir sur l'écran (pixels du jeu). */
export function mesurerTerrain(largeur, hauteur) {
    const portrait = hauteur > largeur;
    const fenetres = borner(Math.floor((largeur - 20 + PIERRE) / (FENETRE + PIERRE)), 3, 5);
    const largeurVitrail = fenetres * FENETRE + (fenetres - 1) * PIERRE;
    const x = (largeur - largeurVitrail) >> 1;
    const haut = portrait ? 46 : 30;
    const sol = hauteur - (portrait ? Math.max(46, Math.trunc(hauteur * 0.15)) : 24);
    const miroir = sol - 20;
    const rangs = borner(Math.floor((miroir - haut - (portrait ? 96 : 44)) / VITRE.hauteur), 5, portrait ? 13 : 9);
    // Téléphone très haut : les fenêtres descendent un peu, la voûte se voit et le rayon a moins de vide à traverser
    const y = haut + (portrait ? borner((miroir - haut - rangs * VITRE.hauteur - 130) >> 1, 0, 40) : 0);
    return {
        largeur, hauteur, portrait, fenetres, rangs, x, y, sol, miroir, largeurVitrail,
        hauteurVitrail: rangs * VITRE.hauteur,
        // Large écran : un pilier de chaque côté, le rayon rebondit dessus
        bord: x > 34 ? x - 26 : 1,
    };
}

/** Vitres jouables, de haut en bas dans chaque fenêtre ; `x`, `y` depuis le coin du vitrail. Un coin d'arc trop petit n'en est pas une. */
export function poserVitres({ fenetres, rangs }, forme) {
    const vitres = [];
    for (let fenetre = 0; fenetre < fenetres; fenetre++) {
        for (let rang = 0; rang < rangs; rang++) {
            for (let colonne = 0; colonne < VITRE.colonnes; colonne++) {
                if (!dansFenetre(forme, (colonne + 0.5) * VITRE.largeur, (rang + 0.6) * VITRE.hauteur)) continue;
                vitres.push({ fenetre, rang, colonne, x: fenetre * (FENETRE + PIERRE) + colonne * VITRE.largeur, y: rang * VITRE.hauteur, allumee: false, eclat: 0 });
            }
        }
    }
    return vitres;
}

/**
 * @param {object} o
 * @param {object} o.reglages rendus par `normaliser()`
 * @param {object} o.terrain rendu par `mesurerTerrain()`
 * @param {boolean} o.douce vitesse douce : temps ralenti, miroir plus large, deux rayons de plus, moins de vitres à allumer
 * @param {() => number} o.hasard entre 0 et 1
 * @param {(type: string, details?: object) => void} o.annoncer
 */
export function creerPartie({ reglages, terrain, douce: depart = false, hasard = Math.random, annoncer = () => {} }) {
    let douce = depart;
    const maximum = reglages.rayons + (depart ? 2 : 0);
    const partie = {
        terrain,
        temps: 0,
        vitres: poserVitres(terrain, reglages.forme),
        allumees: 0,
        /** Rayons en réserve, celui qui joue compris. */
        reserve: maximum,
        /** Rayons en l'air : { x, y, vx, vy, trace }. */
        rayons: [],
        /** Prismes qui tombent : { x, y }. */
        prismes: [],
        miroir: { x: terrain.largeur / 2, sens: 1, marche: 0, enMarche: 0 },
        /** Avant le prochain départ du rayon (secondes). */
        attente: 1.1,
        secousse: 0,
        /** Fin : { gagne, temps, depart (part allumée à ce moment) }, null pendant le jeu. */
        final: null,
    };
    let vitesse = 0;
    let suite = 0;
    let prismes = 0;
    let fini = false;

    /** Plus d'espace à traverser, plus de vitesse : la descente laisse à peu près le même temps sur tous les écrans. */
    const echelle = () => borner((partie.terrain.miroir - partie.terrain.y) / HAUTEUR_REPERE, 0.76, 1.5);
    const vitesseDepart = () => (douce ? 112 : 132) * echelle() * reglages.vitesse;
    const vitesseMax = () => (douce ? 135 : 178) * echelle() * reglages.vitesse;
    const partVoulue = () => Math.min(reglages.part, douce ? 80 : 100) / 100;
    partie.part = () => partie.allumees / partie.vitres.length;
    /** Largeur du miroir (px) : debout, une part de l'écran ; couché, un peu plus large, car le rayon descend de moins haut. */
    partie.largeurMiroir = () => (partie.terrain.portrait ? Math.round((douce ? 56 : 42) * Math.max(1, partie.terrain.largeur / 188)) : (douce ? 64 : 50));

    function allumer(vitre) {
        if (vitre.allumee) return;
        vitre.allumee = true;
        vitre.eclat = 1;
        partie.allumees += 1;
    }

    function toucher(vitre) {
        const { vitres } = partie;
        suite += 1;
        allumer(vitre);
        // La couleur gagne les voisines : à côté toujours, au-dessus et au-dessous une fois sur deux
        for (const v of vitres) {
            if (v.fenetre !== vitre.fenetre || v.allumee) continue;
            const [dx, dy] = [Math.abs(v.colonne - vitre.colonne), Math.abs(v.rang - vitre.rang)];
            if (dx + dy === 1 && (dy === 0 || suite % 2 === 0)) allumer(v);
        }
        annoncer('vitre', { vitre, suite });
        if (vitres.every((v) => v.fenetre !== vitre.fenetre || v.allumee)) {
            partie.secousse = 0.25;
            annoncer('fenetre', { fenetre: vitre.fenetre });
        }
        if (prismes < PRISMES.length && partie.part() > PRISMES[prismes]) {
            prismes += 1;
            partie.prismes.push({ x: partie.terrain.x + vitre.x + VITRE.largeur / 2, y: partie.terrain.y + vitre.y + 10 });
        }
    }

    function finir(gagne) {
        partie.final = { gagne, temps: 0, depart: partie.part() };
        partie.rayons.length = 0;
        partie.prismes.length = 0;
        annoncer(gagne ? 'illumine' : 'nuage');
    }

    function lancer() {
        const { miroir, terrain: { miroir: y } } = partie;
        vitesse = Math.max(vitesse, vitesseDepart());
        partie.rayons.push({ x: miroir.x, y: y - 5, vx: (hasard() < 0.5 ? -0.42 : 0.42) * vitesse, vy: -0.9 * vitesse, trace: [] });
        annoncer('lancer');
    }

    function deplacerMiroir(dt, entrees) {
        const { miroir, terrain: { largeur, bord } } = partie;
        const avant = miroir.x;
        if (entrees.gauche || entrees.droite) {
            miroir.x += ((entrees.droite ? 1 : 0) - (entrees.gauche ? 1 : 0)) * 215 * dt;
            entrees.glisse = 0;
        } else if (entrees.glisse) {
            // Sans se téléporter : le reste du geste sert au pas suivant
            const pas = borner(entrees.glisse * DOIGT, -900 * dt, 900 * dt);
            miroir.x += pas;
            entrees.glisse -= pas / DOIGT;
        }
        const demi = partie.largeurMiroir() / 2;
        miroir.x = borner(miroir.x, bord + demi, largeur - bord - demi);
        if (Math.abs(miroir.x - avant) > 0.2) {
            miroir.sens = Math.sign(miroir.x - avant);
            miroir.marche += dt;
            miroir.enMarche = 0.12;
        } else miroir.enMarche -= dt;
    }

    /** Le bord du miroir renvoie de côté, le milieu tout droit ; aide discrète vers une vitre sombre proche de la direction choisie. */
    function renvoyer(rayon) {
        const { terrain, miroir, vitres } = partie;
        const ecart = borner((rayon.x - miroir.x) / (partie.largeurMiroir() / 2), -1, 1);
        let angle = ecart * 1.02 - Math.PI / 2;
        suite = 0;
        if (douce || partie.part() > 0.55) {
            let proche = douce ? 0.42 : 0.26;
            const vise = angle;
            for (const v of vitres) {
                if (v.allumee) continue;
                const vers = Math.atan2(terrain.y + v.y + VITRE.hauteur / 2 - terrain.miroir, terrain.x + v.x + VITRE.largeur / 2 - rayon.x);
                if (Math.abs(vers - vise) < proche) { proche = Math.abs(vers - vise); angle = vers; }
            }
        }
        rayon.vx = Math.cos(angle) * vitesse;
        rayon.vy = Math.sin(angle) * vitesse;
        rayon.y = terrain.miroir - 5;
        annoncer('miroir', { x: rayon.x, ecart });
    }

    /** Avance sur un axe ; un mur ou une vitre sombre renvoie sur cet axe. */
    function avancerSur(axe, rayon, dt) {
        const { terrain: t, vitres } = partie;
        const v = axe === 'x' ? 'vx' : 'vy';
        const avant = rayon[axe];
        rayon[axe] += rayon[v] * dt;
        if (rayon.x < t.bord + 3 || rayon.x > t.largeur - t.bord - 3) {
            rayon.x = borner(avant, t.bord + 3, t.largeur - t.bord - 3);
            rayon.vx = Math.abs(rayon.vx) * (rayon.x < t.largeur / 2 ? 1 : -1);
            return;
        }
        if (rayon.y < t.y - 14) {
            rayon.y = t.y - 14;
            rayon.vy = Math.abs(rayon.vy);
            return;
        }
        const x = rayon.x - t.x;
        const y = rayon.y - t.y;
        const vitre = vitres.find((c) => !c.allumee && x > c.x - 2 && x < c.x + VITRE.largeur + 2 && y > c.y - 2 && y < c.y + VITRE.hauteur + 2);
        if (!vitre) return;
        rayon[axe] = avant;
        rayon[v] *= -1;
        toucher(vitre);
    }

    function deplacerRayon(rayon, dt) {
        const { terrain: t, miroir } = partie;
        for (let i = 0; i < 3; i++) { avancerSur('x', rayon, dt / 3); avancerSur('y', rayon, dt / 3); }
        if (rayon.vy > 0 && rayon.y > t.miroir - 4 && rayon.y < t.miroir + 6 && Math.abs(rayon.x - miroir.x) < partie.largeurMiroir() / 2 + 3) renvoyer(rayon);
        const allure = vitesse / (Math.hypot(rayon.vx, rayon.vy) || 1);
        rayon.vx *= allure;
        rayon.vy *= allure;
        // Jamais presque à plat : il mettrait trop longtemps à redescendre
        if (Math.abs(rayon.vy) < vitesse * 0.28) rayon.vy = (rayon.vy < 0 ? -1 : 1) * vitesse * 0.3;
        rayon.trace.unshift([rayon.x, rayon.y]);
        if (rayon.trace.length > 9) rayon.trace.pop();
    }

    function deplacerRayons(dt) {
        const { rayons } = partie;
        for (let i = rayons.length; i--;) {
            deplacerRayon(rayons[i], dt);
            if (rayons[i].y > partie.terrain.hauteur + 6) rayons.splice(i, 1);
        }
        if (rayons.length) return;
        partie.reserve -= 1;
        partie.attente = 1;
        if (partie.reserve > 0) annoncer('echappe', { reste: partie.reserve });
    }

    function deplacerPrismes(dt) {
        const { prismes: tombent, rayons, miroir, terrain: { miroir: y, hauteur } } = partie;
        for (let i = tombent.length; i--;) {
            const p = tombent[i];
            p.y += 46 * dt;
            if (p.y > y - 6 && p.y < y + 14 && Math.abs(p.x - miroir.x) < partie.largeurMiroir() / 2 + 6) {
                tombent.splice(i, 1);
                const source = rayons[0] ?? { x: miroir.x, y: y - 6 };
                vitesse = Math.max(vitesse, vitesseDepart());
                for (const angle of [-0.5, 0.5]) rayons.push({ x: source.x, y: source.y, vx: Math.sin(angle) * vitesse, vy: -Math.cos(angle) * vitesse, trace: [] });
                annoncer('prisme', { x: p.x });
            } else if (p.y > hauteur) tombent.splice(i, 1);
        }
    }

    function jouerLeFinal(dt) {
        const { final, vitres } = partie;
        if (fini) return;
        final.temps += dt;
        if (final.gagne) {
            // Une par une, du haut vers le bas de chaque fenêtre, toujours en `FINAL.allumage` secondes
            const voulues = Math.ceil(vitres.length * (final.depart + (1 - final.depart) * Math.min(1, final.temps / FINAL.allumage)));
            for (const v of vitres) if (partie.allumees < voulues) allumer(v);
        }
        if (final.temps > (final.gagne ? FINAL.gagne : FINAL.perdu)) {
            fini = true;
            annoncer('fini', { gagne: final.gagne, reserve: partie.reserve, parfait: final.gagne && partie.reserve === maximum, part: partie.part() });
        }
    }

    /** Avance d'un pas ; `entrees` : { gauche, droite, glisse } (`glisse` est consommé). */
    partie.avancer = (dt, entrees) => {
        partie.temps += dt;
        partie.secousse = Math.max(0, partie.secousse - dt);
        for (const v of partie.vitres) v.eclat = Math.max(0, v.eclat - dt * 2.2);
        if (partie.final) return jouerLeFinal(dt);
        deplacerMiroir(dt, entrees);
        vitesse = Math.min(vitesseMax(), Math.max(vitesse, vitesseDepart()) + dt * (douce ? 0.35 : 0.95) * reglages.vitesse);
        if (partie.rayons.length) deplacerRayons(dt);
        else if ((partie.attente -= dt) <= 0) lancer();
        deplacerPrismes(dt);
        if (partie.part() >= partVoulue()) finir(true);
        else if (partie.reserve <= 0) finir(false);
        return undefined;
    };

    /** Derrière la carte de départ : quelques vitres s'allument, pour montrer le but. */
    partie.attendre = (dt) => {
        const avant = Math.trunc(partie.temps * 3);
        partie.temps += dt;
        for (const v of partie.vitres) v.eclat = Math.max(0, v.eclat - dt * 2.2);
        if (Math.trunc(partie.temps * 3) === avant || partie.part() > 0.6) return;
        const sombres = partie.vitres.filter((v) => !v.allumee);
        allumer(sombres[Math.min(sombres.length - 1, Math.trunc(hasard() * sombres.length))]);
    };

    /** Écran tourné ou redimensionné : autant de vitres allumées, aux mêmes endroits à peu près ; debout ↔ couché, le rayon repart du miroir. */
    partie.changerTerrain = (nouveau) => {
        const ancien = partie.terrain;
        const [sx, sy] = [nouveau.largeur / ancien.largeur, nouveau.hauteur / ancien.hauteur];
        const anciennes = partie.vitres;
        const part = partie.part();
        const place = (v, t) => [(v.x + VITRE.largeur / 2) / t.largeurVitrail, (v.y + VITRE.hauteur / 2) / t.hauteurVitrail];
        const placees = anciennes.map((v) => [v.allumee, ...place(v, ancien)]);
        const etaitAllumee = (v) => {
            const [x, y] = place(v, nouveau);
            const loin = ([, ax, ay]) => Math.hypot(ax - x, ay - y);
            return placees.reduce((a, b) => (loin(b) < loin(a) ? b : a))[0];
        };
        partie.terrain = nouveau;
        partie.vitres = poserVitres(nouveau, reglages.forme);
        const ordre = partie.vitres.map((v) => [etaitAllumee(v) ? 0 : 1, v]).sort((a, b) => a[0] - b[0]);
        partie.allumees = Math.round(part * ordre.length);
        for (const [, v] of ordre.slice(0, partie.allumees)) v.allumee = true;
        partie.miroir.x *= sx;
        for (const p of partie.prismes) { p.x *= sx; p.y *= sy; }
        if (nouveau.portrait !== ancien.portrait) {
            partie.rayons.length = 0;
            partie.attente = Math.max(partie.attente, 1);
            vitesse = 0; // celle du départ, différente debout et couché
        }
        for (const r of partie.rayons) { r.x *= sx; r.y *= sy; r.trace.length = 0; }
    };

    partie.adoucir = (valeur) => {
        douce = valeur;
        partie.allure = douce ? VITESSE_DOUCE : 1;
    };
    partie.adoucir(depart);
    return partie;
}
