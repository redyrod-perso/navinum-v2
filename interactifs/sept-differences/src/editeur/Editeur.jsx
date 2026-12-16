import React, { useEffect, useMemo, useRef, useState } from 'react';
import Scene from '../Scene.jsx';
import Plan from './Plan.jsx';
import { viseurInitial } from '../logique/viseur.js';
import {
    PAS_RAYON, ajouterScene, controler, decaler, modifier, modifierScene, poser, redimensionner, retirer, retirerScene,
    tolerance, toucher, zonesPourLaConfiguration,
} from '../logique/editeur.js';

/*
 * Éditeur des scènes et des zones des 7 différences (#412), ouvert par l'admin dans l'onglet « Éditeur du jeu »
 * (x-navinum.editeur du manifeste, #411). Il ne parle qu'à l'admin, par api.editeur :
 * - lire() : la configuration en cours dans l'admin ; les zones (secrètes) arrivent en clair car le manifeste le
 *   déclare (`"secrets": true`) : elles ne vont que de l'admin à cette page et retour, puis au serveur ;
 * - choisirMedia() : la médiathèque de l'admin, pour les deux images ;
 * - proposer(config) : la configuration complète, reportée dans les onglets ; l'admin rend les erreurs du schéma.
 *   Rien n'est enregistré avant « Enregistrer » dans l'admin, et le serveur valide encore tout.
 */

const MASQUE = '•••';
const zonesDe = (scene) => (Array.isArray(scene?.differences) ? scene.differences : []);

/** Adresse d'une image : celle donnée par l'admin (médiathèque), sinon relative au dossier du jeu (page dans editeur/). */
function adresse(valeur, medias) {
    if (!valeur) return '';
    if (medias[valeur]) return medias[valeur];
    try { return new URL(valeur, new URL('../', window.location.href)).href; } catch (e) { return ''; }
}

/** Dimensions naturelles d'une image (largeur et hauteur de référence d'une nouvelle scène). */
const dimensions = (src) => new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img.naturalWidth && img.naturalHeight ? { largeur: img.naturalWidth, hauteur: img.naturalHeight } : null);
    img.onerror = () => resolve(null);
    img.src = src;
});

