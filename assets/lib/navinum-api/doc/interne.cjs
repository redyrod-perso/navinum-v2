/**
 * Plugin JSDoc : balise `@interne`. Une méthode ainsi marquée sert au portail ou au fonctionnement de Navinum, pas
 * aux développeurs d'interactifs : elle reste documentée dans le code mais n'apparaît pas dans la référence publique
 * (public/docs/librairie). Voir docs/projet/librairie-js.md.
 */
exports.defineTags = (dictionary) => {
    dictionary.defineTag('interne', {
        onTagged(doclet) {
            doclet.ignore = true;
        },
    });
};
