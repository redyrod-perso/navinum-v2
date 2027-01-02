/*
 * Joueur imparfait (#828) : les autres tests suivent la flèche au degré près et ne voient pas un chevron qui trompe. Celui-ci part d'un peu partout autour
 * de son but, va droit dessus dès qu'il peut, sinon suit la flèche avec un léger écart, réagit avec un temps de retard, et regarde parfois de côté.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { VITESSE_COURSE, ecartAngle, libre, pasPersonnage, tournerVers } from '../src/logique/deplacement.js';
import { suiviDirection } from '../src/logique/direction.js';
import { VITESSE_ELAN } from '../src/logique/elan.js';
import { suiviChemin } from '../src/logique/guidage.js';
import { angleVers, distance } from '../src/logique/proximite.js';
import { ligneLibre } from '../src/logique/trajet.js';
import { parcours, trajetsDe } from './aide-parcours.js';
import { terrainsDe } from './aide-terrains.js';
import { obstaclesDeLaVille } from './aide-temoins.js';

const IMAGE = 1000 / 30;
const DUREE = 20000;
/** Il change d'idée toutes les `REACTION` ms, de quelques degrés à côté de ce qu'il vise. */
const REACTION = 300;
const ECART = (12 * Math.PI) / 180;
/** Il va droit sur son but, à cet angle près ; la boussole montre nettement un côté au-delà de `COTE`. */
const DROIT = (15 * Math.PI) / 180;
const COTE = (15 * Math.PI) / 180;
export const ALLURES = { course: 1, 'super course': VITESSE_ELAN / VITESSE_COURSE };
/** Caméra derrière lui, ou tournée d'un côté (radians). */
const CAMERAS = [0, 0, 0.9, -0.9];

/** Le but à moins de 2 m se rejoint-il tout droit, sans mur ? */
export function toutDroit(p, but, obstacles, limites) {
    const d = distance(p, but);
    const t = Math.max(0, d - 2) / d;
    return ligneLibre(p, { x: p.x + (but.x - p.x) * t, z: p.z + (but.z - p.z) * t }, obstacles, limites, -0.05);
}

/** Une course de `depart` au but ; `n` : son écart et sa caméra. Rend { faux: [ce qui trompe], chevrons (périodes montrées) }. */
export function courir({ depart, cible, obstacles, limites, elan = 1, course = true, n = 0 }) {
    const [chemin, chevrons] = [suiviChemin(), suiviDirection()];
    const camera = CAMERAS[n % CAMERAS.length];
    let j = { ...depart, angle: angleVers(depart, cible) + (n % 3 - 1) * 0.6, vitesse: 0, allure: 'repos' };
    let lacet = j.angle + camera;
    let [vers, decide, avant] = [null, -Infinity, null];
    const faux = [];
    const periodes = [];
    for (let t = 0; t < DUREE && distance(j, cible) > 2.5; t += IMAGE) {
        const guide = chemin.pas({ position: j, cible, obstacles, limites, maintenant: t, calcul: Infinity });
        if (guide.etat === 'sans') break;
        const direct = toutDroit(j, cible, obstacles, limites);
        if (t - decide >= REACTION) {
            const but = angleVers(j, direct ? cible : guide.prochain);
            vers = but + Math.sin(n + t / 900) * ECART;
            decide = t;
        }
        j = { ...j, ...pasPersonnage(j, { x: -Math.sin(vers), y: -Math.cos(vers), intensite: 1 }, { lacet: 0, course, elan, dt: IMAGE / 1000, obstacles, limites }) };
        lacet = tournerVers(lacet, j.angle + camera, IMAGE / 1000, 3);
        const c = chevrons.pas({ maintenant: t, libre: true, position: j, vitesse: j.vitesse, angle: j.angle, lacet, guide });
        const cle = c && `${c.type} ${c.cote}`;
        if (cle && cle !== avant) periodes.push({ quoi: cle, de: t });
        if (cle) periodes.at(-1).a = t;
        avant = cle;
        if (!c) continue;
        const fleche = ecartAngle(lacet, angleVers(j, guide.prochain));
        const ou = `${cle} à ${j.x.toFixed(1)},${j.z.toFixed(1)}, ${(t / 1000).toFixed(1)} s`;
        if (Math.abs(Math.sin(fleche)) > Math.sin(COTE) && (fleche > 0 ? 'gauche' : 'droite') !== c.cote) faux.push(`boussole de l’autre côté : ${ou}`);
        // Se retourner reste montré 0,7 s, le temps d'être lu
        if (direct && (c.type === 'virage' || t - periodes.at(-1).de > 750) && Math.abs(ecartAngle(j.angle, angleVers(j, cible))) < DROIT && toutDroit(j, cible, obstacles, limites)) faux.push(`il va droit au but : ${ou}`);
    }
    return { faux, periodes };
}

/** Départs autour du `but` : `combien` endroits libres, de 12 à 70 m, toujours les mêmes. */
function departsAutour(but, obstacles, limites, combien) {
    const liste = [];
    for (let k = 0; k < 200 && liste.length < combien; k++) {
        const [a, r] = [k * 2.399963, 12 + ((k * 17) % 59)];
        const p = { x: but.x + Math.sin(a) * r, z: but.z + Math.cos(a) * r };
        if (p.x > limites.minX + 1 && p.x < limites.maxX - 1 && p.z > limites.minZ + 1 && p.z < limites.maxZ - 1 && libre(p.x, p.z, 0.6, obstacles)) liste.push(p);
    }
    return liste;
}

/** Tous les buts d'une partie, aux deux allures : aucun chevron ne trompe ; à pied, aucun chevron. */
export function imparfaitDansLesVilles(choisie, { departs = 6 } = {}) {
    for (const { nom, d, equipe, niveau } of parcours) {
        if (equipe || !choisie(d.scene.id)) continue;
        const terrains = terrainsDe(d.plan);
        const skip = d.plan.quartiers && !terrains && 'terrains absents (voir tests/terrains.test.js)';
        test(`${nom} : joueur imparfait, jamais de chevron opposé à la boussole, ni quand il va droit au but ; rien à pied`, { skip }, () => {
            const obstaclesDe = obstaclesDeLaVille(d.plan, terrains);
            const faux = [];
            let courses = 0;
            let montres = 0;
            for (const { de, objectif: { cle, cible }, fermes } of trajetsDe({ d, niveau })) {
                const obstacles = obstaclesDe(fermes);
                const suite = { cible, obstacles, limites: d.plan.limites };
                for (const [n, depart] of [de, ...departsAutour(cible, obstacles, d.plan.limites, departs)].entries()) {
                    for (const [allure, elan] of Object.entries(ALLURES)) {
                        const c = courir({ ...suite, depart, elan, n });
                        courses += 1;
                        montres += c.periodes.length;
                        if (c.faux.length) faux.push(`${cle}, ${allure}, depuis ${depart.x.toFixed(1)},${depart.z.toFixed(1)} : ${c.faux[0]} (${c.faux.length} images)`);
                    }
                }
                assert.deepEqual(courir({ ...suite, depart: de, course: false }).periodes, [], `à pied : ${cle}`);
            }
            if (process.env.BILAN) console.log(`${nom} : ${courses} courses, ${montres} chevrons, ${faux.length} trompeuses`);
            assert.equal(faux.length, 0, `${faux.length} courses sur ${courses} avec un chevron trompeur :\n${faux.slice(0, 12).join('\n')}`);
            if (d.plan.quartiers) assert.ok(montres > 0, 'les vrais virages sont toujours annoncés');
        });
    }
}
