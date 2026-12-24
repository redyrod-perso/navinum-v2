<?php

namespace App\Portail;

use App\Entity\Exposition;
use App\Entity\Media;
use App\Entity\ParcoursInteractif;
use App\Service\Mediatheque;
use Doctrine\ORM\EntityManagerInterface;

/**
 * Scène du portail saisie dans l'admin (#604) : passage entre la donnée enregistrée (format et contrôles : `Scenes`) et
 * les valeurs du formulaire `App\Form\SceneType`.
 *
 * Le cadrage du sol se règle par trois curseurs : `zoom` (1 : la partie que le portail montre de lui-même), `x` et `y`
 * (sa place dans l'image, de 0 à 100 %). Les proportions restent celles du portail à tous les zooms : rien ne saute au
 * premier cran. 100 %, centré : aucun cadrage enregistré, comme en automatique.
 */
final class SaisieDeScene
{
    public const AUTOMATIQUE = 'automatique';
    public const COMPOSEE = 'composee';

    public const ZOOM_MAX = 8;
    public const PAS_ZOOM = 0.05;
    public const PAS_PLACE = 5;
    /** Écrasement d'un cercle au sol, vu par la caméra du portail : `SINUS` de assets/portail/chemin/camera.js. */
    private const INCLINAISON = 0.68;
    private const SANS_CADRAGE = ['zoom' => 1.0, 'x' => 50, 'y' => 50];

    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly Mediatheque $mediatheque,
    ) {
    }

    /**
     * Valeurs du formulaire. Sans scène composée, il est déjà rempli avec l'image actuelle posée au sol : c'est de là que
     * part une scène composée.
     *
     * @return array{mode: string, sol: array{image: ?string, zoom: float, x: int, y: int}, forme: string, couleur: ?string, objets: list<array{image: ?string, taille: int|float, animation: string}>}
     */
    public function valeurs(Exposition|ParcoursInteractif $cible): array
    {
        $scene = $cible->getScene();
        if (null === $scene || [] !== Scenes::erreursDeFormat($scene)) {
            // Une scène dont le format n'est plus accepté est ignorée par le portail : elle n'est pas montrée ici non plus
            $image = $cible instanceof Exposition ? $cible->getLogo() : $cible->getInteractif()->getLogo();
            $scene = null === $this->media($image) ? [] : ['sol' => ['image' => $image]];
            $mode = self::AUTOMATIQUE;
        }

        return [
            'mode' => $mode ?? self::COMPOSEE,
            'sol' => ['image' => $scene['sol']['image'] ?? null] + $this->curseurs($scene['sol'] ?? null),
            'forme' => $scene['forme'] ?? Scenes::FORMES[0],
            'couleur' => $scene['couleur'] ?? null,
            'objets' => array_map(static fn (array $objet): array => [
                'image' => $objet['image'],
                'taille' => $objet['taille'] ?? 1,
                'animation' => $objet['animation'] ?? Scenes::ANIMATIONS[0],
            ], $scene['objets'] ?? []),
        ];
    }

    /**
     * Scène composée à partir des valeurs envoyées, à contrôler par `Scenes::erreurs()`.
     *
     * @param array<string, mixed>      $valeurs voir `valeurs()`
     * @param array<string, mixed>|null $avant   scène enregistrée : curseurs laissés en place, son cadrage est gardé tel quel
     *
     * @return array<string, mixed>
     */
    public function scene(array $valeurs, ?array $avant = null): array
    {
        $scene = [];
        $image = trim((string) ($valeurs['sol']['image'] ?? ''));
        if ('' !== $image) {
            $cadrage = $this->cadrage($image, $valeurs['sol'], \is_array($avant['sol'] ?? null) ? $avant['sol'] : null);
            $scene['sol'] = ['image' => $image] + (null === $cadrage ? [] : ['cadrage' => $cadrage]);
        }
        $scene['forme'] = $valeurs['forme'] ?? Scenes::FORMES[0];
        if ('' !== ($couleur = trim((string) ($valeurs['couleur'] ?? '')))) {
            $scene['couleur'] = $couleur;
        }
        $scene['objets'] = array_map(static fn (array $objet): array => [
            'image' => trim((string) ($objet['image'] ?? '')),
            'taille' => is_numeric($objet['taille'] ?? 1) ? (float) ($objet['taille'] ?? 1) : $objet['taille'],
            'animation' => $objet['animation'] ?? Scenes::ANIMATIONS[0],
        ], array_values($valeurs['objets'] ?? []));

        return $scene;
    }

    /**
     * Sol enregistré, avec ses curseurs : tant qu'on ne touche ni à l'un ni aux autres, l'aperçu garde son cadrage, comme
     * `scene()`.
     *
     * @return array{image: string, cadrage: ?array<string, int|float>, zoom: float, x: int, y: int}|null
     */
    public function solEnregistre(?array $scene): ?array
    {
        return isset($scene['sol']) && [] === Scenes::erreursDeFormat($scene)
            ? ['image' => $scene['sol']['image'], 'cadrage' => $scene['sol']['cadrage'] ?? null] + $this->curseurs($scene['sol'])
            : null;
    }

    /**
     * Objets dont l'image n'a pas de fond transparent : leur rectangle se verra dans le portail.
     *
     * @return list<int> rangs, à partir de 0
     */
    public function objetsAvecFond(?array $scene): array
    {
        $rangs = [];
        foreach (\is_array($scene['objets'] ?? null) ? array_values($scene['objets']) : [] as $rang => $objet) {
            $media = $this->media(\is_array($objet) && \is_string($objet['image'] ?? null) ? $objet['image'] : null);
            if (null !== $media && \in_array($media->getTypeMime(), Scenes::TYPES_OBJET, true) && false === $this->mediatheque->aUnFondTransparent($media)) {
                $rangs[] = $rang;
            }
        }

        return $rangs;
    }

    /**
     * Curseurs qui correspondent au cadrage d'un sol, au pas du formulaire.
     *
     * @return array{zoom: float, x: int, y: int}
     */
    private function curseurs(?array $sol): array
    {
        if (!isset($sol['cadrage'])) {
            return self::SANS_CADRAGE;
        }
        $c = $sol['cadrage'];
        [$largeur, $hauteur] = $this->partieEntiere($sol['image']);
        $place = static fn (int|float $debut, int|float $cote): int => $cote >= 100 ? 50
            : (int) (self::PAS_PLACE * round(min(100, 100 * $debut / (100 - $cote)) / self::PAS_PLACE));
        $zoom = min($largeur / $c['largeur'], $hauteur / $c['hauteur']);

        return [
            'zoom' => round(self::PAS_ZOOM * round(max(1, min(self::ZOOM_MAX, $zoom)) / self::PAS_ZOOM), 2),
            'x' => $place($c['x'], $c['largeur']),
            'y' => $place($c['y'], $c['hauteur']),
        ];
    }

    /**
     * Cadrage d'après les curseurs : une partie de l'image, en pourcentage de ses côtés ; null pour laisser faire le portail.
     *
     * @return array{x: int|float, y: int|float, largeur: int|float, hauteur: int|float}|null
     */
    private function cadrage(string $image, array $valeurs, ?array $solAvant): ?array
    {
        $borne = static fn (mixed $v, int|float $defaut, int|float $min, int|float $max): float => is_numeric($v) ? max($min, min($max, (float) $v)) : $defaut;
        $saisis = [
            'zoom' => $borne($valeurs['zoom'] ?? null, 1, 1, self::ZOOM_MAX),
            'x' => $borne($valeurs['x'] ?? null, 50, 0, 100),
            'y' => $borne($valeurs['y'] ?? null, 50, 0, 100),
        ];
        // Un cadrage écrit à la main (jeu de données) est plus fin que les curseurs : non touchés, ils le gardent
        if ($image === ($solAvant['image'] ?? null) && $saisis == $this->curseurs($solAvant)) {
            return $solAvant['cadrage'] ?? null;
        }
        if ($saisis == self::SANS_CADRAGE) {
            return null;
        }
        $cote = static fn (float $entier): float => max(1, round($entier / $saisis['zoom'], 2));
        $debut = static fn (float $place, float $cote): float => floor($place * (100 - $cote)) / 100;
        [$l, $h] = array_map($cote, $this->partieEntiere($image));

        return ['x' => $debut($saisis['x'], $l), 'y' => $debut($saisis['y'], $h), 'largeur' => $l, 'hauteur' => $h];
    }

    /**
     * Partie de l'image que le portail montre sans cadrage, en pourcentage de ses côtés : `cadrerSol()` de
     * assets/portail/chemin/scene.js.
     *
     * @return array{float, float}
     */
    private function partieEntiere(string $image): array
    {
        [$largeur, $hauteur] = $this->dimensions($image);
        $rapport = max(1, min(1 / sin(self::INCLINAISON), $largeur / $hauteur));

        return [100 * min($largeur, $hauteur * $rapport) / $largeur, 100 * min($hauteur, $largeur / $rapport) / $hauteur];
    }

    /** @return array{int, int} côtés de l'image ; inconnus (SVG, image retirée) : comme un carré */
    private function dimensions(string $image): array
    {
        $media = $this->media($image);

        return [$media?->getLargeur() ?: 1, $media?->getHauteur() ?: 1];
    }

    private function media(?string $adresse): ?Media
    {
        return null !== $adresse && str_starts_with($adresse, Media::DOSSIER_PUBLIC)
            ? $this->em->getRepository(Media::class)->findOneBy(['fichier' => substr($adresse, \strlen(Media::DOSSIER_PUBLIC))])
            : null;
    }
}
