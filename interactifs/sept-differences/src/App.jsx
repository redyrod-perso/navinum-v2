import React, { useEffect, useMemo, useRef, useState } from 'react';
import Scene from './Scene.jsx';
import { decrirePosition, viseurInitial } from './logique/viseur.js';
import { bilanFin, compteurArcade, resultatVerification } from './logique/partie.js';
import { repereClic, repereTrouvees } from './logique/reperes.js';

// Client Navinum : SEUL accès de l'interactif à Navinum (API, temps réel, joueur, gamification).
// Aucun fetch / EventSource / localStorage direct (vérifié par la CI) : tout passe par la librairie.
const { NavinumAPI } = window;
const api = new NavinumAPI({
    debug: /[?&]debug\b/.test(window.location.search),
    mercureHub: window.APP_CONFIG?.MERCURE_PUBLIC_URL,
});
const { erreurs } = NavinumAPI;
const { usePartie } = NavinumAPI.creerHooksReact(React);
api.onError((info) => console.warn(`[7 différences] ${info.code} :`, info.message));

/** Envoie un événement de partie (lancé par Navinum seulement) ; gains renvoyés, jamais bloquant. */
const suivre = (type, payload) => api.gamification.evenement(type, payload).catch(() => null);

/** Dernière différence trouvée (ou temps écoulé) : les images restent seules ce temps-là avant le résultat (ms). */
const PAUSE_AVANT_BILAN = 1500;

export default function App() {
    const [chargement, setChargement] = useState({ config: null, ctx: null, manifest: null, duPoste: false, erreur: null });
    const partieRef = useRef(null);
    const [pseudo, setPseudo] = useState('');

    // Configuration (lancement ?nv=, sinon configuration de l'interactif) : scènes sans les différences (secrètes)
    useEffect(() => {
        api.horloge.synchroniser(); // chrono commun : heure du serveur
        api.configuration.charger()
            .then(async ({ config, ctx, manifest }) => {
                // Écran du musée (#5) : le joueur qui y est en place, sinon null ; il n'est pas déconnecté en fin de partie
                const surPlace = await api.auth.joueurDeBorne();
                if (surPlace) setPseudo(surPlace.pseudo);
                partieRef.current = api.multijoueur.partie({ interactif: manifest?.id });
                setChargement({ config, ctx, manifest, duPoste: Boolean(surPlace), erreur: (config.scenes || []).length ? null : 'Aucune scène n’est configurée pour ce jeu.' });
                if (!config.modeBorne) {
                    api.auth.exigerJoueur().then((j) => setPseudo(j.pseudo))
                        // Joueur impossible à remettre (ouvert sans le portail, #173) : message au lieu d'une boucle
                        .catch((e) => setChargement((c) => ({ ...c, erreur: erreurs.decrire(e).message })));
                }
                // Coins Navinum (#427) : portail, plein écran et avatar (XP, médailles, notifications du groupe)
                if (config.bandeau !== false) api.bandeau.afficher({ entete: true });
            })
            .catch((e) => setChargement((c) => ({ ...c, erreur: erreurs.decrire(e).message })));
    }, []);

    const { config, erreur: erreurChargement } = chargement;
    if (erreurChargement) return <Ecran><p className="nv-alerte nv-alerte--erreur" role="alert">{erreurChargement}</p></Ecran>;
    if (!config || !partieRef.current) return <Ecran><p className="nv-doux" aria-live="polite">Chargement…</p></Ecran>;
    // Borne (appareil partagé) : le joueur donne son nom, rien n'est gardé sur l'appareil
    if (config.modeBorne && !pseudo) return <NomBorne onConnecte={setPseudo} />;
    if (!pseudo) return <Ecran><p className="nv-doux" aria-live="polite">Chargement…</p></Ecran>;

    // Borne : le joueur qui a donné son nom est déconnecté en fin de partie ; « Joueur suivant » ramène à la saisie du nom
    return <Partie partie={partieRef.current} config={config} pseudo={pseudo} duPoste={chargement.duPoste} joueurSuivant={() => setPseudo('')} />;
}

