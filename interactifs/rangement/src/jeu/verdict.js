/*
 * Verdict des caisses (#348) : demandé au serveur, qui seul connaît les bonnes zones et compte les erreurs ; à
 * l'entraînement, donné par le jeu (chaque caisse porte sa zone).
 */
import { verdictLocal } from '../logique/entrepot.js';
import { juger } from '../logique/equipe.js';
import { tableDesZones } from '../logique/jeu.js';
import { verdictDeja } from '../logique/savoir.js';
import { ctx, epreuve, etat, finiParLeServeur } from '../etat.js';
import { ecrire } from './ecrire.js';

/**
 * Verdict d'une caisse posée dans la zone `etiquette` : par le serveur (`partie.verifier`, qui compte les erreurs), ou
 * par le jeu à l'entraînement. Un objet déjà trouvé (par un autre appareil) est juste, un objet passé non. Null si
 * le serveur n'a pas répondu : la caisse reste dans sa zone et l'arbitre redemandera (`VERDICT_ORPHELIN`).
 */
async function verdict(element, etiquette) {
    if (etat.entrainement) return verdictLocal(tableDesZones(etat.objets), element, etiquette);
    if (finiParLeServeur()) return null;
    try {
        const r = await etat.partie.verifier(etiquette, { element });
        // Déjà réglé (par un autre appareil) : juste s'il a été trouvé, faux s'il a été passé, d'après l'épreuve de la
        // réponse (appliquée par la librairie avant de rendre la main) ; inconnu : null, l'arbitre redemandera
        return r.deja ? verdictDeja(epreuve(), element) : r.juste;
    } catch (e) {
        if (!finiParLeServeur()) console.warn('[rangement] verdict non obtenu', e);
        return null;
    }
}

/** Verdict de chaque caisse immobilisée dans une zone, écrit par cet appareil (et des caisses qui tombent ensuite). */
export async function jugerCaisses(aJuger, entrepot) {
    const file = [...aJuger];
    while (file.length) {
        const a = file.shift();
        const juste = await verdict(a.element, a.etiquette);
        // Pas de réponse, ou dernier verdict qui termine l'épreuve : l'état partagé ne s'écrit plus (fin déduite)
        if (juste === null || finiParLeServeur()) continue;
        const r = await ecrire((lu) => juger(lu, ctx(entrepot), { ...a, juste }));
        if (r) file.push(...r.aJuger);
    }
}
