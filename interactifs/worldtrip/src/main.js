/*
 * WorldTrip (#373) : voyage éducatif en 3D. Lot 1 : la destination « Le marché », le personnage, la caméra à la
 * 3e personne, les commandes (clavier, souris, tactile), la qualité automatique et le chargement (partie 1) ; la
 * marchande et son dialogue, deux objets à ramasser, le carnet de voyage, « Autour de moi » et le menu (partie 2).
 *
 * Organisation :
 * - src/scenes/ : catalogue des scènes (plan de chaque destination : obstacles, départ, emplacements nommés, #387) ;
 * - src/logique/ : déplacement et collisions, trajets, proximité, caméra, qualité, commandes, carnet, contenu d'une
 *   destination (voyage.js), sans DOM ni Babylon.js, testés par `npm test` ;
 * - src/scene/monde.js : Babylon.js (chargé à la demande : le moteur ne bloque pas l'écran de chargement) ;
 * - src/interface/ : écoute du clavier, de la souris et du toucher ; src/ecrans/ : chargement, exploration, panneaux ;
 * - outils/blender/ : scripts qui construisent les modèles public/modeles/*.glb.
 *
 * Navinum n'est joint que par la librairie @navinum/api (configuration, bandeau, joueur, mémoire) : aucun fetch ni
 * stockage direct. Le carnet et les réglages sont gardés par api.memoire (rien d'autre côté serveur au lot 1).
 */
import './styles.css';
import { el } from './affichage/dom.js';
import { annoncer } from './affichage/annonce.js';
import { couleurTheme, eclaircir } from './affichage/theme.js';
import { api, app, erreurs, etatLocal } from './etat.js';
import { ecranChargement } from './ecrans/chargement.js';
import { ecranExploration } from './ecrans/exploration.js';
import { libelle, ouvrirAutour, ouvrirCarnet, ouvrirDialogue, ouvrirFiche, verbe } from './ecrans/interactions.js';
import { ouvrirMenu } from './ecrans/menu.js';
import { panneauOuvert } from './ecrans/panneau.js';
import { ecouterCommandes } from './interface/commandes.js';
import { cameraDepart } from './logique/camera.js';
import {
    compteObjets, lireMemoire, memoireAEcrire, mouvementsReduits, radiansParPixel, ramasser, visiter,
} from './logique/carnet.js';
import { obstaclesAuSol, sansObjetsRamasses } from './logique/deplacement.js';
import { PORTEE, aPortee, autourDeMoi, pointsPresents } from './logique/proximite.js';
import { chemin } from './logique/trajet.js';
import { CONTENU_LOT1, obstaclesDeDestination, pointsDeScene } from './logique/voyage.js';
import { SCENE_PAR_DEFAUT, scene as sceneDuCatalogue } from './scenes/index.js';

api.onError((info) => console.warn(`[${etatLocal.nom}] ${info.code} :`, info.message));

/** Partie en cours : carnet et réglages (gardés par api.memoire), monde 3D, commandes, écran. */
const jeu = { carnet: null, options: null, garde: false, monde: null, commandes: null, ecran: null, aPortee: null };

/*
 * Destination jouée : une scène du catalogue et ses éléments (PNJ, objets) posés sur ses emplacements. Au lot 2
 * partie 1, le voyage du lot 1 (le marché) ; `?scene=<id>` (essais) ouvre une autre scène du catalogue, vide.
 */
const plan = sceneDuCatalogue(etatLocal.scene) ?? sceneDuCatalogue(SCENE_PAR_DEFAUT);
const points = pointsDeScene(plan, CONTENU_LOT1[plan.id], (message) => {
    if (etatLocal.debug) console.warn(`[${etatLocal.nom}] élément ignoré, ${message}`);
});

/** Couleurs de la scène lues dans le thème (README : « Couleurs de la scène ») ; null : valeur par défaut du jeu. */
function couleursDuTheme() {
    return { ciel: eclaircir(couleurTheme('--nv-brume'), 0.35), eau: couleurTheme('--nv-turquoise-clair') };
}

/** Mémoire du joueur : null sans joueur connecté (le carnet vit alors le temps de la visite). */
async function lireLaMemoire() {
    try {
        const joueur = await api.auth.reprendre();
        jeu.garde = Boolean(joueur);
        return jeu.garde ? await api.memoire.lire() : null;
    } catch (e) {
        console.warn(`[${etatLocal.nom}] mémoire du joueur indisponible :`, e);
        return null;
    }
}

