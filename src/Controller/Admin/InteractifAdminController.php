<?php

namespace App\Controller\Admin;

use App\Entity\Peripherique;
use App\Entity\MemoireJoueur;
use App\Entity\LaunchToken;
use App\Entity\ParcoursInteractif;
use App\Entity\Interactif;
use App\Entity\Parcours;
use App\Entity\Medaille;
use App\Gamification\RulesSchema;
use App\Form\InteractifType;
use App\Service\ConfigSchema;
use App\Service\JsonLisible;
use App\Service\LaunchService;
use App\Service\ApercuInteractif;
use App\Service\EditeurInteractif;
use App\Service\MediasConfiguration;
use App\Service\ManifestImporter;
use App\Service\OngletsConfiguration;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\IsGranted;

/**
 * Catalogue des interactifs (modules publiés). Leur configuration propre (#97) se règle ici ; chaque parcours la
 * complète depuis sa page (ParcoursAdminController).
 */
#[Route('/admin/interactifs', name: 'admin_interactif_')]
#[IsGranted('ROLE_ADMIN')]
final class InteractifAdminController extends AbstractCrudController
{
    use OngletsConfigurationTrait;

    public function __construct(
        EntityManagerInterface $em,
        private readonly ManifestImporter $importer,
        private readonly LaunchService $launch,
        private readonly MediasConfiguration $medias,
        private readonly EditeurInteractif $editeurs,
        private readonly ApercuInteractif $apercus,
    ) {
        parent::__construct($em);
    }

    protected function config(): array
    {
        return [
            'entity' => Interactif::class,
            'form' => InteractifType::class,
            'route' => 'admin_interactif_',
            'label' => 'Interactif',
            'labelPlural' => 'Interactifs',
            'columns' => [
                'libelle' => 'Libellé',
                'version' => 'Version',
                'editeur' => 'Éditeur',
                'sourceType' => 'Type',
                'configurable' => 'Configurable',
                'parcoursInteractifs' => 'Parcours',
            ],
            'search' => ['libelle', 'editeur', 'categorie'],
            // Interactifs placés dans un parcours (lien depuis le nombre d'interactifs de la liste des parcours)
            'filtres' => ['parcours' => ['relation' => 'parcoursInteractifs.parcours', 'libelle' => 'Parcours']],
            'sort' => ['libelle' => \SortDirection::Ascending],
            'templates' => 'interactif',
        ];
    }

    /** Enregistre (ou met à jour) un interactif en collant son manifeste navinum.json. */
    /** Filtre « Parcours » : tous les parcours (le catalogue est réservé à l'admin). */
    protected function choixFiltre(string $parametre): array
    {
        $choix = [];
        foreach ($this->em->getRepository(Parcours::class)->createQueryBuilder('p')->orderBy('p.ordre', \SortDirection::Ascending)->addOrderBy('p.libelle', \SortDirection::Ascending)->getQuery()->getResult() as $parcours) {
            $choix[$parcours->getId()->toRfc4122()] = $parcours->getLibelle();
        }

        return $choix;
    }

    #[Route('/import', name: 'import', methods: ['GET', 'POST'])]
    public function import(Request $request): Response
    {
        $json = (string) $request->request->get('manifest', '');
        $error = null;
        if ($request->isMethod('POST')) {
            $this->checkCsrf($request, 'import_manifest');
            try {
                [$interactif, $created, $rapport] = $this->importer->import($json);
                $this->addFlash('success', \sprintf('Interactif « %s » %s depuis son manifeste.', $interactif->getLibelle(), $created ? 'créé' : 'mis à jour'));
                if (!$created && [] !== $rapport['reglesAjoutees']) {
                    $this->addFlash('info', 'Règles de gamification ajoutées depuis le manifeste : '.implode(', ', $rapport['reglesAjoutees']).' (vos réglages existants sont conservés).');
                }
                if ([] !== $rapport['medaillesCreees']) {
                    $this->addFlash('info', 'Médailles créées : '.implode(', ', $rapport['medaillesCreees']).'.');
                }
                if ([] !== $rapport['medaillesExistantes']) {
                    $this->addFlash('info', 'Médailles déjà présentes, laissées telles quelles : '.implode(', ', $rapport['medaillesExistantes']).'.');
                }
                if ([] !== $rapport['avertissements']) { // champs sans « title » : import fait, à corriger dans le manifeste (#225)
                    $this->addFlash('warning', \sprintf('%d avertissement(s) du manifeste : %s', \count($rapport['avertissements']), implode(' ', $rapport['avertissements'])));
                }
                if ([] !== $rapport['imagesImportees']) {
                    $this->addFlash('info', 'Images de médailles importées dans la médiathèque : '.implode(', ', $rapport['imagesImportees']).'.');
                }
                foreach (ManifestImporter::alertes($rapport) as $alerte) { // ce que l'import n'a pas appliqué (#226)
                    $this->addFlash('warning', $alerte);
                }

                return $this->redirectToRoute('admin_interactif_edit', ['id' => $interactif->getId()]);
            } catch (\InvalidArgumentException $e) {
                $error = $e->getMessage();
            }
        }

        return $this->render('admin/interactif/import.html.twig', ['manifest' => $json, 'error' => $error]);
    }

