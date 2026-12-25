/** Jeu : l'énigme en cours, la réponse vérifiée par le serveur, le score ; les règles à la demande. */
import { el } from '../affichage/dom.js';
import { attendBadge } from '../logique/enigmes.js';
import { api, etatLocal } from '../etat.js';
import { basculerRegles } from '../jeu/actions.js';
import { ouvrirNfc, repondre, repondreAuBadge } from '../jeu/reponse.js';
import { afficher, alerte } from './commun.js';

function panneauRegles(etat) {
    if (!etatLocal.regles) return null;
    const cooperatif = etat.epreuve?.mode === 'cooperatif';
    return el('aside', { class: 'nv-panneau en-regles', 'aria-label': 'Règles' },
        el('p', {}, cooperatif
            ? 'Le groupe gagne si toutes les énigmes sont résolues avant la fin.'
            : 'Chaque bonne réponse rapporte des points : le meilleur score gagne.'),
        el('p', { class: 'nv-doux' }, 'Le serveur vérifie chaque réponse (les majuscules ne comptent pas).'));
}

const numero = (total) => el('p', { class: 'nv-doux' }, `Énigme ${etatLocal.enigme + 1} sur ${total}`);
const retour = () => (etatLocal.retour ? el('p', { class: `nv-alerte nv-alerte--${etatLocal.retour.type} en-retour`, role: 'status' }, etatLocal.retour.texte) : null);

/** Énigme à réponse saisie. */
function panneauReponse(enigme, total) {
    return el('form', {
        class: 'nv-panneau nv-pile en-reponse',
        onsubmit: (e) => {
            e.preventDefault();
            repondre(String(new FormData(e.target).get('reponse') || '').trim());
        },
    },
    numero(total),
    el('p', { class: 'en-question' }, enigme.question),
    el('label', { class: 'nv-champ' }, el('span', {}, 'Ta réponse'),
        // data-cle : la saisie survit aux rendus de la même énigme, et repart vide à l'énigme suivante
        el('input', { class: 'nv-saisie', name: 'reponse', 'data-cle': `reponse-${etatLocal.enigme}`, required: true, autocomplete: 'off', maxlength: '100' })),
    retour(),
    alerte(),
    el('button', { class: 'nv-bouton nv-bouton--principal', disabled: etatLocal.occupe }, 'Valider'));
}

/**
 * Énigme à badge (#619) : passer un badge la règle (`suivreBadges()`), et un bouton aussi, car rien ne dit qu'un lecteur est
 * vraiment branché. Aucun champ : un badge passé pendant que le focus est dans un champ y serait écrit.
 */
function panneauBadge(enigme, total) {
    const nfc = api.rfid.sources().includes('nfc') && !etatLocal.nfcOuvert;
    return el('div', { class: 'nv-panneau nv-pile en-badge' },
        numero(total),
        el('p', { class: 'en-question' }, enigme.question),
        api.rfid.disponible() ? el('p', {}, etatLocal.nfcOuvert ? 'Passe un badge contre le dos de ton téléphone.' : 'Passe un badge devant le lecteur.') : null,
        retour(),
        alerte(),
        nfc ? el('button', { type: 'button', name: 'nfc', class: 'nv-bouton', disabled: etatLocal.occupe, onclick: ouvrirNfc }, 'Lire avec mon téléphone') : null,
        el('button', { type: 'button', name: 'sans-badge', class: 'nv-bouton nv-bouton--principal', disabled: etatLocal.occupe, onclick: repondreAuBadge }, 'Continuer sans badge'));
}

export function ecranJeu(etat) {
    const total = etat.epreuve ? etat.epreuve.total : 0;
    const enigme = (etatLocal.config.enigmes || [])[etatLocal.enigme];
    if (!enigme || etatLocal.enigme >= total) {
        afficher(el('p', { class: 'nv-doux', role: 'status' }, 'Bravo, tu as fini ! En attente des autres joueurs…'));
        return;
    }
    const formulaire = attendBadge(enigme) ? panneauBadge(enigme, total) : panneauReponse(enigme, total);
    afficher(
        formulaire,
        // Commandes générales du jeu : dans le jeu (#427), les coins Navinum ne gardent que portail, plein écran et profil
        el('button', { class: 'nv-bouton nv-bouton--discret', 'aria-pressed': String(etatLocal.regles), onclick: basculerRegles }, 'Règles'),
        panneauRegles(etat),
        // Score façon arcade (#427) : chiffres à largeur fixe, sans bloc qui prend de la place
        el('p', { class: 'nv-arcade', role: 'img', 'aria-label': `Score : ${etat.score}` },
            el('span', { class: 'nv-arcade__libelle', 'aria-hidden': 'true' }, 'Score'),
            el('span', { class: 'nv-arcade__chiffres', 'aria-hidden': 'true' }, api.arcade.formaterScore(etat.score))),
    );
    // Focus sur le champ (ou le bouton, sans champ) à chaque NOUVELLE énigme seulement (jamais volé pendant que le joueur fait autre chose)
    if (etatLocal.enigmeFocalisee !== etatLocal.enigme) {
        etatLocal.enigmeFocalisee = etatLocal.enigme;
        (formulaire.querySelector('input') ?? formulaire.querySelector('[name="sans-badge"]')).focus();
    }
}
