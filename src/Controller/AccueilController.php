<?php

namespace App\Controller;

use App\Entity\PageLegale;
use App\Portail\AnciennesAdresses;
use App\Portail\Portail;
use App\Portail\RendezVousAVenir;
use Doctrine\ORM\EntityManagerInterface;
use App\Portail\Retour;
use App\Portail\Slugs;
use App\Service\PosteCourant;
use Symfony\Component\HttpFoundation\RedirectResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\Routing\Attribute\Route;

/**
 * Portail visiteur (#88) : l'accueil (« / », le chemin des expositions, #600) et la page d'une exposition (une ligne par
 * parcours, #601). Rendu par Navinum (Twig) ; ce qui dépend du joueur (progression, reprendre, lancement) est complété dans
 * le navigateur par les contrôleurs Stimulus, via @navinum/api : le joueur est connu de l'appareil, pas du serveur.
 */
final class AccueilController extends AbstractController
{
    public function __construct(private readonly Portail $portail, private readonly RendezVousAVenir $rendezVous, private readonly AnciennesAdresses $anciennes, private readonly PosteCourant $postes)
    {
    }

    #[Route('/', name: 'portail_accueil', methods: ['GET'])]
    public function accueil(): Response
    {
        $expositions = $this->portail->catalogue()['expositions'];
        if (1 === \count($expositions)) {
            // Une seule exposition (#600) : on arrive directement dedans
            return new RedirectResponse($this->generateUrl('portail_exposition', ['exposition' => $expositions[0]['slug']]));
        }
        foreach ($expositions as &$expo) {
            $expo['etapeIds'] = self::etapeIds($expo);
        }
        unset($expo);

        return $this->render('portail/accueil.html.twig', [
            'expositions' => $expositions,
            'index' => $this->index($expositions),
            'rendezVous' => $this->rendezVous->liste(),
        ]);
    }

    /** Une exposition (#601) : un carrefour, une ligne par parcours et ses jeux (dessinés par portail--exposition). */
    #[Route('/expositions/{exposition}', name: 'portail_exposition', requirements: ['exposition' => Slugs::FORMAT], methods: ['GET'])]
    public function exposition(Request $request, string $exposition): Response
    {
        $expositions = $this->portail->catalogue()['expositions'];
        $expo = $this->trouver($expositions, $exposition);
        if (null === $expo) {
            return $this->ancienne($request, $expositions, $exposition);
        }
        if ($expo['slug'] !== $exposition) {
            // Désignée par son identifiant (retour au portail depuis le bandeau d'un jeu, contexte de lancement) :
            // renvoyée vers son adresse lisible
            return $this->rediriger($request, $this->generateUrl('portail_exposition', ['exposition' => $expo['slug']]));
        }

        return $this->pageExposition($expositions, $expo);
    }

    /**
     * Page d'une exposition, le jeu d'une étape déjà présenté si `$ouverte` la désigne (#602).
     *
     * @param list<array<string, mixed>> $expositions
     * @param array<string, mixed>       $expo
     */
    private function pageExposition(array $expositions, array $expo, ?string $ouverte = null): Response
    {
        foreach ($expo['parcours'] as &$parcours) {
            $parcours['nomme'] = self::nomme($parcours);
        }
        unset($parcours);
        $expo['etapeIds'] = self::etapeIds($expo);

        return $this->render('portail/exposition.html.twig', [
            'expo' => $expo,
            // Seule exposition du musée (#600) : l'accueil ramènerait ici, donc pas de retour
            'retour' => \count($expositions) > 1 ? $this->generateUrl('portail_accueil') : null,
            'index' => $this->index($expositions),
            'ouverte' => $ouverte,
            'rendezVous' => array_values(array_filter($this->rendezVous->liste(), static fn (array $r): bool => \in_array($r['etape'], $expo['etapeIds'], true))),
        ]);
    }

