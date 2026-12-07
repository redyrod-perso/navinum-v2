/*
 * Interactif Navinum créé à partir du modèle : le jeu « La malle à ranger », en JavaScript sans framework.
 *
 * Organisation à garder dans un nouveau jeu :
 * - src/logique/ : les règles du jeu, en fonctions pures (sans DOM ni librairie), testées par `npm test` (tests/) ;
 * - src/affichage/ : les outils d'affichage (DOM, annonces aux lecteurs d'écran) ;
 * - src/main.js (ce fichier) : les écrans et le lien avec Navinum.
 *
 * Il montre tout ce dont un jeu a besoin, toujours par la librairie @navinum/api (SEUL accès à Navinum : aucun fetch,
 * EventSource ou localStorage direct, vérifié par la CI) :
 * - la configuration (réglée dans l'admin, sans les champs secrets) : api.configuration.charger() ;
 * - le joueur : connecté par le portail (api.auth.exigerJoueur), ou pseudo saisi sur place en mode borne ;
 * - le bandeau Navinum (pseudo, score, XP, médailles) et ses actions du jeu : api.bandeau.afficher(), actions() ;
 * - la mémoire du joueur d'une partie à l'autre (dernier groupe, record) : api.memoire ;
 * - une partie de groupe dont l'épreuve est vérifiée par le serveur (api.multijoueur.partie, partie.verifier) : les
 *   solutions ne quittent jamais le serveur, qui tient les scores, la fin et le gagnant ;
 * - un événement de fin de partie pour la gamification (XP, médailles), dont le serveur reprend le résultat.
 *
 * Pour démarrer un nouveau jeu : bin/nouvel-interactif <nom> "<Libellé>" (copie ce modèle avec un nouvel identifiant).
 */
import './styles.css';
import { annoncer, el, remplacer } from './affichage/dom.js';
import { classement, ecranDe, memoireApresPartie, memoireDepart, suiteDuVerdict, titreDeFin } from './logique/questions.js';

const { NavinumAPI } = window;
const api = new NavinumAPI({
    debug: /[?&]debug\b/.test(window.location.search),
    mercureHub: window.APP_CONFIG?.MERCURE_PUBLIC_URL,
});
const { erreurs } = NavinumAPI;
const app = document.getElementById('app');
const etatLocal = {
    nom: document.title.split(' — ')[0], config: null, partie: null, pseudo: '', groupes: [], erreur: null, occupe: false,
    question: 0, retour: null, finEnvoyee: false, memoire: memoireDepart(null), recordBattu: false, regles: false,
    questionFocalisee: null,
};

api.onError((info) => console.warn(`[${etatLocal.nom}] ${info.code} :`, info.message));

function afficher(...contenu) {
    remplacer(app, el('h1', {}, etatLocal.nom), ...contenu);
}

function alerte() {
    return etatLocal.erreur ? el('p', { class: 'nv-alerte nv-alerte--erreur', role: 'alert' }, etatLocal.erreur) : null;
}

/** Exécute une action du joueur : bouton désactivé pendant l'appel, erreur affichée (messages de la librairie). */
async function agir(action) {
    etatLocal.erreur = null;
    etatLocal.occupe = true;
    rendre();
    try {
        await action();
    } catch (e) {
        etatLocal.erreur = erreurs.decrire(e).message;
    } finally {
        etatLocal.occupe = false;
        rendre();
    }
}

/** Mémoire du joueur : jamais bloquante (un échec n'empêche pas de jouer). */
function memoriser() {
    api.memoire.ecrire(etatLocal.memoire).catch(() => null);
}

// --- Actions du jeu dans le bandeau (règle du kit : les commandes générales vont dans le bandeau) -----------------
function basculerRegles() {
    etatLocal.regles = !etatLocal.regles;
    if (api.bandeau.actif()) {
        api.bandeau.majAction('regles', { actif: etatLocal.regles, libelle: etatLocal.regles ? 'Masquer les règles' : 'Afficher les règles' });
    }
    rendre();
}

function actionsDePartie(enPartie) {
    if (!api.bandeau.actif()) return;
    api.bandeau.actions(enPartie
        ? [{ id: 'regles', icone: '❔', libelle: 'Afficher les règles', actif: etatLocal.regles, onClick: basculerRegles }]
        : []);
}

function panneauRegles(etat) {
    if (!etatLocal.regles) return null;
    const cooperatif = etat.epreuve?.mode === 'cooperatif';
    return el('aside', { class: 'nv-panneau en-regles', 'aria-label': 'Règles' },
        el('p', {}, cooperatif
            ? 'Le groupe gagne si toutes les questions sont résolues avant la fin.'
            : 'Chaque bonne réponse rapporte des points : le meilleur score gagne.'),
        el('p', { class: 'nv-doux' }, 'Le serveur vérifie chaque réponse (les majuscules ne comptent pas).'));
}

