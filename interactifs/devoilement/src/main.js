/*
 * « Dévoilement » (#177) : jeu à plusieurs de capture de zones (#333). Chaque mineur trace des lignes dans le voile ;
 * chaque zone fermée sans ennemi dévoile un morceau de l'image du niveau et compte pour sa surface. Fin de manche
 * (objectif, temps, dernier en jeu) : l'image entière, le classement et son cartel.
 *
 * Navinum, uniquement par la librairie @navinum/api (aucun fetch ni stockage direct, vérifié par la CI) :
 * - configuration des niveaux réglée dans l'admin : api.configuration.charger() (mise à jour à chaud si lancé par un
 *   parcours) ; le nom affiché est le libellé de l'interactif (lancement), sinon celui du manifeste ;
 * - joueur : api.auth.exigerJoueur(), ou pseudo saisi en mode borne (rien n'est gardé sur l'appareil) ;
 * - mémoire du joueur (api.memoire) : niveau à reprendre et record personnel ;
 * - événements niveau.termine et partie.terminee (XP et médailles, règles du manifeste). Le score est calculé par le
 *   jeu (pas de vérification par le serveur, décision du porteur) ;
 * - bot (#334) : seul, le joueur affronte un mineur animé par cette page (src/logique/bot.js), déclaré par
 *   `x-navinum.bot` du manifeste (noms, niveaux) ; niveau réglé dans l'admin par placement (`niveauBot`). Il ne reçoit
 *   ni XP ni médaille ;
 * - à plusieurs, chacun sur son appareil (#335) : salle d'attente api.multijoueur (créer, rejoindre par code ou lien,
 *   « Commencer »), positions par les signaux éphémères, ennemis simulés par l'hôte (partie.arbitre()), départ et fin
 *   des manches en heure du serveur (api.horloge), manche suivante annoncée dans l'état partagé. Seul dans le groupe,
 *   le serveur ajoute le bot, animé par cette page. Le mode borne reste un joueur et son bot sur la borne.
 *
 * La logique (grille, capture, ennemis, mèche, score) est dans src/logique, sans DOM, testée par `npm test`.
 */
import './styles.css';
import { normaliserNiveaux, imageDuNiveau } from './logique/niveaux.js';
import { DUREE_QUIZ, pointsQuiz, preparerQuiz } from './logique/quiz.js';
import { creerChrono } from './logique/chrono.js';
import { HAUTEUR, LARGEUR, changerVies, classement, creerNiveau, departs, finir, pas, pourcentageDe, pourcentageDevoile, replacerDistant } from './logique/moteur.js';
import {
    DECOMPTE, INTERVALLE_ENNEMIS, PAUSE_ENTRE_MANCHES, SIGNAL, aEnvoyer, appliquerEnnemis, creerEmetteur, creerSuiveur, devenirHote,
    etatDesEnnemis, finPrete, graineCommune, noter, recevoir, suivre, tempsRestant,
} from './logique/reseau.js';
import { couleursJoueurs } from './affichage/palette.js';
import { creerBot, decider } from './logique/bot.js';
import { initiales, partsDevoilees } from './logique/joueurs.js';
import { Plateau } from './affichage/plateau.js';
import { Commandes } from './affichage/commandes.js';
import { Sons } from './affichage/sons.js';

const { NavinumAPI } = window;
const api = new NavinumAPI({
    debug: /[?&]debug\b/.test(window.location.search),
    mercureHub: window.APP_CONFIG?.MERCURE_PUBLIC_URL,
});
const { erreurs } = NavinumAPI;
const app = document.getElementById('app');
const reduit = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

const jeu = {
    nom: '',
    config: null,
    defauts: {},
    /** Déclaration du bot (`x-navinum.bot` du manifeste) : noms, niveaux, défaut, champ de la configuration. */
    bot: null,
    niveaux: [],
    joueur: null,
    memoire: { niveau: 1, record: 0 },
    partie: null, // { numero, vies, score }
    etat: null,
    /** Cerveaux des bots de la manche, par rang (null pour un humain). */
    cerveaux: [],
    /**
     * Partie en réseau (#335) : { partie (api.multijoueur), commencee, hote, manches (départ de chaque manche, heure
     * du serveur), fins (cause, annoncée par l'hôte), debut, emetteur, suiveurs, dernierEnnemis, attente }.
     */
    reseau: null,
    /** Écran hors jeu affiché (accueil, rejoindre, salon). */
    ecran: null,
    pause: false,
    /** Compte à rebours du quiz du cartel en attente d'une réponse (null sinon) : la pause l'arrête. */
    quiz: null,
    boucle: null,
    sons: new Sons(),
    commandes: null,
    plateau: null,
    vues: null,
};

// --- Petit outil de rendu : du DOM, jamais de HTML construit à partir de textes (configuration, joueur) ----------
function el(balise, attributs = {}, ...enfants) {
    const noeud = document.createElement(balise);
    for (const [nom, valeur] of Object.entries(attributs)) {
        if (nom.startsWith('on')) noeud.addEventListener(nom.slice(2), valeur);
        else if (valeur === true) noeud.setAttribute(nom, '');
        else if (valeur !== false && valeur != null) noeud.setAttribute(nom, valeur);
    }
    for (const enfant of enfants.flat()) {
        if (enfant != null && enfant !== false) noeud.append(enfant instanceof Node ? enfant : document.createTextNode(String(enfant)));
    }
    return noeud;
}

const nombre = (n) => Math.round(n).toLocaleString('fr-FR');

/** Le mineur du plateau (#319), en vignette décorative dans le titre des écrans (pose : repos ou inquiet). */
function mascotte(pose = 'repos') {
    return el('span', {
        class: `dv-mascotte dv-mascotte--${pose}`,
        'aria-hidden': 'true',
        style: `background-image: url("${new URL('graphismes/mineur.png', document.baseURI).href}")`,
    });
}

function afficher(...contenu) {
    app.className = 'nv-conteneur dv-page';
    app.replaceChildren(el('h1', { class: 'dv-titre' }, mascotte(), jeu.nom), ...contenu);
}

function erreurBloquante(e) {
    arreterBoucle();
    const { titre, message } = erreurs.decrire(e);
    afficher(el('p', { class: 'nv-alerte nv-alerte--erreur', role: 'alert' }, `${titre} : ${message}`));
}

// --- Mémoire du joueur : niveau à reprendre et record personnel (api.memoire, #176) -------------------------------
async function lireMemoire() {
    try {
        const memoire = await api.memoire.lire();
        jeu.memoire = {
            niveau: Number.isInteger(memoire?.niveau) && memoire.niveau >= 1 ? memoire.niveau : 1,
            record: Number.isFinite(memoire?.record) ? memoire.record : 0,
        };
    } catch (e) {
        console.warn('[jeu] mémoire du joueur indisponible :', e);
    }
}

async function ecrireMemoire(niveau) {
    jeu.memoire = { niveau, record: Math.max(jeu.memoire.record, jeu.partie?.score ?? 0) };
    try {
        await api.memoire.ecrire(jeu.memoire);
    } catch (e) {
        console.warn('[jeu] mémoire du joueur non enregistrée :', e);
    }
}

function evenement(type, donnees) {
    api.gamification.evenement(type, donnees).catch(() => null);
}

// --- Écrans hors jeu -------------------------------------------------------------------------------------------------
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
                jeu.joueur = await api.auth.connecter({ pseudo, memoriser: false });
                await lireMemoire();
                ecranAccueil();
            } catch (err) {
                erreurBloquante(err);
            }
        },
    },
    el('label', { class: 'nv-champ' }, el('span', {}, 'Votre nom'),
        el('input', { class: 'nv-saisie', name: 'pseudo', required: true, maxlength: '40', autocomplete: 'off' })),
    el('button', { class: 'nv-bouton nv-bouton--principal nv-bouton--large' }, 'Jouer'));
    afficher(regles(), formulaire);
    formulaire.querySelector('input').focus();
}

