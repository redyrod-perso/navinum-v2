#!/usr/bin/env bash
# shellcheck disable=SC2015  # « A && B || C » voulu : ok, echec et avert renvoient toujours 0
# Vérifications mécaniques d'une branche avant relecture (sans IA) : ce que la CI contrôle et qu'on oublie
# facilement, plus les règles du dépôt public. À lancer par le développeur avant de demander une relecture ; le
# résultat (le résumé final) se colle dans le ticket.
#
# Ne remplace pas PHPUnit ni doctrine:schema:validate : le développeur les lance lui-même (conteneurs Docker), et la
# CI complète tourne sur la branche de sprint (voir docs/projet/environnements.md, « Branche de sprint »).
#
# Usage : bin/verifier-pr.sh [--base <ref>] [--sans-build]
#   --base       : branche de comparaison (défaut : origin/main ; une partie k+1 : la branche de la partie k)
#   --sans-build : saute npm ci / tests / builds (librairie et interactifs) ; contrôles de diff seulement
# Code de sortie : 0 si aucun ÉCHEC (les AVERTISSEMENTS n'échouent pas), 1 sinon.
set -uo pipefail

cd "$(git rev-parse --show-toplevel)" || exit 2

base=""
build=true
while [ $# -gt 0 ]; do
    case "$1" in
        --base) base="$2"; shift 2 ;;
        --sans-build) build=false; shift ;;
        -h|--help) sed -n '3,13p' "$0"; exit 0 ;;
        *) echo "Option inconnue : $1" >&2; exit 2 ;;
    esac
done

git fetch -q origin 2>/dev/null || echo "(git fetch impossible : comparaison avec les références locales)"
[ -z "$base" ] && base=origin/main
git rev-parse -q --verify "$base" >/dev/null || { echo "Base introuvable : $base" >&2; exit 2; }

echecs=0
avertissements=0
resume=()
ok()    { resume+=("OK            $1"); }
echec() { resume+=("ÉCHEC         $1"); echecs=$((echecs + 1)); }
avert() { resume+=("AVERTISSEMENT $1"); avertissements=$((avertissements + 1)); }
titre() { printf '\n== %s ==\n' "$1"; }

fichiers="$(git diff --name-only "$base"...HEAD)"
touche() { grep -qE "$1" <<<"$fichiers"; }
# Lignes ajoutées par la branche (sans les en-têtes « +++ »), éventuellement limitées à des chemins
ajouts() { git diff -U0 "$base"...HEAD -- "$@" | grep -E '^\+' | grep -vE '^\+\+\+ '; }

titre "Périmètre (base $base)"
git diff --stat "$base"...HEAD | tail -n 25
# Fichiers suivis modifiés et non commités (les réglages locaux du porteur sont ignorés)
sale="$(git status --porcelain --untracked-files=no | grep -vE ' (\.env|config/reference\.php|public/config\.js)$' || true)"
if [ -n "$sale" ]; then
    echo "$sale"
    echec "modifications non commitées (les contrôles de build ci-dessous seraient faussés)"
else
    ok "arbre de travail propre"
fi
[ -z "$fichiers" ] && { echo "Aucune différence avec $base."; }

titre "Dépôt public : IP, secrets, ressources en ligne"
ip="$( { ajouts . ':!*.lock' ':!*package-lock.json' ':!public/interactifs' ':!public/build' ':!public/docs'; \
         git log --format=%B "$base"..HEAD; } \
       | grep -oE '\b([0-9]{1,3}\.){3}[0-9]{1,3}\b' | grep -vE '^(127\.0\.0\.1|0\.0\.0\.0)$' | sort -u || true)"
secret="$(ajouts . ':!*.lock' ':!*package-lock.json' ':!public/interactifs' ':!public/build' \
          | grep -nE 'BEGIN [A-Z ]*PRIVATE KEY|ghp_[A-Za-z0-9]{20,}|github_pat_|xkeysib-|sk-[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|(PASSWORD|SECRET|TOKEN|API_KEY)=[^ $%{]{8,}' \
          | grep -vE 'ChangeMe|change_me|exemple|example' || true)"
motif_cdn='https?://[^"'"'"' )]*(cdn|unpkg|jsdelivr|googleapis|gstatic|cdnjs|fontawesome)[^"'"'"' )]*'
vendor='public/interactifs/*/assets/vendor-*'
cdn="$(ajouts . ':!docs' ':!*.md' ':!*.lock' ':!*package-lock.json' ':!public/docs' ":!$vendor" \
       | grep -oE "$motif_cdn" | sort -u || true)"
