/*
 * WorldTrip (#373) : voyage éducatif en 3D. Lot 1, partie 1 : la destination « Le marché », le personnage, la
 * caméra à la 3e personne, les commandes (clavier, souris, tactile), la qualité automatique et le chargement.
 *
 * Organisation :
 * - src/logique/ : déplacement et collisions, caméra, qualité, commandes, plan du marché (marche.json), sans DOM ni
 *   Babylon.js, testés par `npm test` ;
 * - src/scene/monde.js : Babylon.js (chargé à la demande : le moteur ne bloque pas l'écran de chargement) ;
 * - src/interface/ : écoute du clavier, de la souris et du toucher ; src/ecrans/ : chargement, exploration ;
 * - outils/blender/ : scripts qui construisent les modèles public/modeles/*.glb.
 *
 * Navinum n'est joint que par la librairie @navinum/api (configuration, bandeau) : aucun fetch ni stockage direct.
 */
import './styles.css';
import { el } from './affichage/dom.js';
import { annoncer } from './affichage/annonce.js';
import { api, app, erreurs, etatLocal } from './etat.js';
import { ecranChargement } from './ecrans/chargement.js';
import { DESCRIPTION_SCENE, ecranExploration } from './ecrans/exploration.js';
import { ecouterCommandes } from './interface/commandes.js';
import { cameraDepart } from './logique/camera.js';
import plan from './logique/marche.json';

api.onError((info) => console.warn(`[${etatLocal.nom}] ${info.code} :`, info.message));

/** Couleur n (1 à 6) des joueurs du thème (--nv-joueur-n), en [r, g, b], quel que soit son format dans le thème. */
function couleurDuTheme(n) {
    const sonde = el('span', { hidden: true });
    sonde.style.color = `var(--nv-joueur-${n})`;
    document.body.append(sonde);
    const valeur = getComputedStyle(sonde).color.match(/[\d.]+/g)?.slice(0, 3).map(Number);
    sonde.remove();
    return valeur?.length === 3 ? valeur : null;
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

        // Le moteur 3D (3 Mo) puis les modèles : deux étapes de la barre, la seconde en octets réels
        const exploration = ecranExploration();
        const { creerMonde } = await import('./scene/monde.js');
        chargement.progres(0.5, 'Chargement du décor…');
        // Le canvas doit avoir sa taille pour créer le moteur : l'écran d'exploration est posé, caché derrière
        exploration.racine.hidden = true;
        app.append(exploration.racine);
        const monde = await creerMonde(exploration.canvas, {
            mobile: etatLocal.mobile,
            reduit: etatLocal.reduit,
            qualite: etatLocal.qualite,
            couleur: couleurDuTheme(3),
            onProgres: (f) => chargement.progres(0.5 + f * 0.5, `Chargement du décor : ${Math.round(f * 100)} %`),
            onIps: (ips, cran) => { if (exploration.ips) exploration.ips.textContent = `${ips.toFixed(0)} i/s · ${cran.nom}`; },
        });
        chargement.pret(() => entrer(exploration, monde));
    } catch (e) {
        const message = e?.code ? erreurs.decrire(e).message : 'La destination n’a pas pu être chargée. Rechargez la page.';
        console.error(e);
        if (chargement) chargement.erreur(message);
        else app.replaceChildren(el('p', { class: 'nv-alerte nv-alerte--erreur', role: 'alert' }, message));
    }
}

function entrer(exploration, monde) {
    app.classList.remove('wt-app--chargement');
    app.replaceChildren(exploration.racine);
    exploration.racine.hidden = false;
    const commandes = ecouterCommandesDuJeu(exploration);
    monde.demarrer(commandes, commandes.camera);
    annoncer(DESCRIPTION_SCENE);
    // `?debug` : état du personnage et de la caméra lisibles dans la console (recette, mesures)
    if (/[?&]debug\b/.test(window.location.search)) window.worldtrip = { personnage: monde.etat, camera: commandes.camera };
}

function ecouterCommandesDuJeu(exploration) {
    return ecouterCommandes({
        zone: exploration.zone,
        joystick: exploration.joystick,
        camera: cameraDepart(plan.depart.angle),
    });
}

demarrer();
