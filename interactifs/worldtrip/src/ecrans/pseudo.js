/*
 * « Choisis un pseudo » (#677) : demandé à la première action à garder, sans quitter le jeu. Le pseudo est déjà proposé : au
 * doigt, « Jouer » suffit, et le clavier du téléphone ne s'ouvre que si l'on touche le champ. Le volet monte alors au-dessus du
 * clavier (`--wt-clavier`, styles.css), qui ne cache ni le champ ni le bouton.
 */
import { el } from '../affichage/dom.js';
import { lirePseudo } from '../joueur.js';
import { ouvrirPanneau } from './panneau.js';

/**
 * `propose` : pseudo de départ ; `valider(pseudo)` : promesse, rejetée si le joueur n'a pas pu être créé (`dire(erreur)` : le
 * message) ; `raison` : pourquoi le demander maintenant ; `surCompte()` : « J'ai déjà un compte » ; `surFermer(pret)` : panneau fermé, `pret` si le joueur est là.
 * `dans` et `surPret()` (#712) : demandé au milieu d'une conversation, dans son panneau ; le joueur là, elle continue au lieu de fermer.
 */
export function ouvrirPseudo({ propose, raison, valider, dire, surCompte, surFermer, dans = null, surPret = null }) {
    let pret = false;
    let envoi = false;
    let panneau = null;
    const champ = el('input', {
        class: 'nv-saisie', name: 'pseudo', value: propose, maxlength: '40', autocomplete: 'nickname', autocapitalize: 'words',
        spellcheck: 'false', enterkeyhint: 'go', 'aria-describedby': 'wt-pseudo-erreur',
    });
    const jouer = el('button', { type: 'submit', class: 'nv-bouton nv-bouton--principal' }, 'Jouer');
    const erreur = el('p', { id: 'wt-pseudo-erreur', class: 'nv-alerte nv-alerte--erreur', role: 'alert', hidden: true });
    const refuser = (message) => {
        erreur.textContent = message;
        erreur.hidden = false;
    };
    async function envoyer(evenement) {
        evenement.preventDefault();
        if (envoi) return;
        const pseudo = lirePseudo(champ.value);
        if (!pseudo) {
            refuser('Ton pseudo doit faire entre 2 et 40 caractères.');
            champ.focus();
            return;
        }
        envoi = true;
        erreur.hidden = true;
        jouer.setAttribute('aria-disabled', 'true');
        try {
            await valider(pseudo);
            pret = true;
            if (surPret) await surPret();
            else panneau.fermer();
        } catch (e) {
            console.warn(e);
            refuser(dire(e));
        } finally {
            envoi = false;
            jouer.removeAttribute('aria-disabled');
        }
    }
    panneau = ouvrirPanneau({
        titre: 'Choisis un pseudo',
        classe: 'wt-panneau--pseudo',
        decrit: 'wt-pseudo-raison',
        dans,
        annonce: `Choisis un pseudo. ${raison}`,
        contenu: [
            el('form', { class: 'wt-pseudo', novalidate: true, onsubmit: envoyer },
                el('label', { class: 'nv-champ wt-pseudo__champ' }, el('span', {}, 'Ton pseudo'), champ), jouer),
            erreur,
            el('p', { id: 'wt-pseudo-raison', class: 'nv-doux' }, raison),
            el('div', { class: 'wt-panneau__actions' },
                el('button', { type: 'button', class: 'nv-bouton', onclick: () => { if (!envoi) surCompte(); } }, 'J’ai déjà un compte')),
        ],
        focus: jouer,
        surQuitter: () => {
            vue?.removeEventListener('resize', surClavier);
            panneau.racine.style.removeProperty('--wt-clavier');
        },
        surFermer: () => surFermer(pret),
    });
    // Le clavier rétrécit la partie visible de la page, pas la page : un volet collé en bas serait dessous
    const vue = window.visualViewport;
    const surClavier = () => panneau.racine.style.setProperty('--wt-clavier', `${Math.max(0, Math.round(window.innerHeight - vue.height * vue.scale))}px`);
    vue?.addEventListener('resize', surClavier);
    return panneau;
}
