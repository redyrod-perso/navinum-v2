<?php

namespace App\Service;

use App\Entity\Exposition;
use App\Entity\Interactif;
use App\Entity\Media;
use App\Entity\Medaille;
use App\Entity\PageLegale;
use App\Entity\Parcours;
use App\Entity\ParcoursInteractif;
use App\Portail\Fiches;
use App\Portail\Portail;
use App\Portail\Scenes;
use Doctrine\ORM\EntityManagerInterface;
use enshrined\svgSanitize\Sanitizer;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\HttpFoundation\File\UploadedFile;
use Symfony\Component\Uid\Uuid;

/**
 * Médiathèque (#83) : enregistre les images envoyées dans l'admin, contrôle leur contenu, crée une miniature et
 * retrouve où une image est utilisée.
 *
 * - Types acceptés d'après le **contenu** du fichier (pas son extension) : JPEG, PNG, WebP, GIF, SVG.
 * - SVG nettoyé (scripts, gestionnaires d'événements et références externes retirés) avant stockage.
 * - 8 Mo et 6 000 px de côté au plus ; miniature de 480 px de large (WebP) pour les images plus grandes.
 * - Fichiers sous `public/medias/AAAA/MM/<uuid>.<ext>`, nom imprévisible, jamais le nom envoyé.
 */
final class Mediatheque
{
    public const TAILLE_MAX = 8 * 1024 * 1024;
    public const COTE_MAX = 6000;
    public const LARGEUR_MINIATURE = 480;
    public const TYPES = [
        'image/jpeg' => 'jpg',
        'image/png' => 'png',
        'image/webp' => 'webp',
        'image/gif' => 'gif',
        'image/svg+xml' => 'svg',
    ];

    public function __construct(
        private readonly EntityManagerInterface $em,
        #[Autowire('%app.medias_dir%')] private readonly string $dossier,
    ) {
    }

    /** Dossier des fichiers (`public/medias`). */
    public function dossier(): string
    {
        return $this->dossier;
    }

    /**
     * @param array{titre?: ?string, texteAlternatif?: ?string, auteur?: ?string, source?: ?string, licence?: ?string} $infos
     *
     * @throws MediaRefuse
     */
    public function enregistrer(UploadedFile $envoi, array $infos = []): Media
    {
        [$type, $largeur, $hauteur, $contenuSvg] = $this->controler($envoi);
        $chemin = $envoi->getPathname();
        $taille = (int) $envoi->getSize();

        $sousDossier = date('Y/m');
        $nom = Uuid::v7()->toRfc4122();
        $fichier = $sousDossier.'/'.$nom.'.'.self::TYPES[$type];
        $destination = $this->dossier.'/'.$sousDossier;
        if (!is_dir($destination) && !@mkdir($destination, 0775, true) && !is_dir($destination)) {
            throw new MediaRefuse('Dossier des médias inaccessible.');
        }
        if (null !== $contenuSvg) {
            file_put_contents($this->dossier.'/'.$fichier, $contenuSvg);
            $taille = \strlen($contenuSvg);
        } elseif (!@copy($chemin, $this->dossier.'/'.$fichier)) {
            throw new MediaRefuse('Enregistrement du fichier impossible.');
        }

        $media = (new Media())
            ->setFichier($fichier)
            ->setNomOriginal($envoi->getClientOriginalName())
            ->setTypeMime($type)
            ->setTaille($taille)
            ->setLargeur($largeur)
            ->setHauteur($hauteur);
        $this->renseigner($media, $infos + ['titre' => pathinfo($envoi->getClientOriginalName(), \PATHINFO_FILENAME)]);
        $media->setMiniature($this->miniature($media, $sousDossier.'/'.$nom));

        $this->em->persist($media);
        $this->em->flush();

        return $media;
    }

    /**
     * Contrôles d'un envoi, sans rien enregistrer (#226) : ceux de `enregistrer()`, pour une simulation (import d'un
     * manifeste en `--dry-run`) qui doit refuser ce que l'import réel refuserait.
     *
     * @throws MediaRefuse
     */
    public function verifier(UploadedFile $envoi): void
    {
        $this->controler($envoi);
    }

