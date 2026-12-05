/*
 * Scène Phaser de la salle : dessine le monde (src/monde) et le personnage. Elle ne décide de rien : positions,
 * collisions, profondeur et objets à portée sont calculés par les modules du monde, testés sans Phaser.
 *
 * Aucune entrée Phaser (clavier, souris, toucher désactivés dans la configuration du jeu) : les commandes viennent du
 * DOM (src/interface/commandes.js), ce qui laisse Espace et Entrée aux <button> de la page.
 */
import * as Phaser from 'phaser';
import { imagesTilesets, lireCarte } from '../monde/carte.js';
import { deplacer, estLibre } from '../monde/collisions.js';
import { PROFONDEUR_SOL, profondeurPoint, profondeurTuile } from '../monde/profondeur.js';
import { TUILE, directionMonde, orientation, versEcran, versMonde } from '../monde/projection.js';
import { objetAPortee } from '../monde/interactions.js';
import { imageEffets, lireEffets, planEffets, pointPoussiere } from '../monde/effets.js';
import { DUREE_INTERACTION, IMAGE, animationDe, definitions } from '../monde/animation.js';
import { arrivee } from '../monde/salles.js';
import { bornesCamera, rectangleSalle, zoomPourVue } from '../monde/camera.js';
import { creerSuivi } from '../reseau/interpolation.js';
import { TEINTES, departDe } from '../reseau/equipe.js';
import { creerFileSignaux } from '../reseau/signaux.js';
import { libelleJoueur, libelleMoi } from '../reseau/voix.js';

/** Rayon du personnage au sol et portée d'interaction (unités de tuile). */
export const RAYON = 0.28;
export const PORTEE = 0.6;
const HAUTEUR_MURS = 96;
/** Origine des sprites du personnage : ses pieds (src/monde/animation.js) ; hauteur de l'étiquette au-dessus. */
const ORIGINE_Y = IMAGE.pieds / IMAGE.hauteur;
const HAUT_ETIQUETTE = 48;

export class SalleScene extends Phaser.Scene {
    /**
     * @param {object} options
     * @param {() => {x: number, y: number, intensite: number}} options.direction direction demandée à l'écran
     * @param {(objet: object|null) => void} options.surPortee objet à portée qui change
     * @param {(monde: object) => void} options.surPret le monde est chargé
     * @param {number} options.vitesse tuiles par seconde
     * @param {boolean} options.reduit prefers-reduced-motion
     * @param {number} [options.avatar] avatar du joueur (multijoueur, teinte du personnage)
     * @param {string} [options.libelle] libellé du joueur, affiché au-dessus de lui (multijoueur)
     * @param {number} [options.delaiInterpolation] retard d'affichage des autres joueurs (ms)
     * @param {(position: {x: number, y: number}, dir: {x: number, y: number}, orient: string, bouge: boolean) => void} [options.surDeplacement]
     *        appelé à chaque image (multijoueur : l'émetteur décide s'il faut envoyer la position)
     * @param {{id: string, carte: string}} options.salle salle de départ (#263) ; `changerSalle()` en change
     */
    constructor(options) {
        super({ key: 'salle' });
        this.options = options;
    }

    /**
     * (Re)démarrage de la scène : dans la salle de départ, ou dans `donnees.salle` en venant de la salle
     * `donnees.origine` après une porte (#263). Tout ce qui est propre à une salle repart de zéro (les autres joueurs y
     * sont redessinés).
     */
    init(donnees = {}) {
        this.salleCourante = donnees.salle ?? this.options.salle;
        this.origine = donnees.origine ?? null;
        this.figee = false;
        this.aPortee = null;
        this.orient = donnees.orient ?? 'so';
        this.interactionJusqua = 0;
        this.victoire = false;
        /** Autres joueurs (multijoueur) : nom → { sprite, etiquette, suivi, present }. */
        this.autres = new Map();
        this.fileSignaux = creerFileSignaux();
        /** Signaux dessinés : clé → objets Phaser. */
        this.dessinsSignaux = new Map();
        this.monde = null;
        /** Messages vocaux (#293) : coéquipier qu'on entend, et si l'on parle soi-même (gardé d'une salle à l'autre). */
        this.parole ??= { qui: null, moi: false };
    }

