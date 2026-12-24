/*
 * Moteur du chemin animé du portail (#599) : une toile, une caméra que le défilement natif fait avancer, et le dessin
 * d'un plan (voir trace.js). Il ne connaît ni les pages ni l'API : une page lui donne ses scènes et place elle-même ses
 * liens et ses textes, en HTML, par-dessus la toile. Sert aussi à un aperçu, dans une zone qui défile.
 *
 *   const chemin = new Chemin(toile, { scenes: [{ couleur: '#5cc2b5' }, {}], espace, auDessin(etat) { … } });
 *   chemin.allerA(1);
 *   chemin.arreter();
 */
import { cadrer, densite, placerCamera } from './camera.js';
import { lireCouleurs, melangerCouleurs, teinte, versRvb } from './couleurs.js';
import { dessinerEmplacement, dessinerLigne, dessinerRepere, dessinerSol } from './dessin.js';
import { dureeImage, suivre } from './mouvement.js';
import { borner } from './outils.js';
import { tracerChemin } from './trace.js';

/** Part de la couleur de la scène proche dans le fond. */
const TEINTE_FOND = 0.07;

export class Chemin {
    /**
     * @param {HTMLCanvasElement} toile - sa taille vient de la feuille de style
     * @param {Object} options
     * @param {Array<{couleur?: string|null}>} options.scenes - dans l'ordre ; sans couleur (`#rrggbb`), celle du chemin
     * @param {string} [options.genre] - taille des scènes, clé de `RAYONS`
     * @param {number} [options.suite] - avancée possible après la dernière scène
     * @param {Window|Element} [options.defileur=window] - ce que le visiteur fait défiler
     * @param {HTMLElement} [options.espace] - élément qui reçoit la hauteur nécessaire au défilement
     * @param {(nombre: number, cadre: Object, options: Object) => Object} [options.tracer=tracerChemin] - rend le plan
     * @param {(etat: {plan: Object, vue: Object, avancee: number}) => void} [options.auDessin] - après chaque image, pour
     *   placer les textes de la page
     */
    constructor(toile, { scenes, genre, suite, defileur = window, espace = null, tracer = tracerChemin, auDessin = null }) {
        Object.assign(this, { toile, scenes, genre, suite, defileur, espace, tracer, auDessin });
        this.ctx = toile.getContext('2d');
        this.plan = null;
        this.avancee = 0;
        this.temps = 0;
        this.avant = null;
        this.attente = null;
        this.pointeur = null;
        if (!this.ctx) return; // sans canvas, la page garde ses liens

        this.preference = window.matchMedia('(prefers-reduced-motion: reduce)');
        this.ecoutes = new AbortController();
        const ecouter = (cible, type, action) => cible.addEventListener(type, action, { passive: true, signal: this.ecoutes.signal });
        ecouter(defileur, 'scroll', () => this.demander());
        ecouter(this.preference, 'change', () => this.demander());
        ecouter(document, 'visibilitychange', () => (document.hidden ? this.suspendre() : this.demander()));
        ecouter(window, 'pointermove', (e) => this.viser(e));
        ecouter(document.documentElement, 'pointerleave', () => this.viser(null));
        this.observateur = new ResizeObserver(() => this.mesurer());
        this.observateur.observe(toile);
        this.mesurer();
    }

    get reduit() {
        return this.preference.matches;
    }

    /** Avancée voulue par le défilement ; un rebond du navigateur au bout de la page ne sort pas du chemin. */
    get cible() {
        const px = this.defileur === window ? window.scrollY : this.defileur.scrollTop;
        return borner(px / this.plan.pas, 0, this.plan.fin);
    }

    /** Fait défiler jusqu'à l'avancée `v` (le rang d'une scène). */
    allerA(v, { doux = true } = {}) {
        if (!this.plan) return;
        this.defileur.scrollTo({ top: v * this.plan.pas, behavior: doux && !this.reduit ? 'smooth' : 'instant' });
    }

