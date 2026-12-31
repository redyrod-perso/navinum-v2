/*
 * « Tout près de… » (#848) : quand un indice dit qu'un objet est près d'un personnage, c'est vrai, et rien ne se met entre les deux. Un joueur qui lit
 * l'indice regarde autour du personnage ; s'il y a une grille ou un mur, il bute dessus. Toutes les villes du jeu de données : rien à ajouter pour une nouvelle.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { distance } from '../src/logique/proximite.js';
import { ligneLibre } from '../src/logique/trajet.js';
import { SCENES, configs } from './aide-parcours.js';
import { obstaclesDeLaVille } from './aide-temoins.js';
import { terrainsDe } from './aide-terrains.js';

/** Au plus loin (m) : au-delà, on ne voit plus l'objet depuis le personnage. */
const TOUT_PRES = 15;
/** On ramasse sans aller jusqu'au milieu de l'objet, souvent posé sur une caisse ou un étal (m). */
const DEVANT = 2;
/** Écarts connus, en attente d'une décision (texte ou place à changer) : à retirer d'ici une fois réglés. Ne pas en ajouter pour une ville nouvelle. */
const EN_ATTENTE = { 'paris/place-du-chatelet-fontaine': 'à 24 m du personnage, bien en vue : vu avec #848, à trancher' };

/** Le texte dit-il « près de » ou « à côté de » ce personnage (« d'Ernest », « de Félix ») ? */
const ditPresDe = (texte, nom) => ['de ', 'd\'', 'd’'].some((de) => ['près ', 'à côté '].some((pres) => {
    const ou = texte.indexOf(`${pres}${de}${nom}`);
    return ou >= 0 && !/^[\p{L}\d]/u.test(texte.slice(ou + pres.length + de.length + nom.length));
}));

/** [{ scene, indice, nom, personnage, objet }] : chaque indice d'une collecte qui place l'objet près d'un personnage de la ville. */
const promesses = configs.flatMap((config) => config.destinations).flatMap((d) => (d.missions ?? []).flatMap((m) => m.etapes)
    .filter((e) => e.type === 'collecte')
    .flatMap((e) => (e.indices ?? []).flatMap((indice) => (d.pnj ?? []).filter((p) => ditPresDe(indice, p.nom))
        .flatMap((p) => e.solution.map((objet) => ({ scene: d.scene, indice, nom: p.nom, personnage: p.emplacement, objet }))))));

const place = (scene, cle) => {
    const e = SCENES[scene].emplacements.find((x) => `${scene}/${x.id}` === cle);
    assert.ok(e, `emplacement inconnu : ${cle}`);
    return e;
};

test('« près de » se lit avec le nom entier du personnage', () => {
    assert.ok(ditPresDe('Il est tout près d\'Ada.', 'Ada'));
    assert.ok(ditPresDe('Cherche à côté de Bob', 'Bob'));
    assert.ok(!ditPresDe('Il est près de l\'atelier d\'Ada.', 'Ada'));
    assert.ok(!ditPresDe('Il est près de Bobine.', 'Bob'));
    assert.ok(promesses.length > 0, 'aucun indice trouvé : la forme des textes a changé ?');
});

for (const { scene, indice, nom, personnage, objet } of promesses) {
    const [de, vers] = [place(scene, personnage), place(scene, objet)];
    const metres = distance(de, vers);
    const quoi = `« ${indice} » (${objet}, à ${metres.toFixed(1)} m de ${nom})`;
    test(`${scene} : ${quoi} : à moins de ${TOUT_PRES} m`, { todo: EN_ATTENTE[objet] ?? false }, () => assert.ok(metres < TOUT_PRES, quoi));

    const plan = SCENES[scene];
    const terrains = terrainsDe(plan);
    test(`${scene} : ${quoi} : rien entre les deux`, { skip: plan.quartiers && !terrains && 'terrains non générés' }, () => {
        const reste = Math.max(0, 1 - DEVANT / metres);
        const devant = { x: de.x + (vers.x - de.x) * reste, z: de.z + (vers.z - de.z) * reste };
        assert.ok(ligneLibre(de, devant, obstaclesDeLaVille(plan, terrains)([]), plan.limites), quoi);
    });
}
