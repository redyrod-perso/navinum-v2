import React, { useEffect, useMemo, useRef, useState } from 'react';
import Scene from './Scene.jsx';
import { decrirePosition, viseurInitial } from './logique/viseur.js';
import { classement as classer, formatDuree, resultatVerification } from './logique/partie.js';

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

export default function App() {
    const [chargement, setChargement] = useState({ config: null, ctx: null, manifest: null, erreur: null });
    const partieRef = useRef(null);
    const [pseudo, setPseudo] = useState('');
    const [groupes, setGroupes] = useState([]);
    const [groupe, setGroupe] = useState('');
    const [sceneId, setSceneId] = useState(null);
    const [erreur, setErreur] = useState(null);
    const [occupe, setOccupe] = useState(false);

    // Configuration (lancement ?nv=, sinon configuration de l'interactif) : scènes sans les différences (secrètes)
    useEffect(() => {
        api.horloge.synchroniser(); // chrono commun : heure du serveur
        api.configuration.charger()
            .then(({ config, ctx, manifest }) => {
                partieRef.current = api.multijoueur.partie({ interactif: manifest?.id });
                setChargement({ config, ctx, manifest, erreur: (config.scenes || []).length ? null : 'Aucune scène n’est configurée pour ce jeu.' });
                setSceneId(config.scenes?.[0]?.id ?? null);
                if (!config.modeBorne) {
                    api.auth.exigerJoueur().then((j) => setPseudo(j.pseudo))
                        // Joueur impossible à remettre (ouvert sans le portail, #173) : message au lieu d'une boucle
                        .catch((e) => setChargement((c) => ({ ...c, erreur: erreurs.decrire(e).message })));
                }
                // Bandeau Navinum (#150) : joueur, score, XP, médailles et notifications du groupe
                if (config.bandeau !== false) api.bandeau.afficher();
            })
            .catch((e) => setChargement((c) => ({ ...c, erreur: erreurs.decrire(e).message })));
    }, []);

    useEffect(() => {
        api.multijoueur.groupes.lister().then((liste) => setGroupes(liste.map((g) => g.nom))).catch(() => {});
        return api.multijoueur.groupes.onCree((g) => setGroupes((l) => (l.includes(g.nom) ? l : [...l, g.nom])));
    }, []);

    const { config, erreur: erreurChargement } = chargement;
    if (erreurChargement) return <Ecran><p className="nv-alerte nv-alerte--erreur" role="alert">{erreurChargement}</p></Ecran>;
    if (!config || !partieRef.current) return <Ecran><p className="nv-doux" aria-live="polite">Chargement…</p></Ecran>;

    return <Partie partie={partieRef.current} config={config} pseudo={pseudo} setPseudo={setPseudo} groupes={groupes}
        groupe={groupe} setGroupe={setGroupe} sceneId={sceneId} setSceneId={setSceneId}
        erreur={erreur} setErreur={setErreur} occupe={occupe} setOccupe={setOccupe} />;
}

function Ecran({ children }) {
    return <main className="nv-conteneur sd-ecran"><h1 className="sd-titre">7 différences</h1>{children}</main>;
}

