/*
 * Voyage à plusieurs (#406), sans DOM ni Babylon.js : testé par `npm test`.
 *
 * - Partie de voyage : une partie de groupe (`api.multijoueur.partie`) démarrée sans épreuve, avec la variante
 *   `VOYAGE` (une partie solo de mission a pour variante l'identifiant de la mission, qui ne commence jamais par `@`).
 * - Positions : signal `pos` de la brique `partie.positions()` ; centimètres, angle en milliradians, allure, rang de la
 *   destination. Lues sans confiance (autre navigateur), puis interpolées (`creerSuivi()`).
 * - État partagé du voyage : destination du groupe (tous partent ensemble), avatars des joueurs (#404 : la liste des
 *   joueurs d'une partie ne porte pas ceux des autres), battement qui garde la partie en vie pendant l'exploration.
 * - Équipe : couleur et initiale de chaque joueur, statut (présent, parti, revenu) et annonces d'arrivée et de départ.
 * - Missions à plusieurs (partie 2/2) : une épreuve partagée de la partie de voyage par mission (`epreuveSuivante()`,
 *   lancée par le leader après une proposition écrite dans l'état partagé) ; étape, indices et explications communs,
 *   lus dans l'état de la partie (`missionDuGroupe()`).
 * - Destination suivante : chacun se dit « prêt » (état partagé) ; tout le monde présent prêt, l'équipe part ; le leader
 *   peut forcer le départ `DELAI_FORCER` ms après le premier « prêt ».
 */

import { RAYON, avancer, degager, libre } from './deplacement.js';
import { lireTenue } from './photo.js';
import { ID_MISSION, cleEpreuve, missionsDuVoyage } from './missions.js';

/** Variante de la partie de voyage (une mission solo a pour variante son identifiant, `[a-z0-9-]`). */
export const VOYAGE = '@voyage';
/** Type du signal des positions. */
export const TYPE_POSITION = 'pos';
/** Couleurs de joueurs du thème (`--nv-joueur-1` à `--nv-joueur-6`). */
export const COULEURS = 6;
/** Battement de l'état partagé (ms) : la partie est abandonnée après 15 min sans écriture (serveur). */
export const BATTEMENT_VIE = 5 * 60 * 1000;

const ALLURES = ['repos', 'marche', 'course'];

/** La partie (état de `partie.etat()`) est-elle une partie de voyage à plusieurs ? */
export const estVoyage = (etat) => Boolean(etat) && etat.variante === VOYAGE;

/* ------------------------------------------------------------------------------------------------------------
 * Positions
 * ---------------------------------------------------------------------------------------------------------- */

/** Angle ramené dans ]-π, π]. */
export function normaliserAngle(a) {
    const tour = 2 * Math.PI;
    let r = ((a % tour) + tour) % tour;
    if (r > Math.PI) r -= tour;
    return r;
}

/**
 * Données du signal `pos` : { x, z (cm), a (milliradians), m (0 repos, 1 marche, 2 course), d (destination), s (id de la
 * scène) }.
 */
export function encoderPosition({ x, z, angle, allure }, destination, scene) {
    return {
        x: Math.round(x * 100),
        z: Math.round(z * 100),
        a: Math.round(normaliserAngle(angle) * 1000),
        m: Math.max(0, ALLURES.indexOf(allure)),
        d: destination,
        s: scene,
    };
}

/**
 * Lit un signal `pos` reçu (jamais de confiance) : { x, z, angle, allure, destination, scene }, la position ramenée dans les
 * `limites` de la scène ; null si les données sont invalides.
 */
export function lirePosition(donnees, limites) {
    if (!donnees || typeof donnees !== 'object') return null;
    const x = Number(donnees.x) / 100;
    const z = Number(donnees.z) / 100;
    const angle = Number(donnees.a) / 1000;
    if (![x, z, angle].every(Number.isFinite) || !Number.isInteger(donnees.d) || donnees.d < 0) return null;
    const borne = (v, min, max) => Math.min(max, Math.max(min, v));
    return {
        x: borne(x, limites.minX, limites.maxX),
        z: borne(z, limites.minZ, limites.maxZ),
        angle: normaliserAngle(angle),
        allure: ALLURES[donnees.m] ?? 'repos',
        destination: donnees.d,
        scene: typeof donnees.s === 'string' ? donnees.s : null,
    };
}

/** Même lieu : même destination ET même scène (#591 : un même rang ne désigne pas la même ville dans tous les voyages). */
export const memeLieu = (a, b) => a.destination === b.destination && a.scene !== null && a.scene === b.scene;

