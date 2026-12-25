/**
 * Déroulement de la partie (#370) : écran selon l'étape, signaux reçus (positions des coéquipiers, signaux
 * prédéfinis), équipe dans la salle, chronomètre commun, sortie de la salle.
 */
import { annoncer, el } from '../affichage/dom.js';
import { ecranAccueil, entreeAffichee } from '../ecrans/accueil.js';
import { afficher, journal } from '../ecrans/commun.js';
import { majEnigmes } from '../ecrans/enigmes.js';
import { finDePartie } from '../ecrans/fin.js';
import { majTourner } from '../ecrans/orientation.js';
import { entrer } from '../ecrans/salle.js';
import { lancerEntrainement } from '../ecrans/salon.js';
import { fermerTutoriel } from '../ecrans/tutoriel.js';
import { alerteEntre } from '../enigmes/mission.js';
import { api, epreuve, erreurs, etat, memeSalle, NavinumAPI, titreObjet, titreSalle } from '../etat.js';
import { suiviAttention } from '../interface/attention.js';
import {
    annonceChrono, autresJoueurs, avatars, changementsPresence, echeance, formaterRestant, phrasePresence, texteEquipe,
} from '../reseau/equipe.js';
import { lirePosition } from '../reseau/positions.js';
import { encoderSignal, lireSignal } from '../reseau/signaux.js';
import { majPortes } from './salle.js';
import { fermerVoix } from './voix.js';

/** Changement d'état de la partie (serveur, temps réel) : écran à montrer, équipe dans la salle, présence. */
export function surPartie(e, avant) {
    const ecran = NavinumAPI.equipe.ecranDe(e);
    if (ecran === 'salon') {
        // Entré dans une autre partie depuis l'écran de fin (« Rejouer avec d'autres », #503)
        if (etat.multi) fermerSalle();
        // Salle d'attente : écrans communs (affichés s'ils ne le sont pas, ex. page rechargée dans la salle)
        if (!etat.entrainement) return entreeAffichee() ? undefined : ecranAccueil();
        // Entraînement : rien à attendre, la partie se lance seule (une fois)
        if (avant.etape !== 'lobby' && e.leader) lancerEntrainement();
        return undefined;
    }
    if (ecran === 'jeu') {
        if (!etat.multi) return entrer({ multi: true });
        majEquipeScene(e);
        const changements = changementsPresence(avant.presents, e.presents, e.moi);
        const phrase = phrasePresence(changements);
        if (phrase) journal(phrase);
        majEquipeHud(e);
        majEnigmes(e, avant);
        majPortes();
        return undefined;
    }
    if (ecran === 'fin' && etat.multi) {
        majEnigmes(e, avant);
        return finDePartie(e);
    }
    // Partie fermée par le serveur pendant une veille (#609) : la salle se ferme, l'accueil dit pourquoi (écrans communs)
    if (ecran === 'accueil' && e.fermee && etat.multi) fermerSalle();
    if (ecran === 'accueil' && avant.etape !== 'hors' && !etat.multi) {
        return ecranAccueil(e.exclu ? 'L’hôte t’a retiré de l’équipe.' : null);
    }
    return undefined;
}

/** Signal reçu d'un joueur (position, ou signal prédéfini). Les données viennent d'un autre navigateur : lues avec prudence. */
export function surSignal({ joueur, type, donnees, moi }) {
    const scene = etat.scene;
    const monde = scene?.monde;
    if (!etat.multi || !monde) return;
    if (type === 'position') {
        if (moi) return;
        const position = lirePosition(donnees, monde.largeur, monde.hauteur);
        if (!position) return;
        // Salle du coéquipier (#263) : il n'est dessiné que s'il est dans la nôtre
        const salle = position.salle ?? etat.salles[0]?.id;
        if (etat.sallesJoueurs.get(joueur) !== salle) {
            etat.sallesJoueurs.set(joueur, salle);
            majEquipeScene(etat.partie.etat());
            majEquipeHud(etat.partie.etat());
        }
        if (salle === etat.salle?.id) scene.positionDistante(joueur, position);
        return;
    }
    const signal = lireSignal(type, donnees, monde.largeur, monde.hauteur);
    if (!signal) return;
    const ailleurs = signal.salle && signal.salle !== etat.salle?.id; // posé dans une autre salle : annoncé, pas dessiné
    const avatar = avatars(etat.partie.etat().joueurs).get(joueur) ?? 0;
    if (!ailleurs) scene.afficherSignal(moi ? `${joueur} (toi)` : joueur, signal, avatar);
    if (!moi) {
        const objet = signal.objet ? titreObjet(signal.objet) : null;
        journal(`${joueur}${ailleurs ? ` (${titreSalle(signal.salle)})` : ''} : ${signal.libelle}${objet ? ` (${objet})` : ''}.`);
    }
}

/** Coéquipiers à dessiner : ceux de notre salle. */
export function majEquipeScene(e) {
    etat.scene?.majEquipe(autresJoueurs(e).filter((j) => memeSalle(j.nom)));
}

