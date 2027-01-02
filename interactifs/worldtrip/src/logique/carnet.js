/*
 * Carnet de voyage et réglages du joueur, gardés par `api.memoire` (un objet JSON de 32 Ko au plus, propre au joueur et
 * à l'interactif). Sans DOM (testé par `npm test`). La mémoire lue vient de Navinum : tout est revérifié, une valeur
 * inconnue ou abîmée est ignorée.
 *
 * Mémoire, version 2 (#387) : { version: 2, destination: 1, carnet: { lieux: ['0/marche'],
 * objets: ['0/marche/devant-citrons'] }, options: { … } }. Un lieu est une destination (rang/scène), un objet est
 * identifié par sa destination et son emplacement : un objet ou une destination qui ne sont plus dans la configuration
 * sont ignorés. `destination` : rang de la destination où le joueur s'est arrêté (reprise).
 * Version 3 (#392) : la même, plus `missions` (src/logique/missions.js : missions réussies, explications découvertes,
 * mission en cours), bornée à TAILLE_MEMOIRE (les plus vieilles explications cèdent la place). La version 2 est relue telle
 * quelle (aucune mission).
 * Version 4 (#484) : la même, plus `options.parleSeul` (le compagnon parle de lui-même, vrai par défaut). La version 3
 * est relue telle quelle (réglage par défaut). `options.touchesVues` (#513, sans changer de version) : le rappel des
 * touches a déjà été montré déplié (absent : faux) ; `options.conseils` (#582, de même) : bulles du tutoriel (absent : vrai).
 * Version 5 (#492) : la même, plus `carnet.decouverts` : lieux nommés d'une grande scène découverts à pied (plan,
 * `lieux` ; src/logique/carte.js), destinations possibles du voyage rapide. En mémoire, un masque de bits par
 * destination, dans l'ordre du voyage (bit i : i-ième lieu de sa scène ; 13 lieux sur Marseille tiennent en 2 octets
 * au lieu de 250) : `decouverts: [8191, 0]`. Dans le jeu, des clés « rang/lieu » ('0/hotel-de-ville'). Les lieux d'une
 * scène ne se réordonnent donc pas (on en ajoute à la fin ; au plus MAX_LIEUX). La version 4 est relue telle quelle
 * (aucun lieu découvert). `carnet.nouveaux` (#685, sans changer de version) : ceux dont la page de monument n'a pas encore été
 * ouverte, même masque ; absent : aucun.
 * Version 6 (#574) : la même, plus `niveau` : dernier niveau de difficulté joué seul (coché à la reprise), ou null. Une
 * mémoire d'avant vient d'un voyage où tout était là : `niveauAvant` (le niveau le plus complet) dès qu'un lieu est
 * visité. Le carnet et les missions de tous les niveaux y sont ensemble : la lire et l'écrire avec le voyage de tous les
 * niveaux (src/logique/choix-niveau.js, voyageComplet()).
 * Version 7 (#694) : toutes les villes du jeu sont le même interactif, donc la même mémoire ; chacune y a sa progression :
 * { version: 7, options: { … }, villes: { marche: { destination, carnet, missions, niveau, quand } } }. Une ville est
 * désignée par les scènes de son voyage, dans l'ordre (cleVille() : « marche », ou « marche+village » pour un voyage de deux
 * destinations). Seuls les réglages (`options`) sont communs. Le jeu ne lit que la ville ouverte ; les autres
 * (`autresVilles`) sont réécrites telles quelles, borner() excepté. Une mémoire d'avant ne décrit qu'une ville, celle que
 * `carnet.lieux` désigne : elle lui est attribuée, même si une autre est ouverte, ou ignorée si aucune n'y figure.
 * `finis` (#706, dans chaque ville, sans changer de version) : niveaux de difficulté finis, répétés pour le portail dans `niveauxFinis`
 * { ville: [niveaux] }, la seule clé que Navinum lit ; absent : aucun.
 * `position` (#687, dans chaque ville, sans changer de version) : où reprendre, src/logique/position.js ; absente : au départ.
 * `carnet.recus` (#770, sans changer de version) : objets de mission trouvés par un coéquipier, pas encore ramassés ici ; sans son nom,
 * qui n'est connu que pendant la partie. Absent : aucun.
 * `partie` (#840, dans chaque ville, sans changer de version) : carnet de la dernière partie à plusieurs, src/logique/carnet-partie.js ; absente : aucune.
 * Version 1 (lot 1, #373) relue : { version: 1, carnet: { lieux: ['marche'], objets: ['objet1', 'objet2'] } }.
 */
