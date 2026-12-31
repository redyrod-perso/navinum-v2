/*
 * Règles de « Lever de rideau », sans écran ni horloge : le machiniste court dans les cintres et lâche des objets, le
 * joueur rattrape ce que chaque artiste attend et évite les pièges. À la fin, le rideau s'ouvre sur ce qui a été sauvé.
 *
 * Distances en pixels du jeu, temps en secondes. Ce qui se voit ou s'entend sans changer la partie (son, éclats, message)
 * est annoncé par `annoncer(type, details)` : lacher, pris, complet, piege, rate, piege-au-sol, trois-coups, salle, fini.
 */

/** Distance (px) à laquelle un objet, ou un piège, touche le panier. */
const PORTEE = { objet: 16, objetDouce: 21, piege: 10 };
/** Durée du final : le rideau s'ouvre, la salle réagit, puis la partie est finie. */
export const FINAL = { ferme: 0.9, attente: 1.6, ouverture: 1.1, salle: 2.7, fin: 6 };
const VITESSE_DOUCE = 0.75;

const borner = (v, min, max) => Math.max(min, Math.min(max, v));

/**
 * @param {object} o
 * @param {object} o.reglages rendus par `normaliser()`
 * @param {{ gauche: number, droite: number, sol: number, haut: number, portrait: boolean }} o.terrain
 * @param {boolean} o.douce vitesse douce
 * @param {() => number} o.hasard entre 0 et 1
 * @param {(type: string, details?: object) => void} o.annoncer
 */
