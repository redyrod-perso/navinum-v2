<?php

namespace App\Portail;

use App\Entity\Media;
use App\Entity\ParcoursInteractif;
use App\Service\AdressesMedias;
use App\Service\MediasConfiguration;
use App\Service\ParcoursSchema;
use Doctrine\ORM\EntityManagerInterface;

/**
 * Fiche d'un jeu sur le portail (#705) : les textes et l'image de son affiche, puis les étapes du chemin en pointillés et
 * son arrivée. Une fiche est une donnée, en texte simple : jamais de HTML.
 *
 * Livrée par le jeu, à la racine de son `configSchema` (images : chemins relatifs au dossier de l'interactif) :
 * "x-navinum": { "fiche": {
 *   "sousTitre": "vers 1880", "duree": "De 15 à 45 min", "texte": "…",
 *   "image": { "fichier": "fiche/affiche.webp", "texteAlternatif": "…" },
 *   "etapes": [{ "titre": "…", "texte": "…", "image": { "fichier": "…", "texteAlternatif": "…" } }],   // 0 à 4
 *   "arrivee": { "titre": "…", "texte": "…", "image": { … } },
 *   "champ": "lieux.nom",                      // facultatif : champ de la configuration qui dit quel contenu est joué
 *   "versions": { "<valeur du champ>": { … } } // les mêmes clés ; ce qu'une version ne dit pas vient de la fiche commune
 * } }
 *
 * Réglée par le musée sur l'étape (`ParcoursInteractif.fiche`), champ par champ ; ce qui n'y est pas suit le jeu :
 * { "sousTitre", "duree", "texte", "etapes": [{ "titre", "texte", "image": "/medias/…", "cachee": true }], "arrivee": { … } }
 * Une étape du chemin y est désignée par son rang. L'image de l'affiche est celle de l'étape (#650).
 *
 * Ordre de choix, pour chaque champ : le musée, le jeu, puis la description et l'image de l'interactif.
 */
