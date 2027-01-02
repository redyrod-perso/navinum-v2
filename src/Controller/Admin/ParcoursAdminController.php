<?php

namespace App\Controller\Admin;

use App\Arbre\PageDeParcours;
use App\Entity\Interactif;
use App\Entity\Exposition;
use App\Entity\Parcours;
use App\Entity\ParcoursInteractif;
use App\Form\FicheType;
use App\Form\ImageMediaType;
use App\Form\ParcoursType;
use App\Partie\Difficultes;
use App\Portail\Cartes;
use App\Portail\Fiches;
use App\Portail\PageExposition;
use App\Portail\Portail;
use App\Portail\QrCodes;
use App\Portail\SaisieDeScene;
use App\Portail\Scenes;
use App\Service\ConfigSchema;
use App\Service\JsonLisible;
use App\Service\LaunchService;
use App\Service\ApercuInteractif;
use App\Service\EditeurInteractif;
use App\Service\MediasConfiguration;
use App\Service\ModeBorne;
use App\Service\OngletsConfiguration;
use App\TempsReel\TempsReel;
use Doctrine\ORM\EntityManagerInterface;
use Doctrine\ORM\QueryBuilder;
use Symfony\Component\Form\FormError;
use Symfony\Component\Form\FormInterface;
use Symfony\Component\HttpFoundation\HeaderUtils;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Routing\Generator\UrlGeneratorInterface;
use Symfony\Component\Security\Http\Attribute\IsGranted;
use Symfony\Component\String\Slugger\AsciiSlugger;
use Symfony\Component\Uid\Uuid;
use Symfony\Component\Validator\Validator\ValidatorInterface;

/**
 * Parcours = liste ordonnée des interactifs proposés dans un musée.
 * Chaque interactif placé reçoit sa propre configuration, saisie dans un formulaire
 * généré à partir du JSON Schema que l'interactif déclare (Interactif::variable).
 */
#[Route('/admin/parcours', name: 'admin_parcours_')]
#[IsGranted('ROLE_ORGANISATEUR')]
final class ParcoursAdminController extends AbstractCrudController
{
    use OngletsConfigurationTrait;
    use OrganisateurScopeTrait;
    use SceneAdminTrait;

    private const ID = '[0-9a-f-]{36}';

    public function __construct(EntityManagerInterface $em, private readonly LaunchService $launch, private readonly TempsReel $tempsReel, private readonly MediasConfiguration $medias, private readonly EditeurInteractif $editeurs, private readonly ApercuInteractif $apercus, private readonly Fiches $fiches)
    {
        parent::__construct($em);
    }

    protected function config(): array
    {
        return [
            'entity' => Parcours::class,
            'form' => ParcoursType::class,
            'route' => 'admin_parcours_',
            'label' => 'Parcours',
            'labelPlural' => 'Parcours',
            'columns' => ['libelle' => 'Libellé', 'parcoursInteractifs' => 'Interactifs', 'ordre' => 'Ordre'],
            // Nombre d'interactifs : la liste des interactifs filtrée sur ce parcours (admin) ; l'organisateur, sans
            // accès au catalogue, va à la page des interactifs du parcours (ordre, configuration)
            'liens' => ['parcoursInteractifs' => $this->isFullAdmin()
                ? ['route' => 'admin_interactif_index', 'parametre' => 'parcours']
                : ['route' => 'admin_parcours_show', 'parametre' => 'id']],
            'search' => ['libelle'],
            'filtres' => ['exposition' => ['relation' => 'expositions', 'libelle' => 'Exposition']],
            'sort' => ['ordre' => \SortDirection::Ascending, 'libelle' => \SortDirection::Ascending],
            'templates' => 'parcours',
        ];
    }

    /** Filtre « Exposition » : les expositions de l'utilisateur (toutes pour l'admin). */
    protected function choixFiltre(string $parametre): array
    {
        $qb = $this->scopeExpositions($this->em->createQueryBuilder()->select('x')->from(Exposition::class, 'x'), 'x')
            ->orderBy('x.libelle', \SortDirection::Ascending);
        $choix = [];
        foreach ($qb->getQuery()->getResult() as $exposition) {
            $choix[$exposition->getId()->toRfc4122()] = $exposition->getLibelle();
        }

        return $choix;
    }

    protected function listQueryBuilder(): QueryBuilder
    {
        $qb = parent::listQueryBuilder();
        if ($this->isFullAdmin()) {
            return $qb;
        }

        // Parcours des expositions de l'organisateur, une seule fois chacun même s'il est dans plusieurs expositions
        // (#227 : une jointure le dupliquait, ce qui faussait le nombre de lignes par page et le total)
        $sous = $this->scopeExpositions($this->em->createQueryBuilder()->select('p2.id')->from(Parcours::class, 'p2')->innerJoin('p2.expositions', 'x'), 'x');
        foreach ($sous->getParameters() as $parametre) {
            $qb->setParameter($parametre->getName(), $parametre->getValue(), $parametre->getType());
        }

        return $qb->andWhere($qb->expr()->in('e.id', $sous->getDQL()));
    }

    protected function denyUnlessAllowed(object $entity): void
    {
        /** @var Parcours $entity */
        if (!$this->canManageParcours($entity)) {
            throw $this->createAccessDeniedException();
        }
    }

    /** Un organisateur ne supprime pas un parcours aussi utilisé dans l'exposition d'un autre (#774). */
    protected function canDelete(object $entity): bool
    {
        /** @var Parcours $entity */
        return $this->perimetre()->supprimeParcours($entity);
    }