export function creerPartie({ reglages, terrain, douce: depart = false, hasard = Math.random, annoncer = () => {} }) {
    let douce = depart;
    const n = reglages.artistes.length;
    const voulus = reglages.objetsParArtiste;
    const duree = reglages.duree * (douce ? 0.92 : 1);
    const { vitesse } = reglages;
    const partie = {
        terrain,
        temps: 0,
        duree,
        voulus,
        /** Objets rattrapés par artiste. */
        pris: Array(n).fill(0),
        /** Ce qui tombe : { x, y, vy, chute, derive, artiste | piege, phase }. */
        objets: [],
        joueur: { x: (terrain.gauche + terrain.droite) / 2, sens: 1, marche: 0, enMarche: 0, assomme: 0 },
        machiniste: { x: 0, but: 0, attente: 0.8, lache: 0, aLache: false, sens: 1 },
        secousse: 0,
        /** Final : { temps, prets, gagne, rideau (0 fermé, 1 ouvert) }, null pendant le jeu. */
        final: null,
    };
    partie.machiniste.x = partie.machiniste.but = partie.joueur.x;
    let piegesDeSuite = 0;
    let dernier = -1;
    let reactions = 0;
    let fini = false;

    const complet = (i) => partie.pris[i] >= voulus;
    const toutSauve = () => partie.pris.every((_, i) => complet(i));
    const auHasard = (max) => Math.min(max - 1, Math.trunc(hasard() * max));

    function lacher() {
        const { terrain: { sol, haut, portrait }, machiniste, temps } = partie;
        const avancee = Math.min(1, temps / duree);
        const manquants = partie.pris.map((_, i) => i).filter((i) => !complet(i));
        const chance = (douce ? 0.14 : 0.2 + avancee * 0.16) * reglages.frequencePieges;
        // Jamais plus de deux pièges de suite, et aucun pendant les premières secondes
        const piege = reglages.pieges.length > 0 && temps > 4 && piegesDeSuite < 2 && hasard() < chance;
        piegesDeSuite = piege ? piegesDeSuite + 1 : 0;
        const objet = { x: machiniste.x, y: haut + 6, phase: hasard() * 6, derive: 0, piege: null, artiste: null };
        if (piege) objet.piege = auHasard(reglages.pieges.length);
        else {
            objet.artiste = manquants.length && hasard() < 0.78 ? manquants[auHasard(manquants.length)] : auHasard(n);
            if (objet.artiste === dernier && manquants.length > 1 && hasard() < 0.6) objet.artiste = manquants.find((i) => i !== dernier);
            dernier = objet.artiste;
            objet.derive = (hasard() - 0.5) * 14;
        }
        // Chute de plus en plus rapide, plus lente en portrait où elle est plus longue
        const hauteur = sol - 14 - haut;
        const chute = ((portrait ? 2.5 : 2.05) - (portrait ? 0.95 : 0.7) * avancee) / vitesse;
        objet.vy = (hauteur * 0.45) / chute;
        objet.chute = (2 * hauteur * 0.55) / (chute * chute);
        partie.objets.push(objet);
        annoncer('lacher', { piege });
    }

    function deplacerJoueur(dt, entrees) {
        const { joueur, terrain: { gauche, droite, portrait } } = partie;
        const avant = joueur.x;
        if (joueur.assomme > 0) {
            joueur.assomme -= dt;
            entrees.glisse = 0;
        } else if (entrees.gauche || entrees.droite) {
            joueur.x += ((entrees.droite ? 1 : 0) - (entrees.gauche ? 1 : 0)) * (portrait ? 185 : 215) * dt;
            entrees.glisse = 0;
        } else if (entrees.glisse) {
            // Le panier va un peu plus vite que le doigt, sans se téléporter ; le reste du geste sert au pas suivant
            const pas = borner(entrees.glisse * 1.4, -900 * dt, 900 * dt);
            joueur.x += pas;
            entrees.glisse -= pas / 1.4;
        }
        joueur.x = borner(joueur.x, gauche + 14, droite - 14);
        if (Math.abs(joueur.x - avant) > 0.2) {
            joueur.sens = Math.sign(joueur.x - avant);
            joueur.marche += dt;
            joueur.enMarche = 0.12;
        } else joueur.enMarche -= dt;
    }

    function choisirPlace() {
        const { machiniste, joueur, temps, terrain: { gauche, droite, portrait } } = partie;
        const amplitude = (portrait ? 70 : 85) + temps * 1.5;
        const loin = hasard() < 0.12;
        let x = machiniste.x;
        for (let essai = 0; essai < 40; essai++) {
            x = machiniste.x + (hasard() * 2 - 1) * amplitude;
            const dedans = x >= gauche + 20 && x <= droite - 20;
            if (dedans && Math.abs(x - machiniste.x) >= 18 && (loin || Math.abs(x - joueur.x) >= 32)) break;
        }
        machiniste.but = borner(x, gauche + 20, droite - 20);
    }

    /** Il court, s'arrête, prévient (un court instant), lâche, puis repart. */
    function deplacerMachiniste(dt) {
        const { machiniste, temps } = partie;
        if (machiniste.lache > 0) {
            machiniste.lache -= dt;
            if (machiniste.lache <= 0 && !machiniste.aLache) {
                machiniste.aLache = true;
                lacher();
                machiniste.lache = 0.12;
            }
            return;
        }
        const pas = (70 + temps * 2.4) * vitesse * dt;
        const ecart = machiniste.but - machiniste.x;
        if (Math.abs(ecart) > pas) {
            machiniste.sens = Math.sign(ecart);
            machiniste.x += machiniste.sens * pas;
            return;
        }
        machiniste.x = machiniste.but;
        machiniste.attente -= dt;
        // Tout est sauvé : il ne lâche plus rien, sinon la partie attendrait un ciel vide jusqu'à la fin du temps
        if (machiniste.attente > 0 || temps >= duree - 1.8 || toutSauve()) return;
        machiniste.lache = (douce ? 0.4 : 0.26) / vitesse;
        machiniste.aLache = false;
        machiniste.attente = Math.max(0.08, 0.5 - temps * 0.009) / vitesse;
        choisirPlace();
    }

    function recevoirPiege(objet) {
        const { joueur, pris } = partie;
        if (joueur.assomme > 0) return;
        joueur.assomme = 0.8;
        partie.secousse = 0.25;
        const plein = pris.indexOf(Math.max(...pris));
        const perdu = pris[plein] > 0;
        if (perdu) pris[plein] -= 1;
        annoncer('piege', { x: joueur.x, piege: objet.piege, perdu });
    }

    function recevoirObjet({ artiste }) {
        const deja = complet(artiste);
        partie.pris[artiste] = Math.min(voulus, partie.pris[artiste] + 1);
        annoncer(!deja && complet(artiste) ? 'complet' : 'pris', { x: partie.joueur.x, artiste });
    }

    function deplacerObjets(dt) {
        const { objets, joueur, terrain: { gauche, droite, sol } } = partie;
        for (let i = objets.length; i--;) {
            const o = objets[i];
            const piege = o.piege !== null;
            o.vy += o.chute * dt;
            o.y += o.vy * dt;
            o.x = borner(o.x + o.derive * dt, gauche + 12, droite - 12);
            const portee = piege ? PORTEE.piege : (douce ? PORTEE.objetDouce : PORTEE.objet);
            if (o.y > sol - 19 && o.y < sol - 5 && Math.abs(o.x - joueur.x) < portee) {
                objets.splice(i, 1);
                if (piege) recevoirPiege(o);
                else recevoirObjet(o);
            } else if (o.y > sol - 3) {
                objets.splice(i, 1);
                if (piege) partie.secousse = Math.max(partie.secousse, 0.12);
                annoncer(piege ? 'piege-au-sol' : 'rate', { x: o.x });
            }
        }
    }

    function jouerLeFinal(dt) {
        const { final } = partie;
        if (fini) return;
        final.temps += dt;
        const t = final.temps;
        final.rideau = t < FINAL.ferme ? 1 - t / FINAL.ferme : borner((t - FINAL.attente) / FINAL.ouverture, 0, 1);
        const rang = Math.trunc(t * (final.gagne ? 9 : 4));
        if (t > FINAL.salle && rang !== reactions) {
            reactions = rang;
            annoncer('salle', { gagne: final.gagne, parfait: final.prets === n });
        }
        if (t > FINAL.fin) {
            fini = true;
            annoncer('fini', { gagne: final.gagne, parfait: final.prets === n });
        }
    }

    /** Avance d'un pas ; `entrees` : { gauche, droite, glisse } (`glisse` est consommé). */
    partie.avancer = (dt, entrees) => {
        partie.temps += dt;
        partie.secousse = Math.max(0, partie.secousse - dt);
        if (partie.final) return jouerLeFinal(dt);
        deplacerJoueur(dt, entrees);
        deplacerMachiniste(dt);
        deplacerObjets(dt);
        const cielVide = !partie.objets.some((o) => o.piege === null);
        if ((toutSauve() && cielVide) || (partie.temps > duree && partie.objets.length === 0)) {
            const prets = partie.pris.filter((_, i) => complet(i)).length;
            partie.final = { temps: 0, prets, gagne: prets >= reglages.reussite, rideau: 1 };
            partie.objets.length = 0;
            annoncer('trois-coups');
        }
        return undefined;
    };

    /** Avant la partie, derrière la carte de départ : le machiniste va et vient, rien ne tombe. */
    partie.attendre = (dt) => {
        const { machiniste, terrain: { gauche, droite } } = partie;
        const ecart = machiniste.but - machiniste.x;
        machiniste.sens = Math.sign(ecart) || machiniste.sens;
        machiniste.x += Math.sign(ecart) * Math.min(Math.abs(ecart), 60 * dt);
        machiniste.marche = (machiniste.marche ?? 0) + dt;
        if (Math.abs(ecart) < 1) machiniste.but = gauche + 20 + hasard() * (droite - gauche - 40);
    };

    /** Écran tourné ou redimensionné : tout garde sa place sur la scène, ce qui tombait compris. */
    partie.changerTerrain = (nouveau) => {
        const ancien = partie.terrain;
        const enX = (x) => nouveau.gauche + ((x - ancien.gauche) / (ancien.droite - ancien.gauche)) * (nouveau.droite - nouveau.gauche);
        const enY = (nouveau.sol - nouveau.haut) / (ancien.sol - ancien.haut);
        partie.joueur.x = enX(partie.joueur.x);
        partie.machiniste.x = enX(partie.machiniste.x);
        partie.machiniste.but = enX(partie.machiniste.but);
        for (const o of partie.objets) {
            o.x = enX(o.x);
            o.y = nouveau.haut + (o.y - ancien.haut) * enY;
            o.vy *= enY;
            o.chute *= enY;
        }
        partie.terrain = nouveau;
    };

    /** Vitesse du temps de la partie : la vitesse douce ralentit tout, chronomètre compris. */
    partie.adoucir = (valeur) => {
        douce = valeur;
        partie.allure = douce ? VITESSE_DOUCE : 1;
    };
    partie.adoucir(depart);
    partie.secondesRestantes = () => Math.max(0, Math.ceil((duree - partie.temps) / partie.allure));
    partie.acte = () => Math.min(2, Math.trunc((partie.temps / duree) * 3));
    return partie;
}
