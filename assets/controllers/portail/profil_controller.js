import { Controller } from '@hotwired/stimulus';
import { api, demanderCompteAuJeu, jeuDemandePseudo, joueurDuJeu, pastille, profilModifiePourLeJeu, textesPresence } from '../../portail/navinum.js';
import { phrasePresence } from '../../portail/presence.js';

/*
 * « Mon profil » (#91) : chargé et enregistré via @navinum/api. Un invité ne règle que son pseudo et son avatar ;
 * sans joueur, direction l'écran de connexion (retour ici). L'avatar (#404) est réglé par portail--avatar : ses
 * réglages ne partent qu'avec « Enregistrer », comme le pseudo. « Mes données » : comptes seulement, et jamais dans la
 * page ouverte depuis un jeu (/profil/jeu, #542) ; sans joueur, celle-ci propose les actions du panneau du jeu (#677).
 */
const CHAMPS_COMPTE = ['prenom', 'nom', 'dateNaissance', 'genre', 'codePostal', 'ville'];

export default class extends Controller {
    static targets = ['chargement', 'formulaire', 'succes', 'erreur', 'compte', 'invite', 'email', 'donnees',
        'etreVu', 'etreVuExplication', 'apercu', 'apercuPastille', 'apercuPseudo', 'montrer', 'sansJoueur', 'pseudo'];
    static values = { connexion: String };
    static outlets = ['portail--avatar', 'portail--badge'];

    async connect() {
        if (api.auth.joueur()?.portee === 'jeu') return; // session par badge (#5) : progression et médailles seulement
        let profil = null;
        try {
            // Depuis un jeu (#542) : le joueur de l'interactif, reçu par postMessage, jamais celui du portail
            if (!this.connexionValue && !(await joueurDuJeu())) return this.afficherSansJoueur();
            profil = await api.auth.profil();
        } catch (error) {
            // Session finie ou fermée : se reconnecter, plutôt qu'un message sans issue
            if (!this.connexionValue && window.NavinumAPI.erreurs.est(error, 'NON_IDENTIFIE')) return this.afficherSansJoueur();
            return this.afficherErreur(error);
        }
        if (!profil) {
            // Dans un jeu (/profil/jeu, #542), pas d'écran de connexion dans la popin
            if (!this.connexionValue) return this.afficherSansJoueur();
            return window.location.assign(this.connexionValue);
        }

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
        // Mes données (export, suppression) : comptes seulement ; absent de la page ouverte depuis un jeu (#542)
        if (this.hasDonneesTarget) this.donneesTarget.hidden = !profil.compte;
        if (profil.compte && this.hasPortailBadgeOutlet) this.portailBadgeOutlet.initialiser(); // « Mon badge » (#5)
        // Lien « Modifier » de l'accueil ou de « En ce moment » : la rubrique, une fois affichée
        if (window.location.hash === '#etre-vu' && profil.compte) this.etreVuTarget.scrollIntoView({ block: 'start' });
    }

    /** Dans un jeu, sans joueur (#677) : de quoi en avoir un. */
    afficherSansJoueur() {
        this.chargementTarget.hidden = true;
        this.sansJoueurTarget.hidden = false;
        this.pseudoTarget.hidden = !jeuDemandePseudo;
    }

    /** « Choisir un pseudo », « Se connecter », « Créer un compte » dans un jeu : c'est lui qui s'en charge. */
    versCompte(event) {
        if (demanderCompteAuJeu(event.params.action)) event.preventDefault();
    }

    /** Interrupteur « Me montrer aux autres visiteurs » (#400), explication et aperçu. */
    afficherEtreVu() {
        const visible = this.profil.montrerAuxAutres === true;
        this.montrerTarget.checked = visible;
        this.etreVuExplicationTarget.textContent = visible
            ? 'Les visiteurs connectés voient ton pseudo et ton avatar dans « En ce moment », et peuvent t’inviter à jouer.'
            : `Pour l’instant, tu ne comptes que dans les nombres (« ${phrasePresence(textesPresence(), 'exposition', 12)} »). Personne ne voit ton pseudo.`;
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

    /** Champ refusé par le navigateur dans une rubrique repliée : elle s'ouvre, et le message s'affiche. */
    deplier({ currentTarget }) {
        currentTarget.open = true;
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
            this.succesTarget.scrollIntoView({ block: 'nearest' }); // le panneau a pu défiler
            profilModifiePourLeJeu(this.profil);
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
        this.afficherMessage(`${info.titre} : ${info.message}`);
    }

    afficherMessage(texte) {
        this.chargementTarget.hidden = true;
        this.erreurTarget.textContent = texte;
        this.erreurTarget.hidden = false;
        this.erreurTarget.scrollIntoView({ block: 'nearest' });
    }
}