/** Écrit le carnet et les réglages (sans joueur : rien n'est gardé). Une écriture à la fois, la dernière l'emporte. */
let ecriture = Promise.resolve();
function sauver() {
    if (!jeu.garde) return;
    const etat = memoireAEcrire(jeu);
    ecriture = ecriture.then(() => api.memoire.ecrire(etat)).catch((e) => {
        console.warn(`[${etatLocal.nom}] carnet non enregistré :`, e);
    });
}

async function demarrer() {
    let chargement = null;
    try {
        const { config, manifest, interactif } = await api.configuration.charger();
        etatLocal.config = config;
        // Nom du jeu : celui saisi dans l'admin, à défaut celui du manifeste ; jamais en dur
        etatLocal.nom = interactif.libelle || manifest?.libelle || etatLocal.nom;
        document.title = `${etatLocal.nom} — Navinum`;
        if (config.bandeau !== false) api.bandeau.afficher();

        chargement = ecranChargement();
        app.replaceChildren(chargement.racine);
        app.classList.add('wt-app--chargement');

        // Le moteur 3D (3 Mo), la mémoire du joueur, puis les modèles (barre : src/logique/chargement.js)
        const [{ creerMonde }, memoire] = await Promise.all([import('./scene/monde.js'), lireLaMemoire()]);
        Object.assign(jeu, lireMemoire(memoire));
        // `?qualite=` (essais) l'emporte sur le réglage gardé
        if (etatLocal.qualite !== 'auto') jeu.options.qualite = etatLocal.qualite;
        chargement.progres(0.5, 'Chargement du décor…');
        // Le canvas doit avoir sa taille pour créer le moteur : l'écran d'exploration est posé, caché derrière
        const exploration = ecranExploration({ autour, carnet, menu, interagir }, plan.texte);
        jeu.ecran = exploration;
        exploration.racine.hidden = true;
        app.append(exploration.racine);
        jeu.monde = await creerMonde(exploration.canvas, {
            mobile: etatLocal.mobile,
            reduit: mouvementsReduits(jeu.options, etatLocal.reduit),
            qualite: jeu.options.qualite,
            couleur: couleurTheme(`--nv-joueur-${jeu.options.couleur}`),
            couleurs: couleursDuTheme(),
            scene: plan,
            points,
            ramasses: jeu.carnet.objets,
            onProgres: (f) => chargement.progres(0.5 + f * 0.5, `Chargement du décor : ${Math.round(f * 100)} %`),
            onIps: (ips, cran) => { if (exploration.ips) exploration.ips.textContent = `${ips.toFixed(0)} i/s · ${cran.nom}`; },
            onImage: miseAJourInterface,
        });
        chargement.pret(() => entrer(exploration));
    } catch (e) {
        const message = e?.code ? erreurs.decrire(e).message : 'La destination n’a pas pu être chargée. Rechargez la page.';
        console.error(e);
        if (chargement) chargement.erreur(message);
        else app.replaceChildren(el('p', { class: 'nv-alerte nv-alerte--erreur', role: 'alert' }, message));
    }
}

function entrer(exploration) {
    app.classList.remove('wt-app--chargement');
    app.replaceChildren(exploration.racine);
    exploration.racine.hidden = false;
    jeu.commandes = ecouterCommandes({
        zone: exploration.zone,
        joystick: exploration.joystick,
        camera: cameraDepart(plan.depart.angle),
        options: () => ({ sensibilite: radiansParPixel(jeu.options.sensibilite), inverser: jeu.options.inverser }),
        actif: () => !panneauOuvert(),
        raccourcis: { interagir, carnet, autour, menu },
    });
    jeu.monde.demarrer(jeu.commandes, jeu.commandes.camera);
    // Le bouton « Entrer » a disparu : le focus va à la scène (raccourcis du jeu), pas au premier bouton du bandeau
    exploration.zone.focus({ preventScroll: true });
    appliquerMouvementsReduits();
    exploration.compteur(compteObjets(jeu.carnet));
    // Arrivée dans la destination : le lieu entre dans le carnet
    const avant = jeu.carnet.lieux.length;
    jeu.carnet = visiter(jeu.carnet, plan.id);
    if (jeu.carnet.lieux.length !== avant) sauver();
    annoncer(`${plan.texte} Objets trouvés : ${compteObjets(jeu.carnet)}. Tab : autour de moi.`);
    // `?debug` : état du personnage et de la caméra lisibles dans la console (recette, mesures)
    if (etatLocal.debug) {
        window.worldtrip = { personnage: jeu.monde.etat, camera: jeu.commandes.camera, jeu };
    }
}

const pointsDuJeu = () => pointsPresents(points, jeu.carnet.objets);

