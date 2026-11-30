/*
 * Modèle d'interactif Navinum (#101) : le jeu « Énigmes », en JavaScript sans framework.
 *
 * Il montre tout ce dont un jeu a besoin, toujours par la librairie @navinum/api (SEUL accès à Navinum : aucun fetch,
 * EventSource ou localStorage direct, vérifié par la CI) :
 * - la configuration (réglée dans l'admin, sans les champs secrets) : api.configuration.charger() ;
 * - le joueur : connecté par le portail (api.auth.exigerJoueur), ou pseudo saisi sur place en mode borne ;
 * - le bandeau Navinum (pseudo, score, XP, médailles, notifications) : api.bandeau.afficher() ;
 * - une partie de groupe dont l'épreuve est vérifiée par le serveur (api.multijoueur.partie, partie.verifier) : les
 *   solutions ne quittent jamais le serveur, qui tient les scores, la fin et le gagnant ;
 * - un événement de fin de partie pour la gamification (XP, médailles), dont le serveur reprend le résultat.
 *
 * Pour démarrer un nouveau jeu : bin/nouvel-interactif <nom> "<Libellé>" (copie ce modèle avec un nouvel identifiant).
 */
import './styles.css';

const { NavinumAPI } = window;
const api = new NavinumAPI({
    debug: /[?&]debug\b/.test(window.location.search),
    mercureHub: window.APP_CONFIG?.MERCURE_PUBLIC_URL,
});
const { erreurs } = NavinumAPI;
api.onError((info) => console.warn(`[Énigmes] ${info.code} :`, info.message));

const app = document.getElementById('app');
const etatLocal = { nom: 'Énigmes', config: null, partie: null, pseudo: '', groupes: [], erreur: null, occupe: false, enigme: 0, retour: null, finEnvoyee: false };

// --- Petit outil de rendu : du DOM, jamais de HTML construit à partir de textes (joueurs, configuration) ----------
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

function afficher(...contenu) {
    app.replaceChildren(el('h1', {}, etatLocal.nom), ...contenu);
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
            });
        },
    },
    el('label', { class: 'nv-champ' }, el('span', {}, 'Votre nom'),
        el('input', { class: 'nv-saisie', name: 'pseudo', value: etatLocal.pseudo, required: true, maxlength: '40', readonly: !config.modeBorne && Boolean(etatLocal.pseudo) })),
    el('label', { class: 'nv-champ' }, el('span', {}, 'Groupe'),
        el('input', { class: 'nv-saisie', name: 'groupe', list: 'groupes', required: true, maxlength: '100', placeholder: 'Nom du groupe (choisi ou nouveau)' }),
        el('datalist', { id: 'groupes' }, etatLocal.groupes.map((g) => el('option', { value: g })))),
    alerte(),
    el('button', { class: 'nv-bouton nv-bouton--principal nv-bouton--large', disabled: etatLocal.occupe }, 'Rejoindre le groupe'));
    afficher(el('p', { class: 'nv-doux' }, 'Résolvez les énigmes avant les autres, ou tous ensemble.'), formulaire);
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
                // Épreuve : la liste des énigmes de la configuration ; le serveur vérifie chaque réponse
                onclick: () => agir(async () => {
                    await etatLocal.partie.demarrer(null, { epreuve: '/enigmes' });
                    api.gamification.evenement('enigmes.demarrees', { joueurs: etat.joueurs.length, groupe: etat.groupe }).catch(() => null);
                }),
            }, 'Lancer la partie')
            : el('p', { class: 'nv-doux' }, 'Le leader lance la partie…'),
        alerte(),
        el('button', { class: 'nv-bouton nv-bouton--discret', onclick: () => etatLocal.partie.quitter() }, 'Quitter le groupe')));
}

