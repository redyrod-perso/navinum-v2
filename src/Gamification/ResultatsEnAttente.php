<?php

namespace App\Gamification;

use App\Entity\LaunchToken;
use App\Entity\Visiteur;
use App\Partie\Epreuve\Deroulement;
use App\Partie\Parties;
use Doctrine\ORM\EntityManagerInterface;
use Psr\Log\LoggerInterface;

/**
 * Résultats envoyés par des joueurs qui ont fini leur part avant les autres (#609, épreuve `partage: false`) : la victoire et
 * la fin de la partie ne sont pas encore connues. {@see SessionScoreVerifier::uneFois()} les garde dans la partie
 * (`epreuve.aCrediter`, visiteur → type d'événement → `{ lancement, donnees }`, interne au serveur, jamais publié) ; à la fin
 * de l'épreuve, quelle qu'en soit la cause, ils sont jugés ici, que le joueur soit encore là ou non. Toujours une seule fois :
 * un joueur qui renvoie son résultat reçoit la même réponse.
 */
final class ResultatsEnAttente
{
    public function __construct(
        private readonly Parties $parties,
        private readonly SessionScoreVerifier $scores,
        private readonly EvenementsDeJeu $evenements,
        private readonly EntityManagerInterface $em,
        private readonly LoggerInterface $logger,
    ) {
    }

    /**
     * Juge les résultats gardés si l'épreuve est finie. À appeler sous le verrou de la partie, une fois celle-ci enregistrée ;
     * rend la partie à jour. N'interrompt jamais le jeu : un résultat en erreur est journalisé (niveau erreur) et gardé. Il
     * est compté si le joueur, encore là, l'envoie de nouveau, ou si la partie est enregistrée encore une fois ; rien ne le
     * rejoue tout seul pour un joueur parti.
     *
     * @param array<string, mixed> $session
     *
     * @return array<string, mixed>
     */
    public function solder(string $sessionId, array $session): array
    {
        $attente = $session['epreuve']['aCrediter'] ?? [];
        if ([] === $attente || null === ($session['epreuve']['fin'] ?? null)) {
            return $session;
        }
        $restent = [];
        foreach ($attente as $visiteur => $envois) {
            foreach ($envois as $type => $envoi) {
                try {
                    $this->juger((string) $visiteur, (string) $type, $envoi);
                } catch (\Throwable $e) {
                    $this->logger->error('Résultat de fin de partie non compté', ['type' => $type, 'exception' => $e]);
                    $restent[$visiteur][$type] = $envoi;
                }
            }
        }
        $session = $this->parties->get($sessionId) ?? $session; // avec les réponses gardées pour un nouvel envoi
        unset($session['epreuve']['aCrediter']);
        if ([] !== $restent) {
            $session['epreuve']['aCrediter'] = $restent;
        }
        $this->parties->annoter($sessionId, $session);

        return $session;
    }

    /**
     * Partie sur le point d'être supprimée ou remplacée (plus personne, groupe reparti) alors que des résultats attendent la
     * fin de l'épreuve : elle est terminée, enregistrée, et ces résultats sont jugés. Sous le verrou de la partie.
     *
     * @param array<string, mixed>|null $session
     * @param int                       $maintenant heure du serveur (ms)
     */
    public function solderAvantCloture(string $sessionId, ?array $session, int $maintenant): void
    {
        if (null !== $session && [] !== ($session['epreuve']['aCrediter'] ?? []) && Deroulement::enCours($session)) {
            $this->solder($sessionId, $this->parties->save($sessionId, Deroulement::terminer($session, $maintenant, departs: true)));
        }
    }

    /** @param array{lancement: string, donnees: array<string, mixed>} $envoi */
    private function juger(string $visiteur, string $type, array $envoi): void
    {
        $token = $this->em->find(LaunchToken::class, $envoi['lancement']);
        $joueur = $this->em->find(Visiteur::class, $visiteur);
        if (null === $token || null === $joueur) {
            return; // lancement ou joueur supprimé entre-temps
        }
        // Lancement passé à un autre joueur depuis (borne) : le résultat va à celui qui a joué, dans son propre journal
        $autre = true === $token->getVisiteur()?->getId()->equals($joueur->getId()) ? null : ['visiteur' => $joueur];
        ['controle' => $controle] = $this->scores->controler($token, $type, $envoi['donnees'], $visiteur);
        $this->scores->uneFois($token, $type, $envoi['donnees'], $controle, $visiteur, fn (bool $compte, array $payload, array $controle): array => $this->evenements->enregistrer($token, $type, $payload, $controle, $compte, $joueur, $autre));
    }
}
