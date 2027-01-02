<?php

namespace App\Portail;

use App\Entity\Visiteur;
use App\Partie\InvitationsNominatives;
use App\Partie\Parties;
use App\Partie\PartiesOuvertes;
use App\Service\CompteVisiteur;
use App\Service\ProfilVisiteur;
use App\TempsReel\Presence;
use App\TempsReel\TempsReel;
use Doctrine\DBAL\ArrayParameterType;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\Uid\Uuid;
use Symfony\Contracts\Cache\CacheInterface;
use Symfony\Contracts\Cache\ItemInterface;

/**
 * « En ce moment » (#400) : présence des visiteurs dans le musée, tirée des abonnements Mercure, sans rien enregistrer.
 *
 * - Chaque page (portail, jeu) s'abonne au canal TOPIC avec un jeton remis par {@see abonnement()} ; le jeton porte,
 *   signé par le serveur, le visiteur (null s'il n'est pas connecté) et où il est (exposition, interactif, étape). Le hub sait
 *   qui est abonné ; quand la page se ferme, l'abonnement disparaît : rien n'est gardé après le départ.
 * - Le serveur lit ces abonnements (API des abonnements du hub, {@see Presence}) au plus toutes les RAFRAICHISSEMENT
 *   secondes (cache), et n'en publie que des **nombres** sur le même canal (`presence.nombres`) : visiteurs au musée, par
 *   exposition, par interactif, par étape (#703), et le nombre de parties ouvertes (#498). Tâche planifiée : `src/Schedule.php`.
 * - Les nombres publiés comptent tout le monde, les mêmes pour tous. Lus par {@see nombres()}, ceux des étapes ne comptent
 *   **jamais le demandeur** : « 1 joueur » veut dire quelqu'un d'autre (#703).
 * - Pseudos et avatars ({@see visibles()}) : seulement les comptes qui ont coché « Me montrer aux autres visiteurs », et
 *   seulement pour un visiteur connecté. Jamais le nom ni l'e-mail ; un invité ne compte que dans les nombres.
 */
final class EnCeMoment
{
    /** Canal de la présence du portail : abonnement des pages, publication des nombres. */
    public const TOPIC = '/navinum/presence';

    /** Intervalle de lecture de la présence (secondes) : ni à chaque mouvement, ni trop rare. */
    public const RAFRAICHISSEMENT = 15;

    /** Joueurs visibles rendus au plus par {@see visibles()} (au-delà : recherche par pseudo). */
    public const LIMITE = 50;

    /** Clés du cache : présence agrégée, empreinte des derniers nombres publiés. */
    public const CACHE = 'portail.en_ce_moment.agrege';
    public const CACHE_PUBLIE = 'portail.en_ce_moment.publie';
    /** Nombres de parties ouvertes (#498, #500), relus en base au plus toutes les RAFRAICHISSEMENT_PARTIES secondes. */
    public const CACHE_PARTIES = 'portail.en_ce_moment.parties_par_etape';
    public const RAFRAICHISSEMENT_PARTIES = 5;

    /**
     * Pages sans connexion comptées au plus par adresse (#497) : tout un musée sort souvent par la même adresse, d'où
     * un plafond large ; au-delà, les pages de cette adresse ne comptent plus. Adresse IPv6 : son réseau /64.
     */
    public const ANONYMES_PAR_ADRESSE = 100;

    /**
     * Début du jeton de lancement (sur 48 caractères) qui désigne une page de jeu (#703) : le navigateur qui l'a ouverte
     * reconnaît la sienne, même sans joueur. Trop court pour servir de jeton ; jamais publié.
     */
    public const REPERE = 16;
    /** Repères acceptés au plus par lecture des nombres. */
    public const REPERES_MAX = 20;

    public function __construct(
        private readonly Presence $presence,
        private readonly TempsReel $tempsReel,
        private readonly CacheInterface $cache,
        private readonly EntityManagerInterface $em,
        private readonly Parties $parties,
        private readonly ProfilVisiteur $profils,
        private readonly PartiesOuvertes $partiesOuvertes,
        #[Autowire('%kernel.secret%')] private readonly string $secret,
    ) {
    }

