/*
 * Photo souvenir de fin de niveau (#653, #684), sans DOM ni moteur 3D (testé par `npm test`) : qui pose et dans quelle tenue,
 * où le groupe se place, d'où la photo est prise, ce qu'écrit le carton. Le rendu est dans src/scene/photo.js, le tirage
 * (sépia, grain, carton) dans src/affichage/tirage.js.
 *
 * Vie privée : le genre du profil ne sert qu'à choisir la tenue sur l'appareil du joueur (`tenueDuGenre()`) ; les autres
 * joueurs ne reçoivent que la tenue à dessiner.
 */
import { libre } from './deplacement.js';
import { distanceObstacle } from './camera.js';
import { obstaclesDuSegment } from './grille.js';

/** Tenues des joueurs (clés de src/costumes1880.json) et celle du compagnon. */
export const TENUES = Object.freeze(['costume', 'jupe']);
export const TENUE_PAR_DEFAUT = 'costume';
export const TENUE_COMPAGNON = 'casquette';

/** Taille du négatif (px) : le même cadrage sur tous les écrans. */
export const NEGATIF = Object.freeze({ largeur: 1200, hauteur: 900 });
/** Champ vertical de l'appareil (radians). */
export const CHAMP_PHOTO = 0.5;

/**
 * Qui a bougé pendant la pose (#655) : balancement léger, `cote` (m) et `angle` (radians), `poids` de chaque position dans la photo.
 * Il reste le plus souvent en place : ses traits se lisent encore.
 */
export const TREMBLES = Object.freeze([
    { cote: 0, angle: 0, poids: 5 }, { cote: -0.022, angle: -0.03, poids: 1 }, { cote: -0.01, angle: -0.015, poids: 1.5 },
    { cote: 0.011, angle: 0.015, poids: 1.5 }, { cote: 0.024, angle: 0.03, poids: 1 },
]);

export const tenueDuGenre = (genre) => (genre === 'femme' ? 'jupe' : TENUE_PAR_DEFAUT);
/** Tenue reçue d'un autre joueur, relue sans confiance. */
export const lireTenue = (valeur) => (TENUES.includes(valeur) ? valeur : TENUE_PAR_DEFAUT);

const texte = (valeur, max) => (typeof valeur === 'string' ? valeur.trim().slice(0, max) : '');

/** Textes réglables de la séquence (#656) : un par plan (gestes de src/logique/sequence.js), et la consigne de la pose. */
export const CLES_TEXTES = Object.freeze(['voile', 'bouchon', 'chassis', 'pose', 'consigne']);
const TEXTE_MAX = 120;

/**
 * Réglage de la photo d'une destination : { ville, annee, sequence (le photographe avant la photo), textes (ceux qui remplacent
 * ceux du jeu), telechargerSurPoste (« Télécharger » aussi sur un appareil partagé) } ou null (pas de photo). `config` : `destinations[].photo` de la
 * configuration ; un champ vide prend la valeur de la scène (`photo` du plan). Sans ville ou sans année, pas de photo : les
 * costumes n'ont de sens que dans une ville de cette époque. `fonds` (plan seulement, #724) : { <emplacement>: { x, z, lieu?, depuis? } }, ce que la
 * photo d'une mission finie là doit montrer derrière le groupe ; `lieu` : le lieu de la carte à écrire sous la photo (#759), sinon le plus proche ;
 * `depuis` { x, z } (#869) : autour d'où prendre la photo, quand le fond voulu ne se voit pas de la fin de la mission.
 */
export function lirePhoto(config, plan) {
    const c = config && typeof config === 'object' && !Array.isArray(config) ? config : {};
    if (c.active === false) return null;
    const ville = texte(c.ville, 40) || texte(plan?.photo?.ville, 40);
    const annee = texte(c.annee, 20) || texte(plan?.photo?.annee, 20);
    if (!ville || !annee) return null;
    const ecrits = c.textes && typeof c.textes === 'object' && !Array.isArray(c.textes) ? c.textes : {};
    const textes = Object.fromEntries(CLES_TEXTES.map((cle) => [cle, texte(ecrits[cle], TEXTE_MAX)]).filter(([, t]) => t));
    return { ville, annee, sequence: c.sequence !== false, textes, telechargerSurPoste: c.telechargerSurPoste === true, ...(plan?.photo?.fonds ? { fonds: plan.photo.fonds } : {}) };
}