# Bundle isolé d'un moteur tiers (#508) : son nom change à chaque build, et le code du moteur cite des adresses
# (documentation, licences). On ne compte que les adresses absentes des anciens bundles vendor-* du même interactif ;
# un bundle sans prédécesseur (nouveau moteur) est signalé en avertissement, le moteur restant isolé et vérifié par
# bin/check-interactifs.sh.
cdn_nouveau_moteur=""
while IFS= read -r bundle; do
    [ -n "$bundle" ] || continue
    dossier="$(dirname "$bundle")"
    anciens="$(git ls-tree --name-only "$base" -- "$dossier/" | grep -E '/vendor-[^/]*$' || true)"
    adresses="$(grep -oE "$motif_cdn" "$bundle" | sort -u || true)"
    [ -n "$adresses" ] || continue
    if [ -z "$anciens" ]; then
        cdn_nouveau_moteur+="$adresses"$'\n'
        continue
    fi
    deja="$(while IFS= read -r a; do git show "$base:$a" 2>/dev/null; done <<<"$anciens" | grep -oE "$motif_cdn" | sort -u || true)"
    cdn+="$(comm -23 <(echo "$adresses") <(echo "$deja"))"$'\n'
done < <(git diff --name-only --diff-filter=AMR "$base"...HEAD -- "$vendor")
cdn="$(grep -v '^$' <<<"$cdn" | sort -u || true)"
cdn_nouveau_moteur="$(grep -v '^$' <<<"$cdn_nouveau_moteur" | sort -u || true)"
[ -n "$ip" ] && { echo "Adresses IP ajoutées :"; echo "$ip"; echec "adresse IP dans le diff ou un message de commit"; } || ok "aucune adresse IP"
[ -n "$secret" ] && { echo "Secrets possibles (valeurs masquées) :"; sed -E 's/=.*/=***/' <<<"$secret"; echec "secret possible dans le diff"; } || ok "aucun secret repéré"
[ -n "$cdn" ] && { echo "Ressources en ligne :"; echo "$cdn"; echec "ressource en ligne ajoutée (CDN, polices…)"; } || ok "aucune ressource en ligne"
[ -n "$cdn_nouveau_moteur" ] && { echo "Adresses citées par un nouveau moteur tiers (vendor-*) :"; echo "$cdn_nouveau_moteur"; \
    avert "nouveau bundle vendor-* : vérifier qu'aucune de ces adresses n'est chargée"; }

