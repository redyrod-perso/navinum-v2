<?php

namespace App\TempsReel;

/**
 * Chronologie d'une partie (#425) : assemble le journal `temps_reel` (publications, abonnements délivrés, présence,
 * et le journal des navigateurs) et les logs du hub Mercure (abonnés connectés et déconnectés) en une suite
 * d'événements datés, à l'heure de Paris. Utilisée par `app:temps-reel:chronologie` et par Admin › Santé › Chronologie
 * d'une partie (#448, journal seul : les logs du hub ne sont lisibles qu'en ligne de commande).
 *
 * La partie est désignée par son code (celui des joueurs), sa clé (topic `/navinum/parties/<cle>`) ou un début de
 * clé (8 caractères au moins). Un même code peut avoir servi à plusieurs parties d'un groupe : toutes ses clés sont
 * suivies. Le journal est lu ligne par ligne, en deux passages (#768) : les clés de la partie, puis ses événements ; seuls
 * ces derniers restent en mémoire, quelle que soit la taille des journaux. Rien de personnel n'est repris des logs du hub
 * (ni adresse IP, ni jeton).
 */
final class Chronologie
{
    public const FUSEAU = 'Europe/Paris';

    /** Préfixe des événements du journal du navigateur (`navigateur.connexion.ouverte`…) */
    public const PREFIXE_NAVIGATEUR = 'navigateur.';

    /** Logger du hub dans les logs de FrankenPHP (Caddy) */
    private const LOGGER_HUB = 'http.handlers.mercure';

    /**
     * @param iterable<string> $journal Lignes JSON du canal `temps_reel`, lues deux fois : un tableau ou {@see self::lignes()},
     *                                  pas un générateur
     * @param iterable<string> $hub     Lignes de logs de FrankenPHP (JSON, éventuellement précédées d'un horodatage)
     * @param list<string>     $ignorer Types de publication à ne pas montrer (ex. `partie.signal`, avec les bilans des
     *                                  signaux de chaque minute, #609 ; leurs refus restent)
     *
     * @return list<array{date: \DateTimeImmutable, source: string, connexion: ?string, joueur: ?string, texte: string}>
     */
    public static function assembler(string $partie, iterable $journal, iterable $hub = [], array $ignorer = []): array
    {
        $partie = trim($partie);
        // Premier passage : une ligne sans le code peut précéder celle qui relie sa clé à la partie
        $cles = self::cles($partie, self::decoder($journal, [$partie]));

        $evenements = [];
        foreach ([] === $cles ? [] : self::decoder($journal, $cles) as $ligne) {
            $c = $ligne['context'];
            $publie = match ($c['evenement'] ?? null) {
                'publication' => $c['type'] ?? null,
                'signaux' => 'partie.signal',
                default => null,
            };
            if (!\in_array($c['cle'] ?? null, $cles, true) || (null !== $publie && \in_array($publie, $ignorer, true))) {
                continue;
            }
            $navigateur = str_starts_with((string) ($ligne['message'] ?? ''), self::PREFIXE_NAVIGATEUR);
            try {
                // Navigateur : heure de l'événement (horloge commune), pas celle de la réception du lot
                $date = new \DateTimeImmutable($navigateur && \is_string($c['date'] ?? null) ? $c['date'] : $ligne['datetime']);
            } catch (\Exception) {
                continue;
            }
            $evenements[] = self::evenement($date, $navigateur ? 'navigateur' : 'serveur', $c, $navigateur ? self::decrireNavigateur($c) : self::decrire($c));
        }
        foreach ($hub as $texte) {
            $evenement = self::ligneDuHub($texte, $cles);
            if (null !== $evenement) {
                $evenements[] = $evenement;
            }
        }
        usort($evenements, static fn (array $a, array $b) => $a['date'] <=> $b['date']);

        return $evenements;
    }

    /**
     * Fichiers du journal `temps_reel` d'un dossier de logs (`temps_reel*.log`, rotation quotidienne), du plus ancien au
     * plus récent.
     *
     * @return list<string>
     */
    public static function journaux(string $dossierLogs): array
    {
        $fichiers = glob($dossierLogs.'/temps_reel*.log') ?: [];
        sort($fichiers);

        return $fichiers;
    }

    /**
     * Lignes des fichiers donnés (« - » : entrée standard), lues au fil de l'eau ; un fichier illisible est passé.
     *
     * @param list<string> $fichiers
     */
    public static function lignes(array $fichiers): LignesFichiers
    {
        return new LignesFichiers($fichiers);
    }