/** Au-delà (m), le lieu nommé le plus proche n'est plus celui de la photo. */
const PORTEE_LIEU = 120;

/** Textes du carton : { lieu (celui du fond voulu, `vise`, sinon le lieu nommé le plus proche, ou ''), legende: « Ville, 1880 » }. */
export function texteDuCarton({ ville, annee }, lieux, position, vise = null) {
    const voulu = vise && lieux.find((l) => l.id === vise);
    if (voulu) return { lieu: voulu.nom, legende: `${ville}, ${annee}` };
    let proche = null;
    let d = PORTEE_LIEU;
    for (const l of lieux) {
        const e = Math.hypot(l.x - position.x, l.z - position.z);
        if (e <= d) [proche, d] = [l, e];
    }
    return { lieu: proche?.nom ?? '', legende: `${ville}, ${annee}` };
}

/**
 * Joueurs à photographier parmi `membres` (membresDeLEquipe()) : moi et les présents, y compris un joueur revenu après une coupure ;
 * pas un joueur parti. [{ nom, moi, avatar, tenue (absente : null) }].
 */
export const quiPose = (membres, tenues) => membres.filter((m) => m.moi || m.statut !== 'parti')
    .map((m) => ({ nom: m.nom, moi: m.moi, avatar: m.avatar, tenue: tenues[m.nom] ?? null }));

/**
 * Le compagnon sur la photo (#484 ; à plusieurs, un seul pour toute l'équipe, #691) : au bout du premier rang, à la même place chez
 * tous. Il est petit : au second rang, on ne le verrait pas.
 */
export function avecCompagnon(personnes, compagnon) {
    if (!compagnon) return personnes;
    const place = auPremierRang(personnes.length + 1) - 1;
    return [...personnes.slice(0, place), { ...compagnon, compagnon: true }, ...personnes.slice(place)];
}

/** Qui est flou : moi si j'ai bougé, les coéquipiers dont le nom est dans `noms` ; jamais le compagnon, même s'il porte le nom d'un joueur. */
export const estFlou = (p, { moi, noms }) => !p.compagnon && (p.moi ? moi : noms.includes(p.nom));

/** « a », « a et b », « a, b et c ». */
export const enumerer = (noms) => (noms.length > 1 ? `${noms.slice(0, -1).join(', ')} et ${noms.at(-1)}` : noms[0] ?? '');

/** Texte de remplacement de la photo (#656) : `personnes` [{ nom, moi, flou }] dans l'ordre de la photo, textes du carton. */
export function texteDeLaPhoto(personnes, { lieu, legende }) {
    const qui = [...personnes.filter((p) => p.moi).map(() => 'toi'), ...personnes.filter((p) => !p.moi).map((p) => p.nom)];
    const flous = personnes.filter((p) => p.flou && !p.moi).map((p) => p.nom);
    return [
        `Photo sépia : ${enumerer(qui)}, en costume d’époque. ${[lieu, legende].filter(Boolean).join(', ')}.`,
        personnes.some((p) => p.moi && p.flou) ? 'Tu as bougé : ton image est un peu floue.' : '',
        flous.length ? `${enumerer(flous)} ${flous.length > 1 ? 'ont bougé : leur image est un peu floue' : 'a bougé : son image est un peu floue'}.` : '',
    ].filter(Boolean).join(' ');
}

/** Nom du fichier téléchargé : « photo-ville-1880.jpg ». */
export function nomDuFichier({ ville, annee }) {
    const cle = `${ville} ${annee}`.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    return `photo-${cle || 'souvenir'}.jpg`;
}

