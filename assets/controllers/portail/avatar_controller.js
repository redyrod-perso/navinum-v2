import { Controller } from '@hotwired/stimulus';
import { api } from '../../portail/navinum.js';

/*
 * Avatar du joueur dans « Mon profil » (#404, partie 2) : l'avatar en grand, « Au hasard », les modèles de départ et le
 * créateur (<dialog> : aperçu, onglets, grilles de boutons radio). Le dessin est celui de la librairie
 * (`NavinumAPI.avatar.dessinerAvatar`), le même que dans les jeux. « Valider » met à jour la carte seulement :
 * l'enregistrement passe par le bouton « Enregistrer » du profil (contrôleur portail--profil, qui lit `modifies`).
 * Tant que le joueur n'a rien personnalisé, l'ancien avatar de la galerie reste affiché.
 *
 * « À partir d'une photo » (#405) : caméra frontale (ou photo choisie) cadrée sur l'ovale de `NavinumAPI.avatar.CADRAGE`,
 * couleurs mesurées sur l'appareil, puis, avec le consentement et si le joueur a 15 ans ou plus, analyse par le serveur
 * (`api.portail.analyserPortrait`) ; sinon mode « couleurs seulement », sans aucun envoi. La photo n'est gardée nulle
 * part : la caméra est coupée et l'image effacée dès qu'on quitte l'étape.
 */
const avatar = () => window.NavinumAPI.avatar;

/** Côté du portrait cadré, mesuré et envoyé (px) */
const COTE = 512;

/** Mêmes réglages, comparés réglage par réglage (l'ordre des clés ne compte pas) */
const memes = (a, b) => Boolean(a && b) && a.v === b.v && avatar().REGLAGES.every((cle) => a[cle] === b[cle]);

export default class extends Controller {
    static targets = ['carte', 'modeles', 'note', 'createur', 'apercu', 'annonce', 'onglet', 'panneaux', 'bouton', 'corps', 'photo', 'video', 'ovale',
        'cameraMessage', 'declencheur', 'toile', 'accordTitre', 'accordTexte', 'envoyer', 'couleursSeules', 'propose', 'resultatTexte'];

    connect() {
        this.reglages = null;
        this.ancien = null;
        this.pseudo = '';
        this.modifies = undefined;
        this.dessinerModeles();
        this.afficherCarte();
        this.dessinerOvale();
    }

    disconnect() {
        this.arreterCamera();
    }

