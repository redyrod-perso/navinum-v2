<?php

namespace App\Partie;

use App\Entity\Interactif;
use App\Entity\LaunchToken;
use App\Partie\Epreuve\Enchainement;
use App\Repository\InteractifRepository;
use App\Repository\LaunchTokenRepository;
use App\Service\ConfigSchema;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\Uid\Uuid;

/**
 * Configuration complète (secrets compris) d'une partie multijoueur, côté serveur seulement.
 *
 * La partie retient d'où vient sa configuration (`source`, visible des joueurs, donc jamais le jeton lui-même) :
 * - `{ lancement: <id du LaunchToken> }` : partie lancée depuis Navinum (`?nv=`), configuration du lancement ;
 * - `{ interactif: <id> }` : mode autonome, configuration de l'interactif (défauts ⊕ réglages de l'admin).
 *
 * Au départ de la partie, sa configuration est gardée avec elle (#821, {@see garder()}) : ce qu'un organisateur enregistre
 * ensuite vaut pour la partie suivante. Le lobby, lui, suit les réglages du moment.
 */
final class ConfigurationPartie
{
    public function __construct(
        private readonly LaunchTokenRepository $lancements,
        private readonly InteractifRepository $interactifs,
        private readonly EntityManagerInterface $em,
        private readonly Parties $parties,
    ) {
    }

    /** Source à retenir à la création de la partie, ou null si rien n'est connu. */
    public function source(mixed $jetonLancement, mixed $interactifId): ?array
    {
        if (\is_string($jetonLancement) && '' !== $jetonLancement && \strlen($jetonLancement) <= 128) {
            $token = $this->lancements->findOneByToken($jetonLancement);
            if (null !== $token && !$token->isExpired()) {
                return ['lancement' => $token->getId()->toRfc4122()];
            }
        }
        if (\is_string($interactifId) && Uuid::isValid($interactifId) && null !== $this->em->find(Interactif::class, Uuid::fromString($interactifId))) {
            return ['interactif' => Uuid::fromString($interactifId)->toRfc4122()];
        }

        return null;
    }

    /**
     * Lieu du lancement (#498, parties ouvertes) : étape (ParcoursInteractif) et exposition du jeton `?nv=` s'il est
     * valide, sinon null pour chacune (partie lancée hors d'une étape).
     *
     * @return array{etape: ?string, exposition: ?string}
     */
    public function lieu(mixed $jetonLancement): array
    {
        if (\is_string($jetonLancement) && '' !== $jetonLancement && \strlen($jetonLancement) <= 128) {
            $token = $this->lancements->findOneByToken($jetonLancement);
            if (null !== $token && !$token->isExpired() && !$token->estUnEssai()) { // essai de l'admin (#824) : jamais proposé aux visiteurs
                return [
                    'etape' => $token->getParcoursInteractif()?->getId()?->toRfc4122(),
                    'exposition' => $token->getExposition()?->getId()?->toRfc4122(),
                ];
            }
        }

        return ['etape' => null, 'exposition' => null];
    }

    /** Cette page est-elle un essai de réglages ouvert dans l'admin (#824) ? Ses parties ne sont montrées à personne. */
    public function estUnEssai(mixed $jetonLancement): bool
    {
        return \is_string($jetonLancement) && '' !== $jetonLancement && \strlen($jetonLancement) <= 128
            && true === $this->lancements->findOneByToken($jetonLancement)?->estUnEssai();
    }

    /** Partie créée par un essai de réglages (#824), même expiré depuis : elle ne s'ouvre jamais aux visiteurs. */
    public function partieDEssai(array $session): bool
    {
        $id = $session['source']['lancement'] ?? null;

        return \is_string($id) && Uuid::isValid($id) && true === $this->lancements->find(Uuid::fromString($id))?->estUnEssai();
    }

