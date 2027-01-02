/*
 * Fiches des destinations (#706) : `x-navinum.fiche` du manifeste (format : docs/projet/kit-developpeur.md, « Fiche du portail »), lue par le portail
 * avant la partie, et phrase et image de chaque niveau au choix du niveau. Une version par scène ; une étape qui réunit plusieurs
 * destinations garde la fiche commune.
 *
 * Textes écrits par le lead et validés par le porteur (27/12/2026) : ne pas les changer sans lui. Ce qui se compte ou porte un nom dans le
 * plan de la scène (nombre de monuments, médaille) y est pris, jamais recopié. Une scène sans texte ici n'a pas de version : elle montre
 * la fiche commune, sans rien d'une autre ville.
 *
 * Images : public/fiche/<scène>-<sujet>.webp, prises dans le jeu (outils/vues) et choisies par le porteur (#707). `sujets` : [affiche, une par étape, arrivée (facultative)] ; celles
 * des étapes servent aussi aux niveaux 1, 2 et 3.
 */
import { lireMonuments, medailleDuPlan } from '../src/logique/monuments.js';
import { planDuNiveau } from '../src/logique/niveaux.js';

const DUREE = 'Dès 15 min';
const BUT = 'Aide les habitants, retrouve leurs objets perdus et remplis ton carnet de voyage.';
const NOMBRES = ['Zéro', 'Un', 'Deux', 'Trois', 'Quatre', 'Cinq', 'Six', 'Sept', 'Huit', 'Neuf', 'Dix', 'Onze', 'Douze'];
/** « Neuf monuments » ; en chiffres au-delà de douze. */
export const compterMonuments = (n) => `${NOMBRES[n] ?? n} monument${n > 1 ? 's' : ''}`;

/** `sousTitre` (facultatif, sinon « vers 1880 ») ; `etapes` : une par niveau, [titre, texte] ; `du` : d'où à où vont les monuments, ou ce qui les suit ; `avant` (facultatif) : ce qui vient avant eux ; `niveaux` : une phrase par niveau, autant que la ville en a (#760) ;
 * `noms` et `durees` (facultatifs) : ceux de ses niveaux à la place de ceux du manifeste, null pour les garder. */
