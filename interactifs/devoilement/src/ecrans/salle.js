/*
 * Entrée en partie en réseau (#335, écrans communs de #426) : créer, rejoindre par le code ou le lien, salle d'attente
 * et lancement sont les écrans de la librairie (`api.multijoueur.entree`, composant `nv-entree` du thème). Ce module
 * les place dans la page et règle ce qui est propre au jeu : niveau de départ (à reprendre) et « Jouer seul » (un
 * mineur bot, ajouté par le serveur au départ). Le déroulement de la partie est dans src/partie/reseau.js.
 */
import { el } from '../affichage/dom.js';
import { api, app, jeu, rappels } from '../contexte.js';

function nomDuJoueur() {
    return jeu.joueur?.pseudo || 'Mineur';
}

/** Niveau de départ d'une partie créée ici : celui à reprendre (mémoire du joueur), sinon le premier. */
export function niveauDeDepart() {
    const total = jeu.niveaux.length;
    return jeu.memoire.niveau > 1 && jeu.memoire.niveau <= total ? jeu.memoire.niveau : 1;
}

/** Écrans communs, créés une fois pour la partie du jeu (jeu.reseau.partie). */
function entree() {
    const r = jeu.reseau;
    r.entree ??= api.multijoueur.entree(r.partie, {
        nom: nomDuJoueur,
        // Lu à chaque création : le niveau à reprendre change après une partie
        get creer() { return { options: { niveau: niveauDeDepart() } }; },
        lancer: (partie) => partie.demarrer('devoilement'),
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
    api.bandeau.actions([]);
    jeu.ecran = 'accueil';
    const r = jeu.reseau;
    const zone = el('div', { class: 'dv-entree' });
    const regles = rappels.regles();
    // Les écrans communs occupent la page (ni titre ni marges du jeu au-dessus) ; les règles suivent, sous le choix
    app.className = 'dv-accueil-reseau';
    app.replaceChildren(...[message ? el('p', { class: 'nv-alerte dv-accueil-reseau__message', role: 'status' }, message) : null, zone, regles].filter(Boolean));
    r.retirerVue?.();
    r.arretRegles?.();
    const commun = entree();
    r.retirerVue = commun.afficher(zone);
    const suivre = (modele) => {
        regles.hidden = modele.ecran !== 'choix';
        if (modele.ecran === 'salle') jeu.ecran = 'salon';
    };
    r.arretRegles = commun.onChange(suivre);
    suivre(commun.modele());
    return zone.querySelector('button')?.focus();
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
