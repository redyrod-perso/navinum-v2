<?php

namespace App\Service;

use App\Entity\Interactif;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Contracts\HttpClient\HttpClientInterface;

/**
 * Ressources lourdes des interactifs (#485) : fichiers trop gros pour le build commité (modèles 3D, relief…), servis
 * hors Git par un hôte réglable, `RESSOURCES_URL` (par défaut `/ressources` du sous-domaine des interactifs, dossier
 * `public/ressources/` non suivi ; en production, un stockage objet ou le serveur local d'un musée).
 *
 * Déclaration, à la racine du `configSchema` du manifeste (écrite par `bin/publier-ressources`) :
 *
 *     "x-navinum": { "ressources": { "<chemin logique>": { "fichier": "<nom-empreinte.ext>", "taille": 123, "sha256": "…" } } }
 *
 * Adresse d'un fichier : `<RESSOURCES_URL>/<identifiant de l'interactif>/<fichier>`. Le contexte de lancement en
 * donne la liste (`ressources`, chemin logique → adresse), lue par `api.ressources.url()` de la librairie.
 */
final class RessourcesLourdes
{
    /** Chemin logique : lettres, chiffres, « / », « . », « _ », « - », sans « .. » ni « / » au début. */
    private const CHEMIN = '#^(?!/)(?!.*\.\.)[A-Za-z0-9/._-]{1,200}$#';
    /** Nom de fichier publié : sans dossier, avec l'empreinte du contenu (8 caractères hexadécimaux). */
    private const FICHIER = '#^[A-Za-z0-9_-][A-Za-z0-9._-]{0,150}-[0-9a-f]{8}(\.[A-Za-z0-9]{1,10})?$#';

    public function __construct(
        private readonly HttpClientInterface $http,
        #[Autowire('%env(RESSOURCES_URL)%')] private readonly string $base,
        #[Autowire('%env(INTERACTIFS_URL)%')] private readonly string $interactifsUrl,
        #[Autowire('%kernel.project_dir%/public/ressources')] private readonly string $dossierLocal,
    ) {
    }

    /**
     * Erreurs de forme de la déclaration `x-navinum.ressources` (import du manifeste, champ « Configuration »).
     *
     * @return list<string>
     */
    public static function erreurs(array $schema): array
    {
        if (!\array_key_exists('ressources', \is_array($schema['x-navinum'] ?? null) ? $schema['x-navinum'] : [])) {
            return [];
        }
        $declaration = $schema['x-navinum']['ressources'];
        if (!\is_array($declaration) || ([] !== $declaration && array_is_list($declaration))) {
            return ['x-navinum.ressources : un objet { "<chemin logique>": { "fichier", "taille", "sha256" } } est attendu.'];
        }
        $erreurs = [];
        foreach ($declaration as $chemin => $r) {
            $chemin = (string) $chemin;
            if (1 !== preg_match(self::CHEMIN, $chemin)) {
                $erreurs[] = \sprintf('x-navinum.ressources : chemin logique « %s » refusé (lettres, chiffres, « / . _ - », sans « .. »).', $chemin);
                continue;
            }
            if (!\is_array($r) || !\is_string($r['fichier'] ?? null) || 1 !== preg_match(self::FICHIER, $r['fichier'])) {
                $erreurs[] = \sprintf('x-navinum.ressources.%s.fichier : nom publié attendu, sans dossier, avec son empreinte (« nom-1a2b3c4d.ext », bin/publier-ressources).', $chemin);
                continue;
            }
            if (!\is_int($r['taille'] ?? null) || $r['taille'] < 1) {
                $erreurs[] = \sprintf('x-navinum.ressources.%s.taille : nombre d\'octets attendu.', $chemin);
            }
            if (!\is_string($r['sha256'] ?? null) || 1 !== preg_match('#^[0-9a-f]{64}$#', $r['sha256'])) {
                $erreurs[] = \sprintf('x-navinum.ressources.%s.sha256 : empreinte SHA-256 en hexadécimal attendue.', $chemin);
            }
        }

        return $erreurs;
    }