    protected function formOptions(object $entity): array
    {
        return ['organisateur' => $this->currentOrganisateur(), 'restreint' => !$this->isFullAdmin()];
    }

    protected function redirectAfterSave(object $entity): Response
    {
        return $this->redirectToRoute('admin_parcours_show', ['id' => $entity->getId()]);
    }

    /**
     * Page du parcours (#819), dessinée par assets/admin/parcours.js : ses jeux, leur ordre, ce que voit le visiteur. Sans script, la
     * liste et ses formulaires. `?exposition=` : celle que montre l'aperçu, sinon la première que gère ce compte.
     */
    #[Route('/{id}', name: 'show', requirements: ['id' => self::ID], methods: ['GET'])]
    public function show(string $id, PageDeParcours $pages, Cartes $cartes): Response
    {
        /** @var Parcours $parcours */
        $parcours = $this->findEntity($id);
        $catalogue = $this->em->getRepository(Interactif::class)->findBy([], ['libelle' => \SortDirection::Ascending]);

        // Sections des réglages de chaque étape (#410), chacune ouverte directement par `#§…` (reglages-modele.js)
        $onglets = [];
        $etapes = [];
        foreach ($parcours->getParcoursInteractifs() as $pi) {
            $etapes[(string) $pi->getId()] = $pi;
            $schema = $pi->getInteractif()->getConfigSchema();
            if (null !== $schema && ConfigSchema::isSchema($schema)) {
                $onglets[(string) $pi->getId()] = OngletsConfiguration::onglets($schema);
            }
        }

        return $this->render('admin/parcours/show.html.twig', [
            'parcours' => $parcours,
            'page' => $pages->decrire($this->perimetre(), $parcours),
            'catalogue' => $catalogue,
            // Place du parcours sur une carte (#875) : fonds de ses expositions, et repères à choisir
            'cartes' => ['fonds' => $this->fonds($cartes, $parcours), 'reperes' => $cartes->reperes()],
            'titres' => array_map(Portail::titre(...), $etapes),
            'onglets' => $onglets,
            'sans_borne' => array_map(self::sansBorne(...), $etapes),
            // Fil en direct (canal privé, #95) : autorisation limitée au topic du parcours, envoyée au hub par la
            // librairie dans l'en-tête Authorization (pas de cookie : le hub peut être sur un autre domaine)
            'fil' => $this->tempsReel->abonnement([$topic = LaunchService::parcoursEventsTopic((string) $parcours->getId())]) + ['topics' => ['evenements' => $topic]],
        ]);
    }

    /** @return array<string, array{carte: array<string, mixed>, image: string}> cadre et image vue de haut, par clé de fond */
    private function fonds(Cartes $cartes, Parcours $parcours): array
    {
        $fonds = [];
        foreach ($parcours->getExpositions() as $exposition) {
            $cle = $exposition->estEnCarte() && $this->canManageExposition($exposition) ? $exposition->getFondCarte() : null;
            if (null !== $carte = $cartes->fond($cle)) {
                $fonds[$cle] = ['carte' => $carte, 'image' => $cartes->adresses($cle)['fixe']];
            }
        }

        return $fonds;
    }

    /**
     * Aperçu (#819), dans un cadre de la page du parcours : la vraie page de l'exposition, même en préparation ou terminée. Rien n'y est
     * compté ni lancé (`apercu` du gabarit, contrôleur portail--apercu).
     */
    #[Route('/{id}/apercu/{exposition}', name: 'apercu', requirements: ['id' => self::ID, 'exposition' => self::ID], methods: ['GET'])]
    public function apercu(string $id, string $exposition, Portail $portail, Cartes $cartes): Response
    {
        /** @var Parcours $parcours */
        $parcours = $this->findEntity($id);
        $montree = $parcours->getExpositions()->findFirst(static fn (int $i, Exposition $e): bool => $e->getId()->toRfc4122() === $exposition)
            ?? throw $this->createNotFoundException();
        if (!$this->canManageExposition($montree)) {
            throw $this->createAccessDeniedException();
        }
        $expo = PageExposition::completer($portail->apercu($montree));
        $carte = $cartes->page($expo);

        return $this->render(PageExposition::gabarit($carte), [
            'apercu' => true,
            'expo' => $expo,
            'carte' => $carte,
            'retour' => null,
            'index' => PageExposition::index([$expo]),
            'ouverte' => null,
            'rendezVous' => [],
        ]);
    }

    #[Route('/{id}/interactifs', name: 'add_interactif', requirements: ['id' => self::ID], methods: ['POST'])]
    public function addInteractif(Request $request, string $id): Response
    {
        /** @var Parcours $parcours */
        $parcours = $this->findEntity($id);
        $this->checkCsrf($request, 'placement'.$id);
        $interactifId = (string) $request->request->get('interactif');
        $interactif = Uuid::isValid($interactifId) ? $this->em->find(Interactif::class, Uuid::fromString($interactifId)) : null;
        if (null === $interactif) {
            $this->addFlash('danger', 'Interactif introuvable.');
        } else {
            $parcours->addInteractif($interactif);
            $this->em->flush();
            $this->addFlash('success', \sprintf('« %s » ajouté au parcours.', $interactif->getLibelle()));
        }

        return $this->redirectToRoute('admin_parcours_show', ['id' => $id]);
    }

