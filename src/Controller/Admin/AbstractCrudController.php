<?php

namespace App\Controller\Admin;

use Doctrine\ORM\EntityManagerInterface;
use Doctrine\ORM\QueryBuilder;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\Form\FormInterface;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Uid\Uuid;

/**
 * CRUD générique de l'admin (liste paginée + recherche, création, édition, suppression).
 *
 * Une sous-classe déclare son préfixe de route au niveau de la classe :
 *   #[Route('/admin/expositions', name: 'admin_exposition_')]
 * et décrit l'entité via config(). Les routes ci-dessous sont héritées :
 *   {prefix}index, {prefix}new, {prefix}edit, {prefix}delete
 */
abstract class AbstractCrudController extends AbstractController
{
    use VerificationCsrfTrait;

    protected const PER_PAGE = 30;

    public function __construct(protected readonly EntityManagerInterface $em)
    {
    }

    /**
     * @return array{
     *   entity: class-string,
     *   form: class-string,
     *   route: string,
     *   label: string,
     *   labelPlural: string,
     *   columns: array<string, string>,
     *   search?: list<string>,
     *   sort?: array<string, \SortDirection>,
     *   readonly?: bool,
     *   templates?: string,
     * }
     */
    abstract protected function config(): array;

    #[Route('', name: 'index', methods: ['GET'])]
    public function index(Request $request): Response
    {
        $config = $this->config();
        $qb = $this->listQueryBuilder();
        $q = trim((string) $request->query->get('q', ''));
        if ('' !== $q && !empty($config['search'])) {
            $or = $qb->expr()->orX();
            foreach ($config['search'] as $field) {
                $or->add("LOWER(e.$field) LIKE :q");
            }
            $qb->andWhere($or)->setParameter('q', '%'.mb_strtolower($q).'%');
        }
        $filtre = $this->filtre($request, $qb);
        foreach ($config['sort'] ?? ['createdAt' => \SortDirection::Descending] as $field => $dir) {
            $qb->addOrderBy("e.$field", $dir);
        }

        $total = (int) (clone $qb)->select('COUNT(DISTINCT e.id)')->resetDQLPart('orderBy')->getQuery()->getSingleScalarResult();
        $page = max(1, $request->query->getInt('page', 1));
        $items = $qb->setFirstResult(($page - 1) * static::PER_PAGE)->setMaxResults(static::PER_PAGE)->getQuery()->getResult();

        return $this->render($this->template('index'), [
            'crud' => $config,
            'items' => $items,
            'confirmations' => $this->confirmationsSuppression($items),
            'q' => $q,
            'filtre' => null === $filtre ? null : $filtre + ['libelle' => $this->libelleFiltre($items, $filtre)],
            'page' => $page,
            'pages' => max(1, (int) ceil($total / static::PER_PAGE)),
            'total' => $total,
        ]);
    }

    #[Route('/new', name: 'new', methods: ['GET', 'POST'])]
    public function new(Request $request): Response
    {
        $this->denyIfReadonly();
        $entity = $this->createEntity();
        $form = $this->createForm($this->config()['form'], $entity, $this->formOptions($entity));
        $form->handleRequest($request);

        if ($form->isSubmitted() && $form->isValid() && $this->beforeSave($entity, $form, true)) {
            $this->em->persist($entity);
            $this->em->flush();
            $this->addFlash('success', $this->config()['label'].' créé(e).');

            return $this->redirectAfterSave($entity);
        }

        return $this->render($this->template('form'), ['crud' => $this->config(), 'form' => $form, 'entity' => null]);
    }

    #[Route('/{id}/edit', name: 'edit', requirements: ['id' => '[0-9a-f-]{36}'], methods: ['GET', 'POST'])]
    public function edit(Request $request, string $id): Response
    {
        $this->denyIfReadonly();
        $entity = $this->findEntity($id);
        $form = $this->createForm($this->config()['form'], $entity, $this->formOptions($entity));
        $form->handleRequest($request);

        if ($form->isSubmitted() && $form->isValid() && $this->beforeSave($entity, $form, false)) {
            $this->em->flush();
            $this->addFlash('success', $this->config()['label'].' enregistré(e).');

            return $this->redirectAfterSave($entity);
        }

        return $this->render($this->template('form'), ['crud' => $this->config(), 'form' => $form, 'entity' => $entity]);
    }

    #[Route('/{id}/delete', name: 'delete', requirements: ['id' => '[0-9a-f-]{36}'], methods: ['POST'])]
    public function delete(Request $request, string $id): Response
    {
        $this->denyIfReadonly();
        $entity = $this->findEntity($id);
        $this->checkCsrf($request, 'delete'.$id);
        $this->em->remove($entity);
        $this->em->flush();
        $this->addFlash('success', $this->config()['label'].' supprimé(e).');

        return $this->redirectToRoute($this->config()['route'].'index');
    }

    // --- Points d'extension -------------------------------------------------

    /**
     * Ce qui part en cascade (clés étrangères ON DELETE CASCADE) quand une entité est supprimée, chiffré dans la
     * confirmation de suppression (#227) : [classe liée, champ qui désigne l'entité, libellé au singulier, au pluriel].
     *
     * @return list<array{0: class-string, 1: string, 2: string, 3: string}>
     */
    protected function cascades(): array
    {
        return [];
    }

