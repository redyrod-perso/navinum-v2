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
use App\Repository\AncienneAdresseRepository;
use App\Entity\Typologie;
use App\Gamification\GamificationService;
use App\Service\ConfigSchema;
use App\Service\ManifestImporter;
use App\Service\MediaRefuse;
use App\Service\MediasConfiguration;
use App\Service\OngletsConfiguration;
use App\Service\Mediatheque;
use App\Validator\AffichagePossible;
use App\Validator\LieuValide;
use Doctrine\DBAL\ArrayParameterType;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\HttpFoundation\File\UploadedFile;
use Symfony\Component\Validator\ConstraintViolationInterface;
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
 * - **Scènes d'un contenu de l'admin** (#870) : la section `scene` pose seulement la scène du portail d'une exposition ou
 *   d'une étape que le jeu n'a pas créée ; le retrait la rend automatique, sans toucher au reste.
 * - **Le rangement de l'admin est gardé** (#778) : place, ordre, nom et adresse changés dans l'admin, élément supprimé. Le
 *   suivi retient ce que le fichier donnait ; une valeur différente en base vient de l'admin. `remettre` revient au fichier.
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
    /** Revenir au fichier, sans garder le rangement de l'admin (#778). */
    private bool $remettre = false;
    /** @var array<string, true> expositions et parcours supprimés dans l'admin, par `type:cle` : pas recréés */
    private array $absents = [];
    /** @var array<string, true> parcours chargés avant le suivi de leurs étapes, par `type:cle` */
    private array $sansSuivi = [];
    /** @var array{crees: list<string>, misAJour: list<string>, partages: list<string>, retires: list<string>, gardes: list<string>, avertissements: list<string>} */
    private array $rapport;
    private string $dossierJeu;

    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly ManifestImporter $manifestes,
        private readonly Mediatheque $mediatheque,
        private readonly MediasConfiguration $medias,
        private readonly Scenes $scenes,
        private readonly Fiches $fiches,
        private readonly AncienneAdresseRepository $adresses,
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
     * Dans le rapport, `retires` : étapes que le fichier n'a plus ; `gardes` : phrases, ce qui reste comme dans l'admin.
     *
     * @param bool $remettre place, ordre, noms et adresses du fichier, éléments supprimés recréés (#778)
     *
     * @return array{crees: list<string>, misAJour: list<string>, partages: list<string>, retires: list<string>, gardes: list<string>, avertissements: list<string>}
     *
     * @throws JeuInvalide jeu introuvable, interdit dans cet environnement, contenu invalide ou conflit
     */
    public function charger(string $nom, bool $simuler = false, bool $remettre = false): array
    {
        $def = $this->lire($nom);
        $environnements = (array) ($def['environnements'] ?? []);
        if ([] !== $environnements && !\in_array($this->environnement, $environnements, true)) {
            throw new JeuInvalide(\sprintf('Le jeu « %s » n\'est pas prévu pour l\'environnement « %s » (%s).', $nom, $this->environnement, implode(', ', $environnements)));
        }

        $this->entites = [];
        $this->definition = $def;
        $this->remettre = $remettre;
        $this->absents = [];
        $this->sansSuivi = [];
        $this->rapport = ['crees' => [], 'misAJour' => [], 'partages' => [], 'retires' => [], 'gardes' => [], 'avertissements' => []];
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
            foreach ((array) ($def['parcours'] ?? []) as $cle => $valeurs) {
                $this->etapes($nom, (string) $cle, (array) ($valeurs['interactifs'] ?? []));
            }
            $this->poserScenes($nom, (array) ($def['scene'] ?? []));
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
            foreach ($parType['scene'] ?? [] as $suivi) { // l'exposition ou l'étape n'est pas au jeu : seule sa scène part
                if ($this->retirerScene($suivi)) {
                    $retires[] = $suivi->getCle();
                }
            }
            $this->em->flush();
            foreach (['etape', ...array_reverse(self::TYPES)] as $type) {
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
                    if (null !== $entite) { // sinon supprimé dans l'admin
                        $retires[] = $suivi->getCle();
                    }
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
            if (!$this->remettre && \in_array($type, ['exposition', 'parcours'], true)) {
                $this->absents[$id] = true;
                $this->rapport['gardes'][] = "$id : supprimé dans l'admin, pas recréé";

                return null; // le suivi reste, pour ne pas le recréer au chargement suivant
            }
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

        if (null === $existante && 'parcours' === $type && $this->sansExposition((array) ($v['expositions'] ?? []))) {
            $this->absents[$id] = true;
            $this->rapport['gardes'][] = "$id : pas créé, ses expositions ont été supprimées dans l'admin";

            return null;
        }
        if (null !== $suivi && 'parcours' === $type && null === $suivi->getRangement()) {
            $this->sansSuivi[$id] = true;
        }

        $entite = $existante ?? match ($type) {
            'image' => $this->image($v, $id, $fichiersCrees),
            'typologie' => new Typologie(),
            'organisateur' => new Organisateur(),
            'exposition' => new Exposition(),
            'parcours' => new Parcours(),
            'medaille' => new Medaille(),
        };
        $rangement = $this->remplir($type, $entite, $v, $id, null === $existante, $suivi?->getRangement());
        $this->em->persist($entite);
        if (null === $existante) {
            $this->em->flush();

            return $this->suivre($jeu, $id, $entite, false, $rangement);
        }
        $suivi->setRangement($rangement);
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

    /** @param array<string, mixed>|null $rangement */
    private function suivre(string $jeu, string $id, object $entite, bool $flush, ?array $rangement = null): object
    {
        $this->em->persist((new JeuDonneesElement($jeu, $id, $entite::class, $entite->getId()))->setRangement($rangement));
        if ($flush) {
            $this->em->flush();
        }
        $this->rapport['crees'][] = $id;

        return $entite;
    }

    /**
     * @param array<string, mixed>      $v
     * @param array<string, mixed>|null $avant rangement donné par le fichier au chargement précédent
     *
     * @return array<string, mixed>|null rangement que donne le fichier
     */
    private function remplir(string $type, object $e, array $v, string $id, bool $nouveau, ?array $avant): ?array
    {
        $rangement = null;
        $choisir = fn (string $champ, mixed $actuel, mixed $fichier): mixed => $this->choisir($id, $champ, $actuel, $fichier, $nouveau, $avant);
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
                $rangement = ['libelle' => $this->texte($v, 'libelle', $id), 'ordre' => $v['ordre'] ?? null, 'slug' => $this->slug($e, $v, $id)];
                if (!\is_bool($v['enPreparation'] ?? false)) {
                    throw new JeuInvalide("$id : enPreparation : true ou false est attendu.");
                }
                $rangement['enPreparation'] = $v['enPreparation'] ?? false; // #868 : cachée des visiteurs ; l'admin la montre quand il veut
                $e->setEnPreparation($choisir('enPreparation', $e->isEnPreparation(), $rangement['enPreparation']));
                $ordreActuel = $e->getOrdre();
                $e->setLibelle($choisir('libelle', $nouveau ? null : $e->getLibelle(), $rangement['libelle']))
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
                if (null !== $rangement['slug']) {
                    $e->setSlug($choisir('slug', $e->getSlug(), $rangement['slug']));
                }
                foreach (['ordre', 'question', 'reponse'] as $champ) { // #598 : mêmes contrôles que dans l'admin
                    foreach ($this->validateur->validateProperty($e, $champ) as $violation) {
                        throw new JeuInvalide("$id : $champ : ".$violation->getMessage());
                    }
                }
                $e->setOrdre($choisir('ordre', $ordreActuel, $rangement['ordre'])); // une fois celui du fichier contrôlé
                // Vue en carte (#875) : une clé absente laisse ce que l'admin a réglé
                if (isset($v['affichage']) || \array_key_exists('fondCarte', $v)) {
                    $e->setAffichage($this->texteOuNull($v, 'affichage', $id) ?? $e->getAffichage())
                        ->setFondCarte(\array_key_exists('fondCarte', $v) ? $this->texteOuNull($v, 'fondCarte', $id) : $e->getFondCarte());
                    $this->controler($id, [...$this->validateur->validateProperty($e, 'affichage'), ...$this->validateur->validate($e, new AffichagePossible())]);
                }
                if (\array_key_exists('bientot', $v)) { // #877
                    if (null !== $v['bientot'] && !\is_array($v['bientot'])) {
                        throw new JeuInvalide("$id : bientot : un lieu (nom, latitude, longitude…) ou null est attendu.");
                    }
                    $e->setBientot($v['bientot']);
                }
                $this->controler($id, $this->validateur->validateProperty($e, 'bientot')); // aussi quand seul le fond change
                break;
            case 'parcours':
                \assert($e instanceof Parcours);
                $expositions = array_values(array_filter(array_map(fn (mixed $ref): ?object => $this->reference($ref, 'exposition'), (array) ($v['expositions'] ?? []))));
                $rangement = [
                    'libelle' => $this->texte($v, 'libelle', $id),
                    'ordre' => isset($v['ordre']) ? (int) $v['ordre'] : null,
                    'slug' => $this->slug($e, $v, $id),
                    'expositions' => self::identifiants($expositions),
                ];
                $e->setLibelle($choisir('libelle', $nouveau ? null : $e->getLibelle(), $rangement['libelle']))
                    ->setOrdre($choisir('ordre', $e->getOrdre(), $rangement['ordre']))
                    ->setImage($this->adresseImage($v['image'] ?? null));
                if (null !== $rangement['slug']) {
                    $e->setSlug($choisir('slug', $e->getSlug(), $rangement['slug']));
                }
                $this->situer($e, $v, $id);
                $this->placer($e, $expositions, $id, $nouveau, $avant);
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

        return $rangement;
    }

    /**
     * Place d'un parcours sur une carte (#875), mêmes contrôles que dans l'admin ; une clé absente laisse ce qui y est réglé.
     *
     * @param array<string, mixed> $v
     */
    private function situer(Parcours $parcours, array $v, string $id): void
    {
        foreach (['latitude' => $parcours->setLatitude(...), 'longitude' => $parcours->setLongitude(...)] as $champ => $poser) {
            if (\array_key_exists($champ, $v)) {
                if (null !== $v[$champ] && !\is_int($v[$champ]) && !\is_float($v[$champ])) {
                    throw new JeuInvalide("$id : $champ : un nombre est attendu.");
                }
                $poser(null === $v[$champ] ? null : (float) $v[$champ]);
            }
        }
        foreach (['phrase' => $parcours->setPhrase(...), 'repere' => $parcours->setRepere(...)] as $champ => $poser) {
            if (\array_key_exists($champ, $v)) {
                $poser($this->texteOuNull($v, $champ, $id));
            }
        }
        $this->controler($id, [...$this->validateur->validateProperty($parcours, 'phrase'), ...$this->validateur->validate($parcours, new LieuValide())]);
    }

    /** @param iterable<ConstraintViolationInterface> $violations */
    private function controler(string $id, iterable $violations): void
    {
        foreach ($violations as $violation) {
            throw new JeuInvalide(\sprintf('%s : %s : %s', $id, $violation->getPropertyPath(), $violation->getMessage()));
        }
    }

    /** @param array<string, mixed> $v */
    private function texteOuNull(array $v, string $champ, string $id): ?string
    {
        if (isset($v[$champ]) && !\is_string($v[$champ])) {
            throw new JeuInvalide("$id : $champ : un texte est attendu.");
        }

        return $v[$champ] ?? null;
    }

    /**
     * Valeur d'un champ de rangement (#778) : celle du fichier, sauf si l'admin l'a changée depuis le dernier chargement.
     * Sans suivi (`$avant` null), une valeur différente du fichier est gardée : on ne sait pas qui l'a changée.
     *
     * @param array<string, mixed>|null $avant
     */
    private function choisir(string $id, string $champ, mixed $actuel, mixed $fichier, bool $nouveau, ?array $avant): mixed
    {
        if ($nouveau || $this->remettre || $actuel === $fichier || (null !== $avant && \array_key_exists($champ, $avant) && $avant[$champ] === $actuel)) {
            return $fichier;
        }
        if (\is_bool($actuel)) { // « enPreparation »
            $this->rapport['gardes'][] = \sprintf('%s : %s gardé (%s)', $id, $champ, $actuel ? 'oui' : 'non');

            return $actuel;
        }
        $noms = ['libelle' => 'nom', 'titre' => 'titre', 'ordre' => 'ordre', 'slug' => 'adresse'];
        $this->rapport['gardes'][] = \sprintf('%s : %s gardé%s (%s)', $id, $noms[$champ], 'slug' === $champ ? 'e' : '', null === $actuel ? 'vide' : '« '.$actuel.' »');

        return $actuel;
    }

    /**
     * Expositions d'un parcours : celles du fichier, sauf s'il a été déplacé dans l'admin. Une exposition supprimée depuis ne
     * compte pas comme un déplacement.
     *
     * @param list<Exposition>          $expositions
     * @param array<string, mixed>|null $avant
     */
    private function placer(Parcours $parcours, array $expositions, string $id, bool $nouveau, ?array $avant): void
    {
        $actuelles = $parcours->getExpositions()->toArray();
        $ids = self::identifiants($actuelles);
        $connues = array_values(array_filter($avant['expositions'] ?? [], fn (string $e): bool => null !== $this->em->find(Exposition::class, $e)));
        if (!$nouveau && !$this->remettre && $ids !== self::identifiants($expositions) && (null === $avant || $ids !== $connues)) {
            $noms = array_map(static fn (Exposition $e): string => '« '.$e->getLibelle().' »', array_values($actuelles));
            $this->rapport['gardes'][] = "$id : ".([] === $noms ? 'gardé hors de toute exposition' : 'gardé dans '.implode(', ', $noms));

            return;
        }
        foreach ($actuelles as $exposition) {
            if (!\in_array($exposition, $expositions, true)) {
                $parcours->removeExposition($exposition);
            }
        }
        foreach ($expositions as $exposition) {
            $parcours->addExposition($exposition);
        }
    }

    /** Vrai si le fichier donne des expositions, toutes supprimées dans l'admin. */
    private function sansExposition(array $references): bool
    {
        return [] !== $references && [] === array_filter($references, fn (mixed $ref): bool => null !== $this->reference($ref, 'exposition'));
    }

    /**
     * @param array<Exposition> $expositions
     *
     * @return list<string>
     */
    private static function identifiants(array $expositions): array
    {
        $ids = array_map(static fn (Exposition $e): string => $e->getId()->toRfc4122(), array_values($expositions));
        sort($ids);

        return $ids;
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

    /**
     * Scènes posées sur des expositions et des étapes créées dans l'admin (#870), trouvées par leur adresse dans le portail :
     * rien d'autre n'y est modifié, rien n'est créé. Une scène composée ou retirée dans l'admin est gardée. Retirée du
     * fichier : l'exposition ou l'étape retrouve sa scène automatique.
     *
     * @param array<mixed> $scenes
     */
    private function poserScenes(string $jeu, array $scenes): void
    {
        $suivis = [];
        foreach ($this->em->getRepository(JeuDonneesElement::class)->findBy(['jeu' => $jeu]) as $suivi) {
            if (str_starts_with($suivi->getCle(), 'scene:')) {
                $suivis[$suivi->getCle()] = $suivi;
            }
        }
        foreach ($scenes as $cle => $v) {
            $id = 'scene:'.$cle;
            if (!preg_match('/^[a-z0-9-]+$/', (string) $cle)) {
                throw new JeuInvalide(\sprintf('Clé « %s » invalide (minuscules, chiffres, tirets).', $cle));
            }
            $v = \is_array($v) ? $v : [];
            $adresse = $this->texte($v, 'adresse', $id);
            $scene = $this->scene($v['scene'] ?? null, $id) ?? throw new JeuInvalide("$id : champ « scene » obligatoire.");
            $suivi = $suivis[$id] ?? null;
            unset($suivis[$id]);
            $cible = $this->cibleDeScene($suivi);
            if (null !== $suivi && (null === $cible || $adresse !== ($suivi->getRangement()['adresse'] ?? null))) {
                $this->retirerScene($suivi); // supprimée depuis, ou le fichier en désigne une autre
                $this->em->flush();
                $suivi = $cible = null;
            }
            $cible ??= $this->parAdresse($adresse, $id);
            if (null === $cible) {
                $this->rapport['avertissements'][] = "$id : rien à l'adresse « $adresse », scène non posée.";
                continue;
            }
            // Comparaison souple : la base ne garantit ni l'ordre des clés, ni 1 plutôt que 1.0
            if (!$this->remettre && $cible->getScene() != ($suivi?->getRangement()['scene'] ?? null)) {
                $this->rapport['gardes'][] = "$id : scène réglée dans l'admin";
                continue;
            }
            $cible->setScene($scene);
            $rangement = ['adresse' => $adresse, 'scene' => $scene];
            if (null === $suivi) {
                $this->suivre($jeu, $id, $cible, false, $rangement);
            } else {
                $suivi->setRangement($rangement);
                $this->rapport['misAJour'][] = $id;
            }
        }
        foreach ($suivis as $id => $suivi) {
            if ($this->retirerScene($suivi)) {
                $this->rapport['retires'][] = $id;
            }
        }
    }

    /** Oublie une scène posée, et revient à la scène automatique si l'admin ne l'a pas changée depuis : vrai dans ce cas. */
    private function retirerScene(JeuDonneesElement $suivi): bool
    {
        $cible = $this->cibleDeScene($suivi);
        $this->em->remove($suivi);
        if (null === $cible || null === $cible->getScene() || $cible->getScene() != ($suivi->getRangement()['scene'] ?? null)) {
            return false;
        }
        $cible->setScene(null);

        return true;
    }

    private function cibleDeScene(?JeuDonneesElement $suivi): Exposition|ParcoursInteractif|null
    {
        $cible = null === $suivi ? null : $this->em->find($suivi->getClasse(), $suivi->getEntiteId());

        return $cible instanceof Exposition || $cible instanceof ParcoursInteractif ? $cible : null;
    }

    /** Exposition (`<exposition>`) ou étape (`<exposition>/<parcours>/<étape>`) à cette adresse du portail ; null si aucune. */
    private function parAdresse(string $adresse, string $id): Exposition|ParcoursInteractif|null
    {
        $slugs = explode('/', $adresse);
        if (!\in_array(\count($slugs), [1, 3], true)) {
            throw new JeuInvalide("$id : adresse « $adresse » invalide (attendu : exposition, ou exposition/parcours/étape).");
        }
        $exposition = $this->em->getRepository(Exposition::class)->findOneBy(['slug' => $slugs[0]]);
        if (null === $exposition || 1 === \count($slugs)) {
            return $exposition;
        }
        $parcours = $exposition->getParcours()->findFirst(static fn (int $i, Parcours $p): bool => $p->getSlug() === $slugs[1]);

        return $parcours?->getParcoursInteractifs()->findFirst(static fn (int $i, ParcoursInteractif $e): bool => $e->getSlug() === $slugs[2]);
    }

    /**
     * Étapes d'un parcours (#778) : mises à jour sans changer d'identifiant, où qu'elles soient rangées. Supprimée dans
     * l'admin : pas recréée. Ajoutée dans l'admin : jamais touchée. Retirée du fichier : supprimée.
     *
     * @param array<mixed> $placements
     */
    private function etapes(string $jeu, string $cleParcours, array $placements): void
    {
        $id = 'parcours:'.$cleParcours;
        $prefixe = 'etape:'.$cleParcours.'/';
        $parcours = $this->entites[$id] ?? null;
        \assert(null === $parcours || $parcours instanceof Parcours);
        $lues = $this->lireEtapes(array_values($placements), $id);

        $suivis = [];
        foreach ($this->em->getRepository(JeuDonneesElement::class)->findBy(['jeu' => $jeu]) as $suivi) {
            if (str_starts_with($suivi->getCle(), $prefixe)) {
                $suivis[substr($suivi->getCle(), \strlen($prefixe))] = $suivi;
            }
        }
        $existantes = [];
        foreach ($suivis as $cle => $suivi) {
            $etape = $this->em->find(ParcoursInteractif::class, $suivi->getEntiteId());
            // Un autre interactif sous la même clé : une étape ne change pas de jeu, elle est remplacée
            $remplacee = null !== $etape && isset($lues[$cle]) && $lues[$cle]['interactif'] !== $etape->getInteractif();
            if (!isset($lues[$cle]) || $remplacee) {
                if (null !== $etape) {
                    $etape->getParcours()->removeParcoursInteractif($etape);
                    $this->rapport['retires'][] = $prefixe.$cle;
                }
            } elseif (null !== $etape) {
                $existantes[$cle] = $etape;
                continue;
            } elseif (!$this->remettre) {
                $this->rapport['gardes'][] = $prefixe.$cle.' : supprimée dans l\'admin, pas recréée';
                unset($lues[$cle]);
                continue;
            }
            $this->em->remove($suivi);
            unset($suivis[$cle]);
        }
        $this->em->flush(); // adresses et clés libérées
        if (null !== $parcours && isset($this->sansSuivi[$id]) && [] === $suivis) {
            $existantes = $this->reconnaitre($parcours, $lues);
        }

        $avant = [];
        foreach ($lues as $cle => $lue) {
            if (null === $etape = $existantes[$cle] ?? null) {
                continue;
            }
            $suivi = $suivis[$cle] ?? null;
            $rangement = $suivi?->getRangement();
            if (null !== $parcours && $etape->getParcours() !== $parcours) {
                if ($this->remettre) {
                    $etape->deplacerVers($parcours);
                } else {
                    $this->rapport['gardes'][] = \sprintf('%s%s : gardée dans le parcours « %s »', $prefixe, $cle, $etape->getParcours()->getLibelle());
                }
            }
            $avant[$cle] = $rangement['ordre'] ?? $lue['ordre'];
            $etape->setTitre($this->choisir($prefixe.$cle, 'titre', $etape->getTitre(), $lue['titre'], false, $rangement));
            $adresse = $lue['slug'];
            if (null !== $adresse) {
                $choisie = $this->choisir($prefixe.$cle, 'slug', $etape->getSlug(), $adresse, false, $rangement);
                $etape->setSlug($this->adresseLibre($etape, $choisie));
                $adresse = $choisie === $adresse ? $etape->getSlug() : $adresse;
            }
            self::regler($etape, $lue);
            $this->em->flush(); // une par une : une étape peut prendre l'adresse qu'une autre vient de quitter
            $rangement = ['titre' => $lue['titre'], 'ordre' => $lue['ordre'], 'slug' => $adresse];
            if (null === $suivi) {
                $this->em->persist((new JeuDonneesElement($jeu, $prefixe.$cle, ParcoursInteractif::class, $etape->getId()))->setRangement($rangement));
            } else {
                $suivi->setRangement($rangement);
            }
            $this->rapport['misAJour'][] = $prefixe.$cle;
        }

        if (null === $parcours) {
            return; // supprimé dans l'admin : ses nouvelles étapes n'ont pas de place
        }
        $nouvelles = [];
        foreach (array_diff_key($lues, $existantes) as $cle => $lue) {
            $etape = $parcours->addInteractif($lue['interactif'])->setTitre($lue['titre']);
            $etape->setSlug(null === $lue['slug'] ? null : $this->adresseLibre($etape, $lue['slug']));
            self::regler($etape, $lue);
            $nouvelles[$cle] = $etape;
            $this->suivre($jeu, $prefixe.$cle, $etape, false, ['titre' => $lue['titre'], 'ordre' => $lue['ordre'], 'slug' => null === $lue['slug'] ? null : $etape->getSlug()]);
        }
        $this->ordonner($parcours, $lues, $existantes, $nouvelles, $avant, $id);
        $this->em->flush();
    }

    /**
     * Placements du fichier, contrôlés, par clé : `cle`, sinon `slug`, sinon la clé de l'interactif (suivie de `-2`, `-3`… s'il revient).
     *
     * @param list<mixed> $placements
     *
     * @return array<string, array{interactif: Interactif, config: ?array<string, mixed>, titre: ?string, ordre: int, slug: ?string, image: ?string, scene: ?array<string, mixed>, fiche: ?array<string, mixed>}>
     */
    private function lireEtapes(array $placements, string $id): array
    {
        $lues = [];
        foreach ($placements as $i => $p) {
            $interactif = $this->reference($p['interactif'] ?? null, 'interactif') ?? throw new JeuInvalide("$id : interactif manquant dans un placement.");
            \assert($interactif instanceof Interactif);
            $config = isset($p['config']) ? (array) $p['config'] : null;
            $schema = json_decode((string) $interactif->getVariable(), true);
            // Titre de l'étape (#464) : au niveau du placement ; l'ancienne `config.titre` est encore acceptée et déplacée
            [$ancienTitre, $sansTitre] = Portail::separerTitre($config, \is_array($schema) ? $schema : []);
            if ($sansTitre !== $config) {
                $this->rapport['avertissements'][] = \sprintf('%s : « titre » de l\'étape « %s » est à placer à côté de « config », plus dedans (déplacé).', $id, $interactif->getLibelle());
                $config = $sansTitre;
            }
            $titre = trim(isset($p['titre']) ? (string) $p['titre'] : (string) $ancienTitre);
            $config = null === $config ? null : $this->imagesDeConfiguration($schema, $config, $id, $interactif);
            if (null !== $config && \is_array($schema) && ConfigSchema::isSchema($schema)) {
                $erreurs = $this->erreursDeConfiguration($schema, $config, $interactif->getConfigurationEffective(), $id, $interactif);
                if ([] !== $erreurs) {
                    throw new JeuInvalide("$id : configuration de « {$interactif->getLibelle()} » invalide — ".implode(' ; ', \array_slice($erreurs, 0, 3)));
                }
            }
            $ici = \sprintf('%s, étape %d', $id, $i + 1);
            $modele = (new ParcoursInteractif(new Parcours(), $interactif))->setConfig($config); // jamais enregistré : sert aux contrôles
            $lue = [
                'interactif' => $interactif,
                'config' => $config,
                'titre' => '' === $titre ? null : $titre,
                'ordre' => (int) ($p['ordre'] ?? $i + 1),
                'slug' => $this->slug($modele, $p, $id),
                'image' => $this->adresseImage($p['image'] ?? null),
                'scene' => $this->scene($p['scene'] ?? null, $ici),
                'fiche' => $this->fiche($modele, $p['fiche'] ?? null, $ici),
            ];
            if (isset($p['cle'])) {
                $cle = (string) $p['cle'];
                if (!preg_match('/^[a-z0-9-]{1,80}$/', $cle) || isset($lues[$cle])) {
                    throw new JeuInvalide(\sprintf('%s : clé « %s » invalide ou déjà prise (minuscules, chiffres, tirets, 80 au plus).', $ici, $cle));
                }
            } else {
                $cle = Slugs::unique($lue['slug'] ?? substr((string) $p['interactif'], \strlen('@interactif:')), array_map(strval(...), array_keys($lues)));
            }
            $lues[$cle] = $lue;
        }

        return $lues;
    }

    /**
     * Contenu et réglages : toujours ceux du fichier.
     *
     * @param array<string, mixed> $lue
     */
    private static function regler(ParcoursInteractif $etape, array $lue): void
    {
        $etape->setConfig($lue['config'])->setImage($lue['image'])->setScene($lue['scene'])->setFiche($lue['fiche']);
    }

    /** Une étape ajoutée dans l'admin peut déjà porter cette adresse dans le même parcours : `-2`, `-3`… */
    private function adresseLibre(ParcoursInteractif $etape, ?string $slug): ?string
    {
        $pris = [];
        foreach ($etape->getParcours()->getParcoursInteractifs() as $autre) {
            if ($autre !== $etape) {
                $pris[] = (string) $autre->getSlug();
            }
        }

        return null === $slug ? null : Slugs::unique($slug, $pris);
    }

    /**
     * Étapes d'un parcours chargé avant leur suivi (#778), par clé. De la preuve la plus sûre à la plus faible : même
     * adresse ; même titre ; adresse quittée, pour une étape rangée dans un autre parcours ; même interactif, créée en même
     * temps que les autres du jeu (ajoutée dans l'admin, elle est plus récente). Celles qui restent sont à l'admin.
     *
     * @param array<string, array<string, mixed>> $lues
     *
     * @return array<string, ParcoursInteractif>
     */
    private function reconnaitre(Parcours $parcours, array $lues): array
    {
        $libres = self::triees($parcours);
        $adresses = [];
        foreach ($lues as $cle => $lue) {
            $modele = (new ParcoursInteractif(new Parcours(), $lue['interactif']))->setConfig($lue['config'])->setTitre($lue['titre']);
            $adresses[$cle] = Slugs::unique($lue['slug'] ?? Slugs::depuis(Portail::titre($modele)), array_values($adresses));
        }
        $reconnues = [];
        $chercher = static function (callable $candidates) use ($lues, &$libres, &$reconnues): void {
            foreach (array_diff_key($lues, $reconnues) as $cle => $lue) {
                foreach ($candidates($cle, $lue) as $etape) {
                    if ($etape->getInteractif() === $lue['interactif'] && !\in_array($etape, $reconnues, true)) {
                        $reconnues[$cle] = $etape;
                        $libres = array_values(array_filter($libres, static fn (ParcoursInteractif $e): bool => $e !== $etape));
                        break;
                    }
                }
            }
        };
        $chercher(static function (string $cle) use (&$libres, $adresses): array {
            return array_filter($libres, static fn (ParcoursInteractif $e): bool => $e->getSlug() === $adresses[$cle]);
        });
        $chercher(static function (string $cle, array $lue) use (&$libres): array {
            return null === $lue['titre'] ? [] : array_filter($libres, static fn (ParcoursInteractif $e): bool => $e->getTitre() === $lue['titre']);
        });
        $chercher(fn (string $cle): array => array_filter(array_map(
            fn (string $e): ?ParcoursInteractif => $this->em->find(ParcoursInteractif::class, $e),
            $this->adresses->etapesParties((string) $parcours->getSlug(), $adresses[$cle]),
        )));
        $creations = array_map(static fn (ParcoursInteractif $e): int => $e->getCreatedAt()->getTimestamp(), [] === $reconnues ? $libres : array_values($reconnues));
        $chargement = [] === $creations ? 0 : min($creations);
        $chercher(static function () use (&$libres, $chargement): array {
            return array_filter($libres, static fn (ParcoursInteractif $e): bool => abs($e->getCreatedAt()->getTimestamp() - $chargement) <= 60);
        });

        return $reconnues;
    }

    /**
     * Ordre des étapes : celui du fichier, sauf si l'admin a rangé autrement celles du jeu. Une étape ajoutée dans l'admin
     * reste derrière celle qu'elle suivait ; une nouvelle étape du jeu va derrière celle qui la précède dans le fichier.
     *
     * @param array<string, array<string, mixed>> $lues
     * @param array<string, ParcoursInteractif>   $existantes
     * @param array<string, ParcoursInteractif>   $nouvelles
     * @param array<string, int>                  $avant      ordre donné par le fichier au chargement précédent
     */
    private function ordonner(Parcours $parcours, array $lues, array $existantes, array $nouvelles, array $avant, string $id): void
    {
        $ici = array_filter($existantes, static fn (ParcoursInteractif $e): bool => $e->getParcours() === $parcours);
        $actuelles = array_values(array_filter(self::triees($parcours), static fn (ParcoursInteractif $e): bool => !\in_array($e, $nouvelles, true)));
        $fichier = array_map(static fn (array $lue): int => $lue['ordre'], $lues);
        asort($fichier);
        // Du rang au dernier chargement, puis du fichier : seul l'ordre des étapes du jeu entre elles compte
        $precedent = array_intersect_key($avant, $ici);
        asort($precedent);
        $rangees = !$this->remettre && array_values(array_map(static fn (string|int $cle) => $ici[$cle], array_keys($precedent)))
            !== array_values(array_filter($actuelles, static fn (ParcoursInteractif $e): bool => \in_array($e, $ici, true)));
        if ($rangees) {
            $this->rapport['gardes'][] = "$id : ordre des étapes gardé";
            if ([] === $nouvelles) {
                return;
            }
        }

        $suite = $rangees ? $actuelles : array_values(array_intersect_key(array_replace($fichier, $ici), $ici));
        $ajoutees = \count($actuelles) > \count($ici);
        foreach ($rangees ? [] : $actuelles as $rang => $etape) {
            if (!\in_array($etape, $ici, true)) {
                array_splice($suite, 0 === $rang ? 0 : array_search($actuelles[$rang - 1], $suite, true) + 1, 0, [$etape]);
            }
        }
        $precedente = null;
        foreach (array_keys($fichier) as $cle) {
            if (isset($nouvelles[$cle])) {
                array_splice($suite, null === $precedente ? 0 : array_search($precedente, $suite, true) + 1, 0, [$nouvelles[$cle]]);
            }
            $precedente = $nouvelles[$cle] ?? $ici[$cle] ?? $precedente;
        }

        $dernier = null;
        foreach ($suite as $etape) {
            $cle = array_search($etape, $nouvelles, true);
            if (false === $cle && !$rangees) {
                $cle = array_search($etape, $ici, true);
            }
            $ordre = false === $cle ? $etape->getOrdre() : $fichier[$cle];
            // Que des étapes du jeu, dans l'ordre du fichier : ses numéros tels quels
            $dernier = ($rangees || $ajoutees) && null !== $dernier ? max($ordre, $dernier + 1) : $ordre;
            $etape->setOrdre($dernier);
        }
    }

    /** @return list<ParcoursInteractif> dans l'ordre de l'arbre du musée */
    private static function triees(Parcours $parcours): array
    {
        $etapes = $parcours->getParcoursInteractifs()->toArray();
        usort($etapes, static fn (ParcoursInteractif $a, ParcoursInteractif $b): int => [$a->getOrdre(), $a->getId()->toRfc4122()] <=> [$b->getOrdre(), $b->getId()->toRfc4122()]);

        return $etapes;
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
            if ($nombre > 0 && $nombre > $e->parcoursMax() && $nombre > ($avant[$e->getId()->toRfc4122()] ?? 0)) {
                throw new JeuInvalide(\sprintf('%s : l\'exposition « %s » aurait %d parcours, %d au plus (parcours ajoutés dans l\'admin compris).', $id, $e->getLibelle(), $nombre, $e->parcoursMax()));
            }
        }
    }

    /**
     * Adresse dans le portail (#399) donnée par le jeu (`slug`), contrôlée ; null : calculée à la création (`App\Portail\Slugs`)
     * et gardée aux chargements suivants.
     */
    private function slug(Exposition|Parcours|ParcoursInteractif $e, array $v, string $id): ?string
    {
        if (!isset($v['slug'])) {
            return null;
        }
        $slug = (string) $v['slug'];
        if (1 !== preg_match('/^'.Slugs::FORMAT.'$/', $slug) || \strlen($slug) > Slugs::LONGUEUR || ($e instanceof Parcours && \in_array($slug, Slugs::RESERVES_PARCOURS, true))) {
            throw new JeuInvalide(\sprintf('%s : slug « %s » invalide (minuscules sans accent, chiffres et tirets ; « parcours » réservé).', $id, $slug));
        }

        return $slug;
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

    /** `@type:cle` → entité du jeu (chargée plus tôt) ; null si vide, ou supprimée dans l'admin (#778). */
    private function reference(mixed $ref, string $typeAttendu): ?object
    {
        if (null === $ref || '' === $ref) {
            return null;
        }
        if (!\is_string($ref) || !preg_match('/^@([a-z]+):([a-z0-9-]+)$/', $ref, $m) || $m[1] !== $typeAttendu) {
            throw new JeuInvalide(\sprintf('Référence « %s » invalide (attendu : @%s:cle).', \is_scalar($ref) ? $ref : 'tableau', $typeAttendu));
        }

        if (isset($this->absents[$m[1].':'.$m[2]])) {
            return null;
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
     *
     * @return array<string, mixed>|null
     */
    private function fiche(ParcoursInteractif $etape, mixed $fiche, string $id): ?array
    {
        if (null === $fiche || [] === $fiche) {
            return null;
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

        return $fiche;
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
