import { Controller } from '@hotwired/stimulus';
import { api } from '../../portail/navinum.js';

/*
 * « Mon profil » (#91) : chargé et enregistré via @navinum/api. Un invité ne règle que son pseudo et son avatar ;
 * sans joueur, direction l'écran de connexion (retour ici).
 */
const CHAMPS_COMPTE = ['prenom', 'nom', 'dateNaissance', 'codePostal', 'ville'];

export default class extends Controller {
    static targets = ['chargement', 'formulaire', 'succes', 'erreur', 'compte', 'invite', 'email', 'donnees'];
    static values = { connexion: String };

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
        f.querySelectorAll('input[name=avatar]').forEach((r) => { r.checked = r.value === profil.avatar; });
        CHAMPS_COMPTE.forEach((c) => { f[c].value = profil[c] || ''; });
        f.newsletter.checked = profil.newsletter === true;
        this.compteTarget.hidden = !profil.compte;
        this.inviteTarget.hidden = profil.compte;
        this.emailTarget.textContent = profil.email ? `Adresse : ${profil.email}${profil.emailVerifie ? ' (vérifiée)' : ' (non vérifiée)'}` : '';
        this.chargementTarget.hidden = true;
        f.hidden = false;
        this.donneesTarget.hidden = false;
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
        const donnees = { pseudo: f.pseudo.value, avatar: f.querySelector('input[name=avatar]:checked')?.value ?? null };
        if (this.profil.compte) {
            CHAMPS_COMPTE.forEach((c) => { donnees[c] = f[c].value; });
            donnees.newsletter = f.newsletter.checked;
        }
        this.succesTarget.hidden = true;
        this.erreurTarget.hidden = true;
        try {
            this.profil = await api.auth.modifierProfil(donnees);
            this.succesTarget.hidden = false;
        } catch (error) {
            this.afficherErreur(error);
        }
    }

    afficherErreur(error) {
        const info = window.NavinumAPI.erreurs.decrire(error);
        this.chargementTarget.hidden = true;
        this.erreurTarget.textContent = `${info.titre} : ${info.message}`;
        this.erreurTarget.hidden = false;
    }
}