    /** Clé de la carte de la salle dans le cache de Phaser (chargée une fois). */
    get cleCarte() {
        return `carte-${this.salleCourante.id}`;
    }

    /** Passe dans une autre salle (#263) : la scène redémarre avec sa carte, le joueur devant la porte du retour. */
    changerSalle(salle, { origine } = {}) {
        this.scene.restart({ salle, origine, orient: this.orient });
    }

    preload() {
        // Décors de la salle (#264) : images des tilesets déclarées par sa carte, chargées une fois la carte lue
        const chargerDecors = (json) => {
            const images = imagesTilesets(json, this.salleCourante.carte);
            this.cleSol = `sol:${images.sol}`;
            this.cleBlocs = `blocs:${images.blocs}`;
            if (!this.textures.exists(this.cleSol)) this.load.image(this.cleSol, images.sol);
            if (!this.textures.exists(this.cleBlocs)) this.load.spritesheet(this.cleBlocs, images.blocs, { frameWidth: 64, frameHeight: 128 });
            // Torches (#264) : appliques et flammes, rangées avec les tuiles hautes de la salle
            this.cleEffets = lireEffets(json).some((e) => e.effet === 'torche') ? `effets:${imageEffets(images)}` : null;
            if (this.cleEffets && !this.textures.exists(this.cleEffets)) {
                this.load.spritesheet(this.cleEffets, imageEffets(images), { frameWidth: 64, frameHeight: 128 });
            }
        };
        if (this.cache.tilemap.exists(this.cleCarte)) chargerDecors(this.cache.tilemap.get(this.cleCarte).data);
        else {
            this.load.tilemapTiledJSON(this.cleCarte, this.salleCourante.carte);
            // La carte n'est mise en cache qu'à la fin du chargement : son contenu arrive avec l'événement
            this.load.once(`filecomplete-tilemapJSON-${this.cleCarte}`, (cle, type, json) => chargerDecors(json));
        }
        // Personnage rendu dans Blender (#264) : planche des animations, et son manteau seul, teinté par joueur
        const cadre = { frameWidth: IMAGE.largeur, frameHeight: IMAGE.hauteur };
        this.load.spritesheet('personnage', 'graphismes/personnage.png', cadre);
        this.load.spritesheet('personnage-vetement', 'graphismes/personnage-vetement.png', cadre);
        this.load.image('loupe', 'graphismes/loupe.png');
    }

