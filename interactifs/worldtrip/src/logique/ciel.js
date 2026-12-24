/*
 * Ciel et éclairage d'environnement (#520), sans DOM ni moteur 3D (testé par `npm test`). Affichage : src/scene/ciel.js.
 *
 * Le ciel est une image équirectangulaire calculée une fois au chargement (aucune ressource) : dégradé de l'horizon
 * au zénith, halo et disque du soleil, nuages légers. L'horizon a exactement la couleur de la brume (le décor se fond
 * dans le ciel au loin) ; le zénith est tiré du bleu de la scène (plus sombre et plus saturé). Aucune couleur en dur : le
 * ciel fait partie du décor, ses couleurs viennent du plan de la scène et de son ambiance, le thème ne servant que de
 * repli (#616, couleursCiel() de src/logique/ambiance.js). La même fonction remplit la
 * petite carte d'environnement (cube) qui éclaire et fait refléter les matières PBR. Couleurs en sRGB, de 0 à 1.
 */

/** Largeur et hauteur de l'image du ciel (équirectangulaire) : 512 × 256, 0,5 Mo, sans niveaux de détail. */
export const TAILLE_CIEL = { largeur: 512, hauteur: 256 };
/** Côté d'une face de la carte d'environnement (cube) : 32 px suffisent à une lumière diffuse et des reflets flous. */
export const TAILLE_ENVIRONNEMENT = 32;

const borne = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const melange = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const lisse = (a, b, x) => {
    const t = borne((x - a) / (b - a));
    return t * t * (3 - 2 * t);
};
const normer = (v) => {
    const n = Math.hypot(...v) || 1;
    return v.map((c) => c / n);
};

/** Zénith tiré du bleu de la scène : plus sombre et plus saturé (le bleu du ciel s'approfondit en montant). */
export function zenithDe(bleu) {
    const moyenne = (bleu[0] + bleu[1] + bleu[2]) / 3;
    return bleu.map((c) => borne((moyenne + (c - moyenne) * 2.4) * 0.8));
}

/**
 * Réglages du ciel. `horizon` : couleur de la brume (sRGB 0-1) ; `bleu` : couleur dont on tire le zénith (l'horizon à
 * défaut) ; `soleil` : direction VERS le soleil (vecteur, y vers
 * le haut) et sa couleur ; `nuages` : part du ciel couverte, de 0 à 1 (0,4 : quelques nuages légers) ; `sol` :
 * couleur vue sous l'horizon dans la carte d'environnement (lumière renvoyée par le sol).
 */
export function reglagesCiel({ horizon, bleu = horizon, soleil, couleurSoleil = [1, 0.95, 0.85], nuages = 0.4, sol }) {
    return {
        horizon,
        zenith: zenithDe(bleu),
        soleil: normer(soleil),
        couleurSoleil,
        nuages,
        sol: sol ?? horizon.map((c) => c * 0.45),
    };
}

// Bruit de valeur périodique (graine fixe) : mêmes nuages à chaque chargement, sans couture en longitude
const hacher = (i, j) => {
    let h = (i * 374761393 + j * 668265263) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
};
function bruit(x, y, periode) {
    const i = Math.floor(x);
    const j = Math.floor(y);
    const fx = x - i;
    const fy = y - j;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const p = (a) => ((a % periode) + periode) % periode;
    const a = hacher(p(i), j);
    const b = hacher(p(i + 1), j);
    const c = hacher(p(i), j + 1);
    const d = hacher(p(i + 1), j + 1);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}
/** Bruit fractal (4 octaves) en (longitude 0-1, hauteur), périodique en longitude. */
export function nuageEn(u, v) {
    let somme = 0;
    let amplitude = 0.5;
    let frequence = 8;
    for (let o = 0; o < 4; o++) {
        somme += amplitude * bruit(u * frequence, v * frequence * 0.5, frequence);
        amplitude *= 0.5;
        frequence *= 2;
    }
    return somme / 0.9375;
}

/**
 * Couleur du ciel (sRGB 0-1) dans la direction `d` (vecteur unitaire, y vers le haut). `avecNuages` : faux pour la
 * carte d'environnement (des nuages de 32 px ne font que du bruit) ; sous l'horizon, `sol` si `avecSol`, sinon
 * l'horizon (le ciel affiché : sous l'horizon, on ne voit que la brume).
 */
