<?php

namespace App\Controller\Api;

use App\Partie\AccesPartie;
use App\Partie\Bots;
use App\Partie\CanalPartie;
use App\Partie\EnregistrementPartie;
use App\Partie\Horloge;
use App\Partie\JournalSignaux;
use App\Partie\LecturePartie;
use App\Partie\Parties;
use App\Partie\Refus;
use App\Partie\Signaux;
use App\Security\PorteeDeSession;
use App\TempsReel\JournalNavigateur;
use App\TempsReel\JournalTempsReel;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\RateLimiter\RateLimiterFactory;
use Symfony\Component\Routing\Attribute\Route;

/**
 * Temps réel d'une partie, pour ses joueurs : autorisation de suivre son canal (#95), journal du navigateur (#425).
 *
 * Signaux éphémères (#255) : `POST /api/session/{id}/signal` publie au groupe un message court d'un joueur (`partie.signal`
 * → `{ joueur, type, donnees }`), sans rien écrire en base ; débit borné par `Signaux`.
 * État partagé (#256) : `GET`/`PUT /api/session/{id}/etat` → `{ etat, version }`, petit JSON libre commun au groupe
 * (ETAT_PARTAGE_MAX octets), écrit avec la version lue (409 `CONFLIT` si elle a changé), publié au groupe
 * (`partie.etat-partage`), gardé dans la partie (effacé avec elle, vide dans un nouveau lobby), hors de `partie.etat`.
 */
class PartieTempsReelController extends AbstractController
{
    /** Taille maximale de l'état partagé d'une partie (#256), en octets de JSON. */
    public const ETAT_PARTAGE_MAX = 16384;

    public function __construct(
        private readonly AccesPartie $acces,
        private readonly Parties $sessions,
        private readonly EnregistrementPartie $enregistrement,
        private readonly CanalPartie $canal,
        private readonly Horloge $horloge,
        private readonly Signaux $signaux,
        private readonly JournalSignaux $journalSignaux,
        private readonly JournalTempsReel $journal,
        #[Autowire(service: 'limiter.journal_navigateur')] private readonly RateLimiterFactory $journalLimiter,
    ) {
    }

    #[Route('/api/session/{sessionId}/abonnement', name: 'api_session_abonnement', methods: ['POST'], defaults: PorteeDeSession::JEU)]
    public function abonnementSession(string $sessionId, Request $request): JsonResponse
    {
        $sessionId = $this->acces->cle($sessionId, $request); // partie = interactif + nom du groupe (#146)
        $acces = $this->acces->joueur($sessionId);
        if ($acces instanceof JsonResponse) {
            return $acces;
        }
        [$session, $index] = $acces;

        return new JsonResponse(['mercure' => $this->canal->abonnement($sessionId, (string) $session['players'][$index]['name'])]);
    }

    /**
     * Journal du navigateur (#425) : lot d'événements temps réel notés par la librairie (connexions au hub, relectures,
     * page cachée ou revenue, repères du jeu), écrits dans le canal `temps_reel` avec le code de la partie, le pseudo
     * du joueur (déduit de son jeton visiteur, jamais du corps) et l'identifiant de connexion (`X-Navinum-Connexion`).
     * Joueurs de la partie seulement ; forme et limites : {@see JournalNavigateur}. Débit : `journal_navigateur` par
     * visiteur (429 `TROP_DE_REQUETES`). Rien n'est gardé en base. → 202 `{ recus }`.
     */
    #[Route('/api/session/{sessionId}/journal', name: 'api_session_journal', methods: ['POST'], defaults: PorteeDeSession::JEU)]
    public function journalNavigateur(string $sessionId, Request $request): JsonResponse
    {
        $contenu = $request->getContent();
        if (\strlen($contenu) > JournalNavigateur::TAILLE_CORPS) {
            return Refus::erreur(\sprintf('Journal trop volumineux (%d octets au plus).', JournalNavigateur::TAILLE_CORPS), 'VALIDATION', 400);
        }
        $sessionId = $this->acces->cle($sessionId, $request); // partie = interactif + nom du groupe (#146)
        $visiteur = $this->acces->visiteurId();
        if (null === $visiteur) {
            return Refus::nonIdentifie();
        }
        if (!$this->journalLimiter->create($visiteur)->consume()->isAccepted()) {
            return Refus::erreur('Journal envoyé trop souvent : réessaie dans une minute.', 'TROP_DE_REQUETES', 429);
        }
        $evenements = JournalNavigateur::evenements(json_decode($contenu, true), $this->horloge->maintenant());
        if (\is_string($evenements)) {
            return Refus::erreur($evenements, 'VALIDATION', 400);
        }
        $acces = $this->acces->joueur($sessionId);
        if ($acces instanceof JsonResponse) {
            return $acces;
        }
        [$session, $index] = $acces;
        $commun = [
            'cle' => Parties::cle($sessionId),
            'partie' => \is_string($session['code'] ?? null) ? $session['code'] : null,
            'emetteur' => LecturePartie::nomDuJoueur($session, $index),
        ];
        foreach ($evenements as $evenement) {
            $this->journal->noter('navigateur.'.$evenement['evenement'], $commun + $evenement);
        }

        return new JsonResponse(['recus' => \count($evenements)], 202);
    }

