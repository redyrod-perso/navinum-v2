/*
 * Vie de la ville en 3D (#494) : passants, bateaux qui tanguent, pavillons, vapeurs et leur fumée, mouettes.
 * Toute la logique (trajets, houle, vol, fumée, nombres par cran de qualité, mouvements réduits) est dans
 * src/logique/vie.js, testée ; ici, seulement l'affichage.
 *
 * Coût réduit : les passants sont des **instances** d'une silhouette animée par apparence (SILHOUETTES : pièces
 * fusionnées en un maillage, un squelette que toutes ses copies partagent), qui passent au-delà de distanceDetail(cran)
 * à la version allégée du modèle (#519 : un quart des triangles, niveau de détail de Babylon.js) ; mouettes, pavillons et bouffées de fumée
 * sont des instances d'un seul maillage ; les bateaux du décor (barques, voiliers des modèles des quartiers) ne
 * bougent qu'à moins de PORTEE_BATEAUX m de la caméra, et restent figés au-delà. Dans une grande ville (#558), seuls les
 * passants et les véhicules les plus proches de la caméra sont posés, dans la limite du cran.
 */
import { assiette } from '../logique/ferry.js';
import { LUEURS } from '../logique/lueurs.js';
import { pieceVisible } from '../logique/voyage.js';
import { cadence, distanceDetail, modeleDe, niveauDetail } from '../logique/personnages.js';
import PERSONNAGES from '../personnages.json';
import {
    BRUME, FORMES_CIRCUIT, ROUE, SILHOUETTES, angleRoue, balancement, bouffee, claquement, foule, habitants, lesPlusProches, lireVie, nappeDeBrume, passants, piecesRoue, phaseDe, positionCircuit, positionPassant,
    vehiculesDesCircuits, vitesseSilhouette, vol,
} from '../logique/vie.js';
import { PORTEE_ANIMATION, creerFormes } from './circulation.js';
import { colorer } from './figurants.js';
import { rayonDisque } from './ombres.js';
import { MOBILES, mobilePassant, mobileVehicule } from '../logique/mobiles.js';
import { estDisqueOmbre } from '../logique/qualite.js';
import { creerLueurs } from './lueurs.js';
import { creerPostes } from './postes.js';
import { souffler } from './souffle.js';

// Classes du moteur, données par monde.js (`babylon`) : ce module n'importe rien de @babylonjs, si bien que le morceau
// vendor-babylon du build reste le même fichier (ses exports ne changent ni de liste ni d'ordre).
let Matrix;
let CreateBox;
let Mesh;
let PBRMaterial;

/** Les bateaux du décor plus loin que ceci (m) de la caméra ne tanguent pas (on ne les distingue plus). */
const PORTEE_BATEAUX = 110;
/** Bouffées de fumée par cheminée de bateau ; une cheminée de maison (#865) en a moins, plus petites. */
const BOUFFEES = 7;
const FUMEE_MAISON = { bouffees: 5, taille: 0.6, montee: 0.9 };
/** Bateaux du décor (noms des nœuds posés par outils/blender/ville.py : `<quartier>-barque-…`, `-voilier-<taille>-…`). */
const BATEAU = /^q\d+-(barque|voilier)-(\d+)/;
/** Navires de la ville posés par son lanceur (`amarres` du plan, #558) : `<quartier>-<nom>-<numéro>`. */
const AMARRE = /^q\d+-(.+)-\d+$/;
/** Période (s) du choix des passants et des véhicules les plus proches. */
const RELEVE = 0.4;
/** Direction du vent (vers l'est-nord-est) : la fumée y dérive. */
const VENT = { x: 0.8, z: -0.6 };

/**
 * Prépare la vie de la ville de la scène `plan` (section `vie`, src/logique/vie.js ; creerMonde() ne l'appelle que pour
 * un plan qui en a une). `modeles` : conteneurs des humains par clé de src/personnages.json (silhouettes des passants,
 * src/logique/personnages.js modeleDe()) ; `sol(x, z)` : hauteur du sol ;
 * `lineaire(rgb)` : couleur du plan → Color3 ; `decors` : conteneurs déjà installés des modèles des quartiers ;
 * `babylon` : { Matrix, CreateBox, Mesh, PBRMaterial, Vector3 } du moteur.
 * Par morceaux (souffler(), #689). Rend une promesse de { regler(cran, reduit), image(secondes, camera), ajouterDecor(conteneur), matieres, get compte }.
 */
