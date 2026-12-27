<?php

namespace App\Service;

use App\Entity\Interactif;
use App\Entity\MemoireJoueur;
use App\Entity\Visiteur;
use Doctrine\ORM\EntityManagerInterface;

/**
 * Mémoire du joueur par interactif (#176) : lire, écrire, effacer un petit état JSON. Navinum n'en interprète pas le
 * contenu (socle générique) ; il en limite seulement la taille.
 */
final class MemoireJoueurs
{
    /** Taille maximale de l'état, en octets de JSON (32 Ko, #700 ; connue aussi de la librairie, DejaVu.js : à changer ensemble). */
    public const TAILLE_MAX = 32768;

    public function __construct(private readonly EntityManagerInterface $em)
    {
    }

    public function trouver(Visiteur $visiteur, Interactif $interactif): ?MemoireJoueur
    {
        return $this->em->getRepository(MemoireJoueur::class)->findOneBy(['visiteur' => $visiteur, 'interactif' => $interactif]);
    }

    /**
     * Remplace l'état du joueur pour cet interactif.
     *
     * @throws \InvalidArgumentException état qui n'est pas un objet JSON, ou trop gros
     */
    public function ecrire(Visiteur $visiteur, Interactif $interactif, mixed $etat): MemoireJoueur
    {
        if (!\is_array($etat) || (array_is_list($etat) && [] !== $etat)) {
            throw new \InvalidArgumentException('L’état doit être un objet JSON.');
        }
        if (\strlen((string) json_encode($etat)) > self::TAILLE_MAX) {
            throw new \InvalidArgumentException(\sprintf('L’état dépasse %d octets.', self::TAILLE_MAX));
        }
        $memoire = $this->trouver($visiteur, $interactif) ?? new MemoireJoueur($visiteur, $interactif);
        $memoire->setEtat($etat);
        $this->em->persist($memoire);
        $this->em->flush();

        return $memoire;
    }

    public function effacer(Visiteur $visiteur, Interactif $interactif): void
    {
        $memoire = $this->trouver($visiteur, $interactif);
        if (null !== $memoire) {
            $this->em->remove($memoire);
            $this->em->flush();
        }
    }

    /** Efface toute la mémoire du visiteur (suppression du compte). */
    public function effacerTout(Visiteur $visiteur): void
    {
        $this->em->createQuery('DELETE FROM '.MemoireJoueur::class.' m WHERE m.visiteur = :v')->setParameter('v', $visiteur)->execute();
    }

    /** @return list<array{interactif: ?string, etat: array<mixed>, modifieeLe: string}> */
    public function exporter(Visiteur $visiteur): array
    {
        return array_map(static fn (MemoireJoueur $m) => [
            'interactif' => $m->getInteractif()->getLibelle(),
            'etat' => $m->getEtat(),
            'modifieeLe' => $m->getUpdatedAt()->format(\DATE_ATOM),
        ], $this->em->getRepository(MemoireJoueur::class)->findBy(['visiteur' => $visiteur], ['createdAt' => \SortDirection::Ascending]));
    }
}
