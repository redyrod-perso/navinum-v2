import { Controller } from '@hotwired/stimulus';
import { api, pastille } from '../../portail/navinum.js';

/*
 * « Mon profil » (#91) : chargé et enregistré via @navinum/api. Un invité ne règle que son pseudo et son avatar ;
 * sans joueur, direction l'écran de connexion (retour ici). L'avatar (#404) est réglé par portail--avatar : ses
 * réglages ne partent qu'avec « Enregistrer », comme le pseudo.
 */
const CHAMPS_COMPTE = ['prenom', 'nom', 'dateNaissance', 'codePostal', 'ville'];

export default class extends Controller {
    static targets = ['chargement', 'formulaire', 'succes', 'erreur', 'compte', 'invite', 'email', 'donnees',
        'etreVu', 'etreVuExplication', 'apercu', 'apercuPastille', 'apercuPseudo', 'montrer'];
    static values = { connexion: String };
    static outlets = ['portail--avatar'];

    async connect() {
        let profil;
        try {
            profil = await api.auth.profil();
        } catch (error) {
            return this.afficherErreur(error);
        }
        if (!profil) return window.location.assign(this.connexionValue);

        this.profil = profil;
        const f = this.formulaireTarget;
        f.pseudo.value = profil.pseudo || '';
        this.avatar?.initialiser(profil);
        CHAMPS_COMPTE.forEach((c) => { f[c].value = profil[c] || ''; });
        f.newsletter.checked = profil.newsletter === true;
        this.compteTarget.hidden = !profil.compte;
        this.inviteTarget.hidden = profil.compte;
        this.emailTarget.textContent = profil.email ? `Adresse : ${profil.email}${profil.emailVerifie ? ' (vérifiée)' : ' (non vérifiée)'}` : '';
        this.etreVuTarget.hidden = !profil.compte;
        this.afficherEtreVu();
        this.chargementTarget.hidden = true;
        f.hidden = false;
        this.donneesTarget.hidden = false;
        // Lien « Modifier » de l'accueil ou de « En ce moment » : la rubrique, une fois affichée
        if (window.location.hash === '#etre-vu' && profil.compte) this.etreVuTarget.scrollIntoView({ block: 'start' });
    }

    /** Interrupteur « Me montrer aux autres visiteurs » (#400), explication et aperçu. */
    afficherEtreVu() {
        const visible = this.profil.montrerAuxAutres === true;
        this.montrerTarget.checked = visible;
        this.etreVuExplicationTarget.textContent = visible
            ? 'Les visiteurs connectés voient votre pseudo et votre avatar dans « En ce moment », et peuvent vous inviter à jouer.'
            : 'Pour l’instant, vous ne comptez que dans les nombres (« 12 visiteurs dans l’exposition »). Personne ne voit votre pseudo.';
        this.apercuTarget.hidden = !visible;
        if (visible) {
            const nouvelle = pastille(this.profil);
            nouvelle.dataset.portailProfilTarget = 'apercuPastille';
            this.apercuPastilleTarget.replaceWith(nouvelle);
            this.apercuPseudoTarget.textContent = this.profil.pseudo;
        }
    }

    /** Bascule de l'interrupteur : enregistrée tout de suite, sans toucher au reste du formulaire. */
    async montrer(event) {
        const interrupteur = event.currentTarget;
        interrupteur.disabled = true;
        this.succesTarget.hidden = true;
        this.erreurTarget.hidden = true;
        try {
            const profil = await api.auth.modifierProfil({ montrerAuxAutres: interrupteur.checked });
            this.profil = { ...this.profil, montrerAuxAutres: profil.montrerAuxAutres };
        } catch (error) {
            this.afficherErreur(error);
        }
        interrupteur.disabled = false;
        this.afficherEtreVu();
    }

    /** Télécharge toutes ses données (RGPD) en fichier JSON. */
    async telecharger() {
        try {
            const donnees = await api.auth.exporterDonnees();
            const lien = document.createElement('a');
            lien.href = URL.createObjectURL(new Blob([JSON.stringify(donnees, null, 2)], { type: 'application/json' }));
            lien.download = 'mes-donnees-navinum.json';
            lien.click();
            setTimeout(() => URL.revokeObjectURL(lien.href), 1000);
        } catch (error) {
            this.afficherErreur(error);
        }
    }

    /** Supprime le compte (confirmation « SUPPRIMER » tapée), puis retour à l'accueil. */
    async supprimer(event) {
        event.preventDefault();
        if (event.target.confirmation.value !== 'SUPPRIMER') return;
        try {
            await api.auth.supprimerCompte();
            window.location.assign('/');
        } catch (error) {
            this.afficherErreur(error);
        }
    }

    async enregistrer(event) {
        event.preventDefault();
        const f = this.formulaireTarget;
        const donnees = { pseudo: f.pseudo.value };
        if (this.avatar?.modifies !== undefined) donnees.avatarReglages = this.avatar.modifies;
        if (this.profil.compte) {
            CHAMPS_COMPTE.forEach((c) => { donnees[c] = f[c].value; });
            donnees.newsletter = f.newsletter.checked;
        }
        this.succesTarget.hidden = true;
        this.erreurTarget.hidden = true;
        try {
            this.profil = await api.auth.modifierProfil(donnees);
            this.avatar?.initialiser(this.profil);
            this.succesTarget.hidden = false;
        } catch (error) {
            this.afficherErreur(error);
        }
    }

    /** Contrôleur de l'avatar (portail--avatar), s'il est sur la page. */
    get avatar() {
        return this.hasPortailAvatarOutlet ? this.portailAvatarOutlet : null;
    }

    afficherErreur(error) {
        const info = window.NavinumAPI.erreurs.decrire(error);
        this.chargementTarget.hidden = true;
        this.erreurTarget.textContent = `${info.titre} : ${info.message}`;
        this.erreurTarget.hidden = false;
    }
}
