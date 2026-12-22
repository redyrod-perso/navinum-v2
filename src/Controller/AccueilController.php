<?php

namespace App\Controller;

use App\Entity\PageLegale;
use App\Portail\Portail;
use Doctrine\ORM\EntityManagerInterface;
use App\Portail\Retour;
use App\Portail\Slugs;
use Symfony\Component\HttpFoundation\RedirectResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\Routing\Attribute\Route;

/**
 * Portail visiteur (#88) : la carte du musée (« / », une île par exposition), la page d'une exposition (au centre de
 * ses parcours) et ses parcours en arbre avec leurs étapes (#317). Rendu par Navinum (Twig) ; ce qui dépend du joueur (progression, reprendre, lancement) est complété dans
 * le navigateur par les contrôleurs Stimulus, via @navinum/api : le joueur est connu de l'appareil, pas du serveur.
 */
final class AccueilController extends AbstractController
{
    /** Largeur d'un chemin (px) : les positions sont calculées dans ce repère et mises à l'échelle en CSS. */
    private const LARGEUR = 400;
    /** Hauteur de la première étape d'un chemin (px), sous l'en-tête du parcours. */
    private const HAUT = 50;
    /** Écart vertical entre deux étapes (px) : de quoi placer le titre de l'étape. */
    private const PAS = 120;
    /**
     * Page d'une exposition : son centre (repère de LARGEUR px), puis les distances, horizontale et verticale, de ses
     * parcours et de leurs interactifs. Ellipses plus hautes que larges : la carte est étroite sur un téléphone.
     */
    private const CENTRE_X = 200;
    private const RAYON = [110, 150];
    private const RAYON_INTERACTIFS = [75, 130];
    /** Écart maximal (degrés) entre deux interactifs d'un même parcours, disposés en éventail. */
    private const ECART = 66;

    public function __construct(private readonly Portail $portail)
    {
    }

    #[Route('/', name: 'portail_accueil', methods: ['GET'])]
    public function accueil(): Response
    {
        $expositions = $this->portail->catalogue()['expositions'];
        // Une île par exposition, en zigzag sur la carte (au milieu s'il n'y en a qu'une)
        $seule = 1 === \count($expositions);
        foreach ($expositions as $i => &$expo) {
            $expo['x'] = $seule ? 119 : (0 === $i % 2 ? 24 : 214);
            $expo['y'] = 20 + $i * 190;
            $expo['nbEtapes'] = self::nbEtapes($expo);
            $expo['etapeIds'] = self::etapeIds($expo);
        }
        unset($expo);

        return $this->render('portail/accueil.html.twig', [
            'expositions' => $expositions,
            'hauteur' => 20 + \count($expositions) * 190,
            'trace' => implode(' ', array_map(static fn ($e) => ($e['x'] + 81).','.($e['y'] + 70), $expositions)),
            'index' => $this->index($expositions),
        ]);
    }

    /**
     * Une exposition : elle au centre, ses parcours en cercle autour d'elle, leurs interactifs autour de chacun (#317).
     */
    #[Route('/expositions/{exposition}', name: 'portail_exposition', requirements: ['exposition' => Slugs::FORMAT], methods: ['GET'])]
    public function exposition(string $exposition): Response
    {
        $expositions = $this->portail->catalogue()['expositions'];
        $expo = $this->trouver($expositions, $exposition);
        if ($expo['slug'] !== $exposition) {
            // Désignée par son identifiant (retour au portail depuis le bandeau d'un jeu, contexte de lancement) :
            // renvoyée vers son adresse lisible
            return new RedirectResponse($this->generateUrl('portail_exposition', ['exposition' => $expo['slug']]));
        }

        // Arbre en étoile : parcours en cercle autour de l'exposition, interactifs en éventail autour de chaque parcours.
        // Positions calculées autour de (0, 0), puis décalées pour que l'arbre commence en haut de la carte.
        $nombre = \count($expo['parcours']);
        $ys = [0];
        foreach ($expo['parcours'] as $i => &$parcours) {
            $angle = -90 + $i * 360 / max(1, $nombre);
            [$parcours['x'], $parcours['y']] = self::point(0, 0, self::RAYON, $angle);
            $ys[] = $parcours['y'];
            // Éventail vertical (vers le haut au-dessus de l'exposition, sinon vers le bas) : la place manque en largeur
            $direction = $parcours['y'] < 0 ? -90 : 90;
            $n = \count($parcours['etapes']);
            $ecart = $n > 1 ? min(self::ECART, 120 / ($n - 1)) : 0;
            foreach ($parcours['etapes'] as $k => &$etape) {
                [$etape['x'], $etape['y']] = self::point($parcours['x'], $parcours['y'], self::RAYON_INTERACTIFS, $direction + ($k - ($n - 1) / 2) * $ecart);
                $ys[] = $etape['y'];
            }
            unset($etape);
        }
        unset($parcours);

        $decalage = 30 - min($ys);
        $centre = ['x' => self::CENTRE_X, 'y' => $decalage, 'hauteur' => max($ys) + $decalage + 70];
        foreach ($expo['parcours'] as &$parcours) {
            $parcours['x'] = self::borne($parcours['x'] + self::CENTRE_X, 60);
            $parcours['y'] += $decalage;
            foreach ($parcours['etapes'] as &$etape) {
                $etape['x'] = self::borne($etape['x'] + self::CENTRE_X, 40);
                $etape['y'] += $decalage;
                $etape['trace'] = $parcours['x'].','.$parcours['y'].' '.$etape['x'].','.$etape['y'];
            }
            unset($etape);
            $parcours['trace'] = $centre['x'].','.$centre['y'].' '.$parcours['x'].','.$parcours['y'];
        }
        unset($parcours);

        return $this->render('portail/exposition.html.twig', [
            'expo' => $expo,
            'centre' => $centre,
            'largeur' => self::LARGEUR,
            'index' => $this->index($expositions),
        ]);
    }

