<?php

namespace App\Controller\Admin;

use App\Arbre\ArbreDuMusee;
use App\Entity\Exposition;
use App\Entity\Parcours;
use App\Entity\Poste;
use App\Form\ExpositionType;
use App\Portail\Cartes;
use App\Portail\PageExposition;
use App\Portail\Portail;
use App\Portail\Reglages;
use App\Portail\SaisieDeScene;
use App\Portail\Scenes;
use App\Service\ModeBorne;
use Doctrine\ORM\EntityManagerInterface;
use Doctrine\ORM\QueryBuilder;
use Symfony\Component\Form\FormInterface;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\IsGranted;

#[Route('/admin/expositions', name: 'admin_exposition_')]
#[IsGranted('ROLE_ORGANISATEUR')]
final class ExpositionAdminController extends AbstractCrudController
{
    use OrganisateurScopeTrait;
    use SceneAdminTrait;

    public function __construct(EntityManagerInterface $em, private readonly Reglages $reglages, private readonly ArbreDuMusee $arbre, private readonly Cartes $cartes)
    {
        parent::__construct($em);
    }

    protected function config(): array
    {
        return [
            'entity' => Exposition::class,
            'form' => ExpositionType::class,
            'route' => 'admin_exposition_',
            'label' => 'Exposition',
            'labelPlural' => 'Expositions',
            'columns' => [
                'ordre' => 'Ordre',
                'libelle' => 'Libellé',
                'organisateurEditeur' => 'Éditeur',
                'organisateurDiffuseur' => 'Diffuseur',
                'startAt' => 'Début',
                'endAt' => 'Fin',
                'parcours' => 'Parcours',
            ],
            'search' => ['libelle'],
            // Nombre de parcours : lien vers la liste des parcours de cette exposition
            'liens' => ['parcours' => ['route' => 'admin_parcours_index', 'parametre' => 'exposition']],
            // Comme dans le portail : par ordre, puis celles qui n'en ont pas, la plus récente d'abord
            'sort' => ['ordre' => \SortDirection::Ascending, 'createdAt' => \SortDirection::Descending],
            'templates' => 'exposition',
        ];
    }

    /** Onglet « Scène » (#604) : ce que le portail montre dans l'anneau de l'exposition. */
    #[Route('/{id}/scene', name: 'scene', requirements: ['id' => '[0-9a-f-]{36}'], methods: ['GET', 'POST'])]
    public function scene(Request $request, string $id, Scenes $scenes, SaisieDeScene $saisie): Response
    {
        /** @var Exposition $exposition */
        $exposition = $this->findEntity($id);

        return $this->pageDeScene($request, $exposition, $scenes, $saisie, 'admin/exposition/scene.html.twig', ['exposition' => $exposition]);
    }

    /** Aperçu dans un cadre de sa fiche (#875) : la vraie page du portail, même en préparation. Rien n'y est compté ni lancé. */
    #[Route('/{id}/apercu', name: 'apercu', requirements: ['id' => '[0-9a-f-]{36}'], methods: ['GET'])]
    public function apercu(string $id, Portail $portail): Response
    {
        /** @var Exposition $exposition */
        $exposition = $this->findEntity($id);
        $expo = PageExposition::completer($portail->apercu($exposition));
        $carte = $this->cartes->page($expo);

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

    /** Nouvelle exposition : le mode du portail est proposé (#313). */
    protected function createEntity(): object
    {
        return (new Exposition())->setMode($this->reglages->lire()->getMode());
    }

    /** Exposition sur place (#313) : ses jeux qui ne savent pas tourner sur une borne. */
    protected function donneesFiche(object $entity): array
    {
        /** @var Exposition $entity */
        return ['sans_borne' => ModeBorne::incompatibles($entity), 'hors_carte' => $this->cartes->sansPlace($entity)];
    }

    /** Le même avertissement une fois l'exposition enregistrée : rien n'est bloqué. */
    protected function redirectAfterSave(object $entity): Response
    {
        /** @var Exposition $entity */
        if ([] !== ($jeux = ModeBorne::incompatibles($entity))) {
            $this->addFlash('warning', \sprintf('Exposition sur place : « %s » ne %s pas tourner sur un appareil partagé (mode borne).', implode(' », « ', $jeux), 1 === \count($jeux) ? 'sait' : 'savent'));
        }

        return parent::redirectAfterSave($entity);
    }

    /** Parcours et jeux de la page, en une requête : la liste dit lesquelles ne sont pas encore dans le portail (#775). */
    protected function preparerListe(array $items): void
    {
        if ([] !== $items) {
            $this->em->createQueryBuilder()->select('e', 'p', 'pi')->from(Exposition::class, 'e')
                ->leftJoin('e.parcours', 'p')->leftJoin('p.parcoursInteractifs', 'pi')
                ->where('e IN (:items)')->setParameter('items', array_map(static fn (Exposition $e): string => $e->getId()->toRfc4122(), $items))
                ->getQuery()->getResult();
        }
    }

    protected function listQueryBuilder(): QueryBuilder
    {
        return $this->scopeExpositions(parent::listQueryBuilder(), 'e');
    }

    protected function denyUnlessAllowed(object $entity): void
    {
        /** @var Exposition $entity */
        if (!$this->canManageExposition($entity)) {
            throw $this->createAccessDeniedException();
        }
    }

    /** Le diffuseur gère l'exposition mais ne la supprime pas : seuls l'éditeur et l'admin la suppriment. */
    protected function canDelete(object $entity): bool
    {
        /** @var Exposition $entity */
        return $this->perimetre()->supprime($entity);
    }

    /** Ses parcours utilisés nulle part ailleurs partent avec elle (#774), comme dans l'arbre du musée. */
    protected function beforeDelete(object $entity): void
    {
        /** @var Exposition $entity */
        $this->arbre->retirerParcours($entity);
    }

    /** Supprimé en cascade avec l'exposition : chiffré dans la confirmation de suppression (#227). */
    protected function cascades(): array
    {
        return [[Poste::class, 'exposition', 'poste', 'postes']];
    }

    protected function autresPertes(object $entity): array
    {
        /** @var Exposition $entity */
        $n = $entity->getParcours()->filter(static fn (Parcours $p): bool => 1 === $p->getExpositions()->count())->count();

        return 0 === $n ? [] : [$n.' parcours et '.(1 === $n ? 'ses' : 'leurs').' étapes'];
    }

    protected function formOptions(object $entity): array
    {
        /** @var Exposition $entity */
        return [
            'organisateur' => $this->currentOrganisateur(),
            'diffuseurActuel' => $entity->getOrganisateurDiffuseur(),
            'restreint' => !$this->isFullAdmin(),
        ];
    }

    /**
     * Organisateur (non admin), #228 : l'éditeur d'une exposition qu'il crée est son organisateur ; il ne change pas
     * l'éditeur d'une exposition existante (le sien s'il n'y en avait pas). Le diffuseur se limite au sien, ou à
     * celui déjà enregistré (choix du formulaire). Il ne peut pas se retirer l'accès à l'exposition.
     */
    protected function beforeSave(object $entity, FormInterface $form, bool $isNew): bool
    {
        /** @var Exposition $entity */
        if ($this->isFullAdmin()) {
            return true;
        }
        if ($isNew || null === $entity->getOrganisateurEditeur()) {
            $entity->setOrganisateurEditeur($this->currentOrganisateur());
        }
        if (!$this->canManageExposition($entity)) {
            $entity->setOrganisateurDiffuseur($this->currentOrganisateur());
        }

        return true;
    }
}
