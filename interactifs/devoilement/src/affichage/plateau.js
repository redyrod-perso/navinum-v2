/*
 * Affichage du plateau sur un canvas 2D (#319) : l'image du niveau, le voile par-dessus (une petite image d'une case
 * par pixel, agrandie, puis une matière de tissu, un vignettage et l'ombre qu'il projette sur l'image), les bords
 * lumineux en relief, le tracé en cours (trait lumineux à pointillés qui avancent), le mineur (sprite), les ennemis,
 * les objets et les effets.
 * À plusieurs (#333) : chaque zone capturée garde une teinte légère de la couleur de son propriétaire ; chaque mineur a
 * une ellipse de sa couleur à ses pieds, une étiquette à son initiale au-dessus de la tête (ronde pour un humain,
 * carrée pour un bot) et son tracé à sa couleur.
 * Couleurs : la palette d'ambiance du plateau (palette.js), dérivée du thème Navinum par défaut.
 * Graphismes : public/graphismes/ (mineur.png, voile.png), dessinés par outils/generer-graphismes.py.
 * Animations réduites (prefers-reduced-motion) : mineur sans marche ni clignement, pointillés fixes, pas
 * de particules, de traînées, de secousse ni d'éclair ; fondus raccourcis.
 */
import { CAPTURE, TRACE, VOILE } from '../logique/grille.js';
import { PIEGES } from '../logique/moteur.js';
import { couleursJoueurs, melange, paletteAmbiance } from './palette.js';

const SYMBOLES = { gel: '❄', vie: '♥', bouclier: '◈', pinceau: '✎', brouillard: '☁', ralenti: '⌛' };

/** Images du plateau, chargées une fois pour toutes les parties. */
const IMAGES = {};
function graphisme(nom) {
    if (!IMAGES[nom]) {
        const image = new Image();
        image.decoding = 'async';
        image.src = new URL(`graphismes/${nom}`, document.baseURI).href;
        IMAGES[nom] = image;
    }
    return IMAGES[nom];
}
const pret = (image) => image.complete && image.naturalWidth > 0;

/** Images du mineur dans mineur.png. */
const POSE = { repos: 0, cligne: 1, marcheA: 2, marcheB: 3, inquiet: 4 };
const COTE_MINEUR = 64;

function rgb(couleur) {
    const toile = document.createElement('canvas');
    toile.width = 1;
    toile.height = 1;
    const c = toile.getContext('2d');
    c.fillStyle = couleur;
    c.fillRect(0, 0, 1, 1);
    const [r, g, b] = c.getImageData(0, 0, 1, 1).data;
    return [r, g, b];
}

const toile = () => document.createElement('canvas');
const rgba = ([r, g, b], a) => `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, ${a})`;

export class Plateau {
    /**
     * @param {HTMLCanvasElement} canvas
     * @param {{variables: Object, reduit: boolean, palette: string, moi: number, joueurs: {initiale: string, bot: boolean}[]}} options
     *        `moi` : rang du joueur de cette page (son brouillard voile le plateau ; son mineur est dessiné par-dessus
     *        les autres) ; `joueurs` : étiquette de chaque mineur, dans l'ordre des rangs
     */
    constructor(canvas, { variables = {}, reduit = false, palette = 'theme', moi = 0, joueurs = [] } = {}) {
        this.canvas = canvas;
        this.contexte = canvas.getContext('2d');
        this.reduit = reduit;
        this.couleurs = paletteAmbiance(palette, variables);
        this.couleursJoueurs = couleursJoueurs(palette, variables);
        this.etiquettes = joueurs;
        this.rgbJoueurs = this.couleursJoueurs.map((couleur) => rgb(couleur));
        this.moi = moi;
        this.rgb = Object.fromEntries(Object.entries(this.couleurs).map(([role, couleur]) => [role, rgb(couleur)]));
        this.image = null;
        this.particules = [];
        this.traines = new Map();
        this.secousse = 0;
        this.eclair = 0;
        this.mineurs = [];
        this.sprite = graphisme('mineur.png');
        this.matiere = graphisme('voile.png');
    }

