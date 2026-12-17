<?php

namespace App\Controller\Admin;

use App\Entity\User;
use App\Form\UserType;
use Symfony\Component\Form\FormError;
use Symfony\Component\Form\FormInterface;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\PasswordHasher\Hasher\UserPasswordHasherInterface;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\IsGranted;

#[Route('/admin/comptes', name: 'admin_user_')]
#[IsGranted('ROLE_ADMIN')]
final class UserAdminController extends AbstractCrudController
{
    public function __construct(
        \Doctrine\ORM\EntityManagerInterface $em,
        private readonly UserPasswordHasherInterface $hasher,
    ) {
        parent::__construct($em);
    }

    protected function config(): array
    {
        return [
            'entity' => User::class,
            'form' => UserType::class,
            'route' => 'admin_user_',
            'label' => 'Compte',
            'labelPlural' => 'Comptes',
            'columns' => ['email' => 'Email', 'nom' => 'Nom', 'storedRoles' => 'Rôles', 'organisateur' => 'Organisateur', 'active' => 'Actif'],
            'search' => ['email', 'nom'],
            'sort' => ['email' => \SortDirection::Ascending],
        ];
    }

    protected function formOptions(object $entity): array
    {
        /** @var User $entity */
        return ['require_password' => '' === $entity->getPassword()];
    }

    protected function beforeSave(object $entity, FormInterface $form, bool $isNew): bool
    {
        /** @var User $entity */
        if ([] === $entity->getStoredRoles()) {
            $form->get('storedRoles')->addError(new FormError('Choisissez au moins un rôle.'));

            return false;
        }
        if (!$entity->isAdmin() && null === $entity->getOrganisateur()) {
            $form->get('organisateur')->addError(new FormError('Un compte organisateur doit être rattaché à un organisateur.'));

            return false;
        }
        if (!$this->resteUnAdminActif($entity, $form)) {
            return false;
        }
        $plain = $form->get('plainPassword')->getData();
        if (\is_string($plain) && '' !== $plain) {
            $entity->setPassword($this->hasher->hashPassword($entity, $plain));
        }

        return true;
    }

    /**
     * Garde-fous des comptes administrateurs : on ne retire pas son propre rôle admin et on ne se désactive pas ; le
     * dernier administrateur actif ne perd ni son rôle ni son activation.
     */
    private function resteUnAdminActif(User $compte, FormInterface $form): bool
    {
        if ($compte->isAdmin() && $compte->isActive()) {
            return true;
        }
        $champ = $compte->isAdmin() ? 'isActive' : 'storedRoles';
        $moi = $this->getUser();
        if ($moi instanceof User && $moi->getId()->equals($compte->getId())) {
            $form->get($champ)->addError(new FormError($compte->isAdmin()
                ? 'Vous ne pouvez pas désactiver votre propre compte.'
                : 'Vous ne pouvez pas retirer votre propre rôle d\'administrateur.'));

            return false;
        }
        if (!$this->etaitAdminActif($compte)) {
            return true;
        }
        if (0 === $this->autresAdminsActifs($compte)) {
            $form->get($champ)->addError(new FormError('C\'est le dernier administrateur actif : nommez-en un autre avant de '
                .($compte->isAdmin() ? 'désactiver ce compte.' : 'lui retirer ce rôle.')));

            return false;
        }

        return true;
    }

    /** État enregistré en base (avant les changements du formulaire) : le compte était-il administrateur actif ? */
    private function etaitAdminActif(User $compte): bool
    {
        $avant = $this->em->getUnitOfWork()->getOriginalEntityData($compte);

        return ($avant['isActive'] ?? false) && \in_array(User::ROLE_ADMIN, $avant['roles'] ?? [], true);
    }

    /** Autres comptes administrateurs actifs que celui-ci. */
    private function autresAdminsActifs(User $compte): int
    {
        $autres = $this->em->getRepository(User::class)->createQueryBuilder('u')
            ->where('u.isActive = true')
            ->andWhere('u.id != :id')
            ->setParameter('id', $compte->getId(), 'uuid')
            ->getQuery()->getResult();

        return \count(array_filter($autres, static fn (User $u): bool => $u->isAdmin()));
    }

    #[Route('/{id}/delete', name: 'delete', requirements: ['id' => '[0-9a-f-]{36}'], methods: ['POST'])]
    public function delete(Request $request, string $id): Response
    {
        $user = $this->findEntity($id);
        if ($user === $this->getUser()) {
            $this->addFlash('danger', 'Vous ne pouvez pas supprimer votre propre compte.');

            return $this->redirectToRoute('admin_user_index');
        }

        return parent::delete($request, $id);
    }
}
