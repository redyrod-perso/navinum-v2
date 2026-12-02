/*
 * « Les Archives oubliées » : salle isométrique avec Phaser 3, en solo (phase 1, #260, mode entraînement) ou en
 * équipe de 2 à 8 joueurs qui se voient bouger (phase 2, #261).
 *
 * Organisation :
 * - src/monde/ : la logique du monde (projection, carte Tiled, collisions, profondeur, commandes, objets, caméra), en
 *   fonctions pures sans DOM ni Phaser, testées par `npm test` ;
 * - src/reseau/ : la logique du multijoueur (interpolation des autres joueurs, envoi des positions, signaux
 *   prédéfinis, équipe, chronomètre commun), en fonctions pures testées par `npm test` ;
 * - src/scenes/ : Phaser (dessin de la salle et du personnage), chargé à la demande ;
 * - src/interface/ : commandes de la page (clavier, joystick virtuel) ;
 * - src/main.js (ce fichier) : les écrans HTML et le lien avec Navinum.
 *
 * Navinum, uniquement par la librairie @navinum/api (aucun fetch ni stockage direct, vérifié par la CI) :
 * configuration (fiches des objets, vitesse, durée), joueur, bandeau, événements de jeu (XP), équipe
 * (`api.multijoueur` : l'hôte crée un groupe privé et partage son code ou son lien, puis lance la partie), positions et
 * signaux (`partie.signaler`), présence, chronomètre commun (`api.horloge`). Pas de pause : le jeu se joue en direct
 * à plusieurs (décision du porteur) ; aucune action n'est donc déclarée au bandeau.
 */
import './styles.css';
import { annoncer, el, remplacer } from './affichage/dom.js';
import { ecouterCommandes } from './interface/commandes.js';
import { fichesDesObjets, suiviExamens } from './monde/interactions.js';
import {
    annonceChrono, autresJoueurs, avatars, changementsPresence, codeLisible, dureeMission, echeance, ecranDe,
    formaterRestant, phrasePresence,
} from './reseau/equipe.js';
import { creerEmetteur, lirePosition } from './reseau/positions.js';
import { SIGNAUX, creerLimiteur, encoderSignal, lireSignal } from './reseau/signaux.js';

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
    partie: null, // api.multijoueur (créée au démarrage)
    multi: false, // dans la salle avec une équipe
    emetteur: null,
    limiteur: creerLimiteur(),
    repere: false, // en train de poser un repère
    chrono: null,
    finie: false,
};

