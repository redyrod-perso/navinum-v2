<?php

namespace App\Tests\Functional;

use ApiPlatform\Metadata\ApiResource;
use ApiPlatform\Metadata\Operation;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\Routing\Route;
use Symfony\Component\Routing\RouterInterface;
use Symfony\Component\Uid\Uuid;

/**
 * « Fermé par défaut » vérifié sur toutes les routes `/api` (#469), lues dans le routeur : une route ajoutée sans
 * décision de droits fait échouer la CI.
 *
 * - **Contrôleurs maison** : chaque route est appelée sans jeton, puis avec le jeton d'un invité (paramètres inventés,
 *   corps `{}`). Hors des listes ci-dessous, elle doit répondre 401 ou 403 les deux fois.
 * - **API Platform** : chaque opération déclarée (`#[ApiResource]`) doit porter `security: "is_granted('ROLE_ADMIN')"`,
 *   sauf celles de OPERATIONS_OUVERTES (appelée avec un identifiant inventé, une opération répond 404 avant tout
 *   contrôle de droits : la déclaration fait foi).
 *
 * Ouvrir une route : l'ajouter à la liste qui convient, avec la raison de l'ouverture (docs/projet/visiteurs.md,
 * « Sécurité de l'API »). Une entrée qui ne correspond plus à aucune route fait aussi échouer le test.
 */
class ApiFermeeParDefautTest extends WebTestCase
{
    private const DOC = 'documentation et erreurs d\'API Platform, sans donnée';
    private const LANCEMENT = 'jeton de lancement `?nv=` dans l\'adresse : il vaut autorisation (LaunchController)';
    private const CORPS_D_ABORD = 'corps vérifié avant l\'identité (400), jeton visiteur exigé ensuite (401 NON_IDENTIFIE)';
    private const CONNEXION = 'parcours de connexion ou de création de compte : avant tout jeton';
    private const POSTE = 'écran du musée reconnu par son cookie, même origine exigée (403 sinon, #5)';
    private const PARTIE = 'parties multijoueur : jeton visiteur exigé, puis joueur du groupe (ou hôte, leader) vérifié par SessionController ou les contrôleurs Api\\Partie… (InvitationsNominativesTest, SessionScoreTest…)';

    /** Routes maison ouvertes sans jeton : « nom de route MÉTHODE » => raison. */
    private const OUVERTES = [
        'api_doc GET' => self::DOC,
        'api_doc HEAD' => self::DOC,
        'api_entrypoint GET' => self::DOC,
        'api_entrypoint HEAD' => self::DOC,
        'api_genid GET' => self::DOC,
        'api_genid HEAD' => self::DOC,
        'api_jsonld_context GET' => self::DOC,
        'api_jsonld_context HEAD' => self::DOC,
        'api_validation_errors GET' => self::DOC,
        'api_validation_errors HEAD' => self::DOC,
        'api_horloge GET' => 'heure du serveur, horloge commune des parties (#95)',
        'api_interactif_configuration GET' => 'configuration d\'un interactif en mode autonome, sans ses secrets (#182)',
        'api_launch_badge POST' => self::LANCEMENT.' ; dernier lancement d\'un poste du musée exigé (403 POSTE_REQUIS), essais limités (#5)',
        'api_launch_context GET' => self::LANCEMENT,
        'api_launch_events POST' => self::LANCEMENT,
        'api_launch_fin POST' => self::LANCEMENT.' ; ne ferme que la session du joueur de ce lancement, sur son poste (#5)',
        'api_launch_identify POST' => self::LANCEMENT,
        'api_launch_joueur POST' => self::LANCEMENT,
        'api_launch_medaille POST' => self::LANCEMENT.' ; médaille réservée au visiteur rattaché',
        'api_launch_medailles GET' => self::LANCEMENT,
        'api_launch_poste POST' => self::LANCEMENT.' ; ne note que le dernier contact de son poste (#128)',
        'api_portail_avatar_analyse_etat GET' => 'disponibilité de l\'analyse de photo (#405), rien de personnel sans jeton',
        'api_portail_catalogue GET' => 'catalogue public du portail : expositions, parcours, étapes',
        'api_portail_lancer POST' => 'lancer une étape du portail est permis sans compte (lancement anonyme)',
        'api_portail_poste_contact POST' => 'réponse vide ; ne note que le dernier contact du poste reconnu par son cookie (#128)',
        'api_portail_presence GET' => 'nombres « En ce moment » du portail, sans identité (#400)',
        'api_portail_presence_abonnement POST' => 'abonnement aux nombres « En ce moment », débit limité par adresse (#400)',
        'api_poste_session POST' => self::POSTE,
        'api_poste_badge POST' => self::POSTE.' ; essais limités par poste et pour l\'installation',
        'api_poste_pseudo POST' => self::POSTE.' ; premier passage d\'un badge du musée exigé',
        'api_poste_fin POST' => self::POSTE.' ; sans poste : 204, rien à fermer',
        'api_session_create POST' => self::CORPS_D_ABORD,
        'api_session_join POST' => self::CORPS_D_ABORD,
        'api_session_ouverte_join POST' => self::CORPS_D_ABORD, // #498 : partie ouverte, puis compte qui se montre aux autres
        'api_session_partager POST' => self::CORPS_D_ABORD,
        'api_visiteur_deconnexion POST' => 'déconnexion : sans jeton, il n\'y a rien à fermer (204)',
        'api_visiteur_email_verifier POST' => self::CONNEXION.' (lien reçu par e-mail)',
        'api_visiteur_inscription POST' => self::CONNEXION,
        'api_visiteur_invite POST' => self::CONNEXION.' (joueur invité), débit limité par adresse',
        'api_visiteur_mot_de_passe_oublie POST' => self::CONNEXION,
        'api_visiteur_mot_de_passe_reinitialiser POST' => self::CONNEXION.' (lien reçu par e-mail)',
        'api_visiteur_oauth_aller GET' => self::CONNEXION.' (OAuth : lien au navigateur, puis fournisseur)',
        'api_visiteur_oauth_demarrer POST' => self::CONNEXION.' (OAuth)',
        'api_visiteur_oauth_fournisseurs GET' => self::CONNEXION.' (fournisseurs OAuth réglés)',
        'api_visiteur_oauth_retour GET' => self::CONNEXION.' (retour du fournisseur OAuth)',
        'api_visiteur_reprendre POST' => self::CONNEXION.' (secret d\'appareil)',
    ];

