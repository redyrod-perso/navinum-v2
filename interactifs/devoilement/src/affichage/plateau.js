/*
 * Affichage du plateau sur un canvas 2D : l'image du niveau, le voile par-dessus (une petite image d'une case par
 * pixel, agrandie), les bords lumineux, le tracé qui pulse, les ennemis, les objets et les particules.
 * Couleurs : variables du thème Navinum (api.theme.variables()), sinon la palette propre au jeu.
 * Animations réduites (prefers-reduced-motion) : voile fixe, pas de particules ni de traînées, fondus raccourcis.
 */
import { CAPTURE, TRACE, VOILE } from '../logique/grille.js';
import { PIEGES } from '../logique/moteur.js';

/** Palette propre au jeu, utilisée seulement si le thème Navinum n'est pas appliqué. */
const PALETTE_DU_JEU = {
    fond: '#0b1426', surface: '#16233d', texte: '#f4efe6', accent: '#ff7a59', progression: '#3cc6b8',
    recompense: '#f2c14e', erreur: '#ff5a5f',
};

const SYMBOLES = { gel: '❄', vie: '♥', bouclier: '◈', pinceau: '✎', brouillard: '☁', ralenti: '⌛' };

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

export class Plateau {
    /**
     * @param {HTMLCanvasElement} canvas
     * @param {{variables: Object, reduit: boolean}} options
     */
    constructor(canvas, { variables = {}, reduit = false } = {}) {
        this.canvas = canvas;
        this.contexte = canvas.getContext('2d');
        this.reduit = reduit;
        this.couleurs = { ...PALETTE_DU_JEU, ...variables };
        this.rgb = {
            voile: rgb(this.couleurs.surface),
            fond: rgb(this.couleurs.fond),
            bord: rgb(this.couleurs.progression),
            trace: rgb(this.couleurs.accent),
        };
        this.image = null;
        this.particules = [];
        this.traines = new Map();
        this.secousse = 0;
    }

    /** Prépare l'affichage d'un niveau. */
    preparer(etat, image) {
        const { largeur, hauteur } = etat.grille;
        this.image = image;
        this.largeur = largeur;
        this.hauteur = hauteur;
        this.voile = document.createElement('canvas');
        this.voile.width = largeur;
        this.voile.height = hauteur;
        this.pixels = this.voile.getContext('2d').createImageData(largeur, hauteur);
        this.opacite = new Float32Array(largeur * hauteur).fill(1);
        this.bruit = new Float32Array(largeur * hauteur).map(() => Math.random());
        this.particules = [];
        this.traines = new Map();
        this.devoilementTotal = null;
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
    }

    dimensionner() {
        const ratio = window.devicePixelRatio || 1;
        const largeur = Math.max(1, Math.round(this.canvas.clientWidth * ratio));
        const hauteur = Math.max(1, Math.round(this.canvas.clientHeight * ratio));
        if (this.canvas.width !== largeur || this.canvas.height !== hauteur) {
            this.canvas.width = largeur;
            this.canvas.height = hauteur;
        }
    }