function regles() {
    return el('div', { class: 'nv-pile dv-regles' },
        el('p', {}, 'Tracez des lignes dans le voile pour découper le plateau : chaque zone fermée sans ennemi dévoile un morceau de l’image.'),
        el('ul', { class: 'nv-doux' },
            el('li', {}, 'Le mineur avance tant que la flèche est tenue ; pendant un tracé, il est vulnérable.'),
            el('li', {}, 'Rôdeurs (étoiles) : leur zone reste voilée et ils coupent les tracés ; si chaque côté en abrite un, la plus petite zone se dévoile et ses rôdeurs s’enfuient. Gardiens (carrés) : ils patrouillent sur les bords.'),
            el('li', {}, 'Ne restez pas immobile dans le voile : une mèche remonte votre tracé.'),
            el('li', {}, 'À plusieurs : toucher le tracé d’un autre mineur y allume une mèche ; refermez le vôtre avant qu’elle vous rattrape. Le plus de surface dévoilée gagne la manche.'),
            el('li', {}, 'Touchez ou entourez les bonus (ronds) pour les prendre ; les pièges (triangles) gênent un moment.')));
}

function ecranAccueil() {
    api.bandeau.score(null);
    api.bandeau.actions([]); // hors partie : pas de pause ni de son dans le bandeau
    const total = jeu.niveaux.length;
    const reprise = jeu.memoire.niveau > 1 && jeu.memoire.niveau <= total ? jeu.memoire.niveau : null;
    const boutons = reprise
        ? [
            el('button', { class: 'nv-bouton nv-bouton--principal nv-bouton--large', onclick: () => commencerPartie(reprise - 1) },
                `Reprendre au niveau ${reprise} : ${jeu.niveaux[reprise - 1].titre}`),
            el('button', { class: 'nv-bouton', onclick: () => commencerPartie(0) }, 'Recommencer au niveau 1'),
        ]
        : [el('button', { class: 'nv-bouton nv-bouton--principal nv-bouton--large', onclick: () => commencerPartie(0) }, 'Jouer')];
    afficher(
        el('section', { class: 'nv-panneau nv-pile' },
            el('p', {}, `Joueur : ${jeu.joueur?.pseudo ?? ''}`),
            el('p', {}, `Record personnel : ${nombre(jeu.memoire.record)} points`),
            el('p', { class: 'nv-doux' }, `${total} niveau${total > 1 ? 'x' : ''}, ${jeu.config.vies} vies au départ.`),
            el('p', { class: 'nv-doux' }, `Adversaire : un mineur animé par le jeu (bot, niveau ${niveauDuBot()}).`),
            ...boutons),
        regles());
    app.querySelector('button')?.focus();
}

/** Fin de partie : `terminee` = dernier niveau joué (sinon abandon) ; `rang` = classement au total des scores. */
function ecranFin({ terminee, rang = null }) {
    api.bandeau.actions([]);
    arreterBoucle();
    const { partie } = jeu;
    const nouveauRecord = partie.score > 0 && partie.score >= jeu.memoire.record;
    const titre = terminee
        ? (rang === 1 ? 'Tout est dévoilé, bravo : vous gagnez !' : `Tout est dévoilé : vous finissez ${rang}e`)
        : 'Partie abandonnée';
    const niveauReprise = jeu.memoire.niveau;
    const actions = enReseau() ? [el('button', { class: 'nv-bouton nv-bouton--principal', onclick: () => quitterLaPartie() }, 'Nouvelle partie')] : terminee
        ? [el('button', { class: 'nv-bouton nv-bouton--principal', onclick: () => commencerPartie(0) }, 'Rejouer depuis le niveau 1')]
        : [
            el('button', { class: 'nv-bouton nv-bouton--principal', onclick: () => commencerPartie(niveauReprise - 1) }, `Reprendre au niveau ${niveauReprise}`),
            el('button', { class: 'nv-bouton', onclick: () => commencerPartie(0) }, 'Recommencer au niveau 1'),
        ];
    if (jeu.config.modeBorne) {
        actions.push(el('button', {
            class: 'nv-bouton nv-bouton--discret',
            onclick: async () => {
                await api.auth.deconnecter().catch(() => null);
                window.location.reload();
            },
        }, 'Joueur suivant'));
    }
    // Classement final (#333) : somme des scores de chaque joueur
    const totaux = rangsAuTotal(partie.scores);
    const final = terminee
        ? el('ol', { class: 'dv-rangs' }, partie.noms.map((nom, k) => k).sort((a, b) => totaux[a] - totaux[b] || a - b).map((k) => el('li', {
            class: `dv-rang${k === MOI ? ' dv-rang--moi' : ''}`,
            style: `--dv-couleur: ${jeu.plateau.couleursJoueurs[k % jeu.plateau.couleursJoueurs.length]}`,
        },
        el('span', { class: 'dv-rang__numero dv-chiffre' }, totaux[k]),
        pastille(k),
        el('span', { class: 'dv-rang__nom' }, k === MOI ? `${partie.noms[k]} (vous)` : partie.noms[k],
            partie.bots[k] ? el('span', { class: 'dv-carte__bot' }, ' bot') : null),
        el('span', { class: 'dv-rang__points dv-chiffre' }, `${nombre(partie.scores[k])} pts`))))
        : null;
    afficher(el('section', { class: 'nv-panneau nv-pile' },
        el('h2', { class: terminee && rang === 1 ? 'nv-titre-succes' : '' }, titre),
        final,
        el('p', {}, `Score : ${nombre(partie.score)} points (niveau ${partie.numero + 1} sur ${jeu.niveaux.length})`),
        el('p', {}, nouveauRecord ? 'Nouveau record personnel !' : `Record personnel : ${nombre(jeu.memoire.record)} points`),
        el('div', { class: 'nv-rangee dv-actions' }, actions)));
    if (!terminee || rang !== 1) app.querySelector('.dv-mascotte')?.replaceWith(mascotte('inquiet'));
    app.querySelector('button')?.focus();
}

// --- Partie ----------------------------------------------------------------------------------------------------------
/**
 * Joueurs de la partie (#333) : nom et bot (étiquette carrée, marque « bot »). En attendant le réseau (#335), le
 * joueur de cette page (rang 0) affronte un bot (#334) : son nom est tiré parmi ceux du manifeste, sauf celui du joueur.
 */
function joueursDeLaPartie(pseudo) {
    const nom = pseudo || 'Vous';
    const libres = (jeu.bot?.noms ?? []).filter((n) => n.toLocaleLowerCase('fr') !== nom.toLocaleLowerCase('fr'));
    const nomBot = libres.length ? libres[Math.floor(Math.random() * libres.length)] : 'Bot';
    return [{ nom, bot: false }, { nom: nomBot, bot: true }];
}

/** Niveau du bot : champ de la configuration du placement (`niveauBot`), à défaut celui du manifeste, sinon facile. */
function niveauDuBot() {
    const declaration = jeu.bot ?? {};
    const niveaux = declaration.niveaux ?? ['facile', 'moyen', 'difficile'];
    const choisi = jeu.config[declaration.champ ?? 'niveauBot'];
    return niveaux.includes(choisi) ? choisi : (declaration.defaut ?? niveaux[0]);
}

function commencerPartie(numero) {
    const joueurs = joueursDeLaPartie(jeu.joueur?.pseudo);
    const noms = joueurs.map((j) => j.nom);
    MOI = 0;
    jeu.partie = {
        numero: Math.max(0, Math.min(numero, jeu.niveaux.length - 1)),
        noms,
        bots: joueurs.map((j) => j.bot),
        initiales: initiales(noms),
        scores: noms.map(() => 0),
        score: 0,
        bonnes: 0,
    };
    lancerNiveau();
}

