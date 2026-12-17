# Outils de WorldTrip

Scripts lancés à la main par le développeur, jamais par le jeu ni par la CI.

- `schema.js` : réécrit le `configSchema` de `public/navinum.json` depuis le catalogue des scènes, les formes et les
  apparences (`node outils/schema.js`) ; garde la déclaration `x-navinum.ressources` écrite par
  `bin/publier-ressources`.
- `blender/` : modèles du jeu, construits par script (Blender 5.2 en ligne de commande, `commun.py` partagé) :
  `marche.py`, `village.py`, `personnage.py`, `objets.py`, `compagnon.py` → `public/modeles/` (dans le build) ;
  `marseille.py` → `ressources/` (hors Git, ci-dessous).
- `ign/` : données de la grande scène « Marseille vers 1880 » (#486).

## Marseille vers 1880 : régénérer les ressources (#487)

Les modèles et terrains de Marseille sont trop lourds pour le build et pour l'historique du dépôt public : ils vivent
dans `ressources/` (ignoré par Git) et sont publiés à part (#485, `docs/projet/kit-developpeur.md`, « Ressources
lourdes hors du build »). Tout se régénère depuis les fichiers versionnés de `outils/ign/` :

| Fichier versionné | Rôle |
|---|---|
| `ign/vieux-port.json` | extrait IGN (bâtiments, bassin, quais, relief au pas de 10 m), 1,2 Mo |
| `ign/quartiers.json` | limites des trois quartiers (polygones, coordonnées du jeu) |
| `ign/marche.json` | obstacles du marché du quai des Belges (écrit par `marseille.py`) |

Depuis `interactifs/worldtrip` :

```bash
# 1. (rarement) Extrait IGN : quelques minutes, réseau (Géoplateforme, data.geopf.fr), Python 3 + Pillow
python3 outils/ign/extraire.py

# 2. Modèles et terrains : 22 s environ, sans réseau
blender -b -P outils/blender/marseille.py
#   → ressources/modeles/marseille-q{1,2,3}.glb          détaillés
#     ressources/modeles/marseille-q{1,2,3}-allege.glb   allégés (silhouettes au loin)
#     ressources/terrains/marseille-q{1,2,3}.bin         relief et obstacles (outils/ign/terrain.py)
#     outils/ign/marche.json                             (inchangé si rien n'a bougé)

# Terrains seuls, sans Blender (même résultat que l'étape 2 pour les .bin)
python3 outils/ign/terrain.py

# 3. Publication (depuis la racine du dépôt) : copie locale dans public/ressources/, manifestes mis à jour
cd ../.. && bin/publier-ressources interactifs/worldtrip
#    puis : montez la version du jeu, npm run build, commitez les deux navinum.json (jamais les fichiers)
```

Les mêmes entrées donnent les mêmes octets (graine fixe, export glTF et compression déterministes) : publier deux
fois sans rien changer ne crée aucun nouveau fichier. Après un changement de `quartiers.json`, mettez aussi à jour
`quartiers` du plan de la scène (`tests/terrain.test.js` vérifie qu'ils concordent avec la déclaration du manifeste).

- **Compression** : `blender/quantifier.py` (`KHR_mesh_quantization`, lisible sans wasm ; la CSP interdit Draco).
- **Format du terrain** : en tête d'`ign/terrain.py` ; lu par `lireTerrain()` de `src/logique/terrain.js`. Le petit
  extrait des tests se régénère par `python3 outils/ign/terrain.py --fixture` (`tests/fixtures/terrain-essai.*`).
- **Crédits** : « Source : IGN, BD TOPO, RGE ALTI, BD ORTHO, Licence Ouverte Etalab 2.0 » (`LICENCE-GRAPHISMES.md`).
