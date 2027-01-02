/*
 * La carte en relief (#876) : charge le fond, dessine, et fait avancer la caméra vers l'avancée demandée par la page (`cible`). Elle ne
 * dessine que lorsque quelque chose bouge. Rien de la page ici : elle reçoit la vue après chaque image (`auDessin`) et y pose ses textes.
 */
import { creerMoteur } from './moteur.js';
import { borner, ecartAngle, lisser, melanger } from './outils.js';
import { lireRelief } from './relief.js';
import { RAYON_REPERE, creerProgrammes, creerScene, lireCote } from './scene.js';
import { GROS, VUE, avancerTrajet, cameraDuTour, dureeDuTrajet, grossir, preparerTour, tailleChoisie } from './tour.js';
import { projeter, regarder } from './vue.js';

/** Plongée vers un lieu, puis retour, en secondes. */
const PLONGEE = 2, REMONTEE = 0.9;
/** Écart, en lieux, au-delà duquel la caméra vole droit au but au lieu de refaire le tour. */
const SAUT = 1.6;

const lire = async (adresse) => {
    const reponse = await fetch(adresse);
    if (!reponse.ok) throw new Error(`${adresse} : ${reponse.status}`);
    return reponse;
};
// Pixels tels quels : traits.webp contient des distances, pas des couleurs
const image = async (adresse) => createImageBitmap(await (await lire(adresse)).blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });

/**
 * @param {HTMLCanvasElement} toile
 * @param {Object} options
 * @param {Array} options.lieux - `{ latitude, longitude, repere, ouvert }`, dans l'ordre du tour
 * @param {{carte: Object, adresses: Object, reperes: Object}} options.fond - voir `App\Portail\Cartes::page()`
 * @param {{fond: number[], accent: number[]}} options.couleurs - de 0 à 1
 * @param {() => number} options.cible - avancée voulue
 * @param {(etat: Object) => void} options.auDessin
 * @param {() => void} options.auRepos - plus rien ne bouge
 * @param {() => void} options.abandonner - appareil trop lent, ou 3D perdue : à la page de montrer la carte fixe
 * @returns {Promise<?Maquette>} null : pas de 3D sur cet appareil
 */
export async function creerMaquette(toile, options) {
    const { lieux, fond: { carte, adresses, reperes } } = options;
    const moteur = creerMoteur(toile);
    if (!moteur) return null;
    const programmes = creerProgrammes(moteur, { nombre: lieux.length, cote: carte.cote / 100 });
    const [traits, terre, tampon] = await Promise.all([image(adresses.traits), image(adresses.terre), lire(adresses.hauteurs).then((r) => r.arrayBuffer())]);
    const cote = lireCote(traits, carte.cote / 100);
    const tour = preparerTour(lieux, carte, (x, z) => cote(x, z) > 2);
    const scene = creerScene(moteur, programmes, { tour, relief: lireRelief(tampon, carte), images: { traits, terre }, cote, reperes });
    traits.close();
    terre.close();
    return new Maquette(toile, moteur, scene, tour, options);
}

class Maquette {
    constructor(toile, moteur, scene, tour, { cible, couleurs, auDessin, auRepos, abandonner }) {
        Object.assign(this, { toile, moteur, scene, tour, cible, couleurs, auDessin, auRepos, abandonner });
        this.ecran = null;
        this.camera = null;
        this.vol = null;
        this.trajet = null;
        this.sens = 0;
        this.plongee = 0;
        this.cachee = false;
        this.finesse = 1;
        this.lent = 0;
        this.tresLent = 0;
        this.leves = new Float32Array(scene.nombre);
        this.arrives = new Float32Array(scene.nombre); // part du grossissement de chaque lieu
        this.gros = new Float32Array(scene.nombre).fill(1);
        this.tailles = this.tour.lieux.map((_, i) => tailleChoisie(this.tour.lieux, i));
        this.partirDe(cible());
        this.perdue = (event) => { event.preventDefault(); this.abandonner(); };
        toile.addEventListener('webglcontextlost', this.perdue);
    }

    /** Commence devant ce lieu : ceux d'avant sont déjà levés, lui se lève à l'arrivée. */
    partirDe(v) {
        Object.assign(this, { v, vMax: v, vu: v - 0.3 });
        this.leves.forEach((_, i) => { if (i < v) this.leves[i] = 1; });
    }

    /** `libre(v)` : partie de l'écran que rien ne cache, à l'avancée `v`. */
    cadrer({ largeur, hauteur, libre }) {
        // Au doigt, 1,6 suffit : un tiers de points en moins à dessiner qu'à 2, sans différence visible
        const densite = Math.min(window.devicePixelRatio || 1, window.matchMedia('(pointer: coarse)').matches ? 1.6 : 2) * this.finesse;
        this.ecran = { largeur, hauteur, libre, densite };
        this.moteur.taille(Math.round(largeur * densite), Math.round(hauteur * densite));
        this.demander();
    }

