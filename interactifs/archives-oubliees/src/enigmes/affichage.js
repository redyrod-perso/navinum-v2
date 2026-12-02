/*
 * Affichage des énigmes (#262), un par TYPE générique : code, choix, ordre, association, zone. Aucune énigme n'a de
 * code propre : tout vient de la configuration. DOM créé élément par élément (jamais de HTML à partir de textes),
 * utilisable au clavier (boutons, listes, cases nommées) ; la logique (réponses, statuts) est dans mission.js et
 * reponses.js, testés.
 */
import { el } from '../affichage/dom.js';
import { debriefing, enigmesDe, libelleStatut, requisManquants, statut } from './mission.js';
import { deplacer, lettreColonne, nomCase, ordreInitial } from './reponses.js';

/** Liste des énigmes cachées dans un objet, avec leur statut ; `ouvrir(enigme)` au clic. */
export function listeEnigmesObjet(enigmes, objet, epreuve, ouvrir) {
    const liste = enigmesDe(enigmes, objet);
    if (!liste.length) return null;
    return el('section', { class: 'ao-enigmes', 'aria-labelledby': 'ao-enigmes-titre' },
        el('h3', { id: 'ao-enigmes-titre' }, liste.length > 1 ? 'Énigmes' : 'Énigme'),
        el('ul', { class: 'ao-enigmes__liste' }, liste.map((e) => {
            const s = statut(e, epreuve);
            return el('li', {}, el('button', {
                type: 'button',
                class: `nv-bouton ao-enigme-bouton ao-enigme-bouton--${s}`,
                'data-cle': `enigme-${e.rang}`,
                onclick: () => ouvrir(e),
            }, el('span', { class: 'ao-enigme-bouton__icone', 'aria-hidden': 'true' }, { resolue: '✓', verrouillee: '🔒', ouverte: '?', hors: '·' }[s]),
            ` ${e.titre}`, el('span', { class: 'ao-enigme-bouton__statut' }, ` (${libelleStatut(s)})`)));
        })));
}

/**
 * Vue d'une énigme dans le panneau : énoncé et réponse (ouverte), raison du verrou (fermée), débriefing (résolue).
 * `saisie` : ce que le joueur a commencé (gardé d'un rendu à l'autre) ; `maj(saisie)` le met à jour et redessine.
 */
export function vueEnigme({ enigme, enigmes, epreuve, saisie, maj, message, indices, attente, actions }) {
    const s = statut(enigme, epreuve);
    const titre = el('h2', { id: 'ao-panneau-titre' }, enigme.titre);
    const retour = el('button', { type: 'button', class: 'nv-bouton', onclick: actions.retour }, 'Retour à l’objet');

    if (s === 'resolue') {
        const d = debriefing(enigme, epreuve);
        return [titre,
            el('p', { class: 'nv-alerte nv-alerte--succes' }, d.joueur ? `Énigme résolue par ${d.joueur}.` : 'Énigme résolue.'),
            d.explication ? el('section', { class: 'ao-debrief', 'aria-label': 'Explication' }, el('h3', {}, 'Le saviez-vous ?'), el('p', {}, d.explication)) : null,
            d.anecdote ? el('p', { class: 'ao-debrief__anecdote' }, el('strong', {}, 'Anecdote : '), d.anecdote) : null,
            el('div', { class: 'ao-choix' }, retour)];
    }
    if (s === 'verrouillee') {
        const manquants = requisManquants(enigme, enigmes, epreuve);
        return [titre,
            el('p', { class: 'nv-alerte' }, '🔒 Cette énigme est encore fermée.'),
            el('p', {}, manquants.length
                ? `Résolvez d’abord : ${manquants.map((t) => `« ${t} »`).join(', ')}.`
                : 'Résolvez d’abord les autres énigmes de la mission.'),
            el('div', { class: 'ao-choix' }, retour)];
    }

    const formulaire = el('form', {
        class: 'nv-pile ao-enigme',
        onsubmit: (ev) => { ev.preventDefault(); actions.valider(); },
    },
    el('p', { class: 'ao-enigme__enonce' }, enigme.enonce),
    enigme.ensemble ? el('p', { class: 'nv-doux' }, '👥 À valider à deux : deux joueurs donnent la bonne réponse à quelques secondes d’intervalle.') : null,
    reponse(enigme, saisie, maj),
    message ? el('p', { class: `ao-message ao-message--${message.ton}`, role: 'status' }, message.texte) : null,
    attente ? el('p', { class: 'ao-message ao-message--attente', role: 'status' }, attente) : null,
    el('div', { class: 'ao-choix' },
        el('button', { type: 'submit', class: 'nv-bouton nv-bouton--principal', disabled: s === 'hors' }, 'Valider'),
        el('button', { type: 'button', class: 'nv-bouton', onclick: actions.indice, disabled: s === 'hors' }, 'Demander un indice'),
        retour));
    return [titre, formulaire, blocIndices(indices, actions.partager)];
}