    /** Routes maison ouvertes à tout joueur identifié, invité compris (401 sans jeton) : « nom MÉTHODE » => raison. */
    private const JOUEUR = [
        'api_session_inviter POST' => self::PARTIE,
        'api_session_invitation_qr GET' => self::PARTIE,
        'api_invitation_accepter POST' => self::PARTIE,
        'api_invitation_refuser POST' => self::PARTIE,
        'api_session_code_join POST' => self::PARTIE,
        'api_session_reglages POST' => self::PARTIE,
        'api_session_exclure POST' => self::PARTIE,
        'api_session_abonnement POST' => self::PARTIE,
        'api_session_journal POST' => self::PARTIE,
        'api_session_signal POST' => self::PARTIE,
        'api_session_vocal POST' => self::PARTIE,
        'api_session_vocal_lire GET' => self::PARTIE,
        'api_session_vocal_signaler POST' => self::PARTIE,
        'api_session_etat_lire GET' => self::PARTIE,
        'api_session_etat_ecrire PUT' => self::PARTIE,
        'api_session_get GET' => self::PARTIE,
        'api_session_leave POST' => self::PARTIE,
        'api_session_part GET' => self::PARTIE,
        'api_session_start POST' => self::PARTIE,
        'api_session_epreuve POST' => self::PARTIE,
        'api_session_terminer POST' => self::PARTIE,
        'api_session_verifier POST' => self::PARTIE,
        'api_session_indice POST' => self::PARTIE,
        'api_session_passer POST' => self::PARTIE,
        'api_session_commencer POST' => self::PARTIE,
        'api_session_fin POST' => self::PARTIE,
        'api_session_score POST' => self::PARTIE,
        'api_invitations GET' => 'invitations reçues par le joueur lui-même (#426)',
        'api_incidents POST' => 'incidents remontés par la librairie chez le joueur lui-même (#546) ; débit et taille bornés',
        'api_memoire_joueur_ecrire PUT' => 'mémoire du joueur lui-même (#176)',
        'api_memoire_joueur_effacer DELETE' => 'mémoire du joueur lui-même (#176)',
        'api_memoire_joueur_lire GET' => 'mémoire du joueur lui-même (#176)',
        'api_portail_avatar_analyse POST' => 'avatar du joueur lui-même (#405) ; âge et consentement contrôlés ensuite',
        'api_portail_lancer_interactif POST' => 'lancement d\'un interactif pour le joueur lui-même (#173)',
        'api_visiteur_export GET' => 'export RGPD des données du joueur lui-même',
        'api_visiteur_moi GET' => 'le joueur lui-même',
        'api_visiteur_supprimer DELETE' => 'effacement RGPD du joueur lui-même',
        'api_visiteur_profil GET' => 'profil du joueur lui-même',
        'api_visiteur_profil_modifier PATCH' => 'profil du joueur lui-même',
        'api_visiteur_progression GET' => 'progression du joueur lui-même',
        'api_visiteur_medailles GET' => 'médailles du joueur lui-même, et celles qu\'il peut gagner (#603)',
        'api_visiteur_renouveler POST' => 'renouvellement du jeton du joueur lui-même',
    ];

