/*
 * Aperçu du jeu à côté du formulaire de configuration (#580) : page livrée par l'interactif (`x-navinum.apercu.page`),
 * ouverte dans un iframe sur le sous-domaine des interactifs. Elle reçoit la configuration non enregistrée, comme le jeu
 * la recevrait, et peut reporter un réglage dans le formulaire (un repère posé en cliquant). Côté jeu : `api.apercu` de la
 * librairie @navinum/api (assets/lib/navinum-api/src/modules/apercu/Apercu.js), même protocole.
 *
 * Origine et fenêtre vérifiées par editeur.js (`repondreALaPage`). Rien n'est enregistré ici : le serveur valide tout à
 * « Enregistrer ». Testé dans assets/lib/navinum-api/tests/apercu-admin.test.cjs.
 */
import { repondreALaPage } from './editeur.js';
import { estObjet, estSecret, resoudre, surEnfants } from './schema.js';

/** Marque des messages, identique à `PROTOCOLE` de la librairie (vérifié par ses tests). */
export const PROTOCOLE = 'navinum-apercu';

/** Dimensions de l'écran simulé, en pixels : celles de la recette (docs/projet/kit-developpeur.md, « Smartphones »). */
export const FORMATS = { portrait: [375, 812], paysage: [812, 375], ordinateur: [1280, 720] };

/** Sans réponse de la page au bout de ce délai (ms), l'admin le dit. */
const DELAI = 10000;
/** Un seul envoi pour des modifications rapprochées (ms). */
const REGROUPER = 100;
/** Pause dans la frappe d'un texte avant de le montrer (ms). */
const FRAPPE = 300;
/** Bas du panneau en plein écran (px). */
const MARGE = 20;

/**
 * La configuration telle que le jeu la recevrait (`MediasConfiguration::publique()` côté serveur) : sans les secrets, où
 * qu'ils soient déclarés (schema.js : `$ref`, clés libres, listes par rang ; dans une liste, `null` à leur place), images
 * (`x-navinum.media`, posé par `MediasConfiguration::schemaEditeur()`) en adresse absolue.
 *
 * @param {Object} schema - Schéma du formulaire
 * @param {*} valeur
 * @param {{adresses: Object<string, string>, dossier: ?string}} images - Valeur → adresse ; dossier du jeu, pour une image livrée
 * @param {Object} [racine] - Schéma complet, où mènent les `$ref`
 */
export function pourLeJeu(schema, valeur, images, racine = schema) {
    const noeud = resoudre(racine, schema);
    if (estSecret(noeud)) return null;
    if (true === noeud['x-navinum']?.media) return adresseImage(valeur, images);
    const secrets = new Set();
    const copie = surEnfants(noeud, valeur, (cle, sous) => {
        if (estSecret(resoudre(racine, sous))) secrets.add(cle);
        return pourLeJeu(sous ?? {}, valeur[cle], images, racine);
    });
    return estObjet(copie) ? Object.fromEntries(Object.entries(copie).filter(([cle]) => !secrets.has(cle))) : copie;
}

function adresseImage(valeur, { adresses, dossier }) {
    if ('string' !== typeof valeur || '' === valeur) return valeur;
    if (Object.hasOwn(adresses, valeur)) return adresses[valeur];
    return dossier && !/^([a-z][a-z0-9+.-]*:|[/\\])/i.test(valeur) ? new URL(valeur, dossier).href : valeur;
}

/** `root.ecrans.2.titre` (json-editor) → `ecrans.2.titre` ; null pour la racine ou hors du formulaire. */
export const champDe = (chemin) => (/^root\../.test(chemin ?? '') ? chemin.slice(5) : null);

/** Échelle qui fait tenir l'écran simulé dans la place disponible, sans l'agrandir. */
export const echelle = ([l, h], largeur, hauteur) => Math.max(0.1, Math.min(1, largeur / l, hauteur / h));

/**
 * Branche le panneau d'aperçu (`[data-apercu]` du formulaire).
 *
 * @param {Object} options
 * @param {HTMLElement} options.form
 * @param {HTMLElement} options.panneau - `[data-apercu]` : formats, iframe, messages
 * @param {{origine: string, onglets: string[]}} options.donnees
 * @param {function(): {config: Object, medias: Object, erreurs: string[]}} options.lire - Configuration non enregistrée
 * @param {function(string, *): {erreurs: string[]}} options.changer - Reporte une valeur dans le formulaire
 * @param {HTMLElement[]} [options.bascules] - Boutons `[data-apercu-bascule]`, un par onglet ; par défaut ceux du formulaire
 * @param {boolean} [options.ouvert] - Ouvert d'avance dans le premier onglet ; par défaut, si l'écran est large
 * @param {function(Element): ?string} [options.champVise] - Champ (`ecrans.2.titre`) où se trouve un élément du formulaire
 * @returns {{onglet: function(string): void, actualiser: function(): void, viser: function(?string): void}} à appeler quand un onglet
 *     s'ouvre, quand la configuration change, et quand une page de réglages montre ce champ
 */