function afficher(...contenu) {
    app.className = 'nv-conteneur ao-page';
    app.replaceChildren(el('h1', {}, etat.nom), ...contenu.filter(Boolean));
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
                apresIdentification();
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

function ecranAccueil(message = null) {
    const invitation = api.multijoueur.codeInvitation();
    afficher(
        message ? el('p', { class: 'nv-alerte', role: 'status' }, message) : null,
        el('section', { class: 'nv-panneau nv-pile' },
            el('p', {}, '2049. Les Archives ont fermé leurs portes il y a dix ans. Entrez en équipe dans la salle des archives : trois objets y attendent quelqu’un pour raconter leur histoire.'),
            aide(),
            el('div', { class: 'ao-choix' },
                el('button', { class: 'nv-bouton nv-bouton--principal nv-bouton--large', onclick: creerEquipe }, 'Créer une équipe'),
                el('button', { class: 'nv-bouton nv-bouton--large', onclick: () => ecranRejoindre(invitation) }, 'Rejoindre une équipe'),
                el('button', { class: 'nv-bouton nv-bouton--large', onclick: () => entrer() }, 'S’entraîner seul'))),
    );
    app.querySelector('button')?.focus();
}

/** Joueur identifié : ouvert par un lien d'invitation, on propose tout de suite d'entrer dans l'équipe. */
function apresIdentification() {
    const invitation = api.multijoueur.codeInvitation();
    return invitation ? ecranRejoindre(invitation) : ecranAccueil();
}

function nomDuJoueur() {
    // Libellé du joueur (son pseudo Navinum), jamais son nom réel
    return etat.joueur?.pseudo || 'Archiviste';
}

function alerteDans(formulaire, err) {
    const { titre, message } = erreurs.decrire(err);
    formulaire.querySelector('.ao-erreur')?.remove();
    formulaire.prepend(el('p', { class: 'nv-alerte nv-alerte--erreur ao-erreur', role: 'alert' }, `${titre} : ${message}`));
}

async function creerEquipe(e) {
    e.target.disabled = true;
    try {
        await etat.partie.creer(nomDuJoueur()); // groupe privé, nom généré ; le salon s'affiche (surPartie)
    } catch (err) {
        erreurBloquante(err);
    }
}

/** Rejoindre une équipe par son code (saisi, ou lu dans le lien d'invitation : `?nvgroupe=`). */
function ecranRejoindre(code = null) {
    const formulaire = el('form', {
        class: 'nv-panneau nv-pile',
        onsubmit: async (ev) => {
            ev.preventDefault();
            const saisi = String(new FormData(ev.target).get('code') || '').trim();
            if (!saisi) return;
            const bouton = formulaire.querySelector('button[type="submit"]');
            bouton.disabled = true;
            try {
                await etat.partie.rejoindreParCode(saisi, nomDuJoueur());
            } catch (err) {
                bouton.disabled = false;
                alerteDans(formulaire, err);
            }
        },
    },
    el('p', {}, 'Demandez le code de l’équipe à son hôte (6 lettres et chiffres), ou ouvrez le lien qu’il vous a envoyé.'),
    el('label', { class: 'nv-champ' }, el('span', {}, 'Code de l’équipe'),
        el('input', { class: 'nv-saisie ao-code', name: 'code', required: true, maxlength: '12', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', value: code || '' })),
    el('div', { class: 'ao-choix' },
        el('button', { type: 'submit', class: 'nv-bouton nv-bouton--principal nv-bouton--large' }, 'Rejoindre'),
        el('button', { type: 'button', class: 'nv-bouton', onclick: () => ecranAccueil() }, 'Retour')));
    afficher(formulaire);
    formulaire.querySelector('input').focus();
}

/** Salon de l'équipe (lobby) : code, lien, joueurs ; l'hôte lance la partie. Redessiné à chaque changement. */
function rendreSalon(e) {
    const lien = etat.partie.lienInvitation();
    const copier = async (ev) => {
        try {
            await navigator.clipboard.writeText(lien);
            ev.target.textContent = 'Lien copié';
            annoncer('Lien d’invitation copié.');
        } catch {
            ev.target.textContent = 'Copie impossible : sélectionnez le lien';
        }
    };
    const joueurs = el('ul', { class: 'ao-equipe' }, e.joueurs.map((j) => el('li', {},
        j.nom, j.leader ? ' (hôte)' : '', j.moi ? ' (vous)' : '',
        !j.moi && e.presents.length && !e.presents.includes(j.nom) ? ' — connexion…' : '')));
    app.className = 'nv-conteneur ao-page';
    remplacer(app,
        el('h1', {}, etat.nom),
        el('section', { class: 'nv-panneau nv-pile', 'aria-labelledby': 'ao-salon-titre' },
            el('h2', { id: 'ao-salon-titre' }, `Équipe « ${e.nomGroupe} »`),
            el('p', {}, 'Code à donner aux autres joueurs : ', el('strong', { class: 'ao-code-equipe' }, codeLisible(e.code))),
            lien ? el('p', { class: 'ao-lien' },
                el('input', { class: 'nv-saisie', readonly: true, value: lien, 'aria-label': 'Lien d’invitation', onfocus: (ev) => ev.target.select() }),
                el('button', { type: 'button', class: 'nv-bouton', onclick: copier }, 'Copier le lien')) : null,
            el('h3', {}, `Joueurs (${e.joueurs.length}${Number.isInteger(e.joueursMax) ? ` / ${e.joueursMax}` : ''})`),
            joueurs,
            e.leader
                ? el('button', { class: 'nv-bouton nv-bouton--principal nv-bouton--large', 'data-cle': 'lancer', onclick: lancerPartie },
                    e.joueurs.length > 1 ? 'Lancer la partie' : 'Lancer la partie (seul pour l’instant)')
                : el('p', { class: 'nv-doux' }, 'L’hôte lance la partie quand tout le monde est là.'),
            el('button', { type: 'button', class: 'nv-bouton', onclick: quitterEquipe }, 'Quitter l’équipe')),
    );
}

async function lancerPartie(ev) {
    ev.target.disabled = true;
    try {
        await etat.partie.demarrer('salle-archives');
    } catch (err) {
        ev.target.disabled = false;
        annoncer(erreurs.decrire(err).message);
    }
}

async function quitterEquipe() {
    await etat.partie.quitter();
    ecranAccueil();
}

/** Changement d'état de la partie (serveur, temps réel) : écran à montrer, équipe dans la salle, présence. */
function surPartie(e, avant) {
    const ecran = ecranDe(e);
    if (ecran === 'salon') return rendreSalon(e);
    if (ecran === 'jeu') {
        if (!etat.multi) return entrer({ multi: true });
        etat.scene?.majEquipe(autresJoueurs(e));
        const changements = changementsPresence(avant.presents, e.presents, e.moi);
        const phrase = phrasePresence(changements);
        if (phrase) journal(phrase);
        // Un joueur arrive ou revient : il doit nous voir, même si nous ne bougeons pas
        if (changements.arrives.length) etat.emetteur?.forcer();
        majEquipeHud(e);
        return undefined;
    }
    if (ecran === 'accueil' && avant.etape !== 'hors' && !etat.multi) {
        return ecranAccueil(e.exclu ? 'L’hôte vous a retiré de l’équipe.' : null);
    }
    return undefined;
}

/** Signal reçu d'un joueur (position, ou signal prédéfini). Les données viennent d'un autre navigateur : lues avec prudence. */
function surSignal({ joueur, type, donnees, moi }) {
    const scene = etat.scene;
    const monde = scene?.monde;
    if (!etat.multi || !monde) return;
    if (type === 'position') {
        if (moi) return;
        const position = lirePosition(donnees, monde.largeur, monde.hauteur);
        if (position) scene.positionDistante(joueur, position);
        return;
    }
    const signal = lireSignal(type, donnees, monde.largeur, monde.hauteur);
    if (!signal) return;
    const avatar = avatars(etat.partie.etat().joueurs).get(joueur) ?? 0;
    scene.afficherSignal(moi ? `${joueur} (vous)` : joueur, signal, avatar);
    if (!moi) {
        const objet = signal.objet ? etat.fiches.find((f) => f.id === signal.objet)?.titre : null;
        journal(`${joueur} : ${signal.libelle}${objet ? ` (${objet})` : ''}.`);
    }
}

/** Message court dans la salle (présence, signaux), annoncé aussi aux lecteurs d'écran. */
function journal(texte) {
    const zone = etat.vues?.journal;
    if (zone) {
        zone.textContent = texte;
        zone.hidden = false;
        clearTimeout(zone.minuteur);
        zone.minuteur = setTimeout(() => { zone.hidden = true; }, 5000);
    }
    annoncer(texte);
}

function majEquipeHud(e) {
    const zone = etat.vues?.equipe;
    if (!zone) return;
    const presents = new Set(e.presents);
    zone.textContent = `Équipe : ${e.joueurs.map((j) => (j.moi ? `${j.nom} (vous)` : `${j.nom}${presents.has(j.nom) ? '' : ' (déconnecté)'}`)).join(', ')}`;
}

/** Envoie un signal prédéfini, au point donné (repère) ou à la position du joueur. */
function envoyerSignal(type, point = null) {
    if (!etat.multi || !etat.scene || etat.finie) return;
    if (!etat.limiteur.autoriser(type, performance.now())) {
        annoncer('Signal déjà envoyé, patientez un instant.');
        return;
    }
    const ou = point || etat.scene.positionJoueur();
    const objet = type === 'trouve' ? etat.aPortee?.id : null;
    try {
        etat.partie.signaler(type, encoderSignal(ou, objet));
    } catch (err) {
        annoncer(erreurs.decrire(err).message);
    }
}

function basculerRepere(oui = !etat.repere) {
    etat.repere = oui;
    const { canvas, boutonsSignaux } = etat.vues;
    canvas.classList.toggle('ao-canvas--repere', oui);
    boutonsSignaux.get('repere')?.setAttribute('aria-pressed', String(oui));
    if (oui) journal('Touchez la salle pour poser le repère (Entrée : à vos pieds, Échap : annuler).');
}

function chronometre() {
    const e = etat.partie.etat();
    const fin = echeance(e.debut, etat.config.duree);
    let avant = Infinity;
    const tic = () => {
        const restant = api.horloge.restant(fin);
        etat.vues.chrono.textContent = formaterRestant(restant);
        const secondes = Math.ceil(restant / 1000);
        const annonce = annonceChrono(avant, secondes);
        if (annonce && Number.isFinite(avant)) annoncer(annonce);
        avant = secondes;
        if (restant <= 0) tempsEcoule();
    };
    tic();
    etat.chrono = setInterval(tic, 250);
}

function tempsEcoule() {
    clearInterval(etat.chrono);
    if (etat.finie) return;
    etat.finie = true;
    etat.scene?.figer(true);
    basculerRepere(false);
    const { fin } = etat.vues;
    fin.replaceChildren(
        el('h2', { id: 'ao-fin-titre' }, 'Temps écoulé'),
        el('p', {}, `Objets examinés : ${etat.suivi?.nombre ?? 0} / ${etat.suivi?.total ?? 0}. Les énigmes de la mission arrivent bientôt.`),
        el('button', { class: 'nv-bouton nv-bouton--principal', onclick: quitterSalle }, 'Revenir à l’accueil'));
    fin.showModal();
    fin.querySelector('button').focus();
    annoncer('Temps écoulé : la partie est terminée.');
}

async function quitterSalle() {
    clearInterval(etat.chrono);
    etat.lance?.jeu.destroy(false);
    Object.assign(etat, { multi: false, scene: null, lance: null, finie: false, repere: false, emetteur: null });
    await etat.partie.quitter();
    ecranAccueil();
}

// --- La salle --------------------------------------------------------------------------------------------------------
async function entrer({ multi = false } = {}) {
    const bouton = app.querySelector('button');
    if (bouton) bouton.disabled = true;
    etat.multi = multi;
    etat.finie = false;
    const partie = multi ? etat.partie.etat() : null;

    const canvas = el('canvas', { class: 'ao-canvas', role: 'img', 'aria-label': 'Salle des archives, vue de dessus en perspective.' });
    const scene = el('div', { class: 'ao-scene' }, canvas);
    const progression = el('p', { class: 'ao-progression' });
    const fps = el('p', { class: 'ao-fps', hidden: !afficherFps });
    const chrono = el('p', { class: 'ao-chrono', hidden: !multi, 'aria-label': 'Temps restant' });
    const equipe = el('p', { class: 'ao-equipe-hud', hidden: !multi });
    const journalZone = el('p', { class: 'ao-journal', hidden: true });
    const joystick = el('div', { class: 'ao-joystick', 'aria-hidden': 'true' }, el('span', { class: 'ao-joystick__bouton' }));
    const examiner = el('button', { type: 'button', class: 'nv-bouton nv-bouton--principal ao-examiner', disabled: true, onclick: examinerObjet }, 'Examiner');
    const panneau = el('dialog', { class: 'nv-panneau ao-panneau', 'aria-labelledby': 'ao-panneau-titre' });
    panneau.addEventListener('close', fermerPanneau);
    const fin = el('dialog', { class: 'nv-panneau ao-panneau', 'aria-labelledby': 'ao-fin-titre' });
    fin.addEventListener('cancel', (ev) => ev.preventDefault()); // la partie est finie : on revient par le bouton
    // Signaux prédéfinis (multijoueur) : touches 1 à 4, ou boutons
    const boutonsSignaux = new Map(Object.entries(SIGNAUX).map(([type, def], i) => [type, el('button', {
        type: 'button',
        class: 'nv-bouton ao-signal',
        title: `${def.libelle} (touche ${i + 1})`,
        ...(type === 'repere' ? { 'aria-pressed': 'false' } : {}),
        onclick: () => (type === 'repere' ? basculerRepere() : envoyerSignal(type)),
    }, el('span', { 'aria-hidden': 'true' }, def.icone), ` ${def.libelle}`)]));
    const signaux = el('div', { class: 'ao-signaux', role: 'group', 'aria-label': 'Signaux à l’équipe', hidden: !multi }, [...boutonsSignaux.values()]);
    etat.vues = { canvas, progression, fps, examiner, panneau, chrono, equipe, journal: journalZone, fin, boutonsSignaux };

    app.className = 'ao-jeu';
    app.replaceChildren(scene,
        el('div', { class: 'ao-hud' }, el('h1', { class: 'ao-titre' }, etat.nom), chrono, progression, equipe, fps),
        journalZone,
        el('p', { class: 'ao-touches nv-doux' }, multi
            ? 'Flèches / ZQSD : se déplacer · Entrée : examiner · 1 à 4 : signaux'
            : 'Flèches / ZQSD : se déplacer · Entrée : examiner'),
        signaux, joystick, examiner, panneau, fin);
    mettreAJourProgression();

    if (multi) {
        etat.emetteur = creerEmetteur();
        majEquipeHud(partie);
        chronometre();
        // Repère posé au doigt ou à la souris (seulement en mode repère : le canevas ne capte rien d'autre)
        canvas.addEventListener('pointerdown', (ev) => {
            if (!etat.repere || !etat.scene) return;
            const point = etat.scene.pointDuMonde(ev.clientX, ev.clientY);
            if (!point) return;
            envoyerSignal('repere', point);
            basculerRepere(false);
        });
    }

    try {
        const { lancerJeu } = await import('./scenes/jeu.js');
        const commandes = ecouterCommandes({
            joystick,
            actif: () => !etat.panneau && !etat.finie,
            onExaminer: () => {
                if (etat.repere) {
                    envoyerSignal('repere');
                    basculerRepere(false);
                } else {
                    examinerObjet();
                }
            },
        });
        if (multi) ecouterTouchesSignaux();
        const avatar = multi ? avatars(partie.joueurs).get(partie.moi) : undefined;
        const lance = lancerJeu({
            parent: scene,
            canvas,
            reduit,
            vitesse: etat.config.vitesse,
            avatar,
            libelle: multi ? partie.moi : undefined,
            delaiInterpolation: multi ? etat.config.intervalleSignaux + 100 : undefined,
            direction: () => commandes.direction(),
            surDeplacement: multi ? (position, dir, orient, bouge) => {
                const donnees = etat.emetteur?.suivant(position, dir, orient, bouge, performance.now());
                if (donnees) etat.partie.signaler('position', donnees);
            } : undefined,
            surPret: (monde) => {
                etat.fiches = fichesDesObjets(monde.objets, etat.config.objets);
                etat.suivi = suiviExamens(etat.fiches.map((f) => f.id));
                etat.debut = performance.now();
                mettreAJourProgression();
                if (multi) etat.scene?.majEquipe(autresJoueurs(etat.partie.etat()));
                annoncer(multi
                    ? `La partie commence. Vous êtes dans la salle des archives avec votre équipe. ${etat.fiches.length} objets sont à examiner.`
                    : `Vous êtes dans la salle des archives. ${etat.fiches.length} objets sont à examiner.`);
            },
            surPortee,
        });
        etat.scene = lance.scene;
        etat.lance = lance;
        if (afficherFps) {
            window.archivesMesures = lance; // ?fps : accès aux mesures depuis la console (jeu.loop, scène)
            setInterval(() => { fps.textContent = `${Math.round(lance.jeu.loop.actualFps)} images/s`; }, 500);
        }
    } catch (e) {
        erreurBloquante(e);
    }
}

let touchesSignauxEcoutees = false;
/** Touches 1 à 4 : signaux ; Échap : annule le repère. Hors des champs de saisie et des panneaux. */
function ecouterTouchesSignaux() {
    if (touchesSignauxEcoutees) return;
    touchesSignauxEcoutees = true;
    const types = Object.keys(SIGNAUX);
    document.addEventListener('keydown', (ev) => {
        if (!etat.multi || etat.panneau || etat.finie || ev.ctrlKey || ev.metaKey || ev.altKey) return;
        if (ev.target instanceof HTMLElement && ev.target.closest('input, textarea, select, dialog')) return;
        if (ev.key === 'Escape' && etat.repere) {
            basculerRepere(false);
            return;
        }
        const type = types[Number(ev.key) - 1];
        if (!type) return;
        ev.preventDefault();
        if (type === 'repere') basculerRepere();
        else envoyerSignal(type);
    });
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
    etat.config = {
        ...config,
        vitesse: Number.isFinite(vitesse) ? Math.min(6, Math.max(1.5, vitesse)) : 3.5,
        duree: dureeMission(config.duree),
        intervalleSignaux: 250,
    };
}

async function demarrer() {
    try {
        const { config, manifest, interactif } = await api.configuration.charger();
        appliquerConfiguration(config);
        // Rythme des positions : celui du manifeste (x-navinum.signaux), qui règle aussi le retard d'interpolation
        const intervalle = Number(manifest?.configSchema?.['x-navinum']?.signaux?.intervalle);
        if (Number.isFinite(intervalle) && intervalle > 0) etat.config.intervalleSignaux = intervalle;
        etat.partie = api.multijoueur.partie({ interactif: manifest?.id });
        etat.partie.onChange(surPartie);
        etat.partie.onSignal(surSignal);
        if (/[?&]debug\b/.test(window.location.search)) Object.assign(window, { archivesPartie: etat.partie, archivesEtat: etat }); // essais
        api.horloge.synchroniser().catch(() => null); // chronomètre commun : heure du serveur
        // Nom du jeu : celui saisi dans l'admin (lancé ou autonome), à défaut celui du manifeste ; jamais en dur
        etat.nom = interactif?.libelle || manifest?.libelle || etat.nom;
        document.title = `${etat.nom} — Navinum`;
        if (config.bandeau !== false) api.bandeau.afficher();
        // Aucune action de partie dans le bandeau : pas de pause dans ce jeu (le jeu final est en direct, #253)
        if (api.bandeau.actif()) api.bandeau.actions([]);
        if (config.modeBorne) return ecranPseudo();
        etat.joueur = await api.auth.exigerJoueur();
        // Page rechargée ou fermée en pleine partie : le joueur reprend sa place (#276) ; surPartie montre la salle
        if (await etat.partie.reprendre()) return undefined;
        return apresIdentification();
    } catch (e) {
        return erreurBloquante(e);
    }
}

demarrer();