    /** Prépare l'affichage d'un niveau. */
    preparer(etat, image) {
        const { largeur, hauteur } = etat.grille;
        this.image = image;
        this.largeur = largeur;
        this.hauteur = hauteur;
        this.voile = toile();
        this.voile.width = largeur;
        this.voile.height = hauteur;
        this.pixels = this.voile.getContext('2d').createImageData(largeur, hauteur);
        this.opacite = new Float32Array(largeur * hauteur).fill(1);
        this.bruit = new Float32Array(largeur * hauteur).map(() => Math.random());
        this.voileHD = toile();
        this.voileOmbre = toile();
        this.voileMatiere = null;
        this.bordsHD = toile();
        this.teintes = toile();
        this.teintes.width = largeur;
        this.teintes.height = hauteur;
        this.particules = [];
        this.traines = new Map();
        this.devoilementTotal = null;
        this.mineurs = etat.joueurs.map(() => ({ x: null, y: null, gauche: false, bouge: 0 }));
        this.calculerBords(etat.grille);
        this.dimensionner();
    }

    /** Bords (cases dévoilées qui touchent le voile) : recalculés à chaque capture ou vie perdue. */
    calculerBords(grille) {
        const { largeur, hauteur, cases } = grille;
        this.bords = new Uint8Array(cases.length);
        for (let y = 0; y < hauteur; y += 1) {
            for (let x = 0; x < largeur; x += 1) {
                const i = y * largeur + x;
                if (cases[i] !== CAPTURE) continue;
                for (let dy = -1; dy <= 1 && !this.bords[i]; dy += 1) {
                    for (let dx = -1; dx <= 1; dx += 1) {
                        const nx = x + dx;
                        const ny = y + dy;
                        if (nx >= 0 && ny >= 0 && nx < largeur && ny < hauteur && cases[ny * largeur + nx] !== CAPTURE) {
                            this.bords[i] = 1;
                            break;
                        }
                    }
                }
            }
        }
        this.bordsAJour = false;
        this.calculerTeintes(grille);
    }

    /** Teinte des zones capturées : la couleur de leur propriétaire, à 30 % (une petite image d'une case par pixel). */
    calculerTeintes(grille) {
        if (!this.teintes) return;
        const contexte = this.teintes.getContext('2d');
        const donnees = contexte.createImageData(grille.largeur, grille.hauteur);
        const d = donnees.data;
        for (let i = 0; i < grille.cases.length; i += 1) {
            const proprietaire = grille.proprietaires[i];
            if (grille.cases[i] !== CAPTURE || !proprietaire) continue;
            const [r, g, b] = this.rgbJoueurs[(proprietaire - 1) % this.rgbJoueurs.length];
            const p = i * 4;
            d[p] = r; d[p + 1] = g; d[p + 2] = b; d[p + 3] = 77;
        }
        contexte.putImageData(donnees, 0, 0);
    }

    dimensionner() {
        const ratio = window.devicePixelRatio || 1;
        const largeur = Math.max(1, Math.round(this.canvas.clientWidth * ratio));
        const hauteur = Math.max(1, Math.round(this.canvas.clientHeight * ratio));
        if (this.canvas.width !== largeur || this.canvas.height !== hauteur) {
            this.canvas.width = largeur;
            this.canvas.height = hauteur;
            this.bordsAJour = false;
        }
    }

    /** Une capture : fondu des cases depuis le tracé, gerbe d'étincelles. */
    capture(etat, evenement) {
        this.calculerBords(etat.grille);
        for (const i of evenement.cases) this.opacite[i] = Math.min(this.opacite[i], 1);
        // Rôdeurs en fuite : leur ancienne traînée est effacée (sinon un trait traverserait le plateau)
        if ((evenement.fuites || []).length) this.traines = new Map();
        if (this.reduit) return;
        // … et une traînée d'étincelles va de leur ancienne place à leur refuge
        for (const { depuis, vers } of evenement.fuites || []) {
            for (let k = 0; k <= 16; k += 1) {
                const f = k / 16;
                this.particules.push({
                    x: depuis.x + (vers.x - depuis.x) * f, y: depuis.y + (vers.y - depuis.y) * f,
                    vx: (Math.random() - 0.5) * 3, vy: (Math.random() - 0.5) * 3, vie: 0.3 + 0.7 * f, couleur: this.couleurs.rodeur,
                });
            }
        }
        for (let k = 0; k < Math.min(60, evenement.cases.length); k += 1) {
            const i = evenement.cases[Math.floor(Math.random() * evenement.cases.length)];
            this.particules.push({
                x: (i % this.largeur) + 0.5, y: Math.floor(i / this.largeur) + 0.5,
                vx: (Math.random() - 0.5) * 8, vy: (Math.random() - 0.5) * 8, vie: 0.6 + Math.random() * 0.4,
            });
        }
    }

    /** Vie perdue : secousse et éclair (rien avec les animations réduites). */
    viePerdue(etat) {
        this.calculerBords(etat.grille);
        if (!this.reduit) {
            this.secousse = 0.3;
            this.eclair = 0.35;
        }
    }