export function monterApercu({
    form, panneau, donnees, lire, changer, bascules = [...form.querySelectorAll('[data-apercu-bascule]')],
    ouvert = window.matchMedia('(min-width: 1200px)').matches, champVise = (e) => champDe(e.closest('[data-schemapath]')?.dataset.schemapath),
}) {
    const iframe = panneau.querySelector('iframe');
    const place = panneau.querySelector('[data-apercu-place]');
    const cadre = panneau.querySelector('[data-apercu-cadre]');
    const message = panneau.querySelector('[data-apercu-message]');
    const aide = panneau.querySelector('[data-apercu-aide]');
    const colonnes = panneau.parentElement;
    const formats = [...panneau.querySelectorAll('[data-format]')];
    const pleinEcran = panneau.querySelector('[data-apercu-plein-ecran]');
    // Ouvert d'avance dans le premier onglet déclaré, si la place le permet ; sur demande dans les autres
    const ouverts = new Set(ouvert ? donnees.onglets.slice(0, 1) : []);
    let onglet = null;
    let format = 'portrait';
    let champ = null;
    let pret = false;
    let envoi = null;
    let attente = null;

    const dire = (texte) => {
        message.textContent = texte;
        message.hidden = '' === texte;
    };
    const etat = () => {
        const { config, medias, erreurs } = lire();
        dire(erreurs.length ? `Réglages à corriger, l’aperçu peut être incomplet : ${erreurs.slice(0, 3).join(' ')}${erreurs.length > 3 ? ` Et ${erreurs.length - 3} de plus.` : ''}` : '');
        return { config, medias, champ, format, erreurs };
    };
    const lien = repondreALaPage({
        iframe,
        origine: donnees.origine,
        protocole: PROTOCOLE,
        demandes: {
            lire: () => {
                clearTimeout(attente);
                pret = true;
                return etat();
            },
            changer: ({ champ: cible, valeur }) => changer(String(cible), valeur),
            aide: ({ texte }) => { aide.textContent = 'string' === typeof texte ? texte.slice(0, 300) : ''; },
        },
    });
    const visible = () => ouverts.has(onglet);
    const actualiser = () => {
        if (!pret || !visible() || null !== envoi) return;
        envoi = setTimeout(() => {
            envoi = null;
            if (visible()) lien.envoyer({ type: 'etat', etat: etat() });
        }, REGROUPER);
    };

    const dimensionner = () => {
        const [l, h] = FORMATS[format];
        const plein = document.fullscreenElement === panneau;
        // Titre, boutons et messages, au-dessus et au-dessous : en plein écran, le panneau a toujours la hauteur de l'écran
        const [tout, ici, dernier] = [panneau, place, panneau.lastElementChild].map((n) => n.getBoundingClientRect());
        const autour = (ici.top - tout.top) + (dernier.bottom - ici.bottom) + MARGE;
        const k = echelle([l, h], place.clientWidth, plein ? window.innerHeight - autour : window.innerHeight * 0.75);
        iframe.style.cssText = `width: ${l}px; height: ${h}px; transform: scale(${k}); transform-origin: 0 0; border: 0; display: block;`;
        cadre.style.cssText = `width: ${Math.round(l * k)}px; height: ${Math.round(h * k)}px; overflow: hidden; margin-inline: auto;`;
    };
    const montrer = () => {
        const declare = donnees.onglets.includes(onglet);
        panneau.hidden = !declare || !visible();
        colonnes.classList.toggle('nv-avec-apercu', !panneau.hidden);
        for (const b of bascules) {
            const montre = ouverts.has(b.dataset.apercuBascule);
            b.setAttribute('aria-expanded', montre ? 'true' : 'false');
            b.querySelector('[data-libelle]').textContent = montre ? 'Masquer l’aperçu' : 'Afficher l’aperçu';
        }
        if (panneau.hidden) return;
        dimensionner();
        if (iframe.getAttribute('src')) {
            actualiser();
            return;
        }
        dire('Chargement de l’aperçu…');
        attente = setTimeout(() => dire('L’aperçu du jeu ne répond pas. Rechargez la page ; si cela continue, reconstruisez et réimportez l’interactif.'), DELAI);
        iframe.setAttribute('src', iframe.dataset.src);
    };

    for (const b of bascules) {
        b.addEventListener('click', () => {
            const id = b.dataset.apercuBascule;
            if (!ouverts.delete(id)) ouverts.add(id);
            montrer();
        });
    }
    for (const b of formats) {
        b.addEventListener('click', () => {
            format = b.dataset.format;
            for (const autre of formats) {
                autre.classList.toggle('active', autre === b);
                autre.setAttribute('aria-pressed', autre === b ? 'true' : 'false');
            }
            dimensionner();
            actualiser();
        });
    }
    if (panneau.requestFullscreen) {
        pleinEcran.hidden = false;
        pleinEcran.addEventListener('click', () => (document.fullscreenElement ? document.exitFullscreen() : panneau.requestFullscreen()).catch(() => {}));
        document.addEventListener('fullscreenchange', () => {
            pleinEcran.querySelector('[data-libelle]').textContent = document.fullscreenElement === panneau ? 'Quitter le plein écran' : 'Plein écran';
            dimensionner();
        });
    }
    window.addEventListener('resize', dimensionner);

    // Champ en cours : l'aperçu montre l'écran qui le contient (« click » : Safari ne donne pas le focus aux boutons)
    const suivreChamp = (e) => viser(e.target instanceof Element ? champVise(e.target) : null);
    const viser = (chemin) => {
        if (null === chemin || chemin === champ) return;
        champ = chemin;
        actualiser();
    };
    // json-editor ne lit un champ de texte qu'à sa sortie (« change ») : pendant la frappe, l'aperçu le lui demande. Pas pour un
    // nombre (borné aussitôt), ni pour un texte mis en forme (texte.js écrit déjà la valeur)
    let frappe = null;
    form.addEventListener('input', (e) => {
        if (!visible() || !e.isTrusted || !e.target.matches('[data-schemapath] input[type="text"], [data-schemapath] textarea')) return;
        clearTimeout(frappe);
        frappe = setTimeout(() => e.target.dispatchEvent(new Event('change', { bubbles: true })), FRAPPE);
    });
    form.addEventListener('focusin', suivreChamp);
    form.addEventListener('click', suivreChamp);

    return {
        onglet: (id) => {
            onglet = id;
            montrer();
        },
        actualiser,
        viser,
    };
}
