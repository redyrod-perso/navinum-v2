/*
 * Dessin d'une scène du chemin animé (#599) : sol dans l'anneau, objets debout, globe, progression, chargement.
 * Les images sont mises à leur taille et à plat sur le sol une seule fois (`preparerScene`), puis seulement recopiées.
 */
import { SINUS, projeter, versLeSol } from './camera.js';
import { melangerCouleurs, teinte } from './couleurs.js';
import { cercle, dessinerEmplacement, halo, lueur } from './dessin.js';
import { dessinerMedailleDeScene } from './dessin-medaille.js';
import { dessinerJoueurDeScene } from './dessin-visiteurs.js';
import { TOUR, borner, melanger } from './outils.js';
import { RAYON_MAX, cadrerSol, corde, placerObjets, poserObjet, rebond, vueDeScene } from './scene.js';

/** Une ombre assombrit toujours, quel que soit le thème. */
const OMBRE = [0, 0, 0];
/** Départ de l'anneau de chargement. */
const DEPART = -0.75 * Math.PI;

const toileVide = (largeur, hauteur) => Object.assign(document.createElement('canvas'), {
    width: Math.max(1, Math.ceil(largeur)),
    height: Math.max(1, Math.ceil(hauteur)),
});

function contexte(toile) {
    const ctx = toile.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    return ctx;
}

/** Image couchée sur le sol, vue par la caméra au-dessus de la scène : une bande par ligne de points. */
function coucher(image, cadrage, echelle, rayon) {
    const zone = cadrerSol(image.naturalWidth, image.naturalHeight, cadrage);
    const demi = rayon * RAYON_MAX;
    const depuis = (vue, z) => projeter(vue, 0, 0, z);
    const vue = { echelle, centreX: 0, centreY: 0, x: 0, z: 0 };
    vue.centreX = demi * depuis(vue, -demi).k;
    vue.centreY = -depuis(vue, demi).y;
    const toile = toileVide(2 * vue.centreX, depuis(vue, -demi).y);
    const ctx = contexte(toile);
    for (let y = 0; y < toile.height; y++) {
        const sol = versLeSol(vue, 0, y + 0.5);
        const part = borner((demi - sol.z) / (2 * demi));
        const hauteur = Math.min(zone.hauteur, zone.hauteur / (sol.k * SINUS * 2 * demi));
        const haut = zone.y + Math.min(part * zone.hauteur, zone.hauteur - hauteur);
        ctx.drawImage(image, zone.x, haut, zone.largeur, hauteur, vue.centreX - demi * sol.k, y, 2 * demi * sol.k, 1);
    }
    return { toile, x: vue.centreX, y: vue.centreY, echelle };
}

/** Image d'un objet, à la taille du dessin. */
function reduire(image, largeur, hauteur) {
    const toile = toileVide(Math.min(largeur, image.naturalWidth), Math.min(hauteur, image.naturalHeight));
    contexte(toile).drawImage(image, 0, 0, toile.width, toile.height);
    return toile;
}

/** Adresses des images d'une scène. */
export const imagesDe = ({ sol, objets, medaille }) => [...new Set([sol?.image, medaille?.image, ...(objets ?? []).map((o) => o.image)].filter(Boolean))];

/**
 * Prépare ce qu'une scène dessine. Une image qui manque est laissée de côté ; sans aucune image, la scène est neutre.
 * @param {Object} scene - format du catalogue : `{ sol, forme, objets }` ; ou celle d'une médaille, ou du joueur : `medaille`,
 *   `joueur` (voir `Chemin`)
 * @param {(adresse: string) => HTMLImageElement|null} lire
 * @param {number} echelle - points de la toile pour une unité du sol
 * @param {number} rayon - en unités du sol
 * @returns {{globe: boolean, sol: Object|null, objets: Array, neutre: boolean, uni: boolean, haut: number}} `haut` : voir `toucheScene`
 */
