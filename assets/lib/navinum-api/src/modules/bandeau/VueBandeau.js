/**
 * Rendu DOM du bandeau Navinum (#150), sans framework : aucune logique ici (voir {@link Bandeau}).
 *
 * Éléments ajoutés au début de `<body>` :
 * - le bandeau (`.nv-bandeau`, région nommée), fixe en haut, avec une languette (bouton) qui le replie vers la gauche ;
 * - la notification visible (`.nv-bandeau__notification`, hors du bandeau pour rester visible quand il est replié),
 *   doublée d'une région `aria-live="polite"` lue par les lecteurs d'écran ;
 * - la célébration d'une nouvelle médaille (`.nv-celebration`), sous le bandeau, décorative (l'annonce passe par la
 *   notification).
 * Animations : score et XP défilent jusqu'à leur nouvelle valeur, un « +N » (`.nv-gain`) s'envole ; immédiat si le
 * visiteur réduit les animations.
 * `<body>` reçoit `nv-avec-bandeau` (marge haute réservée, `--nv-bandeau-hauteur`), ou `nv-avec-bandeau--replie`.
 * Styles : composant `nv-bandeau` du thème (`/theme/navinum.css`), variables `--nv-*` uniquement.
 */
export class VueBandeau {
    /**
     * @param {Object} options
     * @param {Document} options.document
     * @param {function(): void} options.basculer - Appelé par la languette (replier / déplier)
     * @param {function(): void} [options.pasMoi] - Appelé par le bouton « Ce n'est pas moi »
     * @param {function(): void} [options.portail] - Appelé quand le bouton « retour au portail » a été maintenu
     * @param {function(): void} [options.indicePortail] - Appelé sur un appui trop bref (« Maintenez… »)
     * @param {number} [options.dureeMaintien=1500] - Durée d'appui pour confirmer le retour au portail, en ms
     * @param {function(): void} [options.pleinEcran] - Appelé par le bouton plein écran
     * @param {function(string): void} [options.action] - Appelé par un bouton d'action du jeu (son identifiant)
     * @param {function(boolean=): void} [options.menu] - Ouvre ou ferme le menu du joueur (sans argument : bascule)
     */
    constructor({ document: doc, basculer, pasMoi, portail, indicePortail, dureeMaintien = 1500, pleinEcran, action, menu }) {
        this.doc = doc && doc.body ? doc : null;
        if (!this.doc) return;
        const creer = (balise, classe, parent) => {
            const el = this.doc.createElement(balise);
            if (classe) el.className = classe;
            if (parent) parent.appendChild(el);
            return el;
        };

        this.racine = creer('div', 'nv nv-bandeau');
        this.racine.setAttribute('role', 'region');
        this.racine.setAttribute('aria-label', 'Bandeau Navinum : joueur, score et gains');
        const contenu = creer('div', 'nv-bandeau__contenu', this.racine);
        contenu.id = 'nv-bandeau-contenu';
        // Retour au portail : confirmé par un appui maintenu (anneau qui se remplit), pas par une boîte oui / non
        this.portail = creer('button', 'nv-bandeau__portail', contenu);
        this.portail.type = 'button';
        this.portail.setAttribute('aria-label', 'Retour au portail : maintenir le bouton appuyé');
        this.portail.title = 'Maintenez pour revenir au portail';
        this.portail.innerHTML = '<svg class="nv-bandeau__anneau" viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="16"></circle></svg>'
            + '<svg class="nv-bandeau__maison" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 11.5 12 4l8 7.5M6.5 9.5V20h4.5v-5.5h2V20h4.5V9.5"></path></svg>';
        this.maintien = { debut: null, minuteur: null, image: null };
        const commencer = (e) => {
            if (e.type === 'keydown' && ((e.key !== 'Enter' && e.key !== ' ') || e.repeat)) return;
            if (e.type === 'pointerdown' && e.button !== 0) return;
            e.preventDefault();
            if (e.pointerId !== undefined && this.portail.setPointerCapture) {
                try { this.portail.setPointerCapture(e.pointerId); } catch (err) { /* pointeur déjà relâché */ }
            }
            this.commencerMaintien(dureeMaintien, () => { if (portail) portail(); });
        };
        const arreter = (e) => {
            if (e && e.type === 'keyup' && e.key !== 'Enter' && e.key !== ' ') return;
            if (this.arreterMaintien() && indicePortail) indicePortail();
        };
        this.portail.addEventListener('pointerdown', commencer);
        this.portail.addEventListener('keydown', commencer);
        ['pointerup', 'pointerleave', 'pointercancel', 'keyup', 'blur'].forEach(t => this.portail.addEventListener(t, arreter));
        this.portail.addEventListener('click', (e) => e.preventDefault()); // un clic seul ne fait rien
        this.portail.addEventListener('contextmenu', (e) => e.preventDefault()); // appui long tactile : pas de menu

        // Plein écran (#197) : bascule, masqué si l'appareil ne le permet pas (iPhone)
        this.pleinEcran = creer('button', 'nv-bandeau__plein-ecran', contenu);
        this.pleinEcran.type = 'button';
        this.pleinEcran.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="nv-bandeau__entrer" d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"></path>'
            + '<path class="nv-bandeau__sortir" d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"></path></svg>';
        this.pleinEcran.addEventListener('click', () => { if (pleinEcran) pleinEcran(); });

        // Actions du jeu (#212) : son, pause… placées par l'interactif avec api.bandeau.actions()
        this.actions = creer('span', 'nv-bandeau__actions', contenu);
        this.actions.setAttribute('role', 'group');
        this.actions.setAttribute('aria-label', 'Actions du jeu');
        this.surAction = action;
        this.boutonsActions = new Map();

        // Joueur (#212) : son icône (initiale) et son pseudo ouvrent un menu, avec « Ce n'est pas moi »
        const zoneJoueur = creer('span', 'nv-bandeau__zone-joueur', contenu);
        this.boutonJoueur = creer('button', 'nv-bandeau__joueur-bouton', zoneJoueur);
        this.boutonJoueur.type = 'button';
        this.boutonJoueur.setAttribute('aria-haspopup', 'true');
        this.boutonJoueur.setAttribute('aria-controls', 'nv-bandeau-menu');
        this.initiale = creer('span', 'nv-bandeau__initiale', this.boutonJoueur);
        this.initiale.setAttribute('aria-hidden', 'true');
        this.pseudo = creer('span', 'nv-bandeau__joueur', this.boutonJoueur);
        this.boutonJoueur.addEventListener('click', () => { if (menu) menu(); });
        this.menu = creer('div', 'nv-bandeau__menu', zoneJoueur);
        this.menu.id = 'nv-bandeau-menu';
        this.menu.hidden = true;
        this.menuNom = creer('p', 'nv-bandeau__menu-nom', this.menu);
        // « Ce n'est pas moi » : joueur suivant sur un appareil partagé (borne, tablette de classe)
        this.pasMoi = creer('button', 'nv-bandeau__pas-moi', this.menu);
        this.pasMoi.type = 'button';
        this.pasMoi.textContent = 'Ce n\u2019est pas moi';
        this.pasMoi.title = 'Se déconnecter pour laisser la place au joueur suivant';
        this.pasMoi.addEventListener('click', () => { if (pasMoi) pasMoi(); });
        // Fermeture du menu : Échap, ou un toucher ailleurs
        this.fermerMenuDehors = (e) => { if (!this.menu.hidden && !zoneJoueur.contains(e.target) && menu) menu(false); };
        this.fermerMenuEchap = (e) => { if (e.key === 'Escape' && !this.menu.hidden && menu) { menu(false); this.boutonJoueur.focus(); } };
        this.doc.addEventListener('pointerdown', this.fermerMenuDehors);
        this.doc.addEventListener('keydown', this.fermerMenuEchap);

        const score = creer('span', 'nv-bandeau__stat', contenu);
        creer('span', 'nv-bandeau__libelle', score).textContent = 'Score ';
        this.score = creer('strong', null, score);
        this.blocScore = score;

        this.xp = creer('span', 'nv-badge nv-badge--xp', contenu);
        this.typologies = creer('span', 'nv-bandeau__typologies', contenu);

        const medailles = creer('span', 'nv-bandeau__stat', contenu);
        const icone = creer('span', null, medailles);
        icone.setAttribute('aria-hidden', 'true');
        icone.textContent = '🏅 ';
        this.medailles = creer('strong', null, medailles);
        creer('span', 'nv-lecteur', medailles).textContent = ' médailles';

        this.languette = creer('button', 'nv-bandeau__languette', this.racine);
        this.languette.type = 'button';
        this.languette.setAttribute('aria-controls', contenu.id);
        const fleche = creer('span', 'nv-bandeau__fleche', this.languette);
        fleche.setAttribute('aria-hidden', 'true');
        fleche.textContent = '‹';
        this.libelleLanguette = creer('span', 'nv-lecteur', this.languette);
        this.languette.addEventListener('click', () => basculer());

        // Célébration d'une nouvelle médaille
        this.celebration = creer('div', 'nv nv-celebration');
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
        this.celebrationDescription = creer('span', 'nv-celebration__description', texte);

        this.notification = creer('p', 'nv nv-bandeau__notification');
        this.notification.setAttribute('aria-hidden', 'true');
        this.notification.hidden = true;
        this.annonce = creer('p', 'nv-lecteur');
        this.annonce.setAttribute('aria-live', 'polite');
        this.annonce.setAttribute('role', 'status');

        const body = this.doc.body;
        body.insertBefore(this.annonce, body.firstChild);
        body.insertBefore(this.celebration, body.firstChild);
        body.insertBefore(this.notification, body.firstChild);
        this.affiche = { score: null, xp: null };
        this.defilements = new Map();
        body.insertBefore(this.racine, body.firstChild);
    }