    /**
     * Jeton d'abonnement au canal de présence : la page qui s'y abonne compte parmi les présents, au lieu donné.
     * Seuls comptent les lieux du musée (#497) : une exposition enregistrée et pas finie, un interactif enregistré ;
     * sinon le lieu est ignoré (la page compte alors au musée seulement). Sans visiteur connecté, le jeton porte
     * `source`, empreinte de l'adresse (jamais l'adresse) qui sert au plafond {@see ANONYMES_PAR_ADRESSE}.
     * `$lancement` : jeton de lancement d'une page de jeu ; l'étape vient de lui, jamais de l'appelant (#703). Sans lui, ou
     * s'il ne vaut plus, la page compte pour l'interactif seulement.
     *
     * @return array{hub: string, jeton: string, expire: string, topic: string}
     */
    public function abonnement(?Visiteur $visiteur, mixed $exposition, mixed $interactif, ?string $adresse = null, mixed $lancement = null): array
    {
        $exposition = self::uuid($exposition);
        $interactif = self::uuid($interactif);
        $payload = [
            'visiteur' => $visiteur?->getId()->toRfc4122(),
            'exposition' => null !== $exposition && $this->expositionOuverte($exposition) ? $exposition : null,
            'interactif' => null !== $interactif && $this->interactifConnu($interactif) ? $interactif : null,
        ];
        if (null !== $etape = $this->etapeDuLancement($lancement, $payload['interactif'])) {
            $payload += ['etape' => $etape, 'lancement' => substr((string) $lancement, 0, self::REPERE)];
        }
        if (null === $visiteur) {
            $payload['source'] = $this->source($adresse);
        }

        return $this->tempsReel->abonnement([self::TOPIC], $payload, journal: false) + ['topic' => self::TOPIC];
    }

    /**
     * Agrège les abonnés (payloads des jetons) : un visiteur connecté compte une fois, quel que soit son nombre de pages ;
     * une page sans visiteur compte pour un, ANONYMES_PAR_ADRESSE pages au plus par `source` (#497). Pure, sans appel.
     * `presents` : pages de jeu de chaque étape (visiteur ou null, repère du lancement), pour {@see autres()}.
     *
     * @param list<array<string, mixed>> $abonnes
     *
     * @return array{musee: int, expositions: array<string, int>, interactifs: array<string, int>, lieux: array<string, array{expositions: list<string>, interactifs: list<string>, etapes: list<string>}>, presents: array<string, list<array{visiteur: ?string, lancement: string}>>}
     */
    public static function agreger(array $abonnes): array
    {
        $lieux = [];
        $anonymes = ['musee' => 0, 'expositions' => [], 'interactifs' => []];
        $parSource = [];
        $presents = [];
        foreach ($abonnes as $p) {
            $exposition = self::uuid($p['exposition'] ?? null);
            $interactif = self::uuid($p['interactif'] ?? null);
            $etape = self::uuid($p['etape'] ?? null);
            $visiteur = self::uuid($p['visiteur'] ?? null);
            if (null === $visiteur) {
                $source = \is_string($p['source'] ?? null) ? $p['source'] : '';
                $parSource[$source] = ($parSource[$source] ?? 0) + 1;
                if ($parSource[$source] > self::ANONYMES_PAR_ADRESSE) {
                    continue;
                }
            }
            if (null !== $etape) {
                $presents[$etape][] = ['visiteur' => $visiteur, 'lancement' => \is_string($p['lancement'] ?? null) ? $p['lancement'] : ''];
            }
            if (null === $visiteur) {
                ++$anonymes['musee'];
                if (null !== $exposition) {
                    $anonymes['expositions'][$exposition] = ($anonymes['expositions'][$exposition] ?? 0) + 1;
                }
                if (null !== $interactif) {
                    $anonymes['interactifs'][$interactif] = ($anonymes['interactifs'][$interactif] ?? 0) + 1;
                }
                continue;
            }
            $lieux[$visiteur] ??= ['expositions' => [], 'interactifs' => [], 'etapes' => []];
            if (null !== $exposition && !\in_array($exposition, $lieux[$visiteur]['expositions'], true)) {
                $lieux[$visiteur]['expositions'][] = $exposition;
            }
            if (null !== $interactif && !\in_array($interactif, $lieux[$visiteur]['interactifs'], true)) {
                $lieux[$visiteur]['interactifs'][] = $interactif;
            }
            if (null !== $etape && !\in_array($etape, $lieux[$visiteur]['etapes'], true)) {
                $lieux[$visiteur]['etapes'][] = $etape;
            }
        }
        $expositions = $anonymes['expositions'];
        $interactifs = $anonymes['interactifs'];
        foreach ($lieux as $lieu) {
            foreach ($lieu['expositions'] as $id) {
                $expositions[$id] = ($expositions[$id] ?? 0) + 1;
            }
            foreach ($lieu['interactifs'] as $id) {
                $interactifs[$id] = ($interactifs[$id] ?? 0) + 1;
            }
        }
        ksort($expositions);
        ksort($interactifs);
        ksort($presents);

        return ['musee' => \count($lieux) + $anonymes['musee'], 'expositions' => $expositions, 'interactifs' => $interactifs, 'lieux' => $lieux, 'presents' => $presents];
    }

