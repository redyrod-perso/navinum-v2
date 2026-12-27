#!/bin/sh
# Garde-fou de la CI : poids des interactifs construits (public/interactifs/<id>/), #232.
#
# Chaque build est commité dans le dossier de son jeu, sans cache commun : un moteur de jeu (Phaser, PixiJS,
# Babylon.js) est recopié dans chaque jeu qui l'utilise, et une borne ou un téléphone le télécharge en entier au premier
# lancement.
# Limites, en octets (fichiers non compressés, tels que commités) :
# - MOTEUR_MAX : chaque fichier du moteur de jeu isolé par manualChunks, assets/vendor-<moteur>-<hash>.js, <moteur>
#   dans la liste MOTEURS de bin/check-interactifs.sh
#   (mesuré le 01/12 avec Vite 6.4.6 : Phaser 4.2.1 = 1 684 942, Phaser 3.90.0 = 1 481 792, PixiJS 8.23.0 = 629 000) ;
#   un moteur peut avoir son propre plafond (fonction plafond_moteur) :
#   - MOTEUR_MAX_BABYLON : moteur 3D Babylon.js, #372 (Babylon.js 9.39, imports ciblés : 1,64 Mo sans chargeur de
#     modèles, 2,98 Mo avec le chargeur glTF de base, 686 Ko une fois compressé ; 4,06 Mo avec tout
#     @babylonjs/loaders/glTF/2.0, à éviter ; essai du kit le 10/12 : 3 022 768) ;
# - JS_MAX : tout le reste du JavaScript du build (code du jeu, React…) ; 500 000 jusqu'au 27/12, relevé à 1 000 000 par le
#   porteur (#683) : WorldTrip, avec les plans de ses trois villes, en pèse près de 500 000, et maigrir coûtait plus que servir ;
# - BUILD_MAX : tout le dossier (pages, scripts, images, sons, polices). Les médias lourds (photos d'œuvres, vidéos)
#   n'ont pas leur place dans le build : ils viennent de la médiathèque, par la configuration du jeu.
# Relever une limite = la changer ici, avec la raison, dans une PR relue (et docs/projet/kit-developpeur.md).
#
# Usage : bin/check-poids-interactifs.sh   (code de sortie 1 si une limite est dépassée)
cd "$(dirname "$0")/.." || exit 2

MOTEUR_MAX=2000000
MOTEUR_MAX_BABYLON=3500000
JS_MAX=1000000
BUILD_MAX=10000000

# Moteurs reconnus : la même liste que le garde-fou des appels directs (une seule source)
MOTEURS=$(sed -n "s/^MOTEURS='\(.*\)'$/\1/p" bin/check-interactifs.sh)
[ -n "$MOTEURS" ] || { echo "Liste MOTEURS introuvable dans bin/check-interactifs.sh"; exit 2; }

# Plafond (octets) d'un fichier du moteur nommé en argument
plafond_moteur() {
    case "$1" in
        babylon) echo "$MOTEUR_MAX_BABYLON" ;;
        *) echo "$MOTEUR_MAX" ;;
    esac
}

# Somme des tailles (octets) des fichiers lus sur l'entrée standard, un chemin par ligne
somme() {
    total=0
    while IFS= read -r f; do
        total=$((total + $(wc -c < "$f")))
    done
    echo "$total"
}

erreurs=''
for dossier in public/interactifs/*/; do
    [ -d "$dossier" ] || continue
    dossier=${dossier%/}
    build=$(find "$dossier" -type f | somme)
    moteurs=''
    moteur=0
    for m in $MOTEURS; do
        fichiers=$(find "$dossier/assets" -path "$dossier/assets/vendor-$m-*.js" -type f 2>/dev/null | tr '\n' ' ')
        moteurs="$moteurs $fichiers"
        plafond=$(plafond_moteur "$m")
        for f in $fichiers; do
            taille=$(wc -c < "$f")
            moteur=$((moteur + taille))
            if [ "$taille" -gt "$plafond" ]; then
                erreurs="$erreurs$f : moteur de $taille octets (limite $plafond)\n"
            fi
        done
    done
    js=$(find "$dossier" -type f \( -name '*.js' -o -name '*.mjs' \) | while IFS= read -r f; do
        case " $moteurs " in *" $f "*) ;; *) echo "$f" ;; esac
    done | somme)
    if [ "$js" -gt "$JS_MAX" ]; then
        erreurs="$erreurs$dossier : $js octets de JavaScript hors moteur (limite $JS_MAX)\n"
    fi
    if [ "$build" -gt "$BUILD_MAX" ]; then
        erreurs="$erreurs$dossier : build de $build octets (limite $BUILD_MAX)\n"
    fi
    echo "$dossier : build $build, JavaScript $js, moteur $moteur"
done

if [ -n "$erreurs" ]; then
    echo "Interactifs trop lourds (voir la section « Moteurs de jeu » de docs/projet/kit-developpeur.md) :"
    printf '%b' "$erreurs"
    exit 1
fi
echo "Interactifs : poids dans les limites (moteur $MOTEUR_MAX, Babylon.js $MOTEUR_MAX_BABYLON, JavaScript $JS_MAX, build $BUILD_MAX octets)."
