/** Jeu : l'énigme en cours, la réponse vérifiée par le serveur, le score ; les règles à la demande. */
import { annoncer, el } from '../affichage/dom.js';
import { suiteDuVerdict } from '../logique/enigmes.js';
import { repereVerdict } from '../logique/reperes.js';
import { api, etatLocal } from '../etat.js';
import { agir, basculerRegles } from '../jeu/actions.js';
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

export function ecranJeu(etat) {
    const total = etat.epreuve ? etat.epreuve.total : 0;
    const enigme = (etatLocal.config.enigmes || [])[etatLocal.enigme];
    if (!enigme || etatLocal.enigme >= total) {
        afficher(el('p', { class: 'nv-doux', role: 'status' }, 'Bravo, vous avez fini ! En attente des autres joueurs…'));
        return;
    }
    const formulaire = el('form', {
        class: 'nv-panneau nv-pile en-reponse',
        onsubmit: (e) => {
            e.preventDefault();
            const reponse = String(new FormData(e.target).get('reponse') || '').trim();
            agir(async () => {
                const verdict = await etatLocal.partie.verifier(reponse, { element: etatLocal.enigme });
                repereVerdict(api, { enigme: etatLocal.enigme, juste: verdict.juste }); // journal temps réel (#440)
                const suite = suiteDuVerdict(verdict, { enigme: etatLocal.enigme, total });
                etatLocal.retour = suite.retour;
                etatLocal.enigme = suite.suivante;
                if (suite.terminer) etatLocal.partie.terminer();
                else annoncer(suite.retour.texte); // à la dernière énigme, c'est le titre de fin qui est annoncé
            });
        },
    },
    el('p', { class: 'nv-doux' }, `Énigme ${etatLocal.enigme + 1} sur ${total}`),
    el('p', { class: 'en-question' }, enigme.question),
    el('label', { class: 'nv-champ' }, el('span', {}, 'Votre réponse'),
        // data-cle : la saisie survit aux rendus de la même énigme, et repart vide à l'énigme suivante
        el('input', { class: 'nv-saisie', name: 'reponse', 'data-cle': `reponse-${etatLocal.enigme}`, required: true, autocomplete: 'off', maxlength: '100' })),
    etatLocal.retour ? el('p', { class: `nv-alerte nv-alerte--${etatLocal.retour.type} en-retour`, role: 'status' }, etatLocal.retour.texte) : null,
    alerte(),
    el('button', { class: 'nv-bouton nv-bouton--principal', disabled: etatLocal.occupe }, 'Valider'));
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
    // Focus sur le champ à chaque NOUVELLE énigme seulement (jamais volé pendant que le joueur fait autre chose)
    if (etatLocal.enigmeFocalisee !== etatLocal.enigme) {
        etatLocal.enigmeFocalisee = etatLocal.enigme;
        formulaire.querySelector('input').focus();
    }
}
