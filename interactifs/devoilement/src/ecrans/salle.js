/*
 * Écrans hors jeu de la partie en réseau (#335) : accueil (créer ou rejoindre), saisie du code, salle d'attente.
 * Le déroulement de la partie (signaux, hôte, manches) est dans src/partie/reseau.js.
 */
import { LARGEUR, HAUTEUR, departs } from '../logique/moteur.js';
import { initiales } from '../logique/joueurs.js';
import { couleursJoueurs } from '../affichage/palette.js';
import { afficher, el, nombre } from '../affichage/dom.js';
import { api, app, erreurs, jeu, rappels } from '../contexte.js';

/** Plafond du jeu : six couleurs de joueurs (réglage `joueursMax` du placement, imposé par le serveur). */
const JOUEURS_MAX_JEU = 6;

function nomDuJoueur() {
    return jeu.joueur?.pseudo || 'Mineur';
}

function messageErreur(e) {
    return el('p', { class: 'nv-alerte nv-alerte--erreur', role: 'alert' }, erreurs.decrire(e).message);
}

/** Place de départ du joueur `rang` parmi `n` mineurs, en mots (salle d'attente). */
function placeDeDepart(rang, n) {
    const { x, y } = departs(n)[rang];
    const [L, H] = [LARGEUR - 1, HAUTEUR - 1];
    const tiers = (v, max, mots) => mots[v < max / 3 ? 0 : v > (2 * max) / 3 ? 2 : 1];
    const horizontal = ['à gauche', 'au milieu', 'à droite'];
    const vertical = ['en haut', 'au milieu', 'en bas'];
    if (y === 0) return `bord haut, ${tiers(x, L, horizontal)}`;
    if (y === H) return `bord bas, ${tiers(x, L, horizontal)}`;
    return `bord ${x === 0 ? 'gauche' : 'droit'}, ${tiers(y, H, vertical)}`;
}

/** Accueil : créer une partie (au niveau à reprendre, ou au premier) ou en rejoindre une par son code. */
export function ecranAccueilReseau(message = null) {
    api.bandeau.score(null);
    api.bandeau.actions([]);
    jeu.ecran = 'accueil';
    const invitation = api.multijoueur.codeInvitation();
    if (invitation) return ecranRejoindre(invitation);
    const total = jeu.niveaux.length;
    const reprise = jeu.memoire.niveau > 1 && jeu.memoire.niveau <= total ? jeu.memoire.niveau : null;
    const creer = (numero, libelle, principal) => el('button', {
        class: `nv-bouton${principal ? ' nv-bouton--principal nv-bouton--large' : ''}`,
        onclick: async (e) => {
            e.target.disabled = true;
            try {
                // Groupe privé, nom généré ; le niveau de départ est une option de la partie, la même pour tous
                await jeu.reseau.partie.creer(nomDuJoueur(), { options: { niveau: numero + 1 } });
            } catch (err) {
                e.target.disabled = false;
                e.target.after(messageErreur(err));
            }
        },
    }, libelle);
    const boutons = reprise
        ? [creer(reprise - 1, `Créer une partie au niveau ${reprise} : ${jeu.niveaux[reprise - 1].titre}`, true), creer(0, 'Créer une partie au niveau 1', false)]
        : [creer(0, 'Créer une partie', true)];
    afficher(
        message ? el('p', { class: 'nv-alerte', role: 'status' }, message) : null,
        el('section', { class: 'nv-panneau nv-pile' },
            el('p', {}, `Joueur : ${nomDuJoueur()}`),
            el('p', {}, `Record personnel : ${nombre(jeu.memoire.record)} points`),
            el('p', { class: 'nv-doux' }, `${total} niveau${total > 1 ? 'x' : ''}, ${jeu.config.vies} vies au départ.`),
            el('p', { class: 'nv-doux' }, `De 1 à ${joueursMax()} joueurs, chacun sur son téléphone. Seul, vous affrontez un mineur animé par le jeu (bot, niveau ${rappels.niveauDuBot()}).`),
            ...boutons,
            el('button', { class: 'nv-bouton', onclick: () => ecranRejoindre() }, 'Rejoindre une partie')),
        rappels.regles());
    return app.querySelector('button')?.focus();
}

/** Joueurs au plus : réglage du placement `joueursMax` (1 à 6), 6 par défaut. */
function joueursMax() {
    const n = Math.round(Number(jeu.config.joueursMax));
    return n >= 1 && n <= JOUEURS_MAX_JEU ? n : JOUEURS_MAX_JEU;
}

