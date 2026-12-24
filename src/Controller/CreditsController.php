<?php

namespace App\Controller;

use App\Portail\Credits;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;

/** Page « Crédits » du portail (#447) : auteurs, sources et licences des œuvres montrées aux visiteurs. */
final class CreditsController extends AbstractController
{
    #[Route('/credits', name: 'portail_credits', methods: ['GET'])]
    public function __invoke(Credits $credits): Response
    {
        return $this->render('portail/credits.html.twig', ['index' => []] + $credits->visibles());
    }
}
