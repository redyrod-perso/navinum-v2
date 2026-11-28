# Interactif « 7 différences » (#100)

Jeu multijoueur React + Vite. Comme tout interactif, il ne parle à Navinum **que par `@navinum/api`** (chargée par
Navinum depuis `/build/navinum-api.js`, comme le thème `/theme/navinum.css` et `/config.js`).

```bash
npm ci
npm run build   # → public/interactifs/01a2240c-0aaa-7209-9a74-ca602ee32fd1/ (à committer ; la CI vérifie qu'il est à jour)
npm run dev     # serveur Vite ; /build et /theme sont relayés vers le Navinum local
```

- `public/navinum.json` : manifeste (schéma de configuration, champ **secret** `differences`, règles de gamification).
- `public/scenes/` : images (d'origine et modifiée) générées par IA (FLUX.2 Klein) pour Navinum.
- Les différences (positions, anecdotes) ne sont **jamais** dans ce dossier : elles sont dans la configuration en base,
  chargée par le jeu de données `data/jeux/sept-differences` (`bin/console app:jeu charger sept-differences`).
- Logique de partie : `api.multijoueur.partie({ interactif })`, `partie.demarrer(scene, { cle })`, `partie.verifier({ x, y })`,
  `partie.indice()` ; le serveur décide des trouvailles, du chrono et du gagnant.
