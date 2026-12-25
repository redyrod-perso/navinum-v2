/**
 * La salle (#370) : écran de jeu (HUD, actions d'équipe, panneaux) et lancement de Phaser (`src/scenes/`, chargé à
 * la demande), briefing, progression de l'exploration.
 */
import { annoncer, el } from '../affichage/dom.js';
import { afficherFps, api, app, etat, reduit } from '../etat.js';
import { basculerRepere, chronometre, envoyerSignal, majEquipeHud, majEquipeScene, quitterSalle } from '../jeu/partie.js';
import { examinerObjet, fermerPanneau, majPortes, surPortee } from '../jeu/salle.js';
import { basculerSonVoix, brancherVoix, ecouterTouchesSignaux } from '../jeu/voix.js';
import { fichesDesObjets, suiviExamens } from '../monde/interactions.js';
import { dansLaPhrase } from '../monde/salles.js';
import { avatars } from '../reseau/equipe.js';
import { BATTEMENT, encoderPosition } from '../reseau/positions.js';
import { repereSalle } from '../reseau/reperes.js';
import { SIGNAUX } from '../reseau/signaux.js';
import { erreurBloquante, journal } from './commun.js';
import { majProgressionEnigmes, ouvrirIndices } from './enigmes.js';
import { majTourner, suivreOrientation } from './orientation.js';
import { ecouterEchapTutoriel, lancerTutoriel, proposerTutoriel } from './tutoriel.js';

