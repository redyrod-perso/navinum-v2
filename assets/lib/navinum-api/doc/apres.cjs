/*
 * Après JSDoc : rend la documentation autonome et reproductible (elle est commitée et vérifiée par la CI).
 * - retire les polices du modèle (≈ 1 Mo) et leurs @font-face : on utilise celles du thème Navinum ;
 * - traduit les titres du sommaire.
 */
const fs = require('fs');
const path = require('path');

const dossier = path.resolve(__dirname, '../../../../public/docs/librairie');
fs.rmSync(path.join(dossier, 'fonts'), { recursive: true, force: true });

const css = path.join(dossier, 'styles/jsdoc-default.css');
fs.writeFileSync(css, fs.readFileSync(css, 'utf8').replace(/@font-face\s*\{[^}]*\}\s*/g, ''));

const sommaire = [
    ['<h2><a href="index.html">Home</a></h2>', '<h2><a href="index.html">Accueil</a></h2>'],
    ['<h3>Namespaces</h3>', '<h3>Espaces de noms</h3>'],
    ['<h3>Global</h3>', '<h3>Fonctions et types globaux</h3>'],
];
for (const fichier of fs.readdirSync(dossier).filter((f) => f.endsWith('.html'))) {
    const chemin = path.join(dossier, fichier);
    let html = fs.readFileSync(chemin, 'utf8');
    for (const [avant, apres] of sommaire) html = html.split(avant).join(apres);
    fs.writeFileSync(chemin, html);
}
console.log(`Documentation générée dans ${path.relative(process.cwd(), dossier)}`);