    demander() {
        if (!this.demandee && !this.cachee && !this.arretee && this.ecran) this.demandee = requestAnimationFrame((t) => this.dessiner(t));
    }

    /** Une présentation recouvre la page : plus rien n'est dessiné dessous. */
    cacher(cachee) {
        this.cachee = cachee;
        this.derniere = 0;
        this.demander();
    }

    /** Descend vers le lieu ; la promesse vaut faux si on a changé d'avis en route. */
    plonger() {
        this.sens = 1;
        this.demander();
        return new Promise((fini) => { this.finPlongee = fini; });
    }

    /** Remonte d'un lieu, d'où qu'en soit la plongée. `toutEnBas` : on revient d'une présentation. */
    remonter(toutEnBas = false) {
        if (toutEnBas) this.plongee = 1;
        this.sens = this.plongee ? -1 : 0;
        this.finPlongee?.(false);
        this.finPlongee = null;
        this.demander();
    }

    /** Parcourt le tour jusqu'à ce lieu, comme un glissement ; la page y est déjà (`cible`). La faire défiler en route reprend la main. */
    parcourir(a) {
        this.vol = null;
        this.trajet = { de: this.v, a, part: 0 };
        this.demander();
    }

    /** Vole droit vers un lieu éloigné, sans refaire tout le tour en accéléré. */
    voler(v) {
        if (!this.camera) return;
        const i = Math.round(v), { x, z } = this.tour.lieux[i];
        this.vol = { de: { ...this.camera }, debut: performance.now(), duree: 1100 + 160 * Math.min(6, Math.hypot(this.camera.x - x, this.camera.z - z)) };
        this.v = v;
        this.demander();
    }

    arreter() {
        this.arretee = true;
        cancelAnimationFrame(this.demandee);
        this.finPlongee?.(false);
        this.toile.removeEventListener('webglcontextlost', this.perdue);
        this.moteur.arreter();
    }

    /**
     * Image moins fine si l'appareil peine, sans revenir en arrière ; à moins de 20 images par seconde malgré cela, la carte fixe prend le relais.
     * 30 images par seconde (téléphone en économie d'énergie) n'est pas lent.
     */
    surveiller(ecoule) {
        this.lent = ecoule > 0.036 ? this.lent + 1 : Math.max(0, this.lent - 0.5);
        if (this.lent > (ecoule > 0.08 ? 5 : 14) && this.finesse > 0.5) {
            this.finesse = ecoule > 0.08 ? 0.5 : Math.max(0.5, this.finesse - 0.17);
            this.lent = -20;
            this.cadrer(this.ecran);
        }
        // Au plus fin possible seulement ; une longue pause (onglet caché) ne compte pas
        this.tresLent = this.finesse <= 0.5 && ecoule > 0.05 && ecoule < 2 ? this.tresLent + 1 : Math.max(0, this.tresLent - 1);
        return this.tresLent <= 16;
    }

    avancer(dt) {
        const but = this.cible(), { lieux } = this.tour;
        if (this.trajet && Math.abs(but - this.trajet.a) > 0.3) this.trajet = null; // le visiteur fait défiler
        if (!this.trajet && Math.abs(but - this.v) > SAUT && !this.vol) this.voler(but);
        const avant = this.v;
        if (this.trajet) {
            this.trajet.part += dt / dureeDuTrajet(this.trajet.de, this.trajet.a);
            this.v = avancerTrajet(this.trajet, this.trajet.part);
            if (this.trajet.part >= 1) this.trajet = null;
        } else this.v += (but - this.v) * (1 - Math.exp(-dt * 8));
        if (Math.abs(but - this.v) < 0.0004) this.v = but;
        let bouge = this.v !== avant || Boolean(this.trajet);
        this.vMax = Math.max(this.vMax, this.v);
        const vu = this.vMax + 0.72 + VUE.avance;
        if (this.vu < vu) { this.vu = Math.min(vu, this.vu + dt * Math.max(0.9, (vu - this.vu) * 4)); bouge = true; }
        lieux.forEach((_, i) => { if (i < this.vMax + 0.6 + VUE.avance && this.leves[i] < 1) { this.leves[i] = Math.min(1, this.leves[i] + dt * 2.2); bouge = true; } });
        lieux.forEach((_, i) => {
            const vise = !this.vol && Math.abs(this.v - i) < 0.3 ? 1 : 0;
            if (this.arrives[i] === vise) return;
            this.arrives[i] = borner(this.arrives[i] + (vise ? dt : -dt) / GROS.duree, 0, 1);
            this.gros[i] = grossir(this.arrives[i], this.tailles[i]);
            bouge = true;
        });
        if (this.sens && !this.trajet) { this.plongee = borner(this.plongee + (this.sens * dt) / (this.sens > 0 ? PLONGEE : REMONTEE), 0, 1); bouge = true; }
        return bouge;
    }

