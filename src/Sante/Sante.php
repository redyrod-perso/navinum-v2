<?php

namespace App\Sante;

use App\Entity\Interactif;
use App\Entity\WebhookEnvoi;
use App\Service\RessourcesLourdes;
use Doctrine\ORM\EntityManagerInterface;
use Psr\Cache\CacheItemPoolInterface;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\Mailer\Messenger\SendEmailMessage;
use Symfony\Component\Messenger\Envelope;
use Symfony\Component\Messenger\MessageBusInterface;
use Symfony\Component\Messenger\Stamp\ErrorDetailsStamp;
use Symfony\Component\Messenger\Stamp\RedeliveryStamp;
use Symfony\Component\Messenger\Stamp\TransportMessageIdStamp;
use Symfony\Component\Messenger\Transport\Receiver\ListableReceiverInterface;
use Symfony\Component\Messenger\Transport\Receiver\MessageCountAwareInterface;
use Symfony\Component\Messenger\Transport\TransportInterface;
use Symfony\Component\Mime\Address;
use Symfony\Component\Mime\Email;
use Symfony\Contracts\HttpClient\HttpClientInterface;
use App\Message\EnvoyerWebhook;

/**
 * Santé de la plateforme (#86) : base de données, worker Messenger, hub temps réel, files d'envoi, webhooks et
 * e-mails en échec, espace disque des médias, réglages de production (#474). Chaque contrôle rend un état `ok`, `alerte` ou `erreur` et un texte.
 *
 * Les messages en échec (file `failed` de Messenger) se réessaient ou se suppriment depuis l'admin.
 */
