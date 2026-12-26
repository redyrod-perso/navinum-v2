#!/bin/sh
# Coût de chaque effet de l'essai « musée » (#672), un cas après l'autre (carte graphique partagée) ; environ 2 min 30.
# La page doit être servie : npx vite --config outils/musee/vite.config.mjs
cd "$(dirname "$0")" || exit 1
rm -f ../../../../var/worldtrip-musee/mesures.jsonl
m() { node rendre.mjs mesures "$@"; }
m --vue bourse,quinconces --serie actuel,musee,rasant
m --vue bourse --serie musee --effets lointain --suffixe=base
m --vue bourse --serie musee --effets ombres,lointain --suffixe=ombres
m --vue bourse --serie musee --effets occlusion,lointain --suffixe=occlusion
m --vue bourse --serie musee --effets nettete,lointain --suffixe=nettete
m --vue bourse --serie musee --effets reflet,lointain --suffixe=reflet
m --vue bourse --serie musee --effets taa,lointain --suffixe=taa
m --vue bourse --serie musee --effets ssr,lointain --suffixe=ssr
m --vue bourse --serie musee --effets champ,lointain --suffixe=champ
m --vue bourse,quinconces --serie musee --densite 2 --suffixe=densite2
m --vue bourse --serie musee,actuel --carte integree --suffixe=integree
