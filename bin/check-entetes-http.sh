#!/usr/bin/env bash
# Vérifie les en-têtes de cache, de compression et de type des fichiers servis par FrankenPHP (#451), sur un serveur
# qui tourne avec le Caddyfile du dépôt. Une ligne par catégorie de fichier ; code de sortie 1 au premier écart.
#
#   bin/check-entetes-http.sh [adresse du site] [adresse des interactifs]
#   (par défaut : http://localhost:8002 et http://interactif.localhost:8002, l'environnement local)
#
# Fichiers vérifiés, pris dans public/ du dépôt (le serveur doit servir ce dossier) :
#   - un fichier à empreinte du build Vite d'un interactif   → cache d'un an, immutable
#   - index.html et navinum.json d'un interactif               → no-cache + ETag
#   - la librairie (public/build/navinum-api.js), le thème     → no-cache + ETag
#   - un fichier compilé par AssetMapper (public/assets), s'il y en a → cache d'un an, immutable
#   - un média (public/medias), s'il y en a                    → cache d'un an, type MIME selon l'extension
#   - une ressource lourde .glb (public/ressources), s'il y en a → cache d'un an, CORS des interactifs (#485)
#   - une ressource compressée d'avance (.br ou .zst à côté), s'il y en a → servie telle quelle (#622)
# Texte (HTML, JS, CSS, JSON, SVG) : compressé en zstd, br ou gzip selon ce que le client accepte.
set -euo pipefail

SITE="${1:-http://localhost:8002}"
INTERACTIFS="${2:-http://interactif.localhost:8002}"
RACINE="$(cd "$(dirname "$0")/.." && pwd)"
PUBLIC="$RACINE/public"
ECHECS=0

# En-têtes d'une réponse GET (corps jeté), noms en minuscules. $2 : Accept-Encoding envoyé (vide : aucun).
entetes() {
    local options=(-s -o /dev/null -D - --max-time 10)
    if [ -n "${2:-}" ]; then options+=(-H "Accept-Encoding: $2"); fi
    curl "${options[@]}" "$1" | tr -d '\r' | awk -F': ' 'NF > 1 { printf "%s: %s\n", tolower($1), substr($0, length($1) + 3) }'
}

valeur() { # valeur de l'en-tête $2 dans le bloc $1
    printf '%s\n' "$1" | awk -v nom="$2" -F': ' '$1 == nom { print substr($0, length($1) + 3); exit }'
}

echec() { echo "  ÉCHEC : $1"; ECHECS=$((ECHECS + 1)); }

# verifier <libellé> <url> <cache attendu : immuable|revalidation> <type attendu (début)> <compressé : oui|non>
verifier() {
    local libelle="$1" url="$2" cache="$3" type="$4" compresse="$5" bloc statut cc ct etag
    echo "$libelle : $url"
    bloc="$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 "$url" || true)"
    if [ "$bloc" != "200" ]; then echec "statut $bloc (200 attendu)"; return; fi
    bloc="$(entetes "$url")"
    cc="$(valeur "$bloc" cache-control)"
    ct="$(valeur "$bloc" content-type)"
    case "$cache" in
        immuable)
            [[ "$cc" == *"max-age=31536000"* && "$cc" == *immutable* && "$cc" == *public* ]] \
                || echec "Cache-Control « $cc » (public, max-age=31536000, immutable attendu)" ;;
        revalidation)
            [[ "$cc" == *no-cache* ]] || echec "Cache-Control « $cc » (no-cache attendu)"
            etag="$(valeur "$bloc" etag)"
            if [ -z "$etag" ]; then
                echec "ETag absent (nécessaire à la revalidation)"
            else
                statut="$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 -H "If-None-Match: $etag" "$url" || true)"
                [ "$statut" = 304 ] || echec "revalidation avec l'ETag : statut $statut (304 attendu)"
            fi ;;
    esac
    [[ "$ct" == "$type"* ]] || echec "Content-Type « $ct » ($type attendu)"
    for codage in zstd br gzip; do
        statut="$(valeur "$(entetes "$url" "$codage")" content-encoding)"
        if [ "$compresse" = oui ] && [ "$statut" != "$codage" ]; then
            echec "Accept-Encoding: $codage → Content-Encoding « $statut » ($codage attendu)"
        elif [ "$compresse" = non ] && [ -n "$statut" ]; then
            echec "Accept-Encoding: $codage → Content-Encoding « $statut » (fichier déjà compressé : aucun attendu)"
        fi
    done
    [ "$compresse" = oui ] && [ -n "$(valeur "$(entetes "$url")" content-encoding)" ] \
        && echec "compressé alors que le client n'accepte aucun codage"
    return 0
}

# Premier fichier de plus de 512 octets (seuil de compression de Caddy) correspondant au motif find.
premier() { { find "$PUBLIC/$1" -type f -name "$2" -size +1k 2>/dev/null || true; } | sort | head -n 1; }