export function preparerScene(scene, lire, echelle, rayon) {
    const imageDuSol = scene.sol && lire(scene.sol.image);
    const presents = (scene.objets ?? [])
        .map((objet) => ({ ...objet, source: lire(objet.image) }))
        .filter((objet) => objet.source)
        .map((objet) => ({ ...objet, rapport: objet.source.naturalWidth / objet.source.naturalHeight }));
    const objets = placerObjets(presents).map((place) => {
        const taille = echelle * rayon * 1.1; // un peu de marge : un objet du premier plan est vu de plus près
        return { ...place, toile: reduire(presents[place.rang].source, place.largeur * taille, place.hauteur * taille) };
    });
    const globe = scene.forme === 'globe';
    const uni = Boolean(scene.medaille || scene.joueur);
    return {
        globe,
        uni,
        medaille: scene.medaille && { ...scene.medaille, image: scene.medaille.image ? lire(scene.medaille.image) : null },
        joueur: scene.joueur, // relu à chaque image : son avatar arrive après
        sol: imageDuSol ? coucher(imageDuSol, scene.sol.cadrage, echelle, rayon) : null,
        objets,
        neutre: !uni && !imageDuSol && !objets.length,
        haut: globe ? 1 : uni ? 1.2 : Math.max(SINUS, ...objets.map((o) => o.z * SINUS + o.hauteur)),
    };
}

/** Aiguille de boussole posée au sol. */
function dessinerBoussole(ctx, vue, { x, z }, angle, rayon, couleurs) {
    const pointe = (a, r) => projeter(vue, x + Math.cos(a) * r, 0, z + Math.sin(a) * r);
    const cotes = [pointe(angle + Math.PI / 2, rayon * 0.2), pointe(angle - Math.PI / 2, rayon * 0.2)];
    for (const [bout, couleur] of [[pointe(angle, rayon), couleurs.accent], [pointe(angle + Math.PI, rayon), couleurs.texte]]) {
        ctx.beginPath();
        ctx.moveTo(bout.x, bout.y);
        for (const cote of cotes) ctx.lineTo(cote.x, cote.y);
        ctx.closePath();
        ctx.fillStyle = teinte(couleur);
        ctx.fill();
    }
}

/** Anneau de chargement : il se trace autour d'une boussole pendant que les images arrivent. */
function dessinerChargement(ctx, vue, place, trace, opacite, { couleurs, temps }) {
    const { accent, recompense, progression, eclat } = couleurs;
    const fin = DEPART - TOUR * trace;
    const couleur = trace < 0.5 ? melangerCouleurs(accent, recompense, trace * 2) : melangerCouleurs(recompense, progression, trace * 2 - 1);
    ctx.save();
    ctx.globalAlpha *= opacite;
    dessinerBoussole(ctx, vue, place, fin + 0.15 * Math.sin(temps * 3), place.rayon * 0.6, couleurs);
    if (trace > 0) {
        halo(ctx, vue, place.x, place.z, place.rayon * 2, couleur, 0.2 * trace);
        cercle(ctx, vue, place.x, place.z, place.rayon, fin, DEPART);
        lueur(ctx, couleur, eclat, 1, 1.25);
    }
    ctx.restore();
}

function dessinerSolDeScene(ctx, vue, place, rayon, contenu, { couleur, couleurs }) {
    const { sol } = contenu;
    ctx.save();
    cercle(ctx, vue, place.x, place.z, rayon);
    if (sol) {
        ctx.clip();
        const f = vue.echelle / sol.echelle;
        ctx.drawImage(sol.toile, vue.centreX - sol.x * f, vue.centreY - sol.y * f, sol.toile.width * f, sol.toile.height * f);
    } else {
        ctx.fillStyle = teinte(melangerCouleurs(couleurs.fond, couleur, 0.22));
        ctx.fill();
        ctx.setLineDash([4, 8]);
        ctx.lineWidth = 2;
        ctx.strokeStyle = teinte(couleur, 0.5);
        for (const part of contenu.uni ? [] : [0.3, 0.55, 0.8]) {
            cercle(ctx, vue, place.x, place.z, rayon * part);
            ctx.stroke();
        }
    }
    ctx.restore();
}

