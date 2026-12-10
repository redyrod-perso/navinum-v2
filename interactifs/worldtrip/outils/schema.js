/*
 * Schéma de la configuration (#387) : `configSchema` de public/navinum.json, construit à partir du catalogue des scènes
 * (src/scenes/<id>/plan.json) et des formes et apparences du jeu (src/logique/voyage.js), pour qu'ils ne divergent
 * jamais (tests/configuration.test.js vérifie que le manifeste est à jour).
 *
 *     node outils/schema.js        # depuis interactifs/worldtrip : réécrit configSchema dans public/navinum.json
 *
 * Emplacements : une liste unique (`enum`) des emplacements de toutes les scènes, valeur « scène/emplacement », libellé
 * « Le marché · derrière l'étal aux poissons » ; le jeu ignore (et signale) un emplacement d'une autre scène que celle
 * de sa destination. Pas de `oneOf` par scène (#387) : Navinum ne cherche les images de la médiathèque
 * (`navinum-media`) que dans `properties` et `items`, pas dans un `oneOf` (elles n'y seraient ni vérifiées ni
 * changées en adresses absolues).
 */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { APPARENCES, APPARENCE_PAR_DEFAUT, FORMES, LIMITES } from '../src/logique/voyage.js';

const racine = new URL('../', import.meta.url);
const dossier = new URL('src/scenes/', racine);
const ordre = ['marche', 'village'];
const ids = readdirSync(dossier, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)
    .sort((a, b) => (ordre.indexOf(a) + 1 || 99) - (ordre.indexOf(b) + 1 || 99) || a.localeCompare(b));
const plans = ids.map((id) => JSON.parse(readFileSync(new URL(`${id}/plan.json`, dossier))));

const chaine = (title, min, max, extra = {}) => ({ title, type: 'string', ...(min ? { minLength: min } : {}), maxLength: max, ...extra });
const choixParmi = (title, valeurs, libelles, extra = {}) => ({
    title, type: 'string', enum: valeurs, options: { enum_titles: libelles }, ...extra,
});

/** Voyage par défaut : celui du lot 1 (le marché, Rosa, les citrons et l'amphore), pour qu'un placement reste identique. */
export const VOYAGE_PAR_DEFAUT = [{
    scene: 'marche',
    titre: 'Le marché',
    accueil: 'Bienvenue sur la place du marché, au bord de la mer. Promène-toi entre les étals, parle aux marchands et remplis ton carnet de voyage.',
    pnj: [{
        emplacement: 'marche/etal-poissons',
        nom: 'Rosa',
        metier: 'marchande de poissons',
        apparence: 'marchande',
        replique: 'Bonjour ! Mes sardines ont été pêchées cette nuit, juste là, dans la baie. Tu veux savoir comment on les attrape ?',
        choix: ['Oui, comment faites-vous ?', 'Non merci, je regarde seulement.'],
        reponses: [
            'Les pêcheurs sortent avant l\'aube avec un grand filet tendu entre deux barques. Les sardines vivent en bancs : quand on en trouve une, on en trouve mille !',
            'Regarde, regarde ! Et va voir les citrons de mon voisin : on les presse sur les sardines grillées.',
        ],
    }],
    objets: [
        {
            emplacement: 'marche/devant-citrons',
            nom: 'Les citrons de Menton',
            texte: 'Ces citrons poussent au bord de la Méditerranée, là où il ne gèle presque jamais. Leur peau épaisse est très parfumée : on la râpe dans les gâteaux et les sauces. Chaque hiver, la ville de Menton leur consacre une grande fête.',
            forme: 'cagette',
        },
        {
            emplacement: 'marche/pres-fontaine',
            nom: 'Une amphore d\'huile d\'olive',
            texte: 'Depuis l\'Antiquité, on transporte l\'huile, le vin et le grain dans des amphores en terre cuite. Les Grecs et les Romains en chargeaient des milliers dans leurs bateaux. L\'olivier pousse tout autour de la Méditerranée.',
            forme: 'amphore',
        },
    ],
}];

/** Emplacements de toutes les scènes réservés au `type` : valeur « scène/emplacement », libellé « Scène · libellé ». */
function emplacements(type) {
    const liste = plans.flatMap((p) => p.emplacements.filter((e) => e.pour.includes(type)).map((e) => ({ id: `${p.id}/${e.id}`, libelle: `${p.titre} · ${e.libelle}` })));
    return choixParmi('Emplacement', liste.map((e) => e.id), liste.map((e) => e.libelle), {
        description: 'Choisissez un emplacement de la scène de cette destination (les autres sont ignorés par le jeu).',
    });
}

