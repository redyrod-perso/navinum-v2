import { Controller } from '@hotwired/stimulus';
import { api } from '../../portail/navinum.js';
import { ACCUEIL, demanderPseudo, suites, viderOnglet } from '../../portail/poste.js';

/*
 * Page ouverte sur un écran du musée (#128, posé par le serveur). Le joueur en place (#5) : son pseudo, « Terminer », et ce
 * qu'annonce `api.poste` : badge lu, reconnu ou non, premier passage, fin. Après un changement de joueur ou une fin, la page est
 * remplacée par la destination de l'écran.
 *
 * Une page laissée ouverte ne fait plus de requête : elle signale aussi que l'écran est toujours là. Un jeu lancé depuis le poste
 * le fait lui-même (librairie, module lancement).
 */
const ECART = 5 * 60 * 1000;
/** Temps pour choisir un pseudo au premier passage, comme au serveur (ms). */
const DELAI_PSEUDO = 2 * 60 * 1000;
/** Lecture d'un message (ms). */
const DUREE_AVIS = 6000;
const DUREE_AUTRE_ECRAN = 4000;

const HORS_LIGNE = 'Impossible de te reconnaître pour le moment. Repasse ton badge dans un instant.';
const INCONNU = 'Ce badge n’est pas reconnu. Demande à l’accueil.';

export default class extends Controller {
    static targets = ['joueur', 'terminer', 'connexion', 'avis', 'refus', 'refusTexte', 'fin', 'finTexte'];

    connect() {
        this.minuterie = setInterval(() => { api.portails.contactDuPoste().catch(() => {}); }, ECART);
        this.arrets = [
            api.poste.sur('lecture', () => this.avis('Badge lu…')),
            api.poste.sur('connecte', ({ joueur, nouveau }) => this.connecte(joueur, nouveau)),
            api.poste.sur('pseudo', ({ precedent }) => this.premierPassage(precedent)),
            api.poste.sur('refuse', (erreur) => this.refuser(erreur)),
            api.poste.sur('hors-ligne', () => this.avis(HORS_LIGNE)),
            api.poste.sur('ferme', (fin) => this.finir(fin)),
            api.auth.onChange(() => this.montrerJoueur()),
        ];
        this.montrerJoueur();
        // Badge passé sur la page précédente ; après les autres contrôleurs, dont celui qui écoute la demande
        if (api.poste.etat === 'pseudo') setTimeout(() => this.premierPassage(false));
    }

    disconnect() {
        clearInterval(this.minuterie);
        clearTimeout(this.effacement);
        this.arrets.forEach((arret) => arret());
    }

    montrerJoueur() {
        const joueur = api.auth.joueur();
        for (const nom of this.joueurTargets) {
            nom.textContent = joueur?.pseudo ?? '';
            nom.hidden = !joueur;
        }
        for (const bouton of this.terminerTargets) bouton.hidden = !joueur;
        for (const lien of this.connexionTargets) lien.hidden = Boolean(joueur);
    }

    /** « Passe ton badge » touché sur un appareil Android : la lecture NFC ne s'ouvre que sur un geste. */
    ouvrirNfc() {
        if (api.rfid.sources().includes('nfc')) api.rfid.ouvrirNfc().catch(() => { /* refusé : les autres façons de jouer restent */ });
    }

    /** « Terminer ». */
    terminer() {
        api.poste.terminer();
    }

    connecte(joueur, nouveau) {
        if (!nouveau) return this.avis(`Tu joues déjà, ${joueur.pseudo}\u00a0!`);
        this.avis(`Bonjour ${joueur.pseudo}\u00a0!`);
        viderOnglet();
        suites.connexion();
    }

    /** Badge sans joueur ; un joueur était en place : la page, encore à lui, est d'abord quittée. */
    premierPassage(precedent) {
        if (precedent) {
            viderOnglet();
            window.location.replace(ACCUEIL);
            return;
        }
        this.cacherAvis();
        this.fermerRefus();
        demanderPseudo({
            delai: DELAI_PSEUDO,
            valider: async (pseudo) => {
                try {
                    await api.poste.choisirPseudo(pseudo);
                } catch (error) {
                    if (!window.NavinumAPI.erreurs.est(error, 'BADGE_A_REPASSER')) throw error;
                    this.avis(window.NavinumAPI.erreurs.decrire(error).message);
                    return false;
                }
            },
            abandonner: () => this.terminer(),
        });
    }

    /** Un joueur en place n'est pas dérangé : un simple message. */
    refuser({ code, message }) {
        const texte = code === 'BADGE_INCONNU' ? INCONNU : message;
        if (api.auth.joueur() || api.poste.etat === 'pseudo') return this.avis(texte);
        this.cacherAvis();
        this.refusTexteTarget.textContent = texte;
        if (!this.refusTarget.open) this.refusTarget.showModal();
    }

    fermerRefus() {
        if (this.refusTarget.open) this.refusTarget.close();
    }

    sansBadge() {
        this.fermerRefus();
        demanderPseudo({
            valider: async (pseudo) => {
                await api.auth.connecter({ pseudo });
                suites.connexion();
            },
        });
    }

    /** L'écran est vidé tout de suite ; il est quitté une fois la session fermée au serveur, qui sinon rouvrirait le joueur. */
    finir({ motif, pret }) {
        viderOnglet();
        this.cacherAvis();
        const ailleurs = motif === 'autre_ecran';
        this.finTexteTarget.textContent = ailleurs ? 'Tu joues maintenant sur un autre écran.' : 'À bientôt\u00a0!';
        this.finTarget.showPopover();
        const lire = new Promise((suite) => { setTimeout(suite, ailleurs ? DUREE_AUTRE_ECRAN : 0); });
        Promise.all([pret, lire]).then(() => window.location.replace(suites.fin));
    }

    /** Message bref, par-dessus tout, qui ne demande rien. */
    avis(texte) {
        clearTimeout(this.effacement);
        const el = this.avisTarget;
        if (el.matches(':popover-open')) el.hidePopover(); // remontré : passe devant une fenêtre ouverte entre-temps
        el.textContent = texte;
        el.showPopover();
        this.effacement = setTimeout(() => this.cacherAvis(), DUREE_AVIS);
    }

    cacherAvis() {
        clearTimeout(this.effacement);
        if (this.avisTarget.matches(':popover-open')) this.avisTarget.hidePopover();
    }
}