    /**
     * Interactif d'une partie (#146, clé de la partie) : celui du lancement s'il est valide, sinon l'interactif désigné
     * (mode autonome) s'il existe ; null si rien n'est connu. Appelé à chaque requête d'un joueur : ne lit jamais la fiche
     * de l'interactif, seulement son existence (#609).
     */
    public function interactif(mixed $jetonLancement, mixed $interactifId): ?string
    {
        if (\is_string($jetonLancement) && '' !== $jetonLancement && \strlen($jetonLancement) <= 128) {
            $token = $this->lancements->findOneByToken($jetonLancement);
            if (null !== $token && !$token->isExpired()) {
                return $token->getInteractif()->getId()->toRfc4122();
            }
        }
        if (\is_string($interactifId) && Uuid::isValid($interactifId) && $this->interactifs->existe(Uuid::fromString($interactifId))) {
            return Uuid::fromString($interactifId)->toRfc4122();
        }

        return null;
    }

    /**
     * Joueur (visiteur) d'un jeu ouvert sur un écran du musée (#5) et empreinte de son lancement ; `[null, null]` ailleurs. Quand il
     * a repris sa session sur un autre écran, son jeton ne vaut plus ici : la page peut encore rendre sa place, rien d'autre.
     *
     * @return array{?string, ?string}
     */
    public function joueurDuPoste(mixed $jetonLancement): array
    {
        $token = \is_string($jetonLancement) && '' !== $jetonLancement && \strlen($jetonLancement) <= 128 ? $this->lancements->findOneByToken($jetonLancement) : null;
        $joueur = true === $token?->vientDUnPoste() && !$token->isExpired() ? $token->getVisiteur()?->getId()->toRfc4122() : null;

        return null === $joueur ? [null, null] : [$joueur, hash('sha256', $token->getToken())];
    }

    /** Empreinte du lancement si ce visiteur joue depuis un écran du musée, sinon null. */
    public function ecranDuJoueur(mixed $jetonLancement, string $visiteur): ?string
    {
        [$joueur, $ecran] = $this->joueurDuPoste($jetonLancement);

        return $joueur === $visiteur ? $ecran : null;
    }

    /**
     * Intervalle des signaux (#255) déclaré par l'interactif de cette source (`x-navinum.signaux.intervalle` à la
     * racine de son `configSchema`), ou null.
     */
    public function intervalleSignaux(?array $source): ?int
    {
        return Signaux::intervalleDeclare($this->schema($source));
    }

    /**
     * Délai de retour d'un joueur parti (#276) déclaré par l'interactif de cette source (`x-navinum.retour.delai` à la
     * racine de son `configSchema`, secondes), ou null.
     */
    public function delaiRetour(?array $source): ?int
    {
        return Retour::delaiDeclare($this->schema($source));
    }

    /** Délai de retour d'une partie lancée par un seul joueur (#809, `x-navinum.retour.seul`, secondes), ou null. */
    public function delaiRetourSeul(?array $source): ?int
    {
        return Retour::delaiSeulDeclare($this->schema($source));
    }

    /** Délai de la place gardée tant qu'un autre joueur est là (#842, `x-navinum.retour.equipe`, secondes), ou null. */
    public function delaiRetourEquipe(?array $source): ?int
    {
        return Retour::delaiEquipeDeclare($this->schema($source));
    }

    /**
     * Places déclarées par l'interactif de cette source (#426, `x-navinum.joueurs` à la racine de son `configSchema`).
     *
     * @return array{min: ?int, max: ?int, seul: bool}
     */
    public function placesDeclarees(?array $source): array
    {
        return Places::declarees($this->schema($source));
    }

    /** L'interactif de cette source enchaîne-t-il ses épreuves dans une même partie (#467, `x-navinum.partie.enchainement`) ? */
    public function enchainement(?array $source): bool
    {
        return Enchainement::declare($this->schema($source));
    }

    /**
     * Réglages des messages vocaux (#265) pour cette source : `actif` et `duree` maximale (s), voir {@see Vocaux::reglages()}.
     * Donnés aux joueurs pour régler leur bouton ; le serveur les recalcule à chaque envoi (ils font foi), toujours avec les
     * réglages du moment : un musée qui coupe les messages les coupe tout de suite, même dans une partie commencée (#821).
     *
     * @return array{actif: bool, duree: int}
     */
    public function vocal(?array $source): array
    {
        $configuration = $this->resoudre(['source' => $source]);

        return Vocaux::reglages($configuration['schema'] ?? null, $configuration['config'] ?? []);
    }