import { JOYSTICKS } from './commandes.js';
import { borner, lireSuivi, reunirSuivis, suiviAEcrire } from './missions.js';
import { lirePosition, positionAEcrire, positionReunie } from './position.js';
import { REGLAGES } from './qualite.js';

export const VERSION = 7;
/** Versions d'une seule ville, relues comme la dernière (ce qui leur manque prend sa valeur par défaut). */
const UNE_VILLE = [2, 3, 4, 5, 6];
/**
 * Taille gardée sous la limite de Navinum (32 768 octets de JSON, #700) : le reste est à la librairie, dont 1 Ko aux écrans déjà vus
 * (`api.dejaVu`, #581), sinon un joueur au carnet bien rempli reverrait le tutoriel à chaque visite.
 */
export const TAILLE_MEMOIRE = 31000;
/** Version 1 : le marché et ses deux objets, aux emplacements du lot 1. */
const LOT1 = { lieu: 'marche', objets: { objet1: 'devant-citrons', objet2: 'pres-fontaine' } };
export const SENSIBILITES = [1, 2, 3, 4, 5];
/** Lieux nommés d'une scène gardés dans le masque de bits de la mémoire (version 5). */
export const MAX_LIEUX = 30;

export const OPTIONS_PAR_DEFAUT = {
    qualite: 'auto',
    /** Vitesse de la caméra, de 1 (lente) à 5 (rapide). */
    sensibilite: 3,
    inverser: false,
    /** Réaction du joystick (#809) : clé de JOYSTICKS, src/logique/commandes.js. */
    joystick: 'moyen',
    /** Mouvements réduits : null = suivre l'appareil (prefers-reduced-motion). */
    reduit: null,
    /** Couleur du personnage : n de --nv-joueur-n (1 à 6). */
    couleur: 3,
    /** Le compagnon de voyage parle de lui-même (#484) ; faux : seulement quand on le lui demande. */
    parleSeul: true,
    /** Rappel des touches déjà montré (#513) : déplié au premier lancement seulement, replié ensuite. */
    touchesVues: false,
    /** Conseils dans le jeu (#582) : bulles de la première fois ; faux : coupées par « Plus de conseils » ou le menu. */
    conseils: true,
    /** Sons du jeu (super course). */
    sons: true,
};

/** Clé d'une destination du voyage (lieu du carnet) et d'un objet de cette destination. */
export const cleLieu = (destination) => `${destination.rang}/${destination.scene.id}`;
export const cleObjet = (destination, emplacement) => `${cleLieu(destination)}/${emplacement}`;
/** Clé d'un lieu nommé découvert (#492) : rang de la destination et identifiant du lieu de sa scène. */
export const cleDecouvert = (destination, lieu) => `${destination.rang}/${lieu}`;

/** Tous les lieux et objets du voyage, dans l'ordre du jeu. */
export function clesDuVoyage(voyage) {
    return {
        lieux: voyage.map(cleLieu),
        objets: voyage.flatMap((d) => d.points.filter((p) => p.type === 'objet').map((p) => cleObjet(d, p.id))),
        decouverts: voyage.flatMap((d) => lieuxDe(d).map((l) => cleDecouvert(d, l.id))),
    };
}

/** Lieux nommés de la scène d'une destination gardés en mémoire (les MAX_LIEUX premiers). */
const lieuxDe = (d) => (Array.isArray(d.scene.lieux) ? d.scene.lieux : []).slice(0, MAX_LIEUX);

/** Masques de bits de la mémoire → clés « rang/lieu » ; une valeur abîmée ne découvre rien. */
function lireDecouverts(masques, voyage) {
    if (!Array.isArray(masques)) return [];
    return voyage.flatMap((d, rang) => {
        const m = masques[rang];
        if (!Number.isInteger(m) || m < 0) return [];
        return lieuxDe(d).filter((_, i) => Math.floor(m / 2 ** i) % 2 === 1).map((l) => cleDecouvert(d, l.id));
    });
}

