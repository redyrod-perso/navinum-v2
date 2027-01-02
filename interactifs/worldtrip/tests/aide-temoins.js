/*
 * Trajets témoins (#792) : le joueur marche dans la vraie ville, Lou le guide, et l'on relève à intervalles fixes ce que le jeu lui montre et lui
 * dit. Temps et hasard fixés : deux relevés du même code sont identiques. Référence : tests/fixtures/temoins-<ville>.json, une phrase ou un côté
 * qui change s'y lit ; l'empreinte couvre toutes les secondes. Un changement voulu : `TEMOINS=ecrire node --test tests/temoins*.test.js`, puis
 * relire la différence.
 *
 * Les décisions viennent toutes de src/logique ; ce qui les relie (surCompagnon(), majObjectif(), majDirection(), annoncerObjectif() de src/main.js,
 * la caméra de src/scene/monde.js) est refait ici en plus simple : pas de panneau, de tour d'arrivée ni de passants, caméra à recul fixe.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { arreterGuide, coteDuBut, guider, nouveauCompagnon, pasCompagnon } from '../src/logique/compagnon.js';
import { PAS_MAX, ecartAngle, obstaclesAuSol, pasPersonnage, tournerVers } from '../src/logique/deplacement.js';
import { suiviDirection } from '../src/logique/direction.js';
import { indexer } from '../src/logique/grille.js';
import { suiviChemin, suiviParoles } from '../src/logique/guidage.js';
import { paroleDeLObjectif } from '../src/logique/objectif.js';
import { angleVers, distance } from '../src/logique/proximite.js';
import { lireQuartiers, obstaclesFermes } from '../src/logique/quartiers.js';
import { tireur } from '../src/logique/repliques.js';
import { ligneLibre } from '../src/logique/trajet.js';
import { lireVie, obstaclesDesPostes } from '../src/logique/vie.js';
import { parcours, trajetsDe } from './aide-parcours.js';
import { terrainsDe } from './aide-terrains.js';

export const IMAGE = 1000 / 30;
/** Un relevé toutes les `RELEVE` images (1 s), écrit en clair toutes les `LISIBLE` (5 s) et à chaque parole ; un trajet est suivi `DUREE` ms au plus. */
const RELEVE = 30;
const LISIBLE = 150;
const DUREE = 40000;
/** Écart volontaire du joueur, de 4 s à 11 s après le départ : { de combien il s'écarte de la flèche (radians, null : arrêt), de combien il tourne la caméra }. */
export const ECARTS = {
    suit: {}, 'mauvais sens': { marche: Math.PI }, 'par le travers': { marche: Math.PI / 2 }, arret: { marche: null }, 'camera tournee': { camera: 2.1 },
    'demi-tour': { marche: Math.PI, camera: Math.PI }, 'change de but': { but: true }, marche: { course: false },
};
const NOMS = Object.keys(ECARTS);
const [DEBUT, FIN] = [4000, 11000];
/** Demi-champ de la caméra en largeur : téléphone en portrait, puis en paysage (0,9 rad de haut, src/scene/monde.js CHAMP) ; recul (m). */
const CHAMPS = [Math.tan(0.45) * (375 / 812), Math.tan(0.45) * (812 / 375)];
const RECUL = 6;

/** Accroché à un angle depuis `apres` images, il fait un pas de côté (`angle`, radians) pendant `pendant` images, comme un vrai joueur. */
const DEGAGER = { apres: 30, pendant: 15, angle: 1.4 };

