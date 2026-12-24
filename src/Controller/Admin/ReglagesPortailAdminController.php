<?php

namespace App\Controller\Admin;

use App\Form\ReglagesPortailType;
use App\Portail\Reglages;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\IsGranted;

/** Admin › Réglages › Portail (#504) : mode sur place ou en ligne, textes de présence. */
#[IsGranted('ROLE_ADMIN')]
final class ReglagesPortailAdminController extends AbstractController
{
    #[Route('/admin/portail', name: 'admin_reglages_portail', methods: ['GET', 'POST'])]
    public function modifier(Request $request, Reglages $reglages, EntityManagerInterface $em): Response
    {
        $valeurs = $reglages->lire();
        $form = $this->createForm(ReglagesPortailType::class, $valeurs)->handleRequest($request);
        if ($form->isSubmitted() && $form->isValid()) {
            $em->persist($valeurs);
            $em->flush();
            $this->addFlash('success', 'Réglages du portail enregistrés.');

            return $this->redirectToRoute('admin_reglages_portail');
        }

        return $this->render('admin/reglages_portail.html.twig', ['form' => $form]);
    }
}
