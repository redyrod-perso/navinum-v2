<?php

namespace App\Tests\Functional;

use App\Entity\Webhook;
use App\Entity\WebhookEnvoi;
use App\Schedule;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Test\KernelTestCase;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\Console\Messenger\RunCommandContext;
use Symfony\Component\Console\Messenger\RunCommandMessage;
use Symfony\Component\Messenger\Envelope;
use Symfony\Component\Messenger\MessageBusInterface;
use Symfony\Component\Messenger\Stamp\HandledStamp;
use Symfony\Component\Messenger\Stamp\RedispatchStamp;
use Symfony\Component\Scheduler\Generator\MessageContext;
use Symfony\Component\Scheduler\Messenger\SchedulerTransport;
use Symfony\Component\Scheduler\RecurringMessage;
use Symfony\Contracts\Cache\CacheInterface;

/**
 * Tâches planifiées (Symfony Scheduler) : la purge RGPD part chaque nuit à 3 h 15, heure de Paris, et le message
 * planifié exécute bien la commande.
 */
final class ScheduleTest extends KernelTestCase
{
    use ClockSensitiveTrait;

    private function purge(): RecurringMessage
    {
        $schedule = static::getContainer()->get(Schedule::class)->getSchedule();
        $taches = array_values(array_filter($schedule->getRecurringMessages(), function (RecurringMessage $r): bool {
            $message = $this->messages($r)[0] ?? null;

            return $message instanceof RunCommandMessage && str_starts_with($message->input, 'app:rgpd:purger');
        }));
        self::assertCount(1, $taches, 'La purge RGPD doit être planifiée une fois.');

        return $taches[0];
    }

    /** @return list<object> */
    private function messages(RecurringMessage $r): array
    {
        $contexte = new MessageContext('default', $r->getId(), $r->getTrigger(), new \DateTimeImmutable());

        return array_values(iterator_to_array($r->getProvider()->getMessages($contexte), false));
    }

    public function testPurgeRgpdPlanifieeChaqueNuitATroisHeuresQuinzeHeureDeParis(): void
    {
        $paris = new \DateTimeZone('Europe/Paris');
        $trigger = $this->purge()->getTrigger();

        // En journée : la prochaine purge est la nuit suivante
        // (date relative : la planification commence à la prochaine nuit, une date fixe finit par être passée)
        $midi = new \DateTimeImmutable('tomorrow 12:00', $paris);
        $suivante = $trigger->getNextRunDate($midi);
        self::assertSame($midi->modify('+1 day')->format('Y-m-d').' 03:15', $suivante?->setTimezone($paris)->format('Y-m-d H:i'));

        // Puis tous les jours, y compris au passage à l'heure d'été
        $apres = $trigger->getNextRunDate(new \DateTimeImmutable('2027-03-28 03:16', $paris));
        self::assertSame('2027-03-29 03:15', $apres?->setTimezone($paris)->format('Y-m-d H:i'));
    }

    public function testLeMessagePlanifieExecuteLaPurgeSansErreur(): void
    {
        $message = $this->messages($this->purge())[0];
        self::assertInstanceOf(RunCommandMessage::class, $message);
        self::assertStringContainsString('--no-interaction', $message->input);
        self::assertStringNotContainsString('--dry-run', $message->input);

        // Un journal d'envoi ancien, que la purge doit supprimer (la sortie console est muette en test)
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $webhook = new Webhook('n8n planifié', 'http://n8n.test/planifie', ['visiteur.modifie'], 'whsec_test');
        $em->persist($webhook);
        $ancien = (new WebhookEnvoi($webhook, 'visiteur.modifie', []))->setCreatedAt(new \DateTimeImmutable('-200 days'));
        $em->persist($ancien);
        $em->flush();
        $ancienId = $ancien->getId();

        $envelope = static::getContainer()->get(MessageBusInterface::class)->dispatch($message);
        $resultat = $envelope->last(HandledStamp::class)?->getResult();
        self::assertInstanceOf(RunCommandContext::class, $resultat);
        self::assertSame(0, $resultat->exitCode);

        $em->clear();
        self::assertNull($em->find(WebhookEnvoi::class, $ancienId), 'journal ancien supprimé par la tâche planifiée');
        $em->remove($em->find(Webhook::class, $webhook->getId()));
        $em->flush();
    }

    /**
     * #735 : le worker consomme les tâches comme en production (transport `scheduler_default`). Aucune dépréciation
     * (`scheduler.use_messenger_routing`), et chaque tâche reste exécutée par le planificateur : elle n'est renvoyée
     * vers aucun autre transport, donc jamais exécutée deux fois.
     */
    public function testConsommerLesTachesPlanifieesSansDepreciationNiChangementDeTransport(): void
    {
        self::bootKernel();
        $horloge = static::mockTime('2027-01-10 12:00:00');
        // Le point de reprise d'un lancement précédent ferait croire que ces tâches sont déjà passées
        static::getContainer()->get(CacheInterface::class)->delete('scheduler_checkpoint_default');

        $depreciations = [];
        $precedent = null;
        $precedent = set_error_handler(static function (int $niveau, string $message, string $fichier, int $ligne) use (&$depreciations, &$precedent) {
            if (\E_USER_DEPRECATED === $niveau) {
                $depreciations[] = $message;

                return true;
            }

            return $precedent ? $precedent($niveau, $message, $fichier, $ligne) : false;
        });

        try {
            $transport = static::getContainer()->get('messenger.transport.scheduler_default');
            self::assertInstanceOf(SchedulerTransport::class, $transport);
            self::assertSame([], iterator_to_array($transport->get(), false), 'rien à faire au démarrage');
            $horloge->sleep(86400);
            $enveloppes = iterator_to_array($transport->get(), false);
        } finally {
            restore_error_handler();
            static::getContainer()->get(CacheInterface::class)->delete('scheduler_checkpoint_default');
        }

        self::assertSame([], $depreciations);

        $commandes = array_map(static fn (Envelope $e): string => explode(' ', $e->getMessage()->input)[0], $enveloppes);
        sort($commandes);
        self::assertSame([
            'app:badges:remettre-a-zero',
            'app:parties:abandons',
            'app:parties:rendez-vous',
            'app:portail:presence',
            'app:rgpd:purger',
        ], $commandes, 'chaque tâche une seule fois');

        $envoyeurs = static::getContainer()->get('messenger.senders_locator');
        foreach ($enveloppes as $enveloppe) {
            self::assertNotNull($enveloppe->last(RedispatchStamp::class), 'routage de Messenger activé');
            self::assertSame([], iterator_to_array($envoyeurs->getSenders($enveloppe)), 'aucun autre transport');
        }
    }
}
