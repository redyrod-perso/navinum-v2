<?php

namespace App\Tests\Functional;

use App\Entity\Exposition;
use App\Entity\Poste;
use App\Entity\Rfid;
use App\Entity\Visiteur;
use App\Entity\VisiteurAppareil;
use App\Service\Badges;
use App\Service\VisiteurToken;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\Routing\RouterInterface;
use Symfony\Component\Uid\Uuid;

/**
 * Une session de jeu (badge, #5) n'ouvre que les routes `/api` de cette liste, marquées `PorteeDeSession::JEU`. Toutes les
 * routes sont lues dans le routeur : une route ajoutée sans marque lui répond 403 `NON_AUTORISE`.
 *
 * Ouvrir une route à une session de jeu : la marquer et l'ajouter ici, seulement si elle sert à jouer ou à voir sa
 * progression, sans rien lire ni changer du compte et sans montrer d'autres visiteurs.
 */
final class PorteeDeSessionTest extends WebTestCase
{
    private const JEU = [
        // Écran du musée, lancement et jeu
        'api_poste_session', 'api_poste_badge', 'api_poste_pseudo', 'api_poste_fin',
        'api_launch_context', 'api_launch_identify', 'api_launch_joueur', 'api_launch_poste', 'api_launch_badge', 'api_launch_fin',
        'api_launch_events', 'api_launch_medailles', 'api_launch_medaille',
        'api_horloge', 'api_incidents', 'api_interactif_configuration',
        'api_memoire_joueur_lire', 'api_memoire_joueur_ecrire', 'api_memoire_joueur_effacer',
        // Portail : catalogue, lancement, nombres sans identité, progression
        'api_portail_catalogue', 'api_portail_lancer', 'api_portail_lancer_interactif', 'api_portail_poste_contact',
        'api_portail_presence', 'api_portail_presence_abonnement', 'api_visiteur_progression', 'api_visiteur_medailles',
        // Le joueur lui-même : pseudo et avatar, prolonger ou fermer sa session
        'api_visiteur_moi', 'api_visiteur_renouveler', 'api_visiteur_deconnexion',
        // Partie en cours
        'api_session_create', 'api_session_join', 'api_session_code_join', 'api_session_reglages', 'api_session_exclure',
        'api_session_abonnement', 'api_session_journal', 'api_session_signal', 'api_session_vocal', 'api_session_vocal_lire',
        'api_session_vocal_signaler', 'api_session_etat_lire', 'api_session_etat_ecrire', 'api_session_get', 'api_session_leave',
        'api_session_invitation_qr', 'api_session_part', 'api_session_start', 'api_session_epreuve', 'api_session_terminer', 'api_session_verifier',
        'api_session_indice', 'api_session_passer', 'api_session_commencer', 'api_session_fin', 'api_session_score',
    ];

    /** Paramètres des routes d'API Platform qui n'acceptent que certaines valeurs. */
    private const PARAMETRES = ['_format' => 'jsonld', 'index' => 'index', 'shortName' => 'Entrypoint', 'status' => '404'];

    public function testRoutesDUneSessionDeJeu(): void
    {
        $client = static::createClient();
        $client->disableReboot();
        $jeton = $this->sessionParBadge();
        $entetes = ['HTTP_ACCEPT' => 'application/json', 'CONTENT_TYPE' => 'application/json', 'HTTP_AUTHORIZATION' => 'Bearer '.$jeton];

        $ouvertes = [];
        foreach (static::getContainer()->get(RouterInterface::class)->getRouteCollection() as $nom => $route) {
            if (!str_starts_with($route->getPath(), '/api')) {
                continue;
            }
            // Fermer la session en cours de route la rendrait invalide : les autres routes répondraient comme sans jeton
            if ('api_visiteur_deconnexion' === $nom) {
                $ouvertes[] = $nom;
                continue;
            }
            $url = (string) preg_replace_callback('/\{(\w+)\}/', static function (array $m) use ($route): string {
                $exigence = (string) $route->getRequirement($m[1]);

                return match (true) {
                    str_contains($exigence, '{48}') => str_repeat('0', 48),
                    str_contains($exigence, '0-9a-f') || \in_array($m[1], ['id', 'interactif'], true) => Uuid::v7()->toRfc4122(),
                    default => self::PARAMETRES[$m[1]] ?? 'inconnu',
                };
            }, $route->getPath());
            foreach ($route->getMethods() ?: ['GET'] as $methode) {
                $client->request($methode, $url, server: $entetes, content: \in_array($methode, ['GET', 'HEAD', 'DELETE'], true) ? null : '{}');
                $corps = json_decode((string) $client->getResponse()->getContent(), true);
                $refusee = 403 === $client->getResponse()->getStatusCode() && ('HEAD' === $methode || str_starts_with((string) ($corps['error'] ?? ''), 'Avec un badge'));
                if (!$refusee) {
                    $ouvertes[] = $nom;
                }
            }
        }
        $this->assertSame([], array_values(array_unique(array_diff($ouvertes, self::JEU))), 'routes ouvertes à une session de jeu sans décision');
        $this->assertSame([], array_values(array_diff(self::JEU, $ouvertes)), 'routes de la liste fermées, ou disparues');

        // Toujours valable à la fin : les refus viennent bien de sa portée
        $client->request('GET', '/api/visiteur/moi', server: $entetes);
        $this->assertResponseIsSuccessful();
    }

    private function sessionParBadge(): string
    {
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $jetons = static::getContainer()->get(VisiteurToken::class);
        $badges = static::getContainer()->get(Badges::class);
        $em->getConnection()->executeStatement("DELETE FROM exposition WHERE libelle = 'Expo portée'"); // et son poste
        $expo = (new Exposition())->setLibelle('Expo portée')->setStartAt(new \DateTime('-2 months'))->setEndAt(new \DateTime('-1 month'));
        $poste = (new Poste())->setNom('Écran portée')->setExposition($expo);
        $visiteur = (new Visiteur())->setPseudoSon('Zoé')->setType('compte');
        $badge = (new Rfid())->setEmpreinte($badges->empreinte(bin2hex(random_bytes(8))));
        array_map($em->persist(...), [$expo, $poste, $visiteur, $badge]);
        $badges->rattacher($visiteur, $badge);
        [$appareil] = $jetons->creerAppareil($visiteur);
        $appareil->setPortee(VisiteurAppareil::PORTEE_JEU)->installer($poste, new \DateTimeImmutable());
        $em->flush();
        $jeton = $jetons->issue($appareil)['token'];
        $em->flush();

        return $jeton;
    }
}
