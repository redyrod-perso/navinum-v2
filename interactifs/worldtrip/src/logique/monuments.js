/*
 * Pages de monuments du carnet (#493), sans DOM (testé par `npm test`).
 *
 * Le plan d'une grande scène (src/scenes/<id>/plan.json) peut déclarer `monuments` : [{ id, lieu, nom, texte, saviez }]
 * : `lieu` est l'identifiant d'un lieu nommé du plan (`lieux`, src/logique/carte.js). Un monument est **découvert** en
 * même temps que son lieu (le joueur passe à moins de RAYON_DECOUVERTE m) : sa page entre dans le carnet. Rien de plus
 * n'est gardé en mémoire (les lieux découverts le sont déjà, mémoire version 5).
 *
 * Quand tous les monuments du voyage sont découverts, le jeu envoie l'événement `monuments.decouverts`
 * ({ scene, decouverts, total }) : la médaille vient d'une règle du manifeste.
 */
import { decouvertsDe } from './carnet.js';
import { lireLieux } from './carte.js';

/** Événement envoyé quand la dernière page de monuments du voyage entre dans le carnet. */
export const EVENEMENT = 'monuments.decouverts';
/** Médaille de la règle du manifeste, citée dans les pages (« Encore 3 monuments pour la médaille … »). */
export const MEDAILLE = 'Marseille 1880';

const texte = (v) => (typeof v === 'string' ? v.trim() : '');

/**
 * Monuments du plan, revérifiés : { id, lieu, nom, texte, saviez, x, z, lieuNom }. Un monument sans identifiant, sans
 * nom, sans texte, en double ou dont le lieu n'existe pas est ignoré (`saviez` peut être vide).
 */
export function lireMonuments(plan) {
    const lieux = new Map(lireLieux(plan).map((l) => [l.id, l]));
    const vus = new Set();
    return (Array.isArray(plan.monuments) ? plan.monuments : []).flatMap((m) => {
        const id = texte(m?.id);
        const lieu = lieux.get(m?.lieu);
        if (!id || vus.has(id) || !lieu || !texte(m.nom) || !texte(m.texte)) return [];
        vus.add(id);
        return [{ id, lieu: lieu.id, nom: texte(m.nom), texte: texte(m.texte), saviez: texte(m.saviez), x: lieu.x, z: lieu.z, lieuNom: lieu.nom }];
    });
}

/**
 * Pages du carnet pour tout le voyage, dans l'ordre du voyage puis du plan :
 * { faites, total, pages: [{ destination (rang), titre (de la destination), monument, decouvert }] }.
 */
export function monumentsDuCarnet(voyage, carnet) {
    const pages = voyage.flatMap((d) => {
        const decouverts = decouvertsDe(carnet, d);
        return lireMonuments(d.scene).map((monument) => ({
            destination: d.rang, titre: d.titre, monument, decouvert: decouverts.includes(monument.lieu),
        }));
    });
    return { faites: pages.filter((p) => p.decouvert).length, total: pages.length, pages };
}

/**
 * Monuments découverts par l'ajout de `nouveaux` lieux (identifiants) dans `destination` : leurs pages, et l'événement
 * à envoyer si le voyage est complet par cet ajout (null sinon). `apres` : le carnet une fois les lieux ajoutés.
 */
export function pagesNouvelles(voyage, apres, destination, nouveaux) {
    const pages = lireMonuments(destination.scene).filter((m) => nouveaux.includes(m.lieu));
    if (!pages.length) return { pages, evenement: null };
    const { faites, total } = monumentsDuCarnet(voyage, apres);
    return {
        pages,
        evenement: faites === total ? { scene: destination.scene.id, decouverts: faites, total } : null,
    };
}

/** « Encore 3 monuments pour la médaille « Marseille 1880 » », ou la médaille gagnée. */
export function texteMedaille(faites, total) {
    const reste = total - faites;
    if (reste <= 0) return `Tous les monuments sont dans votre carnet : médaille « ${MEDAILLE} ».`;
    return `Encore ${reste} monument${reste > 1 ? 's' : ''} pour la médaille « ${MEDAILLE} ».`;
}