export async function creerVie(scene, { plan, modeles, sol, lineaire, decors = [], babylon }) {
    ({ Matrix, CreateBox, Mesh, PBRMaterial } = babylon);
    const vie = lireVie(plan);
    const matieresAvant = new Set(scene.materials);
    const couleurs = plan.couleurs ?? {};
    const matiere = (nom, rgb, alpha = 1) => {
        const m = new PBRMaterial(nom, scene);
        m.albedoColor = lineaire(rgb);
        m.metallic = 0;
        m.roughness = 0.85;
        if (alpha < 1) m.alpha = alpha;
        return m;
    };

    // Bateaux du décor : barques et voiliers des modèles des quartiers (y compris ceux chargés plus tard)
    const bateaux = [];
    const pavillon = creerPavillon(scene, matiere('pavillon', couleurs.pavillon ?? [40, 70, 150]));
    const amarreDe = (nom) => vie.amarres.find((a) => a.nom === AMARRE.exec(nom ?? '')?.[1]);
    const ajouterDecor = (conteneur) => {
        for (const n of [...conteneur.transformNodes, ...conteneur.meshes]) {
            const m = BATEAU.exec(n.name);
            const amarre = m ? null : amarreDe(n.name);
            if ((!m && !amarre) || !n.getChildren().length || BATEAU.test(n.parent?.name ?? '') || amarreDe(n.parent?.name)) continue;
            const voilier = m?.[1] === 'voilier';
            // Angles d'Euler (lacet, puis tangage et roulis autour des axes du bateau) plutôt qu'un quaternion : aucun
            // export de plus du moteur (vendor-babylon reste le même fichier)
            const base = n.rotationQuaternion ? n.rotationQuaternion.toEulerAngles() : n.rotation.clone();
            n.rotationQuaternion = null;
            n.rotation.copyFrom(base);
            const b = {
                noeud: n, base, y0: n.position.y, phase: phaseDe(n.position.x, n.position.z), ampleur: amarre?.ampleur ?? (voilier ? 0.35 : 1),
                enfants: n.getChildMeshes(), pavillons: [], bouge: false,
            };
            if (n.isWorldMatrixFrozen) n.unfreezeWorldMatrix();
            // Flamme en haut du grand mât (hauteur de coque() de outils/blender/ville.py)
            const haut = voilier ? 2.2 + (30 + 4 * Number(m[2])) * 0.75 : amarre?.mat;
            if (haut) {
                const p = pavillon.createInstance(`pavillon-${n.name}`);
                p.parent = n;
                p.position.set(0, haut - 0.9, 0);
                b.pavillons.push(p);
            }
            bateaux.push(b);
        }
    };
    for (const c of decors) ajouterDecor(c);

    // Vapeurs amarrés : coque, superstructure, cheminée (fumée), deux mâts, un pavillon à l'arrière
    const matieresVapeur = vie.vapeurs.length ? {
        coque: matiere('vapeur-coque', couleurs.vapeur ?? [38, 34, 32]),
        superstructure: matiere('vapeur-superstructure', couleurs.superstructure ?? [226, 218, 200]),
        cheminee: matiere('vapeur-cheminee', couleurs.cheminee ?? [168, 52, 40]),
    } : null;
    const cheminees = vie.vapeurs.map((v, i) => {
        const noeud = construireVapeur(scene, i, matieresVapeur);
        noeud.position.set(v.x, v.hauteur, v.z);
        noeud.rotation.y = v.angle;
        const b = {
            noeud, base: noeud.rotation.clone(), y0: v.hauteur, phase: phaseDe(v.x, v.z), ampleur: v.echoue ? 0 : 0.25,
            enfants: noeud.getChildMeshes(), pavillons: [], bouge: false,
        };
        const p = pavillon.createInstance(`pavillon-vapeur-${i}`);
        p.parent = noeud;
        p.position.set(0, 7.5, -17.5);
        b.pavillons.push(p);
        bateaux.push(b);
        // Haut de la cheminée, dans le monde (le tangage, faible, est négligé)
        return { x: v.x + Math.sin(v.angle) * 1, z: v.z + Math.cos(v.angle) * 1, y: v.hauteur + 10.2, fume: !v.echoue, vu: true };
    }).filter((c) => c.fume);
    // Lumignons et cheminées des maisons (#865) : les plus proches seulement ; leur fumée est la même, en plus petit
    const places = await plan.lueurs?.().then((m) => m.default, () => null); // illisibles : la ville vit sans elles
    const lueurs = creerLueurs(scene, { plan: { ...plan, lueurs: places }, sol, lineaire, babylon });
    const foyers = Array.from({ length: lueurs ? LUEURS.haute.cheminees : 0 }, () => ({ x: 0, y: 0, z: 0, vu: false }));
    // Vapeurs en route (#865) : leur fumée suit le bateau
    const enRoute = new Map(); // rang du véhicule → cheminée
    vehiculesDesCircuits(vie.circuits).forEach((v, i) => {
        if (FORMES_CIRCUIT[vie.circuits[v.circuit].forme].cheminee) enRoute.set(i, { x: 0, y: 0, z: 0, vu: false });
    });
    // Bouffées : des cubes, comme le reste du décor (et aucun constructeur de plus dans le moteur, vendor-babylon)
    const fumantes = [...cheminees, ...enRoute.values()];
    const fumee = fumantes.length || foyers.length ? CreateBox('fumee', { size: 1 }, scene) : null;
    const bouffees = [];
    if (fumee) {
        fumee.material = matiere('fumee', couleurs.fumee ?? [128, 124, 120], 0.55);
        fumee.isPickable = false;
        fumee.isVisible = false; // seules ses instances se voient
        const fumer = (c, n, taille, montee) => {
            for (let k = 0; k < n; k++) bouffees.push({ c, k, n, taille, montee, m: fumee.createInstance(`fumee-${bouffees.length}`) });
        };
        for (const c of fumantes) fumer(c, BOUFFEES, 1, 1);
        for (const c of foyers) fumer(c, FUMEE_MAISON.bouffees, FUMEE_MAISON.taille, FUMEE_MAISON.montee);
    }

    // Mouettes : un V blanc, plané
    const mouette = vie.mouettes.length ? creerMouette(scene, matiere('mouette', couleurs.mouette ?? [240, 240, 236])) : null;
    const mouettes = [];

    // Passants : une silhouette animée par apparence de 1880, ses pièces (une par matière) fusionnées en un seul maillage
    // caché ; chaque passant en est une instance (un seul maillage évalué par passant, même squelette, même pas)
    // Version allégée en deux appels de dessin au lieu d'un par matière (#519) : les pièces opaques prennent la couleur
    // de leur matière par sommet et partagent une matière unie (les textures ne se voient pas de loin) ; les pièces à
    // transparence coupée (cheveux) gardent la leur, en blanc. Géométries rendues uniques d'abord : elles sont partagées
    // avec les PNJ du même modèle.
    const unir = (morceaux, nom) => {
        const opaque = (m) => !m.material.needAlphaTesting() && !m.material.needAlphaBlending();
        const opaques = morceaux.filter(opaque);
        if (opaques.length < 2) return morceaux;
        for (const m of morceaux) {
            m.makeGeometryUnique();
            const c = opaque(m) ? m.material.albedoColor : { r: 1, g: 1, b: 1 };
            colorer(m, c);
        }
        const uni = Mesh.MergeMeshes(opaques, true, true, undefined, false, false);
        uni.material = new PBRMaterial(`passant-${nom}-uni`, scene);
        uni.material.metallic = 0;
        uni.material.roughness = 0.85;
        return [uni, ...morceaux.filter((m) => !opaque(m))];
    };
    const silhouette = (nom, s) => {
        const apparence = vie.silhouettes[s];
        const modele = modeleDe(apparence);
        const copie = modeles[modele].instantiateModelsToScene((n) => `passant-${nom}-${n}`, true);
        const racine = copie.rootNodes[0];
        racine.rotationQuaternion = null;
        racine.position.setAll(0);
        racine.computeWorldMatrix(true);
        const pieces = [];
        const piecesLoin = [];
        let rayon = 0;
        for (const m of racine.getChildMeshes()) {
            m.isPickable = false;
            const nomMatiere = m.material?.name.split('-').pop();
            if (Array.isArray(apparence[nomMatiere])) m.material.albedoColor = lineaire(apparence[nomMatiere]);
            if (!m.material || !m.getTotalVertices() || !pieceVisible(apparence, nomMatiere)) {
                m.setEnabled(false);
                continue;
            }
            m.computeWorldMatrix(true);
            // Ni vraie ombre (trop d'appels), ni disque couleur sable : une ombre douce à tous les crans (src/scene/ombres.js, #714)
            if (estDisqueOmbre(m.material.name)) {
                rayon ||= rayonDisque([m]);
                m.setEnabled(false);
                continue;
            }
            (m.name.includes('loin') || m.parent?.name.includes('loin') ? piecesLoin : pieces).push(m);
        }
        const { skeleton, numBoneInfluencers } = pieces[0];
        const fusionner = (morceaux, suffixe) => {
            const f = Mesh.MergeMeshes(morceaux, true, true, undefined, false, true);
            f.name = `passant-${nom}${suffixe}`;
            f.skeleton = skeleton;
            f.numBoneInfluencers = numBoneInfluencers;
            f.isPickable = false;
            return f;
        };
        const fusion = fusionner(pieces, '');
        fusion.isVisible = false; // seules ses instances se voient
        // Version allégée : niveau de détail de la silhouette, que chaque instance choisit selon sa distance
        const loin = piecesLoin.length ? fusionner(unir(piecesLoin, nom), '-loin') : null;
        const groupes = Object.fromEntries(copie.animationGroups.map((g) => [g.name.split('-').pop(), g]));
        for (const g of copie.animationGroups) g.stop();
        // Pieds sans glisser (#519) : cadence de la capture de marche à la vitesse de la silhouette
        return { s, fusion, loin, rayon, groupes, joue: null, vitesse: cadence('marche', vitesseSilhouette(s), PERSONNAGES[modele].animations) };
    };
    const silhouettes = [];
    for (const [s, nom] of (vie.trajets.length ? SILHOUETTES : []).entries()) {
        await souffler();
        silhouettes.push(silhouette(nom, s));
    }
    await souffler();
    const nouveauPassant = (i, silhouette) => {
        const inst = silhouettes[silhouette].fusion.createInstance(`passant-${i}`);
        inst.isPickable = false;
        return inst;
    };
    // Sans `ecart` : les passants du cran, chacun son nœud. Avec : les plus proches parmi tous les habitants, chacun prend
    // un nœud libre de sa silhouette et le rend quand il s'éloigne
    const tous = vie.ecart ? habitants(vie.trajets, vie.ecart) : null;
    const libres = SILHOUETTES.map(() => []);
    const noeuds = new Map(); // passant → nœud
    let crees = 0;
    const montrerPassants = (voulus) => {
        const garde = new Set(voulus);
        for (const [p, noeud] of noeuds) {
            if (garde.has(p)) continue;
            noeud.setEnabled(false);
            libres[p.silhouette].push(noeud);
            noeuds.delete(p);
        }
        for (const p of voulus) {
            if (noeuds.has(p)) continue;
            const noeud = libres[p.silhouette].pop() ?? nouveauPassant(crees++, p.silhouette);
            noeud.setEnabled(true);
            noeuds.set(p, noeud);
        }
    };

    // Fiacres, charrettes et bateaux en circuit : posés quand ils sont parmi les plus proches
    const vehicules = vehiculesDesCircuits(vie.circuits);
    const formes = vehicules.length ? creerFormes(scene, vie.circuits.map((c) => c.forme), { couleurs, figurants: { modeles, lineaire, babylon } }) : null;
    const posesVehicules = vehicules.map((v, i) => {
        const circuit = vie.circuits[v.circuit];
        const { noeud, animer } = formes.creer(circuit.forme, `circuit-${i}`);
        noeud.setEnabled(false);
        return { v, circuit, forme: FORMES_CIRCUIT[circuit.forme], noeud, animer, phase: i * 1.7, foyer: enRoute.get(i) };
    });
    // Brume couchée sur l'eau (#865) : des nappes immobiles, une ou deux couches selon le cran
    const brumes = vie.brumes.map((b, i) => creerBrume(scene, `brume-${i}`, b, couleurs.brume ?? [226, 230, 234], lineaire));
    const roues = vie.roues.map((r, i) => ({ r, noeud: creerRoue(scene, i, r, matiere('roue', couleurs.roue ?? [150, 126, 98])) }));
    await souffler();
    // Groupes à leur poste (#666) : figés, en quelques maillages chacun ; les plus proches seulement, allégés de loin
    const postes = creerPostes(scene, vie.postes, { modeles, sol, couleurs, lineaire, babylon });
    let nbPostes = 0;
    let seuil = 0;
    let circulent = [];
    let nbCircuits = 0;
    let prochaineReleve = 0;
    /** Choix des plus proches de la caméra, plusieurs fois par seconde ; tout le reste est éteint. */
    const relever = (secondes, camera, portee) => {
        prochaineReleve = secondes + RELEVE;
        if (tous) {
            const places = tous.map((p) => positionPassant(p, vie.trajets[p.trajet], secondes, { reduit }));
            montrerPassants(lesPlusProches(places, camera, nbPassants, vie.portee).map((i) => tous[i]));
        }
        const places = posesVehicules.map(({ v, circuit }) => positionCircuit(v, circuit, secondes, { reduit }));
        const proches = new Set(lesPlusProches(places, camera, nbCircuits, vie.porteeVehicules)
            .filter((i) => Math.hypot(places[i].x - camera.x, places[i].z - camera.z) < portee));
        circulent = posesVehicules.filter((_, i) => proches.has(i));
        const pres = new Set(lesPlusProches(vie.postes, camera, nbPostes, vie.portee));
        postes.forEach((p, i) => {
            const d = Math.hypot(vie.postes[i].x - camera.x, vie.postes[i].z - camera.z);
            p.montrer(pres.has(i) && d < portee ? niveauDetail(d, seuil, p.montre) : 'aucun');
        });
        posesVehicules.forEach((p, i) => {
            if (p.noeud.isEnabled(false) !== proches.has(i)) p.noeud.setEnabled(proches.has(i));
            if (p.foyer) p.foyer.vu = proches.has(i);
        });
    };
    const poserVehicule = ({ v, circuit, forme, noeud, animer, phase, foyer }, secondes, camera) => {
        const p = positionCircuit(v, circuit, secondes, { reduit });
        if (forme.surEau) {
            const h = balancement(secondes, phase, { ampleur: 0.5, reduit });
            noeud.position.set(p.x, h.pilonnement, p.z);
            noeud.rotation.set(h.tangage, p.angle, h.roulis);
            if (foyer) Object.assign(foyer, { x: p.x + Math.sin(p.angle) * forme.cheminee.z, y: forme.cheminee.y, z: p.z + Math.cos(p.angle) * forme.cheminee.z });
            return;
        }
        const { y, pente } = assiette(p, sol, forme.demi);
        noeud.position.set(p.x, y, p.z);
        noeud.rotation.set(-Math.atan(pente), p.angle, 0);
        if (Math.hypot(p.x - camera.x, p.z - camera.z) < PORTEE_ANIMATION) animer(p.metres, reduit ? 0 : forme.foulee);
    };

    let nbPassants = 0;
    let reduit = false;
    let nbMouettes = 0;
    /** Les mêmes objets d'un cran à l'autre : un passant qui reste garde son nœud. */
    const toujours = tous ? [] : passants(foule({ nom: 'haute' }, { trajets: vie.trajets.length }).passants, vie.trajets);
    const passantsDuCran = (n) => toujours.slice(0, n);
    const regler = (cran, mouvementsReduits) => {
        reduit = mouvementsReduits;
        for (const sil of silhouettes) {
            if (!sil.loin) continue;
            sil.fusion.removeLODLevel(sil.loin);
            sil.fusion.addLODLevel(distanceDetail(cran), sil.loin);
        }
        formes?.regler(distanceDetail(cran));
        lueurs?.regler(cran);
        brumes.forEach((montrer) => montrer(BRUME.couches[cran?.nom] ?? 0));
        const n = foule(cran, { reduit, trajets: vie.trajets.length, cercles: vie.mouettes.length, circuits: vehicules.length, postes: postes.length });
        nbPassants = n.passants;
        nbCircuits = n.circuits;
        nbPostes = n.postes;
        seuil = distanceDetail(cran) / 2; // un groupe compte jusqu'à 8 personnes : détaillé de tout près seulement
        prochaineReleve = 0;
        if (!tous) montrerPassants(passantsDuCran(nbPassants));
        for (const sil of silhouettes) {
            const allure = reduit ? 'repos' : 'marche';
            if (sil.joue === allure) continue;
            sil.groupes[sil.joue]?.stop();
            sil.groupes[allure]?.start(true, allure === 'marche' ? sil.vitesse : 0.8);
            sil.joue = allure;
        }
        nbMouettes = n.mouettes;
        while (mouette && mouettes.length < nbMouettes) mouettes.push(mouette.createInstance(`mouette-${mouettes.length}`));
        mouettes.forEach((m, i) => m.setEnabled(i < nbMouettes));
        // Mouvements réduits : bateaux remis droits, pavillons au repos (rien ne bouge ensuite)
        if (reduit) for (const b of bateaux) poserBateau(b, 0);
    };

    const poserBateau = (b, secondes) => {
        const h = balancement(secondes, b.phase, { ampleur: b.ampleur, reduit });
        b.noeud.rotation.set(b.base.x + h.tangage, b.base.y, b.base.z + h.roulis);
        b.noeud.position.y = b.y0 + h.pilonnement;
        b.noeud.computeWorldMatrix(true);
        for (const e of b.enfants) {
            if (e.isWorldMatrixFrozen) e.freezeWorldMatrix(); // recalculée une fois, figée de nouveau
        }
        for (const p of b.pavillons) p.rotation.y = claquement(secondes, b.phase, { reduit });
    };

    /**
     * À chaque image : `secondes` depuis le début, `camera` { x, z } (position de la caméra), `portee` : distance
     * d'affichage (m).
     */
    const image = (secondes, camera, portee = Infinity) => {
        if (secondes >= prochaineReleve) relever(secondes, camera, portee);
        for (const c of circulent) poserVehicule(c, secondes, camera);
        for (const [p, noeud] of noeuds) {
            const pos = positionPassant(p, vie.trajets[p.trajet], secondes, { reduit });
            noeud.position.set(pos.x, sol(pos.x, pos.z), pos.z);
            noeud.rotation.y = pos.angle;
        }
        if (!reduit) {
            const r2 = PORTEE_BATEAUX * PORTEE_BATEAUX;
            for (const b of bateaux) {
                const dx = b.noeud.position.x - camera.x;
                const dz = b.noeud.position.z - camera.z;
                const pres = dx * dx + dz * dz < r2 && b.noeud.isEnabled();
                if (pres) poserBateau(b, secondes);
                else if (b.bouge) poserBateau(b, 0); // sorti de la portée : il se fige droit
                b.bouge = pres;
            }
            for (let i = 0; i < nbMouettes; i++) {
                const v = vol(vie.mouettes[i % vie.mouettes.length], i, secondes);
                mouettes[i].position.set(v.x, v.y, v.z);
                mouettes[i].rotation.set(0, v.angle, v.inclinaison);
            }
        }
        for (const { r, noeud } of roues) {
            const pres = Math.hypot(r.x - camera.x, r.z - camera.z) < Math.min(ROUE.portee, portee);
            if (noeud.isEnabled(false) !== pres) noeud.setEnabled(pres);
            if (pres) noeud.rotation.x = angleRoue(r, secondes, { reduit });
        }
        lueurs?.image();
        foyers.forEach((c, i) => Object.assign(c, lueurs.fumees[i], { vu: i < lueurs.fumees.length }));
        for (const { c, k, n, taille, montee, m } of bouffees) {
            if (m.isEnabled(false) !== c.vu) m.setEnabled(c.vu);
            if (!c.vu) continue;
            const f = bouffee(k, n, secondes, { reduit });
            m.position.set(c.x + VENT.x * f.derive * montee, c.y + f.montee * montee, c.z + VENT.z * f.derive * montee);
            m.rotation.y = k; // cubes pas tous alignés
            m.scaling.setAll(Math.max(0.01, f.taille * taille));
        }
    };

    return {
        regler,
        image,
        ajouterDecor,
        /** Photo souvenir ou séquence du photographe (`photo`) : tous les lumignons s'allument (#865). */
        illuminer: (photo) => lueurs?.illuminer(photo),
        /** Bateaux d'un modèle retiré de la scène (#683). */
        retirerDecor(conteneur) {
            const noeuds = new Set([...conteneur.transformNodes, ...conteneur.meshes]);
            bateaux.splice(0, bateaux.length, ...bateaux.filter((b) => !noeuds.has(b.noeud)));
        },
        /** Matières créées ici, qui ne changent plus : monde.js les fige avec celles du décor (#666). */
        matieres: scene.materials.filter((m) => !matieresAvant.has(m)),
        /** Nœuds des passants et des véhicules affichés (la photo souvenir écarte ceux qui passent devant, #653). */
        get mobiles() { return [...noeuds.values(), ...circulent.map((c) => c.noeud)]; },
        /** Passants et véhicules à terre affichés à moins de MOBILES.portee m de `p`, là où l'image d'avant les a posés (src/logique/mobiles.js, #784). */
        autour(p) {
            const pres = ({ position: o }) => (o.x - p.x) ** 2 + (o.z - p.z) ** 2 < MOBILES.portee ** 2;
            const pose = ({ position: o, rotation }) => ({ x: o.x, z: o.z, angle: rotation.y });
            const liste = [];
            for (const [q, noeud] of noeuds) if (pres(noeud)) liste.push(mobilePassant(pose(noeud), reduit ? 0 : q.vitesse));
            for (const { forme, circuit, noeud } of circulent) {
                if (!forme.surEau && pres(noeud)) liste.push(mobileVehicule(pose(noeud), forme.emprise, reduit ? 0 : circuit.vitesse));
            }
            return liste;
        },
        /** Passants affichés et rayon de leur disque d'ombre (src/scene/ombres.js). */
        get ombrages() { return [...noeuds].map(([p, racine]) => ({ racine, rayon: silhouettes[p.silhouette].rayon })); },
        /** Pour les essais (`?debug`) : passants, mouettes, bateaux du décor, véhicules en circuit et groupes à leur poste affichés. */
        get compte() { return { passants: noeuds.size, mouettes: nbMouettes, bateaux: bateaux.length, circuits: circulent.length, postes: postes.filter((p) => p.montre !== 'aucun').length, ...lueurs?.compte }; },
        /** Pour les essais : { id du circuit, forme, x, z } de chaque véhicule affiché. */
        get circulation() { return circulent.map(({ circuit, noeud }) => ({ id: circuit.id, forme: circuit.forme, x: noeud.position.x, z: noeud.position.z })); },
        /** Pour les essais : distance de passage à la version allégée des passants (m), null sans version allégée. */
        get seuilDetail() { return silhouettes[0]?.fusion.getLODLevels()[0]?.distanceOrScreenCoverage ?? null; },
    };
}

