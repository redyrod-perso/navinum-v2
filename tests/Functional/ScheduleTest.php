<?php

namespace App\Tests\Functional;

use App\Entity\Webhook;
use App\Entity\WebhookEnvoi;
use App\Schedule;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Test\KernelTestCase;
use Symfony\Component\Console\Messenger\RunCommandContext;
use Symfony\Component\Console\Messenger\RunCommandMessage;
use Symfony\Component\Messenger\MessageBusInterface;
use Symfony\Component\Messenger\Stamp\HandledStamp;
use Symfony\Component\Scheduler\Generator\MessageContext;
use Symfony\Component\Scheduler\RecurringMessage;

/**
 * Tâches planifiées (Symfony Scheduler) : la purge RGPD part chaque nuit à 3 h 15, heure de Paris, et le message
 * planifié exécute bien la commande.
 */
final class ScheduleTest extends KernelTestCase
{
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
}