/** Indices utiles pour l'énigme ouverte : les miens (à partager) et ceux de l'équipe. */
function blocIndices({ miens, equipe }, partager) {
    if (!miens.length && !equipe.length) return null;
    return el('section', { class: 'ao-indices', 'aria-label': 'Indices pour cette énigme' },
        miens.length ? el('h3', {}, 'Vos indices') : null,
        miens.length ? listeMiens(miens, partager) : null,
        equipe.length ? el('h3', {}, 'Indices de l’équipe') : null,
        equipe.length ? listeEquipe(equipe, false) : null);
}

/** Mes indices, chacun avec « Partager » (ou « Partagé ») ; `partager` null : pas de partage (seul dans la partie). */
export function listeMiens(miens, partager) {
    return el('ul', { class: 'ao-indices__liste' }, miens.map((i) => el('li', { class: 'ao-indice' },
        el('span', { class: 'ao-indice__texte' }, i.texte),
        i.partage ? el('span', { class: 'nv-doux' }, '(partagé)') : null,
        !i.partage && partager
            ? el('button', { type: 'button', class: 'nv-bouton nv-bouton--discret', 'data-cle': `partager-${i.element}`, onclick: () => partager(i) }, 'Partager cet indice')
            : null)));
}

/** Indices de l'équipe (partagés, ou demandés) ; `avecEnigme` : rappelle l'énigme concernée. */
export function listeEquipe(equipe, avecEnigme = true) {
    return el('ul', { class: 'ao-indices__liste' }, equipe.map((i) => el('li', {},
        avecEnigme && i.enigme ? el('strong', {}, `${i.enigme.titre} : `) : null,
        i.texte,
        el('span', { class: 'nv-doux' }, i.source === 'partage' ? ` (partagé par ${i.joueur ?? 'un coéquipier'})` : ` (indice demandé par ${i.joueur ?? 'l’équipe'})`))));
}

// --- Réponse, selon le type ------------------------------------------------------------------------------------------
function reponse(enigme, saisie, maj) {
    switch (enigme.type) {
        case 'code': return reponseCode(enigme, saisie, maj);
        case 'choix': return reponseChoix(enigme, saisie, maj);
        case 'ordre': return reponseOrdre(enigme, saisie, maj);
        case 'association': return reponseAssociation(enigme, saisie, maj);
        case 'zone': return reponseZone(enigme, saisie, maj);
        default: return null;
    }
}

function reponseCode(enigme, saisie, maj) {
    return el('label', { class: 'nv-champ' }, el('span', {}, 'Votre réponse'),
        el('input', {
            class: 'nv-saisie ao-code', name: `code-${enigme.rang}`, autocomplete: 'off', spellcheck: 'false', maxlength: '120',
            value: typeof saisie === 'string' ? saisie : '',
            oninput: (ev) => maj(ev.target.value, false),
        }));
}

function reponseChoix(enigme, saisie, maj) {
    return el('fieldset', { class: 'ao-reponse' }, el('legend', {}, 'Votre réponse'),
        enigme.choix.map((texte, i) => el('label', { class: 'ao-reponse__option' },
            el('input', { type: 'radio', name: `choix-${enigme.rang}`, value: String(i), checked: saisie === i, onchange: () => maj(i) }),
            ` ${texte}`)));
}

