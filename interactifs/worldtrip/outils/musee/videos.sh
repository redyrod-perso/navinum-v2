#!/bin/sh
# Les six vidéos de l'essai « musée » (#672), l'une après l'autre (carte graphique partagée). Page servie : voir README.md.
cd "$(dirname "$0")" || exit 1
for vue in bourse quinconces; do
    for serie in rasant musee actuel; do node rendre.mjs video --vue $vue --serie $serie || exit 1; done
done
