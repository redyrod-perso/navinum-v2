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
    const { envoyer, arreter } = repondreALaPage({
        iframe,
        origine,
        fenetre,
        protocole: PROTOCOLE,
        demandes: {
            lire: () => lire(),
            proposer: ({ config }) => {
                if (null === config || 'object' !== typeof config || Array.isArray(config)) {
                    throw new Error('La configuration proposée doit être un objet.');
                }
                return proposer(config);
            },
            choisirMedia: ({ actuel }) => choisirMedia('string' === typeof actuel ? actuel : null),
        },
    });

    return {
        /** Erreurs de la configuration transmises à l'éditeur (`api.editeur.valide`). */
        annoncer: (erreurs) => envoyer({ type: 'erreurs', erreurs }),
        arreter,
    };
}

/**
 * Dialogue de l'admin avec une page du jeu ouverte dans un iframe : éditeur (#411) et aperçu (apercu.js, #580). Une
 * demande n'est traitée que si elle vient de cette origine ET de cette fenêtre, avec la marque du protocole ; tout ce qui
 * part ne va que vers cette origine (jamais « * »).
 *
 * @param {Object} options
 * @param {HTMLIFrameElement} options.iframe
 * @param {string} options.origine - Origine attendue de la page (sous-domaine des interactifs)
 * @param {string} options.protocole - Marque des messages
 * @param {Object<string, function(Object): *>} options.demandes - Type de demande → réponse (ou promesse)
 * @param {Window} [options.fenetre] - Fenêtre de l'admin (tests)
 * @returns {{envoyer: function(Object): void, arreter: function(): void}}
 */
export function repondreALaPage({ iframe, origine, protocole, demandes, fenetre = window }) {
    const envoyer = (message) => iframe.contentWindow?.postMessage({ protocole, ...message }, origine);
    const ecoute = async (event) => {
        if (event.origin !== origine || !iframe.contentWindow || event.source !== iframe.contentWindow) return;
        const m = event.data;
        if (!m || protocole !== m.protocole || !Number.isInteger(m.id)) return;
        try {
            if (!Object.hasOwn(demandes, m.type)) throw new Error(`Demande inconnue : ${String(m.type)}.`);
            envoyer({ type: 'reponse', id: m.id, resultat: (await demandes[m.type](m)) ?? null });
        } catch (e) {
            envoyer({ type: 'reponse', id: m.id, erreur: e?.message ?? String(e), code: 'VALIDATION' });
        }
    };
    fenetre.addEventListener('message', ecoute);

    return { envoyer, arreter: () => fenetre.removeEventListener('message', ecoute) };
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