    /**
     * Joueurs par étape (#703), sans ceux du demandeur : ses pages (`$moi`, son identifiant) et celles que son navigateur a
     * ouvertes (`$reperes`, voir REPERE). Un visiteur compte une fois par étape. Sans demandeur : tout le monde. Pure.
     *
     * @param array<string, list<array{visiteur: ?string, lancement: string}>> $presents
     * @param list<string>                                                     $reperes
     *
     * @return array<string, int>
     */
    public static function autres(array $presents, ?string $moi = null, array $reperes = []): array
    {
        $nombres = [];
        foreach ($presents as $etape => $pages) {
            $visiteurs = [];
            $anonymes = 0;
            foreach ($pages as ['visiteur' => $visiteur, 'lancement' => $lancement]) {
                if ((null !== $moi && $visiteur === $moi) || \in_array($lancement, $reperes, true)) {
                    continue;
                }
                null === $visiteur ? ++$anonymes : $visiteurs[$visiteur] = true;
            }
            if (0 < $n = \count($visiteurs) + $anonymes) {
                $nombres[$etape] = $n;
            }
        }

        return $nombres;
    }

    /**
     * Présence agrégée, relue au hub au plus toutes les RAFRAICHISSEMENT secondes ; null si le hub ne répond pas.
     *
     * @return array{musee: int, expositions: array<string, int>, interactifs: array<string, int>, lieux: array<string, array{expositions: list<string>, interactifs: list<string>, etapes: list<string>}>, presents: array<string, list<array{visiteur: ?string, lancement: string}>>}|null
     */
    public function etat(bool $relire = false): ?array
    {
        if ($relire) {
            $this->cache->delete(self::CACHE);
        }

        return $this->cache->get(self::CACHE, function (ItemInterface $item): ?array {
            $abonnes = $this->presence->abonnes(self::TOPIC);
            // Hub injoignable : on réessaie vite, sans rien affirmer
            $item->expiresAfter(null === $abonnes ? 2 : self::RAFRAICHISSEMENT);

            return null === $abonnes ? null : self::agreger($abonnes);
        });
    }

    /**
     * Nombres seulement, pour tout le monde (connecté ou non, borne comprise) : aucune donnée personnelle. `parties` :
     * nombre de parties ouvertes (#498, {@see PartiesOuvertes::nombres()}), `partiesParEtape` : le même par étape (#500) ;
     * lus en base (cache de quelques secondes) même si le hub ne répond pas. `etapes` : joueurs par étape, jamais le
     * demandeur (#703) : ni `$demandeur`, ni les pages de jeu ouvertes par son navigateur (`$reperes`, voir REPERE).
     *
     * @return array{disponible: bool, musee: int, expositions: array<string, int>|object, interactifs: array<string, int>|object, etapes: array<string, int>|object, parties: int, partiesParEtape: array<string, int>|object}
     */
    public function nombres(?Visiteur $demandeur = null, mixed $reperes = null): array
    {
        $etat = $this->etat();
        $parties = $this->cache->get(self::CACHE_PARTIES, function (ItemInterface $item): array {
            $item->expiresAfter(self::RAFRAICHISSEMENT_PARTIES); // appel public le plus sollicité : pas une requête à chaque fois

            return $this->partiesOuvertes->nombres();
        });

        return [
            'disponible' => null !== $etat,
            'musee' => $etat['musee'] ?? 0,
            // Objets JSON même vides (identifiant → nombre)
            'expositions' => (object) ($etat['expositions'] ?? []),
            'interactifs' => (object) ($etat['interactifs'] ?? []),
            'etapes' => (object) self::autres($etat['presents'] ?? [], $demandeur?->getId()->toRfc4122(), self::reperes($reperes)),
            'parties' => $parties['total'],
            'partiesParEtape' => (object) $parties['parEtape'],
        ];
    }

