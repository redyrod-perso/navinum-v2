/*
 * Voyage : la configuration de l'étape (`destinations`, réglées dans l'admin, #387) lue et revérifiée, sans DOM ni
 * moteur 3D (testé par `npm test`). Chaque destination est une scène du catalogue (src/scenes/) avec ses PNJ et ses
 * objets posés sur les emplacements nommés de la scène. Chaque élément devient un point d'intérêt (repère, lieu
 * proche, action) et un obstacle (le personnage ne le traverse pas ; un objet ramassé n'en est plus un). Une destination
 * suivie d'une autre a en plus son point de sortie (« Prendre le bateau »), qui n'est pas un obstacle. Une scène avec
 * un ferry-boat (#492, src/logique/ferry.js) ou une ligne (#555, ligne.js) a en plus un passeur par quai ou par arrêt
 * (points « ferry », obstacles comme un PNJ).
 */
import { lirePhoto } from './photo.js';
import { lireVehicule, pointsDuFerry } from './ferry.js';
import { lireMissions } from './missions.js';
import { lieuxAVoir } from './monuments.js';
import { contenuDuNiveau, planDuNiveau } from './niveaux.js';
import { adresseImage, lireAccueilTutoriel } from './tutoriel.js';

/** Silhouette d'un PNJ au sol (m) et hauteur de son repère. */
export const PNJ = { rayon: 0.3, haut: 1.75, repere: 2.4 };

/** Hauteur du repère du point de sortie. */
export const SORTIE = { repere: 1.6 };

/**
 * Bornes du voyage (schéma de la configuration, revérifiées ici). 16 PNJ et 24 objets pour une grande scène (#488) ;
 * sur une petite, ses 6 à 10 emplacements (un élément chacun) bornent déjà leur nombre.
 */
export const LIMITES = { destinations: 3, pnj: 16, objets: 24 };

/**
 * Formes d'objets du jeu : un nœud de `public/modeles/objets.glb` chacune (outils/blender/objets.py), posé au centre
 * de l'emplacement et tourné selon son angle, et son dessin `public/images/<forme>.svg` (fiche sans image de la
 * médiathèque, carnet). `rayon` : emprise au sol (obstacle), `haut` : hauteur, `repere` : hauteur du repère.
 */
export const FORMES = {
    cagette: { libelle: 'Cagette de fruits', rayon: 0.32, haut: 0.45, repere: 1.3 },
    amphore: { libelle: 'Amphore', rayon: 0.3, haut: 0.9, repere: 1.7 },
    panier: { libelle: 'Panier en osier', rayon: 0.28, haut: 0.5, repere: 1.3 },
    filet: { libelle: 'Filet de pêche roulé', rayon: 0.35, haut: 0.35, repere: 1.2 },
    jarre: { libelle: 'Jarre', rayon: 0.3, haut: 0.7, repere: 1.5 },
    coquillage: { libelle: 'Grand coquillage', rayon: 0.25, haut: 0.3, repere: 1.1 },
    registre: { libelle: 'Registre posé sur une caisse', rayon: 0.32, haut: 0.55, repere: 1.4 },
    poissons: { libelle: 'Caisse de poissons', rayon: 0.32, haut: 0.3, repere: 1.2 },
    cordage: { libelle: 'Rouleau de cordage', rayon: 0.35, haut: 0.3, repere: 1.2 },
    billet: { libelle: 'Billet de tramway', rayon: 0.25, haut: 0.3, repere: 1.1 },
    baril: { libelle: 'Baril de fruits secs', rayon: 0.28, haut: 0.55, repere: 1.4 },
    plan: { libelle: 'Plan déroulé sur une caisse', rayon: 0.35, haut: 0.52, repere: 1.4 },
    fagot: { libelle: 'Fagot de planches', rayon: 0.4, haut: 0.35, repere: 1.2 },
    barrique: { libelle: 'Barrique', rayon: 0.36, haut: 0.95, repere: 1.8 },
    feuilles: { libelle: 'Feuilles de fer-blanc empilées', rayon: 0.35, haut: 0.42, repere: 1.3 },
    maillet: { libelle: 'Maillet et ciseau sur un bloc de pierre', rayon: 0.32, haut: 0.55, repere: 1.4 },
    canette: { libelle: 'Canette de fil de soie sur une caisse', rayon: 0.28, haut: 0.62, repere: 1.5 },
    marionnette: { libelle: 'Marionnette à natte, assise sur un banc', rayon: 0.36, haut: 0.88, repere: 1.7 },
    'marionnette-tablier': { libelle: 'Marionnette au gros nez, en tablier, assise sur un banc', rayon: 0.36, haut: 0.85, repere: 1.7 },
    carton: { libelle: 'Carton percé d’un métier à tisser', rayon: 0.3, haut: 0.42, repere: 1.3 },
    lanterne: { libelle: 'Lanterne de métal', rayon: 0.2, haut: 0.62, repere: 1.5 },
};