async function chargerImage(adresse) {
    if (!adresse) return null;
    const image = new Image();
    image.decoding = 'async';
    image.src = new URL(adresse, document.baseURI).href;
    try {
        await image.decode();
        return image;
    } catch {
        console.warn('[jeu] image introuvable :', adresse);
        return null;
    }
}

/** Le plateau entier à l'écran, sous le bandeau Navinum (sinon le bord haut, où patrouillent les gardiens, est caché). */
function montrerPlateau() {
    const canvas = app.querySelector('canvas');
    const bandeau = document.querySelector('.nv-bandeau:not(.nv-bandeau--replie)');
    const haut = bandeau ? bandeau.getBoundingClientRect().bottom : 0;
    if (canvas && canvas.getBoundingClientRect().top < haut) {
        canvas.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    }
}

async function lancerNiveau() {
    const { partie } = jeu;
    const niveau = jeu.niveaux[partie.numero];
    afficher(el('p', { class: 'nv-doux' }, `Niveau ${partie.numero + 1} : chargement…`));
    const image = await chargerImage(imageDuNiveau(niveau));
    // Vies remises au départ de chaque manche ; scores cumulés
    const reseau = enReseau();
    // En réseau, la même graine partout : mêmes rôdeurs au départ sur tous les appareils
    const graine = reseau ? graineCommune(jeu.reseau.partie.etat().groupe, partie.numero) : Math.floor(Math.random() * 2 ** 31);
    jeu.etat = creerNiveau(niveau, { joueurs: partie.noms.length, vies: jeu.config.vies, scores: partie.scores, graine });
    // Un cerveau par bot animé par cette page, au niveau réglé dans l'admin (un changement à chaud vaut à la manche
    // suivante) ; en réseau, le serveur a choisi le bot et son niveau
    jeu.cerveaux = partie.bots.map((bot, k) => (bot && (!reseau || partie.pilotes[k])
        ? creerBot(reseau ? partie.niveaux[k] || niveauDuBot() : niveauDuBot(), Math.floor(Math.random() * 2 ** 31)) : null));
    if (reseau) preparerManche();
    jeu.pause = false;
    jeu.quiz = null;
    construireEcranJeu(niveau);
    api.bandeau.score(partie.score);
    montrerPlateau();
    jeu.plateau.preparer(jeu.etat, image);
    demarrerBoucle();
    jeu.commandes.actif = true;
}

/**
 * Carte d'un joueur dans le panneau (#333) : pastille à son initiale (ronde, carrée pour un bot), nom, « bot »,
 * pourcentage dévoilé et vies. La vôtre est soulignée de votre couleur.
 */
function carteJoueur(rang) {
    const { partie } = jeu;
    const bot = partie.bots[rang];
    const vues = {
        pourcentage: el('strong', { class: 'dv-chiffre' }),
        vies: el('span', { class: 'dv-vies' }),
    };
    vues.carte = el('li', {
        class: `dv-carte${rang === MOI ? ' dv-carte--moi' : ''}`,
        style: `--dv-couleur: ${jeu.plateau.couleursJoueurs[rang % jeu.plateau.couleursJoueurs.length]}`,
    },
    pastille(rang),
    el('span', { class: 'dv-carte__nom' }, rang === MOI ? `${partie.noms[rang]} (vous)` : partie.noms[rang],
        bot ? el('span', { class: 'dv-carte__bot' }, ' bot') : null),
    vues.pourcentage,
    vues.vies);
    return vues;
}

function construireEcranJeu(niveau) {
    const { partie } = jeu;
    const canvas = el('canvas', { class: 'dv-canvas', role: 'img', 'aria-label': `${niveau.texteAlternatif || niveau.titre}, en partie cachée par un voile` });
    jeu.plateau = new Plateau(canvas, {
        variables: api.theme.variables(), reduit, palette: jeu.config.palette, moi: MOI,
        joueurs: partie.noms.map((_, k) => ({ initiale: partie.initiales[k], bot: partie.bots[k] })),
    });
    const fleche = (direction, symbole, libelle) => {
        const bouton = el('button', { type: 'button', class: `dv-fleche dv-fleche--${direction}`, 'aria-label': libelle }, symbole);
        jeu.commandes.brancherBouton(bouton, direction);
        return bouton;
    };
    const v = {
        record: el('strong', { class: 'dv-chiffre' }),
        score: el('strong', { class: 'dv-chiffre' }),
        cartes: partie.noms.map((_, rang) => carteJoueur(rang)),
        pourcentage: el('strong', { class: 'dv-chiffre dv-grand' }),
        // Jauge commune empilée : une part par joueur, à sa couleur
        parts: partie.noms.map((_, rang) => el('span', { style: `--dv-couleur: ${jeu.plateau.couleursJoueurs[rang % jeu.plateau.couleursJoueurs.length]}` })),
        niveau: el('span'),
        temps: el('span', { class: 'dv-temps' }),
        effets: el('p', { class: 'nv-petit dv-effets' }),
        annonce: el('p', { class: 'dv-annonce', role: 'status' }),
        // Voile commun du thème (#253) : opaque, rien du plateau ni du quiz ne reste lisible pendant la pause
        pause: el('div', { class: 'nv-voile-pause', hidden: true },
            el('button', { type: 'button', class: 'nv-voile-pause__reprendre', 'aria-label': 'Reprendre la partie', onclick: () => basculerPause(false) }, '▶'),
            el('p', { class: 'nv-voile-pause__titre' }, 'Pause'),
            // En réseau, la manche continue pour les autres : seul votre mineur s'arrête (attention à la mèche)
            enReseau() ? el('p', { class: 'nv-petit' }, 'Les autres mineurs continuent : le vôtre reste immobile.') : null,
            el('button', { type: 'button', class: 'nv-bouton nv-bouton--discret dv-abandonner', onclick: () => abandonner() }, 'Abandonner')),
        cartel: el('div', { class: 'dv-voile-pause', hidden: true }),
        son: el('button', { type: 'button', class: 'nv-bouton nv-bouton--discret', 'aria-pressed': String(jeu.sons.actif), onclick: () => basculerSon() },
            jeu.sons.actif ? '🔊 Son' : '🔇 Son'),
    };
    jeu.vues = v;
    const marque = el('span', { class: 'dv-objectif', style: `left: ${niveau.objectif}%` });
    app.className = 'dv-jeu';
    // Teinte des pastilles et des cartes : le contour sombre du plateau (même lecture que sur le canvas)
    app.style.setProperty('--dv-sombre', jeu.plateau.couleurs.sombre);
    app.replaceChildren(
        el('div', { class: 'dv-plateau' }, canvas, v.cartel),
        v.pause,
        el('aside', { class: 'dv-panneau nv-panneau', 'aria-label': 'Tableau de bord' },
            el('h1', { class: 'dv-nom' }, jeu.nom),
            el('section', { class: 'dv-bloc dv-secondaire' }, el('h2', {}, 'Record personnel'), v.record),
            el('section', { class: 'dv-bloc dv-bloc--joueurs' }, el('h2', {}, 'Joueurs'),
                el('ul', { class: 'dv-cartes' }, v.cartes.map((c) => c.carte)),
                el('p', { class: 'dv-score' }, 'Votre score ', v.score)),
            el('section', { class: 'dv-bloc' }, el('h2', {}, 'Dévoilé'),
                v.pourcentage,
                el('div', { class: 'nv-jauge dv-jauge', role: 'presentation' }, el('span', { class: 'dv-parts' }, v.parts), marque),
                el('p', { class: 'nv-petit dv-secondaire' }, `Objectif ${niveau.objectif} %`),
                el('p', {}, v.niveau, ' ', v.temps)),
            v.effets,
            v.annonce,
            // Pause et son : dans le bandeau Navinum quand il est affiché (#212), sinon ici
            bandeauActif() ? null : el('div', { class: 'nv-rangee dv-outils' },
                el('button', { type: 'button', class: 'nv-bouton nv-bouton--discret', onclick: () => basculerPause() }, '⏸ Pause'), v.son),
            el('p', { class: 'nv-petit nv-doux dv-aide-clavier' }, 'Flèches du clavier : diriger · Échap : pause'),
            el('div', { class: 'dv-fleches', role: 'group', 'aria-label': 'Flèches de direction' },
                fleche('haut', '▲', 'Haut'), fleche('gauche', '◀', 'Gauche'), fleche('bas', '▼', 'Bas'), fleche('droite', '▶', 'Droite'))),
    );
    mettreAJourPanneau();
    actionsDuBandeau();
}