function reponseOrdre(enigme, saisie, maj) {
    const ordre = Array.isArray(saisie) && saisie.length === enigme.choix.length ? saisie : ordreInitial(enigme.choix.length);
    const n = ordre.length;
    return el('fieldset', { class: 'ao-reponse' }, el('legend', {}, 'Du premier au dernier (boutons ↑ ↓)'),
        el('ol', { class: 'ao-ordre' }, ordre.map((rang, position) => {
            const texte = enigme.choix[rang];
            return el('li', { class: 'ao-ordre__element' },
                el('span', { class: 'ao-ordre__texte' }, texte),
                el('button', { type: 'button', class: 'nv-bouton nv-bouton--discret', 'aria-label': `Monter « ${texte} »`, 'data-cle': `monter-${enigme.rang}-${rang}`, disabled: position === 0, onclick: () => maj(deplacer(ordre, position, -1)) }, '↑'),
                el('button', { type: 'button', class: 'nv-bouton nv-bouton--discret', 'aria-label': `Descendre « ${texte} »`, 'data-cle': `descendre-${enigme.rang}-${rang}`, disabled: position === n - 1, onclick: () => maj(deplacer(ordre, position, 1)) }, '↓'));
        })));
}

function reponseAssociation(enigme, saisie, maj) {
    const liens = Array.isArray(saisie) ? saisie : enigme.choix.map(() => null);
    return el('fieldset', { class: 'ao-reponse ao-association' }, el('legend', {}, 'Reliez chaque élément'),
        enigme.choix.map((gauche, i) => el('label', { class: 'nv-champ ao-association__ligne' },
            el('span', { class: 'ao-association__gauche' }, gauche),
            el('select', {
                class: 'nv-saisie', 'data-cle': `associer-${enigme.rang}-${i}`,
                onchange: (ev) => {
                    const suivant = [...liens];
                    suivant[i] = ev.target.value === '' ? null : Number(ev.target.value);
                    maj(suivant);
                },
            },
            el('option', { value: '', selected: liens[i] === null || liens[i] === undefined }, '— choisir —'),
            enigme.associes.map((droite, j) => el('option', { value: String(j), selected: liens[i] === j }, droite))))));
}

function reponseZone(enigme, saisie, maj) {
    const choisie = saisie && Number.isInteger(saisie.colonne) ? saisie : null;
    const cases = [];
    for (let ligne = 0; ligne < enigme.lignes; ligne += 1) {
        for (let colonne = 0; colonne < enigme.colonnes; colonne += 1) {
            const nom = nomCase(colonne, ligne);
            const active = choisie && choisie.colonne === colonne && choisie.ligne === ligne;
            cases.push(el('button', {
                type: 'button', class: 'ao-zone__case', 'aria-label': `Case ${nom}`, 'aria-pressed': String(Boolean(active)),
                'data-cle': `case-${enigme.rang}-${nom}`, title: nom, onclick: () => maj({ colonne, ligne }),
            }));
        }
    }
    const repere = (n, f) => Array.from({ length: n }, (_, i) => el('span', {}, f(i)));
    return el('fieldset', { class: 'ao-reponse ao-zone' },
        el('legend', {}, choisie ? `Case choisie : ${nomCase(choisie.colonne, choisie.ligne)}` : 'Touchez une case de l’image'),
        el('div', { class: 'ao-zone__cadre', style: `--ao-colonnes: ${enigme.colonnes}; --ao-lignes: ${enigme.lignes}` },
            el('div', { class: 'ao-zone__colonnes', 'aria-hidden': 'true' }, repere(enigme.colonnes, lettreColonne)),
            el('div', { class: 'ao-zone__lignes', 'aria-hidden': 'true' }, repere(enigme.lignes, (i) => String(i + 1))),
            el('div', { class: 'ao-zone__image' },
                el('img', { src: enigme.image, alt: enigme.texteImage || enigme.titre }),
                el('div', { class: 'ao-zone__grille', role: 'group', 'aria-label': 'Cases de l’image' }, cases))));
}