    /** Profil chargé (appelé par portail--profil) : réglages enregistrés, ancien avatar, pseudo. */
    initialiser({ avatarReglages = null, avatar: ancien = null, pseudo = '', dateNaissance = null } = {}) {
        this.ageConnu = Boolean(dateNaissance);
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
        this.modelesTarget.querySelectorAll('button').forEach((bouton) => {
            bouton.setAttribute('aria-pressed', String(memes(avatar().CATALOGUE.modeles[bouton.value], this.reglages)));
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
        this.quitterPhoto();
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
        this.quitterPhoto();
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

    // ------------------------------------------------------------------ avatar d'après une photo (#405)

    /** Ovale de cadrage et voile autour, aux positions de `CADRAGE` (celles où la couleur est mesurée). */
    dessinerOvale() {
        const { cx, cy, rx, ry } = avatar().CADRAGE.ovale;
        const [x, y, a, b] = [cx * 100, cy * 100, rx * 100, ry * 100];
        this.ovaleTarget.querySelector('path').setAttribute('d',
            `M0 0H100V100H0Z M${x - a} ${y} a${a} ${b} 0 1 0 ${2 * a} 0 a${a} ${b} 0 1 0 ${-2 * a} 0Z`);
        const ellipse = this.ovaleTarget.querySelector('ellipse');
        Object.entries({ cx: x, cy: y, rx: a, ry: b }).forEach(([nom, valeur]) => ellipse.setAttribute(nom, valeur));
    }

    /** « À partir d'une photo » : mode complet (analyse) ou « couleurs seulement », âge demandé s'il n'est pas connu. */
    async ouvrirPhoto() {
        const session = this.nouvelleSessionPhoto();
        this.corpsTarget.hidden = true;
        this.photoTarget.hidden = false;
        this.etape('attente');
        const { disponible, autorise } = await api.portail.analysePortrait();
        // Écran quitté (ou fermé puis rouvert) pendant l'attente : réponse périmée
        if (session !== this.sessionPhoto) return;
        this.analyse = disponible && autorise !== false;
        this.raisonCouleurs = !disponible
            ? 'La composition à partir d\'une photo n\'est pas disponible ici\u00a0: seules les couleurs de ta peau et de tes cheveux sont mesurées, sur cet appareil. Rien n\'est envoyé.'
            : 'Avant 15\u00a0ans, ta photo n\'est pas envoyée\u00a0: seules les couleurs de ta peau et de tes cheveux sont mesurées, sur cet appareil.';
        if (this.analyse && !this.ageConnu && this.quinzeAns === undefined) return this.etape('age');
        if (this.quinzeAns === false) this.analyse = false;
        this.ouvrirCamera();
    }

    repondreAge(event) {
        this.quinzeAns = event.currentTarget.dataset.quinze === 'oui';
        if (!this.quinzeAns) this.analyse = false;
        this.ouvrirCamera();
    }

    /** Retour au créateur : caméra coupée, photo effacée. */
    fermerPhoto() {
        this.quitterPhoto();
        this.synchroniser();
    }

    /**
     * Session de l'écran photo : changée à chaque ouverture et à chaque sortie. Une réponse attendue (état du service,
     * décodage d'une photo, analyse) qui arrive dans une autre session est jetée, sans rien dessiner ni afficher.
     */
    nouvelleSessionPhoto() {
        this.sessionPhoto = (this.sessionPhoto || 0) + 1;
        return this.sessionPhoto;
    }

    quitterPhoto() {
        this.nouvelleSessionPhoto();
        this.arreterCamera();
        this.effacerPhoto();
        this.photoTarget.hidden = true;
        this.corpsTarget.hidden = false;
    }

    etape(nom) {
        this.etapeCourante = nom;
        this.photoTarget.querySelectorAll('[data-etape]').forEach((section) => { section.hidden = section.dataset.etape !== nom; });
        const titre = this.photoTarget.querySelector(`[data-etape="${nom}"] h3`);
        if (titre) {
            titre.tabIndex = -1;
            titre.focus({ preventScroll: true });
        }
    }

    async ouvrirCamera() {
        this.arreterCamera();
        this.effacerPhoto();
        this.etape('camera');
        const demande = (this.demandeCamera = (this.demandeCamera || 0) + 1);
        this.declencheurTarget.hidden = true;
        this.cameraMessageTarget.textContent = '';
        if (!navigator.mediaDevices?.getUserMedia) {
            this.cameraMessageTarget.textContent = 'Pas de caméra sur cet appareil\u00a0: choisis une photo.';
            return;
        }
        let flux;
        try {
            flux = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 1280 } }, audio: false });
        } catch {
            if (demande === this.demandeCamera) this.cameraMessageTarget.textContent = 'La caméra n\'est pas accessible\u00a0: autorise-la dans ton navigateur, ou choisis une photo.';
            return;
        }
        // Accordée trop tard (photo choisie entre-temps, étape quittée, autre demande) : coupée aussitôt
        if (demande !== this.demandeCamera || this.photoTarget.hidden || this.etapeCourante !== 'camera') {
            flux.getTracks().forEach((piste) => piste.stop());
            return;
        }
        this.flux = flux;
        this.videoTarget.srcObject = flux;
        await this.videoTarget.play().catch(() => {});
        if (demande === this.demandeCamera) this.declencheurTarget.hidden = false;
    }

    arreterCamera() {
        this.demandeCamera = (this.demandeCamera || 0) + 1;
        this.flux?.getTracks().forEach((piste) => piste.stop());
        this.flux = null;
        if (this.hasVideoTarget) this.videoTarget.srcObject = null;
    }

    /** Image effacée : rien ne reste dans la page (toile vidée, références lâchées). */
    effacerPhoto() {
        this.couleursMesurees = null;
        if (this.hasToileTarget) {
            this.toileTarget.width = 0;
            this.toileTarget.height = 0;
        }
    }

    prendrePhoto() {
        const video = this.videoTarget;
        if (!video.videoWidth) return;
        this.cadrer(video, video.videoWidth, video.videoHeight, true);
        this.arreterCamera();
    }

    async choisirFichier(event) {
        const fichier = event.target.files?.[0];
        event.target.value = '';
        if (!fichier) return;
        const session = this.sessionPhoto;
        let image;
        try {
            image = await createImageBitmap(fichier);
        } catch {
            if (session === this.sessionPhoto) this.cameraMessageTarget.textContent = 'Cette image ne peut pas être lue\u00a0: choisis une photo (JPEG, PNG, WebP…).';
            return;
        }
        // Créateur fermé, « Retour » ou autre étape pendant le décodage : la photo n'est ni dessinée ni mesurée
        if (session !== this.sessionPhoto || this.etapeCourante !== 'camera') {
            image.close?.();
            return;
        }
        this.arreterCamera();
        this.cadrer(image, image.width, image.height, false);
        image.close?.();
    }

    /**
     * Carré central de l'image (ce que montre le cadre), réduit à 512 px : les métadonnées (EXIF, lieu) disparaissent
     * avec le redessin. Couleurs mesurées aussitôt, puis l'étape du consentement.
     */
    cadrer(source, largeur, hauteur, miroir) {
        const cote = Math.min(largeur, hauteur);
        const toile = this.toileTarget;
        toile.width = COTE;
        toile.height = COTE;
        const contexte = toile.getContext('2d', { willReadFrequently: true });
        contexte.save();
        // Caméra frontale affichée en miroir : la photo est cadrée comme le joueur l'a vue
        if (miroir) {
            contexte.translate(COTE, 0);
            contexte.scale(-1, 1);
        }
        contexte.drawImage(source, (largeur - cote) / 2, (hauteur - cote) / 2, cote, cote, 0, 0, COTE, COTE);
        contexte.restore();
        const { data } = contexte.getImageData(0, 0, COTE, COTE);
        this.couleursMesurees = avatar().mesurerCouleurs(data, COTE, COTE);

        this.accordTitreTarget.textContent = this.analyse ? 'Composer ton avatar avec cette photo\u202f?' : 'Mesurer les couleurs de cette photo\u202f?';
        this.accordTexteTarget.textContent = this.analyse
            ? 'Ta photo sert seulement à choisir ton avatar, puis elle est effacée. Elle est envoyée une fois au service d\'analyse de Navinum et n\'est gardée nulle part. Avec «\u00a0Couleurs seulement\u00a0», rien n\'est envoyé.'
            : this.raisonCouleurs;
        this.envoyerTarget.hidden = !this.analyse;
        this.couleursSeulesTarget.textContent = this.analyse ? 'Couleurs seulement' : 'Appliquer les couleurs';
        this.couleursSeulesTarget.classList.toggle('nv-bouton--principal', !this.analyse);
        this.etape('accord');
    }

    /** Compose l'avatar : couleurs mesurées, et formes du serveur si le joueur a accepté l'envoi. */
    async composer(event) {
        const session = this.sessionPhoto;
        const envoi = event.currentTarget.dataset.envoi === 'oui' && this.analyse;
        const couleurs = this.couleursMesurees || {};
        let proposition;
        let message = envoi ? 'Coupe, accessoire et couleurs choisis d\'après ta photo.' : 'Couleurs de ta peau et de tes cheveux appliquées. Rien n\'a été envoyé.';
        if (envoi) {
            const image = this.toileTarget.toDataURL('image/jpeg', 0.85);
            this.effacerPhoto();
            this.etape('attente');
            try {
                proposition = await api.portail.analyserPortrait(image, { consentement: true });
            } catch (error) {
                const raison = window.NavinumAPI.erreurs.decrire(error).message.trim();
                message = `${raison}${/[.!?…]$/.test(raison) ? '' : '.'} Seules les couleurs ont été appliquées.`;
            }
        }
        // Réponse d'une session quittée : la sortie a déjà effacé sa photo ; ne pas toucher à celle de la session en cours
        if (session !== this.sessionPhoto) return;
        this.effacerPhoto();
        this.couleursMesurees = null;
        this.propose = avatar().reglagesDepuisPhoto(this.brouillon, { couleurs, proposition });
        if (!couleurs.peau && !couleurs.cheveux && !proposition) {
            message = 'Les couleurs n\'ont pas pu être mesurées\u00a0: essaie avec plus de lumière, le visage bien dans l\'ovale.';
        }
        this.proposeTarget.innerHTML = avatar().dessinerAvatar(this.propose, { nom: this.pseudo || undefined });
        this.resultatTexteTarget.textContent = message;
        this.etape('resultat');
    }

    reprendrePhoto() {
        this.ouvrirCamera();
    }

    /** « Garder » : l'avatar proposé devient celui de la carte (à enregistrer avec le profil). */
    garder() {
        this.brouillon = { ...this.propose };
        this.valider();
    }

    /** « Retoucher » : retour au créateur avec l'avatar proposé. */
    retoucher() {
        this.brouillon = { ...this.propose };
        this.fermerPhoto();
        this.annonceTarget.textContent = 'Avatar composé d\'après ta photo\u00a0: retouche-le à ton goût.';
    }
}