/** Réglages de l'interpolation (ms, mètres). */
export const INTERPOLATION = Object.freeze({
    delai: 350, // retard d'affichage : un peu plus que l'intervalle des signaux (250 ms)
    // Au-delà de cette distance entre deux positions, on saute (reprise, arrivée). Super course : 3 m entre deux signaux,
    // plus si l'un d'eux tarde
    teleport: 6,
    extrapolation: 200, // un joueur qui marchait continue au plus ce temps après sa dernière position
    max: 16, // positions gardées
});

/**
 * Suivi d'un autre joueur : ses positions reçues (heure locale `t`, performance.now()), et celle à afficher à chaque
 * image, un peu dans le passé, entre les deux qui encadrent cet instant (mouvement continu malgré des messages
 * irréguliers). L'angle tourne par le plus court chemin.
 */
export function creerSuivi(reglages = INTERPOLATION) {
    const r = { ...INTERPOLATION, ...reglages };
    let points = [];
    return {
        recevoir({ x, z, angle, allure }, t) {
            const dernier = points.at(-1);
            if (dernier && t < dernier.t) return;
            if (dernier && Math.hypot(x - dernier.x, z - dernier.z) > r.teleport) points = [];
            points.push({ t, x, z, angle, allure });
            if (points.length > r.max) points = points.slice(-r.max);
        },
        get connu() {
            return points.length > 0;
        },
        /** Position à afficher à l'heure `t` : { x, z, angle, allure }, ou null si rien n'a été reçu. */
        position(t) {
            if (!points.length) return null;
            const cible = t - r.delai;
            const premier = points[0];
            if (cible <= premier.t || points.length === 1) {
                return { x: premier.x, z: premier.z, angle: premier.angle, allure: premier.allure };
            }
            for (let i = points.length - 1; i > 0; i -= 1) {
                const a = points[i - 1];
                const b = points[i];
                if (cible >= a.t && cible <= b.t) {
                    const k = b.t === a.t ? 1 : (cible - a.t) / (b.t - a.t);
                    return {
                        x: a.x + (b.x - a.x) * k,
                        z: a.z + (b.z - a.z) * k,
                        angle: normaliserAngle(a.angle + normaliserAngle(b.angle - a.angle) * k),
                        allure: k < 0.5 ? a.allure : b.allure,
                    };
                }
            }
            // Au-delà de la dernière position : il marchait, on prolonge un peu ; sinon il attend là
            const b = points.at(-1);
            const a = points.at(-2);
            if (b.allure === 'repos' || b.t === a.t) return { x: b.x, z: b.z, angle: b.angle, allure: b.allure };
            const depasse = Math.min(cible - b.t, r.extrapolation);
            return {
                x: b.x + ((b.x - a.x) / (b.t - a.t)) * depasse,
                z: b.z + ((b.z - a.z) / (b.t - a.t)) * depasse,
                angle: b.angle,
                allure: cible - b.t <= r.extrapolation ? b.allure : 'repos',
            };
        },
        oublier() {
            points = [];
        },
    };
}

/** Écart entre deux joueurs au départ (m). */
export const ECART_DEPART = 0.9;

/**
 * Point de départ du joueur de rang `rang` (0 : celui de la scène) : à côté du départ, de part et d'autre, dans la
 * direction perpendiculaire au regard (rang 1 à droite, 2 à gauche, 3 plus loin à droite…), sans traverser un
 * obstacle (`avancer()` : il s'arrête ou glisse contre). Personne n'apparaît dans un autre, ni dans un obstacle
 * (`degager()`, #518).
 */
export function departDuRang(depart, rang, obstacles, limites) {
    // Un départ ou une arrivée posés dans un obstacle sont d'abord dégagés (#518) : sinon le personnage y reste coincé
    const base = { ...depart, ...degager(depart, obstacles, limites) };
    if (!rang) return base;
    const cote = rang % 2 ? 1 : -1;
    const distance = Math.ceil(rang / 2) * ECART_DEPART * cote;
    // Droite du regard (sin a, cos a) au sol : (-cos a, sin a)
    const { x, z } = avancer(base, { x: -Math.cos(depart.angle) * distance, z: Math.sin(depart.angle) * distance }, obstacles, limites);
    return { ...depart, x, z };
}

/* ------------------------------------------------------------------------------------------------------------
 * État partagé du voyage
 * ---------------------------------------------------------------------------------------------------------- */

