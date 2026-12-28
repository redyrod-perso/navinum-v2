import { dessinerAvatar } from '../avatar/Avatar.js';

/**
 * Rendu DOM des coins Navinum (#427), sans framework : aucune logique ici (voir {@link Bandeau}).
 *
 * Éléments ajoutés à la fin de `<body>`, en surimpression (ils ne réservent aucune place au jeu) :
 * - le coin gauche (`.nv-coins--gauche`) : retour au portail (appui maintenu, anneau `--nv-maintien` de 0 à 1),
 *   « Terminer » (`.nv-coin--terminer`, écran du musée seulement) et plein écran ;
 * - le coin droit (`.nv-coins--droite`) : l'avatar (`.nv-coin--avatar`, pastille dorée `.nv-coin__pastille`) qui ouvre
 *   le panneau du profil (`.nv-profil`), et la célébration d'une nouvelle médaille (`.nv-celebration`), décorative ;
 * - la popin du profil (`dialog.nv-popin-profil`, #542) : la page `/profil/jeu` de Navinum dans un cadre
 *   (`.nv-popin-profil__cadre`) et un bouton Fermer (`.nv-popin-profil__fermer`) ;
 * - une région `aria-live="polite"` qui annonce les notifications.
 * Avec l'option `entete` (#704), les mêmes boutons sont rangés dans une barre (`header.nv-tete`) : accueil, retour, nom, « Terminer »,
 * plein écran (debout avec « Terminer », il est dans le panneau), XP, avatar ou « Se connecter ». `<body>` reçoit alors `nv-avec-entete`.
 *
 * `<body>` reçoit `nv-avec-coins`. Styles : composants `nv-coins`, `nv-profil` et `nv-popin-profil` du thème,
 * variables `--nv-*`.
 * Les coins tiennent compte des encoches (`env(safe-area-inset-*)`) ; le jeu garde libres les deux coins du haut
 * (`--nv-coins-taille` + `--nv-coins-marge`).
 */
