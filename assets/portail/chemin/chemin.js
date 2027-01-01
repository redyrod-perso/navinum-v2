/*
 * Moteur du chemin animé du portail (#599) : une toile, une caméra que le défilement natif fait avancer, et le dessin
 * d'un plan (voir trace.js). Il ne connaît ni les pages ni l'API : une page lui donne ses scènes et place elle-même ses
 * liens et ses textes, en HTML, par-dessus la toile. Sert aussi à un aperçu, dans une zone qui défile.
 *
 *   const chemin = new Chemin(toile, { scenes: [exposition.scene, …], espace, auDessin(etat) { … }, auToucher(rang) { … } });
 *   chemin.allerA(1);
 *   chemin.arreter();
 */
import { cadrer, densite, placerCamera, projeter } from './camera.js';
import { LIGNES, lireCouleurs, melangerCouleurs, teinte, versRvb } from './couleurs.js';
import { CHUTE, dessinerMedailles } from './dessin-medaille.js';
import { dessinerScene, imagesDe, preparerScene } from './dessin-scene.js';
import { dessinerHalte, dessinerJoueur, dessinerPartie, dessinerPresents, dessinerRendezVous } from './dessin-visiteurs.js';
import { DUREE_ONDE, dessinerArrivee, dessinerLigne, dessinerNom, dessinerRepere, dessinerSol } from './dessin.js';
import { Finesse } from './finesse.js';
import { Images } from './images.js';
import { dureeImage, suivre } from './mouvement.js';
import { borner } from './outils.js';
import { touchePartie } from './partie.js';
import { avancerHalte, avancerScene, etatFerme, halteFermee, sceneTouchee, segments, toucheScene, vueDeScene } from './scene.js';
import { tracerChemin } from './trace.js';

/** Part de la couleur de la scène proche dans le fond. */
const TEINTE_FOND = 0.07;
/** Avancée qui sépare le visiteur d'une scène quand elle s'ouvre : elle est alors entrée dans l'écran. */
const APPROCHE = { debout: 0.95, large: 0.75 };
/** Avancée où ses images sont demandées, et où son dessin préparé est libéré. */
const AVANCE_IMAGES = 2.2;
const OUBLI = 4;
/** Attente au plus des images des médailles avant leur chute (s) ; en retard, elles remplacent l'étoile. */
const ATTENTE_MEDAILLES = 1.5;
/** Avancée qui sépare le visiteur d'une halte quand elle apparaît. */
const APPROCHE_HALTE = 0.8;

