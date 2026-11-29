<?php

namespace App\Service;

use App\Entity\Interactif;
use App\Entity\Media;
use Doctrine\ORM\EntityManagerInterface;

/**
 * Images de la médiathèque dans la configuration d'un interactif (#148).
 *
 * Un champ texte du JSON Schema déclaré `"format": "navinum-media"` désigne une image de la médiathèque :
 * - dans l'admin, l'éditeur de configuration propose la liste des images (`schemaEditeur()`, avec aperçu) ;
 * - à l'enregistrement, la valeur doit être l'adresse d'une image existante, ou vide (`erreurs()`) ;
 * - la configuration garde l'adresse relative (`/medias/…`, valable en ligne comme en réseau local) ; ce qui part vers
 *   les interactifs reçoit l'adresse absolue (`publique()`), comme les autres images (#83).
 */
final class MediasConfiguration
{
    public const FORMAT = 'navinum-media';

    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly AdressesMedias $adresses,
    ) {
    }

    /** Le nœud de schéma désigne-t-il une image de la médiathèque ? */
    public static function estMedia(array $schema): bool
    {
        return self::FORMAT === ($schema['format'] ?? null);
    }

    /**
     * Applique `$f` à chaque valeur d'un champ image de la configuration (le reste est inchangé).
     *
     * @param callable(mixed): mixed $f
     */
    public static function parcourir(array $schema, mixed $valeur, callable $f): mixed
    {
        if (self::estMedia($schema)) {
            return $f($valeur);
        }
        if (\is_array($valeur) && array_is_list($valeur) && [] !== $valeur) {
            $items = \is_array($schema['items'] ?? null) ? $schema['items'] : [];

            return array_map(static fn ($v) => self::parcourir($items, $v, $f), $valeur);
        }
        if (\is_array($valeur) && \is_array($schema['properties'] ?? null)) {
            foreach ($schema['properties'] as $nom => $sous) {
                if (\array_key_exists($nom, $valeur) && \is_array($sous)) {
                    $valeur[$nom] = self::parcourir($sous, $valeur[$nom], $f);
                }
            }
        }

        return $valeur;
    }

    /**
     * Configuration d'un interactif telle qu'elle part vers le navigateur : sans secrets (#98), images en adresse absolue.
     */
    public function publique(Interactif $interactif, array $config): array
    {
        $publique = $interactif->configurationPublique($config);
        $schema = $interactif->getConfigSchema();
        if (null === $schema || !ConfigSchema::isSchema($schema)) {
            return $publique;
        }
        $absolue = self::parcourir($schema, $publique, fn ($v) => \is_string($v) ? $this->adresses->absolue($v) : $v);

        return \is_array($absolue) ? $absolue : [];
    }

    /**
     * Erreurs des champs image : valeur qui n'est ni vide ni l'adresse d'une image de la médiathèque.
     *
     * @return list<string>
     */
    public function erreurs(array $schema, array $config): array
    {
        $erreurs = [];
        $connues = null;
        self::parcourir($schema, $config, function ($v) use (&$erreurs, &$connues) {
            if (null === $v || '' === $v) {
                return $v;
            }
            $connues ??= array_flip($this->adressesConnues());
            if (!\is_string($v) || !isset($connues[$v])) {
                $erreurs[] = \sprintf('Image « %s » introuvable dans la médiathèque.', \is_scalar($v) ? $v : json_encode($v));
            }

            return $v;
        });

        return $erreurs;
    }

    /**
     * Schéma pour l'éditeur de l'admin : chaque champ image devient une liste des images de la médiathèque (titre),
     * avec un aperçu de l'image choisie. Le schéma enregistré n'est pas modifié.
     */
    public function schemaEditeur(array $schema): array
    {
        $medias = null;
        $transformer = function (array $noeud) use (&$transformer, &$medias): array {
            if (self::estMedia($noeud)) {
                $medias ??= $this->em->getRepository(Media::class)->findBy([], ['titre' => 'ASC']);
                $noeud['enum'] = ['', ...array_map(static fn (Media $m) => $m->getAdresse(), $medias)];
                $noeud['options'] = ($noeud['options'] ?? []) + ['enum_titles' => ['— Aucune image —', ...array_map(static fn (Media $m) => $m->getTitre(), $medias)]];
                $noeud['links'] = [['rel' => 'Aperçu', 'href' => '{{self}}', 'mediaType' => 'image/*']];
                unset($noeud['format']);

                return $noeud;
            }
            if (\is_array($noeud['items'] ?? null)) {
                $noeud['items'] = $transformer($noeud['items']);
            }
            foreach (\is_array($noeud['properties'] ?? null) ? $noeud['properties'] : [] as $nom => $sous) {
                if (\is_array($sous)) {
                    $noeud['properties'][$nom] = $transformer($sous);
                }
            }

            return $noeud;
        };

        return $transformer($schema);
    }

    /** @return list<string> */
    private function adressesConnues(): array
    {
        return array_map(static fn (Media $m) => $m->getAdresse(), $this->em->getRepository(Media::class)->findAll());
    }
}