export const TEXTES = {
    bordeaux: {
        affiche: 'La Garonne dessine un croissant devant la ville : on l\'appelle le port de la Lune. Sur les quais, on roule des barriques, et un tramway tout neuf vient d\'arriver.',
        etapes: [
            ['Le tramway de Jules', 'Un billet est tombé près de l\'arrêt, place de la Bourse. Rapporte-le à Jules, le cocher, qui doit le contrôler. Aux Chartrons, un navire va partir, et il manque une barrique à Monsieur Delmas.'],
            ['La Grosse Cloche', 'Baptiste veille sur la cloche et ne peut pas quitter sa tour. Sur les quais, Pierrot a perdu un baril.'],
        ],
        du: 'du Grand-Théâtre à la gare d\'Orléans',
        niveaux: ['Des Quinconces au Grand-Théâtre, en passant par les Chartrons.', 'De la porte Cailhau à la flèche Saint-Michel, et jusqu\'à l\'autre rive.'],
        images: ['La place de la Bourse et sa fontaine', 'Le tramway et ses deux chevaux, devant les colonnes des Quinconces', 'La Grosse Cloche, au bout de la rue',
            'Le pont de pierre et la flèche Saint-Michel'],
        sujets: ['bourse', 'tramway', 'grosse-cloche', 'arrivee'],
    },
    marseille: {
        affiche: 'Le Vieux-Port est plein de voiliers, de vapeurs et de marchands. Entre les deux quais, un ferry-boat fait sa toute première saison.',
        etapes: [
            ['Le ferry-boat de Marco', 'Réponds à Marco, puis monte à bord pour traverser le port. Honoré, lui, prépare une bouillabaisse, et il lui manque les poissons.'],
            ['Les ruelles du Panier', 'Un cordage a été laissé à la mauvaise porte : aide Titin à le retrouver. À la Consigne sanitaire, un navire arrive d\'Orient. Peut-il accoster ?'],
        ],
        du: 'du fort Saint-Jean à Notre-Dame-de-la-Garde',
        niveaux: ['Autour du Vieux-Port, avec le patron du ferry-boat et un restaurateur.', 'Du Panier au chantier de la Major, et jusqu\'à l\'abbaye Saint-Victor.'],
        images: ['Le Vieux-Port et Notre-Dame-de-la-Garde', 'Marco, de dos, devant son ferry-boat au bord du quai', 'Titin dans la montée des Accoules, entre les hautes maisons',
            'Le fort Saint-Jean, à l\'entrée du port'],
        sujets: ['vieux-port', 'ferry-boat', 'accoules', 'arrivee'],
    },
    nantes: {
        affiche: 'La Loire se partage en plusieurs bras, et l\'eau passe au milieu de la ville. Sur les quais, un drôle de tramway avance sans chevaux et sans fumée.',
        etapes: [
            ['Le tramway d\'Auguste', 'Où sont passés les chevaux ? À toi de le découvrir. Au marché de la Petite-Hollande, Jeanne cherche le plan perdu d\'un voyageur.'],
            ['Le chantier de la cathédrale', 'Commencée en 1434, elle n\'est toujours pas finie, et Mathurin a perdu son maillet. Sur le port, Perrine attend ses sardines. Sur l\'île Feydeau, Anselme te raconte d\'où vient la richesse des belles maisons.'],
        ],
        du: 'du palais de la Bourse au château des ducs',
        niveaux: ['De la place du Commerce à la pointe de l\'île Feydeau.', 'De l\'escalier Sainte-Anne à la cathédrale, par le passage Pommeraye.'],
        images: ['Un bras de la Loire, le long des façades de l\'île Feydeau', 'Auguste et son tramway, devant le palais de la Bourse',
            'La cathédrale en travaux, avec ses échafaudages et sa grue', 'Le château des ducs de Bretagne'],
        sujets: ['ile-feydeau', 'tramway', 'cathedrale', 'arrivee'],
    },
    'la-rochelle': {
        affiche: 'La mer est partie, et les bateaux dorment sur la vase, entre deux grosses tours. Juste à côté, un bassin reste plein d\'eau. Comment est-ce possible ?',
        etapes: [
            ['Le bateau de Mathurin', 'Mathurin, le pêcheur, attend le retour de la mer : aide-le à comprendre son port. Armand, le pilote, cherche où bâtir celui de demain.'],
            ['L\'hôtel de ville', 'Samuel te raconte un siège de plus d\'un an, et une légende à vérifier. Devant une belle maison, Adèle t\'explique d\'où venait l\'argent de ses murs.'],
        ],
        du: 'des tours du port à l\'hôtel Fleuriau',
        niveaux: ['Autour du vieux port, avec un pêcheur et un pilote.', 'Des trois tours aux rues à arcades, jusqu\'à l\'hôtel Fleuriau.'],
        images: ['Les deux tours et les bateaux couchés sur la vase, vus du quai Duperré', 'Mathurin devant son bateau couché', 'L\'hôtel de ville et son mur crénelé',
            'Les deux tours du port, vues du cours Richard'],
        sujets: ['vieux-port', 'mathurin', 'hotel-de-ville', 'arrivee'],
    },
    paris: { // textes validés le 28/12/2026 (#749), noms et durées de ses trois niveaux compris
        sousTitre: 'juillet 1880',
        affiche: 'Demain, c\'est le tout premier 14 juillet ! On accroche les drapeaux, entre des tours très anciennes, un chantier géant et un palais en ruine. Mais qu\'est-il arrivé à cette ville ?',
        etapes: [
            ['Les secrets de l\'île', 'Félix, le bouquiniste, prépare la fête. Augustine, la marchande de fleurs, te met au défi : sauras-tu séparer le vieux du neuf ?'],
            ['La ville qui se refait', 'Baptiste, le tailleur de pierre, cherche les rues disparues. Ernest, le chiffonnier, garde ce que les autres jettent.'],
            ['Au fil de la Seine', 'Eugénie te raconte la guerre civile de 1871. Et Lou cherche une tour en fer, que personne n\'a jamais vue…'],
        ],
        du: 'de Notre-Dame au Trocadéro',
        noms: ['1 · L\'île de la Cité', '2 · La ville qui se refait', '3 · Au fil de la Seine'],
        durees: ['environ 15 min', 'environ 15 min', 'environ 15 à 20 min'],
        niveaux: ['Du Pont Neuf à Notre-Dame, avec un bouquiniste et une marchande de fleurs.', 'De l\'Hôtel de Ville au Châtelet, avec un tailleur de pierre et un chiffonnier.',
            'En bateau à vapeur, des Tuileries au Champ-de-Mars.'],
        images: ['Notre-Dame et le parvis, vus de l\'autre côté de la Seine', 'Félix et sa caisse de livres, au Pont Neuf', 'L\'Hôtel de Ville derrière ses échafaudages', 'Le bateau rouge devant les ruines des Tuileries',
            'Le palais du Trocadéro, vu du Champ-de-Mars'],
        sujets: ['notre-dame', 'felix', 'hotel-de-ville', 'bateau', 'arrivee'],
    },
    lyon: { // textes validés le 01/01/2027 (#798)
        sousTitre: 'décembre 1880',
        affiche: 'Ce soir, des milliers de petites lumières vont briller. Suis le fil de la soie : sous les maisons, puis par-dessus la rivière. Au bout, un petit train t\'attend. On l\'appelle la ficelle !',
        etapes: [
            ['Sous les maisons', 'Benoîte a perdu un fil dans un passage tout noir. Philibert, lui, a perdu Guignol. Il ne reste pas beaucoup de temps avant le spectacle !'],
            ['De l\'autre côté de la rivière', 'Claudius et Monsieur Vernay te racontent la révolte des canuts, chacun de son côté. Puis Marguerite te donne un peu de lumière.'],
            ['Des trous et une ficelle', 'Perce des cartons pour dessiner un lion. Puis découvre le train qui monte quand un autre descend. Lou, elle, surveille le nœud.'],
        ],
        avant: 'Trois balades',
        du: 'un lion en soie',
        noms: ['1 · Le Vieux-Lyon', '2 · D\'une rive à l\'autre', '3 · Jusqu\'à la ficelle'],
        niveaux: ['Dans le Vieux-Lyon, avec une apprentie et un montreur de marionnettes.', 'De la place du Change à Saint-Nizier, par-dessus la Saône.',
            'De Saint-Nizier aux Terreaux, puis jusqu\'à la gare de la ficelle.'],
        images: ['Le Vieux-Lyon au bord de la Saône, et l\'église en chantier sur la colline de Fourvière', 'Benoîte à l\'entrée de la longue allée, un passage sous les maisons',
            'Le pont La Feuillée et ses câbles, les deux flèches de Saint-Nizier au loin', 'La statue de Jacquard, place Sathonay', 'Des lumignons allumés aux fenêtres, près de la gare de la ficelle'],
        sujets: ['fourviere', 'benoite', 'pont', 'jacquard', 'arrivee'],
    },
    marche: {
        affiche: 'Le marché va bientôt ouvrir, au bord de la mer. Rosa a besoin d\'un coup de main derrière son étal.',
        images: ['Le marché, au bord de la mer'],
        sujets: ['etals'],
    },
    village: {
        affiche: 'Le jour se lève sur le petit port. Marco veut reprendre la mer, mais son filet a disparu.',
        images: ['Le petit port du village'],
        sujets: ['port'],
    },
};