export class Chemin {
    /**
     * @param {HTMLCanvasElement} toile - sa taille vient de la feuille de style
     * @param {Object} options
     * @param {Array<Object>} options.scenes - dans l'ordre, au format du catalogue (`sol`, `forme`, `couleur`, `objets`,
     *   tous facultatifs), avec en plus `progression` : l'état de chaque jeu, voir `segments`. Relues à chaque image :
     *   changer une progression, puis appeler `demander()`. `presents` : visiteurs autour d'elle, voir `repartirPresents` ;
     *   `partie` : partie ouverte greffée sur son bord, `{ jeton }` de l'hôte (voir partie.js), ou null ; `rendezVous` :
     *   sans partie, heure d'un rendez-vous annoncé, `{ heures, minutes }`, ou null ;
     *   `inerte` : rien ne s'ouvre quand on la touche ; `teinte` : sa couleur, un rôle du thème (`recompense`, `doux`…, voir
     *   couleurs.js) plutôt que `couleur`. À la place du sol et des objets (#603) : `medaille` `{ image, obtenue }`, ou
     *   `joueur` `{ jeton, part }`, son avatar et la part d'XP de son niveau
     * @param {Array<{v: number, ouverte: boolean}>} [options.haltes] - haltes du chemin, voir halte.js ; `ouverte` relue à
     *   chaque image
     * @param {number} [options.depart] - avancée où commencer (retour sur la page) ; sinon, là où la page est défilée
     * @param {number} [options.duree] - la page ne défile pas : le chemin est parcouru une fois, tout seul, en tant de secondes
     *   (#747) ; en mouvement réduit, il l'est déjà
     * @param {string} [options.genre] - taille des scènes, clé de `RAYONS`
     * @param {number} [options.suite] - avancée possible après la dernière scène
     * @param {Window|Element} [options.defileur=window] - ce que le visiteur fait défiler
     * @param {HTMLElement} [options.espace] - élément qui reçoit la hauteur nécessaire au défilement
     * @param {(nombre: number, cadre: Object, options: Object) => Object} [options.tracer=tracerChemin] - rend le plan ;
     *   pour plusieurs lignes, voir carrefour.js
     * @param {(largeur: number, hauteur: number) => Object} [options.cadreur=cadrer] - rend le cadre de la toile ; pour un
     *   aperçu, voir `cadrerPartie`
     * @param {(etat: {plan: Object, vue: Object, avancee: number, etats: Array}) => void} [options.auDessin] - après chaque
     *   image, pour placer les textes de la page ; `etats` : `{ ouverture, trace, … }` de chaque scène, voir `etatFerme`
     * @param {(rang: number) => void} [options.auToucher] - scène touchée ou cliquée sur la toile. Un lien de la page doit
     *   permettre la même chose au clavier
     * @param {(rang: number) => void} [options.auToucherHalte] - de même pour une halte
     * @param {(rang: number) => void} [options.auToucherPartie] - de même pour la partie greffée sur la scène `rang`
     */
    constructor(toile, { scenes, genre, suite, defileur = window, espace = null, tracer = tracerChemin, cadreur = cadrer, auDessin = null, auToucher = null, haltes = [], auToucherHalte = null, auToucherPartie = null, depart = null, duree = null }) {
        Object.assign(this, { toile, scenes, genre, suite, defileur, espace, tracer, cadreur, auDessin, auToucher, haltes, auToucherHalte, auToucherPartie, depart, duree });
        /** Jeton du joueur connecté (toile carrée), qui avance sur le chemin ; null : l'anneau de lumière seul. */
        this.joueur = null;
        /** Rang de la ligne où avance ce jeton ; sans effet si elles prennent leur tour (`plan.tourATour`) : il suit celle en cours. */
        this.ligneDuJoueur = 0;
        /** Médailles gagnées qui tombent dans une scène, voir `recompenser`. */
        this.recompense = null;
        this.ctx = toile.getContext('2d');
        this.plan = null;
        this.avancee = 0;
        /** Avancée voulue à la dernière image : un téléphone tourné déplace le défilement avant de prévenir la page. */
        this.place = null;
        this.temps = 0;
        this.avant = null;
        this.attente = null;
        this.pointeur = null;
        this.designee = -1;
        this.ondes = [];
        this.etats = scenes.map(etatFerme);
        this.etatsHaltes = haltes.map(halteFermee);
        this.contenus = [];
        this.finesse = new Finesse();
        /** Toile cachée par une fenêtre : rien n'est dessiné dessous. */
        this.couverte = false;
        /** Mouvement réduit voulu par la page, en plus de la préférence de l'appareil : voir `reduire`. */
        this.immobile = false;
        if (!this.ctx) return; // sans canvas, la page garde ses liens
        this.images = new Images(() => this.demander());

        this.preference = window.matchMedia('(prefers-reduced-motion: reduce)');
        this.ecoutes = new AbortController();
        const ecouter = (cible, type, action) => cible.addEventListener(type, action, { passive: true, signal: this.ecoutes.signal });
        ecouter(defileur, 'scroll', () => this.demander());
        ecouter(window, 'resize', () => this.mesurer()); // avant l'image suivante : voir `place`
        ecouter(this.preference, 'change', () => this.demander());
        ecouter(document, 'visibilitychange', () => (document.hidden ? this.suspendre() : this.demander()));
        ecouter(window, 'pointermove', (e) => this.viser(e));
        ecouter(document.documentElement, 'pointerleave', () => this.viser(null));
        ecouter(toile, 'click', (e) => {
            const point = this.surLaToile(e);
            const halte = this.halteSous(point);
            const partie = this.partieSous(point);
            const rang = this.sceneSous(point);
            if (halte >= 0) this.auToucherHalte?.(halte);
            else if (partie >= 0) this.auToucherPartie(partie);
            else if (rang >= 0) this.auToucher?.(rang);
        });
        this.observateur = new ResizeObserver(() => this.mesurer());
        this.observateur.observe(toile);
        this.mesurer();
    }

