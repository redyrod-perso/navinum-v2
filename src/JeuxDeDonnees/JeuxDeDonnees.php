<?php

namespace App\JeuxDeDonnees;

use App\Entity\Exposition;
use App\Entity\Interactif;
use App\Entity\JeuDonneesElement;
use App\Entity\Medaille;
use App\Entity\Media;
use App\Entity\Organisateur;
use App\Entity\Parcours;
use App\Entity\ParcoursInteractif;
use App\Portail\Fiches;
use App\Portail\Portail;
use App\Portail\Scenes;
use App\Portail\Slugs;
use App\Entity\Typologie;
use App\Gamification\GamificationService;
use App\Service\ConfigSchema;
use App\Service\ManifestImporter;
use App\Service\MediaRefuse;
use App\Service\MediasConfiguration;
use App\Service\OngletsConfiguration;
use App\Service\Mediatheque;
use Doctrine\DBAL\ArrayParameterType;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\HttpFoundation\File\UploadedFile;
use Symfony\Component\Validator\Validator\ValidatorInterface;
use Symfony\Component\Yaml\Exception\ParseException;
use Symfony\Component\Yaml\Yaml;

/**
 * Jeux de données (#84) : contenus prêts à charger (démonstration, tests), décrits en YAML dans
 * `data/jeux/<nom>/jeu.yaml` avec leurs images.
 *
 * - **Sûr en production** : chaque élément créé est suivi (`JeuDonneesElement`) ; recharger un jeu met à jour ses
 *   propres éléments, le retirer les supprime tous, et rien d'autre n'est jamais modifié.
 * - **Partagé sans être modifié** : un interactif (désigné par son manifeste) ou une typologie qui existe déjà est
 *   utilisé tel quel et n'est jamais retiré ; s'il n'existe pas, le jeu le crée (et le retirera).
 * - **Conflits refusés** : une médaille ou un organisateur du même nom qui n'appartient pas au jeu bloque le
 *   chargement (aucune prise de contrôle de données existantes).
 * - Tout se fait dans une transaction ; `simuler` calcule le rapport sans rien écrire.
 *
 * Références entre éléments : `@type:cle` (ex. `@exposition:impressionnistes`, `@image:nympheas`). Dans une configuration,
 * `@image:cle` vaut pour les champs que le schéma de l'interactif déclare `navinum-media` (#631).
 */
final class JeuxDeDonnees
{
    /** Ordre de chargement (les références pointent vers les types précédents) ; retrait en ordre inverse. */
    private const TYPES = ['image', 'typologie', 'organisateur', 'interactif', 'exposition', 'parcours', 'medaille'];
    private const CLASSES = [
        'image' => Media::class,
        'typologie' => Typologie::class,
        'organisateur' => Organisateur::class,
        'interactif' => Interactif::class,
        'exposition' => Exposition::class,
        'parcours' => Parcours::class,
        'medaille' => Medaille::class,
    ];