    /**
     * Adresse d'un parcours (#399) : la page de son exposition, devant son premier jeu. `parcours`, qu'aucun parcours ne porte
     * (`Slugs::RESERVES_PARCOURS`), était l'adresse de leur liste, remplacée par cette page (#606).
     */
    #[Route('/expositions/{exposition}/{parcours}', name: 'portail_parcours', requirements: ['exposition' => Slugs::FORMAT, 'parcours' => Slugs::FORMAT], methods: ['GET'])]
    public function parcours(Request $request, string $exposition, string $parcours): Response
    {
        $expositions = $this->portail->catalogue()['expositions'];
        $expo = $this->trouverParSlug($expositions, $exposition);
        if (\in_array($parcours, Slugs::RESERVES_PARCOURS, true)) {
            return null === $expo
                ? $this->ancienne($request, $expositions, $exposition)
                : $this->rediriger($request, $this->generateUrl('portail_exposition', ['exposition' => $expo['slug']]));
        }
        foreach ($expo['parcours'] ?? [] as $p) {
            if ($p['slug'] === $parcours) {
                return $this->rediriger($request, $this->generateUrl('portail_exposition', ['exposition' => $expo['slug']]), '#jeu-'.$p['etapes'][0]['id']);
            }
        }

        return $this->ancienne($request, $expositions, $exposition, $parcours);
    }

    /**
     * Ancienne adresse (#773) : redirection temporaire, l'élément pouvant revenir à sa place ; sinon 404.
     *
     * @param list<array<string, mixed>> $expositions
     */
    private function ancienne(Request $request, array $expositions, string $exposition, ?string $parcours = null, ?string $etape = null): RedirectResponse
    {
        $cible = $this->anciennes->cible($expositions, $exposition, $parcours, $etape)
            ?? throw new NotFoundHttpException('Page introuvable (exposition terminée, élément retiré ou adresse inconnue).');

        return $this->rediriger($request, $this->generateUrl(match (\count($cible)) {
            1 => 'portail_exposition',
            2 => 'portail_parcours',
            default => 'portail_etape',
        }, $cible));
    }

    /** Redirection temporaire (302) qui garde les paramètres de l'adresse demandée. */
    private function rediriger(Request $request, string $adresse, string $ancre = ''): RedirectResponse
    {
        $parametres = $request->getQueryString();

        return new RedirectResponse($adresse.(null === $parametres ? '' : '?'.$parametres).$ancre);
    }

    /** Exposition du catalogue par son slug, ou par son identifiant (redirigé vers le slug). */
    private function trouver(array $expositions, string $slugOuId): ?array
    {
        return $this->trouverParSlug($expositions, $slugOuId)
            ?? (current(array_filter($expositions, static fn ($e) => $e['id'] === $slugOuId)) ?: null);
    }

    private function trouverParSlug(array $expositions, string $slug): ?array
    {
        return current(array_filter($expositions, static fn ($e) => $e['slug'] === $slug)) ?: null;
    }

    /** @return list<string> */
    private static function etapeIds(array $expo): array
    {
        return array_merge(...array_map(static fn ($p) => array_column($p['etapes'], 'id'), $expo['parcours']) ?: [[]]);
    }

    /**
     * Écran de connexion du portail (#89) : invité, compte, fournisseurs OAuth. Les interactifs ouverts sans joueur y
     * envoient le visiteur (`?retour=` : la page où revenir, sur le même site uniquement, vérifié dans le navigateur).
     * Depuis les pages du portail, « Se connecter » ouvre plutôt le même écran en popin (#317). Le script envoie les
     * formulaires ; sans lui, ils arrivent ici en POST, sans effet : le même écran revient (#606).
     */
    #[Route('/connexion', name: 'portail_connexion', methods: ['GET', 'POST'])]
    public function connexion(Request $request, Retour $retours): Response
    {
        // « Fermer » (#317) : retour à la page d'où l'on vient (ce site ou un interactif), sinon l'accueil
        $retour = $retours->nettoyer($request->query->get('retour'));

        return $this->render('portail/connexion.html.twig', [
            'index' => [],
            'fermer' => $retour ?? $this->generateUrl('portail_accueil'),
        ]);
    }

