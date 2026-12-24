/*
 * Formulaire de la scène du portail (#604, templates/admin/scene/_formulaire.html.twig) : ajouter, retirer, monter et
 * descendre un objet, valeurs des curseurs, couleur, et l'aperçu qui suit (scene-apercu.js). Tout le reste est fait par le
 * serveur. Le rang d'un objet dans la page est son rang dans la scène : après chaque changement, les noms des champs sont
 * renumérotés.
 */
import { nomDePlace } from '../portail/chemin/scene.js';
import { preparerApercu } from './scene-apercu.js';

const COULEUR = /^#[0-9a-f]{6}$/i;
/** Attributs où figure le rang d'un objet : `scene[objets][2][image]`, `scene_objets_2_image`. */
const ATTRIBUTS = ['name', 'id', 'for', 'aria-describedby', 'data-erreur-de'];

/** Remplace le rang d'un objet (ou `__name__`, dans le modèle) dans la valeur d'un attribut. */
export const renumeroter = (valeur, rang) => valeur
    .replace(/(\[objets\]\[)(\d+|__name__)(\])/g, `$1${rang}$3`)
    .replace(/(_objets_)(\d+|__name__)(?=_|$)/g, `$1${rang}`);

/** Texte d'un curseur : sa valeur en pourcentage. */
export const enPourcentage = (valeur, facteur) => `${Math.round(Number(valeur) * Number(facteur))} %`;

/**
 * @param {HTMLFormElement} formulaire
 * @param {HTMLElement} blocApercu
 */