    /**
     * Annonce `partie.ouverte` / `partie.fermee` sur le canal de présence (#498) : où (interactif, exposition), jamais
     * qui. Les pages prévenues relisent la liste et les nombres, pas ceux d'avant.
     *
     * @param array<string, mixed> $session
     */
    public function annoncerPartie(string $type, array $session): void
    {
        $this->cache->delete(self::CACHE_PARTIES);
        $this->tempsReel->publier(self::TOPIC, $type, PartiesOuvertes::evenement($session));
    }

    /**
     * Visiteurs présents qui se montrent aux autres (comptes qui ont coché la case), vus par `$demandeur` (exclu de la
     * liste). Filtres facultatifs par exposition et par interactif, recherche par pseudo (début d'un mot, sans casse).
     * LIMITE au plus, triés par pseudo ; `total` dit combien correspondent. `cle` désigne le joueur pour une invitation
     * nominative (#426), propre au demandeur ({@see InvitationsNominatives::cle()}).
     *
     * @return array{disponible: bool, total: int, joueurs: list<array<string, mixed>>}
     */
    public function visibles(Visiteur $demandeur, mixed $exposition = null, mixed $recherche = null, mixed $interactif = null): array
    {
        $etat = $this->etat();
        if (null === $etat) {
            return ['disponible' => false, 'total' => 0, 'joueurs' => []];
        }
        $exposition = self::uuid($exposition);
        $interactif = self::uuid($interactif);
        $moi = $demandeur->getId()->toRfc4122();
        $ids = [];
        foreach ($etat['lieux'] as $id => $lieu) {
            if ($id !== $moi && (null === $exposition || \in_array($exposition, $lieu['expositions'], true))
                && (null === $interactif || \in_array($interactif, $lieu['interactifs'], true))) {
                $ids[] = $id;
            }
        }
        if ([] === $ids) {
            return ['disponible' => true, 'total' => 0, 'joueurs' => []];
        }
        /** @var list<Visiteur> $visiteurs */
        $visiteurs = $this->montres($ids);
        $recherche = \is_string($recherche) ? mb_strtolower(trim($recherche)) : '';
        $enPartie = $this->parties->visiteursEnPartie();
        $joueurs = [];
        foreach ($visiteurs as $visiteur) {
            $profil = $this->profils->lire($visiteur);
            if ('' !== $recherche && !self::commencePar($profil['pseudo'], $recherche)) {
                continue;
            }
            $id = $visiteur->getId()->toRfc4122();
            // Jamais l'identifiant du visiteur : une clé propre au demandeur, pour l'inviter (#426)
            $joueurs[] = [
                'cle' => InvitationsNominatives::cle($this->secret, $moi, $id),
                'pseudo' => $profil['pseudo'],
                'avatar' => $profil['avatar'],
                'avatarReglages' => $profil['avatarReglages'],
                'expositions' => $etat['lieux'][$id]['expositions'],
                'interactifs' => $etat['lieux'][$id]['interactifs'],
                'etapes' => $etat['lieux'][$id]['etapes'],
                'enPartie' => \array_key_exists($id, $enPartie),
                'partie' => $enPartie[$id] ?? null, // interactif de la partie en cours
            ];
        }
        $ordre = new \Collator('fr_FR'); // « Élise » avec les E
        usort($joueurs, static fn (array $a, array $b) => $ordre->compare($a['pseudo'], $b['pseudo']));

        return ['disponible' => true, 'total' => \count($joueurs), 'joueurs' => \array_slice($joueurs, 0, self::LIMITE)];
    }

    /**
     * Joueur désigné par une clé de {@see visibles()} pour `$demandeur` (#426) : seulement s'il est encore présent, se
     * montre toujours aux autres et a un compte actif. Rend son identifiant et son pseudo, ou null.
     *
     * @return array{visiteur: string, pseudo: string}|null
     */
    public function invitable(string $demandeur, string $cle): ?array
    {
        $etat = $this->etat();
        if (null === $etat || 1 !== preg_match('/^[0-9a-f]{32}$/', $cle)) {
            return null;
        }
        foreach (array_keys($etat['lieux']) as $id) {
            $id = (string) $id;
            if ($id !== $demandeur && hash_equals(InvitationsNominatives::cle($this->secret, $demandeur, $id), $cle)) {
                $visiteur = $this->montres([$id])[0] ?? null;

                return null === $visiteur ? null : ['visiteur' => $id, 'pseudo' => $this->profils->lire($visiteur)['pseudo']];
            }
        }

        return null;
    }