/** Clés « rang/lieu » → un masque de bits par destination du voyage. */
function masquesDecouverts(cles, voyage) {
    return voyage.map((d) => lieuxDe(d).reduce((m, l, i) => (cles.includes(cleDecouvert(d, l.id)) ? m + 2 ** i : m), 0));
}

const listeConnue = (valeur, connus) => (Array.isArray(valeur) ? connus.filter((id) => valeur.includes(id)) : []);

const objet = (valeur) => (valeur && typeof valeur === 'object' && !Array.isArray(valeur) ? valeur : {});
const liste = (valeur) => (Array.isArray(valeur) ? valeur : []);

/** Ce qui désigne une ville dans la mémoire (#694) : les scènes de son voyage, dans l'ordre ; jamais son rang ni son titre. */
export const cleVille = (voyage) => voyage.map((d) => d.scene.id).join('+');

/** Carnet de la version 1 → clés de la version 2 (le marché en première destination). */
function carnetLot1(carnet) {
    const lieu = `0/${LOT1.lieu}`;
    return {
        lieux: liste(carnet.lieux).includes(LOT1.lieu) ? [lieu] : [],
        objets: liste(carnet.objets).filter((id) => Object.hasOwn(LOT1.objets, id)).map((id) => `${lieu}/${LOT1.objets[id]}`),
    };
}

/**
 * Mémoire d'avant la version 7 → { [ville]: progression }, ou {} si aucune scène connue n'y est visitée. Tous ses lieux dans
 * le voyage ouvert : c'est lui (voyage de plusieurs destinations, en partie visité) ; sinon, la ville des scènes visitées.
 */
function villeDAvant(m, voyage, { niveauAvant, sceneConnue }) {
    const recente = UNE_VILLE.includes(m.version);
    const { decouverts, nouveaux, ...carnet } = recente ? objet(m.carnet) : carnetLot1(objet(m.carnet));
    const lieux = liste(carnet.lieux).map((l) => /^(\d+)\/([a-z0-9-]+)$/.exec(l)).filter((l) => l && sceneConnue(l[2]));
    if (!lieux.length) return {};
    const ici = clesDuVoyage(voyage).lieux;
    const ville = lieux.every(([l]) => ici.includes(l)) ? cleVille(voyage)
        : lieux.sort((a, b) => a[1] - b[1]).map((l) => l[2]).join('+');
    return {
        [ville]: {
            destination: recente ? m.destination : 0,
            carnet: { ...carnet, ...(m.version >= 5 ? { decouverts } : {}), ...(nouveaux ? { nouveaux } : {}) },
            missions: m.version >= 3 ? m.missions : null,
            niveau: m.version === 6 ? m.niveau : niveauAvant,
            ...(Number.isInteger(m.quand) ? { quand: m.quand } : {}),
        },
    };
}

/** Identifiant de partie gardé (#840) : court, tel que Navinum le donne. */
const estGroupe = (id) => typeof id === 'string' && id.length > 0 && id.length <= 100;

/** Carnet de la partie (#840) lu dans la mémoire d'une ville, ou null. */
function lirePartie(valeur, voyage) {
    const p = objet(valeur);
    if (!estGroupe(p.groupe)) return null;
    const connus = clesDuVoyage(voyage).objets;
    const [objets, dejaRecus] = [listeConnue(p.objets, connus), listeConnue(p.dejaRecus, connus)];
    return {
        groupe: p.groupe, objets, decouverts: lireDecouverts(p.decouverts, voyage),
        ...avecRecus(listeConnue(p.recus, connus), objets), ...(dejaRecus.length ? { dejaRecus } : {}),
    };
}