    /**
     * Ajoute à chaque événement son `acteur` : le pseudo du joueur dans la partie, sinon celui vu ailleurs pour la même
     * connexion (un événement du hub ou du navigateur n'a que la connexion), sinon l'identifiant de connexion (appareil).
     *
     * @param list<array{date: \DateTimeImmutable, source: string, connexion: ?string, joueur: ?string, texte: string}> $evenements
     *
     * @return list<array{date: \DateTimeImmutable, source: string, connexion: ?string, joueur: ?string, texte: string, acteur: ?string}>
     */
    public static function avecActeurs(array $evenements): array
    {
        $pseudos = [];
        foreach ($evenements as $e) {
            if (null !== $e['connexion'] && null !== $e['joueur']) {
                $pseudos[$e['connexion']] ??= $e['joueur'];
            }
        }

        return array_map(static fn (array $e) => $e + ['acteur' => $e['joueur'] ?? (null === $e['connexion'] ? null : ($pseudos[$e['connexion']] ?? $e['connexion']))], $evenements);
    }

    /**
     * Clés des parties désignées par `$partie` : code (lignes qui portent ce code), clé entière ou début de clé.
     *
     * @param iterable<array<string, mixed>> $lignes Lignes décodées
     *
     * @return list<string>
     */
    public static function cles(string $partie, iterable $lignes): array
    {
        $partie = trim($partie);
        if (1 === preg_match('/^[0-9a-f]{64}$/', $partie)) {
            return [$partie];
        }
        $cles = [];
        foreach ($lignes as $ligne) {
            $cle = $ligne['context']['cle'] ?? null;
            if (!\is_string($cle)) {
                continue;
            }
            $code = $ligne['context']['partie'] ?? null;
            $parCode = \is_string($code) && 0 === strcasecmp($code, $partie);
            $parDebut = \strlen($partie) >= 8 && 1 === preg_match('/^[0-9a-f]+$/', $partie) && str_starts_with($cle, $partie);
            if ($parCode || $parDebut) {
                $cles[$cle] = true;
            }
        }

        return array_keys($cles);
    }

    /** @param list<string> $cles */
    private static function ligneDuHub(string $texte, array $cles): ?array
    {
        $ligne = self::json($texte);
        if (null === $ligne || self::LOGGER_HUB !== ($ligne['logger'] ?? null) || !\is_array($ligne['subscriber'] ?? null) || !is_numeric($ligne['ts'] ?? null)) {
            return null;
        }
        $abonne = $ligne['subscriber'];
        $topics = array_map(
            static fn ($t) => preg_replace('/^_deprecated_topic:/', '', (string) $t),
            \is_array($abonne['subscribed_matchers'] ?? null) ? $abonne['subscribed_matchers'] : ($abonne['topics'] ?? []),
        );
        $concerne = false;
        $connexion = null;
        foreach ($topics as $topic) {
            $cle = JournalTempsReel::cle($topic);
            $concerne = $concerne || (null !== $cle && \in_array($cle, $cles, true));
            if (str_starts_with($topic, JournalTempsReel::TOPIC_CONNEXION)) {
                $connexion = JournalTempsReel::connexion(substr($topic, \strlen(JournalTempsReel::TOPIC_CONNEXION)));
            }
        }
        if (!$concerne) {
            return null;
        }
        $date = \DateTimeImmutable::createFromFormat('U.u', \sprintf('%.6F', (float) $ligne['ts']));
        if (false === $date) {
            return null;
        }
        $id = self::court((string) ($abonne['id'] ?? '?'));
        $dernier = (string) ($abonne['last_event_id'] ?? '');
        $texte = match ($ligne['msg'] ?? null) {
            'New subscriber' => \sprintf('abonné %s connecté, Last-Event-ID : %s', $id, '' === $dernier ? 'aucun' : self::court($dernier)),
            'Subscriber disconnected' => \sprintf('abonné %s déconnecté', $id),
            default => \sprintf('%s (abonné %s)', (string) ($ligne['msg'] ?? '?'), $id),
        };

        return self::evenement($date, 'hub', ['connexion' => $connexion], $texte);
    }

    /** Texte d'une ligne du journal `temps_reel`. */
    private static function decrire(array $c): string
    {
        $echec = false === ($c['ok'] ?? null) ? ' — ÉCHEC'.(isset($c['erreur']) ? ' ('.$c['erreur'].')' : '').(isset($c['statut']) ? ' (HTTP '.$c['statut'].')' : '') : '';
        $duree = isset($c['duree_ms']) ? \sprintf(', %s ms', $c['duree_ms']) : '';
        $route = isset($c['route']) ? ' ['.$c['route'].']' : '';

        return match ($c['evenement'] ?? null) {
            'publication' => \sprintf('publication %s%s%s%s%s', $c['type'] ?? '?', isset($c['taille']) ? ', '.$c['taille'].' octets' : '', $duree,
                isset($c['id']) ? ', id '.self::court((string) $c['id']) : '', $route).$echec,
            'abonnement' => 'jeton d\'abonnement délivré'.(true === ($c['presence'] ?? null) ? ' (avec présence)' : '').$route,
            'presence' => 'présence lue'.(\is_array($c['abonnes'] ?? null) ? ' : '.(implode(', ', array_map('strval', $c['abonnes'])) ?: 'personne') : '').$duree.$route.$echec,
            'signaux' => self::decrireBilan($c),
            'signal.refuse' => \sprintf('signal %s refusé : plus d\'un par %s ms', $c['type'] ?? '?', $c['intervalle'] ?? '?'),
            default => (string) ($c['evenement'] ?? '?').self::details($c).$echec,
        };
    }