/**
 * Apparences des PNJ : un humain réaliste (`modele`, #519 : homme, femme ou ancien, src/personnages.json), teint
 * (vêtement, pantalon, peau, cheveux ; RVB 0-255, comme les matières des .glb). Les noms des matières sont ceux de
 * outils/blender/humains.py. Costumes de 1880 (#493) : `accessoires`
 * montre des pièces du personnage cachées sinon (chapeau, casquette, foulard, tablier : une matière chacune, teinte
 * possible comme les autres ; robe de 1880, #728, modèle `femme1880` : aussi `bonnet`, `chale` et `chignon`) ; `sans` cache des pièces visibles sinon (le sac à dos du voyageur).
 */
export const ACCESSOIRES = ['chapeau', 'casquette', 'foulard', 'tablier', 'bonnet', 'chale', 'chignon'];
export const APPARENCES = {
    marchande: { libelle: 'T-shirt bleu, cheveux bruns', modele: 'femme', vetement: [47, 109, 181], pantalon: [52, 73, 94], peau: [217, 162, 122], cheveux: [59, 42, 32] },
    pecheur: { libelle: 'Ciré jaune, cheveux gris', modele: 'homme', vetement: [224, 178, 40], pantalon: [40, 55, 80], peau: [196, 140, 100], cheveux: [150, 150, 150] },
    ancien: { libelle: 'Gilet brun, cheveux blancs', modele: 'ancien', vetement: [120, 80, 50], pantalon: [90, 90, 90], peau: [232, 190, 160], cheveux: [235, 235, 230] },
    jeune: { libelle: 'T-shirt rouge, cheveux noirs', modele: 'homme', vetement: [200, 60, 50], pantalon: [60, 90, 140], peau: [141, 90, 59], cheveux: [25, 20, 18] },
    jardiniere: { libelle: 'T-shirt vert, cheveux roux', modele: 'femme', vetement: [80, 140, 70], pantalon: [110, 85, 60], peau: [240, 200, 170], cheveux: [170, 80, 40] },
    // Costumes de 1880 (#493)
    poissonniere: {
        libelle: '1880 : poissonnière (robe, foulard, tablier blanc)', modele: 'femme1880', vetement: [96, 70, 120], jupe: [58, 62, 84], peau: [214, 160, 120],
        cheveux: [50, 35, 28], foulard: [196, 72, 52], tablier: [238, 234, 222], accessoires: ['foulard', 'tablier'], sans: ['sac'],
    },
    marchande1880: {
        libelle: '1880 : marchande (robe, foulard, tablier bleu)', modele: 'femme1880', vetement: [150, 110, 70], jupe: [96, 54, 48], peau: [230, 180, 145],
        cheveux: [90, 55, 30], foulard: [232, 196, 90], tablier: [70, 100, 150], accessoires: ['foulard', 'tablier'], sans: ['sac'],
    },
    ouvriere1880: {
        libelle: '1880 : ouvrière (robe grise, coiffe blanche, tablier)', modele: 'femme1880', vetement: [92, 108, 124], jupe: [72, 78, 90], peau: [226, 176, 142],
        cheveux: [120, 80, 45], bonnet: [242, 240, 232], tablier: [168, 160, 142], accessoires: ['bonnet', 'tablier'], sans: ['sac'],
    },
    dame1880: {
        libelle: '1880 : institutrice, dame (robe prune, châle, chapeau)', modele: 'femme1880', vetement: [84, 62, 92], jupe: [70, 48, 74], peau: [234, 190, 160],
        cheveux: [70, 45, 30], chignon: [70, 45, 30], chapeau: [44, 38, 50], chale: [132, 58, 56], accessoires: ['chapeau', 'chignon', 'chale'], sans: ['sac'],
    },
    passeur: {
        libelle: '1880 : marin (vareuse bleue, casquette)', modele: 'homme', vetement: [40, 60, 110], pantalon: [230, 226, 214], peau: [196, 140, 100],
        cheveux: [60, 50, 45], casquette: [30, 35, 50], accessoires: ['casquette'], sans: ['sac'],
    },
    officier: {
        libelle: '1880 : officier de santé (redingote noire, chapeau)', modele: 'homme', vetement: [35, 35, 42], pantalon: [55, 55, 62], peau: [232, 190, 160],
        cheveux: [120, 110, 100], chapeau: [25, 25, 30], accessoires: ['chapeau'], sans: ['sac'],
    },
    restaurateur: {
        libelle: '1880 : restaurateur (veste blanche, tablier)', modele: 'homme', vetement: [240, 238, 230], pantalon: [45, 45, 55], peau: [220, 168, 130],
        cheveux: [40, 30, 25], tablier: [250, 250, 248], accessoires: ['tablier'], sans: ['sac'],
    },
    cordier: {
        libelle: '1880 : cordier (chemise écrue, tablier de cuir)', modele: 'homme', vetement: [222, 210, 180], pantalon: [95, 80, 60], peau: [200, 145, 105],
        cheveux: [110, 70, 40], tablier: [110, 70, 45], accessoires: ['tablier'], sans: ['sac'],
    },
    portefaix: {
        libelle: '1880 : portefaix (tricot rouge, chapeau de feutre)', modele: 'homme', vetement: [170, 60, 50], pantalon: [70, 75, 90], peau: [180, 125, 90],
        cheveux: [30, 25, 20], chapeau: [90, 70, 50], accessoires: ['chapeau'], sans: ['sac'],
    },
};
export const APPARENCE_PAR_DEFAUT = 'marchande';

