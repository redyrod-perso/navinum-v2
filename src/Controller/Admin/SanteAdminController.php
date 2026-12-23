<?php

namespace App\Controller\Admin;

use App\Incidents\LecteurIncidents;
use App\Incidents\LotIncidents;
use App\Partie\Parties;
use App\Repository\InteractifRepository;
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
 * temps réel d'une partie (#448, d'après le journal `temps_reel`, comme `app:temps-reel:chronologie`) ;
 * incidents des interactifs (#564, d'après le journal `incidents`).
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

    /** Périodes des incidents (jours, le jour même compris) et leur libellé ; le journal garde 14 jours en production. */
    public const PERIODES = [1 => "Aujourd'hui", 7 => '7 jours', 14 => '14 jours'];

    /** Valeur du filtre « interactif » pour les incidents sans interactif, ou d'un interactif absent du catalogue. */
    private const INTERACTIF_INCONNU = 'inconnu';

    public function __construct(
        private readonly Sante $sante,
        private readonly Parties $parties,
        private readonly LecteurIncidents $incidents,
        private readonly InteractifRepository $interactifs,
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

    /**
     * Incidents des interactifs (#564) : derniers incidents remontés par la librairie (#546), filtrés par interactif, par
     * type (partie de la librairie ou du jeu) et par période. Une valeur de filtre inconnue est ignorée.
     */
    #[Route('/incidents', name: 'incidents', methods: ['GET'])]
    public function incidents(Request $request): Response
    {
        $periode = (int) $request->query->getString('periode');
        $periode = isset(self::PERIODES[$periode]) ? $periode : 7;
        $type = $request->query->getString('type');
        $type = 1 === preg_match(LotIncidents::MOTIF_MODULE.'D', $type) ? $type : '';
        $noms = [];
        foreach ($this->interactifs->createQueryBuilder('i')->select('i.id, i.libelle')->orderBy('i.libelle')->getQuery()->getArrayResult() as $i) {
            $noms[(string) $i['id']] = $i['libelle'];
        }
        $interactif = $request->query->getString('interactif');
        $interactif = isset($noms[$interactif]) || self::INTERACTIF_INCONNU === $interactif ? $interactif : '';

        $lecture = $this->incidents->lire($periode, match ($interactif) {
            '' => null,
            self::INTERACTIF_INCONNU => static fn (?string $id) => null === $id || !isset($noms[$id]),
            default => static fn (?string $id) => $id === $interactif,
        }, '' === $type ? null : $type);

        return $this->render('admin/sante/incidents.html.twig', [
            'lecture' => $lecture,
            'noms' => $noms,
            // Interactifs qui ont des incidents sur la période, plus celui du filtre en cours
            'interactifs' => array_intersect_key($noms, array_flip([...$lecture['interactifs'], $interactif])),
            'interactif' => $interactif,
            'inconnu' => self::INTERACTIF_INCONNU,
            'types' => '' === $type || \in_array($type, $lecture['types'], true) ? $lecture['types'] : [...$lecture['types'], $type],
            'type' => $type,
            'periodes' => self::PERIODES,
            'periode' => $periode,
            'max' => LecteurIncidents::MAX_INCIDENTS,
            'maxLignes' => LecteurIncidents::MAX_LIGNES,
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
