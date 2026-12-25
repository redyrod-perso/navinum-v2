<?php

namespace App\Controller\Admin;

use App\Entity\Visite;
use App\Entity\MemoireJoueur;
use App\Entity\VisiteurMedaille;
use App\Entity\Xp;
use App\Entity\Visiteur;
use App\Form\VisiteurType;
use App\Service\BadgeRefuse;
use App\Service\Badges;
use App\Service\CompteRefuse;
use App\Service\CompteVisiteur;
use App\Service\SessionsDePoste;
use App\Service\VisiteurToken;
use Symfony\Component\Form\FormError;
use Symfony\Component\Form\FormInterface;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\IsGranted;

#[Route('/admin/visiteurs', name: 'admin_visiteur_')]
#[IsGranted('ROLE_ADMIN')]
final class VisiteurAdminController extends AbstractCrudController
{
    public function __construct(
        EntityManagerInterface $em,
        private readonly VisiteurToken $tokens,
        private readonly CompteVisiteur $comptes,
        private readonly Badges $badges,
        private readonly SessionsDePoste $sessions,
    ) {
        parent::__construct($em);
    }

    /** Nouveau mot de passe saisi par l'admin : haché (jamais stocké ni affiché en clair). */
    protected function beforeSave(object $entity, FormInterface $form, bool $isNew): bool
    {
        $motDePasse = (string) $form->get('nouveauMotDePasse')->getData();
        if ('' === $motDePasse) {
            return true;
        }
        try {
            /** @var Visiteur $entity */
            $this->comptes->changerMotDePasse($entity, $motDePasse);
        } catch (CompteRefuse $e) {
            $form->get('nouveauMotDePasse')->addError(new FormError($e->getMessage()));

            return false;
        }
        $this->addFlash('success', 'Mot de passe du compte modifié.');

        return true;
    }

    protected function config(): array
    {
        return [
            'entity' => Visiteur::class,
            'form' => VisiteurType::class,
            'route' => 'admin_visiteur_',
            'label' => 'Visiteur',
            'labelPlural' => 'Visiteurs',
            'columns' => ['pseudoSon' => 'Pseudo', 'prenom' => 'Prénom', 'nom' => 'Nom', 'email' => 'Email', 'active' => 'Actif'],
            'search' => ['nom', 'prenom', 'email', 'pseudo_son'],
            'sort' => ['createdAt' => \SortDirection::Descending],
            'templates' => 'visiteur',
        ];
    }

    /** « Déconnecter partout » : révoque tous les appareils du visiteur (badge perdu, appareil volé). */
    #[Route('/{id}/deconnecter', name: 'deconnecter', requirements: ['id' => '[0-9a-f-]{36}'], methods: ['POST'])]
    public function deconnecter(Request $request, string $id): Response
    {
        /** @var Visiteur $visiteur */
        $visiteur = $this->findEntity($id);
        $this->checkCsrf($request, 'deconnecter'.$id);
        $count = $this->sessions->fermerDuVisiteur($visiteur) + $this->tokens->revoquerTout($visiteur);
        $this->em->flush();
        $this->addFlash('success', \sprintf('« %s » est déconnecté de %d appareil(s).', VisiteurToken::pseudo($visiteur), $count));

        return $this->redirectToRoute('admin_visiteur_index');
    }

    /** Fiche : badge du visiteur (#5). */
    protected function donneesFiche(object $entity): array
    {
        /** @var Visiteur $entity */
        return ['badge' => $this->badges->duVisiteur($entity)];
    }

    /** Remet un badge au visiteur (invité ou compte) ; `remplacer` : la fiche montrait déjà un badge. */
    #[Route('/{id}/badge', name: 'badge_associer', requirements: ['id' => '[0-9a-f-]{36}'], methods: ['POST'])]
    public function associerBadge(Request $request, string $id): Response
    {
        /** @var Visiteur $visiteur */
        $visiteur = $this->findEntity($id);
        $this->checkCsrf($request, 'badge'.$id);
        if (!$visiteur->isActive()) {
            $this->addFlash('danger', 'Ce visiteur est désactivé : pas de badge.');
        } else {
            try {
                $this->badges->attribuer($visiteur, (string) $request->request->get('numero'), $request->request->getBoolean('remplacer'), accueil: true);
                $this->addFlash('success', \sprintf('Badge remis à « %s ».', VisiteurToken::pseudo($visiteur)));
            } catch (BadgeRefuse $e) {
                $this->addFlash('danger', match ($e->codeMetier) {
                    'VALIDATION' => 'Numéro de badge illisible : passez le badge à nouveau (6 caractères au moins, chiffres et lettres de A à F).',
                    'BADGE_DESACTIVE' => 'Ce badge est désactivé.',
                    'BADGE_DEJA_ENREGISTRE' => 'Ce visiteur a déjà un badge : confirmez son remplacement.',
                    'BADGE_DEJA_UTILISE' => 'Ce badge est prêté à un autre visiteur : remettez-le à zéro d’abord (Matériel › Badges RFID).',
                    default => $e->getMessage(),
                });
            }
        }

        return $this->redirectToRoute('admin_visiteur_edit', ['id' => $id]);
    }

    #[Route('/{id}/badge/retirer', name: 'badge_retirer', requirements: ['id' => '[0-9a-f-]{36}'], methods: ['POST'])]
    public function retirerBadge(Request $request, string $id): Response
    {
        /** @var Visiteur $visiteur */
        $visiteur = $this->findEntity($id);
        $this->checkCsrf($request, 'badge'.$id);
        if ($this->badges->retirer($visiteur)) {
            $this->addFlash('success', \sprintf('Badge retiré à « %s ».', VisiteurToken::pseudo($visiteur)));
        }

        return $this->redirectToRoute('admin_visiteur_edit', ['id' => $id]);
    }

    /** Supprimé en cascade avec l'élément : chiffré dans la confirmation de suppression (#227). */
    protected function cascades(): array
    {
        return [
            [Xp::class, 'visiteur', 'ligne d’XP', 'lignes d’XP'],
            [VisiteurMedaille::class, 'visiteur', 'médaille gagnée', 'médailles gagnées'],
            [MemoireJoueur::class, 'visiteur', 'mémoire de jeu', 'mémoires de jeu'],
            [Visite::class, 'visiteur', 'visite', 'visites'],
        ];
    }
}