/** Délai (ms) après le premier « prêt » au bout duquel le leader peut faire partir l'équipe. */
export const DELAI_FORCER = 30 * 1000;
/** Longueur maximale d'un nom de joueur relu dans l'état partagé. */
const NOM_MAX = 60;
/** Missions finies relues au plus (trois destinations de huit missions). */
const FAITES_MAX = 24;
const estNom = (n) => typeof n === 'string' && n.length > 0 && n.length <= NOM_MAX;

/**
 * État partagé relu sans confiance : { destination (rang valable), avatars: { nom: réglages },
 * tenues: { nom: tenue de la photo }, vie,
 * proposition: { mission, par } | null, prets: { depuis, noms, a } | null, faites: identifiants des missions finies par
 * l'équipe avant celle de l'épreuve en cours (#503), niveau: niveau de difficulté où le leader a fait passer l'équipe (#684,
 * src/logique/fin-niveau.js), ou null : celui de la partie ;
 * finis: { nom: ['rang/niveau'] } : niveaux que chacun dit avoir finis, par destination (#697) }.
 */
export function lireVoyageCommun(brut, nombreDestinations) {
    const b = brut && typeof brut === 'object' ? brut : {};
    const d = Number.isInteger(b.destination) && b.destination >= 0 && b.destination < nombreDestinations ? b.destination : 0;
    const avatars = b.avatars && typeof b.avatars === 'object' && !Array.isArray(b.avatars) ? b.avatars : {};
    const p = b.proposition;
    const proposition = p && typeof p === 'object' && typeof p.mission === 'string' && ID_MISSION.test(p.mission) && estNom(p.par)
        ? { mission: p.mission, par: p.par } : null;
    const r = b.prets;
    const prets = r && typeof r === 'object' && r.depuis === d && Array.isArray(r.noms) && Number.isFinite(r.a)
        ? { depuis: d, noms: [...new Set(r.noms.filter(estNom))].slice(0, 8), a: r.a } : null;
    const faites = [...new Set((Array.isArray(b.faites) ? b.faites : []).filter((id) => typeof id === 'string' && ID_MISSION.test(id)))].slice(0, FAITES_MAX);
    // Tenue de chacun sur la photo souvenir (#653) : jamais le genre du profil, dont elle vient
    const tenues = Object.fromEntries(Object.entries(b.tenues && typeof b.tenues === 'object' && !Array.isArray(b.tenues) ? b.tenues : {})
        .filter(([nom]) => estNom(nom)).map(([nom, t]) => [nom, lireTenue(t)]));
    const niveau = typeof b.niveau === 'string' && ID_MISSION.test(b.niveau) ? b.niveau : null;
    const finis = Object.fromEntries(Object.entries(b.finis && typeof b.finis === 'object' && !Array.isArray(b.finis) ? b.finis : {})
        .filter(([nom, l]) => estNom(nom) && Array.isArray(l)).map(([nom, l]) => [nom, l.filter((f) => typeof f === 'string').slice(0, FAITES_MAX)]));
    return { destination: d, finis, avatars, tenues, vie: Number.isFinite(b.vie) ? b.vie : 0, proposition, prets, faites, niveau };
}

/** Erreur levée dans `etatPartage.modifier()` quand il n'y a rien à écrire (l'écriture est abandonnée). */
export class RienAEcrire extends Error {}

/**
 * Tout le groupe part de la destination `depuis` vers la suivante (`etatPartage.modifier()`). Déjà parti (un autre
 * joueur a écrit avant) ou dernière destination : `RienAEcrire`.
 */
export function partirEnsemble(brut, depuis, nombreDestinations) {
    const commun = lireVoyageCommun(brut, nombreDestinations);
    if (commun.destination !== depuis || depuis + 1 >= nombreDestinations) throw new RienAEcrire();
    // Les « prêts » et la proposition de mission valaient pour la destination quittée
    const { prets, proposition, ...reste } = brut ?? {};
    return { ...reste, destination: depuis + 1 };
}

/** Tous les joueurs présents (`presents` : noms) sont-ils prêts ? */
const tousPrets = (noms, presents) => presents.length > 0 && presents.every((n) => noms.includes(n));

/**
 * Le joueur `moi` est prêt à partir de la destination `depuis` (`etatPartage.modifier()`). Le premier « prêt » date
 * le départ (`a`, horloge commune) ; quand tous les joueurs `presents` le sont, l'équipe part (même écriture). Déjà
 * prêt, ou l'équipe est déjà partie : `RienAEcrire`.
 */