    /** Relit la taille de la toile et le thème, puis refait le plan en gardant la place du visiteur. */
    mesurer() {
        if (!this.ctx) return;
        const { clientWidth: largeur, clientHeight: hauteur } = this.toile;
        if (!largeur || !hauteur) return; // toile cachée (onglet fermé) : remesurée quand elle s'affiche
        const place = this.plan ? this.cible : null;
        const points = densite(largeur, hauteur, window.devicePixelRatio);
        this.toile.width = Math.round(largeur * points);
        this.toile.height = Math.round(hauteur * points);
        this.ctx.setTransform(points, 0, 0, points, 0, 0);
        this.cadre = cadrer(largeur, hauteur);
        this.couleurs = lireCouleurs(this.toile, this.ctx);
        this.teintes = this.scenes.map((scene) => versRvb(scene.couleur) ?? this.couleurs.progression);
        const pas = this.plan?.pas;
        this.plan = this.tracer(this.scenes.length, this.cadre, { genre: this.genre, suite: this.suite });
        if (this.espace) this.espace.style.height = `${this.plan.hauteurPage}px`;
        if (place === null) this.avancee = this.cible;
        else if (pas !== this.plan.pas) this.allerA(place, { doux: false });
        this.dessiner(); // la nouvelle taille a vidé la toile : pas d'image blanche en attendant la suivante
        this.demander();
    }

    /** Souris au-dessus de la toile ; le doigt, lui, sert à défiler. */
    viser(evenement) {
        if (this.reduit) return;
        const avant = this.pointeur;
        if (evenement?.pointerType === 'mouse') {
            const cadre = this.toile.getBoundingClientRect();
            this.pointeur = { x: evenement.clientX - cadre.left, y: evenement.clientY - cadre.top };
        } else {
            this.pointeur = null;
        }
        if (avant || this.pointeur) this.demander();
    }

    /** Demande une image, une seule à la fois ; rien quand l'onglet est caché. */
    demander() {
        if (this.attente !== null || !this.plan || document.hidden) return;
        this.attente = requestAnimationFrame((heure) => this.image(heure));
    }

    suspendre() {
        if (this.attente !== null) cancelAnimationFrame(this.attente);
        this.attente = null;
        this.avant = null;
    }

    image(heure) {
        this.attente = null;
        const duree = dureeImage(this.avant, heure);
        this.avant = heure;
        if (!this.reduit) this.temps += duree;
        this.avancee = suivre(this.avancee, this.cible, duree, this.reduit);
        this.dessiner();
        // En mouvement réduit, rien ne bouge tout seul : la prochaine image attend un geste
        if (this.reduit) this.avant = null;
        else this.demander();
    }

    dessiner() {
        const { ctx, plan, cadre, couleurs, avancee, teintes } = this;
        const vue = placerCamera(cadre, 0, -plan.ecart * avancee);
        ctx.fillStyle = teinte(this.fond());
        ctx.fillRect(0, 0, cadre.largeur, cadre.hauteur);
        dessinerSol(ctx, vue, { couleurs, scenes: plan.scenes, pointeur: this.reduit ? null : this.pointeur });
        for (const ligne of plan.lignes) {
            const couleur = ligne.couleur ?? couleurs.progression;
            dessinerLigne(ctx, vue, ligne, couleur, avancee);
            dessinerRepere(ctx, vue, plan, ligne, { couleur, eclat: couleurs.eclat, avancee, temps: this.temps });
        }
        plan.scenes.forEach((scene, i) => dessinerEmplacement(ctx, vue, scene, teintes[i]));
        this.auDessin?.({ plan, vue, avancee });
    }

    /** Fond du thème, à peine teinté par la scène la plus proche. */
    fond() {
        const { teintes, avancee, couleurs } = this;
        if (!teintes.length) return couleurs.fond;
        const rang = Math.min(Math.floor(avancee), teintes.length - 1);
        const suivante = teintes[Math.min(rang + 1, teintes.length - 1)];
        return melangerCouleurs(couleurs.fond, melangerCouleurs(teintes[rang], suivante, borner(avancee - rang)), TEINTE_FOND);
    }

    /** Arrête le dessin et toutes les écoutes (page quittée, aperçu fermé). */
    arreter() {
        if (!this.ctx) return;
        this.suspendre();
        this.ecoutes.abort();
        this.observateur.disconnect();
        this.plan = null;
        this.ctx = null;
    }
}
