<?php

namespace App\Admin;

use App\Entity\User;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\Routing\Generator\UrlGeneratorInterface;
use Twig\Attribute\AsTwigFunction;

/**
 * Menu de l'admin (#776), court et fixe, décrit une seule fois : colonne de gauche (`templates/admin/_menu.html.twig`) et
 * recherche rapide. Ni exposition, ni parcours, ni jeu : ils sont sur la page « Programmation », et dans les
 * listes complètes de la section « Listes ». Les droits restent ceux des
 * contrôleurs : une entrée est seulement montrée ou non.
 */
final readonly class Menu
{
    /**
     * Groupe => entrées [libellé, route de la page, débuts des routes de la section, rôle, mots de la recherche].
     * Sans titre : toujours visible ; les autres sont repliés tant qu'on n'y est pas.
     */
    private const GROUPES = [
        ['titre' => '', 'entrees' => [
            ['Programmation', 'admin_dashboard', ['admin_dashboard'], User::ROLE_ORGANISATEUR, 'accueil arbre musée'],
            ['Rendez-vous', 'admin_rendez_vous_index', ['admin_rendez_vous_'], User::ROLE_ORGANISATEUR, 'agenda horaire séance'],
            ['Médiathèque', 'admin_media_index', ['admin_media_'], User::ROLE_ORGANISATEUR, 'images photos logo'],
        ]],
        ['titre' => 'Listes', 'entrees' => [
            ['Expositions', 'admin_exposition_index', ['admin_exposition_'], User::ROLE_ORGANISATEUR, 'liste des expositions scène'],
            ['Parcours', 'admin_parcours_index', ['admin_parcours_'], User::ROLE_ORGANISATEUR, 'liste des parcours étapes'],
            ['Interactifs', 'admin_interactif_index', ['admin_interactif_'], User::ROLE_ADMIN, 'liste des interactifs catalogue des jeux manifeste'],
        ]],
        ['titre' => 'Visiteurs', 'entrees' => [
            ['Visiteurs', 'admin_visiteur_index', ['admin_visiteur_'], User::ROLE_ADMIN, 'joueurs comptes'],
            ['Activité', 'admin_activite', ['admin_activite'], User::ROLE_ADMIN, 'tableau de bord chiffres dernières sessions scores'],
            ['Badges RFID', 'admin_rfid_index', ['admin_rfid_'], User::ROLE_ADMIN, 'nfc carte'],
            ['Groupes de badges', 'admin_rfid_groupe_index', ['admin_rfid_groupe_'], User::ROLE_ADMIN, 'rfid classe'],
            ['Médailles', 'admin_medaille_index', ['admin_medaille_'], User::ROLE_ADMIN, 'gamification récompenses'],
            ['Typologies', 'admin_typologie_index', ['admin_typologie_'], User::ROLE_ADMIN, 'gamification xp points'],
        ]],
        ['titre' => 'Matériel', 'entrees' => [
            ['Écrans du musée', 'admin_poste_index', ['admin_poste_'], User::ROLE_ORGANISATEUR, 'postes bornes tablettes appareils'],
        ]],
        ['titre' => 'Réglages', 'entrees' => [
            ['Portail', 'admin_reglages_portail', ['admin_reglages_portail'], User::ROLE_ADMIN, 'mode en ligne sur place présence textes ordre expositions surprise couleur aperçu'],
            ['Pages légales', 'admin_pages_legales_index', ['admin_pages_legales_'], User::ROLE_ADMIN, 'conditions confidentialité mentions'],
            ['Organisateurs', 'admin_organisateur_index', ['admin_organisateur_'], User::ROLE_ADMIN, 'musées'],
            ['Comptes', 'admin_user_index', ['admin_user_'], User::ROLE_ADMIN, 'utilisateurs mot de passe'],
            ['Intégrations', 'admin_integration_index', ['admin_integration_'], User::ROLE_ADMIN, 'clés webhooks n8n api'],
            ['Santé', 'admin_sante_index', ['admin_sante_'], User::ROLE_ADMIN, 'worker erreurs incidents chronologie'],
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
        $section = '';
        foreach (self::GROUPES as $groupe) {
            foreach (array_merge(...array_column($groupe['entrees'], 2)) as $debut) {
                if (str_starts_with($route, $debut) && \strlen($debut) > \strlen($section)) {
                    $section = $debut;
                }
            }
        }

        $groupes = [];
        foreach (self::GROUPES as $groupe) {
            $entrees = [];
            foreach ($groupe['entrees'] as [$libelle, $page, $debuts, $role, $mots]) {
                if ($this->security->isGranted($role)) {
                    $entrees[] = ['libelle' => $libelle, 'adresse' => $this->adresses->generate($page), 'mots' => $mots, 'ici' => \in_array($section, $debuts, true)];
                }
            }
            if ([] !== $entrees) {
                $groupes[] = ['titre' => $groupe['titre'], 'ouvert' => \in_array(true, array_column($entrees, 'ici'), true), 'entrees' => $entrees];
            }
        }

        return $groupes;
    }
}
