/*
 * « Dévoilement » (#177) : jeu à plusieurs de capture de zones (#333). Chaque mineur trace des lignes dans le voile ;
 * chaque zone fermée sans ennemi dévoile un morceau de l'image du niveau et compte pour sa surface. Fin de manche
 * (objectif, temps, dernier en jeu) : l'image entière, le classement et son cartel.
 *
 * Navinum, uniquement par la librairie @navinum/api (aucun fetch ni stockage direct, vérifié par la CI) :
 * - configuration des niveaux réglée dans l'admin : api.configuration.charger() (mise à jour à chaud si lancé par un
 *   parcours) ; le nom affiché est le libellé de l'interactif (lancement), sinon celui du manifeste ;
 * - joueur : api.auth.exigerJoueur(), celui de l'écran du musée (api.auth.joueurDeBorne()), ou pseudo saisi en mode borne (rien n'est gardé sur l'appareil) ;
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
import { rappelerActivite, regardeLaManche } from './logique/activite.js';
import { creerChrono } from './logique/chrono.js';
import { classement, creerNiveau, pas, pourcentageDe, pourcentageDevoile } from './logique/moteur.js';
import { graineCommune } from './logique/reseau.js';
import { creerBot, decider } from './logique/bot.js';
import { initiales, partsDevoilees } from './logique/joueurs.js';
import { Plateau } from './affichage/plateau.js';
import { Commandes } from './affichage/commandes.js';
import { afficher, el, mascotte, nombre } from './affichage/dom.js';
import { focusCartel } from './affichage/focus.js';
import { MOI, api, app, erreurs, fixerMoi, jeu, moi, rappels, reduit } from './contexte.js';
import { panneauRejouer, quitterLaPartie } from './ecrans/salle.js';
import {
    annoncerFinDeManche, arreterAttentes, attendreManche, decompter, directionDistante, emettre, enAttenteInstantane, enReseau, entrerEnReseau, finirSiAnnoncee,
    noterEvenement, preparerManche, repriseALaMancheSuivante, totauxPrets,
} from './partie/reseau.js';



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
    return api.gamification.evenement(type, donnees).catch(() => null);
}

// --- Écrans hors jeu -------------------------------------------------------------------------------------------------
function ecranPseudo() {
    const formulaire = el('form', {
        class: 'nv-panneau nv-pile',
        onsubmit: async (e) => {
            e.preventDefault();
            const pseudo = String(new FormData(e.target).get('pseudo') || '').trim();
            if (!pseudo) return;
            try {
                await api.boutons.occuper(formulaire.querySelector('button'), async () => {
                    // Borne : joueur créé sur place, rien n'est conservé sur l'appareil
                    jeu.joueur = await api.auth.connecter({ pseudo, memoriser: false });
                    await lireMemoire();
                    ecranAccueil();
                }, { texte: 'Connexion…' });
            } catch (err) {
                erreurBloquante(err);
            }
        },
    },
    el('label', { class: 'nv-champ' }, el('span', {}, 'Ton nom'),
        el('input', { class: 'nv-saisie', name: 'pseudo', required: true, maxlength: '40', autocomplete: 'off' })),
    el('button', { class: 'nv-bouton nv-bouton--principal nv-bouton--large' }, 'Jouer'));
    afficher(regles(), formulaire);
    formulaire.querySelector('input').focus();
}

function regles() {
    return el('div', { class: 'nv-pile dv-regles' },
        el('p', {}, 'Trace des lignes dans le voile pour découper le plateau : chaque zone fermée sans ennemi dévoile un morceau de l’image.'),
        el('ul', { class: 'nv-doux' },
            el('li', {}, 'Le mineur avance tant que la flèche est tenue ; pendant un tracé, il est vulnérable.'),
            el('li', {}, 'Rôdeurs (étoiles) : leur zone reste voilée et ils coupent les tracés ; si chaque côté en abrite un, la plus petite zone se dévoile et ses rôdeurs s’enfuient. Gardiens (carrés) : ils patrouillent sur les bords.'),
            el('li', {}, 'Ne reste pas immobile dans le voile : une mèche remonte ton tracé.'),
            el('li', {}, 'À plusieurs : toucher le tracé d’un autre mineur y allume une mèche ; referme le tien avant qu’elle te rattrape. Le plus de surface dévoilée gagne la manche.'),
            el('li', {}, 'Touche ou entoure les bonus (ronds) pour les prendre ; les pièges (triangles) gênent un moment.')));
}

function ecranAccueil() {
    api.bandeau.score(null);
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
            el('p', { class: 'nv-doux' }, `Adversaire : un mineur animé par le jeu (robot, niveau ${niveauDuBot()}).`),
            ...boutons),
        regles());
    app.querySelector('button')?.focus();
}

/** Fin de partie : `terminee` = dernier niveau joué (sinon abandon) ; `rang` = classement au total des scores. */
function ecranFin({ terminee, rang = null }) {
    arreterBoucle();
    arreterAttentes();
    const { partie } = jeu;
    const nouveauRecord = partie.score > 0 && partie.score >= jeu.memoire.record;
    const titre = terminee
        ? (rang === 1 ? 'Tout est dévoilé, bravo : tu gagnes !' : `Tout est dévoilé : tu finis ${rang}e`)
        : 'Partie abandonnée';
    const niveauReprise = jeu.memoire.niveau;
    // En réseau, jouée seul (avec son bot) : rejouer avec d'autres (#503)
    const avecDautres = enReseau() && api.multijoueur.equipe.joueeSeul(jeu.reseau.partie.etat());
    const actions = enReseau() ? [el('button', { class: 'nv-bouton nv-bouton--principal', onclick: () => quitterLaPartie() }, 'Nouvelle partie')] : terminee
        ? [el('button', { class: 'nv-bouton nv-bouton--principal', onclick: () => commencerPartie(0) }, 'Rejouer depuis le niveau 1')]
        : [
            el('button', { class: 'nv-bouton nv-bouton--principal', onclick: () => commencerPartie(niveauReprise - 1) }, `Reprendre au niveau ${niveauReprise}`),
            el('button', { class: 'nv-bouton', onclick: () => commencerPartie(0) }, 'Recommencer au niveau 1'),
        ];
    if (jeu.joueurDuPoste) {
        actions.push(el('button', { class: 'nv-bouton', onclick: () => api.poste.terminer() }, 'Terminer'));
    } else if (jeu.config.modeBorne) {
        actions.push(el('button', {
            class: 'nv-bouton nv-bouton--discret',
            onclick: async () => {
                await api.auth.deconnecter().catch(() => null);
                jeu.joueur = null;
                jeu.memoire = { niveau: 1, record: 0 };
                ecranPseudo(); // sans recharger : sur un écran du musée (#5), le lancement reste celui de l'écran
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
        el('span', { class: 'dv-rang__nom' }, k === MOI ? `${partie.noms[k]} (toi)` : partie.noms[k],
            partie.bots[k] ? el('span', { class: 'dv-carte__bot' }, ' robot') : null),
        el('span', { class: 'dv-rang__points dv-chiffre' }, `${nombre(partie.scores[k])} pts`))))
        : null;
    afficher(el('section', { class: 'nv-panneau nv-pile' },
        el('h2', { class: terminee && rang === 1 ? 'nv-titre-succes' : '' }, titre),
        final,
        el('p', {}, `Score : ${nombre(partie.score)} points (niveau ${partie.numero + 1} sur ${jeu.niveaux.length})`),
        el('p', {}, nouveauRecord ? 'Nouveau record personnel !' : `Record personnel : ${nombre(jeu.memoire.record)} points`),
        avecDautres ? panneauRejouer() : el('div', { class: 'nv-rangee dv-actions' }, actions)));
    // Le jeu tient seul le score et la fin : la partie du serveur se ferme ici (plus de reprise), le panneau s'affiche
    if (avecDautres) jeu.reseau.partie.quitter().catch(() => null);
    if (!terminee || rang !== 1) app.querySelector('.dv-mascotte')?.replaceWith(mascotte('inquiet'));
    app.querySelector(avecDautres ? '[data-cle="seul"]' : 'button')?.focus({ preventScroll: avecDautres });
    // Le focus va au bouton : le résultat est dit aux lecteurs d'écran (zone de la page, l'écran de jeu n'est plus là)
    globalThis.NavinumAPI?.accessibilite?.annoncer(`${titre}. Score : ${nombre(partie.score)} points.`);
}

// --- Partie ----------------------------------------------------------------------------------------------------------
/**
 * Joueurs de la partie (#333) : nom et bot (étiquette carrée, marque « bot »). En attendant le réseau (#335), le
 * joueur de cette page (rang 0) affronte un bot (#334) : son nom est tiré parmi ceux du manifeste, sauf celui du joueur.
 */
function joueursDeLaPartie(pseudo) {
    const nom = pseudo || 'Toi';
    const libres = (jeu.bot?.noms ?? []).filter((n) => n.toLocaleLowerCase('fr') !== nom.toLocaleLowerCase('fr'));
    const nomBot = libres.length ? libres[Math.floor(Math.random() * libres.length)] : 'Robot';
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
    fixerMoi(0);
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

/** Le plateau entier à l'écran (sinon le bord haut, où patrouillent les gardiens, est caché). */
function montrerPlateau() {
    const canvas = app.querySelector('canvas');
    if (canvas && canvas.getBoundingClientRect().top < 0) {
        canvas.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    }
}

async function lancerNiveau() {
    const { partie } = jeu;
    const niveau = jeu.niveaux[partie.numero];
    afficher(el('p', { class: 'nv-doux' }, `Niveau ${partie.numero + 1} : chargement…`));
    const reseau = enReseau();
    const image = await chargerImage(imageDuNiveau(niveau));
    if (reseau && !enReseau()) return; // partie quittée ou fermée pendant le chargement (#609)
    // Vies remises au départ de chaque manche ; scores cumulés
    // En réseau, la même graine partout : mêmes rôdeurs au départ sur tous les appareils
    const graine = reseau ? graineCommune(jeu.reseau.partie.etat().groupe, partie.numero) : Math.floor(Math.random() * 2 ** 31);
    jeu.etat = creerNiveau(niveau, { joueurs: partie.noms.length, humains: partie.bots.filter((bot) => !bot).length, vies: jeu.config.vies, scores: partie.scores, graine });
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
 * pourcentage dévoilé et vies. La sienne est soulignée de sa couleur.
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
    el('span', { class: 'dv-carte__nom' }, partie.noms[rang],
        rang === MOI ? el('span', { class: 'dv-carte__vous' }, ' (toi)') : null,
        bot ? el('span', { class: 'dv-carte__bot' }, ' robot') : null),
    vues.pourcentage,
    vues.vies);
    return vues;
}

/** Icônes des boutons du jeu : du SVG constant (aucun texte de la configuration ni du joueur). */
const ICONES = {
    pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1"></rect><rect x="14" y="5" width="4" height="14" rx="1"></rect></svg>',
    son: '<svg viewBox="0 0 24 24" aria-hidden="true" class="dv-icone--trait"><path d="M4 9h4l5-4v14l-5-4H4z"></path><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"></path></svg>',
    muet: '<svg viewBox="0 0 24 24" aria-hidden="true" class="dv-icone--trait"><path d="M4 9h4l5-4v14l-5-4H4z"></path><path d="M17 9l4 6M21 9l-4 6"></path></svg>',
};

function boutonIcone(icone, attributs) {
    const bouton = el('button', { type: 'button', class: 'dv-bouton-icone', ...attributs });
    bouton.innerHTML = ICONES[icone];
    return bouton;
}

/**
 * Écran de jeu (#427, partie 2/4) : le plateau prend la place. Score façon arcade en haut, entre les coins Navinum
 * (api.arcade) ; progression sous le plateau ; joueurs et messages dans des places réservées (aucun saut de mise en
 * page) ; pause et son en bas à gauche ; joystick commun en bas à droite (api.commandes).
 */
function construireEcranJeu(niveau) {
    const { partie } = jeu;
    const canvas = el('canvas', { class: 'dv-canvas', role: 'img', 'aria-label': `${niveau.texteAlternatif || niveau.titre}, en partie cachée par un voile` });
    jeu.plateau = new Plateau(canvas, {
        variables: api.theme.variables(), reduit, palette: jeu.config.palette, moi: MOI,
        joueurs: partie.noms.map((_, k) => ({ initiale: partie.initiales[k], bot: partie.bots[k] })),
    });
    const v = {
        hud: el('div', { class: 'dv-hud' }),
        cartes: partie.noms.map((_, rang) => carteJoueur(rang)),
        pourcentage: el('strong', { class: 'dv-progression__valeur' }),
        // Jauge commune empilée : une part par joueur, à sa couleur
        parts: partie.noms.map((_, rang) => el('span', { style: `--dv-couleur: ${jeu.plateau.couleursJoueurs[rang % jeu.plateau.couleursJoueurs.length]}` })),
        niveau: el('span'),
        temps: el('span', { class: 'dv-temps' }),
        effets: el('p', { class: 'dv-effets' }),
        annonce: el('p', { class: 'dv-annonce', role: 'status' }),
        // Voile commun du thème (#253) : opaque, rien du plateau ni du quiz ne reste lisible pendant la pause
        pause: el('div', { class: 'nv-voile-pause', hidden: true },
            el('button', { type: 'button', class: 'nv-voile-pause__reprendre', 'aria-label': 'Reprendre la partie', onclick: () => basculerPause(false) }, '▶'),
            el('p', { class: 'nv-voile-pause__titre' }, 'Pause'),
            // En réseau, la manche continue pour les autres : seul mon mineur s'arrête (attention à la mèche)
            enReseau() ? el('p', { class: 'nv-petit' }, 'Les autres mineurs continuent : le tien reste immobile.') : null,
            el('button', { type: 'button', class: 'nv-bouton nv-bouton--discret dv-abandonner', onclick: () => abandonner() }, 'Abandonner')),
        cartel: el('div', { class: 'dv-voile-pause', hidden: true }),
        // Revenu en cours de manche sans pouvoir retrouver la grille (#394) : il attend la manche suivante
        reprise: el('div', { class: 'dv-voile-pause', hidden: true },
            el('div', { class: 'nv-panneau nv-pile dv-reprise', role: 'status' },
                el('h2', {}, 'Reprise à la manche suivante'),
                el('p', {}, 'La grille de cette manche n’a pas pu être retrouvée après le rechargement : ton mineur rejoint les autres à la manche suivante.'))),
        son: boutonIcone(jeu.sons.actif ? 'son' : 'muet', { 'aria-label': 'Son', 'aria-pressed': String(jeu.sons.actif), onclick: () => basculerSon() }),
        affiche: { score: null, vies: null },
    };
    jeu.vues = v;
    // Score façon arcade (api.arcade) : chiffres à largeur fixe, vies du joueur en cœurs
    jeu.hud = api.arcade.creer(v.hud, { vies: jeu.config.vies });
    const marque = el('span', { class: 'dv-objectif', style: `left: ${niveau.objectif}%` });
    app.className = 'dv-jeu';
    // Teinte des pastilles et des cartes : le contour sombre du plateau (même lecture que sur le canvas)
    app.style.setProperty('--dv-sombre', jeu.plateau.couleurs.sombre);
    app.replaceChildren(
        v.hud,
        el('div', { class: 'dv-plateau' }, canvas, v.cartel, v.reprise),
        el('div', { class: 'dv-progression' },
            el('div', { class: 'nv-jauge dv-jauge', role: 'presentation' }, el('span', { class: 'dv-parts' }, v.parts), marque),
            el('p', { class: 'dv-progression__texte' },
                el('span', {}, 'Dévoilé ', v.pourcentage, el('span', { class: 'dv-progression__objectif' }, ` / ${niveau.objectif} %`)),
                el('span', {}, v.niveau, v.temps))),
        el('aside', { class: 'dv-cote', 'aria-label': 'Joueurs' },
            el('h1', { class: 'dv-nom' }, jeu.nom),
            el('ul', { class: 'dv-cartes' }, v.cartes.map((c) => c.carte)),
            // Places réservées : les messages s'écrivent dans des lignes déjà en place
            el('div', { class: 'dv-messages' }, v.effets, v.annonce),
            el('p', { class: 'nv-petit nv-doux dv-aide-clavier' }, 'Flèches ou ZQSD : diriger · Échap : pause')),
        // Pause et son : dans le jeu (#427, plus dans les coins Navinum)
        el('div', { class: 'dv-actions-jeu' },
            boutonIcone('pause', { 'aria-label': 'Pause', onclick: () => basculerPause() }), v.son),
        v.pause,
    );
    mettreAJourPanneau();
}

function basculerSon() {
    const actif = jeu.sons.basculer();
    if (jeu.vues?.son) {
        jeu.vues.son.setAttribute('aria-pressed', String(actif));
        jeu.vues.son.innerHTML = ICONES[actif ? 'son' : 'muet'];
    }
}

const NOMS_EFFETS = { gel: 'Gel', pinceau: 'Pinceau', ralenti: 'Ralenti', brouillard: 'Brouillard' };
const ANNONCES_OBJETS = {
    gel: 'Gel : ennemis immobiles 5 s', vie: 'Une vie en plus !', bouclier: 'Bouclier : le prochain contact est sans danger',
    pinceau: 'Pinceau : mineur plus rapide 10 s', brouillard: 'Piège : brouillard', ralenti: 'Piège : mineur ralenti',
};


/** Durée maximale d'un pas du moteur (s) : une image plus longue est découpée. */
const PAS_MAX = 1 / 60;
/** En réseau, un mineur distant qui rattrape son retard va plus vite : pas plus courts (jamais deux cases d'un coup). */
const PAS_MAX_RESEAU = 1 / 120;

function mettreAJourPanneau() {
    const { etat, vues: v, partie } = jeu;
    if (!etat || !v) return;
    const j = moi();
    const pourcent = Math.floor(pourcentageDevoile(etat));
    // Jusqu'à la fin de la manche : le classement et le cartel passent devant
    v.reprise.hidden = !(enReseau() && repriseALaMancheSuivante() && !etat.fini);
    afficherScore(j.score);
    // Vies du joueur en cœurs (une vie gagnée au-delà du départ ajoute un cœur) ; seulement quand elles changent
    const vies = `${j.vies}/${Math.max(jeu.config.vies, j.vies)}`;
    if (vies !== v.affiche.vies) {
        v.affiche.vies = vies;
        jeu.hud.vies(j.vies, Math.max(jeu.config.vies, j.vies));
    }
    etat.joueurs.forEach((joueur, rang) => {
        const carte = v.cartes[rang];
        if (!carte) return;
        carte.pourcentage.textContent = `${Math.floor(pourcentageDe(etat, joueur))} %`;
        // Revenu sans grille (#394) : il n'a pas quitté la partie, il attend la manche suivante
        const attend = rang === MOI && !v.reprise.hidden;
        carte.vies.textContent = attend ? 'en attente' : joueur.parti ? 'parti' : joueur.elimine ? '✕' : '♥'.repeat(Math.max(0, joueur.vies));
        carte.vies.setAttribute('aria-label', attend ? 'attend la manche suivante' : joueur.parti ? 'a quitté la partie' : joueur.elimine ? 'éliminé de la manche' : `${joueur.vies} vies`);
        carte.carte.classList.toggle('dv-carte--elimine', joueur.elimine || joueur.parti);
        carte.carte.classList.toggle('dv-carte--touche', Boolean(joueur.contact));
    });
    v.pourcentage.textContent = `${pourcent} %`;
    partsDevoilees(etat).forEach(({ joueur, pourcentage }) => {
        if (v.parts[joueur]) v.parts[joueur].style.width = `${Math.min(100, pourcentage)}%`;
    });
    v.niveau.textContent = `Manche ${partie.numero + 1}/${jeu.niveaux.length}`;
    if (etat.tempsRestant !== null) {
        const s = Math.ceil(etat.tempsRestant);
        v.temps.textContent = ` · ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
        v.temps.setAttribute('aria-label', `temps restant ${Math.floor(s / 60)} min ${s % 60} s`);
        v.temps.classList.toggle('dv-temps--court', s <= 20);
    } else {
        v.temps.textContent = '';
    }
    const duree = (cle) => (cle === 'gel' ? etat.effets.gel : j.effets[cle]); // le gel vaut pour tous
    const effets = Object.entries(NOMS_EFFETS).filter(([cle]) => duree(cle) > 0).map(([cle, nom]) => `${nom} ${Math.ceil(duree(cle))} s`);
    if (j.effets.bouclier) effets.push('Bouclier');
    v.effets.textContent = effets.join(' · ');
}

/** Score façon arcade : seulement quand il change (sinon le défilement repartirait à chaque image). */
function afficherScore(score) {
    const v = jeu.vues;
    if (!v || !jeu.hud || score === v.affiche.score) return;
    v.affiche.score = score;
    jeu.hud.score(score);
}

function annoncer(texte) {
    if (jeu.vues) jeu.vues.annonce.textContent = texte;
}

// --- Boucle de jeu ---------------------------------------------------------------------------------------------------
/** Écran du musée (#638) : pas de « Toujours là ? » devant un joueur éliminé qui regarde la fin de la manche. */
const activite = rappelerActivite(() => api.poste.signalerActivite());

function demarrerBoucle() {
    arreterBoucle();
    let aJoue = false; // une direction tenue pendant cette manche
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
                    // Revenu en cours de manche : immobile jusqu'à l'instantané de la grille
                    if (j.rang === MOI) {
                        const direction = jeu.pause || (r && enAttenteInstantane()) ? null : jeu.commandes.direction();
                        if (direction) aJoue = true;
                        return direction;
                    }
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
        activite(regardeLaManche({ elimine: moi().elimine, fini: etat.fini, pause: jeu.pause, aJoue }), maintenant);
        jeu.plateau.dessiner(etat, jeu.pause ? 0 : dt, total);
        if (fin) {
            if (r && !r.finEnvoyee) emettre(r); // réseau lent (#609) : dernier signal retenu par le précédent
            fin.depuis += dt;
            // En réseau, le classement attend les derniers totaux de chacun (3,5 s au plus)
            if (fin.depuis >= (reduit ? 0.4 : 1.4) && (!r || totauxPrets(fin.depuis))) {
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
    if (enReseau()) noterEvenement(e); // ses captures et ses contacts, annoncés aux autres
    const miens = e.joueur === undefined || e.joueur === MOI;
    if ((e.type === 'capture' && miens) || e.type === 'objectif') api.bandeau.score(moi().score); // retenu par Navinum ; le jeu l'affiche (mettreAJourPanneau)
    if (e.type === 'capture' && !miens) {
        plateau.capture(etat, e);
    } else if (e.type === 'capture') {
        plateau.capture(etat, e);
        sons.jouer('capture');
        if (e.fuites.length) {
            annoncer(`${e.fuites.length > 1 ? 'Les rôdeurs s’enfuient' : 'Le rôdeur s’enfuit'} dans l’autre zone ! +${nombre(e.points)} points, ${Math.floor(e.pourcentage)} %`);
        } else {
            annoncer(e.zone === 0
                ? 'Seul le tracé est dévoilé : ferme une zone pour dévoiler l’image.'
                : `Zone dévoilée : +${nombre(e.points)} points, ${Math.floor(e.pourcentage)} %${e.elimines.length ? ' (rôdeur éliminé !)' : ''}`);
        }
    } else if (e.type === 'vie-perdue') {
        plateau.viePerdue(etat);
        if (!miens) return;
        sons.jouer('vie');
        annoncer({
            meche: 'La mèche t’a rattrapé !', traqueur: 'Le traqueur t’a rattrapé !', gardien: 'Touché par un gardien !',
            contact: `La mèche allumée par ${partie.noms[e.par] ?? 'un autre mineur'} t’a rattrapé !`,
        }[e.cause] ?? 'Touché par un rôdeur !');
    } else if (e.type === 'contact' && e.joueur === MOI) {
        sons.jouer('piege');
        annoncer(`${partie.noms[e.par]} a touché ton tracé. Referme-le avant que la mèche te rattrape.`);
    } else if (e.type === 'toucher-distant' && e.par === MOI) {
        // En réseau : son appareil allume la mèche (et l'annonce) ; elle apparaît ici un instant après
        annoncer(`Tu as touché le tracé de ${partie.noms[e.joueur]} : sa mèche s’allume.`);
    } else if (e.type === 'contact' && e.par === MOI) {
        annoncer(`Tu as touché le tracé de ${partie.noms[e.joueur]} : sa mèche est allumée.`);
    } else if (e.type === 'elimine') {
        if (miens) {
            sons.jouer('perdu');
            annoncer('Plus de vies : la manche s’arrête pour toi, ta surface compte toujours.');
        } else {
            annoncer(`${partie.noms[e.joueur]} est éliminé de la manche.`);
        }
    } else if (e.type === 'bouclier' && miens) {
        annoncer('Le bouclier t’a protégé.');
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
    jeu.commandes.masquerJoystick(valeur || !jeu.commandes.actif);
    // Rien derrière le voile n'est atteignable au clavier (Tab) ni lisible par un lecteur d'écran
    for (const enfant of app.children) if (enfant !== voile) enfant.inert = valeur;
    voile.querySelector('.dv-abandonner').hidden = Boolean(jeu.quiz); // niveau déjà gagné : rien à abandonner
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
            el('h2', { tabindex: '-1' }, niveau.titre),
            niveau.legende ? el('p', { class: 'dv-legende' }, niveau.legende) : null,
            niveau.anecdote ? el('p', {}, niveau.anecdote) : null,
            quiz ? blocQuiz(quiz, () => { terminer(); return [credit, suivant]; }) : [credit, suivant]));
        if (!quiz) terminer();
        focusCartel(cartel, Boolean(quiz));
        annoncer(`Cartel : ${niveau.titre}`);
    };
    // D'abord le classement de la manche, sur l'image dévoilée aux teintes des joueurs ; puis le cartel et son quiz
    cartel.replaceChildren(ecranClassement(etat, rang, voirCartel));
    cartel.hidden = false;
    cartel.querySelector('button').focus();
    // Le focus va au bouton « Voir le cartel » : le résultat de la manche est annoncé (#454)
    annoncer(`${cartel.querySelector('h2').textContent}. +${nombre(pointsNiveau)} points.`);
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
    const titre = rang === 1 ? (lignes.filter((c) => c.rang === 1).length > 1 ? 'Ex aequo en tête de la manche' : 'Tu gagnes la manche')
        : `Tu finis ${rang}e de la manche`;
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
        el('span', { class: 'dv-rang__nom' }, c.joueur === MOI ? `${partie.noms[c.joueur]} (toi)` : partie.noms[c.joueur],
            partie.bots[c.joueur] ? el('span', { class: 'dv-carte__bot' }, ' robot') : null,
            el('span', { class: 'dv-rang__detail' }, `${Math.floor(c.pourcentage)} % dévoilés · ${c.viesPerdues} vie${c.viesPerdues > 1 ? 's' : ''} perdue${c.viesPerdues > 1 ? 's' : ''}${c.elimine ? ' · éliminé' : ''}`)),
        el('span', { class: 'dv-rang__points dv-chiffre' }, `+${nombre(c.points)} pts`)))),
        el('p', { class: 'nv-petit' }, `Total après ${partie.numero + 1} manche${partie.numero ? 's' : ''} : `,
            partie.noms.map((nom, k) => `${nom} ${nombre(partie.scores[k])}${totaux[k] === 1 ? ' (en tête)' : ''}`).join(' · ')),
        el('p', { class: 'nv-petit nv-doux' }, 'Le cartel de l’œuvre et sa question : chacun répond pour soi, les points s’ajoutent à son score.'),
        el('button', { class: 'nv-bouton nv-bouton--principal', onclick: voirCartel }, 'Voir le cartel'));
}

/**
 * Quiz du cartel : question, trois boutons, 30 secondes. Une bonne réponse augmente le score (score arcade du jeu)
 * et envoie `quiz.repondu` (XP, médailles du manifeste, célébrées par les coins Navinum).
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
            afficherScore(partie.score);
            mettreAJourPanneau();
            jeu.sons.jouer('objet');
        }
        evenement('quiz.repondu', {
            niveau: partie.numero + 1, niveaux: jeu.niveaux.length, juste, points,
            secondes: Math.round(DUREE_QUIZ - r), bonnes: partie.bonnes,
        });
        resultat.replaceChildren(
            el('p', { class: `nv-alerte nv-alerte--${juste ? 'succes' : 'erreur'} dv-quiz__verdict` },
                ...(juste ? [`Bonne réponse ! +${nombre(points)} points.`]
                    : [`${choix === null ? 'Temps écoulé.' : 'Raté.'} La bonne réponse : `, el('strong', {}, quiz.reponse), '.'])),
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

function enregistrerAbandon() {
    const { partie } = jeu;
    partie.score = moi().score;
    return Promise.all([
        evenement('partie.terminee', { niveauAtteint: partie.numero + 1, niveaux: jeu.niveaux.length, score: partie.score, victoire: false, rang: partie.noms.length, joueurs: partie.noms.length }),
        // Reprise au tableau du niveau perdu, image entièrement recouverte (décision du porteur, q16)
        ecrireMemoire(partie.numero + 1),
    ]);
}

function partieAbandonnee() {
    enregistrerAbandon();
    ecranFin({ terminee: false });
    if (enReseau()) jeu.reseau.partie.quitter().catch(() => null); // les autres continuent : son mineur disparaît, sa surface reste
}

function abandonner() {
    if (!jeu.etat) return;
    basculerPause(false);
    jeu.etat.fini = 'abandon';
    arreterBoucle();
    partieAbandonnee();
}

/** Écran du musée (#5) : le joueur s'en va en pleine manche, la page va être quittée. */
function fermerPourLePoste({ motif }) {
    if (!jeu.etat || jeu.etat.fini) return null;
    jeu.etat.fini = 'abandon';
    arreterBoucle();
    return motif === 'autre_ecran' ? null : enregistrerAbandon(); // autre écran : sa session n'est plus ici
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
        if (config.bandeau !== false) api.bandeau.afficher({ entete: true });

        jeu.commandes = new Commandes(api, { onPause: () => basculerPause() });
        if (/[?&]debug\b/.test(window.location.search)) Object.assign(window, { devoilement: jeu }); // essais à plusieurs
        document.addEventListener('visibilitychange', () => {
            if (document.hidden) basculerPause(true);
        });
        window.addEventListener('resize', () => jeu.plateau?.dimensionner());

        api.poste.surFermeture(fermerPourLePoste);
        jeu.joueur = await api.auth.joueurDeBorne(); // écran du musée (#5) ; null ailleurs
        jeu.joueurDuPoste = Boolean(jeu.joueur);
        if (config.modeBorne && !jeu.joueur) return ecranPseudo(); // borne : un joueur et son bot, sur place
        jeu.joueur ??= await api.auth.exigerJoueur();
        await lireMemoire();
        if (config.modeBorne) return ecranAccueil();
        return entrerEnReseau(manifest);
    } catch (e) {
        return erreurBloquante(e);
    }
}

function appliquerConfiguration(config) {
    jeu.config = { ...config, vies: Math.min(5, Math.max(1, Math.round(Number(config.vies) || 3))) };
    jeu.niveaux = normaliserNiveaux(config.niveaux);
}

Object.assign(rappels, { lancerNiveau, annoncer, traiter, arreterBoucle, regles, niveauDuBot });
demarrer();