export class VueCoins {
    /**
     * @param {Object} options
     * @param {Document} options.document
     * @param {boolean} [options.entete=false] - En-tête commun au lieu des deux coins (#704)
     * @param {function(): void} [options.accueil] - Accueil du portail (en-tête)
     * @param {function(): void} [options.retour] - Écran d'avant (en-tête)
     * @param {function(): void} [options.pasMoi] - « Ce n'est pas moi »
     * @param {function(): void} [options.terminer] - « Terminer », sur un écran du musée (#5)
     * @param {function(): void} [options.portail] - Bouton « retour au portail » maintenu jusqu'au bout
     * @param {function(): void} [options.indicePortail] - Appui trop bref (« Maintiens… »)
     * @param {number} [options.dureeMaintien=1500] - Durée d'appui pour revenir au portail, en ms
     * @param {function(): void} [options.pleinEcran] - Bouton plein écran
     * @param {function(boolean=): void} [options.panneau] - Ouvre ou ferme le panneau du profil (sans argument : bascule)
     * @param {function(boolean): void} [options.profil] - Ouvre ou ferme la popin du profil (#542)
     * @param {function(('pseudo'|'connexion'|'creer')): void} [options.compte] - « Choisir un pseudo », « Se connecter », « Créer un compte » (#677)
     */
    constructor({ document: doc, pasMoi, terminer, portail, indicePortail, dureeMaintien = 1500, pleinEcran, panneau, profil, compte, entete = false, accueil, retour }) {
        this.doc = doc && doc.body ? doc : null;
        if (!this.doc) return;
        const creer = (balise, classe, parent) => {
            const el = this.doc.createElement(balise);
            if (classe) el.className = classe;
            if (parent) parent.appendChild(el);
            return el;
        };

        // --- Coin gauche : portail et plein écran
        this.gauche = creer('nav', 'nv nv-coins nv-coins--gauche');
        this.gauche.setAttribute('aria-label', 'Navinum');
        this.portail = creer('button', 'nv-coin nv-coin--portail', this.gauche);
        this.portail.type = 'button';
        this.portail.setAttribute('aria-label', 'Retour à l’accueil : maintenir le bouton appuyé');
        this.portail.title = 'Maintiens pour revenir à l’accueil';
        this.portail.innerHTML = '<svg class="nv-coin__anneau" viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="20"></circle></svg>'
            + '<svg class="nv-coin__icone" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 11.5 12 4l8 7.5M6.5 9.5V20h4.5v-5.5h2V20h4.5V9.5"></path></svg>';
        this.maintien = { bouton: null, minuteur: null, image: null };
        this.entete = entete;
        this.confirmer = true;
        this.quitterAuMaintien(this.portail, dureeMaintien, entete ? accueil : portail, indicePortail);
        if (entete) {
            this.portail.querySelector('.nv-coin__icone').remove();
            const logo = creer('img', 'nv-coin__logo', this.portail);
            logo.alt = '';
            this.logo = logo;
            this.retour = creer('button', 'nv-coin nv-coin--retour', this.gauche);
            this.retour.type = 'button';
            this.retour.innerHTML = '<svg class="nv-coin__anneau" viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="20"></circle></svg>'
                + '<svg class="nv-coin__icone" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"></path></svg>';
            this.quitterAuMaintien(this.retour, dureeMaintien, retour, indicePortail);
        }

        // Écran du musée (#5) : icône, avec son texte quand la page est assez large. Sur une page étroite, elle prend la place
        // du plein écran : les jeux ne réservent que deux coins à gauche
        this.terminer = creer('button', 'nv-coin nv-coin--terminer', this.gauche);
        this.terminer.type = 'button';
        this.terminer.title = 'Terminer';
        this.terminer.innerHTML = '<svg class="nv-coin__icone" viewBox="0 0 24 24" aria-hidden="true"><path d="M10 4H5v16h5M14 8l4 4-4 4M9 12h9"></path></svg><span class="nv-coin__texte">Terminer</span>';
        this.terminer.hidden = true;
        this.terminer.addEventListener('click', () => { if (terminer) terminer(); });

        // Plein écran (#197) : masqué si l'appareil ne le permet pas (iPhone)
        this.pleinEcran = creer('button', 'nv-coin nv-coin--plein-ecran', this.gauche);
        this.pleinEcran.type = 'button';
        this.pleinEcran.innerHTML = '<svg class="nv-coin__icone" viewBox="0 0 24 24" aria-hidden="true"><path class="nv-coin__entrer" d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"></path>'
            + '<path class="nv-coin__sortir" d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"></path></svg>';
        this.pleinEcran.addEventListener('click', () => { if (pleinEcran) pleinEcran(); });

        // --- Coin droit : avatar et panneau du profil
        this.droite = creer('div', 'nv nv-coins nv-coins--droite');
        if (entete) {
            this.droite.append(this.terminer, this.pleinEcran);
            this.xpTete = creer('span', 'nv-badge nv-badge--xp nv-tete__xp', this.droite);
            this.xpTete.setAttribute('aria-hidden', 'true'); // déjà dans le nom du bouton du profil
            this.connexion = creer('button', 'nv-tete__connexion', this.droite);
            this.connexion.type = 'button';
            this.connexion.textContent = 'Se connecter';
            this.connexion.setAttribute('aria-haspopup', 'dialog');
            this.connexion.setAttribute('aria-controls', 'nv-profil');
            this.connexion.addEventListener('click', () => { if (panneau) panneau(); });
        }
        this.avatar = creer('button', 'nv-coin nv-coin--avatar', this.droite);
        this.avatar.type = 'button';
        this.avatar.setAttribute('aria-haspopup', 'dialog');
        this.avatar.setAttribute('aria-controls', 'nv-profil');
        this.avatarDessin = creer('span', 'nv-coin__avatar', this.avatar);
        this.avatarDessin.setAttribute('aria-hidden', 'true');
        this.pastille = creer('span', 'nv-coin__pastille', this.avatar);
        this.pastille.setAttribute('aria-hidden', 'true');
        this.avatar.addEventListener('click', () => { if (panneau) panneau(); });

        this.panneau = creer('div', 'nv-profil', this.droite);
        this.panneau.id = 'nv-profil';
        this.panneau.setAttribute('role', 'dialog');
        this.panneau.setAttribute('aria-label', 'Mon profil');
        this.panneau.hidden = true;
        const identite = creer('div', 'nv-profil__entete', this.panneau);
        this.nom = creer('strong', 'nv-profil__nom', identite);
        this.xp = creer('span', 'nv-badge nv-badge--xp nv-profil__xp', identite);
        this.resume = creer('p', 'nv-profil__resume', this.panneau);
        this.liste = creer('ul', 'nv-profil__notifications', this.panneau);
        this.liste.setAttribute('aria-label', 'Dernières nouvelles');
        this.vide = creer('p', 'nv-profil__vide', this.panneau);
        this.vide.textContent = 'Rien de neuf pour l’instant.';
        // Sans joueur ou invité (#677) : toujours de quoi garder sa progression
        this.conseil = creer('p', 'nv-profil__conseil', this.panneau);
        const action = (nom, texte, parent, classe = '') => {
            const bouton = creer('button', `nv-profil__action${classe}`, parent);
            bouton.type = 'button';
            bouton.textContent = texte;
            bouton.addEventListener('click', () => { if (compte) compte(nom); });
            return bouton;
        };
        this.boutonPseudo = action('pseudo', 'Choisir un pseudo', this.panneau, ' nv-profil__action--principale');
        const actions = creer('div', 'nv-profil__actions', this.panneau); // côte à côte : tout tient sur un téléphone couché
        this.boutonCreer = action('creer', 'Créer un compte', actions);
        this.lien = creer('a', 'nv-profil__lien', actions);
        this.lien.textContent = 'Mon profil';
        this.lien.target = '_top';
        // Le profil s'ouvre dans une popin au-dessus du jeu (#542) ; Ctrl/Cmd/Maj + clic : la page du portail à part
        this.lien.addEventListener('click', (e) => {
            if (!profil || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button > 0) return;
            e.preventDefault();
            profil(true);
        });
        this.boutonConnexion = action('connexion', 'Se connecter', actions);
        if (entete) { // debout avec « Terminer » : pas de place dans la barre (le thème montre l'un ou l'autre)
            this.pleinEcranMenu = creer('button', 'nv-profil__action nv-profil__plein-ecran', this.panneau);
            this.pleinEcranMenu.type = 'button';
            this.pleinEcranMenu.addEventListener('click', () => { if (pleinEcran) pleinEcran(); if (panneau) panneau(false); });
        }
        const pied = creer('div', 'nv-profil__pied', this.panneau);
        this.boutonPasMoi = creer('button', 'nv-profil__pas-moi', pied);
        this.boutonPasMoi.type = 'button';
        this.boutonPasMoi.textContent = 'Ce n’est pas moi';
        this.boutonPasMoi.title = 'Se déconnecter pour laisser la place au joueur suivant';
        this.boutonPasMoi.addEventListener('click', () => { if (pasMoi) pasMoi(); });
        // Crédits du jeu (#614) : nouvel onglet, pour ne pas quitter la partie
        this.credits = creer('a', 'nv-profil__credits', pied);
        this.credits.textContent = 'Crédits';
        this.credits.target = '_blank';
        this.credits.rel = 'noopener';
        this.credits.title = 'Auteurs et licences des images (nouvel onglet)';
        // Fermeture : Échap, ou un toucher ailleurs
        this.fermerDehors = (e) => { if (!this.panneau.hidden && !this.droite.contains(e.target) && panneau) panneau(false); };
        this.fermerEchap = (e) => { if (e.key === 'Escape' && !this.panneau.hidden && panneau) { panneau(false); this.boutonProfil().focus(); } };
        this.doc.addEventListener('pointerdown', this.fermerDehors);
        this.doc.addEventListener('keydown', this.fermerEchap);

        // Célébration d'une nouvelle médaille, sous l'avatar
        this.celebration = creer('div', 'nv-celebration', this.droite);
        this.celebration.setAttribute('aria-hidden', 'true');
        this.celebration.hidden = true;
        const medaille = creer('span', 'nv-celebration__medaille', this.celebration);
        this.celebrationImage = creer('img', null, medaille);
        this.celebrationImage.alt = '';
        this.celebrationIcone = creer('span', 'nv-celebration__icone', medaille);
        this.celebrationIcone.textContent = '🏅';
        const texte = creer('span', 'nv-celebration__texte', this.celebration);
        creer('span', 'nv-celebration__titre', texte).textContent = 'Nouvelle médaille !';
        this.celebrationLibelle = creer('strong', 'nv-celebration__libelle', texte);

        // Popin du profil (#542) : la page /profil/jeu de Navinum dans un cadre, bouton Fermer ; Échap la ferme aussi
        this.popin = creer('dialog', 'nv nv-popin-profil');
        this.popin.setAttribute('aria-label', 'Mon profil');
        this.fermerPopin = creer('button', 'nv-popin-profil__fermer', this.popin);
        this.fermerPopin.type = 'button';
        this.fermerPopin.setAttribute('aria-label', 'Fermer le profil et revenir au jeu');
        this.fermerPopin.title = 'Fermer';
        this.fermerPopin.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"></path></svg>';
        this.fermerPopin.addEventListener('click', () => { if (profil) profil(false); });
        this.cadre = creer('iframe', 'nv-popin-profil__cadre', this.popin);
        this.cadre.title = 'Mon profil';
        this.popin.addEventListener('cancel', (e) => { e.preventDefault(); if (profil) profil(false); });
        this.popin.addEventListener('close', () => { if (this.popinOuverte && profil) profil(false); });
        this.popinOuverte = false;

        this.annonce = creer('p', 'nv-lecteur');
        this.annonce.setAttribute('aria-live', 'polite');
        this.annonce.setAttribute('role', 'status');

        const body = this.doc.body;
        if (entete) {
            this.tete = creer('header', 'nv nv-tete');
            this.nomTete = creer('span', 'nv-tete__nom');
            this.tete.append(this.gauche, this.nomTete, this.droite);
            body.classList.add('nv-avec-entete');
        }
        this.elements = [...(this.tete ? [this.tete] : [this.gauche, this.droite]), this.popin, this.annonce];
        this.elements.forEach(el => body.appendChild(el));
        body.classList.add('nv-avec-coins');
        this.cles = { avatar: null, notifications: null, annonce: null, celebration: '' };
    }