/** Le bandeau Navinum est-il affiché ? (sinon le jeu garde ses propres boutons pause et son) */
function bandeauActif() {
    return api.bandeau.actif();
}

/** Pause et son dans le bandeau Navinum (#212), commun à tous les jeux : le jeu garde la main sur leur effet. */
function actionsDuBandeau() {
    if (!bandeauActif()) return;
    api.bandeau.actions([
        { id: 'pause', icone: '⏸', libelle: 'Pause', actif: false, onClick: () => basculerPause() },
        { id: 'son', icone: jeu.sons.actif ? '🔊' : '🔇', libelle: jeu.sons.actif ? 'Couper le son' : 'Activer le son', actif: jeu.sons.actif, onClick: () => basculerSon() },
    ]);
}

function basculerSon() {
    const actif = jeu.sons.basculer();
    if (jeu.vues?.son) {
        jeu.vues.son.setAttribute('aria-pressed', String(actif));
        jeu.vues.son.textContent = actif ? '🔊 Son' : '🔇 Son';
    }
    if (bandeauActif()) api.bandeau.majAction('son', { actif, icone: actif ? '🔊' : '🔇', libelle: actif ? 'Couper le son' : 'Activer le son' });
}

const NOMS_EFFETS = { gel: 'Gel', pinceau: 'Pinceau', ralenti: 'Ralenti', brouillard: 'Brouillard' };
const ANNONCES_OBJETS = {
    gel: 'Gel : ennemis immobiles 5 s', vie: 'Une vie en plus !', bouclier: 'Bouclier : le prochain contact est sans danger',
    pinceau: 'Pinceau : mineur plus rapide 10 s', brouillard: 'Piège : brouillard', ralenti: 'Piège : mineur ralenti',
};

/** Rang du joueur de cette page dans la manche (0 seul avec son bot ; son rang dans le groupe en réseau). */
let MOI = 0;
/** Durée maximale d'un pas du moteur (s) : une image plus longue est découpée. */
const PAS_MAX = 1 / 60;
/** En réseau, un mineur distant qui rattrape son retard va plus vite : pas plus courts (jamais deux cases d'un coup). */
const PAS_MAX_RESEAU = 1 / 120;
const moi = () => jeu.etat.joueurs[MOI];