    get reduit() {
        return this.immobile || this.preference.matches;
    }

    /** Avancée voulue par le défilement, ou par le temps (`duree`) ; un rebond du navigateur au bout de la page ne sort pas du chemin. */
    get cible() {
        if (this.duree) return this.plan.fin * (this.reduit ? 1 : borner(this.temps / this.duree));
        const px = this.defileur === window ? window.scrollY : this.defileur.scrollTop;
        return borner(px / this.plan.pas, 0, this.plan.fin);
    }

    /** Fait défiler jusqu'à l'avancée `v` (sur un chemin simple, le rang d'une scène). */
    allerA(v, { doux = true } = {}) {
        if (!this.plan) return;
        this.defileur.scrollTo({ top: v * this.plan.pas, behavior: doux && !this.reduit ? 'smooth' : 'instant' });
    }

    /** Fait défiler jusque devant la scène `rang`. */
    allerAScene(rang) {
        if (this.plan?.scenes[rang]) this.allerA(this.plan.scenes[rang].v);
    }

    /**
     * Une fenêtre recouvre toute la toile, ou vient de la découvrir : le dessin s'arrête, puis reprend d'un coup là où la page
     * est défilée.
     */
    couvrir(couverte) {
        if (!this.plan) return;
        this.couverte = couverte;
        this.suspendre();
        this.place = this.avancee = this.cible;
        this.animer(0); // demande aussi les images du lieu
        this.dessiner();
        this.demander();
    }

    /** Relit la taille de la toile et le thème, puis refait le plan en gardant la place du visiteur. */
    mesurer() {
        if (!this.ctx) return;
        const { clientWidth: largeur, clientHeight: hauteur } = this.toile;
        if (!largeur || !hauteur) return; // toile cachée (onglet fermé) : remesurée quand elle s'affiche
        const { place } = this;
        const points = densite(largeur, hauteur, window.devicePixelRatio) * this.finesse.valeur;
        this.toile.width = Math.round(largeur * points);
        this.toile.height = Math.round(hauteur * points);
        this.ctx.setTransform(points, 0, 0, points, 0, 0);
        this.points = points;
        this.cadre = this.cadreur(largeur, hauteur);
        this.couleurs = lireCouleurs(this.toile, this.ctx);
        this.police = getComputedStyle(this.toile).fontFamily || 'sans-serif';
        const pas = this.plan?.pas;
        this.plan = this.tracer(this.scenes.length, this.cadre, { genre: this.genre, suite: this.suite, haltes: this.haltes.map((halte) => halte.v) });
        this.couleursDesLignes = this.plan.lignes.map(({ couleur, teinte: rang }) => couleur ?? this.couleurs.lignes[rang % LIGNES] ?? this.couleurs.progression);
        this.colorer();
        this.contenus = [];
        this.duFondVersLAvant = this.plan.scenes.map((_, i) => i).sort((a, b) => this.plan.scenes[b].z - this.plan.scenes[a].z);
        if (this.espace) this.espace.style.height = `${this.plan.hauteurPage}px`;
        if (place === null) {
            if (this.depart !== null) {
                this.allerA(this.depart, { doux: false });
                // Déjà dépassées, encore à l'écran : elles s'ouvrent dès que leurs images sont là, sans qu'on y retourne
                this.plan.scenes.forEach(({ v }, i) => { this.etats[i].vue ||= v <= this.depart; });
            }
            this.avancee = this.cible;
        }
        else if (pas !== this.plan.pas) this.allerA(place, { doux: false });
        this.place = this.cible;
        this.animer(0);
        this.dessiner(); // la nouvelle taille a vidé la toile : pas d'image blanche en attendant la suivante
        this.demander();
    }

    /** Couleur de chaque scène. Posée sur une ligne de couleur, elle en prend la couleur ; la sienne reste celle de son ciel. */
    colorer() {
        this.ciels = this.scenes.map((scene) => versRvb(scene.couleur));
        this.teintes = this.plan.scenes.map(({ ligne }, i) => this.couleursDesLignes[ligne] ?? this.ciels[i] ?? this.couleurs[this.scenes[i].teinte] ?? this.couleurs.progression);
    }