/** Après chaque image : repères, bouton d'action, annonce du point qui arrive à portée. */
function miseAJourInterface() {
    const { etat } = jeu.monde;
    const proche = aPortee(etat, pointsDuJeu());
    jeu.ecran.reperes(autourDeMoi(etat, pointsDuJeu()).map((p) => ({
        id: p.id,
        distance: p.distance,
        libelle: libelle(p),
        aPortee: p.id === proche?.id,
        ecran: jeu.monde.projeter({ x: p.x, y: p.hauteur, z: p.z }),
    })));
    jeu.ecran.action(proche && !panneauOuvert() ? `${verbe(proche)} · ${libelle(proche)}` : null);
    if (proche?.id !== jeu.aPortee) {
        jeu.aPortee = proche?.id ?? null;
        if (proche && !panneauOuvert()) {
            annoncer(`${libelle(proche)}, à portée. ${etatLocal.mobile ? `Bouton ${verbe(proche)}` : `E : ${verbe(proche).toLowerCase()}`}.`);
        }
    }
}

/** Un panneau s'ouvre : commandes relâchées. Il se ferme : le personnage reprend sa marche libre. */
function avantPanneau() {
    jeu.commandes.relacher();
}
function apresPanneau() {
    jeu.monde.occuper(null);
}

function interagir() {
    const point = aPortee(jeu.monde.etat, pointsDuJeu());
    if (!point || panneauOuvert()) return;
    avantPanneau();
    jeu.monde.occuper(point);
    if (point.type === 'pnj') {
        ouvrirDialogue({ surFermer: apresPanneau });
        return;
    }
    ouvrirFiche(point, {
        surRamasser: (objet) => {
            jeu.carnet = ramasser(jeu.carnet, objet.id);
            jeu.monde.retirerObjets(jeu.carnet.objets);
            jeu.ecran.compteur(compteObjets(jeu.carnet));
            sauver();
            jeu.aPortee = null;
            annoncer(`${libelle(objet)} : dans votre carnet. Objets trouvés : ${compteObjets(jeu.carnet)}.`);
        },
        surFermer: apresPanneau,
    });
}

function carnet() {
    if (panneauOuvert()) return;
    avantPanneau();
    ouvrirCarnet(jeu.carnet, { garde: jeu.garde, surFermer: apresPanneau });
}

function autour() {
    if (panneauOuvert()) return;
    avantPanneau();
    ouvrirAutour(autourDeMoi(jeu.monde.etat, pointsDuJeu()), {
        surFermer: apresPanneau,
        surChoisir: (point) => {
            const obstacles = obstaclesAuSol(sansObjetsRamasses(obstaclesDeDestination(plan, points), jeu.carnet.objets));
            const etapes = chemin(jeu.monde.etat, point, { obstacles, limites: plan.limites, portee: PORTEE });
            if (etapes === null) {
                annoncer(`Impossible d’aller jusqu’à ${libelle(point)}.`);
                return;
            }
            annoncer(`En route vers ${libelle(point)}.`);
            jeu.monde.allerVers(etapes, point, (arrive) => {
                if (arrive) annoncer(`Vous êtes devant ${libelle(point)}. ${etatLocal.mobile ? `Bouton ${verbe(point)}` : `E : ${verbe(point).toLowerCase()}`}.`);
            });
            // L'annonce « à portée » est remplacée par celle de l'arrivée
            jeu.aPortee = point.id;
        },
    });
}

function menu() {
    if (panneauOuvert()) return;
    avantPanneau();
    const avant = jeu.options;
    ouvrirMenu(jeu.options, {
        surChanger: (options) => {
            const ancien = jeu.options;
            jeu.options = options;
            if (options.qualite !== ancien.qualite) jeu.monde.reglerQualite(options.qualite);
            if (options.couleur !== ancien.couleur) jeu.monde.teindre(couleurTheme(`--nv-joueur-${options.couleur}`));
            if (options.reduit !== ancien.reduit) appliquerMouvementsReduits();
        },
        surFermer: () => {
            apresPanneau();
            if (JSON.stringify(avant) !== JSON.stringify(jeu.options)) sauver();
        },
    });
}

/** Mouvements réduits (appareil ou menu) : recul de caméra sans transition, eau immobile, repères sans flottement. */
function appliquerMouvementsReduits() {
    const reduit = mouvementsReduits(jeu.options, etatLocal.reduit);
    jeu.monde.reduireMouvements(reduit);
    jeu.ecran.racine.classList.toggle('wt-jeu--reduit', reduit);
}

demarrer();
