/*
 * Voyage à plusieurs (#406, partie 1/2), par la librairie @navinum/api : entrée en partie par les écrans communs
 * (`api.multijoueur.entree`, #426 : créer, rejoindre par code ou par lien, jouer seul), partie de voyage démarrée par
 * le créateur sans épreuve (variante `VOYAGE`), positions des autres joueurs (`partie.positions()`, interpolées),
 * état partagé du voyage (destination du groupe, avatars, battement), statuts de l'équipe.
 *
 * La logique (encodage, interpolation, état partagé, statuts) est dans src/logique/equipe.js, testée.
 */
import { el } from './affichage/dom.js';
import { annoncer } from './affichage/annonce.js';
import { couleurTheme } from './affichage/theme.js';
import { api, app } from './etat.js';
import {
    RienAEcrire, TYPE_POSITION, VOYAGE, avecAvatar, avecVie, creerSuivi, encoderPosition, estVoyage, lirePosition,
    lireVoyageCommun, membresDeLEquipe, partirEnsemble, suivreStatuts, texteEvenement,
} from './logique/equipe.js';
import { preparerPartie } from './partie.js';

/** Hauteur des noms au-dessus des personnages (m). */
const HAUTEUR_NOM = 2.05;
/** Fréquence de la vérification du battement (ms) : seul l'arbitre écrit, au plus toutes les 5 min. */
const VERIFIER_VIE = 60 * 1000;

const groupe = {
    actif: false,
    partie: null,
    entree: null,
    retirerEntree: null,
    positions: null,
    /** nom → { suivi, destination } : positions reçues des autres joueurs. */
    autres: new Map(),
    statuts: new Map(),
    commun: { destination: 0, avatars: {}, vie: 0 },
    /** Autres joueurs montrés à la dernière image : [{ nom, initiale, couleur, x, z, estompe }]. */
    vus: [],
    couleurs: new Map(),
    minuteur: null,
    /**
     * Branchements du jeu (main.js) : { destination(), voyage(), limites(), avatar(), seul(), entrer(rang), suivre(rang),
     * equipe(), fin(message) }.
     */
    jeu: null,
};

/** Une partie de voyage à plusieurs est-elle en cours ? */
export const enGroupe = () => groupe.actif;

const ecrireCommun = (fn) => groupe.partie.etatPartage.modifier(fn).then((r) => {
    surCommun(r?.etat);
    return r;
}).catch((e) => {
    if (!(e instanceof RienAEcrire)) console.warn('État du voyage non écrit :', e);
    return null;
});

/** Teinte [r, g, b] du joueur `n`, lue une fois dans le thème (`--nv-joueur-n`). */
function teinteDuJoueur(n) {
    if (!groupe.couleurs.has(n)) groupe.couleurs.set(n, couleurTheme(`--nv-joueur-${n}`));
    return groupe.couleurs.get(n);
}

/** Équipe à afficher (liste du HUD). */
export function membres() {
    return groupe.actif ? membresDeLEquipe(groupe.partie.etat(), groupe.statuts, groupe.commun.avatars) : [];
}

/** Mon rang dans le groupe (0 : le premier ; 0 en jouant seul). */
export function monRang() {
    return groupe.actif ? Math.max(0, membres().findIndex((m) => m.moi)) : 0;
}

/** Ma couleur dans le groupe (1 à 6), ou null en jouant seul. */
export function maCouleur() {
    return groupe.actif ? membres().find((m) => m.moi)?.couleur ?? null : null;
}

/**
 * Prépare l'entrée en partie. `jeu` : branchements de main.js. Rend `seul` (rien à faire : le joueur joue seul),
 * `groupe` (la partie de voyage reprend après un rechargement) ou `entree` (les écrans communs sont affichés).
 */
export function brancherGroupe(jeu, interactif) {
    groupe.jeu = jeu;
    groupe.partie = preparerPartie(interactif);
    groupe.partie.onChange(surChangement);
    groupe.partie.onEtatPartage(({ etat }) => surCommun(etat));
}

