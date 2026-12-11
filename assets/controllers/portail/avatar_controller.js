import { Controller } from '@hotwired/stimulus';

/*
 * Avatar du joueur dans « Mon profil » (#404, partie 2) : l'avatar en grand, « Au hasard », les modèles de départ et le
 * créateur (<dialog> : aperçu, onglets, grilles de boutons radio). Le dessin est celui de la librairie
 * (`NavinumAPI.avatar.dessinerAvatar`), le même que dans les jeux. « Valider » met à jour la carte seulement :
 * l'enregistrement passe par le bouton « Enregistrer » du profil (contrôleur portail--profil, qui lit `modifies`).
 * Tant que le joueur n'a rien personnalisé, l'ancien avatar de la galerie reste affiché.
 */
const avatar = () => window.NavinumAPI.avatar;

export default class extends Controller {
    static targets = ['carte', 'modeles', 'note', 'createur', 'apercu', 'annonce', 'onglet', 'panneaux', 'bouton'];

    connect() {
        this.reglages = null;
        this.ancien = null;
        this.pseudo = '';
        this.modifies = undefined;
        this.dessinerModeles();
        this.afficherCarte();
    }

    /** Profil chargé (appelé par portail--profil) : réglages enregistrés, ancien avatar, pseudo. */
    initialiser({ avatarReglages = null, avatar: ancien = null, pseudo = '' } = {}) {
        this.reglages = avatar().reglagesValides(avatarReglages) ? avatarReglages : null;
        this.ancien = ancien;
        this.pseudo = pseudo;
        this.modifies = undefined;
        this.noteTarget.textContent = '';
        this.afficherCarte();
    }

    // ------------------------------------------------------------------ carte du profil

    afficherCarte() {
        const nom = this.pseudo || undefined;
        if (this.reglages || !this.ancien) {
            this.carteTarget.innerHTML = avatar().dessinerAvatar(this.reglages, { nom, taille: 112 });
        } else {
            const image = document.createElement('img');
            image.src = `/theme/avatars/${this.ancien}.svg`;
            image.alt = nom ? `Avatar de ${nom}` : 'Avatar';
            image.width = 112;
            image.height = 112;
            this.carteTarget.replaceChildren(image);
        }
        const courant = JSON.stringify(this.reglages);
        this.modelesTarget.querySelectorAll('button').forEach((bouton) => {
            bouton.setAttribute('aria-pressed', String(JSON.stringify(avatar().CATALOGUE.modeles[bouton.value]) === courant));
        });
    }

    dessinerModeles() {
        const { modeles } = avatar().CATALOGUE;
        Object.keys(modeles).forEach((nom, i) => {
            const bouton = document.createElement('button');
            bouton.type = 'button';
            bouton.className = 'portail-avatar-modele';
            bouton.value = nom;
            bouton.setAttribute('aria-label', `Modèle ${i + 1}`);
            bouton.dataset.action = 'portail--avatar#choisirModele';
            bouton.innerHTML = avatar().dessinerAvatar(modeles[nom]);
            this.modelesTarget.append(bouton);
        });
    }

    changer(reglages, note) {
        this.reglages = reglages;
        this.modifies = reglages;
        this.afficherCarte();
        this.noteTarget.textContent = `${note} Enregistrez le profil pour le garder.`;
    }

    choisirModele(event) {
        const nom = event.currentTarget.value;
        this.changer({ ...avatar().CATALOGUE.modeles[nom] }, `Modèle ${Object.keys(avatar().CATALOGUE.modeles).indexOf(nom) + 1} choisi.`);
    }

    hasardCarte() {
        this.changer(avatar().auHasard(), 'Avatar tiré au hasard.');
    }

    // ------------------------------------------------------------------ créateur

    /** Ouvre le créateur à partir de l'avatar affiché (ou du modèle qui redessine l'ancien avatar de la galerie). */
    personnaliser() {
        const { modeles, defaut } = avatar().CATALOGUE;
        const depart = this.reglages ?? (this.ancien && Object.hasOwn(modeles, this.ancien) ? modeles[this.ancien] : defaut);
        this.brouillon = { ...depart };
        if (!this.panneauxTarget.childElementCount) this.construirePanneaux();
        this.annonceTarget.textContent = '';
        this.synchroniser();
        this.createurTarget.showModal();
    }

    valider() {
        this.createurTarget.close();
        this.changer({ ...this.brouillon }, 'Avatar modifié.');
    }

    /** « Annuler » ou Échap : l'avatar d'avant reste. */
    annuler(event) {
        event?.preventDefault();
        this.createurTarget.close();
    }

