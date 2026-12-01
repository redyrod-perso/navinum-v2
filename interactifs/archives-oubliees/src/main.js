/*
 * « Les Archives oubliées », phase 1 (#260) : une salle isométrique jouable en solo, avec Phaser 3.
 *
 * Organisation :
 * - src/monde/ : la logique du monde (projection, carte Tiled, collisions, profondeur, commandes, objets, caméra), en
 *   fonctions pures sans DOM ni Phaser, testées par `npm test` ;
 * - src/scenes/ : Phaser (dessin de la salle et du personnage), chargé à la demande ;
 * - src/interface/ : commandes de la page (clavier, joystick virtuel) ;
 * - src/main.js (ce fichier) : les écrans HTML et le lien avec Navinum.
 *
 * Navinum, uniquement par la librairie @navinum/api (aucun fetch ni stockage direct, vérifié par la CI) :
 * configuration (fiches des objets, vitesse), joueur, bandeau, événements de jeu (XP). Pas de bouton pause : le jeu
 * final se joue en direct à plusieurs (décision du porteur) ; aucune action n'est donc déclarée au bandeau.
 */
import './styles.css';
import { annoncer, el } from './affichage/dom.js';
import { ecouterCommandes } from './interface/commandes.js';
import { fichesDesObjets, suiviExamens } from './monde/interactions.js';

const { NavinumAPI } = window;
const api = new NavinumAPI({
    debug: /[?&]debug\b/.test(window.location.search),
    mercureHub: window.APP_CONFIG?.MERCURE_PUBLIC_URL,
});
const { erreurs } = NavinumAPI;
const app = document.getElementById('app');
const reduit = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
const afficherFps = /[?&]fps\b/.test(window.location.search);

const etat = {
    nom: document.title.split(' — ')[0],
    config: null,
    joueur: null,
    fiches: [],
    suivi: null,
    aPortee: null,
    panneau: null,
    scene: null,
    debut: 0,
};

function afficher(...contenu) {
    app.className = 'nv-conteneur ao-page';
    app.replaceChildren(el('h1', {}, etat.nom), ...contenu);
}

function erreurBloquante(e) {
    const { titre, message } = erreurs.decrire(e);
    afficher(el('p', { class: 'nv-alerte nv-alerte--erreur', role: 'alert' }, `${titre} : ${message}`));
}

function evenement(type, donnees) {
    api.gamification.evenement(type, donnees).catch(() => null);
}

// --- Écrans HTML -----------------------------------------------------------------------------------------------------
function aide() {
    return el('ul', { class: 'nv-doux ao-aide' },
        el('li', {}, 'Flèches ou Z Q S D : se déplacer (joystick sur écran tactile).'),
        el('li', {}, 'Entrée ou « Examiner » : examiner l’objet signalé par la loupe.'));
}

function ecranPseudo() {
    const formulaire = el('form', {
        class: 'nv-panneau nv-pile',
        onsubmit: async (e) => {
            e.preventDefault();
            const pseudo = String(new FormData(e.target).get('pseudo') || '').trim();
            if (!pseudo) return;
            formulaire.querySelector('button').disabled = true;
            try {
                // Borne : joueur créé sur place, rien n'est conservé sur l'appareil
                etat.joueur = await api.auth.connecter({ pseudo, memoriser: false });
                ecranAccueil();
            } catch (err) {
                erreurBloquante(err);
            }
        },
    },
    el('label', { class: 'nv-champ' }, el('span', {}, 'Votre nom'),
        el('input', { class: 'nv-saisie', name: 'pseudo', required: true, maxlength: '40', autocomplete: 'off' })),
    el('button', { class: 'nv-bouton nv-bouton--principal nv-bouton--large' }, 'Jouer'));
    afficher(formulaire);
    formulaire.querySelector('input').focus();
}

function ecranAccueil() {
    afficher(el('section', { class: 'nv-panneau nv-pile' },
        el('p', {}, '2049. Les Archives ont fermé leurs portes il y a dix ans. Vous entrez seul dans la salle des archives : trois objets y attendent quelqu’un pour raconter leur histoire.'),
        aide(),
        el('button', { class: 'nv-bouton nv-bouton--principal nv-bouton--large', onclick: entrer }, 'Entrer dans la salle')));
    app.querySelector('button')?.focus();
}

