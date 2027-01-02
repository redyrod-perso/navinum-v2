<?php

namespace App\Arbre;

use App\Entity\Exposition;
use App\Entity\Interactif;
use App\Entity\Parcours;
use App\Entity\ParcoursInteractif;
use App\Entity\Poste;
use App\Entity\RendezVous;
use App\Form\ImageMediaType;
use App\Portail\Cartes;
use App\Portail\Portail;
use App\Service\ModeBorne;
use Doctrine\DBAL\Exception\ConstraintViolationException;
use Doctrine\DBAL\Platforms\PostgreSQLPlatform;
use Doctrine\ORM\EntityManagerInterface;
use Doctrine\Persistence\ManagerRegistry;
use Symfony\Component\Uid\Uuid;
use Symfony\Component\Validator\Validator\ValidatorInterface;

/**
 * L'arbre du musée (#774) : expositions, parcours, étapes, dans l'ordre du portail. Créer, renommer, déplacer, supprimer.
 *
 * - **Droits** : chaque action reçoit le {@see Perimetre} du compte et refuse ce qui n'est pas à lui.
 * - **Deux personnes en même temps** : l'arbre donne à chaque élément un `etat`, et à chaque liste (expositions, parcours
 *   d'une exposition, étapes d'un parcours) une `place`. Chaque action renvoie ceux qu'elle connaît ; s'ils ont changé,
 *   {@see ActionRefusee::conflit()}. Les actions passent une par une (verrou en base) : rien ne s'intercale entre la
 *   vérification et l'enregistrement.
 * - **Suppression** : {@see bilan()} dit ce qui part ; son `etat` est exigé pour supprimer, donc rien ne part qui n'ait été
 *   montré.
 *
 * Une action refusée ne modifie rien.
 */
final class ArbreDuMusee
{
    public const EXPOSITION = 'exposition';
    public const PARCOURS = 'parcours';
    public const ETAPE = 'etape';
    /** Suppression d'un parcours : le retirer d'une exposition, ou le supprimer de toutes. */
    public const PORTEE_EXPOSITION = 'exposition';
    public const PORTEE_PARTOUT = 'partout';

    /** Comme le formulaire d'une exposition ({@see Exposition::$ordre}). */
    private const ORDRE_MAX = 9999;

