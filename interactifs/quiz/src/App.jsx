import React, { useState, useEffect, useMemo, useRef } from 'react';
import { epreuveDuTheme, libelleTheme, normaliserConfig, questionsDuTheme, surtitreCartel, themesProposes } from './logique/config.js';
import {
    DELAI_RENVOI, SECONDES_URGENCE, aDesGains, anecdoteRevelee, annonceQuestion, annonceVerdict, apresVerdict, bonneReponseRevelee, detailXp,
    classement, compteurArcade, delaiSuivante, dureeQuestion, etatReponse, initiale, joueursAffiches, lettreReponse, minuteurActif,
    minuteurUrgent, partRestante, questionDeReprise, rangDe, reponseDeLaTouche, cleReponse, secondesAvant, suiteEchec, tempsDeReponse, tempsRestant, unitePoints, verdictAffiche, xpGagnes,
} from './logique/partie.js';
import { repereQuestion, repereReponse } from './logique/reperes.js';

// Client Navinum : SEUL point d'accès du quiz à Navinum (API, temps réel Mercure, identification).
// Aucun fetch / EventSource / localStorage direct dans un interactif (vérifié par la CI).
const api = new NavinumAPI({
    // Journal détaillé en local uniquement (ou avec ?debug dans l'URL)
    debug: ['localhost', '127.0.0.1'].includes(window.location.hostname) || /[?&]debug\b/.test(window.location.search),
    // Hub Mercure : celui du site par défaut ; config.js peut en indiquer un autre
    mercureHub: window.APP_CONFIG?.MERCURE_PUBLIC_URL
});

// Module d'erreurs de la librairie : code stable, titre, message, action conseillée (aucun affichage)
const { erreurs } = NavinumAPI;

// Couche React de la librairie : l'état d'une partie multijoueur suit le module (aucun design)
const { usePartie } = NavinumAPI.creerHooksReact(React);

// Toutes les erreurs d'API sont journalisées au même endroit
api.onError(info => console.warn(`[Quiz] Erreur API ${info.code} :`, info.message));

/**
 * Borne partagée : connecte le joueur saisi sur place (mode invité, rien de conservé sur l'appareil). La librairie
 * rattache elle-même la partie lancée par Navinum. Jamais bloquant : la partie continue sans identification.
 * Hors borne, le joueur vient du portail (api.auth.exigerJoueur, au chargement).
 */
async function identifyPlayer(pseudo, modeBorne = false) {
    try {
        // Borne partagée : rien n'est conservé sur l'appareil, le joueur est déconnecté en fin de partie
        const joueur = await api.auth.connecter({ pseudo, memoriser: !modeBorne });
        console.log('[Quiz] Joueur identifié :', joueur.pseudo, joueur.id, joueur.rattache ? '(partie rattachée)' : '');
        return joueur;
    } catch (err) {
        console.warn('[Quiz] Identification impossible, la partie continue sans :', erreurs.decrire(err).message);
        return null;
    }
}

/** Écrans communs d'entrée en partie (#426) de la librairie, montés dans un élément de la page. */
function VueEntree({ entree }) {
    const ref = useRef(null);
    useEffect(() => entree.afficher(ref.current), [entree]);
    return <div ref={ref} />;
}

/** Panneau « Rejouer avec d'autres » (#499) de la librairie, dans l'écran de fin d'une partie jouée seul (#503). */
function PanneauRejouer({ partie, seul }) {
    const ref = useRef(null);
    const action = useRef(seul);
    action.current = seul;
    useEffect(() => {
        const panneau = api.multijoueur.rejouerAvecDautres({ partie, element: ref.current, seul: () => action.current() });
        return () => panneau.detruire();
    }, [partie]);
    return <div ref={ref} />;
}

/** « Retour » du choix : la salle d'attente à plusieurs ; seul, les autres jeux (l'entrée du quiz sur une borne). */
function retourDuChoix(entree, partie, seul, fermer) {
    if (!seul) return { retour: 'Retour', onRetour: () => fermer() };
    const sortie = entree.sortie();
    return { retour: sortie ?? 'Retour', onRetour: () => (sortie ? entree.versPortail() : partie.quitter()) };
}

/** Choix du thème au lancement (créateur) : remplace la salle d'attente le temps du choix. */
function ChoixTheme({ themes, onLancer, onRetour, retour }) {
    const [choisi, setChoisi] = useState(themes[0]?.id ?? null);
    const titre = useRef(null);
    useEffect(() => { titre.current?.focus(); }, []);
    return (
        <div className="quiz-container quiz-lancement">
            <h1 ref={titre} tabIndex={-1}>Choisis un thème</h1>
            <div className="theme-selection" role="group" aria-label="Thèmes">
                {themes.map(theme => (
                    <button type="button" key={theme.id} className="theme-button nv-bouton" aria-pressed={choisi === theme.id} onClick={() => setChoisi(theme.id)}>
                        {theme.libelle}
                    </button>
                ))}
            </div>
            <div className="quiz-lancement__actions">
                <button type="button" className="nv-bouton" onClick={onRetour}>{retour}</button>
                <button type="button" className="nv-bouton nv-bouton--principal" disabled={!choisi} onClick={() => onLancer(choisi)}>Lancer la partie</button>
            </div>
        </div>
    );
}

/** Bandeau d'erreur : présentation propre au quiz d'une erreur décrite par NavinumAPI.erreurs. */
function BandeauErreur({ info, onClose, onRetry }) {
    if (!info) return null;
    return (
        <div className="erreur-bandeau nv-alerte nv-alerte--erreur" role="alert">
            <button type="button" className="erreur-fermer nv-bouton nv-bouton--discret" onClick={onClose} aria-label="Fermer le message">×</button>
            <strong>{info.titre}</strong>
            <span>{info.message}</span>
            {info.reessayable && onRetry && (
                <div className="erreur-actions">
                    <button type="button" className="nv-bouton" onClick={onRetry}>↻ Réessayer</button>
                </div>
            )}
        </div>
    );
}

/**
 * Temps de la question (#427, partie 3/4) : une barre fine sous le score, qui se vide avec le temps et rougit dans les
 * dernières secondes. Sa place est réservée même sans limite de temps. Lue comme un minuteur, sans annonce à chaque
 * seconde ; sans animation avec prefers-reduced-motion (styles.css).
 */
