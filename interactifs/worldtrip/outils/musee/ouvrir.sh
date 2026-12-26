#!/bin/sh
# Ouvre l'essai « musée » dans le navigateur (serveur local, sur ce poste seulement). Ctrl+C pour arrêter.
cd "$(dirname "$0")" || exit 1
(sleep 1 && xdg-open http://127.0.0.1:8014/index.html) &
exec python3 -m http.server 8014 --bind 127.0.0.1