function mettreAJourPanneau() {
    const { etat, vues: v, partie } = jeu;
    if (!etat || !v) return;
    const j = moi();
    const pourcent = Math.floor(pourcentageDevoile(etat));
    v.record.textContent = `${nombre(Math.max(jeu.memoire.record, j.score))} pts`;
    v.score.textContent = nombre(j.score);
    etat.joueurs.forEach((joueur, rang) => {
        const carte = v.cartes[rang];
        if (!carte) return;
        carte.pourcentage.textContent = `${Math.floor(pourcentageDe(etat, joueur))} %`;
        carte.vies.textContent = joueur.elimine ? '✕' : '♥'.repeat(Math.max(0, joueur.vies));
        carte.vies.setAttribute('aria-label', joueur.elimine ? 'éliminé de la manche' : `${joueur.vies} vies`);
        carte.carte.classList.toggle('dv-carte--elimine', joueur.elimine);
        carte.carte.classList.toggle('dv-carte--touche', Boolean(joueur.contact));
    });
    v.pourcentage.textContent = `${pourcent} %`;
    partsDevoilees(etat).forEach(({ joueur, pourcentage }) => {
        if (v.parts[joueur]) v.parts[joueur].style.width = `${Math.min(100, pourcentage)}%`;
    });
    v.niveau.textContent = `Niveau ${partie.numero + 1} / ${jeu.niveaux.length}`;
    if (etat.tempsRestant !== null) {
        const s = Math.ceil(etat.tempsRestant);
        v.temps.textContent = `· ⏱ ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
        v.temps.classList.toggle('dv-temps--court', s <= 20);
    } else {
        v.temps.textContent = '';
    }
    const duree = (cle) => (cle === 'gel' ? etat.effets.gel : j.effets[cle]); // le gel vaut pour tous
    const effets = Object.entries(NOMS_EFFETS).filter(([cle]) => duree(cle) > 0).map(([cle, nom]) => `${nom} ${Math.ceil(duree(cle))} s`);
    if (j.effets.bouclier) effets.push('Bouclier');
    v.effets.textContent = effets.join(' · ');
}

function annoncer(texte) {
    if (jeu.vues) jeu.vues.annonce.textContent = texte;
}

// --- Boucle de jeu ---------------------------------------------------------------------------------------------------
function demarrerBoucle() {
    arreterBoucle();
    let precedent = performance.now();
    let total = 0;
    let fin = null;
    const image = (maintenant) => {
        const dt = Math.min(0.1, (maintenant - precedent) / 1000);
        precedent = maintenant;
        if (!jeu.pause) total += dt; // les animations du plateau s'arrêtent aussi en pause
        const { etat } = jeu;
        const r = enReseau() ? jeu.reseau : null;
        // En réseau, la manche part et finit à l'heure du serveur, pour tous ; la pause n'arrête que son propre mineur
        const avantDepart = r ? decompter(r) : false;
        if ((!jeu.pause || r) && !fin && !avantDepart) {
            // Image longue (appareil lent, onglet ralenti) : découpée en pas de 1/60 s au plus, pour que le moteur
            // n'avance jamais un mineur de plus d'une case d'un coup et que le bot décide à chaque case
            const nombrePas = Math.max(1, Math.ceil(dt / (r ? PAS_MAX_RESEAU : PAS_MAX) - 0.05)); // tolérance : une image de 60 Hz reste un pas
            for (let k = 0; k < nombrePas && !etat.fini; k += 1) {
                const directions = etat.joueurs.map((j) => {
                    if (j.rang === MOI) return jeu.pause ? null : jeu.commandes.direction();
                    if (j.distant) return directionDistante(j, dt / nombrePas);
                    const cerveau = jeu.cerveaux[j.rang];
                    return cerveau ? decider(cerveau, etat, j.rang, dt / nombrePas) : null;
                });
                for (const e of pas(etat, dt / nombrePas, directions)) traiter(e);
            }
            if (r) {
                emettre(r);
                finirSiAnnoncee(r);
            }
            if (etat.fini) {
                fin = { etat: etat.fini, depuis: 0 };
                jeu.commandes.actif = false;
                jeu.plateau.toutDevoiler();
                if (r) annoncerFinDeManche();
            }
            mettreAJourPanneau();
        }
        jeu.plateau.dessiner(etat, jeu.pause ? 0 : dt, total);
        if (fin) {
            fin.depuis += dt;
            if (fin.depuis >= (reduit ? 0.4 : 1.4)) {
                jeu.boucle = null;
                return niveauGagne(); // manche finie : cartel et quiz pour chacun, puis manche suivante pour tous
            }
        }
        jeu.boucle = requestAnimationFrame(image);
        return undefined;
    };
    jeu.boucle = requestAnimationFrame(image);
}

function arreterBoucle() {
    if (jeu.boucle) cancelAnimationFrame(jeu.boucle);
    jeu.boucle = null;
    if (jeu.commandes) jeu.commandes.actif = false;
}

function traiter(e) {
    const { plateau, etat, sons, partie } = jeu;
    const miens = e.joueur === undefined || e.joueur === MOI;
    if ((e.type === 'capture' && miens) || e.type === 'objectif') api.bandeau.score(moi().score); // score de la partie, animé dans le bandeau
    if (e.type === 'capture' && !miens) {
        plateau.capture(etat, e);
    } else if (e.type === 'capture') {
        plateau.capture(etat, e);
        sons.jouer('capture');
        if (e.fuites.length) {
            annoncer(`${e.fuites.length > 1 ? 'Les rôdeurs s’enfuient' : 'Le rôdeur s’enfuit'} dans l’autre zone ! +${nombre(e.points)} points, ${Math.floor(e.pourcentage)} %`);
        } else {
            annoncer(e.zone === 0
                ? 'Seul le tracé est dévoilé : fermez une zone pour dévoiler l’image.'
                : `Zone dévoilée : +${nombre(e.points)} points, ${Math.floor(e.pourcentage)} %${e.elimines.length ? ' (rôdeur éliminé !)' : ''}`);
        }
    } else if (e.type === 'vie-perdue') {
        plateau.viePerdue(etat);
        if (!miens) return;
        sons.jouer('vie');
        annoncer({
            meche: 'La mèche vous a rattrapé !', traqueur: 'Le traqueur vous a rattrapé !', gardien: 'Touché par un gardien !',
            contact: `La mèche allumée par ${partie.noms[e.par] ?? 'un autre mineur'} vous a rattrapé !`,
        }[e.cause] ?? 'Touché par un rôdeur !');
    } else if (e.type === 'contact' && e.joueur === MOI) {
        sons.jouer('piege');
        annoncer(`${partie.noms[e.par]} a touché votre tracé. Refermez-le avant que la mèche vous rattrape.`);
    } else if (e.type === 'contact' && e.par === MOI) {
        annoncer(`Vous avez touché le tracé de ${partie.noms[e.joueur]} : sa mèche est allumée.`);
    } else if (e.type === 'elimine') {
        if (miens) {
            sons.jouer('perdu');
            annoncer('Plus de vies : vous êtes éliminé de cette manche, votre surface compte toujours.');
        } else {
            annoncer(`${partie.noms[e.joueur]} est éliminé de la manche.`);
        }
    } else if (e.type === 'bouclier' && miens) {
        annoncer('Le bouclier vous a protégé.');
    } else if (e.type === 'objet' && miens) {
        sons.jouer(e.piege ? 'piege' : 'objet');
        annoncer(ANNONCES_OBJETS[e.objet]);
    } else if (e.type === 'fin') {
        sons.jouer(e.classement.find((c) => c.joueur === MOI)?.rang === 1 ? 'gagne' : 'perdu');
    }
}

/** Peut-on mettre en pause ? Pendant le niveau (avant sa fin), ou pendant le quiz du cartel tant qu'il n'est pas répondu. */
function pausable() {
    if (!jeu.etat || !jeu.vues) return false;
    return Boolean(jeu.quiz) || (!jeu.etat.fini && Boolean(jeu.boucle));
}

/**
 * Pause (#253) : arrête le plateau, ses animations et le compte à rebours du quiz ; voile opaque du thème avec ▶ au
 * centre. Rend vrai si l'état a changé (Échap n'est alors pas laissé au navigateur).
 */
function basculerPause(valeur = !jeu.pause) {
    if (valeur === jeu.pause || (valeur && !pausable())) return false;
    jeu.pause = valeur;
    if (jeu.quiz) jeu.quiz[valeur ? 'pause' : 'reprendre']();
    const voile = jeu.vues.pause;
    voile.hidden = !valeur;
    // Rien derrière le voile n'est atteignable au clavier (Tab) ni lisible par un lecteur d'écran
    for (const enfant of app.children) if (enfant !== voile) enfant.inert = valeur;
    voile.querySelector('.dv-abandonner').hidden = Boolean(jeu.quiz); // niveau déjà gagné : rien à abandonner
    if (bandeauActif()) api.bandeau.majAction('pause', { actif: valeur, icone: valeur ? '▶' : '⏸', libelle: valeur ? 'Reprendre' : 'Pause' });
    if (valeur) {
        jeu.focusAvantPause = document.activeElement;
        voile.querySelector('button').focus();
    } else {
        jeu.focusAvantPause?.focus?.();
        jeu.focusAvantPause = null;
    }
    return true;
}

// --- Fin de niveau, fin de partie ----------------------------------------------------------------------------------
/** Rang de chaque joueur au total des scores (ex aequo au même rang). */
function rangsAuTotal(scores) {
    return scores.map((score) => scores.filter((autre) => autre > score).length + 1);
}

function niveauGagne() {
    const { etat, partie } = jeu;
    const niveau = jeu.niveaux[partie.numero];
    const dernier = partie.numero >= jeu.niveaux.length - 1;
    const j = moi();
    const pointsNiveau = j.score - j.scoreDepart;
    const rang = classement(etat).find((c) => c.joueur === MOI).rang;
    partie.scores = etat.joueurs.map((joueur) => joueur.score);
    partie.score = j.score;
    evenement('niveau.termine', {
        niveau: partie.numero + 1,
        niveaux: jeu.niveaux.length,
        pourcentage: Math.floor(pourcentageDevoile(etat)),
        score: pointsNiveau,
        duree: Math.round(etat.temps),
        viesRestantes: Math.max(0, j.vies),
        viesPerdues: j.viesPerdues,
        rang,
        joueurs: etat.joueurs.length,
    });

    // Fin du niveau (après le quiz s'il y en a un) : mémoire, puis niveau suivant ou résultat
    const terminer = () => {
        // Mémoire : le prochain niveau à jouer (reprise même si la page est fermée), record personnel
        ecrireMemoire(dernier ? 1 : partie.numero + 2);
        if (dernier) {
            const rangFinal = rangsAuTotal(partie.scores)[MOI];
            // victoire : dernière manche gagnée (1er, ex aequo compris), décision du porteur ; rang : au total des scores
            evenement('partie.terminee', { niveauAtteint: partie.numero + 1, niveaux: jeu.niveaux.length, score: partie.score, victoire: rang === 1, rang: rangFinal, joueurs: partie.scores.length });
        }
    };
    const suivant = el('button', {
        class: 'nv-bouton nv-bouton--principal',
        onclick: () => {
            if (dernier) return ecranFin({ terminee: true, rang: rangsAuTotal(partie.scores)[MOI] });
            if (enReseau()) return attendreManche(partie.numero + 1); // la manche suivante part pour tous à la même heure
            partie.numero += 1;
            return lancerNiveau();
        },
    }, dernier ? 'Voir le résultat' : (enReseau() ? 'Manche suivante' : 'Niveau suivant'));
    // Le crédit de la photo (souvent le nom du lieu) n'apparaît qu'après la réponse
    const credit = niveau.credit ? el('p', { class: 'nv-petit nv-doux' }, niveau.credit) : null;

    const quiz = preparerQuiz(niveau);
    const cartel = jeu.vues.cartel;
    const voirCartel = () => {
        cartel.replaceChildren(el('article', { class: 'nv-panneau nv-pile dv-cartel' },
            el('p', { class: 'nv-petit nv-doux' }, `Manche ${partie.numero + 1} · ${rang}${rang === 1 ? 'er' : 'e'} sur ${etat.joueurs.length} · +${nombre(pointsNiveau)} points`),
            el('h2', {}, niveau.titre),
            niveau.legende ? el('p', { class: 'dv-legende' }, niveau.legende) : null,
            niveau.anecdote ? el('p', {}, niveau.anecdote) : null,
            quiz ? blocQuiz(quiz, () => { terminer(); return [credit, suivant]; }) : [credit, suivant]));
        if (!quiz) terminer();
        cartel.querySelector('button').focus();
    };
    // D'abord le classement de la manche, sur l'image dévoilée aux teintes des joueurs ; puis le cartel et son quiz
    cartel.replaceChildren(ecranClassement(etat, rang, voirCartel));
    cartel.hidden = false;
    cartel.querySelector('button').focus();
    // L'image reste visible derrière : on redessine une dernière fois, entièrement dévoilée
    jeu.plateau.dessiner(etat, 1, 0);
}

const CAUSES_FIN = { objectif: 'objectif atteint', temps: 'temps écoulé', dernier: 'un seul mineur en jeu' };

/**
 * Pastille d'un joueur (initiale dans sa couleur, carrée pour un bot), pour les listes hors du plateau.
 * @param {number} rang
 */
function pastille(rang) {
    const { partie, plateau } = jeu;
    return el('span', {
        class: `dv-pastille${partie.bots[rang] ? ' dv-pastille--bot' : ''}`,
        style: `--dv-couleur: ${plateau.couleursJoueurs[rang % plateau.couleursJoueurs.length]}`,
        'aria-hidden': 'true',
    }, partie.initiales[rang]);
}

/** Classement de fin de manche (#333) : rang, joueur, % dévoilé, vies perdues, points ; total cumulé ; « Voir le cartel ». */
function ecranClassement(etat, rang, voirCartel) {
    const { partie } = jeu;
    const lignes = classement(etat);
    const titre = rang === 1 ? (lignes.filter((c) => c.rang === 1).length > 1 ? 'Ex aequo en tête de la manche' : 'Vous gagnez la manche')
        : `Vous finissez ${rang}e de la manche`;
    const totaux = rangsAuTotal(partie.scores);
    return el('article', { class: 'nv-panneau nv-pile dv-cartel dv-classement', 'aria-labelledby': 'dv-classement-titre' },
        el('p', { class: 'nv-petit nv-doux' }, `Manche ${partie.numero + 1} / ${jeu.niveaux.length} · ${CAUSES_FIN[etat.fini] ?? 'terminée'}`),
        el('h2', { id: 'dv-classement-titre', class: rang === 1 ? 'nv-titre-succes' : '' }, titre),
        el('ol', { class: 'dv-rangs' }, lignes.map((c) => el('li', {
            class: `dv-rang${c.joueur === MOI ? ' dv-rang--moi' : ''}`,
            style: `--dv-couleur: ${jeu.plateau.couleursJoueurs[c.joueur % jeu.plateau.couleursJoueurs.length]}`,
        },
        el('span', { class: 'dv-rang__numero dv-chiffre' }, c.rang),
        pastille(c.joueur),
        el('span', { class: 'dv-rang__nom' }, c.joueur === MOI ? `${partie.noms[c.joueur]} (vous)` : partie.noms[c.joueur],
            partie.bots[c.joueur] ? el('span', { class: 'dv-carte__bot' }, ' bot') : null,
            el('span', { class: 'dv-rang__detail' }, `${Math.floor(c.pourcentage)} % dévoilés · ${c.viesPerdues} vie${c.viesPerdues > 1 ? 's' : ''} perdue${c.viesPerdues > 1 ? 's' : ''}${c.elimine ? ' · éliminé' : ''}`)),
        el('span', { class: 'dv-rang__points dv-chiffre' }, `+${nombre(c.points)} pts`)))),
        el('p', { class: 'nv-petit' }, `Total après ${partie.numero + 1} manche${partie.numero ? 's' : ''} : `,
            partie.noms.map((nom, k) => `${nom} ${nombre(partie.scores[k])}${totaux[k] === 1 ? ' (en tête)' : ''}`).join(' · ')),
        el('p', { class: 'nv-petit nv-doux' }, 'Le cartel de l’œuvre et sa question : chacun répond pour soi, les points s’ajoutent à son score.'),
        el('button', { class: 'nv-bouton nv-bouton--principal', onclick: voirCartel }, 'Voir le cartel'));
}

/**
 * Quiz du cartel : question, trois boutons, 30 secondes. Une bonne réponse augmente le score (animé dans le bandeau)
 * et envoie `quiz.repondu` (XP, médailles du manifeste, célébrées par le bandeau).
 * @param {{question: string, choix: string[], reponse: string}} quiz
 * @param {function(): Node[]} apres - éléments à afficher une fois la réponse donnée (crédit, bouton suivant)
 */
function blocQuiz(quiz, apres) {
    const { partie } = jeu;
    // Compte à rebours arrêté par la pause (#253) : jeu.quiz le temps que la question attend une réponse
    const chrono = creerChrono(DUREE_QUIZ, () => performance.now());
    const restant = chrono.restant;
    jeu.quiz = chrono;
    const jauge = el('span', { class: 'dv-quiz__jauge' });
    const secondes = el('span', { class: 'dv-quiz__secondes dv-chiffre' }, `${DUREE_QUIZ} s`);
    const resultat = el('div', { class: 'nv-pile dv-quiz__resultat', 'aria-live': 'polite' });
    let fini = false;
    const boutons = quiz.choix.map((choix) => el('button', {
        type: 'button',
        class: 'nv-bouton dv-quiz__choix',
        onclick: () => repondre(choix),
    }, choix));

    const minuteur = setInterval(() => {
        const r = restant();
        secondes.textContent = `${Math.ceil(r)} s`;
        jauge.style.width = `${(100 * r) / DUREE_QUIZ}%`;
        jauge.classList.toggle('dv-quiz__jauge--urgent', r <= 10);
        if (r <= 0) repondre(null);
    }, 200);

    function repondre(choix) {
        if (fini || jeu.pause) return;
        fini = true;
        jeu.quiz = null;
        clearInterval(minuteur);
        const r = restant();
        const juste = choix === quiz.reponse;
        const points = pointsQuiz(juste, r);
        boutons.forEach((b) => {
            b.disabled = true;
            if (b.textContent === quiz.reponse) b.classList.add('dv-quiz__choix--juste');
            else if (b.textContent === choix) b.classList.add('dv-quiz__choix--faux');
        });
        if (juste) {
            partie.bonnes += 1;
            partie.score += points;
            partie.scores[MOI] = partie.score;
            moi().score = partie.score;
            api.bandeau.score(partie.score);
            mettreAJourPanneau();
            jeu.sons.jouer('objet');
        }
        evenement('quiz.repondu', {
            niveau: partie.numero + 1, niveaux: jeu.niveaux.length, juste, points,
            secondes: Math.round(DUREE_QUIZ - r), bonnes: partie.bonnes,
        });
        resultat.replaceChildren(
            el('p', { class: `nv-alerte nv-alerte--${juste ? 'succes' : 'info'}` },
                juste ? `Bonne réponse ! +${nombre(points)} points.`
                    : `${choix === null ? 'Temps écoulé.' : 'Raté.'} La bonne réponse : ${quiz.reponse}.`),
            ...apres().filter(Boolean));
        resultat.querySelector('button')?.focus();
    }

    return el('section', { class: 'nv-pile dv-quiz', 'aria-label': 'Quiz' },
        el('div', { class: 'dv-quiz__entete' },
            el('h3', { class: 'dv-quiz__question' }, quiz.question),
            secondes),
        el('span', { class: 'dv-quiz__temps', role: 'presentation' }, jauge),
        el('div', { class: 'dv-quiz__choix-liste' }, ...boutons),
        resultat);
}

function partieAbandonnee() {
    const { partie } = jeu;
    partie.score = moi().score;
    evenement('partie.terminee', { niveauAtteint: partie.numero + 1, niveaux: jeu.niveaux.length, score: partie.score, victoire: false, rang: partie.noms.length, joueurs: partie.noms.length });
    // Reprise au tableau du niveau perdu, image entièrement recouverte (décision du porteur, q16)
    ecrireMemoire(partie.numero + 1);
    ecranFin({ terminee: false });
    if (enReseau()) jeu.reseau.partie.quitter().catch(() => null); // les autres continuent (son mineur reste, #335 partie 2)
}

function abandonner() {
    if (!jeu.etat) return;
    basculerPause(false);
    jeu.etat.fini = 'abandon';
    arreterBoucle();
    partieAbandonnee();
}

// --- Partie en réseau (#335, partie 1/2) -----------------------------------------------------------------------------
/** Plafond du jeu : six couleurs de joueurs (réglage `joueursMax` du placement, imposé par le serveur). */
const JOUEURS_MAX_JEU = 6;

/** Partie en réseau commencée (sinon : un joueur et son bot sur cet appareil, mode borne). */
function enReseau() {
    return Boolean(jeu.reseau?.commencee);
}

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

/** Au démarrage (hors borne) : la partie du groupe, retrouvée après un rechargement, sinon l'accueil. */
async function entrerEnReseau(manifest) {
    api.horloge.synchroniser?.()?.catch?.(() => null); // heure du serveur : départs et fins des manches
    const partie = api.multijoueur.partie({ interactif: manifest?.id });
    jeu.reseau = { partie, commencee: false, hote: false, manches: {}, fins: {} };
    partie.onChange((e) => surPartie(e));
    partie.onSignal((s) => surSignal(s));
    partie.onEtatPartage(({ etat }) => surEtatPartage(etat));
    if (await partie.reprendre().catch(() => null)) return undefined; // onChange montre la partie retrouvée
    return ecranAccueilReseau();
}

/** Accueil : créer une partie (au niveau à reprendre, ou au premier) ou en rejoindre une par son code. */
function ecranAccueilReseau(message = null) {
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
            el('p', { class: 'nv-doux' }, `De 1 à ${joueursMax()} joueurs, chacun sur son téléphone. Seul, vous affrontez un mineur animé par le jeu (bot, niveau ${niveauDuBot()}).`),
            ...boutons,
            el('button', { class: 'nv-bouton', onclick: () => ecranRejoindre() }, 'Rejoindre une partie')),
        regles());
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
function ecranSalon(e) {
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
    if (seul) lignes.push(ligne(1, `Un mineur bot, niveau ${niveauDuBot()}`, `Départ : ${placeDeDepart(1, 2)} · nommé au départ ; pas de bot dès qu’un deuxième joueur arrive`, true));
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

async function quitterLaPartie() {
    arreterBoucle();
    clearInterval(jeu.reseau?.attente);
    if (jeu.reseau) jeu.reseau.commencee = false;
    await jeu.reseau?.partie.quitter().catch(() => null);
    ecranAccueilReseau();
}

/** Changement d'état de la partie (serveur, temps réel) : salle d'attente, départ, présence (hôte). */
function surPartie(e) {
    const r = jeu.reseau;
    if (e.etape === 'lobby') return ecranSalon(e);
    if (e.etape === 'en_cours' && !r.commencee) {
        // Seul : le bot vient avec la réponse du serveur au départ (la librairie montre la partie partie avant elle)
        const seulSansBot = e.joueurs.filter((j) => !j.bot).length === 1 && !e.joueurs.some((j) => j.bot);
        if (!seulSansBot) return commencerPartieReseau(e);
        r.attenteBot ??= setTimeout(() => { if (!r.commencee) commencerPartieReseau(r.partie.etat()); }, 3000);
        return undefined;
    }
    if (e.etape === 'hors' && !r.commencee && ['salon', 'rejoindre'].includes(jeu.ecran)) {
        return ecranAccueilReseau(e.exclu ? 'Vous avez été retiré de la partie.' : null);
    }
    return majHote();
}

/** Départ de la partie : joueurs dans l'ordre du serveur (humains, puis le bot), même rang et couleur partout. */
async function commencerPartieReseau(e) {
    const r = jeu.reseau;
    clearTimeout(r.attenteBot);
    r.attenteBot = null;
    r.commencee = true;
    jeu.ecran = 'jeu';
    const noms = e.joueurs.map((j) => j.nom);
    MOI = Math.max(0, e.joueurs.findIndex((j) => j.moi));
    const depart = Math.max(1, Math.min(jeu.niveaux.length, Math.round(Number(e.options?.niveau)) || 1)) - 1;
    jeu.partie = {
        numero: depart,
        noms,
        bots: e.joueurs.map((j) => Boolean(j.bot)),
        pilotes: e.joueurs.map((j) => Boolean(j.bot && j.pilote)),
        niveaux: e.joueurs.map((j) => j.niveau ?? null),
        initiales: initiales(noms),
        scores: noms.map(() => 0),
        score: 0,
        bonnes: 0,
    };
    // Première manche : quelques secondes après le départ donné par le serveur ; les suivantes, dans l'état partagé
    r.manches = { [depart]: (Number.isFinite(e.debut) ? e.debut : api.horloge.maintenant()) + DECOMPTE };
    try {
        surEtatPartage((await r.partie.etatPartage.lire()).etat);
    } catch { /* état partagé illisible : la première manche */ }
    // Page rechargée en pleine partie : la dernière manche annoncée (reprise complète : #335 partie 2)
    jeu.partie.numero = Math.max(...Object.keys(r.manches).map(Number).filter((k) => k < jeu.niveaux.length));
    return lancerNiveau();
}

/** Prépare la manche en réseau : heure du départ, signaux, mineurs distants, hôte des ennemis. */
function preparerManche() {
    const r = jeu.reseau;
    const { etat, partie } = jeu;
    r.debut = r.manches[partie.numero] ?? api.horloge.maintenant();
    // Un peu au-dessus de l'intervalle du groupe : la librairie envoie tout de suite, rien n'est remplacé en attente
    r.emetteur = creerEmetteur((r.partie.intervalleSignaux || 250) + 15);
    r.suiveurs = partie.noms.map(() => creerSuiveur());
    r.dernierEnnemis = -Infinity;
    r.decompte = null;
    r.finAnnoncee = null;
    etat.joueurs.forEach((j, k) => { j.distant = k !== MOI && !partie.pilotes[k]; });
    r.hote = null;
    majHote();
}

/**
 * Hôte des ennemis : le premier joueur présent (`partie.arbitre()`), le même sur tous les appareils. S'il part, le
 * suivant le devient et simule les ennemis à partir du dernier état reçu.
 */
function majHote() {
    const r = jeu.reseau;
    if (!r?.commencee || !jeu.etat) return;
    // Présence encore incomplète, deux appareils peuvent se croire hôtes un instant : celui qui reçoit l'état des
    // ennemis d'un joueur de rang inférieur lui laisse la main un moment (`cede`)
    const hote = r.partie.arbitre() === r.partie.etat().moi && !(performance.now() < (r.cede ?? 0));
    if (hote === r.hote) return;
    const reprise = r.hote === false && hote;
    r.hote = hote;
    devenirHote(jeu.etat, hote);
    if (reprise) {
        console.info('[jeu] cet appareil devient l’hôte des ennemis');
        if (jeu.etat.fini) annoncerFinDeManche(); // l'ancien hôte n'avait pas annoncé la manche suivante
    }
}

/** Avant le départ commun de la manche : compte à rebours ; rend vrai tant que la manche n'a pas commencé. */
function decompter(r) {
    const maintenant = api.horloge.maintenant();
    const niveau = jeu.niveaux[jeu.partie.numero];
    jeu.etat.tempsRestant = tempsRestant(niveau.duree, r.debut, maintenant) ?? jeu.etat.tempsRestant;
    const reste = Math.ceil((r.debut - maintenant) / 1000);
    if (reste > 0) {
        if (reste !== r.decompte) annoncer(`Départ dans ${reste} s`);
        r.decompte = reste;
        return true;
    }
    if (r.decompte) {
        annoncer('C’est parti !');
        r.decompte = 0;
    }
    return false;
}

/** Direction d'un mineur distant à ce pas : il suit le chemin reçu (src/logique/reseau.js). */
function directionDistante(j, dt) {
    const s = jeu.reseau.suiveurs[j.rang];
    const suite = suivre(s, j.curseur, dt);
    if (suite.saut) {
        if (suite.bloque) console.debug(`[jeu] mineur ${j.rang} bloqué en ${j.curseur.x},${j.curseur.y}, replacé en ${suite.saut.x},${suite.saut.y}`);
        replacerDistant(jeu.etat, j, suite.saut, s.vies ?? j.vies);
        return null;
    }
    if (s.vies !== null) changerVies(j, s.vies);
    j.rattrapage = suite.rattrapage;
    return suite.direction;
}

/**
 * Après chaque image : signal du mineur (au plus un par intervalle), avec l'état des ennemis pour l'hôte. À la fin de
 * la manche, le dernier chemin part tout de suite (la capture qui finit la manche).
 */
function emettre(r) {
    majHote();
    const j = moi();
    noter(r.emetteur, j.curseur, jeu.pause ? null : jeu.commandes.direction(), j.vies);
    const maintenant = performance.now();
    const ennemis = r.hote && maintenant - r.dernierEnnemis >= INTERVALLE_ENNEMIS && !jeu.etat.fini;
    const donnees = aEnvoyer(r.emetteur, maintenant, ennemis ? { e: etatDesEnnemis(jeu.etat) } : {}, { forcer: Boolean(jeu.etat.fini) });
    if (!donnees) return;
    if (donnees.e) r.dernierEnnemis = maintenant;
    const signal = { m: jeu.partie.numero, ...donnees };
    // 512 octets au plus : l'état des ennemis attend le signal suivant plutôt que de faire perdre des points
    if (JSON.stringify(signal).length > 500) delete signal.e;
    try {
        r.partie.signaler(SIGNAL, signal);
    } catch (e) {
        console.warn('[jeu] signal non envoyé :', e);
    }
}

/** Fin annoncée par l'hôte : la manche finit ici une fois joués les chemins reçus (sa dernière capture comprise). */
function finirSiAnnoncee(r) {
    if (!r.finAnnoncee || jeu.etat.fini) return;
    if (!finPrete(r.suiveurs, r.finAnnoncee.depuis, performance.now())) return;
    for (const e of finir(jeu.etat, r.finAnnoncee.cause)) traiter(e);
    r.finAnnoncee = null;
}

/** Signal d'un autre joueur : son chemin ; l'état des ennemis s'il vient de l'hôte (pas pour l'hôte lui-même). */
function surSignal({ joueur, type, donnees, moi: deMoi, pilote, a }) {
    const r = jeu.reseau;
    if (deMoi || pilote || type !== SIGNAL || !r?.commencee || !jeu.etat || jeu.etat.fini || donnees?.m !== jeu.partie.numero) return;
    const rang = jeu.partie.noms.indexOf(joueur);
    if (rang < 0 || rang === MOI || !r.suiveurs?.[rang]) return;
    recevoir(r.suiveurs[rang], donnees);
    if (!donnees.e || (r.hote && rang > MOI)) return;
    if (r.hote) {
        r.cede = performance.now() + 2 * INTERVALLE_ENNEMIS + 1000;
        majHote();
    }
    appliquerEnnemis(jeu.etat, donnees.e, Number.isFinite(a) ? (api.horloge.maintenant() - a) / 1000 : 0);
}

/** État partagé : départ de chaque manche et fin annoncée par l'hôte. */
function surEtatPartage(etat) {
    const r = jeu.reseau;
    if (!r || !etat || typeof etat !== 'object') return;
    for (const [cle, debut] of Object.entries(etat.manches ?? {})) if (Number.isFinite(debut)) r.manches[cle] = debut;
    Object.assign(r.fins, etat.fins ?? {});
    // L'hôte a fini la manche (objectif, temps, dernier en jeu) : elle finit ici aussi, une fois joués les derniers
    // chemins reçus (finirSiAnnoncee, à chaque image)
    const cause = r.fins[jeu.partie?.numero];
    if (r.commencee && cause && jeu.etat && !jeu.etat.fini && !r.finAnnoncee) r.finAnnoncee = { cause, depuis: performance.now() };
}

/** L'hôte annonce la fin de la manche et l'heure de la suivante (après le classement, le cartel et son quiz). */
function annoncerFinDeManche() {
    const r = jeu.reseau;
    const numero = jeu.partie.numero;
    const cause = jeu.etat.fini;
    if (!r.hote || !cause || cause === 'abandon' || r.fins[numero]) return;
    const suivante = numero + 1 < jeu.niveaux.length ? numero + 1 : null;
    r.partie.etatPartage.modifier((p) => {
        const etat = p && typeof p === 'object' ? p : {};
        if (etat.fins?.[numero]) return etat;
        return {
            ...etat,
            fins: { ...etat.fins, [numero]: cause },
            manches: suivante === null ? etat.manches ?? {} : { ...etat.manches, [suivante]: api.horloge.maintenant() + PAUSE_ENTRE_MANCHES },
        };
    }).catch((e) => console.warn('[jeu] manche suivante non annoncée :', e));
}

/** Après le cartel : attendre le départ commun de la manche `numero` (déjà partie : on la rejoint en cours). */
function attendreManche(numero) {
    const r = jeu.reseau;
    jeu.partie.numero = numero;
    const texte = el('p', { class: 'dv-grand dv-chiffre', role: 'status' });
    jeu.vues.cartel.replaceChildren(el('article', { class: 'nv-panneau nv-pile dv-cartel' },
        el('h2', {}, `Manche ${numero + 1} / ${jeu.niveaux.length}`), texte,
        el('p', { class: 'nv-petit nv-doux' }, 'Tous les mineurs partent ensemble.')));
    const tic = () => {
        const debut = r.manches[numero];
        if (!Number.isFinite(debut)) {
            texte.textContent = 'En attente de l’hôte…';
            return;
        }
        // Chargée un peu avant le départ (image) ; le plateau affiche ensuite le compte à rebours
        const reste = debut - DECOMPTE - api.horloge.maintenant();
        if (reste > 0) {
            texte.textContent = `Départ dans ${Math.ceil((reste + DECOMPTE) / 1000)} s`;
            return;
        }
        clearInterval(r.attente);
        r.attente = null;
        lancerNiveau();
    };
    clearInterval(r.attente);
    r.attente = setInterval(tic, 250);
    tic();
}

// --- Démarrage ---------------------------------------------------------------------------------------------------
async function demarrer() {
    try {
        const { config, ctx, manifest, defaults, interactif } = await api.configuration.charger();
        jeu.defauts = defaults ?? {};
        jeu.bot = manifest?.configSchema?.['x-navinum']?.bot ?? null;
        appliquerConfiguration(config);
        // Nom affiché : libellé de l'interactif dans l'admin (lancement), sinon celui du manifeste
        jeu.nom = interactif.libelle; // nom saisi dans l'admin (lancé ou autonome), à défaut celui du manifeste
        document.title = jeu.nom ? `${jeu.nom} — Navinum` : document.title;
        ctx?.onConfigChange?.((nouvelle) => appliquerConfiguration({ ...jeu.defauts, ...nouvelle })); // pris en compte au prochain niveau
        if (config.bandeau !== false) api.bandeau.afficher();

        jeu.commandes = new Commandes({ onPause: () => basculerPause() });
        if (/[?&]debug\b/.test(window.location.search)) Object.assign(window, { devoilement: jeu }); // essais à plusieurs
        document.addEventListener('visibilitychange', () => {
            if (document.hidden) basculerPause(true);
        });
        window.addEventListener('resize', () => jeu.plateau?.dimensionner());

        if (config.modeBorne) return ecranPseudo(); // borne : un joueur et son bot, sur place
        jeu.joueur = await api.auth.exigerJoueur();
        await lireMemoire();
        return entrerEnReseau(manifest);
    } catch (e) {
        return erreurBloquante(e);
    }
}

function appliquerConfiguration(config) {
    jeu.config = { ...config, vies: Math.min(5, Math.max(1, Math.round(Number(config.vies) || 3))) };
    jeu.niveaux = normaliserNiveaux(config.niveaux);
}

demarrer();
