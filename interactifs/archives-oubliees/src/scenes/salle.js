/*
 * Scène Phaser de la salle : dessine le monde (src/monde) et le personnage. Elle ne décide de rien : positions,
 * collisions, profondeur et objets à portée sont calculés par les modules du monde, testés sans Phaser.
 *
 * Aucune entrée Phaser (clavier, souris, toucher désactivés dans la configuration du jeu) : les commandes viennent du
 * DOM (src/interface/commandes.js), ce qui laisse Espace et Entrée aux <button> de la page.
 */
import * as Phaser from 'phaser';
import { lireCarte } from '../monde/carte.js';
import { deplacer } from '../monde/collisions.js';
import { PROFONDEUR_SOL, profondeurPoint, profondeurTuile } from '../monde/profondeur.js';
import { TUILE, directionMonde, orientation, versEcran } from '../monde/projection.js';
import { objetAPortee } from '../monde/interactions.js';
import { bornesCamera, rectangleSalle, zoomPourVue } from '../monde/camera.js';

/** Rayon du personnage au sol et portée d'interaction (unités de tuile). */
export const RAYON = 0.28;
export const PORTEE = 0.6;
const HAUTEUR_MURS = 96;
const IMAGES_PAR_FACE = 8; // planche du personnage : 8 images par rangée (face, puis dos)

export class SalleScene extends Phaser.Scene {
    /**
     * @param {object} options
     * @param {() => {x: number, y: number, intensite: number}} options.direction direction demandée à l'écran
     * @param {(objet: object|null) => void} options.surPortee objet à portée qui change
     * @param {(monde: object) => void} options.surPret le monde est chargé
     * @param {number} options.vitesse tuiles par seconde
     * @param {boolean} options.reduit prefers-reduced-motion
     */
    constructor(options) {
        super({ key: 'salle' });
        this.options = options;
        this.figee = false;
        this.aPortee = null;
        this.orient = 'so';
        this.interactionJusqua = 0;
    }

    preload() {
        this.load.tilemapTiledJSON('salle', 'cartes/salle-archives.json');
        this.load.image('sol', 'graphismes/sol.png');
        this.load.spritesheet('blocs', 'graphismes/blocs.png', { frameWidth: 64, frameHeight: 128 });
        this.load.spritesheet('personnage', 'graphismes/personnage.png', { frameWidth: 32, frameHeight: 48 });
        this.load.image('loupe', 'graphismes/loupe.png');
    }