    /** @param {EtatBandeau} etat */
    rendre(etat) {
        if (!this.doc) return;
        const body = this.doc.body;
        body.classList.toggle('nv-avec-bandeau', !etat.replie);
        body.classList.toggle('nv-avec-bandeau--replie', etat.replie);
        this.racine.classList.toggle('nv-bandeau--replie', etat.replie);
        this.languette.setAttribute('aria-expanded', String(!etat.replie));
        this.libelleLanguette.textContent = etat.replie ? 'Déplier le bandeau Navinum' : 'Replier le bandeau Navinum';

        this.portail.hidden = etat.portail === false;
        this.pleinEcran.hidden = !etat.pleinEcranPossible;
        this.pleinEcran.setAttribute('aria-pressed', String(Boolean(etat.pleinEcranActif)));
        this.pleinEcran.setAttribute('aria-label', etat.pleinEcranActif ? 'Quitter le plein écran' : 'Plein écran');
        this.pleinEcran.title = etat.pleinEcranActif ? 'Quitter le plein écran' : 'Plein écran';
        this.pleinEcran.classList.toggle('nv-bandeau__plein-ecran--actif', Boolean(etat.pleinEcranActif));
        this.portail.disabled = Boolean(etat.depart);
        this.pseudo.textContent = etat.pseudo || 'Visiteur';
        this.initiale.textContent = (etat.pseudo || 'V').charAt(0).toUpperCase();
        this.boutonJoueur.setAttribute('aria-label', `${etat.pseudo || 'Visiteur'} : menu du joueur`);
        this.boutonJoueur.setAttribute('aria-expanded', String(Boolean(etat.menuOuvert)));
        this.boutonJoueur.disabled = !etat.pseudo;
        this.menu.hidden = !(etat.menuOuvert && etat.pseudo);
        this.menuNom.textContent = etat.pseudo ? `Connecté : ${etat.pseudo}` : '';
        this.pasMoi.disabled = Boolean(etat.deconnexion);
        this.rendreActions(etat.actions || []);
        this.blocScore.hidden = etat.score === null;
        this.defiler('score', this.score, etat.score, etat.animer.includes('score'), v => (v === null ? '' : String(v)));
        this.defiler('xp', this.xp, etat.totalXp ?? 0, etat.animer.includes('xp'), v => `${v ?? 0} XP`);
        this.xp.title = etat.xp.map(x => `${x.typologie} : ${x.points} XP`).join('\n');
        this.typologies.textContent = '';
        etat.xp.slice(0, 3).forEach(x => {
            const el = this.doc.createElement('span');
            el.className = 'nv-badge';
            el.textContent = `${x.typologie} ${x.points}`;
            this.typologies.appendChild(el);
        });
        this.medailles.textContent = String(etat.medailles);

        const animer = { score: this.score, xp: this.xp, medailles: this.medailles };
        etat.animer.forEach(cle => {
            const el = animer[cle];
            if (!el) return;
            el.classList.remove('nv-pop');
            void el.offsetWidth; // relance l'animation
            el.classList.add('nv-pop');
        });

        if (etat.gains && etat.gains.score > 0) this.envoler(this.blocScore, `+${etat.gains.score}`);
        if (etat.gains && etat.gains.xp > 0) this.envoler(this.xp, `+${etat.gains.xp} XP`);
        this.rendreCelebration(etat.celebration);

        const n = etat.notification;
        const texte = n ? `${n.icone ? `${n.icone} ` : ''}${n.texte}` : '';
        if (this.notification.textContent !== texte) {
            this.notification.textContent = texte;
            this.notification.className = `nv nv-bandeau__notification${n ? ` nv-bandeau__notification--${n.type} nv-apparition` : ''}`;
            this.notification.hidden = !n;
            if (n) this.annonce.textContent = n.texte;
        }
    }

