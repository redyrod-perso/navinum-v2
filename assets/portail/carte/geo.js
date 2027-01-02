/*
 * De la latitude et de la longitude à la carte, et retour : projection conique conforme de Lambert, aux réglages du fond
 * (`projection` de son `carte.json`, format dans public/cartes/README.md).
 * Sur la maquette, une unité = 100 km ; x vers l'est, z vers le sud, y vers le haut ; l'origine est le centre du carré.
 */
import { DEGRE, borner } from './outils.js';

const A = 6378.137, EX = 0.0818191910428158; // ellipsoïde terrestre
const m = (p) => Math.cos(p) / Math.sqrt(1 - (EX * Math.sin(p)) ** 2);
const t = (p) => Math.tan(Math.PI / 4 - p / 2) / ((1 - EX * Math.sin(p)) / (1 + EX * Math.sin(p))) ** (EX / 2);

/** @param {{parallele1: number, parallele2: number, latitude0: number, longitude0: number, x0: number, y0: number}} reglages */
function cone({ parallele1, parallele2, latitude0, longitude0, x0, y0 }) {
    const [p1, p2] = [parallele1 * DEGRE, parallele2 * DEGRE];
    const n = p1 === p2 ? Math.sin(p1) : (Math.log(m(p1)) - Math.log(m(p2))) / (Math.log(t(p1)) - Math.log(t(p2)));
    const f = m(p1) / (n * t(p1) ** n);
    return { n, f, r0: A * f * t(latitude0 * DEGRE) ** n, longitude0, x0, y0 };
}

/** Place projetée, en km. */
export function projeterEnKm(latitude, longitude, projection) {
    const { n, f, r0, longitude0, x0, y0 } = cone(projection);
    const r = A * f * t(latitude * DEGRE) ** n, g = n * (longitude - longitude0) * DEGRE;
    return { x: x0 + r * Math.sin(g), y: y0 + r0 - r * Math.cos(g) };
}

/** L'inverse : latitude et longitude d'une place en km. */
function deKm({ x, y }, projection) {
    const { n, f, r0, longitude0, x0, y0 } = cone(projection);
    const dx = x - x0, dy = r0 - (y - y0), s = Math.sign(n), r = s * Math.hypot(dx, dy), cible = (r / (A * f)) ** (1 / n);
    let p = Math.PI / 2 - 2 * Math.atan(cible);
    for (let i = 0; i < 8; i++) p = Math.PI / 2 - 2 * Math.atan(cible * ((1 - EX * Math.sin(p)) / (1 + EX * Math.sin(p))) ** (EX / 2));
    return { latitude: p / DEGRE, longitude: longitude0 + Math.atan2(s * dx, s * dy) / n / DEGRE };
}

/** Place sur la maquette. `carte` : `carte.json` du fond. */
export function placer(latitude, longitude, carte) {
    const p = projeterEnKm(latitude, longitude, carte.projection);
    return { x: (p.x - carte.x0 - carte.cote / 2) / 100, z: (carte.y1 - p.y - carte.cote / 2) / 100 };
}

/** Place sur la carte fixe, vue de haut, de 0 à 1 ; un lieu au ras du bord reste dessus. */
export function placerFixe({ x, z }, { x0, y1, cote, fixe }) {
    const km = { x: x * 100 + cote / 2 + x0, y: y1 - z * 100 - cote / 2 };
    return { x: borner((km.x - fixe.x0) / fixe.cote, 0.01, 0.99), y: borner((fixe.y1 - km.y) / fixe.cote, 0.01, 0.99) };
}

/** Latitude et longitude d'un point touché sur la carte fixe, de 0 à 1. */
export const situer = ({ x, y }, { fixe, projection }) => deKm({ x: fixe.x0 + x * fixe.cote, y: fixe.y1 - y * fixe.cote }, projection);