    /**
     * Règles de gamification de l'interactif (XP, médailles) : formulaire généré depuis
     * RulesSchema, validé côté serveur (structure + syntaxe des expressions).
     */
    #[Route('/{id}/gamification', name: 'gamification', requirements: ['id' => '[0-9a-f-]{36}'], methods: ['GET', 'POST'])]
    public function gamification(Request $request, string $id): Response
    {
        /** @var Interactif $interactif */
        $interactif = $this->findEntity($id);
        $errors = [];
        $submitted = null;

        if ($request->isMethod('POST')) {
            $this->checkCsrf($request, 'gamification'.$id);
            $submitted = (string) $request->request->get('regles', '');
            $regles = json_decode($submitted, true);
            $errors = RulesSchema::validate($regles);
            if ([] === $errors) {
                $regles = RulesSchema::normalize($regles);
                $vide = [] === ($regles['xp'] ?? []) && [] === ($regles['medailles'] ?? []);
                $interactif->setGamification($vide ? null : $regles);
                $this->em->flush();
                $this->addFlash('success', $vide ? 'Règles de gamification supprimées.' : 'Règles de gamification enregistrées.');

                return $this->redirectToRoute('admin_interactif_index');
            }
        }

        $medailles = array_map(
            static fn (Medaille $m) => $m->getLibelle(),
            $this->em->getRepository(Medaille::class)->findBy([], ['libelle' => \SortDirection::Ascending]),
        );

        return $this->render('admin/interactif/gamification.html.twig', [
            'interactif' => $interactif,
            'schema' => RulesSchema::schema(),
            'regles' => $submitted ?? json_encode($interactif->getGamification() ?? ['xp' => [], 'medailles' => []], \JSON_PRETTY_PRINT | \JSON_UNESCAPED_UNICODE | \JSON_UNESCAPED_SLASHES),
            'errors' => $errors,
            'medailles' => $medailles,
        ]);
    }

