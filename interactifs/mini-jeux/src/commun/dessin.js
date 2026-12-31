/*
 * Dessin en gros pixels : toiles, images écrites en lettres, dégradés tramés, éclats. Tout est fait en code, sans fichier.
 */
export function creerToile(largeur, hauteur) {
    const toile = document.createElement('canvas');
    toile.width = Math.max(1, Math.trunc(largeur));
    toile.height = Math.max(1, Math.trunc(hauteur));
    return toile;
}

export function rectangle(ctx, couleur, x, y, l, h) {
    ctx.fillStyle = couleur;
    ctx.fillRect(Math.round(x), Math.round(y), l, h);
}

export function disque(ctx, cx, cy, r, couleur) {
    ctx.fillStyle = couleur;
    for (let y = -r; y <= r; y++) {
        const l = Math.round(Math.sqrt(r * r - y * y + r * 0.8));
        ctx.fillRect(cx - l, cy + y, 2 * l + 1, 1);
    }
}

/** Image écrite en lignes de lettres, une lettre par pixel (`palette` : lettre → couleur, sinon transparent). */
export function creerImage(lignes, palette) {
    const toile = creerToile(Math.max(...lignes.map((l) => l.length)), lignes.length);
    const ctx = toile.getContext('2d');
    lignes.forEach((ligne, y) => [...ligne].forEach((lettre, x) => {
        if (palette[lettre]) rectangle(ctx, palette[lettre], x, y, 1, 1);
    }));
    toile.miroir = creerToile(toile.width, toile.height);
    const m = toile.miroir.getContext('2d');
    m.translate(toile.width, 0);
    m.scale(-1, 1);
    m.drawImage(toile, 0, 0);
    return toile;
}

/** Les mêmes lignes, entourées d'un trait (`lettre` de la palette) : l'objet se détache de n'importe quel fond. */
export function cerner(lignes, lettre = 'n') {
    const largeur = Math.max(...lignes.map((l) => l.length)) + 2;
    const vide = '.'.repeat(largeur);
    const cadre = [vide, ...lignes.map((l) => `.${l}`.padEnd(largeur, '.')), vide];
    const plein = (x, y) => (cadre[y]?.[x] ?? '.') !== '.';
    return cadre.map((ligne, y) => [...ligne].map((c, x) => (
        c === '.' && (plein(x + 1, y) || plein(x - 1, y) || plein(x, y + 1) || plein(x, y - 1)) ? lettre : c
    )).join(''));
}

// Trame de Bayer 4 × 4 : passe d'une couleur à l'autre par points, comme les machines des années 1980
const TRAME = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
const composantes = (hexa) => [1, 3, 5].map((i) => parseInt(hexa.slice(i, i + 2), 16));

/** Dégradé vertical tramé (`couleurs` : #rrggbb, de haut en bas). */
export function creerDegrade(largeur, hauteur, couleurs) {
    const toile = creerToile(largeur, hauteur);
    const ctx = toile.getContext('2d');
    const image = ctx.createImageData(toile.width, toile.height);
    const teintes = couleurs.map(composantes);
    for (let y = 0; y < toile.height; y++) {
        const p = (y / toile.height) * (teintes.length - 1);
        const i = Math.min(teintes.length - 2, Math.trunc(p));
        for (let x = 0; x < toile.width; x++) {
            const [r, v, b] = teintes[p - i > TRAME[(y & 3) * 4 + (x & 3)] ? i + 1 : i];
            image.data.set([r, v, b, 255], (y * toile.width + x) * 4);
        }
    }
    ctx.putImageData(image, 0, 0);
    return toile;
}

/** Image fournie par la configuration, réduite aux gros pixels du jeu : entière (`contenir`) ou remplissant le cadre. */
export function reduireImage(image, largeur, hauteur, contenir = false) {
    const rapport = Math[contenir ? 'min' : 'max'](largeur / image.naturalWidth, hauteur / image.naturalHeight);
    const l = Math.max(1, Math.round(image.naturalWidth * rapport));
    const h = Math.max(1, Math.round(image.naturalHeight * rapport));
    const toile = creerToile(contenir ? l : largeur, contenir ? h : hauteur);
    toile.getContext('2d').drawImage(image, Math.round((toile.width - l) / 2), Math.round((toile.height - h) / 2), l, h);
    return toile;
}

/** Charge une image ; null si elle manque ou ne s'ouvre pas (le jeu garde alors son propre dessin). */
export function chargerImage(url) {
    if (!url) return Promise.resolve(null);
    return new Promise((rendre) => {
        const image = new Image();
        image.onload = () => rendre(image.naturalWidth > 0 && image.naturalHeight > 0 ? image : null);
        image.onerror = () => rendre(null);
        image.src = url;
    });
}

/** Petits éclats : `jeter()` au bon moment, `avancer()` à chaque pas, `dessiner()` à chaque image. Moins nombreux si `reduit`. */
export function creerEclats(reduit) {
    const eclats = [];
    return {
        jeter(x, y, nombre, couleurs, { vitesse = 60, chute = 160, vie = 0.6 } = {}) {
            const n = reduit ? Math.ceil(nombre / 3) : nombre;
            for (let i = 0; i < n && eclats.length < 260; i++) {
                const angle = Math.random() * 2 * Math.PI;
                const v = vitesse * (0.3 + Math.random());
                eclats.push({ x, y, vx: Math.cos(angle) * v, vy: Math.sin(angle) * v, chute, reste: vie * (0.5 + Math.random() * 0.6), couleur: couleurs[Math.trunc(Math.random() * couleurs.length)] });
            }
        },
        avancer(dt) {
            for (let i = eclats.length; i--;) {
                const e = eclats[i];
                e.reste -= dt;
                e.vy += e.chute * dt;
                e.x += e.vx * dt;
                e.y += e.vy * dt;
                if (e.reste < 0) eclats.splice(i, 1);
            }
        },
        dessiner(ctx) {
            for (const e of eclats) {
                const cote = e.reste > 0.25 ? 2 : 1;
                rectangle(ctx, e.couleur, e.x, e.y, cote, cote);
            }
        },
        vider() { eclats.length = 0; },
    };
}

/** Suite de nombres entre 0 et 1, toujours la même pour une graine : un décor ne change pas quand l'écran tourne. */
export function creerSuite(graine) {
    let n = graine;
    return () => ((n = (n * 16807) % 2147483647) / 2147483647);
}
