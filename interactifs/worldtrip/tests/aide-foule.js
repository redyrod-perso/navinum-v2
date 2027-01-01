/* Aide aux tests : la foule d'une scène (#784), comme la donne src/scene/vie.js, sans moteur 3D. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RAYON, degager, libre, obstaclesAuSol } from '../src/logique/deplacement.js';
import { indexer } from '../src/logique/grille.js';
import { ecarter, mobilePassant, mobileVehicule, mobilesPres, pasParmi, toucheMobile } from '../src/logique/mobiles.js';
import { lireQuartiers, obstaclesFermes } from '../src/logique/quartiers.js';
import { chemin, commandeVers, nouveauTrajet, suivreTrajet } from '../src/logique/trajet.js';
import { obstaclesDeDestination } from '../src/logique/voyage.js';
import { FORMES_CIRCUIT, foule, habitants, lireVie, obstaclesDesPostes, passants, positionCircuit, positionPassant, vehiculesDesCircuits } from '../src/logique/vie.js';
import { SCENES, parcours, trajetsDe } from './aide-parcours.js';
import { terrainsDe } from './aide-terrains.js';

/** Foule du plan : { trajets, circuits (à terre), a(secondes, { reduit }) : mobiles, tous, même ceux trop loin pour être affichés }. */
export function fouleDe(plan) {
    const vie = lireVie(plan);
    const gens = vie.ecart ? habitants(vie.trajets, vie.ecart) : passants(foule({ nom: 'haute' }, { trajets: vie.trajets.length }).passants, vie.trajets);
    const attelages = vehiculesDesCircuits(vie.circuits).filter((v) => !FORMES_CIRCUIT[vie.circuits[v.circuit].forme].surEau);
    const chacun = [
        ...gens.map((p) => (t, reduit) => mobilePassant(positionPassant(p, vie.trajets[p.trajet], t, { reduit }), reduit ? 0 : p.vitesse)),
        ...attelages.map((v) => {
            const c = vie.circuits[v.circuit];
            return (t, reduit) => mobileVehicule(positionCircuit(v, c, t, { reduit }), FORMES_CIRCUIT[c.forme].emprise, reduit ? 0 : c.vitesse);
        }),
    ];
    return {
        trajets: vie.trajets,
        circuits: vie.circuits.filter((c) => !FORMES_CIRCUIT[c.forme].surEau),
        /** Ceux à moins de `portee` m de `p` à `secondes` : pour chacun, sa place en fonction du temps. */
        suivre: (secondes, p, portee) => chacun.filter((o) => { const m = o(secondes, false); return Math.hypot(m.x - p.x, m.z - p.z) < portee; }).map((o) => (t) => o(t, false)),
        a: (secondes, { reduit = false } = {}) => chacun.map((o) => o(secondes, reduit)),
    };
}
/** Obstacles fixes de la scène, comme monde.js : décor, terrains, groupes à leur poste, points posés par la destination. */
export const obstaclesFixes = (plan, terrains, points = []) => indexer(obstaclesAuSol([
    ...obstaclesDeDestination(plan, points), ...(terrains?.obstacles ?? []), ...obstaclesDesPostes(lireVie(plan)),
    ...(terrains ? [{ nom: 'mer', mer: terrains.relief }] : []),
]));

const DT = 1 / 30;
const PORTEE_ACCES = 1.5;

/** Marche automatique de `de` le long d'`etapes`, dans la foule `f` : { fini, t, p }. */
function traverserLaFoule(de, etapes, f, { obstacles, limites, debut, reduit }) {
    const trajet = nouveauTrajet(etapes, 0);
    let etat = { x: de.x, z: de.z, angle: 0, gene: false };
    const immobile = reduit ? f.a(0, { reduit }) : null;
    let proches = [];
    let dedans = 0;
    for (let n = 0; n < 30 * 900; n++) {
        const t = n * DT;
        // Toute la foule de la ville une fois par seconde ; entre deux, seuls ceux du coin
        if (!reduit && n % 30 === 0) proches = f.suivre(debut + t, etat, 25);
        const tous = immobile ?? proches.map((p) => p(debut + t));
        const mobiles = mobilesPres(tous, etat);
        const suite = suivreTrajet(trajet, etat, t * 1000, { mobiles, obstacles, limites, rayon: RAYON, gene: etat.gene });
        if (!suite.etape) return { fini: suite.fin, t, dedans, p: etat };
        etat = { ...etat, ...pasParmi(etat, commandeVers(etat, suite.etape), { lacet: 0, course: false, dt: DT, obstacles, limites, mobiles }) };
        if (mobiles.some((m) => toucheMobile(m, etat.x, etat.z, RAYON - 0.1))) dedans += 1;
        assert.ok(libre(etat.x, etat.z, RAYON - 1e-6, obstacles), `dans un mur ou dans l’eau en ${etat.x}, ${etat.z}`);
    }
    return { fini: null, dedans, p: etat };
}

/** Villes `choisie(id)` qui ont une vie : [id, plan, foule, ses parcours joués seul, skip]. */
const villesAnimees = (choisie) => Object.entries(SCENES).filter(([id]) => choisie(id)).map(([id, plan]) => [id, plan, fouleDe(plan), parcours.filter((p) => p.d.scene.id === id),
    Boolean(plan.quartiers) && !terrainsDe(plan) && 'terrains absents (voir tests/terrains.test.js)']).filter(([, , f]) => f.trajets.length + f.circuits.length);

