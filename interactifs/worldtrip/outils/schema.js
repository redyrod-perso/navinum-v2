/*
 * Schéma de la configuration (#387) : `configSchema` de public/navinum.json, construit à partir du catalogue des scènes
 * (src/scenes/<id>/plan.json) et des formes et apparences du jeu (src/logique/voyage.js), pour qu'ils ne divergent
 * jamais (tests/configuration.test.js vérifie que le manifeste est à jour).
 *
 *     node outils/schema.js        # depuis interactifs/worldtrip : réécrit configSchema dans public/navinum.json
 *
 * Emplacements : une liste unique (`enum`) des emplacements de toutes les scènes, valeur « scène/emplacement », libellé
 * « Le marché · derrière l'étal aux poissons » ; le jeu ignore (et signale) un emplacement d'une autre scène que celle
 * de sa destination. Pas de `oneOf` par scène (#387) : Navinum n'y lit ni les images de la médiathèque (`navinum-media`)
 * ni les options `x-navinum`, et refuse le manifeste (#589, #594).
 *
 * Missions (#392) : leurs étapes forment l'épreuve d'une partie solo. `solution`, `indices` et `explication` sont des
 * champs secrets (`x-navinum.secret`) : jamais envoyés au navigateur, jamais de `default` (le manifeste est public).
 * L'exemple de Rosa est donc dans le jeu de données `data/jeux/worldtrip`, pas dans les valeurs par défaut.
 * Mini-jeu (#850) : réglages repris du manifeste de l'interactif de ce jeu (MINI_JEUX, src/logique/mini-jeux.js).
 *
 * Tutoriel (#581) : écran « Ta mission » dans chaque destination (`accueilTutoriel`), écrans des commandes dans l'onglet
 * « Tutoriel » (`tutoriel.ecrans`), bulles dans le jeu (`tutoriel.bulles`, #582) ; textes mis en forme (`navinum-texte`), par défaut ceux de la maquette validée.
 *
 * Niveaux de difficulté (#573) : DIFFICULTES (`x-navinum.difficultes`) ; `niveaux` d'un personnage, d'un objet ou d'une
 * mission est pris dans ses identifiants, comme ceux des plans (src/logique/niveaux.js).
 */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { COMPAGNON_PAR_DEFAUT, NOM_MAX } from '../src/logique/compagnon.js';
import { BORNES_MISSIONS, RAYON_RECHERCHE, TYPES_ETAPES } from '../src/logique/missions.js';
import { MINI_JEUX } from '../src/logique/mini-jeux.js';
import { APPAREILS, BORNES_TUTORIEL, ELEMENTS, MODELES, MOMENTS } from '../src/logique/tutoriel.js';
import { CONSIGNE, PLANS } from '../src/logique/sequence.js';
import { APPARENCES, APPARENCE_PAR_DEFAUT, FORMES, LIMITES } from '../src/logique/voyage.js';
import { fiches } from './fiches.js';

/** Bonus du premier de l'équipe qui trouve un objet cherché (#770) : l'endroit où une étape le fait chercher, une fois par partie à plusieurs. */
const DECOUVERTES = { 'objet.trouve': { champ: 'objet', parmi: '/destinations/*/missions/*/etapes/*/ouChercher', premier: true } };

const racine = new URL('../', import.meta.url);
const dossier = new URL('src/scenes/', racine);
// Marseille d'abord (#493) : la scène proposée par défaut à une nouvelle destination
const ordre = ['marseille', 'marche', 'village'];
const ids = readdirSync(dossier, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)
    .sort((a, b) => (ordre.indexOf(a) + 1 || 99) - (ordre.indexOf(b) + 1 || 99) || a.localeCompare(b));
// Une scène en préparation (#551) n'est pas proposée dans l'admin : seulement `?scene=<id>`, pour les essais
const plans = ids.map((id) => JSON.parse(readFileSync(new URL(`${id}/plan.json`, dossier)))).filter((p) => !p.enPreparation);

const chaine = (title, min, max, extra = {}) => ({ title, type: 'string', ...(min ? { minLength: min } : {}), maxLength: max, ...extra });
const choixParmi = (title, valeurs, libelles, extra = {}) => ({
    title, type: 'string', enum: valeurs, options: { enum_titles: libelles }, ...extra,
});

/**
 * Niveaux de difficulté (#544, #573), du plus léger au plus complet : ils se suivent, chacun s'ouvre quand le précédent est fini dans la
 * ville (#697, src/logique/fin-niveau.js). Les identifiants ne changent pas (mémoire des joueurs, règles d'XP et de médailles). Textes montrés au musée (fiche de
 * l'interactif) et au joueur. Les mêmes pour toutes les villes : aucune n'y est nommée. Au joueur, la phrase de sa ville (outils/fiches.js) et
 * le contenu réel (src/logique/programme.js) remplacent `description` et `details` (#706).
 * Troisième niveau (#760) : `optionnel`, proposé seulement par les étapes qui le cochent, pour une ville qui le prévoit (`niveaux` de son plan).
 * Une ville peut donner à un niveau son nom et sa durée (outils/fiches.js, `noms` et `durees`).
 * Durées : calculées (#575, #697 ; méthode dans le README, « Recette des niveaux et durées »), à confirmer avec de vrais visiteurs.
 */
export const DIFFICULTES = {
    niveaux: [
        {
            id: 'decouverte',
            nom: '1 · Premiers pas',
            description: 'Le cœur du port, 2 ou 3 missions courtes, des indices en plus.',
            duree: 'environ 15 à 20 min',
            details: [
                'Carte : le cœur du port et ses abords, ouverts dès le départ',
                'Missions : 2 ou 3 selon la ville, de 2 à 4 étapes, 3 indices par étape',
                'Monuments : 3 ou 4 pages du carnet',
                'Médaille : les premiers pas dans la ville',
            ],
        },
        {
            id: 'explorateur',
            nom: '2 · Toute la ville',
            description: 'Toute la ville de 1880, ouverte dès l’arrivée : de nouvelles missions, tous les monuments.',
            duree: 'environ 30 à 45 min',
            details: [
                'Il s’ouvre, ville par ville, quand les missions du niveau 1 sont réussies',
                'Carte : toute la ville, tous les quartiers ouverts',
                'Missions : 2 ou 3 nouvelles selon la ville, de 2 à 4 étapes',
                'Monuments : toutes les pages du carnet, de 8 à 10 selon la ville',
                'Médaille : celle de la ville',
            ],
        },
        {
            id: 'troisieme',
            nom: '3 · La suite du voyage',
            description: 'De nouveaux quartiers et de nouvelles missions, pour aller plus loin dans la ville.',
            duree: 'environ 15 à 20 min',
            details: [
                'Seulement dans les villes qui l’ont prévu : ailleurs, ne pas le cocher',
                'Il s’ouvre, ville par ville, quand les missions du niveau 2 sont réussies',
            ],
            optionnel: true,
        },
    ],
    defaut: 'decouverte',
    champs: { proposes: 'niveauxProposes', defaut: 'niveauParDefaut' },
};