function Partie(props) {
    const { partie, config, pseudo, setPseudo, groupes, groupe, setGroupe, sceneId, setSceneId, erreur, setErreur, occupe, setOccupe } = props;
    const etat = usePartie(partie);
    const scenes = config.scenes;
    const indexScene = Math.max(0, scenes.findIndex((s) => s.id === (etat.variante || sceneId)));
    const scene = scenes[indexScene];
    // Niveaux proposés (#166) : facile par défaut ; le choix n'apparaît que s'il existe des scènes difficiles
    const niveauDe = (s) => (s.niveau === 'difficile' ? 'difficile' : 'facile');
    const niveaux = [...new Set(scenes.map(niveauDe))];
    const [niveau, setNiveau] = useState(niveauDe(scene));
    const scenesDuNiveau = scenes.filter((s) => niveauDe(s) === niveau);
    const choisirNiveau = (n) => {
        setNiveau(n);
        const premiere = scenes.find((s) => niveauDe(s) === n);
        if (premiere) setSceneId(premiere.id);
    };

    const agir = async (action) => {
        setErreur(null);
        setOccupe(true);
        try {
            return await action();
        } catch (e) {
            setErreur(erreurs.decrire(e).message);
            return null;
        } finally {
            setOccupe(false);
        }
    };

    const rejoindre = (e) => {
        e.preventDefault();
        agir(async () => {
            if (config.modeBorne) await api.auth.connecter({ pseudo, memoriser: false });
            await partie.rejoindre(groupe, pseudo);
        });
    };
    const demarrer = () => agir(async () => {
        await partie.demarrer(scene.id, { epreuve: `/scenes/${indexScene}/differences` });
        suivre('differences.started', { scene: scene.id, mode: config.mode, joueurs: etat.joueurs.length, groupe: etat.groupe });
    });

    if (etat.etape === 'hors') {
        return (
            <Ecran>
                <p className="nv-doux">Comparez les deux images et trouvez les différences, seul contre le chrono ou à plusieurs.</p>
                <form className="nv-panneau nv-pile" onSubmit={rejoindre}>
                    <label className="nv-champ">Votre nom
                        <input className="nv-saisie" value={pseudo} onChange={(e) => setPseudo(e.target.value)} readOnly={!config.modeBorne && Boolean(pseudo)} required maxLength={40} />
                    </label>
                    <label className="nv-champ">Groupe
                        <input className="nv-saisie" list="sd-groupes" value={groupe} onChange={(e) => setGroupe(e.target.value)} placeholder="Nom du groupe (choisi ou nouveau)" required maxLength={100} />
                        <datalist id="sd-groupes">{groupes.map((g) => <option key={g} value={g} />)}</datalist>
                    </label>
                    {erreur && <p className="nv-alerte nv-alerte--erreur" role="alert">{erreur}</p>}
                    <button className="nv-bouton nv-bouton--principal nv-bouton--large" disabled={occupe}>Rejoindre le groupe</button>
                </form>
            </Ecran>
        );
    }

    if (etat.etape === 'lobby') {
        return (
            <Ecran>
                <section className="nv-panneau nv-pile sd-lobby">
                    <div className="nv-pile sd-lobby-groupe">
                    <h2>Groupe « {etat.groupe} »</h2>
                    <p className="nv-doux">Mode : <strong>{config.mode === 'cooperatif' ? 'coopératif — trouvez-les toutes ensemble avant la fin du chrono' : 'course — le premier qui trouve une différence marque le point'}</strong></p>
                    <ul className="sd-joueurs" aria-label="Joueurs du groupe">
                        {etat.joueurs.map((j) => {
                            const absent = etat.presents.length > 0 && !etat.presents.includes(j.nom);
                            return <li key={j.nom} className={absent ? 'sd-absent' : ''}>{j.leader ? '👑' : '👤'} {j.nom}{j.moi ? ' (vous)' : ''}{absent ? ' — déconnecté' : ''}</li>;
                        })}
                    </ul>
                    {etat.leader && niveaux.length > 1 && (
                                <div className="sd-niveaux" role="group" aria-label="Niveau de difficulté">
                                    {['facile', 'difficile'].filter((n) => niveaux.includes(n)).map((n) => (
                                        <button key={n} type="button" className={`nv-bouton${n === niveau ? ' nv-bouton--principal' : ''}`} aria-pressed={n === niveau} onClick={() => choisirNiveau(n)}>
                                            {n === 'facile' ? 'Facile' : 'Difficile'}
                                        </button>
                                    ))}
                                    <p className="nv-doux sd-niveau-aide">{niveau === 'difficile' ? 'Petits détails discrets : ouvrez l’œil !' : 'Des objets entiers ont changé : idéal pour commencer.'}</p>
                                </div>
                    )}
                    </div>
                    <div className="nv-pile sd-lobby-scene">
                    {etat.leader ? (
                        <>
                            <h3>Choisissez la scène</h3>
                            <div className="sd-scenes">
                                {scenesDuNiveau.map((s) => (
                                    <button key={s.id} type="button" className={`nv-carte nv-carte--interactive sd-vignette${s.id === scene.id ? ' sd-choisie' : ''}`} aria-pressed={s.id === scene.id} onClick={() => setSceneId(s.id)}>
                                        <img src={s.image} alt="" loading="lazy" />
                                        <span>{s.titre}</span>
                                    </button>
                                ))}
                            </div>
                            <button className="nv-bouton nv-bouton--principal nv-bouton--large sd-lancer" disabled={occupe} onClick={demarrer}>Lancer la partie</button>
                        </>
                    ) : <p className="nv-doux" aria-live="polite">Le leader choisit la scène et lance la partie…</p>}
                    {erreur && <p className="nv-alerte nv-alerte--erreur" role="alert">{erreur}</p>}
                    <button className="nv-bouton nv-bouton--discret" onClick={() => partie.quitter()}>Quitter le groupe</button>
                    </div>
                </section>
            </Ecran>
        );
    }

    return <Jeu partie={partie} etat={etat} scene={scene} config={config} agir={agir} erreur={erreur} />;
}

