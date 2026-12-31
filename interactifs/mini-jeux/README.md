# Mini-jeux : cœurs partagés (`@navinum/mini-jeux`)

Jeux d'environ une minute, en gros pixels. Ce paquet local (sans build) contient leur **logique et leur affichage** ; il ne connaît
ni Navinum ni le jeu qui l'accueille (sauf `src/page/`, la page d'un mini-jeu joué seul). Un même cœur sert, sans copie, à l'interactif du
mini-jeu (`interactifs/lever-de-rideau`, `interactifs/rayon-de-soleil`)
et à un autre jeu qui en fait une étape.

```js
import { monter } from '@navinum/mini-jeux';
import '@navinum/mini-jeux/cadre.css';
import { leverDeRideau } from '@navinum/mini-jeux/lever-de-rideau';

const jeu = await monter(element, leverDeRideau, {
    reglages,                              // configuration du mini-jeu ; ce qui manque prend sa valeur par défaut
    passerApres: 2,                        // « Passer et continuer » après 2 essais perdus de suite (0, défaut : jamais)
    suite: { texte: 'Continuer la mission' }, // bouton de fin ; `toujours: true` : aussi après un échec
    surFin: ({ gagne, perdus }) => {},     // une partie finit (carte de fin affichée)
    surSuite: () => {}, surPasser: () => {},
    // Étape d'un autre jeu : commence sans carte de départ, sans « Le savais-tu ? » (la page le montre), avec une sortie
    direct: true, anecdote: false, perdus: 1, // `perdus` : essais déjà perdus avant un rechargement
    sortie: { texte: 'Quitter le jeu' }, surSortie: () => {},
    surEtat: (etat) => {},                 // debut, jeu, pause, fin
});
jeu.ouvrirSuite('Léa a réussi !'); // un coéquipier a réussi : le bouton de suite est proposé même après un échec
jeu.pause(); jeu.accueil(); jeu.detruire(); // detruire : écouteurs, boucle et son arrêtés
```

- `element` a une position (`relative`, `absolute` ou `fixed`) et une taille ; le jeu le remplit et suit ses changements. La page
  charge le thème Navinum (`nv-bouton`, variables `--nv-*`). Un seul mini-jeu monté à la fois.
- Les adresses d'images des réglages sont complètes ; une image absente laisse le dessin du jeu.
- `monter()` ne décide d'aucun point : `gagne` vient du navigateur, à l'hôte de savoir ce qu'il en fait.

## Organisation

| Fichier | Rôle |
|---|---|
| `src/commun/cadre.js`, `cadre.css` | Toile, état, son, pause, cartes, « Vitesse douce », taille |
| `src/commun/boucle.js` | Pas de temps fixe (1/60 s) |
| `src/commun/entrees.js` | Doigt qui glisse, flèches, Échap, page quittée |
| `src/commun/sons.js`, `dessin.js`, `voyageur.js`, `essais.js` | Sons en code, images en lettres et éclats, personnage, essais perdus |
| `src/commun/valeurs.js` | Réglages reçus : nombres bornés, textes, adresses |
| `src/page/` | Page Navinum d'un mini-jeu joué seul, `ouvrirLaPage({ jeu, reglages, evenement, champ })` : configuration, joueur, en-tête, écran du musée, borne, XP |
| `outils/dessiner.mjs` | Images du portail dessinées par le jeu (`outils/images.mjs` de chaque interactif) |
| `src/<jeu>/regles.js` | Règles sans écran ni horloge, testées |
| `src/<jeu>/reglages.js`, `dessin.js`, `index.js` | Réglages bornés, affichage, assemblage |

**Ajouter un mini-jeu** : un dossier dont l'`index.js` exporte `{ id, normaliser, textes, charger, creer }`, et son entrée dans
`exports` du `package.json`. `creer()` rend `{ allure, adoucir, avancer, attendre, dessiner, redimensionner, info }`. Exemple :
`src/lever-de-rideau/index.js`. Puis son interactif : copier `interactifs/rayon-de-soleil` (moins de cent lignes à lui, manifeste à part).
Simuler des parties sur les vraies tailles d'écran : un téléphone debout donne 225 × 454 à 250 × 542 pixels du jeu, couché 320 × 180 à 488 × 192.

## Rayon de soleil (#851)

Un miroir renvoie le rayon ; une vitre touchée s'allume et **le reste**, avec ses voisines de côté. Le rayon traverse les vitres allumées. Deux prismes
(à 18 % et 50 %) le partagent en trois. À 92 % (`part`), les dernières vitres s'allument seules. Passé 55 %, le miroir corrige un peu l'angle vers une vitre sombre.

- **Réglages** : `image` (à révéler, sur toutes les fenêtres), `forme` (ogive, plein-cintre, rectangle), `rayons`, `vitesse`, `part`, `consigne`, `anecdote`, `bravo`.
- **Même difficulté sur tous les écrans** : vitesse selon la hauteur à traverser, miroir selon la largeur. Parties simulées : 20 à 120 s, 60 s environ le plus souvent.
- **Écran tourné** : la part allumée est gardée, le rayon repart du miroir sans en perdre un.

**Après un changement** : `npm test` ici, puis `npm run build` dans chaque interactif qui utilise le paquet, et sa version montée.

## Versions

- **0.3.0** (#851) : « Rayon de soleil », page Navinum commune (`/page`), outil d'images commun.
- **0.2.0** (#850) : `direct`, `anecdote`, `perdus`, `sortie`, `ouvrirSuite()`, pour servir d'étape à un autre jeu (WorldTrip).
- **0.1.0** (#746) : cadre commun, « Lever de rideau ».
