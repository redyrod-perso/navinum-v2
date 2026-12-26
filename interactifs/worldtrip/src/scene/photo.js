/*
 * Photo souvenir de fin de mission (#653) : les joueurs présents, en costume de 1880 avec la tête de leur avatar, posent
 * dans la ville ; une image de la scène est prise par un autre point de vue, sur le canvas du jeu, et rendue au jeu qui en
 * fait un tirage (src/affichage/tirage.js). Où ils posent : src/logique/photo.js.
 *
 * Tout se passe dans une même tâche du navigateur (costumes montrés, caméra déplacée, rendu, copie, puis vue du joueur
 * rendue de nouveau) : rien n'en est jamais vu à l'écran. Les modèles, hors du build, sont chargés à l'approche de la fin
 * d'une mission (`preparer()`) et rien n'en reste après la photo.
 */
import { formesVisage, pieceDuCostume, teinteCostume } from '../logique/avatar3d.js';
import { CHAMP_PHOTO, NEGATIF, choisirPlace, placesDuGroupe } from '../logique/photo.js';
import COSTUMES from '../costumes1880.json';
import PHOTOGRAPHE from '../photographe1880.json';

/** Attente la plus longue (ms) des matières des costumes avant la photo, et pause entre deux essais. */
const ATTENTE_MAX = 12000;
const PAUSE = 120;
/** Rendu plus grand que le négatif, puis réduit : bords lisses. Moins sur un téléphone (mémoire). */
const FINESSE = { ordinateur: 2, mobile: 1.5 };

/**
 * Habille un modèle de costume (conteneur glTF) avec la tête d'un avatar : `apparence` (apparenceAvatar()) et `reglages`
 * (ramenés au catalogue), ou null. `lineaire(rgb)` → Color3. Les pièces inutiles (autres coupes) sont supprimées. Rend les
 * maillages montrés. Aussi utilisé par outils/costumes/page.js.
 */
export function habiller(conteneur, { apparence = null, reglages = null }, lineaire) {
    const formes = formesVisage(reglages);
    const montres = [];
    for (const m of [...conteneur.meshes]) {
        const matiere = m.material?.name;
        if (!matiere) continue;
        if (!pieceDuCostume(apparence, matiere)) {
            conteneur.meshes.splice(conteneur.meshes.indexOf(m), 1);
            m.dispose();
            continue;
        }
        const teinte = teinteCostume(apparence, matiere);
        if (teinte) m.material.albedoColor = lineaire(teinte);
        const cibles = m.morphTargetManager;
        for (let i = 0; i < (cibles?.numTargets ?? 0); i += 1) {
            const cible = cibles.getTarget(i);
            cible.influence = formes.includes(cible.name) ? 1 : 0;
        }
        m.isPickable = false;
        m.alwaysSelectAsActiveMesh = true; // la boîte d'un corps animé est fausse
        montres.push(m);
    }
    return montres;
}

const TEXTURES = ['albedoTexture', 'bumpTexture', 'metallicTexture'];

/** Deux joueurs dans la même tenue : les textures du premier servent aux deux (mémoire des téléphones). */
function partagerTextures(conteneur, tenue, communes) {
    for (const matiere of conteneur.materials) {
        for (const place of TEXTURES) {
            const t = matiere[place];
            if (!t) continue;
            const cle = `${tenue}/${matiere.name}/${place}`;
            const commune = communes.get(cle);
            if (!commune) communes.set(cle, t);
            else if (commune !== t) {
                matiere[place] = commune;
                t.dispose();
            }
        }
    }
}

/**
 * Appareil photo du monde 3D. `charger(chemin)` → promesse du conteneur glTF ; `disque` : disque d'ombre du personnage, copié
 * sous chacun quand le cran n'a pas d'ombres portées ; `lieu()` : { obstacles, vue, sol, limites, soleil } de
 * choisirPlace() ; `cacher(cadre)` : retire du champ ce qui ne pose pas, rend la fonction qui le remet ; `rendre(prise)` : une
 * image depuis { oeil, cible, champ }, ou la vue du joueur sans argument ; `finir()` : après chaque image
 * prise, la mesure de fluidité repart de zéro ; `arrete()` : le monde n'existe plus.
 */
