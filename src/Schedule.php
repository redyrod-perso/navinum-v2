<?php

namespace App;

use App\Partie\Abandons;
use App\Partie\RendezVousProgrammes;
use App\Portail\EnCeMoment;
use Symfony\Component\Console\Messenger\RunCommandMessage;
use Symfony\Component\Scheduler\Attribute\AsSchedule;
use Symfony\Component\Scheduler\RecurringMessage;
use Symfony\Component\Scheduler\Schedule as SymfonySchedule;
use Symfony\Component\Scheduler\ScheduleProviderInterface;
use Symfony\Contracts\Cache\CacheInterface;

/**
 * Tâches planifiées (Symfony Scheduler), exécutées par le conteneur `worker`, qui consomme le transport
 * `scheduler_default` en plus de `async`. Pas de cron sur le serveur : la planification vit dans le dépôt.
 *
 * Avec `stateful`, une exécution manquée pendant un redémarrage du worker est rattrapée (une seule fois).
 */
#[AsSchedule]
final class Schedule implements ScheduleProviderInterface
{
    /** Heure de la purge RGPD, heure de Paris (le conteneur est en UTC). */
    public const PURGE_RGPD_HEURE = '03:15';
    /** Heure de la remise à zéro des badges prêtés aux visiteurs (#5), heure de Paris. */
    public const BADGES_HEURE = '04:00';
    public const FUSEAU = 'Europe/Paris';

    public function __construct(private readonly CacheInterface $cache)
    {
    }

    public function getSchedule(): SymfonySchedule
    {
        return (new SymfonySchedule())
            ->stateful($this->cache)
            ->processOnlyLastMissedRun(true)
            // Purge RGPD (#92) : invités inactifs anonymisés, journaux d'envoi anciens supprimés
            ->add(RecurringMessage::every(
                '1 day',
                new RunCommandMessage('app:rgpd:purger --no-interaction'),
                new \DateTimeImmutable('today '.self::PURGE_RGPD_HEURE, new \DateTimeZone(self::FUSEAU)),
            ))
            // Badges prêtés aux visiteurs (#5) : remis à zéro, sauf ceux du personnel et ceux marqués à garder
            ->add(RecurringMessage::every(
                '1 day',
                new RunCommandMessage('app:badges:remettre-a-zero --no-interaction'),
                new \DateTimeImmutable('today '.self::BADGES_HEURE, new \DateTimeZone(self::FUSEAU)),
            ))
            // Présence du portail (#400) : nombres « En ce moment » relus et publiés s'ils ont changé
            ->add(RecurringMessage::every(EnCeMoment::RAFRAICHISSEMENT.' seconds', new RunCommandMessage('app:portail:presence --no-interaction')))
            // Parties abandonnées (#532) : plus aucun joueur là depuis plus que le délai de retour → closes
            ->add(RecurringMessage::every(Abandons::INTERVALLE.' seconds', new RunCommandMessage('app:parties:abandons --no-interaction')))
            // Rendez-vous programmés (#501) : partie ouverte à l'heure d'ouverture, sans hôte
            ->add(RecurringMessage::every(RendezVousProgrammes::INTERVALLE.' seconds', new RunCommandMessage('app:parties:rendez-vous --no-interaction')));
    }
}
