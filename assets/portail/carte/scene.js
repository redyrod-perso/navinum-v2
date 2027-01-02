/*
 * Le décor de la carte (#876) : surfaces, programmes de dessin (GLSL) et valeurs à leur donner à chaque image. Les couleurs de la maquette
 * (papier, bois, mer) sont celles du fond ; l'accent et la nuit viennent du thème (`uAccent`, `uFond`).
 */
import { borner, lisser } from './outils.js';
import { aplanir, hauteur, surface } from './relief.js';
import { surfaceDesReperes } from './reperes.js';
import { GROS, PAS_POINTS } from './tour.js';

/** Rayon d'un repère sur la maquette. */
export const RAYON_REPERE = 0.15;
/** Demi-côté de la maquette, écrit dans les programmes une fois le fond connu. */
const DEMI = 'DEMI_COTE';

const COMMUN = `precision highp float;
uniform vec3 uOeil; uniform vec3 uFond; uniform vec3 uAccent; uniform vec4 uLieu; uniform float uRecul;
const vec3 SOLEIL = vec3(-.62,.62,-.5);
vec3 ambiance(vec3 c, vec3 p){
  float d = distance(p, uOeil);
  float pres = 1. - smoothstep(.25, 1.5 + uRecul*.35, distance(p.xz, uLieu.xy));
  c *= mix(vec3(.74,.75,.82), vec3(1.02,.99,.95), max(pres*uLieu.w, (1.-uLieu.w)*.72));
  float loin = smoothstep(uRecul*1.5 + 1.2, uRecul*2.6 + 5.5, d);
  return mix(c, uFond, loin*.97);
}`;

const SOL_V = `precision highp float;
attribute vec3 position; uniform mat4 uVue; varying vec3 vP;
void main(){ vP = position; gl_Position = uVue*vec4(position,1.); }`;

const SOL_F = `${COMMUN}
uniform sampler2D uTerre; uniform sampler2D uTraits; uniform sampler2D uGrain; uniform sampler2D uLarge; uniform float uPixel;
varying vec3 vP;
vec3 dist(vec2 uv){ vec3 t = (texture2D(uTraits, uv).rgb*255. - 128.)/127.; return 12.*t + 108.*t*t*t; }
float palier(float d, float bord, float doux){ return smoothstep(bord-doux, bord+doux, d); }
void main(){
  vec2 uv = (vP.xz + ${DEMI})/(2.*${DEMI});
  vec2 grain = texture2D(uGrain, vP.xz*1.7).rg*.6 + texture2D(uGrain, vP.xz*.43).rg*.4 - .5;
  float px = distance(vP, uOeil)*uPixel*100.;            // km pour un pixel
  vec3 d = dist(uv);
  float doux = max(.35, px*.75);
  vec3 mer = mix(vec3(.40,.65,.63), vec3(.24,.49,.53), texture2D(uLarge, uv).r);
  float ombre = dist(uv + vec2(-.62,-.5)*.0042).r;       // épaisseur de la côte
  mer *= 1. - .42*smoothstep(-1.5, 2.5, ombre);
  mer *= 1. + grain.x*.16;
  // Terre
  vec3 terre = texture2D(uTerre, uv).rgb;
  float trait = max(.9, px*.9);
  float eau = smoothstep(-trait*1.0, -trait*.25, d.g);
  float berge = smoothstep(-trait*2.4, -trait*1.1, d.g)*(1.-eau);
  terre = mix(terre*(1.-.16*berge), vec3(.24,.52,.55), eau*.95);
  terre *= 1. + grain.x*.17;
  float cote = 1. - smoothstep(trait*.3, trait*1.1, abs(d.r));
  vec3 c = mix(mer, terre, palier(d.r, 0., doux*.6));
  c = mix(c, vec3(.99,.94,.82), cote*.55);                             // tranche claire du papier
  // Cadre de bois et table
  vec2 b = abs(vP.xz) - ${DEMI};
  float bord = max(b.x, b.y);
  if (bord > -.12) {
    vec2 w = b.x > b.y ? vP.zx : vP.xz;
    float veine = texture2D(uGrain, vec2(w.x*.12, w.y*1.9)).g;
    vec3 bois = mix(vec3(.42,.26,.15), vec3(.66,.45,.27), veine);
    vec3 table = mix(vec3(.13,.11,.13), vec3(.20,.16,.16), texture2D(uGrain, vec2(vP.x*.07, vP.z*.9)).g);
    c = mix(mix(c, bois, smoothstep(-.12,-.11,bord)), table, smoothstep(.22,.24,bord));
    c *= 1. - .5*smoothstep(.12,0.,abs(bord+.12))*step(bord,-.11) - .5*step(.23,bord)*(1.-smoothstep(.23,.7,bord));
  }
  gl_FragColor = vec4(ambiance(c, vP), 1.);
}`;