function ecranRejoindre(code = null) {
    jeu.ecran = 'rejoindre';
    const formulaire = el('form', {
        class: 'nv-panneau nv-pile',
        onsubmit: async (ev) => {
            ev.preventDefault();
            const saisi = String(new FormData(ev.target).get('code') || '').trim();
            if (!saisi) return;
            const bouton = formulaire.querySelector('button[type="submit"]');
            bouton.disabled = true;
            try {
                await jeu.reseau.partie.rejoindreParCode(saisi, nomDuJoueur()); // la salle s'affiche (surPartie)
            } catch (err) {
                bouton.disabled = false;
                formulaire.querySelector('.nv-alerte')?.remove();
                formulaire.prepend(messageErreur(err));
            }
        },
    },
    el('h2', {}, 'Rejoindre une partie'),
    el('p', {}, 'Demandez le code de la partie à celui qui l’a créée (6 lettres et chiffres), ou ouvrez le lien qu’il vous a envoyé.'),
    el('label', { class: 'nv-champ' }, el('span', {}, 'Code de la partie'),
        el('input', { class: 'nv-saisie', name: 'code', required: true, maxlength: '12', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', value: code || '' })),
    el('div', { class: 'nv-rangee dv-actions' },
        el('button', { type: 'submit', class: 'nv-bouton nv-bouton--principal' }, 'Rejoindre'),
        el('button', { type: 'button', class: 'nv-bouton', onclick: () => ecranAccueilReseau() }, 'Retour')));
    afficher(formulaire);
    formulaire.querySelector(code ? 'button[type="submit"]' : 'input').focus();
}

/**
 * Salle d'attente (lobby), redessinée à chaque changement : code et lien d'invitation, joueurs présents (couleur,
 * initiale, place de départ), le bot quand on est seul ; l'hôte commence la partie.
 */
export function ecranSalon(e) {
    const premier = jeu.ecran !== 'salon';
    jeu.ecran = 'salon';
    const humains = e.joueurs.filter((j) => !j.bot);
    const seul = humains.length === 1;
    const n = seul ? 2 : humains.length;
    const couleurs = couleursJoueurs(jeu.config.palette, api.theme.variables());
    const noms = [...humains.map((j) => j.nom), ...(seul ? ['Bot'] : [])];
    const lettres = initiales(noms);
    const max = Math.min(JOUEURS_MAX_JEU, Number.isInteger(e.joueursMax) ? e.joueursMax : JOUEURS_MAX_JEU);
    const ligne = (rang, nom, details, bot = false) => el('li', { class: 'dv-salle__joueur', style: `--dv-couleur: ${couleurs[rang % couleurs.length]}` },
        el('span', { class: `dv-pastille${bot ? ' dv-pastille--bot' : ''}`, 'aria-hidden': 'true' }, bot ? '?' : lettres[rang]),
        el('span', { class: 'dv-salle__nom' }, nom, el('span', { class: 'dv-rang__detail' }, details)));
    const lignes = humains.map((j, rang) => ligne(rang, `${j.nom}${j.moi ? ' (vous)' : ''}${j.leader ? ' · hôte' : ''}`,
        `Départ : ${placeDeDepart(rang, n)}${!j.moi && e.presents?.length && !e.presents.includes(j.nom) ? ' · connexion…' : ''}`));
    if (seul) lignes.push(ligne(1, `Un mineur bot, niveau ${rappels.niveauDuBot()}`, `Départ : ${placeDeDepart(1, 2)} · nommé au départ ; pas de bot dès qu’un deuxième joueur arrive`, true));
    const lien = jeu.reseau.partie.lienInvitation();
    const invitation = el('p', { class: 'nv-petit dv-salle__lien', role: 'status' });
    afficher(el('section', { class: 'nv-panneau dv-salle' },
        el('div', { class: 'nv-pile dv-salle__infos' },
            el('h2', {}, 'Salle d’attente'),
            el('p', {}, `Partie « ${e.nomGroupe} » · code `, el('strong', { class: 'dv-salle__code dv-chiffre' }, e.code || '')),
            el('h3', {}, `Joueurs (${humains.length} / ${max})`),
            el('ul', { class: 'dv-salle__joueurs' }, lignes),
            e.places === 0 ? el('p', { class: 'nv-petit nv-doux' }, 'Salle pleine.') : null,
            e.leader ? null : el('p', { class: 'nv-doux' }, 'L’hôte commence la partie quand tout le monde est là.')),
        el('div', { class: 'nv-rangee dv-actions dv-salle__actions' },
            e.leader ? el('button', { class: 'nv-bouton nv-bouton--principal', onclick: commencer }, seul ? 'Commencer avec le bot' : 'Commencer') : null,
            e.places === 0 ? null : el('button', { class: 'nv-bouton', onclick: () => inviter(lien, e, invitation) }, 'Inviter un proche dans le groupe'),
            el('button', { class: 'nv-bouton nv-bouton--discret', onclick: () => quitterLaPartie() }, 'Quitter')),
        invitation));
    if (premier) app.querySelector('.dv-salle button')?.focus();
}

/** Partage du lien d'invitation (feuille de partage du téléphone, sinon copie) ; le lien reste affiché. */
async function inviter(lien, e, zone) {
    const texte = `Rejoignez ma partie de ${jeu.nom} (code ${e.code})`;
    zone.replaceChildren(`Lien de la partie : `, el('a', { href: lien }, lien));
    try {
        if (navigator.share) await navigator.share({ title: jeu.nom, text: texte, url: lien });
        else if (navigator.clipboard) {
            await navigator.clipboard.writeText(lien);
            zone.prepend('Lien copié. ');
        }
    } catch { /* partage annulé : le lien reste affiché */ }
}

async function commencer(ev) {
    ev.target.disabled = true;
    try {
        await jeu.reseau.partie.demarrer('devoilement');
    } catch (err) {
        ev.target.disabled = false;
        ev.target.closest('section')?.append(messageErreur(err));
    }
}

export async function quitterLaPartie() {
    rappels.arreterBoucle();
    clearInterval(jeu.reseau?.attente);
    if (jeu.reseau) jeu.reseau.commencee = false;
    await jeu.reseau?.partie.quitter().catch(() => null);
    ecranAccueilReseau();
}
