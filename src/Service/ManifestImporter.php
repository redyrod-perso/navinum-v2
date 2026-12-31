<?php

namespace App\Service;

use App\Entity\Interactif;
use App\Entity\Media;
use App\Entity\Medaille;
use App\Gamification\RulesSchema;
use App\Portail\Credits;
use App\Portail\Fiches;
use App\Portail\Scenes;
use App\Repository\InteractifRepository;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\HttpFoundation\File\UploadedFile;
use Symfony\Component\Uid\Uuid;

/**
 * Enregistre un interactif à partir de son manifeste `navinum.json`.
 *
 * Format attendu :
 * {
 *   "id": "01a1ff1a-…",                // UUID de l'interactif, le même dans tous les environnements (#116)
 *   "libelle": "Chasse aux indices", "version": "1.0.0", "editeur": "…", "description": "…",
 *   "source_type": "html5",
 *   "pointEntree": "index.html",       // interactif hébergé : public/interactifs/<id>/<pointEntree>
 *   "url": "https://jeu.exemple.org/", // OU interactif externe : adresse de lancement
 *   "credits": [{"titre": "…", "auteur": "…", "source": "https://…", "licence": "CC BY-SA 4.0"}], // voir App\Portail\Credits
 *   "events": [{"type": "jeu.termine", "description": "…"}],
 *   "configSchema": { JSON Schema avec valeurs default },
 *   "gamification": {
 *     "regles": { "xp": […], "medailles": […] },            // règles par défaut (voir RulesSchema)
 *     "medailles": [{ "libelle": "Sans faute", "description": "…", "condition": "…", "unique": true,
 *                     "image": "medailles/sans-faute.png", "texteAlternatif": "…" }]
 *   }
 * }
 * L'interactif est retrouvé par son `id` (créé avec cet identifiant s'il n'existe pas), ou à défaut par son libellé.
 * Emplacement : `url` → externe ; sinon, avec un `id` → hébergé par Navinum dans le dossier de son identifiant.
 *
 * Règles de gamification : jamais d'écrasement des réglages de l'admin. Un interactif sans règles reçoit celles
 * du manifeste ; un interactif qui en a déjà reçoit **seulement les clés absentes** (ex. une nouvelle règle
 * `scoreSession` apportée par une nouvelle version du manifeste). Une clé présente, même vide, est conservée.
 * **Nouvelle version** (#185) : quand la `version` du manifeste diffère de celle de l'interactif, les règles nouvelles
 * sont aussi ajoutées une à une dans les listes existantes : une règle XP dont l'`evenement` n'a encore aucune règle,
 * une règle de médaille pour une `medaille` qui n'en a pas, une entrée absente de `attribuables` ou `scoreSession`.
 * Rien n'est modifié ni retiré ; à version égale, une règle supprimée dans l'admin n'est donc jamais remise.
 *
 * Images par défaut des champs `navinum-media` du schéma (#183) : vide, adresse de la médiathèque, ou chemin d'une image
 * livrée dans le dossier de l'interactif (`MediasConfiguration::erreursDesDefauts()`) ; sinon l'import échoue.
 *
 * Scène par défaut du portail (#597, `x-navinum.scene` du schéma, format de `App\Portail\Scenes`) : ses images sont dans
 * le dossier de l'interactif, et y restent ; scène mal formée, image absente ou d'un autre type : l'import échoue.
 *
 * Fiche du portail (#705, `x-navinum.fiche` du schéma, format de `App\Portail\Fiches`) : textes et images livrés par le jeu,
 * remplacés à chaque import ; ceux que le musée a réglés sur une étape (`ParcoursInteractif.fiche`) ne changent jamais.
 *
 * Image des médailles (#147) : `image` est un chemin relatif au dossier de l'interactif (`public/interactifs/<id>/`,
 * ou le dossier du manifeste passé en paramètre), importé dans la médiathèque avec les mêmes contrôles qu'un envoi
 * dans l'admin (format, poids, dimensions). Seulement pour une médaille créée : jamais d'écrasement d'une médaille
 * existante ni de son image. Une image introuvable ou refusée fait échouer l'import (rien n'est enregistré).
 */