const REPERE_V = `precision highp float;
attribute vec3 position; attribute vec3 normal; attribute vec3 couleur; attribute vec4 base;
uniform mat4 uVue; uniform float uTaille; uniform float uLeves[NOMBRE]; uniform float uGros[NOMBRE]; varying vec3 vP; varying vec3 vN; varying vec3 vC; varying float vI;
void main(){
  float l = uLeves[int(base.w + .5)];
  vec3 p = position*vec3(mix(.55,1.,l), l, mix(.55,1.,l))*uTaille*uGros[int(base.w + .5)];
  vP = p + base.xyz; vN = normal; vC = couleur; vI = base.w;
  gl_Position = uVue*vec4(vP + vec3(0.,(l-1.)*.03,0.),1.);
}`;
const REPERE_F = `${COMMUN}
varying vec3 vP; varying vec3 vN; varying vec3 vC; varying float vI;
void main(){
  vec2 v = normalize(uOeil.xz - vP.xz);                    // lampe à gauche de celui qui regarde : les faces se distinguent toujours
  float jour = max(dot(normalize(vN), normalize(vec3(v.x*.55 + v.y*.8, .95, v.y*.55 - v.x*.8))), 0.);
  float ici = (1. - smoothstep(.3, .6, abs(vI - uLieu.z)))*uLieu.w;
  vec3 c = vC*mix(vec3(.50,.48,.62), vec3(1.12,1.07,.97), jour);
  c += vC*vec3(.10,.05,.0)*ici;
  gl_FragColor = vec4(ambiance(c, vP), 1.);
}`;

const POINT_V = `precision highp float;
attribute vec3 position; attribute vec3 normal; attribute vec4 base;
uniform mat4 uVue; uniform float uVu; uniform float uAvancee; uniform float uRecul; varying vec3 vP; varying vec3 vN; varying float vA; varying float vO;
void main(){
  float l = smoothstep(0., .07, uVu - base.w);
  vA = 1. - smoothstep(-.01, .02, base.w - uAvancee);
  vec3 p = position*(.62 + .11*uRecul)*mix(.8, 1.12, vA)*l;
  vP = base.xyz + p; vN = normal; vO = l;
  gl_Position = uVue*vec4(vP,1.);
}`;
const POINT_F = `${COMMUN}
varying vec3 vP; varying vec3 vN; varying float vA; varying float vO;
void main(){
  if (vO < .01) discard;
  float jour = max(dot(normalize(vN), normalize(SOLEIL)), 0.);
  vec3 c = mix(vec3(.45,.27,.17), uAccent, vA)*(.72 + .5*jour);
  gl_FragColor = vec4(ambiance(c, vP), 1.);
}`;

const HALO_V = `precision highp float;
attribute vec3 position; attribute vec4 base; uniform mat4 uVue; uniform vec3 uOeil; uniform float uLeves[NOMBRE]; uniform float uGros[NOMBRE]; varying vec2 vQ; varying vec3 vP; varying float vL; varying float vI; varying float vT;
void main(){ vQ = position.xz; vT = position.y; vI = base.w; vL = uLeves[int(base.w+.5)];
  vP = base.xyz + vec3(position.x, 0., position.z)*(vT > .5 ? .306 : .44)*uGros[int(base.w+.5)] + (vT > .5 ? vec3(0.,.006,0.) : vec3(.055,.004,.045));
  gl_Position = uVue*vec4(vP,1.);
  vec4 q = uVue*vec4(vP + normalize(uOeil - vP)*.16, 1.); gl_Position.z = q.z/q.w*gl_Position.w; }`; // posé par-dessus le relief