/** Deux lectures du carnet de la partie (reunir()) : la même partie, ensemble ; sinon celle de la visite, la plus récente. */
function reunirParties(joueur, visite, connus) {
    if (!joueur || !visite || joueur.groupe !== visite.groupe) return visite ?? joueur ?? null;
    const ensemble = (cle, tous) => tous.filter((c) => joueur[cle]?.includes(c) || visite[cle]?.includes(c));
    const [objets, dejaRecus] = [ensemble('objets', connus.objets), ensemble('dejaRecus', connus.objets)];
    return {
        groupe: visite.groupe, objets, decouverts: ensemble('decouverts', connus.decouverts),
        ...avecRecus(ensemble('recus', connus.objets), objets), ...(dejaRecus.length ? { dejaRecus } : {}),
    };
}

/** Progressions de la mémoire, par ville, telles qu'elles y sont (celle de la ville ouverte reste à vérifier). */
function villesDe(memoire, voyage, { niveauAvant = null, sceneConnue = () => true } = {}) {
    const m = objet(memoire);
    return m.version === VERSION ? objet(m.villes) : villeDAvant(m, voyage, { niveauAvant, sceneConnue });
}

/**
 * Mémoire lue (ou null) et voyage de la configuration → { carnet, carnetPartie, destination, options, missions, dernierNiveau } sûrs, ceux
 * de la ville ouverte, et `autresVilles` : la progression des autres, telle quelle, à redonner à memoireAEcrire().
 * `dernierNiveau` n'est pas comparé aux niveaux proposés (niveauDeDepart() s'en charge) ; `niveauAvant` : celui d'une
 * mémoire d'avant la version 6 ; `sceneConnue(id)` : la scène existe-t-elle dans le jeu (mémoire d'avant la version 7) ?
 */
export function lireMemoire(memoire, voyage, { niveauAvant = null, sceneConnue = () => true } = {}) {
    const o = objet(objet(memoire).options);
    const connus = clesDuVoyage(voyage);
    const { [cleVille(voyage)]: ouverte, ...autresVilles } = villesDe(memoire, voyage, { niveauAvant, sceneConnue });
    const v = objet(ouverte);
    const lu = objet(v.carnet);
    return {
        missions: lireSuivi(v.missions, voyage),
        dernierNiveau: typeof v.niveau === 'string' && v.niveau ? v.niveau : null,
        carnet: {
            lieux: listeConnue(lu.lieux, connus.lieux),
            objets: listeConnue(lu.objets, connus.objets),
            decouverts: lireDecouverts(lu.decouverts, voyage),
            ...avecNouveaux(lireDecouverts(lu.nouveaux, voyage)),
            ...avecRecus(listeConnue(lu.recus, connus.objets), listeConnue(lu.objets, connus.objets)),
        },
        carnetPartie: lirePartie(v.partie, voyage),
        position: lirePosition(v.position, voyage),
        destination: Number.isInteger(v.destination) && v.destination >= 0 && v.destination < voyage.length ? v.destination : 0,
        options: {
            qualite: REGLAGES.includes(o.qualite) ? o.qualite : OPTIONS_PAR_DEFAUT.qualite,
            sensibilite: SENSIBILITES.includes(o.sensibilite) ? o.sensibilite : OPTIONS_PAR_DEFAUT.sensibilite,
            inverser: o.inverser === true,
            joystick: Object.hasOwn(JOYSTICKS, o.joystick ?? '') ? o.joystick : OPTIONS_PAR_DEFAUT.joystick,
            reduit: typeof o.reduit === 'boolean' ? o.reduit : null,
            couleur: Number.isInteger(o.couleur) && o.couleur >= 1 && o.couleur <= 6 ? o.couleur : OPTIONS_PAR_DEFAUT.couleur,
            parleSeul: o.parleSeul !== false,
            touchesVues: o.touchesVues === true,
            conseils: o.conseils !== false,
            sons: o.sons !== false,
        },
        autresVilles,
    };
}

/** Durée (min) pendant laquelle rouvrir le jeu dans une ville déjà visitée est une reprise (page rechargée, réseau coupé, #670). */
export const DUREE_REPRISE = 10;
const enMinutes = (ms) => Math.floor(ms / 60000);