    /** @param {EtatBandeau} etat */
    rendre(etat) {
        if (!this.doc) return;
        this.portail.hidden = etat.portail === false;
        this.portail.disabled = Boolean(etat.depart);
        this.pleinEcran.hidden = !etat.pleinEcranPossible;
        this.pleinEcran.setAttribute('aria-pressed', String(Boolean(etat.pleinEcranActif)));
        this.pleinEcran.setAttribute('aria-label', etat.pleinEcranActif ? 'Quitter le plein écran' : 'Plein écran');
        this.pleinEcran.title = etat.pleinEcranActif ? 'Quitter le plein écran' : 'Plein écran';
        this.pleinEcran.classList.toggle('nv-coin--actif', Boolean(etat.pleinEcranActif));

        if (this.entete) this.rendreEntete(etat);

        const pseudo = etat.pseudo || 'Visiteur';
        const cleAvatar = `${pseudo}|${JSON.stringify(etat.avatar || null)}`;
        if (this.cles.avatar !== cleAvatar) {
            this.cles.avatar = cleAvatar;
            if (etat.avatar) {
                this.avatarDessin.innerHTML = dessinerAvatar(etat.avatar); // décoratif : le nom est sur le bouton
                this.avatarDessin.classList.remove('nv-coin__avatar--initiale');
            } else {
                this.avatarDessin.textContent = pseudo.charAt(0).toUpperCase();
                this.avatarDessin.classList.add('nv-coin__avatar--initiale');
            }
        }
        const xp = `${etat.totalXp ?? 0} XP`;
        this.avatar.setAttribute('aria-label', `Mon profil : ${pseudo}, ${xp}${etat.nouveau ? ', du nouveau' : ''}`);
        this.avatar.setAttribute('aria-expanded', String(Boolean(etat.panneauOuvert)));
        this.pastille.hidden = !etat.nouveau;
        this.panneau.hidden = !etat.panneauOuvert;
        this.terminer.hidden = !etat.terminer;

        this.nom.textContent = pseudo;
        this.xp.textContent = xp;
        this.xp.title = etat.xp.map(x => `${x.typologie} : ${x.points} XP`).join('\n');
        const medailles = `${etat.medailles} médaille${etat.medailles > 1 ? 's' : ''}`;
        this.resume.textContent = etat.niveau ? `${medailles} · niveau ${etat.niveau}` : medailles;
        const cleNotifications = etat.notifications.map(n => n.id).join(',');
        if (this.cles.notifications !== cleNotifications) {
            this.cles.notifications = cleNotifications;
            this.liste.textContent = '';
            etat.notifications.forEach(n => {
                const li = this.doc.createElement('li');
                li.className = `nv-profil__notification nv-profil__notification--${n.type || 'info'}`;
                if (n.icone) {
                    const icone = this.doc.createElement('span');
                    icone.className = 'nv-profil__icone';
                    icone.setAttribute('aria-hidden', 'true');
                    icone.textContent = n.icone;
                    li.appendChild(icone);
                }
                li.appendChild(this.doc.createTextNode(n.texte));
                this.liste.appendChild(li);
            });
        }
        this.liste.hidden = etat.notifications.length === 0;
        this.vide.hidden = etat.notifications.length > 0 || etat.seConnecter || etat.creerCompte;
        this.resume.hidden = Boolean(etat.seConnecter) && !etat.pseudo;
        this.lien.href = etat.urlProfil || '/profil';
        this.lien.hidden = !etat.pseudo || etat.urlProfil === null;
        this.boutonPseudo.hidden = !etat.choisirPseudo;
        this.boutonConnexion.hidden = !etat.seConnecter;
        this.boutonCreer.hidden = !etat.creerCompte;
        this.boutonCreer.classList.toggle('nv-profil__action--principale', Boolean(etat.creerCompte && etat.pseudo)); // invité (#688)
        this.conseil.hidden = !etat.seConnecter && !etat.creerCompte;
        this.conseil.textContent = etat.pseudo
            ? 'Garde tes points et tes médailles : crée un compte, ou connecte-toi.'
            : `${etat.choisirPseudo ? 'Choisis un pseudo ou connecte-toi' : 'Connecte-toi'} pour garder ta progression.`;
        this.boutonPasMoi.hidden = !etat.pseudo || etat.pasMoi === false;
        this.boutonPasMoi.disabled = Boolean(etat.deconnexion);
        this.credits.hidden = !etat.urlCredits;
        if (etat.urlCredits) this.credits.href = etat.urlCredits; else this.credits.removeAttribute('href');

        if (etat.annonce && this.cles.annonce !== etat.annonce.id) {
            this.cles.annonce = etat.annonce.id;
            this.annonce.textContent = etat.annonce.texte;
        }
        if (etat.animer.length) this.relancer(this.avatar, 'nv-pop');
        if (etat.gains && etat.gains.xp > 0) this.envoler(this.avatar, `+${etat.gains.xp} XP`);
        this.rendreCelebration(etat.celebration);
        this.rendrePopin(Boolean(etat.profilOuvert), etat.urlProfilJeu);
    }

