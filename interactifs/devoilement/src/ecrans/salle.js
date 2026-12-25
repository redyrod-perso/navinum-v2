/*
 * Entrée en partie en réseau (#335, écrans communs de #426) : créer, rejoindre par le code ou le lien, salle d'attente
 * et lancement sont les écrans de la librairie (`api.multijoueur.entree`, composant `nv-entree` du thème). Ce module
 * les place dans la page et règle ce qui est propre au jeu : niveau de départ (à reprendre) et « Jouer seul » (un
 * mineur bot, ajouté par le serveur au départ). Le déroulement de la partie est dans src/partie/reseau.js.
 */
import { el } from '../affichage/dom.js';
import { niveauDeDepart as niveauCree } from '../logique/niveaux.js';
import { api, app, jeu, rappels } from '../contexte.js';

function nomDuJoueur() {
    return jeu.joueur?.pseudo || 'Mineur';
}

/**
 * Niveau de départ d'une partie créée ici (« Créer une partie » comme « Jouer seul ») : celui à reprendre (mémoire du
 * joueur), sinon le premier ; « Recommencer au niveau 1 » (`jeu.reseau.recommencer`) force le premier.
 */
export function niveauDeDepart() {
    return niveauCree(jeu.memoire.niveau, jeu.niveaux.length, Boolean(jeu.reseau?.recommencer));
}

/**
 * Sous le choix, quand un niveau est à reprendre : le niveau où partiront « Créer une partie » et « Jouer seul », et un
 * bouton discret pour « Recommencer au niveau 1 » (puis « Reprendre au niveau N » pour revenir en arrière).
 */
function departDuNiveau() {
    const reprise = niveauCree(jeu.memoire.niveau, jeu.niveaux.length);
    if (reprise === 1) return null;
    const texte = el('p', { class: 'nv-petit nv-doux', role: 'status' });
    const bouton = el('button', { type: 'button', class: 'nv-bouton nv-bouton--discret dv-recommencer' });
    const maj = () => {
        const n = niveauDeDepart();
        texte.textContent = `Tes parties partent du niveau ${n} : ${jeu.niveaux[n - 1].titre}.`;
        bouton.textContent = n === 1 ? `Reprendre au niveau ${reprise}` : 'Recommencer au niveau 1';
    };
    bouton.addEventListener('click', () => {
        jeu.reseau.recommencer = !jeu.reseau.recommencer;
        maj();
    });
    maj();
    return el('div', { class: 'nv-pile dv-depart' }, texte, bouton);
}

/** Écrans communs, créés une fois pour la partie du jeu (jeu.reseau.partie). */
function entree() {
    const r = jeu.reseau;
    r.entree ??= api.multijoueur.entree(r.partie, {
        nom: nomDuJoueur,
        // Lu à chaque création : le niveau à reprendre change après une partie
        get creer() { return { options: { niveau: niveauDeDepart() } }; },
        lancer: async (partie) => {
            r.departDemande = true; // sans réponse du serveur, la partie n'est pas commencée (src/partie/reseau.js)
            try {
                return await partie.demarrer('devoilement');
            } finally {
                r.departDemande = false;
            }
        },
        // Seul : la partie se crée et se lance aussitôt ; le serveur ajoute un mineur bot (x-navinum.bot)
        seulChoisi: () => jouerSeul(),
    });
    return r.entree;
}

/** « Jouer seul » : la partie est créée puis lancée aussitôt (erreurs affichées par les écrans communs). */
async function jouerSeul() {
    const commun = entree();
    await commun.creer();
    if (jeu.reseau.partie.etat().etape === 'lobby') await commun.lancer();
}

/**
 * Accueil hors partie : les écrans communs (ils suivent seuls la salle d'attente, puis se masquent au départ), avec les
 * règles du jeu sous le choix.
 */
export function ecranAccueilReseau(message = null) {
    api.bandeau.score(null);
    jeu.ecran = 'accueil';
    const r = jeu.reseau;
    r.panneau?.detruire();
    r.panneau = null;
    const zone = el('div', { class: 'dv-entree' });
    const regles = rappels.regles();
    const depart = departDuNiveau();
    // Les écrans communs occupent la page (ni titre ni marges du jeu au-dessus) ; le niveau de départ et les règles
    // suivent, sous le choix seulement
    app.className = 'dv-accueil-reseau';
    app.replaceChildren(...[message ? el('p', { class: 'nv-alerte dv-accueil-reseau__message', role: 'status' }, message) : null, zone, depart, regles].filter(Boolean));
    r.retirerVue?.();
    r.arretRegles?.();
    const commun = entree();
    r.retirerVue = commun.afficher(zone);
    const suivre = (modele) => {
        regles.hidden = modele.ecran !== 'choix';
        if (depart) depart.hidden = modele.ecran !== 'choix';
        if (modele.ecran === 'salle') jeu.ecran = 'salon';
    };
    r.arretRegles = commun.onChange(suivre);
    suivre(commun.modele());
    return zone.querySelector('button')?.focus();
}

/**
 * Fin d'une partie jouée seul (#503) : panneau « Rejouer avec d'autres » de la librairie. La partie du serveur est
 * quittée par l'écran de fin ; une nouvelle salle d'attente s'affiche dans les écrans communs.
 * @returns {HTMLElement}
 */
export function panneauRejouer() {
    const r = jeu.reseau;
    const element = el('div');
    r.panneau?.detruire();
    r.panneau = api.multijoueur.rejouerAvecDautres({
        partie: r.partie,
        element,
        nom: nomDuJoueur,
        creer: { options: { niveau: niveauDeDepart() } },
        seul: async () => {
            await quitterLaPartie();
            await jouerSeul();
        },
        rejointe: () => {
            clearInterval(r.attente);
            r.commencee = false;
            ecranAccueilReseau();
        },
    });
    return element;
}

/** Entrée par le lien partagé (`?nvgroupe=<code>`), une fois l'accueil affiché. @returns {Promise<boolean>} */
export function entrerParLien() {
    return entree().demarrer();
}

export async function quitterLaPartie() {
    rappels.arreterBoucle();
    clearInterval(jeu.reseau?.attente);
    if (jeu.reseau) jeu.reseau.commencee = false;
    await jeu.reseau?.partie.quitter().catch(() => null);
    ecranAccueilReseau();
}