    /**
     * Comptes actifs qui se montrent aux autres, parmi `$ids`.
     *
     * @param list<string> $ids
     *
     * @return list<Visiteur>
     */
    private function montres(array $ids): array
    {
        return $this->em->createQueryBuilder()->select('v')->from(Visiteur::class, 'v')
            ->where('v.id IN (:ids)')->andWhere('v.montrer_aux_autres = true')->andWhere('v.type = :compte')->andWhere('v.is_active = true')
            ->setParameter('ids', $ids, ArrayParameterType::STRING)->setParameter('compte', CompteVisiteur::TYPE)
            ->getQuery()->getResult();
    }

    /**
     * Relit la présence et publie les nombres sur le canal s'ils ont changé depuis la dernière publication (tâche
     * planifiée). Renvoie vrai si une publication a eu lieu.
     */
    public function publier(): bool
    {
        $etat = $this->etat(true);
        if (null === $etat) {
            return false;
        }
        $nombres = $this->nombres();
        unset($nombres['disponible']);
        $empreinte = md5((string) json_encode($nombres));
        $publiee = $this->cache->get(self::CACHE_PUBLIE, static fn () => '');
        if ($publiee === $empreinte) {
            return false;
        }
        $this->cache->delete(self::CACHE_PUBLIE);
        $this->cache->get(self::CACHE_PUBLIE, static fn () => $empreinte);

        return null !== $this->tempsReel->publier(self::TOPIC, 'presence.nombres', $nombres);
    }

    /** Exposition enregistrée, ni finie ni en préparation (comme le catalogue du portail) ? */
    private function expositionOuverte(string $id): bool
    {
        return false !== $this->em->getConnection()->fetchOne(
            'SELECT 1 FROM exposition WHERE id = ? AND NOT en_preparation AND (end_at IS NULL OR end_at >= ?)',
            [$id, (new \DateTimeImmutable('today'))->format('Y-m-d H:i:s')],
        );
    }

    private function interactifConnu(string $id): bool
    {
        return false !== $this->em->getConnection()->fetchOne('SELECT 1 FROM interactif WHERE id = ?', [$id]);
    }

    /** Étape d'un lancement qui vaut encore, pour cet interactif ; null sinon (aperçu de l'admin, sans étape, compris). */
    private function etapeDuLancement(mixed $lancement, ?string $interactif): ?string
    {
        if (null === $interactif || !\is_string($lancement) || 1 !== preg_match('/^[0-9a-f]{48}$/', $lancement)) {
            return null;
        }

        return self::uuid($this->em->getConnection()->fetchOne(
            'SELECT parcours_interactif_id FROM launch_token WHERE token = ? AND interactif_id = ? AND expires_at > ? AND reglages_essayes IS NULL',
            [$lancement, $interactif, (new \DateTimeImmutable())->format('Y-m-d H:i:s')],
        ));
    }

    /**
     * Repères séparés par des virgules ; ce qui n'en est pas un est ignoré.
     *
     * @return list<string>
     */
    private static function reperes(mixed $liste): array
    {
        $reperes = \is_string($liste) ? \array_slice(explode(',', $liste), 0, self::REPERES_MAX) : [];

        return array_values(array_filter($reperes, static fn (string $r) => 1 === preg_match('/^[0-9a-f]{'.self::REPERE.'}$/', $r)));
    }

    /** Empreinte de l'adresse (IPv6 : son réseau /64), courte et sans retour possible à l'adresse. */
    private function source(?string $adresse): string
    {
        $binaire = null === $adresse ? false : @inet_pton($adresse);
        $reseau = false === $binaire ? '' : (16 === \strlen($binaire) ? substr($binaire, 0, 8) : $binaire);

        return substr(hash_hmac('sha256', 'presence|'.$reseau, $this->secret), 0, 16);
    }

    /** Le pseudo commence-t-il par la recherche, ou l'un de ses mots ? */
    private static function commencePar(string $pseudo, string $recherche): bool
    {
        foreach (preg_split('/[\s\-_.]+/u', mb_strtolower($pseudo)) ?: [] as $mot) {
            if (str_starts_with($mot, $recherche)) {
                return true;
            }
        }

        return str_starts_with(mb_strtolower($pseudo), $recherche);
    }

    private static function uuid(mixed $valeur): ?string
    {
        return \is_string($valeur) && Uuid::isValid($valeur) ? Uuid::fromString($valeur)->toRfc4122() : null;
    }
}
