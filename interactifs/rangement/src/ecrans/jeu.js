/*
 * Écran de jeu d'un entrepôt (#346, #347, #360) : en-tête (lieu, temps, annulations), légende, plateau, zone réservée
 * (message, blocage, équipe, verdict), outils (annuler, recommencer, carnet, quitter ; ou le vote en cours) et commandes.
 * `construireJeu()` le crée une fois par entrepôt ; `majJeu()` le met à jour à chaque changement.
 */
import { annoncer, el } from '../affichage/dom.js';
import { Commandes } from '../affichage/commandes.js';
import { Plateau } from '../affichage/plateau.js';
import { conseil } from '../logique/bot.js';
import { coincees } from '../logique/entrepot.js';
import { presentsDuVote } from '../logique/arbitrage.js';
import { presentsDe } from '../logique/briques.js';
import { enAttenteDeVerdict, mondeAffiche, voteOuvert } from '../logique/equipe.js';
import { duree, majuscule } from '../logique/libelles.js';
import { api, ctx, enJeu, etat, ficheDe, joueurs, maintenant, moi, noms, nomZone, objet, seulAvecLeBot, textes } from '../etat.js';
import { contenuDuCarnet, ouvrirCarnet, rendreCarnet } from '../jeu/carnet.js';
import {
    bouger, demanderRecommencer, faireAnnuler, faireRevenir, nommerCaisseEn, proposerRecommencer, touche, voterRecommencer,
} from '../jeu/commandes.js';
import { envoyerPositions, poserMesDockers } from '../jeu/positions.js';
import { quitterLaPartie } from '../jeu/partie.js';
import { afficher, arcadeDans, dockersAffiches, legendeDe, titreIllustre, titreRange } from './commun.js';

export function construireJeu(p) {
    const t = textes();
    const ref = p.plans[p.entrepot];
    const plateau = new Plateau({
        textes: t, nomZone, objet,
        dockers: dockersAffiches(),
        onCase: (x, y) => { if (enJeu()) nommerCaisseEn(plateau, mondeAffiche(etat.partage, ctx()), x, y); },
    });
    plateau.creer(mondeAffiche(p, ctx()));
    const commandes = etat.vue?.commandes || new Commandes(api, { onPas: bouger, onTouche: touche });
    const temps = el('span', { class: 'en-temps', role: 'timer', 'aria-label': 'Temps restant' });
    const annulations = el('span', { class: 'en-annulations' });
    const legende = legendeDe(p.zones);
    // En-tête du jeu, sous l'en-tête commun (#704) : lieu, score arcade de l'équipe, temps, annulations
    const entete = el('header', { class: 'en-entete' },
        el('span', { class: 'en-entete__lieu' }, `${p.entrepot + 1}/${p.plans.length} · ${t.lieux?.[ref.difficulte] || ''}`));
    arcadeDans(entete, p.score);
    entete.append(temps, annulations);
    const message = el('p', { class: 'en-message', role: 'status' });
    const verdictBandeau = el('div', { class: 'en-verdict', role: 'status', hidden: true });
    const outils = el('div', { class: 'en-outils', role: 'group', 'aria-label': 'Outils' });
    const coequipier = el('p', { class: 'en-coequipier nv-doux' });
    // Blocage (#360) : deux boutons sous le message, construits une fois (le focus clavier reste dessus)
    const blocage = el('div', { class: 'en-blocage', role: 'group', 'aria-label': 'Blocage', hidden: true },
        el('button', { type: 'button', class: 'nv-bouton nv-bouton--principal', onclick: faireRevenir }, 'Revenir avant le blocage'),
        el('button', { type: 'button', class: 'nv-bouton', onclick: demanderRecommencer }, 'Recommencer'));
    // Zone réservée sous le plateau (à côté en paysage), de hauteur fixe : message, blocage, équipe, et la fiche
    // par-dessus ; le plateau ne change jamais de taille et n'est jamais recouvert (#360)
    const infos = el('div', { class: 'en-infos' }, el('div', { class: 'en-infos__texte' }, message, coequipier), blocage, verdictBandeau);
    const carnet = el('dialog', { class: 'nv-panneau en-carnet', 'aria-labelledby': 'en-carnet-titre' });
    carnet.addEventListener('close', () => { etat.cleCarnet = ''; });
    etat.vue = { plateau, commandes, temps, annulations, message, verdict: verdictBandeau, outils, coequipier, blocage, carnet };
    afficher(el('section', { class: 'en-jeu', 'aria-label': `${majuscule(t.entrepot)} ${p.entrepot + 1}` },
        entete,
        el('p', { class: 'en-consigne' }, etat.config.consigne || t.consigne),
        legende,
        el('div', { class: 'en-centre' }, plateau.racine),
        infos, outils,
        el('div', { class: 'en-commandes' }, commandes.joystick),
        carnet));
    commandes.brancher();
    poserMesDockers();
    envoyerPositions();
}