/** Au plus par rang ; au-delà, un second rang derrière, dans les intervalles du premier. */
const PAR_RANG = 4;
const ECART = 0.72;
const PROFONDEUR = 0.75;
const auPremierRang = (n) => (n <= PAR_RANG ? n : Math.ceil(n / 2));

/**
 * Places de `n` personnes, vues de l'appareil (qui regarde vers -avant) : [{ cote, avant, angle }], `cote` (m) vers la
 * droite du groupe, `avant` (m) vers l'appareil, `angle` : un peu tournées vers le milieu.
 */
export function placesDuGroupe(n) {
    const devant = auPremierRang(n);
    return Array.from({ length: n }, (_, i) => {
        const arriere = i >= devant;
        const dansLeRang = arriere ? n - devant : devant;
        const k = arriere ? i - devant : i;
        // Autant devant que derrière : le second rang se décale d'une demi-place, sinon il serait caché
        const decalage = arriere && dansLeRang === devant ? 0.5 : 0;
        // … et les deux rangs ensemble restent centrés dans le cadre
        const cote = (k - (dansLeRang - 1) / 2 + decalage - (n > PAR_RANG && n % 2 === 0 ? 0.25 : 0)) * ECART;
        return { cote, avant: arriere ? -PROFONDEUR : 0, angle: -cote * 0.12 };
    });
}

/** Demi-largeur (m) du groupe. */
export const demiLargeur = (n) => Math.max(...placesDuGroupe(n).map((p) => Math.abs(p.cote))) + 0.35;

/** Appareil : { recul (m), hauteur, vise (m au-dessus du sol) } pour que `n` personnes tiennent en pied dans le cadre. */
export function cadreDuGroupe(n) {
    const rapport = NEGATIF.largeur / NEGATIF.hauteur;
    const demi = Math.tan(CHAMP_PHOTO / 2);
    const enHauteur = 1.06 / demi; // 2,1 m : en pied, canotier compris, les visages aussi grands que possible
    const enLargeur = (demiLargeur(n) + 0.2) / (demi * rapport);
    return { recul: Math.max(enHauteur, enLargeur), hauteur: n > PAR_RANG ? 1.9 : 1.4, vise: 0.9 };
}

/** Recul (m) de l'appareil quand un monument est demandé derrière le groupe (#809) : à 4 m, le haut de sa façade était coupé. */
const RECUL_FOND = 7;

/** Cadre avec un fond demandé : plus loin, le regard relevé, les pieds toujours juste au-dessus du bord de l'image. */
export function cadreAvecFond(n) {
    const { recul: pres, hauteur } = cadreDuGroupe(n);
    const recul = Math.max(pres, RECUL_FOND);
    return { recul, hauteur, vise: hauteur + recul * Math.tan(CHAMP_PHOTO / 2 - Math.atan((hauteur + 0.2) / recul)) };
}

/** Rayon (m) dégagé autour du trépied et du photographe (#654), et dénivelé (m) du sol de l'un à l'autre. */
const RAYON_AUTOUR = 0.35;
const DENIVELE_CHAMBRE = 0.08;

/** Ce qui doit être dégagé, [x, z] dans le repère de la chambre : son trépied, et le photographe à chacune de ses places. */
function autourDeLaChambre({ gestes }) {
    const places = Object.values(gestes).map(({ place: [x, , z] }) => [x, z]);
    return [[0, 0], [0, 0.35], ...new Map(places.map((p) => [p.join(' '), p])).values()];
}

const ANGLES = 24;
const RAYONS = [2.5, 4, 6, 9, 13, 18, 24];
/** Fond : ni un mur dans le dos, ni le vide. */
const FOND_MIN = 6;
const FOND_BON = [14, 70];
const FOND_MAX = 110;
/** Distance (m) derrière chacun où un poteau se verrait au-dessus de sa tête. */
const DERRIERE = 14;
/** Fond demandé : ce qu'il ajoute à la note, bien dans l'axe, et l'écart (radians) au-delà duquel il ne compte plus. */
const FOND_VOULU = 8;
const ECART_FOND = 0.5;

