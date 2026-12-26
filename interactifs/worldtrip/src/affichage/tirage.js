/*
 * Tirage de la photo souvenir (#653) : le rendu de la scène devient une épreuve de 1880, sépia, avec du grain et des bords
 * assombris, collée sur un carton qui porte le lieu, la ville et l'année. Tout est fait sur l'appareil, sans réseau. Les
 * couleurs sont celles d'un vieux papier : elles font partie de l'image, elles ne suivent pas le thème.
 */

/** Ombres et lumières du papier albuminé, et couleurs du carton (r, g, b). */
const SOMBRE = [40, 25, 15];
const CLAIR = [246, 230, 200];
const CARTON = 'rgb(233 221 196)';
const FILET = 'rgb(160 124 70)';
const ENCRE = 'rgb(74 50 30)';
const POLICE = 'Georgia, "Times New Roman", serif';
/** Marges du carton (px) : côtés et haut, puis bas. */
const MARGE = 60;
const BAS = 170;
const GRAIN = 13;
const BORDS = 0.5;

/** Niveaux de l'histogramme (256 cases) de `total` pixels : [bas, haut], 1 % des pixels dessous, 0,2 % dessus (les peaux claires ne sont pas brûlées). */
export function niveaux(histogramme, total) {
    const [sombres, clairs] = [total * 0.01, total * 0.002];
    let bas = 0;
    let haut = 255;
    for (let s = histogramme[0]; bas < 254 && s < sombres; s += histogramme[bas]) bas += 1;
    for (let s = histogramme[255]; haut > bas + 1 && s < clairs; s += histogramme[haut]) haut -= 1;
    return [bas, Math.max(haut, bas + 1)];
}

/** Sépia, grain et bords assombris sur des pixels RVBA, sur place. `hasard()` : 0 à 1. */
export function virer(pixels, largeur, hauteur, hasard = Math.random) {
    const total = largeur * hauteur;
    const gris = new Uint8Array(total);
    const histogramme = new Uint32Array(256);
    for (let i = 0; i < total; i += 1) {
        const g = Math.round(0.33 * pixels[i * 4] + 0.56 * pixels[i * 4 + 1] + 0.11 * pixels[i * 4 + 2]);
        gris[i] = g;
        histogramme[g] += 1;
    }
    const [bas, haut] = niveaux(histogramme, total);
    for (let y = 0, i = 0; y < hauteur; y += 1) {
        const dy = (2 * y) / hauteur - 1;
        for (let x = 0; x < largeur; x += 1, i += 1) {
            const dx = (2 * x) / largeur - 1;
            const loin = Math.max(0, (dx * dx + dy * dy) / 2 - 0.25);
            // Un gamma sous 1 ouvre les ombres : les peaux sombres gardent leurs traits
            let t = Math.min(1, Math.max(0, (gris[i] - bas) / (haut - bas))) ** 0.85;
            t -= 0.1 * t ** 3; // et les hautes lumières gardent du détail
            t = t * (1 - BORDS * loin * 1.4) + ((hasard() + hasard() - 1) * GRAIN) / 255;
            t = Math.min(1, Math.max(0, t));
            for (let c = 0; c < 3; c += 1) pixels[i * 4 + c] = SOMBRE[c] + (CLAIR[c] - SOMBRE[c]) * t;
            pixels[i * 4 + 3] = 255;
        }
    }
    return pixels;
}

/** Écrit `texte` centré, réduit s'il le faut pour tenir dans `large`. */
function ecrire(ctx, texte, { x, y, taille, style = '', large }) {
    let t = taille;
    do ctx.font = `${style} ${t}px ${POLICE}`.trim(); while (ctx.measureText(texte).width > large && (t -= 2) > 14);
    ctx.fillText(texte, x, y, large);
}

/** Négatif (canvas) et textes { lieu, legende } → canvas du tirage sur son carton. */
export function tirer(negatif, { lieu, legende }) {
    const { width: largeur, height: hauteur } = negatif;
    const ctxNegatif = negatif.getContext('2d');
    const image = ctxNegatif.getImageData(0, 0, largeur, hauteur);
    virer(image.data, largeur, hauteur);
    ctxNegatif.putImageData(image, 0, 0);

    const carton = document.createElement('canvas');
    carton.width = largeur + 2 * MARGE;
    carton.height = hauteur + MARGE + BAS;
    const ctx = carton.getContext('2d');
    ctx.fillStyle = CARTON;
    ctx.fillRect(0, 0, carton.width, carton.height);
    ctx.strokeStyle = FILET;
    ctx.lineWidth = 3;
    ctx.strokeRect(24, 24, carton.width - 48, carton.height - 48);
    ctx.drawImage(negatif, MARGE, MARGE);
    ctx.lineWidth = 2;
    ctx.strokeRect(MARGE - 6, MARGE - 6, largeur + 12, hauteur + 12);
    ctx.fillStyle = ENCRE;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const centre = { x: carton.width / 2, large: largeur - 40 };
    const y = MARGE + hauteur;
    if (lieu) {
        ecrire(ctx, lieu, { ...centre, y: y + 56, taille: 52, style: 'italic' });
        ecrire(ctx, legende, { ...centre, y: y + 112, taille: 36 });
    } else {
        ecrire(ctx, legende, { ...centre, y: y + 80, taille: 52, style: 'italic' });
    }
    return carton;
}

/** Tirage → fichier JPEG (Blob). */
export const enFichier = (carton) => new Promise((ok, ko) => {
    carton.toBlob((b) => (b ? ok(b) : ko(new Error('image non enregistrée'))), 'image/jpeg', 0.9);
});