    /**
     * Schéma et valeurs reprises de l'interactif pour une de ses étapes, avec les défauts des réglages communs (#410),
     * jamais enregistrées dans l'étape. Sans le mode borne : l'exposition décide (#313).
     *
     * @return array{0: ?array, 1: bool, 2: array} schéma, est-ce un JSON Schema, valeurs reprises
     */
    private function reglagesDEtape(ParcoursInteractif $pi): array
    {
        $schema = $pi->getInteractif()->getConfigSchema();
        $base = ModeBorne::sans($pi->getInteractif()->getConfigurationEffective());
        if (null === $schema || !ConfigSchema::isSchema($schema)) {
            return [$schema, false, $base];
        }
        $schema = ModeBorne::schemaDEtape($schema);

        return [$schema, true, OngletsConfiguration::base($schema, $base)];
    }

    /**
     * Expositions sur place, non terminées, où cette étape s'ouvre en mode borne alors que son interactif ne sait pas le
     * faire (#313) : avertissement, jamais un blocage.
     *
     * @return list<string> libellés
     */
    private static function sansBorne(ParcoursInteractif $pi): array
    {
        if (ModeBorne::declare($pi->getInteractif()->getConfigSchema())) {
            return [];
        }
        $expositions = array_filter($pi->getParcours()->getExpositionsTriees(), static fn (Exposition $e): bool => $e->estSurPlace() && !$e->estTerminee());

        return array_values(array_map(static fn (Exposition $e): string => $e->getLibelle(), $expositions));
    }

    /** Formulaire générique de configuration d'un interactif placé dans le parcours. */
    #[Route('/{id}/interactifs/{placement}/config', name: 'config', requirements: ['id' => self::ID, 'placement' => self::ID], methods: ['GET', 'POST'])]
    public function configure(Request $request, string $id, string $placement): Response
    {
        $pi = $this->findPlacement($id, $placement);
        [$schema, $isSchema, $base] = $this->reglagesDEtape($pi);
        $errors = [];
        $parOnglet = [];
        $submitted = null;

        if ($request->isMethod('POST')) {
            $this->checkCsrf($request, 'config'.$placement);
            if ($request->request->has('reset')) {
                $pi->setConfig(null);
                $this->em->flush();
                $this->launch->publishConfig($pi);
                $this->addFlash('success', 'Configuration réinitialisée aux valeurs par défaut de l\'interactif.');

                return $this->redirectToRoute('admin_parcours_config', ['id' => $id, 'placement' => $placement]);
            }

            // Configuration des onglets, ou fichier JSON importé (#465) : validés de la même façon
            $submitted = $this->configSoumise($request, $errors);
            $config = json_decode($submitted, true);
            $borneDemandee = \is_array($config) && ModeBorne::actif($config);
            $config = \is_array($config) ? ModeBorne::sans($config) : $config; // ancien export, ou saisie à la main : sans effet
            if ([] !== $errors) {
                $submitted = null;
            } elseif (!\is_array($config) || ([] !== $config && array_is_list($config))) {
                $errors[] = JsonLisible::erreur($submitted) ?? 'La configuration doit être un objet JSON : { … }.';
            } elseif ($isSchema) {
                [$config, $erreurs] = $this->controler($pi, $schema, $base, $config);
                foreach ($erreurs as $e) {
                    $parOnglet[$e['section']][] = $e['message'];
                }
                $errors = array_merge(...array_values($parOnglet));
            }

            if ([] === $errors) {
                $this->retenir($pi, $base, $config);
                $this->em->flush();
                $this->launch->publishConfig($pi);
                $this->addFlash('success', 'Configuration enregistrée.');
                if ($borneDemandee) {
                    $this->addFlash('info', 'Le mode borne ne se règle pas dans une étape : il suit le mode de visite de l\'exposition.');
                }

                return $this->redirectToRoute('admin_parcours_show', ['id' => $id]);
            }
        }

        [$affichee, $anciens] = $this->sansAnciensReglages($isSchema ? $schema : null, ConfigSchema::merge($base, ModeBorne::sans($pi->getConfig() ?? [])));

        return $this->render('admin/parcours/config.html.twig', [
            'placement' => $pi,
            'sans_borne' => self::sansBorne($pi),
            'image' => $this->champImage($pi)->createView(),
            'titre_repli' => Portail::titreDepuis(null, $pi->getEffectiveConfig(), $schema ?? [], $pi->getInteractif()->getLibelle()), // titre vide
            'config' => $submitted ?? json_encode((object) $affichee, \JSON_PRETTY_PRINT | \JSON_UNESCAPED_UNICODE | \JSON_UNESCAPED_SLASHES),
            'errors' => $errors,
            'anciens' => null === $submitted ? $anciens : [],
            'export' => $this->generateUrl('admin_parcours_config_export', ['id' => $id, 'placement' => $placement]),
            'export_secrets' => $this->isFullAdmin(),
            ...$this->vueOnglets($request, $isSchema ? $this->fiches->schemaDeLEtape($schema, $pi) : null, $pi->getInteractif(), $base, $parOnglet, $affichee),
        ]);
    }

    /**
     * Contrôle d'une configuration soumise pour cette étape, le même pour les deux pages de réglages et pour un essai.
     *
     * @return array{0: array, 1: list<array{section: string, message: string, chemin: ?list<string>}>} la configuration, secrets masqués
     *                                                                                        remis (#410) ; les messages
     */
    private function controler(ParcoursInteractif $pi, array $schema, array $base, array $config): array
    {
        $config = OngletsConfiguration::restaurerSecrets(OngletsConfiguration::schemaComplet($schema), $config, $pi->getEffectiveConfig());
        // Le tout est validé, avec les réglages communs ; messages rangés par onglet, champs nommés par leur titre (#225)
        $erreurs = array_map(static fn (array $e): array => ['section' => $e['onglet'], 'message' => $e['message'], 'chemin' => $e['chemin']], OngletsConfiguration::erreursParChamp($schema, $config, $base));
        foreach ($this->medias->erreursParChamp($schema, $config, $pi->getInteractif()) as $e) { // médiathèque (#148) ou image livrée (#183)
            $erreurs[] = ['section' => 'complet'] + $e;
        }

        return [$config, $erreurs];
    }