titre "Thème : couleurs en dur"
# Seule exception : les définitions des variables `--adm-*` de l'admin, dans leur feuille (#776)
couleurs_css="$({ ajouts 'interactifs/*.css' 'templates/*.twig' 'assets/*.css' 'public/theme/*.css' ':!public/theme/navinum.css' ':!assets/styles/admin.css'; \
                  ajouts 'assets/styles/admin.css' | grep -vE '^\+\s*--adm-[a-z-]+:[^;]*;\s*$'; } \
                | grep -E '^\+\s*[a-z-]+\s*:[^;]*(#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\()|style="[^"]*(#[0-9a-fA-F]{3,8}\b|rgba?\()' \
                | grep -vE 'var\(--' || true)"
couleurs_js="$(ajouts 'interactifs/*/src/*' 'assets/controllers/*' ':!*.css' \
               | grep -E "['\"]#[0-9a-fA-F]{3,8}['\"]|rgba?\(" || true)"
[ -n "$couleurs_css" ] && { echo "$couleurs_css" | head -20; echec "couleur en dur dans une feuille de style ou un gabarit (variables --nv-*)"; } || ok "pas de couleur en dur (CSS, Twig)"
[ -n "$couleurs_js" ] && { echo "$couleurs_js" | head -20; avert "couleur en dur dans du JavaScript : à justifier (canvas, moteur 3D) ou passer par le thème"; }

titre "Garde-fous des interactifs"
if bin/check-interactifs.sh >/dev/null 2>&1; then ok "check-interactifs.sh"; else bin/check-interactifs.sh | tail -20; echec "check-interactifs.sh (accès directs interdits)"; fi
if bin/check-domaines.sh >/dev/null 2>&1; then ok "check-domaines.sh"; else bin/check-domaines.sh 2>&1 | tail -20; echec "check-domaines.sh (domaine réel dans un fichier suivi)"; fi
if node -e "
  const fs = require('fs'), path = require('path'), racine = 'public/interactifs';
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\$/;
  let ko = 0;
  for (const dossier of fs.readdirSync(racine)) {
    const d = path.join(racine, dossier);
    try {
      if (!uuid.test(dossier)) throw new Error('le dossier doit porter l\'UUID de l\'interactif');
      const m = JSON.parse(fs.readFileSync(path.join(d, 'navinum.json'), 'utf8'));
      if (m.id !== dossier) throw new Error('id du navinum.json différent du dossier');
      if (!fs.existsSync(path.join(d, (m.pointEntree || 'index.html').split('?')[0]))) throw new Error('page d\'entrée absente');
    } catch (e) { console.log(d + ' : ' + e.message); ko++; }
  }
  process.exit(ko ? 1 : 0);
"; then ok "manifestes de public/interactifs"; else echec "manifestes de public/interactifs"; fi

# Une seule version par jeu : celle du manifeste, recopiée dans package.json et package-lock.json (#569). Tous les jeux
# sont comparés, touchés ou non ; un moteur partagé (sans manifeste) garde sa propre version. Lecture sans node (absent
# du conteneur PHP des tests) : fichiers mis en forme par npm (2 espaces) ; une version illisible compte comme un écart.
valeur_version='"version": *"\([^"]*\)".*'
ecarts="$(for manifeste in interactifs/*/public/navinum.json; do
    [ -f "$manifeste" ] || continue
    jeu="${manifeste%/public/navinum.json}"
    attendue="$(sed -n "s/^  $valeur_version/\1/p" "$manifeste" | head -n 1)"
    comparer() {
        [ -n "$attendue" ] && [ "$2" = "$attendue" ] && return
        echo "$(basename "$jeu") : $1 en ${2:-version absente}, manifeste en ${attendue:-version absente}"
    }
    comparer package.json "$(sed -n "s/^  $valeur_version/\1/p" "$jeu/package.json" 2>/dev/null | head -n 1)"
    comparer package-lock.json "$(sed -n "s/^  $valeur_version/\1/p" "$jeu/package-lock.json" 2>/dev/null | head -n 1)"
    comparer 'package-lock.json (packages)' \
        "$(sed -n "/^    \"\": {/,/^    }/s/^      $valeur_version/\1/p" "$jeu/package-lock.json" 2>/dev/null | head -n 1)"
done)"
if [ -z "$ecarts" ]; then
    ok "versions des interactifs (package.json et package-lock.json = manifeste)"
else
    echo "$ecarts"
    echec "version d'un interactif différente de son manifeste (dans interactifs/<nom> : npm version <version du manifeste> --no-git-tag-version)"
fi

titre "Backend : migrations, variables d'environnement, tests, doc"
if touche '^src/Entity/' && ! touche '^migrations/'; then
    echec "entité modifiée sans migration (lancer doctrine:schema:validate)"
fi
for var in $(ajouts 'config' | grep -oE '%env\(([a-z]+:)*[A-Z0-9_]+\)%' | sed -E 's/%env\(([a-z]+:)*([A-Z0-9_]+)\)%/\2/' | sort -u); do
    grep -qE "^${var}=" .env || echec "variable d'environnement $var sans valeur par défaut dans .env"
done
if touche '^src/' && ! touche '^tests/'; then avert "src/ modifié sans test ajouté ou modifié (un bug = un test)"; fi
if touche '^(src|templates|assets|interactifs)/' && ! touche '^docs/projet/|README\.md$'; then
    avert "code modifié sans doc touchée (docs/projet/<domaine>.md, README du jeu)"
fi