export function majJeu() {
    const { vue } = etat;
    if (!vue || !enJeu()) return;
    const p = etat.partage;
    const m = mondeAffiche(p, ctx());
    calculerCoincees(m);
    vue.plateau.maj(m, { controle: noms().indexOf(moi()), coincees: etat.coincees });
    vue.annulations.textContent = `↶ ${p.annulations}`;
    vue.annulations.setAttribute('aria-label', `${p.annulations} annulation${p.annulations > 1 ? 's' : ''}`);
    majTemps();
    // Une caisse posée dans une zone attend son verdict (serveur) : ce n'est pas un blocage, même un instant
    const bloque = etat.coincees.length > 0 && !voteOuvert(p) && !etat.confirmer && enAttenteDeVerdict(p).length === 0;
    const message = etat.message || (bloque ? texteBlocage() : '');
    vue.message.textContent = message;
    vue.message.className = `en-message${message ? ' nv-alerte nv-alerte--info' : ''}`;
    vue.blocage.hidden = !bloque;
    vue.coequipier.hidden = bloque;
    vue.coequipier.textContent = texteEquipe();
    // Les outils sont redessinés : le bouton qui avait le focus (clavier) le garde
    const focus = [...vue.outils.children].indexOf(document.activeElement);
    const vote = voteOuvert(p);
    vue.outils.replaceChildren(...(vote ? outilsVote(vote) : etat.confirmer ? outilsConfirmer() : outilsJeu(p)));
    if (focus >= 0) {
        const cible = vue.outils.children[focus];
        (cible && !cible.disabled ? cible : vue.outils.querySelector('button:not(:disabled)'))?.focus();
    }
    if (vue.carnet.open) rendreCarnet();
}

function texteEquipe() {
    const bot = (etat.equipe.bots() || [])[0];
    if (!bot) {
        const presents = presentsDe(joueurs(), etat.equipe.presents(), moi());
        const autres = joueurs().filter(j => j.nom !== moi()).map(j => j.nom + (j.bot || presents.includes(j.nom) ? '' : ' (absent)'));
        return `Avec ${autres.join(', ')}. Une ${textes().caisseLourde} se pousse à deux, dans le même sens.`;
    }
    // Plan allégé (seul avec le bot, #360) : pas de caisse lourde, donc rien à dire sur elles
    const allege = Boolean(etat.partage?.plans[etat.partage.entrepot]?.allege);
    const aide = allege ? `${bot.nom} (robot) te suit.` : `${bot.nom} (robot) te suit. Pousse une ${textes().caisseLourde} : le robot vient la pousser avec toi.`;
    if (bot.niveau === 'difficile') {
        const element = conseilDuBot();
        if (element !== null) return `${bot.nom} (robot) : « On fait tomber ${objet(element).nom} d'abord ? » ${aide}`;
    }
    return bot.niveau === 'facile' ? aide : `${aide} Le robot rapproche aussi des caisses, sans jamais les ranger.`;
}

/** Conseil du bot difficile (ordre des chutes), recalculé quand les caisses ou ma case changent, borné à 150 ms. */
function conseilDuBot() {
    const p = etat.partage;
    const ici = etat.positions[moi()];
    const cle = `${p.entrepot}|${p.caisses.map(c => `${c.x},${c.y}${c.fixee ? 'f' : ''}`).join(';')}|${ici ? `${ici.x},${ici.y}` : ''}`;
    if (etat.conseil.cle !== cle) {
        const horloge = () => performance.now();
        etat.conseil = { cle, element: conseil(p, ctx(), { joueur: moi(), echeance: horloge() + 150, horloge }) };
    }
    return etat.conseil.element;
}

function outilsJeu(p) {
    return [
        // Pendant un blocage, « Recommencer » est sous son message (et « Annuler » cède la place en petit paysage)
        el('button', { type: 'button', class: 'nv-bouton en-outil--annuler', disabled: p.annulations <= 0 || p.historique.length === 0, onclick: faireAnnuler, 'aria-keyshortcuts': 'U' }, `Annuler (${p.annulations})`),
        el('button', { type: 'button', class: 'nv-bouton en-outil--recommencer', onclick: demanderRecommencer }, 'Recommencer'),
        // Carnet : pages réparties et indices (objets du musée seulement ; rien à l'entraînement)
        etat.entrainement ? null : el('button', { type: 'button', class: 'nv-bouton', 'aria-haspopup': 'dialog', 'aria-keyshortcuts': 'C', onclick: ouvrirCarnet }, `Carnet (${contenuDuCarnet().nombre})`),
        // Sortie pendant le jeu (#532) : retour au menu (créer, inviter, jouer seul), sans reprise
        el('button', { type: 'button', class: 'nv-bouton nv-bouton--discret en-outil--quitter', 'aria-label': 'Quitter la partie', title: 'Quitter la partie', onclick: quitterLaPartie }, 'Quitter'),
    ].filter(Boolean);
}