    /** Bouton qui ouvre le panneau : l'avatar, ou « Se connecter » dans l'en-tête sans joueur. @private */
    boutonProfil() {
        return this.connexion && !this.connexion.hidden ? this.connexion : this.avatar;
    }

    /** Ce qui n'existe que dans l'en-tête commun (#704). @private */
    rendreEntete(etat) {
        const confirmer = etat.confirmer !== false;
        if (this.confirmer && !confirmer) this.arreterMaintien();
        this.confirmer = confirmer;
        const suite = confirmer ? ' : maintenir le bouton appuyé' : '';
        this.portail.setAttribute('aria-label', `Accueil${suite}`);
        this.portail.title = confirmer ? 'Maintiens pour revenir à l’accueil' : 'Accueil';
        this.retour.setAttribute('aria-label', `Retour${suite}`);
        this.retour.title = confirmer ? 'Maintiens pour revenir en arrière' : 'Retour';
        this.retour.hidden = this.portail.hidden;
        this.retour.disabled = this.portail.disabled;
        if (etat.urlLogo && this.logo.getAttribute('src') !== etat.urlLogo) this.logo.src = etat.urlLogo;
        if (this.nomTete.textContent !== etat.nom) {
            this.nomTete.textContent = etat.nom || '';
            this.nomTete.title = etat.nom || '';
        }
        this.connexion.hidden = Boolean(etat.pseudo) || !etat.seConnecter;
        this.connexion.setAttribute('aria-expanded', String(Boolean(etat.panneauOuvert)));
        this.avatar.hidden = !this.connexion.hidden;
        this.xpTete.hidden = !etat.pseudo || typeof etat.totalXp !== 'number';
        this.xpTete.textContent = `${(etat.totalXp ?? 0).toLocaleString('fr-FR')} XP`;
        this.pleinEcranMenu.hidden = !etat.pleinEcranPossible;
        this.pleinEcranMenu.textContent = etat.pleinEcranActif ? 'Quitter le plein écran' : 'Plein écran';
    }