/** Objet debout. Pendant l'ouverture, l'anneau qui grandit le découvre : on ne voit que ce qui est dedans. */
function dessinerObjet(ctx, vue, place, rayon, objet, etat, { couleur, couleurs, temps }) {
    const R = place.rayon;
    const z = place.z + objet.z * R;
    const demi = corde(objet.z * R, rayon);
    if (demi <= 0) return;
    const pose = poserObjet(objet, temps);
    const p = projeter(vue, place.x + (objet.x + pose.x) * R, 0, z);
    const u = R * p.k;
    const [l, h] = [objet.largeur * u, objet.hauteur * u];
    const bords = [-demi, demi].map((d) => projeter(vue, place.x + d, 0, z).x);
    const ouvre = etat.ouverture < 1;

    if (pose.eclat) {
        const taille = Math.max(objet.largeur, objet.hauteur) * R * 0.85;
        halo(ctx, vue, place.x + (objet.x + pose.x) * R, z, taille, couleurs.recompense, 0.5 * pose.eclat * etat.ouverture, (objet.hauteur * R) / 2);
    }
    ctx.save();
    if (ouvre) {
        ctx.beginPath();
        ctx.rect(bords[0], p.y - 4 * u, bords[1] - bords[0], 4 * u + l * 0.12);
        ctx.clip();
    }
    ctx.fillStyle = teinte(OMBRE, 0.3);
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, l * 0.46 * Math.abs(pose.miroir), l * 0.09, 0, 0, TOUR);
    ctx.fill();
    ctx.translate(p.x, p.y - (pose.y + 0.06 * etat.survol) * u);
    ctx.rotate(pose.rotation);
    ctx.scale(pose.miroir, 1);
    ctx.drawImage(objet.toile, -l / 2, -h, l, h);
    ctx.restore();

    if (!ouvre) return;
    for (const bord of bords) {
        if (Math.abs(bord - p.x) >= l / 2) continue;
        ctx.beginPath();
        ctx.moveTo(bord, p.y);
        ctx.lineTo(bord, p.y - h * 0.92);
        lueur(ctx, couleur, couleurs.eclat, 1 - etat.ouverture * 0.5, 0.8);
    }
}

/** Contour d'un globe de verre posé sur la scène : une demi-sphère, fermée devant par le bord du sol. */
function tracerGlobe(ctx, vue, place, rayon) {
    const r = rayon * vue.echelle;
    ctx.beginPath();
    ctx.arc(vue.centreX, vue.centreY, r, Math.PI, TOUR);
    for (let i = 0; i <= 28; i++) {
        const angle = (-Math.PI * i) / 28;
        const p = projeter(vue, place.x + Math.cos(angle) * rayon, 0, place.z + Math.sin(angle) * rayon);
        ctx.lineTo(p.x, p.y);
    }
    ctx.closePath();
}

function dessinerSousGlobe(ctx, vue, place, rayon, { couleur, ciel: teinteDuCiel = couleur, couleurs }, contenu) {
    const [x, y, r] = [vue.centreX, vue.centreY, rayon * vue.echelle];
    ctx.save();
    tracerGlobe(ctx, vue, place, rayon);
    ctx.clip();
    const ciel = ctx.createLinearGradient(0, y - r, 0, y);
    ciel.addColorStop(0, teinte(melangerCouleurs(couleurs.fond, teinteDuCiel, 0.35)));
    ciel.addColorStop(1, teinte(melangerCouleurs(teinteDuCiel, couleurs.eclat, 0.35)));
    ctx.fillStyle = ciel;
    ctx.fillRect(x - r, y - r, 2 * r, r);
    contenu();
    const verre = ctx.createRadialGradient(x - r * 0.35, y - r * 0.55, r * 0.1, x, y, r * 1.02);
    verre.addColorStop(0, teinte([255, 255, 255], 0.12));
    verre.addColorStop(0.6, teinte([255, 255, 255], 0));
    verre.addColorStop(1, teinte(OMBRE, 0.38));
    ctx.fillStyle = verre;
    ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
    ctx.restore();
    ctx.beginPath();
    ctx.arc(x, y, r, Math.PI, TOUR);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = teinte(melangerCouleurs(couleur, couleurs.eclat, 0.5), 0.5);
    ctx.stroke();
}

/** Bord de l'anneau, devant les objets : une lumière posée au sol, ou la progression, segment par segment. */
function dessinerAnneau(ctx, vue, place, rayon, etat, { couleur, couleurs, temps, segments, loin }) {
    const { eclat, progression, recompense } = couleurs;
    const epaisseur = 1 + 0.3 * etat.survol;
    if (!segments.length) {
        cercle(ctx, vue, place.x, place.z, rayon, Math.PI, TOUR);
        const vif = etat.ouverture < 1 ? 1 : 0.75 + (loin < 0.4 ? 0.12 * Math.sin(temps * 2) : 0) + 0.25 * etat.survol;
        lueur(ctx, couleur, eclat, Math.min(1, vif), epaisseur);
        return;
    }
    const tous = segments.every(({ etat: e }) => e === 'termine');
    const arc = (debut, fin) => cercle(ctx, vue, place.x, place.z, rayon + 0.03, debut, fin);
    for (const { debut, fin, etat: e } of segments) {
        arc(debut, fin);
        if (e === 'termine') {
            lueur(ctx, tous ? recompense : progression, eclat, 1, 1.35 * epaisseur);
            continue;
        }
        ctx.lineCap = 'round';
        ctx.lineWidth = 2.5 * epaisseur;
        ctx.strokeStyle = teinte(couleur, 0.45);
        ctx.stroke();
        if (e === 'en_cours') {
            arc(debut, (debut + fin) / 2);
            lueur(ctx, progression, eclat, 0.75 + 0.25 * Math.sin(temps * 3), 1.2 * epaisseur);
        }
    }
}

