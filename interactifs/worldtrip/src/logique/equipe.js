/*
 * Voyage à plusieurs (#406, partie 1/2), sans DOM ni Babylon.js : testé par `npm test`.
 *
 * - Partie de voyage : une partie de groupe (`api.multijoueur.partie`) démarrée sans épreuve, avec la variante
 *   `VOYAGE` (une partie solo de mission a pour variante l'identifiant de la mission, qui ne commence jamais par `@`).
 * - Positions : signal `pos` de la brique `partie.positions()` ; centimètres, angle en milliradians, allure, rang de la
 *   destination. Lues sans confiance (autre navigateur), puis interpolées (`creerSuivi()`).
 * - État partagé du voyage : destination du groupe (tous partent ensemble), avatars des joueurs (#404 : la liste des
 *   joueurs d'une partie ne porte pas ceux des autres), battement qui garde la partie en vie pendant l'exploration.
 * - Équipe : couleur et initiale de chaque joueur, statut (présent, parti, revenu) et annonces d'arrivée et de départ.
 */

import { avancer } from './deplacement.js';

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

/** Données du signal `pos` : { x, z (cm), a (milliradians), m (0 repos, 1 marche, 2 course), d (destination) }. */
export function encoderPosition({ x, z, angle, allure }, destination) {
    return {
        x: Math.round(x * 100),
        z: Math.round(z * 100),
        a: Math.round(normaliserAngle(angle) * 1000),
        m: Math.max(0, ALLURES.indexOf(allure)),
        d: destination,
    };
}

/**
 * Lit un signal `pos` reçu (jamais de confiance) : { x, z, angle, allure, destination }, la position ramenée dans les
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
    };
}

/** Réglages de l'interpolation (ms, mètres). */
export const INTERPOLATION = Object.freeze({
    delai: 350, // retard d'affichage : un peu plus que l'intervalle des signaux (250 ms)
    teleport: 4, // au-delà de cette distance entre deux positions, on saute (reprise, arrivée)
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
 * obstacle (`avancer()` : il s'arrête ou glisse contre). Personne n'apparaît dans un autre.
 */
export function departDuRang(depart, rang, obstacles, limites) {
    if (!rang) return { ...depart };
    const cote = rang % 2 ? 1 : -1;
    const distance = Math.ceil(rang / 2) * ECART_DEPART * cote;
    // Droite du regard (sin a, cos a) au sol : (-cos a, sin a)
    const { x, z } = avancer(depart, { x: -Math.cos(depart.angle) * distance, z: Math.sin(depart.angle) * distance }, obstacles, limites);
    return { ...depart, x, z };
}

/* ------------------------------------------------------------------------------------------------------------
 * État partagé du voyage
 * ---------------------------------------------------------------------------------------------------------- */

/** État partagé relu sans confiance : { destination (rang valable), avatars: { nom: réglages }, vie }. */
export function lireVoyageCommun(brut, nombreDestinations) {
    const b = brut && typeof brut === 'object' ? brut : {};
    const d = Number.isInteger(b.destination) && b.destination >= 0 && b.destination < nombreDestinations ? b.destination : 0;
    const avatars = b.avatars && typeof b.avatars === 'object' && !Array.isArray(b.avatars) ? b.avatars : {};
    return { destination: d, avatars, vie: Number.isFinite(b.vie) ? b.vie : 0 };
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
    return { ...(brut ?? {}), destination: depuis + 1 };
}

/** Avatar du joueur `nom` dans l'état partagé (#404) ; déjà là, ou aucun : `RienAEcrire`. */
export function avecAvatar(brut, nom, reglages) {
    const avatars = brut?.avatars && typeof brut.avatars === 'object' ? brut.avatars : {};
    if (!reglages || JSON.stringify(avatars[nom] ?? null) === JSON.stringify(reglages)) throw new RienAEcrire();
    return { ...(brut ?? {}), avatars: { ...avatars, [nom]: reglages } };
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