    /**
     * Début de l'appui sur « retour au portail » : l'anneau se remplit (`--nv-maintien` de 0 à 1) ; au bout de
     * `duree` ms, `fin()` est appelé.
     * @private
     */
    commencerMaintien(duree, fin) {
        this.arreterMaintien();
        this.doc.removeEventListener('pointerdown', this.fermerMenuDehors);
        this.doc.removeEventListener('keydown', this.fermerMenuEchap);
        const vue = this.doc.defaultView;
        const maintenant = () => (vue.performance ? vue.performance.now() : Date.now());
        this.maintien.debut = maintenant();
        this.portail.classList.add('nv-bandeau__portail--maintenu');
        const etape = () => {
            const p = Math.min(1, (maintenant() - this.maintien.debut) / duree);
            this.portail.style.setProperty('--nv-maintien', String(p));
            this.maintien.image = p < 1 && vue.requestAnimationFrame ? vue.requestAnimationFrame(etape) : null;
        };
        etape();
        this.maintien.minuteur = setTimeout(() => {
            this.maintien.debut = null;
            this.maintien.minuteur = null;
            this.portail.style.setProperty('--nv-maintien', '1');
            fin();
        }, duree);
    }

    /**
     * Fin de l'appui avant la durée : annule (l'anneau se vide).
     * @returns {boolean} true si un appui était en cours (donc trop bref)
     * @private
     */
    arreterMaintien() {
        const enCours = this.maintien.debut !== null;
        if (this.maintien.minuteur) clearTimeout(this.maintien.minuteur);
        if (this.maintien.image && this.doc.defaultView.cancelAnimationFrame) this.doc.defaultView.cancelAnimationFrame(this.maintien.image);
        this.maintien = { debut: null, minuteur: null, image: null };
        if (this.portail) {
            this.portail.classList.remove('nv-bandeau__portail--maintenu');
            this.portail.style.setProperty('--nv-maintien', '0');
        }
        return enCours;
    }

