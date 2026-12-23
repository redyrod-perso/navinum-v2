<?php

namespace App\Incidents;

use Psr\Clock\ClockInterface;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

/**
 * Lecture du journal des incidents (#564, écrit par {@see JournalIncidents}) pour Admin › Santé › Incidents des
 * interactifs : fichiers `incidents-AAAA-MM-JJ.log` du plus récent au plus ancien, chacun lu **depuis la fin** par
 * blocs, jamais chargé en entier. La lecture s'arrête au début de la période, ou après MAX_LIGNES lignes ou MAX_OCTETS
 * octets ; MAX_INCIDENTS incidents sont gardés au plus.
 *
 * Les incidents viennent de navigateurs, donc de n'importe qui : une ligne illisible (JSON coupé, champ d'un autre type,
 * ligne démesurée) est passée sans erreur, seuls les champs connus sont rendus, et l'affichage échappe tout. Les
 * filtres se comparent aux lignes lues : ils ne servent jamais à construire un nom de fichier.
 */
class LecteurIncidents
{
    public const MAX_LIGNES = 20_000;
    public const MAX_OCTETS = 20_000_000;
    /** Une ligne plus longue (le serveur en écrit de 600 octets environ) est passée sans être gardée en mémoire. */
    public const MAX_LIGNE = 16_384;
    public const MAX_INCIDENTS = 200;
    /** Types proposés dans le filtre, les plus fréquents : le nom vient du navigateur, leur nombre n'a pas de borne. */
    public const MAX_TYPES = 50;
    public const FUSEAU = 'Europe/Paris';
    private const BLOC = 65_536;

    public function __construct(
        #[Autowire('%kernel.logs_dir%')] private readonly string $dossierLogs,
        private readonly ClockInterface $clock,
    ) {
    }

    /**
     * Derniers incidents, le plus récent (heure de réception) en premier.
     *
     * @param int                            $jours      Période : ce jour (heure de Paris) et les `$jours - 1` précédents
     * @param (callable(?string): bool)|null $interactif Interactifs voulus, d'après l'identifiant de la ligne ; null : tous
     * @param string|null                    $type       Type (`module` de la ligne) voulu ; null : tous
     *
     * @return array{incidents: list<array<string, mixed>>, total: int, lus: int, perdus: int, interactifs: list<string>, types: list<string>, complet: bool}
     *               `total` : incidents qui passent les filtres ; `lus`, `perdus` (non gardés par un navigateur ou mal formés),
     *               `interactifs` et `types` : sur toute la période, sans les filtres ; `complet` : faux si une borne de lecture est atteinte
     */
    public function lire(int $jours, ?callable $interactif = null, ?string $type = null): array
    {
        $fuseau = new \DateTimeZone(self::FUSEAU);
        $debut = $this->clock->now()->setTimezone($fuseau)->setTime(0, 0)->modify(\sprintf('-%d days', max(1, $jours) - 1));
        $resultat = ['incidents' => [], 'total' => 0, 'lus' => 0, 'perdus' => 0, 'interactifs' => [], 'types' => [], 'complet' => true];
        $interactifs = $types = [];
        $lignes = $octets = 0;

        foreach ($this->fichiers($debut) as $fichier) {
            foreach (self::depuisLaFin($fichier) as $taille => $texte) {
                $octets += $taille;
                if (++$lignes > self::MAX_LIGNES || $octets > self::MAX_OCTETS) {
                    $resultat['complet'] = false;
                    break 2;
                }
                $ligne = null === $texte ? null : self::ligne($texte, $fuseau);
                if (null === $ligne || $ligne['recu'] < $debut) {
                    continue;
                }
                if (isset($ligne['perdus'])) {
                    $resultat['perdus'] += $ligne['perdus'];
                    continue;
                }
                ++$resultat['lus'];
                if (null !== $ligne['interactif']) {
                    $interactifs[$ligne['interactif']] = true;
                }
                $types[$ligne['type']] = ($types[$ligne['type']] ?? 0) + 1;
                if ((null !== $type && $type !== $ligne['type']) || (null !== $interactif && !$interactif($ligne['interactif']))) {
                    continue;
                }
                if (++$resultat['total'] <= self::MAX_INCIDENTS) {
                    $resultat['incidents'][] = $ligne;
                }
            }
        }
        arsort($types);
        $types = array_map('strval', \array_slice(array_keys($types), 0, self::MAX_TYPES));
        sort($types);

        return ['interactifs' => array_map('strval', array_keys($interactifs)), 'types' => $types] + $resultat;
    }

    /**
     * Fichiers du journal utiles à la période, du plus récent au plus ancien. Leur date est celle du serveur (UTC) :
     * un jour de marge couvre le décalage avec l'heure de Paris.
     *
     * @return list<string>
     */
    private function fichiers(\DateTimeImmutable $debut): array
    {
        $premier = $debut->modify('-1 day')->format('Y-m-d');
        $fichiers = array_filter(
            glob($this->dossierLogs.'/incidents-*.log') ?: [],
            static fn (string $f) => 1 === preg_match('/^incidents-(\d{4}-\d{2}-\d{2})\.log$/D', basename($f), $m) && $m[1] >= $premier,
        );
        rsort($fichiers);

        return $fichiers;
    }

