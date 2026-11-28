<?php

namespace App\Controller;

use App\Entity\PageLegale;
use App\Portail\Portail;
use Doctrine\ORM\EntityManagerInterface;
use App\Portail\Retour;
use App\Service\ProfilVisiteur;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;
use Symfony\Component\Routing\Attribute\Route;

/**
 * Portail visiteur (#88) : la carte des expositions (« / ») et la carte d'une exposition avec le chemin de ses
 * étapes. Rendu par Navinum (Twig) ; ce qui dépend du joueur (progression, reprendre, lancement) est complété dans
 * le navigateur par les contrôleurs Stimulus, via @navinum/api : le joueur est connu de l'appareil, pas du serveur.
 */
final class AccueilController extends AbstractController
{
    /** Largeur de la carte (px) : les positions sont calculées dans ce repère et mises à l'échelle en CSS. */
    private const LARGEUR = 400;
    /** Hauteur de la première étape sur le chemin (px), sous le nom du premier parcours. */
    private const HAUT = 80;
    /** Écart vertical entre deux étapes (px) : de quoi placer le titre de l'étape et le nom du parcours suivant. */
    private const PAS = 150;

    public function __construct(private readonly Portail $portail)
    {
    }

    #[Route('/', name: 'portail_accueil', methods: ['GET'])]
    public function accueil(): Response
    {
        $expositions = $this->portail->catalogue()['expositions'];
        // Îles en zigzag sur la carte
        foreach ($expositions as $i => &$expo) {
            $expo['x'] = 0 === $i % 2 ? 24 : 214;
            $expo['y'] = 140 + $i * 190;
            $expo['nbEtapes'] = array_sum(array_map(static fn ($p) => \count($p['etapes']), $expo['parcours']));
            $expo['etapeIds'] = array_merge(...array_map(static fn ($p) => array_column($p['etapes'], 'id'), $expo['parcours']) ?: [[]]);
        }
        unset($expo);

        return $this->render('portail/accueil.html.twig', [
            'expositions' => $expositions,
            'hauteur' => max(560, 140 + \count($expositions) * 190 + 60),
            'trace' => implode(' ', array_map(static fn ($e) => ($e['x'] + 81).','.($e['y'] + 70), $expositions)),
            'index' => $this->index($expositions),
        ]);
    }

    #[Route('/expositions/{id}', name: 'portail_exposition', requirements: ['id' => '[0-9a-f-]{36}'], methods: ['GET'])]
    public function exposition(string $id): Response
    {
        $expositions = $this->portail->catalogue()['expositions'];
        $expo = current(array_filter($expositions, static fn ($e) => $e['id'] === $id)) ?: throw new NotFoundHttpException('Exposition introuvable.');

        // Chemin des étapes : positions en lacets, un libellé au début de chaque parcours
        $points = [];
        $libelles = [];
        $colonnes = [70, 200, 320, 200];
        $n = 0;
        foreach ($expo['parcours'] as &$parcours) {
            $libelles[] = ['texte' => $parcours['libelle'], 'y' => self::HAUT + $n * self::PAS - 62];
            foreach ($parcours['etapes'] as &$etape) {
                $etape['x'] = $colonnes[$n % 4];
                $etape['y'] = self::HAUT + $n * self::PAS;
                $etape['parcours'] = $parcours['libelle'];
                $points[] = $etape['x'].','.$etape['y'];
                ++$n;
            }
            unset($etape);
        }
        unset($parcours);

        return $this->render('portail/exposition.html.twig', [
            'expo' => $expo,
            'hauteur' => self::HAUT + $n * self::PAS + 140,
            'trace' => implode(' ', array_merge(['20,'.(self::HAUT - 50)], $points)),
            'libelles' => $libelles,
            'index' => $this->index($expositions),
            'largeur' => self::LARGEUR,
        ]);
    }

    /**
     * Écran de connexion du portail (#89) : invité, compte, fournisseurs OAuth. Les interactifs ouverts sans joueur y
     * envoient le visiteur (`?retour=` : la page où revenir, sur le même site uniquement, vérifié dans le navigateur).
     */
    #[Route('/connexion', name: 'portail_connexion', methods: ['GET'])]
    public function connexion(): Response
    {
        return $this->render('portail/connexion.html.twig', ['index' => []]);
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
        return $this->render('portail/profil.html.twig', ['index' => [], 'avatars' => ProfilVisiteur::AVATARS]);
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
     * Adresse permanente d'une étape (#94), celle des QR codes : crée le lancement au moment du scan (rattaché au
     * joueur connecté) puis ouvre l'interactif. Sans joueur, l'interactif proposera lui-même la connexion.
     */
    #[Route('/etapes/{id}', name: 'portail_etape', requirements: ['id' => '[0-9a-f-]{36}'], methods: ['GET'])]
    public function etape(string $id): Response
    {
        foreach ($this->portail->catalogue()['expositions'] as $expo) {
            foreach ($expo['parcours'] as $parcours) {
                foreach ($parcours['etapes'] as $etape) {
                    if ($etape['id'] === $id) {
                        return $this->render('portail/etape.html.twig', ['index' => [], 'etape' => $etape, 'expo' => $expo, 'parcours' => $parcours]);
                    }
                }
            }
        }
        throw new NotFoundHttpException('Étape introuvable (exposition terminée ou étape retirée).');
    }

    /**
     * Index des étapes pour les contrôleurs (titre, exposition, image) : le bouton « Reprendre » et la fiche d'une
     * étape en ont besoin sans nouvel appel.
     *
     * @return array<string, array{titre: string, parcours: string, exposition: string, expositionId: string, image: ?string, lancable: bool}>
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
                        'image' => $e['image'],
                        'lancable' => $etape['lancable'],
                    ];
                }
            }
        }

        return $index;
    }
}
