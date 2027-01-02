<?php

namespace App\Portail;

use App\Entity\Interactif;
use App\Entity\Medaille;
use App\Entity\Media;
use App\Entity\ParcoursInteractif;
use App\Service\MediasConfiguration;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

/**
 * Crédits des œuvres montrées aux visiteurs (#447) : page `/credits` du portail.
 *
 * Quatre sources, rien de propre à un jeu :
 * - la **médiathèque** (auteur, source, licence de chaque image) pour les images d'une exposition, d'un parcours, d'un
 *   interactif, d'une médaille ou d'une configuration ;
 * - la clé **`credits`** du manifeste d'un interactif, pour ce qui est livré dans son dossier (photos, modèles, données) ;
 * - le fichier **`public/theme/credits.json`** (même format, #614) pour ce qui appartient à Navinum lui-même : logo,
 *   avatars, polices. Vide : rien n'est affiché ;
 * - le **fond de carte** de chaque exposition montrée en carte (#878), `credits` de son `carte.json` ({@see Cartes}).
 *
 * Seulement ce que le visiteur peut voir : expositions en cours ou à venir (`Portail::catalogue()`), configurations sans
 * leurs secrets. Une image secrète (révélée en cours de jeu) n'est donc pas annoncée ici : son titre serait un indice.
 */