function ecranJeu(etat) {
    const total = etat.epreuve ? etat.epreuve.total : 0;
    const enigme = (etatLocal.config.enigmes || [])[etatLocal.enigme];
    if (!enigme || etatLocal.enigme >= total) {
        afficher(el('p', { class: 'nv-doux' }, 'Bravo, vous avez fini ! En attente des autres joueurs…'));
        return;
    }
    const formulaire = el('form', {
        class: 'nv-panneau nv-pile',
        onsubmit: (e) => {
            e.preventDefault();
            const reponse = String(new FormData(e.target).get('reponse') || '').trim();
            agir(async () => {
                const verdict = await etatLocal.partie.verifier(reponse, { element: etatLocal.enigme });
                // `revele` arrive quand l'énigme est réglée pour ce joueur : trouvée, ou essais épuisés
                etatLocal.retour = verdict.juste
                    ? { type: 'succes', texte: 'Bonne réponse !' }
                    : { type: 'erreur', texte: verdict.revele ? `Raté : la solution était « ${verdict.revele.solution} ».` : 'Ce n’est pas ça, réessayez.' };
                if (verdict.juste || verdict.revele || verdict.deja) {
                    etatLocal.enigme += 1;
                    if (etatLocal.enigme >= total) etatLocal.partie.terminer();
                }
            });
        },
    },
    el('p', { class: 'nv-doux' }, `Énigme ${etatLocal.enigme + 1} sur ${total}`),
    el('p', { class: 'en-question' }, enigme.question),
    el('label', { class: 'nv-champ' }, el('span', {}, 'Votre réponse'),
        el('input', { class: 'nv-saisie', name: 'reponse', required: true, autocomplete: 'off', maxlength: '100' })),
    etatLocal.retour ? el('p', { class: `nv-alerte nv-alerte--${etatLocal.retour.type}` }, etatLocal.retour.texte) : null,
    alerte(),
    el('button', { class: 'nv-bouton nv-bouton--principal', disabled: etatLocal.occupe }, 'Valider'));
    afficher(formulaire, el('p', { class: 'nv-doux' }, `Score : ${etat.score}`));
    formulaire.querySelector('input').focus();
}

function ecranFin(etat) {
    const classement = [...etat.joueurs].sort((a, b) => b.score - a.score);
    const titre = etat.epreuve?.mode === 'cooperatif'
        ? (etat.epreuve.resultat === 'gagne' ? 'Bravo, le groupe a tout résolu !' : 'Partie terminée : il restait des énigmes…')
        : (etat.victoire ? 'Vous avez gagné !' : (etat.gagnant ? `${etat.gagnant} gagne la partie` : 'Égalité !'));
    afficher(el('section', { class: 'nv-panneau nv-pile' },
        el('h2', { class: etat.victoire ? 'nv-titre-succes' : '' }, titre),
        el('ol', {}, classement.map((j) => el('li', {}, `${j.nom}${j.moi ? ' (vous)' : ''} : ${j.score}`))),
        el('button', { class: 'nv-bouton nv-bouton--principal', onclick: () => etatLocal.partie.quitter() }, 'Nouvelle partie')));
}

function rendre() {
    const { config, partie } = etatLocal;
    if (!config || !partie) return;
    const etat = partie.etat();
    if (etat.etape === 'hors') return ecranAccueil();
    if (etat.etape === 'lobby') return ecranLobby(etat);
    // Fin décidée par le serveur (tout résolu par chacun, ou chrono écoulé)
    if (etat.epreuve && etat.epreuve.fin !== null) return ecranFin(etat);
    return ecranJeu(etat);
}

// --- Démarrage ---------------------------------------------------------------------------------------------------
async function demarrer() {
    try {
        api.horloge.synchroniser(); // heure du serveur, pour un chrono commun
        const { config, manifest, interactif } = await api.configuration.charger();
        etatLocal.config = config;
        // Nom du jeu : celui saisi dans l'admin (lancé ou autonome), à défaut celui du manifeste ; jamais en dur
        etatLocal.nom = interactif.libelle || etatLocal.nom;
        document.title = `${etatLocal.nom} — Navinum`;
        etatLocal.partie = api.multijoueur.partie({ interactif: manifest?.id });
        etatLocal.partie.onChange((etat, avant) => {
            if (avant.etape !== etat.etape) { etatLocal.enigme = 0; etatLocal.retour = null; }
            // Fin de partie : événement envoyé une fois ; le serveur reprend score, total et victoire de la partie
            if (etat.epreuve?.fin != null && !etatLocal.finEnvoyee) {
                etatLocal.finEnvoyee = true;
                api.gamification.evenement('enigmes.terminees', { groupe: etat.groupe, joueur: etat.moi }).catch(() => null);
            }
            if (etat.etape === 'hors') etatLocal.finEnvoyee = false;
            rendre();
        });
        if (config.bandeau !== false) api.bandeau.afficher();
        if (!config.modeBorne) etatLocal.pseudo = (await api.auth.exigerJoueur()).pseudo;
        api.multijoueur.groupes.lister().then((liste) => { etatLocal.groupes = liste.map((g) => g.nom); rendre(); }).catch(() => {});
        rendre();
    } catch (e) {
        afficher(el('p', { class: 'nv-alerte nv-alerte--erreur', role: 'alert' }, erreurs.decrire(e).message));
    }
}

demarrer();
