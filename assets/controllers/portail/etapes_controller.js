import { Controller } from '@hotwired/stimulus';
import { api, etapesDeLaPage, progressionDuJoueur } from '../../portail/navinum.js';

/*
 * Étapes d'une exposition, en arbre par parcours ou autour de leur parcours (#88, #317) : état de chaque étape pour le
 * joueur (terminée ✓, en cours, à jouer ▶, bientôt ?), progression de chaque parcours et lancement de l'interactif
 * (partie rattachée au joueur connecté).
 *
 * Présentation d'une étape : un clic sur son bouton fait grandir une bulle depuis ce bouton (texte court, état,
 * Jouer) ; « Voir plus » ouvre une popin quand le texte est long ou que l'interactif a des images. La bulle se ferme
 * par ×, Échap, un clic à côté ou un nouveau clic sur le bouton.
 */
const ETATS = { termine: ['✓', 'Terminée'], en_cours: ['▶', 'Partie en cours'], dispo: ['▶', 'À jouer'], verrou: ['?', 'Bientôt disponible'] };
/** Au-delà, le texte de la bulle est coupé et « Voir plus » montre le texte complet. */
const TEXTE_COURT = 140;
/** Rayon du bouton d'où naît la bulle (px), point de départ de l'animation. */
const RAYON_BOUTON = 18;

export default class extends Controller {
    static targets = [
        'etape', 'compte',
        'bulle', 'bulleParcours', 'bulleTitre', 'bulleTexte', 'bulleDetail', 'bulleAction', 'bullePlus', 'bulleErreur',
        'popin', 'popinParcours', 'popinTitre', 'popinImages', 'popinTexte', 'popinDetail', 'popinAction',
    ];

    async connect() {
        this.index = etapesDeLaPage();
        this.clicAcote = (event) => {
            if (this.bulleTarget.hidden || this.bulleTarget.contains(event.target) || this.popinTarget.open) return;
            if (event.target.closest('[data-portail--etapes-target="etape"]')) return;
            this.fermer();
        };
        this.touche = (event) => {
            if (event.key === 'Escape' && !this.bulleTarget.hidden && !this.popinTarget.open) this.fermer();
        };
        document.addEventListener('click', this.clicAcote);
        document.addEventListener('keydown', this.touche);

        this.progression = api.auth.joueur() ? await progressionDuJoueur() : null;
        this.etapeTargets.forEach((bouton) => this.afficherEtat(bouton));
        if (!this.progression) return;
        // Progression de chaque parcours : « n sur m explorées », coche quand tout est exploré
        this.compteTargets.forEach((compte) => {
            const etapes = JSON.parse(compte.dataset.etapes || '[]');
            if (etapes.length === 0) return;
            const terminees = etapes.filter((id) => this.progression.etapes[id]?.etat === 'termine').length;
            compte.textContent = `${terminees} sur ${etapes.length} explorée${terminees > 1 ? 's' : ''}${terminees === etapes.length ? ' ✓' : ''}`;
        });
    }

    disconnect() {
        document.removeEventListener('click', this.clicAcote);
        document.removeEventListener('keydown', this.touche);
    }

    etat(id) {
        if (!this.index[id]?.lancable) return 'verrou';
        return this.progression?.etapes[id]?.etat || 'dispo';
    }

    afficherEtat(bouton) {
        const etat = this.etat(bouton.dataset.etapeId);
        Object.keys(ETATS).forEach((e) => bouton.classList.toggle(`portail-etape--${e}`, e === etat));
        bouton.firstElementChild.textContent = ETATS[etat][0];
    }

    /**
     * État de l'étape pour le joueur, quand il apporte quelque chose : « Terminée · meilleur score : 12 · 3 parties »,
     * « Bientôt disponible »… Rien pour une étape simplement à jouer : le bouton Jouer le dit déjà.
     */
    detail(id) {
        const suivi = this.progression?.etapes[id];
        const etat = this.etat(id);
        if (etat === 'dispo' && !suivi) return '';
        let detail = ETATS[etat][1];
        if (suivi?.etat === 'termine') detail += suivi.meilleurScore !== null ? ` · meilleur score : ${suivi.meilleurScore}` : '';
        if (suivi) detail += ` · ${suivi.parties} partie${suivi.parties > 1 ? 's' : ''}`;
        return detail;
    }

    choisir(event) {
        const bouton = event.currentTarget;
        if (this.choisie === bouton.dataset.etapeId && !this.bulleTarget.hidden) {
            this.fermer();
            return;
        }
        this.ouvrir(bouton);
    }

