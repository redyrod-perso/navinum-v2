<?php

namespace App\Controller\Admin;

use App\Partie\Parties;
use App\Sante\Sante;
use App\TempsReel\Chronologie;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\IsGranted;

/**
 * Admin › Réglages › Santé (#86) : état de la plateforme et envois en échec (réessayer, supprimer) ; chronologie
 * temps réel d'une partie (#448, d'après le journal `temps_reel`, comme `app:temps-reel:chronologie`).
 */
#[Route('/admin/sante', name: 'admin_sante_')]
#[IsGranted('ROLE_ADMIN')]
final class SanteAdminController extends AbstractController
{
    use VerificationCsrfTrait;

    /** Événements affichés au plus (les plus anciens d'abord) : au-delà, filtrer par joueur ou par source. */
    public const MAX_EVENEMENTS = 2000;

    /** Sources d'un événement de la chronologie, et leur libellé. */
    public const SOURCES = ['navigateur' => 'Navigateur', 'serveur' => 'Serveur', 'hub' => 'Hub'];

    public function __construct(
        private readonly Sante $sante,
        private readonly Parties $parties,
        #[Autowire('%kernel.logs_dir%')] private readonly string $dossierLogs,
    ) {
    }

    #[Route('', name: 'index', methods: ['GET'])]
    public function index(): Response
    {
        $controles = $this->sante->controles();

        return $this->render('admin/sante/index.html.twig', [
            'controles' => $controles,
            'etat' => $this->sante->etatGlobal($controles),
            'echecs' => $this->sante->echecs(),
        ]);
    }

    /**
     * Chronologie d'une partie (#448) : code (ou clé) saisi ou choisi parmi les parties des dernières 24 h ; filtres par
     * joueur (ou appareil) et par source. La logique est celle de la commande (`Chronologie`).
     */
    #[Route('/chronologie', name: 'chronologie', methods: ['GET'])]
    public function chronologie(Request $request): Response
    {
        $partie = mb_substr(trim($request->query->getString('partie')), 0, 64);
        $sansSignaux = $request->query->getBoolean('sans_signaux');
        $evenements = '' === $partie ? [] : Chronologie::avecActeurs(Chronologie::assembler($partie,
            Chronologie::lignes(Chronologie::journaux($this->dossierLogs)), [], $sansSignaux ? ['partie.signal'] : []));

        $acteurs = array_values(array_unique(array_filter(array_column($evenements, 'acteur'), 'is_string')));
        sort($acteurs);
        $acteur = $request->query->getString('joueur');
        $acteur = \in_array($acteur, $acteurs, true) ? $acteur : '';
        $source = $request->query->getString('source');
        $source = isset(self::SOURCES[$source]) ? $source : '';
        $filtres = array_values(array_filter($evenements, static fn (array $e) => ('' === $acteur || $e['acteur'] === $acteur) && ('' === $source || $e['source'] === $source)));

        return $this->render('admin/sante/chronologie.html.twig', [
            'partie' => $partie,
            'sansSignaux' => $sansSignaux,
            'recentes' => $this->parties->recentes(),
            'total' => \count($evenements),
            'evenements' => \array_slice($filtres, 0, self::MAX_EVENEMENTS),
            'filtres' => \count($filtres),
            'acteurs' => $acteurs,
            'acteur' => $acteur,
            'sources' => self::SOURCES,
            'source' => $source,
            'max' => self::MAX_EVENEMENTS,
            'fuseau' => Chronologie::FUSEAU,
        ]);
    }

    #[Route('/echecs/{id}/reessayer', name: 'reessayer', requirements: ['id' => '[\w-]{1,64}'], methods: ['POST'])]
    public function reessayer(Request $request, string $id): Response
    {
        $this->checkCsrf($request, 'echec_'.$id);
        $ok = $this->sante->reessayer($id);
        $this->addFlash($ok ? 'success' : 'warning', $ok ? 'Message remis dans la file d\'envoi : le worker le renvoie.' : 'Message introuvable (déjà traité ?).');

        return $this->redirectToRoute('admin_sante_index');
    }

    #[Route('/echecs/{id}/supprimer', name: 'supprimer', requirements: ['id' => '[\w-]{1,64}'], methods: ['POST'])]
    public function supprimer(Request $request, string $id): Response
    {
        $this->checkCsrf($request, 'echec_'.$id);
        $ok = $this->sante->supprimer($id);
        $this->addFlash($ok ? 'success' : 'warning', $ok ? 'Message supprimé.' : 'Message introuvable (déjà traité ?).');

        return $this->redirectToRoute('admin_sante_index');
    }
}