/**
 * Partie retrouvée par `partie.reprendre()` : une partie de voyage ? En cours (variante `VOYAGE`) : on y entre. Dans
 * le lobby : c'est la salle d'attente d'un voyage à plusieurs (la variante n'est posée qu'au lancement ; une mission
 * solo démarre aussitôt créée), on la réaffiche.
 */
export function reprendreGroupe(etat) {
    if (etat?.etape === 'lobby') {
        afficherEntree();
        return true;
    }
    if (!estVoyage(etat) || etat.etape !== 'en_cours') return false;
    entrerEnGroupe();
    return true;
}

/**
 * Écrans communs d'entrée en partie (créer, rejoindre, jouer seul, salle d'attente), en pleine page, avec la
 * présentation du voyage dessous au premier choix. `seul()` : « Jouer seul » (le voyage solo, sans partie).
 */
export function afficherEntree(seul = groupe.jeu.seul) {
    groupe.entree ??= api.multijoueur.entree(groupe.partie, {
        // « Lancer la partie » (créateur) : la partie de voyage, sans épreuve (missions à plusieurs : partie 2)
        lancer: (p) => p.demarrer(VOYAGE),
        seulChoisi: () => {
            retirerEntree();
            seul();
        },
    });
    retirerEntree();
    const zone = el('div', { class: 'wt-entree' });
    const presentation = el('section', { class: 'nv-panneau wt-entree__presentation' },
        el('p', {}, 'Voyagez seul, ou à plusieurs (jusqu’à 8), chacun sur son appareil : vous vous voyez explorer et partez ensemble vers la destination suivante.'));
    app.classList.add('wt-app--entree');
    app.replaceChildren(zone, presentation);
    const retirerVue = groupe.entree.afficher(zone);
    const suivre = (vue) => { presentation.hidden = vue.ecran !== 'choix'; };
    const arret = groupe.entree.onChange(suivre);
    suivre(groupe.entree.modele());
    groupe.retirerEntree = () => { retirerVue(); arret(); app.classList.remove('wt-app--entree'); };
    // Lien partagé (`?nvgroupe=<code>`) : directement dans la salle d'attente
    groupe.entree.demarrer().catch((e) => console.warn('Entrée par le lien :', e));
}

function retirerEntree() {
    groupe.retirerEntree?.();
    groupe.retirerEntree = null;
}

function surChangement(etat) {
    if (!estVoyage(etat) && !groupe.actif) return;
    if (!groupe.actif && etat.etape === 'en_cours' && estVoyage(etat)) {
        entrerEnGroupe();
        return;
    }
    if (!groupe.actif) return;
    if (etat.etape === 'terminee' || etat.etape === 'hors') {
        finirGroupe(etat.exclu ? 'Vous avez été retiré de la partie : vous continuez le voyage seul.'
            : 'La partie à plusieurs est terminée : vous continuez le voyage seul.');
        return;
    }
    const { statuts, evenements } = suivreStatuts(groupe.statuts, etat);
    groupe.statuts = statuts;
    if (evenements.length) annoncer(evenements.map(texteEvenement).join(' '));
    groupe.jeu.equipe();
}

/** La partie de voyage commence (ou reprend) : on lit la destination du groupe, puis on y entre. */
async function entrerEnGroupe() {
    if (groupe.actif) return;
    groupe.actif = true;
    retirerEntree();
    groupe.statuts = suivreStatuts(new Map(), groupe.partie.etat()).statuts;
    if (!groupe.positions) {
        groupe.positions = groupe.partie.positions({ type: TYPE_POSITION, battement: 3000 });
        groupe.positions.onPosition(({ joueur, donnees }) => recevoirPosition(joueur, donnees));
    }
    try {
        surCommun((await groupe.partie.etatPartage.lire()).etat);
    } catch (e) {
        console.warn('État du voyage non lu :', e);
    }
    // Mon avatar pour la liste de l'équipe des autres (#404 : la partie ne le porte pas)
    const reglages = groupe.jeu.avatar();
    if (reglages) ecrireCommun((b) => avecAvatar(b, groupe.partie.etat().moi, reglages));
    clearInterval(groupe.minuteur);
    groupe.minuteur = setInterval(battement, VERIFIER_VIE);
    groupe.jeu.entrer(groupe.commun.destination);
}

