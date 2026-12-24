<?php

namespace App\Partie;

use App\Entity\Exposition;
use App\Entity\Interactif;
use App\Entity\LaunchToken;
use App\Entity\ParcoursInteractif;
use App\Entity\Visiteur;
use App\Portail\Portail;
use App\Repository\LaunchTokenRepository;
use App\Service\AdressesMedias;
use App\Service\LaunchService;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\RateLimiter\RateLimiterFactory;
use Symfony\Component\Uid\Uuid;

/**
 * Étape d'une partie (#591) : un joueur joue avec la configuration de la partie où il entre, jamais avec celle de son
 * propre lancement. Une partie est identifiée par l'interactif et le groupe ; le même interactif peut être placé dans
 * plusieurs étapes réglées différemment, ou ouvert sans étape (configuration de l'interactif).
 *
 * L'étape d'une partie est celle du lancement d'où vient sa configuration (`source`, {@see ConfigurationPartie}). Un
 * joueur venu d'ailleurs n'entre pas : {@see refus()} lui donne un lancement à son nom pour l'étape de la partie, où sa
 * page va d'elle-même (librairie) avant d'entrer. Ce lancement n'est rendu qu'à lui, dans la réponse à son appel : jamais
 * gardé dans la partie, publié ni mis dans un lien. Ses gains et sa progression comptent donc dans la bonne étape.
 *
 * Étape accessible : dans une exposition en cours ou à venir (comme au catalogue du portail), interactif lançable, ni la
 * page du joueur ni l'étape en mode borne (appareil partagé : une borne ne quitte pas son étape, et un appareil personnel
 * ne devient pas une borne).
 */
final class EtapePartie
{
    public function __construct(
        private readonly LaunchTokenRepository $jetons,
        private readonly EntityManagerInterface $em,
        private readonly LaunchService $lancements,
        private readonly AdressesMedias $adresses,
        #[Autowire(service: 'limiter.lancement_portail')] private readonly RateLimiterFactory $limite,
    ) {
    }

    /**
     * Raison de ne pas faire entrer ce joueur, prêt à être rendu (409), ou null s'il est déjà dans l'étape de la partie.
     *
     * @param array<string, mixed> $session    Partie enregistrée
     * @param mixed                $jeton      Lancement de la page du joueur (`launchToken`)
     * @param mixed                $interactif Interactif de la page du joueur, sans lancement
     *
     * @return array{error: string, code: string, etape?: string, lancement?: array{url: string, expiresAt: string}}|null
     */
    public function refus(array $session, mixed $jeton, mixed $interactif, string $visiteur): ?array
    {
        if (!\is_string($session['interactif'] ?? null) || (null === $jeton && null === $interactif)) {
            return null; // partie du nom seul, ou appel qui ne dit pas de quelle page il vient (la librairie le dit toujours)
        }
        $page = $this->jeton($jeton);
        $origine = $this->origine($session);
        // Lancement disparu (étape supprimée) : la partie garde l'identifiant de son étape
        $etape = null !== $origine ? self::id($origine->getParcoursInteractif()) : ($session['etape'] ?? null);
        if (null === $origine && !isset($session['source']['lancement'])) {
            $etape = null; // configuration de l'interactif, sans étape
        }
        $jeuDeLaPage = null !== $page ? self::id($page->getInteractif()) : (\is_string($interactif) && Uuid::isValid($interactif) ? Uuid::fromString($interactif)->toRfc4122() : null);
        if ($jeuDeLaPage === $session['interactif'] && self::id($page?->getParcoursInteractif()) === $etape) {
            return null;
        }

        $titre = $this->titre($session);
        $nom = null === $titre ? 'une autre étape' : "« $titre »";
        $lancement = $this->lancable($session, $origine, $etape, $page);
        if (null === $lancement) {
            return ['error' => "Cette partie se joue dans $nom : cette étape n'est pas accessible depuis cet appareil.", 'code' => 'ETAPE_INACCESSIBLE'];
        }
        if (!$this->limite->create('partie:'.$visiteur)->consume()->isAccepted()) {
            return ['error' => 'Trop de lancements : attends un instant avant de recommencer.', 'code' => 'TROP_DE_TENTATIVES'];
        }
        [$jeu, $placement, $exposition] = $lancement;
        $cree = $this->lancements->createToken($jeu, $placement, $this->em->find(Visiteur::class, Uuid::fromString($visiteur)), $exposition);

        return [
            'error' => "Cette partie se joue dans $nom.",
            'code' => 'AUTRE_ETAPE',
            'etape' => $titre ?? $jeu->getLibelle(),
            'lancement' => ['url' => (string) $this->adresses->absolue($this->lancements->launchUrl($cree)), 'expiresAt' => $cree->getExpiresAt()->format(\DATE_ATOM)],
        ];
    }