final class Credits
{
    /** Champs d'un crédit et leur longueur maximale (celle de la médiathèque pour les champs communs). */
    private const CHAMPS = ['titre' => 255, 'auteur' => 255, 'source' => 500, 'licence' => 120, 'licenceUrl' => 500, 'modifications' => 255];
    private const NOMBRE_MAX = 200;

    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly Portail $portail,
        private readonly MediasConfiguration $medias,
        private readonly Cartes $cartes,
        #[Autowire('%kernel.project_dir%/public/theme/credits.json')] private readonly string $fichierNavinum,
    ) {
    }

    /**
     * Crédits de Navinum lui-même, déclarés dans un fichier JSON. Fichier absent ou mal rempli : aucun crédit, la page
     * reste affichée (le fichier livré est vérifié par les tests).
     *
     * @return list<array<string, ?string>>
     */
    public static function duFichier(string $fichier): array
    {
        $credits = is_file($fichier) ? json_decode((string) file_get_contents($fichier), true) : null;

        return [] === self::erreurs($credits) ? array_values(self::uniques(array_map(self::presenter(...), $credits))) : [];
    }

    /**
     * Erreurs de la clé `credits` d'un manifeste : liste d'objets `{ titre, auteur, source, licence, licenceUrl,
     * modifications }`, `titre` et `licence` obligatoires, `auteur` aussi quand la licence l'exige.
     *
     * @return list<string>
     */
    public static function erreurs(mixed $credits): array
    {
        if (!\is_array($credits) || !array_is_list($credits)) {
            return ['une liste de crédits est attendue.'];
        }
        if (\count($credits) > self::NOMBRE_MAX) {
            return [\sprintf('%d crédits au plus.', self::NOMBRE_MAX)];
        }
        $erreurs = [];
        foreach ($credits as $i => $credit) {
            $ou = \sprintf('crédit %d : ', $i + 1);
            if (!\is_array($credit) || array_is_list($credit)) {
                $erreurs[] = $ou.'un objet { titre, auteur, source, licence } est attendu.';
                continue;
            }
            foreach ($credit as $champ => $valeur) {
                if (!isset(self::CHAMPS[$champ])) {
                    $erreurs[] = $ou.\sprintf('champ « %s » inconnu (%s).', $champ, implode(', ', array_keys(self::CHAMPS)));
                } elseif (!\is_string($valeur) || mb_strlen($valeur) > self::CHAMPS[$champ]) {
                    $erreurs[] = $ou.\sprintf('« %s » doit être un texte de %d caractères au plus.', $champ, self::CHAMPS[$champ]);
                }
            }
            $rempli = static fn (string $champ): bool => \is_string($credit[$champ] ?? null) && '' !== trim($credit[$champ]);
            foreach (['titre', 'licence'] as $champ) {
                if (!$rempli($champ)) {
                    $erreurs[] = $ou.\sprintf('« %s » est obligatoire.', $champ);
                }
            }
            if (!$rempli('auteur') && $rempli('licence') && Licences::exigeAuteur($credit['licence'])) {
                $erreurs[] = $ou.\sprintf('« auteur » est obligatoire avec la licence « %s ».', trim($credit['licence']));
            }
            if ($rempli('licenceUrl') && null === self::lien($credit['licenceUrl'])) {
                $erreurs[] = $ou.'« licenceUrl » doit être une adresse http(s).';
            }
        }

        return $erreurs;
    }

    /**
     * Crédits à afficher, par interactif (ordre alphabétique), puis ceux des expositions et des parcours. Une œuvre n'est
     * citée qu'une fois par section ; un interactif sans crédit n'y est pas. À la fin, ceux de Navinum.
     *
     * @return array{navinum: list<array<string, ?string>>, interactifs: list<array{id: string, libelle: string, credits: list<array<string, ?string>>}>, expositions: list<array<string, ?string>>}
     */
    public function visibles(): array
    {
        $expositions = $this->portail->catalogue()['expositions'];
        $adressesExpositions = [];
        $parInteractif = [];
        $idsEtapes = [];
        $fonds = [];
        foreach ($expositions as $e) {
            if (null !== $this->cartes->page($e)) {
                $fonds[$e['fondCarte']] = array_map(self::presenter(...), $this->cartes->fond($e['fondCarte'])['credits'] ?? []);
            }
            foreach ($e['parcours'] as $p) {
                foreach ($p['etapes'] as $etape) {
                    $parInteractif[$etape['interactif']['id']][] = $etape;
                    $idsEtapes[] = $etape['id'];
                }
            }
            $e['parcours'] = array_map(static fn (array $p) => array_diff_key($p, ['etapes' => true]), $e['parcours']);
            $adressesExpositions[] = $e;
        }

        // Images des configurations publiques : celle de chaque étape, sans ses secrets. Avant les scènes du portail : l'œuvre
        // montrée dans le jeu donne son titre, pas un détail détouré de la même œuvre (#631)
        foreach ($this->em->getRepository(ParcoursInteractif::class)->findBy(['id' => $idsEtapes]) as $etape) {
            $interactif = $etape->getInteractif();
            $config = $this->medias->publique($interactif, $etape->getEffectiveConfig());
            array_unshift($parInteractif[$interactif->getId()->toRfc4122()], [$config, $this->medias->adressesDesTextes($interactif, $config)]);
        }
        // Médailles : avec leur interactif, sinon avec les expositions (celles du musée entier, sans rattachement, comprises)
        foreach ($this->em->getRepository(Medaille::class)->findAll() as $medaille) {
            $interactif = $medaille->getInteractif()?->getId()->toRfc4122();
            $exposition = $medaille->getExposition()?->getId()->toRfc4122();
            if (null !== $interactif && isset($parInteractif[$interactif])) {
                $parInteractif[$interactif][] = $medaille->getImage();
            } elseif (null === $exposition ? null === $interactif : \in_array($exposition, array_column($expositions, 'id'), true)) {
                $adressesExpositions[] = $medaille->getImage();
            }
        }

        $medias = $this->medias([$adressesExpositions, $parInteractif]);
        $sections = [];
        $cites = [];
        foreach ($this->em->getRepository(Interactif::class)->findBy(['id' => array_keys($parInteractif)], ['libelle' => 'ASC']) as $interactif) {
            $id = $interactif->getId()->toRfc4122();
            // Ceux du manifeste d'abord : plus précis que ceux de la médiathèque pour la même œuvre
            $credits = self::uniques([...array_map(self::presenter(...), $interactif->getCredits() ?? []), ...self::deMedias($parInteractif[$id], $medias)]);
            $cites += $credits;
            if ([] !== $credits) {
                $sections[] = ['id' => $id, 'libelle' => $interactif->getLibelle(), 'credits' => array_values($credits)];
            }
        }

        return [
            'navinum' => self::duFichier($this->fichierNavinum),
            'interactifs' => $sections,
            'expositions' => array_values(array_diff_key(self::uniques([...self::deMedias($adressesExpositions, $medias), ...array_merge(...array_values($fonds))]), $cites)),
        ];
    }

    /**
     * Images de la médiathèque citées quelque part dans des données (adresses relatives ou absolues, miniatures comprises).
     *
     * @return array<string, Media> par fichier et par miniature
     */
    private function medias(array $donnees): array
    {
        $fichiers = self::fichiers($donnees);
        $medias = [];
        foreach ([] === $fichiers ? [] : $this->em->getRepository(Media::class)->createQueryBuilder('m')
            ->where('m.fichier IN (:fichiers) OR m.miniature IN (:fichiers)')->setParameter('fichiers', $fichiers)
            ->getQuery()->getResult() as $media) {
            $medias[$media->getFichier()] = $media;
            if (null !== $media->getMiniature()) {
                $medias[$media->getMiniature()] = $media;
            }
        }

        return $medias;
    }

    /** @return list<string> fichiers de la médiathèque (sans `/medias/`) */
    private static function fichiers(array $donnees): array
    {
        $fichiers = [];
        array_walk_recursive($donnees, static function (mixed $v) use (&$fichiers): void {
            if (\is_string($v) && 1 === preg_match('#^(?:https?://[^/\s]+)?'.preg_quote(Media::DOSSIER_PUBLIC, '#').'([^\s?\#]+)$#', $v, $m)) {
                $fichiers[$m[1]] = $m[1];
            }
        });

        return array_values($fichiers);
    }

    /**
     * @param array<string, Media> $medias
     *
     * @return list<array<string, ?string>> crédits des images citées, sans celles dont rien n'est renseigné
     */
    private static function deMedias(array $donnees, array $medias): array
    {
        $credits = [];
        foreach (self::fichiers($donnees) as $fichier) {
            $m = $medias[$fichier] ?? null;
            if (null !== $m && '' !== trim($m->getAuteur().$m->getSource().$m->getLicence())) {
                $credits[] = self::presenter(['titre' => $m->getTitre(), 'auteur' => $m->getAuteur(), 'source' => $m->getSource(), 'licence' => $m->getLicence()]);
            }
        }

        return $credits;
    }

    /**
     * @param array<string, ?string> $credit
     *
     * @return array<string, ?string> tous les champs, vides à null ; `sourceUrl` et `licenceUrl` : http(s) seulement
     */
    private static function presenter(array $credit): array
    {
        $c = [];
        foreach (array_keys(self::CHAMPS) as $champ) {
            $valeur = trim((string) ($credit[$champ] ?? ''));
            $c[$champ] = '' === $valeur ? null : $valeur;
        }
        $c['sourceUrl'] = self::lien($c['source']);
        $c['licenceUrl'] = self::lien($c['licenceUrl']) ?? Licences::adresse($c['licence']);

        return $c;
    }

    /** Adresse http(s) utilisable dans un lien, sinon null (la source d'une image peut être un simple texte). */
    private static function lien(?string $adresse): ?string
    {
        $adresse = trim((string) $adresse);

        return 1 === preg_match('#^https?://[^\s/]+\S*$#i', $adresse) ? $adresse : null;
    }

    /**
     * Une œuvre (même source ; sans source, même titre et même auteur) n'est citée qu'une fois : la première l'emporte.
     *
     * @param list<array<string, ?string>> $credits
     *
     * @return array<string, array<string, ?string>>
     */
    private static function uniques(array $credits): array
    {
        $uniques = [];
        foreach ($credits as $c) {
            // Avec le titre pour une source qui n'est pas une adresse (« Collection du musée » : plusieurs œuvres)
            $uniques[null !== $c['sourceUrl'] ? rawurldecode($c['sourceUrl']) : $c['titre'].'|'.$c['auteur'].'|'.$c['source']] ??= $c;
        }

        return $uniques;
    }
}