    /** @var array<string, object> entités des éléments du jeu en cours, par `type:cle` */
    private array $entites = [];
    /** @var array<string, mixed> définition (YAML) du jeu en cours */
    private array $definition = [];
    /** @var array{crees: list<string>, misAJour: list<string>, partages: list<string>} */
    private array $rapport;
    private string $dossierJeu;

    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly ManifestImporter $manifestes,
        private readonly Mediatheque $mediatheque,
        private readonly MediasConfiguration $medias,
        private readonly Scenes $scenes,
        private readonly Fiches $fiches,
        private readonly ValidatorInterface $validateur,
        #[Autowire('%kernel.project_dir%')] private readonly string $racine,
        #[Autowire('%kernel.environment%')] private readonly string $environnement,
    ) {
    }

    /**
     * @return list<array{nom: string, titre: string, description: string, environnements: list<string>, charge: bool, elements: int}>
     */
    public function lister(): array
    {
        $jeux = [];
        foreach (glob($this->racine.'/data/jeux/*/jeu.yaml') ?: [] as $fichier) {
            $nom = basename(\dirname($fichier));
            $def = $this->lire($nom);
            $elements = $this->em->getRepository(JeuDonneesElement::class)->count(['jeu' => $nom]);
            $jeux[] = [
                'nom' => $nom,
                'titre' => (string) ($def['titre'] ?? $nom),
                'description' => (string) ($def['description'] ?? ''),
                'environnements' => array_values((array) ($def['environnements'] ?? [])),
                'charge' => $elements > 0,
                'elements' => $elements,
            ];
        }

        return $jeux;
    }

    /**
     * Charge (ou recharge) un jeu.
     *
     * @return array{crees: list<string>, misAJour: list<string>, partages: list<string>, avertissements: list<string>}
     *
     * @throws JeuInvalide jeu introuvable, interdit dans cet environnement, contenu invalide ou conflit
     */
    public function charger(string $nom, bool $simuler = false): array
    {
        $def = $this->lire($nom);
        $environnements = (array) ($def['environnements'] ?? []);
        if ([] !== $environnements && !\in_array($this->environnement, $environnements, true)) {
            throw new JeuInvalide(\sprintf('Le jeu « %s » n\'est pas prévu pour l\'environnement « %s » (%s).', $nom, $this->environnement, implode(', ', $environnements)));
        }

        $this->entites = [];
        $this->definition = $def;
        $this->rapport = ['crees' => [], 'misAJour' => [], 'partages' => [], 'avertissements' => []];
        $fichiersCrees = [];
        $parcoursAvant = $this->em->getRepository(Exposition::class)->nombresDeParcours(Exposition::PARCOURS_MAX);

        $this->em->beginTransaction();
        try {
            foreach (self::TYPES as $type) {
                foreach ((array) ($def[$type] ?? []) as $cle => $valeurs) {
                    $cle = (string) $cle;
                    if (!preg_match('/^[a-z0-9-]+$/', $cle)) {
                        throw new JeuInvalide(\sprintf('Clé « %s » invalide (minuscules, chiffres, tirets).', $cle));
                    }
                    $valeurs = \is_array($valeurs) ? $valeurs : [];
                    $entite = $this->element($nom, $type, $cle, $valeurs, $simuler, $fichiersCrees);
                    if (null !== $entite) {
                        $this->entites[$type.':'.$cle] = $entite;
                    }
                }
            }
            $this->em->flush();
            $this->refuserExpositionsPleines($parcoursAvant);
            if ($simuler) {
                $this->em->rollback();
                $this->nettoyerFichiers($fichiersCrees);
            } else {
                $this->em->commit();
            }
        } catch (\Throwable $e) {
            $this->em->rollback();
            $this->nettoyerFichiers($fichiersCrees);
            $this->em->clear();
            throw $e instanceof JeuInvalide ? $e : new JeuInvalide('Chargement impossible : '.$e->getMessage(), 0, $e);
        }
        $this->em->clear();

        return $this->rapport;
    }

    /**
     * Retire tout ce que le jeu a créé (images comprises), en ordre inverse de chargement.
     * En simulation, tout est fait dans une transaction annulée : rien n'est supprimé, ni en base ni sur le disque.
     *
     * @return list<string> éléments retirés (ou qui le seraient, en simulation)
     */
    public function retirer(string $nom, bool $simuler = false): array
    {
        $repo = $this->em->getRepository(JeuDonneesElement::class);
        $suivis = $repo->findBy(['jeu' => $nom]);
        $parType = [];
        foreach ($suivis as $suivi) {
            $parType[strstr($suivi->getCle(), ':', true)][] = $suivi;
        }

        $retires = [];
        $medias = [];
        $this->em->beginTransaction();
        try {
            foreach (array_reverse(self::TYPES) as $type) {
                foreach ($parType[$type] ?? [] as $suivi) {
                    $entite = $this->em->find($suivi->getClasse(), $suivi->getEntiteId());
                    if ($entite instanceof Medaille && null !== $autre = $this->autreInteractif($entite, $parType['interactif'] ?? [])) {
                        // Médaille commune (#502) encore donnée par un jeu qui reste : conservée, et suivie avec lui
                        $repreneur = $repo->findOneBy(['classe' => Interactif::class, 'entiteId' => $autre->getId()]);
                        if (null !== $repreneur) {
                            $this->suivreSansRapport($repreneur->getJeu(), $suivi->getCle(), $entite);
                        }
                        $this->em->remove($suivi);
                        continue;
                    }
                    if ($entite instanceof Media) {
                        $medias[] = $entite;
                    } elseif (null !== $entite) {
                        $this->em->remove($entite);
                    }
                    $this->em->remove($suivi);
                    $retires[] = $suivi->getCle();
                }
                $this->em->flush();
            }
            $simuler ? $this->em->rollback() : $this->em->commit();
        } catch (\Throwable $e) {
            $this->em->rollback();
            $this->em->clear();
            throw new JeuInvalide('Retrait impossible : '.$e->getMessage(), 0, $e);
        }
        if (!$simuler) {
            foreach ($medias as $media) {
                // Image encore utilisée ailleurs (configuration d'un autre jeu, médaille…) : conservée
                if ([] === $this->mediatheque->utilisations($media)) {
                    $this->mediatheque->supprimer($media);
                }
            }
        }
        $this->em->clear();

        return $retires;
    }

    /** @return array<string, mixed> */
    private function lire(string $nom): array
    {
        if (!preg_match('/^[a-z0-9-]+$/', $nom)) {
            throw new JeuInvalide(\sprintf('Nom de jeu « %s » invalide.', $nom));
        }
        $this->dossierJeu = $this->racine.'/data/jeux/'.$nom;
        $fichier = $this->dossierJeu.'/jeu.yaml';
        if (!is_file($fichier)) {
            throw new JeuInvalide(\sprintf('Jeu « %s » introuvable (%s).', $nom, 'data/jeux/'.$nom.'/jeu.yaml'));
        }
        try {
            $def = Yaml::parseFile($fichier);
        } catch (ParseException $e) {
            // Un message lisible (ligne de l'erreur) plutôt qu'une trace brute (#226)
            throw new JeuInvalide(\sprintf('data/jeux/%s/jeu.yaml mal formé : %s', $nom, $e->getMessage()), 0, $e);
        }

        return \is_array($def) ? $def : throw new JeuInvalide('jeu.yaml vide ou invalide.');
    }

    /**
     * @param array<string, mixed> $v
     * @param list<string>         $fichiersCrees
     */
    private function element(string $jeu, string $type, string $cle, array $v, bool $simuler, array &$fichiersCrees): ?object
    {
        $id = $type.':'.$cle;
        $suivi = $this->em->getRepository(JeuDonneesElement::class)->findOneBy(['jeu' => $jeu, 'cle' => $id]);
        $existante = null !== $suivi ? $this->em->find($suivi->getClasse(), $suivi->getEntiteId()) : null;
        if (null !== $suivi && null === $existante) {
            $this->em->remove($suivi); // supprimée à la main depuis : recréée
            $suivi = null;
        }

        // Éléments partagés : réutilisés tels quels s'ils existent déjà hors du jeu
        if (null === $existante && 'interactif' === $type) {
            $manifeste = $this->manifeste($v);
            $partage = $this->em->getRepository(Interactif::class)->findOneBy(['libelle' => $manifeste['libelle'] ?? null]);
            if (null !== $partage) {
                $this->verifierVersion($partage, $manifeste, $v, $id);
                $this->rapport['partages'][] = $id;

                return $partage;
            }
            [$interactif, , $importe] = $this->manifestes->import((string) json_encode($manifeste));
            $this->configurer($interactif, $v, $id);
            $this->suivre($jeu, $id, $interactif, true);
            // Médailles créées par l'import du manifeste (#169), et leurs images : elles appartiennent au jeu, qui les
            // retire avec l'interactif (retrait dans l'ordre inverse : médailles, puis images)
            foreach ($importe['medaillesCreees'] as $nom) {
                $medaille = $this->em->getRepository(Medaille::class)->findOneBy(['libelle' => $nom]);
                if (null === $medaille) {
                    continue;
                }
                $suffixe = $cle.'-'.substr(md5($nom), 0, 8);
                $this->suivreSansRapport($jeu, 'medaille:manifeste-'.$suffixe, $medaille);
                $image = $medaille->getImage();
                if (null !== $image && str_starts_with($image, Media::DOSSIER_PUBLIC)) {
                    $media = $this->em->getRepository(Media::class)->findOneBy(['fichier' => substr($image, \strlen(Media::DOSSIER_PUBLIC))]);
                    if (null !== $media) {
                        $this->suivreSansRapport($jeu, 'image:manifeste-'.$suffixe, $media);
                    }
                }
            }
            // Logo livré avec l'interactif et importé dans la médiathèque : retiré avec lui
            $logo = $interactif->getLogo();
            if (\in_array('Logo de l\'interactif', $importe['imagesImportees'], true) && null !== $logo && str_starts_with($logo, Media::DOSSIER_PUBLIC)) {
                $media = $this->em->getRepository(Media::class)->findOneBy(['fichier' => substr($logo, \strlen(Media::DOSSIER_PUBLIC))]);
                if (null !== $media) {
                    $this->suivreSansRapport($jeu, 'image:manifeste-'.$cle.'-logo', $media);
                }
            }
            $this->em->flush();

            return $interactif;
        }
        if (null === $existante && 'typologie' === $type) {
            $partage = $this->em->getRepository(Typologie::class)->findOneBy(['libelle' => $this->texte($v, 'libelle', $id)]);
            if (null !== $partage) {
                $this->rapport['partages'][] = $id;

                return $partage;
            }
        }
        // Médailles (#169) : une médaille déjà déclarée par le manifeste de l'interactif vient de l'import du manifeste
        // (une seule source, gérée ensuite dans l'admin) ; le jeu de données ne la redéclare pas
        if ('medaille' === $type && \in_array($this->texte($v, 'libelle', $id), $this->medaillesDuManifeste($v['interactif'] ?? null), true)) {
            throw new JeuInvalide(\sprintf('%s : « %s » est déjà déclarée dans le manifeste de l\'interactif (« gamification.medailles ») ; une seule source : retirez-la du jeu de données.', $id, $v['libelle']));
        }
        if (null === $existante && \in_array($type, ['medaille', 'organisateur'], true)) {
            $classe = self::CLASSES[$type];
            if (null !== $this->em->getRepository($classe)->findOneBy(['libelle' => $this->texte($v, 'libelle', $id)])) {
                throw new JeuInvalide(\sprintf('%s : « %s » existe déjà hors de ce jeu (conflit, rien n\'a été modifié).', $id, $v['libelle']));
            }
        }
        if (null !== $existante && 'interactif' === $type) {
            \assert($existante instanceof Interactif);
            $this->verifierVersion($existante, $this->manifeste($v), $v, $id);
            $this->rapport['misAJour'][] = $id; // interactif créé par le jeu : seule sa configuration est remise
            $this->configurer($existante, $v, $id);

            return $existante;
        }

        $entite = $existante ?? match ($type) {
            'image' => $this->image($v, $id, $fichiersCrees),
            'typologie' => new Typologie(),
            'organisateur' => new Organisateur(),
            'exposition' => new Exposition(),
            'parcours' => new Parcours(),
            'medaille' => new Medaille(),
        };
        $this->remplir($type, $entite, $v, $id);
        $this->em->persist($entite);
        if (null === $existante) {
            $this->em->flush();

            return $this->suivre($jeu, $id, $entite, false);
        }
        $this->rapport['misAJour'][] = $id;

        return $entite;
    }

    /**
     * Interactif, hors de ceux du jeu retiré, dont les règles donnent encore cette médaille ; null s'il n'y en a pas.
     *
     * @param list<JeuDonneesElement> $retires interactifs retirés avec le jeu
     */
    private function autreInteractif(Medaille $medaille, array $retires): ?Interactif
    {
        $autres = $this->em->getRepository(Interactif::class)->createQueryBuilder('i');
        if ([] !== $retires) {
            $ids = array_map(static fn (JeuDonneesElement $s): string => $s->getEntiteId()->toRfc4122(), $retires);
            $autres->where('i.id NOT IN (:ids)')->setParameter('ids', $ids, ArrayParameterType::STRING);
        }
        foreach ($autres->getQuery()->getResult() as $interactif) {
            if (\in_array($medaille->getLibelle(), GamificationService::medaillesCitees($interactif), true)) {
                return $interactif;
            }
        }

        return null;
    }

    /** Suivi d'une entité créée indirectement (par l'import d'un manifeste), retirée avec le jeu. */
    private function suivreSansRapport(string $jeu, string $id, object $entite): void
    {
        $this->em->persist(new JeuDonneesElement($jeu, $id, $entite::class, $entite->getId()));
    }

    private function suivre(string $jeu, string $id, object $entite, bool $flush): object
    {
        $this->em->persist(new JeuDonneesElement($jeu, $id, $entite::class, $entite->getId()));
        if ($flush) {
            $this->em->flush();
        }
        $this->rapport['crees'][] = $id;

        return $entite;
    }

    /** @param array<string, mixed> $v */
    private function remplir(string $type, object $e, array $v, string $id): void
    {
        switch ($type) {
            case 'image':
                \assert($e instanceof Media);
                $this->mediatheque->renseigner($e, array_intersect_key($v, array_flip(['titre', 'texteAlternatif', 'auteur', 'source', 'licence'])));
                break;
            case 'typologie':
                \assert($e instanceof Typologie);
                $e->setLibelle($this->texte($v, 'libelle', $id))->setDescription($v['description'] ?? null);
                break;
            case 'organisateur':
                \assert($e instanceof Organisateur);
                $e->setLibelle($this->texte($v, 'libelle', $id));
                break;
            case 'exposition':
                \assert($e instanceof Exposition);
                if (!\is_int($v['ordre'] ?? 0)) {
                    throw new JeuInvalide("$id : ordre : un nombre entier est attendu.");
                }
                $ordreActuel = $e->getOrdre();
                $e->setLibelle($this->texte($v, 'libelle', $id))
                    ->setOrdre($v['ordre'] ?? null)
                    ->setQuestion($v['question'] ?? null)
                    ->setReponse($v['reponse'] ?? null)
                    ->setSynopsis($v['synopsis'] ?? null)
                    ->setDescription($v['description'] ?? null)
                    ->setLogo($this->adresseImage($v['logo'] ?? null))
                    ->setUrlIllustration($this->adresseImage($v['illustration'] ?? null))
                    ->setScene($this->scene($v['scene'] ?? null, $id))
                    ->setPublics($v['publics'] ?? null)
                    ->setLangues($v['langues'] ?? null)
                    ->setStartAt(isset($v['debut']) ? new \DateTime((string) $v['debut']) : null)
                    ->setEndAt(isset($v['fin']) ? new \DateTime((string) $v['fin']) : null)
                    ->setOrganisateurEditeur($this->reference($v['editeur'] ?? null, 'organisateur'))
                    ->setOrganisateurDiffuseur($this->reference($v['diffuseur'] ?? null, 'organisateur'));
                $this->slug($e, $v, $id);
                foreach (['ordre', 'question', 'reponse'] as $champ) { // #598 : mêmes contrôles que dans l'admin
                    foreach ($this->validateur->validateProperty($e, $champ) as $violation) {
                        throw new JeuInvalide("$id : $champ : ".$violation->getMessage());
                    }
                }
                // L'ordre du jeu, une fois contrôlé, n'est qu'une valeur par défaut : celui de l'admin est gardé au rechargement
                $e->setOrdre($ordreActuel ?? $e->getOrdre());
                break;
            case 'parcours':
                \assert($e instanceof Parcours);
                $e->setLibelle($this->texte($v, 'libelle', $id))->setOrdre(isset($v['ordre']) ? (int) $v['ordre'] : null)
                    ->setImage($this->adresseImage($v['image'] ?? null));
                $this->slug($e, $v, $id);
                foreach ($e->getExpositions()->toArray() as $exposition) {
                    $e->removeExposition($exposition);
                }
                foreach ((array) ($v['expositions'] ?? []) as $ref) {
                    $e->addExposition($this->reference($ref, 'exposition'));
                }
                $this->placements($e, (array) ($v['interactifs'] ?? []), $id);
                break;
            case 'medaille':
                \assert($e instanceof Medaille);
                $e->setLibelle($this->texte($v, 'libelle', $id))
                    ->setDescription($v['description'] ?? null)
                    ->setConditionObtention($v['condition'] ?? null)
                    ->setIsUnique((bool) ($v['unique'] ?? true))
                    ->setImage($this->adresseImage($v['image'] ?? null))
                    ->setExposition($this->reference($v['exposition'] ?? null, 'exposition'))
                    ->setInteractif($this->reference($v['interactif'] ?? null, 'interactif'));
                break;
        }
    }

    /**
     * Configuration de l'interactif (#97, mode autonome) déclarée par le jeu (`configuration:`), validée par son
     * schéma. Seulement pour un interactif créé par le jeu : un interactif partagé n'est jamais modifié.
     *
     * @param array<string, mixed> $v
     */
    private function configurer(Interactif $interactif, array $v, string $id): void
    {
        if (!isset($v['configuration'])) {
            return;
        }
        $config = (array) $v['configuration'];
        $schema = $interactif->getConfigSchema();
        $config = $this->imagesDeConfiguration($schema, $config, $id, $interactif);
        if (\is_array($schema) && ConfigSchema::isSchema($schema)) {
            $erreurs = $this->erreursDeConfiguration($schema, $config, $interactif->getDefaultConfig(), $id, $interactif);
            if ([] !== $erreurs) {
                throw new JeuInvalide("$id : configuration invalide — ".implode(' ; ', \array_slice($erreurs, 0, 3)));
            }
        }
        $interactif->setConfiguration($config);
        $this->em->flush();
    }

    /**
     * Manifeste en base plus ancien que le fichier que le jeu désigne (#483) : la configuration serait validée avec
     * l'ancien schéma et les champs ajoutés depuis mal traités. Le jeu refuse de charger (aussi en simulation) et
     * donne la commande d'import ; il n'importe jamais lui-même un interactif partagé (jamais modifié).
     *
     * @param array<string, mixed> $manifeste
     * @param array<string, mixed> $v
     */
    private function verifierVersion(Interactif $interactif, array $manifeste, array $v, string $id): void
    {
        $attendue = \is_string($manifeste['version'] ?? null) ? trim($manifeste['version']) : '';
        if ('' === $attendue) {
            return;
        }
        $enBase = trim((string) $interactif->getVersion());
        if ('' !== $enBase && version_compare($enBase, $attendue, '>=')) {
            return;
        }
        throw new JeuInvalide(\sprintf(
            '%s : « %s » est en version %s en base, plus ancienne que celle du manifeste %s (%s). Importez d\'abord le manifeste : bin/console app:interactif:import %s',
            $id, $interactif->getLibelle(), '' === $enBase ? 'inconnue' : $enBase, $this->texte($v, 'manifeste', $id), $attendue, $this->texte($v, 'manifeste', $id),
        ));
    }

    /**
     * Erreurs d'une configuration déclarée par le jeu, avec les réglages communs que Navinum ajoute au schéma (onglet
     * Général de l'admin, #410) : ils se règlent aussi dans un jeu de données, avec les mêmes contrôles.
     *
     * @param array<string, mixed> $schema
     * @param array<string, mixed> $config
     * @param array<string, mixed> $base   valeurs reprises pour les réglages absents (défauts, ou celles de l'interactif)
     *
     * @return list<string>
     */
    private function erreursDeConfiguration(array $schema, array $config, array $base, string $id, Interactif $interactif): array
    {
        $complet = OngletsConfiguration::schemaComplet($schema);
        $this->refuserChampsInconnus(OngletsConfiguration::schemaDesChamps($schema), $config, $id, $interactif);

        return [
            ...ConfigSchema::validate($complet, ConfigSchema::merge((array) ConfigSchema::defaults($schema), $config)),
            ...OngletsConfiguration::erreursDesReglagesCommuns($schema, ConfigSchema::merge($base, $config)),
            ...$this->medias->erreurs($schema, $config, $interactif),
        ];
    }

    /**
     * `@image:cle` dans une configuration (#631) : remplacée par l'adresse de l'image, dans les champs que le schéma de
     * l'interactif déclare `navinum-media`. Clé inconnue, ou référence ailleurs que dans un champ image : chargement refusé,
     * avec le chemin du champ.
     *
     * @param array<string, mixed> $config
     *
     * @return array<string, mixed>
     */
    private function imagesDeConfiguration(mixed $schema, array $config, string $id, Interactif $interactif): array
    {
        $refuser = static fn (string $chemin, string $raison): never => throw new JeuInvalide(\sprintf('%s : configuration de « %s » : %s : %s', $id, $interactif->getLibelle(), $chemin, $raison));
        if (\is_array($schema) && ConfigSchema::isSchema($schema)) {
            $config = MediasConfiguration::parcourir($schema, $config, function (mixed $valeur, string $chemin) use ($refuser): mixed {
                if (!\is_string($valeur) || !str_starts_with($valeur, '@')) {
                    return $valeur;
                }
                try {
                    return $this->adresseImage($valeur);
                } catch (JeuInvalide $e) {
                    $refuser($chemin, $e->getMessage());
                }
            });
        }
        $chercher = static function (mixed $valeur, string $chemin) use (&$chercher, $refuser): void {
            if (\is_string($valeur) && str_starts_with($valeur, '@image:')) {
                $refuser($chemin, \sprintf('« %s » : le schéma de l\'interactif n\'attend pas une image de la médiathèque ici (« format » : « %s »).', $valeur, MediasConfiguration::FORMAT));
            }
            foreach (\is_array($valeur) ? $valeur : [] as $cle => $sous) {
                $chercher($sous, MediasConfiguration::sousChemin($chemin, $cle));
            }
        };
        $chercher($config, '');

        return $config;
    }

    /**
     * Champ de configuration que le schéma de l'interactif ne déclare pas (#483) : refusé plutôt qu'ignoré.
     *
     * @param array<string, mixed> $schema
     */
    private function refuserChampsInconnus(array $schema, mixed $config, string $id, Interactif $interactif): void
    {
        $inconnus = ConfigSchema::champsInconnus($schema, $config);
        if ([] !== $inconnus) {
            throw new JeuInvalide(\sprintf(
                '%s : configuration de « %s » : %s inconnu%s du schéma de l\'interactif (faute de frappe, ou manifeste en base à réimporter) — %s',
                $id, $interactif->getLibelle(), \count($inconnus) > 1 ? 'champs' : 'champ', \count($inconnus) > 1 ? 's' : '', implode(', ', \array_slice($inconnus, 0, 5)),
            ));
        }
    }

    /** Placements des interactifs dans un parcours : remplacés à chaque chargement, configuration validée. */
    private function placements(Parcours $parcours, array $placements, string $id): void
    {
        foreach ($parcours->getParcoursInteractifs()->toArray() as $placement) {
            $parcours->removeParcoursInteractif($placement);
        }
        $this->em->flush();
        foreach (array_values($placements) as $i => $p) {
            $interactif = $this->reference($p['interactif'] ?? null, 'interactif') ?? throw new JeuInvalide("$id : interactif manquant dans un placement.");
            $config = isset($p['config']) ? (array) $p['config'] : null;
            $schema = json_decode((string) $interactif->getVariable(), true);
            // Titre de l'étape (#464) : au niveau du placement ; l'ancienne `config.titre` est encore acceptée et déplacée
            [$ancienTitre, $sansTitre] = Portail::separerTitre($config, \is_array($schema) ? $schema : []);
            if ($sansTitre !== $config) {
                $this->rapport['avertissements'][] = \sprintf('%s : « titre » de l\'étape « %s » est à placer à côté de « config », plus dedans (déplacé).', $id, $interactif->getLibelle());
                $config = $sansTitre;
            }
            $titre = isset($p['titre']) ? (string) $p['titre'] : $ancienTitre;
            $config = null === $config ? null : $this->imagesDeConfiguration($schema, $config, $id, $interactif);
            if (null !== $config && \is_array($schema) && ConfigSchema::isSchema($schema)) {
                $erreurs = $this->erreursDeConfiguration($schema, $config, $interactif->getConfigurationEffective(), $id, $interactif);
                if ([] !== $erreurs) {
                    throw new JeuInvalide("$id : configuration de « {$interactif->getLibelle()} » invalide — ".implode(' ; ', \array_slice($erreurs, 0, 3)));
                }
            }
            $ici = \sprintf('%s, étape %d', $id, $i + 1);
            $etape = $parcours->addInteractif($interactif, $config)->setOrdre((int) ($p['ordre'] ?? $i + 1))->setTitre($titre)
                ->setImage($this->adresseImage($p['image'] ?? null))
                ->setScene($this->scene($p['scene'] ?? null, $ici));
            $this->fiche($etape, $p['fiche'] ?? null, $ici);
            $this->slug($etape, $p, $id);
        }
    }

    /**
     * Nombre maximal de parcours par exposition (#598), compté en base une fois tout le jeu écrit : ceux du jeu et ceux
     * ajoutés à la main dans l'admin. Une exposition qui dépassait déjà le maximum ne bloque pas le rechargement, tant
     * que le jeu n'y ajoute rien.
     *
     * @param array<string, int> $avant parcours par exposition avant le chargement
     */
    private function refuserExpositionsPleines(array $avant): void
    {
        $apres = $this->em->getRepository(Exposition::class)->nombresDeParcours(Exposition::PARCOURS_MAX + 1);
        foreach ($this->entites as $id => $e) {
            $nombre = $e instanceof Exposition ? $apres[$e->getId()->toRfc4122()] ?? 0 : 0;
            if ($nombre > 0 && $nombre > ($avant[$e->getId()->toRfc4122()] ?? 0)) {
                throw new JeuInvalide(\sprintf('%s : l\'exposition « %s » aurait %d parcours, %d au plus (parcours ajoutés dans l\'admin compris).', $id, $e->getLibelle(), $nombre, Exposition::PARCOURS_MAX));
            }
        }
    }

    /**
     * Adresse dans le portail (#399) donnée par le jeu (`slug`), sinon calculée à la création (`App\Portail\Slugs`)
     * et gardée aux chargements suivants.
     */
    private function slug(Exposition|Parcours|ParcoursInteractif $e, array $v, string $id): void
    {
        if (!isset($v['slug'])) {
            return;
        }
        $slug = (string) $v['slug'];
        if (1 !== preg_match('/^'.Slugs::FORMAT.'$/', $slug) || \strlen($slug) > Slugs::LONGUEUR || ($e instanceof Parcours && \in_array($slug, Slugs::RESERVES_PARCOURS, true))) {
            throw new JeuInvalide(\sprintf('%s : slug « %s » invalide (minuscules sans accent, chiffres et tirets ; « parcours » réservé).', $id, $slug));
        }
        $e->setSlug($slug);
    }

    /**
     * @param array<string, mixed> $v
     * @param list<string>         $fichiersCrees
     */
    private function image(array $v, string $id, array &$fichiersCrees): Media
    {
        $relatif = $this->texte($v, 'fichier', $id);
        $chemin = realpath($this->dossierJeu.'/'.$relatif);
        if (false === $chemin || !str_starts_with($chemin, realpath($this->dossierJeu).'/') || !is_file($chemin)) {
            throw new JeuInvalide("$id : fichier « $relatif » introuvable dans le jeu.");
        }
        try {
            $media = $this->mediatheque->enregistrer(new UploadedFile($chemin, basename($chemin), null, null, true), ['titre' => $v['titre'] ?? null]);
        } catch (MediaRefuse $e) {
            throw new JeuInvalide("$id : ".$e->getMessage(), 0, $e);
        }
        array_push($fichiersCrees, ...array_filter([$media->getFichier(), $media->getMiniature()]));

        return $media;
    }

    /** @param list<string> $fichiers */
    private function nettoyerFichiers(array $fichiers): void
    {
        $dossier = $this->mediatheque->dossier();
        foreach ($fichiers as $fichier) {
            @unlink($dossier.'/'.$fichier);
        }
    }

    /** `@type:cle` → entité du jeu (chargée plus tôt) ; null si vide. */
    private function reference(mixed $ref, string $typeAttendu): ?object
    {
        if (null === $ref || '' === $ref) {
            return null;
        }
        if (!\is_string($ref) || !preg_match('/^@([a-z]+):([a-z0-9-]+)$/', $ref, $m) || $m[1] !== $typeAttendu) {
            throw new JeuInvalide(\sprintf('Référence « %s » invalide (attendu : @%s:cle).', \is_scalar($ref) ? $ref : 'tableau', $typeAttendu));
        }

        return $this->entites[$m[1].':'.$m[2]] ?? throw new JeuInvalide(\sprintf('Référence « %s » inconnue (élément absent ou déclaré plus loin).', $ref));
    }

    /** `@image:cle` → adresse de l'image ; une adresse ordinaire est gardée telle quelle. */
    private function adresseImage(mixed $valeur): ?string
    {
        if (\is_string($valeur) && str_starts_with($valeur, '@')) {
            $media = $this->reference($valeur, 'image');
            \assert($media instanceof Media);

            return $media->getAdresse();
        }

        return null === $valeur || '' === $valeur ? null : (string) $valeur;
    }

    /**
     * Scène du portail (#597) d'une exposition ou d'un placement : `@image:cle` remplacée par l'adresse de l'image,
     * puis mêmes contrôles que dans l'admin. Null ou vide : scène automatique.
     *
     * @return array<string, mixed>|null
     */
    private function scene(mixed $scene, string $id): ?array
    {
        if (null === $scene || [] === $scene) {
            return null;
        }
        $resoudre = fn (mixed $image): mixed => \is_string($image) && str_starts_with($image, '@') ? $this->adresseImage($image) : $image;
        if (\is_array($scene) && isset($scene['sol']['image'])) {
            $scene['sol']['image'] = $resoudre($scene['sol']['image']);
        }
        foreach (\is_array($scene) && \is_array($scene['objets'] ?? null) ? $scene['objets'] : [] as $i => $objet) {
            if (isset($objet['image'])) {
                $scene['objets'][$i]['image'] = $resoudre($objet['image']);
            }
        }
        $erreurs = $this->scenes->erreurs($scene);
        if ([] !== $erreurs) {
            throw new JeuInvalide($id.' : '.implode(' ; ', \array_slice(Scenes::messages($erreurs, 'scene'), 0, 3)));
        }

        return $scene;
    }

    /**
     * Fiche du portail (#705) réglée sur un placement : `@image:cle` remplacée par l'adresse de l'image, puis mêmes
     * contrôles que dans l'admin. Null ou vide : la fiche livrée par le jeu.
     */
    private function fiche(ParcoursInteractif $etape, mixed $fiche, string $id): void
    {
        if (null === $fiche || [] === $fiche) {
            return;
        }
        $resoudre = function (mixed $bloc): mixed {
            if (\is_array($bloc) && \is_string($bloc['image'] ?? null) && str_starts_with($bloc['image'], '@')) {
                $bloc['image'] = $this->adresseImage($bloc['image']);
            }

            return $bloc;
        };
        if (\is_array($fiche)) {
            if (\is_array($fiche['etapes'] ?? null)) {
                $fiche['etapes'] = array_map($resoudre, $fiche['etapes']);
            }
            if (isset($fiche['arrivee'])) {
                $fiche['arrivee'] = $resoudre($fiche['arrivee']);
            }
        }
        $erreurs = $this->fiches->erreurs($fiche, $etape);
        if ([] !== $erreurs) {
            throw new JeuInvalide($id.' : '.implode(' ; ', \array_slice(Scenes::messages($erreurs, 'fiche'), 0, 3)));
        }
        $etape->setFiche($fiche);
    }

    /**
     * Libellés des médailles déclarées par le manifeste de l'interactif `@interactif:<clé>` de ce jeu.
     *
     * @return list<string>
     */
    private function medaillesDuManifeste(mixed $reference): array
    {
        if (!\is_string($reference) || !str_starts_with($reference, '@interactif:')) {
            return [];
        }
        $definition = $this->definition['interactif'][substr($reference, \strlen('@interactif:'))] ?? null;
        if (!\is_array($definition) || !isset($definition['manifeste'])) {
            return [];
        }
        $medailles = $this->manifeste($definition)['gamification']['medailles'] ?? [];

        return array_values(array_filter(array_map(fn ($m) => \is_array($m) ? trim((string) ($m['libelle'] ?? '')) : '', \is_array($medailles) ? $medailles : [])));
    }

    /** @param array<string, mixed> $v */
    private function manifeste(array $v): array
    {
        $relatif = $this->texte($v, 'manifeste', 'interactif');
        $chemin = realpath($this->racine.'/'.$relatif);
        if (false === $chemin || !str_starts_with($chemin, realpath($this->racine.'/public').'/') || !is_file($chemin)) {
            throw new JeuInvalide("Manifeste « $relatif » introuvable (attendu sous public/).");
        }
        $manifeste = json_decode((string) file_get_contents($chemin), true);

        return \is_array($manifeste) ? $manifeste : throw new JeuInvalide("Manifeste « $relatif » invalide.");
    }

    /** @param array<string, mixed> $v */
    private function texte(array $v, string $champ, string $id): string
    {
        $valeur = $v[$champ] ?? null;
        if (!\is_scalar($valeur) || '' === trim((string) $valeur)) {
            throw new JeuInvalide("$id : champ « $champ » obligatoire.");
        }

        return trim((string) $valeur);
    }
}
