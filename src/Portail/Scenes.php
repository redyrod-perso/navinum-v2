<?php

namespace App\Portail;

use App\Entity\Exposition;
use App\Entity\Interactif;
use App\Entity\Media;
use App\Entity\ParcoursInteractif;
use App\Service\AdressesMedias;
use App\Service\MediasConfiguration;
use Doctrine\ORM\EntityManagerInterface;

/**
 * Scènes du portail animé (#597) : ce que le portail dessine dans l'anneau d'une exposition ou d'une étape. Une scène
 * est une donnée, jamais du HTML ni un script.
 *
 * Format (`Exposition.scene`, `ParcoursInteractif.scene`, et `x-navinum.scene` du `configSchema` d'un interactif) :
 * {
 *   "sol": {                                  // facultatif : image posée au sol
 *     "image": "/medias/2026/12/….webp",
 *     "cadrage": { "x": 10, "y": 0, "largeur": 80, "hauteur": 60 }   // facultatif, en % de l'image
 *   },
 *   "forme": "plat",                          // plat (défaut) ou globe
 *   "couleur": "#5cc2b5",                     // facultatif : couleur de la scène ; absente, celle du thème
 *   "objets": [                               // 0 à 5, debout sur les emplacements prévus ; sans objet : "sol" obligatoire
 *     { "image": "/medias/2026/12/….webp",    // détourée, PNG ou WebP
 *       "taille": 1,                          // 0,25 à 2 (défaut 1)
 *       "animation": "flotte" }               // une des ANIMATIONS (défaut aucune)
 *   ]
 * }
 * Images : adresses de la médiathèque ; dans un manifeste, chemins relatifs au dossier de l'interactif.
 *
 * Ordre de choix : une étape prend sa scène, sinon son image (#650), sinon la scène de son interactif, sinon l'image de
 * l'interactif ; une exposition prend sa scène, sinon son image. Sans rien de tout cela : scène neutre (le portail dessine une boussole).
 */
final class Scenes
{
    public const FORMES = ['plat', 'globe'];
    public const ANIMATIONS = ['aucune', 'flotte', 'balance', 'tourne', 'brille', 'traverse'];
    public const OBJETS_MAX = 5;
    public const TAILLE_MIN = 0.25;
    public const TAILLE_MAX = 2;
    /** Types d'image qui peuvent avoir un fond transparent, pour un objet détouré. */
    public const TYPES_OBJET = ['image/png', 'image/webp'];