    /** « Mot de passe oublié » (#90) : adresse préremplie (`?email=`), retour conservé (`?retour=`). */
    #[Route('/connexion/mot-de-passe-oublie', name: 'portail_mot_de_passe_oublie', methods: ['GET'])]
    public function motDePasseOublie(Request $request, Retour $retours): Response
    {
        return $this->render('portail/mot_de_passe_oublie.html.twig', [
            'index' => [],
            'email' => mb_substr((string) $request->query->get('email', ''), 0, 180),
            'retour' => $retours->nettoyer($request->query->get('retour')),
        ]);
    }

    /** Confirmation de la demande (#90) : même message que le compte existe ou non, « Renvoyer » après un délai. */
    #[Route('/connexion/mot-de-passe-oublie/envoye', name: 'portail_mot_de_passe_envoye', methods: ['GET'])]
    public function motDePasseEnvoye(Request $request, Retour $retours): Response
    {
        return $this->render('portail/mot_de_passe_envoye.html.twig', [
            'index' => [],
            'email' => mb_substr((string) $request->query->get('email', ''), 0, 180),
            'retour' => $retours->nettoyer($request->query->get('retour')),
        ]);
    }

    /** « Mon profil » (#91) et ses médailles (#603) : rempli et enregistré dans le navigateur via @navinum/api (le joueur est sur l'appareil). */
    #[Route('/profil', name: 'portail_profil', methods: ['GET'])]
    public function profil(): Response
    {
        return $this->render('portail/profil.html.twig', ['index' => []]);
    }

