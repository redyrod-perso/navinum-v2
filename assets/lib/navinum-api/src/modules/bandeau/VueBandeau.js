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
     */
    constructor({ document: doc, basculer, pasMoi }) {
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
        this.pseudo = creer('span', 'nv-bandeau__joueur', contenu);
        // « Ce n'est pas moi » : joueur suivant sur un appareil partagé (borne, tablette de classe)
        this.pasMoi = creer('button', 'nv-bandeau__pas-moi', contenu);
        this.pasMoi.type = 'button';
        this.pasMoi.textContent = 'Ce n\u2019est pas moi';
        this.pasMoi.title = 'Se déconnecter pour laisser la place au joueur suivant';
        this.pasMoi.addEventListener('click', () => { if (pasMoi) pasMoi(); });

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

        this.pseudo.textContent = etat.pseudo || 'Visiteur';
        this.pasMoi.hidden = !etat.pseudo;
        this.pasMoi.disabled = Boolean(etat.deconnexion);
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
        [this.racine, this.notification, this.celebration, this.annonce].forEach(el => el.remove());
        this.doc.body.classList.remove('nv-avec-bandeau', 'nv-avec-bandeau--replie');
    }
}

export default VueBandeau;
