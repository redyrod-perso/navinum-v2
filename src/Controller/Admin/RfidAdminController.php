<?php

namespace App\Controller\Admin;

use App\Entity\Rfid;
use App\Entity\RfidGroupe;
use App\Form\RfidType;
use App\Service\Badges;
use Doctrine\ORM\EntityManagerInterface;
use Doctrine\ORM\QueryBuilder;
use Symfony\Component\Form\FormError;
use Symfony\Component\Form\FormInterface;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\IsGranted;

/** Badges du musée (#5). Le numéro d'un badge se saisit (ou se lit) mais ne s'affiche jamais : seule son empreinte est gardée. */
#[Route('/admin/rfid', name: 'admin_rfid_')]
#[IsGranted('ROLE_ADMIN')]
final class RfidAdminController extends AbstractCrudController
{
    public function __construct(EntityManagerInterface $em, private readonly Badges $badges)
    {
        parent::__construct($em);
    }

    protected function config(): array
    {
        return [
            'entity' => Rfid::class,
            'form' => RfidType::class,
            'route' => 'admin_rfid_',
            'label' => 'Badge RFID',
            'labelPlural' => 'Badges RFID',
            'columns' => ['libelle' => 'Repère', 'type' => 'Type', 'nomGroupe' => 'Groupe', 'joueur' => 'Joueur', 'attribueAt' => 'Prêté le', 'active' => 'Actif'],
            'search' => ['libelle', 'type'],
            'filtres' => ['groupe' => ['relation' => 'groupe', 'libelle' => 'Groupe']],
            'sort' => ['createdAt' => \SortDirection::Descending],
            'templates' => 'rfid',
        ];
    }

    /** Ouvre la fiche du badge passé sur le lecteur. En POST : le numéro ne doit pas finir dans une adresse ou un journal. */
    #[Route('/retrouver', name: 'retrouver', methods: ['POST'])]
    public function retrouver(Request $request): Response
    {
        $this->checkCsrf($request, 'badge_retrouver');
        $empreinte = $this->badges->empreinte((string) $request->request->get('numero'));
        $badge = null === $empreinte ? null : $this->em->getRepository(Rfid::class)->findOneBy(['empreinte' => $empreinte]);
        if (null === $badge) {
            $this->addFlash('danger', null === $empreinte ? 'Numéro de badge illisible : passez le badge à nouveau.' : 'Ce badge n’est pas enregistré.');

            return $this->redirectToRoute('admin_rfid_index');
        }

        return $this->redirectToRoute('admin_rfid_edit', ['id' => $badge->getId()]);
    }

    /** « Remettre à zéro » : le badge est rendu, son joueur garde son compte et ses gains. */
    #[Route('/{id}/remettre-a-zero', name: 'remettre_a_zero', requirements: ['id' => '[0-9a-f-]{36}'], methods: ['POST'])]
    public function remettreAZero(Request $request, string $id): Response
    {
        /** @var Rfid $badge */
        $badge = $this->findEntity($id);
        $this->checkCsrf($request, 'remettre_a_zero'.$id);
        if ($this->badges->remettreAZero($badge)) {
            $this->addFlash('success', 'Badge remis à zéro : il peut être prêté.');
        } else {
            $this->addFlash('danger', 'Ce badge n’est pas réinitialisable (personnel, ou marqué à garder) : retirez-le depuis la fiche du visiteur.');
        }

        return $this->redirectToRoute('admin_rfid_index');
    }

    protected function formOptions(object $entity): array
    {
        /** @var Rfid $entity */
        return ['numero_enregistre' => null !== $entity->getEmpreinte()];
    }

    protected function beforeSave(object $entity, FormInterface $form, bool $isNew): bool
    {
        /** @var Rfid $entity */
        $numero = trim((string) $form->get('numero')->getData());
        if ('' === $numero && null !== $entity->getEmpreinte()) {
            return true;
        }
        $empreinte = $this->badges->empreinte($numero);
        $autre = null === $empreinte ? null : $this->em->getRepository(Rfid::class)->findOneBy(['empreinte' => $empreinte]);
        $erreur = match (true) {
            '' === $numero => 'Le numéro du badge est obligatoire.',
            null === $empreinte => \sprintf('Numéro de badge invalide : de %d à %d caractères, chiffres et lettres de A à F.', Badges::NUMERO_MIN, Badges::NUMERO_MAX),
            null !== $autre && $autre !== $entity => 'Ce badge est déjà enregistré.',
            default => null,
        };
        if (null !== $erreur) {
            $form->get('numero')->addError(new FormError($erreur));

            return false;
        }
        $entity->setEmpreinte($empreinte);

        return true;
    }

    /** Joueur et groupe avec la liste, sans une requête par ligne. */
    protected function listQueryBuilder(): QueryBuilder
    {
        return parent::listQueryBuilder()->leftJoin('e.visiteur', 'v')->addSelect('v')->leftJoin('e.groupe', 'g')->addSelect('g');
    }

    protected function choixFiltre(string $parametre): array
    {
        $choix = [];
        foreach ($this->em->getRepository(RfidGroupe::class)->findBy([], ['nom' => \SortDirection::Ascending]) as $groupe) {
            $choix[$groupe->getId()->toRfc4122()] = (string) $groupe->getNom();
        }

        return $choix;
    }
}
