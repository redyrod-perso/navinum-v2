/* Le guide dans le vrai jeu (#779) : chaque trajet d'une partie qui suit l'objectif, marché en suivant la flèche, dans les villes `choisie(id)`. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { VITESSE_COURSE, obstaclesAuSol } from '../src/logique/deplacement.js';
import { suiviDirection } from '../src/logique/direction.js';
import { dansCouloir } from '../src/logique/couloirs.js';
import { indexer } from '../src/logique/grille.js';
import { angleVers, distance } from '../src/logique/proximite.js';
import { lireQuartiers, obstaclesFermes } from '../src/logique/quartiers.js';
import { ligneLibre } from '../src/logique/trajet.js';
import { lireVie, obstaclesDesPostes } from '../src/logique/vie.js';
import { promenade } from './aide-guidage.js';
import { parcours, trajetsDe } from './aide-parcours.js';
import { terrainsDe } from './aide-terrains.js';

export function guiderDansLesVilles(choisie) {
    for (const { nom, d, equipe, niveau } of parcours) {
        if (equipe || !choisie(d.scene.id)) continue; // à plusieurs : les mêmes trajets
        const terrains = terrainsDe(d.plan);
        test(`${nom} : la flèche est sur le chemin ; la suivre ne fait jamais dire « on s’éloigne » ni montrer un demi-tour`, { skip: d.plan.quartiers && !terrains && 'terrains absents (voir tests/terrains.test.js)' }, () => {
            const { plan } = d;
            const fixes = obstaclesAuSol([...plan.obstacles, ...(terrains?.obstacles ?? []), ...obstaclesDesPostes(lireVie(plan)), ...(terrains ? [{ nom: 'mer', mer: terrains.relief }] : [])]);
            const trajets = trajetsDe({ d, niveau });
            assert.ok(trajets.length > 0);
            let de = d.plan.depart; // puis là où le trajet d'avant l'a laissé
            const sansChemin = [];
            for (const [i, { objectif: o, fermes, vehicule }] of trajets.entries()) {
                const obstacles = indexer([...fixes, ...obstaclesFermes(lireQuartiers(plan), fermes)]);
                const suivi = suiviDirection();
                const quoi = `${o.cle} depuis ${de.x},${de.z}`;
                let vu = false;
                let etat = null;
                const { dites, p } = promenade({
                    depart: de, cible: o.cible, obstacles, o, lim: plan.limites, duree: 600000,
                    image({ t, guide, p: position }) {
                        etat = guide.etat;
                        if (!vu && guide.etapes.length) {
                            vu = true;
                            assert.equal(guide.prochain, guide.etapes[0]);
                            // Cette promenade n'a pas de collisions : à la porte d'un passage couvert, large de 1,50 m, elle mord un peu plus le chambranle
                            const marge = dansCouloir(position, plan.couloirs ?? [], 1) ? -0.2 : -0.1;
                            assert.ok(ligneLibre(position, guide.prochain, obstacles, plan.limites, marge), `à travers un mur : ${quoi}`);
                        }
                        const angle = angleVers(position, guide.prochain);
                        const c = suivi.pas({ maintenant: t, libre: true, position, vitesse: VITESSE_COURSE, angle, lacet: angle, guide });
                        assert.notEqual(c?.type, 'demi-tour', quoi);
                    },
                });
                assert.ok(!dites.some((x) => x.situation === 'detour'), `« on s’éloigne » : ${quoi}`);
                if (etat === 'sans') sansChemin.push(quoi);
                else assert.ok(distance(p, o.cible) <= 2.5, `pas arrivé : ${quoi}, reste ${distance(p, o.cible)} m`);
                if (vehicule) de = trajets[i + 1].de; // il monte à bord : le trajet suivant part de l'arrêt où il descend
                else de = etat === 'sans' ? { x: o.cible.x, z: o.cible.z } : { x: p.x, z: p.z }; // sans chemin à pied, il y va en véhicule
            }
            assert.deepEqual(sansChemin, []);
        });
    }
}