export function marquerPret(brut, { depuis, moi, presents, nombreDestinations, maintenant }) {
    const commun = lireVoyageCommun(brut, nombreDestinations);
    if (commun.destination !== depuis || depuis + 1 >= nombreDestinations) throw new RienAEcrire();
    const avant = commun.prets ?? { depuis, noms: [], a: maintenant };
    if (avant.noms.includes(moi)) throw new RienAEcrire();
    const prets = { ...avant, noms: [...avant.noms, moi] };
    if (tousPrets(prets.noms, presents)) return partirEnsemble(brut, depuis, nombreDestinations);
    return { ...(brut ?? {}), prets };
}

/**
 * Un joueur est parti (ou revenu) : si tous les présents restants sont prêts, l'équipe part (écrit par l'arbitre).
 * Sinon `RienAEcrire`.
 */
export function departSiTousPrets(brut, { depuis, presents, nombreDestinations }) {
    const commun = lireVoyageCommun(brut, nombreDestinations);
    if (commun.destination !== depuis || !commun.prets || !tousPrets(commun.prets.noms, presents)) throw new RienAEcrire();
    return partirEnsemble(brut, depuis, nombreDestinations);
}

/**
 * Compteur « 2/3 prêts » de la destination : { prets, total, moiPret, forcer (le leader peut faire partir l'équipe),
 * attente (ms avant de pouvoir forcer) }, ou null (personne n'est prêt). `membres` : liste de l'équipe
 * (`membresDeLEquipe()`) ; seuls les présents comptent.
 */
export function compteDesPrets(commun, membres, maintenant) {
    if (!commun.prets) return null;
    const presents = membres.filter((m) => m.statut !== 'parti');
    const moi = membres.find((m) => m.moi);
    const prets = presents.filter((m) => commun.prets.noms.includes(m.nom)).length;
    const attente = Math.max(0, commun.prets.a + DELAI_FORCER - maintenant);
    return {
        prets,
        total: presents.length,
        moiPret: Boolean(moi && commun.prets.noms.includes(moi.nom)),
        forcer: Boolean(moi?.leader) && attente === 0,
        attente,
    };
}

/** Texte du compteur : « 2/3 prêts » (« 1/3 prêt »). */
export const texteDesPrets = ({ prets, total }) => `${prets}/${total} prêt${prets > 1 ? 's' : ''}`;

/** Noms des joueurs présents (pas partis) de l'équipe. */
export const nomsPresents = (membres) => membres.filter((m) => m.statut !== 'parti').map((m) => m.nom);

/** Le joueur `par` propose la mission `mission` (identifiant) au leader. Même proposition déjà là : `RienAEcrire`. */
export function avecProposition(brut, mission, par) {
    const p = brut?.proposition;
    if (p && p.mission === mission) throw new RienAEcrire();
    return { ...(brut ?? {}), proposition: { mission, par } };
}

/** La proposition est retirée (mission lancée, ou refusée par le leader) ; aucune : `RienAEcrire`. */
export function sansProposition(brut) {
    if (!brut?.proposition) throw new RienAEcrire();
    const { proposition, ...reste } = brut;
    return reste;
}

/**
 * Mission lancée par le leader (`etatPartage.modifier()`) : plus de proposition, et la mission `finie` avant elle (son
 * identifiant, ou null) entre dans les missions faites par l'équipe, que l'état de la partie ne garde pas. Rien à
 * changer : `RienAEcrire`.
 */
export function missionLancee(brut, finie = null) {
    const { proposition, ...reste } = brut ?? {};
    const faites = Array.isArray(reste.faites) ? reste.faites : [];
    if (finie && !faites.includes(finie)) return { ...reste, faites: [...faites, finie] };
    if (!proposition) throw new RienAEcrire();
    return reste;
}

/**
 * Mission dont la fin n'a pas été vue (#769) : page en veille pendant que l'équipe la terminait et en lançait une autre. `avant`, `apres` :
 * missionDuGroupe() avant et après ; `finies` : rangs des épreuves dont la fin a été traitée. Le leader ne lance la suivante qu'une fois la
 * précédente finie : elle l'est. Rend la mission finie, ou null.
 */
export function finManquee(avant, apres, finies) {
    if (!avant || avant.fini || !apres || apres.rang <= avant.rang || finies.has(avant.rang)) return null;
    return { ...avant, fini: true, etape: avant.mission.etapes.length };
}

