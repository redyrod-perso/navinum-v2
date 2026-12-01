<?php

namespace App\Security;

use App\Entity\User;
use Symfony\Component\Security\Core\Exception\CustomUserMessageAccountStatusException;
use Symfony\Component\Security\Core\User\UserCheckerInterface;
use Symfony\Component\Security\Core\User\UserInterface;

/** Refuse la connexion des comptes désactivés et des organisateurs sans organisateur. */
final class UserChecker implements UserCheckerInterface
{
    public function checkPreAuth(UserInterface $user): void
    {
        if ($user instanceof User && !$user->isActive()) {
            throw new CustomUserMessageAccountStatusException('Ce compte est désactivé.');
        }
        // Un organisateur doit être rattaché à un organisateur (sinon il ne gère rien : compte à corriger par un admin)
        if ($user instanceof User && !\in_array(User::ROLE_ADMIN, $user->getRoles(), true) && null === $user->getOrganisateur()) {
            throw new CustomUserMessageAccountStatusException('Ce compte n’est rattaché à aucun organisateur : contactez un administrateur.');
        }
    }

    public function checkPostAuth(UserInterface $user, ?\Symfony\Component\Security\Core\Authentication\Token\TokenInterface $token = null): void
    {
    }
}