    /** Caméra de cette image : celle du tour, puis le vol et la plongée en cours. */
    placerCamera(t) {
        const c = cameraDuTour(this.tour, this.v), lieu = this.tour.lieux[c.proche];
        let camera = { ...c, y: melanger(lieu.y, 0.02, lisser(c.ecart * 2)) };
        if (this.vol) {
            const { de, debut, duree } = this.vol, s = borner((t - debut) / duree, 0, 1), e = lisser(s);
            const arc = Math.sin(Math.PI * e) * Math.min(3.2, Math.hypot(de.x - camera.x, de.z - camera.z) * 0.5);
            camera = {
                ...camera, x: melanger(de.x, camera.x, e), y: melanger(de.y, camera.y, e), z: melanger(de.z, camera.z, e),
                cap: camera.cap - ecartAngle(camera.cap - de.cap) * (1 - e), recul: melanger(de.recul, camera.recul, e) + arc, site: melanger(de.site, camera.site, e) + arc * 0.06,
            };
            if (s >= 1) this.vol = null;
        }
        if (this.plongee) {
            const e = this.plongee ** 2 * (3 - 2 * this.plongee);
            camera.recul = melanger(camera.recul, 0.3, e); camera.site = melanger(camera.site, 0.42, e); camera.y += 0.07 * e;
        }
        return camera;
    }

    dessiner(t) {
        this.demandee = 0;
        const ecoule = this.derniere ? (t - this.derniere) / 1000 : 0.016;
        this.derniere = t;
        if (!this.surveiller(ecoule)) return this.abandonner();
        let bouge = this.avancer(Math.min(0.05, ecoule)) || Boolean(this.vol);
        const { ecran, tour: { lieux } } = this, camera = this.camera = this.placerCamera(t);
        const vue = this.vue = regarder(camera, { ...ecran, libre: ecran.libre(this.v) }), lieu = lieux[camera.proche];
        this.moteur.dessiner(this.scene.objets, {
            uVue: vue.matrice, uOeil: [vue.oeil.x, vue.oeil.y, vue.oeil.z], uFond: this.couleurs.fond, uAccent: this.couleurs.accent, uRecul: vue.recul, uPixel: vue.pixel / ecran.densite,
            uLieu: [lieu.x, lieu.z, camera.proche, 1 - lisser(camera.ecart, 0.28, 0.5)], uLeves: this.leves, uGros: this.gros, uTaille: VUE.repere, uVu: this.vu, uAvancee: this.v + 0.0001,
        });
        this.auDessin({ camera, v: this.v, proche: camera.proche, vers: this.trajet?.a ?? camera.proche, ecart: camera.ecart, vole: Boolean(this.vol), sens: this.sens, plongee: this.plongee });
        if (this.sens > 0 && this.plongee >= 1) {
            this.sens = 0;
            this.finPlongee?.(true);
            this.finPlongee = null;
            bouge = false;
        } else if (this.sens < 0 && this.plongee <= 0) this.sens = 0;
        if (bouge) return this.demander();
        this.derniere = 0;
        this.auRepos();
    }

    /**
     * Repères visibles à l'écran : pied du lieu, demi-largeur et hauteur, en px ; `loin` : distance à la caméra.
     * @returns {Array<{i: number, x: number, y: number, r: number, haut: number, loin: number}>}
     */
    reperes(visible) {
        const { vue, ecran } = this, parUnite = 1 / vue.pixel; // pixels par unité, à une unité de distance
        return this.tour.lieux.flatMap((l, i) => {
            if (this.leves[i] < 0.6) return [];
            const p = projeter(vue, l.x, l.y, l.z), s = projeter(vue, l.x, l.y + RAYON_REPERE * 1.5 * VUE.repere * this.gros[i], l.z);
            if (!p.devant || p.w > vue.recul * 2.3 || p.x < 0 || p.x > ecran.largeur || p.y < 0 || s.y > visible) return [];
            return [{ i, x: p.x, y: p.y, r: (RAYON_REPERE * 1.05 * VUE.repere * this.gros[i] * parUnite) / p.w, haut: Math.max(8, p.y - s.y), loin: p.w }];
        });
    }
}
