<?php

namespace App\Portail;

use App\Entity\Exposition;
use App\Entity\Interactif;
use App\Entity\LaunchToken;
use App\Entity\LogVisite;
use App\Entity\Media;
use App\Entity\MemoireJoueur;
use App\Entity\Parcours;
use App\Entity\ParcoursInteractif;
use App\Entity\Poste;
use App\Entity\Visiteur;
use App\Entity\VisiteurMedaille;
use App\Entity\Xp;
use App\Partie\Places;
use App\Repository\ExpositionRepository;
use App\Service\AdressesMedias;
use App\Service\LaunchService;
use App\Service\ParcoursSchema;
use App\Service\XpService;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\Uid\Uuid;
use Twig\Attribute\AsTwigFunction;

/**
 * Données du portail visiteur (#88) : catalogue public (expositions → parcours → étapes), lancement d'un
 * interactif depuis le portail, progression du joueur connecté.
 *
 * Le portail est une application indépendante de Symfony : il n'utilise que ces réponses JSON (via @navinum/api).
 */
final class Portail
{
    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly LaunchService $lancements,
        private readonly AdressesMedias $adresses,
        private readonly XpService $xp,
        private readonly Scenes $scenes,
        private readonly Fiches $fiches,
        private readonly OuvertureDesJeux $ouverture,
    ) {
    }

    /**
     * Expositions en cours ou à venir qui ont au moins un jeu (terminées, sans jeu, #775, et en préparation, #818, masquées), dans l'ordre du portail ;
     * leurs parcours (sans jeu compris), étapes et interactifs sont déjà chargés.
     *
     * @return list<Exposition>
     */
    public function expositions(): array
    {
        return $this->em->getRepository(Exposition::class)->createQueryBuilder('e')
            ->leftJoin('e.parcours', 'p')->addSelect('p')
            ->leftJoin('p.parcoursInteractifs', 'pi')->addSelect('pi')
            ->leftJoin('pi.interactif', 'i')->addSelect('i')
            ->where('e.end_at IS NULL OR e.end_at >= :aujourdhui')
            ->setParameter('aujourdhui', new \DateTimeImmutable('today'))
            ->andWhere(ExpositionRepository::montree('e'))
            // Sans ordre (#598) ou sans date : en dernier (PostgreSQL range les valeurs vides à la fin)
            ->orderBy('e.ordre', \SortDirection::Ascending)->addOrderBy('e.start_at', \SortDirection::Ascending)->addOrderBy('e.libelle', \SortDirection::Ascending)
            ->getQuery()->getResult();
    }

    /**
     * Les mêmes expositions, leurs parcours qui ont un jeu et leurs étapes, pour l'affichage.
     *
     * @return array{expositions: list<array<string, mixed>>}
     */
    public function catalogue(): array
    {
        $expositions = $this->expositions();
        $textes = $this->textesDesImages($expositions);

        return ['expositions' => array_map(fn (Exposition $e): array => $this->exposition($e, $textes), $expositions)];
    }

    /**
     * Une exposition, comme dans le catalogue, même si le portail ne la montre pas : aperçu de l'admin (#819).
     *
     * @return array<string, mixed>
     */
    public function apercu(Exposition $exposition): array
    {
        return $this->apercus([$exposition])[0];
    }

    /**
     * De même pour plusieurs, dans l'ordre donné (#820).
     *
     * @param list<Exposition> $expositions
     *
     * @return list<array<string, mixed>>
     */
    public function apercus(array $expositions): array
    {
        $textes = $this->textesDesImages($expositions);

        return array_map(fn (Exposition $e): array => $this->exposition($e, $textes), $expositions);
    }

    /**
     * @param array<string, string> $textes voir `textesDesImages()`
     *
     * @return array<string, mixed>
     */
    private function exposition(Exposition $e, array $textes): array
    {
        return [
            'id' => $e->getId()->toRfc4122(),
            'slug' => $e->getSlug(),
            'ordre' => $e->getOrdre(),
            'libelle' => $e->getLibelle(),
            // En ligne ou sur place (#313)
            'mode' => $e->getMode(),
            // Chemin ou carte (#875), et le fond de cette carte
            'affichage' => $e->getAffichage(),
            'fondCarte' => $e->estEnCarte() ? $e->getFondCarte() : null,
            // Prochain lieu de la carte (#877) : rien à ouvrir, donc ni identifiant ni adresse
            'bientot' => $e->estEnCarte() && null !== $e->getBientot() ? array_replace(['nom' => '', 'latitude' => null, 'longitude' => null, 'phrase' => null, 'repere' => null], $e->getBientot()) : null,
            'synopsis' => $e->getSynopsis(),
            'description' => $e->getDescription(),
            // Petite surprise du chemin (#598) : les deux, ou aucune
            'question' => $e->getQuestion(),
            'reponse' => $e->getReponse(),
            'image' => $this->adresses->absolue($e->getLogo()),
            'illustration' => $this->adresses->absolue($e->getUrlIllustration()),
            // Ce que le portail dessine (#597), déjà choisie et complète
            'scene' => $this->scenes->pourExposition($e),
            'publics' => $e->getPublics(),
            'debut' => $e->getStartAt()?->format('Y-m-d'),
            'fin' => $e->getEndAt()?->format('Y-m-d'),
            'organisateur' => $e->getOrganisateurDiffuseur()?->getLibelle() ?? $e->getOrganisateurEditeur()?->getLibelle(),
            'parcours' => $this->parcours($e, $textes),
        ];
    }

    /**
     * Textes alternatifs des images propres aux étapes (#650) et de leur fiche (#705), pris dans la médiathèque en une seule requête.
     *
     * @param list<Exposition> $expositions
     *
     * @return array<string, string> par adresse d'image (ou de miniature), seulement ceux qui sont renseignés
     */
    private function textesDesImages(array $expositions): array
    {
        $fichiers = [];
        foreach ($expositions as $exposition) {
            foreach ($exposition->getParcours() as $parcours) {
                foreach ($parcours->getParcoursInteractifs() as $etape) {
                    foreach ([(string) $etape->getImage(), ...array_values(Fiches::images($etape->getFiche()))] as $image) {
                        if (str_starts_with($image, Media::DOSSIER_PUBLIC)) {
                            $fichiers[] = substr($image, \strlen(Media::DOSSIER_PUBLIC));
                        }
                    }
                }
            }
        }
        $textes = [];
        foreach ([] === $fichiers ? [] : $this->em->getRepository(Media::class)->createQueryBuilder('m')
            ->where('m.fichier IN (:fichiers) OR m.miniature IN (:fichiers)')->setParameter('fichiers', array_values(array_unique($fichiers)))
            ->getQuery()->getResult() as $media) {
            if (null !== $media->getTexteAlternatif()) {
                $textes[$media->getAdresse()] = $textes[$media->getAdresseMiniature()] = $media->getTexteAlternatif();
            }
        }

        return $textes;
    }

    /**
     * @param array<string, string> $textes textes alternatifs, voir `textesDesImages()`
     *
     * @return list<array<string, mixed>>
     */
    private function parcours(Exposition $exposition, array $textes): array
    {
        $parcours = array_filter($exposition->getParcours()->toArray(), static fn (Parcours $p): bool => $p->aDesJeux());
        usort($parcours, static fn ($a, $b) => [$a->getOrdre() ?? PHP_INT_MAX, $a->getLibelle()] <=> [$b->getOrdre() ?? PHP_INT_MAX, $b->getLibelle()]);

        return array_map(function ($p) use ($textes) {
            return [
                'id' => $p->getId()->toRfc4122(),
                'slug' => $p->getSlug(),
                'libelle' => $p->getLibelle(),
                'image' => $this->adresses->absolue($p->getImage()),
                // Jeux l'un après l'autre (#818)
                'successif' => $p->isSuccessif(),
                // Lieu sur une carte (#875) ; null : pas encore situé
                'latitude' => $p->getLatitude(),
                'longitude' => $p->getLongitude(),
                'phrase' => $p->getPhrase(),
                'repere' => $p->getRepere(),
                'etapes' => array_map(fn (ParcoursInteractif $pi) => $this->etape($pi, $textes), $p->getEtapesTriees()),
            ];
        }, $parcours);
    }

    /**
     * Une étape, comme dans le catalogue.
     *
     * @param array<string, string> $textes voir `textesDesImages()`
     *
     * @return array<string, mixed>
     */
    public function etape(ParcoursInteractif $pi, array $textes = []): array
    {
        return [
            'id' => $pi->getId()->toRfc4122(),
            'slug' => $pi->getSlug(),
            'ordre' => $pi->getOrdre(),
            'titre' => self::titre($pi),
            'image' => $this->imageDEtape($pi, $textes),
            'scene' => $this->scenes->pourEtape($pi),
            'interactif' => [
                'id' => $pi->getInteractif()->getId()->toRfc4122(),
                'libelle' => $pi->getInteractif()->getLibelle(),
                'categorie' => $pi->getInteractif()->getCategorie(),
                'image' => $this->adresses->absolue($pi->getInteractif()->getLogo()),
                // Présentation au visiteur (#317) : texte court, texte complet et images de l'interactif
                'synopsis' => $pi->getInteractif()->getSynopsis(),
                'description' => $pi->getInteractif()->getDescription(),
                'images' => array_values(array_filter(array_map(
                    fn (?string $image) => $this->adresses->absolue($image),
                    [$pi->getInteractif()->getImage1(), $pi->getInteractif()->getImage2(), $pi->getInteractif()->getImage3()],
                ))),
            ],
            // Affiche et chemin de sa fiche (#705), déjà choisis entre le musée et le jeu
            'fiche' => $this->fiches->pourEtape($pi, $textes),
            'joueurs' => self::joueurs($pi),
            'lancable' => null !== $pi->getInteractif()->getAdresseLancement(),
            // Jeux à finir avant celui-ci (#818), les mêmes pour tous ; ce que le joueur a fini est dans sa progression
            'apres' => array_map(static fn (ParcoursInteractif $avant): array => ['id' => $avant->getId()->toRfc4122(), 'titre' => self::titre($avant)], OuvertureDesJeux::avant($pi)),
        ];
    }

    /**
     * De quoi présenter une étape du catalogue (`etape()`) sur la page de son exposition (#602, #705), sans nouvel appel.
     * `titre` est coupé en deux pour l'affiche s'il finit par le sous-titre ; `longueur` et `mot` (son plus long mot) en règlent la
     * taille. `description` est vide si elle répète `synopsis`, ou si la fiche a son texte. `affiche` : image de la fiche, sinon la
     * première du jeu ; `images` : les autres images du jeu, quand il n'y a pas de chemin.
     *
     * @param array<string, mixed> $etape
     *
     * @return array{titre: string, affiche: array{titre: string, sousTitre: ?string, longueur: int, mot: int, image: ?array{adresse: string, texteAlternatif: string}}, parcours: ?string, lancable: bool, joueurs: ?string, duree: ?string, synopsis: ?string, description: ?string, images: list<array{adresse: string, texteAlternatif: string}>, chemin: array{etapes: list<array<string, mixed>>, arrivee: ?array<string, mixed>}, apres: list<array{id: string, titre: string}>}
     */
    public static function presentation(array $etape, ?string $parcours): array
    {
        $fiche = $etape['fiche'];
        $synopsis = $fiche['texte'] ?? trim((string) $etape['interactif']['synopsis']);
        $description = null === $fiche['texte'] ? trim((string) $etape['interactif']['description']) : '';
        $images = null === $fiche['image'] && [] !== $etape['interactif']['images']
            ? array_map(static fn (string $image): array => ['adresse' => $image, 'texteAlternatif' => ''], $etape['interactif']['images'])
            : array_values(array_filter([$fiche['image'] ?? $etape['image']]));
        $chemin = ['etapes' => $fiche['etapes'], 'arrivee' => $fiche['arrivee']];
        [$titre, $sousTitre] = self::couperTitre($etape['titre'], $fiche['sousTitre']);

        return [
            'titre' => $etape['titre'],
            'affiche' => [
                'titre' => $titre,
                'sousTitre' => $sousTitre,
                'longueur' => mb_strlen($titre),
                'mot' => self::motLePlusLong($titre),
                'image' => $images[0] ?? null,
            ],
            'parcours' => $parcours,
            'lancable' => $etape['lancable'],
            'joueurs' => self::texteJoueurs($etape['joueurs']),
            'duree' => $fiche['duree'],
            'synopsis' => $synopsis ?: null,
            'description' => $description === $synopsis ? null : ($description ?: null),
            'images' => [] === $chemin['etapes'] ? \array_slice($images, 1) : [],
            'chemin' => $chemin,
            'apres' => $etape['apres'] ?? [],
        ];
    }

    /** Longueur du plus long mot d'un titre : elle règle sa taille là où la place manque, pour ne pas le couper (#705, #820). */
    #[AsTwigFunction('mot_le_plus_long')]
    public static function motLePlusLong(string $titre): int
    {
        return max(array_map(mb_strlen(...), preg_split('/[\s-]+/u', $titre)));
    }

    /**
     * Titre et sous-titre de l'affiche : le sous-titre n'est pas répété si le titre finit par lui.
     *
     * @return array{string, ?string}
     */
    private static function couperTitre(string $titre, ?string $sousTitre): array
    {
        if (null === $sousTitre || mb_strtolower($titre) === mb_strtolower($sousTitre)) {
            return [$titre, null];
        }
        $debut = mb_substr($titre, 0, -mb_strlen($sousTitre));
        if (mb_strtolower($debut.$sousTitre) === mb_strtolower($titre) && 1 === preg_match('/^(.*[^\s,:(–-])[\s,:–-]+$/u', $debut, $m)) {
            return [$m[1], mb_substr($titre, -mb_strlen($sousTitre))];
        }

        return [$titre, $sousTitre];
    }

    /**
     * Image à montrer pour une étape (#650) : la sienne, avec le texte alternatif de la médiathèque, sinon celle de son
     * interactif, décorative comme les autres images d'un jeu (texte vide).
     *
     * @param array<string, string> $textes voir `textesDesImages()`
     *
     * @return array{adresse: string, texteAlternatif: string, origine: 'etape'|'interactif'}|null null : aucune image
     */
    private function imageDEtape(ParcoursInteractif $etape, array $textes): ?array
    {
        $adresse = $this->adresses->absolue($etape->getImageMontree());

        return null === $adresse ? null : [
            'adresse' => $adresse,
            'texteAlternatif' => null === $etape->getImage() ? '' : $textes[$etape->getImage()] ?? '',
            'origine' => null === $etape->getImage() ? 'interactif' : 'etape',
        ];
    }

    /**
     * Joueurs d'une partie de l'étape (#602), avec la règle des parties ({@see Places}) ; null si ni l'interactif ni la
     * configuration de l'étape n'en disent rien.
     *
     * @return array{min: int, max: int, seul: bool}|null `seul` : une personne peut jouer seule
     */
    public static function joueurs(ParcoursInteractif $etape): ?array
    {
        $schema = $etape->getInteractif()->getConfigSchema();
        $declarees = Places::declarees($schema);
        $configure = $etape->getEffectiveConfig()['joueursMax'] ?? null;
        if (!\is_array($schema['x-navinum']['joueurs'] ?? null) && !is_numeric($configure)) {
            return null;
        }
        $places = Places::reglees($declarees, $configure);

        return ['seul' => $places['seul'] || 1 === $places['max'] || 1 === $declarees['min']] + $places;
    }

    /**
     * Seul ou à plusieurs, en mots ; null si on ne le sait pas.
     *
     * @param array{min: int, max: int, seul: bool}|null $joueurs `joueurs` d'une étape du catalogue
     */
    public static function texteJoueurs(?array $joueurs): ?string
    {
        if (null === $joueurs) {
            return null;
        }
        ['min' => $min, 'max' => $max, 'seul' => $seul] = $joueurs;
        if (1 === $max) {
            return 'Se joue seul';
        }
        if ($seul) {
            return "Seul ou à plusieurs, jusqu'à $max joueurs";
        }
        if (1 === $min) {
            return "À plusieurs, jusqu'à $max joueurs";
        }

        return $min === $max ? "À $max joueurs" : "De $min à $max joueurs";
    }

    /**
     * Titre d'une étape pour le visiteur : le champ `titre` de l'étape (#464) s'il est rempli ; sinon, si le
     * `configSchema` de l'interactif déclare une liste qui nomme l'étape (`"x-navinum": { "titre": "<champ>" }`) et que
     * la configuration n'en contient qu'un élément, « <premier mot de l'interactif> : <champ de cet élément> » (ex. une
     * étape réglée sur un seul thème) ; sinon le libellé de l'interactif. La clé `titre` de la configuration n'est
     * jamais lue : c'est un réglage du jeu quand son schéma la déclare.
     */
    public static function titre(ParcoursInteractif $etape): string
    {
        return self::titreDepuis($etape->getTitre(), $etape->getEffectiveConfig(), $etape->getInteractif()->getConfigSchema() ?? [], $etape->getInteractif()->getLibelle());
    }

    /**
     * Le même titre depuis le champ de l'étape, la configuration effective, le schéma et le libellé de l'interactif
     * (les migrations le calculent sans entité).
     */
    public static function titreDepuis(?string $titre, array $config, array $schema, string $libelleInteractif): string
    {
        if (null !== $titre && '' !== trim($titre)) {
            return trim($titre);
        }
        $libelle = self::nomDeLElementUnique($schema, $schema, $config);
        if (null !== $libelle) {
            // Le premier mot du libellé de l'interactif suffit à dire le type de jeu
            $type = preg_split('/[\s-]+/u', trim($libelleInteractif))[0] ?: $libelleInteractif;

            return $type.' : '.$libelle;
        }

        return $libelleInteractif;
    }

    /**
     * Sépare l'ancienne clé `titre` d'une configuration d'étape (avant #464) : rend le titre de l'étape et la
     * configuration sans cette clé. Laissée en place si le schéma de l'interactif déclare lui-même un champ `titre`
     * (c'est alors un réglage du jeu, pas le titre de l'étape).
     *
     * @return array{0: ?string, 1: ?array<string, mixed>}
     */
    public static function separerTitre(?array $config, array $schema): array
    {
        if (null === $config || !\array_key_exists('titre', $config) || \array_key_exists('titre', \is_array($schema['properties'] ?? null) ? $schema['properties'] : [])) {
            return [null, $config];
        }
        $titre = \is_string($config['titre']) && '' !== trim($config['titre']) ? trim($config['titre']) : null;
        unset($config['titre']);

        return [$titre, [] === $config ? null : $config];
    }

    /** Champ `x-navinum.titre` de l'unique élément d'une liste qui nomme l'étape, cherché dans les objets imbriqués. */
    private static function nomDeLElementUnique(array $racine, array $schema, mixed $config): ?string
    {
        $schema = ParcoursSchema::resoudre($racine, $schema);
        if (!\is_array($config) || ParcoursSchema::enListe($schema, $config)) {
            return null;
        }
        foreach (ParcoursSchema::enfants($racine, $schema, $config) as $nom => $sous) {
            $champ = $sous['x-navinum']['titre'] ?? null;
            $valeur = $config[$nom];
            if (\is_string($champ) && \is_array($valeur) && array_is_list($valeur) && 1 === \count($valeur)
                && \is_string($valeur[0][$champ] ?? null) && '' !== trim($valeur[0][$champ])) {
                return trim($valeur[0][$champ]);
            }
            if (null !== ($trouve = self::nomDeLElementUnique($racine, $sous, $valeur))) {
                return $trouve;
            }
        }

        return null;
    }

    /**
     * Lance une étape : crée un jeton de lancement (rattaché au joueur s'il est connecté) et rend l'adresse de
     * l'interactif. Null si l'étape n'existe pas, n'a pas d'adresse ou n'est que dans une exposition en préparation (#818).
     *
     * @param mixed $expositionId exposition où se trouve le visiteur (#611) : le jeu l'y ramène. Le parcours peut être dans
     *                            plusieurs ; absente ou inconnue, celle du poste s'il y en a un ; terminée ou sans
     *                            ce parcours, le serveur choisit
     * @param Poste|null $poste écran du musée d'où vient la demande (#128), reconnu par le serveur
     *
     * @return array{url: string, expiresAt: string}|null
     *
     * @throws JeuPasEncoreOuvert le joueur doit d'abord finir un autre jeu du parcours (#818)
     */
    public function lancer(string $etapeId, ?Visiteur $joueur, mixed $expositionId = null, ?Poste $poste = null): ?array
    {
        if (!Uuid::isValid($etapeId)) {
            return null;
        }
        $etape = $this->em->find(ParcoursInteractif::class, Uuid::fromString($etapeId));
        if (null === $etape || $etape->getParcours()->estEnPreparation()) {
            return null;
        }
        $this->exigerOuvert($etape, $joueur, $poste);
        $exposition = \is_string($expositionId) && Uuid::isValid($expositionId) ? $this->em->find(Exposition::class, Uuid::fromString($expositionId)) : null;
        $jeton = $this->lancements->createToken($etape->getInteractif(), $etape, $joueur, $exposition ?? $poste?->getExposition(), poste: $poste);
        $url = $this->lancements->launchUrl($jeton);
        if (null === $url) {
            return null;
        }

        return ['url' => $this->adresses->absolue($url), 'expiresAt' => $jeton->getExpiresAt()->format(\DATE_ATOM)];
    }

    /**
     * Retour d'un joueur connecté vers un interactif hébergé (#173, #681) : toujours un lancement neuf, qui lui remet ce joueur (il ne
     * voit pas la session du portail, servi sur son sous-domaine).
     *
     * @param mixed $origine jeton du lancement d'où vient le joueur, même expiré : seules son étape et son exposition sont reprises,
     *                       jamais son joueur ni sa partie. Absent, inconnu ou d'un autre interactif : configuration de
     *                       l'interactif, sans étape
     *
     * @return array{url: string, expiresAt: string, etape: ?string}|null null : interactif inconnu ou non hébergé par Navinum, ou étape
     *                                                                  qui n'est que dans une exposition en préparation (#818), ou essai de
     *                                                                  réglages (#824 : un lancement ordinaire compterait, avec d'autres réglages)
     *
     * @throws JeuPasEncoreOuvert le joueur doit d'abord finir un autre jeu du parcours (#818)
     */
    public function lancerInteractif(string $interactifId, Visiteur $joueur, ?Poste $poste = null, mixed $origine = null): ?array
    {
        $interactif = Uuid::isValid($interactifId) ? $this->em->find(Interactif::class, Uuid::fromString($interactifId)) : null;
        if (null === $interactif || !$interactif->isHeberge()) {
            return null;
        }
        $origine = \is_string($origine) && preg_match('/^[a-f0-9]{48}$/D', $origine) ? $this->em->getRepository(LaunchToken::class)->findOneBy(['token' => $origine, 'interactif' => $interactif]) : null;
        if (true === $origine?->estUnEssai()) {
            return null;
        }
        $etape = $origine?->getParcoursInteractif();
        if (null !== $etape) {
            if ($etape->getParcours()->estEnPreparation()) {
                return null;
            }
            $this->exigerOuvert($etape, $joueur, $poste);
        }
        $jeton = $this->lancements->createToken($interactif, $etape, $joueur, $origine?->getExposition() ?? $poste?->getExposition(), poste: $poste);
        $url = $this->lancements->launchUrl($jeton);

        return null === $url ? null : ['url' => $this->adresses->absolue($url), 'expiresAt' => $jeton->getExpiresAt()->format(\DATE_ATOM), 'etape' => $etape?->getId()->toRfc4122()];
    }

    private function exigerOuvert(ParcoursInteractif $etape, ?Visiteur $joueur, ?Poste $poste): void
    {
        if (null !== $avant = $this->ouverture->aFinirAvant($etape, $joueur, $poste)) {
            throw new JeuPasEncoreOuvert($avant);
        }
    }

    /**
     * Progression du joueur : XP et niveau, médailles, étapes jouées (terminées ou en cours) et la partie à reprendre.
     *
     * @return array<string, mixed>
     */
    public function progression(Visiteur $joueur): array
    {
        $totalXp = $this->xp->getTotalByVisiteur($joueur->getId())['total'];
        $medailles = $this->em->getRepository(VisiteurMedaille::class)->count(['visiteur' => $joueur]);

        // Parties du joueur lancées par un jeton (connection « launch:<début du jeton>[:<joueur>] »)
        $parties = $this->em->getRepository(LogVisite::class)->createQueryBuilder('l')
            ->where('l.visiteur = :joueur')->andWhere('l.connection LIKE :lancement')
            ->setParameter('joueur', $joueur)->setParameter('lancement', 'launch:%')
            ->orderBy('l.start_at', \SortDirection::Descending)->addOrderBy('l.id', \SortDirection::Descending)->setMaxResults(500)
            ->getQuery()->getResult();
        $prefixes = array_values(array_unique(array_map(static fn (LogVisite $l) => explode(':', (string) $l->getConnection())[1] ?? '', $parties)));
        $etapeDuPrefixe = [];
        if ([] !== $prefixes) {
            foreach ($this->em->createQuery('SELECT SUBSTRING(t.token, 1, 16) AS prefixe, IDENTITY(t.parcoursInteractif) AS etape FROM '.LaunchToken::class.' t WHERE SUBSTRING(t.token, 1, 16) IN (:prefixes) AND t.parcoursInteractif IS NOT NULL')
                ->setParameter('prefixes', $prefixes)->getArrayResult() as $ligne) {
                $etapeDuPrefixe[$ligne['prefixe']] = (string) $ligne['etape'];
            }
        }

        $etapes = [];
        $interrompues = []; // dernière partie de chaque étape, si elle n'est pas finie et date de moins de 7 jours ; la plus récente d'abord
        $dernieresFins = [];
        foreach ($parties as $partie) {
            $etapeId = $etapeDuPrefixe[explode(':', (string) $partie->getConnection())[1] ?? ''] ?? null;
            if (null === $etapeId) {
                continue;
            }
            $etapeId = Uuid::fromString($etapeId)->toRfc4122();
            $terminee = null !== $partie->getEndAt();
            if (!isset($etapes[$etapeId]) && !$terminee && $partie->getStartAt() > new \DateTime('-7 days')) {
                $interrompues[$etapeId] = $partie;
            }
            $etat = $etapes[$etapeId] ?? ['etat' => 'en_cours', 'meilleurScore' => null, 'parties' => 0, 'fini' => false, 'derniereFois' => $partie->getStartAt()->format(\DATE_ATOM)];
            ++$etat['parties'];
            $etat['fini'] = $etat['fini'] || $partie->isFini(); // ouvre le jeu suivant (#818)
            if ($terminee) {
                $etat['etat'] = 'termine';
                $dernieresFins[$etapeId] = max($dernieresFins[$etapeId] ?? null, $partie->getEndAt());
                // Un jeu sans score n'a pas de « meilleur score : 0 » (#855)
                $etat['meilleurScore'] = null === $partie->getScore() ? $etat['meilleurScore'] : max($etat['meilleurScore'] ?? 0, $partie->getScore());
            }
            $etapes[$etapeId] = $etat;
        }
        // Un jeu déjà fini, relancé puis interrompu, se reprend (#882) ; pas s'il a été fini depuis ce lancement (autre onglet)
        $reprendre = null;
        foreach ($interrompues as $etapeId => $partie) {
            if (!isset($dernieresFins[$etapeId]) || $dernieresFins[$etapeId] <= $partie->getStartAt()) {
                $reprendre = ['etape' => $etapeId, 'depuis' => $partie->getStartAt()->format(\DATE_ATOM), 'score' => $partie->getScore()];
                break;
            }
        }

        $finis = array_map(static fn (MemoireJoueur $m): array => Fiches::niveauxFinis($m->getInteractif()->getId()->toRfc4122(), $m->getEtat()),
            $this->em->getRepository(MemoireJoueur::class)->findBy(['visiteur' => $joueur]));

        return [
            'totalXp' => $totalXp,
            'xpParTypologie' => $this->xp->parTypologie($joueur->getId()),
            'niveau' => Niveaux::pour($totalXp),
            'medailles' => $medailles,
            'etapesJouees' => \count($etapes),
            'etapes' => (object) $etapes,
            'reprendre' => $reprendre,
            'niveauxFinis' => array_merge(...$finis), // étapes du chemin d'une fiche à ouvrir (#706)
        ];
    }

    /**
     * Ce qu'une partie a rapporté à ce joueur (#602), pour le montrer à son retour sur le portail : seulement ses propres
     * gains, même si d'autres ont joué avec le même lancement. Tout à zéro pour un lancement inconnu ou sans gain.
     *
     * @param string $lancement jeton du lancement (`?nv=`), même expiré
     *
     * @return array{xp: int, medailles: list<array{libelle: string, description: ?string, image: ?string}>}
     */
    public function gains(Visiteur $joueur, string $lancement): array
    {
        $partie = 'launch:'.substr($lancement, 0, 16);
        $xp = $this->em->createQuery('SELECT COALESCE(SUM(x.score), 0) FROM '.Xp::class.' x WHERE x.visiteur = :joueur AND x.connection = :partie')
            ->setParameter('joueur', $joueur->getId(), 'uuid')->setParameter('partie', $partie)->getSingleScalarResult();
        $medailles = $this->em->getRepository(VisiteurMedaille::class)
            ->findBy(['visiteur' => $joueur, 'connection' => $partie], ['createdAt' => \SortDirection::Ascending]);

        return [
            'xp' => (int) $xp,
            'medailles' => array_map(fn (VisiteurMedaille $m) => [
                'libelle' => (string) $m->getMedaille()->getLibelle(),
                'description' => $m->getMedaille()->getDescription(),
                'image' => $this->adresses->absolue($m->getMedaille()->getImage()),
            ], $medailles),
        ];
    }
}