final class Fiches
{
    public const ETAPES_MAX = 4;
    /** Longueur maximale des textes de l'affiche. */
    public const AFFICHE = ['sousTitre' => 40, 'duree' => 40, 'texte' => 500];
    /** Longueur maximale des textes d'une étape du chemin et de l'arrivée. */
    public const ETAPE = ['titre' => 60, 'texte' => 240];
    public const TEXTE_ALTERNATIF_MAX = 255;
    /** Au-delà, une image ralentit la fiche sur un téléphone : refusée dans un manifeste, signalée dans l'admin. */
    public const POIDS_MAX = 600 * 1024;

    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly AdressesMedias $adresses,
        private readonly MediasConfiguration $medias,
    ) {
    }

    /**
     * Fiche à montrer pour une étape, tous les choix faits, adresses absolues. `image` null : ni le musée ni le jeu n'en
     * donnent pour l'affiche.
     *
     * @param array<string, string> $textes textes alternatifs par adresse de la médiathèque
     *
     * @return array{sousTitre: ?string, duree: ?string, texte: ?string, image: ?array{adresse: string, texteAlternatif: string}, etapes: list<array{titre: string, texte: ?string, image: ?array{adresse: string, texteAlternatif: string}}>, arrivee: ?array{titre: string, texte: ?string, image: ?array{adresse: string, texteAlternatif: string}}}
     */
    public function pourEtape(ParcoursInteractif $etape, array $textes = []): array
    {
        $livree = $this->livree($etape);
        $musee = $etape->getFiche() ?? [];
        $image = fn (string $adresse): array => ['adresse' => (string) $this->adresses->absolue($adresse), 'texteAlternatif' => $textes[$adresse] ?? ''];
        $etapes = [];
        for ($i = 0; $i < self::ETAPES_MAX; ++$i) {
            $etapes[] = self::fusionner($livree['etapes'][$i] ?? null, $musee['etapes'][$i] ?? [], $image);
        }

        return [
            'sousTitre' => $musee['sousTitre'] ?? $livree['sousTitre'],
            'duree' => $musee['duree'] ?? $livree['duree'],
            'texte' => $musee['texte'] ?? $livree['texte'],
            'image' => null === $etape->getImage() ? $livree['image'] : $image($etape->getImage()),
            'etapes' => array_values(array_filter($etapes)),
            'arrivee' => self::fusionner($livree['arrivee'], $musee['arrivee'] ?? [], $image),
        ];
    }

    /**
     * Fiche livrée par le jeu pour la configuration de cette étape, sans les réglages du musée. Déclaration absente ou qui
     * n'est plus acceptée : rien.
     *
     * @return array{sousTitre: ?string, duree: ?string, texte: ?string, image: ?array{adresse: string, texteAlternatif: string}, etapes: list<array{titre: string, texte: ?string, image: ?array{adresse: string, texteAlternatif: string}}>, arrivee: ?array{titre: string, texte: ?string, image: ?array{adresse: string, texteAlternatif: string}}}
     */
    public function livree(ParcoursInteractif $etape): array
    {
        $schema = $etape->getInteractif()->getConfigSchema() ?? [];
        $fiche = self::declaree($schema);
        if (null === $fiche || [] !== self::erreursDuSchema($schema)) {
            $fiche = [];
        }
        if (isset($fiche['champ'])) {
            $valeurs = array_values(array_unique(self::valeurs($etape->getEffectiveConfig(), explode('.', $fiche['champ']))));
            // Plusieurs contenus dans la même étape : aucune version ne les dit tous, la fiche commune reste
            $fiche = array_replace($fiche, 1 === \count($valeurs) ? $fiche['versions'][$valeurs[0]] ?? [] : []);
        }
        $dossier = $this->medias->adresseDossier($etape->getInteractif());
        $image = static fn (?array $image): ?array => null === $image || null === $dossier ? null
            : ['adresse' => $dossier.$image['fichier'], 'texteAlternatif' => trim($image['texteAlternatif'] ?? '')];
        $bloc = static fn (array $bloc): array => ['titre' => trim($bloc['titre']), 'texte' => trim($bloc['texte']), 'image' => $image($bloc['image'] ?? null)];
        $texte = static fn (string $cle): ?string => trim($fiche[$cle] ?? '') ?: null;

        return [
            'sousTitre' => $texte('sousTitre'),
            'duree' => $texte('duree'),
            'texte' => $texte('texte'),
            'image' => $image($fiche['image'] ?? null),
            'etapes' => array_map($bloc, $fiche['etapes'] ?? []),
            'arrivee' => isset($fiche['arrivee']) ? $bloc($fiche['arrivee']) : null,
        ];
    }

    /**
     * Réglages du musée sans leurs champs vides : un champ vide suit le jeu. Null s'il ne reste rien.
     *
     * @param array<string, mixed>|null $fiche
     *
     * @return array<string, mixed>|null
     */
    public static function nettoyer(?array $fiche): ?array
    {
        $propre = static fn (array $valeurs): array => array_filter(
            array_map(static fn (mixed $v): mixed => \is_string($v) ? trim(str_replace("\r\n", "\n", $v)) : $v, $valeurs),
            static fn (mixed $v): bool => !\in_array($v, [null, '', false, []], true),
        );
        foreach (\is_array($fiche['etapes'] ?? null) ? $fiche['etapes'] : [] as $i => $etape) {
            $fiche['etapes'][$i] = \is_array($etape) ? $propre($etape) : $etape;
        }
        while (\is_array($fiche['etapes'] ?? null) && [] !== $fiche['etapes'] && [] === end($fiche['etapes'])) {
            array_pop($fiche['etapes']);
        }
        if (\is_array($fiche['arrivee'] ?? null)) {
            $fiche['arrivee'] = $propre($fiche['arrivee']);
        }

        return $propre($fiche ?? []) ?: null;
    }

    /**
     * Erreurs des réglages du musée pour cette étape : format, images de la médiathèque, et un titre et un texte à chaque
     * étape du chemin, les siens ou ceux du jeu.
     *
     * @return array<string, string> champ (ex. `etapes[0].titre`, vide pour la fiche entière) → message
     */
    public function erreurs(mixed $fiche, ParcoursInteractif $etape): array
    {
        if (!self::estObjet($fiche)) {
            return ['' => 'Une fiche est un objet { sousTitre, duree, texte, etapes, arrivee }.'];
        }
        $erreurs = self::clesInconnues($fiche, [...array_keys(self::AFFICHE), 'etapes', 'arrivee'], '') + self::erreursDesTextes($fiche, self::AFFICHE, '');
        $livree = $this->livree($etape);
        $etapes = $fiche['etapes'] ?? [];
        if (!\is_array($etapes) || !array_is_list($etapes) || \count($etapes) > self::ETAPES_MAX) {
            return $erreurs + ['etapes' => \sprintf('Le chemin a de 0 à %d étapes.', self::ETAPES_MAX)];
        }
        foreach ($etapes as $i => $bloc) {
            $erreurs += self::erreursDUnBloc($bloc, $livree['etapes'][$i] ?? null, "etapes[$i]");
        }
        if (isset($fiche['arrivee'])) {
            $erreurs += self::erreursDUnBloc($fiche['arrivee'], $livree['arrivee'], 'arrivee');
        }
        $images = array_diff_key(self::images($fiche), $erreurs);
        $connues = array_map(static fn (Media $media): string => $media->getAdresse(), $this->mediasDe($images));
        foreach (array_diff($images, $connues) as $champ => $image) {
            $erreurs[$champ] = \sprintf('Image « %s » introuvable dans la médiathèque.', $image);
        }

        return $erreurs;
    }

    /**
     * Images des réglages du musée, même mal formés : champ (`etapes[0].image`, `arrivee.image`) → valeur saisie.
     *
     * @param array<string, mixed>|null $fiche
     *
     * @return array<string, string>
     */
    public static function images(?array $fiche): array
    {
        $images = ['arrivee.image' => \is_array($fiche['arrivee'] ?? null) ? $fiche['arrivee']['image'] ?? null : null];
        foreach (\is_array($fiche['etapes'] ?? null) ? $fiche['etapes'] : [] as $i => $etape) {
            $images["etapes[$i].image"] = \is_array($etape) ? $etape['image'] ?? null : null;
        }

        return array_filter($images, \is_string(...));
    }

    /** Images trop lourdes parmi celles choisies par le musée : titres dans la médiathèque. @return list<string> */
    public function imagesLourdes(ParcoursInteractif $etape): array
    {
        return array_values(array_map(static fn (Media $media): string => (string) $media->getTitre(), array_filter(
            $this->mediasDe([...self::images($etape->getFiche()), ...array_filter([$etape->getImage()])]),
            static fn (Media $media): bool => $media->getTaille() > self::POIDS_MAX,
        )));
    }

    /**
     * Erreurs de la fiche livrée par un interactif (`x-navinum.fiche`), sans regarder ses fichiers : import du manifeste et
     * champ « Configuration » de l'admin.
     *
     * @return list<string>
     */
    public static function erreursDuSchema(array $schema): array
    {
        if (!\array_key_exists('fiche', \is_array($schema['x-navinum'] ?? null) ? $schema['x-navinum'] : [])) {
            return [];
        }
        $fiche = $schema['x-navinum']['fiche'];
        $contenu = [...array_keys(self::AFFICHE), 'image', 'etapes', 'arrivee'];
        $erreurs = self::erreursLivrees($fiche, [...$contenu, 'champ', 'versions'], '');
        if (\is_array($fiche) && (isset($fiche['champ']) || isset($fiche['versions']))) {
            $erreurs += self::erreursDesVersions($schema, $fiche, $contenu);
        }

        return Scenes::messages($erreurs, 'x-navinum.fiche');
    }

    /**
     * Images de la fiche livrée : fichiers présents dans le dossier du jeu, images d'après leur contenu, poids. À appeler
     * sur un schéma dont le format est accepté.
     *
     * @param string|null $dossier dossier des fichiers de l'interactif ; null s'il n'est pas hébergé par Navinum
     *
     * @return list<string>
     */
    public function erreursDesFichiers(array $schema, ?string $dossier): array
    {
        $fiche = self::declaree($schema) ?? [];
        $fichiers = [];
        foreach (['' => $fiche] + self::prefixer($fiche['versions'] ?? []) as $ou => $contenu) {
            $blocs = ['' => $contenu, 'arrivee.' => $contenu['arrivee'] ?? []];
            foreach ($contenu['etapes'] ?? [] as $i => $etape) {
                $blocs["etapes[$i]."] = $etape;
            }
            foreach ($blocs as $champ => $bloc) {
                if (isset($bloc['image'])) {
                    $fichiers[$ou.$champ.'image'] = $bloc['image']['fichier'];
                }
            }
        }
        $erreurs = [];
        foreach ($fichiers as $champ => $fichier) {
            if (null !== ($erreur = $this->medias->erreurLivree($fichier, $dossier))) {
                $erreurs[$champ] = \sprintf('Image « %s » : %s.', $fichier, $erreur);
            } elseif (!str_starts_with((string) (new \finfo(\FILEINFO_MIME_TYPE))->file($dossier.'/'.$fichier), 'image/')) {
                $erreurs[$champ] = \sprintf('Le fichier « %s » n\'est pas une image.', $fichier);
            } elseif (filesize($dossier.'/'.$fichier) > self::POIDS_MAX) {
                $erreurs[$champ] = \sprintf('Image « %s » trop lourde (%d Ko au plus).', $fichier, self::POIDS_MAX / 1024);
            }
        }

        return Scenes::messages($erreurs, 'x-navinum.fiche');
    }

    /** @return array<string, mixed>|null */
    private static function declaree(array $schema): ?array
    {
        $fiche = \is_array($schema['x-navinum'] ?? null) ? $schema['x-navinum']['fiche'] ?? null : null;

        return \is_array($fiche) ? $fiche : null;
    }

    /**
     * Une étape du chemin (ou l'arrivée) : chaque champ du musée, sinon celui du jeu. Null : cachée, ou sans titre.
     *
     * @param array<string, mixed>|null       $livre
     * @param array<string, mixed>            $musee
     * @param callable(string): array<string, string> $image
     */
    private static function fusionner(?array $livre, array $musee, callable $image): ?array
    {
        $titre = $musee['titre'] ?? $livre['titre'] ?? null;

        return null === $titre || true === ($musee['cachee'] ?? false) ? null : [
            'titre' => $titre,
            'texte' => $musee['texte'] ?? $livre['texte'] ?? null,
            'image' => isset($musee['image']) ? $image($musee['image']) : $livre['image'] ?? null,
        ];
    }

    /**
     * Valeurs d'un champ de la configuration, dans toutes les listes traversées (`lieux.nom` : le nom de chaque lieu).
     *
     * @param list<string> $chemin
     *
     * @return list<string>
     */
    private static function valeurs(mixed $config, array $chemin): array
    {
        if (\is_array($config) && [] !== $config && array_is_list($config)) {
            return array_merge(...array_map(static fn (mixed $element): array => self::valeurs($element, $chemin), $config));
        }
        if ([] === $chemin) {
            return match (true) {
                \is_bool($config) => [$config ? 'true' : 'false'],
                \is_scalar($config) => [(string) $config],
                default => [],
            };
        }

        return \is_array($config) && \array_key_exists($chemin[0], $config) ? self::valeurs($config[$chemin[0]], \array_slice($chemin, 1)) : [];
    }

    /** Schéma du champ désigné par `champ`, à travers les listes ; null s'il n'est pas déclaré. */
    private static function noeud(array $schema, string $champ): ?array
    {
        $noeud = $schema;
        foreach ([...explode('.', $champ), null] as $nom) {
            $noeud = ParcoursSchema::resoudre($schema, $noeud);
            while (\is_array($noeud['items'] ?? null) && !array_is_list($noeud['items'])) {
                $noeud = ParcoursSchema::resoudre($schema, $noeud['items']);
            }
            if (null === $nom) {
                break;
            }
            $noeud = $noeud['properties'][$nom] ?? null;
            if (!\is_array($noeud)) {
                return null;
            }
        }

        return $noeud;
    }

    /**
     * @param list<string> $contenu clés acceptées dans une version
     *
     * @return array<string, string>
     */
    private static function erreursDesVersions(array $schema, array $fiche, array $contenu): array
    {
        $champ = $fiche['champ'] ?? null;
        $noeud = \is_string($champ) ? self::noeud($schema, $champ) : null;
        if (null === $noeud) {
            return ['champ' => 'Le champ de la configuration qui choisit la version est attendu (ex. « theme », ou « lieux.nom » dans une liste).'];
        }
        $versions = $fiche['versions'] ?? null;
        if (!self::estObjet($versions) || [] === $versions) {
            return ['versions' => 'Un objet est attendu : une fiche par valeur du champ.'];
        }
        $erreurs = [];
        foreach ($versions as $valeur => $version) {
            if (\is_array($noeud['enum'] ?? null) && !\in_array((string) $valeur, array_map(strval(...), array_filter($noeud['enum'], is_scalar(...))), true)) {
                $erreurs["versions.$valeur"] = \sprintf('« %s » n\'est pas une valeur du champ « %s ».', $valeur, $champ);
                continue;
            }
            $erreurs += self::erreursLivrees($version, $contenu, "versions.$valeur.");
        }

        return $erreurs;
    }

    /**
     * @param list<string> $cles
     *
     * @return array<string, string>
     */
    private static function erreursLivrees(mixed $fiche, array $cles, string $prefixe): array
    {
        if (!self::estObjet($fiche)) {
            return [rtrim($prefixe, '.') => \sprintf('Un objet est attendu (%s).', implode(', ', $cles))];
        }
        $erreurs = self::clesInconnues($fiche, $cles, $prefixe) + self::erreursDesTextes($fiche, self::AFFICHE, $prefixe) + self::erreursDImageLivree($fiche, $prefixe);
        $etapes = $fiche['etapes'] ?? [];
        if (!\is_array($etapes) || !array_is_list($etapes) || \count($etapes) > self::ETAPES_MAX) {
            $erreurs[$prefixe.'etapes'] = \sprintf('Le chemin a de 0 à %d étapes.', self::ETAPES_MAX);
            $etapes = [];
        }
        $blocs = [];
        foreach ($etapes as $i => $etape) {
            $blocs["etapes[$i]"] = $etape;
        }
        if (isset($fiche['arrivee'])) {
            $blocs['arrivee'] = $fiche['arrivee'];
        }
        foreach ($blocs as $champ => $bloc) {
            $ou = $prefixe.$champ;
            if (!self::estObjet($bloc)) {
                $erreurs[$ou] = 'Un objet { titre, texte, image } est attendu.';
                continue;
            }
            $erreurs += self::clesInconnues($bloc, ['titre', 'texte', 'image'], "$ou.") + self::erreursDesTextes($bloc, self::ETAPE, "$ou.", true) + self::erreursDImageLivree($bloc, "$ou.");
        }

        return $erreurs;
    }

    /** @return array<string, string> */
    private static function erreursDImageLivree(array $bloc, string $prefixe): array
    {
        if (!isset($bloc['image'])) {
            return [];
        }
        $image = $bloc['image'];
        if (!self::estObjet($image) || !\is_string($image['fichier'] ?? null) || '' === $image['fichier']) {
            return [$prefixe.'image' => 'Un objet { fichier, texteAlternatif } est attendu.'];
        }
        $erreur = MediasConfiguration::erreurChemin($image['fichier']);

        return (null === $erreur ? [] : [$prefixe.'image.fichier' => \sprintf('Image « %s » : %s.', $image['fichier'], $erreur)])
            + self::clesInconnues($image, ['fichier', 'texteAlternatif'], $prefixe.'image.')
            + self::erreursDesTextes($image, ['texteAlternatif' => self::TEXTE_ALTERNATIF_MAX], $prefixe.'image.');
    }

    /**
     * Une étape du chemin réglée par le musée.
     *
     * @param array<string, mixed>|null $livre la même, livrée par le jeu
     *
     * @return array<string, string>
     */
    private static function erreursDUnBloc(mixed $bloc, ?array $livre, string $champ): array
    {
        if (!self::estObjet($bloc)) {
            return [$champ => 'Un objet { titre, texte, image, cachee } est attendu.'];
        }
        $erreurs = self::clesInconnues($bloc, ['titre', 'texte', 'image', 'cachee'], "$champ.") + self::erreursDesTextes($bloc, self::ETAPE, "$champ.");
        if (isset($bloc['image']) && (!\is_string($bloc['image']) || !str_starts_with($bloc['image'], Media::DOSSIER_PUBLIC))) {
            $erreurs["$champ.image"] = 'L\'image doit venir de la médiathèque.';
        }
        if (isset($bloc['cachee']) && !\is_bool($bloc['cachee'])) {
            $erreurs["$champ.cachee"] = 'Vrai ou faux attendu.';
        }
        if ([] !== $bloc && true !== ($bloc['cachee'] ?? false)) {
            foreach (['titre', 'texte'] as $cle) {
                if (!isset($bloc[$cle]) && null === ($livre[$cle] ?? null)) {
                    $erreurs["$champ.$cle"] = \sprintf('Un %s est attendu : le jeu n\'en donne pas.', $cle);
                }
            }
        }

        return $erreurs;
    }

    /**
     * @param array<string, int> $longueurs champ → longueur maximale
     *
     * @return array<string, string>
     */
    private static function erreursDesTextes(array $valeurs, array $longueurs, string $prefixe, bool $obligatoires = false): array
    {
        $erreurs = [];
        foreach ($longueurs as $cle => $max) {
            $texte = $valeurs[$cle] ?? null;
            if (null === $texte && !$obligatoires) {
                continue;
            }
            if (!\is_string($texte) || ($obligatoires && '' === trim($texte)) || mb_strlen(trim($texte)) > $max) {
                $erreurs[$prefixe.$cle] = \sprintf('Un texte de %d caractères au plus est attendu.', $max);
            } elseif (1 === preg_match('#<[a-z/!?]#i', $texte)) {
                $erreurs[$prefixe.$cle] = 'Texte simple attendu, sans balise HTML.';
            }
        }

        return $erreurs;
    }

    /**
     * @param list<string> $connues
     *
     * @return array<string, string>
     */
    private static function clesInconnues(array $valeur, array $connues, string $prefixe): array
    {
        $erreurs = [];
        foreach (array_diff(array_map(strval(...), array_keys($valeur)), $connues) as $cle) {
            $erreurs[$prefixe.$cle] = \sprintf('Clé inconnue (attendues : %s).', implode(', ', $connues));
        }

        return $erreurs;
    }

    /** Objet JSON ; PHP ne distingue pas un objet vide d'une liste vide. */
    private static function estObjet(mixed $valeur): bool
    {
        return \is_array($valeur) && ([] === $valeur || !array_is_list($valeur));
    }

    /** @return array<string, array<string, mixed>> */
    private static function prefixer(array $versions): array
    {
        $prefixees = [];
        foreach ($versions as $valeur => $version) {
            $prefixees["versions.$valeur."] = $version;
        }

        return $prefixees;
    }

    /**
     * @param array<array-key, string> $adresses
     *
     * @return list<Media>
     */
    private function mediasDe(array $adresses): array
    {
        $fichiers = array_map(static fn (string $adresse): string => substr($adresse, \strlen(Media::DOSSIER_PUBLIC)),
            array_filter($adresses, static fn (string $adresse): bool => str_starts_with($adresse, Media::DOSSIER_PUBLIC)));

        return [] === $fichiers ? [] : $this->em->getRepository(Media::class)->findBy(['fichier' => array_values(array_unique($fichiers))]);
    }
}