    /** Créateur fermé : le focus revient sur « Personnaliser » (Safari ne le donne pas au bouton cliqué). */
    rendreFocus() {
        this.boutonTarget.focus();
    }

    hasardCreateur() {
        this.brouillon = avatar().auHasard();
        this.synchroniser();
        this.annonceTarget.textContent = 'Avatar tiré au hasard.';
    }

    /** Un choix dans une grille : aperçu, vignettes et annonce (« Coupe : bouclés »). */
    choisir(event) {
        const { name, value } = event.target;
        const cle = name.replace('avatar-', '');
        this.brouillon = { ...this.brouillon, [cle]: value };
        this.synchroniser();
        this.annonceTarget.textContent = `${avatar().libelle(cle)} : ${avatar().libelle(cle, value)}`;
    }

    construirePanneaux() {
        const { CATALOGUE, valeurs, libelle } = avatar();
        this.ongletTargets.forEach((onglet) => {
            const panneau = document.createElement('div');
            panneau.className = 'portail-createur-panneau';
            panneau.id = onglet.getAttribute('aria-controls');
            panneau.setAttribute('role', 'tabpanel');
            panneau.setAttribute('aria-labelledby', onglet.id);
            panneau.hidden = onglet.getAttribute('aria-selected') !== 'true';
            onglet.dataset.reglages.split(' ').forEach((cle) => {
                const couleur = Object.hasOwn(CATALOGUE.couleurs, cle);
                const groupe = document.createElement('fieldset');
                groupe.className = 'portail-createur-groupe';
                const titre = document.createElement('legend');
                titre.textContent = libelle(cle);
                const grille = document.createElement('div');
                grille.className = `portail-createur-grille${couleur ? ' portail-createur-grille--couleurs' : ''}`;
                valeurs(cle).forEach((valeur) => {
                    const choix = document.createElement('label');
                    choix.className = couleur ? 'portail-createur-pastille' : 'portail-createur-vignette';
                    const radio = document.createElement('input');
                    radio.type = 'radio';
                    radio.name = `avatar-${cle}`;
                    radio.value = valeur;
                    radio.dataset.action = 'portail--avatar#choisir';
                    const dessin = document.createElement('span');
                    dessin.className = 'portail-createur-dessin-choix';
                    const nom = document.createElement('span');
                    nom.textContent = libelle(cle, valeur);
                    if (couleur) {
                        dessin.style.setProperty('--pastille', CATALOGUE.couleurs[cle][valeur][1]);
                        nom.className = 'sr-only';
                    } else {
                        nom.className = 'portail-createur-legende';
                    }
                    choix.append(radio, dessin, nom);
                    grille.append(choix);
                });
                groupe.append(titre, grille);
                panneau.append(groupe);
            });
            this.panneauxTarget.append(panneau);
        });
    }

    /** Aperçu, boutons cochés et vignettes des formes redessinées avec les autres réglages du moment. */
    synchroniser() {
        const { dessinerAvatar } = avatar();
        this.apercuTarget.innerHTML = dessinerAvatar(this.brouillon, { nom: this.pseudo || undefined });
        this.panneauxTarget.querySelectorAll('input[type=radio]').forEach((radio) => {
            const cle = radio.name.replace('avatar-', '');
            radio.checked = this.brouillon[cle] === radio.value;
            const vignette = radio.closest('.portail-createur-vignette');
            if (vignette) {
                radio.nextElementSibling.innerHTML = dessinerAvatar({ ...this.brouillon, [cle]: radio.value }, { taille: 64 });
            }
        });
    }

    choisirOnglet(event) {
        this.selectionnerOnglet(event.currentTarget);
    }

    selectionnerOnglet(choisi, focus = false) {
        this.ongletTargets.forEach((onglet) => {
            const actif = onglet === choisi;
            onglet.setAttribute('aria-selected', String(actif));
            onglet.tabIndex = actif ? 0 : -1;
            const panneau = document.getElementById(onglet.getAttribute('aria-controls'));
            if (panneau) panneau.hidden = !actif;
        });
        if (focus) choisi.focus();
        choisi.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        this.panneauxTarget.scrollTop = 0;
    }

    /** Flèches, Début et Fin entre les onglets (motif ARIA des onglets). */
    clavierOnglets(event) {
        const onglets = this.ongletTargets;
        const i = onglets.indexOf(event.target);
        if (i < 0) return;
        const cible = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: onglets.length - 1 }[event.key];
        if (cible === undefined) return;
        event.preventDefault();
        this.selectionnerOnglet(onglets[(cible + onglets.length) % onglets.length], true);
    }
}
