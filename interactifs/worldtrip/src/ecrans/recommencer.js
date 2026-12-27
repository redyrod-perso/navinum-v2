/*
 * « Recommencer cette ville » (#696) : confirmation dans un panneau du jeu. « Annuler » a le focus ; Échap et la croix annulent aussi.
 * Pendant l'effacement, le panneau ne se ferme pas ; un échec s'y affiche, et l'on peut réessayer ou annuler.
 */
import { el } from '../affichage/dom.js';
import { ouvrirPanneau } from './panneau.js';

/**
 * `nom` : la ville ; `mission` : titre de la mission en cours, ou null ; `joueur` : le voyage est celui d'un joueur (XP, médailles) ;
 * `effacer()` : promesse, rejetée si rien n'a pu être effacé (`dire(erreur)` : le message) ; `surFermer(fait)` : panneau fermé.
 */
export function ouvrirRecommencer({ nom, mission, joueur, effacer, dire, surFermer }) {
    let fait = false;
    let envoi = false;
    let panneau = null;
    const annuler = el('button', { type: 'button', class: 'nv-bouton nv-bouton--principal', onclick: () => { if (!envoi) panneau.fermer(); } }, 'Annuler');
    const valider = el('button', { type: 'button', class: 'nv-bouton', onclick: () => envoyer() }, 'Effacer et recommencer');
    const erreur = el('p', { class: 'nv-alerte nv-alerte--erreur', role: 'alert', hidden: true });
    const occuper = (oui) => {
        envoi = oui;
        for (const b of [annuler, valider]) {
            if (oui) b.setAttribute('aria-disabled', 'true');
            else b.removeAttribute('aria-disabled');
        }
        const croix = panneau.racine.querySelector('.wt-panneau__croix');
        if (croix) croix.disabled = oui;
    };
    async function envoyer() {
        if (envoi) return;
        occuper(true);
        erreur.hidden = true;
        try {
            await effacer();
            fait = true;
        } catch (e) {
            console.warn(e);
            erreur.textContent = dire(e);
            erreur.hidden = false;
        }
        occuper(false);
        if (fait) panneau.fermer();
    }
    panneau = ouvrirPanneau({
        titre: `Recommencer ${nom} ?`,
        classe: 'wt-panneau--recommencer',
        decrit: 'wt-recommencer-texte',
        contenu: [
            el('div', { id: 'wt-recommencer-texte' },
                el('p', {}, el('strong', {}, 'Effacé, à tous les niveaux : '), 'missions réussies ou en cours, objets, monuments et lieux découverts ici.'),
                mission ? el('p', {}, `Ta mission en cours « ${mission} » s’arrête.`) : null,
                el('p', {}, el('strong', {}, 'Gardé : '), joueur
                    ? 'tes XP et tes médailles, tes autres voyages, tes réglages et ton pseudo.' : 'tes autres voyages et tes réglages.')),
            erreur,
            el('div', { class: 'wt-panneau__actions' }, annuler, valider),
        ],
        focus: annuler,
        surFermer: () => surFermer(fait),
    });
    panneau.racine.addEventListener('cancel', (e) => { if (envoi) e.preventDefault(); });
    return panneau;
}