    /** Bilan des signaux d'un joueur sur une minute (#609, {@see \App\Partie\JournalSignaux}). */
    private static function decrireBilan(array $c): string
    {
        $heure = static function (mixed $date): string {
            try {
                return \is_string($date) ? (new \DateTimeImmutable($date))->setTimezone(new \DateTimeZone(self::FUSEAU))->format('H:i:s') : '?';
            } catch (\Exception) {
                return '?';
            }
        };
        $types = [];
        foreach (\is_array($c['types'] ?? null) ? $c['types'] : [] as $type => $nombre) {
            $types[] = $type.' '.$nombre;
        }

        return \sprintf('signaux de %s à %s : %d%s%s%s%s', $heure($c['de'] ?? null), $heure($c['a'] ?? null), $c['acceptes'] ?? 0,
            [] === $types ? '' : ' ('.implode(', ', $types).')',
            isset($c['refus']) ? \sprintf(', %d refusé%s', $c['refus'], $c['refus'] > 1 ? 's' : '') : '',
            isset($c['echecs']) ? \sprintf(', %d en échec', $c['echecs']) : '',
            isset($c['lentes']) ? \sprintf(', %d lent%s', $c['lentes'], $c['lentes'] > 1 ? 's' : '') : '');
    }

    /** Champs propres à un événement inconnu. */
    private static function details(array $c): string
    {
        $autres = array_diff_key($c, array_flip(['evenement', 'cle', 'topic', 'partie', 'connexion', 'route', 'emetteur', 'ok', 'erreur']));

        return [] === $autres ? '' : ' '.json_encode($autres, \JSON_UNESCAPED_UNICODE | \JSON_UNESCAPED_SLASHES);
    }

    /** Texte d'un événement du navigateur : son nom, ses données, et s'il a été reçu hors délai ou sans ses données. */
    private static function decrireNavigateur(array $c): string
    {
        $texte = substr((string) ($c['evenement'] ?? '?'), \strlen(self::PREFIXE_NAVIGATEUR));
        if (\is_array($c['donnees'] ?? null)) {
            $texte .= ' '.json_encode($c['donnees'], \JSON_UNESCAPED_UNICODE | \JSON_UNESCAPED_SLASHES);
        }

        return $texte.(true === ($c['decale'] ?? null) ? ' (heure de réception)' : '').(true === ($c['tronque'] ?? null) ? ' (données trop longues, omises)' : '');
    }

    private static function evenement(\DateTimeImmutable $date, string $source, array $c, string $texte): array
    {
        return [
            'date' => $date->setTimezone(new \DateTimeZone(self::FUSEAU)),
            'source' => $source,
            'connexion' => \is_string($c['connexion'] ?? null) ? $c['connexion'] : null,
            'joueur' => \is_string($c['emetteur'] ?? null) ? $c['emetteur'] : null,
            'texte' => $texte,
        ];
    }

    /**
     * Identifiant raccourci pour la lecture : ses 12 derniers caractères (la partie aléatoire d'un UUID v7, les premiers
     * n'étant que l'heure), assez pour relier un Last-Event-ID à sa publication.
     */
    public static function court(string $id): string
    {
        $id = preg_replace('/^urn:uuid:/', '', $id);

        return \strlen($id) > 12 ? '…'.substr($id, -12) : $id;
    }

    /**
     * Lignes décodées du journal, une à la fois. Seules celles dont le texte contient l'un des `$termes` sont décodées
     * (casse ignorée) : un code ou une clé alphanumérique s'écrit tel quel en JSON ; un autre terme n'écarte rien.
     *
     * @param iterable<string> $journal
     * @param list<string>     $termes
     *
     * @return \Generator<array<string, mixed>>
     */
    private static function decoder(iterable $journal, array $termes): \Generator
    {
        $filtrer = array_all($termes, static fn (string $t) => ctype_alnum($t));
        foreach ($journal as $texte) {
            if ($filtrer && !array_any($termes, static fn (string $t) => false !== stripos($texte, $t))) {
                continue;
            }
            $ligne = self::json($texte);
            if (null !== $ligne && \is_array($ligne['context'] ?? null) && \is_string($ligne['datetime'] ?? null)) {
                yield $ligne;
            }
        }
    }

    /** Objet JSON d'une ligne (préfixe éventuel, ex. horodatage de `docker logs -t`, ignoré), sinon null. */
    private static function json(string $texte): ?array
    {
        $debut = strpos($texte, '{');
        if (false === $debut) {
            return null;
        }
        $donnees = json_decode(substr($texte, $debut), true);

        return \is_array($donnees) ? $donnees : null;
    }
}
