<?php

namespace App\Service;

use App\Entity\Interactif;
use App\Entity\Media;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

/**
 * Images de la médiathèque dans la configuration d'un interactif (#148).
 *
 * Un champ texte du JSON Schema déclaré `"format": "navinum-media"` désigne une image de la médiathèque :
 * - dans l'admin, l'éditeur de configuration propose la liste des images (`schemaEditeur()`, avec aperçu) ;
 * - à l'enregistrement, la valeur doit être l'adresse d'une image existante, ou vide (`erreurs()`) ;
 * - la configuration garde l'adresse relative (`/medias/…`, valable en ligne comme en réseau local) ; ce qui part vers
 *   les interactifs reçoit l'adresse absolue (`publique()`), comme les autres images (#83).
 *
 * Le champ est trouvé partout où le schéma permet de le déclarer ({@see ParcoursSchema}, #594) ; ailleurs (`oneOf`…), il
 * échapperait à tout ce qui précède, donc `erreursDuSchema()` refuse le schéma.
 *
 * Image livrée avec le jeu (#183) : la valeur peut aussi être un chemin relatif au dossier d'un interactif hébergé
 * (`images/x.jpg`), le plus souvent la valeur par défaut du manifeste. Une valeur qui commence par `/` est une adresse
 * de la médiathèque ; toute autre valeur est un chemin livré, refusé s'il a un schéma (`http:`, `data:`…), sort du
 * dossier (`..`), ou si le fichier n'existe pas dans `public/interactifs/<id>/`. Les interactifs le reçoivent en
 * adresse absolue sur le domaine des interactifs : `INTERACTIFS_URL/interactifs/<id>/images/x.jpg`.
 *
 * Images d'un texte mis en forme (#578, `navinum-texte`) : le texte ne garde que l'identifiant de l'image, qui doit
 * exister (`erreurs()`) ; les interactifs reçoivent les adresses à part (`adressesDesTextes()`).
 */