if touche '^(assets|tests)/[Pp]ortail/'; then
    titre "JavaScript du portail"
    if node --test tests/Portail/*.test.mjs >/dev/null 2>&1; then ok "tests du chemin animé du portail"; else echec "tests du portail (node --test tests/Portail/*.test.mjs)"; fi
fi

lib_touchee=false
if touche '^assets/lib/navinum-api/(src|package\.json)'; then lib_touchee=true; fi
if $lib_touchee; then
    titre "Librairie @navinum/api"
    v_base="$(git show "$base":assets/lib/navinum-api/package.json | node -p 'JSON.parse(require("fs").readFileSync(0)).version')"
    v_tete="$(node -p 'require("./assets/lib/navinum-api/package.json").version')"
    [ "$v_base" != "$v_tete" ] && ok "version $v_base → $v_tete" || echec "version de la librairie non montée ($v_tete)"
    grep -qF "## [$v_tete]" assets/lib/navinum-api/CHANGELOG.md && ok "CHANGELOG $v_tete" || echec "pas d'entrée $v_tete dans le CHANGELOG"
    if touche '^assets/lib/navinum-api/src/modules/' && ! touche '^docs/projet/kit-developpeur\.md$'; then
        avert "module de la librairie modifié sans toucher docs/projet/kit-developpeur.md"
    fi
    if touche '^assets/lib/navinum-api/src/resources/'; then
        logique="$(ajouts 'assets/lib/navinum-api/src/resources' | grep -E '\b(if|switch|for|while)\b|\?.*:' || true)"
        [ -n "$logique" ] && { echo "$logique" | head -10; avert "logique ajoutée dans resources/ (appels HTTP seulement, logique dans modules/)"; }
    fi
    if $build; then
        if (cd assets/lib/navinum-api && npm ci --no-audit --no-fund >/dev/null && npm run -s build:dev >/dev/null && npm test --silent >/dev/null 2>&1); then
            ok "tests de la librairie"
        else
            echec "tests de la librairie (cd assets/lib/navinum-api && npm run build:dev && npm test)"
        fi
        if (cd assets/lib/navinum-api && npm run -s build >/dev/null 2>&1) && cmp -s assets/lib/navinum-api/dist/navinum-api.min.js public/build/navinum-api.js; then
            ok "bundle public/build/navinum-api.js à jour"
        else
            echec "public/build/navinum-api.js ne correspond pas au build (npm run build puis copie)"
        fi
        (cd assets/lib/navinum-api && npm run -s doc >/dev/null 2>&1)
        if [ -z "$(git status --porcelain public/docs/librairie)" ]; then ok "documentation générée à jour"; else echec "public/docs/librairie pas à jour (npm run doc, puis commit)"; fi
    fi
fi

# Interactifs à reconstruire : ceux dont les sources changent ; tous si la librairie ou le thème changent
projets="$(grep -oE '^interactifs/[^/]+/' <<<"$fichiers" | sort -u || true)"
if $lib_touchee || touche '^public/(build|theme)/'; then projets="$(ls -d interactifs/*/)"; fi
if [ -n "$projets" ]; then
    titre "Interactifs construits"
    for projet in $projets; do
        nom="$(basename "$projet")"
        [ -f "$projet/package.json" ] || continue
        if grep -q "^$projet" <<<"$fichiers" && [ -f "$projet/public/navinum.json" ] && [ "$nom" != modele ]; then
            v_b="$(git show "$base:${projet}public/navinum.json" 2>/dev/null | node -p 'JSON.parse(require("fs").readFileSync(0)).version' 2>/dev/null || echo nouveau)"
            v_t="$(node -p "require('./${projet}public/navinum.json').version")"
            [ "$v_b" = "$v_t" ] && avert "$nom : version du navinum.json non montée ($v_t), les nouvelles règles ne seront pas importées"
        fi
        if $build; then
            if (cd "$projet" && npm ci --no-audit --no-fund >/dev/null 2>&1 && npm run -s --if-present test >/dev/null 2>&1 && npm run -s --if-present build >/dev/null 2>&1); then
                ok "$nom : tests et build"
            else
                echec "$nom : tests ou build en échec (cd $projet && npm ci && npm test && npm run build)"
            fi
        fi
    done
    if $build; then
        if [ -z "$(git status --porcelain public/interactifs)" ]; then ok "builds commités à jour (public/interactifs)"; else git status --short public/interactifs | head; echec "build d'un interactif pas à jour ou non commité"; fi
        if bin/check-poids-interactifs.sh >/dev/null 2>&1; then ok "poids des interactifs"; else bin/check-poids-interactifs.sh | tail -10; echec "poids des interactifs"; fi
    fi
fi

titre "Résumé (à coller dans le ticket)"
echo "bin/verifier-pr.sh, base $base, $(git rev-parse --short HEAD)$($build || echo ', sans build')"
printf '%s\n' "${resume[@]}"
echo "→ $echecs échec(s), $avertissements avertissement(s)"
[ "$echecs" -eq 0 ]