    /** Dévoile toute l'image (niveau gagné). */
    toutDevoiler() {
        this.devoilementTotal = 1;
    }

    /**
     * Dessine une image.
     * @param {Object} etat - état du moteur
     * @param {number} dt - secondes depuis l'image précédente
     * @param {number} t - temps total (secondes)
     */
    dessiner(etat, dt, t) {
        this.dimensionner();
        const c = this.contexte;
        const { width: L, height: H } = this.canvas;
        const s = L / this.largeur;
        c.save();
        if (this.secousse > 0) {
            this.secousse = Math.max(0, this.secousse - dt);
            c.translate((Math.random() - 0.5) * 8 * this.secousse * s, (Math.random() - 0.5) * 8 * this.secousse * s);
        }
        c.fillStyle = this.couleurs.sombre;
        c.fillRect(0, 0, L, H);
        this.dessinerImage(c, L, H);
        if (this.teintes) {
            c.imageSmoothingEnabled = false;
            c.drawImage(this.teintes, 0, 0, L, H);
            c.imageSmoothingEnabled = true;
        }
        const change = this.mettreAJourVoile(etat, dt);
        this.dessinerVoile(c, L, H, s, change);
        if (this.devoilementTotal === null) {
            this.dessinerBords(c, L, H, s);
            const joueurs = etat.joueurs.filter((j) => !j.elimine && !j.parti); // parti : son mineur disparaît (#335)
            for (const j of joueurs) this.dessinerTrace(c, j, s, t);
            this.dessinerObjets(c, etat, s, t);
            for (const j of joueurs) this.dessinerMecheEtTraqueur(c, j, s, t, etat.effets.gel > 0);
            this.dessinerEnnemis(c, etat, s, t);
            // Le mineur de cette page par-dessus les autres
            for (const j of [...joueurs].sort((a, b) => (a.rang === this.moi) - (b.rang === this.moi))) this.dessinerMineur(c, j, s, t, dt);
        }
        this.dessinerParticules(c, s, dt);
        if (this.eclair > 0) {
            this.eclair = Math.max(0, this.eclair - dt);
            c.fillStyle = this.couleurs.rodeur;
            c.globalAlpha = this.eclair;
            c.fillRect(0, 0, L, H);
            c.globalAlpha = 1;
        }
        c.restore();
    }

    dessinerImage(c, L, H) {
        if (!this.image) return;
        const { naturalWidth: iw, naturalHeight: ih } = this.image;
        const echelle = Math.max(L / iw, H / ih); // couvre le plateau, recadrée au centre
        const w = iw * echelle;
        const h = ih * echelle;
        c.drawImage(this.image, (L - w) / 2, (H - h) / 2, w, h);
    }

    /**
     * Opacité de chaque case du voile (petite image) : voile (grain fixe), tracé (sous le trait), fondu des cases
     * dévoilées. Renvoie vrai si une case a changé : le voile composé n'est refait qu'alors (sinon 60 images/s
     * n'étaient plus tenues sur un téléphone à haute densité de pixels).
     */
    mettreAJourVoile(etat, dt) {
        const { cases } = etat.grille;
        const d = this.pixels.data;
        const { voile, sombre } = this.rgb;
        const fondu = dt / (this.reduit ? 0.12 : 0.45);
        const brouillard = etat.joueurs[this.moi]?.effets.brouillard > 0 ? 0.45 : 1;
        if (this.devoilementTotal !== null) this.devoilementTotal = Math.max(0, this.devoilementTotal - dt / (this.reduit ? 0.3 : 1.2));
        let change = false;
        const ecrire = (p, r, g, b, a) => {
            // Uint8ClampedArray : comparer après arrondi, comme le stockage
            const A = Math.round(a);
            if (d[p + 3] !== A || d[p] !== Math.round(r) || d[p + 1] !== Math.round(g) || d[p + 2] !== Math.round(b)) {
                d[p] = r; d[p + 1] = g; d[p + 2] = b; d[p + 3] = A;
                change = true;
            }
        };
        for (let i = 0; i < cases.length; i += 1) {
            const p = i * 4;
            const etatCase = cases[i];
            if (etatCase === VOILE || etatCase === TRACE) {
                // Grain léger et fixe ; la matière de tissu vient ensuite
                const m = (0.95 + this.bruit[i] * 0.06) * brouillard;
                const k = 1 - m;
                ecrire(p, voile[0] * m + sombre[0] * k, voile[1] * m + sombre[1] * k, voile[2] * m + sombre[2] * k, 255 * (this.devoilementTotal ?? 1));
                this.opacite[i] = 1;
                continue;
            }
            // Dévoilé : fondu vers la transparence (les bords sont dessinés à part, en relief)
            this.opacite[i] = Math.max(0, this.opacite[i] - fondu);
            const a = Math.min(this.opacite[i], this.devoilementTotal ?? 1);
            ecrire(p, voile[0], voile[1], voile[2], 255 * a);
        }
        if (change) this.voile.getContext('2d').putImageData(this.pixels, 0, 0);
        return change;
    }

