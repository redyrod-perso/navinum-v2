/*
 * Passage couvert, sous les maisons (#864) : caméra, compagnon et clarté, sans DOM ni moteur 3D (testé par `npm test`). Seulement si la scène a des
 * `couloirs` (couloirs.js) ; sinon, et hors d'un couloir, la caméra habituelle (cadre.js) n'est pas touchée.
 *
 * Caméra « mixte », choisie par le porteur : basse derrière l'épaule ; quand un mur la colle au personnage (coude, demi-tour), elle recule dans
 * l'épaisseur de la maison et montre le couloir en coupe. Il faut pour cela des murs à une seule face, noirs de dos, et un obstacle au-dessus du
 * couloir. Elle garde toujours la direction choisie par le joueur : elle ne tourne jamais seule.
 */
import { MARGE, RECUL_JOUEUR, TANGAGE_JOUEUR, directionRecul, distanceObstacle, placerCamera, planProche, reculLibre, visee } from './camera.js';
import { dansCouloir } from './couloirs.js';
import { avancer, tournerVers } from './deplacement.js';
import { obstaclesPres } from './grille.js';
import { dansPolygone } from './terrain.js';
import { ligneLibre } from './trajet.js';

/** Recul (m), tangage (radians), décalage vers la droite (m) ; `traverse` : 1, les murs ne la rapprochent pas. */
const EPAULE = { distance: 2.8, tangage: 0.12, cote: 0.3, traverse: 0 };
const COUPE = { distance: 4.2, tangage: 0.7, cote: 0, traverse: 1 };
/** On est dans le passage dès ce bord (m) autour de lui. */
const SEUIL = 0.6;
const VITESSE = 3.5;
/** Recul libre (m) en dessous duquel la coupe commence, et où elle est entière. */
const COUPE_DEBUT = 2;
const COUPE_ENTIERE = 1.1;
const VITESSE_COUPE = 4;
const APPROCHE = 8;
const RETOUR = 6;
/** Au plus vite : recul (m/s) et hauteur (radians/s). Rien ne presse : depuis la masse d'une maison, on voit le personnage. */
const RECUL_MAX = 5;
const TANGAGE_VITE = 0.9;
/** Clarté la plus basse d'un personnage : il reste lisible. */
const CLARTE_MIN = 0.28;
/** Un coéquipier s'efface entre ces distances (m) de la caméra. */
const EFFACE = 1.1;
const ENTIER = 1.8;

const borner = (v, a, b) => Math.max(a, Math.min(b, v));
const vers = (a, b, dt, vitesse, reduit) => (reduit || Math.abs(b - a) < 1e-3 ? b : a + (b - a) * Math.min(1, Math.max(dt, 0) * vitesse));

const pousser = (a, b, max) => a + borner(b - a, -max, max);

/** Clarté (0 à 1) sur un personnage en { x, z } : 1 dehors ; `clarte` du plan : [x, z, clarté] au milieu des couloirs, lanternes comprises. */
export function clarteEn(p, { couloirs, clarte }) {
    if (!dansCouloir(p, couloirs, SEUIL)) return 1;
    let somme = 0;
    let poids = 0;
    for (const [x, z, c] of clarte) {
        const d = (x - p.x) ** 2 + (z - p.z) ** 2;
        if (d > 4) continue;
        somme += c / (d + 0.1);
        poids += 1 / (d + 0.1);
    }
    return borner(poids ? somme / poids : 1, CLARTE_MIN, 1);
}

/** Opacité d'un coéquipier à `distance` m de la caméra : tout contre elle, il cacherait le joueur. */
export const opaciteCoequipier = (distance) => borner((distance - EFFACE) / (ENTIER - EFFACE), 0, 1);