// --- Écrans ------------------------------------------------------------------------------------------------------
function ecranAccueil() {
    const { config } = etatLocal;
    const formulaire = el('form', {
        class: 'nv-panneau nv-pile',
        onsubmit: (e) => {
            e.preventDefault();
            const donnees = new FormData(e.target);
            const pseudo = String(donnees.get('pseudo') || '').trim();
            const groupe = String(donnees.get('groupe') || '').trim();
            agir(async () => {
                // Borne : le joueur est créé sur place, rien n'est conservé sur l'appareil
                if (config.modeBorne) await api.auth.connecter({ pseudo, memoriser: false });
                await etatLocal.partie.rejoindre(groupe, pseudo);
                if (!config.modeBorne) { etatLocal.memoire.groupe = groupe; memoriser(); }
            });
        },
    },
    el('label', { class: 'nv-champ' }, el('span', {}, 'Votre nom'),
        el('input', { class: 'nv-saisie', name: 'pseudo', value: etatLocal.pseudo, required: true, maxlength: '40', readonly: !config.modeBorne && Boolean(etatLocal.pseudo) })),
    el('label', { class: 'nv-champ' }, el('span', {}, 'Groupe'),
        el('input', { class: 'nv-saisie', name: 'groupe', list: 'groupes', required: true, maxlength: '100', value: etatLocal.memoire.groupe, placeholder: 'Nom du groupe (choisi ou nouveau)' }),
        el('datalist', { id: 'groupes' }, etatLocal.groupes.map((g) => el('option', { value: g })))),
    alerte(),
    el('button', { class: 'nv-bouton nv-bouton--principal nv-bouton--large', disabled: etatLocal.occupe }, 'Rejoindre le groupe'));
    afficher(
        el('p', { class: 'nv-doux' }, 'Résolvez les questions avant les autres, ou tous ensemble.'),
        etatLocal.memoire.record > 0 ? el('p', { class: 'nv-doux' }, `Votre record : ${etatLocal.memoire.record}`) : null,
        formulaire,
    );
}

function ecranLobby(etat) {
    afficher(el('section', { class: 'nv-panneau nv-pile' },
        el('h2', {}, `Groupe « ${etat.groupe} »`),
        el('ul', { class: 'en-joueurs', 'aria-label': 'Joueurs du groupe' },
            etat.joueurs.map((j) => el('li', {}, `${j.leader ? '👑' : '👤'} ${j.nom}${j.moi ? ' (vous)' : ''}`))),
        etat.leader
            ? el('button', {
                class: 'nv-bouton nv-bouton--principal nv-bouton--large',
                disabled: etatLocal.occupe,
                // Épreuve : la liste des questions de la configuration ; le serveur vérifie chaque réponse
                onclick: () => agir(async () => {
                    await etatLocal.partie.demarrer(null, { epreuve: '/questions' });
                    api.gamification.evenement('rangement.demarrees', { joueurs: etat.joueurs.length, groupe: etat.groupe }).catch(() => null);
                }),
            }, 'Lancer la partie')
            : el('p', { class: 'nv-doux' }, 'Le leader lance la partie…'),
        alerte(),
        el('button', { class: 'nv-bouton nv-bouton--discret', onclick: () => etatLocal.partie.quitter() }, 'Quitter le groupe')));
}

function ecranJeu(etat) {
    const total = etat.epreuve ? etat.epreuve.total : 0;
    const question = (etatLocal.config.questions || [])[etatLocal.question];
    if (!question || etatLocal.question >= total) {
        afficher(el('p', { class: 'nv-doux', role: 'status' }, 'Bravo, vous avez fini ! En attente des autres joueurs…'));
        return;
    }
    const formulaire = el('form', {
        class: 'nv-panneau nv-pile en-reponse',
        onsubmit: (e) => {
            e.preventDefault();
            const reponse = String(new FormData(e.target).get('reponse') || '').trim();
            agir(async () => {
                const verdict = await etatLocal.partie.verifier(reponse, { element: etatLocal.question });
                const suite = suiteDuVerdict(verdict, { question: etatLocal.question, total });
                etatLocal.retour = suite.retour;
                etatLocal.question = suite.suivante;
                if (suite.terminer) etatLocal.partie.terminer();
                else annoncer(suite.retour.texte); // à la dernière question, c'est le titre de fin qui est annoncé
            });
        },
    },
    el('p', { class: 'nv-doux' }, `Question ${etatLocal.question + 1} sur ${total}`),
    el('p', { class: 'en-question' }, question.question),
    el('label', { class: 'nv-champ' }, el('span', {}, 'Votre réponse'),
        // data-cle : la saisie survit aux rendus de la même question, et repart vide à la question suivante
        el('input', { class: 'nv-saisie', name: 'reponse', 'data-cle': `reponse-${etatLocal.question}`, required: true, autocomplete: 'off', maxlength: '100' })),
    etatLocal.retour ? el('p', { class: `nv-alerte nv-alerte--${etatLocal.retour.type} en-retour`, role: 'status' }, etatLocal.retour.texte) : null,
    alerte(),
    el('button', { class: 'nv-bouton nv-bouton--principal', disabled: etatLocal.occupe }, 'Valider'));
    afficher(
        formulaire,
        // Sans bandeau (`bandeau: false`), le jeu affiche lui-même ses commandes générales
        api.bandeau.actif() ? null : el('button', { class: 'nv-bouton nv-bouton--discret', 'aria-pressed': String(etatLocal.regles), onclick: basculerRegles }, 'Règles'),
        panneauRegles(etat),
        el('p', { class: 'nv-doux' }, `Score : ${etat.score}`),
    );
    // Focus sur le champ à chaque NOUVELLE question seulement (jamais volé pendant que le joueur fait autre chose)
    if (etatLocal.questionFocalisee !== etatLocal.question) {
        etatLocal.questionFocalisee = etatLocal.question;
        formulaire.querySelector('input').focus();
    }
}

