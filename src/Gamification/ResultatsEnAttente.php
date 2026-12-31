<?php

namespace App\Gamification;

use App\Entity\LaunchToken;
use App\Entity\Visiteur;
use App\Partie\Epreuve\Deroulement;
use App\Partie\Epreuve\Enchainement;
use App\Partie\Parties;
use Doctrine\ORM\EntityManagerInterface;
use Doctrine\Persistence\ManagerRegistry;
use Psr\Clock\ClockInterface;
use Psr\Log\LoggerInterface;
use Symfony\Component\Uid\Uuid;

/**
 * Résultats envoyés par des joueurs qui ont fini leur part avant les autres (#609, épreuve `partage: false`) : la victoire et
 * la fin de la partie ne sont pas encore connues. {@see SessionScoreVerifier::uneFois()} les garde dans la partie
 * (`epreuve.aCrediter`, visiteur → type d'événement → `{ lancement, donnees }`, interne au serveur, jamais publié) ; à la fin
 * de l'épreuve, quelle qu'en soit la cause, ils sont jugés ici, que le joueur soit encore là ou non. Toujours une seule fois :
 * un joueur qui renvoie son résultat reçoit la même réponse. Un résultat dont l'enregistrement échoue est retenté (#629) : il
 * garde en plus `essais` et `apres` (heure du prochain essai, secondes), et rien de l'essai manqué ne reste en base.
 */
final class ResultatsEnAttente
{
    /** Attente avant le premier nouvel essai d'un résultat en erreur (secondes), doublée à chaque échec (#629). */
    public const NOUVEL_ESSAI = 60;

    /** L'attente ne double plus au-delà (environ 17 h) : la partie elle-même est gardée {@see Parties::CONSERVATION}. */
    private const DOUBLEMENTS_MAX = 10;

    public function __construct(
        private readonly Parties $parties,
        private readonly SessionScoreVerifier $scores,
        private readonly EvenementsDeJeu $evenements,
        private readonly EntityManagerInterface $em,
        private readonly ManagerRegistry $registre,
        private readonly ClockInterface $clock,
        private readonly LoggerInterface $logger,
    ) {
    }

    /**
     * Juge les résultats gardés des épreuves finies. À appeler sous le verrou de la partie, une fois celle-ci enregistrée ;
     * rend la partie à jour. N'interrompt jamais le jeu : un résultat en erreur est journalisé (niveau erreur) et gardé avec
     * l'heure du prochain essai. Il est retenté par la tâche des abandons ({@see \App\Partie\Abandons}), même si le joueur
     * n'est plus là, ou plus tôt si le joueur l'envoie de nouveau (#629).
     *
     * @param array<string, mixed> $session
     * @param bool                 $toutDeSuite retenter sans attendre l'heure du prochain essai
     *
     * @return array<string, mixed>
     */
    public function solder(string $sessionId, array $session, bool $toutDeSuite = false): array
    {
        $maintenant = $this->clock->now()->getTimestamp();
        $juges = [];
        foreach (Enchainement::resultatsGardes($session) as [$rang, $visiteur, $type, $envoi]) {
            if (!$toutDeSuite && ($envoi['apres'] ?? 0) > $maintenant) {
                continue;
            }
            try {
                if (!$this->em->isOpen()) {
                    $this->registre->resetManager(); // fermé par une erreur sans suite, comme un webhook en panne
                }
                $this->juger($visiteur, $type, $rang, $envoi);
                $envoi = null;
            } catch (\Throwable $e) {
                $envoi['essais'] = ($envoi['essais'] ?? 0) + 1;
                $envoi['apres'] = $maintenant + self::NOUVEL_ESSAI * 2 ** min(self::DOUBLEMENTS_MAX, $envoi['essais'] - 1);
                $this->logger->error('Résultat de fin de partie non compté', ['type' => $type, 'essai' => $envoi['essais'], 'exception' => $e]);
                $this->registre->resetManager(); // fermé, ou plein d'objets annulés en base : le résultat suivant repart à neuf
            }
            $juges[] = [$rang, $visiteur, $type, $envoi];
        }
        if ([] === $juges) {
            return $session;
        }
        $session = $this->parties->get($sessionId) ?? $session; // avec les réponses gardées pour un nouvel envoi
        foreach ($juges as [$rang, $visiteur, $type, $envoi]) {
            $session = Enchainement::garderResultat($session, $rang, $visiteur, $type, $envoi);
        }
        $this->parties->annoter($sessionId, $session);

        return $session;
    }