/** Enveloppe `cadre` (creerCadre()) ; même `pas()`, qui rend en plus `part` (0 dehors, 1 dans le passage). */
export function creerCadrePassage(cadre, couloirs) {
    let part = 0;
    let coupe = 0;
    let recul = null;
    let hauteur = null;
    return {
        get part() { return part; },
        recommencer(d) {
            cadre.recommencer(d);
            part = 0;
            coupe = 0;
            recul = null;
            hauteur = null;
        },
        pas(args) {
            const base = cadre.pas(args);
            const { vise, vue, plane, lever = 0, obstacles, dt = 0, reduit = false } = args;
            part = vers(part, dansCouloir(vise, couloirs, SEUIL) ? 1 : 0, dt, VITESSE, reduit);
            // Sorti : on rejoint la caméra habituelle sans à-coup avant de lui rendre la main
            const rejointe = recul === null || reduit || (Math.abs(recul - base.recul) < 0.03 && Math.abs(hauteur - base.tangage) < 0.01);
            if (part <= 0 && rejointe) {
                recul = null;
                hauteur = null;
                coupe = 0;
                return { ...base, part: 0 };
            }
            // Ce que le joueur a réglé (zoom, hauteur) s'ajoute au réglage du passage
            const zoom = borner(plane.distance / RECUL_JOUEUR, 0.6, 1.6);
            const incline = vue.tangage - TANGAGE_JOUEUR;
            const depuis = visee(vise);
            const sonde = reculLibre(depuis, directionRecul({ ...vue, tangage: borner(EPAULE.tangage + incline, 0.02, 1.2) }), EPAULE.distance * zoom, obstacles);
            coupe = vers(coupe, borner((COUPE_DEBUT - sonde) / (COUPE_DEBUT - COUPE_ENTIERE), 0, 1), dt, VITESSE_COUPE, reduit);
            const r = Object.fromEntries(Object.keys(EPAULE).map((cle) => [cle, EPAULE[cle] + (COUPE[cle] - EPAULE[cle]) * coupe]));
            const melange = (a, b) => a + (b - a) * part;
            const but = melange(base.tangage, borner(r.tangage + incline, 0.02, 1.2));
            hauteur = reduit ? but : pousser(hauteur ?? base.tangage, but, TANGAGE_VITE * dt);
            const tangage = hauteur;
            const voulu = melange(base.recul, r.distance * zoom);
            const cam = { ...vue, tangage };
            // Derrière l'épaule : tout est décalé vers la droite de l'image, sans toucher le mur
            const droite = { x: -Math.cos(vue.lacet), y: 0, z: Math.sin(vue.lacet) };
            const mur = obstaclesPres(obstacles, vise.x, vise.z, 2).filter((o) => !o.petit).reduce((l, o) => Math.min(l, distanceObstacle(depuis, droite, o, l)), 2);
            const cote = Math.min(r.cote, Math.max(0, mur - MARGE - 0.1)) * part;
            const ici = { x: vise.x + droite.x * cote, y: vise.y ?? 0, z: vise.z + droite.z * cote };
            const libre = Math.min(voulu, reculLibre(visee(ici), directionRecul(cam), voulu, obstacles));
            const cible = Math.max(libre, voulu * r.traverse * part);
            recul = reduit ? cible : pousser(recul ?? base.recul, vers(recul ?? base.recul, cible, dt, cible < recul ? APPROCHE : RETOUR), RECUL_MAX * dt);
            const place = placerCamera(ici, cam, recul, melange(plane.regard, 0.05) * (1 - coupe) + lever);
            const enMasse = recul > libre + 1e-3 && obstaclesPres(obstacles, place.position.x, place.position.z, 0.1).some((o) => dansObstacle(place.position, o));
            return {
                ...place, recul, tangage, part, coupe, libre,
                // Dans la masse : les faces qu'on voit de dos ne sont pas dessinées ; dehors, une façade entre elle et lui est coupée
                proche: enMasse ? 0.1 : planProche(recul, libre, libre < voulu - 1e-3),
            };
        },
    };
}