/**
 * Pièce du personnage de matière `matiere` visible avec `apparence` (#493) ? Un accessoire de 1880 ne se montre que si
 * l'apparence le demande ; une pièce de `sans` est cachée. Sans apparence (le joueur, les autres joueurs) : le
 * voyageur d'aujourd'hui, sans accessoire.
 */
export function pieceVisible(apparence, matiere) {
    if (ACCESSOIRES.includes(matiere)) return Boolean(apparence?.accessoires?.includes(matiere));
    return !apparence?.sans?.includes(matiere);
}

const texte = (valeur, max) => (typeof valeur === 'string' ? valeur.trim().slice(0, max) : '');
const objet = (valeur) => (valeur && typeof valeur === 'object' && !Array.isArray(valeur) ? valeur : {});
const liste = (valeur) => (Array.isArray(valeur) ? valeur : []);

/**
 * Altitude (m) du repère d'un point d'intérêt : sa hauteur au-dessus du sol, là où il est. `sol(x, z)` : hauteur du
 * sol (relief d'une grande scène, 0 sur une petite). Sur une grande scène, PNJ et objets sont posés sur le relief
 * (#493 : sans quoi un PNJ du Panier, 30 m plus haut que le port, serait enterré).
 */
export const altitudeRepere = (point, sol) => sol(point.x, point.z) + point.hauteur;

/**
 * Éléments d'une destination → points d'intérêt { id, type, emplacement, x, z, angle, hauteur, forme?, donnees }.
 * L'identifiant d'un point est celui de son emplacement (un seul élément par emplacement), sauf `id` donné. Un élément
 * dont l'emplacement est inconnu de la scène, réservé à l'autre type, déjà pris, ou dont la forme est inconnue est
 * ignoré : `signaler(message)` le dit (console en mode debug), le jeu continue.
 */