    /**
     * Les parcours d'une exposition en arbre, chacun déplié sur le chemin en lacets de ses étapes (#317). Priorité
     * sur l'adresse d'un parcours (un parcours ne s'appelle jamais `parcours`, `Slugs::RESERVES_PARCOURS`).
     */
    #[Route('/expositions/{exposition}/parcours', name: 'portail_parcours', requirements: ['exposition' => Slugs::FORMAT], methods: ['GET'], priority: 1)]
    public function parcours(string $exposition): Response
    {
        return $this->listeDesParcours($exposition, null);
    }

    /** Un parcours d'une exposition (#399) : la même page, avec ce seul parcours. */
    #[Route('/expositions/{exposition}/{parcours}', name: 'portail_un_parcours', requirements: ['exposition' => Slugs::FORMAT, 'parcours' => Slugs::FORMAT], methods: ['GET'])]
    public function unParcours(string $exposition, string $parcours): Response
    {
        return $this->listeDesParcours($exposition, $parcours);
    }

    private function listeDesParcours(string $exposition, ?string $seul): Response
    {
        $expositions = $this->portail->catalogue()['expositions'];
        $expo = $this->trouverParSlug($expositions, $exposition);
        if (null !== $seul) {
            $expo['parcours'] = array_values(array_filter($expo['parcours'], static fn ($p) => $p['slug'] === $seul))
                ?: throw new NotFoundHttpException('Parcours introuvable dans cette exposition.');
        }

        // Un chemin en lacets par parcours : positions dans un repère de LARGEUR px, mises à l'échelle en CSS
        $colonnes = [70, 200, 320, 200];
        foreach ($expo['parcours'] as &$parcours) {
            $points = [];
            foreach ($parcours['etapes'] as $n => &$etape) {
                $etape['x'] = $colonnes[$n % 4];
                $etape['y'] = self::HAUT + $n * self::PAS;
                $points[] = $etape['x'].','.$etape['y'];
            }
            unset($etape);
            $parcours['hauteur'] = self::HAUT + max(0, \count($points) - 1) * self::PAS + 70;
            $parcours['trace'] = implode(' ', array_merge(['20,0'], $points));
        }
        unset($parcours);

        return $this->render('portail/parcours.html.twig', [
            'expo' => $expo,
            'seul' => null !== $seul,
            'index' => $this->index($expositions),
            'largeur' => self::LARGEUR,
        ]);
    }

    /**
     * @param array{int, int} $rayon distances horizontale et verticale
     *
     * @return array{int, int} point de l'ellipse de centre (x, y) dans la direction `angle` (degrés, 0 = droite, -90 = haut)
     */
    private static function point(float $x, float $y, array $rayon, float $angle): array
    {
        return [(int) round($x + $rayon[0] * cos(deg2rad($angle))), (int) round($y + $rayon[1] * sin(deg2rad($angle)))];
    }

    /** Abscisse gardée à `marge` des bords de la carte, pour que l'île et son titre restent visibles. */
    private static function borne(int $x, int $marge): int
    {
        return max($marge, min(self::LARGEUR - $marge, $x));
    }

    /** Exposition du catalogue par son slug, ou par son identifiant (redirigé vers le slug). */
    private function trouver(array $expositions, string $slugOuId): array
    {
        return current(array_filter($expositions, static fn ($e) => $e['slug'] === $slugOuId))
            ?: current(array_filter($expositions, static fn ($e) => $e['id'] === $slugOuId))
            ?: throw new NotFoundHttpException('Exposition introuvable.');
    }

    private function trouverParSlug(array $expositions, string $slug): array
    {
        return current(array_filter($expositions, static fn ($e) => $e['slug'] === $slug)) ?: throw new NotFoundHttpException('Exposition introuvable.');
    }

    private static function nbEtapes(array $expo): int
    {
        return array_sum(array_map(static fn ($p) => \count($p['etapes']), $expo['parcours']));
    }

    /** @return list<string> */
    private static function etapeIds(array $expo): array
    {
        return array_merge(...array_map(static fn ($p) => array_column($p['etapes'], 'id'), $expo['parcours']) ?: [[]]);
    }

