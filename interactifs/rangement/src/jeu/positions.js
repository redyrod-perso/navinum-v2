/*
 * Positions des dockers (#347) : hors de l'état partagé, par le signal `pos` de l'équipe (à chaque pas, toutes les
 * 3 s à l'arrêt, et quand un joueur arrive). Cette page envoie celles de son joueur et de ses bots.
 */
import { mondeAffiche } from '../logique/equipe.js';
import { ctx, enJeu, etat, mesDockers, moi, noms } from '../etat.js';
import { majJeu } from '../ecrans/jeu.js';

/** Battement des positions à l'arrêt (ms). */
const BATTEMENT = 3000;

/** Mes dockers déplacés par l'état reçu (caisse tombée sur eux, caisse dessous poussée) : position renvoyée. */
export function poserMesDockers() {
    if (!enJeu()) return;
    const m = mondeAffiche(etat.partage, ctx());
    for (const nom of mesDockers()) {
        const d = m.monde.dockers[noms().indexOf(nom)];
        const avant = etat.positions[nom];
        if (d && (!avant || avant.x !== d.x || avant.y !== d.y)) {
            etat.positions[nom] = { x: d.x, y: d.y };
            if (avant) signalerPosition(nom);
        }
    }
}

/** Position reçue d'un docker d'un autre appareil (les miens viennent de cette page). */
export function surPosition(nom, donnees) {
    if (!etat.partage || donnees.e !== etat.partage.entrepot || !Number.isInteger(donnees.x) || !Number.isInteger(donnees.y)) return;
    if (mesDockers().includes(nom)) return;
    etat.positions[nom] = { x: donnees.x, y: donnees.y };
    if (etat.vue) majJeu();
}

export function signalerPosition(nom) {
    const p = etat.positions[nom];
    if (!p || !etat.partage) return;
    const bot = (etat.equipe.bots() || []).find(b => b.nom === nom);
    try {
        etat.equipe.signaler({ x: p.x, y: p.y, e: etat.partage.entrepot }, nom === moi() ? null : bot?.id);
    } catch (e) {
        console.warn('[rangement] position non envoyée', e);
    }
    etat.dernierSignal = Date.now();
}

/** Positions de mes dockers (battement, ou un joueur arrive : `force`). */
export function envoyerPositions(force = false) {
    if (!enJeu() || (!force && Date.now() - etat.dernierSignal < BATTEMENT)) return;
    mesDockers().forEach(signalerPosition);
}