    /** D'où vient la scène rendue par le catalogue. */
    public const ORIGINE_SCENE = 'scene';
    public const ORIGINE_INTERACTIF = 'interactif';
    public const ORIGINE_IMAGE = 'image';
    public const ORIGINE_NEUTRE = 'neutre';

    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly AdressesMedias $adresses,
        private readonly MediasConfiguration $medias,
    ) {
    }

    /**
     * Scène à dessiner pour une exposition, adresses absolues.
     *
     * @return array{origine: string, sol: ?array{image: string, cadrage: ?array<string, int|float>}, forme: string, couleur: ?string, objets: list<array{image: string, taille: int|float, animation: string}>}
     */
    public function pourExposition(Exposition $exposition): array
    {
        return $this->composee($exposition->getScene()) ?? $this->automatique($exposition);
    }

    /**
     * Scène à dessiner pour une étape, adresses absolues.
     *
     * @return array{origine: string, sol: ?array{image: string, cadrage: ?array<string, int|float>}, forme: string, couleur: ?string, objets: list<array{image: string, taille: int|float, animation: string}>}
     */
    public function pourEtape(ParcoursInteractif $etape): array
    {
        return $this->composee($etape->getScene()) ?? $this->automatique($etape);
    }

    /**
     * Scène choisie par le portail quand rien n'est composé : l'image de l'exposition ; ou, pour une étape, son image,
     * sinon la scène de son interactif, sinon l'image de l'interactif ; sans image, scène neutre.
     *
     * @return array{origine: string, sol: ?array{image: string, cadrage: ?array<string, int|float>}, forme: string, couleur: ?string, objets: list<array{image: string, taille: int|float, animation: string}>}
     */
    public function automatique(Exposition|ParcoursInteractif $cible): array
    {
        if ($cible instanceof Exposition) {
            return $this->depuisImage($cible->getLogo());
        }

        // L'image choisie pour l'étape passe avant la scène du jeu, la même dans toutes ses étapes
        return (null === $cible->getImage() ? $this->livree($cible->getInteractif()) : null) ?? $this->depuisImage($cible->getImageMontree());
    }

    /**
     * Erreurs d'une scène saisie : format, puis images présentes dans la médiathèque (PNG ou WebP pour un objet).
     *
     * @return array<string, string> champ (ex. `objets[0].image`, vide pour la scène entière) → message
     */
    public function erreurs(mixed $scene): array
    {
        $erreurs = self::erreursDeFormat($scene);
        $images = isset($erreurs['']) ? [] : self::images(isset($erreurs['objets']) ? ['objets' => []] + $scene : $scene);
        // Une image déjà refusée pour sa forme garde son premier message
        $images = array_diff_key($images, $erreurs);
        if ([] === $images) {
            return $erreurs;
        }
        $types = [];
        $fichiers = array_map(static fn (string $image): string => substr($image, \strlen(Media::DOSSIER_PUBLIC)), array_values(array_unique($images)));
        foreach ($this->em->getRepository(Media::class)->findBy(['fichier' => $fichiers]) as $media) {
            $types[$media->getAdresse()] = $media->getTypeMime();
        }
        foreach ($images as $champ => $image) {
            if (!isset($types[$image])) {
                $erreurs[$champ] = \sprintf('Image « %s » introuvable dans la médiathèque.', $image);
            } elseif ('sol.image' !== $champ && !\in_array($types[$image], self::TYPES_OBJET, true)) {
                $erreurs[$champ] = 'Un objet est une image détourée, au format PNG ou WebP.';
            }
        }

        return $erreurs;
    }

    /**
     * Erreurs de format d'une scène, sans vérifier que ses images existent.
     *
     * @param bool $livree true : scène d'un manifeste, images du dossier de l'interactif au lieu de la médiathèque
     *
     * @return array<string, string> champ → message
     */
    public static function erreursDeFormat(mixed $scene, bool $livree = false): array
    {
        if (!\is_array($scene) || ([] !== $scene && array_is_list($scene))) {
            return ['' => 'Une scène est un objet { sol, forme, couleur, objets }.'];
        }
        $erreurs = self::clesInconnues($scene, ['sol', 'forme', 'couleur', 'objets'], '');
        if (isset($scene['sol'])) {
            $erreurs += self::erreursDuSol($scene['sol'], $livree);
        }
        if (isset($scene['forme']) && !\in_array($scene['forme'], self::FORMES, true)) {
            $erreurs['forme'] = \sprintf('Forme inconnue (%s).', implode(' ou ', self::FORMES));
        }
        if (isset($scene['couleur']) && (!\is_string($scene['couleur']) || 1 !== preg_match('/^#[0-9a-f]{6}$/iD', $scene['couleur']))) {
            $erreurs['couleur'] = 'Couleur attendue au format #rrggbb.';
        }
        $objets = $scene['objets'] ?? [];
        if (!\is_array($objets) || !array_is_list($objets) || \count($objets) > self::OBJETS_MAX) {
            $erreurs['objets'] = \sprintf('Une scène a de 0 à %d objets.', self::OBJETS_MAX);

            return $erreurs;
        }
        if ([] === $objets && !isset($scene['sol'])) {
            $erreurs['objets'] = 'Une scène a une image au sol ou au moins un objet.';
        }
        foreach ($objets as $i => $objet) {
            $erreurs += self::erreursDunObjet($objet, "objets[$i]", $livree);
        }

        return $erreurs;
    }

    /**
     * Images d'une scène, même mal formée : champ (`sol.image`, `objets[0].image`) → valeur saisie.
     *
     * @param array<string, mixed>|null $scene
     *
     * @return array<string, string>
     */
    public static function images(?array $scene): array
    {
        $images = ['sol.image' => \is_array($scene['sol'] ?? null) ? $scene['sol']['image'] ?? null : null];
        foreach (\is_array($scene['objets'] ?? null) ? $scene['objets'] : [] as $i => $objet) {
            $images["objets[$i].image"] = \is_array($objet) ? $objet['image'] ?? null : null;
        }

        return array_filter($images, \is_string(...));
    }

    /**
     * Erreurs de la scène par défaut déclarée par un interactif (`x-navinum.scene`, à la racine du `configSchema`) :
     * son format seulement (import du manifeste, champ « Configuration » de l'admin).
     *
     * @return list<string>
     */
    public static function erreursDuSchema(array $schema): array
    {
        $scene = \is_array($schema['x-navinum'] ?? null) ? $schema['x-navinum']['scene'] ?? null : null;

        return null === $scene ? [] : self::messages(self::erreursDeFormat($scene, true), 'x-navinum.scene');
    }

    /**
     * Images de la scène déclarée par un interactif : fichiers présents dans son dossier, et d'un type accepté d'après
     * leur contenu (PNG ou WebP pour un objet). À appeler sur un schéma dont le format est accepté.
     *
     * @param string|null $dossier dossier des fichiers de l'interactif ; null s'il n'est pas hébergé par Navinum
     *
     * @return list<string>
     */
    public function erreursDesFichiers(array $schema, ?string $dossier): array
    {
        $erreurs = [];
        foreach (self::images($schema['x-navinum']['scene'] ?? null) as $champ => $image) {
            if (null !== ($erreur = $this->medias->erreurLivree($image, $dossier))) {
                $erreurs[$champ] = \sprintf('Image « %s » : %s.', $image, $erreur);
                continue;
            }
            $type = (new \finfo(\FILEINFO_MIME_TYPE))->file($dossier.'/'.$image);
            if ('sol.image' !== $champ && !\in_array($type, self::TYPES_OBJET, true)) {
                $erreurs[$champ] = 'Un objet est une image détourée, au format PNG ou WebP.';
            } elseif ('sol.image' === $champ && !str_starts_with((string) $type, 'image/')) {
                $erreurs[$champ] = \sprintf('Le fichier « %s » n\'est pas une image.', $image);
            }
        }

        return self::messages($erreurs, 'x-navinum.scene');
    }

    /**
     * Erreurs en une ligne chacune, avec le chemin complet du champ (ex. `scene.objets[0].image : …`).
     *
     * @param array<string, string> $erreurs champ → message
     *
     * @return list<string>
     */
    public static function messages(array $erreurs, string $racine): array
    {
        return array_map(static fn (string $champ, string $message): string => $racine.('' === $champ ? '' : '.'.$champ).' : '.$message, array_map(strval(...), array_keys($erreurs)), array_values($erreurs));
    }

    /** @return array<string, string> */
    private static function erreursDuSol(mixed $sol, bool $livree): array
    {
        if (!\is_array($sol) || ([] !== $sol && array_is_list($sol))) {
            return ['sol' => 'Le sol est un objet { image, cadrage }.'];
        }
        $erreurs = self::clesInconnues($sol, ['image', 'cadrage'], 'sol.');
        if (null !== ($erreur = self::erreurImage($sol['image'] ?? null, $livree))) {
            $erreurs['sol.image'] = $erreur;
        }
        if (!isset($sol['cadrage'])) {
            return $erreurs;
        }
        $c = $sol['cadrage'];
        if (!\is_array($c) || ([] !== $c && array_is_list($c))) {
            return $erreurs + ['sol.cadrage' => 'Le cadrage est un objet { x, y, largeur, hauteur }, en pourcentage de l\'image.'];
        }
        $erreurs += self::clesInconnues($c, ['x', 'y', 'largeur', 'hauteur'], 'sol.cadrage.');
        foreach (['x' => 0, 'y' => 0, 'largeur' => 1, 'hauteur' => 1] as $cle => $min) {
            if (!self::nombreEntre($c[$cle] ?? null, $min, 100)) {
                $erreurs["sol.cadrage.$cle"] = \sprintf('Nombre de %d à 100 attendu (pourcentage de l\'image).', $min);
            }
        }
        foreach (['x' => 'largeur', 'y' => 'hauteur'] as $debut => $cote) {
            if (!isset($erreurs["sol.cadrage.$debut"]) && !isset($erreurs["sol.cadrage.$cote"]) && $c[$debut] + $c[$cote] > 100) {
                $erreurs["sol.cadrage.$cote"] = \sprintf('Le cadrage sort de l\'image (%s + %s dépasse 100).', $debut, $cote);
            }
        }

        return $erreurs;
    }

    /** @return array<string, string> */
    private static function erreursDunObjet(mixed $objet, string $champ, bool $livree): array
    {
        if (!\is_array($objet) || ([] !== $objet && array_is_list($objet))) {
            return [$champ => 'Un objet de la scène a la forme { image, taille, animation }.'];
        }
        $erreurs = self::clesInconnues($objet, ['image', 'taille', 'animation'], $champ.'.');
        if (null !== ($erreur = self::erreurImage($objet['image'] ?? null, $livree))) {
            $erreurs[$champ.'.image'] = $erreur;
        } elseif ($livree && 1 !== preg_match('/\.(png|webp)$/iD', $objet['image'])) {
            $erreurs[$champ.'.image'] = 'Un objet est une image détourée, au format PNG ou WebP.';
        }
        if (isset($objet['taille']) && !self::nombreEntre($objet['taille'], self::TAILLE_MIN, self::TAILLE_MAX)) {
            $erreurs[$champ.'.taille'] = 'Taille attendue entre 0,25 et 2 (1 : taille normale).';
        }
        if (isset($objet['animation']) && !\in_array($objet['animation'], self::ANIMATIONS, true)) {
            $erreurs[$champ.'.animation'] = \sprintf('Animation inconnue (%s).', implode(', ', self::ANIMATIONS));
        }

        return $erreurs;
    }

    /** Forme de l'adresse d'une image : la raison du refus, ou null. */
    private static function erreurImage(mixed $image, bool $livree): ?string
    {
        if (!\is_string($image) || '' === $image) {
            return 'Une image est attendue.';
        }
        if ($livree) {
            $erreur = MediasConfiguration::erreurChemin($image);

            return null === $erreur ? null : \sprintf('Image « %s » : %s.', $image, $erreur);
        }

        return str_starts_with($image, Media::DOSSIER_PUBLIC) ? null : 'L\'image doit venir de la médiathèque.';
    }

    /**
     * @param list<string> $connues
     *
     * @return array<string, string>
     */
    private static function clesInconnues(array $valeur, array $connues, string $prefixe): array
    {
        $erreurs = [];
        foreach (array_diff(array_map(strval(...), array_keys($valeur)), $connues) as $cle) {
            $erreurs[$prefixe.$cle] = \sprintf('Clé inconnue (attendues : %s).', implode(', ', $connues));
        }

        return $erreurs;
    }

    private static function nombreEntre(mixed $valeur, int|float $min, int|float $max): bool
    {
        return (\is_int($valeur) || \is_float($valeur)) && $valeur >= $min && $valeur <= $max;
    }

    /** Scène enregistrée ; null si absente ou si son format n'est plus accepté (le choix suivant s'applique). */
    private function composee(?array $scene): ?array
    {
        if (null === $scene || [] !== self::erreursDeFormat($scene)) {
            return null;
        }

        return self::normaliser($scene, self::ORIGINE_SCENE, fn (string $image): string => (string) $this->adresses->absolue($image));
    }

    /** Scène par défaut livrée par un interactif hébergé (`x-navinum.scene` de son `configSchema`), ou null. */
    private function livree(Interactif $interactif): ?array
    {
        $scene = $interactif->getConfigSchema()['x-navinum']['scene'] ?? null;
        $dossier = $this->medias->adresseDossier($interactif);
        if (null === $scene || null === $dossier || [] !== self::erreursDeFormat($scene, true)) {
            return null;
        }

        return self::normaliser($scene, self::ORIGINE_INTERACTIF, static fn (string $image): string => $dossier.$image);
    }

    /** Scène automatique : l'image posée au sol, sans objet ; sans image, scène neutre. */
    private function depuisImage(?string $image): array
    {
        $adresse = $this->adresses->absolue($image);

        return [
            'origine' => null === $adresse ? self::ORIGINE_NEUTRE : self::ORIGINE_IMAGE,
            'sol' => null === $adresse ? null : ['image' => $adresse, 'cadrage' => null],
            'forme' => self::FORMES[0],
            'couleur' => null,
            'objets' => [],
        ];
    }

    /**
     * Toutes les clés présentes, valeurs par défaut comprises : le portail n'a rien à deviner.
     *
     * @param callable(string): string $adresse
     */
    private static function normaliser(array $scene, string $origine, callable $adresse): array
    {
        return [
            'origine' => $origine,
            'sol' => isset($scene['sol']) ? ['image' => $adresse($scene['sol']['image']), 'cadrage' => $scene['sol']['cadrage'] ?? null] : null,
            'forme' => $scene['forme'] ?? self::FORMES[0],
            'couleur' => isset($scene['couleur']) ? strtolower($scene['couleur']) : null,
            'objets' => array_map(static fn (array $objet): array => [
                'image' => $adresse($objet['image']),
                'taille' => $objet['taille'] ?? 1,
                'animation' => $objet['animation'] ?? self::ANIMATIONS[0],
            ], $scene['objets'] ?? []),
        ];
    }
}
