#!/usr/bin/env bash
# Étiquette les pull requests ouvertes selon l'ordre de fusion (lancé par .github/workflows/etiquettes-pr.yml) :
#   « prête »     : aucune PR à fusionner avant elle ;
#   « bloquée »   : sa description dit « Dépend de #X » et #X est encore ouverte ;
#   « à rebaser » : elle est en conflit avec sa branche cible (souvent main, après la fusion d'une autre PR) ; un
#                   commentaire est ajouté quand le label est posé. Retiré dès que le conflit est réglé.
# Quand #X est fusionnée (ou fermée), ses dépendantes passent à « prête » au prochain passage. Le label « sensible »
# (à déployer seule) est posé à la main et n'est jamais retiré ici. Les PR de Dependabot ne sont pas étiquetées.
# Rien n'est jamais rebasé ni poussé : le rebase se fait à la main (tests et builds refaits).
#
# Usage : bin/etiqueter-prs.sh [--essai]   (--essai : affiche les décisions sans rien modifier)
# Variables : PR_FUSIONNEE (numéro de la PR qui vient d'être fusionnée, cité dans le commentaire) ;
#             PRS_JSON (liste simulée pour les essais, au format de `gh pr list --json number,body,author,labels,mergeable`).
# Requiert gh (authentifié, ou GH_TOKEN) et jq.
set -euo pipefail

essai=false
[ "${1:-}" = "--essai" ] && essai=true
depot="${GITHUB_REPOSITORY:-$(gh repo view --json nameWithOwner -q .nameWithOwner 2>/dev/null || echo essai/essai)}"
CHAMPS=number,body,author,labels,mergeable

if ! $essai; then
    gh label create "prête" --repo "$depot" --color 0e8a16 --force --description "Aucune PR à fusionner avant celle-ci" >/dev/null
    gh label create "bloquée" --repo "$depot" --color bfbfbf --force --description "Dépend d'une PR encore ouverte (« Dépend de #X »)" >/dev/null
    gh label create "à rebaser" --repo "$depot" --color fbca04 --force --description "En conflit avec sa branche cible : rebase nécessaire" >/dev/null
    gh label create "sensible" --repo "$depot" --color d93f0b --force --description "À fusionner et déployer seule" >/dev/null
fi

if [ -n "${PRS_JSON:-}" ]; then
    ouvertes="$PRS_JSON"
else
    ouvertes="$(gh pr list --repo "$depot" --state open --limit 200 --json "$CHAMPS")"
    # Après une fusion, GitHub recalcule la fusionnabilité en arrière-plan (UNKNOWN) : on attend un peu
    for _ in 1 2 3 4 5 6; do
        jq -e 'any(.[]; .mergeable == "UNKNOWN")' <<<"$ouvertes" >/dev/null || break
        sleep 10
        ouvertes="$(gh pr list --repo "$depot" --state open --limit 200 --json "$CHAMPS")"
    done
fi

# Ajoute ou retire un label (rien en mode essai)
label() {
    $essai || gh pr edit "$1" --repo "$depot" "$2" "$3" >/dev/null
}

jq -c '.[] | select(.author.login | test("dependabot") | not)
       | { number, body: (.body // ""), mergeable, labels: [(.labels // [])[].name] }' <<<"$ouvertes" |
while IFS= read -r pr; do
    numero="$(jq -r .number <<<"$pr")"
    a_label() { jq -e --arg l "$1" '.labels | index($l)' <<<"$pr" >/dev/null; }

    # Ordre : « Dépend de #155 », « **Dépend de #155 et #158** » : tous les numéros de la ligne
    dependances="$(jq -r .body <<<"$pr" | grep -iE 'd[ée]pend (de|des) #[0-9]+' | grep -oE '#[0-9]+' | tr -d '#' | sort -u || true)"
    attente=""
    for d in $dependances; do
        if jq -e --argjson d "$d" 'any(.[]; .number == $d)' <<<"$ouvertes" >/dev/null; then
            attente="$attente #$d"
        fi
    done
    if [ -n "$attente" ]; then
        echo "#$numero : bloquée (attend$attente)"
        label "$numero" --add-label "bloquée"; a_label "prête" && label "$numero" --remove-label "prête"
    else
        echo "#$numero : prête"
        label "$numero" --add-label "prête"; a_label "bloquée" && label "$numero" --remove-label "bloquée"
    fi

    # Conflit avec la branche cible
    case "$(jq -r .mergeable <<<"$pr")" in
        CONFLICTING)
            if a_label "à rebaser"; then
                echo "#$numero : à rebaser (déjà signalé)"
            else
                echo "#$numero : à rebaser (conflit, commentaire ajouté)"
                label "$numero" --add-label "à rebaser"
                apres="${PR_FUSIONNEE:+ après la fusion de #$PR_FUSIONNEE}"
                $essai || gh pr comment "$numero" --repo "$depot" \
                    --body "⚠️ Conflit avec la branche cible${apres} : cette PR est à rebaser (puis tests et builds à refaire)." >/dev/null
            fi
            ;;
        MERGEABLE)
            a_label "à rebaser" && { echo "#$numero : conflit réglé"; label "$numero" --remove-label "à rebaser"; }
            ;;
        *)
            echo "#$numero : fusionnabilité inconnue, label « à rebaser » inchangé"
            ;;
    esac
    true # un test négatif en fin de boucle ne doit pas faire échouer le script
done
