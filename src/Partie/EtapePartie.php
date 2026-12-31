<?php

namespace App\Partie;

use App\Entity\Exposition;
use App\Entity\Interactif;
use App\Entity\LaunchToken;
use App\Entity\ParcoursInteractif;
use App\Entity\Visiteur;
use App\Portail\JeuPasEncoreOuvert;
use App\Portail\OuvertureDesJeux;
use App\Portail\Portail;
use App\Repository\LaunchTokenRepository;
use App\Service\AdressesMedias;
use App\Service\LaunchService;
use App\Service\ModeBorne;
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
 * Étape accessible : dans une exposition en cours ou à venir, pas en préparation (comme au catalogue du portail), ouverte à ce joueur
 * si les jeux du parcours s'ouvrent l'un après l'autre (#818), interactif lançable, ni la
 * page du joueur ni l'étape en mode borne (exposition sur place, #313 ; appareil partagé : une borne ne quitte pas son
 * étape, et un appareil personnel ne devient pas une borne).
 */
final class EtapePartie
{
    public function __construct(
        private readonly LaunchTokenRepository $jetons,
        private readonly EntityManagerInterface $em,
        private readonly LaunchService $lancements,
        private readonly AdressesMedias $adresses,
        private readonly OuvertureDesJeux $ouverture,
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
        $etape = self::etape($session, $origine);
        $jeuDeLaPage = null !== $page ? self::id($page->getInteractif()) : (\is_string($interactif) && Uuid::isValid($interactif) ? Uuid::fromString($interactif)->toRfc4122() : null);
        // Essai de réglages (#824) : seules les pages ouvertes avec son propre lien y entrent
        $permise = true !== $origine?->estUnEssai() || $page === $origine;
        if ($permise && $jeuDeLaPage === $session['interactif'] && self::id($page?->getParcoursInteractif()) === $etape) {
            return null;
        }

        $titre = $this->titre($session);
        $nom = null === $titre ? 'une autre étape' : "« $titre »";
        $lancement = $this->lancable($session, $origine, $etape, $page);
        if (null === $lancement) {
            return ['error' => "Cette partie se joue dans $nom : cette étape n'est pas accessible depuis cet appareil.", 'code' => 'ETAPE_INACCESSIBLE'];
        }
        [$jeu, $placement, $exposition] = $lancement;
        $joueur = $this->em->find(Visiteur::class, Uuid::fromString($visiteur));
        $avant = null === $placement ? null : $this->ouverture->aFinirAvant($placement, $joueur, $page?->getPoste());
        if (null !== $avant) {
            return ['error' => "Cette partie se joue dans $nom. ".(new JeuPasEncoreOuvert($avant))->getMessage(), 'code' => 'ETAPE_INACCESSIBLE'];
        }
        if (!$this->limite->create('partie:'.$visiteur)->consume()->isAccepted()) {
            return ['error' => 'Trop de lancements : attends un instant avant de recommencer.', 'code' => 'TROP_DE_TENTATIVES'];
        }
        $cree = $this->lancements->createToken($jeu, $placement, $joueur, $exposition, poste: $page?->getPoste());

        return [
            'error' => "Cette partie se joue dans $nom.",
            'code' => 'AUTRE_ETAPE',
            'etape' => $titre ?? $jeu->getLibelle(),
            'lancement' => ['url' => (string) $this->adresses->absolue($this->lancements->launchUrl($cree)), 'expiresAt' => $cree->getExpiresAt()->format(\DATE_ATOM)],
        ];
    }

    /**
     * Lien d'invitation (#649) : adresse de l'interactif de la partie avec son code (`?nvgroupe=<code>`), pour l'appareil
     * personnel d'un invité. Tout vient de la partie enregistrée, rien de l'appelant. Null si l'étape ne lui serait pas
     * accessible (borne, exposition terminée, interactif sans adresse…) : le lien ne mènerait qu'à un refus.
     */
    public function lienInvitation(array $session): ?string
    {
        $code = $session['code'] ?? null;
        $origine = $this->origine($session);
        $lancement = $this->lancable($session, $origine, self::etape($session, $origine), null);

        return null === $lancement || !\is_string($code) || '' === $code ? null
            : $this->adresses->absolue($this->lancements->adresse($lancement[0], ['nvgroupe' => $code]));
    }

    /** Étape de la partie ; lancement disparu (étape supprimée) : la partie garde l'identifiant de son étape. */
    private static function etape(array $session, ?LaunchToken $origine): ?string
    {
        if (null !== $origine) {
            return self::id($origine->getParcoursInteractif());
        }

        return isset($session['source']['lancement']) ? ($session['etape'] ?? null) : null; // sinon configuration de l'interactif, sans étape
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
        if (null === $jeu || null === $jeu->getAdresseLancement() || true === $page?->estBorne() || true === $origine?->estUnEssai()) {
            return null;
        }
        $placement = $origine?->getParcoursInteractif();
        if (null === $placement) {
            return null === $etape && !ModeBorne::actif($jeu->getConfigurationEffective()) ? [$jeu, null, null] : null;
        }
        if ($origine->estBorne()) {
            return null;
        }
        // Exposition du lancement de la partie si elle est ouverte, sinon une autre qui contient ce parcours
        $exposition = $placement->getParcours()->expositionPour($origine->getExposition());

        return null === $exposition || $exposition->estTerminee() || $exposition->isEnPreparation() || $exposition->estSurPlace() ? null : [$jeu, $placement, $exposition];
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

    private static function id(Interactif|ParcoursInteractif|null $entite): ?string
    {
        return $entite?->getId()?->toRfc4122();
    }
}