    /**
     * @return array{0: string, 1: ?int, 2: ?int, 3: ?string} type MIME réel, largeur, hauteur, SVG nettoyé
     *
     * @throws MediaRefuse
     */
    private function controler(UploadedFile $envoi): array
    {
        if (!$envoi->isValid()) {
            throw new MediaRefuse(\UPLOAD_ERR_INI_SIZE === $envoi->getError() || \UPLOAD_ERR_FORM_SIZE === $envoi->getError()
                ? 'Fichier trop lourd (8 Mo au plus).' : 'Envoi du fichier impossible.');
        }
        $taille = (int) $envoi->getSize();
        if ($taille > self::TAILLE_MAX) {
            throw new MediaRefuse('Fichier trop lourd (8 Mo au plus).');
        }
        if (0 === $taille) {
            throw new MediaRefuse('Fichier vide.');
        }

        $chemin = $envoi->getPathname();
        $type = self::typeReel($chemin);
        if (null === $type) {
            throw new MediaRefuse('Format non accepté : JPEG, PNG, WebP, GIF ou SVG uniquement.');
        }

        $contenuSvg = null;
        $largeur = $hauteur = null;
        if ('image/svg+xml' === $type) {
            $contenuSvg = self::nettoyerSvg((string) file_get_contents($chemin));
            if (null === $contenuSvg) {
                throw new MediaRefuse('Fichier SVG invalide.');
            }
        } else {
            $dimensions = @getimagesize($chemin);
            if (false === $dimensions || $dimensions[0] < 1 || $dimensions[1] < 1) {
                throw new MediaRefuse('Image illisible.');
            }
            [$largeur, $hauteur] = $dimensions;
            if ($largeur > self::COTE_MAX || $hauteur > self::COTE_MAX) {
                throw new MediaRefuse(\sprintf('Image trop grande (%d px de côté au plus).', self::COTE_MAX));
            }
        }

        return [$type, $largeur, $hauteur, $contenuSvg];
    }

    /** @param array{titre?: ?string, texteAlternatif?: ?string, auteur?: ?string, source?: ?string, licence?: ?string} $infos */
    public function renseigner(Media $media, array $infos): void
    {
        $texte = static fn (string $cle, int $max) => \array_key_exists($cle, $infos) && null !== $infos[$cle] && '' !== trim((string) $infos[$cle])
            ? mb_substr(trim((string) $infos[$cle]), 0, $max) : null;
        if (null !== ($titre = $texte('titre', 255))) {
            $media->setTitre($titre);
        }
        foreach (['texteAlternatif' => 255, 'auteur' => 255, 'source' => 500, 'licence' => 120] as $cle => $max) {
            if (\array_key_exists($cle, $infos)) {
                $media->{'set'.ucfirst($cle)}($texte($cle, $max));
            }
        }
    }