/**
 * Place du groupe : { x, z, y, angle, oeil, cible, chambre } ou null (rien de dégagé), près de `centre` (où finit la mission).
 * `chambre` { x, y, z, angle } : où poser la chambre en bois (#654), l'objectif là d'où la photo est prise ; null si le
 * photographe n'a pas sa place à côté et derrière (la photo reste possible, sans lui). `photographe` : src/photographe1880.json ;
 * absent, pas de chambre.
 *
 * `obstacles` (sol, indexés), `vue` (obstacles de la caméra, indexés), `sol(x, z)`, `limites`, `soleil` : direction
 * { x, z } de la lumière. `fond` { x, z } : ce qu'on préfère voir derrière le groupe (#724), l'appareil un peu plus loin (#809). Un quartier fermé est déjà un obstacle au sol.
 */
export function choisirPlace(reglages) {
    // Un monument à montrer : d'abord plus loin ; pas la place de reculer (ou pas pour le photographe) : le cadre habituel
    const loin = reglages.fond ? placeDansLeCadre({ ...reglages, cadre: cadreAvecFond(reglages.n) }) : null;
    return loin && (loin.chambre || !reglages.photographe) ? loin : placeDansLeCadre({ ...reglages, cadre: cadreDuGroupe(reglages.n) });
}