/** Le point est-il dans la masse d'une maison (ou du plafond d'un couloir) ? */
function dansObstacle(p, { min, max, cercle, polygone }) {
    return Boolean(min) && !cercle && p.x > min[0] && p.x < max[0] && p.y > min[1] && p.y < max[1] && p.z > min[2] && p.z < max[2]
        && (!polygone || dansPolygone(p.x, p.z, polygone));
}

/**
 * Compagnon dans un passage : à droite du joueur vu de la caméra, un peu en retrait, s'il y a la place ; sinon il marche dans ses pas (comme
 * suite.js). Il ne cherche jamais de chemin : il ne reste pas coincé au coin d'une porte.
 */
const COTE = 0.62;
const RETRAIT = 0.35;
const DERRIERE = 1.2;
const TRACE = 40;
export function creerSuiviPassage(couloirs) {
    let trace = [];
    let actif = false;
    return {
        /** Une image ; `c` : état du compagnon ; `lacet` : celui de la caméra. Rend faux s'il suit comme d'habitude. */
        pas(c, joueur, { dt, lacet = joueur.angle, obstacles, limites }) {
            const dernier = trace.at(-1);
            const d = dernier ? Math.hypot(joueur.x - dernier.x, joueur.z - dernier.z) : Infinity;
            if (d > 6) trace = [];
            if (d > 0.3) trace.push({ x: joueur.x, z: joueur.z });
            if (trace.length > TRACE) trace.shift();
            actif = c.mode === 'suivre' && (dansCouloir(joueur, couloirs, SEUIL) || (actif && dansCouloir(c, couloirs, SEUIL)));
            if (!actif) return false;
            Object.assign(c, { trajet: null, recherche: null, progres: null, enMarche: true, derriere: null, cache: null });
            const droit = (b) => ligneLibre(c, b, obstacles, limites, -0.08);
            const [ux, uz] = [Math.sin(joueur.angle), Math.cos(joueur.angle)];
            // Sa place, à droite de l'image ; de profil (joystick seul), elle est devant ou derrière lui dans le couloir
            let place = null;
            for (const cote of [COTE, COTE * 0.75]) {
                const p = { x: joueur.x - Math.cos(lacet) * cote - ux * RETRAIT, z: joueur.z + Math.sin(lacet) * cote - uz * RETRAIT };
                if (ligneLibre(joueur, p, obstacles, limites, -0.08) && droit(p)) { place = p; break; }
            }
            const marche = (joueur.vitesse ?? 0) > 0.2;
            let but = place;
            let reste = place ? (place.x - c.x) * (marche ? ux : 0) + (place.z - c.z) * (marche ? uz : 0) : Math.hypot(joueur.x - c.x, joueur.z - c.z) - DERRIERE;
            if (place && !marche) reste = Math.hypot(place.x - c.x, place.z - c.z) < 0.15 ? 0 : Math.hypot(place.x - c.x, place.z - c.z);
            if (place && marche) but = { x: place.x + ux * 0.8, z: place.z + uz * 0.8 };
            if (!place) {
                but = joueur;
                if (!droit(joueur)) for (let i = trace.length - 1; i >= 0; i -= 1) if (droit(trace[i])) { but = trace[i]; break; }
            }
            const vitesse = Math.min((joueur.vitesse ?? 0) > 2.5 ? 7 : 4.6, Math.max(0, (joueur.vitesse ?? 0) + 2.5 * reste));
            const l = Math.hypot(but.x - c.x, but.z - c.z);
            if (vitesse < 0.3 || l < 0.05) {
                c.allure = 'repos';
                return true;
            }
            const long = Math.min(l, vitesse * Math.min(dt, 0.1));
            const p = avancer(c, { x: ((but.x - c.x) / l) * long, z: ((but.z - c.z) / l) * long }, obstacles, limites, 0.25);
            c.angle = tournerVers(c.angle, Math.atan2(but.x - c.x, but.z - c.z), dt);
            c.allure = vitesse > 3 ? 'course' : 'marche';
            Object.assign(c, { x: p.x, z: p.z });
            return true;
        },
    };
}