const apparence = () => choixParmi('Apparence', Object.keys(APPARENCES), Object.values(APPARENCES).map((a) => a.libelle), {
    description: 'Le personnage du jeu, en d\'autres couleurs (vêtements, peau, cheveux).',
    default: APPARENCE_PAR_DEFAUT,
});
const forme = () => choixParmi('Forme', Object.keys(FORMES), Object.values(FORMES).map((f) => f.libelle), {
    description: 'L\'objet en 3D posé sur l\'emplacement, et son dessin dans le carnet.',
    default: Object.keys(FORMES)[0],
});

const destination = () => ({
    title: 'Destination',
    type: 'object',
    required: ['scene', 'titre', 'pnj', 'objets'],
    properties: {
        scene: choixParmi('Scène', plans.map((p) => p.id), plans.map((p) => p.titre), {
            description: 'Le décor de la destination ; ses personnages et ses objets se placent sur ses emplacements.',
            default: plans[0].id,
        }),
        titre: chaine('Titre de la destination', 0, 80, { description: 'Vide : le nom de la scène.', default: '' }),
        accueil: chaine('Texte d\'accueil', 0, 600, {
            description: 'Affiché pendant le chargement de la destination.', format: 'textarea', default: '',
        }),
        pnj: {
            title: 'Personnages à rencontrer (PNJ)',
            description: `${LIMITES.pnj} au plus, chacun sur son emplacement (un seul élément par emplacement).`,
            type: 'array',
            maxItems: LIMITES.pnj,
            default: [],
            items: {
                title: 'Personnage',
                type: 'object',
                required: ['emplacement', 'nom', 'apparence', 'replique', 'choix', 'reponses'],
                properties: {
                    emplacement: emplacements('pnj'),
                    nom: chaine('Nom', 1, 40),
                    metier: chaine('Métier', 0, 60, { description: 'Affiché après le nom : « Rosa, marchande de poissons ».' }),
                    apparence: apparence(),
                    replique: chaine('Réplique', 1, 400, { format: 'textarea' }),
                    choix: {
                        title: 'Choix du joueur',
                        description: 'Les deux réponses que le joueur peut faire à la réplique.',
                        type: 'array', minItems: 2, maxItems: 2,
                        items: chaine('Choix', 1, 120),
                    },
                    reponses: {
                        title: 'Réponses du personnage',
                        description: 'Sa réplique à chaque choix, dans le même ordre.',
                        type: 'array', minItems: 2, maxItems: 2,
                        items: chaine('Réponse', 1, 400, { format: 'textarea' }),
                    },
                },
            },
        },
        objets: {
            title: 'Objets à trouver',
            description: `${LIMITES.objets} au plus, chacun sur son emplacement (un seul élément par emplacement).`,
            type: 'array',
            maxItems: LIMITES.objets,
            default: [],
            items: {
                title: 'Objet',
                type: 'object',
                required: ['emplacement', 'nom', 'texte', 'forme'],
                properties: {
                    emplacement: emplacements('objet'),
                    nom: chaine('Nom', 1, 60),
                    texte: chaine('Texte de la fiche', 1, 600, { format: 'textarea' }),
                    forme: forme(),
                    image: {
                        title: 'Image de la fiche (facultative)',
                        description: 'Une image de la médiathèque ; sans image, le dessin de la forme.',
                        type: 'string',
                        format: 'navinum-media',
                    },
                },
            },
        },
    },
});

export function schema() {
    return {
        type: 'object',
        properties: {
            destinations: {
                title: 'Destinations',
                description: `1 à ${LIMITES.destinations} destinations, jouées dans l'ordre. Choisissez d'abord la scène de chacune.`,
                type: 'array',
                minItems: 1,
                maxItems: LIMITES.destinations,
                items: destination(),
                default: VOYAGE_PAR_DEFAUT,
            },
            bandeau: {
                title: 'Bandeau Navinum',
                description: 'Affiche en haut du jeu le bandeau Navinum (joueur, score, XP, médailles).',
                type: 'boolean',
                default: true,
            },
        },
    };
}

if (process.argv[1] && new URL(`file://${process.argv[1]}`).href === import.meta.url) {
    const fichier = new URL('public/navinum.json', racine);
    const manifeste = JSON.parse(readFileSync(fichier));
    manifeste.configSchema = schema();
    writeFileSync(fichier, `${JSON.stringify(manifeste, null, 2)}\n`);
    console.log('public/navinum.json : configSchema réécrit');
}