    ouvrir(bouton) {
        const id = bouton.dataset.etapeId;
        const etape = this.index[id];
        const etat = this.etat(id);
        this.etapeTargets.forEach((b) => b.setAttribute('aria-pressed', String(b === bouton)));
        this.choisie = id;
        this.bouton = bouton;

        const complet = (etape.description || '').trim();
        const court = (etape.synopsis || '').trim() || complet;
        this.bulleParcoursTarget.textContent = etape.parcours;
        this.bulleTitreTarget.textContent = etape.titre;
        this.bulleTexteTarget.textContent = court.length > TEXTE_COURT ? `${court.slice(0, TEXTE_COURT).replace(/\s+\S*$/, '')}…` : court;
        this.bulleTexteTarget.hidden = court === '';
        this.bulleDetailTarget.textContent = this.detail(id);
        this.bulleDetailTarget.hidden = this.bulleDetailTarget.textContent === '';
        this.bulleActionTarget.hidden = etat === 'verrou';
        this.bulleActionTarget.textContent = { termine: 'Rejouer', en_cours: 'Reprendre' }[etat] || 'Jouer';
        this.bullePlusTarget.hidden = !(court.length > TEXTE_COURT || (complet && complet !== court) || etape.images?.length);
        this.bulleErreurTarget.hidden = true;

        this.placer(bouton);
        const bulle = this.bulleTarget;
        // Rouverte pendant sa fermeture : la fin de l'animation de fermeture ne doit plus la cacher
        if (this.finFermeture) bulle.removeEventListener('animationend', this.finFermeture);
        bulle.classList.remove('portail-bulle--ferme');
        bulle.hidden = false;
        // Relancer l'animation d'ouverture, même si la bulle passe d'un bouton à un autre
        bulle.style.animation = 'none';
        void bulle.offsetWidth;
        bulle.style.animation = '';
        bulle.scrollIntoView({ block: 'nearest', behavior: this.sansAnimation() ? 'auto' : 'smooth' });
        (this.bulleActionTarget.hidden ? bulle.querySelector('.portail-bulle-fermer') : this.bulleActionTarget).focus({ preventScroll: true });
    }

    /** Bulle posée sur le bouton, dans le même repère que lui, gardée dans la largeur de la carte. */
    placer(bouton) {
        const parent = bouton.offsetParent;
        const bulle = this.bulleTarget;
        if (bulle.parentElement !== parent) parent.appendChild(bulle);
        const largeur = Math.min(272, parent.clientWidth - 16);
        const centreX = bouton.offsetLeft + bouton.offsetWidth / 2;
        const centreY = bouton.offsetTop + bouton.offsetHeight / 2;
        const gauche = Math.max(8, Math.min(parent.clientWidth - largeur - 8, centreX - largeur / 2));
        const haut = centreY - RAYON_BOUTON - 8;
        Object.assign(bulle.style, { left: `${gauche}px`, top: `${haut}px`, width: `${largeur}px` });
        bulle.style.setProperty('--portail-bulle-x', `${centreX - gauche}px`);
        bulle.style.setProperty('--portail-bulle-y', `${centreY - haut}px`);
    }

    fermer() {
        const bulle = this.bulleTarget;
        if (bulle.hidden) return;
        const bouton = this.bouton;
        this.etapeTargets.forEach((b) => b.setAttribute('aria-pressed', 'false'));
        this.choisie = null;
        const cacher = () => {
            bulle.hidden = true;
            bulle.classList.remove('portail-bulle--ferme');
        };
        if (bulle.contains(document.activeElement)) bouton?.focus({ preventScroll: true });
        if (this.sansAnimation()) return cacher();
        bulle.classList.add('portail-bulle--ferme');
        // Fin de l'animation de fermeture de la bulle elle-même (pas d'un enfant), si elle n'a pas été rouverte entre-temps
        this.finFermeture = (event) => {
            if (event.target !== bulle) return;
            bulle.removeEventListener('animationend', this.finFermeture);
            if (bulle.classList.contains('portail-bulle--ferme')) cacher();
        };
        bulle.addEventListener('animationend', this.finFermeture);
    }

    voirPlus() {
        const id = this.choisie;
        const etape = this.index[id];
        if (!etape) return;
        this.popinParcoursTarget.textContent = etape.parcours;
        this.popinTitreTarget.textContent = etape.titre;
        this.popinTexteTarget.textContent = (etape.description || etape.synopsis || '').trim();
        this.popinDetailTarget.textContent = this.detail(id);
        this.popinDetailTarget.hidden = this.popinDetailTarget.textContent === '';
        this.popinActionTarget.hidden = this.bulleActionTarget.hidden;
        this.popinActionTarget.textContent = this.bulleActionTarget.textContent;
        this.popinImagesTarget.replaceChildren(...(etape.images || []).map((src) => Object.assign(document.createElement('img'), { src, alt: '', loading: 'lazy' })));
        this.popinImagesTarget.hidden = !etape.images?.length;
        this.popinTarget.classList.remove('portail-popin--ferme');
        this.popinTarget.showModal();
    }

    fermerPopin() {
        const popin = this.popinTarget;
        if (!popin.open) return;
        if (this.sansAnimation()) return popin.close();
        popin.classList.add('portail-popin--ferme');
        popin.addEventListener('animationend', () => {
            popin.classList.remove('portail-popin--ferme');
            popin.close();
        }, { once: true });
    }

    /** Clic sur le fond de la popin (hors de son contenu) : fermeture. */
    clicPopin(event) {
        if (event.target === this.popinTarget) this.fermerPopin();
    }

    /** Échap sur la popin : fermeture animée plutôt que la fermeture sèche du navigateur. */
    annulerPopin(event) {
        event.preventDefault();
        this.fermerPopin();
    }

    sansAnimation() {
        return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }

    async jouer(event) {
        if (!this.choisie) return;
        const bouton = event?.currentTarget || this.bulleActionTarget;
        bouton.setAttribute('aria-busy', 'true');
        try {
            window.location.href = await api.portail.lancer(this.choisie);
        } catch (error) {
            const info = window.NavinumAPI.erreurs.decrire(error);
            this.bulleErreurTarget.textContent = `${info.titre} : ${info.message}`;
            this.bulleErreurTarget.hidden = false;
            if (this.popinTarget.open) this.fermerPopin();
            bouton.removeAttribute('aria-busy');
        }
    }
}