    /**
     * Signal éphémère (#255) : `{ type, donnees }` publié tel quel aux joueurs du groupe (`partie.signal` →
     * `{ joueur, type, donnees }`, joueur = son libellé), jamais gardé (ni en base, ni dans l'état de la partie). Pour
     * les positions des joueurs d'un jeu en temps réel, des signaux prédéfinis, des réactions. Joueurs de la partie
     * seulement ; `type` court (Signaux::MOTIF_TYPE), `donnees` ≤ Signaux::TAILLE_MAX octets en JSON. Au-delà du débit
     * permis (`session.signaux.intervalle`) : 429 `TROP_DE_REQUETES`, le signal est ignoré. Journal : un bilan par
     * minute ({@see JournalSignaux}, #609). → 202.
     */
    #[Route('/api/session/{sessionId}/signal', name: 'api_session_signal', methods: ['POST'], defaults: PorteeDeSession::JEU)]
    public function signal(string $sessionId, Request $request): JsonResponse
    {
        $contenu = $request->getContent();
        if (\strlen($contenu) > 4 * Signaux::TAILLE_MAX) {
            return Refus::erreur(\sprintf('Signal trop volumineux (%d octets au plus).', Signaux::TAILLE_MAX), 'VALIDATION', 400);
        }
        $sessionId = $this->acces->cle($sessionId, $request); // partie = interactif + nom du groupe (#146)
        $visiteur = $this->acces->visiteurId();
        if (null === $visiteur) {
            return Refus::nonIdentifie();
        }
        $corps = json_decode($contenu, false); // objets JSON gardés tels quels (`{}` reste un objet)
        $type = $corps instanceof \stdClass ? ($corps->type ?? null) : null;
        if (!\is_string($type) || !preg_match(Signaux::MOTIF_TYPE, $type)) {
            return Refus::erreur('Type de signal invalide (lettres minuscules, chiffres, « . », « _ », « - », 32 caractères au plus).', 'VALIDATION', 400);
        }
        $donnees = $corps->donnees ?? null;
        $encodees = json_encode($donnees, \JSON_UNESCAPED_UNICODE | \JSON_UNESCAPED_SLASHES);
        if (false === $encodees || \strlen($encodees) > Signaux::TAILLE_MAX) {
            return Refus::erreur(\sprintf('Signal trop volumineux (%d octets au plus).', Signaux::TAILLE_MAX), 'VALIDATION', 400);
        }
        $acces = $this->acces->joueur($sessionId, 'Seuls les joueurs du groupe peuvent envoyer des signaux.');
        if ($acces instanceof JsonResponse) {
            return $acces;
        }
        [$session, $index] = $acces;
        // Au nom d'un bot (#332) : seul l'appareil qui le pilote ; son débit se compte à part de celui du joueur
        $bot = null;
        if (property_exists($corps, 'bot')) {
            $bot = Bots::index($session, $corps->bot);
            if (null === $bot || !Bots::pilote($session, $bot, $visiteur)) {
                return Refus::bot();
            }
        }
        $emetteur = null === $bot ? $visiteur : JournalSignaux::bot((string) $session['bots'][$bot]['id']);
        $joueurSignal = (string) (null === $bot ? $session['players'][$index]['name'] : $session['bots'][$bot]['name']);
        $partie = Parties::cle($sessionId);
        $intervalle = $this->signaux->intervalle($session['signaux']['intervalle'] ?? null);
        if (!$this->journalSignaux->accepter($partie, $session, $emetteur, $joueurSignal, $intervalle, $type)) {
            return Refus::erreur(\sprintf('Signaux trop rapprochés : un toutes les %d ms au plus.', $intervalle), 'TROP_DE_REQUETES', 429);
        }
        $this->canal->publier($sessionId, $session, 'partie.signal', [
            'joueur' => $joueurSignal,
            'type' => $type,
            'donnees' => $donnees,
        ] + (null === $bot ? [] : ['bot' => (string) $session['bots'][$bot]['id']]), $joueurSignal, fn (array $ligne): bool => $this->journalSignaux->aNoter($partie, $emetteur, $ligne));

        return new JsonResponse(['status' => 'ok'], 202);
    }