export function pointsDeScene(scene, contenu = {}, signaler = () => {}) {
    const emplacements = new Map(scene.emplacements.map((e) => [e.id, e]));
    const pris = new Set();
    const points = [];
    const poser = (element, type, n) => {
        const nom = element.id ?? `${type === 'pnj' ? 'PNJ' : 'objet'} ${n}`;
        const e = emplacements.get(element.emplacement);
        if (!e) return signaler(`${nom} : emplacement « ${element.emplacement} » inconnu de la scène ${scene.id}`);
        if (!e.pour.includes(type)) return signaler(`${nom} : l'emplacement « ${e.id} » n'accueille pas de ${type}`);
        if (pris.has(e.id)) return signaler(`${nom} : l'emplacement « ${e.id} » est déjà pris`);
        if (type === 'objet' && !Object.hasOwn(FORMES, element.forme)) return signaler(`${nom} : forme « ${element.forme} » inconnue`);
        pris.add(e.id);
        const hauteur = type === 'pnj' ? PNJ.repere : FORMES[element.forme].repere;
        points.push({
            id: element.id ?? e.id, type, emplacement: e.id, x: e.x, z: e.z, angle: e.angle, hauteur,
            ...(type === 'objet' ? { forme: element.forme } : {}),
            donnees: element,
        });
        return null;
    };
    liste(contenu.pnj).forEach((p, i) => poser(p, 'pnj', i + 1));
    liste(contenu.objets).forEach((o, i) => poser(o, 'objet', i + 1));
    return points;
}

/**
 * Emplacement de la configuration (« scène/emplacement », la liste de l'admin, ou l'emplacement seul) → identifiant de
 * l'emplacement dans `scene`. Celui d'une autre scène devient inconnu (l'élément est alors ignoré et signalé).
 */
function emplacementDe(valeur, scene) {
    const v = typeof valeur === 'string' ? valeur : '';
    if (!v.includes('/')) return v;
    return v.startsWith(`${scene.id}/`) ? v.slice(scene.id.length + 1) : v;
}

/** PNJ de la configuration → élément sûr (textes bornés, apparence connue, 2 choix au plus). */
function lirePnj(p, scene, signaler, n) {
    let apparence = p.apparence ?? APPARENCE_PAR_DEFAUT;
    if (!Object.hasOwn(APPARENCES, apparence)) {
        signaler(`PNJ ${n} : apparence « ${apparence} » inconnue, ${APPARENCE_PAR_DEFAUT} à la place`);
        apparence = APPARENCE_PAR_DEFAUT;
    }
    const choix = liste(p.choix).slice(0, 2).map((c) => texte(c, 120));
    const reponses = liste(p.reponses).slice(0, 2).map((r) => texte(r, 400));
    return {
        emplacement: emplacementDe(p.emplacement, scene),
        nom: texte(p.nom, 40) || 'Habitant',
        metier: texte(p.metier, 60),
        apparence,
        replique: texte(p.replique, 400),
        // Fait donné sous le dialogue, hors de la bouche du personnage (#828) ; '' : rien
        saviez: texte(p.saviez, 300),
        // Un choix sans texte ou sans réponse n'est pas proposé
        dialogue: choix.map((c, i) => ({ choix: c, reponse: reponses[i] ?? '' })).filter((d) => d.choix && d.reponse),
    };
}

/** Objet de la configuration → élément sûr. */
function lireObjet(o, scene) {
    return { emplacement: emplacementDe(o.emplacement, scene), nom: texte(o.nom, 60) || 'Objet', texte: texte(o.texte, 600), forme: o.forme, image: adresseImage(o.image) };
}

/**
 * Configuration (`config.destinations`) → voyage : [{ rang, index, scene, plan, titre, accueil,
 * accueilTutoriel (tutoriel.js, #581, ou null), points, photo (photo.js, #653, ou null), missions }], dans l'ordre. `scene` : le plan complet (3D, mémoire) ; `plan` : le même réduit au niveau joué (carte, lieux, monuments).
 * `index` : rang de la destination dans la configuration (pointeur de l'épreuve d'une mission, #392) ;
 * `missions` : src/logique/missions.js. `catalogue`
 * : les scènes par identifiant (src/scenes/index.js). Une destination dont la scène est inconnue, un élément invalide
 * ou en trop sont ignorés et signalés ; sans aucune destination valable, la scène `parDefaut`, vide. Chaque destination
 * suivie d'une autre reçoit le point de sortie de sa scène (`plan.sortie`), et chacune les passeurs de son ferry-boat ou les
 * cochers de sa ligne. `niveau` : niveau de difficulté joué (niveaux.js, #573) : seuls ses personnages, objets,
 * missions et arrêts sont là ; null : tout.
 */
