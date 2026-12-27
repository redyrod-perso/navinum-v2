/*
 * Fin d'un niveau de difficulté (#684), sans DOM ni moteur 3D (testé par `npm test`) : la photo souvenir ne se prend qu'à la
 * dernière mission de la ville au niveau joué, puis le jeu propose le niveau suivant, dans la même ville.
 *
 * « Réussies » : seul, les missions du carnet ; à plusieurs, celles faites par l'équipe dans cette partie (état partagé). Les
 * monuments ne sont pas exigés.
 *
 * Un niveau fini ouvre aussi tous les quartiers des niveaux suivants, dans la même ville (#695).
 */
import { niveauxDifferents } from './choix-niveau.js';
import { monumentsDuCarnet, texteMedaille } from './monuments.js';
import { RienAEcrire } from './equipe.js';

/** Toutes les missions de `destination` (au niveau joué) sont-elles dans `reussies` (identifiants) ? Sans mission : non. */
export function niveauFini(destination, reussies) {
    const missions = destination?.missions ?? [];
    return missions.length > 0 && missions.every((m) => reussies.includes(m.id));
}

/** La mission `id`, pas encore dans `reussies`, est-elle la dernière du niveau ? Une mission refaite ne le termine pas deux fois. */
export const derniereDuNiveau = (destination, reussies, id) => !reussies.includes(id) && niveauFini(destination, [...reussies, id]);

/**
 * Niveau à proposer après `actuel` dans la destination `rang` : { id, nom }, ou null (dernier niveau, jeu sans niveaux). Le
 * premier niveau proposé par le musée, dans l'ordre du manifeste, qui a des missions dans cette ville et y change quelque chose.
 * `declares`, `proposes` et `voyages` : ceux de lireLesNiveaux() (src/main.js).
 */
export function niveauSuivant({ declares, proposes, voyages }, actuel, rang) {
    const position = declares.findIndex((n) => n.id === actuel);
    if (position < 0) return null;
    const ici = voyages.get(actuel)?.[rang];
    const suivant = declares.slice(position + 1).find((n) => {
        const la = voyages.get(n.id)?.[rang];
        return proposes.niveaux.some((p) => p.id === n.id) && Boolean(ici && la?.missions.length) && niveauxDifferents([[ici], [la]]);
    });
    return suivant ? { id: suivant.id, nom: suivant.nom } : null;
}

/**
 * Niveau d'avant `actuel` (ordre du manifeste, proposé ou non) déjà fini dans la destination `rang` : { id, nom }, ou null. Il
 * ouvre tous les quartiers du niveau joué (#695). `reussies` : celles du joueur, ou de l'équipe dans cette partie.
 */
export function niveauPrecedentFini({ declares, voyages }, actuel, rang, reussies) {
    const avant = declares.slice(0, Math.max(0, declares.findIndex((n) => n.id === actuel)));
    const fini = avant.reverse().find((n) => niveauFini(voyages.get(n.id)?.[rang], reussies));
    return fini ? { id: fini.id, nom: fini.nom } : null;
}

/**
 * Phrase d'arrivée d'un niveau dont un précédent est fini (#695) : { titre, detail }, ou null s'il n'y a rien à en dire (aucun
 * quartier ne serait fermé sans cela, ou plus de mission à faire). `ouverts` : quartiers que le niveau fini a ouverts.
 */
export function avisQuartiersOuverts(destination, reussies, { ouverts, niveau }) {
    const reste = (destination?.missions ?? []).filter((m) => !reussies.includes(m.id)).length;
    if (!ouverts.length || !reste) return null;
    return { titre: 'Tous les quartiers sont ouverts', detail: `Il reste ${reste} mission${reste > 1 ? 's' : ''} au niveau ${niveau}` };
}

/** Bilan de `destination` au niveau joué : { missions, xp (de ces missions), monuments (ce qu'il reste, en une phrase, ou '') }. */
export function bilanDuNiveau(destination, suivi, carnet) {
    const ids = destination.missions.map((m) => m.id);
    const { faites, total, pages } = monumentsDuCarnet([destination], carnet);
    return {
        missions: ids.length,
        xp: suivi.reussies.reduce((n, r) => n + (ids.includes(r.id) && Number.isInteger(r.x) ? r.x : 0), 0),
        monuments: faites < total ? texteMedaille(faites, total, pages[0].medaille) : '',
    };
}

/**
 * À plusieurs : le leader fait passer l'équipe au niveau `niveau` (`etatPartage.modifier()`). Le niveau de la partie reste figé
 * au serveur ; celui de l'état partagé l'emporte dans le jeu. `finie` : dernière mission finie, que l'état ne garde pas
 * encore. Les « prêts » et la proposition valaient pour le niveau fini. Déjà à ce niveau : `RienAEcrire`.
 */
export function passerEquipeAuNiveau(brut, { niveau, finie = null }) {
    if (brut?.niveau === niveau) throw new RienAEcrire();
    const { prets, proposition, ...reste } = brut ?? {};
    const faites = Array.isArray(reste.faites) ? reste.faites : [];
    return { ...reste, niveau, ...(finie && !faites.includes(finie) ? { faites: [...faites, finie] } : {}) };
}
