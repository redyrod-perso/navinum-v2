/*
 * Niveau de difficulté sur l'écran de chargement (#574) : une carte par niveau proposé (image et phrase
 * de la ville, nom, durée, « Au programme », #706), à cocher seul ou par l'hôte, en lecture seule pour ses coéquipiers ; ou une ligne quand il n'y a rien à
 * choisir. Un niveau fermé (#697) reste montré, avec sa raison, sans pouvoir être coché. Ce qu'il faut montrer vient de src/logique/choix-niveau.js (vueDuNiveau()) ; textes du manifeste :
 * textContent, jamais du HTML.
 */
import { el } from '../affichage/dom.js';
import { icone } from '../affichage/icones.js';

const TITRES = { choix: 'Choisis ton niveau', attente: 'L’hôte choisit le niveau…' };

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
        const fini = el('span', { class: 'nv-badge nv-badge--progression wt-niveau__fini' }, icone('coche'), 'Terminé');
        const raison = el('span');
        const verrou = el('p', { id: `wt-verrou-${niveau.id}`, class: 'wt-niveau__verrou nv-petit' }, icone('cadenas'), raison);
        const noeud = el('div', { class: 'nv-carte wt-niveau' },
            el('label', { class: 'wt-niveau__choix' },
                // Décorative : le nom et la phrase disent tout ; sans elle, la carte reste entière
                niveau.image ? el('img', { class: 'wt-niveau__image', src: niveau.image.adresse, alt: '', onerror: (e) => e.target.remove() }) : null,
                radio,
                el('span', { class: 'wt-niveau__nom' }, niveau.nom, ' ', fini),
                niveau.duree ? el('span', { class: 'wt-niveau__duree nv-petit' }, niveau.duree) : null,
                niveau.description ? el('span', { class: 'wt-niveau__texte nv-petit' }, niveau.description) : null),
            verrou,
            niveau.programme?.length ? el('details', { class: 'wt-niveau__detail nv-petit' },
                el('summary', {}, 'Au programme', el('span', { class: 'sr-only' }, ` du niveau ${niveau.nom}`)),
                el('dl', {}, niveau.programme.flatMap(({ titre: quoi, lignes }) => [el('dt', {}, quoi), ...lignes.map((l) => el('dd', {}, l))]))) : null);
        return { noeud, radio, fini, verrou, raison };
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
            const fermes = vue.niveaux.filter((n) => n.verrou);
            // Un bouton inactif ne prend pas le focus : la raison se lit en arrivant sur le groupe
            cartes.setAttribute('aria-describedby', fermes.map((n) => `wt-verrou-${n.id}`).join(' '));
            for (const { id, verrou: texte, fini } of vue.niveaux) {
                const { noeud, radio, ...c } = posees.get(id);
                radio.checked = id === vue.id;
                radio.disabled = vue.mode === 'attente' || Boolean(texte);
                c.fini.hidden = !fini;
                c.verrou.hidden = !texte;
                if (c.raison.textContent !== texte) c.raison.textContent = texte;
                noeud.classList.toggle('wt-niveau--ferme', Boolean(texte));
                noeud.classList.toggle('wt-niveau--choisi', id === vue.id);
                noeud.classList.toggle('wt-niveau--lecture', vue.mode === 'attente');
            }
        },
    };
}
