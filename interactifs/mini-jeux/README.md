# Mini-jeux : cœurs partagés (`@navinum/mini-jeux`)

Jeux d'environ une minute, en gros pixels. Ce paquet local (sans build) contient leur **logique et leur affichage** ; il ne connaît
ni Navinum ni le jeu qui l'accueille (sauf `src/page/`, la page d'un mini-jeu joué seul). Un même cœur sert, sans copie, à l'interactif du
mini-jeu (`interactifs/lever-de-rideau`, `interactifs/rayon-de-soleil`, `interactifs/tour-du-sonneur`, `interactifs/cartons-perces`,
`interactifs/rouages`)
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
    surRate: ({ perdus }) => {},           // jeu `sansEchec` : un essai raté, la partie continue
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
| `src/commun/entrees.js` | Doigt qui glisse, flèches, saut, cases touchées (`appuis`), Échap, page quittée |
| `src/commun/commandes.js` | Boutons à l'écran (gauche, droite, saut) d'un jeu où l'on marche et saute |
| `src/commun/sons.js`, `dessin.js`, `voyageur.js`, `essais.js` | Sons en code, images en lettres et éclats, personnage, essais perdus |
| `src/commun/valeurs.js` | Réglages reçus : nombres bornés, textes, adresses |
| `src/page/` | Page Navinum d'un mini-jeu joué seul, `ouvrirLaPage({ jeu, reglages, evenement, champ })` : configuration, joueur, en-tête, écran du musée, borne, XP |
| `outils/dessiner.mjs` | Images du portail dessinées par le jeu (`outils/images.mjs` de chaque interactif) |
| `src/<jeu>/regles.js` | Règles sans écran ni horloge, testées |
| `src/<jeu>/reglages.js`, `dessin.js`, `index.js` | Réglages bornés, affichage, assemblage |

