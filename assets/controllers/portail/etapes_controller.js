import { Controller } from '@hotwired/stimulus';
import { api, estUnCompte, etapesDeLaPage, etatPresence, pastille, progressionDuJoueur } from '../../portail/navinum.js';

/*
 * Étapes d'une exposition, dans la liste de ses parcours (#88, #317) : état de chaque étape pour le joueur (terminée ✓, en
 * cours, à jouer ▶, bientôt ?), progression de chaque parcours et lancement de l'interactif (partie rattachée au joueur
 * connecté).
 *
 * Page d'une exposition (#601) : les cibles `etape` sont les liens des jeux, et la bulle s'ouvre au milieu de l'écran.
 *
 * Présentation d'une étape : un clic sur son bouton fait grandir une bulle depuis ce bouton (texte court, état,
 * Jouer ; « Reprendre » et « Nouvelle partie » pour une étape en cours, #540) ; « Voir plus » ouvre une popin quand le texte est long ou que l'interactif a des images. La bulle se ferme
 * par ×, Échap, un clic à côté ou un nouveau clic sur le bouton.
 */
const ETATS = { termine: ['✓', 'Terminée'], en_cours: ['▶', 'Partie en cours'], dispo: ['▶', 'À jouer'], verrou: ['?', 'Bientôt disponible'] };
/** Au-delà, le texte de la bulle est coupé et « Voir plus » montre le texte complet. */
const TEXTE_COURT = 140;
/** Rayon du bouton d'où naît la bulle (px), point de départ de l'animation. */
const RAYON_BOUTON = 18;
/** Hauteur d'écran (px) en dessous de laquelle la bulle s'élargit. */
const ECRAN_BAS = 480;

/** « Jade et Malo, et 1 autre qui ne se montre pas » : qui joue, pour la bulle d'une étape (#400). */
function qui(pseudos, caches) {
    if (pseudos.length === 0) return caches > 0 ? 'Aucun ne se montre aux autres.' : '';
    const noms = pseudos.length > 1 ? `${pseudos.slice(0, -1).join(', ')} et ${pseudos.at(-1)}` : pseudos[0];
    if (caches === 0) return noms;
    return `${noms}, et ${caches} autre${caches > 1 ? 's' : ''} qui ne se montre${caches > 1 ? 'nt' : ''} pas`;
}

export default class extends Controller {
    static targets = [
        'etape', 'compte',
        'bulle', 'bulleParcours', 'bulleTitre', 'bulleTexte', 'bulleDetail', 'bulleAction', 'bulleNouvelle', 'bullePlus', 'bulleErreur',
        'bullePresents', 'bullePastilles', 'bulleNombre', 'bulleQui',
        'popin', 'popinParcours', 'popinTitre', 'popinImages', 'popinTexte', 'popinDetail', 'popinAction', 'popinNouvelle',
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
        // « En ce moment » (#400) : la bulle ouverte suit les joueurs de son jeu
        this.presenceRecue = () => { if (this.choisie && !this.bulleTarget.hidden) this.afficherPresents(this.choisie); };
        window.addEventListener('portail:presence', this.presenceRecue);

        this.progression = api.auth.joueur() ? await progressionDuJoueur() : null;
        // Les boutons ronds seulement : un lien du chemin (#601) dit son état en mots, écrit par portail--exposition
        this.etapeTargets.filter((el) => el.classList.contains('portail-etape')).forEach((bouton) => this.afficherEtat(bouton));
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
        window.removeEventListener('portail:presence', this.presenceRecue);
    }

    /**
     * Joueurs en ce moment dans le jeu de l'étape (#400) : le nombre pour tous ; pour un compte, les avatars et pseudos
     * de ceux qui se montrent (les autres sont seulement comptés).
     */
    afficherPresents(id) {
        if (!this.hasBullePresentsTarget) return;
        const { nombres, visibles } = etatPresence();
        const interactif = this.index[id]?.interactifId;
        if (!nombres || !nombres.disponible || !interactif || this.etat(id) === 'verrou') {
            this.bullePresentsTarget.hidden = true;
            return;
        }
        const n = nombres.interactifs[interactif] || 0;
        const compte = estUnCompte();
        const montres = compte && visibles ? visibles.joueurs.filter((j) => (j.interactifs || []).includes(interactif)) : [];
        this.bullePastillesTarget.replaceChildren(...montres.slice(0, 3).map((j) => pastille(j, 'portail-pastille portail-pastille--petite')));
        this.bullePastillesTarget.hidden = montres.length === 0;
        if (n === 0) {
            this.bulleNombreTarget.textContent = '';
            this.bulleQuiTarget.textContent = "Personne n'y joue en ce moment. Lancez une partie, d'autres pourront vous rejoindre.";
            this.bulleQuiTarget.hidden = false;
        } else {
            const nombre = document.createElement('strong');
            nombre.textContent = String(n);
            this.bulleNombreTarget.replaceChildren(nombre, ` ${n > 1 ? 'joueurs' : 'joueur'} en ce moment`);
            this.bulleQuiTarget.textContent = compte && visibles ? qui(montres.map((j) => j.pseudo), Math.max(0, n - montres.length)) : '';
            this.bulleQuiTarget.hidden = this.bulleQuiTarget.textContent === '';
        }
        this.bullePresentsTarget.hidden = false;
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
        if (bouton.tagName === 'A') {
            if (event.ctrlKey || event.metaKey || event.shiftKey) return; // ouvert dans un autre onglet
            event.preventDefault();
        }
        if (this.choisie === bouton.dataset.etapeId && !this.bulleTarget.hidden) {
            this.fermer();
            return;
        }
        this.ouvrir(bouton);
    }

