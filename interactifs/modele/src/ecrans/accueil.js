/** Accueil : le joueur rejoint un groupe (choisi ou nouveau) ; sur une borne, il saisit son nom sur place. */
import { el } from '../affichage/dom.js';
import { api, etatLocal } from '../etat.js';
import { agir, memoriser } from '../jeu/actions.js';
import { afficher, alerte } from './commun.js';

export function ecranAccueil() {
    const { config } = etatLocal;
    const formulaire = el('form', {
        class: 'nv-panneau nv-pile',
        onsubmit: (e) => {
            e.preventDefault();
            const donnees = new FormData(e.target);
            const pseudo = String(donnees.get('pseudo') || '').trim();
            const groupe = String(donnees.get('groupe') || '').trim();
            agir(async () => {
                // Borne : le joueur est créé sur place, rien n'est conservé sur l'appareil
                if (config.modeBorne) await api.auth.connecter({ pseudo, memoriser: false });
                await etatLocal.partie.rejoindre(groupe, pseudo);
                if (!config.modeBorne) { etatLocal.memoire.groupe = groupe; memoriser(); }
            });
        },
    },
    el('label', { class: 'nv-champ' }, el('span', {}, 'Votre nom'),
        el('input', { class: 'nv-saisie', name: 'pseudo', value: etatLocal.pseudo, required: true, maxlength: '40', readonly: !config.modeBorne && Boolean(etatLocal.pseudo) })),
    el('label', { class: 'nv-champ' }, el('span', {}, 'Groupe'),
        el('input', { class: 'nv-saisie', name: 'groupe', list: 'groupes', required: true, maxlength: '100', value: etatLocal.memoire.groupe, placeholder: 'Nom du groupe (choisi ou nouveau)' }),
        el('datalist', { id: 'groupes' }, etatLocal.groupes.map((g) => el('option', { value: g })))),
    alerte(),
    el('button', { class: 'nv-bouton nv-bouton--principal nv-bouton--large', disabled: etatLocal.occupe }, 'Rejoindre le groupe'));
    afficher(
        el('p', { class: 'nv-doux' }, 'Résolvez les énigmes avant les autres, ou tous ensemble.'),
        etatLocal.memoire.record > 0 ? el('p', { class: 'nv-doux' }, `Votre record : ${etatLocal.memoire.record}`) : null,
        formulaire,
    );
}