    /**
     * État partagé de la partie (#256) : `{ etat, version }` (`etat` null et `version` 0 tant que personne n'a écrit).
     * Joueurs de la partie seulement. À relire à chaque (re)connexion.
     */
    #[Route('/api/session/{sessionId}/etat', name: 'api_session_etat_lire', methods: ['GET'], defaults: PorteeDeSession::JEU)]
    public function lireEtat(string $sessionId, Request $request): JsonResponse
    {
        $sessionId = $this->acces->cle($sessionId, $request); // partie = interactif + nom du groupe (#146)
        $acces = $this->acces->joueur($sessionId);

        return $acces instanceof JsonResponse ? $acces : new JsonResponse(self::etatPartage($acces[0]));
    }

    /**
     * Écrit l'état partagé (#256) : corps `{ etat, version }`, `version` = celle lue (obligatoire). Si l'état a changé
     * entre-temps : 409 `CONFLIT` (le client relit, puis réécrit). `etat` : JSON quelconque, ETAT_PARTAGE_MAX octets au
     * plus. Lobby ou partie en cours ; refusé une fois la partie terminée (`PARTIE_TERMINEE`). → `{ etat, version }`
     * (version + 1), publié au groupe (`partie.etat-partage` → `{ etat, version, joueur }`). Ne compte ni pour le score
     * ni pour la victoire.
     */
    #[Route('/api/session/{sessionId}/etat', name: 'api_session_etat_ecrire', methods: ['PUT'], defaults: PorteeDeSession::JEU)]
    public function ecrireEtat(string $sessionId, Request $request): JsonResponse
    {
        $contenu = $request->getContent();
        if (\strlen($contenu) > 2 * self::ETAT_PARTAGE_MAX) {
            return Refus::erreur(\sprintf('État partagé trop volumineux (%d octets au plus).', self::ETAT_PARTAGE_MAX), 'VALIDATION', 400);
        }
        $sessionId = $this->acces->cle($sessionId, $request); // partie = interactif + nom du groupe (#146)
        if (null === $this->acces->visiteurId()) {
            return Refus::nonIdentifie();
        }
        $corps = json_decode($contenu, false); // objets JSON gardés tels quels (`{}` reste un objet)
        if (!$corps instanceof \stdClass || !property_exists($corps, 'etat')) {
            return Refus::erreur('Corps attendu : { etat, version }.', 'VALIDATION', 400);
        }
        $version = $corps->version ?? null;
        if (!\is_int($version) || $version < 0) {
            return Refus::erreur('La version lue de l\'état est obligatoire (entier, 0 pour un état encore vide).', 'VALIDATION', 400);
        }
        $etat = $corps->etat;
        $encode = json_encode($etat, \JSON_UNESCAPED_UNICODE | \JSON_UNESCAPED_SLASHES);
        if (false === $encode || \strlen($encode) > self::ETAT_PARTAGE_MAX) {
            return Refus::erreur(\sprintf('État partagé trop volumineux (%d octets au plus).', self::ETAT_PARTAGE_MAX), 'VALIDATION', 400);
        }

        return $this->sessions->sousVerrou($sessionId, function () use ($sessionId, $version, $encode): JsonResponse {
            $acces = $this->acces->joueur($sessionId);
            if ($acces instanceof JsonResponse) {
                return $acces;
            }
            [$session, $index] = $acces;
            if (!\in_array($session['status'] ?? null, ['lobby', 'playing'], true)) {
                return Refus::erreur('La partie est terminée.', 'PARTIE_TERMINEE', 409);
            }
            if ($version !== self::etatPartage($session)['version']) {
                return Refus::erreur('L\'état partagé a changé depuis ta lecture : relis-le, puis réessaie.', 'CONFLIT', 409);
            }
            // Gardé encodé : un objet vide reste un objet, une liste reste une liste
            $session['etatPartage'] = ['json' => $encode, 'version' => $version + 1];
            $this->enregistrement->enregistrer($sessionId, $session);
            $etat = self::etatPartage($session);
            $this->canal->publier($sessionId, $session, 'partie.etat-partage', $etat + ['joueur' => (string) $session['players'][$index]['name']], (string) $session['players'][$index]['name']);

            return new JsonResponse($etat);
        });
    }

    /** @return array{etat: mixed, version: int} */
    private static function etatPartage(array $session): array
    {
        $partage = $session['etatPartage'] ?? null;
        if (!\is_array($partage) || !\is_string($partage['json'] ?? null)) {
            return ['etat' => null, 'version' => 0];
        }

        return ['etat' => json_decode($partage['json'], false), 'version' => (int) ($partage['version'] ?? 0)];
    }
}