/** Missions déjà faites par l'équipe dans cette partie : celles de l'état partagé, et celle qui vient de finir (`mission`). */
export const missionsDeLEquipe = (commun, mission) => [...new Set([...commun.faites, ...(mission?.fini ? [mission.mission.id] : [])])];

/* ------------------------------------------------------------------------------------------------------------
 * Missions à plusieurs : une épreuve partagée de la partie de voyage par mission
 * ---------------------------------------------------------------------------------------------------------- */

/**
 * Indices révélés à l'équipe d'une étape (`etat.epreuve.indices[rang]`) → [{ texte, joueur, reste }], mal formés ignorés ;
 * `reste` : indices encore disponibles après celui-ci (null : inconnu).
 */
const indicesDe = (liste) => (Array.isArray(liste) ? liste : [])
    .filter((i) => typeof i?.texte === 'string' && i.texte !== '')
    .map((i) => ({ texte: i.texte, joueur: typeof i.joueur === 'string' ? i.joueur : '', reste: Number.isInteger(i.reste) ? i.reste : null }));
const textesIndices = (liste) => indicesDe(liste).map((i) => i.texte);

/**
 * Mission de l'équipe d'après l'état de la partie de voyage (`etat.epreuve`), ou null (aucune, ou plus dans la
 * configuration). → { mission, rang (rang de l'épreuve dans la partie), etape (première étape pas encore réglée),
 * fini, indices (textes révélés de l'étape en cours), indicesPar (les mêmes avec qui les a demandés : [{ texte, joueur, reste }],
 * #530), plusDIndice (le dernier indice révélé de l'étape était le dernier : `reste` 0, vu par toute l'équipe), n (indices demandés par l'équipe pour la mission, chacun compté une fois), explications
 * (des étapes réglées, dans l'ordre), resolus: Map rang de l'étape → { joueur, solution, explication, passee } } ; `passee` (#850) : mini-jeu passé, pas réussi.
 */
export function missionDuGroupe(voyage, etat) {
    const e = etat?.epreuve;
    if (!estVoyage(etat) || !e || typeof e.cle !== 'string') return null;
    const mission = missionsDuVoyage(voyage).find((m) => cleEpreuve(m) === e.cle) ?? null;
    if (!mission) return null;
    const total = mission.etapes.length;
    const resolus = new Map();
    const reglees = [...(Array.isArray(e.passes) ? e.passes : []).map((r) => ({ ...r, passee: true })), ...(Array.isArray(e.resolus) ? e.resolus : [])];
    for (const r of reglees) {
        if (!Number.isInteger(r?.index) || r.index < 0 || r.index >= total) continue;
        const sol = r.revele?.solution;
        resolus.set(r.index, {
            joueur: typeof r.joueur === 'string' ? r.joueur : '',
            solution: (Array.isArray(sol) ? sol : [sol]).filter((v) => typeof v === 'string' || Number.isInteger(v)).map(String),
            explication: typeof r.revele?.explication === 'string' ? r.revele.explication : '',
            passee: r.passee === true,
        });
    }
    let etape = 0;
    while (etape < total && resolus.has(etape)) etape += 1;
    const parEtape = e.indices && typeof e.indices === 'object' ? e.indices : {};
    const n = Object.values(parEtape).reduce((somme, liste) => somme + textesIndices(liste).length, 0);
    const explications = [...resolus.keys()].sort((a, b) => a - b).map((i) => resolus.get(i).explication).filter(Boolean);
    return {
        mission,
        rang: Number.isInteger(e.rang) ? e.rang : 1,
        etape,
        fini: Boolean(e.fin) || etape >= total,
        indices: textesIndices(parEtape[etape]),
        indicesPar: indicesDe(parEtape[etape]),
        plusDIndice: indicesDe(parEtape[etape]).at(-1)?.reste === 0,
        n,
        explications,
        resolus,
    };
}

/** Avatar du joueur `nom` dans l'état partagé (#404) ; déjà là, ou aucun : `RienAEcrire`. */
export function avecAvatar(brut, nom, reglages) {
    const avatars = brut?.avatars && typeof brut.avatars === 'object' ? brut.avatars : {};
    if (!reglages || JSON.stringify(avatars[nom] ?? null) === JSON.stringify(reglages)) throw new RienAEcrire();
    return { ...(brut ?? {}), avatars: { ...avatars, [nom]: reglages } };
}