function BarreTemps({ restant, total, arretee }) {
    if (!(total > 0)) return <div className="quiz-temps" aria-hidden="true" />;
    const secondes = Math.max(0, restant);
    return (
        <div
            className={`quiz-temps${minuteurUrgent(restant) && !arretee ? ' quiz-temps--urgent' : ''}${arretee ? ' quiz-temps--arretee' : ''}`}
            role="timer"
            aria-live="off"
            aria-label={`${secondes} secondes restantes`}
            style={{ '--quiz-part': partRestante(restant, total) }}
        >
            <span />
        </div>
    );
}

/** Compteur façon arcade (classes nv-arcade du thème) : score, question et, à plusieurs, rang. */
function CompteurArcade({ compteur }) {
    const bloc = (libelle, valeur) => (
        <span className="nv-arcade__score">
            <span className="nv-arcade__libelle">{libelle}</span>
            <span className="nv-arcade__chiffres">{valeur}</span>
        </span>
    );
    return (
        <p className="nv-arcade quiz-arcade" role="img" aria-label={compteur.libelle}>
            {bloc('Score', compteur.score)}
            {bloc('Question', compteur.question)}
            {compteur.rang && bloc('Rang', compteur.rang)}
        </p>
    );
}

/** Couronne du premier du podium. */
const Couronne = () => (
    <svg className="podium__couronne" viewBox="0 0 34 26" role="img" aria-label="Couronne du vainqueur">
        <path d="M3 22h28L28 6l-7 7-4-10-4 10-7-7z" />
    </svg>
);

/** Médaille du cartel des gains. */
const IconeMedaille = () => (
    <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="9" r="6" /><path d="M8.5 14l-1.5 8 5-3 5 3-1.5-8" /></svg>
);

/**
 * Annonce aux lecteurs d'écran : `accessibilite.annoncer()` de la librairie (#454), zone `#annonce` de la page
 * (aria-live poli), vidée puis remplie pour qu'un même texte soit relu.
 */
function annoncer(texte) {
    globalThis.NavinumAPI?.accessibilite?.annoncer(texte);
}

// Manifeste de l'interactif : son configSchema porte les valeurs par défaut
const MANIFEST_URL = new URL('navinum.json', document.baseURI).href; // à côté de la page, où que soit l'interactif

// Jeton de lancement Navinum (?nv=) - null en mode autonome / développement
const LAUNCH_TOKEN = NavinumAPI.getLaunchToken();

// Contexte de lancement (résultat de api.launch()), null en mode autonome

// Valeurs par défaut du configSchema (pour fusionner les mises à jour Mercure)
let manifestDefaults = {};
// Identifiant de l'interactif (manifeste) : désigne la configuration (et les bonnes réponses) au serveur en mode autonome
let interactifId = null;

/**
 * Envoie un événement à Navinum (module gamification) : rend les gains (XP, médailles) ou null en mode
 * autonome. Jamais bloquant : une erreur n'interrompt pas le jeu.
 */
function track(type, payload = {}) {
    return api.gamification.evenement(type, payload);
}

/**
 * Charge la configuration du quiz (api.configuration, #97) :
 * - avec ?nv= : configuration du lancement (manifeste ⊕ interactif ⊕ parcours)
 * - sans jeton (mode autonome) : configuration de l'interactif réglée dans Navinum, à défaut celle du manifeste
 */
async function loadQuizConfig() {
    const { config, ctx, defaults, source, manifest } = await api.configuration.charger({ manifeste: MANIFEST_URL, jeton: LAUNCH_TOKEN });
    manifestDefaults = defaults;
    interactifId = manifest?.id || ctx?.interactif?.id || null;
    console.info('[Quiz] Configuration :', source);
    return { config: normaliserConfig(config), ctx };
}