function Jeu({ partie, etat, scene, config, agir, erreur }) {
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
            if (config.modeBorne) api.auth.deconnecter();
        });
    }, [termine]);

    const trouvees = useMemo(() => (jeu ? jeu.resolus : []), [jeu]);
    const restant = jeu && jeu.echeance ? api.horloge.restant(jeu.echeance) : null;
    void maintenant;

    const cliquer = (point) => agir(async () => {
        if (termine) return;
        const r = await partie.verifier(point);
        const resultat = resultatVerification(r);
        setAnnonce(resultat.annonce);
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
    const classement = classer(etat.joueurs);

    return (
        <main className={`sd-jeu${termine ? ' sd-jeu--termine' : ''}`}>
            <header className="sd-barre">
                <h1 className="sd-titre">{scene.titre}{scene.niveau === 'difficile' && <span className="nv-badge sd-badge-niveau">Difficile</span>}</h1>
                <div className="sd-compteurs" aria-live="off">
                    <span className="nv-badge" title="Différences trouvées">🔎 {trouvees.length} / {jeu ? jeu.total : 7}</span>
                    {restant !== null && <span className={`nv-badge${restant < 20000 && !termine ? ' sd-urgent' : ''}`} title="Temps restant (horloge commune)">⏱ {formatDuree(restant)}</span>}
                    <span className="nv-badge" title="Vos mauvais clics">✗ {moi.erreurs}</span>
                </div>
                <div className="sd-outils">
                    <button className="nv-bouton nv-bouton--discret" onClick={() => setZoom((z) => Math.min(2.5, z + 0.5))} aria-label="Agrandir les images">＋</button>
                    <button className="nv-bouton nv-bouton--discret" onClick={() => setZoom((z) => Math.max(1, z - 0.5))} aria-label="Réduire les images">－</button>
                    {!termine && <button className="nv-bouton" onClick={demanderIndice} title="Un indice coûte des points">💡 Indice</button>}
                </div>
            </header>
            <p className="sd-consigne nv-doux">{termine ? '' : (config.mode === 'cooperatif'
                ? 'Ensemble, touchez les différences sur l’une ou l’autre image. Un mauvais clic coûte des points.'
                : 'Touchez une différence sur l’une ou l’autre image : le premier qui la trouve marque. Un mauvais clic coûte des points.')}</p>
            <p className="sd-annonce" aria-live="polite">{annonce}</p>
            <p className="sd-position nv-lecteur" aria-live="polite">{position}</p>
            {!termine && <p id="sd-aide-clavier" className="nv-petit nv-doux sd-aide-clavier">Au clavier : flèches pour déplacer le viseur (Maj pour un pas fin, Origine pour le recentrer), Entrée ou Espace pour désigner une différence.</p>}
            {erreur && <p className="nv-alerte nv-alerte--erreur" role="alert">{erreur}</p>}

            <div className="sd-images" style={{ '--sd-zoom': zoom }}>
                <Scene image={scene.image} alt={`Image d'origine : ${scene.texteAlternatif || scene.titre}`} scene={scene} trouvees={trouvees} rate={rate} indice={indice} onPoint={cliquer} desactive={termine}
                    viseur={viseur} onViseur={deplacerViseur} aide="sd-aide-clavier" />
                <Scene image={scene.imageModifiee} alt={`Image modifiée : ${scene.texteAlternatif || scene.titre}`} scene={scene} trouvees={trouvees} rate={rate} indice={indice} onPoint={cliquer} desactive={termine}
                    viseur={viseur} onViseur={deplacerViseur} aide="sd-aide-clavier" />
            </div>
            {scene.credit && <p className="nv-petit nv-doux sd-credit">{scene.credit}</p>}

            {termine && <Fin etat={etat} gains={gains} classement={classement} partie={partie} />}

            <section className="nv-panneau sd-anecdotes" aria-label="Différences trouvées">
                <h2>Ce que vous avez découvert</h2>
                {trouvees.length === 0 && <p className="nv-doux">Chaque différence trouvée dévoile une anecdote.</p>}
                <ol>
                    {trouvees.map((t) => (
                        <li key={t.index} className="nv-apparition">
                            <strong>{t.revele.libelle}</strong> <span className="nv-petit nv-doux">— trouvée par {t.joueur}</span>
                            {t.revele.anecdote && <p>{t.revele.anecdote}</p>}
                        </li>
                    ))}
                </ol>
            </section>
        </main>
    );
}

function Fin({ etat, gains, classement, partie }) {
    const jeu = etat.epreuve;
    const titre = jeu.mode === 'cooperatif'
        ? (jeu.resultat === 'gagne' ? 'Bravo, toutes les différences trouvées ensemble !' : 'Temps écoulé : il en restait à trouver…')
        : (etat.gagnant ? (etat.victoire ? 'Vous avez gagné la course !' : `${etat.gagnant} gagne la course`) : 'Égalité !');
    return (
        <section className="nv-panneau nv-pile sd-fin nv-pop" aria-live="polite">
            <h2 className={etat.victoire ? 'nv-titre-succes' : ''}>{titre}</h2>
            <table className="sd-classement">
                <thead><tr><th scope="col">Joueur</th><th scope="col">Trouvées</th><th scope="col">Mauvais clics</th><th scope="col">Indices</th></tr></thead>
                <tbody>{classement.map((j) => <tr key={j.nom}><th scope="row">{j.nom}{j.moi ? ' (vous)' : ''}</th><td>{j.score}</td><td>{j.erreurs}</td><td>{j.indices}</td></tr>)}</tbody>
            </table>
            {gains && (
                <>
                    <div className="nv-rangee sd-gains">
                        {gains.xp.map((x, i) => <span key={i} className="nv-badge nv-badge--xp">+{x.points} XP {x.typologie}</span>)}
                    </div>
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
            <button className="nv-bouton nv-bouton--principal" onClick={() => partie.quitter()}>Nouvelle partie</button>
        </section>
    );
}