    /**
     * Partie sur le point d'être supprimée ou remplacée (plus personne, groupe reparti) alors que des résultats attendent :
     * une épreuve en cours est terminée et enregistrée, et ces résultats sont jugés. Ceux qui échouent encore sont mis de côté
     * avec leur partie ({@see mettreDeCote()}). Sous le verrou de la partie.
     *
     * @param array<string, mixed>|null $session
     * @param int                       $maintenant heure du serveur (ms)
     */
    public function solderAvantCloture(string $sessionId, ?array $session, int $maintenant): void
    {
        if (null === $session) {
            return;
        }
        if ([] !== ($session['epreuve']['aCrediter'] ?? []) && Deroulement::enCours($session)) {
            $session = $this->parties->save($sessionId, Deroulement::terminer($session, $maintenant, departs: true));
        }
        $session = $this->solder($sessionId, $session, toutDeSuite: true);
        if ([] !== Enchainement::resultatsGardes($session)) {
            $this->mettreDeCote($session);
        }
    }

    /**
     * Copie finie de la partie, sous un nom à elle et sans code (#629) : le groupe repart ou disparaît, et les résultats en
     * erreur sont encore jugés sur la partie telle qu'elle a été jouée. Personne ne peut y entrer ; supprimée avec les autres.
     *
     * @param array<string, mixed> $session
     */
    private function mettreDeCote(array $session): void
    {
        $groupe = 'resultats-'.Uuid::v7()->toRfc4122();
        foreach (Enchainement::resultatsGardes($session) as [$rang, $visiteur, $type, $envoi]) {
            $envoi['groupe'] ??= $envoi['donnees']['groupe'] ?? null; // celui à écrire au journal
            $envoi['donnees']['groupe'] = $groupe;
            $session = Enchainement::garderResultat($session, $rang, $visiteur, $type, $envoi);
        }
        unset($session['code'], $session['ouverte'], $session['ouverteAnnoncee'], $session['rendezVous'], $session['personneDepuis']);
        $id = Parties::id($groupe, $session['interactif'] ?? null);
        $this->parties->save($id, ['id' => $groupe, 'prive' => true, 'status' => 'finished'] + $session);
        // Avec ses réglages (#821) : ils sont jugés plus tard, quand le groupe aura peut-être rejoué avec d'autres
        if (\is_string($cle = $session['reglages'] ?? null) && null !== $reglages = $this->parties->reglages($cle)) {
            $this->parties->garderReglages($id, $cle, $reglages['schema'], $reglages['config']);
        }
    }

    /** @param array{lancement: string, donnees: array<string, mixed>, groupe?: ?string} $envoi */
    private function juger(string $visiteur, string $type, int $rang, array $envoi): void
    {
        $token = $this->em->find(LaunchToken::class, $envoi['lancement']);
        $joueur = $this->em->find(Visiteur::class, $visiteur);
        if (null === $token || null === $joueur) {
            return; // lancement ou joueur supprimé entre-temps
        }
        // Lancement passé à un autre joueur depuis (borne) : le résultat va à celui qui a joué, dans son propre journal
        $autre = true === $token->getVisiteur()?->getId()->equals($joueur->getId()) ? null : ['visiteur' => $joueur];
        $donnees = ['epreuveRang' => $rang] + $envoi['donnees']; // l'épreuve jouée, même si une autre a commencé depuis
        $groupe = isset($envoi['groupe']) ? ['groupe' => $envoi['groupe']] : [];
        ['controle' => $controle] = $this->scores->controler($token, $type, $donnees, $visiteur);
        $this->scores->uneFois($token, $type, $donnees, $controle, $visiteur, fn (bool $compte, array $payload, array $controle): array => $this->evenements->enregistrer($token, $type, $groupe + $payload, $controle, $compte, $joueur, $autre));
    }
}