function QuizApp() {
    const [config, setConfig] = useState(null);
    const [configError, setConfigError] = useState(null);
    const [timeLeft, setTimeLeft] = useState(0);
    // Minuteur de passage à la question suivante
    const gameRef = useRef({ nextTimeout: null });
    // Heure (de l'appareil, ms) où la question en cours se termine : le temps affiché en vient, même si la page a dormi
    const finRef = useRef(0);
    const lancerMinuteur = (secondes) => {
        finRef.current = Date.now() + secondes * 1000;
        setTimeLeft(secondes);
    };
    // Configuration reçue via Mercure, appliquée hors partie uniquement
    const [pendingConfig, setPendingConfig] = useState(null);
    const [configNotice, setConfigNotice] = useState(false);
    // Config courante accessible depuis les callbacks longue durée (SSE)
    const configRef = useRef(null);
    configRef.current = config;

    // Partie multijoueur (module de la librairie) : groupe, lobby, leader, démarrage, scores, gagnant, départs.
    // Le quiz ne garde que l'affichage et ses questions : les questions du thème sont l'épreuve de la partie, vérifiée
    // par le serveur (réponses, score, fin et gagnant).
    const partieRef = useRef(null);
    if (!partieRef.current) {
        partieRef.current = api.multijoueur.partie({
            interactif: () => interactifId || undefined
        });
    }
    const partie = partieRef.current;
    const etat = usePartie(partie);
    const stage = { hors: 'home', lobby: 'lobby', en_cours: 'playing', terminee: 'finished' }[etat.etape];
    /** La partie qui vient de finir a-t-elle été jouée seul (#503) ? null hors de l'écran de fin. */
    const finieSeul = useRef(null);
    if (stage !== 'finished') finieSeul.current = null;
    const sessionId = etat.groupe || '';
    const players = joueursAffiches(etat);
    const scores = Object.fromEntries(players.map(j => [j.name, j.score]));
    const winner = etat.gagnant;
    // Secondes par question : fixées par le serveur au démarrage de la partie (#586)
    const duree = dureeQuestion(etat.epreuve, config);

    const [themes, setThemes] = useState([]);
    const [selectedTheme, setSelectedTheme] = useState(null);
    const [playerName, setPlayerName] = useState('');
    // Borne : nom saisi et validé (joueur connecté sur place) avant les écrans communs d'entrée en partie
    const [borneConnecte, setBorneConnecte] = useState(false);
    // Joueur en place sur l'écran du musée, venu du portail (#5) : jamais déconnecté par le jeu
    const joueurDuPoste = useRef(false);
    // Choix du thème au lancement (créateur, s'il y a plusieurs thèmes) : promesse rendue à « Lancer la partie »
    const [lancement, setLancement] = useState(null);
    const [ecranEntree, setEcranEntree] = useState(null);
    const [questions, setQuestions] = useState([]);
    const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
    const [selectedAnswer, setSelectedAnswer] = useState(null);
    // Bonne réponse de la question en cours, donnée par le serveur une fois la question répondue (#149)
    const [bonneReponse, setBonneReponse] = useState(null);
    // Verdict du serveur (null tant qu'il n'est pas arrivé) et anecdote révélée avec lui (#234, partie 2)
    const [verdictJuste, setVerdictJuste] = useState(null);
    const [anecdote, setAnecdote] = useState(null);
    // Secondes avant la question suivante (après le verdict) et durée totale de cette attente (ms)
    const [suivanteDans, setSuivanteDans] = useState(0);
    const [delaiEnCours, setDelaiEnCours] = useState(0);
    // Lancé depuis un parcours (jeton) : le retour mène au parcours, sinon au portail
    const [showResult, setShowResult] = useState(false);
    const [notification, setNotification] = useState(null);
    // Erreur affichée (décrite par NavinumAPI.erreurs) et action « Réessayer » associée
    const [erreur, setErreur] = useState(null);
    const retryRef = useRef(null);
    const [busy, setBusy] = useState(false);
    // Gains de la partie (XP, médailles), renvoyés par Navinum à la fin
    const [gains, setGains] = useState(null);
    // Fini avant les autres (#609) : victoire et bonus d'équipe connus à la fin de la partie, comptés par le serveur
    const [gainsEnAttente, setGainsEnAttente] = useState(false);
    const resultatRef = useRef(null);
    /**
     * Résultat de la partie, envoyé une fois, dès que le serveur a la dernière réponse : le joueur qui ferme la page juste
     * après reçoit quand même ses gains.
     */
    const envoyerResultat = () => {
        if (resultatRef.current) return;
        const envoi = {};
        resultatRef.current = envoi;
        // Borne : le joueur suivant ne doit pas jouer sous ce nom
        const liberer = () => { if (configRef.current && configRef.current.modeBorne && !joueurDuPoste.current) api.auth.deconnecter(); };
        api.gamification.resultat(partie, 'quiz.completed', (e) => ({
            theme: e.variante,
            score: e.score,
            total: e.epreuve ? e.epreuve.total : null,
            gagnant: e.gagnant,
            victoire: e.victoire,
            joueurs: e.joueurs.length,
            duree: e.debut ? Math.round(api.horloge.ecoule(e.debut) / 1000) : null,
            // Le serveur reprend score, total et victoire de cette session (règle scoreSession)
            joueur: e.moi
        }), {
            surAttente: () => {
                if (resultatRef.current === envoi) setGainsEnAttente(true);
                liberer();
            }
        }).then(recus => {
            if (resultatRef.current !== envoi) return; // le joueur est déjà passé à autre chose
            setGainsEnAttente(Boolean(recus && recus.enAttente));
            setGains(recus);
            liberer();
        });
    };

    const afficherErreur = (err, retry = null) => {
        retryRef.current = retry;
        setErreur(erreurs.decrire(err));
    };
    const fermerErreur = () => {
        retryRef.current = null;
        setErreur(null);
    };
    const bandeauErreur = (
        <BandeauErreur
            info={erreur}
            onClose={fermerErreur}
            onRetry={retryRef.current ? () => { const retry = retryRef.current; fermerErreur(); retry(); } : null}
        />
    );

    // Charger la configuration (jeton Navinum ou défauts du manifeste) et les thèmes
    // Horloge commune (#95) : durée de la partie mesurée sur l'heure du serveur
    useEffect(() => { api.horloge.synchroniser(); }, []);

    useEffect(() => {
        let unsubscribeConfig = () => {};
        let cancelled = false;
        loadQuizConfig()
            .then(async ({ config, ctx }) => {
                const surPlace = await api.auth.joueurDeBorne(); // null ailleurs que sur un écran du musée
                if (cancelled) return;
                joueurDuPoste.current = Boolean(surPlace);
                if (surPlace && config.modeBorne) {
                    setPlayerName(surPlace.pseudo);
                    setBorneConnecte(true);
                }
                console.log(ctx ? '[Quiz] Lancé par Navinum :' : '[Quiz] Mode autonome : configuration de l’interactif (Navinum, à défaut navinum.json)', ctx ? ctx.interactif : '');
                // Hors borne, le joueur est celui du portail Navinum : repris sur l'appareil, sinon le portail
                // demande la connexion puis ramène ici (#89). Sur une borne, le pseudo se saisit sur place.
                if (!config.modeBorne) {
                    api.auth.exigerJoueur().then(async joueur => {
                        // Page rechargée en pleine partie (#505) : le joueur reprend sa place, sa question et son score
                        // (comme les autres jeux, #276), avant les écrans d'entrée en partie (`etat.reprise`)
                        await partie.reprendre().catch(e => {
                            console.warn('[Quiz] Reprise de la partie impossible :', erreurs.decrire(e).message);
                        });
                        if (!cancelled) setPlayerName(joueur.pseudo);
                    }).catch(e => {
                        // Joueur impossible à remettre (ouvert sans le portail, #173) : message au lieu d'une boucle
                        if (!cancelled) setConfigError(erreurs.decrire(e));
                    });
                }
                // Bandeau Navinum (#150) : joueur, score, XP, médailles et notifications du groupe
                if (config.bandeau) api.bandeau.afficher({ entete: true });
                if (config.themes.length === 0) {
                    setConfigError(erreurs.decrire(erreurs.creer('VALIDATION', 'Aucun thème configuré pour ce quiz.')));
                    return;
                }
                setThemes(themesProposes(config));
                setConfig(config);

                // Mises à jour de configuration en direct (no-op si ctx.mercure est null)
                if (ctx) {
                    unsubscribeConfig = ctx.onConfigChange(newConfig => {
                        const next = normaliserConfig({ ...manifestDefaults, ...newConfig });
                        if (next.themes.length === 0) {
                            console.warn('[Quiz] Configuration reçue sans thème valide, ignorée');
                            return;
                        }
                        console.log('[Quiz] Nouvelle configuration reçue (Mercure)');
                        setPendingConfig(next);
                    });
                }
            })
            .catch(err => {
                console.error('Erreur chargement configuration:', err);
                // Lien expiré / invalide, réseau… : message du module d'erreurs
                setConfigError(erreurs.decrire(err));
            });
        return () => {
            cancelled = true;
            unsubscribeConfig();
        };
    }, []);

    // Appliquer une configuration reçue pour les PROCHAINES parties : jamais pendant une partie
    useEffect(() => {
        if (!pendingConfig || stage === 'playing') return;
        setConfig(pendingConfig);
        setThemes(themesProposes(pendingConfig));
        // Thème sélectionné supprimé de la nouvelle configuration : le désélectionner
        if (selectedTheme && !pendingConfig.themes.some(t => t.id === selectedTheme)) {
            setSelectedTheme(null);
        }
        setPendingConfig(null);
        setConfigNotice(true);
    }, [pendingConfig, stage]);

    useEffect(() => {
        if (!configNotice) return;
        const timer = setTimeout(() => setConfigNotice(false), 5000);
        return () => clearTimeout(timer);
    }, [configNotice]);

    const configNoticeEl = configNotice && (
        <div className="config-notice" role="status">
            ✓ Configuration mise à jour
        </div>
    );

    const themeLabel = (themeId) => libelleTheme(themes, themeId);

    // Accessibilité (#234) : à chaque écran, le focus va au titre ; à chaque question, à son énoncé (annoncé)
    const titreRef = useRef(null);
    const questionRef = useRef(null);
    useEffect(() => { titreRef.current?.focus(); }, [stage, Boolean(config), Boolean(configError)]);
    useEffect(() => {
        const question = questions[currentQuestionIndex];
        if (stage !== 'playing' || !question) return;
        questionRef.current?.focus();
        repereQuestion(api, { index: currentQuestionIndex, total: questions.length, temps: duree });
        annoncer(annonceQuestion({ index: currentQuestionIndex, total: questions.length, question: question.question, tempsParQuestion: timeLeft }));
    }, [stage, currentQuestionIndex, questions]);

    // Le serveur garde l'heure où chaque question est montrée (#566) : secondes restantes, même après un rechargement.
    // Jamais bloquant : sans réponse du serveur, la question a tout son temps
    const secondesRestantes = (question, secondes) => (secondes > 0
        ? partie.commencerElement(question.id).then(({ ecoule }) => tempsRestant(secondes, ecoule)).catch(() => secondes)
        : Promise.resolve(secondes));
    useEffect(() => {
        const question = questions[currentQuestionIndex];
        if (stage !== 'playing' || !question || showResult) return undefined;
        let actif = true;
        secondesRestantes(question, duree).then(restant => {
            if (!actif) return;
            finRef.current = Math.min(finRef.current, Date.now() + restant * 1000);
            setTimeLeft(t => Math.min(t, restant));
        });
        return () => { actif = false; };
    }, [stage, currentQuestionIndex, questions, showResult]);

    // Événements de début et de fin de partie (envoyés seulement avec un jeton)
    useEffect(() => {
        if (stage !== 'finished') {
            resultatRef.current = null;
            setGainsEnAttente(false);
        }
        // Partie reprise après un rechargement (#505) : elle a déjà commencé, pas de second « started »
        if (stage === 'playing' && !etat.reprise) {
            track('quiz.started', {
                theme: etat.variante,
                nbQuestions: etat.epreuve ? etat.epreuve.total : null,
                tempsParQuestion: config ? duree : null,
                joueurs: players.length,
                groupe: sessionId
            });
        } else if (stage === 'finished') {
            // Fin (y compris quand un autre joueur gagne) : plus de passage à la question suivante
            if (gameRef.current.nextTimeout) {
                clearTimeout(gameRef.current.nextTimeout);
                gameRef.current.nextTimeout = null;
            }
            envoyerResultat();
        }
    }, [stage]);

    // Compte à rebours par question (0 : pas de limite), lu sur l'horloge et non compté : une page mise en veille retrouve
    // le vrai temps restant, celui du serveur. Pas de compte à rebours avant le chargement des questions
    const minuteur = Boolean(config) && minuteurActif({ enCours: stage === 'playing', tempsParQuestion: duree, repondu: showResult, nbQuestions: questions.length });
    useEffect(() => {
        if (!minuteur) return undefined;
        const timer = setInterval(() => setTimeLeft(t => Math.min(t, secondesAvant(finRef.current, Date.now()))), 200);
        return () => clearInterval(timer);
    }, [minuteur, currentQuestionIndex, questions]);
    useEffect(() => {
        if (!minuteur) return;
        if (timeLeft === SECONDES_URGENCE) annoncer(`Plus que ${SECONDES_URGENCE} secondes.`);
        if (timeLeft <= 0) selectAnswer(null); // Temps écoulé : réponse comptée fausse
    }, [minuteur, timeLeft, currentQuestionIndex, questions]);

    // Démarrage de la partie (par nous ou par le leader) : charger les questions du thème
    useEffect(() => {
        if (etat.etape === 'en_cours' && etat.variante) chargerQuestions(etat.variante);
    }, [etat.etape, etat.variante]);

    const chargerQuestions = async (themeId) => {
        // Les questions viennent de la configuration (ctx.config ou défauts du manifeste)
        const config = configRef.current;
        // Les nbQuestions premières questions, dans l'ordre : identiques pour tous les joueurs (logique/config.js)
        const questions = questionsDuTheme(config, themeId);
        if (!questions) {
            afficherErreur(erreurs.creer('INTROUVABLE', `Le thème « ${themeId} » n’existe plus dans la configuration du quiz.`));
            return;
        }

        // Reprise après un rechargement (#505) ou par « Reprendre » (#566) : première question sans réponse du joueur
        // (score et erreurs gardés par le serveur) ; toutes répondues, il a fini sa part
        const { reprise } = partie.etat();
        const depart = reprise ? questionDeReprise(partie.etat().joueurs.find(j => j.moi), questions.length) : 0;
        const toutesRepondues = depart >= questions.length;
        // Question déjà montrée avant le rechargement (#566) : son temps restant est lu avant de l'afficher
        let secondes = dureeQuestion(partie.etat().epreuve, config);
        if (reprise && !toutesRepondues) {
            secondes = await secondesRestantes(questions[depart], secondes);
            if (partie.etat().etape === 'hors') return; // partie quittée entre-temps
        }

        setQuestions(questions);
        setCurrentQuestionIndex(toutesRepondues ? questions.length - 1 : depart);
        setSelectedAnswer(null);
        setShowResult(toutesRepondues);
        setAnecdote(null);
        setVerdictJuste(null);
        setGains(null);
        lancerMinuteur(secondes);
        setSelectedTheme(themeId);
        if (toutesRepondues) partie.terminer().catch(() => null);
    };

    // Épreuve : les questions du thème, dont le serveur vérifie les réponses et tient le score
    const demarrerTheme = (themeId) => partie.demarrer(themeId, epreuveDuTheme(configRef.current, themeId));

    // Écrans communs d'entrée en partie (#426) : créer, rejoindre par code ou lien, jouer seul, salle d'attente ; à
    // « Lancer la partie », le créateur choisit le thème (sauté s'il n'y en a qu'un)
    const seulRef = useRef(false); // « Jouer seul » : le « Retour » du choix du thème ne mène pas à la salle d'attente
    const actionsRef = useRef({});
    actionsRef.current = {
        nom: () => playerName,
        lancer: () => (themes.length > 1 ? new Promise(resolve => setLancement({ resolve, seul: seulRef.current })) : demarrerTheme(themes[0].id)),
    };
    const entree = useMemo(() => {
        const e = api.multijoueur.entree(partie, {
            nom: () => actionsRef.current.nom(),
            jeu: 'Quiz',
            lancer: () => actionsRef.current.lancer(),
            seulChoisi: async () => {
                seulRef.current = true;
                try {
                    await e.creer();
                    if (partie.etat().etape === 'lobby') await e.lancer();
                } finally {
                    seulRef.current = false;
                }
            },
        });
        return e;
    }, [partie]);
    useEffect(() => {
        setEcranEntree(entree.modele().ecran);
        return entree.onChange(m => setEcranEntree(m.ecran));
    }, [entree]);
    // Joueur connu : ouvert par le lien partagé (?nvgroupe=), il entre directement dans la partie
    const joueurPret = Boolean(playerName) && (!config?.modeBorne || borneConnecte);
    useEffect(() => {
        if (joueurPret) entree.demarrer();
    }, [joueurPret, entree]);
    // Partie quittée ou commencée pendant le choix du thème : le choix se ferme
    useEffect(() => {
        if (lancement && stage !== 'lobby') {
            lancement.resolve();
            setLancement(null);
        }
    }, [lancement, stage]);
    // Lien de lancement déjà utilisé par un autre joueur encore actif : ses gains ne seront pas comptés
    useEffect(() => {
        if (stage === 'lobby' && api.auth.joueur()?.motif === 'DEJA_RATTACHE') {
            afficherErreur(erreurs.creer('DEJA_RATTACHE', 'Tes XP et médailles ne seront pas comptés : ce lien est déjà utilisé par un autre joueur. Relance le quiz depuis Navinum pour jouer à ton nom.'));
        }
    }, [stage]);

    // Borne : le pseudo saisi devient un visiteur Navinum (jamais bloquant), puis les écrans communs
    const validerNomBorne = async (ev) => {
        ev.preventDefault();
        const nom = playerName.trim();
        if (!nom) {
            afficherErreur(erreurs.creer('VALIDATION', 'Entre ton nom.'));
            return;
        }
        fermerErreur();
        setBusy(true);
        setPlayerName(nom);
        await identifyPlayer(nom, true);
        setBusy(false);
        setBorneConnecte(true);
    };

    // reponse = null : temps écoulé. Le serveur dit si c'est juste et donne la bonne réponse (#149). Une réponse qui lui
    // arrive trop tard donne le même résultat qu'un temps écoulé (#586)
    const selectAnswer = async (reponse) => {
        if (showResult) return;
        // Page qui se réveille après la fin du temps, minuteur pas encore à jour
        let answerIndex = duree > 0 && secondesAvant(finRef.current, Date.now()) === 0 ? null : reponse;

        const question = questions[currentQuestionIndex];
        if (!question) return; // questions pas encore chargées

        setSelectedAnswer(answerIndex);
        setShowResult(true);
        setBonneReponse(null);
        setVerdictJuste(null);
        setAnecdote(null);
        let isCorrect = false;
        let bonne = null;
        let leSaviezVous = null;
        let verdict = null;
        let coupure = false;
        for (let envoyer = true; envoyer;) {
            envoyer = false;
            try {
                verdict = await partie.verifier(answerIndex, { element: question.id });
            } catch (err) {
                const { code, details } = erreurs.decrire(err);
                const suite = suiteEchec(code);
                // Partie fermée pendant une veille (#609) : la page en sort, l'accueil le dit déjà
                if (suite === 'fermee' || partie.etat().fermee) return;
                if (suite === 'temps-ecoule') {
                    answerIndex = null;
                    setSelectedAnswer(null);
                    setTimeLeft(0); // barre de temps vide
                    verdict = { juste: false, revele: details.revele };
                } else if (suite === 'renvoyer') {
                    // Réseau coupé : la question attend sa réponse, renvoyée jusqu'à ce que le serveur la reçoive
                    coupure = true;
                    afficherErreur(erreurs.creer('RESEAU', 'Connexion perdue : ta réponse partira au retour du réseau.'));
                    await new Promise(resolve => setTimeout(resolve, DELAI_RENVOI));
                    if (partie.etat().etape !== 'en_cours') return; // partie quittée ou finie entre-temps
                    envoyer = true;
                } else if (suite === 'erreur') {
                    afficherErreur(err);
                }
            }
        }
        if (coupure && verdict) fermerErreur(); // réseau revenu
        if (verdict) {
            isCorrect = verdict.juste;
            // Bonne réponse et anecdote révélées une fois la question réglée (`x-navinum.revele` du manifeste)
            bonne = bonneReponseRevelee(verdict);
            leSaviezVous = anecdoteRevelee(verdict);
            setBonneReponse(bonne);
            setVerdictJuste(isCorrect);
            setAnecdote(leSaviezVous);
        }
        annoncer(annonceVerdict({ choisie: answerIndex, juste: isCorrect, bonne, reponses: question.answers, anecdote: leSaviezVous }));
        repereReponse(api, { index: currentQuestionIndex, juste: isCorrect, temps: tempsDeReponse(duree, answerIndex === null ? 0 : timeLeft) });

        track('quiz.answered', {
            theme: selectedTheme,
            questionIndex: currentQuestionIndex,
            reponse: answerIndex,
            correcte: isCorrect,
            tempsReponse: tempsDeReponse(duree, answerIndex === null ? 0 : timeLeft)
        });

        // Dernière réponse reçue par le serveur : résultat envoyé sans attendre l'écran de fin (#609)
        if (verdict && apresVerdict(currentQuestionIndex, questions.length) === 'fin') envoyerResultat();

        // Bonne réponse : +1 compté par le serveur ; un sans-faute termine la partie (décidé par le serveur)
        if (partie.etat().etape !== 'en_cours') return;

        // Passer à la question suivante après 2 secondes (le temps de lire l'anecdote s'il y en a une)
        const delai = delaiSuivante(leSaviezVous);
        setDelaiEnCours(delai);
        setSuivanteDans(Math.ceil(delai / 1000));
        gameRef.current.nextTimeout = setTimeout(() => {
            gameRef.current.nextTimeout = null;
            if (apresVerdict(currentQuestionIndex, questions.length) === 'suivante') {
                setSelectedAnswer(null);
                setShowResult(false);
                setAnecdote(null);
                setVerdictJuste(null);
                lancerMinuteur(duree);
                setCurrentQuestionIndex(currentQuestionIndex + 1);
            } else {
                // Toutes les questions sont posées mais pas toutes correctes
                partie.terminer();
            }
        }, delai);
    };

    // Compte à rebours affiché avant la question suivante (« Question suivante dans 3 s »)
    useEffect(() => {
        if (!showResult || suivanteDans <= 0) return;
        const timer = setTimeout(() => setSuivanteDans(n => n - 1), 1000);
        return () => clearTimeout(timer);
    }, [showResult, suivanteDans]);

    // Clavier (#234) : 1 à 4 ou A à D répondent, pendant une question (hors champ de saisie)
    useEffect(() => {
        if (stage !== 'playing' || showResult || !questions[currentQuestionIndex]) return;
        const surTouche = (ev) => {
            if (ev.ctrlKey || ev.metaKey || ev.altKey || ev.target?.closest?.('input, textarea, select')) return;
            const index = reponseDeLaTouche(ev.key);
            if (index === null || index >= questions[currentQuestionIndex].answers.length) return;
            ev.preventDefault();
            selectAnswer(index);
        };
        window.addEventListener('keydown', surTouche);
        return () => window.removeEventListener('keydown', surTouche);
    });

    /** Rien de la partie jouée ne reste à l'écran de la suivante. */
    const oublierPartie = () => {
        setQuestions([]);
        setCurrentQuestionIndex(0);
        setSelectedAnswer(null);
        setShowResult(false);
        setAnecdote(null);
        setVerdictJuste(null);
        setGains(null);
    };
    // Entré dans une salle d'attente depuis l'écran de fin (« Rejouer avec d'autres », #503)
    useEffect(() => { if (stage === 'lobby') oublierPartie(); }, [stage]);
    // Partie fermée par le serveur pendant une veille (#609) : l'accueil le dit (écrans communs), sans l'erreur de l'action
    useEffect(() => {
        if (!etat.fermee) return;
        clearTimeout(gameRef.current.nextTimeout);
        setErreur(null);
        oublierPartie();
    }, [etat.fermee]);

    /** Partie quittée avant la fin. */
    const abandonRef = useRef(null);
    abandonRef.current = () => (stage === 'playing' ? track('quiz.abandoned', {
        theme: selectedTheme,
        score: etat.score,
        questionIndex: currentQuestionIndex,
        total: questions.length
    }) : null);
    // Écran du musée (#5) : le joueur s'en va (« Terminer », autre badge…) ; repris ailleurs, sa session n'est plus ici
    useEffect(() => api.poste.surFermeture(({ motif }) => (motif === 'autre_ecran' ? null : abandonRef.current())), []);

    const disconnect = async () => {
        if (gameRef.current.nextTimeout) {
            clearTimeout(gameRef.current.nextTimeout);
            gameRef.current.nextTimeout = null;
        }
        abandonRef.current();
        // Quitter le groupe (module multijoueur) : retour à l'accueil
        await partie.quitter();
        setSelectedTheme(null);
        if (config && config.modeBorne && !joueurDuPoste.current) {
            // Borne : déconnexion (aussi en cours de partie) et champ vide pour le joueur suivant
            api.auth.deconnecter();
            setPlayerName('');
            setBorneConnecte(false);
        } else {
            // Le joueur du portail reste le même
            setPlayerName(api.auth.joueur()?.pseudo || '');
        }
        oublierPartie();
    };

    const restart = () => {
        disconnect();
    };

    /** « Rejouer seul » (#503) : nouvelle partie seul, tout de suite (choix du thème s'il y en a plusieurs). */
    const rejouerSeul = async () => {
        await disconnect();
        entree.jouerSeul();
    };

    // Rendu selon l'étape
    if (configError) {
        return (
            <div className="quiz-container">
                <h1 ref={titreRef} tabIndex={-1}>Quiz</h1>
                <div className="session-info nv-alerte nv-alerte--erreur" role="alert">
                    <strong>{configError.titre}</strong>
                    <p>{configError.message}</p>
                    {configError.reessayable && (
                        <button type="button" className="nv-bouton nv-bouton--principal" onClick={() => window.location.reload()}>
                            ↻ Réessayer
                        </button>
                    )}
                </div>
            </div>
        );
    }

    if (!config) {
        return (
            <div className="quiz-container" aria-busy="true">
                <h1 ref={titreRef} tabIndex={-1}>Quiz</h1>
                <p className="chargement" role="status">Chargement…</p>
            </div>
        );
    }

    const notificationEl = notification && (
        <div className="notification" role="status">
            {notification}
        </div>
    );

    if (stage === 'home' || stage === 'lobby') {
        if (config.modeBorne && !borneConnecte) {
            return (
                <div className="quiz-container">
                    <h1 ref={titreRef} tabIndex={-1}>Quiz</h1>
                    {configNoticeEl}
                    {bandeauErreur}
                    <form className="nv-pile" onSubmit={validerNomBorne}>
                        <div className="input-group">
                            <label htmlFor="playerName">Ton nom :</label>
                            <input id="playerName" className="nv-saisie" type="text" autoComplete="nickname" value={playerName}
                                onChange={(e) => setPlayerName(e.target.value)} placeholder="Entre ton nom" maxLength={40} />
                        </div>
                        <button className="start-button nv-bouton nv-bouton--principal nv-bouton--large" disabled={busy} aria-busy={busy}>
                            {busy ? 'Connexion…' : 'Continuer'}
                        </button>
                    </form>
                </div>
            );
        }
        if (!playerName) {
            return (
                <div className="quiz-container" aria-busy="true">
                    <h1 ref={titreRef} tabIndex={-1}>Quiz</h1>
                    <p className="chargement" role="status">Chargement…</p>
                </div>
            );
        }
        const choixTheme = Boolean(lancement) && stage === 'lobby';
        const fermerLancement = (resultat) => {
            lancement?.resolve(resultat);
            setLancement(null);
        };
        return (
            <>
                {configNoticeEl}
                {bandeauErreur}
                <div className="quiz-entree" hidden={choixTheme}><VueEntree entree={entree} /></div>
                {choixTheme && (
                    <ChoixTheme themes={themes} onLancer={(id) => fermerLancement(demarrerTheme(id))} {...retourDuChoix(entree, partie, lancement.seul, fermerLancement)} />
                )}
                {ecranEntree === 'choix' && !config.modeBorne && !joueurDuPoste.current && (
                    <div className="quiz-container joueur-connecte">
                        <span>Tu joues en tant que <strong>{playerName}</strong></span>
                        <button
                            type="button"
                            className="pas-moi nv-bouton nv-bouton--discret"
                            onClick={async () => { await api.auth.deconnecter(); window.location.assign(api.auth.urlConnexion()); }}
                        >
                            Changer de joueur
                        </button>
                    </div>
                )}
                {notificationEl}
            </>
        );
    }

    const myScore = scores[playerName] || 0;
    const rang = players.length > 1 ? rangDe(players, playerName) : null;

    if (stage === 'playing') {
        const question = questions[currentQuestionIndex];
        // La partie démarre (état du module) juste avant que les questions du thème soient chargées
        if (!question) {
            return (
                <div className="quiz-container" aria-busy="true">
                    <h1 ref={titreRef} tabIndex={-1}>{themeLabel(etat.variante) || 'Quiz'}</h1>
                    <p className="chargement" role="status">Démarrage…</p>
                </div>
            );
        }
        const cartel = question.cartel;
        const surtitre = surtitreCartel(cartel, themeLabel(selectedTheme));
        const derniere = apresVerdict(currentQuestionIndex, questions.length) === 'fin';
        const verdict = showResult ? verdictAffiche({ choisie: selectedAnswer, juste: verdictJuste }) : null;
        const compteur = compteurArcade({ score: myScore, index: currentQuestionIndex, total: questions.length, rang });
        // Le titre de l'écran est l'énoncé : focus à chaque écran et à chaque question
        const refEnonce = (el) => { titreRef.current = el; questionRef.current = el; };

        // Places réservées (#427, partie 3/4) : chaque bloc garde sa hauteur, rien ne bouge quand la réponse arrive
        return (
            <div className={`quiz-partie${showResult ? ' quiz-partie--repondu' : ''}`}>
                <header className="quiz-hud">
                    <CompteurArcade compteur={compteur} />
                </header>
                <BarreTemps restant={timeLeft} total={duree} arretee={showResult} />

                <section className="cartel quiz-question">
                    {/* Après le verdict, l'anecdote prend la case de l'image (même hauteur), sinon la place libre sous l'énoncé :
                        rien ne bouge dans le cartel */}
                    {showResult && anecdote ? (
                        <div className={`quiz-anecdote${cartel?.image ? '' : ' quiz-anecdote--sous-enonce'}`} aria-labelledby="anecdote-titre">
                            <p className="cartel__surtitre" id="anecdote-titre">Le savais-tu ?</p>
                            <p className="quiz-anecdote__texte">{anecdote}</p>
                        </div>
                    ) : cartel?.image && <img className="cartel__image" src={cartel.image} alt={cartel.oeuvre || ''} />}
                    {(surtitre || cartel?.oeuvre || cartel?.legende) && (
                        <p className="cartel__oeuvre">
                            {surtitre && <span className="cartel__surtitre">{surtitre}</span>}
                            {cartel?.oeuvre && <cite className="cartel__titre">{cartel.oeuvre}</cite>}
                            {cartel?.legende && <span className="cartel__legende">{cartel.legende}</span>}
                        </p>
                    )}
                    <h1 className="cartel__question" ref={refEnonce} tabIndex={-1} id="question-enonce" title={question.question}>{question.question}</h1>
                </section>

                <div className="quiz-reponses" role="group" aria-labelledby="question-enonce" aria-describedby="answers-aide">
                    {question.answers.map((answer, index) => {
                        const etatBouton = etatReponse(index, { repondu: showResult, choisie: selectedAnswer, bonne: bonneReponse });
                        const choisie = showResult && index === selectedAnswer;
                        return (
                            <button
                                type="button"
                                key={cleReponse(currentQuestionIndex, index)}
                                className={`etiquette${etatBouton ? ` etiquette--${etatBouton}` : ''}${choisie ? ' etiquette--choisie' : ''}`}
                                onClick={() => selectAnswer(index)}
                                disabled={showResult}
                            >
                                <span className="etiquette__lettre" aria-hidden="true">
                                    {etatBouton === 'correct' ? '✓' : etatBouton === 'incorrect' ? '✗' : lettreReponse(index)}
                                </span>
                                <span className="etiquette__texte">{answer}</span>
                                {etatBouton === 'correct' && <span className="nv-lecteur">{choisie ? ' : ta réponse, juste' : ' : bonne réponse'}</span>}
                                {etatBouton === 'incorrect' && <span className="nv-lecteur"> : ta réponse</span>}
                            </button>
                        );
                    })}
                </div>
                <p id="answers-aide" className="nv-lecteur">Touches 1 à 4, ou A à D, pour répondre.</p>

                <div className={`quiz-retour${showResult ? ' quiz-retour--repondu' : ''}`}>
                    {bandeauErreur}
                    {showResult ? (
                        <>
                            <p className="quiz-retour__verdict">
                                {verdict
                                    ? <strong className={`quiz-verdict quiz-verdict--${verdict.classe}`}>{verdict.titre}</strong>
                                    : <span className="nv-doux">Vérification…</span>}
                            </p>
                            {suivanteDans > 0 && (
                                <div className="quiz-suivante">
                                    <span className="quiz-suivante__barre" aria-hidden="true" style={{ '--quiz-delai': `${delaiEnCours}ms` }}>
                                        <span key={currentQuestionIndex}></span>
                                    </span>
                                    <span>{derniere ? 'Fin de la partie' : 'Question suivante'} dans {suivanteDans} s</span>
                                </div>
                            )}
                        </>
                    ) : (
                        <p className="quiz-retour__attente">
                            <span className="nv-doux">Touche une réponse.</span>
                            <button type="button" className="quiz-quitter nv-bouton nv-bouton--discret" onClick={disconnect}>Quitter</button>
                        </p>
                    )}
                </div>

                {notificationEl}
            </div>
        );
    }

    if (stage === 'finished') {
        const liste = classement(players);
        const aPlusieurs = liste.length > 1;
        const nom = (joueur) => (joueur.name === playerName ? 'Toi' : joueur.name);
        const xp = xpGagnes(gains);
        const detail = detailXp(gains);
        // Jouée seul : rejouer avec d'autres (#503) ; borne : le joueur qui a donné son nom est déjà déconnecté, « Rejouer » pour le suivant
        // Lu une fois : le coéquipier qui quitte ensuite l'écran de fin ne change pas les boutons de celui qui reste
        finieSeul.current ??= api.multijoueur.equipe.joueeSeul(etat);
        const avecDautres = !config.modeBorne && finieSeul.current;
        return (
            <div className="quiz-fin">
                <header className="quiz-fin__entete">
                    <p className="quiz-surtitre">Fin de la partie · {questions.length} questions</p>
                    <h1 ref={titreRef} tabIndex={-1} className="quiz-fin__titre">{aPlusieurs ? 'Le classement' : 'Ton score'}</h1>
                    {winner && <p className="nv-lecteur" role="status">{winner === playerName ? 'Tu as gagné !' : `${winner} a gagné !`}</p>}
                </header>

                {aPlusieurs ? (
                    // Ordre du classement pour les lecteurs d'écran ; le premier est placé au centre par les styles
                    <ol className="podium" aria-label="Podium">
                        {liste.slice(0, 3).map((joueur, i) => (
                            <li key={joueur.name} className={`podium__place podium__place--${i + 1}`}>
                                {joueur.rang === 1 && <Couronne />}
                                <span className="podium__avatar" aria-hidden="true">{initiale(joueur.name)}</span>
                                <span className="podium__nom">{nom(joueur)}</span>
                                <span className="podium__marche">
                                    <span className="podium__rang"><span className="nv-lecteur">Rang </span>{joueur.rang}</span>
                                    <span className="podium__points">{joueur.score} {unitePoints(joueur.score)}</span>
                                </span>
                            </li>
                        ))}
                    </ol>
                ) : (
                    <div className="cartel quiz-fin__score">
                        <p className="quiz-chiffres">{myScore} <span className="quiz-sur">/ {questions.length}</span></p>
                        <p>bonnes réponses</p>
                    </div>
                )}

                {liste.length > 3 && (
                    <ol className="classement-suite" start={4} aria-label="Suite du classement">
                        {liste.slice(3).map(joueur => (
                            <li key={joueur.name}>
                                <span className="classement-suite__rang" aria-hidden="true">{joueur.rang}</span>
                                <span className="classement-suite__nom">{nom(joueur)}</span>
                                <span className="quiz-points">{joueur.score} {unitePoints(joueur.score)}</span>
                            </li>
                        ))}
                    </ol>
                )}

                {aDesGains(gains) && (
                    <div className="cartel quiz-gains" role="status">
                        <span className="quiz-gains__icone"><IconeMedaille /></span>
                        <div className="quiz-gains__texte">
                            {gains.medailles.length > 0
                                ? gains.medailles.map(medaille => (
                                    <strong key={medaille.libelle} title={medaille.description || ''}>Médaille « {medaille.libelle} »</strong>
                                ))
                                : <strong>Ta partie</strong>}
                            <span>
                                {myScore} bonne{myScore > 1 ? 's' : ''} réponse{myScore > 1 ? 's' : ''} sur {questions.length}
                                {xp > 0 && ` · + ${xp} XP${detail ? ` (${detail})` : ''}`} · total {gains.totalXp} XP
                            </span>
                        </div>
                    </div>
                )}

                {gainsEnAttente && (
                    <div className="cartel quiz-gains" role="status">
                        <div className="quiz-gains__texte">
                            <strong>Les autres jouent encore</strong>
                            <span>Tes XP arrivent à la fin de la partie, même si tu quittes cet écran.</span>
                        </div>
                    </div>
                )}

                {avecDautres ? (
                    <div className="quiz-fin__rejouer"><PanneauRejouer partie={partie} seul={rejouerSeul} /></div>
                ) : (
                    <div className="quiz-fin__actions">
                        <button type="button" className="nv-bouton nv-bouton--principal" onClick={restart}>Rejouer</button>
                        {joueurDuPoste.current
                            ? <button type="button" className="nv-bouton" onClick={() => api.poste.terminer()}>Terminer</button>
                            : <a className="nv-bouton" href={api.bandeau.urlPortail()}>{api.bandeau.libelleRetour()}</a>}
                    </div>
                )}
            </div>
        );
    }

    return null;
}

export default QuizApp;
