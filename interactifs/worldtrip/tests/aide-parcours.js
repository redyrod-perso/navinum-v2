/*
 * Aide aux tests : le vrai jeu de données, toutes les villes, tous les niveaux, seul et à plusieurs (#690), et une partie menée en suivant
 * seulement l'objectif.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { parse } from 'yaml';
import { lireVehicule } from '../src/logique/ferry.js';
import { decouvertsDe, decouvrir } from '../src/logique/carnet.js';
import { lieuxDecouverts, lireLieux } from '../src/logique/carte.js';
import { etapeReussie, lireSuivi, marquesDeMission, missionAcceptee, missionReussie, suiviDesOffres } from '../src/logique/missions.js';
import { choisirMonument, monumentsRestants, objectifCourant } from '../src/logique/objectif.js';
import { lireQuartiers, quartiersFermes } from '../src/logique/quartiers.js';
import { avecVehicule, suiviVehicule } from '../src/logique/vehicule-conseille.js';
import { obstaclesAuSol } from '../src/logique/deplacement.js';
import { indexer } from '../src/logique/grille.js';
import { chemin } from '../src/logique/trajet.js';
import { lireVie, obstaclesDesPostes } from '../src/logique/vie.js';
import { lirePlan } from '../outils/ign/trajets.mjs';
import { terrainsDe } from './aide-terrains.js';
import { lireVoyage } from '../src/logique/voyage.js';

export const lire = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
export const NIVEAUX = JSON.parse(lire('../public/navinum.json')).configSchema['x-navinum'].difficultes.niveaux.filter((n) => !n.optionnel).map((n) => n.id);
/** Niveaux d'une configuration, ceux qu'elle coche compris (troisième niveau, #760). */
export const niveauxDe = (config) => config.niveauxProposes ?? NIVEAUX;
export const SCENES = Object.fromEntries(readdirSync(new URL('../src/scenes/', import.meta.url), { withFileTypes: true }).filter((d) => d.isDirectory())
    .map((d) => [d.name, lirePlan(d.name)])); // avec les passages couverts, comme dans le jeu (#864)
const jeu = parse(lire('../../../data/jeux/worldtrip/jeu.yaml'));
export const configs = Object.values(jeu.parcours).map((p) => p.interactifs[0].config);

/** État d'une partie menée en suivant l'objectif, comme src/main.js. */
export function partie(d, { equipe = false, niveau = NIVEAUX[0] } = {}) {
    const lieux = lireLieux(d.plan);
    const p = { suivi: lireSuivi(null, [d]), faites: [], ramasses: [], carnet: { lieux: [], objets: [], decouverts: [] }, position: d.plan.depart };
    const quartiers = lireQuartiers(d.plan);
    p.aller = (ou) => {
        p.position = ou;
        const nouveaux = lieuxDecouverts(lieux, ou, decouvertsDe(p.carnet, d));
        if (nouveaux.length) p.carnet = decouvrir(p.carnet, d, nouveaux, [d]);
    };
    p.marques = () => marquesDeMission(d, suiviDesOffres(p.suivi, equipe ? p.faites : null), p.ramasses, decouvertsDe(p.carnet, d));
    // Après le premier niveau, toute la ville est ouverte (#697)
    p.fermes = () => (niveau !== NIVEAUX[0] ? [] : quartiersFermes(quartiers, { missions: d.missions, reussies: p.suivi.reussies.map((r) => r.id), depart: d.plan.depart }));
    p.objectif = (plus = {}) => {
        const fermes = p.fermes();
        const monument = lieux.length ? choisirMonument(monumentsRestants(d, p.carnet), p.position, { quartiers, fermes }) : null;
        return objectifCourant({ destination: d, suivi: suiviDesOffres(p.suivi, equipe ? p.faites : null), marques: p.marques(), monument, restants: monumentsRestants(d, p.carnet), lieux, quartiers, fermes, ...plus });
    };
    p.aller(d.plan.depart);
    return p;
}

export const parcours = configs.flatMap((config, c) => niveauxDe(config).flatMap((niveau) => lireVoyage(config, SCENES, { niveau }).filter((d) => d.missions.length)
    .flatMap((d) => [false, true].map((equipe) => ({ nom: `configuration ${c + 1}, ${d.scene.id}, ${niveau}, ${equipe ? 'à plusieurs' : 'seul'}`, d, equipe, niveau })))));

/** Trajets d'une partie qui suit l'objectif jusqu'au bout, véhicule conseillé compris (#811, `vehicule` : vrai, à pied jusqu'à l'arrêt) : [{ de, objectif, fermes, vehicule }], du départ de la ville au dernier monument. `metres(de, cible, fermes)` : marche par le vrai chemin, comme le guide du jeu, ou null. */
export function trajetsDe({ d, niveau, metres = () => null }) {
    const p = partie(d, { niveau });
    let obstacles = null;
    /** Un monument sur une autre rive (#759) : aucun chemin à pied. Sans les terrains, on ne sait pas. */
    const horsDePied = (cible) => {
        const terrains = obstacles ? null : terrainsDe(d.plan);
        if (terrains) obstacles = indexer(obstaclesAuSol([...d.plan.obstacles, ...terrains.obstacles, ...obstaclesDesPostes(lireVie(d.plan)), { nom: 'mer', mer: terrains.relief }]));
        return obstacles !== null && chemin(p.position, cible, { obstacles, limites: d.plan.limites, portee: 2 }) === null;
    };
    const trajets = [];
    const vehicule = lireVehicule(d.plan, { niveau });
    const conseil = suiviVehicule();
    const aller = (ou) => p.aller({ x: ou.x, z: ou.z });
    for (let tour = 0; tour < 200; tour++) {
        const o = p.objectif();
        if (['libre', 'sortie', 'niveau'].includes(o.type)) break;
        const reel = o.mission && o.cible && vehicule ? metres(p.position, o.cible, p.fermes()) : null;
        const guide = reel !== null ? { etat: 'chemin', but: o.cible, metres: reel }
            : o.type === 'monument' && o.cible && vehicule && horsDePied(o.cible) ? { etat: 'sans', but: o.cible } : null;
        const trajet = conseil.pas({ objectif: o, position: p.position, vehicule, guide, quartiers: lireQuartiers(d.plan), fermes: p.fermes() });
        if (trajet) {
            trajets.push({ de: { x: p.position.x, z: p.position.z }, objectif: avecVehicule(o, trajet, vehicule), fermes: p.fermes(), vehicule: true });
            aller(trajet.vers.arrivee);
            continue;
        }
        if (o.cible) {
            trajets.push({ de: { x: p.position.x, z: p.position.z }, objectif: o, fermes: p.fermes() });
            aller(o.cible);
        }
        if (o.type === 'offre') p.suivi = missionAcceptee(p.suivi, o.mission);
        else if (o.type === 'recherche') {
            const loin = (x) => (o.cible ? Math.hypot(x.x - o.cible.x, x.z - o.cible.z) : 0);
            const [objet] = d.points.filter((x) => x.type === 'objet' && !p.ramasses.includes(x.id)).sort((a, b) => loin(a) - loin(b));
            aller(objet);
            p.ramasses = [...p.ramasses, objet.id];
        } else if (o.type !== 'monument' && !(o.type === 'voir' && o.cible.type === 'voir')) {
            p.suivi = etapeReussie(p.suivi, '');
            if (p.suivi.enCours.etape === o.mission.etapes.length) p.suivi = missionReussie(p.suivi);
        }
    }
    return trajets;
}