final class Sante
{
    public const OK = 'ok';
    public const ALERTE = 'alerte';
    public const ERREUR = 'erreur';
    /** Au-delà, le worker est considéré comme arrêté (il signale sa présence toutes les 30 s). */
    public const WORKER_MUET = 120;

    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly CacheItemPoolInterface $cacheApp,
        private readonly HttpClientInterface $http,
        private readonly MessageBusInterface $bus,
        #[Autowire(service: 'messenger.transport.async')] private readonly TransportInterface $async,
        #[Autowire(service: 'messenger.transport.failed')] private readonly TransportInterface $echecs,
        #[Autowire('%env(MERCURE_URL)%')] private readonly string $hub,
        #[Autowire('%app.medias_dir%')] private readonly string $medias,
        private readonly ReglagesProduction $reglages,
        private readonly RessourcesLourdes $ressources,
    ) {
    }

    /** @return list<array{nom: string, etat: string, texte: string}> */
    public function controles(): array
    {
        return [
            $this->base(),
            $this->worker(),
            $this->tempsReel(),
            $this->tempsReelDuWorker(),
            $this->fileAttente(),
            $this->fileEchecs(),
            $this->webhooks(),
            $this->disque(),
            $this->reglagesProduction(),
            $this->ressourcesLourdes(),
        ];
    }

    /** Pire état des contrôles (pour une alerte du tableau de bord). */
    public function etatGlobal(?array $controles = null): string
    {
        $etats = array_column($controles ?? $this->controles(), 'etat');

        return \in_array(self::ERREUR, $etats, true) ? self::ERREUR : (\in_array(self::ALERTE, $etats, true) ? self::ALERTE : self::OK);
    }

    /**
     * Alertes du tableau de bord : contrôles rapides seulement (aucun appel réseau).
     *
     * @return list<string>
     */
    public function alertes(): array
    {
        $alertes = [];
        if (($n = $this->nombreEchecs()) > 0) {
            $alertes[] = \sprintf('%d envoi(s) en échec (e-mails ou webhooks).', $n);
        }
        if (self::ERREUR === $this->worker()['etat']) {
            $alertes[] = 'Le worker ne répond plus : les e-mails et webhooks ne partent plus.';
        } elseif (self::ERREUR === $this->tempsReelDuWorker()['etat']) {
            $alertes[] = 'Le worker ne joint pas le temps réel : présence, parties abandonnées et rendez-vous ne sont plus suivis.';
        }

        return $alertes;
    }

    public function nombreEchecs(): int
    {
        return $this->echecs instanceof MessageCountAwareInterface ? $this->echecs->getMessageCount() : 0;
    }

    /**
     * Messages en échec, les plus récents d'abord.
     *
     * @return list<array{id: string, quoi: string, erreur: ?string, date: ?\DateTimeInterface, tentatives: int}>
     */
    public function echecs(int $limite = 50): array
    {
        if (!$this->echecs instanceof ListableReceiverInterface) {
            return [];
        }
        $liste = [];
        foreach ($this->echecs->all($limite) as $enveloppe) {
            $id = $enveloppe->last(TransportMessageIdStamp::class)?->getId();
            if (null === $id) {
                continue;
            }
            $erreur = $enveloppe->last(ErrorDetailsStamp::class);
            $redelivery = $enveloppe->last(RedeliveryStamp::class);
            $liste[] = [
                'id' => (string) $id,
                'quoi' => $this->decrire($enveloppe),
                'erreur' => null !== $erreur ? mb_substr($erreur->getExceptionMessage(), 0, 300) : null,
                'date' => $redelivery?->getRedeliveredAt(),
                'tentatives' => \count($enveloppe->all(RedeliveryStamp::class)),
            ];
        }

        return array_reverse($liste);
    }

    /** Renvoie le message dans la file d'envoi (nouveaux essais) et le retire des échecs. */
    public function reessayer(string $id): bool
    {
        $enveloppe = $this->trouver($id);
        if (null === $enveloppe) {
            return false;
        }
        $this->bus->dispatch($enveloppe->getMessage());
        $this->echecs->reject($enveloppe);

        return true;
    }

    public function supprimer(string $id): bool
    {
        $enveloppe = $this->trouver($id);
        if (null === $enveloppe) {
            return false;
        }
        $this->echecs->reject($enveloppe);

        return true;
    }

    private function trouver(string $id): ?Envelope
    {
        return $this->echecs instanceof ListableReceiverInterface ? $this->echecs->find($id) : null;
    }

    private function decrire(Envelope $enveloppe): string
    {
        $message = $enveloppe->getMessage();
        if ($message instanceof SendEmailMessage) {
            $email = $message->getMessage();
            if ($email instanceof Email) {
                $a = implode(', ', array_map(static fn (Address $x) => $x->getAddress(), $email->getTo()));

                return \sprintf('E-mail « %s » à %s', (string) $email->getSubject(), $a);
            }

            return 'E-mail';
        }
        if ($message instanceof EnvoyerWebhook) {
            $envoi = $this->em->find(WebhookEnvoi::class, $message->envoiId);

            return null !== $envoi
                ? \sprintf('Webhook « %s » vers %s', $envoi->getEvenement(), (string) parse_url($envoi->getWebhook()->getUrl(), \PHP_URL_HOST))
                : 'Webhook (envoi supprimé)';
        }

        return (new \ReflectionClass($message))->getShortName();
    }

    /** @return array{nom: string, etat: string, texte: string} */
    private function base(): array
    {
        try {
            $this->em->getConnection()->executeQuery('SELECT 1')->fetchOne();

            return ['nom' => 'Base de données', 'etat' => self::OK, 'texte' => 'Répond.'];
        } catch (\Throwable $e) {
            return ['nom' => 'Base de données', 'etat' => self::ERREUR, 'texte' => 'Injoignable : '.mb_substr($e->getMessage(), 0, 150)];
        }
    }

    /** @return array{nom: string, etat: string, texte: string} */
    private function worker(): array
    {
        $vu = $this->cacheApp->getItem(SignalWorker::CLE)->get();
        if (!\is_int($vu)) {
            return ['nom' => 'Worker (e-mails, webhooks)', 'etat' => self::ALERTE, 'texte' => 'Aucun signal depuis le dernier vidage du cache : vérifier que le conteneur worker tourne.'];
        }
        $age = time() - $vu;

        return $age <= self::WORKER_MUET
            ? ['nom' => 'Worker (e-mails, webhooks)', 'etat' => self::OK, 'texte' => \sprintf('Actif (dernier signal il y a %d s).', $age)]
            : ['nom' => 'Worker (e-mails, webhooks)', 'etat' => self::ERREUR, 'texte' => \sprintf('Muet depuis %s : les e-mails et webhooks ne partent plus.', self::duree($age))];
    }

    /** @return array{nom: string, etat: string, texte: string} */
    private function tempsReel(): array
    {
        try {
            // Le hub répond à toute requête (400 sans abonnement) : une réponse suffit à le savoir en vie
            $code = $this->http->request('GET', $this->hub, ['timeout' => 3])->getStatusCode();

            return ['nom' => 'Temps réel (Mercure)', 'etat' => $code < 500 ? self::OK : self::ERREUR, 'texte' => $code < 500 ? 'Le hub répond.' : 'Le hub répond en erreur ('.$code.').'];
        } catch (\Throwable $e) {
            return ['nom' => 'Temps réel (Mercure)', 'etat' => self::ERREUR, 'texte' => 'Hub injoignable : parties à plusieurs et mises à jour en direct indisponibles.'];
        }
    }

    /**
     * Le hub vu du worker (#609), d'après son dernier contrôle ({@see SignalWorker}) : le contrôle ci-dessus ne dit que ce
     * que voit l'application.
     *
     * @return array{nom: string, etat: string, texte: string}
     */
    private function tempsReelDuWorker(): array
    {
        $nom = 'Temps réel vu du worker';
        $hub = $this->cacheApp->getItem(SignalWorker::CLE_HUB)->get();
        if (!\is_array($hub) || time() - (int) ($hub['a'] ?? 0) > self::WORKER_MUET) {
            return ['nom' => $nom, 'etat' => self::ALERTE, 'texte' => 'Inconnu : aucun contrôle récent du worker.'];
        }

        return true === ($hub['ok'] ?? false)
            ? ['nom' => $nom, 'etat' => self::OK, 'texte' => 'Le worker joint le hub.']
            : ['nom' => $nom, 'etat' => self::ERREUR, 'texte' => 'Le worker ne joint pas le hub : présence du portail, parties abandonnées et rendez-vous ne sont plus suivis. Vérifier MERCURE_URL dans le conteneur worker.'];
    }

    /** @return array{nom: string, etat: string, texte: string} */
    private function fileAttente(): array
    {
        if (!$this->async instanceof MessageCountAwareInterface) {
            return ['nom' => 'File d\'envoi', 'etat' => self::OK, 'texte' => 'Non mesurable avec ce transport.'];
        }
        $n = $this->async->getMessageCount();

        return ['nom' => 'File d\'envoi', 'etat' => $n > 100 ? self::ALERTE : self::OK, 'texte' => 0 === $n ? 'Vide.' : $n.' message(s) en attente.'];
    }

    /** @return array{nom: string, etat: string, texte: string} */
    private function fileEchecs(): array
    {
        $n = $this->nombreEchecs();

        return ['nom' => 'Envois en échec', 'etat' => 0 === $n ? self::OK : self::ERREUR, 'texte' => 0 === $n ? 'Aucun.' : $n.' message(s) abandonné(s) après plusieurs essais : voir ci-dessous.'];
    }

    /** @return array{nom: string, etat: string, texte: string} */
    private function webhooks(): array
    {
        $n = (int) $this->em->createQuery('SELECT COUNT(e.id) FROM '.WebhookEnvoi::class.' e WHERE e.statut = :s AND e.createdAt > :depuis')
            ->setParameter('s', WebhookEnvoi::ECHEC)->setParameter('depuis', new \DateTimeImmutable('-7 days'))->getSingleScalarResult();

        return ['nom' => 'Webhooks (7 derniers jours)', 'etat' => 0 === $n ? self::OK : self::ALERTE, 'texte' => 0 === $n ? 'Aucun échec.' : $n.' envoi(s) en échec (journal dans Réglages › Intégrations).'];
    }

    /** @return array{nom: string, etat: string, texte: string} */
    private function reglagesProduction(): array
    {
        if (!$this->reglages->concerne()) {
            return ['nom' => 'Réglages de production', 'etat' => self::OK, 'texte' => 'Contrôlés en production seulement.'];
        }
        $problemes = $this->reglages->problemes();

        return [] === $problemes
            ? ['nom' => 'Réglages de production', 'etat' => self::OK, 'texte' => 'Secrets propres au serveur.']
            : ['nom' => 'Réglages de production', 'etat' => self::ERREUR, 'texte' => implode(' ', $problemes)];
    }

    /**
     * Ressources lourdes déclarées par les interactifs (#485) : en ligne, bonne taille, CORS.
     *
     * @return array{nom: string, etat: string, texte: string}
     */
    private function ressourcesLourdes(): array
    {
        $problemes = [];
        $n = 0;
        foreach ($this->em->getRepository(Interactif::class)->findAll() as $interactif) {
            if ([] === RessourcesLourdes::declaration(json_decode((string) $interactif->getVariable(), true) ?: [])) {
                continue;
            }
            ++$n;
            $problemes = [...$problemes, ...$this->ressources->problemes($interactif)];
        }
        if (0 === $n) {
            return ['nom' => 'Ressources lourdes des interactifs', 'etat' => self::OK, 'texte' => 'Aucun interactif n\'en déclare.'];
        }

        return [] === $problemes
            ? ['nom' => 'Ressources lourdes des interactifs', 'etat' => self::OK, 'texte' => \sprintf('Toutes en ligne (%d interactif(s)).', $n)]
            : ['nom' => 'Ressources lourdes des interactifs', 'etat' => self::ALERTE, 'texte' => implode(' ', $problemes)];
    }

    /** @return array{nom: string, etat: string, texte: string} */
    private function disque(): array
    {
        $libre = @disk_free_space(is_dir($this->medias) ? $this->medias : \dirname($this->medias));
        if (false === $libre) {
            return ['nom' => 'Espace disque', 'etat' => self::ALERTE, 'texte' => 'Non mesurable.'];
        }
        $go = $libre / 1024 ** 3;

        return ['nom' => 'Espace disque', 'etat' => $go < 1 ? self::ERREUR : ($go < 5 ? self::ALERTE : self::OK), 'texte' => \sprintf('%.1f Go libres (médias et base).', $go)];
    }

    private static function duree(int $secondes): string
    {
        return $secondes < 3600 ? intdiv($secondes, 60).' min' : ($secondes < 86400 ? intdiv($secondes, 3600).' h' : intdiv($secondes, 86400).' j');
    }
}