    /**
     * Ouvre la popin du profil (page rechargée à chaque ouverture : profil à jour) ou la ferme (page déchargée).
     * @private
     */
    rendrePopin(ouverte, url) {
        if (ouverte === this.popinOuverte) return;
        this.popinOuverte = ouverte;
        if (ouverte) {
            this.cadre.src = url || '/profil/jeu';
            if (typeof this.popin.showModal === 'function') this.popin.showModal(); else this.popin.setAttribute('open', '');
            this.fermerPopin.focus();
            return;
        }
        if (typeof this.popin.close === 'function' && this.popin.open) this.popin.close(); else this.popin.removeAttribute('open');
        this.cadre.src = 'about:blank';
        this.boutonProfil().focus();
    }

    /** Fenêtre de la page du profil chargée dans la popin (seule source acceptée de ses messages), ou null. */
    fenetreProfil() {
        return this.cadre && this.popinOuverte ? this.cadre.contentWindow : null;
    }

    /**
     * Bouton qui quitte l'écran : appui maintenu `duree` ms tant qu'il faut confirmer, simple appui sinon (en-tête, hors partie).
     * @private
     */
    quitterAuMaintien(bouton, duree, action, tropBref) {
        let maintenu = false; // le clic qui suit un appui maintenu ne compte pas, même si l'écran a changé entre-temps
        const touche = (e) => e.key === 'Enter' || e.key === ' ';
        const commencer = (e) => {
            if (e.type === 'keydown' && !touche(e)) return;
            if (e.type === 'pointerdown' && e.button !== 0) return;
            if (e.repeat) { e.preventDefault(); return; }
            maintenu = this.confirmer;
            if (!maintenu) return;
            e.preventDefault();
            if (e.pointerId !== undefined && bouton.setPointerCapture) {
                try { bouton.setPointerCapture(e.pointerId); } catch (err) { /* pointeur déjà relâché */ }
            }
            this.commencerMaintien(bouton, duree, () => { if (action) action(); });
        };
        const arreter = (e) => {
            if (e.type === 'keyup' && !touche(e)) return;
            if (this.maintien.bouton === bouton && this.arreterMaintien() && tropBref) tropBref();
        };
        bouton.addEventListener('pointerdown', commencer);
        bouton.addEventListener('keydown', commencer);
        ['pointerup', 'pointerleave', 'pointercancel', 'keyup', 'blur'].forEach(t => bouton.addEventListener(t, arreter));
        bouton.addEventListener('click', (e) => {
            e.preventDefault();
            const compte = !maintenu && !this.confirmer;
            maintenu = false;
            if (compte && action) action();
        });
        bouton.addEventListener('contextmenu', (e) => e.preventDefault()); // appui long tactile : pas de menu
    }