/** Niveaux que `nom` dit avoir finis. Un pseudo est libre : « constructor » ne doit pas trouver ce que tout objet JavaScript porte. */
export const finisDe = (finis, nom) => (Object.hasOwn(finis, nom) ? finis[nom] : []);

/** Niveaux finis (#697) annoncés par le joueur `nom`, ajoutés aux siens ; rien de nouveau : `RienAEcrire`. */
export function avecFinis(brut, nom, finis) {
    const avant = lireVoyageCommun(brut, 1).finis;
    const siens = finisDe(avant, nom);
    if (finis.every((f) => siens.includes(f))) throw new RienAEcrire();
    return { ...(brut ?? {}), finis: { ...avant, [nom]: [...new Set([...siens, ...finis])] } };
}

/** Pour chaque joueur de `presents` (noms), les niveaux qu'il a finis dans la destination `rang`. `finis` : lireVoyageCommun(). */
export const finisIci = (finis, presents, rang) => presents.map((nom) => finisDe(finis, nom).filter((f) => f.startsWith(`${rang}/`)).map((f) => f.slice(`${rang}/`.length)));

/** Tenue du joueur `nom` sur la photo souvenir (#653) ; déjà la bonne, ou celle par défaut sans rien d'écrit : `RienAEcrire`. */
export function avecTenue(brut, nom, tenue) {
    const tenues = brut?.tenues && typeof brut.tenues === 'object' && !Array.isArray(brut.tenues) ? brut.tenues : {};
    if (lireTenue(tenues[nom]) === lireTenue(tenue)) throw new RienAEcrire();
    return { ...(brut ?? {}), tenues: { ...tenues, [nom]: lireTenue(tenue) } };
}

/** Battement (arbitre seul) : la partie reste en vie ; écrit au plus toutes les `BATTEMENT_VIE` ms. */
export function avecVie(brut, maintenant) {
    if (Number.isFinite(brut?.vie) && maintenant - brut.vie < BATTEMENT_VIE) throw new RienAEcrire();
    return { ...(brut ?? {}), vie: maintenant };
}

/* ------------------------------------------------------------------------------------------------------------
 * Équipe
 * ---------------------------------------------------------------------------------------------------------- */

/** Initiale d'un nom (première lettre, en majuscule), « ? » sans lettre. */
export function initiale(nom) {
    const lettre = String(nom ?? '').trim().match(/\p{L}|\p{N}/u);
    return lettre ? lettre[0].toLocaleUpperCase('fr') : '?';
}

/** Couleur (1 à 6, `--nv-joueur-n`) du joueur de rang `rang` (0 : le premier) : distincte jusqu'à 6 joueurs. */
export const couleurDuRang = (rang) => (rang % COULEURS) + 1;

/** Le joueur est-il là ? Parti (page fermée), ou absent de la présence quand celle-ci est connue. */
function estLa(joueur, presents) {
    if (joueur.parti) return false;
    return joueur.moi || presents.length === 0 || presents.includes(joueur.nom);
}

/**
 * Suit les statuts de l'équipe d'un état de la partie au suivant : `avant` (Map nom → statut, vide au départ).
 * Rend { statuts, evenements } : statut `present`, `parti` ou `revenu` (revenu après être parti) ; événements
 * `{ type: 'parti' | 'revenu', nom }` (aucun au premier état, ni pour soi).
 */
export function suivreStatuts(avant, etat) {
    const statuts = new Map();
    const evenements = [];
    const presents = etat?.presents ?? [];
    for (const j of (etat?.joueurs ?? []).filter((x) => !x.bot)) {
        const la = estLa(j, presents);
        const precedent = avant.get(j.nom);
        let statut = la ? 'present' : 'parti';
        if (la && (precedent === 'parti' || precedent === 'revenu')) statut = 'revenu';
        statuts.set(j.nom, statut);
        if (precedent && !j.moi) {
            if (!la && precedent !== 'parti') evenements.push({ type: 'parti', nom: j.nom });
            if (la && precedent === 'parti') evenements.push({ type: 'revenu', nom: j.nom });
        }
    }
    return { statuts, evenements };
}

/**
 * Liste de l'équipe à afficher : [{ nom, initiale, couleur, moi, leader, statut, avatar }], dans l'ordre de la partie
 * (la couleur suit ce rang). `avatars` : réglages de l'état partagé (nom → réglages).
 */