const HALO_F = `${COMMUN}
varying vec2 vQ; varying vec3 vP; varying float vL; varying float vI; varying float vT;
void main(){
  float r = length(vQ);
  float ici = (1. - smoothstep(.3, .6, abs(vI - uLieu.z)))*uLieu.w;
  vec4 c;
  if (vT < .5) c = vec4(.10,.06,.05, .50*(1.-smoothstep(.15,.82,r))*vL);
  else {
    float tirets = smoothstep(.30,.40,abs(fract(atan(vQ.y,vQ.x)/6.28318*20.) - .5));
    float anneau = (1.-smoothstep(.035,.06,abs(r-.9)))*(1.-tirets);
    c = vec4(mix(vec3(.45,.27,.17), uAccent, ici), anneau*mix(.55,1.,ici));
  }
  if (c.a < .01) discard;
  gl_FragColor = vec4(ambiance(c.rgb, vP), c.a);
}`;

/** Grain du papier (rouge) et veines du bois (vert), tirés au sort mais toujours pareils ; la tuile se raccorde. */
export function grain(cote = 256) {
    let graine = 7;
    const hasard = () => { graine = (graine * 16807) % 2147483647; return graine / 2147483647; };
    const bruit = (pasX, pasY) => {
        const l = cote / pasX, h = cote / pasY, t = Float32Array.from({ length: l * h }, hasard);
        return (x, y) => {
            const a = x / pasX, b = y / pasY, i = Math.floor(a), j = Math.floor(b), u = lisser(a - i), v = lisser(b - j), p = (m, n) => t[(n % h) * l + (m % l)];
            return (p(i, j) * (1 - u) + p(i + 1, j) * u) * (1 - v) + (p(i, j + 1) * (1 - u) + p(i + 1, j + 1) * u) * v;
        };
    };
    const papier = [[bruit(2, 2), 0.4], [bruit(8, 4), 0.35], [bruit(32, 32), 0.25]], bois = [[bruit(64, 4), 0.5], [bruit(128, 16), 0.3], [bruit(16, 2), 0.2]];
    const px = new Uint8Array(cote * cote * 4);
    for (let y = 0; y < cote; y++) for (let x = 0; x < cote; x++) {
        const k = (y * cote + x) * 4, somme = (b) => b.reduce((s, [f, p]) => s + f(x, y) * p, 0) * 255;
        px[k] = somme(papier); px[k + 1] = somme(bois); px[k + 3] = 255;
    }
    return { pixels: px, largeur: cote, hauteur: cote };
}

/** Les points du pointillé, en boutons bombés. */
function surfaceDesPoints(points, relief) {
    const position = [], normal = [], base = [], indices = [], N = 14, R = PAS_POINTS * 0.17;
    for (const q of points) {
        const d = position.length / 3, y = hauteur(relief, q.x, q.z);
        for (const [r, h] of [[1, 0], [0.9, 0.35], [0, 0.55]]) for (let k = 0; k < N; k++) {
            const a = (k / N) * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a);
            position.push(c * r * R, h * R + 0.004, s * r * R); normal.push(c * r * 0.6, 1 - r * 0.4, s * r * 0.6); base.push(q.x, y, q.z, q.v);
        }
        for (const o of [0, N]) for (let k = 0; k < N; k++) { const s = (k + 1) % N; indices.push(d + o + k, d + o + N + k, d + o + s, d + o + s, d + o + N + k, d + o + N + s); }
    }
    return { position: new Float32Array(position), normal: new Float32Array(normal), base: new Float32Array(base), indices: new Uint32Array(indices) };
}

/** Ombre (y = 0) et cercle en pointillés (y = 1) de chaque lieu. */
function surfaceDesHalos(lieux) {
    const position = [], base = [], indices = [];
    for (const genre of [0, 1]) for (const l of lieux) {
        const d = position.length / 3;
        for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { position.push(x, genre, z); base.push(l.x, l.y + (genre ? 0 : 0.001), l.z, l.i); }
        indices.push(d, d + 2, d + 1, d, d + 3, d + 2);
    }
    return { position: new Float32Array(position), base: new Float32Array(base), indices: new Uint32Array(indices) };
}