    /**
     * Où l'image est utilisée (médailles, interactifs, expositions, parcours, étapes, configurations, scènes du portail), pour prévenir avant suppression.
     *
     * @return list<string> ex. « Médaille « Œil de lynx » »
     */
    public function utilisations(Media $media): array
    {
        $adresses = array_unique([$media->getAdresse(), $media->getAdresseMiniature()]);
        $resultat = [];
        $chercher = function (string $classe, array $champs, string $libelle) use ($adresses, &$resultat): void {
            $qb = $this->em->getRepository($classe)->createQueryBuilder('e');
            $ou = $qb->expr()->orX();
            foreach ($champs as $champ) {
                $ou->add($qb->expr()->in('e.'.$champ, ':adresses'));
            }
            foreach ($qb->where($ou)->setParameter('adresses', $adresses)->getQuery()->getResult() as $entite) {
                $resultat[] = \sprintf('%s « %s »', $libelle, method_exists($entite, 'getLibelle') ? $entite->getLibelle() : (string) $entite);
            }
        };
        $chercher(Medaille::class, ['image'], 'Médaille');
        $chercher(Interactif::class, ['logo', 'image1', 'image2', 'image3', 'url_illustration'], 'Interactif');
        $chercher(Exposition::class, ['logo', 'url_illustration'], 'Exposition');
        $chercher(Parcours::class, ['image'], 'Parcours');

        // Images citées dans le Markdown des pages légales (#612)
        foreach ($this->em->getRepository(PageLegale::class)->findAll() as $page) {
            if ([] !== array_filter($adresses, static fn (string $adresse): bool => str_contains($page->getContenu(), $adresse))) {
                $resultat[] = \sprintf('Page légale « %s »', $page->getTitre());
            }
        }

        // Champs `navinum-media` des configurations : celle de l'interactif et celle de chaque étape (#223) ; images citées
        // par leurs textes mis en forme (`navinum-texte`, #578)
        $id = $media->getId()->toRfc4122();
        $dansLaConfiguration = static function (?array $schema, ?array $config) use ($adresses, $id): bool {
            $trouve = false;
            if (null !== $schema && null !== $config) {
                $trouve = \in_array($id, TextesConfiguration::medias($schema, $config), true);
                MediasConfiguration::parcourir($schema, $config, static function (mixed $valeur) use ($adresses, &$trouve) {
                    $trouve = $trouve || (\is_string($valeur) && \in_array($valeur, $adresses, true));

                    return $valeur;
                });
            }

            return $trouve;
        };
        // Valeurs par défaut du schéma d'un interactif : affichées tant que la configuration ne les remplace pas (#612)
        $dansLesDefauts = static fn (?array $schema): bool => null !== $schema
            && ([] !== array_intersect(MediasConfiguration::mediasDesDefauts($schema), $adresses)
                || \in_array($id, TextesConfiguration::mediasDesDefauts($schema), true));
        foreach ($this->em->getRepository(Interactif::class)->findAll() as $interactif) {
            if ($dansLesDefauts($interactif->getConfigSchema())) {
                $resultat[] = \sprintf('Valeurs par défaut de l’interactif « %s »', $interactif->getLibelle());
            }
            if ($dansLaConfiguration($interactif->getConfigSchema(), $interactif->getConfiguration())) {
                $resultat[] = \sprintf('Configuration de l’interactif « %s »', $interactif->getLibelle());
            }
        }
        // Scènes du portail (#597), d'une exposition et d'une étape
        $dansLaScene = static fn (?array $scene): bool => [] !== array_intersect(Scenes::images($scene), $adresses);
        foreach ($this->em->getRepository(Exposition::class)->findAll() as $exposition) {
            if ($dansLaScene($exposition->getScene())) {
                $resultat[] = \sprintf('Scène de l’exposition « %s »', $exposition->getLibelle());
            }
        }
        foreach ($this->em->getRepository(ParcoursInteractif::class)->findAll() as $etape) {
            if (\in_array($etape->getImage(), $adresses, true)) {
                $resultat[] = \sprintf('Image de l’étape « %s » du parcours « %s »', Portail::titre($etape), $etape->getParcours()->getLibelle());
            }
            if ($dansLaScene($etape->getScene())) {
                $resultat[] = \sprintf('Scène de l’étape « %s » du parcours « %s »', Portail::titre($etape), $etape->getParcours()->getLibelle());
            }
            if ([] !== array_intersect(Fiches::images($etape->getFiche()), $adresses)) {
                $resultat[] = \sprintf('Fiche de l’étape « %s » du parcours « %s »', Portail::titre($etape), $etape->getParcours()->getLibelle());
            }
            if ($dansLaConfiguration($etape->getInteractif()->getConfigSchema(), $etape->getConfig())) {
                $resultat[] = \sprintf('Étape « %s » du parcours « %s »', $etape->getInteractif()->getLibelle(), $etape->getParcours()->getLibelle());
            }
        }

        return $resultat;
    }

    /** Supprime l'image et ses fichiers. */
    public function supprimer(Media $media): void
    {
        foreach (array_filter([$media->getFichier(), $media->getMiniature()]) as $fichier) {
            $chemin = $this->dossier.'/'.$fichier;
            if (is_file($chemin)) {
                @unlink($chemin);
            }
        }
        $this->em->remove($media);
        $this->em->flush();
    }