function ecranFin(etat) {
    const titre = titreDeFin(etat);
    afficher(el('section', { class: 'nv-panneau nv-pile' },
        el('h2', { class: etat.victoire ? 'nv-titre-succes' : '' }, titre),
        etatLocal.recordBattu ? el('p', { class: 'nv-alerte nv-alerte--succes', role: 'status' }, `Nouveau record : ${etatLocal.memoire.record} !`) : null,
        el('ol', {}, classement(etat.joueurs).map((j) => el('li', {}, `${j.nom}${j.moi ? ' (vous)' : ''} : ${j.score}`))),
        el('button', { class: 'nv-bouton nv-bouton--principal', onclick: () => etatLocal.partie.quitter() }, 'Nouvelle partie')));
}

function rendre() {
    const { config, partie } = etatLocal;
    if (!config || !partie) return;
    const etat = partie.etat();
    const ecrans = { accueil: ecranAccueil, lobby: ecranLobby, jeu: ecranJeu, fin: ecranFin };
    return ecrans[ecranDe(etat)](etat);
}

/** Changement d'état de la partie (le joueur, un autre joueur ou le serveur). */
function surChangement(etat, avant) {
    const ecran = ecranDe(etat);
    if (avant.etape !== etat.etape) {
        etatLocal.question = 0;
        etatLocal.retour = null;
        etatLocal.questionFocalisee = null;
        actionsDePartie(ecran === 'jeu');
    }
    // Fin de partie : une fois ; le serveur reprend score, total et victoire de la partie
    if (ecran === 'fin' && !etatLocal.finEnvoyee) {
        etatLocal.finEnvoyee = true;
        actionsDePartie(false);
        api.gamification.evenement('rangement.terminees', { groupe: etat.groupe, joueur: etat.moi }).catch(() => null);
        const apres = memoireApresPartie(etatLocal.memoire, etat.score);
        etatLocal.memoire = apres.memoire;
        etatLocal.recordBattu = apres.battu;
        if (!etatLocal.config.modeBorne) memoriser();
        annoncer(titreDeFin(etat));
    }
    if (ecran === 'accueil') { etatLocal.finEnvoyee = false; etatLocal.recordBattu = false; }
    rendre();
}

// --- Démarrage ---------------------------------------------------------------------------------------------------
async function demarrer() {
    try {
        api.horloge.synchroniser(); // heure du serveur, pour un chrono commun
        const { config, manifest, interactif } = await api.configuration.charger();
        etatLocal.config = config;
        // Nom du jeu : celui saisi dans l'admin (lancé ou autonome), à défaut celui du manifeste ; jamais en dur
        etatLocal.nom = interactif.libelle || manifest?.libelle || etatLocal.nom;
        document.title = `${etatLocal.nom} — Navinum`;
        etatLocal.partie = api.multijoueur.partie({ interactif: manifest?.id });
        etatLocal.partie.onChange(surChangement);
        if (config.bandeau !== false) api.bandeau.afficher();
        if (!config.modeBorne) {
            etatLocal.pseudo = (await api.auth.exigerJoueur()).pseudo;
            // Mémoire du joueur : dernier groupe et record (null au premier passage)
            etatLocal.memoire = memoireDepart(await api.memoire.lire().catch(() => null));
        }
        api.multijoueur.groupes.lister().then((liste) => { etatLocal.groupes = liste.map((g) => g.nom); rendre(); }).catch(() => {});
        rendre();
    } catch (e) {
        afficher(el('p', { class: 'nv-alerte nv-alerte--erreur', role: 'alert' }, erreurs.decrire(e).message));
    }
}

demarrer();
