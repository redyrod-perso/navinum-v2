/*
 * Pages de monuments du carnet (#493), sans DOM (testé par `npm test`).
 *
 * Le plan d'une grande scène (src/scenes/<id>/plan.json) peut déclarer `monuments` : [{ id, lieu, nom, texte, saviez }]
 * : `lieu` est l'identifiant d'un lieu nommé du plan (`lieux`, src/logique/carte.js). Un monument est **découvert** en
 * même temps que son lieu (le joueur passe à moins de RAYON_DECOUVERTE m) : sa page entre dans le carnet. Rien de plus
 * n'est gardé en mémoire (les lieux découverts le sont déjà, mémoire version 5). Selon le niveau de difficulté (#573,
 * niveaux.js), un monument peut être absent, ou découvert de loin : `aussi` = les autres lieux qui valent découverte
 * (page gagnée à un autre niveau), `depuis` = d'où on le voit.
 *
 * Quand tous les monuments d'une destination sont découverts, le jeu envoie l'événement nommé par le plan de sa scène
 * (`evenementMonuments`, #557), avec { scene, decouverts, total } : la médaille vient d'une règle du manifeste. Un
 * événement par scène, car les règles ne lisent pas `scene`, que le serveur ne contrôle pas (#477) : avec un événement
 * commun, une ville donnerait la médaille d'une autre. Sans nom dans le plan, rien n'est envoyé. Le nom de la médaille,
 * cité dans les pages, est dans le plan : `medailles` : [{ nom, niveaux }], une par niveau de difficulté (#574).
 */
import { decouvertsDe } from './carnet.js';
import { lireLieux } from './carte.js';

const texte = (v) => (typeof v === 'string' ? v.trim() : '');

/** Événement envoyé quand la dernière page de monuments de la scène entre dans le carnet ; '' : aucun. */
export const evenementDuPlan = (plan) => texte(plan.evenementMonuments);

/** Médaille des monuments du plan (réduit au niveau joué, niveaux.js), celle de la règle du manifeste ; '' sans médaille. */
export const medailleDuPlan = (plan) => (Array.isArray(plan.medailles) ? plan.medailles : []).map((m) => texte(m?.nom)).find(Boolean) ?? '';

/**
 * Monuments du plan, revérifiés : { id, lieu, nom, court?, texte, saviez, x, z, lieuNom, aussi?, depuis? }. Un monument sans
 * identifiant, sans nom, sans texte, en double ou dont le lieu n'existe pas est ignoré (`saviez` peut être vide).
 */
export function lireMonuments(plan) {
    const lieux = new Map(lireLieux(plan).map((l) => [l.id, l]));
    const vus = new Set();
    return (Array.isArray(plan.monuments) ? plan.monuments : []).flatMap((m) => {
        const id = texte(m?.id);
        const lieu = lieux.get(m?.lieu);
        if (!id || vus.has(id) || !lieu || !texte(m.nom) || !texte(m.texte)) return [];
        vus.add(id);
        const aussi = (Array.isArray(m.aussi) ? m.aussi : []).filter((l) => texte(l));
        return [{
            id, lieu: lieu.id, nom: texte(m.nom), texte: texte(m.texte), saviez: texte(m.saviez), x: lieu.x, z: lieu.z, lieuNom: lieu.nom,
            ...(texte(m.court) ? { court: texte(m.court) } : {}),
            ...(aussi.length ? { aussi } : {}),
            ...(texte(m.depuis) ? { depuis: texte(m.depuis) } : {}),
        }];
    });
}

/** Lieux de la carte qu'une étape peut demander de voir (#690) : [{ id, x, z, nom }], au nom de leur monument s'ils en ont un (`court` : son nom pour la ligne « À faire », quand `nom` y est trop long, #852). */
export function lieuxAVoir(plan) {
    const noms = new Map(lireMonuments(plan).map((m) => [m.lieu, m.court ?? m.nom]));
    return lireLieux(plan).map(({ id, x, z, nom }) => ({ id, x, z, nom: noms.get(id) ?? nom }));
}

/** Lieux dont la découverte donne la page du monument : le sien, et ceux des autres niveaux. */
export const lieuxDuMonument = (m) => [m.lieu, ...(m.aussi ?? [])];
/** Plan d'une destination du voyage, réduit au niveau joué (lireVoyage()). */
const planDe = (destination) => destination.plan ?? destination.scene;

/**
 * Pages du carnet pour tout le voyage, dans l'ordre du voyage puis du plan :
 * { faites, total, pages: [{ destination (rang), titre (de la destination), medaille (son nom, ou ''), monument, decouvert,
 * nouveau (page pas encore ouverte, #685), faites, total }] }. `faites` et `total` : du voyage, et pour chaque page ceux de sa destination (sa médaille, #557).
 */
export function monumentsDuCarnet(voyage, carnet) {
    const pages = voyage.flatMap((d) => {
        const decouverts = decouvertsDe(carnet, d);
        const medaille = medailleDuPlan(planDe(d));
        const siennes = lireMonuments(planDe(d)).map((monument) => ({
            destination: d.rang, titre: d.titre, medaille, monument, decouvert: lieuxDuMonument(monument).some((l) => decouverts.includes(l)),
            nouveau: lieuxDuMonument(monument).some((l) => carnet.nouveaux?.includes(`${d.rang}/${l}`) ?? false),
        }));
        const faites = siennes.filter((p) => p.decouvert).length;
        return siennes.map((p) => ({ ...p, faites, total: siennes.length }));
    });
    return { faites: pages.filter((p) => p.decouvert).length, total: pages.length, pages };
}

/**
 * Monuments découverts par l'ajout de `nouveaux` lieux (identifiants) dans `destination` : leurs pages, et l'événement
 * à envoyer, { type, donnees }, si la destination est complète par cet ajout (null sinon). `apres` : le carnet une fois les lieux ajoutés. Un
 * monument déjà découvert par un autre de ses lieux (à un autre niveau) n'est pas une nouvelle page.
 */
export function pagesNouvelles(apres, destination, nouveaux) {
    const decouverts = decouvertsDe(apres, destination);
    const pages = lireMonuments(planDe(destination)).filter((m) => {
        const trouves = lieuxDuMonument(m).filter((l) => decouverts.includes(l) || nouveaux.includes(l));
        return trouves.length > 0 && trouves.every((l) => nouveaux.includes(l));
    });
    if (!pages.length) return { pages, evenement: null };
    const type = evenementDuPlan(destination.scene);
    const { faites, total } = monumentsDuCarnet([destination], apres);
    return {
        pages,
        evenement: type && faites === total ? { type, donnees: { scene: destination.scene.id, decouverts: faites, total } } : null,
    };
}

/**
 * « Encore 3 monuments pour la médaille « Marseille 1880 » » (`medaille` vide : « à découvrir »). Carnet complet : la médaille
 * n'est pas dite gagnée, des pages venues d'un autre niveau peuvent l'avoir complété sans l'événement (#573). `titre` : celui
 * de la destination, à citer quand le voyage en a plusieurs avec des monuments ('' sinon).
 */
export function texteMedaille(faites, total, medaille = '', titre = '') {
    const reste = total - faites;
    if (reste <= 0) return `Tous les monuments ${titre ? `de « ${titre} » ` : ''}sont dans ton carnet.`;
    return `Encore ${reste} monument${reste > 1 ? 's' : ''} ${medaille ? `pour la médaille « ${medaille} »` : 'à découvrir'}.`;
}
