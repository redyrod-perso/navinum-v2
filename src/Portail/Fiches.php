<?php

namespace App\Portail;

use App\Entity\Media;
use App\Entity\ParcoursInteractif;
use App\Partie\Difficultes;
use App\Service\AdressesMedias;
use App\Service\ConfigSchema;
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
 *   "niveaux": { "<id>": { "nom": "…", "duree": "…", "texte": "…", "image": { … } } },   // niveaux de difficulté, montrés par le jeu à son choix (#706) ; ce qui manque vient de leur déclaration (nom et durée : #760)
 *   "champ": "lieux.nom",                      // facultatif : champ de la configuration qui dit quel contenu est joué
 *   "versions": { "<valeur du champ>": { … } } // les mêmes clés ; ce qu'une version ne dit pas vient de la fiche commune
 * } }
 * Une étape (ou l'arrivée) peut dire son `niveau` : elle disparaît si le musée ne le propose pas ; et le niveau `apres` lequel elle
 * s'ouvre : « S'ouvre quand le niveau 1 est fini » reste écrit tant que la mémoire du joueur ne le dit pas fini ({@see niveauxFinis()}).
 *
 * Réglée par le musée sur l'étape (`ParcoursInteractif.fiche`), champ par champ ; ce qui n'y est pas suit le jeu :
 * { "sousTitre", "duree", "texte", "etapes": [{ "titre", "texte", "image": "/medias/…", "cachee": true }], "arrivee": { … }, "niveaux": { "<id>": { "texte" } } }
 * Une étape du chemin y est désignée par son rang. L'image de l'affiche est celle de l'étape (#650).
 *
 * Ordre de choix, pour chaque champ : le musée, le jeu, puis la description et l'image de l'interactif. Durée : le texte du musée,
 * les minutes de l'étape (`ParcoursInteractif.minutes`, #819), puis le jeu.
 */
final class Fiches
{
    public const ETAPES_MAX = 4;
    /** Longueur maximale des textes de l'affiche. */
    public const AFFICHE = ['sousTitre' => 40, 'duree' => 40, 'texte' => 500];
    /** Longueur maximale des textes d'une étape du chemin et de l'arrivée. */
    public const ETAPE = ['titre' => 60, 'texte' => 240];
    public const TEXTE_ALTERNATIF_MAX = 255;
    /** Longueur maximale de la phrase d'un niveau de difficulté : celle de sa `description`, qu'elle remplace. */
    public const NIVEAU = ['texte' => Difficultes::DESCRIPTION_MAX];
    /** Textes d'un niveau que le jeu peut dire autrement pour un de ses contenus (#760). */
    private const NIVEAU_LIVRE = ['nom' => Difficultes::NOM_MAX, 'duree' => Difficultes::DUREE_MAX] + self::NIVEAU;
    /** Clé de la mémoire du joueur, la seule que Navinum lit : { contenu → [niveaux finis] }. */
    public const MEMOIRE = 'niveauxFinis';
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
        $schema = $etape->getInteractif()->getConfigSchema() ?? [];
        $declaration = Difficultes::declaration($schema);
        $proposes = null === $declaration ? [] : Difficultes::proposes($etape->getEffectiveConfig(), $declaration);
        $bloc = static function (?array $livre, array $regle) use ($etape, $declaration, $proposes, $image): ?array {
            // Étape d'un niveau que le musée ne propose pas ici : rien à en dire, sauf s'il en a écrit une à la place
            if (isset($livre['niveau']) && !\in_array($livre['niveau'], $proposes, true)) {
                $livre = null;
            }
            $fusion = self::fusionner($livre, $regle, $image);
            $apres = $livre['apres'] ?? null;
            if (null === $fusion || !\in_array($apres, $proposes, true)) {
                return $fusion;
            }
            $rang = 1 + (int) array_search($apres, array_column($declaration['niveaux'], 'id'), true);

            return $fusion + ['verrou' => ['cle' => self::cle((string) $etape->getInteractif()->getId(), self::contenu($etape), $apres), 'texte' => "S'ouvre quand le niveau $rang est fini"]];
        };
        $etapes = [];
        for ($i = 0; $i < self::ETAPES_MAX; ++$i) {
            $etapes[] = $bloc($livree['etapes'][$i] ?? null, $musee['etapes'][$i] ?? []);
        }

        return [
            'sousTitre' => $musee['sousTitre'] ?? $livree['sousTitre'],
            'duree' => $musee['duree'] ?? (null === $etape->getMinutes() ? $livree['duree'] : \sprintf('Environ %d min', $etape->getMinutes())),
            'texte' => $musee['texte'] ?? $livree['texte'],
            'image' => null === $etape->getImage() ? $livree['image'] : $image($etape->getImage()),
            'etapes' => array_values(array_filter($etapes)),
            'arrivee' => $bloc($livree['arrivee'], $musee['arrivee'] ?? []),
        ];
    }

    /**
     * Phrase et image des niveaux de difficulté pour cette étape (#706), données au jeu par son lancement : la phrase du musée,
     * sinon celle du jeu ; `nom` et `duree` seulement si le jeu en donne pour ce contenu (#760). Un niveau dont on ne sait rien
     * de plus que sa déclaration n'y est pas.
     *
     * @return array<string, array{texte: ?string, image: ?array{adresse: string, texteAlternatif: string}, nom?: string, duree?: string}>
     */
    public function niveaux(ParcoursInteractif $etape): array
    {
        $livres = $this->livree($etape)['niveaux'];
        $musee = $etape->getFiche()['niveaux'] ?? [];
        $niveaux = [];
        foreach (Difficultes::declaration($etape->getInteractif()->getConfigSchema())['niveaux'] ?? [] as ['id' => $id]) {
            $texte = $musee[$id]['texte'] ?? $livres[$id]['texte'] ?? null;
            $image = $livres[$id]['image'] ?? null;
            $propres = array_filter(array_intersect_key($livres[$id] ?? [], ['nom' => 0, 'duree' => 0]));
            if (null !== $texte || null !== $image || [] !== $propres) {
                $niveaux[$id] = ['texte' => $texte, 'image' => $image] + $propres;
            }
        }

        return $niveaux;
    }

    /**
     * Schéma du jeu où chaque niveau de difficulté porte le nom et la durée qu'il a dans cette étape (#760) : formulaires de l'admin.
     *
     * @param array<string, mixed>|null $schema schéma de l'interactif
     *
     * @return array<string, mixed>|null
     */
    public function schemaDeLEtape(?array $schema, ParcoursInteractif $etape): ?array
    {
        if (null === $schema || null === Difficultes::declaration($schema)) {
            return $schema;
        }
        $livres = $this->livree($etape)['niveaux'];
        foreach ($schema['x-navinum']['difficultes']['niveaux'] as &$niveau) {
            $niveau = array_filter(array_intersect_key($livres[$niveau['id']] ?? [], ['nom' => 0, 'duree' => 0])) + $niveau;
        }

        return $schema;
    }

    /**
     * Niveaux finis d'après la mémoire d'un joueur pour un interactif : les `verrou.cle` à lever. Le jeu y range `niveauxFinis`
     * { contenu → [id des niveaux] } ; le contenu est la valeur du `champ` de la fiche, ou '' sans `champ`. Vient du navigateur : tout
     * est revérifié, et seulement comparé.
     *
     * @param array<mixed> $etat
     *
     * @return list<string>
     */
    public static function niveauxFinis(string $interactif, array $etat): array
    {
        $cles = [];
        foreach (\is_array($etat[self::MEMOIRE] ?? null) ? \array_slice($etat[self::MEMOIRE], 0, 50, true) : [] as $contenu => $niveaux) {
            foreach (\is_array($niveaux) ? \array_slice($niveaux, 0, Difficultes::NIVEAUX_MAX) : [] as $niveau) {
                if (\is_string($niveau) && mb_strlen($niveau) <= 30) {
                    $cles[] = self::cle($interactif, mb_substr((string) $contenu, 0, 100), $niveau);
                }
            }
        }

        return $cles;
    }

    private static function cle(string $interactif, string $contenu, string $niveau): string
    {
        return "$interactif/$contenu/$niveau";
    }

    /** Contenu joué à cette étape : la valeur du `champ` de la fiche ; '' sans `champ`, ou s'il y en a plusieurs. */
    private static function contenu(ParcoursInteractif $etape): string
    {
        $schema = $etape->getInteractif()->getConfigSchema() ?? [];
        $champ = self::declaree($schema)['champ'] ?? null;
        $valeurs = \is_string($champ) && null !== self::noeud($schema, $champ) ? array_values(array_unique(self::valeurs($etape->getEffectiveConfig(), explode('.', $champ)))) : [];

        return 1 === \count($valeurs) ? $valeurs[0] : '';
    }

    /**
     * Fiche livrée par le jeu pour la configuration de cette étape, sans les réglages du musée. Déclaration absente ou qui
     * n'est plus acceptée : rien.
     *
     * @return array{sousTitre: ?string, duree: ?string, texte: ?string, image: ?array{adresse: string, texteAlternatif: string}, etapes: list<array<string, mixed>>, arrivee: ?array<string, mixed>, niveaux: array<string, array{nom: ?string, duree: ?string, texte: ?string, image: ?array{adresse: string, texteAlternatif: string}}>}
     */
    public function livree(ParcoursInteractif $etape): array
    {
        $schema = $etape->getInteractif()->getConfigSchema() ?? [];
        $fiche = self::declaree($schema);
        if (null === $fiche || [] !== self::erreursDuSchema($schema)) {
            $fiche = [];
        }
        if (isset($fiche['champ'])) {
            // Plusieurs contenus dans la même étape : aucune version ne les dit tous, la fiche commune reste
            $fiche = array_replace($fiche, $fiche['versions'][self::contenu($etape)] ?? []);
        }
        $dossier = $this->medias->adresseDossier($etape->getInteractif());
        $image = static fn (?array $image): ?array => null === $image || null === $dossier ? null
            : ['adresse' => $dossier.$image['fichier'], 'texteAlternatif' => trim($image['texteAlternatif'] ?? '')];
        $bloc = static fn (array $bloc): array => ['titre' => trim($bloc['titre']), 'texte' => trim($bloc['texte']), 'image' => $image($bloc['image'] ?? null)]
            + array_intersect_key($bloc, ['niveau' => 0, 'apres' => 0]);
        $texte = static fn (string $cle): ?string => trim($fiche[$cle] ?? '') ?: null;

        return [
            'sousTitre' => $texte('sousTitre'),
            'duree' => $texte('duree'),
            'texte' => $texte('texte'),
            'image' => $image($fiche['image'] ?? null),
            'etapes' => array_map($bloc, $fiche['etapes'] ?? []),
            'arrivee' => isset($fiche['arrivee']) ? $bloc($fiche['arrivee']) : null,
            'niveaux' => array_map(static fn (array $n): array => array_map(static fn (string $cle): ?string => trim($n[$cle] ?? '') ?: null, ['nom' => 'nom', 'duree' => 'duree', 'texte' => 'texte']) + ['image' => $image($n['image'] ?? null)], $fiche['niveaux'] ?? []),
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
        if (\is_array($fiche['niveaux'] ?? null)) {
            $fiche['niveaux'] = $propre(array_map(static fn (mixed $n): mixed => \is_array($n) ? $propre($n) : $n, $fiche['niveaux']));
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
            return ['' => 'Une fiche est un objet { sousTitre, duree, texte, etapes, arrivee, niveaux }.'];
        }
        $erreurs = self::clesInconnues($fiche, [...array_keys(self::AFFICHE), 'etapes', 'arrivee', 'niveaux'], '') + self::erreursDesTextes($fiche, self::AFFICHE, '')
            + self::erreursDesNiveaux($fiche['niveaux'] ?? [], self::idsDesNiveaux($etape->getInteractif()->getConfigSchema() ?? []), 'niveaux', ['texte']);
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
        $contenu = [...array_keys(self::AFFICHE), 'image', 'etapes', 'arrivee', 'niveaux'];
        $erreurs = self::erreursLivrees($fiche, [...$contenu, 'champ', 'versions'], '', self::idsDesNiveaux($schema));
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
            foreach ($contenu['niveaux'] ?? [] as $id => $niveau) {
                $blocs["niveaux.$id."] = $niveau;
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

    /** Schéma du champ désigné par `champ`, à travers les listes ; null s'il n'est pas déclaré, ou s'il est secret : la fiche est publique. */
    private static function noeud(array $schema, string $champ): ?array
    {
        $noeud = $schema;
        foreach ([...explode('.', $champ), null] as $nom) {
            $secret = ConfigSchema::estSecret($noeud);
            $noeud = ParcoursSchema::resoudre($schema, $noeud);
            while (\is_array($noeud['items'] ?? null) && !array_is_list($noeud['items'])) {
                $secret = $secret || ConfigSchema::estSecret($noeud) || ConfigSchema::estSecret($noeud['items']);
                $noeud = ParcoursSchema::resoudre($schema, $noeud['items']);
            }
            if ($secret || ConfigSchema::estSecret($noeud)) {
                return null;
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
            return ['champ' => 'Le champ de la configuration qui choisit la version est attendu (ex. « theme », ou « lieux.nom » dans une liste), jamais un champ secret.'];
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
            $erreurs += self::erreursLivrees($version, $contenu, "versions.$valeur.", self::idsDesNiveaux($schema));
        }

        return $erreurs;
    }

    /** @return list<string> niveaux de difficulté déclarés par le jeu */
    private static function idsDesNiveaux(array $schema): array
    {
        return array_column(Difficultes::declaration($schema)['niveaux'] ?? [], 'id');
    }

    /**
     * @param list<string> $ids  niveaux déclarés par le jeu
     * @param list<string> $cles clés acceptées pour un niveau
     *
     * @return array<string, string>
     */
    private static function erreursDesNiveaux(mixed $niveaux, array $ids, string $ou, array $cles): array
    {
        if (!self::estObjet($niveaux)) {
            return [$ou => 'Un objet est attendu : une phrase par niveau de difficulté.'];
        }
        $erreurs = [];
        foreach ($niveaux as $id => $niveau) {
            if (!\in_array((string) $id, $ids, true)) {
                $erreurs["$ou.$id"] = \sprintf('« %s » n\'est pas un niveau de difficulté du jeu.', $id);
            } elseif (!self::estObjet($niveau)) {
                $erreurs["$ou.$id"] = \sprintf('Un objet { %s } est attendu.', implode(', ', $cles));
            } else {
                $erreurs += self::clesInconnues($niveau, $cles, "$ou.$id.") + self::erreursDesTextes($niveau, self::NIVEAU_LIVRE, "$ou.$id.") + self::erreursDImageLivree($niveau, "$ou.$id.");
            }
        }

        return $erreurs;
    }

    /**
     * @param list<string> $cles
     * @param list<string> $ids  niveaux de difficulté déclarés par le jeu
     *
     * @return array<string, string>
     */
    private static function erreursLivrees(mixed $fiche, array $cles, string $prefixe, array $ids): array
    {
        if (!self::estObjet($fiche)) {
            return [rtrim($prefixe, '.') => \sprintf('Un objet est attendu (%s).', implode(', ', $cles))];
        }
        $erreurs = self::clesInconnues($fiche, $cles, $prefixe) + self::erreursDesTextes($fiche, self::AFFICHE, $prefixe) + self::erreursDImageLivree($fiche, $prefixe)
            + self::erreursDesNiveaux($fiche['niveaux'] ?? [], $ids, $prefixe.'niveaux', ['nom', 'duree', 'texte', 'image']);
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
            $erreurs += self::clesInconnues($bloc, ['titre', 'texte', 'image', 'niveau', 'apres'], "$ou.") + self::erreursDesTextes($bloc, self::ETAPE, "$ou.", true) + self::erreursDImageLivree($bloc, "$ou.");
            foreach (['niveau', 'apres'] as $cle) {
                if (isset($bloc[$cle]) && !\in_array($bloc[$cle], $ids, true)) {
                    $erreurs["$ou.$cle"] = 'L\'« id » d\'un niveau de difficulté du jeu est attendu.';
                }
            }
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
