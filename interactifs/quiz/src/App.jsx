import React, { useState, useEffect, useRef } from 'react';
import { epreuveDuTheme, libelleTheme, normaliserConfig, questionsDuTheme, themesProposes } from './logique/config.js';
import {
    DELAI_SUIVANTE, SECONDES_URGENCE, aDesGains, annonceQuestion, annonceVerdict, apresVerdict, bonneReponseRevelee,
    estLeader, etatReponse, joueursAffiches, lettreReponse, minuteurActif, minuteurUrgent, progression,
    reponseDeLaTouche, tempsDeReponse, texteMinuteur, xpGagnes,
} from './logique/partie.js';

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
 * Annonce aux lecteurs d'écran (zone `#annonce` de la page, aria-live poli) : vidée puis remplie, pour qu'un même
 * texte soit relu.
 */
function annoncer(texte) {
    const zone = document.getElementById('annonce');
    if (!zone || !texte) return;
    zone.textContent = '';
    setTimeout(() => { zone.textContent = texte; }, 50);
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
    const sessionId = etat.groupe || '';
    const players = joueursAffiches(etat);
    const scores = Object.fromEntries(players.map(j => [j.name, j.score]));
    const winner = etat.gagnant;

    const [themes, setThemes] = useState([]);
    const [selectedTheme, setSelectedTheme] = useState(null);
    const [playerName, setPlayerName] = useState('');
    const [groupName, setGroupName] = useState('');
    const [existingGroups, setExistingGroups] = useState([]);
    const [groupMode, setGroupMode] = useState('select'); // 'select' ou 'create'
    const [questions, setQuestions] = useState([]);
    const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
    const [selectedAnswer, setSelectedAnswer] = useState(null);
    // Bonne réponse de la question en cours, donnée par le serveur une fois la question répondue (#149)
    const [bonneReponse, setBonneReponse] = useState(null);
    const [showResult, setShowResult] = useState(false);
    const [notification, setNotification] = useState(null);
    // Erreur affichée (décrite par NavinumAPI.erreurs) et action « Réessayer » associée
    const [erreur, setErreur] = useState(null);
    const retryRef = useRef(null);
    const [busy, setBusy] = useState(false);
    // Gains de la partie (XP, médailles), renvoyés par Navinum à la fin
    const [gains, setGains] = useState(null);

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
            .then(({ config, ctx }) => {
                if (cancelled) return;
                console.log(ctx ? '[Quiz] Lancé par Navinum :' : '[Quiz] Mode autonome : configuration de l’interactif (Navinum, à défaut navinum.json)', ctx ? ctx.interactif : '');
                // Hors borne, le joueur est celui du portail Navinum : repris sur l'appareil, sinon le portail
                // demande la connexion puis ramène ici (#89). Sur une borne, le pseudo se saisit sur place.
                if (!config.modeBorne) {
                    api.auth.exigerJoueur().then(joueur => {
                        if (!cancelled) setPlayerName(joueur.pseudo);
                    }).catch(e => {
                        // Joueur impossible à remettre (ouvert sans le portail, #173) : message au lieu d'une boucle
                        if (!cancelled) setConfigError(erreurs.decrire(e));
                    });
                }
                // Bandeau Navinum (#150) : joueur, score, XP, médailles et notifications du groupe
                if (config.bandeau) api.bandeau.afficher();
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
        annoncer(annonceQuestion({ index: currentQuestionIndex, total: questions.length, question: question.question, tempsParQuestion: config?.tempsParQuestion ?? 0 }));
    }, [stage, currentQuestionIndex, questions]);

    // Événements de début et de fin de partie (envoyés seulement avec un jeton)
    useEffect(() => {
        if (stage === 'playing') {
            track('quiz.started', {
                theme: etat.variante,
                nbQuestions: etat.epreuve ? etat.epreuve.total : null,
                tempsParQuestion: config ? config.tempsParQuestion : null,
                joueurs: players.length,
                groupe: sessionId
            });
        } else if (stage === 'finished') {
            // Fin (y compris quand un autre joueur gagne) : plus de passage à la question suivante
            if (gameRef.current.nextTimeout) {
                clearTimeout(gameRef.current.nextTimeout);
                gameRef.current.nextTimeout = null;
            }
            setGains(null);
            track('quiz.completed', {
                theme: etat.variante,
                score: etat.score,
                total: etat.epreuve ? etat.epreuve.total : null,
                gagnant: etat.gagnant,
                victoire: etat.victoire,
                joueurs: etat.joueurs.length,
                duree: etat.debut ? Math.round(api.horloge.ecoule(etat.debut) / 1000) : null,
                // Le serveur reprend score, total et victoire de cette session (règle scoreSession)
                groupe: etat.groupe,
                joueur: etat.moi
            }).then(gains => {
                setGains(gains);
                // Borne : le joueur suivant ne doit pas jouer sous ce nom
                if (configRef.current && configRef.current.modeBorne) api.auth.deconnecter();
            });
        }
    }, [stage]);

    // Compte à rebours par question (tempsParQuestion = 0 : pas de limite)
    useEffect(() => {
        // Pas de compte à rebours avant le chargement des questions (la partie démarre juste avant)
        if (!config || !minuteurActif({ enCours: stage === 'playing', tempsParQuestion: config.tempsParQuestion, repondu: showResult, nbQuestions: questions.length })) {
            return;
        }
        if (timeLeft === SECONDES_URGENCE) annoncer(`Plus que ${SECONDES_URGENCE} secondes.`);
        if (timeLeft <= 0) {
            selectAnswer(null); // Temps écoulé : réponse comptée fausse
            return;
        }
        const timer = setTimeout(() => setTimeLeft(t => t - 1), 1000);
        return () => clearTimeout(timer);
    }, [stage, timeLeft, showResult, currentQuestionIndex, questions]);

    // Charger les groupes existants (via la librairie Navinum)
    const loadGroups = () => {
        api.multijoueur.groupes.lister()
            .then(groupes => setExistingGroups(groupes))
            .catch(err => {
                setExistingGroups([]);
                afficherErreur(err, loadGroups);
            });
    };

    // Charger les groupes au montage et à chaque fois qu'on revient sur home
    useEffect(() => {
        if (stage === 'home') {
            loadGroups();
        }
    }, [stage]);

    // Nouveaux groupes créés en direct (Mercure, uniquement sur home)
    useEffect(() => {
        if (stage !== 'home') {
            return;
        }
        return api.multijoueur.groupes.onCree(groupe => {
            console.log('Nouveau groupe créé:', groupe.nom);
            loadGroups();
        });
    }, [stage]);

    // Démarrage de la partie (par nous ou par le leader) : charger les questions du thème
    useEffect(() => {
        if (etat.etape === 'en_cours' && etat.variante) chargerQuestions(etat.variante);
    }, [etat.etape, etat.variante]);

    const showNotification = (message) => {
        setNotification(message);
        setTimeout(() => setNotification(null), 3000);
    };

    const chargerQuestions = (themeId) => {
        // Les questions viennent de la configuration (ctx.config ou défauts du manifeste)
        const config = configRef.current;
        // Les nbQuestions premières questions, dans l'ordre : identiques pour tous les joueurs (logique/config.js)
        const questions = questionsDuTheme(config, themeId);
        if (!questions) {
            afficherErreur(erreurs.creer('INTROUVABLE', `Le thème « ${themeId} » n’existe plus dans la configuration du quiz.`));
            return;
        }

        setQuestions(questions);
        setCurrentQuestionIndex(0);
        setSelectedAnswer(null);
        setShowResult(false);
        setGains(null);
        setTimeLeft(config.tempsParQuestion);
        setSelectedTheme(themeId);
    };

    const joinGlobalSession = async () => {
        if (busy) return; // double clic : une seule tentative à la fois
        const nom = playerName.trim();
        const groupe = groupName.trim(); // le nom du groupe sert d'identifiant de session
        if (!nom) {
            afficherErreur(erreurs.creer('VALIDATION', 'Veuillez entrer votre nom.'));
            return;
        }
        if (!groupe) {
            afficherErreur(erreurs.creer('VALIDATION', 'Veuillez choisir ou créer un groupe.'));
            return;
        }

        fermerErreur();
        setBusy(true);
        setPlayerName(nom);
        try {
            // Borne : le pseudo saisi devient un visiteur Navinum ; sinon le joueur du portail, déjà repris
            const joueur = config.modeBorne ? await identifyPlayer(nom, true) : api.auth.joueur();

            // Groupe retrouvé ou créé, lobby (le serveur impose le nombre maximum de joueurs du parcours)
            await partie.rejoindre(groupe, nom);

            // Lien de lancement déjà utilisé par un autre joueur encore actif : ses gains ne seront pas comptés
            if (joueur && joueur.motif === 'DEJA_RATTACHE') {
                afficherErreur(erreurs.creer('DEJA_RATTACHE', 'Vos XP et médailles ne seront pas comptés : ce lien est déjà utilisé par un autre joueur. Relancez le quiz depuis Navinum pour jouer à votre nom.'));
            }
        } catch (err) {
            // Partie en cours, groupe complet (imposé par le serveur), réseau… : titre, message, « Réessayer »
            afficherErreur(err, joinGlobalSession);
        } finally {
            setBusy(false);
        }
    };

    const startQuiz = () => {
        if (!selectedTheme) {
            afficherErreur(erreurs.creer('VALIDATION', 'Veuillez sélectionner un thème.'));
            return;
        }
        fermerErreur();
        showNotification('Démarrage du quiz...');

        // Le leader démarre tout de suite ; les autres joueurs suivent. Refus : retour au lobby + message
        // Épreuve : les questions du thème, dont le serveur vérifie les réponses et tient le score
        partie.demarrer(selectedTheme, epreuveDuTheme(config, selectedTheme)).catch(err => afficherErreur(err));
    };

    // answerIndex = null : temps écoulé. Le serveur dit si c'est juste et donne la bonne réponse (#149).
    const selectAnswer = async (answerIndex) => {
        if (showResult) return;

        const question = questions[currentQuestionIndex];
        if (!question) return; // questions pas encore chargées

        setSelectedAnswer(answerIndex);
        setShowResult(true);
        setBonneReponse(null);
        let isCorrect = false;
        let bonne = null;
        try {
            const verdict = await partie.verifier(answerIndex, { element: question.id });
            isCorrect = verdict.juste;
            // Bonne réponse révélée une fois la question réglée (`x-navinum.revele` du manifeste)
            bonne = bonneReponseRevelee(verdict);
            setBonneReponse(bonne);
        } catch (err) {
            if (!erreurs.est(err, 'PARTIE_TERMINEE')) afficherErreur(err);
        }
        annoncer(annonceVerdict({ choisie: answerIndex, juste: isCorrect, bonne, reponses: question.answers }));

        track('quiz.answered', {
            theme: selectedTheme,
            questionIndex: currentQuestionIndex,
            reponse: answerIndex,
            correcte: isCorrect,
            tempsReponse: config ? tempsDeReponse(config.tempsParQuestion, timeLeft) : null
        });

        // Bonne réponse : +1 compté par le serveur ; un sans-faute termine la partie (décidé par le serveur)
        if (partie.etat().etape === 'terminee') return;

        // Passer à la question suivante après 2 secondes
        gameRef.current.nextTimeout = setTimeout(() => {
            gameRef.current.nextTimeout = null;
            if (apresVerdict(currentQuestionIndex, questions.length) === 'suivante') {
                setSelectedAnswer(null);
                setShowResult(false);
                setTimeLeft(config.tempsParQuestion);
                setCurrentQuestionIndex(currentQuestionIndex + 1);
            } else {
                // Toutes les questions sont posées mais pas toutes correctes
                partie.terminer();
            }
        }, DELAI_SUIVANTE);
    };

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

    const disconnect = async () => {
        if (gameRef.current.nextTimeout) {
            clearTimeout(gameRef.current.nextTimeout);
            gameRef.current.nextTimeout = null;
        }
        if (stage === 'playing') {
            track('quiz.abandoned', {
                theme: selectedTheme,
                score: etat.score,
                questionIndex: currentQuestionIndex,
                total: questions.length
            });
        }
        // Quitter le groupe (module multijoueur) : retour à l'accueil
        await partie.quitter();
        setSelectedTheme(null);
        if (config && config.modeBorne) {
            // Borne : déconnexion (aussi en cours de partie) et champ vide pour le joueur suivant
            api.auth.deconnecter();
            setPlayerName('');
        } else {
            // Le joueur du portail reste le même
            setPlayerName(api.auth.joueur()?.pseudo || '');
        }
        setGroupName('');
        setQuestions([]);
        setCurrentQuestionIndex(0);
        setSelectedAnswer(null);
        setShowResult(false);
        setGains(null);
    };

    const restart = () => {
        disconnect();
    };

    // Rendu selon l'étape
    if (configError) {
        return (
            <div className="quiz-container">
                <h1 ref={titreRef} tabIndex={-1}>🎯 Quiz Interactif</h1>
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
                <h1 ref={titreRef} tabIndex={-1}>🎯 Quiz Interactif</h1>
                <p className="chargement" role="status">Chargement…</p>
            </div>
        );
    }

    if (stage === 'home') {
        return (
            <div className="quiz-container">
                <h1 ref={titreRef} tabIndex={-1}>🎯 Quiz Interactif</h1>
                {configNoticeEl}
                {bandeauErreur}
                <h2>Bienvenue !</h2>

                {config.modeBorne ? (
                    <div className="input-group">
                        <label htmlFor="playerName">Votre nom :</label>
                        <input
                            id="playerName"
                            className="nv-saisie"
                            type="text"
                            autoComplete="nickname"
                            value={playerName}
                            onChange={(e) => setPlayerName(e.target.value)}
                            placeholder="Entrez votre nom"
                            onKeyDown={(e) => e.key === 'Enter' && (groupMode === 'select' ? document.getElementById('groupSelect').focus() : document.getElementById('groupNameInput').focus())}
                        />
                    </div>
                ) : (
                    <div className="input-group joueur-connecte">
                        <span>Vous jouez en tant que <strong>{playerName || '…'}</strong></span>
                        <button
                            type="button"
                            className="pas-moi nv-bouton nv-bouton--discret"
                            onClick={async () => { await api.auth.deconnecter(); window.location.assign(api.auth.urlConnexion()); }}
                        >
                            Changer de joueur
                        </button>
                    </div>
                )}

                <div className="input-group" role="group" aria-labelledby="groupe-titre">
                    <span id="groupe-titre" className="nv-libelle">Groupe :</span>
                    <div className="groupe-mode">
                        <button type="button" className="nv-bouton" aria-pressed={groupMode === 'select'} onClick={() => setGroupMode('select')}>
                            Sélectionner un groupe
                        </button>
                        <button type="button" className="nv-bouton" aria-pressed={groupMode === 'create'} onClick={() => setGroupMode('create')}>
                            Créer un groupe
                        </button>
                    </div>

                    {groupMode === 'select' ? (
                        <select
                            id="groupSelect"
                            className="nv-saisie"
                            aria-label="Groupe existant"
                            value={groupName}
                            onChange={(e) => setGroupName(e.target.value)}
                            onKeyDown={(e) => e.key === 'Enter' && joinGlobalSession()}
                        >
                            <option value="">-- Choisir un groupe --</option>
                            {existingGroups.map(group => (
                                <option key={group.id || group.nom} value={group.nom}>
                                    {group.nom}
                                </option>
                            ))}
                        </select>
                    ) : (
                        <input
                            id="groupNameInput"
                            className="nv-saisie"
                            aria-label="Nom du nouveau groupe"
                            type="text"
                            value={groupName}
                            onChange={(e) => setGroupName(e.target.value)}
                            placeholder="Entrez le nom du nouveau groupe"
                            onKeyDown={(e) => e.key === 'Enter' && joinGlobalSession()}
                        />
                    )}
                </div>

                <button type="button" className="start-button nv-bouton nv-bouton--principal nv-bouton--large" onClick={joinGlobalSession} disabled={busy} aria-busy={busy}>
                    {busy ? 'Connexion…' : 'Rejoindre le lobby'}
                </button>
            </div>
        );
    }

    const notificationEl = notification && (
        <div className="notification" role="status">
            {notification}
        </div>
    );

    if (stage === 'lobby') {
        // Déterminer si l'utilisateur actuel est le leader
        const isLeader = estLeader(players, playerName);
        const presenceConnue = etat.presents.length > 0;

        return (
            <div className="quiz-container">
                <div className="quiz-entete">
                    <h1 ref={titreRef} tabIndex={-1}>🎯 Lobby du Quiz</h1>
                    <button type="button" className="disconnect-button nv-bouton nv-bouton--discret" onClick={disconnect}>
                        Se déconnecter
                    </button>
                </div>

                <div className="groupe-info">
                    <strong>🏠 Groupe :</strong> {groupName || sessionId}
                </div>

                {configNoticeEl}
                {bandeauErreur}

                <div className="lobby-players">
                    <h2 id="joueurs-titre">Joueurs connectés ({players.length}/{etat.joueursMax || config.joueursMax})</h2>
                    <ul className="players-list" aria-labelledby="joueurs-titre" aria-live="polite">
                        {players.map(player => (
                            <li key={player.name} className="player-item" data-present={!presenceConnue || player.present ? 'oui' : 'non'}>
                                <span className="player-icon" aria-hidden="true">{player.isLeader ? '👑' : '👤'}</span>
                                <span className="player-name">{player.name}</span>
                                {presenceConnue && !player.present && <span className="player-absent">(déconnecté)</span>}
                                {player.isLeader && <span className="you-badge you-badge--leader nv-badge">Leader</span>}
                                {player.name === playerName && !player.isLeader && <span className="you-badge nv-badge">(Vous)</span>}
                            </li>
                        ))}
                    </ul>
                </div>

                {isLeader ? (
                    <>
                        <div className="theme-selection-lobby" role="group" aria-labelledby="themes-titre">
                            <h2 id="themes-titre">Choisissez un thème</h2>
                            <div className="theme-selection">
                                {themes.map(theme => (
                                    <button
                                        type="button"
                                        key={theme.id}
                                        className="theme-button nv-bouton"
                                        aria-pressed={selectedTheme === theme.id}
                                        onClick={() => setSelectedTheme(theme.id)}
                                    >
                                        {theme.libelle}
                                    </button>
                                ))}
                            </div>
                        </div>

                        <button
                            type="button"
                            className="start-button nv-bouton nv-bouton--principal nv-bouton--large"
                            onClick={startQuiz}
                            disabled={!selectedTheme}
                        >
                            Démarrer le Quiz
                        </button>
                    </>
                ) : (
                    <div className="attente-leader" role="status">
                        <p className="attente-titre">
                            ⏳ En attente du leader…
                        </p>
                        <p className="attente-detail">
                            Le leader du groupe va choisir le thème et démarrer le quiz
                        </p>
                    </div>
                )}

                {notificationEl}
            </div>
        );
    }

    const tableauScores = (avecTotal) => (
        <ul className="score-board" aria-label="Scores">
            {players.map(player => (
                <li key={player.name} className="player-score">
                    <div className="name">
                        <span aria-hidden="true">👤 </span>{player.name}
                        {player.name === playerName && ' (Vous)'}
                    </div>
                    <div className="score">{scores[player.name] || 0}{avecTotal ? `/${questions.length}` : ''}</div>
                </li>
            ))}
        </ul>
    );

    if (stage === 'playing') {
        const question = questions[currentQuestionIndex];
        // La partie démarre (état du module) juste avant que les questions du thème soient chargées
        if (!question) {
            return (
                <div className="quiz-container" aria-busy="true">
                    <h1 ref={titreRef} tabIndex={-1}>🎯 Quiz - {themeLabel(etat.variante)}</h1>
                    <p className="chargement" role="status">Démarrage…</p>
                </div>
            );
        }
        const myScore = scores[playerName] || 0;
        const progress = progression(myScore, questions.length);
        const tempsEcoule = showResult && selectedAnswer === null;

        return (
            <div className="quiz-container">
                <div className="quiz-entete">
                    <h1 ref={titreRef} tabIndex={-1}>🎯 Quiz - {themeLabel(selectedTheme)}</h1>
                    <button type="button" className="disconnect-button nv-bouton nv-bouton--discret" onClick={disconnect}>
                        Se déconnecter
                    </button>
                </div>

                {tableauScores(false)}

                {bandeauErreur}

                <div className="progress-bar nv-jauge" role="progressbar" aria-label="Vos bonnes réponses"
                    aria-valuemin={0} aria-valuemax={questions.length} aria-valuenow={myScore} style={{ '--nv-valeur': `${progress}%` }}>
                    <span></span>
                </div>

                <div className="question-card">
                    <p className="question-text" ref={questionRef} tabIndex={-1} id="question-enonce">
                        <span className="question-numero">Question {currentQuestionIndex + 1}/{questions.length} : </span>{question.question}
                    </p>

                    {config.tempsParQuestion > 0 && (
                        <p className={`timer${minuteurUrgent(timeLeft) ? ' timer--urgent' : ''}`} role="timer" aria-live="off">
                            {texteMinuteur(timeLeft, { tempsEcoule })}
                        </p>
                    )}

                    <div className="answers-grid" role="group" aria-labelledby="question-enonce" aria-describedby="answers-aide">
                        {question.answers.map((answer, index) => {
                            const verdict = etatReponse(index, { repondu: showResult, choisie: selectedAnswer, bonne: bonneReponse });
                            return (
                                <button
                                    type="button"
                                    key={index}
                                    className={`answer-button nv-bouton${verdict ? ` ${verdict}` : ''}`}
                                    onClick={() => selectAnswer(index)}
                                    disabled={showResult}
                                >
                                    <span className="answer-lettre" aria-hidden="true">{lettreReponse(index)}</span>
                                    <span>{answer}</span>
                                    {verdict === 'correct' && <span className="answer-verdict"><span aria-hidden="true">✓</span><span className="answer-verdict__texte"> Bonne réponse</span></span>}
                                    {verdict === 'incorrect' && <span className="answer-verdict"><span aria-hidden="true">✗</span><span className="answer-verdict__texte"> Votre réponse</span></span>}
                                </button>
                            );
                        })}
                    </div>
                    <p id="answers-aide" className="nv-lecteur">Touches 1 à 4, ou A à D, pour répondre.</p>
                </div>

                {notificationEl}
            </div>
        );
    }

    if (stage === 'finished') {
        return (
            <div className="quiz-container">
                <h1 ref={titreRef} tabIndex={-1}>🎯 Quiz Terminé !</h1>

                {winner && (
                    <div className="winner-message" role="status">
                        <h2>🏆 {winner === playerName ? 'Vous avez gagné !' : `${winner} a gagné !`}</h2>
                        <p>Félicitations !</p>
                    </div>
                )}

                {aDesGains(gains) && (
                    <div className="gamification" role="status">
                        {gains.xp.length > 0 && (
                            <div className="xp">+{xpGagnes(gains)} XP</div>
                        )}
                        <div>Total : {gains.totalXp} XP</div>
                        {gains.medailles.length > 0 && (
                            <ul>
                                {gains.medailles.map(medaille => (
                                    <li key={medaille.libelle} title={medaille.description || ''}><span aria-hidden="true">🏅 </span>Nouvelle médaille : <strong>{medaille.libelle}</strong></li>
                                ))}
                            </ul>
                        )}
                    </div>
                )}

                {tableauScores(true)}

                <button type="button" className="start-button nv-bouton nv-bouton--principal nv-bouton--large" onClick={restart}>
                    Nouveau Quiz
                </button>
            </div>
        );
    }

    return null;
}

export default QuizApp;
