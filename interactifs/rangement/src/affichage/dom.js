/*
 * Petit outil de rendu, sans framework : du DOM, jamais de HTML construit à partir de textes (joueurs, configuration).
 */

/** Crée un élément : `el('button', { class: 'nv-bouton', onclick: f }, 'Valider')`. */
export function el(balise, attributs = {}, ...enfants) {
    const noeud = document.createElement(balise);
    for (const [nom, valeur] of Object.entries(attributs)) {
        if (nom.startsWith('on')) noeud.addEventListener(nom.slice(2), valeur);
        else if (valeur === true) noeud.setAttribute(nom, '');
        else if (valeur !== false && valeur != null) noeud.setAttribute(nom, valeur);
    }
    for (const enfant of enfants.flat()) {
        if (enfant != null && enfant !== false) noeud.append(enfant instanceof Node ? enfant : document.createTextNode(String(enfant)));
    }
    return noeud;
}

/** Clé d'un champ à conserver d'un rendu à l'autre : `data-cle` s'il y en a une, sinon son nom. */
const cleDe = (champ) => champ.dataset.cle || champ.name;

/**
 * Remplace le contenu du conteneur en gardant ce que le joueur était en train de faire : texte saisi et focus.
 * Indispensable en multijoueur, où l'écran se redessine quand un AUTRE joueur marque : sans cela, la réponse en cours
 * de saisie serait effacée. Un champ qui change de sens (question suivante) prend une autre `data-cle` et repart vide.
 */
export function remplacer(conteneur, ...enfants) {
    const actif = conteneur.contains(document.activeElement) ? document.activeElement : null;
    const cleActive = actif && (actif.dataset?.cle || actif.name) ? cleDe(actif) : null;
    const saisies = new Map();
    conteneur.querySelectorAll('input[name], textarea[name]').forEach((champ) => saisies.set(cleDe(champ), champ.value));

    conteneur.replaceChildren(...enfants.flat().filter((e) => e != null && e !== false));

    conteneur.querySelectorAll('input[name], textarea[name]').forEach((champ) => {
        const avant = saisies.get(cleDe(champ));
        if (avant !== undefined && champ.value === '') champ.value = avant;
        if (cleActive !== null && cleDe(champ) === cleActive) champ.focus();
    });
}

/**
 * Annonce un texte aux lecteurs d'écran, sans relire tout l'écran : `accessibilite.annoncer()` de la librairie (#454),
 * qui écrit dans la zone `aria-live` de index.html (`#annonce`) ou, quand un `<dialog>` modal est ouvert (le reste de
 * la page est alors inerte), dans une zone du panneau. La dernière annonce l'emporte ; le même texte répété est relu.
 */
export function annoncer(texte) {
    globalThis.NavinumAPI?.accessibilite?.annoncer(texte);
}

/**
 * Nœud SVG d'un dessin embarqué (`affichage/dessins.js`, constantes du jeu). Jamais un texte venu de la configuration
 * ou d'un joueur : ceux-là passent par `el()`.
 */
export function svg(dessin) {
    const modele = document.createElement('template');
    modele.innerHTML = dessin;
    return modele.content.firstElementChild;
}