/** Battement : l'arbitre seul écrit l'état partagé toutes les 5 min (sinon le serveur abandonne la partie à 15 min). */
function battement() {
    if (!groupe.actif || groupe.partie.arbitre() !== groupe.partie.etat().moi) return;
    ecrireCommun((b) => avecVie(b, Date.now()));
}

function surCommun(brut) {
    if (!groupe.actif) return;
    const avant = groupe.commun;
    groupe.commun = lireVoyageCommun(brut, groupe.jeu.voyage().length);
    if (JSON.stringify(avant.avatars) !== JSON.stringify(groupe.commun.avatars)) groupe.jeu.equipe();
    // Un joueur est parti vers la destination suivante : toute l'équipe le suit
    if (groupe.commun.destination !== groupe.jeu.destination()) groupe.jeu.suivre(groupe.commun.destination);
}

function recevoirPosition(joueur, donnees) {
    if (!groupe.actif) return;
    const p = lirePosition(donnees, groupe.jeu.limites());
    if (!p) return;
    if (!groupe.autres.has(joueur)) groupe.autres.set(joueur, { suivi: creerSuivi(), destination: p.destination });
    const autre = groupe.autres.get(joueur);
    if (p.destination !== autre.destination) autre.suivi.oublier();
    autre.destination = p.destination;
    autre.suivi.recevoir(p, performance.now());
}

/** Tout le groupe part vers la destination suivante (un seul écrit ; chacun suit en voyant l'état partagé). */
export function partirEnGroupe() {
    const depuis = groupe.jeu.destination();
    return ecrireCommun((b) => partirEnsemble(b, depuis, groupe.jeu.voyage().length));
}

/** Nouvelle destination chargée : les positions reçues ailleurs ne valent plus. */
export function oublierPositions() {
    for (const autre of groupe.autres.values()) autre.suivi.oublier();
}

/** Source des autres joueurs pour le monde 3D (`monde.suivreAutres`) : ceux de ma destination, interpolés. */
export function autresJoueurs(maintenant) {
    if (!groupe.actif) {
        groupe.vus = [];
        return groupe.vus;
    }
    const ici = groupe.jeu.destination();
    groupe.vus = [];
    for (const m of membres()) {
        const autre = groupe.autres.get(m.nom);
        if (m.moi || !autre || autre.destination !== ici) continue;
        const p = autre.suivi.position(maintenant);
        if (!p) continue;
        groupe.vus.push({ ...p, nom: m.nom, initiale: m.initiale, couleur: teinteDuJoueur(m.couleur), rang: m.couleur, estompe: m.statut === 'parti' });
    }
    return groupe.vus;
}

/** Après chaque image : ma position aux autres, et les noms au-dessus des autres (projetés par le monde). */
export function apresImage(monde, ecran) {
    if (!groupe.actif) return;
    groupe.positions.envoyer(encoderPosition(monde.etat, groupe.jeu.destination()));
    ecran.noms(groupe.vus.map((v) => ({
        nom: v.nom, initiale: v.initiale, couleur: v.rang, estompe: v.estompe, ecran: monde.projeter({ x: v.x, y: HAUTEUR_NOM, z: v.z }),
    })));
}

/** La partie de voyage s'arrête (terminée, abandonnée, exclu) : le joueur continue seul. */
function finirGroupe(message) {
    groupe.actif = false;
    clearInterval(groupe.minuteur);
    groupe.positions?.oublier();
    groupe.autres.clear();
    groupe.vus = [];
    groupe.jeu.fin(message);
}