export function couleurCiel(d, r, { avecNuages = true, avecSol = false } = {}) {
    const hauteur = d[1];
    if (hauteur < 0) return avecSol ? melange(r.horizon, r.sol, lisse(0, 0.25, -hauteur)) : [...r.horizon];
    // Dégradé : l'horizon clair tient sur quelques degrés, le bleu est franc dès 20° (le haut de l'écran, caméra droite)
    let c = melange(r.horizon, r.zenith, Math.pow(lisse(0, 0.5, hauteur), 0.6));
    const vers = Math.max(0, d[0] * r.soleil[0] + d[1] * r.soleil[1] + d[2] * r.soleil[2]);
    if (avecNuages && r.nuages > 0) {
        const u = Math.atan2(d[2], d[0]) / (2 * Math.PI) + 0.5;
        // Nuages plus fins vers le zénith (perspective) et effacés dans la brume de l'horizon
        const n = nuageEn(u, Math.asin(borne(hauteur, -1, 1)) * 2);
        const couvert = lisse(1 - r.nuages, 1 - r.nuages + 0.25, n) * lisse(0.02, 0.2, hauteur) * 0.85;
        const blanc = melange(r.horizon, [1, 1, 1], 0.8).map((v, i) => v * (0.85 + 0.15 * r.couleurSoleil[i]));
        c = melange(c, blanc, couvert);
    }
    // Halo large autour du soleil, puis son disque : mélangé et non ajouté (le bleu, saturé le premier, ferait un liseré cyan)
    const halo = borne(Math.pow(vers, 32) * 0.35 + Math.pow(vers, 400) * 0.65 + (vers > 0.9995 ? 1 : 0));
    return melange(c, melange(r.couleurSoleil, [1, 1, 1], halo), halo).map((v) => borne(v));
}

const octet = (v) => Math.round(borne(v) * 255);

/** Image équirectangulaire du ciel, RGBA 8 bits (ligne 0 = en haut, le zénith). */
export function imageCiel(r, { largeur, hauteur } = TAILLE_CIEL) {
    const pixels = new Uint8Array(largeur * hauteur * 4);
    for (let y = 0; y < hauteur; y++) {
        const lat = Math.PI / 2 - ((y + 0.5) / hauteur) * Math.PI;
        const cl = Math.cos(lat);
        const sl = Math.sin(lat);
        for (let x = 0; x < largeur; x++) {
            const lon = ((x + 0.5) / largeur - 0.5) * 2 * Math.PI;
            const c = couleurCiel([cl * Math.cos(lon), sl, cl * Math.sin(lon)], r);
            const k = (y * largeur + x) * 4;
            pixels[k] = octet(c[0]);
            pixels[k + 1] = octet(c[1]);
            pixels[k + 2] = octet(c[2]);
            pixels[k + 3] = 255;
        }
    }
    return pixels;
}

/**
 * Direction d'un texel d'une face du cube (convention WebGL : +x, -x, +y, -y, +z, -z), `s` et `t` de -1 à 1.
 */
export function directionCube(face, s, t) {
    const d = [
        [1, -t, -s], [-1, -t, s], [s, 1, t], [s, -1, -t], [s, -t, 1], [-s, -t, -1],
    ][face];
    return normer(d);
}

/** Six faces RGBA 8 bits de la carte d'environnement (ordre de directionCube), sans nuages, sol sous l'horizon. */
export function facesEnvironnement(r, taille = TAILLE_ENVIRONNEMENT) {
    const faces = [];
    for (let f = 0; f < 6; f++) {
        const pixels = new Uint8Array(taille * taille * 4);
        for (let y = 0; y < taille; y++) {
            for (let x = 0; x < taille; x++) {
                const d = directionCube(f, ((x + 0.5) / taille) * 2 - 1, ((y + 0.5) / taille) * 2 - 1);
                const c = couleurCiel(d, r, { avecNuages: false, avecSol: true });
                const k = (y * taille + x) * 4;
                pixels[k] = octet(c[0]);
                pixels[k + 1] = octet(c[1]);
                pixels[k + 2] = octet(c[2]);
                pixels[k + 3] = 255;
            }
        }
        faces.push(pixels);
    }
    return faces;
}