    /**
     * Le voile en pleine résolution : cases agrandies, matière de tissu, vignettage, et l'ombre qu'il projette sur
     * l'image (il semble soulevé). Composé dans une image en cache, refaite seulement quand le voile change, que le
     * plateau change de taille ou que la matière vient d'arriver ; sinon une seule copie par image.
     */
    dessinerVoile(c, L, H, s, change) {
        const cache = this.voileOmbre;
        const matiere = pret(this.matiere);
        const ombre = this.devoilementTotal === null;
        if (change || cache.width !== L || cache.height !== H || this.voileMatiere !== matiere || this.voileAvecOmbre !== ombre) {
            this.composerVoile(L, H, s, matiere, ombre);
        }
        c.drawImage(cache, 0, 0);
    }

    composerVoile(L, H, s, matiere, ombre) {
        const v = this.voileHD;
        for (const toileHD of [v, this.voileOmbre]) {
            if (toileHD.width !== L || toileHD.height !== H) {
                toileHD.width = L;
                toileHD.height = H;
            }
        }
        this.voileMatiere = matiere;
        this.voileAvecOmbre = ombre;
        const vc = v.getContext('2d');
        vc.globalCompositeOperation = 'copy';
        vc.imageSmoothingEnabled = false;
        vc.drawImage(this.voile, 0, 0, L, H);
        vc.globalCompositeOperation = 'source-atop';
        if (matiere) {
            const motif = vc.createPattern(this.matiere, 'repeat');
            motif.setTransform(new DOMMatrix().scale(Math.min(2.5, Math.max(0.75, s / 3))));
            vc.globalAlpha = 0.35;
            vc.fillStyle = motif;
            vc.fillRect(0, 0, L, H);
            vc.globalAlpha = 1;
        }
        const vignette = vc.createRadialGradient(L / 2, H / 2, Math.min(L, H) * 0.35, L / 2, H / 2, Math.hypot(L, H) / 2);
        vignette.addColorStop(0, 'rgba(0, 0, 0, 0)');
        vignette.addColorStop(1, rgba(this.rgb.sombre, 0.45));
        vc.fillStyle = vignette;
        vc.fillRect(0, 0, L, H);
        vc.globalCompositeOperation = 'source-over';

        const oc = this.voileOmbre.getContext('2d');
        oc.clearRect(0, 0, L, H);
        oc.save();
        if (ombre) {
            oc.shadowColor = this.couleurs.sombre;
            oc.shadowBlur = Math.max(4, s * 1.6);
            oc.shadowOffsetY = Math.max(1, s * 0.4);
        }
        oc.drawImage(v, 0, 0);
        oc.restore();
    }

    /** Bords des zones dévoilées : liseré net avec une lueur, recalculé seulement quand les bords changent. */
    dessinerBords(c, L, H, s) {
        const b = this.bordsHD;
        if (!this.bordsAJour || b.width !== L || b.height !== H) {
            b.width = L;
            b.height = H;
            const masque = toile();
            masque.width = this.largeur;
            masque.height = this.hauteur;
            const mc = masque.getContext('2d');
            const donnees = mc.createImageData(this.largeur, this.hauteur);
            const [r, g, bl] = this.rgb.bord;
            for (let i = 0; i < this.bords.length; i += 1) {
                if (!this.bords[i]) continue;
                const p = i * 4;
                donnees.data[p] = r; donnees.data[p + 1] = g; donnees.data[p + 2] = bl; donnees.data[p + 3] = 255;
            }
            mc.putImageData(donnees, 0, 0);
            const bc = b.getContext('2d');
            bc.imageSmoothingEnabled = false;
            bc.clearRect(0, 0, L, H);
            // Lueur, puis le liseré net par-dessus, puis un reflet clair décalé d'un demi-pixel de case (relief)
            bc.shadowColor = this.couleurs.bord;
            bc.shadowBlur = Math.max(4, s * 2.2);
            bc.drawImage(masque, 0, 0, L, H);
            bc.shadowBlur = 0;
            bc.drawImage(masque, 0, 0, L, H);
            bc.globalCompositeOperation = 'source-atop';
            bc.globalAlpha = 0.45;
            bc.fillStyle = this.couleurs.clair;
            bc.drawImage(masque, -s * 0.35, -s * 0.35, L, H);
            bc.globalCompositeOperation = 'source-over';
            bc.globalAlpha = 1;
            this.bordsAJour = true;
        }
        c.drawImage(b, 0, 0);
    }

