# Modèle d'interactif Navinum (#101)

Jeu « Énigmes », en JavaScript sans framework + Vite : le point de départ d'un nouvel interactif. Il ne parle à Navinum
**que par `@navinum/api`** (servie par Navinum depuis `/build/navinum-api.js`, comme le thème et `/config.js`).

```bash
bin/nouvel-interactif <nom> "<Libellé>"   # depuis la racine du dépôt : copie ce modèle avec un nouvel identifiant
npm install && npm run build              # → public/interactifs/<identifiant>/ (à committer ; la CI le vérifie)
npm run dev                               # Vite ; /build, /theme et /config.js relayés vers le Navinum local
```

- `public/navinum.json` : manifeste (configuration, énigmes avec solution **secrète**, épreuve, gamification et
  médaille).
- `src/main.js` : tout le jeu, commenté (configuration, joueur, bandeau, partie de groupe, réponses vérifiées par le
  serveur, événement de fin).
- `src/styles.css` : styles propres au jeu, uniquement avec les variables `--nv-*` du thème.

Guide complet : `docs/projet/kit-developpeur.md`.