    /**
     * Nom de l'étape de la partie pour les visiteurs : son titre, ou son parcours si elle n'a pas de titre à elle (le même
     * jeu placé dans plusieurs parcours) ; hors étape, le libellé de l'interactif ; null si rien n'est connu.
     */
    public function titre(array $session): ?string
    {
        $origine = $this->origine($session);
        $etape = $origine?->getParcoursInteractif();
        if (null !== $etape) {
            $titre = Portail::titre($etape);

            return $titre === $etape->getInteractif()->getLibelle() ? $etape->getParcours()->getLibelle() : $titre;
        }

        return isset($session['source']['lancement']) && null === $origine ? null : $this->interactif($session)?->getLibelle();
    }

    /**
     * De quoi lancer l'étape de la partie pour un joueur venu d'ailleurs, ou null si elle ne lui est pas accessible.
     *
     * @return array{Interactif, ?ParcoursInteractif, ?Exposition}|null
     */
    private function lancable(array $session, ?LaunchToken $origine, ?string $etape, ?LaunchToken $page): ?array
    {
        $jeu = $origine?->getInteractif() ?? $this->interactif($session);
        if (null === $jeu || null === $jeu->getAdresseLancement() || self::borne($page?->getConfig())) {
            return null;
        }
        $placement = $origine?->getParcoursInteractif();
        if (null === $placement) {
            return null === $etape && !self::borne($jeu->getConfigurationEffective()) ? [$jeu, null, null] : null;
        }
        if (self::borne($placement->getEffectiveConfig())) {
            return null;
        }
        // Exposition du lancement de la partie si elle est ouverte, sinon une autre qui contient ce parcours
        $aujourdhui = new \DateTimeImmutable('today');
        $ouvertes = $placement->getParcours()->getExpositions()->filter(static fn (Exposition $e): bool => null === $e->getEndAt() || $e->getEndAt() >= $aujourdhui);
        $exposition = $origine->getExposition();

        return $ouvertes->isEmpty() ? null : [$jeu, $placement, null !== $exposition && $ouvertes->contains($exposition) ? $exposition : $ouvertes->first()];
    }

    /** Lancement d'où vient la configuration de la partie, même expiré depuis ; null sans lancement. */
    private function origine(array $session): ?LaunchToken
    {
        $id = $session['source']['lancement'] ?? null;

        return \is_string($id) && Uuid::isValid($id) ? $this->em->find(LaunchToken::class, Uuid::fromString($id)) : null;
    }

    private function interactif(array $session): ?Interactif
    {
        $id = $session['interactif'] ?? null;

        return \is_string($id) && Uuid::isValid($id) ? $this->em->find(Interactif::class, Uuid::fromString($id)) : null;
    }

    /**
     * Lancement de la page du joueur, même expiré : il dit seulement d'où elle vient (interactif, étape, borne) et n'ouvre
     * aucun droit. Une borne reste ouverte plus longtemps qu'un lancement.
     */
    private function jeton(mixed $jeton): ?LaunchToken
    {
        return \is_string($jeton) && '' !== $jeton && \strlen($jeton) <= 128 ? $this->jetons->findOneByToken($jeton) : null;
    }

    /** @param array<string, mixed>|null $config */
    private static function borne(?array $config): bool
    {
        return true === ($config['modeBorne'] ?? null);
    }

    private static function id(Interactif|ParcoursInteractif|null $entite): ?string
    {
        return $entite?->getId()?->toRfc4122();
    }
}