    /**
     * Boutons d'action du jeu : créés, mis à jour ou retirés selon la liste (icône et libellé en texte, jamais en HTML).
     * @private
     */
    rendreActions(actions) {
        const vus = new Set();
        actions.forEach((a) => {
            vus.add(a.id);
            let bouton = this.boutonsActions.get(a.id);
            if (!bouton) {
                bouton = this.doc.createElement('button');
                bouton.type = 'button';
                bouton.className = 'nv-bandeau__action';
                bouton.addEventListener('click', () => { if (this.surAction) this.surAction(a.id); });
                this.boutonsActions.set(a.id, bouton);
            }
            this.actions.appendChild(bouton); // dans l'ordre de la liste
            bouton.textContent = a.icone || a.libelle.charAt(0);
            bouton.setAttribute('aria-label', a.libelle);
            bouton.title = a.libelle;
            if (typeof a.actif === 'boolean') bouton.setAttribute('aria-pressed', String(a.actif));
            else bouton.removeAttribute('aria-pressed');
            bouton.disabled = Boolean(a.desactive);
        });
        this.boutonsActions.forEach((bouton, id) => {
            if (!vus.has(id)) { bouton.remove(); this.boutonsActions.delete(id); }
        });
        this.actions.hidden = actions.length === 0;
    }

