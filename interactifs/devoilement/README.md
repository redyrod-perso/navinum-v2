# Dévoilement (#177)

Jeu solo de capture de zones, en JavaScript sans framework + Vite, créé à partir du modèle (`bin/nouvel-interactif`).
Le joueur trace des lignes dans le voile ; chaque zone fermée sans rôdeur dévoile un morceau de l'image du niveau.
Il ne parle à Navinum **que par `@navinum/api`** (servie par Navinum, comme le thème et `/config.js`).

```bash
npm ci && npm test && npm run build   # tests de la logique, puis build dans public/interactifs/<id>/ (à committer)
npm run dev                           # Vite ; /build, /theme et /config.js relayés vers le Navinum local
```

- `public/navinum.json` : manifeste (8 niveaux par défaut, configuration, événements, règles et médailles).
- `public/images/` : les huit monuments par défaut (photos libres de Wikimedia Commons, crédits dans chaque niveau
  et dans `data/jeux/devoilement/jeu.yaml`), recadrées en 1600 × 1000.
- `src/logique/` : grille, capture par diffusion, ennemis, mèche, objets, score. **Sans DOM**, testée par `npm test`
  (`tests/logique.test.js`, grilles réduites).
- `src/affichage/` : canvas (plateau), commandes (clavier, flèches tactiles), sons synthétisés (Web Audio).
- `src/main.js` : écrans et liaison avec Navinum (configuration, joueur, mémoire du joueur, événements).

Détails : `docs/projet/interactifs.md` (section « Dévoilement »).