export function membresDeLEquipe(etat, statuts, avatars = {}) {
    return (etat?.joueurs ?? []).filter((j) => !j.bot).map((j, rang) => ({
        nom: j.nom,
        initiale: initiale(j.nom),
        couleur: couleurDuRang(rang),
        moi: Boolean(j.moi),
        leader: Boolean(j.leader),
        statut: statuts.get(j.nom) ?? 'present',
        avatar: avatars[j.nom] ?? null,
    }));
}

/** Texte d'une annonce d'équipe (lecteurs d'écran, message du HUD). */
export function texteEvenement({ type, nom }) {
    return type === 'parti' ? `${nom} a quitté le voyage pour le moment.` : `${nom} est de retour.`;
}

/**
 * De qui vient un indice de l'équipe : « Ton indice », « Indice de Léa », ou « Indice » (joueur inconnu). `moi` : mon nom.
 */
export const titreDeLIndice = ({ joueur }, moi) => (joueur && joueur === moi ? 'Ton indice' : joueur ? `Indice de ${joueur}` : 'Indice');

/**
 * Ligne « indice » d'une mission de l'équipe (#530), dans une ville sans compagnon (#765) : le dernier indice révélé de l'étape en cours et qui l'a demandé,
 * sinon l'offre ; bouton `indice` tant que le serveur en a encore : dès qu'un coéquipier a pris le dernier
 * (`plusDIndice`, lu dans l'état publié), le bouton disparaît chez tous les joueurs, sans attendre leur clic. Le coût (−5 XP) vaut pour chacun : la règle de la
 * mission compte les indices de l'équipe (`indicesEquipe`), chacun une fois.
 */
function ligneIndice(mission, moi, sansIndiceSignale) {
    const sansIndice = sansIndiceSignale || mission.plusDIndice === true;
    const dernier = mission.indicesPar?.at(-1);
    const texte = dernier ? `${titreDeLIndice(dernier, moi)} : ${dernier.texte}${sansIndice ? ' (plus d’autre indice)' : ''}`
        : sansIndice ? 'Pas d’indice pour cette étape.' : 'Besoin d’aide ? Un indice pour l’équipe\u00a0: −5 XP chacun.';
    return { texte, actions: sansIndice ? [] : ['indice'], aide: true };
}

/** Aide de l'équipe au début du voyage : dépliée, aucun indice lu. */
export const AIDE_DEPLIEE = { repliee: false, etape: null, lus: 0 };

/**
 * Aide de l'équipe repliée par ce joueur (#592) : `aide` = { repliee, etape (« rang:étape »), lus (indices déjà montrés de
 * cette étape) }, relue à chaque état de la partie. Repliée, elle le reste aux étapes et aux missions suivantes ; un nouvel
 * indice d'un coéquipier la déplie une fois. Un indice demandé par `moi` ne la déplie pas : il est déjà lu dans le panneau
 * de l'étape.
 */
export function suivreAide(aide, mission, moi) {
    if (!mission?.mission || mission.fini) return aide;
    const etape = `${mission.rang}:${mission.etape}`;
    const lus = etape === aide.etape ? aide.lus : 0;
    const nouveaux = mission.indicesPar.slice(lus);
    return {
        repliee: aide.repliee && !nouveaux.some((i) => i.joueur !== moi),
        etape,
        lus: Math.max(lus, mission.indicesPar.length),
    };
}

/**
 * Mission proposée à l'équipe (#769) : { mission (identifiant), par, moi (je la propose), lancer (à moi de décider), leader (nom, ou null), presents
 * (nombre) }, ou null : rien de proposé, mission inconnue, ou une autre est en cours. Paramètres : ceux de consignesDeLEquipe().
 */
export function propositionALEquipe({ commun, membres, mission, titre }) {
    const p = commun.proposition;
    if (!p || !titre(p.mission) || (mission && !mission.fini)) return null;
    const moi = membres.find((m) => m.moi);
    return {
        mission: p.mission, par: p.par, moi: p.par === moi?.nom, lancer: Boolean(moi?.leader),
        leader: membres.find((m) => m.leader)?.nom ?? null, presents: nomsPresents(membres).length,
    };
}

/**
 * Consignes d'équipe du HUD : [{ texte, actions, aide }] (vide : rien à afficher). `aide` : ligne que le joueur peut
 * replier (l'indice, #592) ; les autres demandent une action et restent. `actions` : boutons à montrer, parmi
 * `pret` (pas encore prêt), `forcer` (leader, délai passé) et
 * `indice` (#530 : mission de l'équipe en cours, tout joueur peut demander l'indice suivant de l'étape, montré à toute
 * l'équipe avec qui l'a demandé). `commun` : état partagé relu ; `membres` : liste de l'équipe ; `mission` :
 * `missionDuGroupe()` ou null (la mission proposée a sa carte : propositionALEquipe()) ;
 * `sansIndice` : le serveur n'a plus d'indice pour l'étape en cours ; `compagnon` : il y en a un, l'indice
 * se demande et se retrouve auprès de lui (#765), pas ici.
 */