export function majEquipeHud(e) {
    const zone = etat.vues?.equipe;
    if (!zone) return;
    zone.textContent = texteEquipe(e, (nom) => (etat.salles.length > 1 && !memeSalle(nom) ? titreSalle(etat.sallesJoueurs.get(nom)) : null));
}

/** Envoie un signal prédéfini, au point donné (repère) ou à la position du joueur. */
export function envoyerSignal(type, point = null) {
    if (!etat.multi || !etat.scene || etat.finie) return;
    if (!etat.limiteur.autoriser(type, performance.now())) {
        annoncer('Signal déjà envoyé, patiente un instant.');
        return;
    }
    const ou = point || etat.scene.positionJoueur();
    const objet = type === 'trouve' ? etat.aPortee?.id ?? null : null;
    try {
        etat.partie.signaler(type, encoderSignal(ou, objet, etat.salle?.id));
    } catch (err) {
        annoncer(erreurs.decrire(err).message);
    }
}

export function basculerRepere(oui = !etat.repere) {
    etat.repere = oui;
    const { canvas, boutonsSignaux } = etat.vues;
    canvas.classList.toggle('ao-canvas--repere', oui);
    boutonsSignaux.get('repere')?.setAttribute('aria-pressed', String(oui));
    if (oui) journal('Touche la salle pour poser le repère (Entrée : à tes pieds, Échap : annuler).');
}

export function chronometre() {
    const e = etat.partie.etat();
    // Avec une épreuve, l'échéance est celle du serveur (début + durée de la configuration) ; sinon on la calcule
    const fin = e.epreuve?.echeance ?? echeance(e.debut, etat.config.duree);
    let avant = Infinity;
    const tic = () => {
        const restant = api.horloge.restant(fin);
        etat.vues.chrono.textContent = formaterRestant(restant);
        const secondes = Math.ceil(restant / 1000);
        // Alertes de la mission (#263, ex. 15, 10, 5 min) : texte de la configuration, à toute l'équipe ; sinon les
        // annonces ordinaires du chronomètre
        const alerte = epreuve() ? alerteEntre(etat.mission.alertes, avant, secondes) : null;
        const annonce = annonceChrono(avant, secondes);
        if (alerte) {
            journal(alerte.texte);
            etat.vues.chrono.classList.remove('ao-chrono--alerte');
            void etat.vues.chrono.offsetWidth; // relance l'animation
            etat.vues.chrono.classList.add('ao-chrono--alerte');
        } else if (annonce && Number.isFinite(avant)) {
            annoncer(annonce);
        }
        avant = secondes;
        if (restant <= 0) tempsEcoule();
    };
    tic();
    etat.chrono = setInterval(tic, 250);
}

function tempsEcoule() {
    clearInterval(etat.chrono);
    if (etat.finie) return;
    if (epreuve()) {
        // Le serveur décide de la fin (la librairie la lui demande à l'échéance) : finDePartie suit
        etat.scene?.figer(true);
        annoncer('Temps écoulé !');
        return;
    }
    etat.finie = true;
    majTourner();
    fermerTutoriel({ annonce: false });
    etat.scene?.figer(true);
    basculerRepere(false);
    const { fin } = etat.vues;
    fin.replaceChildren(
        el('h2', { id: 'ao-fin-titre' }, 'Temps écoulé'),
        el('p', {}, `Objets examinés : ${etat.suivi?.nombre ?? 0} / ${etat.suivi?.total ?? 0}. Les énigmes de la mission arrivent bientôt.`),
        suiteDePartie());
    fin.showModal();
    fin.querySelector('button').focus();
    annoncer('Temps écoulé : la partie est terminée.');
}

/** Ferme la salle à l'écran (scène, chronomètre, messages vocaux, panneau de fin), sans quitter la partie. */
function fermerSalle() {
    clearInterval(etat.chrono);
    etat.rejouer?.detruire();
    etat.rejouer = null;
    fermerVoix();
    etat.arretOrientation?.();
    etat.arretOrientation = null;
    api.pleinEcran?.deverrouillerOrientation?.();
    etat.lance?.jeu.destroy(false);
    etat.emetteur?.arreter();
    Object.assign(etat, { multi: false, scene: null, lance: null, finie: false, repere: false, emetteur: null, ouverte: null, part: [], entrainement: false, debut: 0, salle: null });
    Object.assign(etat, { attention: { examiner: suiviAttention(), parler: suiviAttention() }, attenteConjointe: null });
    etat.saisies.clear();
    etat.messages.clear();
}

/** Boutons de l'écran de fin ; le joueur d'un écran du musée (#5) rejoue, ou rend l'écran. */
export function suiteDePartie() {
    return el('div', { class: 'nv-rangee' },
        el('button', { class: 'nv-bouton nv-bouton--principal', onclick: quitterSalle }, etat.joueurDuPoste ? 'Rejouer' : 'Revenir à l’accueil'),
        etat.joueurDuPoste ? el('button', { class: 'nv-bouton', onclick: () => api.poste.terminer() }, 'Terminer') : null);
}

export async function quitterSalle() {
    fermerSalle();
    await etat.partie.quitter();
    ecranAccueil();
}
