# Essai : la cathédrale de Strasbourg vers 1880 (#883)

**Essai jetable, à ne pas fusionner.** Une page à part, avec le vrai monde du jeu (personnage, Lou, caméra, passants, crans de qualité) autour
d'une ville en boîtes grises. Rien n'est ajouté au catalogue des scènes, aux autres villes ni au manifeste.

```bash
python3 textures.py && python3 cathedrale.py && python3 place.py ign.json   # modeles/ (numpy et Pillow)
cd ../.. && npx vite build --config outils/essai-cathedrale/vite.config.mjs # → var/essai-cathedrale, hors Git, à servir tel quel
```

Paramètres : `?vue=ponts|quai|parvis|rue`, `?qualite=`, `?version=proche|moyenne|lointaine`, `?lisse=0` (bords non lissés et 30 images par
seconde au plus, comme le jeu sur téléphone), `?sansvie`, `?reduites=non`.

## Ce qui est essayé

| Idée | Dans l'essai |
|---|---|
| Trois versions | lointaine 918 triangles (au-delà de 480 m), moyenne 5 065 (au-delà de 170 m), proche 9 507 : choisies d'après la distance |
| Flèche et escaliers à jour | volume simple à l'intérieur, plaques découpées devant ; de loin, volume plein et huit piles séparées par le ciel |
| « Harpe » | plaques à 60 cm devant un mur plus sombre |
| Statues | un seul modèle de 45 triangles, répété |
| Textures | `gres.jpg` et `dentelle.png`, 1 024 px, et les réductions de la dentelle (`dentelle-reduites.png`) où chaque case garde sa part de pierre |
| Mise en scène | à 60 m de la tour, la caméra recule, s'élargit et lève les yeux en 3,5 s ; deux coups de cloche ; un geste rend la main |

## Mesures (Chrome, téléphone simulé, cran « basse », processeur ralenti quatre fois)

| | Ponts | Quai | Parvis |
|---|---|---|---|
| Images par seconde, bords lissés | 60 | 60 | 60 |
| Images par seconde, `?lisse=0` (plafond du jeu : 30) | 30 | 30 | 30 |
| Appels, pire de 12 directions | 31 | 32 | 64 |
| Triangles, pire de 12 directions | 55 000 | 59 000 | 101 000 |
| Pixels du monument qui sautent à chaque pas de 3 cm, bords lissés | 0 % | 0,07 % | 0,15 % |
| Les mêmes avec `?lisse=0` | 0,13 % | 0,34 % | 0,38 % |

En marchant de la rue à la façade, le pire relevé est de 87 appels et 128 000 triangles. Poids de la cathédrale : 1,37 Mo (trois versions et
textures). **Ces débits viennent de la carte graphique d'un ordinateur : seul un vrai téléphone peut valider la fluidité.**

- Le scintillement vient surtout des bords, pas des textures : les réductions soignées n'ont presque rien changé (0,33 % au lieu de 0,35 %
  sur le parvis), le lissage par la carte (MSAA) le divise par deux à dix. Le jeu ne l'active pas sur téléphone (`creerMonde`, `!mobile`).
- Rien de plus fin que 36 cm en volume sur la façade : en dessous, les colonnettes se cassent en pointillés en « basse ».

## Dimensions et sources

| Fait | Source | Sûreté |
|---|---|---|
| Plan, contreforts, axe (28,95°), nef, transept, chevet | IGN, BD TOPO (Licence Ouverte Etalab 2.0) | mesuré |
| Plateforme 66 m, tour et escaliers 98 à 103 m, nef 42 m au faîte, transept 31 à 35 m | IGN, LiDAR HD (hauteurs au-dessus du parvis, 143,7 m) | mesuré, à 1 m près |
| Flèche, 142 m | ticket #800 | deux sources |
| Hauteurs des étages, rose, galeries, baies, profil de la flèche | photographie ancienne « Münster von Strassburg, Gesammtansicht » (Gallica et Wikimedia Commons, btv1b10219218c), mise à l'échelle sur 66 et 142 m | relevé sur l'image, à 50 cm près |
| Tour de croisée neuve de 1879, toit de cuivre | ticket #800 | forme et hauteur (60 m) plausibles |
| Teinte du grès, « rose ancien » (`ROSE` dans `textures.py`) | choisie par le porteur le 02/01/2027 parmi quatre | plausible |
| Dessin des réseaux, statues, couleurs du vitrail, teinte du cuivre | | plausible |
| Ville | bâtiments d'aujourd'hui, sol plat, aucune retouche vers 1880 | décor d'échelle |
