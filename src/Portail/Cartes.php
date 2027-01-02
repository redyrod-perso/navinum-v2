<?php

namespace App\Portail;

use App\Entity\Exposition;
use App\Entity\Parcours;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

/**
 * Données de la vue « en carte » (#874), livrées avec Navinum : en ajouter, c'est ajouter des fichiers, jamais du code.
 * Format : `public/cartes/README.md`.
 *
 * - **Fonds** : `public/cartes/fonds/<clé>/`, `carte.json` (nom, cadre, projection, crédits), relief et images ;
 * - **Repères** : `public/cartes/reperes/<clé>.json`, un petit monument en volumes simples.
 */
final readonly class Cartes
{
    /** Fichiers d'un fond, chargés par la page (assets/portail/carte). */
    public const FICHIERS = ['terre' => 'terre.webp', 'traits' => 'traits.webp', 'hauteurs' => 'hauteurs.bin', 'fixe' => 'fixe.webp'];

    /** Repère d'un lieu qui n'en choisit pas. */
    public const SANS_REPERE = 'maisons';

    /** Identifiant, dans la page, du lieu « Bientôt » (#877) : il n'en a pas d'autre. */
    public const BIENTOT = 'bientot';

    private const CLE = '/^[a-z0-9]+(-[a-z0-9]+)*$/D';

    public function __construct(#[Autowire('%kernel.project_dir%/public/cartes')] private string $dossier)
    {
    }

    /** @return array<string, string> nom par clé, dans l'ordre des noms */
    public function fonds(): array
    {
        return $this->noms(glob($this->dossier.'/fonds/*/carte.json') ?: [], static fn (string $f): string => basename(\dirname($f)));
    }

    /** @return array<string, string> nom par clé, dans l'ordre des noms ; sans {@see SANS_REPERE} */
    public function reperes(): array
    {
        return array_diff_key($this->noms(glob($this->dossier.'/reperes/*.json') ?: [], static fn (string $f): string => basename($f, '.json')), [self::SANS_REPERE => true]);
    }

    /** @return array<string, mixed>|null contenu de son `carte.json` ; null : fond inconnu */
    public function fond(?string $cle): ?array
    {
        return $this->lire('fonds/%s/carte.json', $cle);
    }

    /** @return list<list<mixed>>|null formes à dessiner ; null : repère inconnu */
    public function repere(?string $cle): ?array
    {
        return $this->lire('reperes/%s.json', $cle)['formes'] ?? null;
    }

    /**
     * Adresses des fichiers d'un fond. `v` change avec eux : le navigateur peut donc les garder longtemps.
     *
     * @return array<string, string> par nom de {@see FICHIERS}
     */
    public function adresses(string $cle): array
    {
        return array_map(function (string $fichier) use ($cle): string {
            $chemin = $this->dossier."/fonds/$cle/$fichier";

            return "/cartes/fonds/$cle/$fichier?v=".hash('crc32b', @filemtime($chemin).'-'.@filesize($chemin));
        }, self::FICHIERS);
    }

    /** Le parcours a-t-il sa place sur ce fond ? */
    public function place(?string $fond, ?float $latitude, ?float $longitude): bool
    {
        $bornes = null === $latitude || null === $longitude ? null : $this->fond($fond)['bornes'] ?? null;

        return null !== $bornes && $latitude >= $bornes['sud'] && $latitude <= $bornes['nord'] && $longitude >= $bornes['ouest'] && $longitude <= $bornes['est'];
    }

    /** @return list<Parcours> parcours d'une exposition en carte sans place sur son fond : signalés dans l'admin, seulement dans la liste pour le visiteur */
    public function sansPlace(Exposition $exposition): array
    {
        return !$exposition->estEnCarte() ? [] : array_values(array_filter(
            $exposition->getParcours()->toArray(),
            fn (Parcours $p): bool => !$this->place($exposition->getFondCarte(), $p->getLatitude(), $p->getLongitude()),
        ));
    }

    /**
     * Ce qu'il faut à la page d'une exposition en carte (#876).
     *
     * @param array<string, mixed> $expo exposition du catalogue
     *
     * @return array{fond: array{carte: array<string, mixed>, adresses: array<string, string>, reperes: array<string, mixed>}, lieux: list<array<string, mixed>>, ailleurs: list<array<string, mixed>>}|null
     *                                                                                                                                                                                                        `lieux` : parcours posés sur la carte, et au bout du tour le lieu « Bientôt » (sans jeu) ; `ailleurs` : sans place ; null : exposition en chemin, fond inconnu ou aucun parcours à poser, montrée en chemin
     */
    public function page(array $expo): ?array
    {
        $carte = 'carte' === $expo['affichage'] ? $this->fond($expo['fondCarte']) : null;
        $lieux = $ailleurs = [];
        foreach ($expo['parcours'] as $parcours) {
            if ($this->place($expo['fondCarte'], $parcours['latitude'], $parcours['longitude'])) {
                $lieux[] = $parcours;
            } else {
                $ailleurs[] = $parcours;
            }
        }
        if (null === $carte || [] === $lieux) {
            return null;
        }
        $bientot = $expo['bientot'] ?? null;
        if (null !== $bientot && $this->place($expo['fondCarte'], $bientot['latitude'], $bientot['longitude'])) { // au bout du tour, sans jeu
            $lieux[] = ['id' => self::BIENTOT, 'libelle' => $bientot['nom'], 'etapes' => []] + $bientot;
        }
        $reperes = [];
        foreach ([self::SANS_REPERE, ...array_column($lieux, 'repere')] as $cle) {
            $reperes[$cle ?? self::SANS_REPERE] ??= $this->repere($cle) ?? [];
        }

        return [
            'fond' => ['carte' => array_diff_key($carte, ['libelle' => 0, 'credits' => 0]), 'adresses' => $this->adresses($expo['fondCarte']), 'reperes' => $reperes],
            'lieux' => $lieux,
            'ailleurs' => $ailleurs,
        ];
    }

    /** @return array<string, mixed>|null */
    private function lire(string $modele, ?string $cle): ?array
    {
        $fichier = $this->dossier.'/'.\sprintf($modele, $cle);
        if (null === $cle || 1 !== preg_match(self::CLE, $cle) || !is_file($fichier)) {
            return null;
        }
        $contenu = json_decode((string) file_get_contents($fichier), true);

        return \is_array($contenu) ? $contenu : null;
    }

    /**
     * @param list<string>             $fichiers
     * @param callable(string): string $cle
     *
     * @return array<string, string>
     */
    private function noms(array $fichiers, callable $cle): array
    {
        $noms = [];
        foreach ($fichiers as $fichier) {
            $contenu = json_decode((string) file_get_contents($fichier), true);
            $noms[$cle($fichier)] = $contenu['libelle'] ?? $cle($fichier);
        }
        asort($noms);

        return $noms;
    }
}
