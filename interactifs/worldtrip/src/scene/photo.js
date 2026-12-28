/*
 * Photo souvenir de fin de niveau (#653, #684) : les joueurs présents, en costume de 1880 avec la tête de leur avatar, posent
 * dans la ville ; une image de la scène est prise par un autre point de vue, sur le canvas du jeu, et rendue au jeu qui en
 * fait un tirage (src/affichage/tirage.js). Où ils posent : src/logique/photo.js.
 *
 * La prise se fait dans une même tâche du navigateur (costumes montrés, caméra déplacée, rendu, copie, puis vue du joueur
 * rendue de nouveau) : rien n'en est jamais vu à l'écran. Les modèles, hors du build, sont chargés à l'approche de la fin
 * d'une mission (`preparer()`). Ils restent, éteints, jusqu'à la fin de la **séance** : la séquence du photographe (#655) les
 * montre, et la photo est refaite si un joueur a bougé ; `ranger()` enlève tout.
 */
import { formesVisage, pieceDuCostume, teinteCostume } from '../logique/avatar3d.js';
import { CHAMP_PHOTO, NEGATIF, TREMBLES, choisirPlace, placesDuGroupe } from '../logique/photo.js';
import { durees, imageFixe, prendreLePlan, sequenceA, sonsEntre } from '../logique/sequence.js';
import { FICHIERS, installerPhotographe } from './photographe.js';
import COSTUMES from '../costumes1880.json';
import PHOTOGRAPHE from '../photographe1880.json';

