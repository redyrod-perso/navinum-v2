<?php

namespace App\Controller\Admin;

use Symfony\Component\HttpFoundation\Request;

/**
 * Jeton CSRF des formulaires de l'admin (#227) : même comportement partout, un jeton invalide donne une 403 (rien
 * n'est modifié). Utilisé par AbstractCrudController (donc tous les CRUD) et par les contrôleurs de l'admin hors CRUD.
 */
trait VerificationCsrfTrait
{
    /** Lève une 403 si le jeton `_token` de la requête ne correspond pas à l'identifiant `$id`. */
    protected function checkCsrf(Request $request, string $id): void
    {
        if (!$this->isCsrfTokenValid($id, (string) $request->request->get('_token'))) {
            throw $this->createAccessDeniedException('Jeton de sécurité invalide : rechargez la page.');
        }
    }
}
