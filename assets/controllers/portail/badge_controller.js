import { Controller } from '@hotwired/stimulus';
import { lectureProposee, texteBadge, texteEtape } from '../../portail/badge.js';
import { api, reglages, SUR_POSTE } from '../../portail/navinum.js';

/*
 * « Mon badge » dans « Mon profil » (#5) : activer, remplacer ou retirer le badge prêté par le musée, par `api.rfid`. Rubrique
 * montrée par portail--profil (`initialiser`) à un compte, si l'appareil sait lire un badge ou si un badge est déjà actif.
 *
 * Le focus va sur un texte, jamais sur un champ ni sur un bouton : le lecteur USB est un clavier, son numéro s'écrirait dans
 * le champ, et un badge passé deux fois appuierait sur le bouton. Fermer le panneau, replier la rubrique ou aller dans un
 * champ annule l'attente.
 */
/** Attente d'un badge (s). */
const ATTENTE = 30;

export default class extends Controller {
    static targets = ['repos', 'etat', 'activer', 'remplacer', 'retirer', 'attente', 'etape', 'reste', 'annuler',
        'confirmation', 'confirmationTexte', 'oui', 'non', 'succes', 'erreur'];

    connect() {
        this.badge = null;
        this.arreter = () => this.annuler();
        this.surFocus = ({ target }) => {
            if (!this.element.contains(target) && target.matches('input, textarea, select')) this.annuler();
        };
        this.panneau = this.element.closest('dialog');
        this.panneau?.addEventListener('close', this.arreter); // Échap, fond et bouton Fermer
        document.addEventListener('focusin', this.surFocus);
    }

    disconnect() {
        this.annuler();
        this.panneau?.removeEventListener('close', this.arreter);
        document.removeEventListener('focusin', this.surFocus);
    }

    /** Profil d'un compte chargé (appelé par portail--profil). */
    async initialiser() {
        this.lecture = lectureProposee(api.rfid.sources(), SUR_POSTE ? 'sur_place' : reglages.mode);
        try {
            this.badge = await api.rfid.etat();
        } catch (error) {
            if (this.lecture) this.montrerErreur(error); // sans lecteur, rien à proposer : la rubrique reste cachée
        }
        this.afficher();
        this.element.hidden = !this.lecture && !this.badge;
    }

    /** « Activer mon badge » et « Remplacer ». */
    activer() {
        return this.derouler(async () => {
            const sources = api.rfid.sources();
            let garde = false;
            const resultat = await api.rfid.activer({
                delai: ATTENTE * 1000,
                surEtape: (etape) => this.montrerEtape(texteEtape(etape, sources), etape),
                confirmer: async () => {
                    const oui = await this.demander('Remplacer ton badge actuel ? L’ancien ne sera plus lié à ton compte.', 'Remplacer', 'Garder l’ancien');
                    garde = oui === false;
                    return oui === true;
                },
            });
            if (!resultat) return garde ? 'Rien n’a changé : tu gardes ton ancien badge.' : '';
            this.badge = resultat.badge;
            return resultat.ecrit === false
                ? 'Badge activé. Ton téléphone n’a pas pu écrire dessus, mais il est bien lié à ton compte.' : 'Badge activé.';
        });
    }

    retirer() {
        return this.derouler(async () => {
            if (!await this.demander('Retirer ton badge ? Tes gains restent sur ton compte.', 'Retirer', 'Garder mon badge')) return '';
            this.montrerEtape('Un instant…');
            await api.rfid.retirer();
            this.badge = null;
            return 'Badge retiré. Pense à le rendre à l’accueil.';
        });
    }

    /** Une opération à la fois ; `action` rend le message de fin (vide : aucun). */
    async derouler(action) {
        if (this.occupe) return;
        this.occupe = true;
        this.succesTarget.textContent = '';
        this.erreurTarget.hidden = true;
        try {
            this.succesTarget.textContent = await action();
        } catch (error) {
            this.montrerErreur(error);
        } finally {
            this.occupe = false;
            this.repondre = null;
            clearInterval(this.minuteur);
            this.afficher();
            for (const el of [this.succesTarget, this.erreurTarget]) el.scrollIntoView({ block: 'nearest' }); // vide ou caché : sans effet
        }
    }

    annuler() {
        api.rfid.annuler();
        this.repondre?.(null);
    }

    /** Rubrique repliée. */
    replier() {
        if (!this.element.open) this.annuler();
    }

    /** @returns {Promise<?boolean>} null : ni oui ni non (panneau fermé) */
    demander(texte, oui, non) {
        this.confirmationTexteTarget.textContent = texte;
        this.ouiTarget.textContent = oui;
        this.nonTarget.textContent = non;
        this.montrer(this.confirmationTarget, this.confirmationTexteTarget);
        return new Promise((resoudre) => { this.repondre = resoudre; });
    }

    accepter() {
        this.repondre?.(true);
    }

    refuser() {
        this.repondre?.(false);
    }

    montrerEtape(texte, etape = null) {
        this.etapeTarget.textContent = texte;
        const attend = etape === 'attente' || etape === 'illisible';
        if (!attend && document.activeElement === this.annulerTarget) this.etapeTarget.focus();
        this.annulerTarget.hidden = !attend;
        this.resteTarget.hidden = !attend;
        if (etape !== 'illisible') clearInterval(this.minuteur);
        if (etape === 'attente') this.compter();
        if (this.attenteTarget.hidden) this.montrer(this.attenteTarget, this.etapeTarget);
    }

    /** Temps restant, d'après l'heure : un onglet en veille ralentit les minuteurs. */
    compter() {
        const fin = Date.now() + ATTENTE * 1000;
        const ecrire = () => { this.resteTarget.textContent = `Encore ${Math.max(0, Math.ceil((fin - Date.now()) / 1000))} s`; };
        ecrire();
        this.minuteur = setInterval(ecrire, 1000);
    }

    /** Au repos : l'état du badge et ce qu'on peut en faire. */
    afficher() {
        const actif = Boolean(this.badge);
        this.etatTarget.textContent = actif ? texteBadge(this.badge.depuis) : 'Aucun badge actif.';
        this.activerTarget.hidden = actif || !this.lecture;
        this.remplacerTarget.hidden = !actif || !this.lecture;
        this.retirerTarget.hidden = !actif;
        this.montrer(this.reposTarget, this.etatTarget);
    }

    /** Une partie de la rubrique à la fois ; le focus suit s'il y était déjà (le bouton touché disparaît). */
    montrer(partie, texte) {
        const actif = document.activeElement;
        const suivre = this.element.contains(actif) && actif.localName !== 'summary';
        for (const el of [this.reposTarget, this.attenteTarget, this.confirmationTarget]) el.hidden = el !== partie;
        if (!suivre) return;
        texte.focus();
        this.element.scrollIntoView({ block: 'nearest' }); // petit écran : boutons visibles aussi
    }

    montrerErreur(error) {
        const { titre, message } = window.NavinumAPI.erreurs.decrire(error);
        this.erreurTarget.textContent = `${titre} : ${message}`;
        this.erreurTarget.hidden = false;
    }
}