/** Attente la plus longue (ms) des matières des costumes avant la photo, et pause entre deux essais. */
const ATTENTE_MAX = 12000;
const PAUSE = 120;
/** Rendu plus grand que le négatif, puis réduit : bords lisses. Moins sur un téléphone (mémoire). */
const FINESSE = { ordinateur: 2, mobile: 1.5 };
/** Temps (s) le plus long compté entre deux images de la séquence : un appareil qui se fige ne saute pas un plan. */
const PAS_SEQUENCE = 0.5;
/** Plan le plus proche (m) de la caméra de la séquence : gros plan sur la loupe. */
const PROCHE_SEQUENCE = 0.05;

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
    let materiel = null; // promesse des deux modèles du photographe, pas encore utilisés
    let film = null; // séquence en cours : { image(dt) → prise }
    const jeter = (promesse) => promesse?.then((liste) => { for (const c of liste) c.dispose(); }).catch(() => {});
    const demanderMateriel = () => {
        const attente = Promise.all(FICHIERS.map(charger));
        attente.catch(() => { if (materiel === attente) materiel = null; });
        return attente;
    };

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

    /** Disque d'ombre de `rayon` fois celui du personnage, sous `racine` : seulement sans ombres portées. */
    const ombreSous = (racine, rayon = 1) => {
        if (!disque || rendu.ombres) return [];
        const ombre = disque.clone('photo-ombre', racine);
        ombre.skeleton = null;
        ombre.isVisible = true;
        ombre.setEnabled(true);
        // Une ombre, pas le disque du modèle, couleur sable (#714)
        ombre.material = disque.material.clone('photo-ombre');
        ombre.material.albedoColor = lineaire([30, 24, 18]);
        ombre.material.transparencyMode = 2; // mélange (Material.MATERIAL_ALPHABLEND)
        ombre.material.alpha = 0.35;
        ombre.position.y = 0.03; // au-dessus des pavés d'un sol un peu en pente
        ombre.scaling.scaleInPlace(rayon);
        return [ombre];
    };

    return {
        /** Image de la séquence en cours (`dt` s depuis la dernière) : { oeil, cible, champ, proche, chambre, centre }, ou null (pas de séquence). */
        image: (dt) => film?.image(dt) ?? null,
        /**
         * Télécharge d'avance un modèle par tenue de la liste (une erreur ne compte pas : nouvel essai à la photo), et le
         * photographe avec `sequence`.
         */
        preparer(tenues, { sequence = false } = {}) {
            if (sequence) materiel ??= demanderMateriel();
            for (const tenue of new Set(tenues)) {
                if (reserve.get(tenue)?.length) continue;
                const attente = demander(tenue);
                attente.catch(() => reserve.set(tenue, (reserve.get(tenue) ?? []).filter((c) => c !== attente)));
                reserve.set(tenue, [...(reserve.get(tenue) ?? []), attente]);
            }
        },
        /**
         * Photo de `personnes` [{ tenue, apparence, reglages }] près de `centre` { x, z } : promesse d'une séance
         * { image (canvas 2D), position, refaire(bouges) → canvas (flous, les rangs de `bouges`), equipee (promesse : la séquence
         * est possible), filmer({ temps, fixe, surImage, surSon, surFin }) → arreter(), duree (s, de la séquence), ranger() }. `sequence` faux : sans photographe ; `fond` { x, z } : à montrer derrière le groupe. Rejette si
         * aucune place n'est dégagée, si un modèle manque ou si le monde s'arrête.
         */
        async photographier(personnes, centre, { sequence = false, fond = null } = {}) {
            const modelesPrets = sequence ? materiel ?? demanderMateriel() : null;
            materiel = null;
            modelesPrets?.catch(() => {}); // relue plus bas
            const conteneurs = [];
            const maillages = [];
            const disques = [];
            const racines = [];
            const communes = new Map();
            const visibles = racines; // le photographe s'y ajoute quand il est prêt
            let photographe = null;
            let rangee = false;
            const ranger = () => {
                if (rangee) return;
                rangee = true;
                if (film?.racines === visibles) film = null;
                if (arrete()) return;
                rendu.retirer([...maillages, ...(photographe?.maillages ?? [])]);
                for (const d of disques) {
                    d.material?.dispose();
                    d.dispose();
                }
                for (const c of conteneurs) c.dispose();
                if (photographe) photographe.ranger();
                else jeter(modelesPrets);
            };
            try {
                const place = choisirPlace({ centre, n: personnes.length, photographe: PHOTOGRAPHE, fond, ...lieu() });
                if (!place) throw new Error('aucune place dégagée pour la photo');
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
                    disques.push(...ombreSous(racine));
                    racines.push(racine);
                    maillages.push(...siens);
                }
                rendu.porter(maillages);
                rendu.recevoir(maillages);
                const groupe = [...racines];
                const centreGroupe = { x: place.x, y: place.y, z: place.z };
                const prise = { oeil: place.oeil, cible: place.cible, champ: CHAMP_PHOTO, centre: centreGroupe };
                for (const fin = performance.now() + ATTENTE_MAX; ;) {
                    if (instantane(groupe, prise, () => pret(maillages) && disques.every((d) => d.isReady(true)))) break;
                    if (performance.now() > fin) throw new Error('costumes pas prêts à temps');
                    await new Promise((r) => { setTimeout(r, PAUSE); });
                    if (arrete()) throw new Error('monde arrêté');
                }
                /** Négatif : une image par position de `poses`, fondues ensemble selon leur `poids`. */
                const exposer = (poses, decaler) => {
                    const image = document.createElement('canvas');
                    Object.assign(image, { width: NEGATIF.largeur, height: NEGATIF.hauteur });
                    try {
                        const f = mobile ? FINESSE.mobile : FINESSE.ordinateur;
                        engine.setSize(NEGATIF.largeur * f, NEGATIF.hauteur * f);
                        // Dans la même tâche que le rendu : le canvas 3D ne garde pas son image au-delà
                        const ctx = image.getContext('2d', { willReadFrequently: true });
                        ctx.imageSmoothingQuality = 'high';
                        let total = 0;
                        for (const pose of poses) {
                            decaler?.(pose);
                            total += pose.poids;
                            ctx.globalAlpha = pose.poids / total; // moyenne pondérée de toutes les images
                            instantane(groupe, prise, () => ctx.drawImage(canvas, 0, 0, image.width, image.height));
                        }
                    } finally {
                        engine.resize();
                        rendre();
                        finir();
                    }
                    return image;
                };
                const image = exposer([{ poids: 1 }]);

                const equiper = async () => {
                    if (!modelesPrets || !place.chambre) return false;
                    const modeles = await modelesPrets;
                    if (arrete() || rangee) return false;
                    photographe = installerPhotographe(scene, modeles, place.chambre, image);
                    rendu.porter(photographe.maillages);
                    rendu.recevoir(photographe.maillages);
                    const [homme, chambre] = photographe.racines;
                    disques.push(...ombreSous(homme), ...ombreSous(chambre, 1.4));
                    // Matières compilées d'avance : pas d'à-coup à la première image
                    for (const fin = performance.now() + ATTENTE_MAX; !pret(photographe.maillages);) {
                        if (performance.now() > fin) return false;
                        await new Promise((r) => { setTimeout(r, PAUSE); });
                        if (arrete() || rangee) return false;
                    }
                    visibles.push(homme, chambre);
                    return true;
                };
                const equipee = equiper().catch((e) => {
                    console.warn('photographe absent :', e);
                    return false;
                });

                return {
                    image,
                    position: { x: place.x, z: place.z },
                    equipee,
                    duree: durees(PHOTOGRAPHE.gestes).total,
                    /** La même photo, un peu floue pour les joueurs de rang `bouges` : leur corps se balance pendant la pose. */
                    refaire(bouges) {
                        const avant = bouges.map((i) => ({ racine: groupe[i], x: groupe[i].position.x, z: groupe[i].position.z, angle: groupe[i].rotation.y }));
                        const poser = ({ cote, angle }) => {
                            for (const a of avant) {
                                a.racine.position.x = a.x + Math.cos(place.angle) * cote;
                                a.racine.position.z = a.z - Math.sin(place.angle) * cote;
                                a.racine.rotation.y = a.angle + angle;
                            }
                        };
                        try {
                            return exposer(TREMBLES, poser);
                        } finally {
                            poser({ cote: 0, angle: 0 });
                        }
                    },
                    /**
                     * Joue la séquence sur l'écran du jeu : `surImage(etat)` à chaque image (sequenceA()), `surSon(nom)`, `surFin()` au
                     * bout. `temps()` : secondes depuis le départ commun (à plusieurs, #656), négatives avant lui ; sans elle, celui des images
                     * rendues. `fixe` : une image par plan (mouvements réduits). Rend la fonction qui l'arrête et rend la caméra au joueur.
                     */
                    filmer({ temps = null, fixe = false, surImage, surSon, surFin }) {
                        let t = temps ? temps() : 0;
                        let avant = temps ? t : -1; // arrivé en cours de route : pas les sons d'avant
                        for (const r of visibles) r.setEnabled(true);
                        const ici = {
                            racines: visibles,
                            image(dt) {
                                t = temps ? temps() : t + Math.min(dt, PAS_SEQUENCE);
                                const etat = sequenceA(t, PHOTOGRAPHE.gestes);
                                const vu = fixe ? imageFixe(etat) : etat;
                                photographe.montrer(vu.plan.geste, vu.instant);
                                for (const nom of sonsEntre(avant, t, PHOTOGRAPHE.gestes)) surSon(nom);
                                avant = t;
                                surImage(etat);
                                if (etat.fini) surFin();
                                const rapport = canvas.clientWidth / Math.max(1, canvas.clientHeight);
                                return { ...prendreLePlan(vu, place.chambre, rapport, lieu().vue), proche: PROCHE_SEQUENCE, chambre: place.chambre, centre: centreGroupe };
                            },
                        };
                        film = ici;
                        return () => {
                            if (film === ici) film = null;
                            if (arrete() || rangee) return;
                            for (const r of visibles) r.setEnabled(false);
                            finir();
                        };
                    },
                    ranger,
                };
            } catch (e) {
                ranger();
                throw e;
            } finally {
                // Costumes demandés d'avance et pas utilisés (un joueur parti)
                if (!arrete()) {
                    for (const liste of reserve.values()) for (const c of liste) c.then((reste) => reste.dispose()).catch(() => {});
                    reserve.clear();
                }
            }
        },
    };
}