    /**
     * Déclaration valide d'un schéma (vide si absente ou en erreur).
     *
     * @return array<string, array{fichier: string, taille: int, sha256: string}>
     */
    public static function declaration(array $schema): array
    {
        if ([] !== self::erreurs($schema) || !\is_array($schema['x-navinum']['ressources'] ?? null)) {
            return [];
        }

        return $schema['x-navinum']['ressources'];
    }

    /**
     * Adresses des ressources de l'interactif, par chemin logique (contexte de lancement).
     *
     * @return array<string, string>
     */
    public function urls(Interactif $interactif): array
    {
        $urls = [];
        foreach (self::declaration($this->schema($interactif)) as $chemin => $r) {
            $urls[$chemin] = $this->adresse($interactif, $r['fichier']);
        }

        return $urls;
    }

    /**
     * Problèmes des ressources déclarées : fichier absent, taille différente, CORS refusé à l'origine des interactifs.
     * Servies par Navinum (`RESSOURCES_URL` = `<INTERACTIFS_URL>/ressources`) : contrôle du fichier sur le disque
     * (même origine que l'interactif, pas de CORS) ; sinon, requête HEAD avec l'en-tête `Origin` des interactifs.
     *
     * @return list<string>
     */
    public function problemes(Interactif $interactif): array
    {
        $problemes = [];
        foreach (self::declaration($this->schema($interactif)) as $chemin => $r) {
            $probleme = $this->servieParNavinum()
                ? $this->problemeLocal($interactif, $r)
                : $this->problemeDistant($this->adresse($interactif, $r['fichier']), $r['taille']);
            if (null !== $probleme) {
                $problemes[] = \sprintf('%s, ressource « %s » : %s', $interactif->getLibelle(), $chemin, $probleme);
            }
        }

        return $problemes;
    }

    private function adresse(Interactif $interactif, string $fichier): string
    {
        return rtrim($this->base, '/').'/'.$interactif->getId()->toRfc4122().'/'.$fichier;
    }

    private function servieParNavinum(): bool
    {
        return rtrim($this->base, '/') === rtrim($this->interactifsUrl, '/').'/ressources';
    }

    /** @param array{fichier: string, taille: int} $r */
    private function problemeLocal(Interactif $interactif, array $r): ?string
    {
        $fichier = $this->dossierLocal.'/'.$interactif->getId()->toRfc4122().'/'.$r['fichier'];
        if (!is_file($fichier)) {
            return 'fichier absent de public/ressources (bin/publier-ressources).';
        }
        $taille = filesize($fichier);

        return $taille === $r['taille'] ? null : \sprintf('taille %d octets au lieu de %d.', $taille, $r['taille']);
    }

    private function problemeDistant(string $adresse, int $taille): ?string
    {
        $origine = self::origine($this->interactifsUrl);
        try {
            $reponse = $this->http->request('HEAD', $adresse, ['headers' => ['Origin' => $origine], 'timeout' => 10, 'max_redirects' => 3]);
            $statut = $reponse->getStatusCode();
            if (200 !== $statut) {
                return \sprintf('réponse %d de l\'hôte des ressources.', $statut);
            }
            $entetes = $reponse->getHeaders(false);
        } catch (\Throwable $e) {
            return 'hôte des ressources injoignable ('.$e->getMessage().').';
        }
        $recue = (int) ($entetes['content-length'][0] ?? -1);
        if ($recue !== $taille) {
            return \sprintf('taille %d octets au lieu de %d.', $recue, $taille);
        }
        $autorise = $entetes['access-control-allow-origin'][0] ?? null;

        return \in_array($autorise, ['*', $origine], true) ? null : \sprintf('CORS refusé à %s (règle CORS de l\'hôte à poser).', $origine);
    }

    /** Origine (schéma, hôte, port) d'une adresse. */
    public static function origine(string $adresse): string
    {
        $p = parse_url($adresse);

        return ($p['scheme'] ?? 'https').'://'.($p['host'] ?? '').(isset($p['port']) ? ':'.$p['port'] : '');
    }

    /** @return array<string, mixed> */
    private function schema(Interactif $interactif): array
    {
        $schema = json_decode((string) $interactif->getVariable(), true);

        return \is_array($schema) ? $schema : [];
    }
}
