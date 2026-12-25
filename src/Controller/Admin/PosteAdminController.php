<?php

namespace App\Controller\Admin;

use App\Entity\Poste;
use App\Form\PosteType;
use App\Portail\QrCodes;
use App\Service\Postes;
use App\Service\SessionsDePoste;
use Doctrine\ORM\EntityManagerInterface;
use Doctrine\ORM\QueryBuilder;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\Form\FormInterface;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\IsGranted;

/** Postes (#128) : les écrans du musée. Un organisateur gère ceux de ses expositions. */
#[Route('/admin/postes', name: 'admin_poste_')]
#[IsGranted('ROLE_ORGANISATEUR')]
final class PosteAdminController extends AbstractCrudController
{
    use OrganisateurScopeTrait;

    public function __construct(EntityManagerInterface $em, private readonly Postes $postes, private readonly SessionsDePoste $sessions)
    {
        parent::__construct($em);
    }

    protected function config(): array
    {
        return [
            'entity' => Poste::class,
            'form' => PosteType::class,
            'route' => 'admin_poste_',
            'label' => 'Poste',
            'labelPlural' => 'Postes',
            'columns' => ['nom' => 'Nom', 'exposition' => 'Exposition', 'destinationTexte' => 'Ouvre', 'joueurTexte' => 'Joueur', 'vuTexte' => 'Vu', 'etat' => 'État'],
            'search' => ['nom'],
            'sort' => ['nom' => \SortDirection::Ascending],
            'templates' => 'poste',
        ];
    }

    #[Route('/{id}/revoquer', name: 'revoquer', requirements: ['id' => '[0-9a-f-]{36}'], methods: ['POST'])]
    public function revoquer(Request $request, string $id): Response
    {
        /** @var Poste $poste */
        $poste = $this->findEntity($id);
        $this->checkCsrf($request, 'revoquer'.$id);
        $this->postes->revoquer($poste);
        $this->addFlash('success', \sprintf('Poste « %s » révoqué : son secret ne vaut plus.', $poste->getNom()));

        return $this->redirectToRoute('admin_poste_index');
    }

    /** « Fermer la session » : le joueur en place garde ses gains, l'écran revient à son accueil. */
    #[Route('/{id}/fermer-session', name: 'fermer_session', requirements: ['id' => '[0-9a-f-]{36}'], methods: ['POST'])]
    public function fermerSession(Request $request, string $id): Response
    {
        /** @var Poste $poste */
        $poste = $this->findEntity($id);
        $this->checkCsrf($request, 'fermer_session'.$id);
        $this->postes->fermerSession($poste);
        $this->addFlash('success', \sprintf('Session fermée sur « %s ».', $poste->getNom()));

        return $this->redirectToRoute('admin_poste_index');
    }

    /** « Enregistrer cet écran » : lien et QR code, montrés dans cette seule réponse ; un nouveau remplace le précédent. */
    #[Route('/{id}/enregistrer', name: 'enregistrer', requirements: ['id' => '[0-9a-f-]{36}'], methods: ['POST'])]
    public function enregistrer(Request $request, string $id, #[Autowire('%env(NAVINUM_URL)%')] string $site): Response
    {
        /** @var Poste $poste */
        $poste = $this->findEntity($id);
        $this->checkCsrf($request, 'enregistrer'.$id);
        if ($poste->isRevoked()) {
            $this->addFlash('danger', \sprintf('Poste « %s » révoqué : créez un nouveau poste pour cet écran.', $poste->getNom()));

            return $this->redirectToRoute('admin_poste_index');
        }
        // Adresse publique du site, comme dans les e-mails : c'est là que le cookie de l'écran doit être posé
        $site = rtrim($site, '/');
        $adresse = $site.$this->generateUrl('portail_poste_enregistrer', ['code' => $this->postes->donnerLien($poste)]);

        return self::sansCache($this->render('admin/poste/lien.html.twig', [
            'poste' => $poste,
            'adresse' => $adresse,
            'accueil' => $site.$this->generateUrl('portail_poste'),
            'svg' => QrCodes::svg($adresse, 240),
            'minutes' => Postes::LIEN_MINUTES,
        ]));
    }

    private static function sansCache(Response $reponse): Response
    {
        $reponse->headers->set('Cache-Control', 'no-store, private');

        return $reponse;
    }

    protected function listQueryBuilder(): QueryBuilder
    {
        return $this->scopeExpositions(parent::listQueryBuilder()
            ->innerJoin('e.exposition', 'x')->addSelect('x')
            ->leftJoin('e.etape', 'pi')->addSelect('pi')
            ->leftJoin('pi.interactif', 'i')->addSelect('i'), 'x');
    }

    protected function denyUnlessAllowed(object $entity): void
    {
        /** @var Poste $entity */
        if (!$this->canManageExposition($entity->getExposition())) {
            throw $this->createAccessDeniedException();
        }
    }

    protected function formOptions(object $entity): array
    {
        return ['organisateur' => $this->currentOrganisateur(), 'restreint' => !$this->isFullAdmin()];
    }

    /** Une étape choisie pour une autre destination n'est pas gardée. */
    protected function beforeSave(object $entity, FormInterface $form, bool $isNew): bool
    {
        /** @var Poste $entity */
        if (Poste::ETAPE !== $entity->getDestination()) {
            $entity->setEtape(null);
        }

        return true;
    }

    protected function preparerListe(array $items): void
    {
        $occupes = $this->sessions->occupes($items);
        /** @var Poste $poste */
        foreach ($items as $poste) {
            $poste->setOccupe(isset($occupes[$poste->getId()->toRfc4122()]));
        }
    }

    /** Sans son poste, une session ouverte par e-mail redeviendrait celle d'un appareil ordinaire. */
    protected function beforeDelete(object $entity): void
    {
        /** @var Poste $entity */
        $this->postes->fermerSession($entity);
    }
}
