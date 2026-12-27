/*
 * « Au programme » d'un niveau de difficulté (#706), sur l'écran de chargement. Sans DOM ni moteur 3D (testé par `npm test`).
 *
 * Tout est pris dans le voyage de la configuration, au niveau dit, dans la destination ouverte seulement : un musée change les missions, une
 * liste recopiée dans le manifeste deviendrait fausse. Une ville ne peut donc pas en citer une autre.
 */
import { lireMonuments, medailleDuPlan } from './monuments.js';

const compte = (n, nom) => `${n} ${nom}${n > 1 ? 's' : ''}`;

/**
 * Niveau `id` dans la destination `rang` : [{ titre, lignes }], sans les parties vides. `declares`, `proposes` et `voyages` : ceux de
 * lireLesNiveaux() (src/main.js). Les monuments déjà au programme du niveau d'avant, s'il est proposé, ne sont pas cités de nouveau.
 */
export function programmeDuNiveau({ declares, proposes, voyages }, id, rang) {
    const ici = voyages.get(id)?.[rang];
    if (!ici) return [];
    const avant = declares[declares.findIndex((n) => n.id === id) - 1]?.id;
    const la = proposes.niveaux.some((n) => n.id === avant) ? voyages.get(avant)?.[rang] : null;
    const dejaVus = la ? lireMonuments(la.plan).map((m) => m.id) : [];
    const monuments = lireMonuments(ici.plan);
    const nouveaux = monuments.filter((m) => !dejaVus.includes(m.id));
    const deja = monuments.length - nouveaux.length;
    const missions = ici.missions.map((m) => {
        const { nom, metier } = ici.points.find((p) => p.id === m.pnj)?.donnees ?? {};
        return `« ${m.titre} »${nom ? `, avec ${[nom, metier].filter(Boolean).join(', ')}` : ''}`;
    });
    const medaille = monuments.length ? medailleDuPlan(ici.plan) : '';
    return [
        { titre: compte(missions.length, 'mission'), lignes: missions },
        { titre: `${compte(monuments.length, 'monument')}${deja && nouveaux.length ? `, dont ${deja} du niveau d’avant` : ''}`, lignes: nouveaux.map((m) => m.nom) },
        { titre: 'Un coup de pouce', lignes: missions.length ? ['Des indices, à demander pendant les missions'] : [] },
        { titre: 'À gagner', lignes: medaille ? [`La médaille « ${medaille} »`] : [] },
    ].filter((partie) => partie.lignes.length);
}