    /** Tracé en cours d'un joueur, à sa couleur : trait sombre, trait lumineux, pointillés clairs qui avancent. */
    dessinerTrace(c, joueur, s, t) {
        if (!joueur.trace.length) return;
        const couleur = this.couleursJoueurs[joueur.rang % this.couleursJoueurs.length];
        c.save();
        c.lineCap = 'round';
        c.lineJoin = 'round';
        c.beginPath();
        joueur.trace.forEach((i, k) => {
            const x = ((i % this.largeur) + 0.5) * s;
            const y = (Math.floor(i / this.largeur) + 0.5) * s;
            c[k ? 'lineTo' : 'moveTo'](x, y);
        });
        c.lineTo((joueur.curseur.x + 0.5) * s, (joueur.curseur.y + 0.5) * s);
        c.strokeStyle = this.couleurs.sombre;
        c.globalAlpha = 0.75;
        c.lineWidth = Math.max(4, s * 1.5);
        c.stroke();
        c.globalAlpha = 1;
        c.shadowColor = couleur;
        c.shadowBlur = Math.max(4, s * 1.5);
        c.strokeStyle = couleur;
        c.lineWidth = Math.max(2.5, s * 0.9);
        c.stroke();
        c.shadowBlur = 0;
        c.setLineDash([Math.max(3, s * 1.2), Math.max(3, s * 1.4)]);
        c.lineDashOffset = this.reduit ? 0 : -t * s * 10;
        c.strokeStyle = this.couleurs.clair;
        c.lineWidth = Math.max(1, s * 0.3);
        c.stroke();
        c.restore();
    }

    /**
     * Le mineur : sprite qui marche quand il avance, cligne des yeux au repos, s'inquiète quand la mèche brûle ;
     * tourné vers sa direction, lampe frontale allumée. Clignote pendant l'invulnérabilité.
     */
    dessinerMineur(c, joueur, s, t, dt) {
        if (!this.mineurs[joueur.rang]) this.mineurs[joueur.rang] = { x: null, y: null, gauche: false, bouge: 0 };
        const m = this.mineurs[joueur.rang];
        const { x: cx, y: cy } = joueur.curseur;
        if (m.x !== null && (cx !== m.x || cy !== m.y)) {
            if (cx < m.x) m.gauche = true;
            else if (cx > m.x) m.gauche = false;
            m.bouge = 0.2;
        } else {
            m.bouge = Math.max(0, m.bouge - dt);
        }
        m.x = cx;
        m.y = cy;
        if (joueur.invulnerable > 0 && Math.floor(t * 10) % 2) return;

        const cote = Math.max(32, s * 8.5);
        // Toujours entier dans le plateau, comme les gardiens : sur le bord haut ou bas, le mineur est un peu décalé
        // vers l'intérieur (sinon sa tête ou l'ellipse à ses pieds étaient coupées par le cadre)
        const { width: L, height: H } = this.canvas;
        const x = Math.min(L - cote * 0.42, Math.max(cote * 0.42, (cx + 0.5) * s));
        const y = Math.min(H - cote * 0.47, Math.max(cote * 0.62, (cy + 0.5) * s));
        const couleur = this.couleursJoueurs[joueur.rang % this.couleursJoueurs.length];
        // Ellipse de la couleur du joueur à ses pieds (#333)
        c.save();
        c.fillStyle = couleur;
        c.strokeStyle = this.couleurs.sombre;
        c.lineWidth = Math.max(1.5, s * 0.35);
        c.beginPath();
        c.ellipse(x, y + cote * 0.33, cote * 0.34, cote * 0.12, 0, 0, Math.PI * 2);
        c.fill();
        c.stroke();
        c.restore();
        let pose = 'repos';
        if (joueur.meche !== null || joueur.contact) pose = 'inquiet';
        else if (m.bouge > 0 && !this.reduit) pose = Math.floor(t * 8) % 2 ? 'marcheA' : 'marcheB';
        else if (!this.reduit && t % 3.2 < 0.14) pose = 'cligne';

        // Lampe frontale : halo doux devant le casque (scintille légèrement)
        const lx = x + (m.gauche ? -1 : 1) * cote * 0.05;
        const ly = y - cote * 0.33;
        const rayon = cote * (0.75 + (this.reduit ? 0 : 0.06 * Math.sin(t * 13)));
        const halo = c.createRadialGradient(lx, ly, 0, lx, ly, rayon);
        halo.addColorStop(0, rgba(this.rgb.meche.map((v, k) => (v + this.rgb.clair[k] * 1.5) / 2.5), 0.55));
        halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
        c.fillStyle = halo;
        c.fillRect(lx - rayon, ly - rayon, rayon * 2, rayon * 2);

        if (joueur.effets.bouclier) {
            c.save();
            c.strokeStyle = this.couleurs.bonus;
            c.lineWidth = Math.max(2, s * 0.45);
            c.setLineDash([Math.max(3, s), Math.max(2, s * 0.6)]);
            c.lineDashOffset = this.reduit ? 0 : -t * s * 4;
            c.beginPath();
            c.arc(x, y, cote * 0.62, 0, Math.PI * 2);
            c.stroke();
            c.restore();
        }

        if (!pret(this.sprite)) { // image pas encore chargée : un rond, comme avant
            c.fillStyle = this.couleurs.clair;
            c.strokeStyle = couleur;
            c.lineWidth = Math.max(2, s * 0.4);
            c.beginPath();
            c.arc(x, y, Math.max(5, s * 1.6), 0, Math.PI * 2);
            c.fill();
            c.stroke();
            this.dessinerEtiquette(c, joueur, x, y, cote, couleur);
            return;
        }
        c.save();
        c.translate(x, y);
        if (m.gauche) c.scale(-1, 1);
        c.shadowColor = this.couleurs.sombre;
        c.shadowBlur = Math.max(3, cote * 0.18);
        c.drawImage(this.sprite, POSE[pose] * COTE_MINEUR, 0, COTE_MINEUR, COTE_MINEUR, -cote / 2, -cote * 0.62, cote, cote);
        c.restore();
        this.dessinerEtiquette(c, joueur, x, y, cote, couleur);
    }