export async function entrer({ multi = false } = {}) {
    const bouton = app.querySelector('button');
    if (bouton) bouton.disabled = true;
    etat.multi = multi;
    etat.finie = false;
    const partie = multi ? etat.partie.etat() : null;
    // On entre par la première salle (#263) ; les objets examinés se comptent sur toute la mission
    etat.salle = etat.salles[0];
    etat.sallesJoueurs.clear();
    etat.sallesExplorees.clear();
    etat.suivi = suiviExamens((etat.config.objets || []).map((f) => f?.id).filter(Boolean));

    const canvas = el('canvas', { class: 'ao-canvas', role: 'img', 'aria-label': `${etat.salle.titre}, vue de dessus en perspective.` });
    const scene = el('div', { class: 'ao-scene' }, canvas);
    const progression = el('p', { class: 'ao-progression' });
    const fps = el('p', { class: 'ao-fps', hidden: !afficherFps });
    const chrono = el('p', { class: 'ao-chrono', hidden: !multi, 'aria-label': 'Temps restant' });
    const equipe = el('p', { class: 'ao-equipe-hud', hidden: !multi });
    // Énigmes : affichées dès que l'épreuve est connue (le démarrage est d'abord local, l'épreuve suit du serveur)
    const enigmesHud = el('p', { class: 'ao-progression', hidden: true });
    const boutonIndices = el('button', { type: 'button', class: 'nv-bouton ao-bouton-indices', hidden: true, title: 'Indices (touche I)', onclick: ouvrirIndices }, 'Indices');
    const touches = el('p', { class: 'ao-touches nv-doux' }, multi
        ? `Flèches / ZQSD : se déplacer · Entrée : examiner · 1 à 4 : signaux${etat.entrainement ? '' : ' · V (maintenir) : parler'}`
        : 'Flèches / ZQSD : se déplacer · Entrée : examiner');
    const indices = el('dialog', { class: 'nv-panneau ao-panneau', 'aria-labelledby': 'ao-indices-titre' });
    indices.addEventListener('close', () => { if (!etat.panneau && !etat.finie) etat.scene?.figer(false); });
    const journalZone = el('p', { class: 'ao-journal', hidden: true });
    // Joystick commun (api.commandes, #427) : composant nv-joystick du thème, placé par le jeu en bas à droite de la
    // salle (pas sur la colonne d'actions) ; « Examiner » passe alors à gauche sur un écran tactile
    const joystick = el('div', { class: 'nv-joystick ao-joystick', 'aria-hidden': 'true' }, el('span', { class: 'nv-joystick__bouton' }));
    const examiner = el('button', { type: 'button', class: 'nv-bouton nv-bouton--principal ao-examiner', disabled: true, onclick: examinerObjet }, 'Examiner');
    const panneau = el('dialog', { class: 'nv-panneau ao-panneau', 'aria-labelledby': 'ao-panneau-titre' });
    panneau.addEventListener('close', fermerPanneau);
    const briefing = el('dialog', { class: 'nv-panneau ao-panneau', 'aria-labelledby': 'ao-briefing-titre' });
    briefing.addEventListener('close', () => {
        if (!etat.panneau && !etat.finie) etat.scene?.figer(false);
        if (etat.tutoApresBriefing) {
            etat.tutoApresBriefing = false;
            proposerTutoriel();
        }
    });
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
    // Messages vocaux (#293) : bouton à maintenir, son des messages reçus, dernier message à signaler
    const boutonParlerVue = el('button', { type: 'button', class: 'nv-bouton ao-parler', hidden: true, 'aria-pressed': 'false' }, '🎙 Parler');
    const boutonSon = el('button', { type: 'button', class: 'nv-bouton ao-son', hidden: true, 'aria-pressed': 'false', onclick: basculerSonVoix }, '🔇 Couper le son');
    const boutonEcouter = el('button', { type: 'button', class: 'nv-bouton ao-son', hidden: true, onclick: () => etat.voix?.ecouter() }, '🔊 Écouter les messages');
    const dernierVocal = el('p', { class: 'ao-vocal', hidden: true });
    const voix = el('div', { class: 'ao-voix', role: 'group', 'aria-label': 'Messages vocaux', hidden: true }, boutonParlerVue, boutonSon, boutonEcouter, dernierVocal);
    etat.vues = { canvas, progression, fps, examiner, panneau, chrono, equipe, journal: journalZone, fin, boutonsSignaux, enigmesHud, boutonIndices, indices, touches, briefing, voix, boutonParler: boutonParlerVue, boutonSon, boutonEcouter, dernierVocal };

    // Téléphone en portrait (#321) : le jeu se joue mieux en paysage ; on le propose, sans l'imposer
    const tourner = el('div', { class: 'ao-tourner', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'ao-tourner-titre', hidden: true },
        el('p', { class: 'ao-tourner__icone', 'aria-hidden': 'true' }, '📱'),
        el('h2', { id: 'ao-tourner-titre' }, 'Tourne ton téléphone'),
        el('p', {}, 'Les Archives se jouent mieux en paysage : la salle est plus grande et les commandes ne la cachent pas.'),
        el('button', { type: 'button', class: 'nv-bouton', onclick: () => { etat.portraitAccepte = true; majTourner(); } }, 'Jouer quand même'));
    etat.vues.tourner = tourner;
    // Tutoriel (#323) : carte non bloquante dans la salle (la partie continue), et « ? » pour le revoir
    const tuto = el('div', { class: 'ao-tuto', role: 'dialog', 'aria-modal': 'false', 'aria-labelledby': 'ao-tuto-titre', hidden: true });
    const aideTuto = el('button', { type: 'button', class: 'nv-bouton ao-aide-tuto', title: 'Tutoriel', 'aria-label': 'Revoir le tutoriel', onclick: lancerTutoriel }, '?');
    Object.assign(etat.vues, { tuto, aideTuto, signaux });
    etat.tuto = null;
    etat.tutoApresBriefing = false;
    ecouterEchapTutoriel();

    // La salle, et ses commandes en surimpression aux coins (HUD, joystick, « Examiner ») ; les actions d'équipe
    // (indices, signaux, voix) sont HORS de la salle (#321) : barre en bas en portrait, colonne sur le côté sinon
    app.className = 'ao-jeu';
    scene.append(
        el('div', { class: 'ao-hud' }, el('h1', { class: 'ao-titre' }, etat.nom), chrono, enigmesHud, progression, equipe, fps),
        journalZone, touches, joystick, examiner, aideTuto, tuto);
    app.replaceChildren(scene,
        el('div', { class: 'ao-actions' },
            el('div', { class: 'ao-actions__jeu' }, boutonIndices, signaux, voix),
            // Sortie pendant le jeu (#532) : retour à l'accueil, la partie est quittée (plus de reprise). Hors de la partie
            // qui défile (#622) : toujours visible, à côté de l'avatar sur un téléphone en paysage
            el('button', { type: 'button', class: 'nv-bouton nv-bouton--discret ao-quitter', 'aria-label': 'Quitter la partie', title: 'Quitter la partie', onclick: quitterSalle }, 'Quitter')), tourner, panneau, indices, briefing, fin);
    suivreOrientation();
    mettreAJourProgression();
    majProgressionEnigmes();

    if (multi) {
        // Positions (brique de la librairie, #369) : seul ce qui change part, battement de 5 s à l'arrêt, tout est
        // renvoyé quand un joueur arrive ou revient
        etat.emetteur?.arreter();
        etat.emetteur = etat.partie.positions({ type: 'position', battement: BATTEMENT });
        majEquipeHud(partie);
        chronometre();
        brancherVoix();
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
        const { lancerJeu } = await import('../scenes/jeu.js');
        const commandes = api.commandes.ecouter({
            joystick,
            actif: () => !etat.panneau && !etat.finie,
            onAction: () => {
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
            salle: etat.salle,
            direction: () => commandes.direction(),
            surDeplacement: multi ? (position, dir, orient, bouge) => {
                etat.emetteur?.envoyer(encoderPosition(position, orient, bouge, etat.salle?.id));
            } : undefined,
            surPret: (monde, salle) => surSallePrete(monde, salle, multi),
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

export function mettreAJourProgression() {
    const { suivi } = etat;
    // « examinés » se retire sur un téléphone en portrait (HUD étroit entre les coins Navinum, #427)
    if (suivi) etat.vues.progression.replaceChildren('Objets ', el('span', { class: 'ao-long' }, 'examinés '), `: ${suivi.nombre} / ${suivi.total}`);
    else etat.vues.progression.textContent = 'Chargement de la salle…';
}

export function ficheDe(objet) {
    return etat.fiches.find((f) => f.id === objet?.id) ?? null;
}

/** Une salle est chargée (entrée dans la partie, ou porte franchie) : fiches de ses objets, coéquipiers, portes. */
function surSallePrete(monde, salle, multi) {
    const premiere = !etat.debut;
    etat.salle = salle;
    if (multi) repereSalle(api, { salle: salle.id ?? null, premiere });
    etat.fiches = fichesDesObjets(monde.objets, etat.config.objets);
    for (const f of etat.fiches) if (etat.suivi.estVu(f.id)) etat.scene?.marquerExamine(f.id);
    etat.debut ||= performance.now();
    etat.debutSalle = performance.now();
    mettreAJourProgression();
    if (multi) {
        majEquipeScene(etat.partie.etat());
        majEquipeHud(etat.partie.etat()); // « Bob (L'observatoire) » : relatif à notre salle
    }
    majPortes();
    const objets = `${etat.fiches.length} objet${etat.fiches.length > 1 ? 's' : ''} à examiner ici`;
    const texte = salle.texte ? ` ${salle.texte}` : '';
    if (premiere) {
        annoncer(multi
            ? `La partie commence. Tu es dans ${dansLaPhrase(salle.titre)} avec ton équipe : ${objets}.${texte}`
            : `Tu es dans ${dansLaPhrase(salle.titre)} : ${objets}.${texte}`);
        // Tutoriel (#323) : proposé après le briefing, ou dès l'entrée s'il n'y en a pas
        if (multi && etat.mission.briefing) {
            etat.tutoApresBriefing = true;
            ouvrirBriefing();
        } else {
            proposerTutoriel();
        }
    } else {
        journal(`Tu entres dans ${dansLaPhrase(salle.titre)} : ${objets}.${texte}`);
    }
}

/** Briefing de la mission (#263), au début de la partie : le chronomètre tourne déjà, on le ferme pour jouer. */
function ouvrirBriefing() {
    const { briefing } = etat.vues;
    etat.scene?.figer(true);
    briefing.replaceChildren(
        el('h2', { id: 'ao-briefing-titre' }, etat.mission.titre),
        el('p', { class: 'ao-enigme__enonce' }, etat.mission.briefing),
        el('form', { method: 'dialog' }, el('button', { class: 'nv-bouton nv-bouton--principal' }, 'C’est parti !')));
    briefing.showModal();
    briefing.querySelector('button').focus();
}