export function creerPhoto({ scene, engine, canvas, rendu, lineaire, mobile, charger, disque, lieu, cacher, rendre, finir, arrete }) {
    const reserve = new Map(); // tenue → promesses de conteneurs pas encore utilisés
    const demander = (tenue) => charger(COSTUMES[tenue].fichier);
    const prendre = (tenue) => reserve.get(tenue)?.shift() ?? demander(tenue);

    const pret = (maillages) => maillages.every((m) => m.isReady(true)
        && (!rendu.ombres || (m.subMeshes ?? []).every((s) => rendu.ombres.isReady(s, false, false))));

    /** Costumes montrés, rendus par `prise`, cachés de nouveau, vue du joueur rendue : `fait()` lit le canvas entre les deux. */
    const instantane = (racines, prise, fait) => {
        const remettre = cacher(prise);
        for (const r of racines) r.setEnabled(true);
        try {
            rendre(prise);
            return fait();
        } finally {
            for (const r of racines) r.setEnabled(false);
            remettre();
            rendre();
            finir();
        }
    };

    return {
        /** Télécharge d'avance un modèle par tenue de la liste (une erreur ne compte pas : nouvel essai à la photo). */
        preparer(tenues) {
            for (const tenue of new Set(tenues)) {
                if (reserve.get(tenue)?.length) continue;
                const attente = demander(tenue);
                attente.catch(() => reserve.set(tenue, (reserve.get(tenue) ?? []).filter((c) => c !== attente)));
                reserve.set(tenue, [...(reserve.get(tenue) ?? []), attente]);
            }
        },
        /**
         * Photo de `personnes` [{ tenue, apparence, reglages }] près de `centre` { x, z } : promesse de { image (canvas 2D),
         * position }. Rejette si aucune place n'est dégagée, si un modèle manque ou si le monde s'arrête.
         */
        async photographier(personnes, centre) {
            const place = choisirPlace({ centre, n: personnes.length, photographe: PHOTOGRAPHE, ...lieu() });
            if (!place) throw new Error('aucune place dégagée pour la photo');
            const conteneurs = [];
            const maillages = [];
            const disques = [];
            const racines = [];
            const communes = new Map();
            try {
                // Un à la fois : le pic de mémoire reste celui d'un seul modèle
                for (const [i, ou] of placesDuGroupe(personnes.length).entries()) {
                    const p = personnes[i];
                    const conteneur = await prendre(p.tenue);
                    if (arrete()) throw new Error('monde arrêté');
                    conteneurs.push(conteneur);
                    partagerTextures(conteneur, p.tenue, communes);
                    const siens = habiller(conteneur, p, lineaire);
                    const racine = conteneur.meshes[0];
                    racine.setEnabled(false);
                    conteneur.addAllToScene();
                    racine.rotationQuaternion = null;
                    // `cote` vers la droite de l'image : l'appareil regarde le groupe de face
                    const x = place.x + Math.cos(place.angle) * ou.cote + Math.sin(place.angle) * ou.avant;
                    const z = place.z - Math.sin(place.angle) * ou.cote + Math.cos(place.angle) * ou.avant;
                    racine.position.set(x, lieu().sol(x, z), z);
                    racine.rotation.y = place.angle + ou.angle;
                    for (const g of conteneur.animationGroups) g.start(true);
                    if (disque && !rendu.ombres) {
                        const ombre = disque.clone(`photo-ombre-${i}`, racine);
                        ombre.skeleton = null;
                        ombre.isVisible = true;
                        ombre.setEnabled(true);
                        // Une ombre, pas le disque clair du jeu, qui prend la couleur du sable
                        ombre.material = disque.material.clone(`photo-ombre-${i}`);
                        ombre.material.albedoColor = lineaire([30, 24, 18]);
                        ombre.material.transparencyMode = 2; // mélange (Material.MATERIAL_ALPHABLEND)
                        ombre.material.alpha = 0.35;
                        ombre.position.y = 0.03; // au-dessus des pavés d'un sol un peu en pente
                        disques.push(ombre);
                    }
                    racines.push(racine);
                    maillages.push(...siens);
                }
                rendu.porter(maillages);
                rendu.recevoir(maillages);
                const prise = { oeil: place.oeil, cible: place.cible, champ: CHAMP_PHOTO, centre: { x: place.x, y: place.y, z: place.z } };
                for (const fin = performance.now() + ATTENTE_MAX; ;) {
                    if (instantane(racines, prise, () => pret(maillages) && disques.every((d) => d.isReady(true)))) break;
                    if (performance.now() > fin) throw new Error('costumes pas prêts à temps');
                    await new Promise((r) => { setTimeout(r, PAUSE); });
                    if (arrete()) throw new Error('monde arrêté');
                }
                const image = document.createElement('canvas');
                Object.assign(image, { width: NEGATIF.largeur, height: NEGATIF.hauteur });
                try {
                    const f = mobile ? FINESSE.mobile : FINESSE.ordinateur;
                    engine.setSize(NEGATIF.largeur * f, NEGATIF.hauteur * f);
                    // Dans la même tâche que le rendu : le canvas 3D ne garde pas son image au-delà
                    const ctx = image.getContext('2d', { willReadFrequently: true });
                    ctx.imageSmoothingQuality = 'high';
                    instantane(racines, prise, () => ctx.drawImage(canvas, 0, 0, image.width, image.height));
                } finally {
                    engine.resize();
                    rendre();
                    finir();
                }
                return { image, position: { x: place.x, z: place.z } };
            } finally {
                if (!arrete()) {
                    rendu.retirer(maillages);
                    for (const d of disques) {
                        d.material?.dispose();
                        d.dispose();
                    }
                    for (const c of conteneurs) c.dispose();
                    for (const liste of reserve.values()) for (const c of liste) c.then((reste) => reste.dispose()).catch(() => {});
                    reserve.clear();
                }
            }
        },
    };
}