/** Nappe de brume (nappeDeBrume()) ; rend montrer(couches). */
function creerBrume(scene, nom, brume, rgb, lineaire) {
    const matiere = new PBRMaterial(nom, scene);
    matiere.albedoColor = lineaire(rgb);
    matiere.unlit = true;
    matiere.backFaceCulling = false;
    const versions = [1, 2].map((couches) => {
        const { positions, opacites, indices } = nappeDeBrume(brume, couches);
        const m = new Mesh(`${nom}-${couches}`, scene);
        m.setVerticesData('position', new Float32Array(positions));
        m.setVerticesData('normal', new Float32Array(positions.map((_, i) => (i % 3 === 1 ? 1 : 0))));
        m.setVerticesData('color', new Float32Array(opacites.flatMap((o) => [1, 1, 1, o])), false, 4);
        m.setIndices(indices);
        m.hasVertexAlpha = true;
        m.material = matiere;
        m.isPickable = false;
        m.freezeWorldMatrix();
        m.setEnabled(false);
        return m;
    });
    return (couches) => versions.forEach((m, i) => m.setEnabled(i + 1 === couches));
}

/** Roue à eau (#887) : ses pièces de bois fusionnées en un maillage, qui tourne autour de son arbre. */
function creerRoue(scene, i, roue, matiere) {
    const pieces = piecesRoue(roue).map(({ taille: [width, height, depth], angle, distance, x }) => {
        const b = CreateBox('roue', { width, height, depth }, scene);
        b.position.set(x, -Math.sin(angle) * distance, Math.cos(angle) * distance);
        b.rotation.x = angle;
        return b;
    });
    const noeud = Mesh.MergeMeshes(pieces, true, true);
    noeud.name = `roue-${i}`;
    noeud.material = matiere;
    noeud.isPickable = false;
    noeud.position.set(roue.x, roue.y, roue.z);
    noeud.rotation.y = roue.angle;
    return noeud;
}