    /** Animations réduites demandées par le visiteur ? */
    reduit() {
        const vue = this.doc.defaultView;
        return !vue || !vue.matchMedia || vue.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }

    /**
     * Affiche une valeur ; si elle augmente et doit être animée, elle défile depuis l'ancienne (600 ms).
     * @private
     */
    defiler(cle, el, valeur, animer, format) {
        const avant = this.affiche[cle];
        this.affiche[cle] = valeur;
        const enCours = this.defilements.get(cle);
        if (enCours) { this.doc.defaultView.cancelAnimationFrame(enCours); this.defilements.delete(cle); }
        const vue = this.doc.defaultView;
        if (!animer || typeof avant !== 'number' || typeof valeur !== 'number' || valeur <= avant || this.reduit() || !vue.requestAnimationFrame) {
            el.textContent = format(valeur);
            return;
        }
        const debut = vue.performance ? vue.performance.now() : Date.now();
        const etape = (maintenant) => {
            const p = Math.min(1, (maintenant - debut) / 600);
            const adouci = 1 - (1 - p) ** 3;
            el.textContent = format(Math.round(avant + (valeur - avant) * adouci));
            if (p < 1) this.defilements.set(cle, vue.requestAnimationFrame(etape));
            else this.defilements.delete(cle);
        };
        el.textContent = format(avant);
        this.defilements.set(cle, vue.requestAnimationFrame(etape));
    }

    /** « +N » qui s'envole au-dessus d'un élément du bandeau (décoratif). @private */
    envoler(cible, texte) {
        if (this.reduit() || !cible || cible.hidden) return;
        const gain = this.doc.createElement('span');
        gain.className = 'nv-gain';
        gain.setAttribute('aria-hidden', 'true');
        gain.textContent = texte;
        cible.style.position = 'relative';
        cible.appendChild(gain);
        const retirer = () => gain.remove();
        gain.addEventListener('animationend', retirer);
        setTimeout(retirer, 2000);
    }

    /** @private */
    rendreCelebration(medaille) {
        const cle = medaille ? `${medaille.libelle}|${medaille.image || ''}` : '';
        if (this.celebrationCle === cle) return;
        this.celebrationCle = cle;
        this.celebration.hidden = !medaille;
        if (!medaille) return;
        this.celebrationLibelle.textContent = medaille.libelle;
        this.celebrationDescription.textContent = medaille.description || '';
        this.celebrationDescription.hidden = !medaille.description;
        if (medaille.image) this.celebrationImage.src = medaille.image; else this.celebrationImage.removeAttribute('src');
        this.celebrationImage.hidden = !medaille.image;
        this.celebrationIcone.hidden = Boolean(medaille.image);
        this.celebration.classList.remove('nv-celebration--entree');
        void this.celebration.offsetWidth; // relance l'animation
        this.celebration.classList.add('nv-celebration--entree');
    }

    /** Retire le bandeau de la page. */
    detruire() {
        if (!this.doc) return;
        this.defilements.forEach(id => this.doc.defaultView.cancelAnimationFrame(id));
        this.arreterMaintien();
        [this.racine, this.notification, this.celebration, this.annonce].forEach(el => el.remove());
        this.doc.body.classList.remove('nv-avec-bandeau', 'nv-avec-bandeau--replie');
    }
}

export default VueBandeau;
