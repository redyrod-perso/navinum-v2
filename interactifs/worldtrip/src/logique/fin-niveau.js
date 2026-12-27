/*
 * Fin d'un niveau de difficulté (#684), sans DOM ni moteur 3D (testé par `npm test`) : la photo souvenir ne se prend qu'à la
 * dernière mission de la ville au niveau joué, puis le jeu propose le niveau suivant, dans la même ville.
 *
 * « Réussies » : seul, les missions du carnet ; à plusieurs, celles faites par l'équipe dans cette partie (état partagé). Les
 * monuments ne sont pas exigés.
 *
 * Les niveaux se suivent (#697) : finir l'un ouvre le suivant, ville par ville (verrouDuNiveau()).
 */
import { niveauDeDepart, niveauxDifferents } from './choix-niveau.js';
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

/** « 1 · Premiers pas » dans une phrase qui n'a pas besoin du rang : « Premiers pas ». */
export const nomCourt = (nom) => nom.replace(/^\d+ · /, '');

/** Identifiants des niveaux finis dans la destination `rang`, d'après les missions `reussies`. */
export const niveauxFinis = ({ declares, voyages }, rang, reussies) => declares.map((n) => n.id).filter((id) => niveauFini(voyages.get(id)?.[rang], reussies));

/**
 * Ce qui ferme le niveau `id` dans la destination `rang` (#697), en une phrase ; '' : ouvert. Il s'ouvre quand le niveau d'avant (ordre
 * du manifeste) est fini dans cette ville. Rien à finir avant : le premier niveau, un niveau d'avant que le musée ne propose pas, sans
 * mission ici, ou qui n'y change rien. Seul : `reussies`, les missions du joueur. À plusieurs, l'un ou l'autre suffit : `faites`, les missions
 * de l'équipe dans cette partie, contient toutes celles du niveau d'avant (#702 : même pour qui est arrivé en route) ; ou, d'après `equipe`
 * (les niveaux finis ici par chaque joueur présent), plus de la moitié l'ont fini.
 */
export function verrouDuNiveau({ declares, proposes, voyages }, id, rang, { reussies = [], equipe = null, faites = [] }) {
    const avant = declares[declares.findIndex((n) => n.id === id) - 1];
    const [la, ici] = [voyages.get(avant?.id)?.[rang], voyages.get(id)?.[rang]];
    if (!la?.missions.length || !ici || !proposes.niveaux.some((n) => n.id === avant.id) || !niveauxDifferents([[la], [ici]])) return '';
    const nom = nomCourt(avant.nom);
    const s = (n) => (n > 1 ? 's' : '');
    if (equipe) {
        if (niveauFini(la, faites)) return '';
        const n = equipe.filter((finis) => finis.includes(avant.id)).length;
        const faut = Math.floor(equipe.length / 2) + 1;
        return n >= faut ? '' : `${n} joueur${s(n)} sur ${equipe.length} ${n > 1 ? 'ont' : 'a'} fini ${nom} : il en faut ${faut}`;
    }
    const total = la.missions.length;
    const siennes = la.missions.filter((m) => reussies.includes(m.id)).length;
    return siennes < total ? `Termine d’abord ${nom} (${siennes}/${total} mission${s(total)})` : '';
}

/**
 * Niveau coché à l'arrivée d'un joueur seul (#697) : le dernier joué s'il est ouvert, sinon celui du musée, sinon le premier ouvert ;
 * une fois fini, le suivant. `avancer` faux (retour d'une connexion) : le joueur retrouve le niveau qu'il jouait.
 */
export function niveauALArrivee(niveaux, dernier, rang, reussies, avancer = true) {
    const { proposes, voyages } = niveaux;
    const ouvert = (n) => !verrouDuNiveau(niveaux, n.id, rang, { reussies });
    let id = niveauDeDepart({ ...proposes, niveaux: proposes.niveaux.filter(ouvert) }, dernier);
    while (avancer && niveauFini(voyages.get(id)?.[rang], reussies)) {
        const suivant = niveauSuivant(niveaux, id, rang);
        if (!suivant || !ouvert(suivant)) break;
        id = suivant.id;
    }
    return id;
}

/**
 * Phrase d'arrivée d'un niveau où toute la ville est ouverte (#695) : { titre, detail }, ou null s'il n'y a rien à en dire (aucun
 * quartier ne serait fermé sans cela, ou plus de mission à faire). `ouverts` : ces quartiers.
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