/** Flamme : une toile mince, fixée au mât par son bord (elle tourne autour). */
function creerPavillon(scene, matiere) {
    const p = CreateBox('pavillon', { width: 2.4, height: 1, depth: 0.04 }, scene);
    p.bakeTransformIntoVertices(Matrix.Translation(1.2, 0, 0));
    p.material = matiere;
    p.isPickable = false;
    p.isVisible = false;
    return p;
}

/** Mouette : deux ailes en V léger (une envergure d'1 m), un seul maillage. */
function creerMouette(scene, matiere) {
    const ailes = [-1, 1].map((cote) => {
        const a = CreateBox(`mouette-aile-${cote}`, { width: 0.55, height: 0.04, depth: 0.22 }, scene);
        a.position.set(cote * 0.26, 0.05, 0);
        a.rotation.z = cote * 0.25;
        return a;
    });
    const corps = CreateBox('mouette-corps', { width: 0.12, height: 0.1, depth: 0.4 }, scene);
    const m = Mesh.MergeMeshes([...ailes, corps], true, true);
    m.name = 'mouette';
    m.material = matiere;
    m.isPickable = false;
    m.isVisible = false;
    return m;
}

/** Vapeur de 1880 (avant vers +z) : coque noire de 36 m, superstructure, cheminée rouge à bande noire, deux mâts. */
function construireVapeur(scene, i, { coque, superstructure, cheminee }) {
    const boite = (nom, [l, h, p], [x, y, z]) => {
        const b = CreateBox(nom, { width: l, height: h, depth: p }, scene);
        b.position.set(x, y, z);
        return b;
    };
    const cylindre = (nom, d, h, centre) => boite(nom, [d, h, d], centre); // cheminée et mâts carrés, comme le décor
    const fusion = (morceaux, m) => {
        const f = Mesh.MergeMeshes(morceaux, true, true);
        f.material = m;
        return f;
    };
    const noir = fusion([
        boite('vapeur-coque', [7, 3.4, 32], [0, 0.6, 0]),
        boite('vapeur-proue', [4.6, 3.4, 3], [0, 0.6, 17.2]),
        boite('vapeur-poupe', [5.4, 3.4, 2.4], [0, 0.6, -16.8]),
        cylindre('vapeur-bande', 1.95, 1, [0, 9.7, 1]),
        cylindre('vapeur-mat-avant', 0.3, 16, [0, 10, 10]),
        cylindre('vapeur-mat-arriere', 0.3, 14, [0, 9, -10]),
        cylindre('vapeur-hampe', 0.15, 6, [0, 5, -17.5]),
    ], coque);
    const blanc = fusion([boite('vapeur-rouf', [5, 2.2, 13], [0, 3.4, -1])], superstructure);
    const rouge = fusion([cylindre('vapeur-cheminee', 1.8, 5.2, [0, 6.6, 1])], cheminee);
    const noeud = new Mesh(`vapeur-${i}`, scene);
    for (const m of [noir, blanc, rouge]) {
        m.parent = noeud;
        m.isPickable = false;
    }
    return noeud;
}