/** Niveaux d'un élément de la configuration : cases à cocher dans l'admin (liste à valeurs uniques), vide : tous. */
const niveaux = (quoi) => ({
    title: 'Niveaux de difficulté',
    description: `Les niveaux où ${quoi}. Rien de coché : tous les niveaux. Le niveau 3 n’existe que dans les villes qui l’ont prévu.`,
    type: 'array',
    uniqueItems: true,
    items: { type: 'string', enum: DIFFICULTES.niveaux.map((n) => n.id), options: { enum_titles: DIFFICULTES.niveaux.map((n) => n.nom) } },
});

/** Voyage du lot 1 (le marché, Rosa, les citrons et l'amphore) : le voyage par défaut jusqu'à #493, gardé pour les tests. */
export const VOYAGE_DU_MARCHE = [{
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

/** Texte mis en forme (`navinum-texte`) : un paragraphe par ligne, puis une liste de `points`. */
const enForme = (paragraphes, points = [], liste = 'ul') => [
    ...paragraphes.map((p) => `<p>${p}</p>`),
    points.length ? `<${liste}>${points.map((p) => `<li>${p}</li>`).join('')}</${liste}>` : '',
].join('');

/** Écran « Ta mission » proposé pour une nouvelle destination, valable partout (#581). */
export const ACCUEIL_PAR_DEFAUT = {
    titre: 'Ta mission',
    personnage: '',
    portrait: '',
    texte: enForme(
        ['<strong>Bienvenue !</strong>', 'Je suis {personnage}. Toi, tu es un voyageur venu découvrir les lieux.', '<strong>Ce qu\'on attend de toi</strong>'],
        ['Parle aux habitants : ils te confient des missions.', 'Ramasse des objets : ils se rangent dans ton carnet de voyage.', 'Une mission réussie rapporte de l\'XP, parfois une médaille.'],
    ),
    zooms: [
        { element: 'progression', legende: 'En bas : un segment par mission' },
        { element: 'xp', legende: 'XP et médailles' },
        { element: 'carnet', legende: 'Carnet' },
    ],
};

/**
 * Écrans des commandes (#581), communs à toutes les destinations. Un écran dont le texte change avec l'appareil est écrit
 * deux fois, une par appareil, dans le même ordre : « Commandes au clavier » / « au doigt » passe de l'un à l'autre.
 */
const ecranTutoriel = (valeurs) => ({ titre: '', modele: 'illustration', texte: '', texteVoix: '', image: '', reperes: [], appareil: 'tous', aPlusieurs: false, ...valeurs });
export const ECRANS_PAR_DEFAUT = [
    ecranTutoriel({
        titre: 'Se déplacer', appareil: 'toucher', image: 'images/tutoriel/deplacer-toucher.webp',
        texte: enForme([], ['<strong>Joystick</strong> : marcher, à fond pour courir.', '<strong>Glisser sur la scène</strong> : tourner la vue.', '<strong>Pincer</strong> : zoomer.']),
    }),
    ecranTutoriel({
        titre: 'Se déplacer', appareil: 'clavier', image: 'images/tutoriel/deplacer-clavier.webp',
        texte: enForme([], [
            '<strong>ZQSD, WASD ou flèches</strong> : marcher.', '<strong>Maj enfoncée</strong> : courir.',
            '<strong>Souris, bouton enfoncé</strong> : tourner la vue.', '<strong>Molette, ou + et −</strong> : zoomer, jusqu\'à la vue de dessus.',
        ]),
    }),
    ecranTutoriel({
        titre: 'Parler, carte et carnet', modele: 'zoom', appareil: 'toucher', image: 'images/tutoriel/reperes-toucher.webp',
        reperes: [{ x: 61, y: 75 }, { x: 5, y: 76 }, { x: 63, y: 29 }, { x: 95, y: 17 }],
        texte: enForme([], ['<strong>« Parler »</strong> près d\'un habitant.', '<strong>Mini-carte</strong> : la carte en grand.', '<strong>Carnet</strong> : objets, missions, monuments.', '<strong>Menu</strong> : réglages, aide.'], 'ol') + '<p><strong>Perdu ?</strong> Le bouton au chapeau te montre le chemin et les lieux proches.</p>',
    }),
    ecranTutoriel({
        titre: 'Parler, carte et carnet', modele: 'zoom', appareil: 'clavier', image: 'images/tutoriel/reperes-clavier.webp',
        reperes: [{ x: 90, y: 86 }, { x: 12, y: 69 }, { x: 60, y: 18 }, { x: 94, y: 18 }],
        texte: enForme([], [
            '<strong>Près d\'un habitant</strong> : E ou Entrée.', '<strong>Carte</strong> : M ou clic sur la mini-carte.',
            '<strong>Carnet</strong> : J ; objets, missions, monuments.', '<strong>Menu</strong> : Échap ; réglages, aide.',
        ], 'ol') + '<p><strong>Perdu ?</strong> C : on te montre le chemin et les lieux proches.</p>',
    }),
    ecranTutoriel({
        titre: 'À plusieurs', modele: 'grande-image', aPlusieurs: true, image: 'images/tutoriel/equipe.webp',
        texte: enForme([], ['<strong>Ton équipe</strong> est en haut à droite ; la carte montre où chacun se trouve.', '<strong>Missions d\'équipe</strong> : partagez-vous le travail. Ce que l\'un trouve compte pour tous.']),
        texteVoix: enForme([], ['<strong>La voix</strong> : maintiens le bouton micro.']),
    }),
];

/** Bulles de la première fois (#582) : un texte par appareil, la bulle montre l'élément dont elle parle. */
const bulle = (toucher, clavier = toucher) => ({ active: true, toucher: enForme(toucher), clavier: enForme(clavier) });
export const BULLES_PAR_DEFAUT = {
    boussole: bulle(['<strong>Suis la flèche !</strong>', 'Elle montre où aller. Le nombre dit à combien de mètres.']),
    personnage: bulle(['<strong>{personnage}</strong> veut te parler : touche ce bouton.'], ['<strong>{personnage}</strong> veut te parler : appuie sur E.']),
    mission: bulle(['<strong>Ta mission est en haut.</strong>', 'En bas, la barre avance à chaque mission réussie.']),
    objet: bulle(['<strong>{objet}</strong> : c\'est dans ton carnet.', 'Pour l\'ouvrir, touche ce bouton.'], ['<strong>{objet}</strong> : c\'est dans ton carnet.', 'Pour l\'ouvrir, appuie sur J.']),
    monument: bulle(['<strong>Approche-toi d\'un monument</strong> pour l\'ajouter à ton carnet.', 'Le repère montre {monument}.']),
};

/**
 * Voyage par défaut (#493) : Marseille vers 1880, ses personnages et ses objets comme dans le jeu de données
 * (data/jeux/worldtrip, parcours « marseille-1880 »), sans les missions (leurs solutions sont secrètes, le manifeste est
 * public) : sans mission, tous les quartiers sont ouverts, on y découvre les monuments du carnet.
 * `niveaux: []` (tous les niveaux) est écrit : le formulaire de l'admin masque un champ facultatif absent d'une valeur.
 */
export const VOYAGE_PAR_DEFAUT = [
    {
        scene: "marseille",
        titre: "Marseille vers 1880",
        accueil: "Bienvenue à Marseille, en 1880 ! Le Vieux-Port grouille de voiliers, de vapeurs et de marchands. Parle aux habitants et approche-toi des monuments : chacun ajoute sa page à ton carnet.",
        // Sans mission dans ce voyage : le texte ne promet que ce qu'on y trouve (celui du jeu de données parle des missions)
        accueilTutoriel: {
            titre: 'Ta mission',
            personnage: 'marseille/embarcadere-hotel-de-ville',
            portrait: '',
            texte: enForme(
                ['<strong>Bienvenue à Marseille, en 1880 !</strong>', 'Je suis {personnage}, je fais traverser le Vieux-Port. Toi, tu es un voyageur venu découvrir la ville.', '<strong>Ce qu\'on attend de toi</strong>'],
                ['Parle aux habitants : ils te racontent leur ville.', 'Approche-toi des monuments : chacun ajoute sa page à ton carnet de voyage.', 'Trouve toutes les pages pour gagner une médaille.'],
            ),
            zooms: [{ element: 'carnet', legende: 'Carnet' }, { element: 'xp', legende: 'XP et médailles' }],
        },
        photo: { active: true, ville: 'Marseille', annee: '1880' },
        pnj: [
            {
                emplacement: "marseille/embarcadere-hotel-de-ville",
                nom: "Marco",
                niveaux: [],
                metier: "patron du ferry-boat",
                apparence: "passeur",
                replique: "Approche, approche ! Mon ferry-boat est tout neuf : il traverse le port de l'hôtel de ville à la place aux Huiles.",
                choix: [
                    "Il va vite ?",
                    "Je préfère marcher."
                ],
                reponses: [
                    "Quelques minutes, à la rame et au courant ! Plus besoin de faire tout le tour du port par le quai des Belges.",
                    "Comme tu voudras ! Mais le tour du port, c'est long… Reviens quand tu veux."
                ]
            },
            {
                emplacement: "marseille/devant-facades",
                nom: "Honoré",
                niveaux: [],
                metier: "restaurateur",
                apparence: "restaurateur",
                replique: "Ah, un voyageur ! Ce soir, mon restaurant sert la meilleure bouillabaisse du port. Encore faut-il que je fasse mes courses…",
                choix: [
                    "C'est quoi, la bouillabaisse ?",
                    "Bon appétit !"
                ],
                reponses: [
                    "Une soupe de pêcheurs : des poissons de roche cuits dans un bouillon d'huile d'olive, d'ail, de fenouil et de safran. On dit « quand ça bout, tu abaisses » le feu !",
                    "Merci ! Repasse ce soir, je te garderai une assiette."
                ]
            },
            {
                emplacement: "marseille/bas-canebiere",
                nom: "Baptistin",
                niveaux: [],
                metier: "cordier",
                apparence: "cordier",
                replique: "Je tresse le chanvre pour les cordages des navires, comme les cordiers d'ici depuis des siècles.",
                choix: [
                    "Le chanvre ?",
                    "Bon courage !"
                ],
                reponses: [
                    "Une plante aux fibres très solides. En provençal, on l'appelle « canebe » : c'est elle qui a donné son nom à la Canebière, où poussaient les champs de chanvre des cordiers.",
                    "Merci ! Un navire sans cordage, c'est un navire qui ne part pas."
                ]
            },
            {
                emplacement: "marseille/halles-delacroix",
                nom: "Rosa",
                niveaux: [],
                metier: "poissonnière",
                apparence: "poissonniere",
                replique: "Rascasses, rougets, girelles ! Tout frais pêché de cette nuit ! Sous les halles, mes poissons restent à l'ombre.",
                choix: [
                    "Pourquoi des halles ?",
                    "Merci, Rosa !"
                ],
                reponses: [
                    "Un marché couvert, c'est plus propre et plus frais qu'en plein soleil. Les halles Delacroix sont celles du poisson ; la halle des Capucins, à côté, celle des fruits et légumes.",
                    "À ton service ! Et si un restaurateur te cherche des poissons de roche, tu sais où me trouver."
                ]
            },
            {
                emplacement: "marseille/halle-des-capucins",
                nom: "Fanny",
                niveaux: [],
                metier: "marchande de légumes",
                apparence: "marchande1880",
                replique: "Fenouil, ail, tomates, herbes de Provence ! Tout vient des jardins autour de la ville.",
                choix: [
                    "La halle est ancienne ?",
                    "Au revoir, Fanny !"
                ],
                reponses: [
                    "Elle a été bâtie en 1837 : avant, on vendait dans la rue, sous la pluie comme sous le soleil !",
                    "Au revoir ! Reviens quand tu veux, les légumes changent avec les saisons."
                ]
            },
            {
                emplacement: "marseille/consigne-sanitaire",
                nom: "Monsieur Lazare",
                niveaux: ["explorateur"],
                metier: "officier de santé",
                apparence: "officier",
                replique: "Halte ! Ici, c'est la Consigne sanitaire. Aucun navire n'accoste à Marseille sans notre permission.",
                choix: [
                    "Pourquoi tant de prudence ?",
                    "Je ne fais que passer."
                ],
                reponses: [
                    "Pour ne pas revivre 1720 : un navire venu d'Orient, le Grand-Saint-Antoine, a apporté la peste. Des dizaines de milliers de Marseillais en sont morts.",
                    "Passe donc, tu n'as pas l'air malade !"
                ]
            },
            {
                emplacement: "marseille/montee-des-accoules",
                nom: "Titin",
                niveaux: ["explorateur"],
                metier: "portefaix",
                apparence: "portefaix",
                replique: "Je porte les sacs et les ballots du port jusqu'aux maisons du Panier. Tu vois, là-haut, la grande cathédrale en chantier ?",
                choix: [
                    "La Major ?",
                    "Ça a l'air lourd !"
                ],
                reponses: [
                    "Oui, la nouvelle Major ! On la construit depuis 1852. Son architecte, Espérandieu, a aussi bâti Notre-Dame-de-la-Garde, la Bonne Mère, sur sa colline.",
                    "Ça l'est ! Mais un portefaix a de bonnes épaules."
                ]
            }
        ],
        objets: [
            {
                emplacement: "marseille/place-aux-huiles",
                nom: "Les jarres de la place aux Huiles",
                niveaux: [],
                texte: "Sur cette place, on déchargeait et on vendait l'huile d'olive, d'où son nom. Depuis juin 1880, un ferry-boat y accoste, venu de l'hôtel de ville, en face : c'est une nouveauté, tout Marseille vient l'essayer !",
                forme: "jarre"
            },
            {
                emplacement: "marseille/etal-delacroix",
                nom: "Une caisse de poissons de roche",
                niveaux: [],
                texte: "Rascasses, rougets, girelles : de petits poissons pêchés près des rochers de la côte. Trop pleins d'arêtes pour être vendus cher, ils sont parfaits pour la soupe des pêcheurs, la bouillabaisse.",
                forme: "poissons"
            },
            {
                emplacement: "marseille/etal-des-capucins",
                nom: "Un panier de fenouil et d'ail",
                niveaux: [],
                texte: "Des légumes et des aromates des jardins des environs, vendus à la halle des Capucins. Cette halle couverte de Noailles a été bâtie en 1837 pour abriter les marchands de fruits et légumes.",
                forme: "panier"
            },
            {
                emplacement: "marseille/milieu-du-quai",
                nom: "Une cagette d'oranges",
                niveaux: [],
                texte: "Débarquées ce matin d'un voilier venu d'Espagne. Sur le quai, on décharge tout ce que les navires apportent : oranges, café, épices, sacs de blé… Depuis l'ouverture du canal de Suez en 1869, les vapeurs arrivent aussi d'Orient.",
                forme: "cagette"
            },
            {
                emplacement: "marseille/quai-de-la-consigne",
                nom: "Le registre de la Consigne",
                niveaux: ["explorateur"],
                texte: "Dans ce gros registre, les officiers de santé notent chaque navire qui arrive : son nom, d'où il vient, ses escales et la décision prise. Libre pratique : il peut décharger. Quarantaine : il reste isolé jusqu'à ce qu'on soit sûr que personne n'est malade.",
                forme: "registre"
            },
            {
                emplacement: "marseille/rue-des-muettes",
                nom: "Un rouleau de cordage",
                niveaux: ["explorateur"],
                texte: "Un cordage de chanvre, tressé par les cordiers de la ville. Le chanvre (« canebe » en provençal) poussait autrefois là où passe aujourd'hui la Canebière.",
                forme: "cordage"
            }
        ]
    }
];

/** Emplacements de toutes les scènes réservés au `type` : valeur « scène/emplacement », libellé « Scène · libellé ». */
function emplacements(type) {
    const liste = plans.flatMap((p) => p.emplacements.filter((e) => e.pour.includes(type)).map((e) => ({ id: `${p.id}/${e.id}`, libelle: `${p.titre} · ${e.libelle}` })));
    return choixParmi('Emplacement', liste.map((e) => e.id), liste.map((e) => e.libelle), {
        description: 'Choisissez un emplacement de la scène de cette destination (les autres sont ignorés par le jeu).',
    });
}

/** Emplacements de toutes les scènes qui accueillent un PNJ ou un objet (lieu d'une étape de mission). */
function emplacementsTous(title, description, vide = 'Le personnage qui confie la mission') {
    // Première valeur vide : le formulaire de l'admin choisit sinon le premier emplacement d'office
    const liste = [{ id: '', libelle: vide },
        ...plans.flatMap((p) => p.emplacements.map((e) => ({ id: `${p.id}/${e.id}`, libelle: `${p.titre} · ${e.libelle}` })))];
    return choixParmi(title, liste.map((e) => e.id), liste.map((e) => e.libelle), { description, default: '' });
}

/** Lieux des cartes de toutes les scènes (« Va voir… », #690) : ceux qu'on découvre en s'en approchant. */
function lieuxTous(title, description) {
    const liste = [{ id: '', libelle: 'Aucun' }, ...plans.flatMap((p) => (p.lieux ?? []).map((l) => ({ id: `${p.id}/${l.id}`, libelle: `${p.titre} · ${l.nom}` })))];
    return choixParmi(title, liste.map((l) => l.id), liste.map((l) => l.libelle), { description, default: '' });
}

/** Réponses possibles d'une étape : le numéro d'un choix (quiz, dialogue), l'emplacement d'un objet (collecte), ou le mini-jeu réussi (#850, jugé à part). */
function reponsesPossibles() {
    const objets = plans.flatMap((p) => p.emplacements.filter((e) => e.pour.includes('objet'))
        .map((e) => ({ id: `${p.id}/${e.id}`, libelle: `Objet : ${p.titre} · ${e.libelle}` })));
    const choix = Array.from({ length: BORNES_MISSIONS.choixMax }, (_, i) => ({ id: String(i + 1), libelle: `Choix ${i + 1}` }));
    return [...choix, { id: 'mini-jeu', libelle: 'Mini-jeu réussi' }, ...objets];
}

/** Mini-jeu d'une étape : lequel, et ses réglages, ceux de son propre interactif. */
const miniJeu = () => ({
    title: 'Mini-jeu',
    description: 'Pour une étape « Mini-jeu ». Il se joue aussi seul, depuis le portail ; ses réglages d\'ici ne valent que pour cette étape.',
    type: 'object',
    required: ['jeu'],
    properties: {
        jeu: choixParmi('Jeu', Object.keys(MINI_JEUX), Object.values(MINI_JEUX).map((m) => m.libelle)),
        apres: chaine('Ce que dit le personnage une fois le mini-jeu réussi (facultatif)', 0, 300, { description: 'Jamais dit si l\'étape est passée.' }),
        ...Object.fromEntries(Object.values(MINI_JEUX).map((m) => {
            const { properties } = JSON.parse(readFileSync(new URL(`../${m.manifeste}/public/navinum.json`, racine), 'utf8')).configSchema;
            return [m.champ, {
                title: m.libelle.split(' : ')[0], type: 'object', properties: Object.fromEntries(m.reglages.map((r) => [r, properties[r]])),
            }];
        })),
    },
});

/** Étape d'une mission (#392) : champs publics, puis les secrets jugés et révélés par le serveur. */
const etape = () => ({
    title: 'Étape',
    type: 'object',
    required: ['type', 'consigne', 'texte', 'solution'],
    properties: {
        type: choixParmi('Type', Object.keys(TYPES_ETAPES), Object.values(TYPES_ETAPES).map((t) => t.libelle), {
            default: Object.keys(TYPES_ETAPES)[0],
        }),
        consigne: chaine('Consigne', 1, 120, {
            description: 'Courte, affichée dans la liste des étapes et le bandeau de mission : « Réponds à la question de Rosa ».',
        }),
        emplacement: emplacementsTous('Où se joue l\'étape', 'Le personnage (quiz, dialogue, collecte, mini-jeu) ou l\'objet (quiz) de cette '
            + 'destination devant lequel l\'étape se joue. Vide : le personnage qui confie la mission. Collecte : le personnage '
            + 'à qui rapporter l\'objet. Un objet déjà mis dans le carnet : l\'étape se joue avec le personnage de la mission.'),
        ouChercher: emplacementsTous('Où chercher l\'objet (facultatif)', 'Collecte, ou objet à ramasser avant de répondre à un quiz ou à un dialogue. L\'endroit de cette destination vers lequel le compagnon '
            + 'et le repère de mission mènent tant que l\'objet n\'est pas trouvé. À remplir seulement si la mission dit déjà où il est : '
            + 'ce champ est visible par le joueur. Choisissez de préférence un endroit voisin de l\'objet (à moins de '
            + `${RAYON_RECHERCHE} m), comme le personnage qui le vend. Vide : le compagnon dit que l'objet reste à trouver.`, 'Non précisé'),
        aChercher: chaine('Objet à trouver, en quelques mots (facultatif)', 0, 40, {
            description: 'Avec son article, pour la ligne « À faire » : « le billet de tramway » donne « Trouve le billet de tramway ». Visible par '
                + 'le joueur : pas plus précis que la consigne. Vide : « Cherche ce que Jules demande ».',
        }),
        aVoir: lieuxTous('Lieu à voir avant de répondre (quiz, dialogue, facultatif)', 'Un lieu de la carte de cette destination : la ligne '
            + '« À faire », le repère et le compagnon y mènent d\'abord, puis au personnage une fois ce lieu découvert. À remplir quand la consigne '
            + 'dit « Va voir…, puis réponds ».'),
        passerPar: lieuxTous('Passer par un monument (quiz, dialogue, mini-jeu, facultatif)', 'Un lieu de la carte de cette destination qui a sa page dans le carnet, sur le chemin '
            + 'du personnage : la ligne « À faire », la flèche et le compagnon y mènent d\'abord, tant que sa page n\'est pas dans le carnet. Il évite d\'y revenir en fin de niveau. '
            + 'Le joueur peut toujours aller droit au personnage.'),
        texte: chaine('Question ou réplique', 1, 400, {
            description: 'Quiz : la question. Dialogue, mini-jeu : ce que dit le personnage. Collecte : ce qu\'il dit quand le joueur revient le voir.',
            format: 'textarea',
        }),
        replique: chaine('Réplique du compagnon (facultative)', 0, 200, {
            description: 'Dite par le compagnon de voyage à l\'ouverture de l\'étape (pas à plusieurs), tant que l\'objet demandé reste à trouver ou le lieu '
                + 'à voir ; ensuite, il dit de lui-même ce qui est fait et la suite. Visible par le joueur : n\'y mettez '
                + 'jamais la réponse.',
        }),
        choix: {
            title: 'Choix du joueur (quiz, dialogue)',
            description: `${BORNES_MISSIONS.choixMin} à ${BORNES_MISSIONS.choixMax} réponses, numérotées dans cet ordre (1, 2…). Inutile pour une collecte.`,
            type: 'array',
            minItems: BORNES_MISSIONS.choixMin,
            maxItems: BORNES_MISSIONS.choixMax,
            items: {
                title: 'Choix',
                type: 'object',
                required: ['texte'],
                properties: {
                    texte: chaine('Texte', 1, 120),
                    reaction: chaine('Réaction du personnage', 0, 300, {
                        description: 'Montrée si ce choix est faux. Publique (envoyée au navigateur) : n\'y écrivez jamais la bonne réponse, et '
                            + 'donnez une réaction à tous les choix ou à aucun (un seul choix sans réaction trahirait la réponse).',
                    }),
                },
            },
        },
        miniJeu: miniJeu(),
        reaction: chaine('Réaction à un mauvais objet (collecte)', 0, 300, {
            description: 'Ce que dit le personnage en rendant un objet qui n\'est pas le bon. Vide : une réaction par défaut.',
        }),
        reactions: {
            title: 'Réactions par objet (collecte, facultatives)',
            description: 'Remplacent la réaction par défaut pour ces objets. Publiques : n\'y écrivez jamais la bonne réponse, et donnez-en '
                + 'une à tous les objets de la destination ou à aucun (un seul objet sans réaction trahirait le bon).',
            type: 'array',
            maxItems: LIMITES.objets,
            items: {
                title: 'Réaction',
                type: 'object',
                required: ['objet', 'reaction'],
                properties: {
                    objet: { ...emplacements('objet'), title: 'Objet' },
                    reaction: chaine('Réaction', 1, 300),
                },
            },
        },
        solution: {
            title: 'Bonne réponse (secrète)',
            description: 'Quiz, dialogue : le numéro du bon choix. Collecte : l\'objet (ou les objets) accepté. Mini-jeu : « Mini-jeu réussi ». Jugée par le serveur, '
                + 'jamais envoyée au navigateur.',
            type: 'array',
            minItems: 1,
            maxItems: 6,
            uniqueItems: true,
            items: (() => {
                const r = reponsesPossibles();
                return choixParmi('Réponse acceptée', r.map((x) => x.id), r.map((x) => x.libelle));
            })(),
            // Mini-jeu (#850) : une activité, réussie en jouant ; le serveur contrôle son tour, son début et sa durée. Partie la plus courte
            // gagnée sur 150 simulées : 24 s avec les réglages d'origine ; plus courte avec les réglages les plus faciles, la librairie attend alors le reste
            // Épreuve partagée (#406) : à plusieurs, une étape réglée l'est pour toute l'équipe (le premier qui répond juste), sa
            // bonne réponse et son explication sont révélées à tous ; indices communs à l'équipe. Seul : même chose, à un.
            'x-navinum': { secret: true, verification: { type: 'egalite' }, revele: ['solution', 'explication'], epreuve: { partage: true, indices: { equipe: true }, activite: { champ: 'type', valeur: 'mini-jeu', dureeMin: 15 } } },
        },
        indices: {
            title: 'Indices (secrets)',
            description: 'Du plus vague au plus précis, révélés un par un à la demande du joueur.',
            type: 'array',
            maxItems: 3,
            items: chaine('Indice', 1, 300),
            'x-navinum': { secret: true },
        },
        explication: chaine('Explication (secrète)', 0, 600, {
            description: '« Le savais-tu ? » : montrée une fois l\'étape réussie.', format: 'textarea', 'x-navinum': { secret: true },
        }),
    },
});

const mission = () => ({
    title: 'Mission',
    type: 'object',
    headerTemplate: '{{ self.id }} : {{ self.titre }}',
    required: ['id', 'pnj', 'titre', 'introduction', 'etapes'],
    properties: {
        id: chaine('Identifiant', 1, 30, {
            description: 'Court et unique dans le voyage (minuscules, chiffres, tirets) : il garde la progression des joueurs. '
                + 'Ne le changez plus une fois la mission jouée.',
            pattern: '^[a-z0-9-]+$',
        }),
        pnj: { ...emplacements('pnj'), title: 'Personnage qui confie la mission', description: 'L\'emplacement d\'un personnage de cette destination.' },
        niveaux: niveaux('cette mission est confiée'),
        ton: choixParmi('Ton', ['', 'sobre'], ['Habituel', 'Sobre : un sujet grave'], {
            description: 'Sobre : le compagnon ne saute pas, ne danse pas et ne plaisante pas pendant cette mission.',
        }),
        proposerVehicule: {
            title: 'Proposer le véhicule de la ville',
            description: 'Dès 200 m de marche épargnés, la ligne « À faire », la flèche et le compagnon mènent d\'abord à l\'arrêt du tramway ou du '
                + 'ferry-boat. Sans ce réglage, ils le font dès 500 m, pour toute mission. Le joueur peut toujours y aller à pied : il lui suffit de s\'éloigner de l\'arrêt.',
            type: 'boolean',
            format: 'checkbox',
            default: false,
        },
        enChemin: {
            title: 'Monuments à découvrir en chemin (facultatif)',
            description: 'Avant d\'aller voir le personnage qui confie cette mission : la ligne « À faire », la flèche et le compagnon mènent d\'abord à ces lieux, dans cet '
                + 'ordre, tant que leur page n\'est pas dans le carnet. Pour faire suivre un parcours sans revenir sur ses pas. Le joueur peut toujours aller droit au personnage.',
            type: 'array',
            format: 'table',
            maxItems: BORNES_MISSIONS.enChemin,
            default: [],
            items: lieuxTous('Lieu', 'Un lieu de la carte de cette destination qui a sa page dans le carnet.'),
        },
        signalerObjet: {
            title: 'Signaler l\'objet de la première étape',
            description: 'Avec « Proposer le véhicule de la ville » : si l\'objet que la première étape fait chercher (« Où chercher ») est tout près et que la mission '
                + 'n\'est pas encore acceptée, le compagnon le fait remarquer une fois, avant de parler du véhicule. Il évite un aller-retour à qui partirait sans l\'objet.',
            type: 'boolean',
            format: 'checkbox',
            default: false,
        },
        titre: chaine('Titre', 1, 60),
        introduction: chaine('Introduction', 1, 600, { description: 'Ce que dit le personnage en confiant la mission.', format: 'textarea' }),
        conclusion: chaine('Conclusion', 0, 600, { description: 'Ce qu\'il dit quand la mission est réussie.', format: 'textarea' }),
        conclusionSiPasse: chaine('Conclusion si le mini-jeu a été passé (facultatif)', 0, 600, {
            description: 'Dite à la place de la conclusion quand une étape « Mini-jeu » a été passée, par le joueur ou par son équipe. Vide : la conclusion habituelle.', format: 'textarea',
        }),
        etapes: {
            title: 'Étapes',
            description: `1 à ${BORNES_MISSIONS.etapes}, jouées dans cet ordre.`,
            type: 'array',
            minItems: 1,
            maxItems: BORNES_MISSIONS.etapes,
            items: etape(),
        },
    },
});

const apparence = () => choixParmi('Apparence', Object.keys(APPARENCES), Object.values(APPARENCES).map((a) => a.libelle), {
    description: 'Le personnage du jeu, en d\'autres couleurs (vêtements, peau, cheveux).',
    default: APPARENCE_PAR_DEFAUT,
});
const forme = () => choixParmi('Forme', Object.keys(FORMES), Object.values(FORMES).map((f) => f.libelle), {
    description: 'L\'objet en 3D posé sur l\'emplacement, et son dessin dans le carnet.',
    default: Object.keys(FORMES)[0],
});

/** Texte mis en forme (#578), longueur comptée sans les balises ; {personnage} et {destination} remplacés par le jeu. */
const texteTutoriel = (title, max, extra = {}) => chaine(title, 0, max, {
    format: 'navinum-texte',
    'x-navinum': { variables: { personnage: 'Nom du personnage qui accueille', destination: 'Titre de la destination' } },
    ...extra,
});

/** Écran « Ta mission » d'une destination (#581). */
const accueilTutoriel = () => {
    const personnages = [{ id: '', libelle: 'Le premier personnage de la destination' },
        ...plans.flatMap((p) => p.emplacements.filter((e) => e.pour.includes('pnj')).map((e) => ({ id: `${p.id}/${e.id}`, libelle: `${p.titre} · ${e.libelle}` })))];
    return {
        title: 'Accueil du tutoriel',
        description: 'Premier écran du tutoriel : un personnage de la destination accueille le joueur et lui dit ce qu\'on attend de lui. Sans texte : pas d\'écran.',
        type: 'object',
        default: ACCUEIL_PAR_DEFAUT,
        properties: {
            titre: chaine('Titre de l\'écran', 0, BORNES_TUTORIEL.titre, { description: 'Vide : le titre de la destination.', default: ACCUEIL_PAR_DEFAUT.titre }),
            personnage: choixParmi('Personnage qui accueille', personnages.map((p) => p.id), personnages.map((p) => p.libelle), {
                description: 'L\'emplacement d\'un personnage de cette destination ; son nom et son métier sont montrés.', default: '',
            }),
            portrait: { title: 'Portrait (facultatif)', description: 'Une image de la médiathèque, montrée dans un rond ; sans image, le portrait livré avec le jeu pour son apparence.', type: 'string', format: 'navinum-media', default: '' },
            texte: texteTutoriel('Texte', BORNES_TUTORIEL.texte, { description: 'Environ 70 mots : le rôle du joueur et ce qu\'il doit faire.', default: ACCUEIL_PAR_DEFAUT.texte }),
            zooms: {
                title: 'Où suivre sa réussite',
                description: `${BORNES_TUTORIEL.zooms} au plus : éléments de l'écran de jeu montrés sous le texte (sur téléphone : le premier seulement).`,
                type: 'array',
                maxItems: BORNES_TUTORIEL.zooms,
                default: ACCUEIL_PAR_DEFAUT.zooms,
                items: {
                    title: 'Élément',
                    type: 'object',
                    required: ['element', 'legende'],
                    properties: {
                        element: choixParmi('Élément', Object.keys(ELEMENTS), Object.values(ELEMENTS), { default: 'progression' }),
                        legende: chaine('Légende', 1, BORNES_TUTORIEL.legende),
                    },
                },
            },
        },
    };
};

/** Une bulle de la première fois (#582) : { active, toucher, clavier }. `variables` : ses mots variables, s'il en a. */
const reglageBulle = (moment, variables) => {
    const champ = (title, appareil) => chaine(title, 0, BORNES_TUTORIEL.bulle, {
        format: 'navinum-texte', ...(variables ? { 'x-navinum': { variables } } : {}), default: BULLES_PAR_DEFAUT[moment][appareil],
    });
    return {
        title: MOMENTS[moment],
        type: 'object',
        default: BULLES_PAR_DEFAUT[moment],
        properties: {
            active: { title: 'Montrer cette bulle', type: 'boolean', default: true },
            toucher: champ('Texte sur écran tactile', 'toucher'),
            clavier: champ('Texte au clavier et à la souris', 'clavier'),
        },
    };
};

/** Tutoriel (#581) : écrans des commandes, dans l'ordre d'affichage ; bulles dans le jeu (#582). */
const tutoriel = () => ({
    title: 'Tutoriel',
    description: 'Écrans courts lus pendant le chargement. Le premier, « Ta mission », se règle dans chaque destination (Accueil du tutoriel).',
    type: 'object',
    default: { actif: true, ecrans: ECRANS_PAR_DEFAUT, bulles: BULLES_PAR_DEFAUT },
    properties: {
        actif: { title: 'Montrer le tutoriel', description: 'Décoché : aucun écran, ni celui des destinations, et aucune bulle.', type: 'boolean', default: true },
        ecrans: {
            title: 'Écrans des commandes',
            description: `${BORNES_TUTORIEL.ecrans} au plus, dans l'ordre d'affichage.`,
            type: 'array',
            maxItems: BORNES_TUTORIEL.ecrans,
            default: ECRANS_PAR_DEFAUT,
            'x-navinum': { ui: { replie: 'titre' } },
            items: {
                title: 'Écran',
                type: 'object',
                required: ['titre', 'modele', 'texte'],
                properties: {
                    titre: chaine('Titre', 1, BORNES_TUTORIEL.titre),
                    modele: choixParmi('Modèle d\'écran', Object.keys(MODELES), Object.values(MODELES), { default: 'illustration' }),
                    texte: texteTutoriel('Texte', BORNES_TUTORIEL.texte, { description: 'Trois ou quatre lignes courtes. Modèle « Zoom » : une liste numérotée, dans l\'ordre des repères.' }),
                    texteVoix: texteTutoriel('Ligne sur les messages vocaux (facultative)', BORNES_TUTORIEL.texteVoix, {
                        description: 'Ajoutée sous le texte, à plusieurs, quand les messages vocaux sont permis.', default: '',
                    }),
                    image: { title: 'Image (facultative)', description: 'Une image de la médiathèque. Le texte doit suffire à lui seul : l\'image n\'est pas lue aux visiteurs non-voyants.', type: 'string', format: 'navinum-media', default: '' },
                    reperes: {
                        title: 'Repères numérotés (modèle « Zoom »)',
                        description: `${BORNES_TUTORIEL.reperes} au plus, posés sur l'image, numérotés dans l'ordre de la liste.`,
                        type: 'array',
                        maxItems: BORNES_TUTORIEL.reperes,
                        default: [],
                        items: {
                            title: 'Repère',
                            type: 'object',
                            required: ['x', 'y'],
                            properties: {
                                x: { title: 'Position depuis la gauche (%)', type: 'number', minimum: 0, maximum: 100, default: 50 },
                                y: { title: 'Position depuis le haut (%)', type: 'number', minimum: 0, maximum: 100, default: 50 },
                            },
                        },
                    },
                    appareil: choixParmi('Appareil', Object.keys(APPAREILS), Object.values(APPAREILS), {
                        description: 'Le jeu ne montre que les écrans de l\'appareil du joueur ; un lien ouvre ceux de l\'autre.', default: 'tous',
                    }),
                    aPlusieurs: { title: 'À plusieurs seulement', type: 'boolean', default: false },
                },
            },
        },
        bulles: {
            title: 'Bulles dans le jeu',
            description: 'Un conseil court, la première fois seulement, à côté de l\'élément dont il parle. Le joueur peut les couper (« Plus de conseils », ou dans le menu).',
            type: 'object',
            default: BULLES_PAR_DEFAUT,
            properties: {
                boussole: reglageBulle('boussole'),
                personnage: reglageBulle('personnage', { personnage: 'Nom du personnage à portée' }),
                mission: reglageBulle('mission', { mission: 'Titre de la mission' }),
                objet: reglageBulle('objet', { objet: 'Nom de l\'objet ramassé' }),
                monument: reglageBulle('monument', { monument: 'Nom du monument le plus proche' }),
            },
        },
    },
});

const TITRES_PLANS = { voile: 'le voile noir', bouchon: 'le bouchon', chassis: 'le châssis', pose: 'la pose' };

/** Photo souvenir de fin de niveau (#653, #656 ; src/logique/photo.js lirePhoto()). */
const photoSouvenir = () => ({
    title: 'Photo souvenir',
    description: 'Une fois toutes les missions de la ville réussies au niveau joué, les joueurs posent en costume de 1880, avec la tête de leur avatar. Pour une ville de cette époque.',
    type: 'object',
    properties: {
        active: { title: 'Montrer la photo', type: 'boolean', default: true },
        ville: chaine('Ville écrite sur le carton', 0, 40, { description: 'Vide : celle de la scène (une scène sans ville n\'a pas de photo).', default: '' }),
        annee: chaine('Année écrite sur le carton', 0, 20, { description: 'Vide : celle de la scène. Exemple : 1880.', default: '' }),
        sequence: { title: 'Montrer le photographe au travail', type: 'boolean', description: 'Quatre plans, 16 secondes, avant la photo. Le joueur peut les passer.', default: true },
        textes: {
            title: 'Textes de la séquence',
            description: 'Un champ vide garde le texte du jeu.',
            type: 'object',
            properties: Object.fromEntries([...PLANS.map((p, i) => [p.geste, `Plan ${i + 1}, ${TITRES_PLANS[p.geste]}`, p.texte]), ['consigne', 'Consigne pendant la pose', CONSIGNE]]
                .map(([cle, titre, texte]) => [cle, chaine(titre, 0, 120, { description: `Texte du jeu : ${texte}`, default: '' })])),
        },
        telechargerSurPoste: {
            title: '« Télécharger la photo » sur un écran partagé', type: 'boolean',
            description: 'Borne ou écran du musée. Non : la photo s\'affiche, puis s\'efface. Sur l\'appareil du visiteur, le bouton est toujours là.', default: false,
        },
    },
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
        accueilTutoriel: accueilTutoriel(),
        photo: photoSouvenir(),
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
                    niveaux: niveaux('ce personnage est là'),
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
                    saviez: chaine('Le savais-tu ? (facultatif)', 0, 300, {
                        format: 'textarea', description: 'Sous le dialogue, sans que le personnage le dise : une date ou un fait qu\'il ne peut pas connaître à son époque.',
                    }),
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
                    niveaux: niveaux('cet objet est à trouver'),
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
        missions: {
            title: 'Missions',
            description: `${BORNES_MISSIONS.parDestination} au plus, tous niveaux de difficulté compris, confiées par les personnages de `
                + 'cette destination. Chacune est une partie jouée seul, jugée par le serveur. Pour une version plus courte à un autre '
                + 'niveau : une autre mission, avec son propre identifiant.',
            type: 'array',
            maxItems: BORNES_MISSIONS.parDestination,
            default: [],
            items: mission(),
        },
    },
});

/**
 * configSchema du jeu. `ressources` : déclaration x-navinum.ressources des ressources lourdes hors du build, écrite par
 * bin/publier-ressources (#485) et gardée telle quelle (modèles et terrains de Marseille, #487).
 */
export function schema({ ressources } = {}) {
    const resultat = {
        type: 'object',
        // Une mission en cours est retrouvée après un rechargement pendant 15 min (#392) ; onglet « Destinations » du
        // formulaire de l'admin, mode borne et bandeau dans l'onglet Général de Navinum (#410) ; voyage seul ou à
        // plusieurs, 8 joueurs au plus (#406, écrans communs d'entrée en partie) ; à plusieurs, les missions s'enchaînent
        // dans la partie de voyage (#467 : la fin d'une mission ne termine pas la partie) ; onglet « Compagnon » (#484 : tout
        // champ propre au jeu doit être dans un onglet, src/Service/OngletsConfiguration.php) ; niveaux de difficulté (#573)
        'x-navinum': { decouvertes: DECOUVERTES, joueurs: { min: 1, max: 8, seul: true }, retour: { delai: 900, equipe: 7200, inactivite: 900, seul: 169200 }, partie: { enchainement: true }, ui: { onglets: [{ id: 'destinations', titre: 'Destinations', champs: ['destinations'] }, { id: 'compagnon', titre: 'Compagnon', champs: ['compagnon'] }, { id: 'tutoriel', titre: 'Tutoriel', champs: ['tutoriel'] }] }, apercu: { page: 'apercu.html', onglets: ['tutoriel', 'destinations'] }, difficultes: DIFFICULTES, fiche: fiches(plans, DIFFICULTES.niveaux.map((n) => n.id)) },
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
            // Compagnon de voyage (#484) : un personnage du jeu qui suit le joueur et lui montre où aller (à plusieurs, #691,
            // chacun le sien) ; il ne connaît aucune solution
            compagnon: {
                title: 'Compagnon de voyage',
                description: 'Suit le joueur, lui montre où aller et lui parle. À plusieurs, chaque joueur a le sien, sur son écran seulement, et il parle moins.',
                type: 'object',
                default: { ...COMPAGNON_PAR_DEFAUT },
                properties: {
                    actif: {
                        title: 'Compagnon présent',
                        description: 'Décoché : pas de compagnon, seul ou à plusieurs ; le joueur a le bouton « Indice » des missions, et un bouton boussole pour les lieux proches.',
                        type: 'boolean',
                        default: COMPAGNON_PAR_DEFAUT.actif,
                    },
                    nom: chaine('Nom du compagnon', 1, NOM_MAX, { default: COMPAGNON_PAR_DEFAUT.nom }),
                },
            },
            tutoriel: tutoriel(),
            bandeau: {
                title: 'Bandeau Navinum',
                description: 'Affiche en haut du jeu le bandeau Navinum (joueur, score, XP, médailles).',
                type: 'boolean',
                default: true,
            },
        },
    };
    if (ressources) resultat['x-navinum'].ressources = ressources;
    return resultat;
}

if (process.argv[1] && new URL(`file://${process.argv[1]}`).href === import.meta.url) {
    const fichier = new URL('public/navinum.json', racine);
    const manifeste = JSON.parse(readFileSync(fichier));
    manifeste.configSchema = schema({ ressources: manifeste.configSchema?.['x-navinum']?.ressources });
    writeFileSync(fichier, `${JSON.stringify(manifeste, null, 2)}\n`);
    console.log('public/navinum.json : configSchema réécrit');
}