    /**
     * Écran de connexion du portail (#89) : invité, compte, fournisseurs OAuth. Les interactifs ouverts sans joueur y
     * envoient le visiteur (`?retour=` : la page où revenir, sur le même site uniquement, vérifié dans le navigateur).
     * Depuis les pages du portail, « Se connecter » ouvre plutôt le même écran en popin (#317).
     */
    #[Route('/connexion', name: 'portail_connexion', methods: ['GET'])]
    public function connexion(Request $request, Retour $retours): Response
    {
        // « Fermer » (#317) : retour à la page d'où l'on vient (ce site ou un interactif), sinon l'accueil
        $retour = $retours->nettoyer($request->query->get('retour'));

        return $this->render('portail/connexion.html.twig', [
            'index' => [],
            'fermer' => null === $retour || str_starts_with($retour, '/connexion') ? $this->generateUrl('portail_accueil') : $retour,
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

    /** « Mon profil » (#91) : rempli et enregistré dans le navigateur via @navinum/api (le joueur est sur l'appareil). */
    #[Route('/profil', name: 'portail_profil', methods: ['GET'])]
    public function profil(): Response
    {
        return $this->render('portail/profil.html.twig', ['index' => [], 'dans_jeu' => false]);
    }

    /**
     * « Mon profil » ouvert depuis un interactif (#542) : la popin de la librairie l'affiche dans une iframe. Sans
     * en-tête du portail ni bloc « Mes données ». Le joueur est celui du jeu, envoyé par postMessage depuis l'origine
     * des interactifs seulement (`assets/portail/navinum.js`, joueurDuJeu), gardé en mémoire. Seule page du site que
     * le sous-domaine des interactifs peut encadrer (`frame-ancestors` ici ; le Caddyfile n'y pose pas
     * `X-Frame-Options: SAMEORIGIN`).
     */
    #[Route('/profil/jeu', name: 'portail_profil_jeu', methods: ['GET'])]
    public function profilDansUnJeu(#[Autowire('%env(INTERACTIFS_URL)%')] string $interactifsUrl): Response
    {
        $origine = self::origine($interactifsUrl);
        $reponse = $this->render('portail/profil.html.twig', ['index' => [], 'dans_jeu' => true, 'origine_jeu' => $origine]);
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
        $lieux = ['expositions' => [], 'interactifs' => []];
        foreach ($expositions as $e) {
            $lieux['expositions'][$e['id']] = $e['libelle'];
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
     * Adresse permanente d'une étape (#94, lisible depuis #399), celle des QR codes : crée le lancement au moment du
     * scan (rattaché au joueur connecté) puis ouvre l'interactif. Sans joueur, l'interactif proposera lui-même la
     * connexion. 404 si l'étape n'est pas dans ce parcours, ou le parcours dans cette exposition.
     */
    #[Route('/expositions/{exposition}/{parcours}/{etape}', name: 'portail_etape', requirements: ['exposition' => Slugs::FORMAT, 'parcours' => Slugs::FORMAT, 'etape' => Slugs::FORMAT], methods: ['GET'])]
    public function etape(string $exposition, string $parcours, string $etape): Response
    {
        $expo = $this->trouverParSlug($this->portail->catalogue()['expositions'], $exposition);
        foreach ($expo['parcours'] as $p) {
            foreach ($p['slug'] === $parcours ? $p['etapes'] : [] as $e) {
                if ($e['slug'] === $etape) {
                    return $this->render('portail/etape.html.twig', ['index' => [], 'etape' => $e, 'expo' => $expo, 'parcours' => $p]);
                }
            }
        }
        throw new NotFoundHttpException('Étape introuvable (exposition terminée ou étape retirée).');
    }

    /**
     * Index des étapes pour les contrôleurs (titre, exposition, image, présentation de l'interactif) : le bouton
     * « Reprendre », la bulle et la popin d'une étape en ont besoin sans nouvel appel.
     *
     * @return array<string, array{titre: string, parcours: string, exposition: string, expositionId: string, interactifId: string, image: ?string, lancable: bool, synopsis: ?string, description: ?string, images: list<string>}>
     */
    private function index(array $expositions): array
    {
        $index = [];
        foreach ($expositions as $e) {
            foreach ($e['parcours'] as $p) {
                foreach ($p['etapes'] as $etape) {
                    $index[$etape['id']] = [
                        'titre' => $etape['titre'],
                        'parcours' => $p['libelle'],
                        'exposition' => $e['libelle'],
                        'expositionId' => $e['id'],
                        'interactifId' => $etape['interactif']['id'],
                        'image' => $e['image'],
                        'lancable' => $etape['lancable'],
                        'synopsis' => $etape['interactif']['synopsis'],
                        'description' => $etape['interactif']['description'],
                        'images' => $etape['interactif']['images'] ?: array_values(array_filter([$etape['interactif']['image']])),
                    ];
                }
            }
        }

        return $index;
    }
}