    /**
     * Étiquette du mineur (#333) : son initiale dans une pastille de sa couleur, ronde pour un humain, carrée pour un
     * bot (la couleur seule ne suffit pas). Au-dessus de la tête, ou à côté quand le mineur longe le bord haut.
     */
    dessinerEtiquette(c, joueur, x, y, cote, couleur) {
        const { initiale = String(joueur.rang + 1), bot = false } = this.etiquettes[joueur.rang] ?? {};
        const r = Math.max(9, cote * 0.2);
        const largeur = initiale.length > 1 ? r * 1.45 : r;
        let ex = x;
        let ey = y - cote * 0.62 - r * 0.9;
        if (ey - r < 2) { // pas la place au-dessus : à côté de la tête, du côté où il y a de la place
            ey = y - cote * 0.3;
            ex = x + (x + cote * 0.45 + largeur * 2 > this.canvas.width ? -1 : 1) * (cote * 0.45 + largeur);
        }
        c.save();
        c.beginPath();
        if (bot) {
            if (c.roundRect) c.roundRect(ex - largeur, ey - r, largeur * 2, r * 2, r * 0.25);
            else c.rect(ex - largeur, ey - r, largeur * 2, r * 2);
        } else if (largeur > r) {
            if (c.roundRect) c.roundRect(ex - largeur, ey - r, largeur * 2, r * 2, r);
            else c.ellipse(ex, ey, largeur, r, 0, 0, Math.PI * 2);
        } else {
            c.arc(ex, ey, r, 0, Math.PI * 2);
        }
        c.fillStyle = couleur;
        c.strokeStyle = this.couleurs.sombre;
        c.lineWidth = Math.max(2, r * 0.22);
        c.fill();
        c.stroke();
        c.fillStyle = this.couleurs.sombre;
        c.font = `bold ${Math.round(r * (initiale.length > 1 ? 1.05 : 1.25))}px system-ui, sans-serif`;
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText(initiale, ex, ey + r * 0.06);
        c.restore();
    }

