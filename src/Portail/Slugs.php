<?php

namespace App\Portail;

use App\Entity\Exposition;
use App\Entity\Parcours;
use App\Entity\ParcoursInteractif;
use Doctrine\Bundle\DoctrineBundle\Attribute\AsDoctrineListener;
use Doctrine\ORM\EntityManagerInterface;
use Doctrine\ORM\Event\PrePersistEventArgs;
use Doctrine\ORM\Event\PreUpdateEventArgs;
use Doctrine\ORM\Events;
use Symfony\Component\String\Slugger\AsciiSlugger;

/**
 * Adresses lisibles du portail (#399) : `/expositions/<exposition>/<parcours>/<étape>`.
 *
 * - Calculé depuis le libellé (le titre pour une étape) à la création, en minuscules ASCII (`AsciiSlugger`).
 * - **Stable** : changer le libellé ne le change pas (un lien partagé ou un QR code imprimé reste valable) ; seule une
 *   modification à la main dans l'admin le change. Vidé dans l'admin, il est recalculé depuis le libellé.
 * - **Unique** : une exposition et un parcours partout (un parcours peut être dans plusieurs expositions, comme son
 *   libellé), une étape dans son parcours ; en cas de doublon, `-2`, `-3`…
 * - Un parcours ne s'appelle jamais `parcours` : `/expositions/<exposition>/parcours` est la liste des parcours.
 */
#[AsDoctrineListener(event: Events::prePersist)]
#[AsDoctrineListener(event: Events::preUpdate)]
final class Slugs
{
    /** Format accepté (aussi à la saisie dans l'admin) : minuscules, chiffres, tirets simples entre les mots. */
    public const FORMAT = '[a-z0-9]+(?:-[a-z0-9]+)*';
    public const LONGUEUR = 80;
    /** Mots réservés par les routes du portail, pour un parcours. */
    public const RESERVES_PARCOURS = ['parcours'];

    /** Slug d'un texte (sans unicité) ; `element` si le texte ne donne rien (ex. que des symboles). */
    public static function depuis(string $texte): string
    {
        $slug = (new AsciiSlugger('fr'))->slug($texte)->lower()->toString();
        $slug = trim(substr($slug, 0, self::LONGUEUR), '-');

        return '' === $slug ? 'element' : $slug;
    }

    /**
     * `base`, ou `base-2`, `base-3`… : le premier qui n'est ni pris ni réservé.
     *
     * @param list<string> $pris
     */
    public static function unique(string $base, array $pris, array $reserves = []): string
    {
        $interdits = array_flip([...$pris, ...$reserves]);
        $slug = $base;
        for ($n = 2; isset($interdits[$slug]); ++$n) {
            $suffixe = '-'.$n;
            $slug = rtrim(substr($base, 0, self::LONGUEUR - \strlen($suffixe)), '-').$suffixe;
        }

        return $slug;
    }

    public function prePersist(PrePersistEventArgs $args): void
    {
        $entite = $args->getObject();
        if ($this->concerne($entite) && '' === (string) $entite->getSlug()) {
            $entite->setSlug($this->calculer($args->getObjectManager(), $entite));
        }
    }

    /** Slug vidé dans l'admin : recalculé depuis le libellé actuel. */
    public function preUpdate(PreUpdateEventArgs $args): void
    {
        $entite = $args->getObject();
        if ($this->concerne($entite) && $args->hasChangedField('slug') && '' === (string) $args->getNewValue('slug')) {
            $slug = $this->calculer($args->getObjectManager(), $entite);
            $entite->setSlug($slug);
            $args->setNewValue('slug', $slug);
        }
    }

    private function concerne(object $entite): bool
    {
        return $entite instanceof Exposition || $entite instanceof Parcours || $entite instanceof ParcoursInteractif;
    }

    private function calculer(EntityManagerInterface $em, Exposition|Parcours|ParcoursInteractif $entite): string
    {
        if ($entite instanceof ParcoursInteractif) {
            // Les autres étapes du même parcours, celles en base comme celles créées dans le même enregistrement
            $pris = [];
            foreach ($entite->getParcours()->getParcoursInteractifs() as $autre) {
                if ($autre !== $entite && null !== $autre->getSlug()) {
                    $pris[] = $autre->getSlug();
                }
            }

            return self::unique(self::depuis(Portail::titre($entite)), $pris);
        }

        $classe = $entite::class;
        $base = self::depuis($entite->getLibelle());
        $pris = $em->getRepository($classe)->createQueryBuilder('e')->select('e.slug')
            ->where('e.slug = :base OR e.slug LIKE :suites')->andWhere('e.id != :id')
            ->setParameter('base', $base)->setParameter('suites', addcslashes($base, '%_').'-%')->setParameter('id', $entite->getId(), 'uuid')
            ->getQuery()->getSingleColumnResult();
        // Créés dans le même enregistrement (jeux de données), pas encore en base
        foreach ($em->getUnitOfWork()->getScheduledEntityInsertions() as $autre) {
            if ($autre instanceof $classe && $autre !== $entite && null !== $autre->getSlug()) {
                $pris[] = $autre->getSlug();
            }
        }

        return self::unique($base, $pris, $entite instanceof Parcours ? self::RESERVES_PARCOURS : []);
    }
}
