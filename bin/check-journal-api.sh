#!/usr/bin/env bash
# Contrôle du journal d'accès de l'API (#545), sur un serveur qui tourne avec le Caddyfile du dépôt : une requête /api
# y apparaît (méthode, chemin, code, durée, horodatage) sans aucune donnée sensible, et rien n'est journalisé pour les
# fichiers statiques. Code de sortie 1 au premier écart.
#
#   bin/check-journal-api.sh [adresse du site] [--conteneur <nom> | --fichier <chemin>]
#   (par défaut : http://localhost:8002 et le conteneur navinum_app ; appelé aussi par bin/deployer)
#
# Requêtes envoyées, chacune avec un marqueur propre à l'essai :
#   - GET  /api/verif-journal-<marqueur>?jeton=…   avec Authorization, Cookie, User-Agent et X-Navinum-Connexion → la
#     ligne doit exister, avec le seul X-Navinum-Connexion (champ « connexion », #565)
#   - GET  /api/verif-journal-<marqueur>-longue et -forme   avec un X-Navinum-Connexion anormal (trop long, puis
#     guillemets et espaces) → la ligne doit exister, sans le champ « connexion »
#   - POST /api/session/code/<code>/join            avec un corps JSON          → code d'un groupe privé masqué, pas de corps
#   - GET  /api/launch/<jeton de 48 caractères>                                   → jeton de lancement masqué
#   - GET  /theme/statique-<marqueur>.css                                         → fichier statique : aucune ligne
# Le marqueur ne doit apparaître dans le journal que dans le chemin des GET de contrôle et dans « connexion ».
set -euo pipefail

SITE="http://localhost:8002"
CONTENEUR="navinum_app"
FICHIER=""
CHEMIN_CONTENEUR="${JOURNAL_API_FICHIER:-/app/var/log/acces-api.log}"
while [ $# -gt 0 ]; do
    case "$1" in
        --conteneur) CONTENEUR="$2"; shift 2 ;;
        --fichier) FICHIER="$2"; CONTENEUR=""; shift 2 ;;
        -h|--help) sed -n '2,17p' "$0"; exit 0 ;;
        *) SITE="${1%/}"; shift ;;
    esac
done

ECHECS=0
echec() { echo "  ÉCHEC : $1"; ECHECS=$((ECHECS + 1)); }

DEBUT="$(date +%s)"
M="$DEBUT$RANDOM"
JETON="$(printf '%s' "$M" | sha256sum | cut -c1-48)"
requete() { curl -s -o /dev/null --max-time 10 "$@" || true; }

CONNEXION="essai-$M"
requete -H "Authorization: Bearer auth$M" -H "Cookie: PHPSESSID=cookie$M" -A "agent$M" \
    -H "X-Navinum-Connexion: $CONNEXION" "$SITE/api/verif-journal-$M?jeton=requete$M"
requete -H "X-Navinum-Connexion: $CONNEXION$(printf 'a%.0s' {1..4000})" "$SITE/api/verif-journal-$M-longue"
requete -H "X-Navinum-Connexion: $CONNEXION\", \"faux\": \"1" "$SITE/api/verif-journal-$M-forme"
requete -X POST -H 'Content-Type: application/json' -d "{\"secret\":\"corps$M\"}" "$SITE/api/session/code/C$M/join"
requete "$SITE/api/launch/$JETON"
requete "$SITE/theme/statique-$M.css"
sleep 1

if [ -n "$CONTENEUR" ]; then
    JOURNAL="$(docker exec "$CONTENEUR" tail -n 2000 "$CHEMIN_CONTENEUR" 2> /dev/null || true)"
else
    JOURNAL="$(tail -n 2000 "$FICHIER" 2> /dev/null || true)"
fi
# Seules les lignes de cet essai comptent (horodatage « ts » postérieur au début) : une ancienne ligne fautive reste
# dans le journal jusqu'à sa rotation, elle ne doit pas faire échouer le contrôle d'un Caddyfile corrigé
JOURNAL="$(printf '%s\n' "$JOURNAL" | awk -v debut="$DEBUT" 'match($0, /"ts":[0-9]+/) { if (substr($0, RSTART + 5, RLENGTH - 5) + 0 >= debut) print }')"
echo "Journal d'accès de l'API : ${FICHIER:-$CONTENEUR:$CHEMIN_CONTENEUR} ($SITE)"
if [ -z "$JOURNAL" ]; then
    echec "journal vide ou illisible, ou aucune ligne de cet essai"
    exit 1
fi

LIGNE="$(printf '%s\n' "$JOURNAL" | grep -F "\"uri\":\"/api/verif-journal-$M\"" | tail -n 1 || true)"
if [ -z "$LIGNE" ]; then
    echec "aucune ligne pour GET /api/verif-journal-$M (paramètres de requête retirés)"
else
    for champ in '"ts":' '"method":"GET"' '"status":404' '"duration":'; do
        [[ "$LIGNE" == *"$champ"* ]] || echec "champ $champ absent de la ligne"
    done
    [[ "$LIGNE" == *"\"connexion\":\"$CONNEXION\""* ]] || echec "X-Navinum-Connexion absent de la ligne (champ connexion)"
fi
for cas in longue forme; do
    LIGNE="$(printf '%s\n' "$JOURNAL" | grep -F "\"uri\":\"/api/verif-journal-$M-$cas\"" | tail -n 1 || true)"
    if [ -z "$LIGNE" ]; then
        echec "aucune ligne pour GET /api/verif-journal-$M-$cas"
    elif [[ "$LIGNE" == *'"connexion":'* ]]; then
        echec "X-Navinum-Connexion anormal journalisé (cas « $cas »)"
    fi
done
grep -qF '"uri":"/api/session/code/…/join"' <<< "$JOURNAL" || echec "aucune ligne pour le code de groupe masqué"
grep -qF '"uri":"/api/launch/…"' <<< "$JOURNAL" || echec "aucune ligne pour le jeton de lancement masqué"

# Le marqueur n'apparaît que dans le chemin des GET de contrôle et dans « connexion » : ni autre en-tête, ni cookie,
# ni paramètre, ni corps, ni code de groupe, ni fichier statique
FUITES="$(printf '%s\n' "$JOURNAL" | grep -oE "[^\"]*${M}[^\"]*" | grep -vxE "/api/verif-journal-$M(-longue|-forme)?|$CONNEXION" | sort -u || true)"
[ -z "$FUITES" ] || echec "marqueur journalisé ailleurs que dans le chemin et « connexion » : $FUITES"
if grep -qF "$JETON" <<< "$JOURNAL"; then echec "jeton de lancement journalisé"; fi
for cle in '"headers"' '"resp_headers"' '"remote_ip"' '"client_ip"' '"remote_port"' '"tls"' '"user_id"'; do
    if grep -qF "$cle:" <<< "$JOURNAL"; then echec "clé $cle présente dans le journal"; fi
done

if [ "$ECHECS" -gt 0 ]; then
    echo "$ECHECS écart(s)"
    exit 1
fi
echo "  OK : requête /api journalisée avec sa connexion, sans donnée sensible, fichier statique absent"
