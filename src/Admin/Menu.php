<?php

namespace App\Admin;

use App\Entity\User;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\Routing\Generator\UrlGeneratorInterface;
use Twig\Attribute\AsTwigFunction;

/**
 * Menu de l'admin (#621), décrit une seule fois : colonne de gauche (`templates/admin/_menu.html.twig`), fil d'Ariane par
 * défaut et recherche rapide. Les droits restent ceux des contrôleurs : une entrée est seulement montrée ou non.
 */
final readonly class Menu
{
    /**
     * Groupe => entrées [libellé, route de la page, début des routes de la section, rôle, mots de la recherche].
     * `ferme` : groupe replié tant qu'on n'y est pas.
     */
    private const GROUPES = [
        ['titre' => 'Contenu', 'ferme' => false, 'entrees' => [
            ['Expositions', 'admin_exposition_index', 'admin_exposition_', User::ROLE_ORGANISATEUR, 'liste'],
            ['Parcours', 'admin_parcours_index', 'admin_parcours_', User::ROLE_ORGANISATEUR, 'liste étapes'],
            ['Rendez-vous', 'admin_rendez_vous_index', 'admin_rendez_vous_', User::ROLE_ORGANISATEUR, 'agenda horaire séance'],
            ['Interactifs', 'admin_interactif_index', 'admin_interactif_', User::ROLE_ADMIN, 'jeux catalogue manifeste'],
            ['Médiathèque', 'admin_media_index', 'admin_media_', User::ROLE_ORGANISATEUR, 'images photos logo'],
        ]],
        ['titre' => 'Visiteurs', 'ferme' => true, 'entrees' => [
            ['Visiteurs', 'admin_visiteur_index', 'admin_visiteur_', User::ROLE_ADMIN, 'joueurs comptes'],
            ['Badges RFID', 'admin_rfid_index', 'admin_rfid_', User::ROLE_ADMIN, 'nfc carte'],
            ['Groupes de badges', 'admin_rfid_groupe_index', 'admin_rfid_groupe_', User::ROLE_ADMIN, 'rfid classe'],
            ['Médailles', 'admin_medaille_index', 'admin_medaille_', User::ROLE_ADMIN, 'gamification récompenses'],
            ['Typologies', 'admin_typologie_index', 'admin_typologie_', User::ROLE_ADMIN, 'gamification xp points'],
        ]],
        ['titre' => 'Matériel', 'ferme' => true, 'entrees' => [
            ['Flottes', 'admin_flotte_index', 'admin_flotte_', User::ROLE_ADMIN, 'appareils'],
            ['Périphériques', 'admin_peripherique_index', 'admin_peripherique_', User::ROLE_ADMIN, 'appareils bornes tablettes'],
        ]],
        ['titre' => 'Réglages', 'ferme' => true, 'entrees' => [
            ['Portail', 'admin_reglages_portail', 'admin_reglages_portail', User::ROLE_ADMIN, 'mode en ligne sur place présence textes'],
            ['Pages légales', 'admin_pages_legales_index', 'admin_pages_legales_', User::ROLE_ADMIN, 'conditions confidentialité mentions'],
            ['Organisateurs', 'admin_organisateur_index', 'admin_organisateur_', User::ROLE_ADMIN, 'musées'],
            ['Comptes', 'admin_user_index', 'admin_user_', User::ROLE_ADMIN, 'utilisateurs mot de passe'],
            ['Intégrations', 'admin_integration_index', 'admin_integration_', User::ROLE_ADMIN, 'clés webhooks n8n api'],
            ['Santé', 'admin_sante_index', 'admin_sante_', User::ROLE_ADMIN, 'worker erreurs incidents chronologie'],
        ]],
    ];

    public function __construct(private Security $security, private UrlGeneratorInterface $adresses)
    {
    }

    /**
     * Groupes et entrées que l'utilisateur peut ouvrir ; `ici` marque l'entrée de la page (la section au nom le plus précis
     * l'emporte : `admin_rfid_groupe_` avant `admin_rfid_`).
     *
     * @return list<array{titre: string, ouvert: bool, entrees: list<array{libelle: string, adresse: string, mots: string, ici: bool}>}>
     */
    #[AsTwigFunction('menu_admin')]
    public function groupes(string $route = ''): array
    {
        $sections = array_filter(array_merge(...array_map(static fn (array $g) => array_column($g['entrees'], 2), self::GROUPES)), static fn (string $s) => str_starts_with($route, $s));
        usort($sections, static fn (string $a, string $b) => \strlen($b) <=> \strlen($a));
        $section = $sections[0] ?? null;

        $groupes = [];
        foreach (self::GROUPES as $groupe) {
            $entrees = [];
            foreach ($groupe['entrees'] as [$libelle, $page, $debut, $role, $mots]) {
                if ($this->security->isGranted($role)) {
                    $entrees[] = ['libelle' => $libelle, 'adresse' => $this->adresses->generate($page), 'mots' => $mots, 'ici' => $debut === $section];
                }
            }
            if ([] !== $entrees) {
                $groupes[] = ['titre' => $groupe['titre'], 'ouvert' => !$groupe['ferme'] || \in_array(true, array_column($entrees, 'ici'), true), 'entrees' => $entrees];
            }
        }

        return $groupes;
    }
}