export default function Editeur({ api }) {
    const [etat, setEtat] = useState({ charge: false, erreur: null });
    const [config, setConfig] = useState(null);
    const [scenes, setScenes] = useState([]);
    const [medias, setMedias] = useState({});
    const [tol, setTol] = useState(0);
    const [erreursAdmin, setErreursAdmin] = useState([]);
    const [courante, setCourante] = useState(0);
    const [choisie, setChoisie] = useState(-1);
    const [apercu, setApercu] = useState(null);
    const [annonce, setAnnonce] = useState('');
    const [aRetirer, setARetirer] = useState(false);
    const listeErreurs = useRef(null);

    useEffect(() => {
        if (!api.editeur.disponible()) {
            setEtat({ charge: true, erreur: 'Cet éditeur s’ouvre depuis l’admin de Navinum (configuration de l’interactif ou de l’étape, onglet « Éditeur du jeu »).' });
            return undefined;
        }
        const retrait = api.editeur.valide((liste) => setErreursAdmin(liste));
        api.editeur.lire().then((lu) => {
            setConfig(lu.config);
            setScenes(Array.isArray(lu.config.scenes) ? lu.config.scenes : []);
            setMedias(lu.medias || {});
            setTol(tolerance(lu.schema));
            setErreursAdmin(lu.erreurs || []);
            setEtat({ charge: true, erreur: null });
        }).catch((e) => setEtat({ charge: true, erreur: e.message }));
        return retrait;
    }, [api]);

    const scene = scenes[courante] ?? null;
    const zones = zonesDe(scene);
    const controle = useMemo(() => (scene ? controler(scene) : []), [scene]);

    const changerScene = (champs) => setScenes((s) => modifierScene(s, courante, champs));
    /** Nouvelles zones (liste, ou fonction des zones actuelles), avec une annonce facultative. */
    const changerZones = (zonesOuFn, message) => {
        setScenes((s) => modifierScene(s, courante, { differences: typeof zonesOuFn === 'function' ? zonesOuFn(zonesDe(s[courante])) : zonesOuFn }));
        if (message) setAnnonce(message);
    };
    const ouvrirScene = (i) => { setCourante(i); setChoisie(-1); setApercu(null); setARetirer(false); };

    const choisirImage = async (champ) => {
        const choix = await api.editeur.choisirMedia({ actuel: scene[champ] || null });
        if (!choix) return;
        const valeur = choix.valeur;
        if (choix.adresse) setMedias((m) => ({ ...m, [valeur]: choix.adresse }));
        changerScene({ [champ]: valeur });
        if ('image' === champ && valeur) {
            const d = await dimensions(choix.adresse || adresse(valeur, medias));
            if (d) {
                changerScene(d);
                setAnnonce(`Image d’origine choisie : ${d.largeur} × ${d.hauteur} pixels.`);
            }
        }
    };

    const clavier = (e) => {
        if (e.altKey || e.ctrlKey || e.metaKey) return;
        const z = zones[choisie];
        const fin = e.shiftKey;
        const fleches = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
        if ('Enter' === e.key || ' ' === e.key) {
            const centre = viseurInitial(scene);
            const nouvelles = poser(zones, centre, scene);
            changerZones(nouvelles, `Différence ${nouvelles.length} posée au centre : flèches pour la déplacer, + et − pour son rayon.`);
            setChoisie(nouvelles.length - 1);
        } else if (z && fleches[e.key]) {
            const [dx, dy] = fleches[e.key];
            const apres = decaler(zones, choisie, dx, dy, scene, { fin });
            changerZones(apres, `Différence ${choisie + 1} : x ${apres[choisie].x}, y ${apres[choisie].y}.`);
        } else if (z && ['+', '=', '-', '−'].includes(e.key)) {
            const apres = redimensionner(zones, choisie, z.r + ('+' === e.key || '=' === e.key ? 1 : -1) * PAS_RAYON * (fin ? 1 : 3), scene);
            changerZones(apres, `Différence ${choisie + 1} : rayon ${apres[choisie].r}.`);
        } else if (z && ('Delete' === e.key || 'Backspace' === e.key)) {
            changerZones(retirer(zones, choisie), `Différence ${choisie + 1} retirée.`);
            setChoisie(-1);
        } else if (zones.length && 'PageDown' === e.key) {
            const i = (choisie + 1) % zones.length;
            setChoisie(i);
            setAnnonce(`Différence ${i + 1} choisie : ${zones[i].libelle || 'sans libellé'}.`);
        } else if (zones.length && 'PageUp' === e.key) {
            const i = (choisie - 1 + zones.length) % zones.length;
            setChoisie(i);
            setAnnonce(`Différence ${i + 1} choisie : ${zones[i].libelle || 'sans libellé'}.`);
        } else {
            return;
        }
        e.preventDefault();
    };

    const reporter = async () => {
        const propres = scenes.map((s) => (Array.isArray(s.differences) ? { ...s, differences: zonesPourLaConfiguration(s.differences) } : s));
        const proposee = { ...config, scenes: propres };
        try {
            const { erreurs } = await api.editeur.proposer(proposee);
            setConfig(proposee);
            setErreursAdmin(erreurs);
            setAnnonce(erreurs.length ? `${erreurs.length} réglage(s) à corriger.` : 'Reporté dans l’admin : pensez à enregistrer.');
            if (erreurs.length) listeErreurs.current?.focus();
        } catch (e) {
            setErreursAdmin([e.message]);
        }
    };

    // --- Aperçu : la scène comme dans le jeu, vérifiée ici (sans partie ni score) ---
    const jouer = () => { setApercu({ trouvees: [], rate: null, viseur: viseurInitial(scene) }); setAnnonce('Aperçu : touchez les différences.'); };
    const cliquerApercu = (p) => {
        const i = toucher(zones, p, tol);
        if (i < 0) {
            setApercu((a) => ({ ...a, rate: { ...p, cle: Date.now() } }));
            setAnnonce('Raté.');
        } else if (!apercu.trouvees.some((t) => t.index === i)) {
            setApercu((a) => ({ ...a, rate: null, trouvees: [...a.trouvees, { index: i, revele: zones[i] }] }));
            setAnnonce(`Trouvée : ${zones[i].libelle || `différence ${i + 1}`} (${apercu.trouvees.length + 1} sur ${zones.length}).`);
        } else {
            setAnnonce('Déjà trouvée.');
        }
    };

    if (!etat.charge) return <main className="sde"><p className="nv-doux">Chargement…</p></main>;
    if (etat.erreur) return <main className="sde"><p className="nv-alerte nv-alerte--erreur" role="alert">{etat.erreur}</p></main>;

    const z = zones[choisie];
    const masquees = scene && MASQUE === scene.differences;
    return (
        <main className="sde">
            <h1 className="sde-titre">Scènes et différences</h1>
            <p className="nv-doux sde-intro">Choisissez les deux images, posez les zones, essayez la scène, puis « Reporter dans l’admin » et enregistrez dans l’admin.</p>

            {erreursAdmin.length > 0 && (
                <div className="nv-alerte nv-alerte--erreur" role="alert" tabIndex={-1} ref={listeErreurs}>
                    <p>À corriger (vérifié par l’admin et le serveur) :</p>
                    <ul>{erreursAdmin.map((m, i) => <li key={i}>{m}</li>)}</ul>
                </div>
            )}

            <nav className="nv-rangee sde-scenes" aria-label="Scènes">
                {scenes.map((s, i) => (
                    <button key={i} type="button" className={`nv-bouton${i === courante ? ' nv-bouton--principal' : ''}`} aria-pressed={i === courante} onClick={() => ouvrirScene(i)}>
                        {s.titre || s.id || `Scène ${i + 1}`}{'difficile' === s.niveau ? ' · difficile' : ''}
                    </button>
                ))}
                <button type="button" className="nv-bouton nv-bouton--discret" onClick={() => { setScenes((s) => ajouterScene(s)); ouvrirScene(scenes.length); setAnnonce('Scène ajoutée.'); }}>+ Ajouter une scène</button>
            </nav>

            {!scene && <p className="nv-alerte">Aucune scène : ajoutez-en une.</p>}
            {scene && (
                <section className="sde-scene" aria-label={`Scène ${scene.titre || courante + 1}`}>
                    <div className="sde-champs">
                        <label className="nv-champ"><span>Identifiant</span><input className="nv-saisie" value={scene.id} maxLength={40} onChange={(e) => changerScene({ id: e.target.value })} /></label>
                        <label className="nv-champ"><span>Titre</span><input className="nv-saisie" value={scene.titre} maxLength={120} onChange={(e) => changerScene({ titre: e.target.value })} /></label>
                        <label className="nv-champ"><span>Niveau</span>
                            <select className="nv-saisie" value={scene.niveau || 'facile'} onChange={(e) => changerScene({ niveau: e.target.value })}>
                                <option value="facile">Facile</option><option value="difficile">Difficile</option>
                            </select>
                        </label>
                        <label className="nv-champ"><span>Largeur de référence (px)</span><input className="nv-saisie" type="number" min="1" value={scene.largeur} onChange={(e) => changerScene({ largeur: Math.max(1, Math.round(Number(e.target.value) || 1)) })} /></label>
                        <label className="nv-champ"><span>Hauteur de référence (px)</span><input className="nv-saisie" type="number" min="1" value={scene.hauteur} onChange={(e) => changerScene({ hauteur: Math.max(1, Math.round(Number(e.target.value) || 1)) })} /></label>
                        <label className="nv-champ sde-large"><span>Description de la scène (accessibilité)</span><input className="nv-saisie" value={scene.texteAlternatif ?? ''} onChange={(e) => changerScene({ texteAlternatif: e.target.value })} /></label>
                        <label className="nv-champ sde-large"><span>Crédit</span><input className="nv-saisie" value={scene.credit ?? ''} onChange={(e) => changerScene({ credit: e.target.value })} /></label>
                    </div>
                    <div className="nv-rangee">
                        <button type="button" className="nv-bouton" onClick={() => choisirImage('image')}>Image d’origine…</button>
                        <button type="button" className="nv-bouton" onClick={() => choisirImage('imageModifiee')}>Image modifiée…</button>
                        {apercu
                            ? <button type="button" className="nv-bouton" onClick={() => { setApercu(null); setAnnonce('Retour au placement des zones.'); }}>Revenir aux zones</button>
                            : <button type="button" className="nv-bouton" onClick={jouer} disabled={!zones.length}>Jouer cette scène</button>}
                        {/* Pas de window.confirm : bloqué dans l'iframe (sandbox sans allow-modals) ; retrait en deux temps */}
                        {aRetirer
                            ? <button type="button" className="nv-bouton" onClick={() => { setScenes((s) => retirerScene(s, courante)); ouvrirScene(Math.max(0, courante - 1)); setAnnonce('Scène retirée.'); }}>Confirmer le retrait de la scène</button>
                            : <button type="button" className="nv-bouton nv-bouton--discret" onClick={() => { setARetirer(true); setAnnonce('Confirmez le retrait de la scène.'); }}>Retirer la scène</button>}
                    </div>

                    {masquees && <p className="nv-alerte">Les zones enregistrées sont masquées : en poser de nouvelles les remplace.</p>}

                    {apercu ? (
                        <>
                            <p className="sde-aide">Aperçu, sans partie ni score : touchez les différences ({apercu.trouvees.length} sur {zones.length}).
                                {' '}<button type="button" className="nv-bouton nv-bouton--discret" onClick={jouer}>Recommencer</button></p>
                            <div className="sd-images sde-images">
                                <Scene image={adresse(scene.image, medias)} alt="Aperçu, image d’origine" scene={scene} trouvees={apercu.trouvees} rate={apercu.rate} indice={null}
                                    onPoint={cliquerApercu} desactive={false} viseur={apercu.viseur} onViseur={(v) => setApercu((a) => ({ ...a, viseur: v }))} />
                                <Scene image={adresse(scene.imageModifiee, medias)} alt="Aperçu, image modifiée" scene={scene} trouvees={apercu.trouvees} rate={apercu.rate} indice={null}
                                    onPoint={cliquerApercu} desactive={false} viseur={apercu.viseur} onViseur={(v) => setApercu((a) => ({ ...a, viseur: v }))} />
                            </div>
                        </>
                    ) : (
                        <>
                            <p className="sde-aide" id="sde-aide">Souris ou doigt : touchez l’image pour poser une zone, faites-la glisser pour la déplacer, tirez sa poignée pour son rayon.
                                Clavier : Entrée pose une zone au centre, Page suivante / précédente choisit une zone, flèches pour la déplacer (Maj : pas fin), + et − pour son rayon, Suppr pour la retirer.</p>
                            <div className="sd-images sde-images">
                                {['image', 'imageModifiee'].map((champ) => (
                                    <Plan key={champ} image={adresse(scene[champ], medias)} alt={'image' === champ ? 'Image d’origine : zones' : 'Image modifiée : zones'}
                                        scene={scene} zones={zones} choisie={choisie} onZones={changerZones} onChoisir={setChoisie} aide="sde-aide" onKeyDown={clavier}
                                        onFin={(i) => setAnnonce(`Différence ${i + 1} : x ${zonesDe(scenes[courante])[i]?.x ?? ''}, y ${zonesDe(scenes[courante])[i]?.y ?? ''}.`)} />
                                ))}
                            </div>
                        </>
                    )}

                    {controle.length > 0
                        ? <div className="nv-alerte"><p>Contrôle de la scène :</p><ul>{controle.map((m, i) => <li key={i}>{m}</li>)}</ul></div>
                        : <p className="nv-alerte nv-alerte--succes">Scène complète : rien à redire.</p>}

                    <h2 className="sde-sous-titre">Différences ({zones.length})</h2>
                    <ol className="sde-zones">
                        {zones.map((d, i) => (
                            <li key={i} className={`nv-carte sde-zone-fiche${i === choisie ? ' sde-zone-fiche--choisie' : ''}`}>
                                <div className="nv-rangee">
                                    <strong>Différence {i + 1}</strong>
                                    <span className="nv-doux">x {d.x}, y {d.y}</span>
                                    <button type="button" className="nv-bouton nv-bouton--discret" aria-pressed={i === choisie} onClick={() => setChoisie(i === choisie ? -1 : i)}>{i === choisie ? 'Choisie' : 'Choisir'}</button>
                                    <button type="button" className="nv-bouton nv-bouton--discret" onClick={() => { changerZones(retirer(zones, i), `Différence ${i + 1} retirée.`); setChoisie(-1); }}>Retirer</button>
                                </div>
                                <label className="nv-champ"><span>Libellé (montré quand elle est trouvée)</span><input className="nv-saisie" value={d.libelle ?? ''} maxLength={120} onChange={(e) => changerZones(modifier(zones, i, 'libelle', e.target.value))} /></label>
                                <label className="nv-champ"><span>Rayon (px)</span><input className="nv-saisie" type="number" min="5" value={d.r} onChange={(e) => changerZones(redimensionner(zones, i, e.target.value, scene))} /></label>
                                <label className="nv-champ"><span>Anecdote (facultative)</span><textarea className="nv-saisie" rows={2} maxLength={400} value={d.anecdote ?? ''} onChange={(e) => changerZones(modifier(zones, i, 'anecdote', e.target.value))} /></label>
                            </li>
                        ))}
                    </ol>
                </section>
            )}

            <div className="sde-actions">
                <button type="button" className="nv-bouton nv-bouton--principal" onClick={reporter}>Reporter dans l’admin</button>
                {z && <span className="nv-doux">Différence {choisie + 1} choisie</span>}
            </div>
            <p className="nv-lecteur" aria-live="polite">{annonce}</p>
        </main>
    );
}
