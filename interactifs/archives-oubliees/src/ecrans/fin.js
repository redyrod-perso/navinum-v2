/** Fin de la mission (#370) : bilan, débriefing, événements de fin. */
import { annoncer, el } from '../affichage/dom.js';
import { bilan, debriefing, formaterDuree, issueMission } from '../enigmes/mission.js';
import { api, DELAI_VICTOIRE, etat, seul } from '../etat.js';
import { basculerRepere, quitterSalle } from '../jeu/partie.js';
import { fermerVoix } from '../jeu/voix.js';
import { evenement } from './commun.js';
import { majTourner } from './orientation.js';
import { fermerTutoriel } from './tutoriel.js';

/**
 * Suite d'une mission jouée seul (#503) : panneau « Rejouer avec d'autres » de la librairie. Une nouvelle salle
 * d'attente remplace la salle (`surPartie`).
 */
function panneauRejouer() {
    const element = el('div');
    etat.rejouer = api.multijoueur.rejouerAvecDautres({
        partie: etat.partie,
        element,
        seul: async () => {
            await quitterSalle();
            etat.entree.jouerSeul();
        },
    });
    return element;
}

/** Fin de la partie décidée par le serveur : mission réussie ou temps écoulé, et ce que l'équipe a résolu. */
export function finDePartie(e) {
    if (etat.finie) return;
    etat.finie = true;
    majTourner();
    fermerTutoriel({ annonce: false });
    clearInterval(etat.chrono);
    etat.scene?.figer(true);
    basculerRepere(false);
    fermerVoix();
    for (const d of [etat.vues.panneau, etat.vues.indices]) if (d?.open) d.close();
    const ep = e.epreuve;
    const { gagne, titre, resume } = issueMission(e, etat.enigmes, { seul: seul() });
    const b = bilan(e, etat.enigmes);
    const { fin } = etat.vues;
    const avecDautres = !etat.config.modeBorne && api.multijoueur.equipe.joueeSeul(e);
    fin.replaceChildren(
        el('h2', { id: 'ao-fin-titre' }, titre),
        el('p', { class: 'nv-doux' }, etat.mission.titre),
        el('p', {}, resume),
        // Résultats (#263) : temps, indices, réponses fausses, et ce que chacun a résolu
        el('dl', { class: 'ao-resultats' },
            b.duree !== null && gagne ? [el('dt', {}, 'Temps'), el('dd', { class: 'ao-resultats__nombre' }, formaterDuree(b.duree))] : null,
            el('dt', {}, 'Indices demandés'), el('dd', { class: 'ao-resultats__nombre' }, String(b.indices)),
            el('dt', {}, 'Réponses fausses'), el('dd', { class: 'ao-resultats__nombre' }, String(b.erreurs)),
            seul() ? null : b.parJoueur.map((j) => [el('dt', {}, j.moi ? `${j.nom} (vous)` : j.nom), el('dd', {}, j.resolues.length ? j.resolues.join(', ') : '—')])),
        // Débriefing : explication et anecdote de chaque énigme résolue, à déplier
        el('ul', { class: 'ao-bilan' }, etat.enigmes.map((enigme) => {
            const d = debriefing(enigme, ep);
            const ligne = [d ? '✓ ' : '✗ ', el('strong', {}, enigme.titre), d?.joueur ? ` (résolue par ${d.joueur})` : (d ? '' : ' (non résolue)')];
            return el('li', {}, d && (d.explication || d.anecdote)
                ? el('details', {}, el('summary', {}, ...ligne), d.explication ? el('p', {}, d.explication) : null, d.anecdote ? el('p', { class: 'ao-debrief__anecdote' }, d.anecdote) : null)
                : ligne);
        })),
        avecDautres ? panneauRejouer() : el('button', { class: 'nv-bouton nv-bouton--principal', onclick: quitterSalle }, 'Revenir à l’accueil'));
    // Mission gagnée (#264) : les personnages sautent de joie un instant, puis le bilan s'ouvre (sauf salle quittée)
    const scene = etat.scene;
    const montrer = () => {
        if (!etat.finie || etat.scene !== scene || fin.open) return;
        fin.showModal();
        fin.querySelector(avecDautres ? '[data-cle="seul"]' : 'button').focus({ preventScroll: avecDautres });
        annoncer(`${titre} ${resume}`);
    };
    if (gagne && scene) {
        scene.celebrer();
        setTimeout(montrer, DELAI_VICTOIRE);
    } else {
        montrer();
    }
    // Gamification (#263) : le serveur reprend le résultat de la partie (scoreSession) ; gains affichés par le bandeau
    if (e.groupe) evenement('mission.terminee', { groupe: e.groupe, joueur: e.moi });
}
