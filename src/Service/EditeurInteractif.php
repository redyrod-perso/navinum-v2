<?php

namespace App\Service;

use App\Entity\Interactif;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

/**
 * Éditeur dédié fourni par un interactif (#411), ouvert dans l'admin quand le formulaire générique ne suffit pas.
 *
 * Le manifeste le déclare dans son schéma : `x-navinum.editeur: { "page": "editeur/index.html" }`, page livrée dans le
 * build du jeu. L'admin l'ouvre dans un onglet « Éditeur du jeu » de la configuration (interactif ou étape), dans un
 * `iframe` sur le sous-domaine des interactifs (autre origine que l'admin, aucun cookie de session). La page ne parle à
 * l'admin que par `postMessage` (`api.editeur` de la librairie), origines vérifiées des deux côtés : l'origine de
 * l'admin lui est passée dans l'adresse (`?admin=`). Ce qu'elle propose est reporté dans les onglets, et le serveur
 * valide toujours le tout avec le schéma à l'enregistrement.
 *
 * Secrets (`x-navinum.secret`) : l'éditeur les reçoit masqués `•••`, sauf si la déclaration le demande
 * (`"secrets": true`, #412) : un éditeur qui place les zones secrètes d'une scène doit les voir. Ils restent dans le
 * navigateur de l'administrateur (admin → page de l'éditeur → admin → serveur), jamais chez un joueur.
 *
 * Le socle ne connaît aucun jeu : seule la déclaration du manifeste ouvre l'onglet.
 */
final class EditeurInteractif
{
    public function __construct(
        private readonly MediasConfiguration $medias,
        #[Autowire('%kernel.project_dir%')] private readonly string $racine,
        #[Autowire('%env(INTERACTIFS_URL)%')] private readonly string $interactifsUrl,
    ) {
    }

    /** Page de l'éditeur déclarée par le schéma (chemin relatif au dossier du jeu), null sinon. */
    public static function page(array $schema): ?string
    {
        $page = $schema['x-navinum']['editeur']['page'] ?? null;

        return \is_string($page) && [] === self::erreurs($schema) ? $page : null;
    }

    /** L'éditeur reçoit-il les secrets en clair (`x-navinum.editeur.secrets: true`, #412) ? */
    public static function voitLesSecrets(array $schema): bool
    {
        return null !== self::page($schema) && true === ($schema['x-navinum']['editeur']['secrets'] ?? false);
    }

    /**
     * Erreurs de la déclaration `x-navinum.editeur` (import du manifeste) : un objet `{ "page": "<chemin>.html" }`, chemin
     * relatif au dossier du jeu, sans en sortir, et `"secrets": true|false` (facultatif, #412).
     *
     * @return list<string>
     */
    public static function erreurs(array $schema): array
    {
        if (!\array_key_exists('editeur', \is_array($schema['x-navinum'] ?? null) ? $schema['x-navinum'] : [])) {
            return [];
        }
        $editeur = $schema['x-navinum']['editeur'];
        if (!\is_array($editeur) || array_is_list($editeur) || [] !== array_diff(array_keys($editeur), ['page', 'secrets'])) {
            return ['x-navinum.editeur : un objet { "page": "editeur/index.html" } est attendu.'];
        }
        if (\array_key_exists('secrets', $editeur) && !\is_bool($editeur['secrets'])) {
            return ['x-navinum.editeur.secrets : true ou false attendu.'];
        }
        $erreur = self::erreurDePage($editeur['page'] ?? null);

        return null !== $erreur ? ['x-navinum.editeur.page : '.$erreur] : [];
    }

    /** Raison du refus d'une page déclarée (chemin relatif au dossier du jeu, sans en sortir), ou null. */
    public static function erreurDePage(mixed $page): ?string
    {
        if (!\is_string($page) || 1 !== preg_match('#^[A-Za-z0-9_-][A-Za-z0-9._/-]*\.html$#', $page)) {
            return 'chemin d\'une page .html du dossier du jeu attendu (ex. editeur/index.html).';
        }
        if (null !== ($erreur = MediasConfiguration::erreurChemin($page)) || str_contains($page, '//')) {
            return ($erreur ?? 'chemin invalide').'.';
        }

        return null;
    }

    /**
     * Ce que l'admin affiche dans l'onglet « Éditeur du jeu », null si l'interactif n'en déclare pas :
     * `adresse` de la page (avec l'origine de l'admin), `origine` attendue de ses messages, images proposées par la
     * médiathèque, `secrets` (secrets envoyés en clair à la page) ; ou `erreur` si la page ne peut pas être ouverte (interactif externe, page absente du build).
     *
     * @return array{page: string, adresse?: string, origine?: string, secrets?: bool, medias?: list<array{valeur: string, titre: string, adresse: string, type: ?string, id: ?string}>, erreur?: string}|null
     */
    public function vue(Interactif $interactif, ?array $schema, string $origineAdmin): ?array
    {
        $page = null !== $schema ? self::page($schema) : null;
        if (null === $page) {
            return null;
        }
        $ouverture = $this->ouvrir($interactif, $page, $origineAdmin, 'L\'éditeur du jeu', 'La page de l\'éditeur');
        if (isset($ouverture['erreur'])) {
            return ['page' => $page] + $ouverture;
        }

        return ['page' => $page] + $ouverture + [
            'secrets' => self::voitLesSecrets($schema),
            'medias' => $this->medias->catalogue($schema, $interactif),
        ];
    }

    /**
     * Ouverture d'une page du jeu dans un `iframe` de l'admin (éditeur dédié, aperçu #580) : son `adresse` (avec
     * l'origine de l'admin) et l'`origine` attendue de ses messages, ou l'`erreur` à afficher. `$quoi`, `$laPage` : début
     * des messages.
     *
     * @return array{adresse: string, origine: string}|array{erreur: string}
     */
    public function ouvrir(Interactif $interactif, string $page, string $origineAdmin, string $quoi, string $laPage): array
    {
        if (!$interactif->isHeberge()) {
            return ['erreur' => $quoi.' ne s\'ouvre que pour un interactif hébergé par Navinum.'];
        }
        // L'iframe a `allow-scripts allow-same-origin` : sur l'origine de l'admin, la page en sortirait (cookies, DOM)
        if (self::origine($this->interactifsUrl) === self::origine($origineAdmin)) {
            return ['erreur' => $quoi.' ne s\'ouvre que si les interactifs sont servis sur une autre origine que l\'admin (INTERACTIFS_URL).'];
        }
        $dossier = realpath($this->racine.'/public'.rtrim($interactif->getDossier(), '/'));
        $fichier = false !== $dossier ? realpath($dossier.'/'.$page) : false;
        if (false === $fichier || !str_starts_with($fichier, $dossier.\DIRECTORY_SEPARATOR) || !is_file($fichier)) {
            return ['erreur' => \sprintf('%s (%s) est absente du dossier du jeu : reconstruisez et réimportez l\'interactif.', $laPage, $page)];
        }

        return [
            'adresse' => rtrim($this->interactifsUrl, '/').$interactif->getDossier().$page.'?admin='.rawurlencode($origineAdmin),
            'origine' => self::origine($this->interactifsUrl),
        ];
    }

    /** `https://hote:port/chemin` → `https://hote:port`. */
    public static function origine(string $url): string
    {
        $p = parse_url($url);

        return ($p['scheme'] ?? 'http').'://'.($p['host'] ?? '').(isset($p['port']) ? ':'.$p['port'] : '');
    }
}