    /**
     * Configuration propre à l'interactif (#97) : formulaire généré depuis son schéma, sur ses valeurs par défaut.
     * Seuls les écarts aux défauts sont enregistrés (un nouvel import ne les écrase jamais) ; chaque parcours peut
     * encore la compléter. Publiée aux interactifs en cours.
     */
    #[Route('/{id}/configuration', name: 'config', requirements: ['id' => '[0-9a-f-]{36}'], methods: ['GET', 'POST'])]
    public function configuration(Request $request, string $id): Response
    {
        /** @var Interactif $interactif */
        $interactif = $this->findEntity($id);
        $schema = $interactif->getConfigSchema();
        $isSchema = null !== $schema && ConfigSchema::isSchema($schema);
        // Valeurs reprises du manifeste, avec les défauts des réglages communs (#410) : jamais enregistrées ici
        $base = $isSchema ? OngletsConfiguration::base($schema, $interactif->getDefaultConfig()) : $interactif->getDefaultConfig();
        $errors = [];
        $parOnglet = [];
        $submitted = null;

        if ($request->isMethod('POST')) {
            $this->checkCsrf($request, 'configuration'.$id);
            if ($request->request->has('reset')) {
                $interactif->setConfiguration(null);
            } else {
                // Configuration des onglets, ou fichier JSON importé (#465) : validés de la même façon
                $submitted = $this->configSoumise($request, $errors);
                $config = json_decode($submitted, true);
                if ([] !== $errors) {
                    $submitted = null;
                } elseif (!\is_array($config) || ([] !== $config && array_is_list($config))) {
                    $errors[] = JsonLisible::erreur($submitted) ?? 'La configuration doit être un objet JSON : { … }.';
                } elseif ($isSchema) {
                    // Secret laissé masqué dans le JSON d'un onglet : il garde sa valeur (#410)
                    $config = OngletsConfiguration::restaurerSecrets(OngletsConfiguration::schemaComplet($schema), $config, $interactif->getConfigurationEffective());
                    // Le tout est validé, avec les réglages communs ; messages rangés par onglet, champs nommés par leur titre (#225)
                    $parOnglet = OngletsConfiguration::erreursParOnglet($schema, $config, $base);
                    if ([] !== ($medias = $this->medias->erreurs($schema, $config, $interactif))) { // médiathèque (#148) ou image livrée (#183)
                        $parOnglet['complet'] = [...$parOnglet['complet'] ?? [], ...$medias];
                    }
                    $errors = array_merge(...array_values($parOnglet));
                }
                if ([] === $errors) {
                    // Textes mis en forme (#578) nettoyés avant de chercher les écarts aux défauts, nettoyés eux aussi
                    $interactif->setConfiguration(ConfigSchema::difference($base, $interactif->nettoyerTextes($config)));
                }
            }
            if ([] === $errors) {
                $this->em->flush();
                foreach ($interactif->getParcoursInteractifs() as $placement) {
                    $this->launch->publishConfig($placement);
                }
                $this->addFlash('success', $request->request->has('reset')
                    ? 'Configuration de l\'interactif réinitialisée aux valeurs par défaut du manifeste.'
                    : 'Configuration de l\'interactif enregistrée.');

                return $this->redirectToRoute('admin_interactif_index');
            }
        }

        [$affichee, $anciens] = $this->sansAnciensReglages($isSchema ? $schema : null, ConfigSchema::merge($base, $interactif->getConfiguration() ?? []));

        return $this->render('admin/interactif/config.html.twig', [
            'interactif' => $interactif,
            'config' => $submitted ?? json_encode((object) $affichee, \JSON_PRETTY_PRINT | \JSON_UNESCAPED_UNICODE | \JSON_UNESCAPED_SLASHES),
            'errors' => $errors,
            'anciens' => null === $submitted ? $anciens : [],
            'export' => $this->generateUrl('admin_interactif_config_export', ['id' => $id]),
            'export_secrets' => true, // page réservée à l'admin
            ...$this->vueOnglets($request, $isSchema ? $schema : null, $interactif, $base, $parOnglet, $affichee),
        ]);
    }

    /** Export JSON de la configuration complète de l'interactif (#465), secrets compris (page réservée à l'admin). */
    #[Route('/{id}/configuration/export', name: 'config_export', requirements: ['id' => '[0-9a-f-]{36}'], methods: ['GET'])]
    public function exportConfiguration(string $id): Response
    {
        /** @var Interactif $interactif */
        $interactif = $this->findEntity($id);
        $schema = $interactif->getConfigSchema();
        $isSchema = null !== $schema && ConfigSchema::isSchema($schema);
        $base = $isSchema ? OngletsConfiguration::base($schema, $interactif->getDefaultConfig()) : $interactif->getDefaultConfig();

        return $this->exportJson(ConfigSchema::merge($base, $interactif->getConfiguration() ?? []), $isSchema ? $schema : null, true, $interactif->getLibelle());
    }

    /** Lance l'interactif avec sa configuration par défaut (aperçu, sans parcours ni visiteur). */
    #[Route('/{id}/apercu', name: 'preview', requirements: ['id' => '[0-9a-f-]{36}'], methods: ['POST'])]
    public function preview(Request $request, string $id): Response
    {
        /** @var Interactif $interactif */
        $interactif = $this->findEntity($id);
        $this->checkCsrf($request, 'preview'.$id);
        $url = $this->launch->launchUrl($this->launch->createToken($interactif, apercu: true));
        if (null === $url) {
            $this->addFlash('warning', 'Cet interactif n\'a pas d\'URL de lancement (champ « URL fichier interactif »).');

            return $this->redirectToRoute('admin_interactif_index');
        }

        return $this->redirect($url);
    }

    /** Supprimé en cascade avec l'élément : chiffré dans la confirmation de suppression (#227). */
    protected function cascades(): array
    {
        return [
            [ParcoursInteractif::class, 'interactif', 'étape de parcours (avec ses rendez-vous)', 'étapes de parcours (avec leurs rendez-vous)'],
            [LaunchToken::class, 'interactif', 'jeton de lancement', 'jetons de lancement'],
            [MemoireJoueur::class, 'interactif', 'mémoire de joueur', 'mémoires de joueurs'],
            [Peripherique::class, 'interactif', 'périphérique', 'périphériques'],
        ];
    }
}