    /** Type MIME d'après le contenu du fichier, parmi les types acceptés ; null sinon. */
    private static function typeReel(string $chemin): ?string
    {
        $type = (new \finfo(\FILEINFO_MIME_TYPE))->file($chemin) ?: '';
        if (\in_array($type, ['image/svg', 'text/xml', 'application/xml', 'text/plain', 'text/html'], true)) {
            // finfo reconnaît mal certains SVG : on regarde le début du fichier
            $debut = (string) file_get_contents($chemin, false, null, 0, 2048);
            $type = 1 === preg_match('/<svg[\s>]/i', $debut) ? 'image/svg+xml' : $type;
        }

        return isset(self::TYPES[$type]) ? $type : null;
    }

    /** SVG débarrassé de tout ce qui peut exécuter du code ou charger une ressource externe ; null si invalide. */
    private static function nettoyerSvg(string $svg): ?string
    {
        $sanitizer = new Sanitizer();
        $sanitizer->removeRemoteReferences(true);
        $sanitizer->minify(false);
        $propre = $sanitizer->sanitize($svg);

        return \is_string($propre) && '' !== trim($propre) ? $propre : null;
    }

    /**
     * L'image a-t-elle un fond transparent (#604, objets détourés des scènes du portail) ? Au moins un point à moitié
     * transparent. Regarde la miniature quand il y en a une : elle garde la transparence et se lit vite.
     *
     * @return bool|null null si on ne peut pas le savoir (autre format que PNG et WebP, fichier illisible, GD absent)
     */
    public function aUnFondTransparent(Media $media): ?bool
    {
        $chemin = $this->dossier.'/'.($media->getMiniature() ?? $media->getFichier());
        if (!\function_exists('imagecreatefromwebp') || !is_file($chemin)) {
            return null;
        }
        $image = match (self::typeReel($chemin)) {
            'image/png' => @imagecreatefrompng($chemin),
            'image/webp' => @imagecreatefromwebp($chemin),
            default => false,
        };
        if (false === $image) {
            return null;
        }
        if (!imageistruecolor($image)) {
            imagepalettetotruecolor($image);
        }
        [$largeur, $hauteur] = [imagesx($image), imagesy($image)];
        for ($y = 0; $y < $hauteur; ++$y) {
            for ($x = 0; $x < $largeur; ++$x) {
                if ((imagecolorat($image, $x, $y) >> 24 & 0x7F) >= 64) { // GD : 0 opaque, 127 transparent
                    return true;
                }
            }
        }

        return false;
    }

    /** Miniature WebP (480 px de large) d'une image plus large ; null si inutile ou impossible (GD absent, GIF, SVG). */
    private function miniature(Media $media, string $base): ?string
    {
        $type = $media->getTypeMime();
        if (!\function_exists('imagecreatetruecolor') || null === $media->getLargeur()
            || $media->getLargeur() <= self::LARGEUR_MINIATURE || !\in_array($type, ['image/jpeg', 'image/png', 'image/webp'], true)
            || !\function_exists('imagewebp')) {
            return null;
        }
        $source = match ($type) {
            'image/jpeg' => @imagecreatefromjpeg($this->dossier.'/'.$media->getFichier()),
            'image/png' => @imagecreatefrompng($this->dossier.'/'.$media->getFichier()),
            'image/webp' => @imagecreatefromwebp($this->dossier.'/'.$media->getFichier()),
        };
        if (false === $source) {
            return null;
        }
        $largeur = self::LARGEUR_MINIATURE;
        $hauteur = max(1, (int) round($media->getHauteur() * $largeur / $media->getLargeur()));
        $mini = imagecreatetruecolor($largeur, $hauteur);
        imagealphablending($mini, false);
        imagesavealpha($mini, true);
        imagecopyresampled($mini, $source, 0, 0, 0, 0, $largeur, $hauteur, $media->getLargeur(), $media->getHauteur());
        $fichier = $base.'-mini.webp';
        $ok = imagewebp($mini, $this->dossier.'/'.$fichier, 82);

        return $ok ? $fichier : null;
    }
}