    /**
     * « Mon profil » ouvert depuis un interactif (#542) : la popin de la librairie l'affiche dans une iframe. Sans
     * en-tête du portail, ni médailles, ni bloc « Mes données ». Le joueur est celui du jeu, envoyé par postMessage depuis l'origine
     * des interactifs seulement (`assets/portail/navinum.js`, joueurDuJeu), gardé en mémoire. Seule page du site que
     * le sous-domaine des interactifs peut encadrer (`frame-ancestors` ici ; le Caddyfile n'y pose pas
     * `X-Frame-Options: SAMEORIGIN`).
     */
    #[Route('/profil/jeu', name: 'portail_profil_jeu', methods: ['GET'])]
    public function profilDansUnJeu(#[Autowire('%env(INTERACTIFS_URL)%')] string $interactifsUrl): Response
    {
        $origine = self::origine($interactifsUrl);
        $reponse = $this->render('portail/profil_jeu.html.twig', ['origine_jeu' => $origine]);
        $reponse->headers->set('Content-Security-Policy', "frame-ancestors 'self'".('' !== $origine ? ' '.$origine : ''));

        return $reponse;
    }

    /** Origine (schéma, hôte, port) d'une adresse, ou '' si elle n'en a pas. */
    private static function origine(string $adresse): string
    {
        $parties = parse_url($adresse);
        if (!\is_array($parties) || !isset($parties['scheme'], $parties['host']) || !\in_array($parties['scheme'], ['http', 'https'], true)) {
            return '';
        }

        return $parties['scheme'].'://'.$parties['host'].(isset($parties['port']) ? ':'.$parties['port'] : '');
    }

    /**
     * « En ce moment » (#400) : visiteurs présents qui se montrent aux autres, pour un compte connecté (liste chargée
     * par la page, portail--en-ce-moment). Le serveur ne donne ici que les expositions et les libellés des lieux.
     */
    #[Route('/en-ce-moment', name: 'portail_en_ce_moment', methods: ['GET'])]
    public function enCeMoment(): Response
    {
        $expositions = $this->portail->catalogue()['expositions'];
        $lieux = ['expositions' => [], 'modes' => [], 'interactifs' => []];
        foreach ($expositions as $e) {
            $lieux['expositions'][$e['id']] = $e['libelle'];
            $lieux['modes'][$e['id']] = $e['mode']; // les mots de son nombre de joueurs (#313)
            foreach ($e['parcours'] as $p) {
                foreach ($p['etapes'] as $etape) {
                    $lieux['interactifs'][$etape['interactif']['id']] = $etape['interactif']['libelle'];
                }
            }
        }

        return $this->render('portail/en_ce_moment.html.twig', ['index' => [], 'expositions' => $expositions, 'lieux' => $lieux]);
    }

    /** Conditions d'utilisation (#91, #92) : texte rédigé dans l'admin (Réglages › Pages légales). */
    #[Route('/conditions', name: 'portail_conditions', methods: ['GET'])]
    public function conditions(EntityManagerInterface $em): Response
    {
        return $this->pageLegale($em, PageLegale::CONDITIONS);
    }

    /** Politique de confidentialité (#92). */
    #[Route('/confidentialite', name: 'portail_confidentialite', methods: ['GET'])]
    public function confidentialite(EntityManagerInterface $em): Response
    {
        return $this->pageLegale($em, PageLegale::CONFIDENTIALITE);
    }

    private function pageLegale(EntityManagerInterface $em, string $code): Response
    {
        $page = $em->getRepository(PageLegale::class)->findOneBy(['code' => $code]) ?? new PageLegale($code);

        return $this->render('portail/page_legale.html.twig', ['index' => [], 'page' => $page]);
    }

    /**
     * Adresse permanente d'une étape (#94, lisible depuis #399), celle des QR codes : la page de son exposition, la
     * présentation du jeu ouverte (#602) ; « Jouer » crée le lancement. Si l'étape n'est pas dans ce parcours, ou le
     * parcours dans cette exposition : ancienne adresse (#773), sinon 404.
     */
    #[Route('/expositions/{exposition}/{parcours}/{etape}', name: 'portail_etape', requirements: ['exposition' => Slugs::FORMAT, 'parcours' => Slugs::FORMAT, 'etape' => Slugs::FORMAT], methods: ['GET'])]
    public function etape(Request $request, string $exposition, string $parcours, string $etape): Response
    {
        $expositions = $this->portail->catalogue()['expositions'];
        $expo = $this->trouverParSlug($expositions, $exposition);
        foreach ($expo['parcours'] ?? [] as $p) {
            foreach ($p['slug'] === $parcours ? $p['etapes'] : [] as $e) {
                if ($e['slug'] === $etape) {
                    return $this->pageExposition($expositions, $expo, $e['id']);
                }
            }
        }

        return $this->ancienne($request, $expositions, $exposition, $parcours, $etape);
    }

    /**
     * Faux pour un seul jeu, du même nom que son parcours : ce nom n'est pas montré deux fois.
     *
     * @param array<string, mixed> $parcours
     */
    private static function nomme(array $parcours): bool
    {
        return 1 !== \count($parcours['etapes'])
            || mb_strtolower(trim($parcours['libelle'])) !== mb_strtolower(trim($parcours['etapes'][0]['titre']));
    }

    /**
     * Index des étapes pour les gabarits et les contrôleurs : le bouton « Reprendre » et la présentation d'un jeu en ont
     * besoin sans nouvel appel ({@see Portail::presentation()}). `parcours` est null s'il porte le nom de son seul jeu.
     *
     * @return array<string, array<string, mixed>>
     */
    private function index(array $expositions): array
    {
        $index = [];
        // L'écran du musée réglé sur un jeu l'ouvre toujours (#818)
        $duPoste = $this->postes->actuel()?->getEtapeOuverte()?->getId()->toRfc4122();
        foreach ($expositions as $e) {
            foreach ($e['parcours'] as $p) {
                foreach ($p['etapes'] as $etape) {
                    $index[$etape['id']] = ['successif' => $p['successif']] + Portail::presentation($etape['id'] === $duPoste ? ['apres' => []] + $etape : $etape, self::nomme($p) ? $p['libelle'] : null);
                }
            }
        }

        return $index;
    }
}
