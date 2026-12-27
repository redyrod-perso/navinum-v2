/*
 * Fiche du portail d'une étape (#705, templates/admin/parcours/fiche.html.twig) : l'aperçu suit la saisie (le formulaire est envoyé dans son
 * cadre, le serveur le dessine sans rien enregistrer), son format change, et « Reprendre » vide un champ pour retrouver le texte du jeu.
 */
/** Attente après la dernière frappe avant de redessiner, en ms. */
const ATTENTE = 600;

/** @param {number} place @param {number} largeur - Échelle d'un écran dans la place disponible : jamais agrandi. */
export const echelle = (place, largeur) => Math.min(1, place / largeur);

/**
 * @param {HTMLFormElement} formulaire
 * @param {HTMLElement} apercu
 */
export function preparerFiche(formulaire, apercu) {
    const cadre = apercu.querySelector('.fiche-cadre');
    const page = cadre.querySelector('iframe');
    const actualiser = formulaire.querySelector('[data-actualiser]');
    const formats = [...apercu.querySelectorAll('[data-format]')];
    let attente;
    let defile = 0;

    const mesurer = () => {
        const [largeur, hauteur] = formats.find((bouton) => bouton.classList.contains('active')).dataset.format.split('x').map(Number);
        const e = echelle(apercu.clientWidth, largeur);
        page.style.width = `${largeur}px`;
        page.style.height = `${hauteur}px`;
        cadre.style.setProperty('--echelle', e);
        cadre.style.width = `${largeur * e}px`;
        cadre.style.height = `${hauteur * e}px`;
    };
    formats.forEach((bouton) => bouton.addEventListener('click', () => {
        formats.forEach((autre) => {
            autre.classList.toggle('active', autre === bouton);
            autre.setAttribute('aria-pressed', String(autre === bouton));
        });
        mesurer();
    }));
    window.addEventListener('resize', mesurer);
    mesurer();

    // On reste au même endroit de la fiche quand elle est redessinée
    const contenu = () => page.contentDocument?.querySelector('.portail-presentation-defile');
    page.addEventListener('load', () => { if (contenu()) contenu().scrollTop = defile; });
    const suivre = () => {
        clearTimeout(attente);
        attente = setTimeout(() => {
            defile = contenu()?.scrollTop ?? 0;
            formulaire.requestSubmit(actualiser);
        }, ATTENTE);
    };
    actualiser.hidden = true;
    formulaire.addEventListener('submit', ({ submitter }) => { if (submitter !== actualiser) clearTimeout(attente); });
    const change = ({ target }) => {
        const reprendre = target.closest('[data-champ]')?.querySelector('[data-reprendre]');
        if (reprendre) reprendre.hidden = !target.value;
        suivre();
    };
    formulaire.addEventListener('input', change);
    formulaire.addEventListener('change', change); // image choisie dans la médiathèque
    formulaire.addEventListener('click', ({ target }) => {
        const bouton = target.closest('[data-reprendre]');
        if (!bouton) return;
        const champ = bouton.closest('[data-champ]').querySelector('input, textarea');
        champ.value = '';
        champ.focus();
        champ.dispatchEvent(new Event('input', { bubbles: true }));
    });
}