    private const CLASSES = [self::EXPOSITION => Exposition::class, self::PARCOURS => Parcours::class, self::ETAPE => ParcoursInteractif::class];

    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly ManagerRegistry $registre,
        private readonly ValidatorInterface $validateur,
        private readonly Cartes $cartes,
    ) {
    }

    // --- Lire --------------------------------------------------------------------------------------------------------

    /**
     * L'arbre que voit ce compte, terminées et vides comprises. `sans_exposition` : administrateur seulement.
     *
     * @return array<string, mixed>
     */
    public function lire(Perimetre $perimetre): array
    {
        $expositions = $this->expositions($perimetre);
        $orphelins = !$perimetre->admin ? [] : $this->em->getRepository(Parcours::class)->createQueryBuilder('p')
            ->where('p.expositions IS EMPTY')->orderBy('p.ordre', \SortDirection::Ascending)->addOrderBy('p.libelle', \SortDirection::Ascending)
            ->getQuery()->getResult();
        $this->precharger($expositions, $orphelins);

        return [
            'place' => self::place($expositions),
            'expositions' => array_map(fn (Exposition $e): array => [
                'id' => self::id($e),
                'libelle' => $e->getLibelle(),
                'slug' => $e->getSlug(),
                'logo' => $e->getLogo(),
                'synopsis' => $e->getSynopsis(),
                'mode' => $e->getMode(),
                // Sur place : ses jeux qui ne savent pas tourner sur un appareil partagé
                'sans_borne' => ModeBorne::incompatibles($e),
                'debut' => $e->getStartAt()?->format('Y-m-d'),
                'fin' => $e->getEndAt()?->format('Y-m-d'),
                'terminee' => $e->estTerminee(),
                // Cachée aux visiteurs par l'organisateur (#818)
                'en_preparation' => $e->isEnPreparation(),
                // Faux : terminée, en préparation, ou aucun jeu (#775)
                'dans_le_portail' => $e->estDansLePortail(),
                'supprimable' => $perimetre->supprime($e),
                'pleine' => self::pleine($e),
                // Selon l'affichage, chemin ou carte (#875)
                'parcours_max' => $e->parcoursMax(),
                // En carte : ses parcours qui n'y ont pas encore de place
                'hors_carte' => array_map(self::id(...), $this->cartes->sansPlace($e)),
                'etat' => self::etat($e),
                'place' => self::place($liste = self::parcoursTries($e)),
                'parcours' => array_map(self::parcours(...), $liste),
            ], $expositions),
            'sans_exposition' => array_map(self::parcours(...), $orphelins),
        ];
    }

    /**
     * Ce que ferait la suppression. L'exposition d'un autre organisateur n'est jamais nommée, seulement comptée
     * (`expositions_masquees`, `ecrans_masques`).
     *
     * @param string|null $exposition pour un parcours : l'exposition d'où on le supprime
     *
     * @return array<string, mixed>
     */
    public function bilan(Perimetre $perimetre, string $type, string $id, ?string $exposition = null): array
    {
        $element = $this->trouver($perimetre, $type, $id);
        if ($element instanceof Exposition) {
            return $this->bilanDExposition($perimetre, $element);
        }
        if ($element instanceof Parcours) {
            return $this->bilanDeParcours($perimetre, $element, null === $exposition ? null : $this->trouver($perimetre, self::EXPOSITION, $exposition));
        }
        /** @var ParcoursInteractif $element */
        $parcours = $element->getParcours();

        return $this->clore($perimetre, $element, [
            'libelle' => Portail::titre($element),
            'parcours' => ['id' => self::id($parcours), 'libelle' => $parcours->getLibelle()] + self::ou($perimetre, $parcours->getExpositionsTriees()),
        ], [$element]);
    }

    // --- Page du portail (#820) --------------------------------------------------------------------------------------

    /** Plusieurs changements enregistrés ensemble, ou aucun, sans rien entre eux et les actions de l'arbre. */
    public function ensemble(callable $action): void
    {
        $this->agir(static function () use ($action): null {
            $action();

            return null;
        });
    }

    /** @return list<Exposition> tout le musée, terminées comprises, parcours et jeux déjà chargés ; droits : à l'appelant de les vérifier */
    public function toutesLesExpositions(): array
    {
        $expositions = $this->expositions(new Perimetre(true));
        $this->precharger($expositions, []);

        return $expositions;
    }

    /** @param list<Exposition> $expositions toutes, dans l'ordre voulu ; dans {@see ensemble()} */
    public function rangerToutes(array $expositions): void
    {
        self::ranger($expositions);
    }

    // --- Créer et renommer -------------------------------------------------------------------------------------------

    /** Nouvelle exposition, vide, à la fin. L'éditeur est l'organisateur du compte. */
    public function creerExposition(Perimetre $perimetre, string $libelle, string $place): string
    {
        return $this->agir(function () use ($perimetre, $libelle, $place): object {
            if (!$perimetre->admin && null === $perimetre->organisateur) {
                throw ActionRefusee::droit();
            }
            self::verifier($place, self::place($this->expositions($perimetre)));
            $toutes = $this->expositions(new Perimetre(true));
            $exposition = (new Exposition())->setLibelle(trim($libelle))->setOrganisateurEditeur($perimetre->organisateur);
            $this->valider($exposition);
            self::ranger([...$toutes, self::aLaFin($exposition, $toutes)]);
            $this->em->persist($exposition);

            return $exposition;
        });
    }

    public function creerParcours(Perimetre $perimetre, string $exposition, string $libelle, string $place): string
    {
        return $this->agir(function () use ($perimetre, $exposition, $libelle, $place): object {
            $cible = $this->trouver($perimetre, self::EXPOSITION, $exposition);
            $freres = self::parcoursTries($cible);
            self::verifier($place, self::place($freres));
            self::refuserPleine($cible);
            $parcours = (new Parcours())->setLibelle(trim($libelle))->addExposition($cible);
            $this->valider($parcours);
            self::ranger([...$freres, self::aLaFin($parcours, $freres)]);
            $this->em->persist($parcours);

            return $parcours;
        });
    }

    /** Place un jeu du catalogue à la fin du parcours. */
    public function creerEtape(Perimetre $perimetre, string $parcours, string $interactif, string $place): string
    {
        return $this->agir(function () use ($perimetre, $parcours, $interactif, $place): object {
            $cible = $this->trouver($perimetre, self::PARCOURS, $parcours);
            self::verifier($place, self::place(self::etapesTriees($cible)));
            $jeu = Uuid::isValid($interactif) ? $this->em->find(Interactif::class, Uuid::fromString($interactif)) : null;
            if (null === $jeu) {
                throw ActionRefusee::regle('Ce jeu n\'est pas dans le catalogue.');
            }

            return $cible->addInteractif($jeu); // enregistrée avec son parcours
        });
    }

    /** L'adresse ne change pas. Étape : nom vide = titre donné par le jeu. */
    public function renommer(Perimetre $perimetre, string $type, string $id, string $nom, string $etat): string
    {
        return $this->agir(function () use ($perimetre, $type, $id, $nom, $etat): object {
            $element = $this->trouver($perimetre, $type, $id);
            self::verifier($etat, self::etat($element));
            $element instanceof ParcoursInteractif ? $element->setTitre($nom) : $element->setLibelle(trim($nom));
            // Le nom seulement : une autre donnée ancienne et invalide n'empêche pas de renommer
            $this->valider($element, $element instanceof ParcoursInteractif ? 'titre' : 'libelle');

            return $element;
        });
    }

    /**
     * Change un champ d'une exposition, du panneau de la page « Programmation » (#776) ; les autres restent sur sa page complète.
     *
     * @param string $champ `synopsis`, `mode`, `en_preparation` (`1` ou `0`), `debut` ou `fin` (dates : AAAA-MM-JJ, vide pour aucune)
     */
    public function modifierExposition(Perimetre $perimetre, string $id, string $champ, string $valeur, string $etat): string
    {
        return $this->agir(function () use ($perimetre, $id, $champ, $valeur, $etat): object {
            $exposition = $this->trouver($perimetre, self::EXPOSITION, $id);
            self::verifier($etat, self::etat($exposition));
            match ($champ) {
                'synopsis' => $exposition->setSynopsis('' === trim($valeur) ? null : trim($valeur)),
                'mode' => $exposition->setMode($valeur),
                'en_preparation' => $exposition->setEnPreparation(match ($valeur) {
                    '1' => true,
                    '0' => false,
                    default => throw ActionRefusee::regle('Choisis si l\'exposition est en préparation.'),
                }),
                'debut' => $exposition->setStartAt(self::date($valeur)),
                'fin' => $exposition->setEndAt(self::date($valeur)),
                default => throw ActionRefusee::regle('Ce champ ne se modifie pas ici.'),
            };
            if ('mode' === $champ) {
                $this->valider($exposition, 'mode');
            }
            if (\in_array($champ, ['debut', 'fin'], true) && null !== $exposition->getStartAt() && null !== $exposition->getEndAt() && $exposition->getEndAt() < $exposition->getStartAt()) {
                throw ActionRefusee::regle('La fin est avant le début : change d\'abord l\'autre date.');
            }

            return $exposition;
        });
    }

    /** Change un champ d'un parcours, de sa page (#819) : `successif` (`1` ou `0`), `slug` (vide : calculé depuis son nom), `position` (#875, « latitude, longitude » ou vide), `phrase` ou `repere`. */
    public function modifierParcours(Perimetre $perimetre, string $id, string $champ, string $valeur, string $etat): string
    {
        return $this->agir(function () use ($perimetre, $id, $champ, $valeur, $etat): object {
            $parcours = $this->trouver($perimetre, self::PARCOURS, $id);
            self::verifier($etat, self::etat($parcours));
            match ($champ) {
                'successif' => $parcours->setSuccessif(match ($valeur) {
                    '1' => true,
                    '0' => false,
                    default => throw ActionRefusee::regle('Choisis dans quel ordre on joue.'),
                }),
                'slug' => $parcours->setSlug($valeur),
                'position' => self::situer($parcours, $valeur),
                'phrase' => $parcours->setPhrase($valeur),
                'repere' => $parcours->setRepere($valeur),
                default => throw ActionRefusee::regle('Ce champ ne se modifie pas ici.'),
            };
            foreach (['slug' => ['slug'], 'position' => ['latitude', 'longitude'], 'phrase' => ['phrase'], 'repere' => ['repere']][$champ] ?? [] as $controle) {
                $this->valider($parcours, $controle);
            }

            return $parcours;
        });
    }

    /** Change un champ d'une étape, de la page de son parcours (#819) : `minutes` ou `image` (vides : aucune, celle du jeu). */
    public function modifierEtape(Perimetre $perimetre, string $id, string $champ, string $valeur, string $etat): string
    {
        return $this->agir(function () use ($perimetre, $id, $champ, $valeur, $etat): object {
            $etape = $this->trouver($perimetre, self::ETAPE, $id);
            self::verifier($etat, self::etat($etape));
            $valeur = trim($valeur);
            if ('minutes' === $champ) {
                $minutes = '' === $valeur ? null : filter_var($valeur, \FILTER_VALIDATE_INT);
                $etape->setMinutes(false === $minutes ? throw ActionRefusee::regle('Indique un nombre entier de minutes.') : $minutes);
                $this->valider($etape, 'minutes');
            } elseif ('image' === $champ) {
                foreach ($this->validateur->validate($valeur, ImageMediaType::contraintes()) as $erreur) {
                    throw ActionRefusee::regle((string) $erreur->getMessage());
                }
                $etape->setImage($valeur);
            } else {
                throw ActionRefusee::regle('Ce champ ne se modifie pas ici.');
            }

            return $etape;
        });
    }

    // --- Déplacer ----------------------------------------------------------------------------------------------------

    /** @param int $position rang voulu dans la liste que voit ce compte, à partir de 0 */
    public function deplacerExposition(Perimetre $perimetre, string $id, int $position, string $etat, string $place): string
    {
        return $this->agir(function () use ($perimetre, $id, $position, $etat, $place): object {
            $exposition = $this->trouver($perimetre, self::EXPOSITION, $id);
            $visibles = $this->expositions($perimetre);
            self::verifier($etat, self::etat($exposition));
            self::verifier($place, self::place($visibles));
            $rangees = self::inserer(self::sans($visibles, $exposition), $exposition, $position);
            // Les expositions des autres organisateurs gardent leur rang : celles de ce compte échangent les leurs entre elles
            if (self::redistribuer($rangees)) {
                return $exposition;
            }
            $toutes = $this->expositions(new Perimetre(true));
            foreach ($toutes as $rang => $autre) {
                if (\in_array($autre, $visibles, true)) {
                    $toutes[$rang] = array_shift($rangees);
                }
            }
            self::ranger($toutes);

            return $exposition;
        });
    }

    /**
     * Change l'ordre d'un parcours, ou le passe d'une exposition à une autre ; partagé, il ne quitte que celle d'où il part.
     * `Parcours::ordre` est commun à toutes ses expositions : son rang peut donc aussi changer dans les autres.
     *
     * @param string|null $depuis null : il n'était dans aucune exposition (administrateur)
     * @param string|null $vers   null : il ne sera plus dans aucune (administrateur, pour annuler)
     */
    public function deplacerParcours(Perimetre $perimetre, string $id, ?string $depuis, ?string $vers, int $position, string $etat, string $placeDepart, string $placeArrivee): string
    {
        return $this->agir(function () use ($perimetre, $id, $depuis, $vers, $position, $etat, $placeDepart, $placeArrivee): object {
            $parcours = $this->trouver($perimetre, self::PARCOURS, $id);
            $depart = null === $depuis ? null : $this->trouver($perimetre, self::EXPOSITION, $depuis);
            $arrivee = null === $vers ? null : $this->trouver($perimetre, self::EXPOSITION, $vers);
            self::verifier($etat, self::etat($parcours));
            if (null === $depart ? !$parcours->getExpositions()->isEmpty() : !$parcours->getExpositions()->contains($depart)) {
                throw ActionRefusee::conflit();
            }
            if (null !== $depart) {
                self::verifier($placeDepart, self::place(self::parcoursTries($depart)));
            }
            if (null === $arrivee) {
                if (!$perimetre->admin) {
                    throw ActionRefusee::droit();
                }
                if (null !== $depart) {
                    $parcours->removeExposition($depart);
                }

                return $parcours;
            }
            $freres = self::parcoursTries($arrivee);
            self::verifier($placeArrivee, self::place($freres));
            if ($arrivee !== $depart) {
                if ($parcours->getExpositions()->contains($arrivee)) {
                    throw ActionRefusee::regle(\sprintf('Le parcours « %s » est déjà dans l\'exposition « %s ».', $parcours->getLibelle(), $arrivee->getLibelle()));
                }
                self::refuserPleine($arrivee);
            }
            $rangees = self::inserer(self::sans($freres, $parcours), $parcours, $position);
            if ($arrivee !== $depart) {
                if (null !== $depart) {
                    $parcours->removeExposition($depart);
                }
                $parcours->addExposition($arrivee);
            }
            self::ranger($rangees);

            return $parcours;
        });
    }

    /** L'étape garde son identifiant : réglages, scène, scores, rendez-vous, écrans et parties en cours la suivent. */
    public function deplacerEtape(Perimetre $perimetre, string $id, string $vers, int $position, string $etat, string $placeDepart, string $placeArrivee): string
    {
        return $this->agir(function () use ($perimetre, $id, $vers, $position, $etat, $placeDepart, $placeArrivee): object {
            $etape = $this->trouver($perimetre, self::ETAPE, $id);
            $arrivee = $this->trouver($perimetre, self::PARCOURS, $vers);
            $freres = self::etapesTriees($arrivee);
            self::verifier($etat, self::etat($etape));
            self::verifier($placeDepart, self::place(self::etapesTriees($etape->getParcours())));
            self::verifier($placeArrivee, self::place($freres));
            $rangees = self::inserer(self::sans($freres, $etape), $etape, $position);
            $etape->deplacerVers($arrivee);
            self::ranger($rangees);

            return $etape;
        });
    }

    // --- Supprimer ---------------------------------------------------------------------------------------------------

    /** @param string $etat celui du bilan montré */
    public function supprimerExposition(Perimetre $perimetre, string $id, string $etat): void
    {
        $this->agir(function () use ($perimetre, $id, $etat): null {
            $exposition = $this->trouver($perimetre, self::EXPOSITION, $id);
            self::verifier($etat, $this->bilanDExposition($perimetre, $exposition)['etat']);
            $this->retirerParcours($exposition);
            $this->em->remove($exposition);

            return null;
        });
    }

    /**
     * Avant la suppression d'une exposition, d'ici ou de sa page d'admin : ses parcours utilisés nulle part ailleurs sont
     * supprimés avec elle, les autres seulement détachés. L'appelant supprime l'exposition et enregistre.
     */
    public function retirerParcours(Exposition $exposition): void
    {
        foreach ($exposition->getParcours()->toArray() as $parcours) {
            if (self::partage($parcours)) {
                $parcours->removeExposition($exposition);
            } else {
                $this->em->remove($parcours);
            }
        }
    }

    /**
     * Parcours dans une seule exposition : il est supprimé. Dans plusieurs : `$portee` obligatoire, et `partout` demande en
     * plus la confirmation explicite.
     *
     * @param string|null $exposition celle d'où on le supprime ; null s'il n'est dans aucune
     * @param string      $etat       celui du bilan montré
     */
    public function supprimerParcours(Perimetre $perimetre, string $id, ?string $exposition, ?string $portee, bool $confirme, string $etat): void
    {
        $this->agir(function () use ($perimetre, $id, $exposition, $portee, $confirme, $etat): null {
            $parcours = $this->trouver($perimetre, self::PARCOURS, $id);
            $depuis = null === $exposition ? null : $this->trouver($perimetre, self::EXPOSITION, $exposition);
            $bilan = $this->bilanDeParcours($perimetre, $parcours, $depuis);
            self::verifier($etat, $bilan['etat']);
            if (!\in_array($portee, [null, self::PORTEE_EXPOSITION, self::PORTEE_PARTOUT], true)) {
                throw ActionRefusee::regle('Choix de suppression inconnu.');
            }
            if ($bilan['partage'] && null === $portee) {
                throw ActionRefusee::regle('Ce parcours est aussi utilisé ailleurs : choisis « Retirer de cette exposition seulement » ou « Supprimer partout ».', ['bilan' => $bilan]);
            }
            if (self::PORTEE_EXPOSITION === $portee) {
                if (!$bilan['partage'] || null === $depuis) {
                    throw ActionRefusee::regle('Ce parcours n\'est dans aucune autre exposition : supprime-le, ou déplace-le.');
                }
                $parcours->removeExposition($depuis);

                return null;
            }
            if (!$perimetre->supprimeParcours($parcours)) {
                throw ActionRefusee::droit('Ce parcours est aussi utilisé dans une exposition qui n\'est pas à toi : tu peux seulement le retirer de la tienne.');
            }
            if ($bilan['partage'] && !$confirme) {
                throw ActionRefusee::regle('Confirme la suppression : ce parcours disparaîtra aussi des autres expositions.', ['bilan' => $bilan]);
            }
            $this->em->remove($parcours);

            return null;
        });
    }

    /** Retirée du parcours ; le jeu reste dans le catalogue. */
    public function supprimerEtape(Perimetre $perimetre, string $id, string $etat): void
    {
        $this->agir(function () use ($perimetre, $id, $etat): null {
            $etape = $this->trouver($perimetre, self::ETAPE, $id);
            self::verifier($etat, $this->bilan($perimetre, self::ETAPE, $id)['etat']);
            $etape->getParcours()->removeParcoursInteractif($etape);

            return null;
        });
    }

    // --- Bilans ------------------------------------------------------------------------------------------------------

    /** @return array<string, mixed> */
    private function bilanDExposition(Perimetre $perimetre, Exposition $exposition): array
    {
        if (!$perimetre->supprime($exposition)) {
            throw ActionRefusee::droit('Seul l\'éditeur de cette exposition peut la supprimer.');
        }
        $parcours = self::parcoursTries($exposition);
        $supprimes = array_values(array_filter($parcours, static fn (Parcours $p): bool => !self::partage($p)));
        $gardes = array_values(array_filter($parcours, self::partage(...)));

        return $this->clore($perimetre, $exposition, [
            'libelle' => $exposition->getLibelle(),
            'parcours_supprimes' => array_map(static fn (Parcours $p): array => ['id' => self::id($p), 'libelle' => $p->getLibelle()], $supprimes),
            'parcours_gardes' => array_map(static fn (Parcours $p): array => ['id' => self::id($p), 'libelle' => $p->getLibelle()]
                + self::ou($perimetre, self::sans($p->getExpositionsTriees(), $exposition)), $gardes),
        ], array_merge(...array_map(self::etapesTriees(...), $supprimes)), $exposition, array_map(self::etat(...), $gardes));
    }

    /** @return array<string, mixed> */
    private function bilanDeParcours(Perimetre $perimetre, Parcours $parcours, ?Exposition $depuis): array
    {
        if (null === $depuis ? !$parcours->getExpositions()->isEmpty() : !$parcours->getExpositions()->contains($depuis)) {
            throw ActionRefusee::conflit();
        }

        return $this->clore($perimetre, $parcours, [
            'libelle' => $parcours->getLibelle(),
            'depuis' => null === $depuis ? null : self::id($depuis),
            // Aussi utilisé ailleurs : la page demande de choisir
            'partage' => self::partage($parcours),
            'partout_permis' => $perimetre->supprimeParcours($parcours),
        ] + self::ou($perimetre, null === $depuis ? [] : self::sans($parcours->getExpositionsTriees(), $depuis)), self::etapesTriees($parcours));
    }

    /**
     * Complète un bilan : jeux placés qui partent, rendez-vous supprimés avec eux, écrans du musée concernés, puis l'état de
     * l'ensemble. Les écrans d'une exposition supprimée partent avec elle ; réglés sur une étape qui part, ils ouvriront la
     * page de leur exposition.
     *
     * @param array<string, mixed>     $bilan
     * @param list<ParcoursInteractif> $etapes
     * @param list<string>             $etats  états de plus dont dépend la suppression
     *
     * @return array<string, mixed>
     */
    private function clore(Perimetre $perimetre, Exposition|Parcours|ParcoursInteractif $element, array $bilan, array $etapes, ?Exposition $supprimee = null, array $etats = []): array
    {
        $ids = array_map(self::id(...), $etapes);
        $rendezVous = [] === $ids ? [] : $this->em->getRepository(RendezVous::class)->createQueryBuilder('r')
            ->where('r.etape IN (:etapes)')->setParameter('etapes', $ids)->orderBy('r.titre', \SortDirection::Ascending)->addOrderBy('r.id', \SortDirection::Ascending)
            ->getQuery()->getResult();
        $postes = [];
        $masques = 0;
        foreach ($this->postes($ids, $supprimee) as $poste) {
            $part = $poste->getExposition() === $supprimee && null !== $supprimee;
            if (!$part && null === $poste->getEtapeOuverte()) {
                continue; // n'ouvre pas cette étape aujourd'hui : rien ne change pour lui
            }
            if (!$perimetre->gere($poste->getExposition())) {
                ++$masques;
                continue;
            }
            $postes[] = ['id' => self::id($poste), 'nom' => $poste->getNom(), 'exposition' => self::id($poste->getExposition()), 'effet' => $part ? 'supprime' : 'page_exposition'];
        }
        $bilan = ['type' => array_search($element::class, self::CLASSES, true) ?: '', 'id' => self::id($element)] + $bilan + [
            'jeux' => array_map(static fn (ParcoursInteractif $pi): array => ['id' => self::id($pi), 'titre' => Portail::titre($pi), 'parcours' => self::id($pi->getParcours())], $etapes),
            'rendez_vous' => array_map(static fn (RendezVous $r): array => ['id' => self::id($r), 'titre' => $r->getTitre()], $rendezVous),
            'ecrans' => $postes,
            'ecrans_masques' => $masques,
        ];

        return $bilan + ['etat' => self::empreinte([$bilan, self::etat($element), $etats, array_map(self::etat(...), $etapes)])];
    }

    /**
     * @param list<string> $etapes
     *
     * @return list<Poste>
     */
    private function postes(array $etapes, ?Exposition $exposition): array
    {
        if ([] === $etapes && null === $exposition) {
            return [];
        }
        $qb = $this->em->getRepository(Poste::class)->createQueryBuilder('o')
            ->orderBy('o.nom', \SortDirection::Ascending)->addOrderBy('o.id', \SortDirection::Ascending);
        if ([] !== $etapes) {
            $qb->orWhere('o.etape IN (:etapes)')->setParameter('etapes', $etapes);
        }
        if (null !== $exposition) {
            $qb->orWhere('o.exposition = :exposition')->setParameter('exposition', $exposition->getId(), 'uuid');
        }

        return $qb->getQuery()->getResult();
    }

    /**
     * Expositions, nommées seulement si le compte les gère.
     *
     * @param list<Exposition> $expositions
     *
     * @return array{expositions: list<array{id: string, libelle: string}>, expositions_masquees: int}
     */
    private static function ou(Perimetre $perimetre, array $expositions): array
    {
        $visibles = array_values(array_filter($expositions, $perimetre->gere(...)));

        return [
            'expositions' => array_map(static fn (Exposition $e): array => ['id' => self::id($e), 'libelle' => $e->getLibelle()], $visibles),
            'expositions_masquees' => \count($expositions) - \count($visibles),
        ];
    }

    // --- Outils ------------------------------------------------------------------------------------------------------

    /**
     * Exécute une action seule, dans une transaction : enregistrée en entier, ou pas du tout.
     *
     * @param callable(): ?object $action élément créé ou changé
     *
     * @return string son identifiant, vide après une suppression
     */
    private function agir(callable $action): string
    {
        $connexion = $this->em->getConnection();
        $connexion->beginTransaction();
        try {
            if ($connexion->getDatabasePlatform() instanceof PostgreSQLPlatform) {
                $connexion->executeStatement('SELECT pg_advisory_xact_lock(hashtextextended(?, 0))', ['arbre']);
            }
            $element = $action();
            $this->em->flush();
            $connexion->commit();
        } catch (\Throwable $e) {
            $connexion->rollBack();
            // Rien de l'action refusée ne doit rester en mémoire ; un enregistrement en échec ferme le gestionnaire
            $this->em->isOpen() ? $this->em->clear() : $this->registre->resetManager();
            // Changé au même instant hors de l'arbre (nom pris, élément supprimé), donc hors du verrou
            throw $e instanceof ConstraintViolationException ? ActionRefusee::conflit() : $e;
        }
        $id = null === $element ? '' : self::id($element);
        $this->em->clear(); // l'arbre renvoyé ensuite est relu en base

        return $id;
    }

    /** Supprimé entre-temps : conflit. À un autre : refus. */
    private function trouver(Perimetre $perimetre, string $type, string $id): Exposition|Parcours|ParcoursInteractif
    {
        $element = Uuid::isValid($id) ? $this->em->find(self::CLASSES[$type], Uuid::fromString($id)) : null;
        if (null === $element) {
            throw ActionRefusee::conflit();
        }
        $permis = match (true) {
            $element instanceof Exposition => $perimetre->gere($element),
            $element instanceof Parcours => $perimetre->gereParcours($element),
            default => $perimetre->gereParcours($element->getParcours()),
        };

        return $permis ? $element : throw ActionRefusee::droit();
    }

    /** @param string|null $champ ne garder que les erreurs de ce champ */
    private function valider(object $element, ?string $champ = null): void
    {
        foreach ($this->validateur->validate($element) as $erreur) {
            if (null === $champ || $champ === $erreur->getPropertyPath()) {
                throw ActionRefusee::regle((string) $erreur->getMessage());
            }
        }
    }

    private static function verifier(string $connu, string $actuel): void
    {
        if (!hash_equals($actuel, $connu)) {
            throw ActionRefusee::conflit();
        }
    }

    /** « 48.8566, 2.3522 », comme le copient les cartes en ligne ; virgule décimale acceptée : « 48,8566 2,3522 ». */
    private static function situer(Parcours $parcours, string $valeur): void
    {
        $valeur = trim($valeur);
        if ('' === $valeur) {
            $parcours->setLatitude(null)->setLongitude(null);

            return;
        }
        $nombre = '([-+]?\d{1,3}(?:[.,]\d+)?)';
        if (1 !== preg_match('/^'.$nombre.'(?:\s*[;,]\s+|\s+|\s*;\s*)'.$nombre.'$/', $valeur, $m) && 1 !== preg_match('/^([-+]?\d{1,3}(?:\.\d+)?),([-+]?\d{1,3}(?:\.\d+)?)$/', $valeur, $m)) {
            throw ActionRefusee::regle('Écris la latitude puis la longitude, par exemple « 48.8566, 2.3522 ».');
        }
        $parcours->setLatitude((float) str_replace(',', '.', $m[1]))->setLongitude((float) str_replace(',', '.', $m[2]));
    }

    private static function date(string $valeur): ?\DateTimeImmutable
    {
        if ('' === $valeur) {
            return null;
        }
        $date = \DateTimeImmutable::createFromFormat('!Y-m-d', $valeur);
        // Année encore en cours de frappe (0002), ou jour qui n'existe pas (31 février)
        if (false === $date || $date->format('Y-m-d') !== $valeur || (int) $date->format('Y') < 1900) {
            throw ActionRefusee::regle('Cette date n\'existe pas.');
        }

        return $date;
    }

    private static function refuserPleine(Exposition $exposition): void
    {
        if (self::pleine($exposition)) {
            throw ActionRefusee::regle(\sprintf('L\'exposition « %s » a déjà %d parcours, le maximum : retires-en un d\'abord.', $exposition->getLibelle(), $exposition->parcoursMax()));
        }
    }

    private static function pleine(Exposition $exposition): bool
    {
        return $exposition->getParcours()->count() >= $exposition->parcoursMax();
    }

    private static function partage(Parcours $parcours): bool
    {
        return $parcours->getExpositions()->count() > 1;
    }

    /** @return list<Exposition> dans l'ordre du portail ({@see Portail::expositions()}), terminées comprises */
    private function expositions(Perimetre $perimetre): array
    {
        return $perimetre->restreindre($this->em->getRepository(Exposition::class)->createQueryBuilder('e'), 'e')
            ->orderBy('e.ordre', \SortDirection::Ascending)->addOrderBy('e.start_at', \SortDirection::Ascending)->addOrderBy('e.libelle', \SortDirection::Ascending)
            ->getQuery()->getResult();
    }

    /**
     * Tout l'arbre en trois requêtes, quelle que soit sa taille : parcours, leurs étapes et leurs jeux, leurs expositions.
     *
     * @param list<Exposition> $expositions
     * @param list<Parcours>   $orphelins
     */
    private function precharger(array $expositions, array $orphelins): void
    {
        if ([] !== $expositions) {
            $this->em->getRepository(Exposition::class)->createQueryBuilder('e')->leftJoin('e.parcours', 'p')->addSelect('p')
                ->where('e.id IN (:ids)')->setParameter('ids', array_map(self::id(...), $expositions))->getQuery()->getResult();
        }
        $parcours = $orphelins;
        foreach ($expositions as $exposition) {
            array_push($parcours, ...$exposition->getParcours()->getValues());
        }
        if ([] === $parcours) {
            return;
        }
        $ids = array_values(array_unique(array_map(self::id(...), $parcours)));
        $this->em->getRepository(Parcours::class)->createQueryBuilder('p')->leftJoin('p.parcoursInteractifs', 'pi')->addSelect('pi')
            ->leftJoin('pi.interactif', 'i')->addSelect('i')->where('p.id IN (:ids)')->setParameter('ids', $ids)->getQuery()->getResult();
        $this->em->getRepository(Parcours::class)->createQueryBuilder('p')->leftJoin('p.expositions', 'e')->addSelect('e')
            ->where('p.id IN (:ids)')->setParameter('ids', $ids)->getQuery()->getResult();
    }

    /** @return list<Parcours> dans l'ordre du portail */
    private static function parcoursTries(Exposition $exposition): array
    {
        $parcours = $exposition->getParcours()->toArray();
        usort($parcours, static fn (Parcours $a, Parcours $b): int => [$a->getOrdre() ?? \PHP_INT_MAX, $a->getLibelle()] <=> [$b->getOrdre() ?? \PHP_INT_MAX, $b->getLibelle()]);

        return $parcours;
    }

    /** @return list<ParcoursInteractif> */
    private static function etapesTriees(Parcours $parcours): array
    {
        return $parcours->getEtapesTriees();
    }

    /** @return array<string, mixed> un parcours et ses étapes, comme dans l'arbre */
    public static function parcours(Parcours $parcours): array
    {
        $etapes = self::etapesTriees($parcours);

        return [
            'id' => self::id($parcours),
            'libelle' => $parcours->getLibelle(),
            'slug' => $parcours->getSlug(),
            'partage' => self::partage($parcours),
            // Jeux l'un après l'autre (#818)
            'successif' => $parcours->isSuccessif(),
            'etat' => self::etat($parcours),
            'place' => self::place($etapes),
            'etapes' => array_map(static fn (ParcoursInteractif $pi): array => [
                'id' => self::id($pi),
                'titre' => Portail::titre($pi),
                // Titre saisi par le musée ; null : celui du jeu
                'titre_saisi' => $pi->getTitre(),
                'slug' => $pi->getSlug(),
                'interactif' => ['id' => self::id($pi->getInteractif()), 'libelle' => $pi->getInteractif()->getLibelle()],
                'etat' => self::etat($pi),
            ], $etapes),
        ];
    }

    /** État connu d'un élément : change dès qu'il est modifié, ou qu'il change d'exposition ou de parcours. */
    private static function etat(Exposition|Parcours|ParcoursInteractif $element): string
    {
        $parents = match (true) {
            $element instanceof Parcours => $element->getExpositions()->map(self::id(...))->getValues(),
            $element instanceof ParcoursInteractif => [self::id($element->getParcours())],
            default => [],
        };
        sort($parents);

        return self::empreinte([
            self::id($element),
            $element instanceof ParcoursInteractif ? $element->getTitre() : $element->getLibelle(),
            $element->getSlug(),
            $element->getUpdatedAt()->getTimestamp(),
            $parents,
            // Deux changements dans la même seconde se distinguent quand même
            match (true) {
                $element instanceof Exposition => [$element->getSynopsis(), $element->getMode(), $element->getStartAt()?->format('Y-m-d'), $element->getEndAt()?->format('Y-m-d'), $element->isEnPreparation()],
                $element instanceof Parcours => [$element->isSuccessif(), $element->getLatitude(), $element->getLongitude(), $element->getPhrase(), $element->getRepere()],
                $element instanceof ParcoursInteractif => [$element->getMinutes(), $element->getImage()],
                default => [],
            },
        ]);
    }

    /**
     * État connu d'une liste : ses éléments et leur ordre.
     *
     * @param list<Exposition|Parcours|ParcoursInteractif> $elements
     */
    private static function place(array $elements): string
    {
        return self::empreinte(array_map(self::id(...), $elements));
    }

    /** @param array<mixed> $donnees */
    private static function empreinte(array $donnees): string
    {
        return substr(hash('sha256', json_encode($donnees, \JSON_THROW_ON_ERROR | \JSON_INVALID_UTF8_SUBSTITUTE)), 0, 20);
    }

    private static function id(object $element): string
    {
        return $element->getId()->toRfc4122();
    }

    /**
     * @template T of object
     *
     * @param list<T> $elements
     *
     * @return list<T>
     */
    private static function sans(array $elements, object $retire): array
    {
        return array_values(array_filter($elements, static fn (object $e): bool => $e !== $retire));
    }

    /**
     * @template T of object
     *
     * @param list<T> $freres
     * @param T       $element
     *
     * @return non-empty-list<T>
     */
    private static function inserer(array $freres, object $element, int $position): array
    {
        if ($position < 0 || $position > \count($freres)) {
            throw ActionRefusee::regle('Cette place n\'existe pas dans la liste.');
        }
        array_splice($freres, $position, 0, [$element]);

        return $freres;
    }

    /**
     * Donne au nouvel élément un ordre qui suit les autres.
     *
     * @template T of Exposition|Parcours
     *
     * @param T       $element
     * @param list<T> $freres
     *
     * @return T
     */
    private static function aLaFin(Exposition|Parcours $element, array $freres): Exposition|Parcours
    {
        return $element->setOrdre(max([0, ...array_map(static fn (object $e): int => (int) $e->getOrdre(), $freres)]) + 1);
    }

    /**
     * Enregistre cet ordre en changeant le moins possible : les mêmes numéros redistribués, ou une nouvelle numérotation
     * seulement s'il en manque ou s'il y a des égalités.
     *
     * @param list<Exposition|Parcours|ParcoursInteractif> $elements
     */
    private static function ranger(array $elements): void
    {
        if (!self::redistribuer($elements)) {
            self::numeroter($elements, array_keys($elements));
        }
    }

    /**
     * @param list<Exposition|Parcours|ParcoursInteractif> $elements
     *
     * @return bool faux, sans rien changer, si leurs numéros ne suffisent pas à les ranger
     */
    private static function redistribuer(array $elements): bool
    {
        $numeros = array_map(static fn (object $e): ?int => $e->getOrdre(), $elements);
        if (\in_array(null, $numeros, true) || \count(array_unique($numeros)) !== \count($numeros) || max([0, ...$numeros]) > self::ORDRE_MAX) {
            return false;
        }
        sort($numeros);
        self::numeroter($elements, $numeros);

        return true;
    }

    /**
     * @param list<Exposition|Parcours|ParcoursInteractif> $elements
     * @param list<int>                                    $numeros
     */
    private static function numeroter(array $elements, array $numeros): void
    {
        foreach ($elements as $rang => $element) {
            if ($element->getOrdre() !== $numeros[$rang]) {
                $element->setOrdre($numeros[$rang]);
            }
        }
    }
}