final class MediasConfiguration
{
    public const FORMAT = 'navinum-media';

    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly AdressesMedias $adresses,
        #[Autowire('%kernel.project_dir%')] private readonly string $racine,
        #[Autowire('%env(INTERACTIFS_URL)%')] private readonly string $interactifsUrl,
    ) {
    }

    /** Le nœud de schéma désigne-t-il une image de la médiathèque ? */
    public static function estMedia(array $schema): bool
    {
        return self::FORMAT === ($schema['format'] ?? null);
    }

    /**
     * Erreurs de déclaration des champs image d'un schéma, avec leur chemin (`scenes[].image`).
     *
     * @return list<string>
     */
    public static function erreursDuSchema(array $schema): array
    {
        $erreurs = [];
        ParcoursSchema::declarations($schema, static function (array $noeud, string $chemin, bool $horsPortee, array $ecrit) use (&$erreurs): null {
            $ici = '' === $chemin ? 'configuration' : $chemin;
            if (isset($ecrit['$ref']) && self::estMedia($ecrit)) {
                $erreurs[] = "$ici : « format » est ignoré à côté de « \$ref », à placer dans la définition";
            }
            if ($horsPortee && self::estMedia($noeud)) {
                $erreurs[] = ParcoursSchema::messageHorsPortee($ici, self::FORMAT);
            }

            return null;
        });

        return array_values(array_unique($erreurs));
    }

    /**
     * Applique `$f` à chaque valeur d'un champ image de la configuration (le reste est inchangé).
     *
     * @param array                          $schema schéma de `$valeur`
     * @param callable(mixed, string): mixed $f      reçoit la valeur et son chemin (`scenes[0].image`)
     * @param array|null                     $racine schéma complet, pour suivre les `$ref` (défaut : `$schema`)
     * @param string                         $chemin chemin de `$valeur`, vide pour toute la configuration
     */
    public static function parcourir(array $schema, mixed $valeur, callable $f, ?array $racine = null, string $chemin = ''): mixed
    {
        $racine ??= $schema;
        $schema = ParcoursSchema::resoudre($racine, $schema);
        if (self::estMedia($schema)) {
            return $f($valeur, $chemin);
        }
        foreach (\is_array($valeur) ? ParcoursSchema::enfants($racine, $schema, $valeur) : [] as $cle => $sous) {
            $valeur[$cle] = self::parcourir($sous, $valeur[$cle], $f, $racine, self::sousChemin($chemin, $cle));
        }

        return $valeur;
    }

    /** Chemin d'un enfant : `scenes`, puis `scenes[0]`, puis `scenes[0].image`. */
    public static function sousChemin(string $chemin, int|string $cle): string
    {
        return match (true) {
            \is_int($cle) => $chemin."[$cle]",
            '' === $chemin => $cle,
            default => "$chemin.$cle",
        };
    }

    /**
     * Configuration d'un interactif telle qu'elle part vers le navigateur : sans secrets (#98), images en adresse absolue.
     *
     * @param array|null $schema schéma d'origine d'une configuration gardée (#821) : ses secrets sont retirés aussi, même si le
     *                           jeu, mis à jour depuis, ne les connaît plus
     */
    public function publique(Interactif $interactif, array $config, ?array $schema = null): array
    {
        $publique = $interactif->configurationPublique($config);
        if (null !== $schema) {
            $publique = ConfigSchema::sansSecrets($schema, $publique);
            $publique = \is_array($publique) ? $publique : [];
        }
        $schema ??= $interactif->getConfigSchema();
        if (null === $schema || !ConfigSchema::isSchema($schema)) {
            return $publique;
        }
        $absolue = self::parcourir($schema, $publique, fn ($v) => match (true) {
            !\is_string($v) || '' === $v => $v,
            self::estMediatheque($v) => $this->adresses->absolue($v),
            // Image livrée : servie depuis le dossier de l'interactif, sur le domaine des interactifs (#183)
            $interactif->isHeberge() && null === self::erreurChemin($v) => rtrim($this->interactifsUrl, '/').$interactif->getDossier().$v,
            default => $v,
        });

        return \is_array($absolue) ? $absolue : [];
    }

    /**
     * Images citées par les textes mis en forme (#578) d'une configuration publique : identifiant → adresse absolue.
     * Une image supprimée depuis n'y est pas.
     *
     * @param array      $publique configuration rendue par `publique()` (les textes secrets n'y sont plus)
     * @param array|null $schema   celui donné à `publique()`
     *
     * @return array<string, string>
     */
    public function adressesDesTextes(Interactif $interactif, array $publique, ?array $schema = null): array
    {
        $schema ??= $interactif->getConfigSchema();
        $ids = null !== $schema && ConfigSchema::isSchema($schema) ? TextesConfiguration::medias($schema, $publique) : [];

        return array_map(fn (Media $m): string => (string) $this->adresses->absolue($m->getAdresse()), $this->parIdentifiant($ids));
    }

    /**
     * Adresse du dossier d'un interactif hébergé sur le domaine des interactifs, d'où se chargent ses images livrées
     * (aperçu dans l'admin, #465) ; null s'il n'est pas hébergé par Navinum.
     */
    public function adresseDossier(?Interactif $interactif): ?string
    {
        return null !== $interactif && $interactif->isHeberge() ? rtrim($this->interactifsUrl, '/').$interactif->getDossier() : null;
    }

    /**
     * Erreurs des champs image : valeur qui n'est ni vide, ni l'adresse d'une image de la médiathèque, ni une image
     * livrée dans le dossier de l'interactif (hébergé par Navinum).
     *
     * @return list<string>
     */
    public function erreurs(array $schema, array $config, ?Interactif $interactif = null): array
    {
        return array_column($this->erreursParChamp($schema, $config, $interactif), 'message');
    }

    /**
     * Les mêmes, avec le chemin du réglage en cause (#824) ; null pour l'image d'un texte mis en forme.
     *
     * @return list<array{message: string, chemin: ?list<string>}>
     */
    public function erreursParChamp(array $schema, array $config, ?Interactif $interactif = null): array
    {
        $chemins = [];
        $valeurs = $this->erreursValeurs($schema, $schema, $config, $this->dossier($interactif), $chemins);

        return [
            ...array_map(static fn (string $message, string $chemin): array => ['message' => $message, 'chemin' => preg_split('/[.\[\]]+/', $chemin, -1, \PREG_SPLIT_NO_EMPTY) ?: null], $valeurs, $chemins),
            ...array_map(static fn (string $message): array => ['message' => $message, 'chemin' => null], $this->erreursTextes(TextesConfiguration::medias($schema, $config))),
        ];
    }

    /**
     * Erreurs des valeurs par défaut des champs image d'un schéma (import du manifeste) : mêmes règles que `erreurs()`.
     * `$dossier` : dossier des fichiers de l'interactif (null : pas d'image livrée possible).
     *
     * @return list<string>
     */
    public function erreursDesDefauts(array $schema, ?string $dossier): array
    {
        $erreurs = [];
        foreach (self::defauts($schema) as [$noeud, $defaut]) {
            $erreurs = [...$erreurs, ...$this->erreursValeurs($schema, $noeud, $defaut, $dossier)];
        }
        array_push($erreurs, ...$this->erreursTextes(TextesConfiguration::mediasDesDefauts($schema)));

        return array_values(array_unique($erreurs));
    }

    /**
     * Forme d'un chemin d'image livrée (sans regarder le disque) : la raison du refus, ou null s'il est acceptable.
     * Chemin relatif au dossier de l'interactif, sans schéma, sans `..`, sans `\`, ni `?` ou `#`.
     */
    public static function erreurChemin(string $chemin): ?string
    {
        return match (true) {
            1 === preg_match('#^[a-z][a-z0-9+.-]*:#i', $chemin) => 'une adresse (http:, data:…) n\'est pas acceptée, seulement une image de la médiathèque ou un chemin du dossier du jeu',
            str_starts_with($chemin, '/') || str_starts_with($chemin, '\\') => 'chemin absolu : il doit être relatif au dossier du jeu (ex. images/photo.jpg)',
            1 === preg_match('#(^|[/\\\\])\.\.([/\\\\]|$)#', $chemin) => 'le chemin sort du dossier du jeu (..)',
            1 === preg_match('#[\\\\?\#\x00-\x1f]#', $chemin) => 'caractère interdit dans le chemin (\\, ?, # ou caractère de contrôle)',
            default => null,
        };
    }

    /** Une adresse de la médiathèque commence par `/` (et pas `//`, adresse d'un autre site). */
    private static function estMediatheque(string $valeur): bool
    {
        return str_starts_with($valeur, '/') && !str_starts_with($valeur, '//');
    }

    /**
     * @param array $racine schéma complet
     * @param array $schema schéma de `$config`
     * @param list<string> $chemins reçoit le chemin de chaque erreur
     *
     * @return list<string>
     */
    private function erreursValeurs(array $racine, array $schema, mixed $config, ?string $dossier, array &$chemins = []): array
    {
        $erreurs = [];
        $connues = null;
        self::parcourir($schema, $config, function ($v, string $chemin) use (&$erreurs, &$connues, &$chemins, $dossier) {
            if (null === $v || '' === $v) {
                return $v;
            }
            if (\is_string($v) && !self::estMediatheque($v) && !str_starts_with($v, '//')) {
                if (null !== ($erreur = $this->erreurLivree($v, $dossier))) {
                    $erreurs[] = \sprintf('Image « %s » : %s.', $v, $erreur);
                    $chemins[] = $chemin;
                }

                return $v;
            }
            $connues ??= array_flip($this->adressesConnues());
            if (!\is_string($v) || !isset($connues[$v])) {
                $erreurs[] = \sprintf('Image « %s » introuvable dans la médiathèque.', \is_scalar($v) ? $v : json_encode($v));
                $chemins[] = $chemin;
            }

            return $v;
        }, $racine);

        return $erreurs;
    }

    /**
     * Images de textes mis en forme (#578) absentes de la médiathèque.
     *
     * @param list<string> $ids
     *
     * @return list<string>
     */
    private function erreursTextes(array $ids): array
    {
        return array_map(static fn (string $id): string => \sprintf('Image « %s » d\'un texte introuvable dans la médiathèque.', $id), array_values(array_diff($ids, array_keys($this->parIdentifiant($ids)))));
    }

    /**
     * @param list<string> $ids
     *
     * @return array<string, Media>
     */
    private function parIdentifiant(array $ids): array
    {
        $medias = [];
        foreach ([] === $ids ? [] : $this->em->getRepository(Media::class)->findBy(['id' => $ids]) as $media) {
            $medias[$media->getId()->toRfc4122()] = $media;
        }

        return $medias;
    }

    /**
     * Image livrée : forme du chemin, puis fichier présent dans le dossier de l'interactif (sans en sortir). La raison
     * du refus, ou null.
     */
    public function erreurLivree(string $chemin, ?string $dossier): ?string
    {
        if (null !== ($erreur = self::erreurChemin($chemin))) {
            return $erreur;
        }
        $base = null !== $dossier ? realpath($dossier) : false;
        if (false === $base) {
            return 'image livrée impossible, l\'interactif n\'est pas hébergé par Navinum (ou son dossier est absent)';
        }
        $fichier = realpath($base.'/'.$chemin);
        if (false === $fichier || !str_starts_with($fichier, $base.\DIRECTORY_SEPARATOR) || !is_file($fichier)) {
            return 'fichier introuvable dans le dossier du jeu';
        }

        return null;
    }

    /** Dossier des fichiers d'un interactif hébergé (`public/interactifs/<id>`), null sinon. */
    private function dossier(?Interactif $interactif): ?string
    {
        return null !== $interactif && $interactif->isHeberge() ? $this->racine.'/public'.rtrim($interactif->getDossier(), '/') : null;
    }

    /**
     * Valeurs par défaut d'un schéma, avec leur nœud : [nœud, défaut] pour chaque `default` (objets et listes compris),
     * dans la définition d'une `$ref` comme à côté d'elle ({@see ConfigSchema::defaults()} lit ce dernier).
     *
     * @return list<array{0: array, 1: mixed}>
     */
    private static function defauts(array $schema): array
    {
        $trouves = [];
        ParcoursSchema::declarations($schema, static function (array $noeud, string $chemin, bool $horsPortee, array $ecrit) use (&$trouves): bool {
            foreach ($horsPortee ? [] : (isset($ecrit['$ref']) ? [$ecrit, $noeud] : [$noeud]) as $n) {
                if (\array_key_exists('default', $n)) {
                    $trouves[] = [$noeud, $n['default']];
                }
            }

            return !$horsPortee;
        });

        return $trouves;
    }

    /** Adresses de la médiathèque citées par les valeurs par défaut du schéma (#612). @return list<string> */
    public static function mediasDesDefauts(array $schema): array
    {
        $adresses = [];
        foreach (self::defauts($schema) as [$noeud, $defaut]) {
            self::parcourir($noeud, $defaut, static function ($v) use (&$adresses) {
                if (\is_string($v) && self::estMediatheque($v)) {
                    $adresses[$v] = true;
                }

                return $v;
            });
        }

        return array_keys($adresses);
    }

    /** Images livrées citées par les valeurs par défaut du schéma (liste de l'admin). @return list<string> */
    private static function imagesLivrees(array $schema): array
    {
        $chemins = [];
        foreach (self::defauts($schema) as [$noeud, $defaut]) {
            self::parcourir($noeud, $defaut, function ($v) use (&$chemins) {
                if (\is_string($v) && '' !== $v && !self::estMediatheque($v) && null === self::erreurChemin($v)) {
                    $chemins[$v] = true;
                }

                return $v;
            }, $schema);
        }

        return array_keys($chemins);
    }

    /**
     * Schéma pour l'éditeur de l'admin : chaque champ image devient une liste : les images livrées avec le jeu (citées
     * par les valeurs par défaut du manifeste, #183, ou déjà choisies dans `$config`, #631 : absentes de la liste, elles
     * seraient perdues à l'enregistrement), puis celles de la médiathèque (titre), avec un aperçu de l'image choisie. Le
     * schéma enregistré n'est pas modifié.
     *
     * @param array $config configuration montrée par le formulaire
     */
    public function schemaEditeur(array $schema, ?Interactif $interactif = null, array $config = []): array
    {
        $medias = null;
        $dossier = $this->dossier($interactif);
        $livrees = null !== $dossier ? self::imagesLivrees($schema) : [];
        if (null !== $dossier) {
            self::parcourir($schema, $config, function (mixed $v) use (&$livrees, $dossier): mixed {
                if (\is_string($v) && '' !== $v && !\in_array($v, $livrees, true) && null === $this->erreurLivree($v, $dossier)) {
                    $livrees[] = $v;
                }

                return $v;
            });
        }
        $transformer = function (array $noeud) use (&$transformer, &$medias, $livrees): array {
            if (self::estMedia($noeud)) {
                $medias ??= $this->em->getRepository(Media::class)->findBy([], ['titre' => \SortDirection::Ascending]);
                $noeud['enum'] = ['', ...$livrees, ...array_map(static fn (Media $m) => $m->getAdresse(), $medias)];
                $noeud['options'] = ($noeud['options'] ?? []) + ['enum_titles' => [
                    '— Aucune image —',
                    ...array_map(static fn (string $c) => 'Image livrée avec le jeu : '.$c, $livrees),
                    ...array_map(static fn (Media $m) => $m->getTitre(), $medias),
                ]];
                $noeud['links'] = [['rel' => 'Aperçu', 'href' => '{{self}}', 'mediaType' => 'image/*']];
                unset($noeud['format']);
                $noeud['x-navinum'] = ['media' => true] + (\is_array($noeud['x-navinum'] ?? null) ? $noeud['x-navinum'] : []); // image pour l'aperçu du jeu (#580)

                return $noeud;
            }

            return ParcoursSchema::surSousSchemas($noeud, $transformer);
        };

        return $transformer($schema);
    }

    /**
     * Images proposées à l'éditeur dédié d'un interactif (#411, `api.editeur.choisirMedia`) : celles livrées avec le jeu
     * (citées par les valeurs par défaut du schéma, #183), puis celles de la médiathèque. `valeur` est ce que garde la
     * configuration, `adresse` l'adresse absolue pour l'afficher (la page de l'éditeur est sur une autre origine),
     * `id` l'identifiant à citer dans un texte mis en forme (#578, null pour une image livrée avec le jeu).
     *
     * @return list<array{valeur: string, titre: string, adresse: string, type: ?string, id: ?string}>
     */
    public function catalogue(array $schema, Interactif $interactif): array
    {
        $livrees = null !== $this->dossier($interactif) ? self::imagesLivrees($schema) : [];
        $base = rtrim($this->interactifsUrl, '/').$interactif->getDossier();

        return [
            ...array_map(static fn (string $c) => ['valeur' => $c, 'titre' => 'Image livrée avec le jeu : '.$c, 'adresse' => $base.$c, 'type' => null, 'id' => null], $livrees),
            ...array_map(fn (Media $m) => ['valeur' => $m->getAdresse(), 'titre' => $m->getTitre(), 'adresse' => (string) $this->adresses->absolue($m->getAdresse()), 'type' => $m->getTypeMime(), 'id' => $m->getId()->toRfc4122()],
                $this->em->getRepository(Media::class)->findBy([], ['titre' => \SortDirection::Ascending])),
        ];
    }

    /**
     * Images proposées à l'éditeur d'un texte mis en forme de l'admin (#580) : identifiant cité par le texte, miniature à
     * montrer, et texte de remplacement connu de la médiathèque, repris comme proposition.
     *
     * @return list<array{id: string, titre: string, adresse: string, alt: string}>
     */
    public function pourLesTextes(): array
    {
        return array_map(static fn (Media $m) => ['id' => $m->getId()->toRfc4122(), 'titre' => $m->getTitre(), 'adresse' => $m->getAdresseMiniature(), 'alt' => (string) $m->getTexteAlternatif()],
            $this->em->getRepository(Media::class)->findBy([], ['titre' => \SortDirection::Ascending]));
    }

    /**
     * Miniature de chaque image de la médiathèque qui en a une, par adresse (#823) : les choix en vignettes ne chargent pas les originaux.
     *
     * @return array<string, string>
     */
    public function miniatures(): array
    {
        $miniatures = [];
        foreach ($this->em->getRepository(Media::class)->findAll() as $media) {
            if ($media->getAdresseMiniature() !== $media->getAdresse()) {
                $miniatures[$media->getAdresse()] = $media->getAdresseMiniature();
            }
        }

        return $miniatures;
    }

    /** @return list<string> */
    private function adressesConnues(): array
    {
        return array_map(static fn (Media $m) => $m->getAdresse(), $this->em->getRepository(Media::class)->findAll());
    }
}