    /**
     * Début d'un appui maintenu : l'anneau du bouton se remplit ; au bout de `duree` ms, `fin()` est appelé.
     * @private
     */
    commencerMaintien(bouton, duree, fin) {
        this.arreterMaintien();
        const vue = this.doc.defaultView;
        const maintenant = () => (vue.performance ? vue.performance.now() : Date.now());
        const debut = maintenant();
        this.maintien.bouton = bouton;
        bouton.classList.add('nv-coin--maintenu');
        const etape = () => {
            const p = Math.min(1, (maintenant() - debut) / duree);
            bouton.style.setProperty('--nv-maintien', String(p));
            this.maintien.image = p < 1 && vue.requestAnimationFrame ? vue.requestAnimationFrame(etape) : null;
        };
        etape();
        this.maintien.minuteur = setTimeout(() => {
            this.arreterMaintien();
            fin();
        }, duree);
    }

    /**
     * Fin de l'appui : l'anneau se vide.
     * @returns {boolean} true si un appui était en cours (donc trop bref)
     * @private
     */
    arreterMaintien() {
        const { bouton, minuteur, image } = this.maintien;
        if (minuteur) clearTimeout(minuteur);
        if (image && this.doc.defaultView.cancelAnimationFrame) this.doc.defaultView.cancelAnimationFrame(image);
        this.maintien = { bouton: null, minuteur: null, image: null };
        if (bouton) {
            bouton.classList.remove('nv-coin--maintenu');
            bouton.style.setProperty('--nv-maintien', '0');
        }
        return bouton !== null;
    }