/** Marches à pied des missions d'une ville : [{ quoi, i (rang), depart, etapes, obstacles, limites }]. */
function marchesDe({ d, niveau }) {
    const fixes = obstaclesFixes(d.plan, terrainsDe(d.plan), d.points);
    const { limites } = d.plan;
    // Trajets jusqu'à un arrêt conseillé comptés à part (#830), comme les témoins : l'instant de la foule des autres ne change pas
    const rangs = { pied: 0, vehicule: 0 };
    return trajetsDe({ d, niveau }).map(({ de, objectif: { cle, cible }, fermes, vehicule }) => {
        const i = vehicule ? rangs.vehicule++ : rangs.pied++;
        const obstacles = indexer([...fixes.filter((o) => !o.objet), ...obstaclesFermes(lireQuartiers(d.plan), fermes)]);
        const depart = degager(de, obstacles, limites);
        return { quoi: `${cle} depuis ${de.x.toFixed(0)}, ${de.z.toFixed(0)}`, i, depart, etapes: chemin(depart, cible, { obstacles, limites, portee: 2 }), obstacles, limites };
    }).filter((m) => m.etapes); // sans chemin : là où l'on n'arrive qu'en véhicule
}

/** Instants de la foule joués pour chaque marche, et écart (s) entre deux. */
const INSTANTS = { nombre: 30, ecart: 5.3 };

/**
 * Pour chaque ville `choisie(id)` : chaque marche des missions, à INSTANTS.nombre instants de la foule (#837) ; un seul ne montrait pas les
 * blocages. Environ 10 ms par marche. Une calèche qui fait demi-tour sur lui peut le traverser un instant (#784) : 2 s au plus.
 */
export function fouleAPlusieursInstants(choisie) {
    for (const [, , f, siens, skip] of villesAnimees(choisie)) {
        for (const p of siens.filter((q) => !q.equipe)) {
            test(`${p.nom} : jamais bloqué dans la foule, à ${INSTANTS.nombre} instants`, { skip }, () => {
                const rates = [];
                for (const { quoi, i, depart, etapes, obstacles, limites } of marchesDe(p)) {
                    for (let k = 0; k < INSTANTS.nombre; k++) {
                        const debut = 1000 * i + k * INSTANTS.ecart;
                        const r = traverserLaFoule(depart, etapes, f, { obstacles, limites, debut, reduit: false });
                        if (r.fini !== true || r.dedans > 60) rates.push(`${quoi}, foule à ${debut} s : ${JSON.stringify(r)}`);
                    }
                }
                assert.deepEqual(rates, []);
            });
        }
    }
}

/**
 * Pour chaque ville `choisie(id)` qui a une vie : les trajets laissent toujours une place à côté d'eux et n'encombrent aucun endroit utile ;
 * les missions se font à pied à travers la foule, qui bouge ou non. Une ville nouvelle est prise sans rien régler.
 */
export function fouleDesVilles(choisie) {
    for (const [id, plan, f, siens, skip] of villesAnimees(choisie)) {
        const terrains = terrainsDe(plan);

        test(`${id} : passants et attelages laissent partout une place à côté d’eux, et n’encombrent ni départ, ni personnage, ni objet, ni arrêt`, { skip }, () => {
            const obstacles = obstaclesFixes(plan, terrains);
            const utiles = [plan.depart, plan.sortie, ...(plan.emplacements ?? []), ...siens.flatMap((p) => p.d.points)].filter(Boolean);
            const verifier = (m, quoi) => {
                const { cotes } = ecarter(m, { mobiles: [m], obstacles, limites: plan.limites, rayon: RAYON, dt: DT });
                assert.ok(cotes.size, `${quoi} bouche le passage en ${m.x.toFixed(0)}, ${m.z.toFixed(0)}`);
                const sur = utiles.find((p) => toucheMobile(m, p.x, p.z, RAYON));
                assert.ok(!sur, `${quoi} passe sur ${sur?.id ?? sur?.libelle ?? 'le départ'}`);
            };
            for (const t of f.trajets) for (let s = 0; s < t.longueur; s += 0.5) verifier(mobilePassant(positionPassant({ depart: s, vitesse: 1 }, t, 0), 1), `le trajet ${t.id}`);
            for (const c of f.circuits) {
                for (let s = 0; s < c.boucle.longueur; s += 0.5) verifier(mobileVehicule(positionCircuit({ depart: s }, c, 0), FORMES_CIRCUIT[c.forme].emprise, 1), `le circuit ${c.id}`);
            }
            // Foule immobile (mouvements réduits), même serrée : une place libre à portée de chaque endroit utile
            const arretes = f.a(0, { reduit: true });
            for (const p of utiles) {
                const places = Array.from({ length: 16 }, (_, k) => ({ x: p.x + Math.sin((k * Math.PI) / 8) * PORTEE_ACCES, z: p.z + Math.cos((k * Math.PI) / 8) * PORTEE_ACCES }));
                assert.ok(places.some((q) => libre(q.x, q.z, RAYON, obstacles) && !arretes.some((m) => toucheMobile(m, q.x, q.z, RAYON))), `${p.id ?? p.libelle} : aucun accès`);
            }
        });

        for (const p of siens.filter((q) => !q.equipe)) {
            test(`${p.nom} : toutes les missions, à pied à travers la foule, en mouvement ou immobile`, { skip }, () => {
                for (const { quoi, i, depart, etapes, obstacles, limites } of marchesDe(p)) {
                    for (const reduit of [false, true]) {
                        const r = traverserLaFoule(depart, etapes, f, { obstacles, limites, debut: 1000 * i, reduit });
                        const ou = `${quoi}${reduit ? ', foule immobile' : ''} : ${JSON.stringify(r)}`;
                        assert.equal(r.fini, true, ou);
                        assert.ok(r.dedans <= 10, `à travers quelqu’un, ${ou}`);
                    }
                }
            });
        }
    }
}