    /**
     * Garde seulement les réglages propres au parcours : le reste suit la configuration de l'interactif (#97). Textes mis en forme
     * (#578) nettoyés avant, comme les valeurs auxquelles ils sont comparés.
     */
    private function retenir(ParcoursInteractif $pi, array $base, array $config): void
    {
        $ecarts = $this->ecarts($pi, $base, $config);
        $pi->setConfig([] === $ecarts ? null : $ecarts);
    }

    private function ecarts(ParcoursInteractif $pi, array $base, array $config): array
    {
        return ConfigSchema::difference($base, $pi->getInteractif()->nettoyerTextes($config));
    }

    /**
     * Page des réglages d'une étape (#822, #824), dessinée par assets/admin/reglages.js d'après le schéma. La page `config` sert sans
     * script, et sans JSON Schema.
     */
    #[Route('/{id}/interactifs/{placement}/reglages', name: 'reglages', requirements: ['id' => self::ID, 'placement' => self::ID], methods: ['GET'])]
    public function reglages(Request $request, string $id, string $placement): Response
    {
        $pi = $this->findPlacement($id, $placement);
        [$schema, $isSchema, $base] = $this->reglagesDEtape($pi);
        if (!$isSchema) {
            return $this->redirectToRoute('admin_parcours_config', ['id' => $id, 'placement' => $placement]);
        }
        $etat = $this->etatDesReglages($pi, $schema, $base);
        $vue = $this->vueOnglets($request, $this->fiches->schemaDeLEtape($schema, $pi), $pi->getInteractif(), $base, [], $etat['config']);

        return $this->render('admin/parcours/reglages.html.twig', [
            'placement' => $pi,
            'titre' => Portail::titre($pi),
            'sans_borne' => self::sansBorne($pi),
            'anciens' => $etat['anciens'],
            'textes' => $vue['textes'],
            'apercu' => $vue['apercu'],
            'editeur' => $vue['editeur'],
            'export_secrets' => $this->isFullAdmin(),
            'secrets' => $vue['secrets'],
            'donnees' => [
                'page' => $etat,
                'schema' => $vue['schema'],
                'sections' => array_map(static fn (array $o): array => ['id' => $o['id'], 'titre' => $o['titre'], 'champs' => $o['champs']], $vue['onglets']),
                'base' => $vue['base'],
                'images' => $vue['images'],
                'medias' => $vue['textes']['medias'] ?? [],
                'miniatures' => (object) $this->medias->miniatures(),
                'jeu' => $pi->getInteractif()->getLibelle(),
                'enregistrer' => $this->generateUrl('admin_parcours_reglages_enregistrer', ['id' => $id, 'placement' => $placement]),
                'verifier' => $this->generateUrl('admin_parcours_reglages_verifier', ['id' => $id, 'placement' => $placement]),
                'essayer' => null === $pi->getInteractif()->getAdresseLancement() ? null : $this->generateUrl('admin_parcours_reglages_essayer', ['id' => $id, 'placement' => $placement]),
                'libre' => $vue['libre'],
                'apercu' => isset($vue['apercu']['adresse']) ? $vue['apercu'] : null,
                'editeur' => isset($vue['editeur']['adresse']) ? array_diff_key($vue['editeur'], ['erreurs' => true]) : null,
            ],
        ]);
    }

    /**
     * Enregistre d'un coup la configuration, le titre, l'image et l'adresse de l'étape : `donnees` = `{ config, etape: { titre, image, slug },
     * etat }` en JSON. Refus : rien n'est enregistré, `{ error, code, erreurs: [{ section, message, chemin }] }` ; `chemin` : le réglage en
     * cause, `['salles', '1', 'titre']`, ou null.
     */
    #[Route('/{id}/interactifs/{placement}/reglages', name: 'reglages_enregistrer', requirements: ['id' => self::ID, 'placement' => self::ID], methods: ['POST'])]
    public function enregistrerReglages(Request $request, string $id, string $placement, ValidatorInterface $validateur): JsonResponse
    {
        $pi = $this->findPlacement($id, $placement);
        $lus = $this->reglagesSoumis($request, $pi);
        if ($lus instanceof JsonResponse) {
            return $lus;
        }
        [$schema, $base, $donnees] = $lus;
        $etape = $donnees['etape'] ?? null;
        if (!\is_array($etape) || !\is_string($etape['titre'] ?? null) || !\is_string($etape['image'] ?? null) || !\is_string($etape['slug'] ?? null)) {
            return $this->refus('Ces réglages ne se lisent pas : recharge la page.', 'VALIDATION', 422);
        }
        if (($donnees['etat'] ?? null) !== $this->etatDesReglages($pi, $schema, $base)['etat']) {
            return $this->refus('Pas enregistré : ces réglages ont changé depuis l\'ouverture de la page. Recharge-la, puis refais tes changements.', 'CONFLIT', 409);
        }

        [$config, $erreurs] = $this->controler($pi, $schema, $base, ModeBorne::sans($donnees['config']));
        $avant = [$pi->getTitre(), $pi->getImage(), $pi->getSlug()];
        foreach ($this->poserEtape($pi, $validateur, $etape['titre'], $etape['image'], $etape['slug']) as $e) {
            $erreurs[] = ['section' => 'etape', 'message' => $e['message'], 'chemin' => \in_array($e['champ'], ['titre', 'image', 'slug'], true) ? [$e['champ']] : null];
        }
        if ([] !== $erreurs) {
            $pi->setTitre($avant[0])->setImage($avant[1])->setSlug($avant[2]);

            return $this->refus('Rien n\'est enregistré : des réglages sont à corriger.', 'VALIDATION', 422, $erreurs);
        }
        $this->retenir($pi, $base, $config);
        $this->em->flush();
        $this->launch->publishConfig($pi);

        return $this->json(['page' => $this->etatDesReglages($pi, $schema, $base)]);
    }