export function lireVoyage(config, catalogue, { parDefaut, signaler = () => {}, niveau = null } = {}) {
    const voyage = [];
    const ids = new Set(); // identifiants des missions, uniques dans le voyage
    liste(objet(config).destinations).forEach((d0, i) => {
        const d = objet(d0);
        const n = i + 1;
        const scene = Object.hasOwn(catalogue, d.scene) ? catalogue[d.scene] : null;
        if (!scene) return signaler(`destination ${n} : scène « ${d.scene} » inconnue`);
        if (voyage.length >= LIMITES.destinations) return signaler(`destination ${n} : au plus ${LIMITES.destinations} destinations`);
        const ici = (message) => signaler(`destination ${n} : ${message}`);
        const contenu = contenuDuNiveau(d, scene, niveau, (v) => emplacementDe(v, scene));
        const pnj = contenu.pnj.map(objet);
        const objets = contenu.objets.map(objet);
        if (pnj.length > LIMITES.pnj) ici(`au plus ${LIMITES.pnj} PNJ, les suivants sont ignorés`);
        if (objets.length > LIMITES.objets) ici(`au plus ${LIMITES.objets} objets, les suivants sont ignorés`);
        const points = pointsDeScene(scene, {
            pnj: pnj.slice(0, LIMITES.pnj).map((p, k) => lirePnj(p, scene, ici, k + 1)),
            objets: objets.slice(0, LIMITES.objets).map((o) => lireObjet(o, scene)),
        }, ici);
        const titre = texte(d.titre, 80) || scene.titre;
        voyage.push({
            rang: voyage.length,
            index: i,
            scene,
            plan: contenu.plan,
            titre,
            accueil: texte(d.accueil, 600),
            // Écran « Ta mission » (#581) : lu avant le choix du niveau, donc parmi les personnages de tous les niveaux
            accueilTutoriel: lireAccueilTutoriel(d.accueilTutoriel, {
                titre, scene: scene.id, emplacementDe: (v) => emplacementDe(v, scene), personnages: liste(d.pnj).map((p, k) => lirePnj(objet(p), scene, () => {}, k + 1)),
            }),
            points,
            /** Photo souvenir de fin de mission (#653) : { ville, annee }, ou null. */
            photo: lirePhoto(d.photo, scene),
            missions: lireMissions(d.missions, {
                destination: i, points, ids, signaler: ici, emplacementDe: (v) => emplacementDe(v, scene), emplacements: scene.emplacements, lieux: lieuxAVoir(contenu.plan),
                garder: (m) => contenu.missions.includes(m),
            }),
        });
        return null;
    });
    if (!voyage.length) {
        signaler(`aucune destination valable : ${parDefaut}, vide`);
        const scene = catalogue[parDefaut];
        voyage.push({ rang: 0, index: 0, scene, plan: planDuNiveau(scene, niveau), titre: scene.titre, accueil: '', accueilTutoriel: null, photo: null, points: [], missions: [] });
    }
    for (const d of voyage) d.points.push(...pointsDuFerry(lireVehicule(d.plan, { niveau })));
    for (const d of voyage.slice(0, -1)) {
        const { sortie } = d.scene;
        if (sortie) {
            d.points.push({ id: 'sortie', type: 'sortie', libelle: sortie.libelle, x: sortie.x, z: sortie.z, angle: sortie.angle, hauteur: SORTIE.repere });
        }
    }
    return voyage;
}

/** Obstacles des éléments posés : cercle au sol (et boîte englobante pour la caméra) ; « objet » pour les ramassés. */
export function obstaclesDesPoints(points) {
    return points.filter((p) => p.type !== 'sortie').map((p) => {
        const { rayon, haut } = p.type === 'pnj' || p.type === 'ferry' ? PNJ : FORMES[p.forme];
        return {
            nom: p.id,
            ...(p.type === 'objet' ? { objet: p.id } : {}),
            cercle: { x: p.x, z: p.z, r: rayon },
            min: [p.x - rayon, 0, p.z - rayon],
            max: [p.x + rayon, haut, p.z + rayon],
        };
    });
}

/** Tous les obstacles d'une destination : ceux de la scène et ceux de ses éléments. */
export function obstaclesDeDestination(scene, points) {
    return [...scene.obstacles, ...obstaclesDesPoints(points)];
}