// --- La salle --------------------------------------------------------------------------------------------------------
async function entrer() {
    const bouton = app.querySelector('button');
    if (bouton) bouton.disabled = true;

    const canvas = el('canvas', { class: 'ao-canvas', role: 'img', 'aria-label': 'Salle des archives, vue de dessus en perspective.' });
    const scene = el('div', { class: 'ao-scene' }, canvas);
    const progression = el('p', { class: 'ao-progression' });
    const fps = el('p', { class: 'ao-fps', hidden: !afficherFps });
    const joystick = el('div', { class: 'ao-joystick', 'aria-hidden': 'true' }, el('span', { class: 'ao-joystick__bouton' }));
    const examiner = el('button', { type: 'button', class: 'nv-bouton nv-bouton--principal ao-examiner', disabled: true, onclick: examinerObjet }, 'Examiner');
    const panneau = el('dialog', { class: 'nv-panneau ao-panneau', 'aria-labelledby': 'ao-panneau-titre' });
    panneau.addEventListener('close', fermerPanneau);
    etat.vues = { canvas, progression, fps, examiner, panneau };

    app.className = 'ao-jeu';
    app.replaceChildren(scene,
        el('div', { class: 'ao-hud' }, el('h1', { class: 'ao-titre' }, etat.nom), progression, fps),
        el('p', { class: 'ao-touches nv-doux' }, 'Flèches / ZQSD : se déplacer · Entrée : examiner'),
        joystick, examiner, panneau);
    mettreAJourProgression();

    try {
        const { lancerJeu } = await import('./scenes/jeu.js');
        const commandes = ecouterCommandes({
            joystick,
            actif: () => !etat.panneau,
            onExaminer: examinerObjet,
        });
        const lance = lancerJeu({
            parent: scene,
            canvas,
            reduit,
            vitesse: etat.config.vitesse,
            direction: () => commandes.direction(),
            surPret: (monde) => {
                etat.fiches = fichesDesObjets(monde.objets, etat.config.objets);
                etat.suivi = suiviExamens(etat.fiches.map((f) => f.id));
                etat.debut = performance.now();
                mettreAJourProgression();
                annoncer(`Vous êtes dans la salle des archives. ${etat.fiches.length} objets sont à examiner.`);
            },
            surPortee,
        });
        etat.scene = lance.scene;
        if (afficherFps) {
            window.archivesMesures = lance; // ?fps : accès aux mesures depuis la console (jeu.loop, scène)
            setInterval(() => { fps.textContent = `${Math.round(lance.jeu.loop.actualFps)} images/s`; }, 500);
        }
    } catch (e) {
        erreurBloquante(e);
    }
}

function mettreAJourProgression() {
    const { suivi } = etat;
    etat.vues.progression.textContent = suivi ? `Objets examinés : ${suivi.nombre} / ${suivi.total}` : 'Chargement de la salle…';
}

function ficheDe(objet) {
    return etat.fiches.find((f) => f.id === objet?.id) ?? null;
}

function surPortee(objet) {
    etat.aPortee = objet;
    const fiche = ficheDe(objet);
    const { examiner, canvas } = etat.vues;
    examiner.disabled = !fiche;
    examiner.textContent = fiche ? `Examiner : ${fiche.titre}` : 'Examiner';
    canvas.setAttribute('aria-label', fiche
        ? `Salle des archives. Vous êtes devant : ${fiche.titre}.`
        : 'Salle des archives, vue de dessus en perspective.');
    if (fiche) annoncer(`${fiche.titre} à portée. Entrée pour examiner.`);
}

function examinerObjet() {
    const fiche = ficheDe(etat.aPortee);
    if (!fiche || etat.panneau) return;
    etat.scene?.interagir();
    etat.scene?.figer(true);
    etat.panneau = fiche;

    const { panneau } = etat.vues;
    panneau.replaceChildren(
        el('h2', { id: 'ao-panneau-titre' }, fiche.titre),
        fiche.image ? el('img', { class: 'ao-panneau__image', src: fiche.image, alt: fiche.legende || fiche.titre }) : null,
        el('p', {}, fiche.texte),
        fiche.legende ? el('p', { class: 'nv-doux ao-panneau__legende' }, fiche.legende) : null,
        el('form', { method: 'dialog' }, el('button', { class: 'nv-bouton nv-bouton--principal' }, 'Fermer')),
    );
    panneau.showModal();
    panneau.querySelector('button').focus();

    if (etat.suivi.examiner(fiche.id)) {
        etat.scene?.marquerExamine(fiche.id);
        mettreAJourProgression();
        const { nombre, total } = etat.suivi;
        evenement('objet.examine', { objet: fiche.id, nombre, total });
        if (etat.suivi.complet) {
            evenement('salle.exploree', { objets: total, secondes: Math.round((performance.now() - etat.debut) / 1000) });
        }
    }
}

function fermerPanneau() {
    etat.panneau = null;
    etat.scene?.figer(false);
    const { suivi } = etat;
    if (suivi?.complet) annoncer('Tous les objets de la salle ont été examinés. Bravo, la salle est explorée !');
    if (suivi?.complet) etat.vues.progression.textContent = `Salle explorée : ${suivi.total} / ${suivi.total} objets`;
}

// --- Démarrage -------------------------------------------------------------------------------------------------------
function appliquerConfiguration(config) {
    const vitesse = Number(config.vitesse);
    etat.config = { ...config, vitesse: Number.isFinite(vitesse) ? Math.min(6, Math.max(1.5, vitesse)) : 3.5 };
}

async function demarrer() {
    try {
        const { config, manifest, interactif } = await api.configuration.charger();
        appliquerConfiguration(config);
        // Nom du jeu : celui saisi dans l'admin (lancé ou autonome), à défaut celui du manifeste ; jamais en dur
        etat.nom = interactif?.libelle || manifest?.libelle || etat.nom;
        document.title = `${etat.nom} — Navinum`;
        if (config.bandeau !== false) api.bandeau.afficher();
        // Aucune action de partie dans le bandeau : pas de pause dans ce jeu (le jeu final est en direct, #253)
        if (api.bandeau.actif()) api.bandeau.actions([]);
        if (config.modeBorne) return ecranPseudo();
        etat.joueur = await api.auth.exigerJoueur();
        return ecranAccueil();
    } catch (e) {
        return erreurBloquante(e);
    }
}

demarrer();
