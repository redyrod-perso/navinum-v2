/*
 * Consignes d'équipe du HUD (#406), sous la mission : mission proposée, « 2/3 prêts », indice de l'équipe. Ce qu'elles
 * disent : src/logique/equipe.js, consignesDeLEquipe(). L'aide (l'indice) se replie avec une croix en un bouton « Aide »
 * qui la rouvre (#592) : elle couvrait la scène pendant toute l'étape.
 */
import { el } from '../affichage/dom.js';
import { icone } from '../affichage/icones.js';

/** Même clé pour la croix et pour « Aide » : le focus passe de l'une à l'autre. */
const CLE_REPLI = 'repli';

/**
 * Rend { noeud, montrer(lignes) } ; `lignes` = [{ texte, boutons: [{ texte, action }], repli }], `repli` = { replie,
 * basculer() } ou null (ligne toujours visible). `quitter()` : le bouton qui avait le focus a disparu.
 */
export function blocConsignes({ quitter }) {
    const noeud = el('section', { class: 'wt-consignes', 'aria-label': 'Équipe : à faire', hidden: true });
    let affichees = '';

    const boutonRepli = (attributs, repli, ...contenu) => el('button', {
        type: 'button', 'data-cle': CLE_REPLI, 'aria-expanded': String(!repli.replie),
        onpointerdown: (e) => e.preventDefault(), // le focus reste à la scène : ses raccourcis marchent toujours
        onclick: () => repli.basculer(), ...attributs,
    }, ...contenu);
    const ligne = ({ texte, boutons, repli = null }) => {
        if (repli?.replie) return boutonRepli({ class: 'nv-bouton wt-hud__bouton wt-consignes__aide' }, repli, 'Aide');
        return el('div', { class: `wt-consignes__ligne${repli ? ' wt-consignes__ligne--repliable' : ''}` },
            el('p', { class: 'wt-consignes__texte nv-petit' }, texte),
            repli ? boutonRepli({ class: 'nv-bouton nv-bouton--discret wt-consignes__masquer', 'aria-label': 'Masquer l’aide', title: 'Masquer l’aide' }, repli, icone('croix')) : null,
            boutons.map((b) => el('button', { type: 'button', class: 'nv-bouton wt-consignes__bouton', 'data-cle': b.texte, onclick: b.action }, b.texte)));
    };

    return {
        noeud,
        /** Reconstruites seulement quand elles changent (le focus reste sur un bouton qui ne change pas). */
        montrer(lignes) {
            const cle = JSON.stringify(lignes.map((l) => [l.texte, l.boutons.map((b) => b.texte), l.repli?.replie ?? null]));
            if (cle === affichees) return;
            affichees = cle;
            const focus = noeud.contains(document.activeElement) ? document.activeElement.dataset.cle : null;
            noeud.hidden = lignes.length === 0;
            noeud.replaceChildren(...lignes.map(ligne));
            if (!focus) return;
            const meme = [...noeud.querySelectorAll('button')].find((b) => b.dataset.cle === focus);
            if (meme) meme.focus();
            else quitter();
        },
    };
}