final class ManifestImporter
{
    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly InteractifRepository $interactifs,
        private readonly Mediatheque $mediatheque,
        private readonly MediasConfiguration $medias,
        private readonly Scenes $scenes,
        private readonly Fiches $fiches,
        #[Autowire('%kernel.project_dir%')] private readonly string $racine,
    ) {
    }

    /**
     * @param bool        $simulation true : rien n'est enregistré, seul le rapport est calculé (`--dry-run`)
     * @param string|null $dossier    Dossier des fichiers de l'interactif (images des médailles) ; par défaut
     *                                `public/interactifs/<id>` d'un interactif hébergé
     *
     * Médailles (#169) : le manifeste est la seule déclaration des médailles d'un interactif ; l'import crée celles qui
     * n'existent pas encore et ne modifie jamais une médaille existante (l'admin fait foi ensuite).
     *
     * Rapport (#226) : en plus de ce qui est fait, ce que l'import **n'applique pas** et qui mérite un regard :
     * `reglesNonAppliquees` (règles du manifeste absentes ou différentes de celles gardées par l'interactif, au format
     * de `reglesAjoutees`), `medaillesPartagees` (médaille du manifeste déjà rattachée à un autre interactif : elle
     * n'est ni recréée ni rattachée à celui-ci) et `configurationsInvalides` (configuration de l'interactif ou d'une
     * étape qui ne respecte plus le nouveau schéma ; rien n'est modifié).
     *
     * Médaille commune à plusieurs jeux (#502, `partagee: true`) : chacun la déclare, le premier importé la crée, sans la
     * rattacher à un interactif ; elle n'est donc pas signalée dans `medaillesPartagees`.
     *
     * @return array{0: ?Interactif, 1: bool, 2: array{libelle: string, reglesAjoutees: list<string>, reglesNonAppliquees: list<string>, medaillesCreees: list<string>, medaillesExistantes: list<string>, medaillesPartagees: list<string>, imagesImportees: list<string>, configurationsInvalides: list<string>, avertissements: list<string>}}
     *         l'interactif (null en simulation d'une création), true s'il est (ou serait) créé, et le rapport
     *
     * @throws \InvalidArgumentException si le manifeste est invalide
     */
    public function import(string $json, ?Interactif $target = null, bool $simulation = false, ?string $dossier = null): array
    {
        $manifest = json_decode($json, true);
        if (!\is_array($manifest)) {
            throw new \InvalidArgumentException('Le manifeste n\'est pas un JSON valide : '.json_last_error_msg());
        }
        $libelle = trim((string) ($manifest['libelle'] ?? ''));
        if ('' === $libelle) {
            throw new \InvalidArgumentException('Le manifeste doit contenir "libelle".');
        }
        $schema = $manifest['configSchema'] ?? null;
        if (null !== $schema && [] !== ($erreursSchema = ConfigSchema::erreursDuSchema($schema))) {
            throw new \InvalidArgumentException('"configSchema" : '.implode(' ; ', $erreursSchema));
        }

        $credits = $manifest['credits'] ?? null;
        if (null !== $credits && [] !== ($erreursCredits = Credits::erreurs($credits))) {
            throw new \InvalidArgumentException('"credits" : '.implode(' ; ', $erreursCredits));
        }

        $gamification = $manifest['gamification'] ?? null;
        if (null !== $gamification) {
            if (!\is_array($gamification)) {
                throw new \InvalidArgumentException('"gamification" doit être un objet { regles, medailles }.');
            }
            $errors = RulesSchema::validate($gamification['regles'] ?? ['xp' => [], 'medailles' => []]);
            if ([] !== $errors) {
                throw new \InvalidArgumentException('Règles de gamification invalides : '.implode(' ; ', $errors));
            }
        }

        $id = $manifest['id'] ?? null;
        if (null !== $id && (!\is_string($id) || !Uuid::isValid($id))) {
            throw new \InvalidArgumentException('"id" doit être un UUID (identifiant de l\'interactif).');
        }
        $id = null === $id ? null : Uuid::fromString($id);
        $url = isset($manifest['url']) && \is_string($manifest['url']) && '' !== trim($manifest['url']) ? trim($manifest['url']) : null;
        $pointEntree = $manifest['pointEntree'] ?? null;
        if (null !== $pointEntree && (!\is_string($pointEntree) || !Interactif::pointEntreeValide(ltrim(trim($pointEntree), '/')))) {
            throw new \InvalidArgumentException('"pointEntree" doit être un chemin relatif au dossier de l\'interactif (ex. index.html).');
        }

        $interactif = $target ?? (null !== $id ? $this->interactifs->find($id) : null) ?? $this->interactifs->findOneBy(['libelle' => $libelle]);
        if (null !== $interactif && null !== $id && !$interactif->getId()->equals($id)) {
            throw new \InvalidArgumentException(\sprintf('L\'interactif « %s » existe déjà avec un autre identifiant (%s) que celui du manifeste (%s).',
                $libelle, $interactif->getId()->toRfc4122(), $id->toRfc4122()));
        }
        $created = null === $interactif;

        $regles = null !== $gamification && \is_array($gamification['regles'] ?? null) ? RulesSchema::normalize($gamification['regles']) : null;
        $existantes = $interactif?->getGamification();
        $nouvelleVersion = null !== $interactif && \is_string($manifest['version'] ?? null)
            && $manifest['version'] !== $interactif->getVersion();
        [$reglesFusionnees, $reglesAjoutees] = null === $regles ? [null, []] : (null === $existantes
            ? [$regles, array_keys($regles)]
            : self::fusionnerRegles($existantes, $regles, $nouvelleVersion));
        $reglesNonAppliquees = null === $regles ? [] : self::nonAppliquees($regles, $reglesFusionnees);
        $medaillesCreees = [];
        $medaillesExistantes = [];
        $medaillesPartagees = [];
        foreach (null !== $gamification ? ($gamification['medailles'] ?? []) : [] as $definition) {
            $nom = \is_array($definition) ? trim((string) ($definition['libelle'] ?? '')) : '';
            if ('' === $nom || \in_array($nom, $medaillesCreees, true) || \in_array($nom, $medaillesExistantes, true)) {
                continue;
            }
            $medaille = $this->em->getRepository(Medaille::class)->findOneBy(['libelle' => $nom]);
            if (null === $medaille) {
                $medaillesCreees[] = $nom;
                continue;
            }
            $medaillesExistantes[] = $nom; // déjà en base : laissée telle quelle
            $autre = $medaille->getInteractif();
            if (true !== ($definition['partagee'] ?? null) && null !== $autre && (null === $interactif || !$autre->getId()->equals($interactif->getId()))) {
                $medaillesPartagees[] = \sprintf('%s (interactif « %s »)', $nom, $autre->getLibelle());
            }
        }
        // Images des médailles à créer : fichiers vérifiés avant tout enregistrement
        $dossier ??= null !== $id ? $this->racine.'/public/interactifs/'.$id->toRfc4122() : null;
        // Images par défaut des champs `navinum-media` : médiathèque, ou image livrée dans le dossier du jeu (#183),
        // avec les mêmes règles que l'admin ; un interactif externe (`url`) n'a pas de dossier chez Navinum
        if (\is_array($schema) && [] !== ($erreursImages = $this->medias->erreursDesDefauts($schema, null === $url ? $dossier : null))) {
            throw new \InvalidArgumentException('Valeurs par défaut de "configSchema" : '.implode(' ; ', $erreursImages));
        }
        if (\is_array($schema) && [] !== ($erreursScene = $this->scenes->erreursDesFichiers($schema, null === $url ? $dossier : null))) {
            throw new \InvalidArgumentException('Scène du portail : '.implode(' ; ', $erreursScene));
        }
        if (\is_array($schema) && [] !== ($erreursFiche = $this->fiches->erreursDesFichiers($schema, null === $url ? $dossier : null))) {
            throw new \InvalidArgumentException('Fiche du portail : '.implode(' ; ', $erreursFiche));
        }
        $images = [];
        foreach (null !== $gamification ? ($gamification['medailles'] ?? []) : [] as $definition) {
            $nom = \is_array($definition) ? trim((string) ($definition['libelle'] ?? '')) : '';
            if (\in_array($nom, $medaillesCreees, true) && !isset($images[$nom]) && null !== ($definition['image'] ?? null)) {
                $images[$nom] = ['chemin' => $this->fichierImage($definition['image'], $dossier, \sprintf('Médaille « %s »', $nom)), 'texteAlternatif' => $definition['texteAlternatif'] ?? null];
            }
        }
        // Logo livré avec l'interactif (`logo: { fichier, texteAlternatif, auteur, source, licence }`) : importé dans la
        // médiathèque, crédits compris, seulement si l'interactif n'a pas encore de logo (l'admin fait foi ensuite) ;
        // une adresse (`logo: "https://…"`) reste reprise telle quelle
        $logo = null;
        if (\is_array($manifest['logo'] ?? null) && null === $interactif?->getLogo()) {
            $logo = [
                'chemin' => $this->fichierImage($manifest['logo']['fichier'] ?? null, null === $url ? $dossier : null, 'Logo', 'logo.fichier'),
                'infos' => array_intersect_key($manifest['logo'], array_flip(['texteAlternatif', 'auteur', 'source', 'licence'])),
            ];
        }
        $rapport = [
            'libelle' => $libelle,
            'reglesAjoutees' => $reglesAjoutees,
            'reglesNonAppliquees' => $reglesNonAppliquees,
            'medaillesCreees' => $medaillesCreees,
            'medaillesExistantes' => $medaillesExistantes,
            'medaillesPartagees' => $medaillesPartagees,
            'imagesImportees' => [...array_keys($images), ...(null !== $logo ? ['Logo de l\'interactif'] : [])],
            'configurationsInvalides' => \is_array($schema) && null !== $interactif ? self::configurationsInvalides($interactif, $schema) : [],
            'avertissements' => self::avertissements(\is_array($schema) ? $schema : null), // #225
        ];
        if ($simulation) {
            $this->verifierImages($images); // mêmes contrôles que l'import réel, sans rien enregistrer
            if (null !== $logo) {
                $this->verifierLogo($logo['chemin']);
            }

            return [$interactif, $created, $rapport];
        }
        $medias = $this->importerImages($images);
        $mediaLogo = null;
        if (null !== $logo) {
            try {
                $mediaLogo = $this->mediatheque->enregistrer(new UploadedFile($logo['chemin'], basename($logo['chemin']), null, null, true), ['titre' => 'Logo '.$libelle]);
            } catch (MediaRefuse $e) {
                foreach ($medias as $media) {
                    $this->mediatheque->supprimer($media);
                }
                throw new \InvalidArgumentException(\sprintf('Logo : image refusée (%s)', $e->getMessage()), 0, $e);
            }
            $this->mediatheque->renseigner($mediaLogo, array_map(static fn ($v) => \is_string($v) ? $v : null, $logo['infos']));
        }

        $interactif ??= new Interactif($id);

        $interactif->setLibelle($libelle);
        foreach (['version' => 'setVersion', 'editeur' => 'setEditeur', 'description' => 'setDescription',
            'synopsis' => 'setSynopsis', 'source_type' => 'setSourceType',
            'logo' => 'setLogo', 'categorie' => 'setCategorie'] as $key => $setter) {
            if (isset($manifest[$key]) && \is_string($manifest[$key])) {
                $interactif->$setter($manifest[$key]);
            }
        }
        $interactif->setCredits($credits); // #447 : le manifeste est la seule source, crédits retirés compris
        if (null !== $mediaLogo) {
            $interactif->setLogo($mediaLogo->getAdresse());
        }
        if (null !== $url) {
            $interactif->setEmplacement(Interactif::EMPLACEMENT_EXTERNE)->setUrlFichierInteractif($url)->setPointEntree(null);
        } elseif (null !== $id) {
            $interactif->setEmplacement(Interactif::EMPLACEMENT_NAVINUM)->setUrlFichierInteractif(null)->setPointEntree($pointEntree);
        }
        if (null !== $schema) {
            $interactif->setVariable(json_encode($schema, \JSON_PRETTY_PRINT | \JSON_UNESCAPED_UNICODE | \JSON_UNESCAPED_SLASHES));
        }
        if (isset($manifest['events']) && \is_array($manifest['events'])) {
            // Le champ V1 "explications_resultats" décrit comment lire les résultats : on y documente les événements.
            $lines = array_map(
                static fn ($e) => \is_array($e) ? '- '.($e['type'] ?? '?').' : '.($e['description'] ?? '') : '- '.$e,
                $manifest['events'],
            );
            $interactif->setExplicationsResultats("Événements émis :\n".implode("\n", $lines));
        }

        $this->em->persist($interactif);

        if (null !== $gamification) {
            // Règles : celles du manifeste si l'interactif n'en a pas ; sinon seulement ce qui manque (voir fusionnerRegles)
            if (null !== $reglesFusionnees && [] !== $reglesAjoutees) {
                $interactif->setGamification($reglesFusionnees);
            }
            // Médailles déclarées : créées si absentes (rattachées à l'interactif, sauf une médaille commune aux jeux)
            foreach ($gamification['medailles'] ?? [] as $definition) {
                $nom = \is_array($definition) ? trim((string) ($definition['libelle'] ?? '')) : '';
                if (!\in_array($nom, $medaillesCreees, true)) {
                    continue;
                }
                $medaillesCreees = array_values(array_diff($medaillesCreees, [$nom])); // une seule fois
                $this->em->persist((new Medaille())
                    ->setLibelle($nom)
                    ->setDescription(isset($definition['description']) ? (string) $definition['description'] : null)
                    ->setConditionObtention(isset($definition['condition']) ? (string) $definition['condition'] : null)
                    ->setIsUnique((bool) ($definition['unique'] ?? true))
                    ->setImage(isset($medias[$nom]) ? $medias[$nom]->getAdresse() : null)
                    ->setInteractif(true === ($definition['partagee'] ?? null) ? null : $interactif));
            }
        }

        $this->em->flush();

        return [$interactif, $created, $rapport];
    }

    /**
     * Fichier image livré avec l'interactif (image d'une médaille, logo) : chemin relatif, dans le dossier de l'interactif.
     *
     * @param string $quoi « Médaille « … » » ou « Logo » : début des messages d'erreur
     */
    private function fichierImage(mixed $relatif, ?string $dossier, string $quoi, string $champ = 'image'): string
    {
        $base = null !== $dossier ? realpath($dossier) : false;
        if (false === $base) {
            throw new \InvalidArgumentException(\sprintf('%s : image impossible à trouver (manifeste sans "id" ni dossier, ou dossier de l\'interactif absent).', $quoi));
        }
        if (!\is_string($relatif) || '' === trim($relatif)) {
            throw new \InvalidArgumentException(\sprintf('%s : "%s" doit être un chemin relatif au dossier de l\'interactif.', $quoi, $champ));
        }
        $chemin = realpath($base.'/'.ltrim(trim($relatif), '/'));
        if (false === $chemin || !str_starts_with($chemin, $base.'/') || !is_file($chemin)) {
            throw new \InvalidArgumentException(\sprintf('%s : image « %s » introuvable dans le dossier de l\'interactif.', $quoi, $relatif));
        }

        return $chemin;
    }

    /**
     * Contrôles des images, sans rien enregistrer (simulation) : format, poids, dimensions, comme `importerImages`.
     *
     * @param array<string, array{chemin: string, texteAlternatif: mixed}> $images
     */
    private function verifierImages(array $images): void
    {
        foreach ($images as $nom => $image) {
            try {
                $this->mediatheque->verifier(new UploadedFile($image['chemin'], basename($image['chemin']), null, null, true));
            } catch (MediaRefuse $e) {
                throw new \InvalidArgumentException(\sprintf('Médaille « %s » : image refusée (%s)', $nom, $e->getMessage()), 0, $e);
            }
        }
    }

    /** Contrôles du logo livré, sans rien enregistrer (simulation), comme à l'import réel. */
    private function verifierLogo(string $chemin): void
    {
        try {
            $this->mediatheque->verifier(new UploadedFile($chemin, basename($chemin), null, null, true));
        } catch (MediaRefuse $e) {
            throw new \InvalidArgumentException(\sprintf('Logo : image refusée (%s)', $e->getMessage()), 0, $e);
        }
    }

    /**
     * Configurations existantes (de l'interactif, puis de chacune de ses étapes) qui ne respectent pas le nouveau schéma.
     * Seules celles réglées dans l'admin sont vérifiées (une configuration vide suit les défauts du schéma).
     *
     * @param array<string, mixed> $schema
     *
     * @return list<string> « où : erreurs »
     */
    private static function configurationsInvalides(Interactif $interactif, array $schema): array
    {
        $defauts = ConfigSchema::defaults($schema);
        $base = ConfigSchema::merge(\is_array($defauts) ? $defauts : [], $interactif->getConfiguration() ?? []);
        $invalides = [];
        if (null !== $interactif->getConfiguration() && [] !== ($erreurs = ConfigSchema::validate($schema, $base))) {
            $invalides[] = 'configuration de l\'interactif : '.implode(' ; ', $erreurs);
        }
        foreach ($interactif->getParcoursInteractifs() as $etape) {
            if (null === $etape->getConfig()) {
                continue;
            }
            $erreurs = ConfigSchema::validate($schema, ConfigSchema::merge($base, $etape->getConfig()));
            if ([] !== $erreurs) {
                $invalides[] = \sprintf('parcours « %s », étape %d : %s', $etape->getParcours()->getLibelle(), $etape->getOrdre() + 1, implode(' ; ', $erreurs));
            }
        }

        return $invalides;
    }

    /**
     * Importe les images dans la médiathèque (contrôles de l'envoi admin). Une image refusée annule celles déjà importées.
     *
     * @param array<string, array{chemin: string, texteAlternatif: mixed}> $images
     *
     * @return array<string, Media>
     */
    private function importerImages(array $images): array
    {
        $medias = [];
        try {
            foreach ($images as $nom => $image) {
                $media = $this->mediatheque->enregistrer(new UploadedFile($image['chemin'], basename($image['chemin']), null, null, true), ['titre' => 'Médaille '.$nom]);
                $this->mediatheque->renseigner($media, ['texteAlternatif' => \is_string($image['texteAlternatif']) ? $image['texteAlternatif'] : null]);
                $medias[$nom] = $media;
            }
        } catch (MediaRefuse $e) {
            foreach ($medias as $media) {
                $this->mediatheque->supprimer($media);
            }
            throw new \InvalidArgumentException(\sprintf('Médaille « %s » : image refusée (%s)', $nom, $e->getMessage()), 0, $e);
        }

        return $medias;
    }

    /**
     * Ajoute aux règles existantes ce que le manifeste apporte (#63, #185), sans rien modifier ni retirer.
     *
     * @param array<string, mixed> $existantes
     * @param array<string, mixed> $manifeste
     *
     * @return array{0: array<string, mixed>, 1: list<string>} règles fusionnées, ajouts (`cle` ou `cle:identifiant`)
     */
    private static function fusionnerRegles(array $existantes, array $manifeste, bool $nouvelleVersion): array
    {
        $ajouts = [];
        foreach ($manifeste as $cle => $valeur) {
            if (!\array_key_exists($cle, $existantes)) {
                $existantes[$cle] = $valeur;
                $ajouts[] = (string) $cle;
                continue;
            }
            if (!$nouvelleVersion || !\is_array($valeur) || !\is_array($existantes[$cle]) || !array_is_list($existantes[$cle])) {
                continue;
            }
            $identite = static fn (mixed $e): ?string => self::identite((string) $cle, $e);
            $connues = array_filter(array_map($identite, $existantes[$cle]), static fn ($i) => null !== $i);
            foreach ($valeur as $entree) {
                $id = $identite($entree);
                if (null === $id || \in_array($id, $connues, true)) {
                    continue;
                }
                $existantes[$cle][] = $entree;
                $connues[] = $id;
                $ajouts[] = $cle.':'.$id;
            }
        }

        return [$existantes, array_values(array_unique($ajouts))];
    }

    /** Identité d'une entrée de règles : l'événement d'une règle XP, la médaille d'une règle de médaille, sinon sa valeur. */
    private static function identite(string $cle, mixed $entree): ?string
    {
        return match (true) {
            \is_string($entree) => $entree,
            \is_array($entree) && 'xp' === $cle => isset($entree['evenement']) ? (string) $entree['evenement'] : null,
            \is_array($entree) && 'medailles' === $cle => isset($entree['medaille']) ? (string) $entree['medaille'] : null,
            default => null,
        };
    }

    /**
     * Règles du manifeste que l'interactif ne garde pas telles quelles après l'import (#226) : entrée de liste absente
     * ou différente (règle gardée de l'admin, ou nouvelle règle d'une version déjà importée), autre valeur différente.
     *
     * @param array<string, mixed> $manifeste
     * @param array<string, mixed> $resultat  règles de l'interactif après l'import
     *
     * @return list<string> `cle` ou `cle:identifiant`
     */
    private static function nonAppliquees(array $manifeste, array $resultat): array
    {
        $manquantes = [];
        foreach ($manifeste as $cle => $valeur) {
            $actuelle = $resultat[$cle] ?? null;
            if (\is_array($valeur) && array_is_list($valeur) && \is_array($actuelle) && array_is_list($actuelle)) {
                foreach ($valeur as $entree) {
                    if (!\in_array($entree, $actuelle)) { // comparaison des contenus (==), indépendante de l'ordre des clés
                        $id = self::identite((string) $cle, $entree);
                        $manquantes[] = null === $id ? (string) $cle : $cle.':'.$id;
                    }
                }
            } elseif ($actuelle != $valeur) {
                $manquantes[] = (string) $cle;
            }
        }

        return array_values(array_unique($manquantes));
    }

    /**
     * Lignes d'alerte du rapport d'import : règles non appliquées, médailles partagées, configurations invalides.
     *
     * @param array{reglesNonAppliquees: list<string>, medaillesPartagees: list<string>, configurationsInvalides: list<string>} $rapport
     *
     * @return list<string>
     */
    public static function alertes(array $rapport): array
    {
        $alertes = [];
        if ([] !== $rapport['reglesNonAppliquees']) {
            $alertes[] = 'Règles du manifeste non appliquées (l\'interactif garde les siennes ; à reporter dans l\'admin, Interactifs › Gamification, si besoin) : '.implode(', ', $rapport['reglesNonAppliquees']).'.';
        }
        if ([] !== $rapport['medaillesPartagees']) {
            $alertes[] = 'Médailles déjà déclarées par un autre interactif (ni recréées ni rattachées à celui-ci) : '.implode(', ', $rapport['medaillesPartagees']).'.';
        }
        foreach ($rapport['configurationsInvalides'] as $configuration) {
            $alertes[] = 'Configuration qui ne respecte plus le schéma (à corriger dans l\'admin) : '.$configuration.'.';
        }

        return $alertes;
    }

    /**
     * Avertissements de l'import (#225), qui ne l'empêchent pas : un champ du `configSchema` sans `title` n'aurait que
     * son nom technique dans le formulaire de l'admin ; textes mis en forme par défaut nettoyés (#578).
     *
     * @return list<string>
     */
    public static function avertissements(?array $schema): array
    {
        $textes = null !== $schema && TextesConfiguration::nettoyerDefauts($schema) !== $schema
            ? ['Textes mis en forme par défaut réécrits : balises ou attributs hors de la liste permise (voir docs/projet/kit-developpeur.md).'] : []; // #578

        return [...$textes, ...(null === $schema ? [] : FormulaireConfiguration::indicationsFautives($schema)), ...array_map(
            static fn (string $chemin): string => \sprintf('Champ sans « title » dans le configSchema : %s (le formulaire de l\'admin affichera « %s »).', $chemin, preg_replace('/^.*[.\]]/', '', $chemin)),
            null === $schema ? [] : ConfigSchema::champsSansTitre($schema),
        )];
    }

}
