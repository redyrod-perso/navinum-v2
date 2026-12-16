/*
 * Onglet « Éditeur du jeu » de la configuration (#411) : côté admin du dialogue avec la page d'éditeur livrée par
 * l'interactif (`x-navinum.editeur.page`), ouverte dans un iframe sur le sous-domaine des interactifs.
 *
 * Seuls sont traités les messages de cette page : origine du sous-domaine des interactifs ET fenêtre de l'iframe, avec
 * la marque du protocole. Les réponses ne partent que vers cette origine (jamais « * »). Côté jeu : `api.editeur` de la
 * librairie @navinum/api (assets/lib/navinum-api/src/modules/editeur/Editeur.js), même protocole.
 */

/** Marque des messages, identique à `PROTOCOLE` de la librairie (vérifié par ses tests). */
export const PROTOCOLE = 'navinum-editeur';

/**
 * Branche l'iframe de l'éditeur sur la configuration de l'admin.
 *
 * @param {Object} options
 * @param {HTMLIFrameElement} options.iframe
 * @param {string} options.origine - Origine attendue de la page (sous-domaine des interactifs)
 * @param {function(): Object} options.lire - Configuration (secrets masqués sauf `x-navinum.editeur.secrets`), schéma, médias, erreurs
 * @param {function(Object): {erreurs: string[]}} options.proposer - Reporte la configuration proposée dans les onglets
 * @param {function(?string): Promise<?{valeur: string, adresse: string}>} options.choisirMedia - Médiathèque
 * @param {Window} [options.fenetre] - Fenêtre de l'admin (tests)
 * @returns {{annoncer: function(string[]): void, arreter: function(): void}}
 */
export function brancherEditeur({ iframe, origine, lire, proposer, choisirMedia, fenetre = window }) {
    const envoyer = (message) => iframe.contentWindow?.postMessage({ protocole: PROTOCOLE, ...message }, origine);
    const ecoute = async (event) => {
        if (event.origin !== origine || !iframe.contentWindow || event.source !== iframe.contentWindow) return;
        const m = event.data;
        if (!m || PROTOCOLE !== m.protocole || !Number.isInteger(m.id)) return;
        try {
            let resultat;
            if ('lire' === m.type) {
                resultat = lire();
            } else if ('proposer' === m.type) {
                if (null === m.config || 'object' !== typeof m.config || Array.isArray(m.config)) {
                    throw new Error('La configuration proposée doit être un objet.');
                }
                resultat = proposer(m.config);
            } else if ('choisirMedia' === m.type) {
                resultat = await choisirMedia('string' === typeof m.actuel ? m.actuel : null);
            } else {
                throw new Error(`Demande inconnue : ${String(m.type)}.`);
            }
            envoyer({ type: 'reponse', id: m.id, resultat: resultat ?? null });
        } catch (e) {
            envoyer({ type: 'reponse', id: m.id, erreur: e?.message ?? String(e), code: 'VALIDATION' });
        }
    };
    fenetre.addEventListener('message', ecoute);

    return {
        /** Erreurs de la configuration transmises à l'éditeur (`api.editeur.valide`). */
        annoncer: (erreurs) => envoyer({ type: 'erreurs', erreurs }),
        arreter: () => fenetre.removeEventListener('message', ecoute),
    };
}

/**
 * Médiathèque dans une boîte de dialogue (`<dialog>`) : une image par bouton, « Aucune image », « Annuler ».
 * Rend `{ valeur, adresse }`, `{ valeur: '', adresse: '' }` pour aucune image, ou null si l'on ferme sans choisir.
 *
 * @param {HTMLDialogElement} dialogue
 * @param {Array<{valeur: string, titre: string, adresse: string, type: ?string}>} medias
 * @param {?string} actuel
 * @returns {Promise<?{valeur: string, adresse: string}>}
 */
export function choisirDansMediatheque(dialogue, medias, actuel) {
    const liste = dialogue.querySelector('[data-medias]');
    liste.replaceChildren();
    return new Promise((resolve) => {
        let choix = null;
        const bouton = (valeur, titre, adresse, type) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = `btn btn-outline-secondary d-flex flex-column align-items-center gap-1 p-2${valeur === actuel ? ' active' : ''}`;
            b.setAttribute('aria-pressed', valeur === actuel ? 'true' : 'false');
            if (adresse && (null === type || String(type).startsWith('image/'))) {
                const img = document.createElement('img');
                img.src = adresse;
                img.alt = '';
                img.loading = 'lazy';
                img.style.cssText = 'width: 8rem; height: 6rem; object-fit: contain;';
                b.append(img);
            }
            const t = document.createElement('span');
            t.className = 'small text-break';
            t.textContent = titre;
            b.append(t);
            b.addEventListener('click', () => { choix = { valeur, adresse }; dialogue.close(); });
            return b;
        };
        liste.append(bouton('', '— Aucune image —', '', 'aucune'));
        for (const m of medias) liste.append(bouton(m.valeur, m.titre, m.adresse, m.type));
        const fermer = dialogue.querySelector('[data-fermer]');
        const annuler = () => dialogue.close();
        fermer?.addEventListener('click', annuler);
        dialogue.addEventListener('close', () => { fermer?.removeEventListener('click', annuler); resolve(choix); }, { once: true });
        dialogue.showModal();
    });
}