    create() {
        const { reduit } = this.options;
        this.monde = lireCarte(this.cache.tilemap.get('salle').data);

        // Sol : calque Tiled dessiné par Phaser. Phaser place une tuile par le coin de son rectangle, la projection par
        // la pointe du losange : décalage d'une demi-tuile (voir src/monde/projection.js).
        const carte = this.make.tilemap({ key: 'salle' });
        carte.createLayer('sol', carte.addTilesetImage('sol', 'sol'), -TUILE.largeur / 2, 0).setDepth(PROFONDEUR_SOL);

        // Murs, meubles et objets : une image par tuile, posée par sa base (pointe basse du losange) et triée en profondeur
        this.imagesObjets = new Map();
        for (const d of this.monde.decors) {
            const base = versEcran(d.tx + 1, d.ty + 1);
            const image = this.add.image(base.x, base.y, 'blocs', d.indice).setOrigin(0.5, 1).setDepth(profondeurTuile(d.tx, d.ty));
            const objet = this.monde.objets.find((o) => o.tx === d.tx && o.ty === d.ty);
            if (objet) this.imagesObjets.set(objet.id, image);
        }

        // Indications des objets interactifs : losange au sol (à portée) et loupe au-dessus (pas encore examiné)
        this.surlignage = this.add.graphics().setDepth(PROFONDEUR_SOL + 1).setVisible(false);
        this.loupes = new Map();
        for (const o of this.monde.objets) {
            const haut = versEcran(o.tx + 0.5, o.ty + 0.5);
            const loupe = this.add.image(haut.x, haut.y - 84, 'loupe').setDepth(profondeurTuile(o.tx, o.ty) + 1);
            if (!reduit) {
                this.tweens.add({ targets: loupe, y: loupe.y - 4, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
            }
            this.loupes.set(o.id, loupe);
        }

        // Personnage
        this.position = { ...this.monde.depart };
        const depart = versEcran(this.position.x, this.position.y);
        this.joueur = this.add.sprite(depart.x, depart.y, 'personnage', 0).setOrigin(0.5, 44 / 48);
        this.creerAnimations();
        this.joueur.play('repos-face');
        // Silhouette : la même image, translucide, au-dessus de tout. Invisible quand le personnage est à découvert
        // (elle se confond avec lui), elle le montre quand un meuble le cache.
        this.silhouette = this.add.sprite(depart.x, depart.y, 'personnage', 0).setOrigin(0.5, 44 / 48).setAlpha(0.35)
            .setDepth(Number.MAX_SAFE_INTEGER);
        this.placerJoueur();

        // Caméra : suit le joueur, bornée à la salle, zoom selon la taille de la vue
        this.salle = rectangleSalle(this.monde, HAUTEUR_MURS, TUILE.largeur / 2);
        this.cameras.main.startFollow(this.joueur, true, reduit ? 1 : 0.12, reduit ? 1 : 0.12);
        this.cadrer();
        this.scale.on('resize', () => this.cadrer());

        this.options.surPret?.(this.monde);
    }

    creerAnimations() {
        const faces = [['face', 0], ['dos', IMAGES_PAR_FACE]];
        for (const [nom, debut] of faces) {
            const images = (de, a) => this.anims.generateFrameNumbers('personnage', { start: debut + de, end: debut + a });
            this.anims.create({ key: `repos-${nom}`, frames: images(0, 1), frameRate: 2, repeat: -1 });
            this.anims.create({ key: `marche-${nom}`, frames: images(2, 5), frameRate: 8, repeat: -1 });
            this.anims.create({ key: `interaction-${nom}`, frames: images(6, 7), frameRate: 6, repeat: 0 });
        }
    }

    cadrer() {
        const camera = this.cameras.main;
        const { width, height } = this.scale.gameSize;
        const zoom = zoomPourVue(width, height);
        camera.setZoom(zoom);
        const b = bornesCamera(this.salle, width, height, zoom);
        camera.setBounds(b.x, b.y, b.largeur, b.hauteur);
    }

    /** Fige le personnage (panneau d'examen ouvert) ou le libère. */
    figer(oui) {
        this.figee = oui;
    }

    /** Geste d'interaction du personnage (quelques dixièmes de seconde). */
    interagir() {
        this.interactionJusqua = this.time.now + 450;
        this.joueur.play(`interaction-${this.orient[0] === 's' ? 'face' : 'dos'}`, true);
    }

    /** L'objet a été examiné : sa loupe disparaît. */
    marquerExamine(id) {
        const loupe = this.loupes.get(id);
        if (loupe) {
            this.tweens.killTweensOf(loupe);
            loupe.setVisible(false);
        }
    }

    placerJoueur() {
        const e = versEcran(this.position.x, this.position.y);
        this.joueur.setPosition(e.x, e.y).setDepth(profondeurPoint(this.position.x, this.position.y));
    }

    update(_temps, delta) {
        const dt = Math.min(delta, 100) / 1000; // un onglet en arrière-plan ne fait pas traverser les murs
        const demande = this.figee ? { x: 0, y: 0, intensite: 0 } : this.options.direction();
        const dir = directionMonde(demande.x, demande.y);
        const pas = this.options.vitesse * demande.intensite * dt;
        const bouge = pas > 0 && (dir.x !== 0 || dir.y !== 0);
        if (bouge) {
            const p = deplacer(this.monde, this.position, dir.x * pas, dir.y * pas, RAYON);
            this.position = { x: p.x, y: p.y };
            this.orient = orientation(dir, this.orient);
            this.placerJoueur();
        }
        this.animer(bouge);
        this.silhouette.setFrame(this.joueur.frame.name).setFlipX(this.joueur.flipX).setPosition(this.joueur.x, this.joueur.y);
        this.suivrePortee();
    }

    animer(bouge) {
        const face = this.orient[0] === 's' ? 'face' : 'dos';
        // Les images sont dessinées tournées vers la droite : retournées pour la gauche
        this.joueur.setFlipX(this.orient[1] === 'o');
        if (this.time.now < this.interactionJusqua && !bouge) return;
        this.joueur.play(`${bouge ? 'marche' : 'repos'}-${face}`, true);
    }

    suivrePortee() {
        const objet = objetAPortee(this.monde.objets, this.position.x, this.position.y, PORTEE);
        if (objet === this.aPortee) return;
        this.aPortee = objet;
        this.surlignage.clear().setVisible(Boolean(objet));
        for (const [id, image] of this.imagesObjets) image.setTint(objet?.id === id ? 0xfff2c0 : 0xffffff);
        if (objet) {
            const pts = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([x, y]) => versEcran(objet.tx + x, objet.ty + y));
            this.surlignage.lineStyle(2, 0x60dce6, 1).fillStyle(0x60dce6, 0.25);
            this.surlignage.fillPoints(pts, true).strokePoints(pts, true);
        }
        this.options.surPortee?.(objet);
    }
}