# Interactif construit par Vite : un JS à empreinte, sa page et son manifeste
js="$(find "$PUBLIC/interactifs" -path '*/assets/*' -type f -name '*-????????.js' -size +1k | sort | head -n 1)"
[ -n "$js" ] || { echo "Aucun fichier à empreinte dans public/interactifs/*/assets"; exit 1; }
dossier="${js%/assets/*}"
interactif="/interactifs/$(basename "$dossier")"
verifier "Interactif, JS à empreinte (Vite)" "$INTERACTIFS$interactif/assets/$(basename "$js")" immuable "text/javascript" oui
css="$(find "$dossier/assets" -type f -name '*-????????.css' -size +1k | head -n 1)"
[ -z "$css" ] || verifier "Interactif, CSS à empreinte (Vite)" "$INTERACTIFS$interactif/assets/$(basename "$css")" immuable "text/css" oui
verifier "Interactif, page d'entrée" "$INTERACTIFS$interactif/index.html" revalidation "text/html" oui
verifier "Interactif, manifeste" "$INTERACTIFS$interactif/navinum.json" revalidation "application/json" oui

verifier "Librairie (site)" "$SITE/build/navinum-api.js" revalidation "text/javascript" oui
verifier "Librairie (interactifs)" "$INTERACTIFS/build/navinum-api.js" revalidation "text/javascript" oui
verifier "Thème" "$SITE/theme/navinum.css" revalidation "text/css" oui
svg="$(premier theme '*.svg')"
[ -z "$svg" ] || verifier "Thème, image SVG" "$SITE${svg#"$PUBLIC"}" revalidation "image/svg+xml" oui

# AssetMapper : seulement après bin/console asset-map:compile (prod) ; en dev, Symfony sert /assets lui-même.
compile="$(premier assets '*-???????.js')"
if [ -n "$compile" ]; then
    verifier "AssetMapper, JS compilé" "$SITE${compile#"$PUBLIC"}" immuable "text/javascript" oui
    verifier "AssetMapper, manifeste" "$SITE/assets/manifest.json" revalidation "application/json" oui
else
    echo "AssetMapper : public/assets vide (asset-map:compile non lancé), non vérifié"
fi

# Fonds de la vue « en carte » (#875) : ?v= dans l'adresse → cache d'un an ; le relief est compressé
for couple in hauteurs.bin:application/x-navinum-relief:oui terre.webp:image/webp:non; do
    IFS=: read -r nom type compresse <<<"$couple"
    fond="$(premier cartes/fonds "$nom")"
    [ -n "$fond" ] || { echec "aucun $nom dans public/cartes/fonds"; continue; }
    verifier "Fond de carte, $nom" "$SITE${fond#"$PUBLIC"}?v=1" immuable "$type" "$compresse"
done

# Médias (hors git) : type MIME selon l'extension, cache long ; images et sons déjà compressés, non recompressés.
medias=0
for extension in svg:image/svg+xml:oui webp:image/webp:non png:image/png:non jpg:image/jpeg:non \
    mp3:audio/mpeg:non ogg:audio/ogg:non webm:video/webm:non mp4:video/mp4:non glb:model/gltf-binary:oui; do
    IFS=: read -r ext type compresse <<<"$extension"
    media="$(premier medias "*.$ext")"
    [ -n "$media" ] || continue
    medias=$((medias + 1))
    verifier "Média .$ext" "$SITE${media#"$PUBLIC"}" immuable "$type" "$compresse"
done
[ "$medias" -gt 0 ] || echo "Médias : public/medias vide, non vérifié"

# Ressources lourdes des interactifs (#485, public/ressources, hors git) : servies sur le sous-domaine des interactifs,
# noms à empreinte → cache d'un an ; CORS limité à l'origine des interactifs.
ressource="$(premier ressources '*-????????.glb')"
if [ -n "$ressource" ]; then
    url="$INTERACTIFS${ressource#"$PUBLIC"}"
    verifier "Ressource lourde .glb" "$url" immuable "model/gltf-binary" oui
    acao="$(valeur "$(entetes "$url")" access-control-allow-origin)"
    [ "$acao" = "$INTERACTIFS" ] || echec "Access-Control-Allow-Origin « $acao » ($INTERACTIFS attendu)"
    statut="$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 "$SITE${ressource#"$PUBLIC"}" || true)"
    [ "$statut" != 200 ] || echec "ressource servie aussi par le site principal (seulement le sous-domaine attendu)"
else
    echo "Ressources lourdes : public/ressources vide, non vérifié"
fi

# Versions compressées d'avance (#622, bin/publier-ressources) : le corps reçu est, octet pour octet, le fichier .br ou .zst ;
# type, cache et CORS sont ceux de la ressource.
for couple in br:br zst:zstd; do
    version="$(find "$PUBLIC/ressources" -type f -name "*-????????.glb.${couple%%:*}" 2>/dev/null | sort | head -n 1 || true)"
    if [ -z "$version" ]; then
        echo "Ressource compressée d'avance (.${couple%%:*}) : aucune, non vérifié"
        continue
    fi
    source="${version%.*}"
    url="$INTERACTIFS${source#"$PUBLIC"}"
    verifier "Ressource compressée d'avance (.${couple%%:*})" "$url" immuable "model/gltf-binary" oui
    curl -s --max-time 30 -H "Accept-Encoding: ${couple##*:}" "$url" | cmp -s - "$version" \
        || echec "Accept-Encoding: ${couple##*:} → le corps n'est pas $(basename "$version")"
    acao="$(valeur "$(entetes "$url" "${couple##*:}")" access-control-allow-origin)"
    [ "$acao" = "$INTERACTIFS" ] || echec "Access-Control-Allow-Origin « $acao » ($INTERACTIFS attendu)"
done

if [ "$ECHECS" -gt 0 ]; then
    echo "$ECHECS écart(s)"
    exit 1
fi
echo "En-têtes conformes"
