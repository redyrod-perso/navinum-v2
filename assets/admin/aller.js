/*
 * Recherche rapide de l'admin (#776) : « Aller à… », Ctrl+K ou « / ». Pages, expositions, parcours et jeux que
 * l'utilisateur gère, donnés par `/admin/aller`. Champ `combobox` et liste `listbox` : flèches,
 * Entrée, Échap. Sans script, le menu et les listes suffisent.
 */
import { normaliser } from './texte-simple.js';

const RANG = { Exposition: 0, Parcours: 1, Jeu: 2, Page: 3, Catalogue: 4 };

/**
 * Lieux qui contiennent tous les mots cherchés, les plus proches d'abord : le titre commence par la recherche, un mot du
 * titre commence par elle, le titre la contient, puis le reste (détail, mots associés). Sans recherche : pages et expositions.
 */
export function chercher(lieux, terme, max = 12) {
    const cherche = normaliser(terme);
    if (!cherche) return lieux.filter((l) => 'Exposition' === l.genre || 'Page' === l.genre).slice(0, max);
    const mots = cherche.split(' ');
    return lieux
        .map((lieu, i) => {
            const titre = normaliser(lieu.titre);
            const tout = normaliser(`${lieu.titre} ${lieu.genre} ${lieu.detail} ${lieu.mots}`);
            if (!mots.every((m) => tout.includes(m))) return null;
            const note = titre.startsWith(cherche) ? 0 : ` ${titre}`.includes(` ${cherche}`) ? 1 : mots.every((m) => titre.includes(m)) ? 2 : 3;
            return { lieu, note, rang: RANG[lieu.genre] ?? 9, i };
        })
        .filter(Boolean)
        .sort((a, b) => a.note - b.note || a.rang - b.rang || a.i - b.i)
        .slice(0, max)
        .map((r) => r.lieu);
}

export function brancherAller(dialogue, bouton) {
    const champ = dialogue.querySelector('input');
    const liste = dialogue.querySelector('ul');
    const etat = dialogue.querySelector('[role="status"]');
    let lieux = null;
    let choisi = 0;

    const choisir = (i) => {
        const options = [...liste.children];
        choisi = options.length ? (i + options.length) % options.length : 0;
        options.forEach((o, j) => o.setAttribute('aria-selected', j === choisi ? 'true' : 'false'));
        if (options.length) {
            champ.setAttribute('aria-activedescendant', options[choisi].id);
            options[choisi].scrollIntoView({ block: 'nearest' });
        } else {
            champ.removeAttribute('aria-activedescendant');
        }
    };
    const afficher = () => {
        if (null === lieux) return;
        const trouves = chercher(lieux, champ.value);
        liste.replaceChildren(...trouves.map((lieu, i) => {
            const option = document.createElement('li');
            option.id = `aller-${i}`;
            option.setAttribute('role', 'option');
            const lien = document.createElement('a');
            lien.href = lieu.adresse;
            lien.tabIndex = -1;
            const textes = [['adm-palette-titre', lieu.titre], ['adm-palette-detail', lieu.detail], ['adm-palette-genre', lieu.genre]];
            lien.append(...textes.map(([classe, texte]) => Object.assign(document.createElement('span'), { className: classe, textContent: texte })));
            option.append(lien);
            return option;
        }));
        etat.textContent = trouves.length ? '' : 'Rien à ce nom. Essayez un mot du titre, ou le nom du jeu.';
        choisir(0);
    };
    const charger = async () => {
        if (null === lieux) etat.textContent = 'Chargement…';
        try {
            const reponse = await fetch(dialogue.dataset.adresse, { cache: 'no-store', headers: { Accept: 'application/json' } });
            if (!reponse.ok) throw new Error(String(reponse.status));
            ({ lieux } = await reponse.json());
            afficher();
        } catch {
            if (null === lieux) etat.textContent = 'La liste n’a pas pu être chargée. Rechargez la page, ou passez par le menu.';
        }
    };
    const ouvrir = () => {
        if (dialogue.open) return;
        champ.value = '';
        dialogue.showModal();
        champ.focus();
        afficher();
        charger(); // relue à chaque ouverture : la page « Programmation » change sans se recharger
    };

    bouton.hidden = false;
    bouton.addEventListener('click', ouvrir);
    champ.addEventListener('input', afficher);
    champ.addEventListener('keydown', (e) => {
        if ('ArrowDown' === e.key || 'ArrowUp' === e.key) {
            e.preventDefault();
            choisir(choisi + ('ArrowDown' === e.key ? 1 : -1));
        } else if ('Enter' === e.key) {
            e.preventDefault();
            liste.children[choisi]?.querySelector('a').click();
        }
    });
    dialogue.addEventListener('click', (e) => {
        if (e.target === dialogue) dialogue.close(); // clic à côté
        else if (e.target.closest('a')) dialogue.close(); // si la page retient (modifications non enregistrées), on y revient
    });
    document.addEventListener('keydown', (e) => {
        const saisie = e.target.closest?.('input, textarea, select, [contenteditable="true"]');
        const raccourci = (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && 'k' === e.key.toLowerCase();
        if (!raccourci && !('/' === e.key && !saisie && !e.ctrlKey && !e.metaKey && !e.altKey)) return;
        if (document.querySelector('dialog[open], .modal.show')) return;
        e.preventDefault();
        ouvrir();
    });
}
