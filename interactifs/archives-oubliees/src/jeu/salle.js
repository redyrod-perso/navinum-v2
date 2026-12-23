/** Dans la salle (#263, #370) : portes, objet à portée, examen d'un objet, panneau de fiche. */
import { annoncer } from '../affichage/dom.js';
import { evenement, journal } from '../ecrans/commun.js';
import { rendrePanneau } from '../ecrans/enigmes.js';
import { ficheDe, mettreAJourProgression } from '../ecrans/salle.js';
import { api, epreuve, etat } from '../etat.js';
import { appliquerAttention } from '../interface/attention.js';
import { donneesDecouverte } from '../monde/interactions.js';
import { acces, phrasePorteFermee, phraseSalleExaminee } from '../monde/salles.js';

/** Salle où mène une porte. */
const salleDeLaPorte = (porte) => etat.salles.find((s) => s.id === porte?.vers) ?? null;

/** Accès à la salle où mène une porte (ouverte quand ses énigmes requises sont résolues). */
const accesPorte = (porte) => acces(salleDeLaPorte(porte), etat.enigmes, epreuve());

/** Marque au sol les portes fermées de la salle. */
export function majPortes() {
    etat.scene?.majPortes((p) => !accesPorte(p).ouverte);
    if (etat.aPortee?.vers && etat.vues) surPortee(etat.aPortee); // devant une porte qui vient de s'ouvrir
}

/** Franchir une porte : la scène redémarre dans l'autre salle, devant la porte qui ramène. */
function passerPorte(porte) {
    const cible = salleDeLaPorte(porte);
    if (!cible || etat.finie) return;
    const { ouverte, manquantes } = accesPorte(porte);
    if (!ouverte) {
        journal(phrasePorteFermee(cible, manquantes));
        return;
    }
    const origine = etat.salle.id;
    etat.salle = cible;
    etat.aPortee = null;
    etat.vues.canvas.setAttribute('aria-label', `${cible.titre}, vue de dessus en perspective.`);
    // La carte n'est lue qu'au chargement : l'arrivée exacte (devant la porte du retour) est calculée par la scène
    etat.scene.changerSalle(cible, { origine });
}

export function surPortee(objet) {
    etat.aPortee = objet;
    const { examiner, canvas } = etat.vues;
    if (objet?.vers) {
        // Porte vers une autre salle (#263)
        const cible = salleDeLaPorte(objet);
        const { ouverte } = accesPorte(objet);
        examiner.disabled = !cible;
        examiner.textContent = cible ? `${ouverte ? 'Entrer' : 'Fermée'} : ${cible.titre}` : 'Porte';
        canvas.setAttribute('aria-label', `${etat.salle.titre}. Vous êtes devant la porte : ${cible?.titre ?? 'sans issue'}${ouverte ? '' : ' (fermée)'}.`);
        if (cible) annoncer(`Porte : ${cible.titre}${ouverte ? '. Entrée pour y aller.' : ', fermée.'}`);
        // Une porte ouverte attire l'œil (#322) ; une porte fermée, non (rien à faire)
        majAttentionExaminer(cible && ouverte ? `porte:${objet.vers}:ouverte` : null);
        etat.scene?.montrerPorte?.(cible && ouverte ? objet : null);
        return;
    }
    etat.scene?.montrerPorte?.(null);
    const fiche = ficheDe(objet);
    examiner.disabled = !fiche;
    examiner.textContent = fiche ? `Examiner : ${fiche.titre}` : 'Examiner';
    canvas.setAttribute('aria-label', fiche
        ? `${etat.salle.titre}. Vous êtes devant : ${fiche.titre}.`
        : `${etat.salle.titre}, vue de dessus en perspective.`);
    // Appel (#322) : objet pas encore examiné, ou énigme à deux qui attend un second joueur ici
    const attend = fiche && attenteConjointeSur(fiche.id);
    const aFaire = fiche && (!etat.suivi.estVu(fiche.id) || attend);
    if (fiche) annoncer(attend ? `Un coéquipier vous attend : ${fiche.titre}. Entrée pour examiner.` : aFaire ? `Objet à examiner : ${fiche.titre}. Entrée pour examiner.` : `${fiche.titre} à portée. Entrée pour examiner.`);
    majAttentionExaminer(aFaire ? `objet:${fiche.id}${attend ? `:conjoint:${attend.rang}` : ''}` : null);
}

/** Appel d'attention du bouton « Examiner » / « Entrer » (#322) : `cle` de l'occasion, ou null. */
function majAttentionExaminer(cle) {
    appliquerAttention(etat.vues?.examiner, etat.attention.examiner.occasion(cle));
}

/** Énigme à deux qui attend un second joueur sur cet objet (et pas encore expirée), ou null. */
function attenteConjointeSur(objet) {
    const a = etat.attenteConjointe;
    if (!a || a.objet !== objet) return null;
    if (a.expire && api.horloge.restant(a.expire) <= 0) return null;
    return a;
}

/** La salle courante a-t-elle été entièrement examinée ? (tous ses objets) */
const salleExaminee = () => etat.fiches.length > 0 && etat.fiches.every((f) => etat.suivi.estVu(f.id));

export function examinerObjet() {
    etat.attention.examiner.agi();
    appliquerAttention(etat.vues?.examiner, { appel: false, nouvelle: false });
    if (etat.aPortee?.vers) {
        passerPorte(etat.aPortee);
        return;
    }
    const fiche = ficheDe(etat.aPortee);
    if (!fiche || etat.panneau) return;
    etat.scene?.interagir();
    etat.scene?.figer(true);
    etat.panneau = fiche;
    etat.ouverte = null;

    // Fiche de l'objet et, en partie avec épreuve, ses énigmes (rendrePanneau, redessiné quand la partie change)
    const { panneau } = etat.vues;
    rendrePanneau();
    panneau.showModal();
    (panneau.querySelector('.ao-enigme-bouton') ?? panneau.querySelector('button')).focus();

    if (etat.suivi.examiner(fiche.id)) {
        etat.scene?.marquerExamine(fiche.id);
        mettreAJourProgression();
        const { nombre, total } = etat.suivi;
        const partie = etat.multi ? etat.partie?.etat() : null;
        evenement('objet.examine', donneesDecouverte({ objet: fiche.id, nombre, total }, partie));
        if (salleExaminee() && !etat.sallesExplorees.has(etat.salle.id)) {
            etat.sallesExplorees.add(etat.salle.id);
            etat.salleTermineeAAnnoncer = true;
            evenement('salle.exploree', donneesDecouverte({
                salle: etat.salle.id, objets: etat.fiches.length, secondes: Math.round((performance.now() - etat.debutSalle) / 1000),
            }, partie));
        }
    }
}

export function fermerPanneau() {
    etat.panneau = null;
    etat.ouverte = null;
    if (!etat.finie) etat.scene?.figer(false);
    if (etat.salleTermineeAAnnoncer) {
        etat.salleTermineeAAnnoncer = false;
        annoncer(phraseSalleExaminee(etat.salle, etat.suivi.complet));
    }
}