/** Hasard fixé (mulberry32). */
function hasardFixe(graine) {
    let a = graine;
    return () => {
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const rond = (v, n = 2) => Number(v.toFixed(n)) + 0;

/**
 * Un trajet : `de`, `objectif`, `suivant` (l'objectif d'après, pour l'écart « change de but »). `calcul` : 0, une étape de la recherche de chemin par
 * image ; Infinity, d'un coup. `voisins` : coéquipiers arrêtés. `image(tout)` : à chaque image, pour les mesures. Rend { empreinte, lignes, lisibles }.
 */
export function trajetTemoin({ de, objectif, suivant, obstacles, limites, ecart = {}, portrait = true, calcul = 0, voisins = [], graine = 1, image = () => {} }) {
    const chemin = suiviChemin();
    const paroles = suiviParoles();
    const chevrons = suiviDirection();
    const phrases = tireur(hasardFixe(graine));
    const contexte = { obstacles, limites };
    let o = objectif;
    let joueur = { x: de.x, z: de.z, angle: angleVers(de, o.cible), vitesse: 0, allure: 'repos' };
    let lacet = joueur.angle;
    const visible = (p) => {
        const [dx, dz] = [p.x - joueur.x + Math.sin(lacet) * RECUL, p.z - joueur.z + Math.cos(lacet) * RECUL];
        const loin = dx * Math.sin(lacet) + dz * Math.cos(lacet);
        return loin > 0.1 && Math.abs(dx * Math.cos(lacet) - dz * Math.sin(lacet)) <= loin * CHAMPS[portrait ? 0 : 1];
    };
    const lou = nouveauCompagnon(joueur, { ...contexte, visible: () => false, voisins });
    const cote = (prochain) => coteDuBut({ position: joueur, lacet, prochain, but: o.cible, cache: (b) => !ligneLibre(joueur, b, obstacles, limites, -0.3) });
    const lignes = [];
    const lisibles = [];
    let dits = [];
    const dire = (situation, valeurs) => dits.push(`${situation} : ${phrases.dire(situation, valeurs)}`);
    let annonce = false;
    let guide = null;
    let accroche = 0;
    const partir = (t) => {
        if (guider(lou, o.cible, { ...contexte, maintenant: t, calcul })) dire('guideEtape', { pnj: o.cible.id });
        else dire('pasDeChemin');
    };
    for (let i = 0; i * IMAGE < DUREE; i++) {
        const t = i * IMAGE;
        const enEcart = t >= DEBUT && t < FIN;
        if (ecart.but && suivant && o !== suivant && t >= DEBUT) {
            o = suivant;
            annonce = false;
            arreterGuide(lou);
        }
        // Le joueur suit la flèche, sauf pendant l'écart
        const arrete = !guide || guide.patiente || (enEcart && ecart.marche === null);
        accroche = arrete || (accroche < DEGAGER.apres && joueur.vitesse > 0.3) ? 0 : (accroche + 1) % (DEGAGER.apres + DEGAGER.pendant);
        const vers = arrete ? null : angleVers(joueur, guide.prochain) + ((enEcart && ecart.marche) || 0) + (accroche >= DEGAGER.apres ? DEGAGER.angle : 0);
        const commande = vers === null ? { x: 0, y: 0, intensite: 0 } : { x: -Math.sin(vers), y: -Math.cos(vers), intensite: 1 };
        joueur = { ...joueur, ...pasPersonnage(joueur, commande, { lacet: 0, course: ecart.course !== false, dt: IMAGE / 1000, ...contexte }) };
        lacet = tournerVers(lacet, joueur.angle + ((enEcart && ecart.camera) || 0), Math.min(IMAGE / 1000, PAS_MAX), 3);
        for (const e of pasCompagnon(lou, joueur, { dt: IMAGE / 1000, maintenant: t, ...contexte, calcul, visible, voisins, lacet, mobiles: [], fleche: guide })) {
            if (e === 'attend') dire('attente');
            else if (e === 'tourne') dire('tourne', { cote: cote(lou.regard).cote });
            else if (e === 'arrive') dire('arrive', { pnj: o.cible.id });
            else if (e === 'perdu') dire('pasDeChemin');
            else dits.push(e);
        }
        guide = chemin.pas({ position: joueur, cible: o.cible, ...contexte, maintenant: t, calcul });
        const chevron = chevrons.pas({ maintenant: t, libre: true, position: joueur, vitesse: joueur.vitesse, angle: joueur.angle, lacet, guide });
        if (!annonce && !guide.patiente) {
            annonce = true;
            const parole = paroleDeLObjectif(o);
            if (parole) dire(parole.situation, { ...parole.valeurs, cote: cote(guide.prochain).cote });
            partir(t);
        }
        const situation = paroles.pas({ position: joueur, objectif: o, guide });
        if (situation && !(situation === 'detour' && lou.mode === 'guider')) {
            paroles.dite(situation);
            dire(situation);
        }
        const fini = distance(joueur, o.cible) <= 2.5;
        image({ t, joueur, lacet, lou, guide, chevron, objectif: o, obstacles, limites, fini, dits });
        if (i % RELEVE === 0 || dits.length || fini) {
            if (i % LISIBLE === 0 || dits.length || fini) lisibles.push(lignes.length);
            // Seconde ; joueur ; flèche : prochain point, mètres, angle à l'écran (degrés) ; côté ; chevron ; Lou : mode, position, allure ; paroles
            lignes.push([rond(t / 1000), rond(joueur.x), rond(joueur.z), rond(guide.prochain.x), rond(guide.prochain.z), rond(guide.metres, 1),
                Math.round((ecartAngle(lacet, angleVers(joueur, guide.prochain)) * 180) / Math.PI), cote(guide.prochain).cote,
                chevron ? `${chevron.type} ${chevron.cote}` : '', `${lou.mode}${lou.guide?.aCote ? ' à côté' : ''}${lou.guide?.attend ? ' attend' : ''}`,
                rond(lou.x), rond(lou.z), lou.allure, ...dits].join('|'));
            dits = [];
        }
        if (fini) break;
    }
    return { empreinte: createHash('sha256').update(lignes.join('\n')).digest('hex').slice(0, 16), lignes, lisibles: lisibles.map((n) => lignes[n]) };
}

/** Obstacles au sol de la ville, comme src/scene/monde.js ; `terrains` : terrainsDe(plan). */
export function obstaclesDeLaVille(plan, terrains) {
    const fixes = obstaclesAuSol([...plan.obstacles, ...(terrains?.obstacles ?? []), ...obstaclesDesPostes(lireVie(plan)), ...(terrains ? [{ nom: 'mer', mer: terrains.relief }] : [])]);
    const parFermes = new Map();
    return (fermes) => {
        const cle = JSON.stringify(fermes);
        if (!parFermes.has(cle)) parFermes.set(cle, indexer([...fixes, ...obstaclesFermes(lireQuartiers(plan), fermes)]));
        return parFermes.get(cle);
    };
}

/** Tous les trajets d'une partie, chacun avec un écart, à tour de rôle : [{ nom, empreinte, lignes, lisibles }]. */
export function partieTemoin({ d, niveau, equipe }, terrains, { image, decalage = 0 } = {}) {
    const obstacles = obstaclesDeLaVille(d.plan, terrains);
    const trajets = trajetsDe({ d, niveau, equipe });
    // Trajets jusqu'à un arrêt conseillé (#811) comptés à part : le numéro, donc l'écart, des autres ne change pas
    const rangs = { pied: 0, vehicule: 0 };
    return trajets.map(({ de, objectif, fermes, vehicule }, i) => {
        const n = vehicule ? rangs.vehicule++ : rangs.pied++;
        const ecart = NOMS[(n + decalage) % NOMS.length];
        const releve = trajetTemoin({
            de, objectif, suivant: trajets[i + 1]?.objectif, obstacles: obstacles(fermes), limites: d.plan.limites, ecart: ECARTS[ecart],
            portrait: n % 2 === 0, calcul: n % 3 === 2 ? Infinity : 0, graine: n + 1,
            // À plusieurs : un coéquipier arrêté à côté du départ (Lou lui laisse sa place)
            voisins: equipe ? [{ x: de.x + 1, z: de.z + 0.5 }] : [],
            image: image && ((x) => image({ ...x, nom: `${objectif.cle} (${ecart})`, ecart })),
        });
        return { nom: `${vehicule ? 'v' : ''}${n} ${objectif.cle} (${ecart})`, ...releve };
    });
}

/** Compare les parties de `ville` au relevé de référence (ou l'écrit, avec TEMOINS=ecrire). */
export function temoinsDeLaVille(ville) {
    const fichier = new URL(`./fixtures/temoins-${ville}.json`, import.meta.url);
    const ecrire = process.env.TEMOINS === 'ecrire';
    const attendus = existsSync(fichier) ? JSON.parse(readFileSync(fichier, 'utf8')) : {};
    const releves = {};
    for (const p of parcours.filter((x) => x.d.scene.id === ville)) {
        const terrains = terrainsDe(p.d.plan);
        test(`trajets témoins (#792) : ${p.nom}, rien n'a changé dans le chemin, la distance, le côté, les chevrons, Lou et ses phrases`, { skip: p.d.plan.quartiers && !terrains && 'terrains absents (voir tests/terrains.test.js)' }, () => {
            const obtenus = Object.fromEntries(partieTemoin(p, terrains).map(({ nom, empreinte, lisibles }) => [nom, { empreinte, lisibles }]));
            releves[p.nom] = obtenus;
            if (ecrire) return writeFileSync(fichier, `${JSON.stringify(releves, null, 1)}\n`);
            assert.deepEqual(Object.keys(obtenus), Object.keys(attendus[p.nom] ?? {}));
            for (const [nom, { empreinte, lisibles }] of Object.entries(obtenus)) {
                assert.deepEqual(lisibles, attendus[p.nom][nom].lisibles, nom);
                assert.equal(empreinte, attendus[p.nom][nom].empreinte, `${nom} : différent entre deux lignes écrites en clair`);
            }
        });
    }
}