    /** Remplace une scène, qui reste ouverte si elle l'était : l'aperçu de l'admin suit ainsi son formulaire (#604). */
    changerScene(rang, scene) {
        this.scenes[rang] = scene;
        if (!this.plan) return; // toile pas encore mesurée : elle sera lue alors
        this.contenus[rang] = null;
        this.colorer();
        this.demander();
    }

    /** Referme une scène : elle s'ouvre de nouveau si le visiteur est devant. */
    rejouer(rang) {
        this.etats[rang] = etatFerme();
        this.demander();
    }

    /** Montre le mouvement réduit même si l'appareil ne le demande pas, ou cesse de le montrer. */
    reduire(oui) {
        this.immobile = oui;
        this.temps = 0; // la pose de repos des objets
        this.demander();
    }

    /**
     * Où est posé un objet d'une scène, animation à part.
     * @param {number} rang - de la scène
     * @param {number} objet - rang de l'objet dans `scene.objets`
     * @returns {{x: number, y: number, largeur: number}|null} son pied, en px de la toile ; null : pas dessiné (image absente)
     */
    placeDObjet(rang, objet) {
        const presents = (this.scenes[rang].objets ?? []).map(({ image }) => Boolean(this.images.lire(image)));
        const contenu = this.contenus[rang];
        if (!contenu || !presents[objet]) return null;
        const numero = presents.slice(0, objet).filter(Boolean).length;
        const place = contenu.objets.find((o) => o.rang === numero);
        if (!place) return null;
        const { x, z, rayon } = this.plan.scenes[rang];
        const p = projeter(vueDeScene(this.vue, { x, z }), x + place.x * rayon, 0, z + place.z * rayon);
        return { x: p.x, y: p.y, largeur: place.largeur * rayon * p.k };
    }

    /** Souris au-dessus de la toile ; le doigt, lui, sert à défiler. */
    viser(evenement) {
        const avant = this.pointeur;
        this.pointeur = evenement?.pointerType === 'mouse' ? this.surLaToile(evenement) : null;
        if (avant || this.pointeur) this.demander();
    }

    /** Met une scène en valeur, comme la souris : lien de la page survolé ou choisi au clavier ; -1 : aucune. */
    designer(rang) {
        this.designee = rang;
        this.demander();
    }

    /**
     * Médailles gagnées : elles tombent dans l'anneau d'une scène, une fois qu'elle est ouverte, et y restent.
     * @param {number} rang - rang de la scène ; -1 : les retire
     * @param {Array<?string>} [adresses] - image de chaque médaille ; null : une étoile
     */
    recompenser(rang, adresses = []) {
        this.recompense = rang >= 0 && adresses.length ? { rang, adresses, attente: 0, age: 0 } : null;
        this.demander();
    }

    /** Fait tourner la médaille d'une scène sur elle-même ; sans effet en mouvement réduit. */
    tourner(rang) {
        if (this.reduit || !this.etats[rang]?.ouverture) return;
        this.etats[rang].tour = 1;
        const { x, z } = this.plan.scenes[rang];
        this.ondes.push({ x, z, age: 0, couleur: this.teintes[rang] });
        this.demander();
    }

    /** Chute des médailles, d'une image à la suivante ; une onde part de la scène quand la première arrive. */
    avancerMedailles(duree) {
        const { recompense, reduit } = this;
        if (!recompense) return;
        const adresses = recompense.adresses.filter(Boolean);
        this.images.demander(adresses);
        if (reduit) recompense.age = Infinity;
        if (this.etats[recompense.rang].ouverture < 1 || recompense.age === Infinity) return;
        if (this.images.avancement(adresses) < 1 && (recompense.attente += duree) < ATTENTE_MEDAILLES) return;
        const avant = recompense.age;
        recompense.age += duree;
        if (avant >= CHUTE || recompense.age < CHUTE) return;
        const { x, z } = this.plan.scenes[recompense.rang];
        this.ondes.push({ x, z, age: 0, couleur: this.couleurs.recompense });
    }