    /** Contrôle ces réglages sans rien enregistrer (#824), pour l'éditeur du jeu : `{ erreurs }`, comme un refus ; vide, tout est juste. */
    #[Route('/{id}/interactifs/{placement}/reglages/verifier', name: 'reglages_verifier', requirements: ['id' => self::ID, 'placement' => self::ID], methods: ['POST'])]
    public function verifierReglages(Request $request, string $id, string $placement): JsonResponse
    {
        $pi = $this->findPlacement($id, $placement);
        $lus = $this->reglagesSoumis($request, $pi);
        if ($lus instanceof JsonResponse) {
            return $lus;
        }
        [$schema, $base, $donnees] = $lus;

        return $this->json(['erreurs' => $this->controler($pi, $schema, $base, ModeBorne::sans($donnees['config']))[1]]);
    }

    /**
     * Essaie le jeu avec des réglages pas encore enregistrés (#824) : contrôlés comme à l'enregistrement, ils ne valent que pour le
     * lancement rendu, `{ adresse }`. L'étape ne change pas ({@see LaunchService::creerEssai()}).
     */
    #[Route('/{id}/interactifs/{placement}/reglages/essayer', name: 'reglages_essayer', requirements: ['id' => self::ID, 'placement' => self::ID], methods: ['POST'])]
    public function essayerReglages(Request $request, string $id, string $placement): JsonResponse
    {
        $pi = $this->findPlacement($id, $placement);
        $lus = $this->reglagesSoumis($request, $pi);
        if ($lus instanceof JsonResponse) {
            return $lus;
        }
        [$schema, $base, $donnees] = $lus;
        if (null === $pi->getInteractif()->getAdresseLancement()) {
            return $this->refus('Ce jeu n\'a pas d\'adresse : il ne s\'ouvre pas d\'ici.', 'VALIDATION', 422);
        }
        [$config, $erreurs] = $this->controler($pi, $schema, $base, ModeBorne::sans($donnees['config']));
        if ([] !== $erreurs) {
            return $this->refus('Des réglages sont à corriger avant d\'essayer.', 'VALIDATION', 422, $erreurs);
        }
        $config = ConfigSchema::merge($pi->getInteractif()->getConfigurationEffective(), $this->ecarts($pi, $base, $config));

        return $this->json(['adresse' => $this->launch->launchUrl($this->launch->creerEssai($pi, $config))]);
    }

    /** @param list<array{section: string, message: string, chemin: ?list<string>}> $erreurs */
    private function refus(string $message, string $code, int $statut, array $erreurs = []): JsonResponse
    {
        return $this->json(['error' => $message, 'code' => $code, 'erreurs' => $erreurs], $statut);
    }

    /**
     * Jeton vérifié et réglages lus d'un envoi de la page, ou le refus.
     *
     * @return array{0: array, 1: array, 2: array{config: array}}|JsonResponse schéma, valeurs reprises, ce qui est envoyé
     */
    private function reglagesSoumis(Request $request, ParcoursInteractif $pi): array|JsonResponse
    {
        if (!$this->isCsrfTokenValid('config'.$pi->getId(), $request->request->getString('_token'))) {
            return $this->refus('Jeton de sécurité invalide : recharge la page.', 'NON_AUTORISE', 403);
        }
        [$schema, $isSchema, $base] = $this->reglagesDEtape($pi);
        $donnees = json_decode($request->request->getString('donnees'), true);
        $config = \is_array($donnees) ? $donnees['config'] ?? null : null;
        if (!$isSchema || !\is_array($config) || ([] !== $config && array_is_list($config))) {
            return $this->refus('Ces réglages ne se lisent pas : recharge la page.', 'VALIDATION', 422);
        }

        return [$schema, $base, $donnees];
    }

    /**
     * Ce que règle la page : la configuration montrée, l'étape dans le portail, et `etat`, l'empreinte qui dit si l'un des deux, ou les
     * valeurs reprises de l'interactif, a changé entre-temps.
     *
     * @return array{config: object, etape: array{titre: string, image: string, slug: string}, repli: string, etat: string, anciens: list<string>}
     */
    private function etatDesReglages(ParcoursInteractif $pi, array $schema, array $base): array
    {
        [$config, $anciens] = $this->sansAnciensReglages($schema, ConfigSchema::merge($base, ModeBorne::sans($pi->getConfig() ?? [])));
        $etape = ['titre' => (string) $pi->getTitre(), 'image' => (string) $pi->getImage(), 'slug' => (string) $pi->getSlug()];

        return [
            'config' => $config,
            'etape' => $etape,
            'repli' => Portail::titreDepuis(null, $pi->getEffectiveConfig(), $schema, $pi->getInteractif()->getLibelle()),
            'etat' => hash('xxh128', serialize([$pi->getConfig(), $etape, $base])),
            'anciens' => $anciens,
        ];
    }