    /**
     * Effets d'ambiance de la salle (#264, src/monde/effets.js) : torches (applique, flamme et halo ; la flamme vacille
     * sauf avec prefers-reduced-motion), poussière en suspension et étincelles (absentes avec prefers-reduced-motion).
     * Halo et grains sont dessinés ici (aucune image de plus).
     */
    creerEffets(reduit) {
        const plan = planEffets(lireEffets(this.cache.tilemap.get(this.cleCarte).data), { reduit });
        const texture = (cle, taille, dessiner) => {
            if (this.textures.exists(cle)) return;
            const g = this.make.graphics({ x: 0, y: 0 }, false);
            dessiner(g);
            g.generateTexture(cle, taille, taille);
            g.destroy();
        };
        texture('halo', 64, (g) => {
            for (let r = 32; r > 0; r -= 2) g.fillStyle(0xffa64a, 0.035).fillCircle(32, 32, r);
        });
        texture('grain', 3, (g) => g.fillStyle(0xfff1d0, 1).fillRect(0, 0, 2, 2));
        texture('eclat', 5, (g) => g.fillStyle(0xbff6ff, 1).fillRect(2, 0, 1, 5).fillRect(0, 2, 5, 1));

        for (const t of plan.torches) {
            this.add.image(t.base.x, t.base.y, this.cleEffets, t.applique).setOrigin(0.5, 1).setDepth(t.profondeur);
            const flamme = this.add.image(t.base.x, t.base.y, this.cleEffets, t.imageFlamme)
                .setOrigin(0.5, 1).setDepth(t.profondeur + 0.1);
            const halo = this.add.image(t.flamme.x, t.flamme.y, 'halo').setBlendMode(Phaser.BlendModes.ADD)
                .setDepth(t.profondeur + 0.2).setScale(1.5).setAlpha(0.8);
            if (!t.anime) continue;
            const duree = 140 + Math.floor(Math.random() * 120);
            this.tweens.add({ targets: halo, alpha: 1, scale: 1.7, duration: duree, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
            this.tweens.add({ targets: flamme, alpha: 0.82, duration: duree * 0.7, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
        }
        if (plan.poussiere) {
            const surface = this.monde.largeur * this.monde.hauteur;
            this.add.particles(0, 0, 'grain', {
                emitZone: { type: 'random', source: { getRandomPoint: (p) => Object.assign(p, pointPoussiere(this.monde)) } },
                lifespan: 7000,
                frequency: Math.max(60, Math.round(24000 / surface)),
                speedX: { min: -3, max: 3 },
                speedY: { min: -5, max: 1 },
                alpha: { values: [0, 0.45, 0] },
                scale: { min: 0.5, max: 1 },
            }).setDepth(Number.MAX_SAFE_INTEGER - 2);
        }
        for (const e of plan.etincelles) {
            this.add.particles(e.x, e.y, 'eclat', {
                emitZone: { type: 'random', source: new Phaser.Geom.Circle(0, 0, e.rayon) },
                lifespan: 900,
                frequency: 260,
                alpha: { values: [0, 1, 0] },
                scale: { min: 0.6, max: 1.2 },
                blendMode: Phaser.BlendModes.ADD,
            }).setDepth(e.profondeur);
        }
    }

    create() {
        const { reduit } = this.options;
        this.monde = lireCarte(this.cache.tilemap.get(this.cleCarte).data);

        // Sol : calque Tiled dessiné par Phaser. Phaser place une tuile par le coin de son rectangle, la projection par
        // la pointe du losange : décalage d'une demi-tuile (voir src/monde/projection.js).
        const carte = this.make.tilemap({ key: this.cleCarte });
        carte.createLayer('sol', carte.addTilesetImage('sol', this.cleSol), -TUILE.largeur / 2, 0).setDepth(PROFONDEUR_SOL);

        // Murs, meubles et objets : une image par tuile, posée par sa base (pointe basse du losange) et triée en profondeur
        this.imagesObjets = new Map();
        for (const d of this.monde.decors) {
            const base = versEcran(d.tx + 1, d.ty + 1);
            const image = this.add.image(base.x, base.y, this.cleBlocs, d.indice).setOrigin(0.5, 1).setDepth(profondeurTuile(d.tx, d.ty));
            const objet = this.monde.objets.find((o) => o.tx === d.tx && o.ty === d.ty);
            if (objet) this.imagesObjets.set(objet.id, image);
        }

        this.creerEffets(reduit);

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

        // Portes fermées (#263) : losange rouge au sol devant elles (majPortes)
        this.marquesPortes = this.add.graphics().setDepth(PROFONDEUR_SOL + 1);
        // Porte ouverte à portée (#322) : flèche au-dessus, qui monte et descend (immobile si mouvement réduit)
        this.flechePorte = this.add.graphics().setVisible(false);
        this.flechePorte.fillStyle(0x60dce6, 1).lineStyle(2, 0x0b1220, 1);
        this.flechePorte.fillTriangle(-10, -8, 10, -8, 0, 8).strokeTriangle(-10, -8, 10, -8, 0, 8);

        // Personnage : à l'arrivée d'une porte, sinon au départ de la carte (décalé selon l'avatar)
        const libre = (x, y) => estLibre(this.monde, x, y, RAYON);
        const point = this.origine ? arrivee(this.monde, this.origine) : null;
        this.position = point && libre(point.x, point.y) ? point : departDe(this.monde.depart, this.options.avatar, libre);
        const depart = versEcran(this.position.x, this.position.y);
        this.joueur = this.add.sprite(depart.x, depart.y, 'personnage', 0).setOrigin(0.5, ORIGINE_Y);
        this.creerAnimations();
        this.joueur.play(animationDe({ orient: this.orient }));
        // Silhouette : la même image, translucide, au-dessus de tout. Invisible quand le personnage est à découvert
        // (elle se confond avec lui), elle le montre quand un meuble le cache.
        this.silhouette = this.add.sprite(depart.x, depart.y, 'personnage', 0).setOrigin(0.5, ORIGINE_Y).setAlpha(0.35)
            .setDepth(Number.MAX_SAFE_INTEGER);
        // Manteau à la couleur du joueur (multijoueur) : superposé au personnage, image par image
        this.vetement = this.creerVetement(this.options.avatar);
        if (this.options.libelle) this.etiquette = this.creerEtiquette(libelleMoi(this.options.libelle, { enregistre: this.parole.moi }), true);
        this.placerJoueur();

        // Caméra : suit le joueur, bornée à la salle, zoom selon la taille de la vue
        this.salle = rectangleSalle(this.monde, HAUTEUR_MURS, TUILE.largeur / 2);
        this.cameras.main.startFollow(this.joueur, true, reduit ? 1 : 0.12, reduit ? 1 : 0.12);
        this.cadrer();
        if (!this.ecouteRedimension) { // une seule fois : la scène redémarre à chaque salle
            this.ecouteRedimension = true;
            this.scale.on('resize', () => { if (this.monde) this.cadrer(); });
        }

        this.options.surPret?.(this.monde, this.salleCourante);
    }

    /** Marque au sol les portes fermées (`fermee(porte)` : vrai si la salle où elle mène est encore fermée). */
    majPortes(fermee) {
        if (!this.monde) return;
        this.marquesPortes.clear();
        for (const p of this.monde.portes) {
            if (!fermee(p)) continue;
            const pts = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([x, y]) => versEcran(p.tx + x, p.ty + y));
            this.marquesPortes.lineStyle(2, 0xd05050, 1).fillStyle(0xd05050, 0.25).fillPoints(pts, true).strokePoints(pts, true);
        }
    }

    /** Animations du personnage (src/monde/animation.js), une seule fois pour le jeu : la scène redémarre à chaque salle. */
    creerAnimations() {
        for (const d of definitions(this.options.reduit)) {
            if (this.anims.exists(d.cle)) continue;
            this.anims.create({
                key: d.cle, frames: d.images.map((frame) => ({ key: 'personnage', frame })), frameRate: d.cadence, repeat: d.repetition,
            });
        }
    }

    /** Manteau teinté d'un joueur (avatar 0 : le personnage tel quel, sans manteau superposé). */
    creerVetement(avatar) {
        if (!Number.isInteger(avatar) || avatar <= 0) return null;
        return this.add.sprite(0, 0, 'personnage-vetement', 0).setOrigin(0.5, ORIGINE_Y).setTint(TEINTES[avatar % TEINTES.length])
            .setVisible(false); // montré par habiller(), une fois le personnage placé
    }

    /** Recopie l'image, la place et la visibilité du personnage sur son manteau teinté (juste devant lui). */
    habiller(sprite, vetement) {
        vetement?.setFrame(sprite.frame.name).setPosition(sprite.x, sprite.y).setDepth(sprite.depth + 0.01)
            .setVisible(sprite.visible).setAlpha(sprite.alpha);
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

    /** Geste d'interaction du personnage (quelques dixièmes de seconde) : il tend les mains vers l'objet. */
    interagir() {
        if (this.victoire) return;
        this.interactionJusqua = this.time.now + DUREE_INTERACTION;
        this.joueur.play(animationDe({ interaction: true, orient: this.orient }));
    }

    /** Mission gagnée : tous les personnages de la salle sautent de joie (jusqu'au changement de salle). */
    celebrer() {
        this.victoire = true;
    }

    /** Montre la flèche au-dessus d'une porte ouverte à portée (#322), ou la cache (`null`). */
    montrerPorte(porte) {
        const fleche = this.flechePorte;
        if (!fleche) return;
        this.tweens.killTweensOf(fleche);
        if (!porte) {
            fleche.setVisible(false);
            return;
        }
        const haut = versEcran(porte.tx + 0.5, porte.ty + 0.5);
        fleche.setPosition(haut.x, haut.y - 70).setDepth(profondeurTuile(porte.tx, porte.ty) + 2).setVisible(true);
        if (!this.options.reduit) {
            this.tweens.add({ targets: fleche, y: fleche.y - 6, duration: 500, yoyo: true, repeat: 5, ease: 'Sine.inOut' });
        }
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
        this.etiquette?.setPosition(e.x, e.y - HAUT_ETIQUETTE);
    }

    // --- Multijoueur : autres joueurs et signaux (la logique est dans src/reseau, testée sans Phaser) ---------------
    // Heures : performance.now(), la même horloge que la page. L'horloge de la scène (this.time.now) ne commence qu'à la
    // première image et s'arrête quand l'onglet est caché : des positions ou signaux reçus avant ou pendant seraient
    // datés à tort (signal jamais affiché, interpolation figée).
    creerEtiquette(texte, moi = false) {
        // Libellé du joueur (jamais un nom réel) ; texte Phaser : aucun HTML interprété
        return this.add.text(0, 0, texte, {
            fontFamily: 'system-ui, sans-serif', fontSize: '11px', color: moi ? '#fff6c8' : '#ffffff',
            stroke: '#1b1b24', strokeThickness: 3, resolution: 2,
        }).setOrigin(0.5, 1).setDepth(Number.MAX_SAFE_INTEGER - 1);
    }

    /**
     * Met à jour les autres joueurs : [{ nom, avatar, present }]. Un joueur déconnecté est estompé (il peut revenir) ;
     * un joueur absent de la liste est retiré.
     */
    majEquipe(liste) {
        if (!this.monde) return;
        const noms = new Set(liste.map((j) => j.nom));
        for (const [nom, a] of this.autres) {
            if (!noms.has(nom)) {
                a.sprite.destroy();
                a.vetement?.destroy();
                a.etiquette.destroy();
                this.autres.delete(nom);
                this.effacerSignaux(this.fileSignaux.retirerJoueur(nom));
            }
        }
        for (const j of liste) {
            let a = this.autres.get(j.nom);
            if (!a) {
                const sprite = this.add.sprite(0, 0, 'personnage', 0).setOrigin(0.5, ORIGINE_Y).setVisible(false);
                a = { sprite, etiquette: this.creerEtiquette(j.nom).setVisible(false), suivi: creerSuivi({ delai: this.options.delaiInterpolation }), orient: 'so' };
                this.autres.set(j.nom, a);
            }
            if (a.avatar !== (j.avatar ?? 0)) { // manteau à la couleur de son rang (#276), refait si le rang change
                a.avatar = j.avatar ?? 0;
                a.vetement?.destroy();
                a.vetement = this.creerVetement(a.avatar);
            }
            a.present = j.present;
            a.sprite.setAlpha(j.present ? 1 : 0.4);
            a.etiquette.setText(libelleJoueur(j.nom, { present: j.present, parle: this.parole.qui === j.nom })).setAlpha(j.present ? 1 : 0.6);
        }
    }

    /**
     * Messages vocaux (#293) : indique au-dessus des personnages qui parle (`qui` : coéquipier qu'on entend, ou null) et
     * si le joueur de cette page enregistre (`moi`).
     */
    majParole(qui, moi) {
        this.parole = { qui: qui ?? null, moi: Boolean(moi) };
        if (!this.monde) return;
        for (const [nom, a] of this.autres) a.etiquette.setText(libelleJoueur(nom, { present: a.present !== false, parle: this.parole.qui === nom }));
        if (this.etiquette && this.options.libelle) this.etiquette.setText(libelleMoi(this.options.libelle, { enregistre: this.parole.moi }));
    }

    /** Position reçue d'un autre joueur (déjà lue et bornée par src/reseau/positions.js). */
    positionDistante(nom, position) {
        this.autres.get(nom)?.suivi.recevoir(position, performance.now());
    }

    /** Affiche un signal (déjà lu par src/reseau/signaux.js) au point qu'il désigne, pendant quelques secondes. */
    afficherSignal(joueur, signal, avatar = 0) {
        if (!this.monde) return;
        const { cle, remplace, retires } = this.fileSignaux.ajouter(joueur, signal, performance.now());
        this.effacerSignaux([remplace, ...retires].filter(Boolean));
        const e = versEcran(signal.x, signal.y);
        const teinte = TEINTES[avatar] ?? 0xffffff;
        const sol = this.add.graphics().setDepth(PROFONDEUR_SOL + 2);
        sol.lineStyle(3, teinte, 1).strokeEllipse(e.x, e.y, 40, 20);
        const bulle = this.add.text(e.x, e.y - 58, `${signal.icone} ${signal.libelle}\n${joueur}`, {
            fontFamily: 'system-ui, sans-serif', fontSize: '12px', align: 'center', color: '#1b1b24',
            backgroundColor: '#fffbea', padding: { x: 6, y: 3 }, resolution: 2,
        }).setOrigin(0.5, 1).setDepth(Number.MAX_SAFE_INTEGER - 2);
        if (!this.options.reduit) this.tweens.add({ targets: sol, alpha: 0.3, duration: 500, yoyo: true, repeat: -1 });
        this.dessinsSignaux.set(cle, [sol, bulle]);
    }

    effacerSignaux(cles) {
        for (const cle of cles) {
            for (const o of this.dessinsSignaux.get(cle) || []) {
                this.tweens.killTweensOf(o);
                o.destroy();
            }
            this.dessinsSignaux.delete(cle);
        }
    }

    /** Point du monde sous un point de la page (repère posé au doigt ou à la souris), ou null hors de la salle. */
    pointDuMonde(clientX, clientY) {
        if (!this.monde) return null;
        const rect = this.game.canvas.getBoundingClientRect();
        const p = this.cameras.main.getWorldPoint(clientX - rect.left, clientY - rect.top);
        const m = versMonde(p.x, p.y);
        if (m.x < 0 || m.y < 0 || m.x > this.monde.largeur || m.y > this.monde.hauteur) return null;
        return m;
    }

    /** Position du joueur de cette page (dans le monde). */
    positionJoueur() {
        return { ...this.position };
    }

    dessinerAutres() {
        const t = performance.now();
        for (const a of this.autres.values()) {
            const p = a.suivi.position(t);
            if (!p) continue;
            const e = versEcran(p.x, p.y);
            a.sprite.setVisible(true).setPosition(e.x, e.y).setDepth(profondeurPoint(p.x, p.y));
            a.etiquette.setVisible(true).setPosition(e.x, e.y - HAUT_ETIQUETTE);
            a.sprite.play(animationDe({ bouge: p.bouge && a.present, orient: p.orient, victoire: this.victoire }), true);
            this.habiller(a.sprite, a.vetement);
        }
        this.effacerSignaux(this.fileSignaux.expirer(t));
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
        this.options.surDeplacement?.(this.position, dir, this.orient, bouge);
        if (this.autres.size || this.dessinsSignaux.size) this.dessinerAutres();
        this.silhouette.setFrame(this.joueur.frame.name).setPosition(this.joueur.x, this.joueur.y);
        this.habiller(this.joueur, this.vetement);
        this.suivrePortee();
    }

    animer(bouge) {
        // Le geste d'interaction (interagir) se joue une fois jusqu'au bout, sauf si le personnage repart.
        // Quatre directions rendues : aucune image retournée (la lumière vient toujours du même côté).
        if (this.time.now < this.interactionJusqua && !bouge && !this.victoire) return;
        this.joueur.play(animationDe({ bouge, orient: this.orient, victoire: this.victoire }), true);
    }

    suivrePortee() {
        // Objets à examiner et portes vers les autres salles (#263) : le plus proche à portée
        const objet = objetAPortee([...this.monde.objets, ...this.monde.portes], this.position.x, this.position.y, PORTEE);
        if (objet === this.aPortee) return;
        this.aPortee = objet;
        this.surlignage.clear().setVisible(Boolean(objet));
        for (const [id, image] of this.imagesObjets) image.setTint(objet?.id && objet.id === id ? 0xfff2c0 : 0xffffff);
        if (objet) {
            const pts = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([x, y]) => versEcran(objet.tx + x, objet.ty + y));
            this.surlignage.lineStyle(2, 0x60dce6, 1).fillStyle(0x60dce6, 0.25);
            this.surlignage.fillPoints(pts, true).strokePoints(pts, true);
        }
        this.options.surPortee?.(objet);
    }
}
