<?php

namespace App\Controller\Api;

use App\Partie\AccesPartie;
use App\Partie\CanalPartie;
use App\Partie\ConfigurationPartie;
use App\Partie\EnregistrementPartie;
use App\Partie\Epreuve\Deroulement;
use App\Partie\LecturePartie;
use App\Partie\Horloge;
use App\Partie\Parties;
use App\Partie\Refus;
use App\Partie\Signaux;
use App\Partie\Vocaux;
use App\Security\PorteeDeSession;
use Psr\Log\LoggerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\HttpFoundation\BinaryFileResponse;
use Symfony\Component\HttpFoundation\File\UploadedFile;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\Routing\Attribute\Route;

/** Messages vocaux entre les joueurs d'une partie (#265) : envoi, lecture, signalement. Règles : {@see Vocaux}. */
class PartieVocalController extends AbstractController
{
    private const ENVOI_RESERVE = 'Seuls les joueurs du groupe peuvent envoyer un message vocal.';

    public function __construct(
        private readonly AccesPartie $acces,
        private readonly Parties $sessions,
        private readonly EnregistrementPartie $enregistrement,
        private readonly CanalPartie $canal,
        private readonly ConfigurationPartie $configurations,
        private readonly Horloge $horloge,
        private readonly Signaux $signaux,
        private readonly Vocaux $vocaux,
        #[Autowire(service: 'monolog.logger.moderation')] private readonly LoggerInterface $moderation,
    ) {
    }

