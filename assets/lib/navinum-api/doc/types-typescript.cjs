/**
 * Plugin JSDoc : traduit les quelques écritures de types à la TypeScript de nos commentaires (comprises par les
 * éditeurs) vers la syntaxe que JSDoc sait lire, sans toucher aux sources :
 *   {a?: T}                   → {a: T=}          (champ facultatif)
 *   import('../x.js').Classe  → Classe
 *   function(A|B): void       → function((A|B)): void
 */
exports.handlers = {
    jsdocCommentFound(e) {
        e.comment = e.comment
            .replace(/import\('[^']+'\)\./g, '')
            .replace(/function\(([^()]*\|[^()]*)\)/g, 'function(($1))')
            .replace(/(\w+)\?:\s*([^,}]+)/g, '$1: $2=');
    },
};
