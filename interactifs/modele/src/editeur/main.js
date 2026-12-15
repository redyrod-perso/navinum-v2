/*
 * Éditeur dédié du modèle (#411) : la liste des énigmes, plus commode que le formulaire générique (ordre, ajout,
 * retrait), ouverte par l'admin dans l'onglet « Éditeur du jeu ». Exemple à reprendre pour l'éditeur d'un jeu.
 *
 * - api.editeur.lire() : la configuration en cours dans l'admin (solutions secrètes masquées « ••• ») ;
 * - api.editeur.proposer(config) : la configuration complète, reportée dans les onglets de l'admin, qui rend les
 *   erreurs ; rien n'est enregistré avant « Enregistrer » dans l'admin, et le serveur vérifie encore tout ;
 * - api.editeur.valide(rappel) : les erreurs affichées par l'admin.
 * Un « ••• » laissé tel quel garde la solution enregistrée ; à la place d'une énigme déplacée, il suit son rang
 * (comme dans la vue JSON de l'admin) : retapez la solution d'une énigme déplacée.
 */
import { el } from '../affichage/dom.js';
import { ajouter, deplacer, modifier, retirer } from '../logique/editeur.js';

const { NavinumAPI } = window;
const api = new NavinumAPI();
const racine = document.getElementById('editeur');
const annonce = document.getElementById('annonce');
let config = null;
let enigmes = [];
let erreurs = [];

const dire = (texte) => { annonce.textContent = texte; };

function rendre(focus = null) {
    const lignes = enigmes.map((e, i) => el('li', { class: 'nv-carte nv-pile' },
        el('label', { class: 'nv-libelle', for: `q${i}` }, `Énigme ${i + 1}`),
        el('textarea', { class: 'nv-saisie', id: `q${i}`, rows: 2, oninput: (ev) => { enigmes = modifier(enigmes, i, 'question', ev.target.value); } }, e.question),
        el('label', { class: 'nv-libelle', for: `s${i}` }, 'Solution (secrète, « ••• » : inchangée)'),
        el('input', { class: 'nv-saisie', id: `s${i}`, value: e.solution, autocomplete: 'off', oninput: (ev) => { enigmes = modifier(enigmes, i, 'solution', ev.target.value); } }),
        el('div', { class: 'nv-rangee' },
            el('button', { class: 'nv-bouton nv-bouton--discret', type: 'button', 'data-action': `monter-${i}`, disabled: 0 === i, onclick: () => { enigmes = deplacer(enigmes, i, -1); rendre(`monter-${i - 1}`); dire(`Énigme ${i + 1} montée.`); } }, 'Monter'),
            el('button', { class: 'nv-bouton nv-bouton--discret', type: 'button', 'data-action': `descendre-${i}`, disabled: i === enigmes.length - 1, onclick: () => { enigmes = deplacer(enigmes, i, 1); rendre(`descendre-${i + 1}`); dire(`Énigme ${i + 1} descendue.`); } }, 'Descendre'),
            el('button', { class: 'nv-bouton nv-bouton--discret', type: 'button', disabled: 1 === enigmes.length, onclick: () => { enigmes = retirer(enigmes, i); rendre('ajouter'); dire(`Énigme ${i + 1} retirée.`); } }, 'Retirer'))));
    racine.replaceChildren(
        el('h1', {}, 'Énigmes'),
        el('p', { class: 'nv-doux' }, 'Modifiez, ordonnez, ajoutez, puis « Reporter dans l’admin ». Enregistrez ensuite dans l’admin.'),
        erreurs.length ? el('div', { class: 'nv-alerte nv-alerte--erreur', role: 'alert' }, el('ul', {}, erreurs.map((m) => el('li', {}, m)))) : null,
        el('ol', { class: 'nv-pile' }, lignes),
        el('div', { class: 'nv-rangee' },
            el('button', { class: 'nv-bouton', type: 'button', 'data-action': 'ajouter', onclick: () => { enigmes = ajouter(enigmes); rendre(`q${enigmes.length - 1}`); dire('Énigme ajoutée.'); } }, 'Ajouter une énigme'),
            el('button', { class: 'nv-bouton nv-bouton--principal', type: 'button', onclick: proposer }, 'Reporter dans l’admin')));
    if (focus) (document.getElementById(focus) ?? racine.querySelector(`[data-action="${focus}"]`))?.focus();
}

async function proposer() {
    const resultat = await api.editeur.proposer({ ...config, enigmes });
    config = { ...config, enigmes };
    dire(resultat.erreurs.length ? `${resultat.erreurs.length} réglage(s) à corriger.` : 'Reporté dans l’admin : pensez à enregistrer.');
}

async function demarrer() {
    if (!api.editeur.disponible()) {
        racine.replaceChildren(el('p', { class: 'nv-alerte' }, 'Cet éditeur s’ouvre depuis l’admin de Navinum (configuration de l’interactif, onglet « Éditeur du jeu »).'));
        return;
    }
    const lu = await api.editeur.lire();
    config = lu.config;
    enigmes = Array.isArray(config.enigmes) ? config.enigmes : [];
    erreurs = lu.erreurs;
    api.editeur.valide((liste) => { erreurs = liste; rendre(); });
    rendre();
}

demarrer().catch((e) => racine.replaceChildren(el('p', { class: 'nv-alerte nv-alerte--erreur', role: 'alert' }, e.message)));