function outilsConfirmer() {
    const seul = seulAvecLeBot();
    return [
        el('span', { class: 'en-outils__question' }, seul ? `Recommencer l'${textes().entrepot} ?` : 'Proposer de recommencer ?'),
        el('button', { type: 'button', class: 'nv-bouton nv-bouton--principal', onclick: proposerRecommencer }, 'Oui'),
        el('button', { type: 'button', class: 'nv-bouton', onclick: () => { etat.confirmer = false; majJeu(); } }, 'Non'),
    ];
}

function outilsVote(vote) {
    const { presents, bots } = presentsDuVote(joueurs(), etat.equipe.presents(), moi());
    const attendus = presents.length - bots.length;
    if (vote.oui.includes(moi())) {
        return [el('span', { class: 'en-outils__question' }, `Recommencer : ${vote.oui.length} oui sur ${attendus}…`)];
    }
    return [
        el('span', { class: 'en-outils__question' }, `${vote.par} veut recommencer : d'accord ?`),
        el('button', { type: 'button', class: 'nv-bouton nv-bouton--principal', onclick: () => voterRecommencer(vote, true) }, 'Oui'),
        el('button', { type: 'button', class: 'nv-bouton', onclick: () => voterRecommencer(vote, false) }, 'Non'),
    ];
}

export function majTemps() {
    const p = etat.partage;
    const { vue } = etat;
    const limite = p.plans[p.entrepot].limite;
    if (!limite) {
        vue.temps.textContent = '';
        return;
    }
    const reste = Math.max(0, p.debut + limite * 1000 - maintenant());
    const enAlerte = reste > 0 && reste <= 30000;
    vue.temps.textContent = enAlerte ? `Plus que ${duree(reste)}` : duree(reste);
    vue.temps.classList.toggle('en-temps--alerte', enAlerte);
}

/**
 * Message du blocage (caisses coincées), annoncé une fois par blocage ; au premier de la partie, avec la règle du
 * plancher (#360).
 */
function texteBlocage() {
    const t = textes();
    if (etat.plancherDit === null) etat.plancherDit = etat.cleCoincees;
    const texte = etat.plancherDit === etat.cleCoincees ? `${t.coincee} ${t.plancher}` : t.coincee;
    if (etat.blocageAnnonce !== etat.cleCoincees) {
        etat.blocageAnnonce = etat.cleCoincees;
        annoncer(texte);
    }
    return texte;
}

/** Caisses coincées : recalculées quand les caisses bougent, calcul borné à 150 ms (au-delà, rien n'est signalé). */
function calculerCoincees(m) {
    const cle = `${etat.partage.entrepot}|${etat.partage.caisses.map(c => `${c.x},${c.y}${c.fixee ? 'f' : ''}`).join(';')}`;
    if (cle === etat.cleCoincees) return;
    etat.cleCoincees = cle;
    const horloge = () => performance.now();
    etat.coincees = coincees(m, { echeance: horloge() + 150, horloge });
}

/** Bandeau du verdict d'une caisse : la fiche quand elle est juste (9 s), « retourne à sa place » sinon (4 s). */
export function montrerVerdict(juste, element) {
    if (!etat.vue) return;
    const o = objet(element);
    const t = textes();
    clearTimeout(etat.verdictMinuteur);
    const fermer = () => {
        etat.verdictOuvert = null;
        if (etat.vue) etat.vue.verdict.hidden = true;
    };
    etat.verdictOuvert = juste ? element : null;
    const bandeau = etat.vue.verdict;
    bandeau.className = `en-verdict${juste ? '' : ' en-verdict--fausse'}`;
    bandeau.replaceChildren(...(juste
        ? [el('p', { class: 'en-verdict__titre' }, '🔒 ', ...titreIllustre(element)), el('p', { class: 'en-verdict__fiche' }, ficheDe(element))]
        : [el('p', { class: 'en-verdict__titre' }, t.fausse), el('p', { class: 'en-verdict__fiche' }, `${o.nom} retourne à sa place de départ.`)]),
    el('button', { type: 'button', class: 'nv-bouton nv-bouton--discret en-verdict__fermer', 'aria-label': 'Fermer', onclick: fermer }, '×'));
    bandeau.hidden = false;
    if (juste) annoncer(`${titreRange(element)} : bonne zone. ${ficheDe(element)}`);
    else annoncer(`${o.nom} : ${t.fausse}`);
    etat.verdictMinuteur = setTimeout(fermer, juste ? 9000 : 4000);
}

/**
 * La fiche arrive avec l'état de la partie (serveur), parfois après l'état partagé qui a fixé la caisse : le bandeau
 * ouvert est complété à son arrivée.
 */
export function majVerdictOuvert() {
    const element = etat.verdictOuvert;
    const { vue } = etat;
    if (!vue || element === null || vue.verdict.hidden) return;
    const [titre, fiche] = vue.verdict.querySelectorAll('p');
    if (!titre || !fiche || fiche.textContent) return;
    titre.textContent = `🔒 ${titreRange(element)}`;
    fiche.textContent = ficheDe(element);
}