    /** Animations réduites demandées par le visiteur ? @private */
    reduit() {
        const vue = this.doc.defaultView;
        return !vue || !vue.matchMedia || vue.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }

    /** @private */
    relancer(el, classe) {
        el.classList.remove(classe);
        void el.offsetWidth; // relance l'animation
        el.classList.add(classe);
    }

    /** « +N XP » qui s'envole de l'avatar (décoratif). @private */
    envoler(cible, texte) {
        if (this.reduit()) return;
        const gain = this.doc.createElement('span');
        gain.className = 'nv-gain';
        gain.setAttribute('aria-hidden', 'true');
        gain.textContent = texte;
        cible.appendChild(gain);
        const retirer = () => gain.remove();
        gain.addEventListener('animationend', retirer);
        setTimeout(retirer, 2000);
    }

    /** @private */
    rendreCelebration(medaille) {
        const cle = medaille ? `${medaille.libelle}|${medaille.image || ''}` : '';
        if (this.cles.celebration === cle) return;
        this.cles.celebration = cle;
        this.celebration.hidden = !medaille;
        if (!medaille) return;
        this.celebrationLibelle.textContent = medaille.libelle;
        if (medaille.image) this.celebrationImage.src = medaille.image; else this.celebrationImage.removeAttribute('src');
        this.celebrationImage.hidden = !medaille.image;
        this.celebrationIcone.hidden = Boolean(medaille.image);
        this.relancer(this.celebration, 'nv-celebration--entree');
    }

    /** Retire les coins de la page. */
    detruire() {
        if (!this.doc) return;
        this.arreterMaintien();
        this.doc.removeEventListener('pointerdown', this.fermerDehors);
        this.doc.removeEventListener('keydown', this.fermerEchap);
        this.popinOuverte = false;
        this.elements.forEach(el => el.remove());
        this.doc.body.classList.remove('nv-avec-coins', 'nv-avec-entete');
    }
}

export default VueCoins;