export function preparerFormulaire(formulaire, blocApercu) {
    const un = (selecteur, depuis = formulaire) => depuis.querySelector(selecteur);
    const liste = un('[data-objets]');
    const modele = un('[data-modele]');
    const ajouter = un('[data-ajouter]');
    const cadrage = un('[data-cadrage]');
    const imageDuSol = un('[data-sol] input');
    const palette = un('[data-palette]');
    const couleur = un('[name="scene[couleur]"]');
    const max = Number(formulaire.dataset.max);
    const objets = () => [...liste.children];
    const annoncer = (texte) => { un('[data-annonce]').textContent = texte; };
    const modifie = () => { un('[data-modifie]').hidden = false; };
    let apercu = null;
    const viser = (element) => apercu?.viser(objets().indexOf(element.closest('[data-objet]')));

    const montrerCurseur = (curseur) => {
        const sortie = curseur.labels[0].querySelector('output');
        sortie.value = enPourcentage(curseur.value, sortie.dataset.facteur);
        curseur.setAttribute('aria-valuetext', sortie.value);
    };

    /** L'erreur d'un champ qu'on vient de corriger ne vaut plus : le serveur le contrôlera de nouveau. */
    const oublierErreur = (champ) => {
        if (!champ.classList.contains('is-invalid')) return;
        champ.classList.remove('is-invalid');
        champ.removeAttribute('aria-invalid');
        champ.removeAttribute('aria-describedby');
        un(`[data-erreur-de="${champ.id}"]`)?.remove();
    };

    const ranger = () => {
        const tous = objets();
        tous.forEach((objet, rang) => {
            for (const attribut of ATTRIBUTS) {
                for (const element of objet.querySelectorAll(`[${attribut}]`)) {
                    element.setAttribute(attribut, renumeroter(element.getAttribute(attribut), rang));
                }
            }
            const place = nomDePlace(rang, tous.length);
            for (const numero of objet.querySelectorAll('[data-numero]')) numero.textContent = rang + 1;
            un('[data-place]', objet).textContent = place;
            objet.setAttribute('aria-label', `Objet ${rang + 1}, ${place}`);
            for (const [action, verbe] of [['monter', 'Monter'], ['descendre', 'Descendre'], ['oter', 'Retirer']]) {
                un(`[data-${action}]`, objet).setAttribute('aria-label', `${verbe} l'objet ${rang + 1}`);
            }
            un('[data-monter]', objet).disabled = rang === 0;
            un('[data-descendre]', objet).disabled = rang === tous.length - 1;
        });
        un('[data-nombre]').textContent = tous.length;
        ajouter.disabled = tous.length >= max;
        un('[data-complet]').hidden = tous.length < max;
        apercu?.montrer();
    };

    const deplacer = (objet, sens) => {
        const voisin = sens < 0 ? objet.previousElementSibling : objet.nextElementSibling;
        if (!voisin) return;
        if (sens < 0) voisin.before(objet); else voisin.after(objet);
        ranger();
        modifie();
        // Le bouton garde le clavier ; au bout de la liste, il est éteint : l'autre le prend
        const [voulu, autre] = sens < 0 ? ['monter', 'descendre'] : ['descendre', 'monter'];
        (un(`[data-${voulu}]:enabled`, objet) ?? un(`[data-${autre}]:enabled`, objet)).focus({ preventScroll: true });
        objet.scrollIntoView({ block: 'nearest' });
        const rang = objets().indexOf(objet);
        annoncer(`Objet déplacé : ${rang + 1} sur ${objets().length}, ${nomDePlace(rang, objets().length)}.`);
    };

    const retirer = (objet) => {
        const rang = objets().indexOf(objet);
        objet.remove();
        ranger();
        modifie();
        const suivant = objets()[Math.min(rang, objets().length - 1)];
        (suivant ? un('[data-oter]', suivant) : ajouter).focus({ preventScroll: true });
        annoncer(`Objet ${rang + 1} retiré.`);
    };

    ajouter.addEventListener('click', () => {
        if (objets().length >= max) return;
        liste.append(modele.content.cloneNode(true));
        ranger();
        modifie();
        const nouveau = liste.lastElementChild;
        un('input', nouveau).focus({ preventScroll: true });
        nouveau.scrollIntoView({ block: 'center' });
        annoncer(`Objet ${objets().length} ajouté.`);
    });

    formulaire.addEventListener('click', (e) => {
        const objet = e.target.closest('[data-objet]');
        if (e.target.closest('[data-monter]')) deplacer(objet, -1);
        else if (e.target.closest('[data-descendre]')) deplacer(objet, 1);
        else if (e.target.closest('[data-oter]')) retirer(objet);
        else if (e.target.closest('[data-aide]')) document.getElementById('scene-aide-objets').open = true; // le lien y mène
    });

    formulaire.addEventListener('input', (e) => {
        modifie();
        if (e.target.type === 'range') montrerCurseur(e.target);
        if (e.target === palette) {
            couleur.value = palette.value;
            oublierErreur(couleur);
        }
        if (e.target === couleur && COULEUR.test(couleur.value)) palette.value = couleur.value;
        // Une adresse d'image en cours de frappe n'est pas demandée au serveur : elle attend « change »
        if (!e.target.closest('[data-selecteur-image]')) apercu?.montrer();
    });

    // Une image choisie dans la médiathèque n'envoie que « change » (admin/media/_selecteur.html.twig)
    formulaire.addEventListener('change', (e) => {
        modifie();
        oublierErreur(e.target);
        if (e.target.closest('[data-selecteur-image]')) changerImage(e.target);
        apercu?.montrer();
    });

    const changerImage = (champ) => {
        champ.closest('[data-objet]')?.querySelector('[data-avec-fond]')?.remove(); // contrôlé par le serveur à l'enregistrement
        if (champ !== imageDuSol) return;
        for (const [nom, valeur] of [['zoom', 1], ['x', 50], ['y', 50]]) {
            const curseur = un(`[name="scene[sol][${nom}]"]`);
            curseur.value = valeur;
            montrerCurseur(curseur);
        }
        cadrage.hidden = !imageDuSol.value;
    };

    formulaire.addEventListener('focusin', (e) => viser(e.target));

    cadrage.hidden = !imageDuSol.value;
    ranger();
    apercu = blocApercu && preparerApercu(blocApercu, formulaire);
}
