#!/usr/bin/env bash
# Étiquette les pull requests ouvertes selon l'ordre de fusion (lancé par .github/workflows/etiquettes-pr.yml) :
#   « prête »   : aucune PR à fusionner avant elle ;
#   « bloquée » : sa description dit « Dépend de #X » et #X est encore ouverte.
# Quand #X est fusionnée (ou fermée), ses dépendantes passent à « prête » au prochain passage. Le label « sensible »
# (à déployer seule) est posé à la main et n'est jamais retiré ici. Les PR de Dependabot ne sont pas étiquetées.
#
# Usage : bin/etiqueter-prs.sh [--essai]   (--essai : affiche les décisions sans rien modifier)
# Requiert gh (authentifié, ou GH_TOKEN) et jq.
set -euo pipefail

essai=false
[ "${1:-}" = "--essai" ] && essai=true
depot="${GITHUB_REPOSITORY:-$(gh repo view --json nameWithOwner -q .nameWithOwner)}"

if ! $essai; then
    gh label create "prête" --repo "$depot" --color 0e8a16 --force --description "Aucune PR à fusionner avant celle-ci" >/dev/null
    gh label create "bloquée" --repo "$depot" --color bfbfbf --force --description "Dépend d'une PR encore ouverte (« Dépend de #X »)" >/dev/null
    gh label create "sensible" --repo "$depot" --color d93f0b --force --description "À fusionner et déployer seule" >/dev/null
fi

# PRS_JSON : liste simulée (essais), sinon les PR ouvertes du dépôt
ouvertes="${PRS_JSON:-$(gh pr list --repo "$depot" --state open --limit 200 --json number,body,author)}"

jq -c '.[] | select(.author.login | test("dependabot") | not) | { number, body: (.body // "") }' <<<"$ouvertes" |
while IFS= read -r pr; do
    numero="$(jq -r .number <<<"$pr")"
    # « Dépend de #155 », « **Dépend de #155 et #158** » : tous les numéros de la ligne
    dependances="$(jq -r .body <<<"$pr" | grep -iE 'd[ée]pend (de|des) #[0-9]+' | grep -oE '#[0-9]+' | tr -d '#' | sort -u || true)"
    attente=""
    for d in $dependances; do
        if jq -e --argjson d "$d" 'any(.[]; .number == $d)' <<<"$ouvertes" >/dev/null; then
            attente="$attente #$d"
        fi
    done
    if [ -n "$attente" ]; then
        echo "#$numero : bloquée (attend$attente)"
        $essai || gh pr edit "$numero" --repo "$depot" --add-label "bloquée" --remove-label "prête" >/dev/null
    else
        echo "#$numero : prête"
        $essai || gh pr edit "$numero" --repo "$depot" --add-label "prête" --remove-label "bloquée" >/dev/null
    fi
done