function Ecran({ children }) {
    return <main className="nv-conteneur sd-ecran"><h1 className="sd-titre">7 différences</h1>{children}</main>;
}

/** Mode borne : nom du joueur, connecté sur place sans rien garder sur l'appareil. */
function NomBorne({ onConnecte }) {
    const [nom, setNom] = useState('');
    const [erreur, setErreur] = useState(null);
    const [occupe, setOccupe] = useState(false);
    const valider = async (e) => {
        e.preventDefault();
        const pseudo = nom.trim();
        if (!pseudo) return;
        setOccupe(true);
        setErreur(null);
        try {
            const joueur = await api.auth.connecter({ pseudo, memoriser: false });
            onConnecte(joueur?.pseudo || pseudo);
        } catch (err) {
            setErreur(erreurs.decrire(err).message);
            setOccupe(false);
        }
    };
    return (
        <Ecran>
            <form className="nv-panneau nv-pile" onSubmit={valider}>
                <label className="nv-champ">Ton nom
                    <input className="nv-saisie" value={nom} onChange={(e) => setNom(e.target.value)} required maxLength={40} autoComplete="off" />
                </label>
                {erreur && <p className="nv-alerte nv-alerte--erreur" role="alert">{erreur}</p>}
                <button className="nv-bouton nv-bouton--principal nv-bouton--large" disabled={occupe} aria-busy={occupe}>Jouer</button>
            </form>
        </Ecran>
    );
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

function Partie({ partie, config, pseudo, duPoste, joueurSuivant }) {
    const etat = usePartie(partie);
    const scenes = config.scenes;
    const [erreur, setErreur] = useState(null);
    // Choix de la scène au lancement (créateur, s'il y a plusieurs scènes) : promesse rendue à « Lancer la partie »
    const [lancement, setLancement] = useState(null);
    const [ecranEntree, setEcranEntree] = useState(null);

    const demarrerScene = async (s) => {
        const index = scenes.indexOf(s);
        await partie.demarrer(s.id, { epreuve: `/scenes/${index}/differences` });
        suivre('differences.started', { scene: s.id, mode: config.mode, joueurs: partie.etat().joueurs.length, groupe: partie.etat().groupe });
    };
    const seul = useRef(false); // « Jouer seul » : le « Retour » du choix de la scène ne mène pas à la salle d'attente
    const actions = useRef({});
    actions.current = {
        lancer: () => (scenes.length > 1 ? new Promise((resolve) => setLancement({ resolve, seul: seul.current })) : demarrerScene(scenes[0])),
    };
    const entree = useMemo(() => api.multijoueur.entree(partie, {
        nom: () => pseudo,
        jeu: '7 différences',
        lancer: () => actions.current.lancer(),
        // « Jouer seul » : une partie créée, puis lancée comme par le créateur (choix de la scène compris)
        seulChoisi: async () => {
            seul.current = true;
            try {
                await entreeRef.current.creer();
                if (partie.etat().etape === 'lobby') await entreeRef.current.lancer();
            } finally {
                seul.current = false;
            }
        },
    }), [partie, pseudo]);
    const entreeRef = useRef(entree);
    entreeRef.current = entree;
    useEffect(() => {
        setEcranEntree(entree.modele().ecran);
        const arret = entree.onChange((m) => setEcranEntree(m.ecran));
        entree.demarrer(); // ouvert par le lien partagé : directement dans la partie
        return arret;
    }, [entree]);
    // Partie quittée ou commencée pendant le choix de la scène : le choix se ferme
    useEffect(() => {
        if (lancement && etat.etape !== 'lobby') {
            lancement.resolve();
            setLancement(null);
        }
    }, [lancement, etat.etape]);

    // Partie fermée par le serveur pendant une veille (#609) : l'accueil le dit (écrans communs), sans l'erreur de l'action
    useEffect(() => { if (etat.fermee) setErreur(null); }, [etat.fermee]);

    /** « Rejouer seul » (#503) : nouvelle partie seul, tout de suite (choix de la scène s'il y en a plusieurs). */
    const rejouerSeul = () => partie.quitter().then(() => entree.jouerSeul());

    const agir = async (action) => {
        setErreur(null);
        try {
            return await action();
        } catch (e) {
            if (!erreurs.est(e, 'SESSION_INTROUVABLE') && !partie.etat().fermee) setErreur(erreurs.decrire(e).message); // sinon, l'accueil le dit (#609)
            return null;
        }
    };

    if (etat.etape === 'hors' || etat.etape === 'lobby') {
        const fermer = (resultat) => {
            lancement?.resolve(resultat);
            setLancement(null);
        };
        return (
            <>
                <div hidden={Boolean(lancement) && etat.etape === 'lobby'}><VueEntree entree={entree} /></div>
                {lancement && etat.etape === 'lobby' && <ChoixScene scenes={scenes} config={config} onLancer={(s) => fermer(demarrerScene(s))} {...retourDuChoix(entree, partie, lancement.seul, fermer)} />}
                {ecranEntree === 'choix' && !lancement && (
                    <main className="nv-conteneur sd-ecran sd-intro">
                        <p className="nv-doux">Compare les deux images et trouve les différences, seul contre le chrono ou à plusieurs.</p>
                        <p className="nv-doux">Mode : <strong>{config.mode === 'cooperatif' ? 'coopératif — trouve-les toutes avec les autres avant la fin du chrono' : 'course — le premier qui trouve une différence marque le point'}</strong></p>
                    </main>
                )}
            </>
        );
    }

    const indexScene = Math.max(0, scenes.findIndex((s) => s.id === etat.variante));
    return <Jeu partie={partie} etat={etat} scene={scenes[indexScene]} config={config} agir={agir} erreur={erreur} duPoste={duPoste} joueurSuivant={joueurSuivant} rejouerSeul={rejouerSeul} />;
}

/** « Retour » du choix : la salle d'attente à plusieurs ; seul, les autres jeux (l'entrée du jeu sur une borne). */
function retourDuChoix(entree, partie, seul, fermer) {
    if (!seul) return { retour: 'Retour', onRetour: () => fermer() };
    const sortie = entree.sortie();
    return { retour: sortie ?? 'Retour', onRetour: () => (sortie ? entree.versPortail() : partie.quitter()) };
}

/** Choix de la scène au lancement (créateur) : niveau (#166, s'il existe des scènes difficiles) puis scène. */
function ChoixScene({ scenes, config, onLancer, onRetour, retour }) {
    const niveauDe = (s) => (s.niveau === 'difficile' ? 'difficile' : 'facile');
    const niveaux = [...new Set(scenes.map(niveauDe))];
    const [niveau, setNiveau] = useState(niveauDe(scenes[0]));
    const [sceneId, setSceneId] = useState(scenes[0].id);
    const scenesDuNiveau = scenes.filter((s) => niveauDe(s) === niveau);
    const scene = scenes.find((s) => s.id === sceneId) ?? scenesDuNiveau[0];
    const titre = useRef(null);
    useEffect(() => titre.current?.focus(), []);
    const choisirNiveau = (n) => {
        setNiveau(n);
        const premiere = scenes.find((s) => niveauDe(s) === n);
        if (premiere) setSceneId(premiere.id);
    };
    return (
        <main className="nv-conteneur sd-ecran sd-lancement">
            <div className="sd-lancement__tete">
                <h1 className="sd-titre" ref={titre} tabIndex={-1}>Choisis la scène</h1>
                <p className="nv-doux">Mode {config.mode === 'cooperatif' ? 'coopératif' : 'course'}.</p>
            </div>
            {niveaux.length > 1 && (
                <div className="sd-niveaux" role="group" aria-label="Niveau de difficulté">
                    {['facile', 'difficile'].filter((n) => niveaux.includes(n)).map((n) => (
                        <button key={n} type="button" className={`nv-bouton${n === niveau ? ' nv-bouton--principal' : ''}`} aria-pressed={n === niveau} onClick={() => choisirNiveau(n)}>
                            {n === 'facile' ? 'Facile' : 'Difficile'}
                        </button>
                    ))}
                    <p className="nv-doux sd-niveau-aide">{niveau === 'difficile' ? 'Petits détails discrets : ouvre l’œil !' : 'Des objets entiers ont changé : idéal pour commencer.'}</p>
                </div>
            )}
            <div className="sd-scenes">
                {scenesDuNiveau.map((s) => (
                    <button key={s.id} type="button" className={`nv-carte nv-carte--interactive sd-vignette${s.id === scene.id ? ' sd-choisie' : ''}`} aria-pressed={s.id === scene.id} onClick={() => setSceneId(s.id)}>
                        <img src={s.image} alt="" loading="lazy" />
                        <span>{s.titre}</span>
                    </button>
                ))}
            </div>
            <div className="sd-lancement__actions">
                <button type="button" className="nv-bouton" onClick={onRetour}>{retour}</button>
                <button type="button" className="nv-bouton nv-bouton--principal sd-lancer" onClick={() => onLancer(scene)}>Lancer la partie</button>
            </div>
        </main>
    );
}

function Jeu({ partie, etat, scene, config, agir, erreur, duPoste, joueurSuivant, rejouerSeul }) {
    const [maintenant, setMaintenant] = useState(() => api.horloge.maintenant());
    const [rate, setRate] = useState(null);
    const [indice, setIndice] = useState(null);
    const [zoom, setZoom] = useState(1);
    const [annonce, setAnnonce] = useState('');
    // Viseur au clavier (#233), commun aux deux images ; sa position est annoncée à part du résultat
    const [viseur, setViseur] = useState(() => viseurInitial(scene));
    const [position, setPosition] = useState('');
    const deplacerViseur = (v) => {
        setViseur(v);
        setPosition(decrirePosition(v, scene));
    };
    const [gains, setGains] = useState(undefined);
    const jeu = etat.epreuve;
    const termine = etat.etape === 'terminee';
    // Fin de partie : 'jeu' (images seules, un instant), puis 'bilan' (résultat par-dessus) ⇄ 'images' (revoir les différences)
    const [vue, setVue] = useState(termine ? 'bilan' : 'jeu'); // page rechargée après la fin : le résultat tout de suite
    const plateau = useRef(null);
    const voirResultat = useRef(null);
    useEffect(() => {
        if (!termine) { setVue('jeu'); return undefined; }
        setZoom(1); // toutes les différences à l'écran
        const minuteur = setTimeout(() => setVue('bilan'), PAUSE_AVANT_BILAN);
        return () => clearTimeout(minuteur);
    }, [termine]);
    useEffect(() => {
        plateau.current.inert = vue === 'bilan'; // sous le résultat : ni clavier ni lecteur d'écran
        if (vue === 'images') voirResultat.current?.focus();
    }, [vue]);

    useEffect(() => {
        if (termine) return undefined;
        const minuteur = setInterval(() => setMaintenant(api.horloge.maintenant()), 250);
        return () => clearInterval(minuteur);
    }, [termine]);

    // Fin de partie : le serveur reprend score, erreurs, indices et victoire (gamification contrôlée)
    useEffect(() => {
        if (!termine || gains !== undefined) return;
        setGains(null);
        suivre('differences.completed', { scene: scene.id, groupe: etat.groupe, joueur: etat.moi }).then((g) => {
            setGains(g);
            if (config.modeBorne && !duPoste) api.auth.deconnecter();
        });
    }, [termine]);

    const trouvees = useMemo(() => (jeu ? jeu.resolus : []), [jeu]);
    const restant = jeu && jeu.echeance ? api.horloge.restant(jeu.echeance) : null;
    void maintenant;
    // Repère du journal (#440) : quand ce téléphone apprend une nouvelle trouvaille du groupe
    const dejaTrouvees = useRef(trouvees.length);
    useEffect(() => {
        repereTrouvees(api, { avant: dejaTrouvees.current, apres: trouvees.length, total: jeu ? jeu.total : 7 });
        dejaTrouvees.current = trouvees.length;
    }, [trouvees.length]);

    const cliquer = (point) => agir(async () => {
        if (termine) return;
        const r = await partie.verifier(point);
        const resultat = resultatVerification(r);
        setAnnonce(resultat.annonce);
        repereClic(api, { type: resultat.type, index: r?.index ?? null });
        if (resultat.type === 'trouve') {
            setIndice((i) => (i && i.index === r.index ? null : i));
            suivre('differences.found', { scene: scene.id, index: r.index, deja: false });
        } else if (resultat.type === 'rate') {
            setRate({ ...point, cle: Date.now() });
            suivre('differences.missed', { scene: scene.id });
        }
    });
    const demanderIndice = () => agir(async () => {
        const i = await partie.indice();
        setIndice(i);
        setAnnonce('Indice : une différence se cache dans la zone en pointillés.');
        suivre('differences.hint', { scene: scene.id });
    });

    const moi = etat.joueurs.find((j) => j.moi) || { score: 0, erreurs: 0, indices: 0 };
    const compteur = compteurArcade({ trouvees: trouvees.length, total: jeu ? jeu.total : 7, restant, erreurs: moi.erreurs, termine });

    const alerte = erreur && <p className="nv-alerte nv-alerte--erreur sd-erreur" role="alert">{erreur}</p>;

    // Écran de jeu (#427, partie 3/4) : score façon arcade entre les coins Navinum, une ligne d'annonce réservée, les
    // deux images, les outils (zoom, indice) en boutons-icônes. Tout tient dans l'écran, sans défilement.
    // Fin de partie : le résultat se pose sur les images, qu'on peut revoir avec leurs repères.
    return (
        <>
        <main className="sd-jeu" ref={plateau}>
            <header className="sd-hud">
                <p className={`nv-arcade sd-arcade${compteur.urgent ? ' sd-arcade--urgent' : ''}`} role="img" aria-label={compteur.libelle}>
                    <BlocArcade libelle="Trouvées" valeur={compteur.trouvees} />
                    {compteur.temps && <BlocArcade libelle="Temps" valeur={compteur.temps} classe="sd-arcade__temps" />}
                    <BlocArcade libelle="Erreurs" valeur={compteur.erreurs} />
                </p>
            </header>
            <h1 className="sd-titre sd-titre-scene">{scene.titre}{scene.niveau === 'difficile' && <span className="nv-badge sd-badge-niveau">Difficile</span>}</h1>
            <p className="sd-annonce" aria-live="polite">{vue === 'jeu' ? annonce : ''}</p>
            <p className="sd-position nv-lecteur" aria-live="polite">{position}</p>
            <p className="sd-consigne nv-doux">{config.mode === 'cooperatif'
                ? 'Avec ton équipe, touche les différences sur l’une ou l’autre image. Un mauvais clic coûte des points.'
                : 'Touche une différence sur l’une ou l’autre image : le premier qui la trouve marque. Un mauvais clic coûte des points.'}</p>
            <p id="sd-aide-clavier" className="nv-petit nv-doux sd-aide-clavier">Au clavier : flèches pour déplacer le viseur (Maj pour un pas fin, Origine pour le recentrer), Entrée ou Espace pour désigner une différence.</p>

            <div className="sd-images" style={{ '--sd-zoom': zoom }}>
                <Scene image={scene.image} alt={`Image d'origine : ${scene.texteAlternatif || scene.titre}`} scene={scene} trouvees={trouvees} rate={rate} indice={termine ? null : indice} onPoint={cliquer} desactive={termine}
                    viseur={viseur} onViseur={deplacerViseur} aide="sd-aide-clavier" />
                <Scene image={scene.imageModifiee} alt={`Image modifiée : ${scene.texteAlternatif || scene.titre}`} scene={scene} trouvees={trouvees} rate={rate} indice={termine ? null : indice} onPoint={cliquer} desactive={termine}
                    viseur={viseur} onViseur={deplacerViseur} aide="sd-aide-clavier" />
            </div>
            <div className="sd-outils" role="group" aria-label="Outils">
                <button type="button" className="sd-outil" onClick={() => setZoom((z) => Math.min(2.5, z + 0.5))} disabled={zoom >= 2.5} aria-label="Agrandir les images"><Icone nom="plus" /></button>
                <button type="button" className="sd-outil" onClick={() => setZoom((z) => Math.max(1, z - 0.5))} disabled={zoom <= 1} aria-label="Réduire les images"><Icone nom="moins" /></button>
                {!termine && <button type="button" className="sd-outil" onClick={demanderIndice} aria-label="Indice (coûte des points)" title="Un indice coûte des points"><Icone nom="indice" /></button>}
                {/* Sortie pendant le jeu (#532) : la partie est quittée (plus de reprise), retour à l'entrée */}
                {!termine && <button type="button" className="sd-outil" onClick={() => agir(() => partie.quitter())} aria-label="Quitter la partie" title="Quitter la partie"><Icone nom="quitter" /></button>}
                {vue === 'images' && <button type="button" ref={voirResultat} className="nv-bouton nv-bouton--principal sd-voir-resultat" onClick={() => setVue('bilan')} aria-label="Voir mon résultat">
                    <span className="sd-voir-resultat__long">Voir mon résultat</span><span className="sd-voir-resultat__court">Résultat</span>
                </button>}
            </div>
            {scene.credit && <p className="nv-petit nv-doux sd-credit">{scene.credit}</p>}
        </main>
        {alerte}
        {termine && vue !== 'jeu' && (
            <div className="sd-fini" hidden={vue === 'images'}>
                <Fin etat={etat} gains={gains} partie={partie} visible={vue === 'bilan'} revoir={() => setVue('images')} borne={Boolean(config.modeBorne)} duPoste={duPoste} joueurSuivant={joueurSuivant} rejouerSeul={rejouerSeul} credit={scene.credit} />
            </div>
        )}
        </>
    );
}

/** Un bloc du compteur arcade (classes nv-arcade du thème). */
function BlocArcade({ libelle, valeur, classe = '' }) {
    return (
        <span className={`nv-arcade__score ${classe}`}>
            <span className="nv-arcade__libelle">{libelle}</span>
            <span className="nv-arcade__chiffres">{valeur}</span>
        </span>
    );
}

/** Icônes des outils (trait, couleur du texte). */
function Icone({ nom }) {
    const traces = {
        plus: <><circle cx="10.5" cy="10.5" r="6.5" /><path d="M15.5 15.5L21 21M10.5 7.5v6M7.5 10.5h6" /></>,
        moins: <><circle cx="10.5" cy="10.5" r="6.5" /><path d="M15.5 15.5L21 21M7.5 10.5h6" /></>,
        quitter: <><path d="M14 4h5v16h-5" /><path d="M10 8l-4 4 4 4M6 12h10" /></>,
        indice: <><path d="M9 18h6M10 21h4" /><path d="M12 3a6 6 0 0 0-3.6 10.8c.7.5 1.1 1.3 1.1 2.2h5c0-.9.4-1.7 1.1-2.2A6 6 0 0 0 12 3z" /></>,
    };
    return <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">{traces[nom]}</svg>;
}

/** Score final façon arcade (`api.arcade`), qui défile jusqu'aux points du joueur. */
function ScoreFinal({ points }) {
    const ref = useRef(null);
    useEffect(() => {
        const compteur = api.arcade.creer(ref.current, { libelle: 'Points', chiffres: 4 });
        compteur.score(points);
        return () => compteur.detruire();
    }, [points]);
    return <div ref={ref} className="sd-fin__score" />;
}

/**
 * Écran de fin (#453), comme les autres jeux après #427 : résultat, score final en compteur arcade, différences
 * trouvées et durée, classement à plusieurs, « Rejouer » (« Joueur suivant » en borne) et « Autres jeux »
 * (« Terminer » pour le joueur d'un écran du musée, #5), puis les gains (sous les boutons :
 * leur arrivée ne décale rien). Partie jouée seul (hors borne) : panneau « Rejouer avec d'autres » (#503) à la place des
 * boutons. « Revoir les différences » replie le résultat (`revoir`). Résultat annoncé (`role="status"`), focus sur « Rejouer » (« Rejouer seul »), sans faire défiler le résultat.
 */
function Fin({ etat, gains, partie, visible, revoir, borne, duPoste, joueurSuivant, rejouerSeul, credit }) {
    const bilan = bilanFin({ joueurs: etat.joueurs, epreuve: etat.epreuve, debut: etat.debut, gagnant: etat.gagnant, victoire: etat.victoire });
    // Lu une fois : le coéquipier qui quitte ensuite l'écran de fin ne change pas les boutons de celui qui reste
    const [avecDautres] = useState(() => !borne && api.multijoueur.equipe.joueeSeul(etat));
    const suivant = borne && !duPoste;
    const suite = useRef(null);
    useEffect(() => { if (visible) suite.current?.querySelector(avecDautres ? '[data-cle="seul"]' : 'button')?.focus({ preventScroll: avecDautres }); }, [visible]);
    return (
        <section className="nv-panneau nv-pile sd-fin nv-pop" aria-labelledby="sd-fin-titre">
            <p className="nv-lecteur" role="status">{bilan.annonce}</p>
            <h2 id="sd-fin-titre" className={bilan.succes ? 'nv-titre-succes' : ''}>{bilan.titre}</h2>
            <div className="sd-fin__bilan" aria-hidden="true">
                <ScoreFinal points={bilan.points} />
                <p className="nv-arcade sd-fin__details">
                    <BlocArcade libelle="Trouvées" valeur={`${bilan.trouvees}/${bilan.total}`} />
                    {bilan.duree && <BlocArcade libelle="Durée" valeur={bilan.duree} />}
                </p>
            </div>
            <button type="button" className="nv-bouton sd-fin__revoir" onClick={revoir}>{bilan.trouvees > 0 ? 'Revoir les différences' : 'Revoir les images'}</button>
            {bilan.plusieurs && (
                <table className="sd-classement">
                    <caption className="nv-lecteur">Classement</caption>
                    <thead><tr><th scope="col">Joueur</th><th scope="col">Points</th><th scope="col">Trouvées</th><th scope="col">Mauvais clics</th><th scope="col">Indices</th></tr></thead>
                    <tbody>{bilan.classement.map((j) => <tr key={j.nom} className={j.moi ? 'sd-classement__moi' : ''}><th scope="row">{j.nom}{j.moi ? ' (toi)' : ''}</th><td>{j.points}</td><td>{j.score}</td><td>{j.erreurs}</td><td>{j.indices}</td></tr>)}</tbody>
                </table>
            )}
            <div ref={suite} className={avecDautres ? 'sd-fin__rejouer' : 'sd-fin__actions'}>
                {avecDautres ? <PanneauRejouer partie={partie} seul={rejouerSeul} /> : (
                    <>
                        <button type="button" className="nv-bouton nv-bouton--principal" onClick={() => partie.quitter().then(() => suivant && joueurSuivant())}>{suivant ? 'Joueur suivant' : 'Rejouer'}</button>
                        {duPoste
                            ? <button type="button" className="nv-bouton" onClick={() => api.poste.terminer()}>Terminer</button>
                            : <button type="button" className="nv-bouton" onClick={() => api.bandeau.retourPortail()}>{api.bandeau.libelleRetour()}</button>}
                    </>
                )}
            </div>
            <div className="sd-fin__gains" aria-live="polite">
                {gains && (
                    <>
                        {gains.xp.length > 0 && (
                            <div className="nv-rangee sd-gains">
                                {gains.xp.map((x, i) => <span key={i} className="nv-badge nv-badge--xp">+{x.points} XP {x.typologie}</span>)}
                            </div>
                        )}
                        {gains.medailles.length > 0 && (
                            <ul className="sd-medailles" aria-label="Médailles gagnées">
                                {gains.medailles.map((m) => (
                                    <li key={m.libelle} className="nv-carte sd-medaille">
                                        <span className="nv-medaille nv-pop" aria-hidden="true">{m.image ? <img src={new URL(m.image, api.config.baseURL).href} alt="" /> : '🏅'}</span>
                                        <span><strong>{m.libelle}</strong><br /><span className="nv-petit nv-doux">{m.description}</span></span>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </>
                )}
            </div>
            {credit && <p className="nv-petit nv-doux sd-fin__credit">{credit}</p>}
        </section>
    );
}
