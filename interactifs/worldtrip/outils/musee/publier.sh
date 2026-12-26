#!/bin/sh
# Dossier à juger de l'essai « musée » (#672) : page construite, ressources et thème copiés, page d'accueil, dans var/worldtrip-musee/
# (hors Git). Images, vidéos et mesures : rendre.mjs et mesures.sh, avant ou après.
set -e
cd "$(dirname "$0")/../.."
sortie=../../var/worldtrip-musee
npx vite build --config outils/musee/vite.config.mjs --logLevel warn
mkdir -p "$sortie/page/ressources/modeles" "$sortie/page/ressources/terrains" "$sortie/page/theme"
cp ressources/terrains/bordeaux-* "$sortie/page/ressources/terrains/"
for f in ressources/modeles/*.glb; do
    case "$f" in */marseille-* | */nantes-* | */costume1880-*) ;; *) cp "$f" "$sortie/page/ressources/modeles/" ;; esac
done
cp ../../public/theme/navinum.css "$sortie/page/theme/"
rm -rf "$sortie/page/modeles/marche.glb" "$sortie/page/modeles/village.glb" "$sortie/page/images" "$sortie/page/logo.jpg" "$sortie/page/navinum.json"
cp outils/musee/ouvrir.sh "$sortie/"
node outils/musee/accueil.mjs "$sortie"
du -sh "$sortie"
