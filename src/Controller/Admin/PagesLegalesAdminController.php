<?php

namespace App\Controller\Admin;

use App\Entity\PageLegale;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\IsGranted;

/** Admin › Réglages › Pages légales (#92) : conditions d'utilisation et confidentialité, en Markdown. */
#[Route('/admin/pages-legales', name: 'admin_pages_legales_')]
#[IsGranted('ROLE_ADMIN')]
final class PagesLegalesAdminController extends AbstractController
{
    public function __construct(private readonly EntityManagerInterface $em)
    {
    }

    #[Route('', name: 'index', methods: ['GET'])]
    public function index(): Response
    {
        $pages = [];
        foreach (array_keys(PageLegale::PAGES) as $code) {
            $pages[] = $this->em->getRepository(PageLegale::class)->findOneBy(['code' => $code]) ?? new PageLegale($code);
        }

        return $this->render('admin/pages_legales/index.html.twig', ['pages' => $pages]);
    }

    #[Route('/{code}', name: 'modifier', requirements: ['code' => '[a-z]+'], methods: ['GET', 'POST'])]
    public function modifier(Request $request, string $code): Response
    {
        if (!isset(PageLegale::PAGES[$code])) {
            throw new NotFoundHttpException();
        }
        $page = $this->em->getRepository(PageLegale::class)->findOneBy(['code' => $code]) ?? new PageLegale($code);
        if ($request->isMethod('POST')) {
            if (!$this->isCsrfTokenValid('page_legale_'.$code, (string) $request->request->get('_token'))) {
                $this->addFlash('danger', 'Jeton de sécurité invalide : rechargez la page.');
            } else {
                $page->setContenu(mb_substr((string) $request->request->get('contenu', ''), 0, 100000));
                $this->em->persist($page);
                $this->em->flush();
                $this->addFlash('success', \sprintf('« %s » enregistrée.', $page->getTitre()));

                return $this->redirectToRoute('admin_pages_legales_index');
            }
        }

        return $this->render('admin/pages_legales/modifier.html.twig', ['page' => $page]);
    }
}