    /** Dit quelle étape est ouverte (aucune : null). */
    marquer(choisi) {
        this.etapeTargets.forEach((el) => el.setAttribute(el.tagName === 'A' ? 'aria-expanded' : 'aria-pressed', String(el === choisi)));
    }

    ouvrir(bouton) {
        const id = bouton.dataset.etapeId;
        const etape = this.index[id];
        const etat = this.etat(id);
        this.marquer(bouton);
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
        this.bulleNouvelleTarget.hidden = etat !== 'en_cours';
        this.bullePlusTarget.hidden = !(court.length > TEXTE_COURT || (complet && complet !== court) || etape.images?.length);
        this.bulleErreurTarget.hidden = true;
        this.afficherPresents(id);

        const bulle = this.bulleTarget;
        // Rouverte pendant sa fermeture : la fin de l'animation de fermeture ne doit plus la cacher
        if (this.finFermeture) bulle.removeEventListener('animationend', this.finFermeture);
        bulle.classList.remove('portail-bulle--ferme');
        bulle.hidden = false;
        this.placer(bouton);
        // Relancer l'animation d'ouverture, même si la bulle passe d'un bouton à un autre
        bulle.style.animation = 'none';
        void bulle.offsetWidth;
        bulle.style.animation = '';
        bulle.scrollIntoView({ block: 'nearest', behavior: this.sansAnimation() ? 'auto' : 'smooth' });
        (this.bulleActionTarget.hidden ? bulle.querySelector('.portail-bulle-fermer') : this.bulleActionTarget).focus({ preventScroll: true });
    }

    /** Bulle posée sur le bouton, dans le même repère que lui, gardée dans la largeur de la carte. */
    placer(bouton) {
        if (this.element.classList.contains('portail-accueil--expo')) return this.placerAuMilieu(bouton);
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

    /**
     * Page d'une exposition (#601) : la bulle reste fixe, à mi-hauteur de l'écran. Sur le chemin animé, la scène choisie y
     * arrive ; dans la liste, la bulle tient ainsi en entier sur un téléphone couché.
     */
    placerAuMilieu(bouton) {
        const bulle = this.bulleTarget;
        if (bulle.parentElement !== this.element) this.element.appendChild(bulle);
        const [ecran, lien] = [document.documentElement, bouton.getBoundingClientRect()];
        // Écran bas : plus large, donc moins haute, pour que « Jouer » reste visible
        const largeur = Math.min(ecran.clientHeight < ECRAN_BAS ? 480 : 320, ecran.clientWidth - 16);
        const centreX = lien.left + lien.width / 2;
        const gauche = Math.max(8, Math.min(ecran.clientWidth - largeur - 8, centreX - largeur / 2));
        bulle.style.width = `${largeur}px`;
        Object.assign(bulle.style, { left: `${gauche}px`, top: `${Math.max(8, (ecran.clientHeight - bulle.offsetHeight) / 2)}px` });
        bulle.style.setProperty('--portail-bulle-x', `${centreX - gauche}px`);
        bulle.style.setProperty('--portail-bulle-y', '50%');
    }

    fermer() {
        const bulle = this.bulleTarget;
        if (bulle.hidden) return;
        const bouton = this.bouton;
        this.marquer(null);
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
        this.popinNouvelleTarget.hidden = this.bulleNouvelleTarget.hidden;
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

    /**
     * « Nouvelle partie » d'une étape en cours (#540) : le jeu s'ouvre avec `?nvnouvelle=1`, il quitte la partie gardée
     * au lieu de la reprendre et montre son entrée.
     */
    nouvellePartie(event) {
        return this.jouer(event, true);
    }

    async jouer(event, nouvelle = false) {
        if (!this.choisie) return;
        const bouton = event?.currentTarget || this.bulleActionTarget;
        bouton.setAttribute('aria-busy', 'true');
        try {
            const url = new URL(await api.portail.lancer(this.choisie), window.location.href);
            if (nouvelle) url.searchParams.set('nvnouvelle', '1');
            window.location.href = url.href;
        } catch (error) {
            const info = window.NavinumAPI.erreurs.decrire(error);
            this.bulleErreurTarget.textContent = `${info.titre} : ${info.message}`;
            this.bulleErreurTarget.hidden = false;
            if (this.popinTarget.open) this.fermerPopin();
            bouton.removeAttribute('aria-busy');
        }
    }
}