    /**
     * Filtre de la liste par une entité liée (config `filtres` : paramètre de l'adresse => relation et texte du
     * bandeau, ex. `['exposition' => ['relation' => 'expositions', 'titre' => "de l'exposition"]]` pour
     * `/admin/parcours?exposition=<id>`). Un seul filtre à la fois ; un identifiant invalide est ignoré.
     *
     * @return array{parametre: string, relation: string, titre: string, id: string}|null
     */
    private function filtre(Request $request, QueryBuilder $qb): ?array
    {
        foreach ($this->config()['filtres'] ?? [] as $parametre => ['relation' => $relation, 'titre' => $titre]) {
            $id = (string) $request->query->get($parametre, '');
            if (!Uuid::isValid($id)) {
                continue;
            }
            $qb->innerJoin("e.$relation", 'filtre')->andWhere('filtre.id = :filtre')->setParameter('filtre', Uuid::fromString($id), 'uuid');

            return ['parametre' => $parametre, 'relation' => $relation, 'titre' => $titre, 'id' => $id];
        }

        return null;
    }

    /**
     * Libellé de l'entité du filtre, pris parmi les éléments affichés (déjà autorisés) : rien n'est révélé d'une entité
     * hors de portée de l'utilisateur.
     *
     * @param list<object>                        $items
     * @param array{relation: string, id: string} $filtre
     */
    private function libelleFiltre(array $items, array $filtre): ?string
    {
        $getter = 'get'.ucfirst($filtre['relation']);
        foreach ($items as $item) {
            foreach ($item->$getter() as $lie) {
                if ($lie->getId()->toRfc4122() === $filtre['id']) {
                    return method_exists($lie, 'getLibelle') ? $lie->getLibelle() : (string) $lie;
                }
            }
        }

        return null;
    }

    /** Requête de liste ; à surcharger pour restreindre (ex. organisateur). Alias obligatoire : e. */
    protected function listQueryBuilder(): QueryBuilder
    {
        return $this->em->getRepository($this->config()['entity'])->createQueryBuilder('e');
    }

    /** Vérifie que l'utilisateur peut accéder à cette entité (lève une 403 sinon). */
    protected function denyUnlessAllowed(object $entity): void
    {
    }

    protected function createEntity(): object
    {
        $class = $this->config()['entity'];

        return new $class();
    }

    protected function formOptions(object $entity): array
    {
        return [];
    }

    /** Appelé avant persist/flush ; retourner false pour ré-afficher le formulaire. */
    protected function beforeSave(object $entity, FormInterface $form, bool $isNew): bool
    {
        return true;
    }

    protected function redirectAfterSave(object $entity): Response
    {
        return $this->redirectToRoute($this->config()['route'].'index');
    }

    /** Gabarit spécifique admin/{templates}/{name}.html.twig s'il existe, sinon le gabarit générique. */
    protected function template(string $name): string
    {
        $dir = $this->config()['templates'] ?? null;
        $specific = "admin/$dir/$name.html.twig";

        return $dir && $this->container->get('twig')->getLoader()->exists($specific) ? $specific : "admin/crud/$name.html.twig";
    }

    protected function findEntity(string $id): object
    {
        if (!Uuid::isValid($id)) {
            throw new NotFoundHttpException();
        }
        $entity = $this->em->find($this->config()['entity'], Uuid::fromString($id));
        if (null === $entity) {
            throw $this->createNotFoundException();
        }
        $this->denyUnlessAllowed($entity);

        return $entity;
    }

    /**
     * Texte de confirmation de suppression de chaque élément de la page, avec le nombre réel de ce qui partira en
     * cascade (une requête groupée par cascade, pour toute la page).
     *
     * @param list<object> $items
     *
     * @return array<string, string> identifiant => texte
     */
    private function confirmationsSuppression(array $items): array
    {
        $ids = array_map(static fn (object $e): string => (string) $e->getId(), $items);
        $pertes = array_fill_keys($ids, []);
        foreach ([] === $ids ? [] : $this->cascades() as [$classe, $champ, $un, $plusieurs]) {
            $lignes = $this->em->createQueryBuilder()
                ->select("IDENTITY(c.$champ) AS cible, COUNT(c) AS nombre")
                ->from($classe, 'c')
                ->where("c.$champ IN (:ids)")
                ->setParameter('ids', $ids)
                ->groupBy("c.$champ")
                ->getQuery()->getArrayResult();
            foreach ($lignes as $ligne) {
                $n = (int) $ligne['nombre'];
                $pertes[(string) $ligne['cible']][] = $n.' '.(1 === $n ? $un : $plusieurs);
            }
        }

        return array_map(static fn (array $p): string => 'Supprimer définitivement cet élément ?'
            .([] === $p ? '' : ' Seront aussi supprimés : '.implode(', ', $p).'.'), $pertes);
    }

    private function denyIfReadonly(): void
    {
        if ($this->config()['readonly'] ?? false) {
            throw $this->createAccessDeniedException();
        }
    }
}