    /**
     * Niveaux de difficulté (#570, `x-navinum.difficultes`) pour cette source : identifiants des niveaux proposés par sa
     * configuration (celle du placement pour un lancement) et niveau par défaut ; null si l'interactif n'en déclare pas.
     *
     * @return array{proposes: non-empty-list<string>, defaut: string}|null
     */
    public function difficultes(?array $source): ?array
    {
        return $this->difficultesDe(['source' => $source]);
    }

    /**
     * Niveaux de difficulté de cette partie : ceux de ses réglages gardés une fois commencée (#821).
     *
     * @return array{proposes: non-empty-list<string>, defaut: string}|null
     */
    public function difficultesDe(array $session): ?array
    {
        $configuration = $this->resoudre($session);
        $declaration = Difficultes::declaration($configuration['schema'] ?? null);
        if (null === $declaration) {
            return null;
        }

        return [
            'proposes' => Difficultes::proposes($configuration['config'], $declaration),
            'defaut' => Difficultes::defaut($configuration['config'], $declaration),
        ];
    }

    /** `configSchema` de l'interactif de cette source (lancement ou interactif), ou null. */
    private function schema(?array $source): ?array
    {
        $interactif = null;
        if (\is_string($source['lancement'] ?? null) && Uuid::isValid($source['lancement'])) {
            $interactif = $this->em->find(LaunchToken::class, Uuid::fromString($source['lancement']))?->getInteractif();
        } elseif (\is_string($source['interactif'] ?? null) && Uuid::isValid($source['interactif'])) {
            $interactif = $this->em->find(Interactif::class, Uuid::fromString($source['interactif']));
        }

        return $interactif?->getConfigSchema();
    }

    /**
     * Schéma et configuration de la partie : ceux de son départ (#821) ; dans le lobby, ou pour une partie commencée avant
     * cette règle, ceux du moment.
     *
     * @return array{schema: array, config: array}|null
     */
    public function resoudre(array $session): ?array
    {
        $gardes = $this->gardes($session);
        if (null !== $gardes) {
            return $gardes;
        }
        $source = $session['source'] ?? null;
        if (\is_string($source['lancement'] ?? null) && Uuid::isValid($source['lancement'])) {
            $token = $this->em->find(LaunchToken::class, Uuid::fromString($source['lancement']));
            if (null !== $token) {
                return $this->avec($token->getInteractif(), $token->getConfig());
            }
        }
        if (\is_string($source['interactif'] ?? null) && Uuid::isValid($source['interactif'])) {
            $interactif = $this->em->find(Interactif::class, Uuid::fromString($source['interactif']));
            if (null !== $interactif) {
                return $this->avec($interactif, $interactif->getConfigurationEffective());
            }
        }

        return null;
    }

    /** Réglages gardés au départ de cette partie, ou null. @return array{schema: array, config: array}|null */
    public function gardes(array $session): ?array
    {
        return \is_string($session['reglages'] ?? null) ? $this->parties->reglages($session['reglages']) : null;
    }

    /**
     * Garde ces réglages avec la partie qui vient de commencer (#821) : à appeler sous son verrou, une fois son état
     * enregistré avec la clé (`reglages`, {@see nouvelleCle()}).
     *
     * @param array{schema: array, config: array} $configuration
     */
    public function garder(string $sessionId, array $session, array $configuration): void
    {
        $this->parties->garderReglages($sessionId, $session['reglages'], $configuration['schema'], $configuration['config']);
    }

    /** Clé des réglages d'une partie : au hasard, elle ne se devine pas et ne dit rien d'eux. */
    public static function nouvelleCle(): string
    {
        return bin2hex(random_bytes(16));
    }

    /**
     * Réglages de la partie en cours où un joueur revient (page rechargée, #821), désignés par leur clé, si elle se joue dans
     * cet interactif et cette étape ; null sinon : les réglages du moment.
     *
     * @return array{schema: array, config: array}|null
     */
    public function enCours(?string $cle, string $interactif, ?string $etape): ?array
    {
        return null === $cle ? null : $this->parties->reglages($cle, ['interactif' => $interactif, 'etape' => $etape]);
    }

    /** @return array{schema: array, config: array}|null */
    private function avec(Interactif $interactif, array $config): ?array
    {
        $schema = $interactif->getConfigSchema();

        return null !== $schema && ConfigSchema::isSchema($schema) ? ['schema' => $schema, 'config' => $config] : null;
    }
}