    /** Opérations API Platform sans `ROLE_ADMIN` : « Classe::Opération » => raison. */
    private const OPERATIONS_OUVERTES = [
        'Exposition::GetCollection' => 'catalogue public',
        'Exposition::Get' => 'catalogue public',
        'Interactif::GetCollection' => 'catalogue public',
        'Interactif::Get' => 'catalogue public',
        'Organisateur::GetCollection' => 'catalogue public (musées)',
        'Organisateur::Get' => 'catalogue public (musées)',
    ];

    public function testRoutesMaisonFermeesSaufListes(): void
    {
        $client = static::createClient();
        $client->disableReboot();
        $client->jsonRequest('POST', '/api/visiteur/invite', ['pseudo' => 'Sonde']);
        $jeton = json_decode((string) $client->getResponse()->getContent(), true)['token'] ?? null;
        $this->assertIsString($jeton, 'jeton d\'invité');

        $vues = [];
        $ouvertes = [];
        foreach (static::getContainer()->get(RouterInterface::class)->getRouteCollection() as $nom => $route) {
            if (!str_starts_with($route->getPath(), '/api') || null !== $route->getDefault('_api_resource_class')) {
                continue; // hors API, ou opération API Platform (déclaration vérifiée par l'autre test)
            }
            foreach ($route->getMethods() ?: ['GET'] as $methode) {
                $cle = "$nom $methode";
                $vues[] = $cle;
                if (isset(self::OUVERTES[$cle])) {
                    continue;
                }
                $url = self::url($route);
                foreach (isset(self::JOUEUR[$cle]) ? [null] : [null, $jeton] as $avec) {
                    $client->request($methode, $url, server: ['HTTP_ACCEPT' => 'application/json', 'CONTENT_TYPE' => 'application/json']
                        + (null === $avec ? [] : ['HTTP_AUTHORIZATION' => 'Bearer '.$avec]), content: \in_array($methode, ['GET', 'HEAD', 'DELETE'], true) ? null : '{}');
                    $statut = $client->getResponse()->getStatusCode();
                    if (!\in_array($statut, [401, 403], true)) {
                        $ouvertes[] = \sprintf('%s → %d %s', $cle, $statut, null === $avec ? 'sans jeton' : 'avec un jeton d\'invité');
                    }
                }
            }
        }

        $this->assertSame([], $ouvertes, 'routes /api ouvertes sans décision : fermez-les (401/403) ou ajoutez-les à une liste, avec leur raison');
        $this->assertSame([], array_values(array_diff(array_keys(self::OUVERTES + self::JOUEUR), $vues)), 'entrées des listes sans route : à retirer');
    }

    public function testOperationsApiPlatformReserveesALAdmin(): void
    {
        $classes = [];
        foreach (static::getContainer()->get(RouterInterface::class)->getRouteCollection() as $route) {
            if (\is_string($classe = $route->getDefault('_api_resource_class')) && str_starts_with($classe, 'App\\')) {
                $classes[$classe] = true;
            }
        }
        $this->assertNotSame([], $classes);

        $vues = [];
        $ouvertes = [];
        foreach (array_keys($classes) as $classe) {
            foreach ((new \ReflectionClass($classe))->getAttributes(ApiResource::class) as $attribut) {
                $operations = $attribut->newInstance()->getOperations();
                if (null === $operations) { // sans liste, API Platform ouvre toutes les opérations
                    $ouvertes[] = (new \ReflectionClass($classe))->getShortName().' : `operations:` à déclarer, chacune avec ses droits';
                    continue;
                }
                foreach ($operations as $operation) {
                    /** @var Operation $operation */
                    $cle = (new \ReflectionClass($classe))->getShortName().'::'.(new \ReflectionClass($operation))->getShortName();
                    $vues[] = $cle;
                    if (!isset(self::OPERATIONS_OUVERTES[$cle]) && "is_granted('ROLE_ADMIN')" !== $operation->getSecurity()) {
                        $ouvertes[] = $cle.' : '.($operation->getSecurity() ?? 'aucune règle');
                    }
                }
            }
        }

        $this->assertSame([], $ouvertes, 'opérations API Platform sans ROLE_ADMIN : ajoutez la règle, ou ouvrez-les dans OPERATIONS_OUVERTES avec leur raison');
        $this->assertSame([], array_values(array_diff(array_keys(self::OPERATIONS_OUVERTES), $vues)), 'entrées sans opération : à retirer');
    }

    /** Adresse de la route, paramètres inventés (UUID quand l'exigence ou le nom l'indique). */
    private static function url(Route $route): string
    {
        return (string) preg_replace_callback('/\{(\w+)\}/', static function (array $m) use ($route): string {
            $exigence = (string) $route->getRequirement($m[1]);

            return str_contains($exigence, '0-9a-f') || 'id' === $m[1] ? Uuid::v7()->toRfc4122() : 'inconnu'.random_int(1000, 9999);
        }, $route->getPath());
    }
}