    /**
     * Pièce du plateau (ennemi ou objet) : remplissage en dégradé (éclairé en haut à gauche), cernée de sombre puis de
     * clair, pour rester visible sur n'importe quelle image.
     */
    piece(c, chemin, role, x, y, r, s, { gele = false } = {}) {
        const base = gele ? this.rgb.clair : this.rgb[role];
        const degrade = c.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r * 1.1);
        degrade.addColorStop(0, melange(base, this.rgb.clair, 0.3));
        degrade.addColorStop(1, melange(base, this.rgb.sombre, 0.2));
        const trait = Math.max(1.2, s * 0.3);
        chemin();
        c.lineJoin = 'round';
        c.strokeStyle = this.couleurs.clair;
        c.lineWidth = trait * 2.8;
        c.stroke();
        c.strokeStyle = this.couleurs.sombre;
        c.lineWidth = trait * 1.8;
        c.stroke();
        c.fillStyle = degrade;
        c.fill();
    }

    /** Œil : blanc, pupille tournée vers `angle` (ou au centre). */
    oeil(c, x, y, r, angle = null) {
        c.fillStyle = this.couleurs.clair;
        c.beginPath();
        c.arc(x, y, r, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = this.couleurs.sombre;
        c.beginPath();
        const dx = angle === null ? 0 : Math.cos(angle) * r * 0.4;
        const dy = angle === null ? 0 : Math.sin(angle) * r * 0.4;
        c.arc(x + dx, y + dy, r * 0.55, 0, Math.PI * 2);
        c.fill();
    }

    dessinerEnnemis(c, etat, s, t) {
        const gel = etat.effets.gel > 0;
        // Rôdeurs : étoiles à sept pointes qui tournent (forme et mouvement, pas seulement la couleur), un œil qui
        // regarde où ils vont, une traînée
        etat.rodeurs.forEach((r, k) => {
            const x = r.x * s;
            const y = r.y * s;
            const rayon = Math.max(10, s * 3);
            if (!this.reduit) {
                const traine = this.traines.get(r) ?? [];
                traine.push([x, y]);
                if (traine.length > 8) traine.shift();
                this.traines.set(r, traine);
                c.fillStyle = this.couleurs.rodeur;
                traine.forEach(([tx, ty], n) => {
                    c.globalAlpha = (n / traine.length) * 0.3;
                    c.beginPath();
                    c.arc(tx, ty, rayon * 0.5, 0, Math.PI * 2);
                    c.fill();
                });
                c.globalAlpha = 1;
            }
            const angle = this.reduit || gel ? 0 : t * 3 + k;
            this.piece(c, () => etoile(c, x, y, rayon, rayon * 0.45, 7, angle), 'rodeur', x, y, rayon, s, { gele: gel });
            this.oeil(c, x, y, rayon * 0.3, gel ? null : r.angle);
        });
        // Gardiens : blocs de pierre carrés qui patrouillent sur les bords, avec une fente d'œil ; toujours entiers
        // dans le plateau
        const L = this.canvas.width;
        const H = this.canvas.height;
        for (const g of etat.gardiens) {
            const r = Math.max(8, s * 2.1);
            const x = Math.min(L - r - 4, Math.max(r + 4, (g.x + 0.5) * s));
            const y = Math.min(H - r - 4, Math.max(r + 4, (g.y + 0.5) * s));
            c.save();
            c.shadowColor = this.couleurs.sombre;
            c.shadowBlur = this.reduit ? 0 : r;
            this.piece(c, () => {
                c.beginPath();
                if (c.roundRect) c.roundRect(x - r, y - r, 2 * r, 2 * r, r * 0.25);
                else c.rect(x - r, y - r, 2 * r, 2 * r); // navigateurs anciens (Safari < 16)
            }, 'gardien', x, y, r, s, { gele: gel });
            c.restore();
            // Relief : arête claire en haut à gauche, sombre en bas à droite
            c.lineWidth = Math.max(1, s * 0.25);
            c.strokeStyle = this.couleurs.clair;
            c.globalAlpha = 0.6;
            c.beginPath();
            c.moveTo(x - r * 0.7, y + r * 0.55);
            c.lineTo(x - r * 0.7, y - r * 0.7);
            c.lineTo(x + r * 0.55, y - r * 0.7);
            c.stroke();
            c.globalAlpha = 1;
            c.fillStyle = this.couleurs.sombre;
            c.fillRect(x - r * 0.5, y - r * 0.14, r, r * 0.28);
            c.fillStyle = this.couleurs.clair;
            const regard = gel || this.reduit ? 0 : Math.sin(t * 2 + g.x) * r * 0.3;
            c.fillRect(x - r * 0.1 + regard, y - r * 0.1, r * 0.2, r * 0.2);
        }
    }

    dessinerMecheEtTraqueur(c, joueur, s, t, gel) {
        const point = (position) => {
            const i = joueur.trace[Math.min(joueur.trace.length - 1, Math.floor(position))];
            return [((i % this.largeur) + 0.5) * s, (Math.floor(i / this.largeur) + 0.5) * s];
        };
        // Mèches : celle de l'arrêt et celle d'un contact (#333), étincelles qui crépitent le long du tracé
        const meches = [joueur.meche, joueur.contact?.position ?? null].filter((m) => m !== null);
        for (const meche of joueur.trace.length ? meches : []) {
            const [x, y] = point(meche);
            const r = Math.max(5, s * (1.6 + (this.reduit ? 0 : 0.5 * Math.sin(t * 30))));
            c.save();
            c.shadowColor = this.couleurs.meche;
            c.shadowBlur = r * 2;
            etoile(c, x, y, r, r * 0.4, 6, this.reduit ? 0 : t * 9);
            c.fillStyle = this.couleurs.meche;
            c.fill();
            c.restore();
            this.oeil(c, x, y, r * 0.25);
            if (!this.reduit && Math.random() < 0.5) {
                this.particules.push({ x: x / s, y: y / s, vx: (Math.random() - 0.5) * 6, vy: -Math.random() * 6, vie: 0.35, couleur: this.couleurs.meche });
            }
        }
        if (joueur.traqueur !== null && joueur.trace.length) {
            // Traqueur : triangle qui remonte le tracé, un œil fixé sur le mineur
            const [x, y] = point(joueur.traqueur);
            const r = Math.max(7, s * 2.2);
            this.piece(c, () => {
                c.beginPath();
                c.moveTo(x, y - r);
                c.lineTo(x + r, y + r * 0.8);
                c.lineTo(x - r, y + r * 0.8);
                c.closePath();
            }, 'traqueur', x, y, r, s, { gele: gel });
            const cible = Math.atan2((joueur.curseur.y + 0.5) * s - y, (joueur.curseur.x + 0.5) * s - x);
            this.oeil(c, x, y + r * 0.2, r * 0.3, cible);
        }
    }

    dessinerObjets(c, etat, s, t) {
        for (const o of etat.objets) {
            const x = (o.x + 0.5) * s;
            const y = (o.y + 0.5) * s;
            const r = Math.max(10, s * 2.8) * (this.reduit ? 1 : 1 + 0.08 * Math.sin(t * 5));
            const piege = PIEGES.includes(o.type);
            c.globalAlpha = o.restant < 2 && !this.reduit ? 0.4 + 0.6 * Math.abs(Math.sin(t * 8)) : 1;
            // Piège : panneau triangulaire ; bonus : médaillon rond
            this.piece(c, () => {
                c.beginPath();
                if (piege) {
                    c.moveTo(x, y - r);
                    c.lineTo(x + r, y + r * 0.8);
                    c.lineTo(x - r, y + r * 0.8);
                    c.closePath();
                } else {
                    c.arc(x, y, r, 0, Math.PI * 2);
                }
            }, piege ? 'piege' : 'bonus', x, y, r, s);
            c.fillStyle = this.couleurs.clair;
            c.strokeStyle = this.couleurs.sombre;
            c.lineWidth = Math.max(1, r * 0.12);
            c.font = `bold ${Math.round(r * 1.05)}px system-ui, sans-serif`;
            c.textAlign = 'center';
            c.textBaseline = 'middle';
            const ty = y + (piege ? r * 0.2 : 0);
            c.strokeText(SYMBOLES[o.type] ?? '?', x, ty);
            c.fillText(SYMBOLES[o.type] ?? '?', x, ty);
            c.globalAlpha = 1;
        }
    }

    dessinerParticules(c, s, dt) {
        if (!this.particules.length) return;
        this.particules = this.particules.filter((p) => {
            c.fillStyle = p.couleur ?? this.couleurs.bord;
            p.vie -= dt;
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            c.globalAlpha = Math.max(0, Math.min(1, p.vie * 1.5));
            c.beginPath();
            c.arc(p.x * s, p.y * s, Math.max(1.5, s * 0.45), 0, Math.PI * 2);
            c.fill();
            return p.vie > 0;
        });
        c.globalAlpha = 1;
    }
}

function etoile(c, x, y, rExt, rInt, pointes, angle) {
    c.beginPath();
    for (let k = 0; k < pointes * 2; k += 1) {
        const r = k % 2 ? rInt : rExt;
        const a = angle + (k * Math.PI) / pointes;
        c[k ? 'lineTo' : 'moveTo'](x + r * Math.cos(a), y + r * Math.sin(a));
    }
    c.closePath();
}
