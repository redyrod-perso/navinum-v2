#!/usr/bin/env bash
# Garde-fou du dépôt public (#419) : aucun domaine ni nom de serveur réel dans les fichiers suivis, hors noms réservés
# aux exemples et services publics connus. Les vraies adresses d'un serveur vont dans son .env.prod.local.
#
#   bin/check-domaines.sh            # échoue (code 1) en listant fichier:ligne:hôte pour chaque hôte non autorisé
#
# Hôtes lus : ceux des adresses (schéma://hôte) dans tous les fichiers texte suivis, et les noms d'hôte nus des
# fichiers de réglages (.env*, docker-compose*). Autorisés d'office : noms sans point, adresses IP (vérifiées par
# bin/verifier-pr.sh), localhost et les domaines réservés aux exemples et aux tests (.test, .example, .invalid,
# .localhost, .local, example.com/org/net, exemple.*). Un service public cité dans la doc ou le code (bibliothèque,
# fournisseur OAuth…) s'ajoute, domaine seul, à bin/domaines-publics.txt ; jamais un domaine d'un serveur du projet.
set -euo pipefail
cd "$(dirname "$0")/.."
# Hors d'un dépôt git, aucun fichier ne serait lu et le contrôle réussirait sans rien vérifier
git rev-parse --is-inside-work-tree > /dev/null 2>&1 || { echo "bin/check-domaines.sh : pas un dépôt git lisible ici." >&2; exit 2; }

LISTE=bin/domaines-publics.txt
# Fichiers générés ou recopiés de bibliothèques tierces : leurs adresses ne sont pas les nôtres
IGNORES='^(public/interactifs/|public/build/|public/vendor/|assets/vendor/|assets/lib/navinum-api/dist/)|(^|/)(package-lock\.json|composer\.lock|symfony\.lock)$|\.min\.js$'

autorise() {
    local h=$1 d
    case $h in
        *[!a-z0-9.-]* | "" | *..*) return 0 ;;                       # gabarit (${…}, <…>, %…), pas un nom d'hôte
    esac
    [[ $h == *.* ]] || return 0                                       # nom de service Docker, hôte local
    [[ $h =~ ^[0-9.]+$ ]] && return 0                                 # adresse IP (autre contrôle)
    [[ ${h##*.} =~ ^[a-z]{2,}$ ]] || return 0                         # pas un domaine (extension numérique…)
    case $h in
        localhost | *.localhost | *.test | *.example | *.invalid | *.local | *.exemple) return 0 ;;
        example.com | *.example.com | example.org | *.example.org | example.net | *.example.net) return 0 ;;
        exemple.* | *.exemple.*) return 0 ;;
    esac
    while IFS= read -r d; do
        d=${d%%#*}; d=${d//[[:space:]]/}
        [ -n "$d" ] || continue
        [[ $h == "$d" || $h == *".$d" ]] && return 0
    done < "$LISTE"
    return 1
}

refus=0
while IFS= read -r -d '' f; do
    [[ $f =~ $IGNORES ]] && continue
    [ -f "$f" ] || continue
    # Adresses : schéma://hôte
    trouves=$(grep -I -n -o -i -E '[a-z][a-z0-9+.-]*://[a-z0-9.-]+' "$f" 2> /dev/null | sed -E 's#^([0-9]+):[^:]*://#\1 #' || true)
    # Fichiers de réglages : noms d'hôte nus (points échappés des expressions régulières compris)
    case ${f##*/} in
        .env* | docker-compose*)
            # sauf les labels Traefik et les noms de fichiers (docker-compose.yaml, .env.prod…)
            trouves+=$'\n'$(grep -I -n -o -i -E '([a-z0-9-]+(\\?\.))+[a-z]{2,}' "$f" 2> /dev/null | sed -E 's#\\\.#.#g; s#^([0-9]+):#\1 #' \
                | grep -v -i -E ' traefik\.|\.(ya?ml|md|php|json|dist|sh|prod|lock|txt|log|dump)$' || true) ;;
    esac
    while read -r ligne hote; do
        [ -n "${hote:-}" ] || continue
        hote=${hote,,}
        hote=${hote%.}
        autorise "$hote" && continue
        printf '%s:%s: %s\n' "$f" "$ligne" "$hote"
        refus=1
    done <<< "$trouves"
done < <(git ls-files -z)

if [ "$refus" = 1 ]; then
    printf '\nDomaine non autorisé dans un fichier suivi (dépôt public). Adresse d'"'"'un serveur du projet : la mettre dans\n' >&2
    printf '.env.prod.local du serveur (docs/projet/environnements.md). Service public : ajouter son domaine à %s.\n' "$LISTE" >&2
    exit 1
fi
echo "OK : aucun domaine non autorisé dans les fichiers suivis."