/** Étincelles qui montent du bord quand la scène vient de s'ouvrir. */
function dessinerEtincelles(ctx, vue, place, age, couleur, eclat) {
    if (age >= 2.2) return;
    for (let i = 0; i < 26; i++) {
        const montee = age * (0.7 + ((i * 37) % 10) / 12);
        const opacite = borner(1.6 - montee);
        if (opacite <= 0) continue;
        const p = projeter(vue, place.x + Math.cos(i * 2.4) * place.rayon, montee * (0.4 + (i % 5) * 0.2), place.z + Math.sin(i * 2.4) * place.rayon);
        ctx.fillStyle = teinte(melangerCouleurs(couleur, eclat, 0.5), opacite);
        ctx.beginPath();
        ctx.arc(p.x, p.y, 0.022 * p.k * (1 + (i % 3) * 0.4), 0, TOUR);
        ctx.fill();
    }
}

/**
 * Dessine une scène dans l'état où elle est : emplacement, chargement, ouverture, ouverte.
 * @param {Object} vue
 * @param {{x: number, z: number, rayon: number}} place - la scène dans le plan
 * @param {Object|null} contenu - voir `preparerScene` ; null tant qu'elle n'est pas prête
 * @param {Object} etat - voir `etatFerme`
 * @param {{couleur: number[], ciel?: number[], couleurs: Object, temps: number, segments: Array, loin: number}} style -
 *   `ciel` : couleur sous un globe, sinon `couleur` ; `loin` : avancée qui sépare le visiteur de la scène
 */
export function dessinerScene(ctx, vue, place, contenu, etat, style) {
    const ici = vueDeScene(vue, place);
    const r = place.rayon * ici.echelle;
    // Hors de l'écran, objets et halo compris
    if (ici.centreY + 1.3 * r < 0 || ici.centreY - 2.6 * r > vue.hauteur || Math.abs(ici.centreX - vue.largeur / 2) > vue.largeur / 2 + 2 * r) return;
    const { couleur, couleurs, temps, loin } = style;
    if (etat.ouverture < 1) dessinerEmplacement(ctx, ici, place, couleur);
    if (etat.vue && etat.ouverture < 0.25 && (!etat.prete || etat.trace > 0)) {
        dessinerChargement(ctx, ici, place, etat.trace, 1 - etat.ouverture * 4, style);
    }
    const rayon = place.rayon * rebond(etat.ouverture);
    if (!contenu || rayon * ici.echelle < 1) return;

    ctx.save();
    ctx.globalAlpha = melanger(1, 0.45, borner(loin - 1.5));
    halo(ctx, ici, place.x, place.z, place.rayon * 1.75, couleur, 0.38 * etat.ouverture);
    const dedans = () => {
        dessinerSolDeScene(ctx, ici, place, rayon, contenu, style);
        if (contenu.neutre) dessinerBoussole(ctx, ici, place, -Math.PI / 2 + 0.5 * Math.sin(temps * 0.7), rayon * 0.72, couleurs);
        for (const objet of contenu.objets) dessinerObjet(ctx, ici, place, rayon, objet, etat, style);
    };
    if (contenu.globe) dessinerSousGlobe(ctx, ici, place, rayon, style, dedans);
    else dedans();
    const pose = { ...etat, part: rebond(etat.ouverture) };
    if (contenu.medaille) dessinerMedailleDeScene(ctx, ici, place, contenu.medaille, pose, style);
    if (contenu.joueur) dessinerJoueurDeScene(ctx, ici, place, contenu.joueur, pose, style);
    dessinerAnneau(ctx, ici, place, rayon, etat, style);
    dessinerEtincelles(ctx, ici, place, etat.age, couleur, couleurs.eclat);
    ctx.restore();
}