    surLaToile({ clientX, clientY }) {
        const cadre = this.toile.getBoundingClientRect();
        return { x: clientX - cadre.left, y: clientY - cadre.top };
    }

    /** Rang de la scène sous un point de la toile ; -1 : aucune, ou une scène où rien ne s'ouvre (`inerte`). */
    sceneSous(point) {
        if (!point || !this.plan) return -1;
        const rang = sceneTouchee(this.vue, this.plan.scenes, this.plan.scenes.map((_, i) => this.contenus[i]?.haut ?? 0), point.x, point.y);
        return this.scenes[rang]?.inerte ? -1 : rang;
    }

    /** Rang de la halte sous un point de la toile, une fois apparue ; -1 : aucune. */
    halteSous(point) {
        if (!point || !this.plan) return -1;
        return (this.plan.haltes ?? []).findIndex((halte, i) => this.etatsHaltes[i].ouverture > 0.5 && toucheScene(this.vue, halte, 0, point.x, point.y));
    }

    /** Rang de la scène dont la partie greffée est sous un point de la toile, une fois apparue ; -1 : aucune, ou page sans réponse. */
    partieSous(point) {
        if (!point || !this.plan || !this.auToucherPartie) return -1;
        return this.plan.scenes.findIndex((scene, i) => this.scenes[i].partie && this.etats[i].partie > 0.5 && touchePartie(this.vue, scene, point.x, point.y));
    }

    /** Demande une image, une seule à la fois ; rien quand l'onglet ou la toile est caché. */
    demander() {
        if (this.attente !== null || !this.plan || this.couverte || document.hidden) return;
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
        if (!this.reduit) {
            this.temps += duree;
            if (this.avant !== null && this.finesse.noter((heure - this.avant) / 1000)) this.mesurer();
        }
        this.avant = heure;
        this.place = this.cible;
        this.avancee = suivre(this.avancee, this.place, duree, this.reduit);
        this.animer(duree);
        this.dessiner();
        // En mouvement réduit, rien ne bouge tout seul : la prochaine image attend un geste, ou une image qui arrive
        if (this.reduit) this.avant = null;
        else this.demander();
    }

    get vue() {
        return placerCamera(this.cadre, 0, -this.plan.ecart * this.avancee);
    }

    /** Images à charger, ouverture et mise en valeur des scènes. */
    animer(duree) {
        const { plan, reduit, scenes } = this;
        const approche = APPROCHE[this.cadre.large ? 'large' : 'debout'];
        const halteVisee = this.halteSous(this.pointeur);
        const partieVisee = halteVisee >= 0 ? -1 : this.partieSous(this.pointeur);
        const visee = halteVisee >= 0 || partieVisee >= 0 ? -1 : this.sceneSous(this.pointeur);
        const curseur = (visee >= 0 && this.auToucher) || (halteVisee >= 0 && this.auToucherHalte) || partieVisee >= 0 ? 'pointer' : '';
        if (this.toile.style.cursor !== curseur) this.toile.style.cursor = curseur;
        this.ondes = reduit ? [] : this.ondes.filter((onde) => (onde.age += duree) < DUREE_ONDE);
        (plan.haltes ?? []).forEach((place, i) => {
            const etat = this.etatsHaltes[i];
            const ouverte = Boolean(this.haltes[i].ouverte);
            if (ouverte && etat.levee === 0 && !reduit) this.ondes.push({ x: place.x, z: place.z, age: 0, couleur: this.couleurs.recompense });
            avancerHalte(etat, { proche: Math.abs(this.avancee - place.v) < APPROCHE_HALTE, ouverte, survolee: i === halteVisee, duree, reduit });
        });
        plan.scenes.forEach((place, i) => {
            const loin = Math.abs(this.avancee - place.v);
            const adresses = imagesDe(scenes[i]);
            if (loin < AVANCE_IMAGES) this.images.demander(adresses);
            const etat = this.etats[i];
            const fermee = etat.ouverture === 0;
            avancerScene(etat, { proche: loin < approche, charge: this.images.avancement(adresses), survolee: i === visee || i === this.designee, partie: Boolean(scenes[i].partie || scenes[i].rendezVous), duree, reduit });
            if (fermee && etat.ouverture > 0 && !reduit) this.ondes.push({ x: place.x, z: place.z, age: 0, couleur: this.teintes[i] });
            if (loin > OUBLI) this.contenus[i] = null;
            else if (etat.prete) this.preparer(i, adresses);
        });
        this.avancerMedailles(duree);
    }