    /** Onglet « Scène » (#604) : ce que le portail montre dans l'anneau de l'étape. */
    #[Route('/{id}/interactifs/{placement}/scene', name: 'scene', requirements: ['id' => self::ID, 'placement' => self::ID], methods: ['GET', 'POST'])]
    public function scene(Request $request, string $id, string $placement, Scenes $scenes, SaisieDeScene $saisie): Response
    {
        $pi = $this->findPlacement($id, $placement);

        return $this->pageDeScene($request, $pi, $scenes, $saisie, 'admin/parcours/scene.html.twig', ['placement' => $pi, 'titre' => Portail::titre($pi)]);
    }

    /**
     * Onglet « Fiche du portail » (#705) : textes de l'affiche et du chemin. Un champ vide suit le texte livré par le jeu, montré
     * sous le champ ; « Revenir à la fiche du jeu » les vide tous.
     */
    #[Route('/{id}/interactifs/{placement}/fiche', name: 'fiche', requirements: ['id' => self::ID, 'placement' => self::ID], methods: ['GET', 'POST'])]
    public function fiche(Request $request, string $id, string $placement): Response
    {
        $pi = $this->findPlacement($id, $placement);
        $adresse = $this->generateUrl('admin_parcours_fiche', ['id' => $id, 'placement' => $placement]);
        if ($request->isMethod('POST') && $request->request->has('livree')) {
            $this->checkCsrf($request, 'fiche'.$placement);
            $pi->setFiche(null);
            $this->em->flush();
            $this->addFlash('success', 'Textes du musée supprimés : l\'étape a retrouvé la fiche du jeu.');

            return $this->redirect($adresse);
        }
        $livree = $this->fiches->livree($pi);
        $form = $this->createForm(FicheType::class, $pi->getFiche(), ['niveaux' => $this->niveaux($pi)]);
        $form->handleRequest($request);
        if ($form->isSubmitted() && $form->isValid()) {
            $donnees = $form->getData();
            // Phrase d'un niveau que le jeu n'a plus : aucun champ ne la montre, elle part. Celle d'un niveau optionnel décoché reste (#760)
            $declares = Difficultes::declaration($pi->getInteractif()->getConfigSchema())['niveaux'] ?? [];
            $donnees['niveaux'] = array_intersect_key($donnees['niveaux'] ?? [], array_flip(array_column($declares, 'id')));
            $saisie = Fiches::nettoyer($donnees);
            $erreurs = null === $saisie ? [] : $this->fiches->erreurs($saisie, $pi);
            if ([] === $erreurs) {
                $pi->setFiche($saisie);
                $this->em->flush();
                $lourdes = $this->fiches->imagesLourdes($pi);
                $this->addFlash([] === $lourdes ? 'success' : 'warning', 'Fiche enregistrée.'.([] === $lourdes ? '' : \sprintf(
                    ' Image lourde pour un téléphone (plus de %d Ko) : %s.', Fiches::POIDS_MAX / 1024, implode(', ', $lourdes))));

                return $this->redirect($adresse);
            }
            foreach ($erreurs as $champ => $message) {
                self::champDeScene($form, $champ)->addError(new FormError($message));
            }
        }

        return $this->render('admin/parcours/fiche.html.twig', [
            'placement' => $pi,
            'titre' => Portail::titre($pi),
            'form' => $form,
            'livree' => $livree,
            'reglee' => null !== $pi->getFiche(),
            'erreurs' => self::erreursDeSaisie($form),
        ]);
    }

    /**
     * Niveaux de difficulté du jeu de cette étape, au nom qu'ils y ont (#760) ; un niveau optionnel, seulement si elle le propose.
     *
     * @return list<array{id: string, nom: string}>
     */
    private function niveaux(ParcoursInteractif $pi): array
    {
        $declaration = Difficultes::declaration($this->fiches->schemaDeLEtape($pi->getInteractif()->getConfigSchema(), $pi));
        if (null === $declaration) {
            return [];
        }
        $proposes = Difficultes::proposes($pi->getEffectiveConfig(), $declaration);

        return array_values(array_filter($declaration['niveaux'], static fn (array $n): bool => !$n['optionnel'] || \in_array($n['id'], $proposes, true)));
    }

    /**
     * Aperçu de la fiche (#705), dans un cadre : celle qui est enregistrée, ou en POST celle du formulaire, sans rien enregistrer.
     * C'est le gabarit du portail, sans ses scripts. Une image refusée n'est pas montrée.
     */
    #[Route('/{id}/interactifs/{placement}/fiche/apercu', name: 'fiche_apercu', requirements: ['id' => self::ID, 'placement' => self::ID], methods: ['GET', 'POST'])]
    public function apercuFiche(Request $request, string $id, string $placement, Portail $portail): Response
    {
        $pi = clone $this->findPlacement($id, $placement); // jamais enregistré
        if ($request->isMethod('POST')) {
            $form = $this->createForm(FicheType::class, null, ['csrf_protection' => false, 'niveaux' => $this->niveaux($pi)]);
            $form->submit($request->request->all()[$form->getName()] ?? []);
            $saisie = Fiches::nettoyer(\is_array($form->getData()) ? $form->getData() : null) ?? [];
            $refusees = array_intersect_key($this->fiches->erreurs($saisie, $pi), Fiches::images($saisie));
            foreach (array_keys($refusees) as $champ) {
                if (1 === preg_match('/^etapes\[(\d)\]/', $champ, $m)) {
                    unset($saisie['etapes'][(int) $m[1]]['image']);
                } else {
                    unset($saisie['arrivee']['image']);
                }
            }
            $pi->setFiche($saisie);
        }
        $etape = $portail->etape($pi);

        return $this->render('admin/parcours/fiche_apercu.html.twig', ['index' => [$etape['id'] => Portail::presentation($etape, null)], 'ouverte' => $etape['id']]);
    }

