<?php

namespace App\Portail;

use App\Entity\Medaille;
use App\Entity\Visiteur;
use App\Entity\VisiteurMedaille;
use App\Gamification\GamificationService;
use App\Service\AdressesMedias;
use Doctrine\ORM\EntityManagerInterface;

/**
 * Médailles d'un visiteur, pour son profil (#603) : celles qu'il a, puis celles qu'il peut encore gagner dans les expositions
 * ouvertes.
 */
final class Medailles
{
    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly Portail $portail,
        private readonly AdressesMedias $adresses,
    ) {
    }

    /**
     * Obtenues : toutes, la plus récente d'abord, chacune une fois. À gagner : dans l'ordre des expositions, puis celles du
     * musée (sans exposition ni interactif), seulement si leur condition est écrite.
     *
     * @return list<array{libelle: string, description: ?string, image: ?string, condition: ?string, interactif: ?string, exposition: ?string, obtenue: bool, obtenueLe: ?string}>
     */
    public function pour(Visiteur $visiteur): array
    {
        $obtenues = [];
        $dates = [];
        $lignes = $this->em->createQuery('SELECT vm, m FROM '.VisiteurMedaille::class.' vm JOIN vm.medaille m WHERE vm.visiteur = :visiteur ORDER BY vm.createdAt DESC')
            ->setParameter('visiteur', $visiteur)->getResult();
        foreach ($lignes as $ligne) {
            $id = $ligne->getMedaille()->getId()->toRfc4122();
            $obtenues[$id] ??= $ligne->getMedaille();
            $dates[$id] ??= $ligne->getCreatedAt()->format(\DATE_ATOM);
        }

        // Rang de chaque exposition et de chaque interactif sur le portail ; interactif dont les règles citent une médaille
        $rangs = [];
        $jeux = [];
        $citees = [];
        $communes = []; // citées par plusieurs jeux (#502) : aucun n'est nommé
        foreach ($this->portail->expositions() as $rang => $exposition) {
            $rangs[$exposition->getId()->toRfc4122()] = $rang;
            foreach ($exposition->getParcours() as $parcours) {
                foreach ($parcours->getParcoursInteractifs() as $etape) {
                    $interactif = $etape->getInteractif();
                    $id = $interactif->getId()->toRfc4122();
                    if (isset($jeux[$id])) {
                        continue;
                    }
                    $jeux[$id] = $rang;
                    foreach (GamificationService::medaillesCitees($interactif) as $libelle) {
                        $communes[$libelle] = isset($citees[$libelle]);
                        $citees[$libelle] ??= $interactif;
                    }
                }
            }
        }

        $aGagner = [];
        foreach ($this->em->getRepository(Medaille::class)->findBy([], ['libelle' => \SortDirection::Ascending]) as $medaille) {
            $exposition = $medaille->getExposition()?->getId()->toRfc4122();
            $interactif = ($medaille->getInteractif() ?? $citees[$medaille->getLibelle()] ?? null)?->getId()->toRfc4122();
            $duMusee = null === $exposition && null === $interactif;
            $ouverte = (null === $exposition || isset($rangs[$exposition]))
                && (null === $interactif || isset($jeux[$interactif]) || isset($citees[$medaille->getLibelle()]))
                && (!$duMusee || '' !== trim((string) $medaille->getConditionObtention()));
            if ($ouverte && !isset($obtenues[$medaille->getId()->toRfc4122()])) {
                $aGagner[$rangs[$exposition] ?? $jeux[$interactif] ?? \PHP_INT_MAX][] = $medaille;
            }
        }
        ksort($aGagner);

        return array_map(function (Medaille $m) use ($dates, $citees, $communes) {
            $date = $dates[$m->getId()->toRfc4122()] ?? null;

            return [
                'libelle' => (string) $m->getLibelle(),
                'description' => $m->getDescription(),
                'image' => $this->adresses->absolue($m->getImage()),
                'condition' => $m->getConditionObtention(),
                'interactif' => ($m->getInteractif() ?? (($communes[$m->getLibelle()] ?? false) ? null : $citees[$m->getLibelle()] ?? null))?->getLibelle(),
                'exposition' => $m->getExposition()?->getLibelle(),
                'obtenue' => null !== $date,
                'obtenueLe' => $date,
            ];
        }, array_merge(array_values($obtenues), ...$aGagner));
    }
}
