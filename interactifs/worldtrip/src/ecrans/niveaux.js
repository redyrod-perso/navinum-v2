/*
 * Niveau de difficulté sur l'écran de chargement (#574) : une carte par niveau proposé (nom, durée, phrase, « Voir le
 * détail »), à cocher seul ou par l'hôte, en lecture seule pour ses coéquipiers ; ou une ligne quand il n'y a rien à
 * choisir. Ce qu'il faut montrer vient de src/logique/choix-niveau.js (vueDuNiveau()) ; textes du manifeste :
 * textContent, jamais du HTML.
 */
import { el } from '../affichage/dom.js';

const TITRES = { choix: 'Choisissez votre niveau', attente: 'L’hôte choisit le niveau…' };

/** Rend { racine, montrer(vue, note) } ; `surChoisir(id)` : une carte est cochée. `note` : avertissement, ou ''. */
export function choixDuNiveau({ surChoisir }) {
    const ligne = el('p', { class: 'wt-niveaux__ligne' });
    const titre = el('legend', { class: 'wt-niveaux__titre' });
    const liste = el('div', { class: 'wt-niveaux__liste' });
    const cartes = el('fieldset', { class: 'wt-niveaux__cartes' }, titre, liste);
    const avertissement = el('p', { class: 'wt-niveaux__note nv-petit', role: 'status' });
    const racine = el('div', { class: 'wt-niveaux', hidden: true }, ligne, cartes, avertissement);
    const posees = new Map();
    let cle = null;

    const carte = (niveau) => {
        const radio = el('input', { type: 'radio', name: 'wt-niveau', value: niveau.id, class: 'wt-niveau__radio', onchange: () => surChoisir(niveau.id) });
        const noeud = el('div', { class: 'nv-carte wt-niveau' },
            el('label', { class: 'wt-niveau__choix' },
                radio,
                el('span', { class: 'wt-niveau__nom' }, niveau.nom),
                niveau.duree ? el('span', { class: 'wt-niveau__duree nv-petit' }, niveau.duree) : null,
                niveau.description ? el('span', { class: 'wt-niveau__texte nv-petit' }, niveau.description) : null),
            niveau.details.length ? el('details', { class: 'wt-niveau__detail nv-petit' },
                el('summary', {}, 'Voir le détail', el('span', { class: 'sr-only' }, ` du niveau ${niveau.nom}`)),
                el('ul', {}, niveau.details.map((d) => el('li', {}, d)))) : null);
        return { noeud, radio };
    };

    return {
        racine,
        montrer(vue, note = '') {
            const aCartes = vue.mode === 'choix' || vue.mode === 'attente';
            racine.hidden = vue.mode === 'aucun';
            ligne.hidden = vue.mode !== 'ligne';
            cartes.hidden = !aCartes;
            ligne.textContent = vue.texte;
            avertissement.hidden = !note;
            if (avertissement.textContent !== note) avertissement.textContent = note;
            if (!aCartes) return;
            titre.textContent = TITRES[vue.mode];
            // Les cartes restent en place d'un choix à l'autre : le focus et un détail déplié ne sont pas perdus
            const nouvelle = vue.niveaux.map((n) => n.id).join(' ');
            if (nouvelle !== cle) {
                cle = nouvelle;
                posees.clear();
                for (const n of vue.niveaux) posees.set(n.id, carte(n));
                liste.replaceChildren(...[...posees.values()].map((c) => c.noeud));
            }
            for (const [id, { noeud, radio }] of posees) {
                radio.checked = id === vue.id;
                radio.disabled = vue.mode === 'attente';
                noeud.classList.toggle('wt-niveau--choisi', id === vue.id);
                noeud.classList.toggle('wt-niveau--lecture', vue.mode === 'attente');
            }
        },
    };
}