    /**
     * Export JSON de la configuration complète d'une étape (#465) : valeurs effectives, réglages communs et clés hors
     * schéma compris. Les secrets ne sont exportés que pour un admin ; un organisateur reçoit « ••• », qu'un import
     * garde tels quels.
     */
    #[Route('/{id}/interactifs/{placement}/config/export', name: 'config_export', requirements: ['id' => self::ID, 'placement' => self::ID], methods: ['GET'])]
    public function exportConfig(string $id, string $placement): Response
    {
        $pi = $this->findPlacement($id, $placement);
        [$schema, $isSchema, $base] = $this->reglagesDEtape($pi);

        return $this->exportJson(
            ConfigSchema::merge($base, ModeBorne::sans($pi->getConfig() ?? [])),
            $isSchema ? $schema : null,
            $this->isFullAdmin(),
            $pi->getParcours()->getLibelle().' '.$pi->getInteractif()->getLibelle(),
        );
    }

    #[Route('/{id}/interactifs/{placement}/deplacer/{direction}', name: 'move', requirements: ['id' => self::ID, 'placement' => self::ID, 'direction' => 'up|down'], methods: ['POST'])]
    public function move(Request $request, string $id, string $placement, string $direction): Response
    {
        $pi = $this->findPlacement($id, $placement);
        $this->checkCsrf($request, 'placement'.$id);

        // Renumérote 0..n puis échange avec le voisin.
        $list = array_values($pi->getParcours()->getParcoursInteractifs()->toArray());
        usort($list, static fn (ParcoursInteractif $a, ParcoursInteractif $b) => $a->getOrdre() <=> $b->getOrdre());
        $index = array_search($pi, $list, true);
        $target = 'up' === $direction ? $index - 1 : $index + 1;
        if (isset($list[$target])) {
            [$list[$index], $list[$target]] = [$list[$target], $list[$index]];
        }
        foreach ($list as $i => $item) {
            $item->setOrdre($i);
        }
        $this->em->flush();

        return $this->redirectToRoute('admin_parcours_show', ['id' => $id]);
    }

    #[Route('/{id}/interactifs/{placement}/retirer', name: 'remove_interactif', requirements: ['id' => self::ID, 'placement' => self::ID], methods: ['POST'])]
    public function removeInteractif(Request $request, string $id, string $placement): Response
    {
        $pi = $this->findPlacement($id, $placement);
        $this->checkCsrf($request, 'placement'.$id);
        $pi->getParcours()->removeParcoursInteractif($pi);
        $this->em->flush();
        $this->addFlash('success', \sprintf('« %s » retiré du parcours (sa configuration est supprimée).', $pi->getInteractif()->getLibelle()));

        return $this->redirectToRoute('admin_parcours_show', ['id' => $id]);
    }

    /** Lance l'interactif tel qu'un visiteur le verrait dans ce parcours (visiteur anonyme). */
    #[Route('/{id}/interactifs/{placement}/lancer', name: 'launch', requirements: ['id' => self::ID, 'placement' => self::ID], methods: ['POST'])]
    public function launch(Request $request, string $id, string $placement): Response
    {
        $pi = $this->findPlacement($id, $placement);
        $this->checkCsrf($request, 'placement'.$id);
        $url = $this->launch->launchUrl($this->launch->createToken($pi->getInteractif(), $pi));
        if (null === $url) {
            $this->addFlash('warning', 'Cet interactif n\'a pas d\'URL de lancement.');

            return $this->redirectToRoute('admin_parcours_show', ['id' => $id]);
        }

        return $this->redirect($url);
    }

    /**
     * Titre (#464), image (#650) et adresse de l'étape dans le portail (#399) : le slug est modifiable à la main (vide : recalculé
     * depuis le titre). Un lien déjà partagé ou un QR code déjà imprimé ne mène plus à l'étape après un changement.
     */
    #[Route('/{id}/interactifs/{placement}/adresse', name: 'adresse', requirements: ['id' => self::ID, 'placement' => self::ID], methods: ['POST'])]
    public function adresse(Request $request, string $id, string $placement, ValidatorInterface $validateur): Response
    {
        $pi = $this->findPlacement($id, $placement);
        $this->checkCsrf($request, 'placement'.$id);
        $saisie = $request->request;
        $erreurs = $this->poserEtape($pi, $validateur, $saisie->has('titre') ? (string) $saisie->get('titre', '') : null, $saisie->has('image') ? $saisie->all()['image'] : null, (string) $saisie->get('slug', ''));
        if ([] !== $erreurs) {
            $this->addFlash('danger', 'Étape non modifiée : '.$erreurs[0]['message']);
        } else {
            $this->em->flush();
            $this->addFlash('success', \sprintf('Étape « %s », adresse « %s ».', Portail::titre($pi), $pi->getSlug()));
        }

        return $this->redirectToRoute('admin_parcours_config', ['id' => $id, 'placement' => $placement]);
    }