/** Fiche d'une scène : `plan`, `textes` (TEXTES) et `declares` (identifiants du manifeste, dans l'ordre) : la ville a les premiers, un par phrase. */
export function ficheDeLaScene(plan, textes, declares) {
    const niveaux = declares.slice(0, textes.niveaux?.length);
    const image = (rang) => ({ fichier: `fiche/${plan.id}-${textes.sujets[rang]}.webp`, texteAlternatif: textes.images[rang] });
    const fiche = { texte: `${textes.affiche}\n${BUT}`, image: image(0) };
    if (!textes.etapes) return fiche;
    // Ceux de tous ses niveaux : un niveau peut avoir les siens seulement, sans ceux d'avant (#869)
    const nombre = compterMonuments(new Set(niveaux.flatMap((n) => lireMonuments(planDuNiveau(plan, n)).map((m) => m.id))).size);
    const complet = planDuNiveau(plan, niveaux.at(-1));
    return {
        sousTitre: textes.sousTitre ?? 'vers 1880',
        ...fiche,
        etapes: textes.etapes.map(([titre, texte], i) => ({ titre, texte, image: image(i + 1), niveau: niveaux[i], ...(i ? { apres: niveaux[i - 1] } : {}) })),
        arrivee: {
            titre: 'Ton carnet complet',
            texte: `${textes.avant ? `${textes.avant}, ${nombre.toLowerCase()}` : nombre}, ${textes.du}, et la médaille « ${medailleDuPlan(complet)} ».`,
            niveau: niveaux.at(-1),
            ...(textes.sujets[textes.etapes.length + 1] ? { image: image(textes.etapes.length + 1) } : {}),
        },
        niveaux: Object.fromEntries(textes.niveaux.map((texte, i) => [niveaux[i], {
            ...(textes.noms?.[i] ? { nom: textes.noms[i] } : {}), ...(textes.durees?.[i] ? { duree: textes.durees[i] } : {}), texte, image: image(i + 1),
        }])),
    };
}

/** `x-navinum.fiche` pour les scènes du catalogue. */
export const fiches = (plans, niveaux) => ({
    duree: DUREE,
    texte: BUT,
    champ: 'destinations.scene',
    versions: Object.fromEntries(plans.filter((p) => TEXTES[p.id]).map((p) => [p.id, ficheDeLaScene(p, TEXTES[p.id], niveaux)])),
});