/** La ville de `voyage` a-t-elle été écrite dans cette mémoire il y a moins de DUREE_REPRISE min ? `maintenant` : Date.now(). */
export function estRecente(memoire, voyage, maintenant) {
    const { quand } = objet(villesDe(memoire, voyage)[cleVille(voyage)]);
    const age = enMinutes(maintenant) - (Number.isInteger(quand) ? quand : -Infinity);
    return age >= 0 && age < DUREE_REPRISE;
}

/**
 * { carnet, carnetPartie, destination, position, options, missions, voyage, dernierNiveau, autresVilles } → objet à écrire par api.memoire.ecrire(),
 * sous TAILLE_MEMOIRE. `voyage` : celui de la ville ouverte (sans lui, seuls les réglages et les autres villes sont écrits).
 * `maintenant` (Date.now()) : date l'écriture (estRecente()). `finis` : niveaux finis dans la ville ouverte (#706).
 */
export function memoireAEcrire({ carnet, carnetPartie = null, destination, position = null, options, missions, voyage = [], dernierNiveau = null, autresVilles = {}, finis = [] }, maintenant = null) {
    const ville = cleVille(voyage);
    const ouverte = {
        destination,
        carnet: {
            lieux: [...carnet.lieux], objets: [...carnet.objets], decouverts: masquesDecouverts(carnet.decouverts ?? [], voyage),
            ...(carnet.nouveaux?.length ? { nouveaux: masquesDecouverts(carnet.nouveaux, voyage) } : {}),
            ...avecRecus(carnet.recus ?? []),
        },
        missions: suiviAEcrire(missions ?? { reussies: [], enCours: null }),
        niveau: dernierNiveau,
        ...(finis.length ? { finis: [...finis] } : {}),
        ...(position ? { position: positionAEcrire(position) } : {}),
        ...(carnetPartie ? { partie: { ...carnetPartie, decouverts: masquesDecouverts(carnetPartie.decouverts, voyage) } } : {}),
        ...(maintenant === null ? {} : { quand: enMinutes(maintenant) }),
    };
    // La ville ouverte en dernier : borner() raccourcit les autres d'abord
    const villes = { ...autresVilles, ...(ville ? { [ville]: ouverte } : {}) };
    const niveauxFinis = Object.fromEntries(Object.entries(villes).map(([v, p]) => [v, liste(objet(p).finis)]).filter(([, f]) => f.length));
    return borner({ version: VERSION, options: { ...options }, ...(Object.keys(niveauxFinis).length ? { niveauxFinis } : {}), villes }, TAILLE_MEMOIRE);
}

/** Progression d'une première visite (#696) ; réglages et autres villes sont ceux du jeu. */
export const villeNeuve = ({ options, autresVilles = {} }) => ({
    carnet: { lieux: [], objets: [], decouverts: [] }, carnetPartie: null, missions: { reussies: [], enCours: null }, destination: 0, position: null, dernierNiveau: null, options, autresVilles,
});

/** Reste-t-il quelque chose de la ville ouverte : visite, objet, monument, mission, position ? « Continuer » ou « Nouvelle partie » à l'entrée. */
export const villeCommencee = ({ carnet, missions, position }) => Boolean(
    carnet.lieux.length || carnet.objets.length || carnet.decouverts.length || missions.reussies.length || missions.enCours || position);

/** Mémoire à écrire pour recommencer la ville ouverte (#696) : elle n'y est plus du tout, tout le reste y est. */
export const memoireSansLaVille = (etat) => memoireAEcrire({ ...villeNeuve(etat), voyage: [] });

/** Progression d'une ville qui n'est pas ouverte (telle que dans la mémoire) : celle du joueur et celle de la visite, comme reunir(). */
function reunirVille(joueur, visite) {
    const [a, b] = [objet(joueur), objet(visite)];
    const [ca, cb] = [objet(a.carnet), objet(b.carnet)];
    const ensemble = (cle) => [...new Set([...liste(ca[cle]), ...liste(cb[cle])])];
    const bits = (n) => (Number.isInteger(n) && n >= 0 ? n : 0);
    const masques = (cle) => {
        const [x, y] = [liste(ca[cle]), liste(cb[cle])];
        return Array.from({ length: Math.max(x.length, y.length) }, (_, i) => bits(x[i]) | bits(y[i])); // MAX_LIEUX bits : tient en 32
    };
    const nouveaux = masques('nouveaux');
    const finis = [...new Set([...liste(a.finis), ...liste(b.finis)])];
    return {
        ...b, ...a,
        carnet: { lieux: ensemble('lieux'), objets: ensemble('objets'), decouverts: masques('decouverts'), ...(nouveaux.some(Boolean) ? { nouveaux } : {}), ...avecRecus(ensemble('recus'), ensemble('objets')) },
        missions: reunirSuivis(a.missions, b.missions),
        niveau: a.niveau ?? b.niveau ?? null,
        ...(finis.length ? { finis } : {}),
        ...(b.position ?? a.position ? { position: b.position ?? a.position } : {}),
    };
}