    /**
     * Message vocal (#265) : multipart `fichier` (WebM, Ogg ou MP4, reconnu à son contenu) et `duree` (ms), plus
     * `launchToken` ou `interactif` comme les autres appels. Joueurs d'une partie en cours seulement ; messages
     * désactivables par le jeu et par le musée (voir Vocaux). Publié au groupe : `partie.vocal` → `{ joueur, url,
     * duree }` ; `url` se lit avec le jeton du joueur (GET). → 201 `{ url, duree }`. Erreurs : 401 `NON_IDENTIFIE`,
     * 403 `NON_AUTORISE` (pas joueur, messages désactivés, moins de deux joueurs), 404 `SESSION_INTROUVABLE`, 409
     * `PARTIE_TERMINEE` (partie pas en cours), 400 `VALIDATION` (fichier, type, durée, taille), 429 `TROP_DE_REQUETES`
     * (débit du joueur dans la partie ou du visiteur toutes parties confondues, ou place du serveur épuisée).
     */
    #[Route('/api/session/{sessionId}/vocal', name: 'api_session_vocal', methods: ['POST'], defaults: PorteeDeSession::JEU)]
    public function vocal(string $sessionId, Request $request): JsonResponse
    {
        $nom = $sessionId;
        $sessionId = $this->acces->cle($sessionId, $request); // partie = interactif + nom du groupe (#146)
        $acces = $this->acces->joueur($sessionId, self::ENVOI_RESERVE);
        if ($acces instanceof JsonResponse) {
            return $acces;
        }
        [$session, , $visiteur] = $acces;
        $configuration = $this->configurations->resoudre($session);
        $reglages = Vocaux::reglages($configuration['schema'] ?? null, $configuration['config'] ?? []);
        if (!$reglages['actif']) {
            return Refus::erreur('Les messages vocaux sont désactivés pour ce jeu.', 'NON_AUTORISE', 403);
        }
        if ('playing' !== ($session['status'] ?? null)) {
            return Refus::erreur('La partie n\'est pas en cours.', 'PARTIE_TERMINEE', 409); // avant de lire le fichier
        }
        if (\count($session['players'] ?? []) < 2) {
            return Refus::erreur('Les messages vocaux demandent au moins deux joueurs.', 'NON_AUTORISE', 403);
        }
        $fichier = $request->files->get('fichier');
        if (!$fichier instanceof UploadedFile || !$fichier->isValid()) {
            return Refus::erreur(\sprintf('Message vocal manquant ou trop volumineux (%d octets au plus).', Vocaux::TAILLE_MAX), 'VALIDATION', 400);
        }
        $taille = (int) $fichier->getSize();
        $duree = filter_var($request->request->get('duree'), \FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
        $erreur = Vocaux::controler($taille, false === $duree ? null : $duree, $reglages['duree']);
        if (null !== $erreur) {
            return Refus::erreur($erreur, 'VALIDATION', 400);
        }
        $contenu = (string) file_get_contents($fichier->getPathname());
        $extension = Vocaux::typeDe(substr($contenu, 0, 12));
        if (null === $extension) {
            return Refus::erreur('Format audio non accepté (WebM, Ogg ou MP4).', 'VALIDATION', 400);
        }
        $this->vocaux->purger(); // filet de sécurité : messages oubliés d'autres parties

        // Sous le verrou de la partie : aucun message écrit après sa fin (qui efface les messages)
        return $this->sessions->sousVerrou($sessionId, function () use ($sessionId, $nom, $visiteur, $contenu, $extension, $duree): JsonResponse {
            $session = $this->sessions->get($sessionId);
            $index = null === $session ? null : LecturePartie::indexJoueur($session, $visiteur);
            if (null === $session || null === $index) {
                return Refus::erreur(self::ENVOI_RESERVE, 'NON_AUTORISE', 403);
            }
            if (Deroulement::echue($session, $this->horloge->maintenant())) {
                $this->enregistrement->repondre($sessionId, Deroulement::terminer($session, $this->horloge->maintenant()), []);

                return Refus::erreur('Temps écoulé : la partie est terminée.', 'PARTIE_TERMINEE', 409);
            }
            if ('playing' !== ($session['status'] ?? null)) {
                return Refus::erreur('La partie n\'est pas en cours.', 'PARTIE_TERMINEE', 409);
            }
            if (\count($session['players'] ?? []) < 2) {
                return Refus::erreur('Les messages vocaux demandent au moins deux joueurs.', 'NON_AUTORISE', 403);
            }
            // Débit par joueur dans la partie, et par visiteur toutes parties confondues (plusieurs parties ouvertes)
            if (!$this->signaux->accepter('vocal|'.$visiteur, Vocaux::INTERVALLE)
                || !$this->signaux->accepter('vocal|'.Parties::cle($sessionId).'|'.$visiteur, Vocaux::INTERVALLE)) {
                return Refus::erreur(\sprintf('Messages vocaux trop rapprochés : un toutes les %d secondes au plus.', intdiv(Vocaux::INTERVALLE, 1000)), 'TROP_DE_REQUETES', 429);
            }
            if (!$this->vocaux->placePour(\strlen($contenu))) {
                return Refus::erreur('Trop de messages vocaux en ce moment : réessaie dans un instant.', 'TROP_DE_REQUETES', 429);
            }
            $joueur = (string) $session['players'][$index]['name'];
            $nomFichier = $this->vocaux->enregistrer($sessionId, $contenu, $extension, ['joueur' => $joueur, 'visiteur' => $visiteur, 'duree' => $duree]);
            $url = '/api/session/'.rawurlencode($nom).'/vocal/'.$nomFichier
                .(\is_string($session['interactif'] ?? null) ? '?interactif='.rawurlencode($session['interactif']) : '');
            $this->canal->publier($sessionId, $session, 'partie.vocal', ['joueur' => $joueur, 'url' => $url, 'duree' => $duree], $joueur);

            return new JsonResponse(['url' => $url, 'duree' => $duree], 201);
        });
    }

    /** Lecture d'un message vocal (#265) : joueurs de la partie seulement, jamais mis en cache. */
    #[Route('/api/session/{sessionId}/vocal/{fichier}', name: 'api_session_vocal_lire', methods: ['GET'], defaults: PorteeDeSession::JEU)]
    public function lireVocal(string $sessionId, string $fichier, Request $request): JsonResponse|BinaryFileResponse
    {
        $sessionId = $this->acces->cle($sessionId, $request); // partie = interactif + nom du groupe (#146)
        $refus = $this->accesVocal($sessionId);
        if (null !== $refus) {
            return $refus;
        }
        $chemin = $this->vocaux->chemin($sessionId, $fichier);
        if (null === $chemin) {
            return Refus::erreur('Message vocal introuvable (effacé à la fin de la partie).', 'INTROUVABLE', 404);
        }
        $reponse = new BinaryFileResponse($chemin, 200, ['Content-Type' => Vocaux::TYPES[pathinfo($chemin, \PATHINFO_EXTENSION)]]);
        $reponse->setPrivate();
        $reponse->headers->addCacheControlDirective('no-store');
        $reponse->headers->set('X-Content-Type-Options', 'nosniff');

        return $reponse;
    }

    /**
     * Signaler un message vocal reçu (#265) : journalisé pour l'organisateur (interactif, groupe, émetteur, joueur qui
     * signale) ; le message reste lisible jusqu'à la fin de la partie. Joueurs de la partie seulement. → 202.
     */
    #[Route('/api/session/{sessionId}/vocal/{fichier}/signaler', name: 'api_session_vocal_signaler', methods: ['POST'], defaults: PorteeDeSession::JEU)]
    public function signalerVocal(string $sessionId, string $fichier, Request $request): JsonResponse
    {
        $nom = $sessionId;
        $sessionId = $this->acces->cle($sessionId, $request); // partie = interactif + nom du groupe (#146)
        $refus = $this->accesVocal($sessionId);
        if (null !== $refus) {
            return $refus;
        }
        $meta = $this->vocaux->meta($sessionId, $fichier);
        if (null === $meta) {
            return Refus::erreur('Message vocal introuvable (effacé à la fin de la partie).', 'INTROUVABLE', 404);
        }
        $session = (array) $this->sessions->get($sessionId);
        $this->moderation->warning('Message vocal signalé par un joueur', [
            'interactif' => $session['interactif'] ?? null,
            'groupe' => $nom,
            'fichier' => $fichier,
            'emetteur' => $meta['joueur'] ?? null,
            'emetteurVisiteur' => $meta['visiteur'] ?? null,
            'signalePar' => $this->acces->visiteurId(),
        ]);

        return new JsonResponse(['status' => 'ok'], 202);
    }

    /** Refus d'accès à un message vocal de la partie (non identifié, partie inconnue, pas joueur), ou null. */
    private function accesVocal(string $sessionId): ?JsonResponse
    {
        $acces = $this->acces->joueur($sessionId, 'Seuls les joueurs du groupe peuvent écouter ses messages vocaux.');

        return $acces instanceof JsonResponse ? $acces : null;
    }
}
