<?php

namespace App\EventListener;

use Symfony\Component\EventDispatcher\Attribute\AsEventListener;
use Symfony\Component\HttpKernel\Event\ExceptionEvent;

/**
 * Une erreur de l'API est en JSON, même demandée sans préférence ou par un navigateur (#747) : la page d'erreur du portail est
 * pour les visiteurs. Un autre format demandé (JSON-LD…) est gardé. Avant ceux d'API Platform (-96) et de Symfony (-128).
 */
final class ErreursDeLApi
{
    #[AsEventListener(priority: -90)]
    public function enJson(ExceptionEvent $event): void
    {
        $requete = $event->getRequest();
        // Sur une copie : le format préféré est retenu à la première lecture
        if (preg_match('#^/api(/|$)#', $requete->getPathInfo()) && 'html' === (clone $requete)->getPreferredFormat()) {
            $requete->setRequestFormat('json');
        }
    }
}