/**
 * Voyage commencé sans joueur (`visite`) réuni à celui du joueur qui arrive (`joueur`), tous deux lus par lireMemoire() (#677),
 * ville par ville (#694). Rien ne se perd, ni dans le carnet ni des missions réussies (#698) ; mission en cours et réglages sont ceux du joueur. Destination : la sienne,
 * sauf si `memeVille` (il revient de la connexion demandée ici), et jamais aux dépens d'une mission en cours, qui se joue à sa
 * destination. Position (#687) : celle de la visite, qu'il vient de quitter, si elle vaut là où il reprend.
 */
export function reunir(joueur, visite, voyage, { memeVille = false } = {}) {
    const connus = clesDuVoyage(voyage);
    const ensemble = (cle) => connus[cle].filter((c) => joueur.carnet[cle].includes(c) || visite.carnet[cle].includes(c));
    const ici = memeVille && !joueur.missions.enCours;
    const destination = ici ? visite.destination : joueur.destination;
    const dernierNiveau = (ici ? visite.dernierNiveau : null) ?? joueur.dernierNiveau ?? visite.dernierNiveau;
    const [siennes, vues] = [joueur.autresVilles ?? {}, visite.autresVilles ?? {}];
    return {
        ...joueur,
        carnet: {
            lieux: ensemble('lieux'), objets: ensemble('objets'), decouverts: ensemble('decouverts'),
            ...avecNouveaux(connus.decouverts.filter((c) => [joueur, visite].some((v) => v.carnet.nouveaux?.includes(c)))),
            ...avecRecus(connus.objets.filter((c) => [joueur, visite].some((v) => v.carnet.recus?.includes(c))), ensemble('objets')),
        },
        carnetPartie: reunirParties(joueur.carnetPartie, visite.carnetPartie, connus),
        missions: reunirSuivis(joueur.missions, visite.missions),
        destination,
        dernierNiveau,
        position: positionReunie([visite.position, joueur.position], { destination, niveau: dernierNiveau }),
        autresVilles: { ...siennes, ...Object.fromEntries(Object.keys(vues).map((ville) => [ville, reunirVille(siennes[ville], vues[ville])])) },
    };
}

/** Ajoute un lieu visité ou un objet ramassé (sans doublon, dans l'ordre du voyage). Rend un nouveau carnet. */
export function visiter(carnet, destination, voyage) {
    const cle = cleLieu(destination);
    return { ...carnet, lieux: clesDuVoyage(voyage).lieux.filter((id) => id === cle || carnet.lieux.includes(id)) };
}
export function ramasser(carnet, destination, emplacement, voyage) {
    const cle = cleObjet(destination, emplacement);
    const { recus = [], ...reste } = carnet;
    return { ...reste, objets: clesDuVoyage(voyage).objets.filter((id) => id === cle || carnet.objets.includes(id)), ...avecRecus(recus, [cle]) };
}

/** `recus` (#770) sans ceux que le joueur a ramassés ; absent du carnet quand il n'y en a pas. */
function avecRecus(cles, ramasses = []) {
    const recus = cles.filter((c) => !ramasses.includes(c));
    return recus.length ? { recus } : {};
}