    /** Prépare le dessin d'une scène, et le refait si une image en retard est arrivée. */
    preparer(i, adresses) {
        const lire = (adresse) => this.images.lire(adresse);
        const presentes = adresses.filter(lire).length;
        if (this.contenus[i]?.presentes === presentes) return;
        this.contenus[i] = { presentes, ...preparerScene(this.scenes[i], lire, this.cadre.echelle * this.points, this.plan.scenes[i].rayon) };
    }

    dessiner() {
        const { ctx, plan, cadre, couleurs, avancee, teintes, temps, vue, police } = this;
        ctx.fillStyle = teinte(this.fond());
        ctx.fillRect(0, 0, cadre.largeur, cadre.hauteur);
        dessinerSol(ctx, vue, { couleurs, scenes: plan.scenes, pointeur: this.reduit ? null : this.pointeur, ondes: this.ondes });
        plan.lignes.forEach((ligne, i) => {
            const couleur = this.couleursDesLignes[i];
            dessinerLigne(ctx, vue, ligne, couleur, avancee);
            if (ligne.nom) dessinerNom(ctx, vue, ligne.nom, couleur, temps + i);
            if (ligne.arrivee) dessinerArrivee(ctx, vue, ligne.arrivee, couleur, couleurs, this.exploree(ligne));
            const repere = dessinerRepere(ctx, vue, plan, ligne, { couleur, eclat: couleurs.eclat, avancee, temps });
            if (repere && this.joueur && (plan.tourATour || i === this.ligneDuJoueur)) dessinerJoueur(ctx, vue, repere, this.joueur, couleurs);
        });
        (plan.haltes ?? []).forEach((halte, i) => dessinerHalte(ctx, vue, halte, this.etatsHaltes[i], { couleurs, temps, police }));
        for (const i of this.duFondVersLAvant) {
            const place = plan.scenes[i];
            const loin = Math.abs(avancee - place.v);
            const autour = (devant) => dessinerPresents(ctx, vue, place, this.scenes[i].presents, devant, {
                couleur: teintes[i], couleurs, temps, loin, police, ouverture: this.etats[i].ouverture,
            });
            autour(false);
            dessinerScene(ctx, vue, place, this.contenus[i], this.etats[i], {
                couleur: teintes[i], ciel: this.ciels[i] ?? teintes[i], couleurs, temps, segments: segments(this.scenes[i].progression), loin,
            });
            if (this.recompense?.rang === i && this.etats[i].ouverture === 1) {
                const images = this.recompense.adresses.map((adresse) => adresse && this.images.lire(adresse));
                dessinerMedailles(ctx, vue, place, { age: this.recompense.age, images }, { couleurs, temps });
            }
            autour(true);
            const { partie, rendezVous } = this.scenes[i];
            if (partie) dessinerPartie(ctx, vue, place, partie, this.etats[i].partie, { couleurs, temps });
            else if (rendezVous) dessinerRendezVous(ctx, vue, place, rendezVous, this.etats[i].partie, { couleurs, temps });
        }
        this.auDessin?.({ plan, vue, avancee, etats: this.etats });
    }

    /** Vrai si tous les jeux d'une ligne sont explorés : son arrivée s'allume. */
    exploree({ rangs }) {
        return rangs.length > 0 && rangs.every((rang) => this.scenes[rang].progression?.length && this.scenes[rang].progression.every((etat) => etat === 'termine'));
    }

    /** Fond du thème, à peine teinté par la scène la plus proche ; par la scène de départ s'il y a plusieurs lignes. */
    fond() {
        const { teintes, avancee, couleurs } = this;
        if (!teintes.length) return couleurs.fond;
        if (this.plan.scenes[0].ligne === -1) return melangerCouleurs(couleurs.fond, teintes[0], TEINTE_FOND);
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
        this.images.arreter();
        this.contenus = [];
        this.plan = null;
        this.ctx = null;
    }
}
