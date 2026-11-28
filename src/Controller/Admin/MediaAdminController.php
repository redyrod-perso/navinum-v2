<?php

namespace App\Controller\Admin;

use App\Entity\Media;
use App\Service\MediaRefuse;
use App\Service\Mediatheque;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\IsGranted;
use Symfony\Component\Uid\Uuid;

/**
 * Médiathèque de l'admin (#83) : envoi d'images, informations (titre, texte alternatif, auteur, source, licence),
 * sélection dans les formulaires (champ « image ») et suppression.
 *
 * Organisateurs : consulter, envoyer, choisir, renseigner. Suppression : administrateurs, et seulement pour une
 * image qui n'est plus utilisée.
 */
#[Route('/admin/medias', name: 'admin_media_')]
#[IsGranted('ROLE_ORGANISATEUR')]
final class MediaAdminController extends AbstractController
{
    private const PAR_PAGE = 48;
    private const CHAMPS = ['titre', 'texteAlternatif', 'auteur', 'source', 'licence'];

    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly Mediatheque $mediatheque,
    ) {
    }

    #[Route('', name: 'index', methods: ['GET'])]
    public function index(Request $request): Response
    {
        [$medias, $total, $page, $q] = $this->recherche($request);

        return $this->render('admin/media/index.html.twig', [
            'medias' => $medias,
            'total' => $total,
            'page' => $page,
            'pages' => max(1, (int) ceil($total / self::PAR_PAGE)),
            'q' => $q,
        ]);
    }

    /** Liste pour le sélecteur des formulaires (JSON). */
    #[Route('/choisir', name: 'choisir', methods: ['GET'])]
    public function choisir(Request $request): JsonResponse
    {
        [$medias, $total, $page] = $this->recherche($request);

        return $this->json([
            'total' => $total,
            'page' => $page,
            'pages' => max(1, (int) ceil($total / self::PAR_PAGE)),
            'medias' => array_map(self::resume(...), $medias),
        ]);
    }

    /** Envoi d'une image (formulaire de la médiathèque, ou sélecteur : réponse JSON). */
    #[Route('/envoyer', name: 'envoyer', methods: ['POST'])]
    public function envoyer(Request $request): Response
    {
        $json = 'json' === $request->getPreferredFormat() || $request->isXmlHttpRequest();
        if (!$this->isCsrfTokenValid('media_envoi', (string) $request->request->get('_token'))) {
            return $this->refus($json, 'Jeton de sécurité invalide : rechargez la page.');
        }
        $fichier = $request->files->get('fichier');
        if (null === $fichier) {
            return $this->refus($json, 'Choisissez un fichier.');
        }

        try {
            $media = $this->mediatheque->enregistrer($fichier, $this->infos($request));
        } catch (MediaRefuse $e) {
            return $this->refus($json, $e->getMessage());
        }

        if ($json) {
            return $this->json(['media' => self::resume($media)], 201);
        }
        $this->addFlash('success', \sprintf('Image « %s » ajoutée.', $media->getTitre()));

        return $this->redirectToRoute('admin_media_modifier', ['id' => $media->getId()]);
    }

    #[Route('/{id}', name: 'modifier', requirements: ['id' => '[0-9a-f-]{36}'], methods: ['GET', 'POST'])]
    public function modifier(Request $request, string $id): Response
    {
        $media = $this->trouver($id);
        if ($request->isMethod('POST')) {
            if (!$this->isCsrfTokenValid('media_'.$id, (string) $request->request->get('_token'))) {
                $this->addFlash('danger', 'Jeton de sécurité invalide : rechargez la page.');
            } else {
                $this->mediatheque->renseigner($media, $this->infos($request));
                $this->em->flush();
                $this->addFlash('success', 'Informations enregistrées.');

                return $this->redirectToRoute('admin_media_modifier', ['id' => $id]);
            }
        }

        return $this->render('admin/media/modifier.html.twig', [
            'media' => $media,
            'utilisations' => $this->mediatheque->utilisations($media),
        ]);
    }

    #[Route('/{id}/supprimer', name: 'supprimer', requirements: ['id' => '[0-9a-f-]{36}'], methods: ['POST'])]
    #[IsGranted('ROLE_ADMIN')]
    public function supprimer(Request $request, string $id): Response
    {
        $media = $this->trouver($id);
        if (!$this->isCsrfTokenValid('supprimer_media_'.$id, (string) $request->request->get('_token'))) {
            $this->addFlash('danger', 'Jeton de sécurité invalide, suppression annulée.');

            return $this->redirectToRoute('admin_media_modifier', ['id' => $id]);
        }
        $utilisations = $this->mediatheque->utilisations($media);
        if ([] !== $utilisations) {
            $this->addFlash('danger', 'Image encore utilisée ('.implode(', ', $utilisations).') : remplacez-la d\'abord.');

            return $this->redirectToRoute('admin_media_modifier', ['id' => $id]);
        }
        $this->mediatheque->supprimer($media);
        $this->addFlash('success', 'Image supprimée.');

        return $this->redirectToRoute('admin_media_index');
    }

    /** @return array{0: list<Media>, 1: int, 2: int, 3: string} */
    private function recherche(Request $request): array
    {
        $qb = $this->em->getRepository(Media::class)->createQueryBuilder('m')->orderBy('m.createdAt', 'DESC');
        $q = trim((string) $request->query->get('q', ''));
        if ('' !== $q) {
            $qb->andWhere('LOWER(m.titre) LIKE :q OR LOWER(m.auteur) LIKE :q OR LOWER(m.nomOriginal) LIKE :q')
                ->setParameter('q', '%'.mb_strtolower($q).'%');
        }
        $total = (int) (clone $qb)->select('COUNT(m.id)')->resetDQLPart('orderBy')->getQuery()->getSingleScalarResult();
        $page = max(1, $request->query->getInt('page', 1));
        $medias = $qb->setFirstResult(($page - 1) * self::PAR_PAGE)->setMaxResults(self::PAR_PAGE)->getQuery()->getResult();

        return [$medias, $total, $page, $q];
    }

    /** @return array<string, ?string> */
    private function infos(Request $request): array
    {
        $infos = [];
        foreach (self::CHAMPS as $champ) {
            if ($request->request->has($champ)) {
                $infos[$champ] = (string) $request->request->get($champ);
            }
        }

        return $infos;
    }

    private function trouver(string $id): Media
    {
        return $this->em->getRepository(Media::class)->find(Uuid::fromString($id))
            ?? throw new NotFoundHttpException('Image introuvable.');
    }

    private function refus(bool $json, string $message): Response
    {
        if ($json) {
            return $this->json(['error' => $message, 'code' => 'VALIDATION'], 400);
        }
        $this->addFlash('danger', $message);

        return $this->redirectToRoute('admin_media_index');
    }

    /** @return array{id: string, titre: string, adresse: string, miniature: string, texteAlternatif: ?string, largeur: ?int, hauteur: ?int} */
    private static function resume(Media $media): array
    {
        return [
            'id' => $media->getId()->toRfc4122(),
            'titre' => $media->getTitre(),
            'adresse' => $media->getAdresse(),
            'miniature' => $media->getAdresseMiniature(),
            'texteAlternatif' => $media->getTexteAlternatif(),
            'largeur' => $media->getLargeur(),
            'hauteur' => $media->getHauteur(),
        ];
    }
}
