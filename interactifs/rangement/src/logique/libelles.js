/*
 * Textes calculés des écrans (#370) : durée, bilan d'un entrepôt, nom affiché d'un docker, résultats de la fin.
 * Fonctions pures ; les mots du thème (`t`) viennent du pack (`src/themes/<thème>/textes.json`).
 */
import { COUT_RETOUR } from './equipe.js';

/** Durée en minutes et secondes (`1:05`), arrondie à la seconde au-dessus. */
export function duree(ms) {
    const s = Math.ceil(ms / 1000);
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function majuscule(texte) {
    return texte ? texte[0].toUpperCase() + texte.slice(1) : '';
}

/** Bilan d'un entrepôt réglé en une ligne : caisses rangées et passées, erreurs, poussées défaites, points. */
export function resumeBilan(b, t) {
    const n = b.fixees.length;
    return `${n} ${t.caisse}${n > 1 ? 's' : ''} rangée${n > 1 ? 's' : ''}${b.passer.length ? `, ${b.passer.length} passée${b.passer.length > 1 ? 's' : ''}` : ''}`
        + ` · ${b.erreurs} erreur${b.erreurs > 1 ? 's' : ''}`
        + (b.retours ? ` · ${b.retours} poussée${b.retours > 1 ? 's' : ''} défaite${b.retours > 1 ? 's' : ''} (−${b.retours * COUT_RETOUR})` : '')
        + ` · ${b.score} points`;
}

/** Nom d'un docker à l'écran : « toi » pour le joueur de la page, « (robot) » après un bot. */
export function nomAffiche(j, moi) {
    if (j.nom === moi) return 'toi';
    return j.bot ? `${j.nom} (robot)` : j.nom;
}

/**
 * Une ligne par joueur pour l'écran de fin : caisses rangées et erreurs tenues par le serveur (`serveur`, les joueurs de
 * `partie.etat()` ; `score` : objets trouvés par le joueur). Le bot reste sans résultat (il n'est jamais crédité). À
 * l'entraînement, seul sur l'appareil : les totaux de l'équipe (`p`, l'état partagé) ; à plusieurs, les noms
 * seulement (aucune valeur par joueur).
 */
export function lignesJoueurs({ joueurs, moi, serveur = [], entrainement = false, p }, t) {
    const caisses = (n) => `${n} ${t.caisse}${n > 1 ? 's' : ''} rangée${n > 1 ? 's' : ''}`;
    const fautes = (n) => `${n} erreur${n > 1 ? 's' : ''}`;
    const humains = joueurs.filter(j => !j.bot);
    return joueurs.map((j) => {
        const nom = majuscule(nomAffiche(j, moi));
        if (j.bot) return nom; // jamais crédité : pas de résultat
        const s = serveur.find(k => k.nom === j.nom);
        if (s) return `${nom} : ${caisses(s.score || 0)}, ${fautes(s.erreurs || 0)}`;
        if (entrainement && humains.length === 1) {
            return `${nom} : ${caisses(p.inventaire.length)}, ${fautes(Object.values(p.erreurs).reduce((a, b) => a + b, 0))}`;
        }
        return nom;
    });
}
