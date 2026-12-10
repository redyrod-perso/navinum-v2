#!/bin/sh
# Garde-fou : les interactifs n'accèdent à Navinum (et au réseau, au stockage du navigateur) QUE via la librairie
# @navinum/api.
#
# Vérifiés : les sources des interactifs (interactifs/*, hors node_modules) et les fichiers servis de public/
# (dont les builds public/interactifs/<id>/, « assets » compris), extensions .js .jsx .mjs .cjs .ts .tsx .html.
# Interdits : fetch (appel, window.fetch, ['fetch']), XMLHttpRequest, EventSource, WebSocket, navigator.sendBeacon,
# localStorage, sessionStorage, indexedDB, document.cookie, importScripts, y compris en accès par crochets
# (window['localStorage']).
# Ignorés : les commentaires (voir SANS_COMMENTAIRES).
#
# Exclus :
# - la librairie publiée (public/build), les ressources des bundles Symfony (public/bundles), la documentation
#   générée de la librairie (public/docs), la sortie d'asset-map:compile (public/assets, à la racine seulement) ;
# - hors interactifs, les pages de diagnostic (test-*.html) et la configuration locale (config.js) de public/ ;
# - dans un build d'interactif, le seul fichier d'un moteur de jeu connu, isolé par manualChunks de Vite :
#   public/interactifs/<id>/assets/vendor-<moteur>-<hash>.js, <moteur> dans la liste MOTEURS ci-dessous.
#   Ces moteurs (Phaser, PixiJS, Babylon.js pour la 3D) contiennent XMLHttpRequest, fetch ou localStorage (chargeur,
#   détection de l'appareil, cache) ; le code du jeu, lui, reste vérifié dans ses sources et dans le reste du build.
#   Ajouter un moteur = l'ajouter ici, avec un test (tests/Unit/Kit/CheckInteractifsTest.php) et la doc du kit
#   (docs/projet/kit-developpeur.md).
#
# Usage : bin/check-interactifs.sh   (code de sortie 1 si un appel direct est trouvé)
cd "$(dirname "$0")/.." || exit 2

MOTEURS='phaser pixi babylon'

API='XMLHttpRequest|EventSource|WebSocket|sendBeacon|localStorage|sessionStorage|indexedDB|importScripts'
INTERDIT="\\bfetch[[:space:]]*\\(|\\b(window|self|globalThis|top|parent|frames)[[:space:]]*(\\?\\.|\\.)[[:space:]]*fetch\\b"
INTERDIT="$INTERDIT|\\b($API)\\b|\\bdocument[[:space:]]*(\\?\\.|\\.)[[:space:]]*cookie\\b"
INTERDIT="$INTERDIT|\\[[[:space:]]*['\"\`](fetch|cookie|$API)['\"\`][[:space:]]*\\]"

# Commentaires retirés avant la recherche (le numéro de ligne est conservé) :
# 1. fin d'un bloc commencé plus haut (ligne « * … */ », souvent suivie de code dans un build minifié : on garde
#    ce code, c'est ainsi que Phaser place son XMLHttpRequest après une licence) ;
# 2. blocs /* … */ fermés sur la ligne et sans guillemet (pour ne pas prendre "image/*" pour un commentaire) ;
# 3. // en fin de ligne précédé d'une espace et suivi d'aucun guillemet (pour ne pas couper une URL "https://…").
# Les lignes qui commencent encore par //, /* ou * sont entièrement des commentaires.
SANS_COMMENTAIRES='s#^[[:space:]]*\*(([^*]|\*+[^*/])*\*+)?/# #; s#/\*([^*'"'"'"`]|\*+[^*/'"'"'"`])*\*+/# #g; s#(^|[[:space:]])//[^'"'"'"`]*$#\1#'

exclusions_moteurs=''
for moteur in $MOTEURS; do
    exclusions_moteurs="$exclusions_moteurs -o -path public/interactifs/*/assets/vendor-$moteur-*.js"
done

# shellcheck disable=SC2086 # $exclusions_moteurs : liste d'options de find, découpée exprès
matches=$(find public interactifs \
        \( -path public/build -o -path public/bundles -o -path public/docs -o -path public/assets \
           -o -name node_modules \) -prune -o \
        -type f \( -name '*.js' -o -name '*.jsx' -o -name '*.mjs' -o -name '*.cjs' -o -name '*.ts' -o -name '*.tsx' \
           -o -name '*.html' \) \
        ! \( -path 'public/*' ! -path 'public/interactifs/*' \( -name 'test-*.html' -o -name config.js \) \) \
        ! \( -false $exclusions_moteurs \) \
        -print 2>/dev/null | sort | while IFS= read -r fichier; do
    sed -E "$SANS_COMMENTAIRES" "$fichier" | grep -nE "$INTERDIT" | grep -vE '^[0-9]+:[[:space:]]*(//|/\*|\*)' \
        | cut -c1-300 | sed "s#^#$fichier:#"
done)

if [ -n "$matches" ]; then
    echo "Appels directs interdits dans un interactif (utiliser la librairie @navinum/api) :"
    echo "$matches"
    exit 1
fi
echo "Interactifs : aucun appel direct, tout passe par @navinum/api."