function placeDansLeCadre({ centre, n, obstacles, vue, sol, limites, soleil, photographe = null, fond: voulu = null, cadre }) {
    const autour = photographe && autourDeLaChambre(photographe);
    const { recul, hauteur, vise } = cadre;
    const demi = demiLargeur(n);
    const places = placesDuGroupe(n);
    const dedans = (x, z) => x > limites.minX + 1 && x < limites.maxX - 1 && z > limites.minZ + 1 && z < limites.maxZ - 1;
    let meilleure = null;
    for (const r of RAYONS) {
        for (let k = 0; k < (r === RAYONS[0] ? 8 : 16); k += 1) {
            const a = (2 * Math.PI * k) / (r === RAYONS[0] ? 8 : 16);
            const x = centre.x + Math.sin(a) * r;
            const z = centre.z + Math.cos(a) * r;
            if (!dedans(x, z) || !libre(x, z, 0.6, obstacles)) continue;
            const y = sol(x, z);
            for (let j = 0; j < ANGLES; j += 1) {
                const angle = (2 * Math.PI * j) / ANGLES;
                const note = noter({ x, z, y, angle }) - r * 0.06;
                if (note > (meilleure?.note ?? -Infinity)) meilleure = { note, x, z, y, angle };
            }
        }
    }
    if (!meilleure || meilleure.note === -Infinity) return null;
    const { x, z, y, angle } = meilleure;
    return { x, z, y, angle, ...appareil({ x, z, y, angle }), chambre: chambreDe({ x, z, angle }) };

    function appareil(p) {
        const ox = p.x + Math.sin(p.angle) * recul;
        const oz = p.z + Math.cos(p.angle) * recul;
        return { oeil: { x: ox, y: Math.max(p.y, sol(ox, oz)) + hauteur, z: oz }, cible: { x: p.x, y: p.y + vise, z: p.z } };
    }

    function chambreDe(p) {
        if (!photographe) return null;
        const d = recul + photographe.chambre.objectif[2]; // le bord de l'objectif là où la photo est prise
        const ici = { x: p.x + Math.sin(p.angle) * d, z: p.z + Math.cos(p.angle) * d, angle: p.angle + Math.PI };
        const y = sol(ici.x, ici.z);
        for (const [cx, cz] of autour) {
            const x = ici.x + Math.cos(ici.angle) * cx + Math.sin(ici.angle) * cz;
            const z = ici.z - Math.sin(ici.angle) * cx + Math.cos(ici.angle) * cz;
            if (!dedans(x, z) || !libre(x, z, RAYON_AUTOUR, obstacles) || Math.abs(sol(x, z) - y) > DENIVELE_CHAMBRE) return null;
        }
        return { ...ici, y };
    }

    /** -Infinity : place impossible. Sinon, le fond, puis la lumière. */
    function noter(p) {
        let pente = 0;
        const avant = { x: Math.sin(p.angle), z: Math.cos(p.angle) };
        const cote = { x: avant.z, z: -avant.x };
        // Du groupe à l'appareil : un couloir libre qui se resserre, sur un sol à peu près plat
        for (let d = -PROFONDEUR - 0.2; d <= recul + 0.4; d += 0.6) {
            const large = d <= 0 ? demi : demi * (1 - d / (recul + 0.4)) + 0.3;
            for (let c = -large; c <= large + 1e-6; c += Math.max(0.4, large / 3)) {
                const x = p.x + avant.x * d + cote.x * c;
                const z = p.z + avant.z * d + cote.z * c;
                if (!dedans(x, z) || !libre(x, z, 0.3, obstacles)) return -Infinity;
                const ecart = Math.abs(sol(x, z) - p.y);
                if (ecart > (d <= 0.6 ? 0.25 : 0.8)) return -Infinity;
                if (d <= 0.6) pente = Math.max(pente, ecart);
            }
        }
        const { oeil } = appareil(p);
        let fond = -6 * pente; // sur du plat : les pieds ne s'enfoncent pas
        if (photographe && !chambreDe(p)) fond -= 3; // plutôt une place où le photographe tient aussi
        for (const ecart of [-0.2, 0, 0.2]) {
            const v = { x: -Math.sin(p.angle + ecart), y: 0.04, z: -Math.cos(p.angle + ecart) };
            const l = Math.hypot(v.x, v.y, v.z);
            const direction = { x: v.x / l, y: v.y / l, z: v.z / l };
            const bout = { x: oeil.x + v.x * FOND_MAX, y: oeil.y + v.y * FOND_MAX, z: oeil.z + v.z * FOND_MAX };
            const murs = obstaclesDuSegment(vue, oeil, bout).filter((o) => o.min && !o.mer && !o.cercle && o.max[1] - o.min[1] >= 3);
            const d = Math.min(FOND_MAX, ...murs.map((o) => distanceObstacle(oeil, direction, o, FOND_MAX))) - recul;
            if (d < FOND_MIN) fond -= 2;
            else if (d >= FOND_BON[0] && d <= FOND_BON[1]) fond += 1;
            else fond += 0.4;
        }
        if (voulu) {
            const l = Math.hypot(voulu.x - oeil.x, voulu.z - oeil.z) || 1;
            const axe = -(avant.x * (voulu.x - oeil.x) + avant.z * (voulu.z - oeil.z)) / l;
            fond += FOND_VOULU * Math.max(0, 1 - Math.acos(Math.max(-1, Math.min(1, axe))) / ECART_FOND);
        }
        // Rien qui semble pousser sur une tête : poteau, arbre ou personnage juste derrière, dans l'axe de l'appareil
        for (const { cote: c, avant: a } of places) {
            const qui = { x: p.x + cote.x * c + avant.x * a, z: p.z + cote.z * c + avant.z * a };
            const l = Math.hypot(qui.x - oeil.x, qui.z - oeil.z);
            const v = { x: (qui.x - oeil.x) / l, z: (qui.z - oeil.z) / l };
            for (let d = 1; d <= DERRIERE; d += 0.5) {
                if (libre(qui.x + v.x * d, qui.z + v.z * d, 0.3, obstacles)) continue;
                fond -= 1.2;
                break;
            }
        }
        // Soleil de face, un peu de côté : visages éclairés (direction de la lumière opposée au regard du groupe)
        const s = Math.hypot(soleil.x, soleil.z) || 1;
        const face = -(avant.x * soleil.x + avant.z * soleil.z) / s;
        return fond + (face > 0 ? 1.5 * Math.min(face, 0.8) : 2 * face);
    }
}