    /** Une capture : fondu des cases depuis le tracé, quelques particules. */
    capture(etat, evenement) {
        this.calculerBords(etat.grille);
        for (const i of evenement.cases) this.opacite[i] = Math.min(this.opacite[i], 1);
        // Rôdeurs en fuite : leur ancienne traînée est effacée (sinon un trait traverserait le plateau)
        if ((evenement.fuites || []).length) this.traines = new Map();
        if (this.reduit) return;
        // … et une traînée d'étincelles rouges va de leur ancienne place à leur refuge
        for (const { depuis, vers } of evenement.fuites || []) {
            for (let k = 0; k <= 16; k += 1) {
                const f = k / 16;
                this.particules.push({
                    x: depuis.x + (vers.x - depuis.x) * f, y: depuis.y + (vers.y - depuis.y) * f,
                    vx: (Math.random() - 0.5) * 3, vy: (Math.random() - 0.5) * 3, vie: 0.3 + 0.7 * f, couleur: this.couleurs.erreur,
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

    viePerdue(etat) {
        this.calculerBords(etat.grille);
        if (!this.reduit) this.secousse = 0.3;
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
        c.fillStyle = this.couleurs.fond;
        c.fillRect(0, 0, L, H);
        this.dessinerImage(c, L, H);
        this.mettreAJourVoile(etat, dt, t);
        c.imageSmoothingEnabled = false;
        c.drawImage(this.voile, 0, 0, L, H);
        c.imageSmoothingEnabled = true;
        if (this.devoilementTotal === null) {
            this.dessinerObjets(c, etat, s, t);
            this.dessinerMecheEtTraqueur(c, etat, s, t);
            this.dessinerEnnemis(c, etat, s, t);
            this.dessinerCurseur(c, etat, s, t);
        }
        this.dessinerParticules(c, s, dt);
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

    mettreAJourVoile(etat, dt, t) {
        const { cases } = etat.grille;
        const d = this.pixels.data;
        const { voile, bord, trace, fond } = this.rgb;
        const fondu = dt / (this.reduit ? 0.12 : 0.45);
        const brouillard = etat.effets.brouillard > 0 ? 0.45 : 1;
        const pulsation = this.reduit ? 1 : 0.75 + 0.25 * Math.sin(t * 8);
        if (this.devoilementTotal !== null) this.devoilementTotal = Math.max(0, this.devoilementTotal - dt / (this.reduit ? 0.3 : 1.2));
        for (let i = 0; i < cases.length; i += 1) {
            const p = i * 4;
            const etatCase = cases[i];
            if (etatCase === TRACE) {
                d[p] = trace[0]; d[p + 1] = trace[1]; d[p + 2] = trace[2]; d[p + 3] = 255 * pulsation;
                continue;
            }
            if (etatCase === VOILE) {
                // Texture légère : un grain qui ondule doucement (fixe si animations réduites)
                const grain = this.reduit ? this.bruit[i] * 0.12 : 0.08 * this.bruit[i] + 0.06 * Math.sin(t * 0.9 + this.bruit[i] * 12 + (i % this.largeur) * 0.05);
                const m = (0.92 + grain) * brouillard;
                const k = 1 - m;
                d[p] = voile[0] * m + fond[0] * k; d[p + 1] = voile[1] * m + fond[1] * k; d[p + 2] = voile[2] * m + fond[2] * k;
                d[p + 3] = 255 * (this.devoilementTotal ?? 1);
                this.opacite[i] = 1;
                continue;
            }
            // Dévoilé : bord lumineux, ou fondu vers la transparence
            if (this.bords[i] && this.devoilementTotal === null) {
                d[p] = bord[0]; d[p + 1] = bord[1]; d[p + 2] = bord[2]; d[p + 3] = 230;
                continue;
            }
            this.opacite[i] = Math.max(0, this.opacite[i] - fondu);
            const a = Math.min(this.opacite[i], this.devoilementTotal ?? 1);
            d[p] = voile[0]; d[p + 1] = voile[1]; d[p + 2] = voile[2]; d[p + 3] = 255 * a;
        }
        this.voile.getContext('2d').putImageData(this.pixels, 0, 0);
    }

    dessinerCurseur(c, etat, s, t) {
        if (etat.invulnerable > 0 && Math.floor(t * 10) % 2) return;
        const x = (etat.curseur.x + 0.5) * s;
        const y = (etat.curseur.y + 0.5) * s;
        const r = Math.max(5, s * 1.6);
        c.lineWidth = Math.max(2, s * 0.4);
        c.fillStyle = this.couleurs.texte;
        c.strokeStyle = this.couleurs.accent;
        c.beginPath();
        c.arc(x, y, r, 0, Math.PI * 2);
        c.fill();
        c.stroke();
        if (etat.effets.bouclier) {
            c.strokeStyle = this.couleurs.progression;
            c.beginPath();
            c.arc(x, y, r * 1.8, 0, Math.PI * 2);
            c.stroke();
        }
    }

    dessinerEnnemis(c, etat, s, t) {
        const gel = etat.effets.gel > 0;
        // Rôdeurs : étoiles à pointes qui tournent (forme et mouvement, pas seulement la couleur), légère traînée
        etat.rodeurs.forEach((r, k) => {
            const x = r.x * s;
            const y = r.y * s;
            if (!this.reduit) {
                const traine = this.traines.get(r) ?? [];
                traine.push([x, y]);
                if (traine.length > 8) traine.shift();
                this.traines.set(r, traine);
                traine.forEach(([tx, ty], n) => {
                    c.fillStyle = this.couleurs.erreur;
                    c.globalAlpha = (n / traine.length) * 0.3;
                    c.beginPath();
                    c.arc(tx, ty, s * 1.2, 0, Math.PI * 2);
                    c.fill();
                });
                c.globalAlpha = 1;
            }
            const angle = this.reduit || gel ? 0 : t * 3 + k;
            etoile(c, x, y, Math.max(7, s * 2.4), Math.max(3, s * 1), 7, angle);
            c.fillStyle = gel ? this.couleurs.texte : this.couleurs.erreur;
            c.fill();
            c.lineWidth = Math.max(1, s * 0.25);
            c.strokeStyle = this.couleurs.fond;
            c.stroke();
        });
        // Gardiens : carrés qui patrouillent sur les bords. Contour clair et halo sombre pour rester visibles sur
        // n'importe quelle image (une pierre dorée cachait le carré doré), et toujours entiers dans le plateau.
        const L = this.canvas.width;
        const H = this.canvas.height;
        for (const g of etat.gardiens) {
            const r = Math.max(7, s * 1.9);
            const x = Math.min(L - r - 2, Math.max(r + 2, (g.x + 0.5) * s));
            const y = Math.min(H - r - 2, Math.max(r + 2, (g.y + 0.5) * s));
            c.save();
            c.shadowColor = this.couleurs.fond;
            c.shadowBlur = this.reduit ? 0 : r;
            c.fillStyle = gel ? this.couleurs.texte : this.couleurs.recompense;
            c.fillRect(x - r, y - r, 2 * r, 2 * r);
            c.restore();
            c.lineWidth = Math.max(2, s * 0.45);
            c.strokeStyle = this.couleurs.fond;
            c.strokeRect(x - r, y - r, 2 * r, 2 * r);
            c.lineWidth = Math.max(1, s * 0.2);
            c.strokeStyle = this.couleurs.texte;
            c.strokeRect(x - r - c.lineWidth * 2, y - r - c.lineWidth * 2, 2 * r + c.lineWidth * 4, 2 * r + c.lineWidth * 4);
            c.fillStyle = this.couleurs.fond;
            c.fillRect(x - r * 0.35, y - r * 0.35, r * 0.7, r * 0.7);
        }
    }

    dessinerMecheEtTraqueur(c, etat, s, t) {
        const point = (position) => {
            const i = etat.trace[Math.min(etat.trace.length - 1, Math.floor(position))];
            return [((i % this.largeur) + 0.5) * s, (Math.floor(i / this.largeur) + 0.5) * s];
        };
        if (etat.meche !== null && etat.trace.length) {
            const [x, y] = point(etat.meche);
            c.fillStyle = this.couleurs.recompense;
            c.beginPath();
            c.arc(x, y, Math.max(4, s * (1.1 + (this.reduit ? 0 : 0.4 * Math.sin(t * 30)))), 0, Math.PI * 2);
            c.fill();
        }
        if (etat.traqueur !== null && etat.trace.length) {
            const [x, y] = point(etat.traqueur);
            const r = Math.max(6, s * 2);
            c.fillStyle = etat.effets.gel ? this.couleurs.texte : this.couleurs.erreur;
            c.strokeStyle = this.couleurs.fond;
            c.lineWidth = Math.max(1, s * 0.3);
            c.beginPath();
            c.moveTo(x, y - r);
            c.lineTo(x + r, y + r);
            c.lineTo(x - r, y + r);
            c.closePath();
            c.fill();
            c.stroke();
        }
    }

    dessinerObjets(c, etat, s, t) {
        for (const o of etat.objets) {
            const x = (o.x + 0.5) * s;
            const y = (o.y + 0.5) * s;
            const r = Math.max(9, s * 2.6) * (this.reduit ? 1 : 1 + 0.08 * Math.sin(t * 5));
            const piege = PIEGES.includes(o.type);
            c.globalAlpha = o.restant < 2 && !this.reduit ? 0.4 + 0.6 * Math.abs(Math.sin(t * 8)) : 1;
            c.fillStyle = piege ? this.couleurs.erreur : this.couleurs.progression;
            c.strokeStyle = this.couleurs.texte;
            c.lineWidth = Math.max(1, s * 0.3);
            c.beginPath();
            if (piege) { // piège : triangle ; bonus : rond
                c.moveTo(x, y - r);
                c.lineTo(x + r, y + r * 0.8);
                c.lineTo(x - r, y + r * 0.8);
                c.closePath();
            } else {
                c.arc(x, y, r, 0, Math.PI * 2);
            }
            c.fill();
            c.stroke();
            c.fillStyle = this.couleurs.texte;
            c.font = `${Math.round(r * 1.1)}px sans-serif`;
            c.textAlign = 'center';
            c.textBaseline = 'middle';
            c.fillText(SYMBOLES[o.type] ?? '?', x, y + (piege ? r * 0.15 : 0));
            c.globalAlpha = 1;
        }
    }

    dessinerParticules(c, s, dt) {
        if (!this.particules.length) return;
        this.particules = this.particules.filter((p) => {
            c.fillStyle = p.couleur ?? this.couleurs.progression;
            p.vie -= dt;
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            c.globalAlpha = Math.max(0, p.vie);
            c.fillRect(p.x * s - s * 0.4, p.y * s - s * 0.4, s * 0.8, s * 0.8);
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
