/*
 * Positions des dockers (#347) : hors de l'état partagé, par le signal `pos` de l'équipe. Cette page envoie celles de
 * son joueur et de ses bots ; la brique de la librairie (#369, `reseau/equipe.js`) n'envoie que ce qui change, bat à
 * l'arrêt et renvoie tout quand un joueur arrive.
 */
import { mondeAffiche } from '../logique/equipe.js';
import { ctx, enJeu, etat, mesDockers, moi, noms } from '../etat.js';
import { majJeu } from '../ecrans/jeu.js';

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
}

/**
 * Positions de mes dockers, à chaque battement de la page (250 ms) : envoyées si elles ont changé pendant un entrepôt
 * en cours ; en dehors (pause, fin), oubliées, plus de battement.
 */
export function envoyerPositions() {
    if (!enJeu()) {
        etat.equipe?.oublierPositions();
        return;
    }
    mesDockers().forEach(signalerPosition);
}