    /**
     * Pose le titre, l'image et l'adresse d'une étape ; refusés, elle garde les siens. `null` : ne change pas.
     *
     * @return list<array{champ: string, message: string}>
     */
    private function poserEtape(ParcoursInteractif $pi, ValidatorInterface $validateur, ?string $titre, mixed $image, string $slug): array
    {
        $avant = [$pi->getTitre(), $pi->getImage(), $pi->getSlug()];
        if (null !== $titre) {
            $pi->setTitre($titre);
        }
        $pi->setSlug($slug);
        $erreurs = [];
        if (null !== $image) {
            $champ = $this->champImage($pi)->submit($image);
            $erreurs = array_map(static fn (FormError $e): array => ['champ' => 'image', 'message' => $e->getMessage()], iterator_to_array($champ->getErrors(), false));
            $pi->setImage($champ->getData());
        }
        foreach ($validateur->validate($pi, groups: ['Default']) as $e) {
            $erreurs[] = ['champ' => $e->getPropertyPath(), 'message' => (string) $e->getMessage()];
        }
        if ([] !== $erreurs) {
            $pi->setTitre($avant[0])->setImage($avant[1])->setSlug($avant[2]);
        }

        return $erreurs;
    }

    /** Champ « Image de l'étape » (#650) : celui des autres images de l'admin, avec ses contrôles. */
    private function champImage(ParcoursInteractif $pi): FormInterface
    {
        return $this->container->get('form.factory')->createNamed('image', ImageMediaType::class, $pi->getImage(), ['label' => 'Image de l\'étape']);
    }

    /**
     * QR code d'une étape (#94) : SVG (ou PNG avec `?format=png`) de son adresse permanente, à imprimer, dans la
     * première exposition du parcours (ou `?exposition=<id>`, #399).
     */
    #[Route('/{id}/interactifs/{placement}/qr', name: 'qr', requirements: ['id' => self::ID, 'placement' => self::ID], methods: ['GET'])]
    public function qr(Request $request, string $id, string $placement): Response
    {
        $pi = $this->findPlacement($id, $placement);
        $exposition = $this->expositionDesQr($pi->getParcours(), $request);
        if (null === $exposition) {
            $this->addFlash('warning', 'Rattachez d\'abord le parcours à une exposition : l\'adresse d\'une étape passe par son exposition.');

            return $this->redirectToRoute('admin_parcours_show', ['id' => $id]);
        }
        $adresse = $this->adresseEtape($pi, $exposition);
        $png = 'png' === $request->query->get('format');
        $nom = 'qr-'.(new AsciiSlugger('fr'))->slug(Portail::titre($pi))->lower().($png ? '.png' : '.svg');

        return new Response($png ? QrCodes::png($adresse) : QrCodes::svg($adresse), 200, [
            'Content-Type' => $png ? 'image/png' : 'image/svg+xml',
            'Content-Disposition' => HeaderUtils::makeDisposition($request->query->getBoolean('telecharger') ? 'attachment' : 'inline', $nom),
        ]);
    }

    /** Planche imprimable des QR codes d'un parcours (#94) : un cartel par étape. */
    #[Route('/{id}/qr', name: 'qr_planche', requirements: ['id' => self::ID], methods: ['GET'])]
    public function planche(Request $request, string $id): Response
    {
        /** @var Parcours $parcours */
        $parcours = $this->findEntity($id);
        $exposition = $this->expositionDesQr($parcours, $request);
        $cartels = [];
        foreach (null === $exposition ? [] : $parcours->getParcoursInteractifs() as $pi) {
            $adresse = $this->adresseEtape($pi, $exposition);
            $cartels[] = ['titre' => Portail::titre($pi), 'adresse' => $adresse, 'svg' => QrCodes::svg($adresse, 240)];
        }

        return $this->render('admin/parcours/qr.html.twig', ['parcours' => $parcours, 'exposition' => $exposition, 'cartels' => $cartels]);
    }

    /** Exposition des adresses des QR codes : celle demandée (`?exposition=<id>`), sinon la première du parcours. */
    private function expositionDesQr(Parcours $parcours, Request $request): ?Exposition
    {
        $expositions = $parcours->getExpositionsTriees();
        foreach ($expositions as $exposition) {
            if ($exposition->getId()->toRfc4122() === $request->query->get('exposition')) {
                return $exposition;
            }
        }

        return $expositions[0] ?? null;
    }

    /** Adresse permanente et lisible d'une étape dans le portail (#399), celle de son QR code. */
    private function adresseEtape(ParcoursInteractif $pi, Exposition $exposition): string
    {
        return $this->generateUrl('portail_etape', [
            'exposition' => $exposition->getSlug(),
            'parcours' => $pi->getParcours()->getSlug(),
            'etape' => $pi->getSlug(),
        ], UrlGeneratorInterface::ABSOLUTE_URL);
    }

    private function findPlacement(string $parcoursId, string $placementId): ParcoursInteractif
    {
        /** @var Parcours $parcours */
        $parcours = $this->findEntity($parcoursId);
        foreach ($parcours->getParcoursInteractifs() as $pi) {
            if ((string) $pi->getId() === $placementId) {
                return $pi;
            }
        }
        throw $this->createNotFoundException();
    }

    /** Supprimé en cascade avec l'élément : chiffré dans la confirmation de suppression (#227). */
    protected function cascades(): array
    {
        return [
            [ParcoursInteractif::class, 'parcours', 'étape (interactif placé, avec ses rendez-vous)', 'étapes (interactifs placés, avec leurs rendez-vous)'],
        ];
    }
}