/** Distance à la côte, en km (positive sur terre), lue dans une copie réduite de traits.webp. */
export function lireCote(image, cote, taille = 480) {
    const toile = Object.assign(document.createElement('canvas'), { width: taille, height: taille });
    const ctx = toile.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(image, 0, 0, taille, taille);
    const px = ctx.getImageData(0, 0, taille, taille).data;
    const rang = (x) => borner(Math.floor(((x + cote / 2) / cote) * taille), 0, taille - 1);
    return (x, z) => { const t = (px[(rang(z) * taille + rang(x)) * 4] - 128) / 127; return 12 * t + 108 * t ** 3; };
}

/**
 * Le bleu de la mer, de la côte (0) au large (255) : il fonce doucement, sans bande ni bord (demande du porteur, 02/01/2027).
 * Calculé une fois, à l'ouverture. Cinq relevés écartés et mêlés : un flou, sans pli là où deux côtes se font face.
 */
export function large(cote, largeur, n = 240) {
    const px = new Uint8Array(n * n * 4), a = 0.006 * largeur, b = 0.0026 * largeur;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        const x = ((j + 0.5) / n - 0.5) * largeur, z = ((i + 0.5) / n - 0.5) * largeur;
        const d = (cote(x, z) + cote(x + a, z + b) + cote(x - a, z - b) + cote(x - b, z + a) + cote(x + b, z - a)) / 5;
        px[(i * n + j) * 4] = Math.round(255 * (1 - Math.exp(-Math.max(-d, 0) / 38)));
        px[(i * n + j) * 4 + 3] = 255;
    }
    return { pixels: px, largeur: n, hauteur: n };
}

/** Les programmes de dessin, à demander dès l'ouverture : la carte graphique les prépare pendant que le fond arrive. */
export function creerProgrammes(moteur, { nombre, cote }) {
    const avecNombre = (code) => code.replaceAll('NOMBRE', nombre);
    const commun = ['uVue', 'uOeil', 'uFond', 'uAccent', 'uLieu', 'uRecul'];
    return {
        sol: moteur.programme(SOL_V, SOL_F.replaceAll(DEMI, (cote / 2).toFixed(3)), [...commun, 'uPixel']),
        points: moteur.programme(POINT_V, POINT_F, [...commun, 'uVu', 'uAvancee']),
        halos: moteur.programme(avecNombre(HALO_V), HALO_F, [...commun, 'uLeves', 'uGros']),
        reperes: moteur.programme(avecNombre(REPERE_V), REPERE_F, [...commun, 'uLeves', 'uGros', 'uTaille']),
    };
}

/** @returns {{objets: Array, nombre: number}} `nombre` : taille des tableaux `uLeves` et `uGros` */
export function creerScene(moteur, programmes, { tour, relief, images, cote, reperes }) {
    const { lieux } = tour;
    aplanir(relief, lieux, RAYON_REPERE * GROS.taille);
    const sol = { ...surface(relief, (x, z) => cote(x, z) < -7) };
    const L = 30;
    const mer = { position: new Float32Array([-L, -0.004, -L, L, -0.004, -L, L, -0.004, L, -L, -0.004, L]), indices: new Uint32Array([0, 2, 1, 0, 3, 2]) };
    programmes.sol.textures = {
        uTerre: moteur.texture(images.terre), uTraits: moteur.texture(images.traits), uGrain: moteur.texture(grain(), { repete: true }),
        uLarge: moteur.texture(large(cote, relief.cote)),
    };
    const objets = [
        moteur.objet(sol, programmes.sol), moteur.objet(mer, programmes.sol),
        moteur.objet(surfaceDesPoints(tour.points, relief), programmes.points),
        moteur.objet(surfaceDesHalos(lieux), programmes.halos, { transparent: true }),
        moteur.objet(surfaceDesReperes(lieux, reperes, RAYON_REPERE), programmes.reperes),
    ];
    Object.values(programmes).forEach((p) => moteur.verifier(p));
    return { objets, nombre: lieux.length };
}