**Ajouter un mini-jeu** : un dossier dont l'`index.js` exporte `{ id, normaliser, textes, charger, creer }`, et son entrée dans
`exports` du `package.json`. `creer()` rend `{ allure, adoucir, avancer, attendre, dessiner, redimensionner, info }`. Exemple :
`src/lever-de-rideau/index.js`. Pour des boutons à l'écran au lieu du doigt qui glisse : `commandes: creerCommandes` (exemple :
`src/tour-du-sonneur/index.js`) ; `avancer(dt, entrees)` reçoit alors `entrees.saut`, vrai un seul pas par appui. Pour des cases à toucher : `appuis: true` (exemple : `src/cartons-perces/index.js`) ; `entrees.appuis`
est la liste des appuis depuis le pas d'avant, doigt (`{ x, y }`, pixels du jeu) ou clavier (`numero`, `cote`, `choisir`, `valider`). `taille.haut` (place prise
par la ligne d'état) et `taille.doigt` (44 px de l'écran) sont en pixels du jeu, pour placer ce qui se touche. En plus d'`appuis` : `glisser: true` suit le doigt posé (`{ bouge }`, puis `{ lache }`, null si le geste est
interrompu) ; `clavier: true` laisse la partie lire ses touches (`touche(évènement)` → un appui, ou null si la touche est pour la page). Jeu où l'on ne perd jamais : `sansEchec: true`, et
`creer()` appelle `rater()` à chaque essai raté ; il n'y a pas de carte de fin perdue, « Passer » apparaît dans la ligne du haut après `passerApres` essais. Exemple des trois : `src/rouages/index.js`. Puis son interactif : copier `interactifs/rayon-de-soleil` (moins de cent lignes à lui, manifeste à part).
Son manifeste déclare l'événement de réussite dans `x-navinum.finDePartie` et `partie.terminee` (partie perdue, envoyé par la page) : sans cela, le
portail garderait le jeu « En cours » (#855).
Simuler des parties sur les vraies tailles d'écran : un téléphone debout donne 225 × 454 à 250 × 542 pixels du jeu, couché 320 × 180 à 488 × 192.

## Rayon de soleil (#851)

Un miroir renvoie le rayon ; une vitre touchée s'allume et **le reste**, avec ses voisines de côté. Le rayon traverse les vitres allumées. Deux prismes
(à 18 % et 50 %) le partagent en trois. À 92 % (`part`), les dernières vitres s'allument seules. Passé 55 %, le miroir corrige un peu l'angle vers une vitre sombre.

- **Réglages** : `image` (à révéler, sur toutes les fenêtres), `forme` (ogive, plein-cintre, rectangle), `rayons`, `vitesse`, `part`, `consigne`, `anecdote`, `bravo`.
- **Même difficulté sur tous les écrans** : vitesse selon la hauteur à traverser, miroir selon la largeur. Parties simulées : 20 à 120 s, 60 s environ le plus souvent.
- **Écran tourné** : la part allumée est gardée, le rayon repart du miroir sans en perdre un.

## La tour du sonneur (#644)

Une tour carrée, dépliée en un tour de 440 pixels ; le joueur reste au centre et la tour pivote d'un quart de tour à chaque angle. Un étage part d'un palier
qui fait le tour et finit sous le suivant : une chute ramène au pire à ce palier. Seule la nuit fait perdre ; le soleil qui descend est le chronomètre.

- **Réglages** : `etages` (1 à 4 : `decor`, `nom`, `annonce`, `pigeons` et `gouttes` de 0 à 3, `planches` qui cèdent), `duree` (secondes de jour **par étage**),
  `consigne`, `anecdote`, `bravo`, `reussite`. Deux décors, chacun avec son chemin : `chantier`, `fabrique` ; repris plus haut, le chemin tourne d'un mur.
- **Ajouter un décor** : son chemin dans `parcours.js`, ses fenêtres dans `decor.js`, ses gouttes dans `dessin.js`. Les tests le font grimper seuls.
- **Commandes** : trois boutons sur un écran tactile (toute la moitié de l'écran répond), flèches et espace au clavier. Un saut demandé juste avant de
  toucher le sol, ou juste après le bord, compte quand même.
- **Vitesse douce** : temps ralenti, journée 1,8 fois plus longue, planches plus larges et plus solides, gouttes plus rares, aucun pigeon.
- **Mouvements réduits** : la tour change de face d'un coup, sans tourner ; ni clignotement, ni tremblement, ni nuage qui bouge.
- **Parties simulées** : 25 s sans une hésitation, 40 à 60 s en hésitant, pour 96 s de jour.
- **Un pigeon laisse toujours un coin libre** après une planche qui cède : sinon on y est renversé à chaque passage, sans pouvoir attendre plus bas.

## Cartons percés (#867)

Douze cartons de cinq cases. La ligne à faire est au-dessus des cases, colonne par colonne ; le métier bat « bis, tan, claque », la navette passe et la ligne est
tissée telle que le joueur l'a percée, en miroir sur dix fils. Une erreur laisse un fil de travers, sans arrêter le jeu. Réussi à 80 % de cases justes (`part`).

- **Réglages** : `motif` (6 à 14 lignes de cinq `0` ou `1`, moitié gauche du dessin, du bord vers le milieu), `oeilLigne` et `oeilCase` (case qui cligne à la
  réussite, 0 : aucune), `imageFin` et `imageFinClin` (voir ci-dessous), `soie`, `fond` (#rrggbb), `rythme`, `part`, `consigne`, `anecdote`, `bravo`, `rate`.
- **Image de fin** : à la réussite, la navette repasse une fois de haut en bas (1,6 s) et une image plus fine remplace les grandes cases, puis cligne deux fois. Ce sont `imageFin`
  et `imageFinClin` (facultatives, 80 × 96 pixels conseillés) ; sans elles, le lion fin du jeu (`lion.js`) si le motif est le sien, sinon le motif seul, dont une case cligne.
  Mouvements réduits : l'image finale tout de suite.
- **Temps** : 5,7 s pour la première ligne, 3,9 s pour la dernière ; rien ne bat avant le premier geste. Une partie laissée au métier dure 68 s, 15 s au plus vite avec « Tisser ».
- **Vitesse douce** : le métier attend que le joueur lance la navette.
- **Jamais la couleur seule** : case à percer, un losange ; case percée, un trou et un losange ; erreur, un trait en travers.
- **Mouvements réduits** : ni carton qui défile, ni navette qui glisse, ni secousse ; les temps s'allument d'un coup.
- **Ne rien percer, ou tout percer, ne réussit pas** : 40 % et 60 % de cases justes avec le lion. À vérifier pour un autre motif : garder à peu près autant de 1 que de 0.
- **Place** (`plan.js`, testée sur quatorze écrans) : debout, modèle, étoffe puis carton ; couché, le carton à droite, sous le pouce.

## Rouages (#892)

Poser des roues à dents pour que le mouvement aille du moteur à ce qui doit s'animer, dans le bon sens. Ni échec, ni chronomètre.

- **Règles** (`regles.js`) : des axes, des roues de rayon 3, 4 ou 5, un moteur, un but. Deux roues se touchent si la distance entre leurs axes est la somme des rayons ; le mouvement va
  de proche en proche, chaque contact change le sens, une boucle qui demande deux sens à une roue bloque tout. Une roue trop grande est refusée.
- **Mécanismes** (`plan.js`) : une roue parmi deux, deux parmi trois, trois parmi cinq. Au troisième, deux chemins arrivent au but, un seul dans le bon sens ; ils sont trop
  proches pour être remplis ensemble. Le test essaie **toutes** les poses : une solution et une seule pour chacun, sans roue inutile à côté.
- **Réglages** : `arrivee` (`coq`, `cloche`), `combien` (1 à 3), `noms`, `petite`, `moyenne`, `grande` (#rrggbb), `consigne`, `envers`, `bravo`, `fin`, `anecdote` ; par le code seulement,
  `mecanismes` (même forme que `plan.js`, gardés seulement s'ils ont une solution). **Ajouter ce qui s'anime** : `ARRIVEES`, un dessin dans `images.js`, `dessinerSujet()`.
- **Temps** : 15 s au plus court (toutes les roues posées d'un coup), donc jamais sous la durée minimale d'une étape de WorldTrip. Avec `combien` à 1 ou 2, c'est plus court.
- **Vitesse douce** : les roues partent deux fois plus lentement, chacune montre son sens. **Mouvements réduits** : aucune rotation, un trait avance et des flèches disent le sens.
- **Jamais la couleur seule** : 3, 4 ou 5 bras ; une flèche pour chaque sens ; une croix là où le mouvement s'arrête. Rien ne demande le son.
- **Les dents s'emboîtent** : angle de chaque roue calé sur celle qui l'entraîne, et un nombre entier de dents passe entre deux départs (`DENTS_PAR_PAS`).
- **Place** (`atelier.js`, testée sur seize écrans, de 225 à 1 920 px de large) : debout, le plateau puis les roues ; couché, les roues à droite.

**Après un changement** : `npm test` ici, puis `npm run build` dans chaque interactif qui utilise le paquet, et sa version montée.

## Versions

- **0.7.0** (#892) : « Rouages », jeu sans échec (`sansEchec`, `rater()`, `surRate`, « Passer » en pleine partie), doigt qui glisse avec `appuis` (`glisser`), touches lues par le jeu (`clavier`).
- **0.6.0** (#867) : « Cartons percés », image fine à la réussite (`imageFin`, `imageFinClin`, lion du jeu).
- **0.5.0** (#867) : « Cartons percés », cases à toucher (`appuis`), `taille.haut` et `taille.doigt`.
- **0.4.0** (#644) : « La tour du sonneur », boutons à l'écran, saut au clavier ; une touche encore tenue ne valide plus la carte qui s'ouvre ;
  « Pause » répond même si l'autre pouce joue encore.
- **0.3.0** (#851) : « Rayon de soleil », page Navinum commune (`/page`), outil d'images commun.
- **0.2.0** (#850) : `direct`, `anecdote`, `perdus`, `sortie`, `ouvrirSuite()`, pour servir d'étape à un autre jeu (WorldTrip).
- **0.1.0** (#746) : cadre commun, « Lever de rideau ».