    /**
     * Lignes d'un fichier, de la dernière à la première, lues par blocs depuis la fin. Clé : octets lus pour la
     * ligne ; valeur : son texte, ou null si elle dépasse MAX_LIGNE. Fichier absent ou illisible : rien.
     *
     * Une ligne démesurée est rendue par morceaux (null), pour que l'appelant compte ce qui est lu et s'arrête.
     *
     * @return \Generator<int, ?string>
     */
    private static function depuisLaFin(string $fichier): \Generator
    {
        $flux = is_file($fichier) ? @fopen($fichier, 'r') : false;
        if (false === $flux) {
            return;
        }
        try {
            fseek($flux, 0, \SEEK_END);
            $position = (int) ftell($flux);
            $reste = ''; // début de ligne pas encore complet : sa suite est dans le bloc précédent du fichier
            $tropLongue = false;
            while ($position > 0) {
                $taille = min(self::BLOC, $position);
                $position -= $taille;
                fseek($flux, $position);
                $morceaux = explode("\n", (string) stream_get_contents($flux, $taille).$reste);
                $reste = array_shift($morceaux);
                foreach (array_reverse($morceaux) as $ligne) {
                    if ('' !== $ligne || $tropLongue) {
                        yield \strlen($ligne) => $tropLongue || \strlen($ligne) > self::MAX_LIGNE ? null : $ligne;
                    }
                    $tropLongue = false;
                }
                if (\strlen($reste) > self::MAX_LIGNE) {
                    yield \strlen($reste) => null;
                    $reste = '';
                    $tropLongue = true;
                }
            }
            if ('' !== $reste && !$tropLongue) {
                yield \strlen($reste) => $reste;
            }
        } finally {
            fclose($flux);
        }
    }

    /**
     * Incident d'une ligne du journal (champs connus seulement, chacun du type attendu ou null), `{ recu, perdus }` pour
     * une ligne `incidents.perdus`, ou null si elle est illisible.
     *
     * @return array<string, mixed>|null
     */
    private static function ligne(string $texte, \DateTimeZone $fuseau): ?array
    {
        $ligne = json_decode($texte, true);
        $c = \is_array($ligne) ? ($ligne['context'] ?? null) : null;
        $recu = \is_array($ligne) ? self::date($ligne['datetime'] ?? null, $fuseau) : null;
        if (!\is_array($c) || null === $recu) {
            return null;
        }
        $texteDe = static fn (mixed $v): ?string => \is_string($v) && '' !== $v ? $v : null;
        $entier = static fn (mixed $v): ?int => \is_int($v) ? $v : null;
        if ('incidents.perdus' === ($ligne['message'] ?? null)) {
            return ['recu' => $recu, 'perdus' => max(0, $entier($c['perdus'] ?? null) ?? 0) + max(0, $entier($c['ignores'] ?? null) ?? 0)];
        }
        $type = $texteDe($c['module'] ?? null);
        $code = $texteDe($c['code'] ?? null);
        if ('incident' !== ($ligne['message'] ?? null) || null === $type || null === $code) {
            return null;
        }
        $appareil = \is_array($c['appareil'] ?? null) ? $c['appareil'] : [];

        return [
            'recu' => $recu,
            'type' => $type,
            'code' => $code,
            'nombre' => max(1, $entier($c['nombre'] ?? null) ?? 1),
            'message' => $texteDe($c['detail'] ?? null),
            'statut' => $entier($c['statut'] ?? null),
            'methode' => $texteDe($c['methode'] ?? null),
            'route' => $texteDe($c['route'] ?? null),
            'premiere' => self::date($c['premiere'] ?? null, $fuseau),
            'derniere' => self::date($c['derniere'] ?? null, $fuseau),
            'interactif' => \is_string($c['interactif'] ?? null) && '' !== $c['interactif'] ? strtolower($c['interactif']) : null,
            'versionInteractif' => $texteDe($c['versionInteractif'] ?? null),
            'versionLibrairie' => $texteDe($c['versionLibrairie'] ?? null),
            'appareil' => array_values(array_filter(array_map($texteDe, [$appareil['type'] ?? null, $appareil['systeme'] ?? null, $appareil['navigateur'] ?? null]))),
            'visiteur' => $texteDe($c['visiteur'] ?? null),
            'connexion' => $texteDe($c['connexion'] ?? null),
        ];
    }

    private static function date(mixed $valeur, \DateTimeZone $fuseau): ?\DateTimeImmutable
    {
        if (!\is_string($valeur) || 1 !== preg_match('/^\d{4}-\d{2}-\d{2}T[\d:.]{8,20}(?:Z|[+-]\d{2}:\d{2})$/D', $valeur)) {
            return null;
        }
        try {
            return (new \DateTimeImmutable($valeur))->setTimezone($fuseau);
        } catch (\Exception) {
            return null;
        }
    }
}