export function consignesDeLEquipe({ commun, membres, mission, maintenant, sansIndice = false, compagnon = false }) {
    const lignes = [];
    const moi = membres.find((m) => m.moi);
    const prets = compteDesPrets(commun, membres, maintenant);
    if (prets) {
        const attente = moi?.leader && !prets.forcer ? ` · départ forcé possible dans ${Math.ceil(prets.attente / 1000)} s` : '';
        lignes.push({
            texte: `Destination suivante : ${texteDesPrets(prets)}${prets.moiPret ? '' : ' (pas toi)'}${attente}.`,
            actions: [...(prets.moiPret ? [] : ['pret']), ...(prets.forcer ? ['forcer'] : [])],
        });
    }
    if (mission?.mission && !mission.fini && !compagnon) lignes.push(ligneIndice(mission, moi?.nom, sansIndice));
    return lignes;
}

/* ------------------------------------------------------------------------------------------------------------
 * Rejoindre un coéquipier (#529) : « Aller près de <joueur> »
 * ---------------------------------------------------------------------------------------------------------- */

/** Délai (ms) entre deux téléportations près d'un coéquipier. */
export const DELAI_REJOINDRE = 5 * 1000;
/** Distance (m) visée entre le coéquipier et le point d'arrivée. */
export const ECART_REJOINDRE = 1.5;

/**
 * Point d'arrivée près du coéquipier `cible` { x, z, angle } : marchable (jamais dans l'eau ni dans un mur, ni dans un
 * quartier fermé : les obstacles du monde comprennent la mer, les murs et les quartiers fermés), atteint en marchant
 * depuis lui (`avancer()` ne traverse aucun obstacle : on reste du même côté du quai ou du mur que lui). Essais :
 * derrière lui, à sa droite, à sa gauche, devant lui ; le premier qui s'écarte d'au moins la moitié de l'écart voulu.
 * Rend { x, z, angle } (tourné vers lui), ou null si aucun point libre n'est à portée (il est sur l'eau, à bord).
 */
export function pointPres(cible, obstacles, limites, ecart = ECART_REJOINDRE) {
    const base = degager(cible, obstacles, limites);
    const dedans = base.x >= limites.minX && base.x <= limites.maxX && base.z >= limites.minZ && base.z <= limites.maxZ;
    if (!dedans || !libre(base.x, base.z, RAYON, obstacles)) return null;
    const a = Number.isFinite(cible.angle) ? cible.angle : 0;
    // Regard (sin a, cos a) au sol ; derrière, droite, gauche, devant
    const directions = [a + Math.PI, a - Math.PI / 2, a + Math.PI / 2, a];
    for (const d of directions) {
        const p = avancer(base, { x: Math.sin(d) * ecart, z: Math.cos(d) * ecart }, obstacles, limites);
        if (Math.hypot(p.x - base.x, p.z - base.z) >= ecart / 2) {
            return { x: p.x, z: p.z, angle: Math.atan2(base.x - p.x, base.z - p.z) };
        }
    }
    return { x: base.x, z: base.z, angle: a };
}

/**
 * « Aller près de <joueur> » permis ? { permis, raison } : pas pendant ma traversée du ferry, ni quand il est à bord,
 * ni moins de DELAI_REJOINDRE ms après la précédente (`dernier` : son heure, ms, ou null). `raison` : texte court
 * montré sous le bouton (null si permis) ; `trajet` et `bord` : ses mots pour un autre véhicule que le ferry (#555).
 */
export function rejoindrePermis({ enTraversee = false, aBord = false, dernier = null, maintenant, trajet = 'la traversée', bord = 'du ferry' }) {
    if (enTraversee) return { permis: false, raison: `Pas pendant ${trajet}` };
    if (aBord) return { permis: false, raison: `À bord ${bord}` };
    if (dernier != null && maintenant - dernier < DELAI_REJOINDRE) {
        return { permis: false, raison: `Encore ${Math.ceil((DELAI_REJOINDRE - (maintenant - dernier)) / 1000)} s` };
    }
    return { permis: true, raison: null };
}