/** Objets de mission trouvés par l'équipe (`cles`) mis dans ce carnet, `retires` en sort (ce n'était pas le bon). Le même carnet si rien ne change. */
export function recevoir(carnet, { cles, retires = [] }, voyage) {
    const { recus = [], ...reste } = carnet;
    const apres = clesDuVoyage(voyage).objets.filter((c) => !carnet.objets.includes(c) && !retires.includes(c) && (cles.includes(c) || recus.includes(c)));
    return apres.length === recus.length && apres.every((c) => recus.includes(c)) ? carnet : { ...reste, ...avecRecus(apres) };
}

/** L'objet `cle` est-il dans le carnet, ramassé ou reçu de l'équipe ? */
export const possede = (carnet, cle) => carnet.objets.includes(cle) || Boolean(carnet.recus?.includes(cle));

/** Lieux nommés `ids` de `destination` découverts (#492, sans doublon, dans l'ordre du voyage). Rend un nouveau carnet. */
export function decouvrir(carnet, destination, ids, voyage) {
    const cles = ids.map((id) => cleDecouvert(destination, id));
    const deja = carnet.decouverts ?? [];
    return { ...carnet, decouverts: clesDuVoyage(voyage).decouverts.filter((c) => cles.includes(c) || deja.includes(c)) };
}

/** `nouveaux` (#685) : absent du carnet quand il n'y a rien de nouveau. */
const avecNouveaux = (cles) => (cles.length ? { nouveaux: cles } : {});

/** Lieux `ids` de `destination` dont la page vient d'arriver, pas encore ouverte (pastille du carnet). Rend un nouveau carnet. */
export const marquerNouveaux = (carnet, destination, ids) => ({
    ...carnet, ...avecNouveaux([...new Set([...(carnet.nouveaux ?? []), ...ids.map((id) => cleDecouvert(destination, id))])]),
});

/** Page ouverte : ses lieux `ids` ne sont plus nouveaux. Le même carnet s'ils ne l'étaient pas. */
export function marquerLus(carnet, rang, ids) {
    const lues = ids.map((id) => `${rang}/${id}`);
    if (!carnet.nouveaux?.some((c) => lues.includes(c))) return carnet;
    const { nouveaux, ...reste } = carnet;
    return { ...reste, ...avecNouveaux(nouveaux.filter((c) => !lues.includes(c))) };
}

/** Lieux nommés de `destination` déjà découverts : leurs identifiants (plan, `lieux`). */
export function decouvertsDe(carnet, destination) {
    const prefixe = `${destination.rang}/`;
    return (carnet.decouverts ?? []).filter((c) => c.startsWith(prefixe)).map((c) => c.slice(prefixe.length));
}

const idsDe = (cles, destination) => {
    const prefixe = `${cleLieu(destination)}/`;
    return cles.filter((id) => id.startsWith(prefixe)).map((id) => id.slice(prefixe.length));
};

/** Objets de `destination` ramassés par ce joueur (ils ont quitté sa scène) : leurs identifiants de points (emplacements). */
export const ramassesDe = (carnet, destination) => idsDe(carnet.objets, destination);

/** Objets de `destination` reçus de l'équipe (#770) : dans le carnet, mais encore dans la scène. */
export const recusDe = (carnet, destination) => idsDe(carnet.recus ?? [], destination);

/**
 * Objets de `destination` : { faites (dans le carnet, ramassés ou reçus de l'équipe), total } (compteurs du carnet, #513). Ceux d'un autre niveau de
 * difficulté, gardés dans le carnet, ne comptent pas (#574).
 */
export function objetsDe(carnet, destination) {
    const objets = destination.points.filter((p) => p.type === 'objet');
    return { faites: objets.filter((p) => possede(carnet, cleObjet(destination, p.id))).length, total: objets.length };
}

/** Compte des objets d'une destination en texte : « 1/2 ». */
export function compteObjets(carnet, destination) {
    const { faites, total } = objetsDe(carnet, destination);
    return `${faites}/${total}`;
}

/** Mouvements réduits en vigueur : le choix du joueur, sinon celui de l'appareil. */
export function mouvementsReduits(options, appareil) {
    return options.reduit ?? appareil;
}

/** Sensibilité 1 à 5 → radians par pixel de glissement (3 = 0,005, la valeur de camera.orbiter()). */
export function radiansParPixel(sensibilite) {
    return 0.005 * 1.5 ** (sensibilite - 3);
}
